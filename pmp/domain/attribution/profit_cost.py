"""归因链 A：单项目利润与成本 5 层归因（多合同、跨期、存货敞口、隐性负债、超付、缺补协）。"""

from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta
from typing import Any, Dict, List, Optional, Tuple

from pmp.domain.config import (
    ALERT_SEVERITY,
    CHURN_ALERT_PCT,
    STAGNANT_SNAPSHOT_THRESHOLD,
    normalize_cost_category,
)
from pmp.domain.models import (
    BaselinePlan,
    ChangeAndRiskRecord,
    Contract,
    CostAndCashLedger,
    EvidenceItem,
    InvoiceTracking,
    LaborAllocation,
    Project,
    SettlementAndCloseout,
    TimesheetEntry,
)
from pmp.domain.rules import _parse_date, effective_ledgers_for_type, filter_ledgers_as_of

from pmp.domain.attribution.common import _fmt_wan, _make_finding, _ym_diff


def evaluate_profit_and_cost_attribution(
    project: Project,
    baseline: Optional[BaselinePlan],
    ledgers: List[CostAndCashLedger],
    contracts: List[Contract],
    changes_risks: List[ChangeAndRiskRecord],
    settlement: Optional[SettlementAndCloseout],
    cost_eval: Dict[str, Any],
    schedule_eval: Dict[str, Any],
    as_of: date,
    *,
    program_group_consolidation: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """归因链 A：多合同拆分、跨期失真、无合同/长期未确权存货、隐性负债/超付/缺补协。"""
    findings: List[Dict[str, Any]] = []
    scoped, _ = filter_ledgers_as_of(ledgers, as_of)
    cost_rows = effective_ledgers_for_type(scoped, "实际成本")[0]
    rev_rows = effective_ledgers_for_type(scoped, "收入确认")[0]
    cash_out_rows = effective_ledgers_for_type(scoped, "现金支出")[0]

    actual_cost = float(cost_eval.get("actual_cost", 0.0) or 0.0)
    target_cost = float(cost_eval.get("target_cost", 0.0) or 0.0)
    contract_amount = float(cost_eval.get("contract_amount", 0.0) or 0.0)
    recognized_revenue = float(cost_eval.get("recognized_revenue", 0.0) or 0.0)
    received_amount = float(cost_eval.get("received_amount", 0.0) or 0.0)
    cash_outflow = float(cost_eval.get("cash_outflow_amount", 0.0) or 0.0)

    # A1. 单项目内多合同成本/收入拆解 + 项目群并表对照
    contract_map = {c.id: c for c in contracts if c.id is not None}
    by_contract: Dict[str, Dict[str, Any]] = {}
    unassigned_contract_cost = 0.0
    if len(contracts) >= 2:
        for c in contracts:
            by_contract[str(c.id)] = {
                "contract_id": c.id,
                "contract_no": c.contract_no,
                "contract_type": c.contract_type,
                "title": c.title,
                "amount": float(c.amount),
                "cost": 0.0,
                "revenue": 0.0,
            }
        for r in cost_rows:
            if r.contract_id and str(r.contract_id) in by_contract:
                by_contract[str(r.contract_id)]["cost"] = round(
                    by_contract[str(r.contract_id)]["cost"] + float(r.amount), 2
                )
            else:
                unassigned_contract_cost = round(unassigned_contract_cost + float(r.amount), 2)
        for r in rev_rows:
            if r.contract_id and str(r.contract_id) in by_contract:
                by_contract[str(r.contract_id)]["revenue"] = round(
                    by_contract[str(r.contract_id)]["revenue"] + float(r.amount), 2
                )

    scope_margin_delta_pct = 0.0
    group_margin_rate: Optional[float] = None
    if program_group_consolidation and program_group_consolidation.get("project_count", 0) >= 2:
        group_margin_rate = program_group_consolidation.get("group_margin_rate_pct")
        proj_margin = cost_eval.get("estimated_margin_rate")
        if group_margin_rate is not None and proj_margin is not None and cost_eval.get("estimated_margin_reliable") and cost_eval.get("has_contract"):
            scope_margin_delta_pct = round(abs(float(proj_margin) - float(group_margin_rate)), 2)

    if (len(contracts) >= 2 and unassigned_contract_cost > 0) or scope_margin_delta_pct >= 10.0:
        parts = []
        if scope_margin_delta_pct >= 10.0 and group_margin_rate is not None:
            parts.append(
                f"单项目预计毛利率 {cost_eval.get('estimated_margin_rate'):.2f}% vs 项目群「{project.program_group}」合并毛利率 {group_margin_rate:.2f}%（差额 {scope_margin_delta_pct:.2f} 个百分点）"
            )
        if unassigned_contract_cost > 0:
            parts.append(f"存在未归属到具体合同的共享成本 {_fmt_wan(unassigned_contract_cost)}")
        findings.append(
            _make_finding(
                "profit:multi_contract_scope_gap",
                "利润归因",
                "橙" if scope_margin_delta_pct >= 20.0 else "黄",
                "多合同 / 项目群核算口径差异显著",
                "；".join(parts) + "。",
                "单合同盈亏可能因共享成本分摊或关联增补合同未并表而出现极端波动，易引发跨部门利润争议。",
                "比较单项目毛利率与同 program_group 合并毛利率，并统计多合同项目中 contract_id 为空的共享成本。",
                "《销售项目管理办法》第36条、第50条",
                [
                    "核对同项目群各关联合同的成本分摊边界，明确单项目考核与项目群并表复盘口径。",
                    "将未归属共享成本按受益比例拆分至对应主合同或补充协议。",
                ],
                impact_amount=unassigned_contract_cost,
                impact_metric_value=scope_margin_delta_pct,
                risk_nature="口径归因提示",
            )
        )

    # A2. 跨期成本配比失真
    cross_period_rows: List[Dict[str, Any]] = []
    cross_period_cost = 0.0
    cross_quarter_cost = 0.0
    for r in cost_rows:
        sp = (r.service_period or "").strip()[:7]
        occ_ym = (r.occurred_date or "").strip()[:7]
        if sp and occ_ym and sp != occ_ym:
            months_gap = _ym_diff(sp, occ_ym)
            amt = float(r.amount)
            cross_period_cost = round(cross_period_cost + amt, 2)
            if months_gap >= 3:
                cross_quarter_cost = round(cross_quarter_cost + amt, 2)
            cross_period_rows.append({
                "ledger_id": r.id,
                "category": r.category,
                "amount": amt,
                "service_period": sp,
                "booked_period": occ_ym,
                "months_gap": months_gap,
            })
    booked_by_month: Dict[str, float] = defaultdict(float)
    service_by_month: Dict[str, float] = defaultdict(float)
    for r in cost_rows:
        amt = float(r.amount or 0.0)
        occ_ym = (r.occurred_date or "").strip()[:7]
        sp_ym = (r.service_period or "").strip()[:7] or occ_ym
        if occ_ym:
            booked_by_month[occ_ym] = round(booked_by_month[occ_ym] + amt, 2)
        if sp_ym:
            service_by_month[sp_ym] = round(service_by_month[sp_ym] + amt, 2)
    all_cp_months = sorted(set(booked_by_month.keys()) | set(service_by_month.keys()))
    cross_period_monthly_comparison = [
        {
            "month": ym,
            "booked_amount": round(booked_by_month.get(ym, 0.0), 2),
            "service_amount": round(service_by_month.get(ym, 0.0), 2),
            "delta": round(service_by_month.get(ym, 0.0) - booked_by_month.get(ym, 0.0), 2),
        }
        for ym in all_cp_months
    ] if cross_period_cost > 0 else []
    cross_period_ratio_pct = round((cross_period_cost / actual_cost) * 100.0, 2) if actual_cost > 0 else 0.0
    if cross_period_cost > 0 and (cross_period_ratio_pct >= 15.0 or cross_quarter_cost >= 100_000.0):
        findings.append(
            _make_finding(
                "cost:cross_period_distortion",
                "成本归因",
                "黄",
                f"跨期成本入账占比 {cross_period_ratio_pct:.1f}%（{_fmt_wan(cross_period_cost)}）",
                f"共有 {len(cross_period_rows)} 笔成本的实际业务归属期与记账月份不一致，合计 {_fmt_wan(cross_period_cost)}（其中跨季 >=3 个月 {_fmt_wan(cross_quarter_cost)}）。",
                "跨期集中补录会导致单月成本和利润率剧烈失真，掩盖真实成本燃尽斜率。",
                "识别 service_period != occurred_date[:7] 的成本流水；占比 >=15% 或跨季金额 >=10万元触发预警。",
                "《销售项目管理办法》第31–32条、第36条",
                [
                    "按业务实际发生月份重排成本分布，核查是否存在延迟报账或集中冲账。",
                ],
                impact_amount=cross_period_cost,
                impact_metric_value=cross_period_ratio_pct,
                risk_nature="口径归因提示",
            )
        )

    # A4. 死存货 / 长期未确权成本敞口
    effective_main_contracts = [
        c for c in contracts if c.contract_type == "主合同" and c.status == "已生效"
    ]
    has_effective_contract = bool(
        effective_main_contracts
        or (project.contract_no or "").strip()
        or project.initiation_basis in ("生效合同", "中标通知书", "委托函")
    )
    uncontracted_spend = round(max(actual_cost, cash_outflow), 2)
    is_uncontracted_stage = (project.status == "商机筹备" or contract_amount <= 0.0)
    uncontracted_inventory_amount = uncontracted_spend if (not has_effective_contract and is_uncontracted_stage and uncontracted_spend >= 50_000.0) else 0.0
    if uncontracted_inventory_amount > 0:
        findings.append(
            _make_finding(
                "inventory:uncontracted_cost",
                "存货与垫资风险",
                "红",
                f"无合同死存货敞口 {_fmt_wan(uncontracted_inventory_amount)}",
                f"项目尚未取得生效主合同、中标通知书或委托函，但已累计发生实质性成本/支出 {_fmt_wan(uncontracted_inventory_amount)}。",
                "若合同最终无法签署或被大幅压价，已投入成本将直接沉淀为死存货并形成全额亏损减值。",
                "无有效合同依据且 max(累计实际成本, 现金支出) >= 5万元。",
                "《销售项目管理办法》第7条",
                [
                    "立即暂停非必要新增外协与采购支出，要求销售限期明确签约时间表。",
                    "评估已投入人天与软硬件能否复用到其他有约项目以止损。",
                ],
                impact_amount=uncontracted_inventory_amount,
                impact_metric_value=uncontracted_inventory_amount,
                supervision_level="总办会/项目管理部督办",
            )
        )

    unconfirmed_inventory_amount = round(max(0.0, actual_cost - recognized_revenue), 2)
    last_confirm_dates = [
        _parse_date(r.occurred_date) for r in rev_rows if float(r.amount) > 0 and _parse_date(r.occurred_date)
    ]
    if settlement:
        for dt_str in (settlement.pre_acceptance_date, settlement.final_acceptance_date):
            parsed = _parse_date(dt_str)
            if parsed and parsed <= as_of:
                last_confirm_dates.append(parsed)
    if not last_confirm_dates and cost_rows:
        cost_dates = [_parse_date(r.occurred_date) for r in cost_rows if _parse_date(r.occurred_date)]
        ref_inv_start = min(cost_dates) if cost_dates else None
    else:
        ref_inv_start = max(last_confirm_dates) if last_confirm_dates else None
    inventory_aged_days = (as_of - ref_inv_start).days if ref_inv_start and as_of >= ref_inv_start else 0

    aged_unconfirmed_flag = bool(
        unconfirmed_inventory_amount >= 200_000.0
        and project.status not in ("已关闭", "已终止")
        and ((target_cost > 0 and actual_cost > target_cost * 0.5) or inventory_aged_days > 90)
    )
    if aged_unconfirmed_flag:
        lvl = "红" if (unconfirmed_inventory_amount >= 1_000_000.0 or inventory_aged_days >= 180) else "橙"
        findings.append(
            _make_finding(
                "inventory:aged_unconfirmed_cost",
                "存货与垫资风险",
                lvl,
                f"长期未确权存货 {_fmt_wan(unconfirmed_inventory_amount)}（滞留 {inventory_aged_days} 天）",
                f"累计实际成本 {_fmt_wan(actual_cost)}，但累计确认收入仅 {_fmt_wan(recognized_revenue)}，未确权成本敞口达 {_fmt_wan(unconfirmed_inventory_amount)}（距最近确收/验收 {inventory_aged_days} 天）。",
                "大量投入停留在在产品/未确权存货状态，年底审计或客户变更时极易集中爆雷减值。",
                "实际成本 - 确认收入 >= 20万元，且（已消耗超目标成本 50% 或超 90 天无新增确收/验收）。",
                "《销售项目管理办法》第36条、第46–48条",
                [
                    "核查是否存在已交付未签验收单的阶段成果，加快推进阶段验收与收入确认。",
                    "排查是否存在无法向客户结算的隐性返工成本。",
                ],
                impact_amount=unconfirmed_inventory_amount,
                impact_metric_value=float(inventory_aged_days),
                supervision_level="项目管理部/财资部督办",
            )
        )

    # A5-1. 在途未结算成本（成本低报）探测
    sub_contracts = [c for c in contracts if c.contract_type == "分包合同" and c.status == "已生效"]
    sub_contract_total = round(sum(float(c.amount) for c in sub_contracts), 2)
    sub_proc_budget = float(baseline.subcontract_budget + baseline.procurement_budget) if baseline else 0.0
    sub_proc_actual = round(
        sum(
            float(r.amount)
            for r in cost_rows
            if normalize_cost_category(r.category)[0] in ("外协服务费", "软硬件采购/租赁费")
        ),
        2,
    )
    has_unbooked_accrual = any(
        (r.accounting_status or "") in ("已发生未入账", "已结算未入账", "暂估") for r in cost_rows
    )
    # 进度比例：取工期进度或里程碑平均进度
    ms_list = schedule_eval.get("milestones") or []
    ms_progress_vals = [
        100.0 if m.get("status") == "已完成" else float(m.get("progress_pct") or 0.0)
        for m in ms_list
    ]
    avg_ms_progress = (sum(ms_progress_vals) / len(ms_progress_vals)) if ms_progress_vals else 0.0
    dur_planned = int(schedule_eval.get("planned_duration_days") or 0)
    dur_elapsed = int(schedule_eval.get("actual_elapsed_days") or 0)
    dur_progress = (dur_elapsed / dur_planned * 100.0) if dur_planned > 0 else 0.0
    effective_progress_pct = round(max(avg_ms_progress, dur_progress), 1)

    denom_budget = sub_contract_total if (target_cost > 0 and sub_contract_total >= target_cost * 0.25) else (
        sub_proc_budget if (target_cost > 0 and sub_proc_budget >= target_cost * 0.30) else 0.0
    )
    suspected_unsettled_liability = bool(
        denom_budget > 0
        and effective_progress_pct >= 60.0
        and sub_proc_actual < denom_budget * 0.20
        and not has_unbooked_accrual
        and project.status in ("已立项执行", "验收中", "决算中")
    )
    if suspected_unsettled_liability:
        findings.append(
            _make_finding(
                "cost:suspected_unsettled_liability",
                "成本归因",
                "橙",
                "疑似存在在途未结算采购/外协隐性负债",
                f"项目进度已达 {effective_progress_pct:.1f}%，采购与外协预算/分包合同额达 {_fmt_wan(denom_budget)}，但对应科目已入账成本仅 {_fmt_wan(sub_proc_actual)} 且无暂估/未入账记录。",
                "供应商可能已实际履约但尚未开票结算，导致当前账面成本偏低、毛利虚高。",
                "分包合同占比>=25%或采购外协预算占比>=30%，进度>=60%，对应入账成本<20%且无暂估/未入账记录。",
                "《销售项目管理办法》第36条、第37条",
                [
                    "核对已到货软硬件与外协工作量，及时补录暂估或「已发生未入账」成本。",
                ],
                impact_amount=round(denom_budget - sub_proc_actual, 2),
                impact_metric_value=effective_progress_pct,
                risk_nature="待核实线索",
            )
        )

    # A5-2. 分包“背靠背”超付预警（第 27 条）
    sub_cash_paid = round(
        sum(float(r.amount) for r in cash_out_rows if r.category in ("外协付款", "采购付款")), 2
    )
    loan_outstanding = float((cost_eval.get("subcontract_loan") or {}).get("outstanding_loan_amount", 0.0) or 0.0)
    sub_paid_ratio = (sub_cash_paid / sub_contract_total * 100.0) if sub_contract_total > 0 else 0.0
    cust_recv_ratio = (received_amount / contract_amount * 100.0) if contract_amount > 0 else 0.0
    ahead_gap_pct = round(sub_paid_ratio - cust_recv_ratio, 1)
    if sub_contract_total > 0 and contract_amount > 0 and ahead_gap_pct >= 25.0 and loan_outstanding <= 0.01:
        findings.append(
            _make_finding(
                "subcontract:ahead_of_collection",
                "资金风险",
                "橙",
                f"分包付款超前客户回款 {ahead_gap_pct:.1f} 个百分点（未走分包借款）",
                f"分包/外协现金付款比例已达 {sub_paid_ratio:.1f}%（{_fmt_wan(sub_cash_paid)} / {_fmt_wan(sub_contract_total)}），但客户回款比例仅 {cust_recv_ratio:.1f}%，且无合规分包借款记录。",
                "违背分包“背靠背”收付原则，形成实质性垫资与资金占用风险。",
                "分包付款比例 - 客户回款比例 >= 25个百分点 且 未走分包借款流程。",
                "《销售项目管理办法》第27条",
                [
                    "核查分包付款是否已取得专项垫资审批或补办分包借款手续。",
                    "后续分包节点严格按客户回款节奏执行背靠背支付。",
                ],
                impact_amount=round(max(0.0, sub_cash_paid - sub_contract_total * (cust_recv_ratio / 100.0)), 2),
                impact_metric_value=ahead_gap_pct,
            )
        )

    # A5-3. 重大/重要变更缺补充协议预警（第 12 条）
    has_supplement_contract = any(
        c.contract_type == "补充协议" and c.status != "已终止" for c in contracts
    )
    overdue_suppl_changes = []
    if not has_supplement_contract:
        for ch in changes_risks:
            if (
                ch.record_type == "变更申请"
                and ch.approval_status == "已批准"
                and ch.change_level in ("重要变更", "重大变更")
                and float(ch.impact_budget_delta or 0.0) > 0
            ):
                ch_dt = _parse_date(ch.updated_at or ch.occurred_date or ch.created_at)
                if ch_dt and (as_of - ch_dt).days > 30:
                    overdue_suppl_changes.append(ch)
    if overdue_suppl_changes:
        delta_sum = round(sum(float(c.impact_budget_delta) for c in overdue_suppl_changes), 2)
        titles = "、".join(c.title for c in overdue_suppl_changes[:2])
        findings.append(
            _make_finding(
                "change:missing_supplement_contract",
                "合同与变更",
                "橙" if any(c.change_level == "重大变更" for c in overdue_suppl_changes) else "黄",
                f"已批重要/重大变更超 30 天未签补充协议（{len(overdue_suppl_changes)} 项）",
                f"变更「{titles}」已批准且预算调增 {_fmt_wan(delta_sum)}，但批准已超 30 天仍未在合同台账查到对应补充协议。",
                "成本基线已扩大但缺少客户签章的补充协议，后续结算可能被甲方拒认并导致毛利下滑。",
                "已批准重要/重大增项变更距今 >30天 且 contracts 表无补充协议记录。",
                "《销售项目管理办法》第12条",
                [
                    "要求销售与项目经理跟进客户签署正式补充协议并登记至合同台账。",
                ],
                impact_amount=delta_sum,
                impact_metric_value=float(len(overdue_suppl_changes)),
            )
        )

    return {
        "by_contract": list(by_contract.values()),
        "unassigned_contract_cost": unassigned_contract_cost,
        "program_group": project.program_group,
        "program_group_margin_pct": group_margin_rate,
        "scope_margin_delta_pct": scope_margin_delta_pct,
        "cross_period_cost": cross_period_cost,
        "cross_period_ratio_pct": cross_period_ratio_pct,
        "cross_quarter_cost": cross_quarter_cost,
        "cross_period_items": cross_period_rows,
        "cross_period_monthly_comparison": cross_period_monthly_comparison,
        "uncontracted_inventory_amount": uncontracted_inventory_amount,
        "unconfirmed_inventory_amount": unconfirmed_inventory_amount,
        "inventory_aged_days": inventory_aged_days,
        "aged_unconfirmed_flag": aged_unconfirmed_flag,
        "suspected_unsettled_liability": suspected_unsettled_liability,
        "subcontract_ahead_gap_pct": ahead_gap_pct if sub_contract_total > 0 else 0.0,
        "findings": findings,
    }
