"""18 维经营数据完整性与可信度检查引擎（按项目类型与生命周期阶段智能判定适用性）。"""

from __future__ import annotations

from datetime import date
from typing import Any, Dict, List, Optional

from pmp.domain.config import DATA_STALE_DAYS
from pmp.domain.models import (
    BaselinePlan,
    ChangeAndRiskRecord,
    Contract,
    CostAndCashLedger,
    EvidenceItem,
    InvoiceTracking,
    LaborAllocation,
    ProcessSettlement,
    Project,
    SettlementAndCloseout,
    TimesheetEntry,
)
from pmp.domain.rules import _parse_date


def evaluate_data_completeness(
    project: Project,
    baseline: Optional[BaselinePlan],
    ledgers: List[CostAndCashLedger],
    timesheets: List[TimesheetEntry],
    labor_rows: List[LaborAllocation],
    process_settlements: List[ProcessSettlement],
    contracts: List[Contract],
    evidences: List[EvidenceItem],
    invoices: List[InvoiceTracking],
    changes_risks: List[ChangeAndRiskRecord],
    settlement: Optional[SettlementAndCloseout],
    cost_eval: Dict[str, Any],
    schedule_eval: Dict[str, Any],
    receivable_eval: Dict[str, Any],
    *,
    as_of: Optional[date] = None,
    open_cases_count: int = 0,
) -> Dict[str, Any]:
    """评估 18 项经营资料的完整度、确认状态、数据来源、责任部门及对经营结论的影响。"""
    ref_date = as_of or date.today()
    status = project.status or "商机筹备"
    btype = project.business_type or ""
    is_opp = status == "商机筹备"
    is_closing = status in ("验收中", "决算中", "已关闭", "已终止")
    is_settling = status in ("决算中", "已关闭")
    is_goods_only = btype in ("设备销售类项目",)

    def _max_dt(*vals: Optional[str]) -> str:
        valid = [str(v)[:10] for v in vals if v and str(v).strip()]
        return max(valid) if valid else ""

    cost_rows = [l for l in ledgers if l.entry_type == "实际成本"]
    rev_rows = [l for l in ledgers if l.entry_type == "收入确认"]
    inv_ledger_rows = [l for l in ledgers if l.entry_type == "开票记录"]
    rec_rows = [l for l in ledgers if l.entry_type == "回款到账"]

    data_as_of_dt = _parse_date(project.data_as_of) if project.data_as_of else None
    is_stale = bool(data_as_of_dt and (ref_date - data_as_of_dt).days > DATA_STALE_DAYS)

    def _item(
        key: str,
        name: str,
        dstatus: str,
        dept: str,
        source: str,
        last_updated: str,
        affects: List[str],
        remediation: str,
        entry_tab: str,
    ) -> Dict[str, Any]:
        return {
            "key": key,
            "name": name,
            "status": dstatus,
            "responsible_dept": dept,
            "data_source": source,
            "last_updated_at": last_updated or "—",
            "affected_judgments": affects,
            "remediation_hint": remediation,
            "entry_tab": entry_tab,
        }

    # 1. 立项资料
    init_ev = [e for e in evidences if e.stage_key.startswith("PM.01") and e.verification_status == "已确认完成"]
    if (project.initiation_basis or "").strip() in ("生效合同", "中标通知书", "委托函") and (project.project_code or "").strip():
        s_init = "已确认" if (init_ev or project.formal_initiation_date) else "已填报待确认"
    elif is_opp:
        s_init = "已填报待确认" if project.opportunity_code else "数据不足"
    elif cost_rows:
        s_init = "待核实"
    else:
        s_init = "数据不足"

    # 2. 合同资料
    eff_contracts = [c for c in contracts if c.status == "已生效"]
    if eff_contracts and cost_eval.get("has_contract"):
        s_contract = "已确认"
    elif cost_eval.get("has_contract") and (project.contract_no or "").strip():
        s_contract = "已填报待确认"
    elif is_opp:
        s_contract = "不适用"
    else:
        s_contract = "数据不足"

    # 3. 投标预算
    s_bid = "已确认" if float(project.bid_budget or 0) > 0 else "数据不足"

    # 4. 成本基线
    s_bl = "数据不足" if not baseline or not cost_eval.get("has_budget") else ("已确认" if baseline.approval_status == "已批准" else "已填报待确认")
    if is_opp and s_bl == "数据不足":
        s_bl = "不适用"

    # 5. 分期成本计划
    has_pplan = bool(baseline and (baseline.cost_plan_periods or (cost_eval.get("period_plan") or {}).get("assessment_status") == "evaluated"))
    s_pplan = "不适用" if is_opp else ("已确认" if has_pplan else "数据不足")

    # 6. 实际成本
    unbooked_cost = float((cost_eval.get("dual_profit_view") or {}).get("cost_states", {}).get("incurred_unbooked_cost", 0) or 0)
    booked_cost = float((cost_eval.get("dual_profit_view") or {}).get("cost_states", {}).get("financial_booked_cost", 0) or 0)
    if is_opp and not cost_rows:
        s_cost = "不适用"
    elif not cost_rows:
        s_cost = "数据不足"
    elif booked_cost > 0 and unbooked_cost > 0.01:
        s_cost = "数据冲突"
    elif booked_cost > 0:
        s_cost = "已确认"
    else:
        s_cost = "已填报待确认"

    # 7. 工时与人工分摊
    if is_opp or is_goods_only:
        s_labor = "不适用"
    elif labor_rows and any(r.dual_signed for r in labor_rows):
        s_labor = "已确认"
    elif labor_rows or timesheets:
        s_labor = "已填报待确认"
    else:
        s_labor = "数据不足"

    # 8. 里程碑
    ms_list = schedule_eval.get("milestones") or []
    s_ms = "不适用" if is_opp else ("已确认" if ms_list else "数据不足")

    # 9. 实际进度
    if is_opp:
        s_prog = "不适用"
    elif schedule_eval.get("has_unverified_completions"):
        s_prog = "待核实"
    elif baseline and (baseline.actual_elapsed_days > 0 or any(m.get("actual_end") or m.get("actual_start") for m in ms_list)):
        s_prog = "数据过期" if is_stale else "已填报待确认"
    else:
        s_prog = "数据不足"

    # 10. 收入确认
    if is_opp:
        s_rev = "不适用"
    elif not rev_rows:
        s_rev = "数据不足"
    elif any((r.accounting_status or "") == "财务已入账" or r.data_source_trust == "财资部确认" for r in rev_rows):
        s_rev = "已确认"
    else:
        s_rev = "已填报待确认"

    # 11. 过程结算
    if is_opp or (not process_settlements and not is_closing):
        s_ps = "不适用" if is_opp else "数据不足"
    else:
        s_ps = "已确认" if any(ps.approved_amount > 0 for ps in process_settlements) else "已填报待确认"

    # 12. 开票记录
    if is_opp:
        s_inv = "不适用"
    elif invoices or inv_ledger_rows:
        s_inv = "已确认" if any(inv.customer_flow_status == "已核销" for inv in invoices) else "已填报待确认"
    else:
        s_inv = "数据不足"

    # 13. 回款计划
    s_payplan = "不适用" if is_opp else ("已确认" if receivable_eval.get("assessment_status") == "evaluated" else "数据不足")

    # 14. 实际到账
    unrec_amt = float(receivable_eval.get("unreconciled_received_amount") or 0)
    if is_opp and not rec_rows:
        s_recv = "不适用"
    elif not rec_rows:
        s_recv = "数据不足"
    elif unrec_amt > 0.01 and float(cost_eval.get("received_amount") or 0) > unrec_amt:
        s_recv = "数据冲突"
    elif unrec_amt <= 0.01 and any(r.data_source_trust == "财资部确认" or r.reconciliation_status == "财务已核销" for r in rec_rows):
        s_recv = "已确认"
    else:
        s_recv = "已填报待确认"

    # 15. 变更记录
    chg_rows = [c for c in changes_risks if c.record_type == "变更申请"]
    if is_opp:
        s_chg = "不适用"
    elif cost_eval.get("unapproved_drift"):
        s_chg = "待核实"
    elif chg_rows:
        s_chg = "已确认" if all(c.approval_status == "已批准" for c in chg_rows) else "已填报待确认"
    else:
        s_chg = "不适用" if status == "已立项执行" else "已确认"

    # 16. 验收记录
    if not is_closing and not (settlement and (settlement.pre_acceptance_status != "未开始" or settlement.final_acceptance_status != "未开始")):
        s_acc = "不适用"
    elif settlement and settlement.final_acceptance_status == "已通过" and _parse_date(settlement.final_acceptance_date):
        s_acc = "已确认"
    elif settlement and settlement.final_acceptance_status == "已通过":
        s_acc = "待核实"
    else:
        s_acc = "数据不足"

    # 17. 决算资料
    if not is_settling:
        s_settle = "不适用"
    elif settlement and settlement.settlement_status == "已完成" and _parse_date(settlement.settlement_completed_date):
        s_settle = "已确认"
    else:
        s_settle = "数据不足"

    # 18. 风险整改记录
    risk_rows = [c for c in changes_risks if c.record_type == "风险预警"]
    if open_cases_count == 0 and not risk_rows:
        s_risk = "不适用"
    elif open_cases_count > 0 or risk_rows:
        s_risk = "已填报待确认"
    else:
        s_risk = "已确认"

    items = [
        _item("initiation", "项目立项资料", s_init, "项目管理部/项目经理", project.initiation_basis or "项目主档", project.formal_initiation_date or project.created_at[:10], ["流程合规", "成本归属合法性"], "补充正式立项依据及项目编号", "process"),
        _item("contract", "合同资料", s_contract, "市场部/企管法务部", "合同台账" if contracts else "主档合同字段", _max_dt(project.contract_signed_date, *(c.signed_date for c in contracts)), ["合同应收总额", "毛利测算"], "录入生效主合同及补充协议", "process"),
        _item("bid_budget", "投标预算", s_bid, "市场部/经营管理部", "项目立项/投标概算", project.created_at[:10], ["四算链路起点", "目标成本偏差核对"], "在主档或立项表中补录投标预算额", "ledger"),
        _item("cost_baseline", "成本基线", s_bl, "项目经理/项目管理部", f"基线 v{baseline.version}" if baseline else "无", baseline.created_at[:10] if baseline else "", ["实际成本超支判断", "目标毛利"], "编制并提交首版目标成本基线", "ledger"),
        _item("period_cost_plan", "分期成本计划", s_pplan, "项目经理", "附件8分期成本计划" if has_pplan else "无", baseline.created_at[:10] if (baseline and has_pplan) else "", ["第37条同期成本超支判断"], "在数据中心补充分月/分期成本计划", "ledger"),
        _item("actual_cost", "实际成本", s_cost, "财资部/项目经理", "附件13成本台账", _max_dt(*(r.occurred_date for r in cost_rows)), ["实际成本", "利润准确性", "业财差异"], "推动业务已发生未入账成本财务入账", "ledger"),
        _item("labor_allocation", "工时与人工分摊", s_labor, "人力资源部/项目管理部", "附件9/12工时分摊", _max_dt(*(r.allocation_month for r in labor_rows), *(t.work_date for t in timesheets)), ["人工成本真实性", "人天消耗率"], "完成工时填报、审核及附件9双签", "ledger"),
        _item("milestones", "里程碑计划", s_ms, "项目经理", "附件6里程碑计划", baseline.created_at[:10] if (baseline and ms_list) else "", ["关键进度判断", "验收节点关联"], "录入关键里程碑及计划起止日期", "process"),
        _item("actual_progress", "实际进度", s_prog, "项目经理", "附件11进度台账", _max_dt(project.data_as_of, *(m.get("actual_end") for m in ms_list)), ["进度滞后率", "按期交付评估"], "补充里程碑实际起止日期及交付凭据", "process"),
        _item("revenue_recognition", "收入确认", s_rev, "财资部", "附件14收入台账", _max_dt(*(r.occurred_date for r in rev_rows)), ["财务账面利润", "营业收现率"], "根据验收/结算节点确认财务收入", "ledger"),
        _item("process_settlement", "过程结算", s_ps, "项目经理/财资部", "附件16过程结算台账", _max_dt(*(ps.settlement_date for ps in process_settlements)), ["结算审减率", "商业漏斗断层"], "导入或登记甲方过程结算申报与审定金额", "ledger"),
        _item("invoice_records", "开票记录", s_inv, "财资部/销售", "发票追踪台账" if invoices else "台账开票流水", _max_dt(*(i.invoice_date for i in invoices), *(r.occurred_date for r in inv_ledger_rows)), ["回款卡点定位", "已达条件未开票识别"], "登记开票流水与客户接收人流转状态", "ledger"),
        _item("payment_plan", "回款计划", s_payplan, "项目经理/销售", "附件15合同回款节点", baseline.created_at[:10] if baseline else "", ["逾期金额", "第49条督办等级"], "补全合同付款节点日期与计划应收金额", "ledger"),
        _item("actual_receipts", "实际到账", s_recv, "财资部", "附件15资金收支台账", _max_dt(*(r.occurred_date for r in rec_rows)), ["未收余额", "项目关闭校验", "核销差异"], "核对银行回单并完成 ERP 核销确认", "ledger"),
        _item("change_records", "变更记录", s_chg, "项目管理部/分支机构", "附件10变更台账", _max_dt(*(c.occurred_date or c.created_at for c in chg_rows)), ["基线升版合法性", "范围/利润归因"], "对基线变化履行附件10变更审批", "process"),
        _item("acceptance_records", "验收记录", s_acc, "项目经理/客户方", "验收单与证据核验", _max_dt(settlement.pre_acceptance_date if settlement else "", settlement.final_acceptance_date if settlement else ""), ["决算封口准入", "收入确认条件"], "上传并确认内部预验及客户正式验收单", "settlement"),
        _item("settlement_docs", "决算资料", s_settle, "财资部/经营管理部", "附件17决算报告", settlement.settlement_completed_date if settlement else "", ["最终决算利润", "项目关闭校验"], "完成决算报告、归档清单与复盘要点", "settlement"),
        _item("risk_rectification", "风险整改记录", s_risk, "项目管理部/主责人", "风险问题池(RiskCases)", _max_dt(*(c.updated_at for c in risk_rows)), ["风险闭环跟踪", "复发监控"], "跟进在途风险整改并提交复核凭据", "issues"),
    ]

    applicable = [it for it in items if it["status"] != "不适用"]
    confirmed_cnt = sum(1 for it in applicable if it["status"] == "已确认")
    pending_cnt = sum(1 for it in applicable if it["status"] in ("已填报待确认", "待核实"))
    missing_cnt = sum(1 for it in applicable if it["status"] == "数据不足")
    conflict_cnt = sum(1 for it in applicable if it["status"] == "数据冲突")
    stale_cnt = sum(1 for it in applicable if it["status"] == "数据过期")

    score_weights = {"已确认": 1.0, "已填报待确认": 0.7, "待核实": 0.4, "数据过期": 0.4, "数据冲突": 0.3, "数据不足": 0.0}
    total_pts = sum(score_weights.get(it["status"], 0.0) for it in applicable)
    credibility_score: Optional[float] = round((total_pts / len(applicable)) * 100.0, 1) if applicable else None
    if credibility_score is None:
        grade = "暂不可评估"
    elif credibility_score >= 80 and missing_cnt <= 2 and conflict_cnt == 0:
        grade = "高可信"
    elif credibility_score >= 55:
        grade = "部分可信"
    else:
        grade = "低可信"

    return {
        "as_of_date": ref_date.isoformat(),
        "credibility_score": credibility_score,
        "credibility_grade": grade,
        "applicable_count": len(applicable),
        "confirmed_count": confirmed_cnt,
        "unconfirmed_count": pending_cnt,
        "missing_count": missing_cnt,
        "conflict_count": conflict_cnt,
        "stale_count": stale_cnt,
        "items": items,
    }
