"""确定性业务规则与状态卡点纯函数引擎（零 IO、与展示和 AI 完全解耦）。"""

from __future__ import annotations

from datetime import date, datetime
from typing import Any, Dict, List, Optional

from pmp.domain.config import (
    ALERT_SEVERITY,
    ALLOWED_STATUS_TRANSITIONS,
    COST_CATEGORY_MAP,
    COST_OVERRUN_ORANGE_PCT,
    COST_OVERRUN_RED_PCT,
    HOURS_PER_PERSON_DAY,
    RECEIVABLE_OVERDUE_LEVELS,
    SCHEDULE_DELAY_ORANGE_PCT,
    SCHEDULE_DELAY_RED_PCT,
    SCHEDULE_DELAY_YELLOW_PCT,
    SEALED_STATUSES,
    STANDARD_COST_CATEGORIES,
)
from pmp.domain.models import BaselinePlan, CostAndCashLedger, Project, SettlementAndCloseout


class RuleViolationError(ValueError):
    """制度硬规则校验不通过时抛出的确定性异常。"""

    def __init__(self, rule_code: str, message: str) -> None:
        self.rule_code = rule_code
        self.message = message
        super().__init__(message)


def get_rule_governance_spec() -> Dict[str, Any]:
    return {
        "policy_name": "《销售项目管理办法》MVP 配置口径",
        "cost_overrun_thresholds_pct": {"orange": COST_OVERRUN_ORANGE_PCT, "red": COST_OVERRUN_RED_PCT},
        "schedule_delay_thresholds_pct": {
            "yellow": SCHEDULE_DELAY_YELLOW_PCT,
            "orange": SCHEDULE_DELAY_ORANGE_PCT,
            "red": SCHEDULE_DELAY_RED_PCT,
        },
        "receivable_overdue_tiers_days": [
            {"days": 30, "label": "1个月提示", "alert": "黄"},
            {"days": 90, "label": "重点督办", "alert": "橙"},
            {"days": 180, "label": "项目管理部督办", "alert": "红"},
            {"days": 270, "label": "公司层面督办", "alert": "红"},
        ],
        "notes": "成本预警同时校验已发生超支与预计完工(EAC)超支；资金缺口按「累计回款 - 累计现金支出」独立核算。",
    }


def validate_project_initiated(project: Project, action_name: str) -> None:
    if project.status == "商机筹备":
        raise RuleViolationError(
            "RULE_1_UNINITIATED",
            f"项目「{project.name}」尚处于商机筹备阶段，未完成立项，禁止执行「{action_name}」。",
        )
    if not (project.project_code or "").strip():
        raise RuleViolationError(
            "RULE_1_NO_PROJECT_CODE",
            f"项目「{project.name}」缺少正式项目编号，禁止执行「{action_name}」。",
        )


def validate_not_sealed(project: Project, action_name: str) -> None:
    if project.status in SEALED_STATUSES:
        raise RuleViolationError(
            "RULE_5_SETTLEMENT_SEALED",
            f"项目「{project.name}」当前处于「{project.status}」封口状态，制度禁止执行「{action_name}」。",
        )


def validate_closeout_conditions(
    project: Project,
    settlement: Optional[SettlementAndCloseout],
    actual_received: float,
) -> None:
    if settlement is None:
        raise RuleViolationError("RULE_5_CLOSEOUT_MISSING", "缺少验收与决算单，无法执行项目关闭。")

    receivable_ok = settlement.receivable_cleared or (
        project.contract_amount > 0 and actual_received >= project.contract_amount - 0.01
    )
    missing_items: List[str] = []
    if settlement.final_acceptance_status != "已通过":
        missing_items.append("正式验收未通过")
    if settlement.settlement_status != "已完成":
        missing_items.append("项目决算未完成")
    if not receivable_ok:
        missing_items.append(
            f"合同回款尚未结清（已回款 {actual_received:,.2f} / 合同额 {project.contract_amount:,.2f}）"
        )
    if not settlement.archive_completed:
        missing_items.append("归档清单未全部勾选完成")

    if missing_items:
        if settlement.abnormal_close_approved and settlement.abnormal_close_reason.strip():
            return
        raise RuleViolationError(
            "RULE_5_CLOSEOUT_BLOCKED",
            "项目不满足正常关闭条件："
            + "；".join(missing_items)
            + "。如确需异常关闭，请勾选专项/高阶审批标识并填写原因。",
        )


def validate_status_transition(
    project: Project,
    target_status: str,
    project_code: Optional[str] = None,
    has_baseline: bool = False,
    settlement: Optional[SettlementAndCloseout] = None,
    actual_received: float = 0.0,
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
            raise RuleViolationError("RULE_1_NO_PROJECT_CODE", "进入「已立项执行」前必须生成或填写正式项目编号。")
        if not has_baseline:
            raise RuleViolationError("RULE_1_NO_BASELINE", "进入「已立项执行」前必须录入首版目标基线与预算计划。")

    if target_status == "已关闭":
        validate_closeout_conditions(project, settlement, actual_received)


def evaluate_schedule_alert(planned_duration_days: int, actual_elapsed_days: int) -> Dict[str, Any]:
    if planned_duration_days <= 0:
        return {
            "planned_duration_days": planned_duration_days,
            "actual_elapsed_days": actual_elapsed_days,
            "delay_days": 0,
            "delay_ratio_pct": 0.0,
            "alert_level": "蓝",
            "label": "正常",
        }

    delay_days = actual_elapsed_days - planned_duration_days
    delay_ratio_pct = round((delay_days / planned_duration_days) * 100.0, 2)

    if delay_ratio_pct >= SCHEDULE_DELAY_RED_PCT:
        level, label = "红", f"严重滞后（+{delay_ratio_pct:.1f}%）"
    elif delay_ratio_pct >= SCHEDULE_DELAY_ORANGE_PCT:
        level, label = "橙", f"显著滞后（+{delay_ratio_pct:.1f}%）"
    elif delay_ratio_pct >= SCHEDULE_DELAY_YELLOW_PCT:
        level, label = "黄", f"中度滞后（+{delay_ratio_pct:.1f}%）"
    else:
        level = "蓝"
        label = "正常" if delay_ratio_pct <= 0 else f"轻微偏差（+{delay_ratio_pct:.1f}%）"

    return {
        "planned_duration_days": planned_duration_days,
        "actual_elapsed_days": actual_elapsed_days,
        "delay_days": delay_days,
        "delay_ratio_pct": delay_ratio_pct,
        "alert_level": level,
        "label": label,
    }


def evaluate_cost_and_margin(
    project: Project,
    baseline: Optional[BaselinePlan],
    ledgers: List[CostAndCashLedger],
) -> Dict[str, Any]:
    target_cost = baseline.total_target_cost if baseline else 0.0
    actual_cost = sum(x.amount for x in ledgers if x.entry_type == "实际成本")
    recognized_revenue = sum(x.amount for x in ledgers if x.entry_type == "收入确认")
    invoiced_amount = sum(x.amount for x in ledgers if x.entry_type == "开票记录")
    received_amount = sum(x.amount for x in ledgers if x.entry_type == "回款到账")
    cash_outflow_amount = sum(x.amount for x in ledgers if x.entry_type == "现金支出")

    if project.status in SEALED_STATUSES:
        etc_cost = 0.0
        eac_cost = round(actual_cost, 2)
    elif baseline and baseline.etc_cost > 0:
        etc_cost = round(baseline.etc_cost, 2)
        eac_cost = round(actual_cost + etc_cost, 2)
    else:
        eac_cost = round(max(target_cost, actual_cost) if target_cost > 0 else actual_cost, 2)
        etc_cost = round(max(0.0, eac_cost - actual_cost), 2)

    if target_cost > 0:
        cost_overrun_pct = round(((actual_cost - target_cost) / target_cost) * 100.0, 2)
        eac_overrun_pct = round(((eac_cost - target_cost) / target_cost) * 100.0, 2)
    else:
        cost_overrun_pct = 0.0
        eac_overrun_pct = 0.0

    effective_overrun_pct = max(cost_overrun_pct, eac_overrun_pct)
    if effective_overrun_pct > COST_OVERRUN_RED_PCT:
        cost_alert_level = "红"
        cost_alert_label = f"预计完工超支超10%（+{effective_overrun_pct:.1f}%）"
    elif effective_overrun_pct > COST_OVERRUN_ORANGE_PCT:
        cost_alert_level = "橙"
        cost_alert_label = f"预计完工超支超5%（+{effective_overrun_pct:.1f}%）"
    elif effective_overrun_pct > 0:
        cost_alert_level = "黄"
        cost_alert_label = f"轻微超支风险（+{effective_overrun_pct:.1f}%）"
    else:
        cost_alert_level = "蓝"
        cost_alert_label = "成本受控"

    estimated_gross_profit = round(project.contract_amount - eac_cost, 2)
    target_gross_profit = round(project.contract_amount * (project.target_margin_rate / 100.0), 2)
    if project.contract_amount > 0:
        estimated_margin_rate = round((estimated_gross_profit / project.contract_amount) * 100.0, 2)
        collection_rate = round((received_amount / project.contract_amount) * 100.0, 2)
    else:
        estimated_margin_rate = 0.0
        collection_rate = 0.0

    net_cash_flow = round(received_amount - cash_outflow_amount, 2)
    cash_gap = round(max(0.0, cash_outflow_amount - received_amount), 2)

    if estimated_gross_profit < 0:
        margin_alert, margin_alert_level, margin_status = True, "红", "预计完工亏损（转负）"
    elif estimated_margin_rate < project.target_margin_rate:
        margin_alert = True
        margin_alert_level = "红"
        margin_status = f"低于控制线（{estimated_margin_rate:.1f}% < {project.target_margin_rate:.1f}%）"
    else:
        margin_alert, margin_alert_level, margin_status = False, "蓝", "毛利健康"

    budget_map = {
        "人力成本": baseline.labor_budget if baseline else 0.0,
        "分包/外协": baseline.subcontract_budget if baseline else 0.0,
        "软硬件/采购": baseline.procurement_budget if baseline else 0.0,
        "差旅/专项": baseline.travel_special_budget if baseline else 0.0,
        "间接/税费": baseline.indirect_tax_budget if baseline else 0.0,
    }
    actual_map = {k: 0.0 for k in STANDARD_COST_CATEGORIES}
    cost_breakdown: Dict[str, float] = {}
    for item in ledgers:
        if item.entry_type == "实际成本":
            cost_breakdown[item.category] = round(cost_breakdown.get(item.category, 0.0) + item.amount, 2)
            mapped = COST_CATEGORY_MAP.get(item.category, "软硬件/采购")
            actual_map[mapped] = round(actual_map.get(mapped, 0.0) + item.amount, 2)

    cost_structure_variance: List[Dict[str, Any]] = []
    for cat in STANDARD_COST_CATEGORIES:
        b_amt = round(budget_map[cat], 2)
        a_amt = round(actual_map[cat], 2)
        var_amt = round(a_amt - b_amt, 2)
        var_pct = round((var_amt / b_amt) * 100.0, 1) if b_amt > 0 else (100.0 if a_amt > 0 else 0.0)
        cost_structure_variance.append(
            {
                "category": cat,
                "budget": b_amt,
                "actual": a_amt,
                "variance": var_amt,
                "variance_pct": var_pct,
                "is_overrun": var_amt > 0.01,
            }
        )

    overrun_cats = sorted([x for x in cost_structure_variance if x["variance"] > 0], key=lambda x: -x["variance"])
    top_overrun_category = overrun_cats[0]["category"] if overrun_cats else "无超支分项"

    return {
        "contract_amount": round(project.contract_amount, 2),
        "target_cost": round(target_cost, 2),
        "actual_cost": round(actual_cost, 2),
        "etc_cost": etc_cost,
        "eac_cost": eac_cost,
        "cost_variance": round(actual_cost - target_cost, 2),
        "eac_variance": round(eac_cost - target_cost, 2),
        "cost_overrun_pct": cost_overrun_pct,
        "eac_overrun_pct": eac_overrun_pct,
        "cost_alert_level": cost_alert_level,
        "cost_alert_label": cost_alert_label,
        "recognized_revenue": round(recognized_revenue, 2),
        "invoiced_amount": round(invoiced_amount, 2),
        "received_amount": round(received_amount, 2),
        "cash_outflow_amount": round(cash_outflow_amount, 2),
        "net_cash_flow": net_cash_flow,
        "cash_gap": cash_gap,
        "uncollected_amount": round(max(0.0, project.contract_amount - received_amount), 2),
        "collection_rate_pct": collection_rate,
        "projected_total_cost": eac_cost,
        "estimated_gross_profit": estimated_gross_profit,
        "target_gross_profit": target_gross_profit,
        "estimated_margin_rate": estimated_margin_rate,
        "target_margin_rate": project.target_margin_rate,
        "realized_gross_profit": round(recognized_revenue - actual_cost, 2),
        "margin_alert": margin_alert,
        "margin_alert_level": margin_alert_level,
        "margin_status": margin_status,
        "cost_breakdown": cost_breakdown,
        "cost_structure_variance": cost_structure_variance,
        "top_overrun_category": top_overrun_category,
    }


def _parse_date(date_str: str) -> Optional[date]:
    if not date_str:
        return None
    try:
        return datetime.strptime(date_str[:10], "%Y-%m-%d").date()
    except ValueError:
        return None


def evaluate_receivable_overdue(
    baseline: Optional[BaselinePlan],
    received_amount: float,
    as_of: Optional[date] = None,
) -> Dict[str, Any]:
    ref_date = as_of or date.today()
    payment_plan = baseline.payment_plan if baseline else []
    remaining_received = max(0.0, received_amount)

    overdue_items: List[Dict[str, Any]] = []
    max_overdue_days = 0
    total_overdue_amount = 0.0
    highest_supervision = "正常"
    highest_alert = "蓝"

    for idx, node in enumerate(payment_plan):
        planned_amt = float(node.get("amount", 0.0))
        planned_date_str = str(node.get("planned_date", ""))
        milestone_name = str(node.get("name", f"第{idx + 1}期回款"))

        covered = min(planned_amt, remaining_received)
        remaining_received = max(0.0, remaining_received - covered)
        unpaid = round(planned_amt - covered, 2)

        due_dt = _parse_date(planned_date_str)
        overdue_days = 0
        supervision = "正常"
        alert = "蓝"

        if unpaid > 0.01 and due_dt is not None and ref_date > due_dt:
            overdue_days = (ref_date - due_dt).days
            for threshold_days, tier_label, tier_alert in RECEIVABLE_OVERDUE_LEVELS:
                if overdue_days >= threshold_days:
                    supervision = tier_label
                    alert = tier_alert
                    break
            if overdue_days >= 30:
                total_overdue_amount += unpaid
                if overdue_days > max_overdue_days:
                    max_overdue_days = overdue_days
                    highest_supervision = supervision
                if ALERT_SEVERITY[alert] > ALERT_SEVERITY[highest_alert]:
                    highest_alert = alert

        overdue_items.append(
            {
                "name": milestone_name,
                "planned_date": planned_date_str,
                "planned_amount": round(planned_amt, 2),
                "received_covered": round(covered, 2),
                "unpaid_amount": unpaid,
                "overdue_days": overdue_days,
                "overdue_months": round(overdue_days / 30.0, 1) if overdue_days > 0 else 0.0,
                "supervision_level": supervision,
                "alert_level": alert,
            }
        )

    return {
        "as_of_date": ref_date.isoformat(),
        "total_overdue_amount": round(total_overdue_amount, 2),
        "max_overdue_days": max_overdue_days,
        "max_overdue_months": round(max_overdue_days / 30.0, 1) if max_overdue_days > 0 else 0.0,
        "supervision_level": highest_supervision,
        "alert_level": highest_alert,
        "items": overdue_items,
    }


def calculate_timesheet_allocation(hours: float, daily_rate: float) -> float:
    if hours <= 0 or hours > 24:
        raise RuleViolationError("RULE_TIMESHEET_HOURS", "单日填报工时需在 0 至 24 小时之间。")
    if daily_rate < 0:
        raise RuleViolationError("RULE_TIMESHEET_RATE", "人天单价不能为负数。")
    return round((hours / HOURS_PER_PERSON_DAY) * daily_rate, 2)


def compute_overall_alert(
    schedule_eval: Dict[str, Any],
    cost_eval: Dict[str, Any],
    receivable_eval: Dict[str, Any],
    open_risk_alerts: List[str],
) -> Dict[str, Any]:
    candidates = [
        ("进度", schedule_eval["alert_level"]),
        ("成本", cost_eval["cost_alert_level"]),
        ("毛利", cost_eval["margin_alert_level"]),
        ("回款", receivable_eval["alert_level"]),
    ]
    for risk_level in open_risk_alerts:
        if risk_level in ALERT_SEVERITY:
            candidates.append(("风险", risk_level))

    overall = "蓝"
    reasons: List[str] = []
    for dimension, lvl in candidates:
        if ALERT_SEVERITY[lvl] > ALERT_SEVERITY[overall]:
            overall = lvl
        if ALERT_SEVERITY[lvl] >= ALERT_SEVERITY["黄"]:
            reasons.append(f"{dimension}:{lvl}")

    return {"overall_alert_level": overall, "alert_reasons": reasons}
