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

    contract_amount = float(project.contract_amount or 0.0)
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
    financial_booked_cost = round(sum(r.amount for r in cost_rows if _acct_status(r) == "财务已入账"), 2)
    incurred_unbooked_cost = round(sum(r.amount for r in cost_rows if _acct_status(r) != "财务已入账"), 2)
    financial_booked_revenue = round(sum(r.amount for r in rev_rows if _acct_status(r) == "财务已入账"), 2)
    unbooked_revenue = round(sum(r.amount for r in rev_rows if _acct_status(r) != "财务已入账"), 2)
    cash_outflow_amount = round(totals["现金支出"] + sum(
        row.amount for row in scoped_ledgers if row.entry_type == "分包借款"
    ), 2)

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
                    "variance_pct": var_pct if var_pct is not None else 100.0,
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
                "variance_pct": 100.0,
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
        "eac_variance": eac_variance if eac_variance is not None else 0.0,
        "cost_overrun_pct": cost_overrun_pct if cost_overrun_pct is not None else 0.0,
        "eac_overrun_pct": eac_overrun_pct if eac_overrun_pct is not None else 0.0,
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
        "received_amount": received_amount,
        "cash_outflow_amount": cash_outflow_amount,
        "net_cash_flow": round(received_amount - cash_outflow_amount, 2),
        "cash_gap": round(max(0.0, cash_outflow_amount - received_amount), 2),
        "uncollected_amount": round(max(0.0, contract_amount - received_amount), 2) if has_contract else 0.0,
        "collection_rate_pct": collection_rate if collection_rate is not None else 0.0,
        "collection_rate_reliable": collection_rate is not None,
        "projected_total_cost": eac_cost if eac_reliable and eac_cost is not None else actual_cost,
        "estimated_gross_profit": estimated_gross_profit if estimated_gross_profit is not None else 0.0,
        "estimated_gross_profit_reliable": estimated_gross_profit is not None,
        "target_gross_profit": target_gross_profit,
        "estimated_margin_rate": estimated_margin_rate if estimated_margin_rate is not None else 0.0,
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
    }
