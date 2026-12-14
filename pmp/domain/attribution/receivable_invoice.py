"""归因链 B：回款双口径对账桥、发票 5 级流转卡点与营业收现率虚绿校验。"""

from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta
from typing import Any, Dict, List, Optional, Tuple

from pmp.domain.config import (
    ALERT_SEVERITY,
    CHURN_ALERT_PCT,
    STAGNANT_SNAPSHOT_THRESHOLD,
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
from pmp.domain.payment_nodes import find_payment_node

from pmp.domain.attribution.common import _fmt_wan, _make_finding


def evaluate_receivable_and_invoice_attribution(
    project: Project,
    ledgers: List[CostAndCashLedger],
    invoices: List[InvoiceTracking],
    settlement: Optional[SettlementAndCloseout],
    cost_eval: Dict[str, Any],
    receivable_eval: Dict[str, Any],
    as_of: date,
    *,
    schedule_eval: Optional[Dict[str, Any]] = None,
    contract_numbers: Optional[Dict[int, str]] = None,
) -> Dict[str, Any]:
    """归因链 B：回款核销对账桥、发票流转卡点定位与营业收现率虚绿反直觉校验。"""
    findings: List[Dict[str, Any]] = []
    nodes = receivable_eval.get("items") or []
    contract_numbers = contract_numbers or {}
    scoped, _ = filter_ledgers_as_of(ledgers, as_of)
    receipt_rows = effective_ledgers_for_type(scoped, "回款到账")[0]

    # B1. 回款双口径拆分：财务已核销 vs 业务已到账待核销
    financial_verified_received = 0.0
    business_reported_unreconciled = 0.0
    unreconciled_items: List[Dict[str, Any]] = []
    for r in receipt_rows:
        amt = float(r.amount or 0.0)
        rs = (r.reconciliation_status or "").strip()
        if rs == "业务已到账待核销":
            business_reported_unreconciled = round(business_reported_unreconciled + amt, 2)
            unreconciled_items.append({
                "ledger_id": r.id,
                "occurred_date": r.occurred_date,
                "payment_milestone": r.payment_milestone,
                "payment_node_id": (find_payment_node(
                    nodes, r.payment_milestone, contract_numbers.get(r.contract_id, "")
                ) or {}).get("id"),
                "amount": amt,
                "description": r.description,
            })
        elif rs == "财务已核销":
            financial_verified_received = round(financial_verified_received + amt, 2)
        else:
            # 历史空值默认兼容：不触发误报，归入财务已确认侧
            financial_verified_received = round(financial_verified_received + amt, 2)

    overdue_total = float(receivable_eval.get("total_overdue_amount", 0.0) or 0.0)
    # evaluate_receivable_overdue 已纳入全部回款（含业务已到账待核销），因此 overdue_total 即为扣除待核销后的真实客户逾期；
    # 财务账面未核销前的名义逾期 = overdue_total + business_reported_unreconciled（避免重复扣减）
    book_financial_overdue = round(overdue_total + business_reported_unreconciled, 2)
    net_true_overdue_after_reconciliation = round(overdue_total, 2)
    if business_reported_unreconciled > 0:
        findings.append(
            _make_finding(
                "receivable:reconciliation_gap",
                "回款对账",
                "橙",
                f"回款核销挂账差异 {_fmt_wan(business_reported_unreconciled)}（钱到账、财务未核销）",
                f"业务端已登记到账 {_fmt_wan(business_reported_unreconciled)}（{len(unreconciled_items)} 笔），但财务账面尚未完成 ERP 核销（财务名义逾期 {_fmt_wan(book_financial_overdue)}）；扣除待核销款后实际未收逾期风险为 {_fmt_wan(net_true_overdue_after_reconciliation)}。",
                "财务账面与业务口径脱节会导致管理层误判客户恶意拖欠，应优先疏通财务认款核销堵点。",
                "汇总 reconciliation_status == '业务已到账待核销' 的回款记录，与账面逾期应收并列对账。",
                "《销售项目管理办法》第4条、第49条",
                [
                    "核对银行到账水单与 ERP 认款单号，推动财资部完成入账核销。",
                    "核销前在经营会明确区分「财务待核销挂账」与「客户真实拖欠」。",
                ],
                impact_amount=business_reported_unreconciled,
                impact_metric_value=business_reported_unreconciled,
                supervision_level="财资部/项目管理部核查",
            )
        )

    # B2. 发票流转卡点 5 级定位
    active_invoices = [
        inv for inv in invoices
        if not inv.is_voided and (_parse_date(inv.invoice_date) is None or _parse_date(inv.invoice_date) <= as_of)
    ]
    blackbox_invoices: List[Dict[str, Any]] = []
    stalled_invoices: List[Dict[str, Any]] = []
    stalled_statuses = {"客户待入账", "客户审批中", "待付款"}

    for inv in active_invoices:
        if inv.customer_flow_status == "已核销":
            continue
        inv_dt = _parse_date(inv.invoice_date)
        upd_dt = _parse_date(inv.status_updated_at) or inv_dt
        days_since_invoice = (as_of - inv_dt).days if inv_dt and as_of >= inv_dt else 0
        stalled_days = (as_of - upd_dt).days if upd_dt and as_of >= upd_dt else 0
        row_info = {
            "id": inv.id,
            "invoice_no": inv.invoice_no or f"INV#{inv.id}",
            "payment_milestone": inv.payment_milestone,
            "payment_node_id": (find_payment_node(nodes, inv.payment_milestone) or {}).get("id"),
            "invoice_date": inv.invoice_date,
            "amount": float(inv.amount),
            "customer_recipient": inv.customer_recipient,
            "customer_flow_status": inv.customer_flow_status,
            "status_updated_at": inv.status_updated_at or inv.invoice_date,
            "stalled_days": stalled_days,
            "follow_up_owner": inv.follow_up_owner or project.sales_owner or project.project_manager,
        }
        if days_since_invoice > 15 and (
            not (inv.customer_recipient or "").strip() or inv.customer_flow_status in ("待确认", "未寄出")
        ):
            blackbox_invoices.append(row_info)
        elif inv.customer_flow_status in stalled_statuses and stalled_days > 30:
            stalled_invoices.append(row_info)

    if blackbox_invoices:
        bb_amt = round(sum(x["amount"] for x in blackbox_invoices), 2)
        nos = "、".join(x["invoice_no"] for x in blackbox_invoices[:3])
        findings.append(
            _make_finding(
                "invoice:tracking_blackbox",
                "发票流转",
                "黄",
                f"开票去向黑盒：{len(blackbox_invoices)} 张发票超 15 天未明确客户接收人/状态",
                f"发票 {nos}（合计 {_fmt_wan(bb_amt)}）已开出超过 15 天，但缺少客户接收人或仍停留在「待确认/未寄出」。",
                "发票去向不明会导致催收无抓手，错过客户月度付款窗口期。",
                "已开票 >15 天且 customer_recipient 为空或状态为待确认/未寄出。",
                "《销售项目管理办法》第49条",
                [
                    "立即向销售/客户对接人确认发票签收人及是否已进入客户入账流程。",
                ],
                impact_amount=bb_amt,
                impact_metric_value=float(len(blackbox_invoices)),
            )
        )

    if stalled_invoices:
        st_amt = round(sum(x["amount"] for x in stalled_invoices), 2)
        max_days = max(x["stalled_days"] for x in stalled_invoices)
        desc_bits = "、".join(
            f"{x['invoice_no']}(卡在{x['customer_flow_status']}{x['stalled_days']}天·对接{x['customer_recipient'] or '未知'})"
            for x in stalled_invoices[:3]
        )
        findings.append(
            _make_finding(
                "invoice:customer_stalled",
                "发票流转",
                "红" if max_days >= 60 else "橙",
                f"发票卡在客户内部流转超 30 天（{len(stalled_invoices)} 张 · {_fmt_wan(st_amt)}）",
                f"共 {len(stalled_invoices)} 张未核销发票在客户侧长期停滞：{desc_bits}。",
                f"合计 {_fmt_wan(st_amt)} 回款因客户内部审批/入账卡点无法释放，最长已停滞 {max_days} 天。",
                "customer_flow_status ∈ {客户待入账, 客户审批中, 待付款} 且停滞天数 > 30 天。",
                "《销售项目管理办法》第49条",
                [
                    f"由跟进人（{stalled_invoices[0]['follow_up_owner']}）定向联系客户接收人疏通审批卡点。",
                ],
                impact_amount=st_amt,
                impact_metric_value=float(max_days),
                supervision_level="销售/项目管理部督办",
            )
        )

    # 汇总 5 级逾期卡点分布
    five_level_root_causes: List[Dict[str, Any]] = []
    inv_by_ms: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for x in stalled_invoices:
        inv_by_ms[x["payment_node_id"]].append({**x, "_kind": "卡在客户内部流转"})
    for x in blackbox_invoices:
        inv_by_ms[x["payment_node_id"]].append({**x, "_kind": "开票去向黑盒"})

    for node in receivable_eval.get("items") or []:
        if float(node.get("unpaid_amount", 0.0) or 0.0) <= 0:
            continue
        ms_invs = inv_by_ms.get(node["id"], []) if node.get("id") else []
        confirmed_reasons: List[str] = []
        likely_reasons: List[str] = []
        unknown_reasons: List[str] = []

        pre_status = node.get("precondition_status") or ""
        if business_reported_unreconciled > 0 and any(
            u.get("payment_node_id") and u["payment_node_id"] == node.get("id") for u in unreconciled_items
        ):
            stage_cause = "业务已到账待财务核销"
            confirmed_reasons.append("资金已到账但财务尚未完成ERP认款核销")
        elif any(i["_kind"] == "卡在客户内部流转" for i in ms_invs):
            stage_cause = "卡在客户内部流转"
            confirmed_reasons.append("发票已开具但停滞在客户内部审批/入账流程")
        elif any(i["_kind"] == "开票去向黑盒" for i in ms_invs):
            stage_cause = "开票去向黑盒"
            likely_reasons.append("发票已开具但尚未明确客户接收人或流转状态")
        elif pre_status == "确认未完成":
            stage_cause = "前置条件未达成"
            if node.get("precondition_activity") == "PM.08.02" or "验收" in (node.get("precondition_milestone") or ""):
                confirmed_reasons.append("客户尚未完成对应节点正式验收")
            else:
                confirmed_reasons.append("前置交付未完成")
            confirmed_reasons.append("合同付款条件尚未满足")
        elif pre_status in ("缺少证据待核实", "匹配待核对"):
            stage_cause = "付款前置条件待核实"
            unknown_reasons.append("缺少验收或前置里程碑完成证据，原因待核实")
        elif node.get("invoiced_amount") is not None and float(node.get("invoiced_amount") or 0.0) < float(node.get("planned_amount") or 0.0):
            stage_cause = "已达条件但未开票"
            confirmed_reasons.append("发票尚未开具或未足额开具")
        elif not invoices and not active_invoices and float(cost_eval.get("invoiced_amount") or 0.0) <= 0:
            stage_cause = "缺少开票与结算证据，原因待核实"
            if int(node.get("overdue_days") or 0) > 0:
                likely_reasons.append("客户付款延期（或结算/开票尚未完备）")
            unknown_reasons.append("缺少发票与过程结算记录，无法确定具体阻塞环节")
        else:
            stage_cause = node.get("overdue_root_cause") or "已开票待回款"
            if int(node.get("overdue_days") or 0) > 0:
                confirmed_reasons.append("已过计划收款日，客户付款延期")
            else:
                confirmed_reasons.append("尚未到达计划收款日或合同付款条件尚未满足")

        if cost_eval.get("commercial_funnel", {}).get("settlement_count", 0) == 0 and int(node.get("overdue_days") or 0) > 0:
            likely_reasons.append("过程结算尚未确认或未录入")

        five_level_root_causes.append({
            "payment_node": node["name"],
            "payment_node_id": node.get("id"),
            "contract_no": node.get("contract_no"),
            "unpaid_amount": node["unpaid_amount"],
            "overdue_days": node.get("overdue_days", 0),
            "root_cause_level": stage_cause,
            "confirmed_reasons": confirmed_reasons,
            "likely_reasons": likely_reasons,
            "unknown_reasons": unknown_reasons,
            "stalled_invoices": ms_invs,
        })

    # B3. 营业收现率虚绿反直觉校验
    contract_amount = float(cost_eval.get("contract_amount", 0.0) or 0.0)
    recognized_revenue = float(cost_eval.get("recognized_revenue", 0.0) or 0.0)
    received_amount = float(cost_eval.get("received_amount", 0.0) or 0.0)
    actual_cost = float(cost_eval.get("actual_cost", 0.0) or 0.0)
    target_cost = float(cost_eval.get("target_cost", 0.0) or 0.0)

    operating_cash_ratio_pct = round((received_amount / recognized_revenue) * 100.0, 2) if recognized_revenue > 0 else None
    revenue_recognition_pct = round((recognized_revenue / contract_amount) * 100.0, 2) if contract_amount > 0 else None
    if target_cost > 0:
        cost_burn_pct = round((actual_cost / target_cost) * 100.0, 2)
    elif schedule_eval and int(schedule_eval.get("planned_duration_days") or 0) > 0:
        cost_burn_pct = round(
            (int(schedule_eval.get("actual_elapsed_days") or 0) / int(schedule_eval["planned_duration_days"])) * 100.0, 2
        )
    else:
        cost_burn_pct = None

    final_acc_passed = bool(settlement and settlement.final_acceptance_status == "已通过")
    false_green_cash_flag = bool(
        operating_cash_ratio_pct is not None
        and operating_cash_ratio_pct >= 80.0
        and revenue_recognition_pct is not None
        and (
            (cost_burn_pct is not None and (cost_burn_pct - revenue_recognition_pct) >= 25.0)
            or (final_acc_passed and revenue_recognition_pct < 80.0)
        )
    )
    if false_green_cash_flag:
        findings.append(
            _make_finding(
                "commercial:false_green_cash_ratio",
                "商业漏斗",
                "橙",
                f"营业收现率虚绿（{operating_cash_ratio_pct:.1f}%，确收仅 {revenue_recognition_pct:.1f}%）",
                f"营业收现率虽达 {operating_cash_ratio_pct:.1f}%（实收 {_fmt_wan(received_amount)} / 确收 {_fmt_wan(recognized_revenue)}），但系收入确权进度（{revenue_recognition_pct:.1f}%）严重滞后于实际投入（成本消耗 {cost_burn_pct if cost_burn_pct is not None else 0:.1f}%）所致。",
                "分母（确认收入）偏小掩盖了大量未确权投入与真实回款压力，切忌被表面绿灯指标麻痹。",
                "营业收现率 >= 80% 且（成本消耗率 - 确收进度 >= 25个百分点，或已终验但确收 < 80%）。",
                "《销售项目管理办法》第36条、第46–48条",
                [
                    "核查已完成交付部分为何迟迟未确认收入，是否卡在客户验收签字或结算审定。",
                ],
                impact_amount=round(max(0.0, contract_amount - recognized_revenue), 2),
                impact_metric_value=operating_cash_ratio_pct,
                supervision_level="经营管理部/财资部关注",
            )
        )

    # 已终验超 30 天但确收 < 80%
    if final_acc_passed and settlement and revenue_recognition_pct is not None and revenue_recognition_pct < 80.0:
        acc_dt = _parse_date(settlement.final_acceptance_date)
        if acc_dt and (as_of - acc_dt).days > 30:
            gap_rev = round(max(0.0, contract_amount * 0.8 - recognized_revenue), 2)
            findings.append(
                _make_finding(
                    "commercial:accepted_unrecognized_revenue",
                    "商业漏斗",
                    "橙" if (as_of - acc_dt).days >= 60 else "黄",
                    f"已终验超 {(as_of - acc_dt).days} 天但累计确收仅 {revenue_recognition_pct:.1f}%",
                    f"项目于 {acc_dt.isoformat()} 已通过客户正式验收，但截至 {as_of.isoformat()} 累计确收仅 {_fmt_wan(recognized_revenue)}（占合同额 {revenue_recognition_pct:.1f}%）。",
                    "收入确认滞后导致当期业绩与利润失真，并拖慢后续开票催收节奏。",
                    "final_acceptance_status == '已通过' 超 30 天 且 recognized_revenue < contract_amount * 80%。",
                    "《销售项目管理办法》第46条、第48条",
                    [
                        "核对客户签章版验收单是否已移交财资部办理收入确认。",
                    ],
                    impact_amount=gap_rev,
                    impact_metric_value=float((as_of - acc_dt).days),
                )
            )

    return {
        "financial_verified_received": financial_verified_received,
        "business_reported_unreconciled": business_reported_unreconciled,
        "book_financial_overdue": book_financial_overdue,
        "net_true_overdue_after_reconciliation": net_true_overdue_after_reconciliation,
        "unreconciled_items": unreconciled_items,
        "operating_cash_ratio_pct": operating_cash_ratio_pct,
        "revenue_recognition_pct": revenue_recognition_pct,
        "cost_burn_pct": cost_burn_pct,
        "false_green_cash_flag": false_green_cash_flag,
        "stalled_invoices": stalled_invoices,
        "blackbox_invoices": blackbox_invoices,
        "five_level_root_causes": five_level_root_causes,
        "findings": findings,
    }
