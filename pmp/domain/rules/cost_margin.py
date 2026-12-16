"""成本超支、EAC 预测、毛利风险与双口径利润桥评估。"""

from __future__ import annotations

from calendar import monthrange
from collections import defaultdict, deque
from datetime import date, datetime
import re
from typing import Any, Dict, List, Optional, Tuple, Union

from pmp.domain.config import (
    ALERT_SEVERITY,
    ALLOWED_STATUS_TRANSITIONS,
    CHANGE_IMPORTANT_PCT,
    CHANGE_MAJOR_PCT,
    DATA_SOURCE_TRUST_LEVELS,
    TERMINAL_MILESTONE_MONTH_TIERS,
    normalize_cost_category,
    COST_OVERRUN_ORANGE_PCT,
    COST_OVERRUN_RED_PCT,
    COST_LEDGER_EVIDENCE,
    DATED_CUMULATIVE_RECEIPT,
    DATA_STALE_DAYS,
    HOURS_PER_PERSON_DAY,
    MARGIN_CRITICAL_FLOOR_PCT,
    MILESTONE_DELAY_ORANGE_DAYS,
    MILESTONE_DELAY_RED_DAYS,
    MILESTONE_DELAY_YELLOW_DAYS,
    RECEIVABLE_OVERDUE_MONTH_TIERS,
    RULE_ENGINE_VERSION,
    SCALE_THRESHOLDS,
    SCHEDULE_DELAY_ORANGE_PCT,
    SCHEDULE_DELAY_RED_PCT,
    SCHEDULE_DELAY_YELLOW_PCT,
    STANDARD_COST_ITEMS,
    SUBCONTRACT_LOAN_MAX_DAYS,
    UNDATED_RECEIPT,
    UNMAPPED_COST_CATEGORY,
)
from pmp.domain.models import BaselinePlan, CostAndCashLedger, EvidenceItem, FieldDefinition, LaborAllocation, ProcessSettlement, Project, SettlementAndCloseout

from pmp.domain.rules.ledger import _parse_date, effective_ledgers_for_type, filter_ledgers_as_of
from pmp.domain.rules.labor_and_loans import evaluate_period_cost_plan, evaluate_subcontract_loans


def evaluate_cost_and_margin(
    project: Project,
    baseline: Optional[BaselinePlan],
    ledgers: List[CostAndCashLedger],
    as_of: Optional[date] = None,
    original_baseline: Optional[BaselinePlan] = None,
    settlement: Optional[SettlementAndCloseout] = None,
    effective_contract_amount: Optional[float] = None,
    contract_amount_override: Optional[float] = None,
    contract_amount_conflict: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """第三十七条 + 第四十四条 + 附件 5/13/17：
    - 严禁未来流水污染历史截止日 as_of；
    - 区分真实零值与数据缺失（缺合同额/缺基线/缺 ETC）；
    - 未知成本科目归入「其他未归类成本」，不再静默归入软硬件采购；
    - 严格分离：实际成本超支预警、EAC 预测风险、毛利风险三套口径；
    - 同步保留原始基线 v1 与当前基线 vN 双口径对照。
    """
    ref_date = as_of or date.today()
    scoped_ledgers, excluded_future_count = filter_ledgers_as_of(ledgers, ref_date)

    _override_amt = (
        contract_amount_override
        if contract_amount_override is not None
        else (effective_contract_amount if (effective_contract_amount is not None and effective_contract_amount > 0) else None)
    )
    contract_amount = float(_override_amt) if _override_amt is not None else float(project.contract_amount or 0.0)
    has_contract = contract_amount > 0.0
    target_cost = float(baseline.total_target_cost) if (baseline and baseline.total_target_cost > 0) else 0.0
    has_budget = target_cost > 0.0

    orig_bl = original_baseline or baseline
    original_target_cost = float(orig_bl.total_target_cost) if (orig_bl and orig_bl.total_target_cost > 0) else 0.0
    baseline_cost_adjustment = round(target_cost - original_target_cost, 2) if (has_budget and original_target_cost > 0) else 0.0
    baseline_adjusted = abs(baseline_cost_adjustment) > 0.01

    ledger_metrics = {
        "实际成本": "cost", "收入确认": "revenue", "开票记录": "invoice",
        "回款到账": "receipt", "现金支出": "cash_outflow",
    }
    resolved = {kind: effective_ledgers_for_type(scoped_ledgers, kind) for kind in ledger_metrics}
    totals = {kind: round(sum(row.amount for row in rows), 2) for kind, (rows, _, _) in resolved.items()}
    trust_levels = {
        f"{label}_trust": {row.data_source_trust for row in resolved[kind][0]}
        for kind, label in ledger_metrics.items()
    }
    trust_summary = {
        key: min(levels, key=DATA_SOURCE_TRUST_LEVELS.index, default="")
        for key, levels in trust_levels.items()
    }
    actual_cost = totals["实际成本"]
    recognized_revenue = totals["收入确认"]
    invoiced_amount = totals["开票记录"]
    received_amount = totals["回款到账"]

    # 双口径拆分：财务已入账 vs 业务已发生未入账（解决“业务说赚钱、财务说亏损差在哪”）
    def _acct_status(row: CostAndCashLedger) -> str:
        if row.accounting_status:
            return row.accounting_status
        return "财务已入账" if row.data_source_trust == "财资部确认" else "已发生未入账"

    cost_rows = resolved["实际成本"][0]
    rev_rows = resolved["收入确认"][0]
    inv_rows = resolved["开票记录"][0]
    rec_rows = resolved["回款到账"][0]
    financial_booked_cost = round(sum(r.amount for r in cost_rows if _acct_status(r) == "财务已入账"), 2)
    incurred_unbooked_cost = round(sum(r.amount for r in cost_rows if _acct_status(r) != "财务已入账"), 2)
    financial_booked_revenue = round(sum(r.amount for r in rev_rows if _acct_status(r) == "财务已入账"), 2)
    unbooked_revenue = round(sum(r.amount for r in rev_rows if _acct_status(r) != "财务已入账"), 2)
    cash_outflow_amount = round(totals["现金支出"] + sum(
        row.amount for row in scoped_ledgers if row.entry_type == "分包借款"
    ), 2)
    has_invoice_records = len(inv_rows) > 0
    has_finance_confirmed_cost = any(_acct_status(r) == "财务已入账" for r in cost_rows)
    has_finance_confirmed_rev = any(_acct_status(r) == "财务已入账" for r in rev_rows)

    # 1. ETC 与 EAC 可靠性判定（绝不在 ETC 缺失时伪造 EAC 预测）
    if settlement and (completed := _parse_date(settlement.settlement_completed_date)) and completed <= ref_date:
        etc_cost: Optional[float] = 0.0
        eac_cost: Optional[float] = actual_cost
        eac_reliable = True
    elif baseline is not None and baseline.etc_cost is not None:
        etc_cost = round(float(baseline.etc_cost), 2)
        eac_cost = round(actual_cost + etc_cost, 2)
        eac_reliable = True
    else:
        etc_cost = None
        eac_cost = None
        eac_reliable = False

    # 2. 实际成本偏差与 EAC 预测偏差（双基线：当前批准基线 vs 原始基线 v1）
    if has_budget:
        cost_variance: Optional[float] = round(actual_cost - target_cost, 2)
        cost_overrun_pct: Optional[float] = round(((actual_cost - target_cost) / target_cost) * 100.0, 2)
        eac_variance: Optional[float] = round(eac_cost - target_cost, 2) if (eac_reliable and eac_cost is not None) else None
        eac_overrun_pct: Optional[float] = (
            round(((eac_cost - target_cost) / target_cost) * 100.0, 2) if (eac_reliable and eac_cost is not None) else None
        )
    else:
        cost_variance = None
        cost_overrun_pct = None
        eac_variance = None
        eac_overrun_pct = None

    if original_target_cost > 0:
        vs_original_cost_overrun_pct: Optional[float] = round(((actual_cost - original_target_cost) / original_target_cost) * 100.0, 2)
        vs_original_eac_overrun_pct: Optional[float] = (
            round(((eac_cost - original_target_cost) / original_target_cost) * 100.0, 2)
            if (eac_reliable and eac_cost is not None)
            else None
        )
    else:
        vs_original_cost_overrun_pct = None
        vs_original_eac_overrun_pct = None

    # 3. 11 项标准成本科目预算 vs 实际偏差（未知科目归入「其他未归类成本」，严禁静默并入软硬件采购）
    budget_items: Dict[str, float] = {spec["name"]: 0.0 for spec in STANDARD_COST_ITEMS}
    if baseline and baseline.cost_items:
        for spec in STANDARD_COST_ITEMS:
            budget_items[spec["name"]] = round(float(baseline.cost_items.get(spec["name"], 0.0) or 0.0), 2)
    elif baseline:
        budget_items["自有员工成本"] = baseline.labor_budget
        budget_items["外协服务费"] = baseline.subcontract_budget
        budget_items["软硬件采购/租赁费"] = baseline.procurement_budget
        budget_items["其他直接费(差旅/招待/交通)"] = baseline.travel_special_budget
        budget_items["税费"] = baseline.indirect_tax_budget

    actual_items: Dict[str, float] = {spec["name"]: 0.0 for spec in STANDARD_COST_ITEMS}
    unmapped_actual_by_cat: Dict[str, float] = {}
    cost_breakdown: Dict[str, float] = {}
    for item in resolved["实际成本"][0]:
        cost_breakdown[item.category] = round(cost_breakdown.get(item.category, 0.0) + item.amount, 2)
        mapped, _ = normalize_cost_category(item.category)
        if mapped in actual_items:
            actual_items[mapped] = round(actual_items[mapped] + item.amount, 2)
        else:
            unmapped_actual_by_cat[item.category] = round(unmapped_actual_by_cat.get(item.category, 0.0) + item.amount, 2)

    cost_structure_variance: List[Dict[str, Any]] = []
    any_item_overrun = False
    for spec in STANDARD_COST_ITEMS:
        name = spec["name"]
        b_amt = round(budget_items.get(name, 0.0), 2)
        a_amt = round(actual_items.get(name, 0.0), 2)
        var_amt = round(a_amt - b_amt, 2)
        var_pct = round((var_amt / b_amt) * 100.0, 1) if b_amt > 0 else (None if a_amt > 0 else 0.0)
        is_over = has_budget and b_amt > 0 and var_amt > 0.01
        if is_over:
            any_item_overrun = True
        if b_amt > 0 or a_amt > 0:
            cost_structure_variance.append(
                {
                    "code": spec["code"],
                    "group": spec["group"],
                    "category": name,
                    "budget": b_amt,
                    "actual": a_amt,
                    "variance": var_amt,
                    "variance_pct": var_pct,
                    "budget_missing": b_amt <= 0 and a_amt > 0,
                    "is_overrun": is_over,
                }
            )

    unmapped_cost_categories: List[Dict[str, Any]] = []
    if unmapped_actual_by_cat:
        total_unmapped = round(sum(unmapped_actual_by_cat.values()), 2)
        for raw_cat, amt in sorted(unmapped_actual_by_cat.items(), key=lambda x: -x[1]):
            unmapped_cost_categories.append({"raw_category": raw_cat, "amount": amt})
        cost_structure_variance.append(
            {
                "code": "9.9",
                "group": "待核对科目",
                "category": UNMAPPED_COST_CATEGORY,
                "budget": 0.0,
                "actual": total_unmapped,
                "variance": total_unmapped,
                "variance_pct": None,
                "budget_missing": True,
                "is_overrun": False,  # 未归类科目不直接认定超支，提示核对归口
            }
        )

    overrun_cats = sorted([x for x in cost_structure_variance if x["is_overrun"]], key=lambda x: -x["variance"])
    top_overrun_category = overrun_cats[0]["category"] if overrun_cats else ("数据不足" if not has_budget else "无超支分项")

    # 4. 独立判定三套口径：实际成本预警 / EAC 预测风险 / 毛利风险
    # (4a) 实际已发生成本预警（确定事实）
    if has_contract and actual_cost > contract_amount:
        cost_assessment_status = "evaluated"
        actual_cost_alert_level = "红"
        actual_cost_alert_label = "实际成本四级红灯（已超合同额）"
    elif not has_budget:
        cost_assessment_status = "data_missing"
        actual_cost_alert_level = "未评估"
        actual_cost_alert_label = "数据不足（缺少目标成本基线，无法评估预算偏差）"
    else:
        cost_assessment_status = "evaluated"
        assert cost_overrun_pct is not None
        actual_overrun = (actual_cost - target_cost) / target_cost * 100
        if actual_overrun > COST_OVERRUN_RED_PCT:
            actual_cost_alert_level = "红"
            actual_cost_alert_label = f"实际成本四级红灯（已超目标成本 +{cost_overrun_pct:.1f}%）"
        elif actual_overrun > COST_OVERRUN_ORANGE_PCT:
            actual_cost_alert_level = "橙"
            actual_cost_alert_label = f"实际成本三级橙灯（已超目标成本 +{cost_overrun_pct:.1f}%）"
        elif actual_overrun > 0 or any_item_overrun:
            actual_cost_alert_level = "黄"
            actual_cost_alert_label = (
                f"实际成本二级黄灯（总成本 +{cost_overrun_pct:.1f}%）"
                if cost_overrun_pct > 0
                else f"实际成本二级黄灯（单项超预算：{top_overrun_category}）"
            )
        else:
            actual_cost_alert_level = "蓝"
            actual_cost_alert_label = "已发生成本受控"

    # (4b) EAC 完工预测风险（预测口径，仅在 ETC 明确提供时评估）
    if not has_budget or not eac_reliable or eac_cost is None or eac_overrun_pct is None:
        eac_forecast_alert_level = "未评估"
        eac_forecast_alert_label = (
            "数据不足（缺少目标预算基线）"
            if not has_budget
            else "数据不足（未提供剩余完工预测 ETC，无法可靠预测完工成本）"
        )
    elif (has_contract and eac_cost > contract_amount) or (eac_cost - target_cost) / target_cost * 100 > COST_OVERRUN_RED_PCT:
        eac_forecast_alert_level = "红"
        eac_forecast_alert_label = f"预测完工红灯（EAC 预计超支 +{eac_overrun_pct:.1f}%）"
    elif (eac_cost - target_cost) / target_cost * 100 > COST_OVERRUN_ORANGE_PCT:
        eac_forecast_alert_level = "橙"
        eac_forecast_alert_label = f"预测完工橙灯（EAC 预计超支 +{eac_overrun_pct:.1f}%）"
    elif eac_overrun_pct > 0:
        eac_forecast_alert_level = "黄"
        eac_forecast_alert_label = f"预测完工黄灯（EAC 预计超支 +{eac_overrun_pct:.1f}%）"
    else:
        eac_forecast_alert_level = "蓝"
        eac_forecast_alert_label = "预计完工成本受控"

    # 综合成本预警（兼容驾驶舱汇总展示：在已评估的实际/预测维度中取高者）
    if actual_cost_alert_level == "未评估" and eac_forecast_alert_level == "未评估":
        cost_alert_level = "未评估"
        cost_alert_label = actual_cost_alert_label
    elif ALERT_SEVERITY[eac_forecast_alert_level] > ALERT_SEVERITY[actual_cost_alert_level]:
        cost_alert_level = eac_forecast_alert_level
        cost_alert_label = eac_forecast_alert_label
    else:
        cost_alert_level = actual_cost_alert_level
        cost_alert_label = actual_cost_alert_label

    # (4c) 毛利风险（独立口径，依赖合同额与可靠 EAC）
    target_gross_profit = round(contract_amount * (project.target_margin_rate / 100.0), 2) if has_contract else 0.0
    collection_rate = round((received_amount / contract_amount) * 100.0, 2) if has_contract else None

    if not has_contract:
        margin_assessment_status = "data_missing"
        estimated_gross_profit: Optional[float] = None
        estimated_margin_rate: Optional[float] = None
        margin_alert, margin_alert_level, margin_status = False, "未评估", "数据不足（缺少合同金额，无法评估毛利）"
    elif not eac_reliable or eac_cost is None:
        # ETC 缺失时不编造完工毛利率；但若已发生成本已超合同额，则可确定已亏损
        if actual_cost > contract_amount:
            margin_assessment_status = "evaluated_floor_loss"
            estimated_gross_profit = round(contract_amount - actual_cost, 2)
            estimated_margin_rate = round((estimated_gross_profit / contract_amount) * 100.0, 2)
            margin_alert, margin_alert_level, margin_status = True, "红", "四级已确认亏损（累计实际成本已超合同额，且尚未含剩余ETC）"
        else:
            margin_assessment_status = "data_missing"
            estimated_gross_profit = None
            estimated_margin_rate = None
            margin_alert, margin_alert_level, margin_status = False, "未评估", "数据不足（未提供 ETC，暂无法可靠预测完工毛利率）"
    else:
        margin_assessment_status = "evaluated"
        estimated_gross_profit = round(contract_amount - eac_cost, 2)
        estimated_margin_rate = round((estimated_gross_profit / contract_amount) * 100.0, 2)
        if estimated_gross_profit < 0:
            margin_alert, margin_alert_level, margin_status = True, "红", "四级预计亏损（毛利率<0%）"
        elif estimated_margin_rate < MARGIN_CRITICAL_FLOOR_PCT:
            margin_alert, margin_alert_level, margin_status = True, "橙", f"低于3%底线（{estimated_margin_rate:.1f}%）"
        elif estimated_margin_rate < project.target_margin_rate:
            margin_alert = True
            margin_alert_level = "黄" if project.low_margin_approved else "橙"
            margin_status = f"低于控制线（{estimated_margin_rate:.1f}% < {project.target_margin_rate:.1f}%）"
            if not project.low_margin_approved:
                margin_status += "，缺低毛利专项审批"
        else:
            margin_alert, margin_alert_level, margin_status = False, "蓝", "毛利健康"

    period_plan = evaluate_period_cost_plan(project, baseline, actual_cost, ref_date)
    if ALERT_SEVERITY[period_plan["alert_level"]] > ALERT_SEVERITY[cost_alert_level]:
        cost_alert_level = period_plan["alert_level"]
        cost_alert_label = "同期计划成本超支"
    abnormal_close = (
        (project.status == "已终止" or bool(settlement and settlement.abnormal_close_approved))
        and actual_cost > 0 and received_amount <= 0
    )
    if abnormal_close:
        cost_alert_level = "红"
        cost_alert_label = "异常关闭项目存在未回收成本"
    loan_eval = evaluate_subcontract_loans(scoped_ledgers, as_of=ref_date)

    # 财务口径 vs 项目经营测算口径利润差额桥（Profit Bridge）
    financial_profit = round(financial_booked_revenue - financial_booked_cost, 2)
    financial_margin_rate = round((financial_profit / financial_booked_revenue) * 100.0, 2) if financial_booked_revenue > 0 else None
    mgmt_revenue = round(contract_amount, 2) if has_contract else recognized_revenue
    mgmt_cost = round(eac_cost, 2) if (eac_reliable and eac_cost is not None) else actual_cost
    mgmt_profit = round(mgmt_revenue - mgmt_cost, 2)
    mgmt_margin_rate = round((mgmt_profit / mgmt_revenue) * 100.0, 2) if mgmt_revenue > 0 else None
    future_revenue_gap = round(mgmt_revenue - financial_booked_revenue, 2)
    etc_for_bridge = round(float(etc_cost), 2) if (eac_reliable and etc_cost is not None) else 0.0
    bridge_items: List[Dict[str, Any]] = []
    if abs(unbooked_revenue) > 0.01:
        bridge_items.append({"item": "业务已确收但财务尚未入账收入", "amount": unbooked_revenue, "direction": "收入口径差"})
    remaining_contract_rev = round(mgmt_revenue - recognized_revenue, 2)
    if has_contract and abs(remaining_contract_rev) > 0.01:
        bridge_items.append({"item": "合同剩余待确收金额", "amount": remaining_contract_rev, "direction": "收入口径差"})
    if abs(incurred_unbooked_cost) > 0.01:
        bridge_items.append({"item": "业务已发生但财务尚未入账成本（含在途采购/未双签分摊）", "amount": -incurred_unbooked_cost, "direction": "成本口径差"})
    if abs(etc_for_bridge) > 0.01:
        bridge_items.append({"item": "预计待发生剩余成本（ETC估算）", "amount": -etc_for_bridge, "direction": "成本估算差"})
    receipt_rows_for_bridge = resolved["回款到账"][0]
    fin_verified_recv = round(
        sum(r.amount for r in receipt_rows_for_bridge if (r.reconciliation_status or "").strip() != "业务已到账待核销"),
        2,
    )
    biz_unreconciled_recv = round(
        sum(r.amount for r in receipt_rows_for_bridge if (r.reconciliation_status or "").strip() == "业务已到账待核销"),
        2,
    )
    dual_profit_view = {
        "financial_basis": {
            "revenue": financial_booked_revenue,
            "cost": financial_booked_cost,
            "profit": financial_profit,
            "margin_rate_pct": financial_margin_rate,
            "label": "财务已入账口径",
        },
        "management_basis": {
            "revenue": mgmt_revenue,
            "cost": mgmt_cost,
            "profit": mgmt_profit,
            "margin_rate_pct": mgmt_margin_rate,
            "eac_included": eac_reliable,
            "label": "项目经营测算口径（含未入账与ETC）" if eac_reliable else "项目经营测算口径（含未入账，缺ETC）",
        },
        "cost_states": {
            "budget_cost": round(target_cost, 2),
            "estimated_cost": round(sum(r.amount for r in cost_rows if _acct_status(r) == "暂估"), 2),
            "financial_booked_cost": financial_booked_cost,
            "incurred_unbooked_cost": incurred_unbooked_cost,
            "total_incurred_cost": actual_cost,
            "etc_cost": etc_cost,
            "eac_cost": eac_cost,
        },
        "revenue_states": {
            "contract_amount": round(contract_amount, 2),
            "financial_booked_revenue": financial_booked_revenue,
            "unbooked_revenue": unbooked_revenue,
            "total_recognized_revenue": recognized_revenue,
        },
        "receivable_reconciliation": {
            "financial_verified_received": fin_verified_recv,
            "business_reported_unreconciled": biz_unreconciled_recv,
            "total_received": received_amount,
        },
        "profit_gap": round(mgmt_profit - financial_profit, 2),
        "future_revenue_gap": future_revenue_gap,
        "bridge_items": bridge_items,
    }

    data_statuses = {
        "initiation": "已确认" if (project.initiation_basis or "").strip() in ("生效合同", "中标通知书", "委托函") else ("待核实" if actual_cost > 0 or (project.contract_no or "").strip() else "数据不足"),
        "contract": "已确认" if has_contract else "数据不足",
        "budget": "已确认" if has_budget else "数据不足",
        "period_plan": "已确认" if period_plan.get("assessment_status") == "evaluated" else "数据不足",
        "actual_cost": "已确认" if has_finance_confirmed_cost and incurred_unbooked_cost <= 0.01 else ("数据冲突" if has_finance_confirmed_cost and incurred_unbooked_cost > 0.01 else ("已填报待确认" if cost_rows else "数据不足")),
        "etc": "已确认" if (settlement and _parse_date(settlement.settlement_completed_date)) else ("已填报待确认" if eac_reliable else "数据不足"),
        "eac": "已确认" if (eac_reliable and settlement and _parse_date(settlement.settlement_completed_date)) else ("已填报待确认" if eac_reliable else "数据不足"),
        "margin": "已确认" if margin_assessment_status == "evaluated" and has_finance_confirmed_cost else ("已填报待确认" if margin_assessment_status in ("evaluated", "evaluated_floor_loss") else "数据不足"),
        "invoice": "已填报待确认" if has_invoice_records else "数据不足",
        "finance_confirmation": "已确认" if (has_finance_confirmed_cost or has_finance_confirmed_rev) and incurred_unbooked_cost <= 0.01 else ("已填报待确认" if (cost_rows or rev_rows) else "数据不足"),
    }

    # 四算联动十节点与五口径毛利对比（第36条 & 第50-52条）
    settled_done = bool(settlement and settlement.settlement_status == "已完成" and _parse_date(settlement.settlement_completed_date))
    final_settle_rev = round(float(settlement.final_revenue or 0.0), 2) if settled_done else None
    final_settle_cost = round(float(settlement.final_cost or 0.0), 2) if settled_done else None
    final_settle_profit = round(final_settle_rev - final_settle_cost, 2) if (final_settle_rev is not None and final_settle_cost is not None) else None
    final_settle_margin = round((final_settle_profit / final_settle_rev) * 100.0, 2) if (final_settle_profit is not None and final_settle_rev and final_settle_rev > 0) else None

    orig_target_profit = round(contract_amount - original_target_cost, 2) if (has_contract and original_target_cost > 0) else None
    orig_target_margin_rate = round((orig_target_profit / contract_amount) * 100.0, 2) if (orig_target_profit is not None and contract_amount > 0) else None
    curr_target_profit = round(contract_amount - target_cost, 2) if (has_contract and has_budget) else None
    curr_target_margin_rate = round((curr_target_profit / contract_amount) * 100.0, 2) if (curr_target_profit is not None and contract_amount > 0) else None

    four_budget_linkage = [
        {"key": "bid_budget", "label": "1. 投标预算", "amount": round(float(project.bid_budget), 2) if project.bid_budget > 0 else None, "data_status": "已确认" if project.bid_budget > 0 else "数据不足", "note": "投标报价阶段预算测算"},
        {"key": "original_target_cost", "label": "2. 原始目标成本", "amount": round(original_target_cost, 2) if original_target_cost > 0 else None, "data_status": "已确认" if original_target_cost > 0 else "数据不足", "note": "首版立项批准目标成本基线(v1)"},
        {"key": "current_target_cost", "label": "3. 当前批准目标成本", "amount": round(target_cost, 2) if has_budget else None, "data_status": data_statuses["budget"], "note": f"较原始基线调整 {baseline_cost_adjustment:+,.2f}" if baseline_adjusted else "未经调整，同原始基线"},
        {"key": "period_planned_cost", "label": "4. 同期计划成本", "amount": period_plan.get("cum_planned_cost_to_date"), "data_status": data_statuses["period_plan"], "note": f"截至 {ref_date.isoformat()} 分期累计计划"},
        {"key": "actual_cost", "label": "5. 实际发生成本", "amount": actual_cost if cost_rows else (0.0 if has_budget else None), "data_status": data_statuses["actual_cost"], "note": f"财务已入账 {financial_booked_cost:,.2f} · 业务未入账 {incurred_unbooked_cost:,.2f}"},
        {"key": "etc_cost", "label": "6. 剩余完工成本(ETC)", "amount": etc_cost, "data_status": data_statuses["etc"], "note": "已决算归零" if settled_done else ("已填报待复核" if eac_reliable else "缺少ETC，不得伪造")},
        {"key": "eac_cost", "label": "7. 预计完工成本(EAC)", "amount": eac_cost, "data_status": data_statuses["eac"], "note": "EAC = 累计实际 + ETC" if eac_reliable else "缺ETC，无法可靠计算"},
        {"key": "recognized_revenue", "label": "8. 收入确认", "amount": recognized_revenue if rev_rows else (0.0 if has_contract else None), "data_status": "已确认" if financial_booked_revenue > 0 and unbooked_revenue <= 0.01 else ("已填报待确认" if rev_rows else "数据不足"), "note": f"财务入账 {financial_booked_revenue:,.2f} · 未入账 {unbooked_revenue:,.2f}"},
        {"key": "final_settlement", "label": "9. 项目决算成本", "amount": final_settle_cost, "data_status": "已确认" if settled_done else ("不适用" if project.status in ("商机筹备", "已立项执行") else "数据不足"), "note": f"决算收入 {final_settle_rev:,.2f}" if final_settle_rev is not None else "尚未完成项目决算"},
        {"key": "final_profit", "label": "10. 最终经营成果", "amount": final_settle_profit, "data_status": "已确认" if settled_done else ("不适用" if project.status in ("商机筹备", "已立项执行") else "数据不足"), "note": f"决算毛利率 {final_settle_margin}%" if final_settle_margin is not None else "待决算核定最终利润"},
    ]

    five_margin_views = {
        "original_target": {"label": "原始计划毛利", "profit": orig_target_profit, "margin_rate_pct": orig_target_margin_rate, "data_status": "已确认" if orig_target_profit is not None else "数据不足"},
        "current_target": {"label": "当前批准目标毛利", "profit": curr_target_profit, "margin_rate_pct": curr_target_margin_rate, "data_status": "已确认" if curr_target_profit is not None else "数据不足"},
        "estimated_eac": {"label": "当前预计完工毛利", "profit": estimated_gross_profit, "margin_rate_pct": estimated_margin_rate, "data_status": data_statuses["margin"]},
        "financial_booked": {"label": "财务账面毛利", "profit": financial_profit if (rev_rows or cost_rows) else None, "margin_rate_pct": financial_margin_rate, "data_status": data_statuses["finance_confirmation"]},
        "final_settlement": {"label": "最终决算利润", "profit": final_settle_profit, "margin_rate_pct": final_settle_margin, "data_status": "已确认" if settled_done else ("不适用" if project.status in ("商机筹备", "已立项执行") else "数据不足")},
    }

    # 可核对、不重复计算的利润变化归因（基于 原始目标成本 vs 当前实际+ETC）
    orig_budget_items: Dict[str, float] = {spec["name"]: 0.0 for spec in STANDARD_COST_ITEMS}
    if orig_bl and orig_bl.cost_items:
        for spec in STANDARD_COST_ITEMS:
            orig_budget_items[spec["name"]] = round(float(orig_bl.cost_items.get(spec["name"], 0.0) or 0.0), 2)
    elif orig_bl:
        orig_budget_items["自有员工成本"] = orig_bl.labor_budget
        orig_budget_items["外协服务费"] = orig_bl.subcontract_budget
        orig_budget_items["软硬件采购/租赁费"] = orig_bl.procurement_budget
        orig_budget_items["其他直接费(差旅/招待/交通)"] = orig_bl.travel_special_budget
        orig_budget_items["税费"] = orig_bl.indirect_tax_budget
    orig_sum_items = round(sum(orig_budget_items.values()), 2)
    if original_target_cost > 0 and abs(orig_sum_items - original_target_cost) > 0.01:
        orig_budget_items["不可预见预备费"] = round(orig_budget_items["不可预见预备费"] + (original_target_cost - orig_sum_items), 2)

    def _group_cost(imap: Dict[str, float], extra: float = 0.0) -> Dict[str, float]:
        labor_v = round(imap.get("自有员工成本", 0.0) + imap.get("劳务派遣成本", 0.0), 2)
        sub_v = round(imap.get("外协服务费", 0.0), 2)
        proc_v = round(imap.get("软硬件采购/租赁费", 0.0), 2)
        total_v = round(sum(imap.values()) + extra, 2)
        other_v = round(total_v - labor_v - sub_v - proc_v, 2)
        return {"labor": labor_v, "subcontract": sub_v, "procurement": proc_v, "other": other_v, "total": total_v}

    orig_grp = _group_cost(orig_budget_items)
    act_grp = _group_cost(actual_items, sum(unmapped_actual_by_cat.values()))
    if eac_reliable and etc_cost is not None and orig_target_profit is not None and estimated_gross_profit is not None:
        vs_orig_delta = round(estimated_gross_profit - orig_target_profit, 2)
        vs_curr_delta = round(estimated_gross_profit - curr_target_profit, 2) if curr_target_profit is not None else None
        factors = [
            {"key": "labor_cost", "label": "人工成本变化（相对原始预算）", "impact_amount": round(-(act_grp["labor"] - orig_grp["labor"]), 2), "detail": f"实际 {act_grp['labor']:,.2f} vs 原预算 {orig_grp['labor']:,.2f}"},
            {"key": "subcontract_cost", "label": "分包成本变化（相对原始预算）", "impact_amount": round(-(act_grp["subcontract"] - orig_grp["subcontract"]), 2), "detail": f"实际 {act_grp['subcontract']:,.2f} vs 原预算 {orig_grp['subcontract']:,.2f}"},
            {"key": "procurement_cost", "label": "采购成本变化（相对原始预算）", "impact_amount": round(-(act_grp["procurement"] - orig_grp["procurement"]), 2), "detail": f"实际 {act_grp['procurement']:,.2f} vs 原预算 {orig_grp['procurement']:,.2f}"},
            {"key": "other_cost", "label": "其他直接/间接及未归类成本变化", "impact_amount": round(-(act_grp["other"] - orig_grp["other"]), 2), "detail": f"实际 {act_grp['other']:,.2f} vs 原预算 {orig_grp['other']:,.2f}"},
            {"key": "etc_estimate", "label": "剩余完工成本估计(ETC)扣减", "impact_amount": round(-float(etc_cost), 2), "detail": f"预计剩余投入 {float(etc_cost):,.2f}"},
        ]
        recon_sum = round(sum(f["impact_amount"] for f in factors), 2)
        if abs(recon_sum - vs_orig_delta) > 0.001:
            factors.append({"key": "residual_rounding", "label": "合同/四舍五入尾差调整", "impact_amount": round(vs_orig_delta - recon_sum, 2), "detail": "保证分项归因严格可核对"})
        reconciled_ok = abs(sum(f["impact_amount"] for f in factors) - vs_orig_delta) <= 0.02
    else:
        vs_orig_delta = None
        vs_curr_delta = None
        factors = []
        reconciled_ok = False

    profit_attribution = {
        "reconcilable": reconciled_ok,
        "vs_original_profit_delta": vs_orig_delta,
        "vs_current_profit_delta": vs_curr_delta,
        "vs_prev_snapshot_profit_delta": None,
        "factors": factors,
        "non_additive_disclosures": [
            {"key": "baseline_budget_adjustment", "label": "批准预算基线调整（非经营改善）", "amount": baseline_cost_adjustment, "note": "仅改变考核基准，不代表成本真实压降" if baseline_adjusted else "无调整"},
            {"key": "revenue_recognition_diff", "label": "未确认合同收入差额", "amount": round(max(0.0, contract_amount - recognized_revenue), 2) if has_contract else None, "note": "合同额与累计已确认收入之差"},
            {"key": "financial_unbooked_cost", "label": "财务尚未入账成本（时间性差异）", "amount": incurred_unbooked_cost, "note": "业务已发生但尚未入财务账，已计入经营实际成本，不重复计算"},
            {"key": "financial_unbooked_revenue", "label": "财务尚未入账收入（时间性差异）", "amount": unbooked_revenue, "note": "业务已确收但尚未入财务账"},
        ],
    }

    return {
        "rule_version": RULE_ENGINE_VERSION,
        "as_of_date": ref_date.isoformat(),
        "excluded_future_ledger_count": excluded_future_count,
        "ledger_coverage": {
            kind: {"cutoff": cutoff, "superseded_flow_count": count}
            for kind, (_, cutoff, count) in resolved.items() if cutoff
        },
        "superseded_flow_count": sum(item[2] for item in resolved.values()),
        "trust_summary": trust_summary,
        "data_statuses": data_statuses,
        "four_budget_linkage": four_budget_linkage,
        "five_margin_views": five_margin_views,
        "profit_attribution": profit_attribution,
        "has_invoice_records": has_invoice_records,
        "reported_only_dimensions": [key for key, levels in trust_levels.items() if levels == {"填报数据"}],
        "period_plan": period_plan,
        "bid_budget": project.bid_budget,
        "abnormal_close_cost_risk": abnormal_close,
        "contract_amount_excl_tax": project.contract_amount_excl_tax,
        "margin_calculation_basis": "按含税合同额与全成本（含 4.2 税费）测算"
            + (f"；不含税合同额参考 ¥{project.contract_amount_excl_tax:,.2f}" if project.contract_amount_excl_tax else ""),
        "contract_amount": round(contract_amount, 2),
        "has_contract": has_contract,
        "target_cost": round(target_cost, 2),
        "has_budget": has_budget,
        "original_target_cost": round(original_target_cost, 2),
        "baseline_cost_adjustment": baseline_cost_adjustment,
        "baseline_adjusted": baseline_adjusted,
        "actual_cost": actual_cost,
        "etc_cost": etc_cost,
        "eac_cost": eac_cost,
        "eac_reliable": eac_reliable,
        "cost_assessment_status": cost_assessment_status,
        "cost_variance": cost_variance if cost_variance is not None else 0.0,
        "cost_variance_nullable": cost_variance,
        "eac_variance": eac_variance if eac_variance is not None else 0.0,
        "eac_variance_nullable": eac_variance,
        "cost_overrun_pct": cost_overrun_pct if cost_overrun_pct is not None else 0.0,
        "cost_overrun_pct_nullable": cost_overrun_pct,
        "eac_overrun_pct": eac_overrun_pct if eac_overrun_pct is not None else 0.0,
        "eac_overrun_pct_nullable": eac_overrun_pct,
        "vs_original_cost_overrun_pct": vs_original_cost_overrun_pct,
        "vs_original_eac_overrun_pct": vs_original_eac_overrun_pct,
        "actual_cost_alert_level": actual_cost_alert_level,
        "actual_cost_alert_label": actual_cost_alert_label,
        "eac_forecast_alert_level": eac_forecast_alert_level,
        "eac_forecast_alert_label": eac_forecast_alert_label,
        "cost_alert_level": cost_alert_level,
        "cost_alert_label": cost_alert_label,
        "recognized_revenue": recognized_revenue,
        "invoiced_amount": invoiced_amount,
        "invoiced_amount_nullable": invoiced_amount if has_invoice_records else None,
        "received_amount": received_amount,
        "cash_outflow_amount": cash_outflow_amount,
        "net_cash_flow": round(received_amount - cash_outflow_amount, 2),
        "cash_gap": round(max(0.0, cash_outflow_amount - received_amount), 2),
        "uncollected_amount": round(max(0.0, contract_amount - received_amount), 2) if has_contract else 0.0,
        "uncollected_amount_nullable": round(max(0.0, contract_amount - received_amount), 2) if has_contract else None,
        "collection_rate_pct": collection_rate if collection_rate is not None else 0.0,
        "collection_rate_reliable": collection_rate is not None,
        "projected_total_cost": eac_cost if eac_reliable and eac_cost is not None else actual_cost,
        "estimated_gross_profit": estimated_gross_profit if estimated_gross_profit is not None else 0.0,
        "estimated_gross_profit_nullable": estimated_gross_profit,
        "estimated_gross_profit_reliable": estimated_gross_profit is not None,
        "target_gross_profit": target_gross_profit,
        "estimated_margin_rate": estimated_margin_rate if estimated_margin_rate is not None else 0.0,
        "estimated_margin_rate_nullable": estimated_margin_rate,
        "estimated_margin_reliable": estimated_margin_rate is not None,
        "target_margin_rate": project.target_margin_rate,
        "realized_gross_profit": round(recognized_revenue - actual_cost, 2),
        "margin_assessment_status": margin_assessment_status,
        "margin_alert": margin_alert,
        "margin_alert_level": margin_alert_level,
        "margin_status": margin_status,
        "cost_breakdown": cost_breakdown,
        "cost_structure_variance": cost_structure_variance,
        "unmapped_cost_categories": unmapped_cost_categories,
        "top_overrun_category": top_overrun_category,
        "subcontract_loan": loan_eval,
        "dual_profit_view": dual_profit_view,
        "contract_amount_conflict": contract_amount_conflict,
    }
