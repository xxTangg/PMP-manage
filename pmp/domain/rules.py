"""《销售项目管理办法》(版次:1) 确定性规则引擎（1:1 映射具体条款号）。"""

from __future__ import annotations

from datetime import date, datetime
from typing import Any, Dict, List, Optional

from pmp.domain.config import (
    ALERT_SEVERITY,
    ALLOWED_STATUS_TRANSITIONS,
    CHANGE_IMPORTANT_PCT,
    CHANGE_MAJOR_PCT,
    COST_CATEGORY_MAP,
    COST_OVERRUN_ORANGE_PCT,
    COST_OVERRUN_RED_PCT,
    HOURS_PER_PERSON_DAY,
    MARGIN_CRITICAL_FLOOR_PCT,
    RECEIVABLE_OVERDUE_LEVELS,
    SCALE_THRESHOLDS,
    SCHEDULE_DELAY_ORANGE_PCT,
    SCHEDULE_DELAY_RED_PCT,
    SCHEDULE_DELAY_YELLOW_PCT,
    SEALED_STATUSES,
    STANDARD_COST_ITEMS,
    SUBCONTRACT_LOAN_MAX_DAYS,
)
from pmp.domain.models import BaselinePlan, CostAndCashLedger, FieldDefinition, Project, SettlementAndCloseout


class RuleViolationError(ValueError):
    """制度硬规则校验不通过时抛出的确定性异常。"""

    def __init__(self, rule_code: str, message: str) -> None:
        self.rule_code = rule_code
        self.message = message
        super().__init__(message)


def determine_scale_level(contract_amount: float) -> str:
    """第三条(三)：按合同金额自动判定规模分级（1000万/300万/30万）。"""
    amt = float(contract_amount or 0.0)
    for threshold, level in SCALE_THRESHOLDS:
        if amt >= threshold:
            return level
    return "零星"


def summarize_cost_items(cost_items: Dict[str, float]) -> Dict[str, float]:
    """将 11 项标准成本科目汇总到 5 大汇总列并计算总目标成本。"""
    sums = {
        "labor_budget": 0.0,
        "subcontract_budget": 0.0,
        "procurement_budget": 0.0,
        "travel_special_budget": 0.0,
        "indirect_tax_budget": 0.0,
    }
    for spec in STANDARD_COST_ITEMS:
        amt = float(cost_items.get(spec["name"], 0.0) or 0.0)
        sums[spec["summary_field"]] = round(sums[spec["summary_field"]] + amt, 2)
    sums["total_target_cost"] = round(sum(sums.values()), 2)
    return sums


def classify_change_level(
    budget_delta: float,
    days_delta: int,
    base_budget: float,
    base_days: int,
) -> Dict[str, Any]:
    """第十二条 & 第四十四条：按预算/工期变动比例自动判定变更分级与风险等级。"""
    b_pct = abs(budget_delta / base_budget) * 100.0 if base_budget > 0 else 0.0
    d_pct = abs(days_delta / base_days) * 100.0 if base_days > 0 else 0.0
    max_pct = round(max(b_pct, d_pct), 1)

    if max_pct > CHANGE_MAJOR_PCT:
        level = "重大变更"
    elif max_pct > CHANGE_IMPORTANT_PCT:
        level = "重要变更"
    else:
        level = "一般变更"

    if max_pct > 50.0:
        risk_alert = "红"
    elif max_pct > 30.0:
        risk_alert = "橙"
    elif max_pct > 20.0:
        risk_alert = "黄"
    else:
        risk_alert = "蓝"

    return {"change_level": level, "change_ratio_pct": max_pct, "risk_alert_level": risk_alert}


def get_rule_governance_spec() -> Dict[str, Any]:
    return {
        "policy_name": "《销售项目管理办法》(版次:1 · 17章65条)",
        "scale_thresholds_wan": {"重大": "≥1000万", "中型": "300~1000万", "小型": "30~300万", "零星": "<30万"},
        "cost_overrun_thresholds_pct": {"orange": COST_OVERRUN_ORANGE_PCT, "red": COST_OVERRUN_RED_PCT, "margin_floor": MARGIN_CRITICAL_FLOOR_PCT},
        "schedule_delay_thresholds_pct": {
            "yellow": SCHEDULE_DELAY_YELLOW_PCT,
            "orange": SCHEDULE_DELAY_ORANGE_PCT,
            "red": SCHEDULE_DELAY_RED_PCT,
        },
        "change_thresholds_pct": {"important": CHANGE_IMPORTANT_PCT, "major": CHANGE_MAJOR_PCT},
        "subcontract_loan_max_days": SUBCONTRACT_LOAN_MAX_DAYS,
        "receivable_overdue_tiers_days": [
            {"days": 30, "label": "1个月提示", "alert": "黄"},
            {"days": 90, "label": "重点督办", "alert": "橙"},
            {"days": 180, "label": "项目管理部督办", "alert": "红"},
            {"days": 270, "label": "公司层面督办", "alert": "红"},
        ],
        "notes": "依据第3/8/12/17/27/37/44/49/50/51条：含自动规模划档、涉密定密卡点、11项标准成本偏差、90天分包借款预警、满意度风险与EAC完工预测。",
    }


def validate_custom_fields_for_stage(
    project: Project,
    target_stage: str,
    field_defs: List[FieldDefinition],
) -> None:
    """按业务类型、规模分级与阶段校验自定义管理字段是否必填。"""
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

    if missing:
        raise RuleViolationError(
            "RULE_CUSTOM_FIELD_REQUIRED",
            f"当前阶段「{target_stage}」缺少必填管理字段：" + "、".join(missing) + "。",
        )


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


def validate_not_sealed(project: Project, action_name: str) -> None:
    """第五十条：项目决算后不允许发起项目变更和新增采购需求。"""
    if project.status in SEALED_STATUSES:
        raise RuleViolationError(
            "RULE_5_SETTLEMENT_SEALED",
            f"依据第50条：项目「{project.name}」当前处于「{project.status}」封口状态，禁止执行「{action_name}」。",
        )


def validate_closeout_conditions(
    project: Project,
    settlement: Optional[SettlementAndCloseout],
    actual_received: float,
) -> None:
    """第五十一条 & 第十条：决算完成并全部回款方可正常关闭；异常关闭须履行专项/总经理办公会审批。"""
    if settlement is None:
        raise RuleViolationError("RULE_5_CLOSEOUT_MISSING", "缺少验收与决算单，无法执行项目关闭。")

    receivable_ok = settlement.receivable_cleared or (
        project.contract_amount > 0 and actual_received >= project.contract_amount - 0.01
    )
    missing_items: List[str] = []
    if settlement.final_acceptance_status != "已通过":
        missing_items.append("客户正式验收未通过")
    if settlement.settlement_status != "已完成":
        missing_items.append("项目决算报告未完成")
    if not receivable_ok:
        missing_items.append(
            f"合同回款尚未结清（已回款 {actual_received:,.2f} / 合同额 {project.contract_amount:,.2f}）"
        )
    if not settlement.archive_completed:
        missing_items.append("决算归档清单未全部勾选完成")

    if missing_items:
        if settlement.abnormal_close_approved and settlement.abnormal_close_reason.strip():
            return
        raise RuleViolationError(
            "RULE_5_CLOSEOUT_BLOCKED",
            "依据第51条，项目不满足正常关闭条件："
            + "；".join(missing_items)
            + "。如确需异常关闭（第10条），请勾选专项/总经理办公会审批标识并填写依据。",
        )


def validate_status_transition(
    project: Project,
    target_status: str,
    project_code: Optional[str] = None,
    has_baseline: bool = False,
    settlement: Optional[SettlementAndCloseout] = None,
    actual_received: float = 0.0,
    field_defs: Optional[List[FieldDefinition]] = None,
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

    if field_defs:
        validate_custom_fields_for_stage(project, target_status, field_defs)

    if target_status == "已关闭":
        validate_closeout_conditions(project, settlement, actual_received)


def evaluate_schedule_alert(planned_duration_days: int, actual_elapsed_days: int) -> Dict[str, Any]:
    """第十七条 & 第四十四条：进度滞后四级预警。"""
    if planned_duration_days <= 0:
        return {
            "planned_duration_days": planned_duration_days,
            "actual_elapsed_days": actual_elapsed_days,
            "delay_days": 0,
            "delay_ratio_pct": 0.0,
            "alert_level": "蓝",
            "supervision_owner": "项目经理",
            "label": "正常",
        }

    delay_days = actual_elapsed_days - planned_duration_days
    delay_ratio_pct = round((delay_days / planned_duration_days) * 100.0, 2)

    if delay_ratio_pct >= SCHEDULE_DELAY_RED_PCT or delay_days >= 180:
        level, owner, label = "红", "总经理办公会专项督办", f"四级严重滞后（+{delay_ratio_pct:.1f}%）"
    elif delay_ratio_pct >= SCHEDULE_DELAY_ORANGE_PCT or delay_days >= 90:
        level, owner, label = "橙", "项目管理部专项督办+报分管领导", f"三级显著滞后（+{delay_ratio_pct:.1f}%）"
    elif delay_ratio_pct >= SCHEDULE_DELAY_YELLOW_PCT or delay_days >= 60:
        level, owner, label = "黄", "分支机构督办", f"二级中度滞后（+{delay_ratio_pct:.1f}%）"
    else:
        level, owner = "蓝", "项目经理自行整改"
        label = "正常" if delay_ratio_pct <= 0 else f"一级轻微偏差（+{delay_ratio_pct:.1f}%）"

    return {
        "planned_duration_days": planned_duration_days,
        "actual_elapsed_days": actual_elapsed_days,
        "delay_days": delay_days,
        "delay_ratio_pct": delay_ratio_pct,
        "alert_level": level,
        "supervision_owner": owner,
        "label": label,
    }


def evaluate_quality_alert(satisfaction_score: Optional[float]) -> Dict[str, Any]:
    """第四十四条 & 附件 19：客户满意度质量风险评估。"""
    if satisfaction_score is None:
        return {"satisfaction_score": None, "alert_level": "蓝", "label": "待评价"}
    score = float(satisfaction_score)
    if score < 80:
        return {"satisfaction_score": score, "alert_level": "橙", "label": f"三级质量风险（{score:.0f}分 < 80）"}
    if score < 85:
        return {"satisfaction_score": score, "alert_level": "黄", "label": f"二级质量关注（{score:.0f}分）"}
    if score < 90:
        return {"satisfaction_score": score, "alert_level": "蓝", "label": f"一级基本满意（{score:.0f}分）"}
    return {"satisfaction_score": score, "alert_level": "蓝", "label": f"非常满意（{score:.0f}分）"}


def _parse_date(date_str: str) -> Optional[date]:
    if not date_str:
        return None
    try:
        return datetime.strptime(date_str[:10], "%Y-%m-%d").date()
    except ValueError:
        return None


def evaluate_subcontract_loans(ledgers: List[CostAndCashLedger], as_of: Optional[date] = None) -> Dict[str, Any]:
    """第二十七条：分包项目借款余额与 90 天期限红线监控。"""
    ref = as_of or date.today()
    loans = sorted([x for x in ledgers if x.entry_type == "分包借款"], key=lambda x: x.occurred_date)
    repaid = sum(x.amount for x in ledgers if x.entry_type == "借款冲抵")

    outstanding = 0.0
    max_days = 0
    overdue_90 = False
    remaining_repaid = repaid

    for ln in loans:
        covered = min(ln.amount, remaining_repaid)
        remaining_repaid = max(0.0, remaining_repaid - covered)
        unpaid = round(ln.amount - covered, 2)
        if unpaid > 0.01:
            outstanding += unpaid
            dt = _parse_date(ln.occurred_date)
            if dt and ref > dt:
                age = (ref - dt).days
                if age > max_days:
                    max_days = age
                if age > SUBCONTRACT_LOAN_MAX_DAYS:
                    overdue_90 = True

    return {
        "outstanding_loan_amount": round(outstanding, 2),
        "max_loan_days": max_days,
        "overdue_90_days": overdue_90,
        "alert_level": "红" if overdue_90 else ("黄" if outstanding > 0 and max_days >= 60 else "蓝"),
    }


def evaluate_cost_and_margin(
    project: Project,
    baseline: Optional[BaselinePlan],
    ledgers: List[CostAndCashLedger],
    as_of: Optional[date] = None,
) -> Dict[str, Any]:
    """第三十七条 + 第四十四条 + 附件 5/13/17：11 项标准成本偏差 + EAC 完工预测 + 权责/现金双口径。"""
    target_cost = baseline.total_target_cost if baseline else 0.0
    actual_cost = sum(x.amount for x in ledgers if x.entry_type == "实际成本")
    recognized_revenue = sum(x.amount for x in ledgers if x.entry_type == "收入确认")
    invoiced_amount = sum(x.amount for x in ledgers if x.entry_type == "开票记录")
    received_amount = sum(x.amount for x in ledgers if x.entry_type == "回款到账")
    cash_outflow_amount = sum(x.amount for x in ledgers if x.entry_type in ("现金支出", "分包借款"))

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

    # 11 项标准成本科目预算 vs 实际偏差
    budget_items: Dict[str, float] = {}
    if baseline and baseline.cost_items:
        for spec in STANDARD_COST_ITEMS:
            budget_items[spec["name"]] = round(float(baseline.cost_items.get(spec["name"], 0.0) or 0.0), 2)
    elif baseline:
        # 兼容无细项的旧基线
        budget_items = {spec["name"]: 0.0 for spec in STANDARD_COST_ITEMS}
        budget_items["自有员工成本"] = baseline.labor_budget
        budget_items["外协服务费"] = baseline.subcontract_budget
        budget_items["软硬件采购/租赁费"] = baseline.procurement_budget
        budget_items["其他直接费(差旅/招待/交通)"] = baseline.travel_special_budget
        budget_items["税费"] = baseline.indirect_tax_budget
    else:
        budget_items = {spec["name"]: 0.0 for spec in STANDARD_COST_ITEMS}

    actual_items = {spec["name"]: 0.0 for spec in STANDARD_COST_ITEMS}
    cost_breakdown: Dict[str, float] = {}
    for item in ledgers:
        if item.entry_type == "实际成本":
            cost_breakdown[item.category] = round(cost_breakdown.get(item.category, 0.0) + item.amount, 2)
            mapped = COST_CATEGORY_MAP.get(item.category, "软硬件采购/租赁费")
            actual_items[mapped] = round(actual_items.get(mapped, 0.0) + item.amount, 2)

    cost_structure_variance: List[Dict[str, Any]] = []
    any_item_overrun = False
    for spec in STANDARD_COST_ITEMS:
        name = spec["name"]
        b_amt = round(budget_items.get(name, 0.0), 2)
        a_amt = round(actual_items.get(name, 0.0), 2)
        var_amt = round(a_amt - b_amt, 2)
        var_pct = round((var_amt / b_amt) * 100.0, 1) if b_amt > 0 else (100.0 if a_amt > 0 else 0.0)
        is_over = var_amt > 0.01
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
                    "is_overrun": is_over,
                }
            )

    overrun_cats = sorted([x for x in cost_structure_variance if x["variance"] > 0], key=lambda x: -x["variance"])
    top_overrun_category = overrun_cats[0]["category"] if overrun_cats else "无超支分项"

    # 第 37 条 & 第 44 条综合成本预警判定
    effective_overrun_pct = max(cost_overrun_pct, eac_overrun_pct)
    if (project.contract_amount > 0 and eac_cost > project.contract_amount) or effective_overrun_pct > COST_OVERRUN_RED_PCT:
        cost_alert_level = "红"
        cost_alert_label = f"四级红灯（预计完工超支 +{effective_overrun_pct:.1f}%）"
    elif effective_overrun_pct > COST_OVERRUN_ORANGE_PCT:
        cost_alert_level = "橙"
        cost_alert_label = f"三级橙灯（超目标成本 +{effective_overrun_pct:.1f}%）"
    elif effective_overrun_pct > 0 or any_item_overrun:
        cost_alert_level = "黄"
        cost_alert_label = f"二级黄灯（单项超预算：{top_overrun_category}）"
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

    # 第四十四条毛利判定：<0% 四级红灯；<3% 三级橙灯；低于项目控制线标红
    if estimated_gross_profit < 0:
        margin_alert, margin_alert_level, margin_status = True, "红", "四级亏损（毛利率<0%）"
    elif estimated_margin_rate < MARGIN_CRITICAL_FLOOR_PCT:
        margin_alert, margin_alert_level, margin_status = True, "红", f"低于3%底线（{estimated_margin_rate:.1f}%）"
    elif estimated_margin_rate < project.target_margin_rate:
        margin_alert = True
        margin_alert_level = "橙" if project.low_margin_approved else "红"
        margin_status = f"低于控制线（{estimated_margin_rate:.1f}% < {project.target_margin_rate:.1f}%）"
    else:
        margin_alert, margin_alert_level, margin_status = False, "蓝", "毛利健康"

    loan_eval = evaluate_subcontract_loans(ledgers, as_of=as_of)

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
        "net_cash_flow": round(received_amount - cash_outflow_amount, 2),
        "cash_gap": round(max(0.0, cash_outflow_amount - received_amount), 2),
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
        "subcontract_loan": loan_eval,
    }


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
    quality_eval: Dict[str, Any],
    open_risk_alerts: List[str],
) -> Dict[str, Any]:
    candidates = [
        ("进度", schedule_eval["alert_level"]),
        ("成本", cost_eval["cost_alert_level"]),
        ("毛利", cost_eval["margin_alert_level"]),
        ("回款", receivable_eval["alert_level"]),
        ("质量", quality_eval["alert_level"]),
        ("借款", cost_eval["subcontract_loan"]["alert_level"]),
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
