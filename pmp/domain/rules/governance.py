"""立项/变更/封口/关闭状态流转与制度治理口径。"""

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

from pmp.domain.rules.ledger import RuleViolationError, _parse_date


def classify_change_level(
    budget_delta: float,
    days_delta: int,
    base_budget: float,
    base_days: int,
    changed_margin_pct: Optional[float] = None,
    margin_control_pct: float = 0.0,
) -> Dict[str, Any]:
    """第十二条 & 第四十四条：按预算/工期变动比例自动判定变更分级与风险等级。"""
    b_pct = abs(budget_delta / base_budget) * 100.0 if base_budget > 0 else 0.0
    d_pct = abs(days_delta / base_days) * 100.0 if base_days > 0 else 0.0
    max_pct = max(b_pct, d_pct)

    if max_pct > CHANGE_MAJOR_PCT:
        level = "重大变更"
    elif max_pct > CHANGE_IMPORTANT_PCT:
        level = "重要变更"
    else:
        level = "一般变更"

    if max_pct > 50.0 or (changed_margin_pct is not None and margin_control_pct - changed_margin_pct >= 10):
        risk_alert = "红"
    elif max_pct > 30.0:
        risk_alert = "橙"
    elif max_pct > 20.0:
        risk_alert = "黄"
    else:
        risk_alert = "蓝"

    return {"change_level": level, "change_ratio_pct": round(max_pct, 2), "risk_alert_level": risk_alert}

def classify_baseline_change(project: Project, original: BaselinePlan, target: float, days: int) -> Dict[str, Any]:
    margin = (1 - target / project.contract_amount) * 100 if project.contract_amount > 0 and target > 0 else None
    return classify_change_level(
        target - original.total_target_cost, days - original.planned_duration_days,
        original.total_target_cost, original.planned_duration_days, margin, project.target_margin_rate,
    )

def merge_milestone_progress(approved: List[Dict[str, Any]], reported: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    updates = {node["name"]: node for node in reported}
    execution_fields = ("actual_start", "actual_end", "status", "progress_pct", "source_ref")
    merged = []
    for node in approved:
        update = updates.get(node["name"], {})
        merged.append({**node, **{key: update[key] for key in execution_fields if key in update}})
    return merged

def is_final_acceptance(name: str) -> bool:
    return any(word in name for word in ("终验", "最终验收", "结项验收", "最终交验"))

def _duration_alert(ratio: float) -> str:
    for limit, level in (
        (SCHEDULE_DELAY_RED_PCT, "红"), (SCHEDULE_DELAY_ORANGE_PCT, "橙"), (SCHEDULE_DELAY_YELLOW_PCT, "黄"),
    ):
        if ratio >= limit:
            return level
    return "蓝"

def get_rule_governance_spec() -> Dict[str, Any]:
    return {
        "rule_version": RULE_ENGINE_VERSION,
        "policy_name": "《销售项目管理办法》(版次:1 · 17章65条)",
        "scale_thresholds_wan": {"重大": "≥1000万", "中型": "300~1000万", "小型": "30~300万", "零星": "<30万"},
        "cost_overrun_thresholds_pct": {
            "orange": COST_OVERRUN_ORANGE_PCT,
            "red": COST_OVERRUN_RED_PCT,
            "margin_floor": MARGIN_CRITICAL_FLOOR_PCT,
        },
        "schedule_delay_thresholds_pct": {
            "yellow": SCHEDULE_DELAY_YELLOW_PCT,
            "orange": SCHEDULE_DELAY_ORANGE_PCT,
            "red": SCHEDULE_DELAY_RED_PCT,
        },
        "milestone_delay_thresholds_days": {
            "yellow": MILESTONE_DELAY_YELLOW_DAYS,
            "orange": MILESTONE_DELAY_ORANGE_DAYS,
            "red": MILESTONE_DELAY_RED_DAYS,
        },
        "change_thresholds_pct": {"important": CHANGE_IMPORTANT_PCT, "major": CHANGE_MAJOR_PCT},
        "subcontract_loan_max_days": SUBCONTRACT_LOAN_MAX_DAYS,
        "data_stale_days": DATA_STALE_DAYS,
        "receivable_overdue_tiers_months": [
            {"months": months, "label": label, "alert": level}
            for months, label, level in reversed(RECEIVABLE_OVERDUE_MONTH_TIERS)
        ],
        "terminal_milestone_thresholds_months": dict((level, months) for months, level in TERMINAL_MILESTONE_MONTH_TIERS),
        "notes": "依据第3/8/12/17/27/37/44/49/50/51条：区分数据缺失与正常、分离实际成本/EAC预测/毛利三口径、自然月计算逾期、严禁未来数据污染历史、双基线对照。",
    }

def find_missing_custom_fields(
    project: Project,
    target_stage: str,
    field_defs: List[FieldDefinition],
) -> List[str]:
    """列出本项目当前阶段应补充的管理字段。"""
    stage_order = {"选填": 0, "商机筹备": 1, "已立项执行": 2, "验收中": 3, "决算中": 4, "已关闭": 5}
    cur_rank = stage_order.get(target_stage, 0)
    missing: List[str] = []

    for fd in field_defs:
        if not fd.is_active:
            continue
        req_rank = stage_order.get(fd.required_stage, 0)
        if req_rank == 0 or cur_rank < req_rank:
            continue
        if fd.applicable_business_types and project.business_type not in fd.applicable_business_types:
            continue
        if fd.applicable_scale_levels and project.scale_level not in fd.applicable_scale_levels:
            continue
        val = (project.custom_fields or {}).get(fd.field_key)
        if val is None or str(val).strip() == "":
            missing.append(fd.label)

    return missing

def validate_project_initiated(project: Project, action_name: str) -> None:
    """第七条：先立项、后实施原则。"""
    if project.status == "商机筹备":
        raise RuleViolationError(
            "RULE_1_UNINITIATED",
            f"依据第7条：项目「{project.name}」尚处于商机筹备阶段，禁止执行「{action_name}」。",
        )
    if not (project.project_code or "").strip():
        raise RuleViolationError(
            "RULE_1_NO_PROJECT_CODE",
            f"依据第8条：项目「{project.name}」缺少正式项目编号，禁止执行「{action_name}」。",
        )

def validate_not_sealed(project: Project, action_name: str, settlement: Optional[SettlementAndCloseout],
                        occurred_date: str = "") -> None:
    """第50条决算封口校验：登记实际决算日后拦截封口日后的业务；已进入决算中/关闭/终止但未填决算日时默认全面封口拦截。"""
    completed = _parse_date(settlement.settlement_completed_date) if settlement else None
    occurred = _parse_date(occurred_date) or date.today()
    if completed and occurred > completed:
        raise RuleViolationError(
            "RULE_5_SETTLEMENT_SEALED",
            f"项目「{project.name}」实际决算日为 {completed}，「{action_name}」的发生日 {occurred} 已超过封口日。",
        )
    if not completed and project.status in ("决算中", "已关闭", "已终止"):
        raise RuleViolationError(
            "RULE_5_SETTLEMENT_SEALED",
            f"依据第50条：项目「{project.name}」已进入「{project.status}」封口状态，禁止执行「{action_name}」（如需补录决算日前历史业务，请先登记实际决算完成日）。",
        )

def evaluate_closeout_readiness(
    project: Project,
    settlement: Optional[SettlementAndCloseout],
    actual_received: float,
    *,
    contracts: Optional[List[Any]] = None,
    unreconciled_received: float = 0.0,
    open_cases: Optional[List[Dict[str, Any]]] = None,
    evidences: Optional[List[EvidenceItem]] = None,
) -> Dict[str, Any]:
    """第10、50、51条：确定性项目关闭核验，严禁人工勾选直接覆盖流水事实。"""
    active_income_contracts = [
        c for c in (contracts or [])
        if getattr(c, "contract_type", "") in ("主合同", "补充协议") and getattr(c, "status", "已生效") != "已终止"
    ]
    contract_sum = round(sum(float(getattr(c, "amount", 0.0) or 0.0) for c in active_income_contracts), 2)
    effective_contract_amount = contract_sum if contract_sum > 0 else round(float(project.contract_amount or 0.0), 2)
    received_val = round(float(actual_received or 0.0), 2)
    uncollected_amount = round(max(0.0, effective_contract_amount - received_val), 2)
    unreconciled_val = round(float(unreconciled_received or 0.0), 2)

    if settlement is None:
        return {
            "can_normal_close": False,
            "can_abnormal_close": False,
            "effective_contract_amount": effective_contract_amount,
            "actual_received": received_val,
            "uncollected_amount": uncollected_amount,
            "unreconciled_received": unreconciled_val,
            "has_reconciliation_diff": False,
            "reconciliation_diff_amount": 0.0,
            "missing_items": ["缺少验收与决算单"],
            "checks": [],
            "unresolved_risks": list(open_cases or []),
            "unresolved_risk_count": len(open_cases or []),
            "policy_clause": "《销售项目管理办法》第10条、第50条、第51条",
        }

    # 验收核验（结合终验状态、日期与验收凭据）
    final_acc_ok = (
        settlement.final_acceptance_status == "已通过"
        and _parse_date(settlement.final_acceptance_date) is not None
    )
    acc_evidences = [
        e for e in (evidences or [])
        if getattr(e, "check_key", "") == "final_acceptance" or "终验" in (getattr(e, "evidence_type", "") or "")
    ]
    acc_blocked_ev = [e for e in acc_evidences if getattr(e, "verification_status", "") == "确认未完成"]
    if acc_blocked_ev:
        final_acc_ok = False

    settlement_ok = (
        settlement.settlement_status == "已完成"
        and _parse_date(settlement.settlement_completed_date) is not None
    )

    # 回款核验：绝不允许人工勾选 receivable_cleared 或 finance_confirmed_cleared 直接覆盖真实未收余额
    claimed_cleared = bool(settlement.receivable_cleared or getattr(settlement, "finance_confirmed_cleared", False))
    receivable_fact_ok = (effective_contract_amount <= 0 and received_val >= 0) or (
        effective_contract_amount > 0 and received_val >= effective_contract_amount - 0.01
    )
    has_reconciliation_diff = bool(claimed_cleared and uncollected_amount > 0.01)
    reconciliation_diff_amount = uncollected_amount if has_reconciliation_diff else 0.0
    receivable_ok = receivable_fact_ok and unreconciled_val <= 0.01
    archive_ok = bool(settlement.archive_completed)

    missing_items: List[str] = []
    if not final_acc_ok:
        if acc_blocked_ev:
            missing_items.append("客户正式验收凭据核验为未完成")
        elif settlement.final_acceptance_status != "已通过":
            missing_items.append("客户正式验收未通过")
        else:
            missing_items.append("缺少客户正式验收实际完成日期")
    if not settlement_ok:
        missing_items.append("缺项目决算报告或实际完成日")
    if not receivable_fact_ok:
        diff_hint = "（存在人工勾选已结清与系统流水差异，已进入差异核对）" if has_reconciliation_diff else ""
        missing_items.append(
            f"合同回款尚未结清（有效应收 {effective_contract_amount:,.2f}，实际到账 {received_val:,.2f}，未收余额 {uncollected_amount:,.2f}）{diff_hint}"
        )
    elif unreconciled_val > 0.01:
        missing_items.append(f"存在业务已到账待核销金额 {unreconciled_val:,.2f}，请先完成财务核销")
    if not archive_ok:
        missing_items.append("决算归档清单未全部勾选完成")

    checks = [
        {
            "key": "final_acceptance",
            "label": "客户正式验收",
            "passed": final_acc_ok,
            "status": "已通过" if final_acc_ok else ("确认未完成" if acc_blocked_ev else settlement.final_acceptance_status),
            "detail": f"终验日：{settlement.final_acceptance_date or '未登记'}",
        },
        {
            "key": "settlement_report",
            "label": "项目决算报告",
            "passed": settlement_ok,
            "status": "已完成" if settlement_ok else settlement.settlement_status,
            "detail": f"决算日：{settlement.settlement_completed_date or '未登记'}",
        },
        {
            "key": "receivable_cleared",
            "label": "合同回款与财务核销",
            "passed": receivable_ok,
            "status": "差异待核对" if has_reconciliation_diff else ("已结清" if receivable_ok else "未收清"),
            "detail": (
                f"有效应收 {effective_contract_amount:,.2f} / 实收 {received_val:,.2f} / 未收 {uncollected_amount:,.2f}"
                + (f" / 待核销 {unreconciled_val:,.2f}" if unreconciled_val > 0.01 else "")
            ),
        },
        {
            "key": "archive_completed",
            "label": "决算资料归档",
            "passed": archive_ok,
            "status": "已完成" if archive_ok else "未完成",
            "detail": f"归档日：{settlement.archive_completed_date or '未登记'}",
        },
    ]

    unresolved = [c for c in (open_cases or []) if c.get("case_status") != "已办结"]
    abnormal_ok = bool(settlement.abnormal_close_approved and (settlement.abnormal_close_reason or "").strip())
    return {
        "can_normal_close": len(missing_items) == 0,
        "can_abnormal_close": abnormal_ok,
        "effective_contract_amount": effective_contract_amount,
        "actual_received": received_val,
        "uncollected_amount": uncollected_amount,
        "unreconciled_received": unreconciled_val,
        "claimed_cleared": claimed_cleared,
        "has_reconciliation_diff": has_reconciliation_diff,
        "reconciliation_diff_amount": reconciliation_diff_amount,
        "reconciliation_diff_reason": getattr(settlement, "reconciliation_diff_reason", ""),
        "reconciliation_diff_evidence": getattr(settlement, "reconciliation_diff_evidence", ""),
        "missing_items": missing_items,
        "checks": checks,
        "unresolved_risks": [
            {
                "id": c.get("id"),
                "case_no": c.get("case_no"),
                "title": c.get("title"),
                "category": c.get("category"),
                "alert_level": c.get("alert_level"),
                "impact_amount": c.get("impact_amount"),
                "risk_status": c.get("risk_status", "经营风险仍存在"),
                "owner": c.get("owner"),
            }
            for c in unresolved
        ],
        "unresolved_risk_count": len(unresolved),
        "abnormal_close": {
            "approved": bool(settlement.abnormal_close_approved),
            "reason": settlement.abnormal_close_reason,
            "approver": getattr(settlement, "abnormal_close_approver", ""),
            "approved_at": getattr(settlement, "abnormal_close_approved_at", ""),
            "followup": getattr(settlement, "abnormal_close_followup", ""),
            "uncollected_recorded": float(getattr(settlement, "abnormal_close_uncollected", 0.0) or uncollected_amount),
        },
        "policy_clause": "《销售项目管理办法》第10条、第50条、第51条",
    }


def validate_closeout_conditions(
    project: Project,
    settlement: Optional[SettlementAndCloseout],
    actual_received: float,
    *,
    contracts: Optional[List[Any]] = None,
    unreconciled_received: float = 0.0,
    evidences: Optional[List[EvidenceItem]] = None,
) -> Dict[str, Any]:
    """第五十一条 & 第十条：决算完成并全部回款方可正常关闭；异常关闭须履行专项/总经理办公会审批。"""
    if settlement is None:
        raise RuleViolationError("RULE_5_CLOSEOUT_MISSING", "缺少验收与决算单，无法执行项目关闭。")

    readiness = evaluate_closeout_readiness(
        project,
        settlement,
        actual_received,
        contracts=contracts,
        unreconciled_received=unreconciled_received,
        evidences=evidences,
    )
    if not readiness["can_normal_close"]:
        if readiness["can_abnormal_close"]:
            return readiness
        if readiness["has_reconciliation_diff"]:
            raise RuleViolationError(
                "RULE_5_RECEIVABLE_RECONCILIATION_DIFF",
                f"财务/人工确认已结清但系统流水仍有未收余额 ¥{readiness['reconciliation_diff_amount']:,.2f}"
                f"（有效合同应收 ¥{readiness['effective_contract_amount']:,.2f}，实际到账 ¥{readiness['actual_received']:,.2f}），"
                "已拦截正常关闭并转入差异核对；请补齐回款流水/核销凭据，或按第10条履行异常关闭审批。",
            )
        raise RuleViolationError(
            "RULE_5_CLOSEOUT_BLOCKED",
            "依据第51条，项目不满足正常关闭条件："
            + "；".join(readiness["missing_items"])
            + "。如确需异常关闭（第10条），请勾选专项/总经理办公会审批标识并填写依据。",
        )
    return readiness

def validate_status_transition(
    project: Project,
    target_status: str,
    project_code: Optional[str] = None,
    has_baseline: bool = False,
    settlement: Optional[SettlementAndCloseout] = None,
    actual_received: float = 0.0,
    *,
    contracts: Optional[List[Any]] = None,
    unreconciled_received: float = 0.0,
    evidences: Optional[List[EvidenceItem]] = None,
) -> None:
    if target_status == project.status:
        return
    allowed = ALLOWED_STATUS_TRANSITIONS.get(project.status, [])
    if target_status not in allowed:
        raise RuleViolationError(
            "RULE_STATE_TRANSITION",
            f"项目状态不允许从「{project.status}」直接变更为「{target_status}」（允许目标：{allowed or '无'}）。",
        )

    effective_code = (project_code if project_code is not None else project.project_code).strip()
    if target_status == "已立项执行":
        if not effective_code:
            raise RuleViolationError("RULE_1_NO_PROJECT_CODE", "依据第8条：进入「已立项执行」前必须生成或填写正式项目编号。")
        if not has_baseline:
            raise RuleViolationError("RULE_1_NO_BASELINE", "依据第9条：进入「已立项执行」前必须录入首版目标成本与里程碑/回款基线。")
        if project.is_confidential and not project.confidential_approved:
            raise RuleViolationError("RULE_CONFIDENTIAL_GATE", "依据第8/61条：涉密项目立项前必须完成办公室（保密办）定密审核。")

    if target_status == "决算中":
        accepted_ok = bool(
            settlement
            and settlement.final_acceptance_status == "已通过"
            and _parse_date(settlement.final_acceptance_date)
        )
        abnormal_ok = bool(settlement and settlement.abnormal_close_approved and settlement.abnormal_close_reason.strip())
        if not (accepted_ok or abnormal_ok):
            raise RuleViolationError(
                "RULE_5_PRE_SETTLEMENT_ACCEPTANCE",
                "依据第46、50条：进入「决算中」封口前须先完成客户正式验收（终验状态为「已通过」且已登记终验日期）；如属异常终止/免验请先履行专项审批。",
            )

    if target_status == "已关闭":
        validate_closeout_conditions(
            project,
            settlement,
            actual_received,
            contracts=contracts,
            unreconciled_received=unreconciled_received,
            evidences=evidences,
        )

def calculate_timesheet_allocation(hours: float, daily_rate: float) -> float:
    if hours <= 0 or hours > 24:
        raise RuleViolationError("RULE_TIMESHEET_HOURS", "单日填报工时需在 0 至 24 小时之间。")
    if daily_rate < 0:
        raise RuleViolationError("RULE_TIMESHEET_RATE", "人天单价不能为负数。")
    return round((hours / HOURS_PER_PERSON_DAY) * daily_rate, 2)
