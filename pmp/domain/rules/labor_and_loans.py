"""分包借款、工时交叉核查、分期成本计划与商业漏斗评估。"""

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


def evaluate_subcontract_loans(ledgers: List[CostAndCashLedger], as_of: Optional[date] = None) -> Dict[str, Any]:
    """按发生日核算分包借款余额、期限及回款后优先冲抵。"""
    ref = as_of or date.today()
    scoped, _ = filter_ledgers_as_of(ledgers, ref)
    events = sorted(
        ((day, row) for row in scoped if row.entry_type in ("分包借款", "借款冲抵")
         and (day := _parse_date(row.occurred_date))),
        key=lambda item: (item[0], item[1].entry_type == "借款冲抵"),
    )
    pending = deque()
    for day, row in events:
        if row.entry_type == "分包借款":
            if row.amount > 0.01:
                pending.append((day, row, row.amount))
            continue
        remaining = row.amount
        while pending and remaining > 0.01:
            day, loan, balance = pending.popleft()
            applied = min(balance, remaining)
            remaining = round(remaining - applied, 2)
            if balance - applied > 0.01:
                pending.appendleft((day, loan, round(balance - applied, 2)))

    oldest = pending[0][0] if pending else None
    outstanding = round(sum(amount for _, _, amount in pending), 2)
    max_days = (ref - oldest).days if oldest else 0
    overdue_90 = max_days > SUBCONTRACT_LOAN_MAX_DAYS
    dated = [
        row for row in scoped if row.entry_type == "回款到账" and _parse_date(row.occurred_date)
        and not row.description.startswith(UNDATED_RECEIPT)
        and (row.amount_scope != "cumulative" or row.description.startswith(DATED_CUMULATIVE_RECEIPT))
    ]
    receipts, _, _ = effective_ledgers_for_type(dated, "回款到账")
    receipts_after = round(sum(row.amount for row in receipts if oldest and _parse_date(row.occurred_date) > oldest), 2)
    repaid_after = round(sum(row.amount for day, row in events
                             if row.entry_type == "借款冲抵" and oldest and day > oldest), 2)
    unoffset = round(min(outstanding, max(0, receipts_after - repaid_after)), 2)
    priority_violated = unoffset > 0.01
    return {
        "outstanding_loan_amount": outstanding,
        "outstanding_loans": [{"ledger_id": row.id, "amount": amount} for _, row, amount in pending],
        "max_loan_days": max_days,
        "oldest_unpaid_loan_date": oldest.isoformat() if oldest else "",
        "overdue_90_days": overdue_90,
        "receipts_after_loan": receipts_after,
        "repaid_after_loan": repaid_after,
        "unoffset_receipt_after_loan": unoffset,
        "priority_offset_violated": priority_violated,
        "alert_level": "红" if overdue_90 else "黄" if max_days >= 60 or priority_violated else "蓝",
        "policy_clause": "第27条",
    }

def evaluate_labor_crosscheck(
    baseline: Optional[BaselinePlan], ledgers: List[CostAndCashLedger],
    labor_rows: List[LaborAllocation], as_of: date,
) -> Dict[str, Any]:
    """用附件 9/12 核查人工成本与人天，保持实际成本台账独立。"""
    cutoff = as_of.isoformat()
    rows = [row for row in labor_rows if row.allocation_month <= cutoff[:7] and row.data_as_of <= cutoff]
    scoped, _ = filter_ledgers_as_of(ledgers, as_of)
    reported_cost = [
        row for row in scoped if row.entry_type == "实际成本"
        and (row.description == COST_LEDGER_EVIDENCE
             or re.search(r" / .*?(?:附件\s*13\b|项目(?:实际)?成本台账).*?!Row ", row.source_ref))
    ]
    actual, _, _ = effective_ledgers_for_type(reported_cost, "实际成本")
    by_category = defaultdict(float)
    for row in actual:
        by_category[normalize_cost_category(row.category)[0]] += row.amount

    allocation = [row for row in rows if row.source_attachment == 9]
    amounts = []
    for staff_type, category in (("自有人员", "自有员工成本"), ("劳务外包", "劳务派遣成本")):
        labor_amount = round(sum(row.allocated_amount for row in allocation if row.staff_type == staff_type), 2)
        cost_amount = round(by_category[category], 2)
        difference = round(labor_amount - cost_amount, 2)
        ratio = abs(difference) / abs(cost_amount) * 100 if cost_amount else None
        mismatch = bool(allocation and actual and abs(difference) > max(5000, abs(cost_amount) * .05))
        amounts.append({
            "staff_type": staff_type, "category": category, "allocated_amount": labor_amount,
            "cost_ledger_amount": cost_amount, "difference_amount": difference,
            "difference_pct": round(ratio, 2) if ratio is not None else None,
            "alert_level": ("橙" if ratio is None or ratio > 15 else "黄") if mismatch else None,
        })

    unconfirmed = []
    effort = defaultdict(lambda: {9: 0.0, 12: 0.0})
    for row in rows:
        group = effort[row.allocation_month]
        group[row.source_attachment] += row.person_days
    for row in allocation:
        year, month = map(int, row.allocation_month.split("-"))
        deadline = date(year + month // 12, month % 12 + 1, 12)
        if (row.allocated_amount > 0 and not row.dual_signed
                and row.data_source_trust != "财资部确认" and as_of > deadline):
            unconfirmed.append(row)

    milestones = baseline.milestones if baseline else []
    used_days = round(sum(group[12] or group[9] for group in effort.values()), 2)
    planned_days = round(sum(float(node.get("planned_person_days") or 0) for node in milestones), 2)
    progress = [100 if node.get("status") == "已完成" else node.get("progress_pct", 0) for node in milestones]
    average = round(sum(progress) / len(progress), 1) if progress else None
    burn = used_days / planned_days * 100 if planned_days > 0 and rows else None
    overburn = burn is not None and (burn > 100 or (average is not None and burn - average >= 25))

    effective_cost, _, _ = effective_ledgers_for_type(scoped, "实际成本")
    actual_categories = defaultdict(float)
    for row in effective_cost:
        actual_categories[normalize_cost_category(row.category)[0]] += row.amount
    overhead = actual_categories["职能管理分摊成本"] + actual_categories["办公运营公摊成本"]
    return {
        "allocation_months": sorted({row.allocation_month for row in rows}),
        "has_allocations": bool(allocation),
        "has_cost_ledger": bool(actual),
        "staff_amounts": amounts,
        "unconfirmed_months": sorted({row.allocation_month for row in unconfirmed}),
        "unconfirmed_amount": round(sum(row.allocated_amount for row in unconfirmed), 2),
        "used_person_days": used_days, "planned_person_days": planned_days,
        "burn_rate_pct": round(burn, 2) if burn is not None else None, "average_progress_pct": average,
        "overburn_alert_level": ("橙" if burn > 120 else "黄") if overburn else None,
        "overhead_overlap_amount": round(overhead, 2) if actual_categories["自有员工成本"] > 0 and overhead > 0 else 0.0,
        "source_refs": list(dict.fromkeys(row.source_ref for row in [*rows, *actual] if row.source_ref))[:10],
    }

def evaluate_period_cost_plan(
    project: Project, baseline: Optional[BaselinePlan], actual_cost: float, as_of: date,
) -> Dict[str, Any]:
    month = as_of.isoformat()[:7]
    start = _parse_date(project.contract_signed_date or project.start_date)
    calendar_plan = {}
    source_plan = baseline.cost_plan_periods if baseline else {}
    for period, values in source_plan.items():
        if period.startswith("ATP"):
            if start is None:
                continue
            offset = int(period.split("+")[1]) if "+" in period else 0
            year, month_index = divmod(start.year * 12 + start.month - 1 + offset, 12)
            key = f"{year:04d}-{month_index + 1:02d}"
            if key in source_plan:
                continue
        else:
            key = period
        calendar_plan[key] = values

    reports = baseline.source_meta.get("period_cost_reports", {}) if baseline else {}
    planned_to_date = round(sum(plan["total"] for key, plan in calendar_plan.items() if key <= month), 2)
    report = reports.get(month, {})
    if report.get("data_as_of", "") > as_of.isoformat():
        report = {}
    plan_month = report.get("planned", calendar_plan.get(month, {}).get("total"))
    actual_month = report.get("actual")

    cumulative_ratio = (actual_cost / planned_to_date - 1) * 100 if planned_to_date > 0 else None
    current_ratio = (actual_month / plan_month - 1) * 100 if plan_month and actual_month is not None else None

    def level(ratio: Optional[float]) -> str:
        if ratio is None:
            return "未评估"
        # 金额以分为单位，消除浮点除法在 5% / 10% 边界的误差。
        ratio = round(ratio, 8)
        if ratio > COST_OVERRUN_RED_PCT:
            return "红"
        if ratio > COST_OVERRUN_ORANGE_PCT:
            return "橙"
        return "黄" if ratio > 0 else "蓝"

    cumulative_level, current_level = level(cumulative_ratio), level(current_ratio)
    alert = max((cumulative_level, current_level), key=ALERT_SEVERITY.get)
    return {
        "assessment_status": "data_missing" if alert == "未评估" else "evaluated",
        "alert_level": alert,
        "cumulative_alert_level": cumulative_level,
        "current_alert_level": current_level,
        "cum_planned_cost_to_date": planned_to_date if planned_to_date else None,
        "period_plan_variance_pct": round(cumulative_ratio, 2) if cumulative_ratio is not None else None,
        "period_planned_cost": plan_month,
        "period_actual_cost": actual_month,
        "current_period_variance_pct": round(current_ratio, 2) if current_ratio is not None else None,
        "calendar_periods": dict(sorted(calendar_plan.items())),
        "period_cost_reports": {key: report for key, report in reports.items() if report["data_as_of"] <= as_of.isoformat()},
    }

def evaluate_commercial_funnel(
    cost: Dict[str, Any], receivable: Dict[str, Any], settlements: List[ProcessSettlement],
) -> Dict[str, Any]:
    submitted = round(sum(row.submitted_amount for row in settlements), 2)
    approved = round(sum(row.approved_amount for row in settlements), 2)
    deducted = round(sum(row.deducted_amount for row in settlements), 2)
    return {
        "contract_amount": cost["contract_amount"],
        "submitted_settlement_amount": submitted,
        "approved_settlement_amount": approved,
        "deducted_settlement_amount": deducted,
        "deduction_rate_pct": round(deducted / submitted * 100, 2) if submitted > 0 else None,
        "settlement_count": len(settlements),
        "settlement_sources": [row.source_ref for row in settlements if row.source_ref],
        "recognized_revenue": cost["recognized_revenue"],
        "invoiced_amount": cost["invoiced_amount"],
        "planned_receivable_to_date": receivable.get("planned_receivable_to_date", 0.0),
        "received_amount": cost["received_amount"],
        "total_overdue_amount": receivable["total_overdue_amount"],
    }
