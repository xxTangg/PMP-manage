"""《销售项目管理办法》(版次:1) 确定性规则引擎（规则版本化 · 区分缺数与正常 · 严禁未来数据污染历史）。"""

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


class RuleViolationError(ValueError):
    """制度硬规则校验不通过时抛出的确定性异常。"""

    def __init__(self, rule_code: str, message: str) -> None:
        self.rule_code = rule_code
        self.message = message
        super().__init__(message)


def _parse_date(date_str: Optional[str]) -> Optional[date]:
    if not date_str:
        return None
    s = str(date_str).strip()[:10]
    for fmt in ("%Y-%m-%d", "%Y/%m/%d", "%Y.%m.%d"):
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            continue
    return None


def calendar_months_between(start_dt: date, end_dt: date) -> Tuple[int, int]:
    """精确计算两个日期之间跨越的完整自然月数与剩余天数（不使用固定 30 天折算）。"""
    if end_dt <= start_dt:
        return 0, 0
    months = (end_dt.year - start_dt.year) * 12 + (end_dt.month - start_dt.month)
    # 构造 start_dt + months 个自然月后的锚点日期（月末自动截断，如 1月31日 + 1月 = 2月28/29日）
    anchor_year = start_dt.year + (start_dt.month - 1 + months) // 12
    anchor_month = (start_dt.month - 1 + months) % 12 + 1
    anchor_day = min(start_dt.day, monthrange(anchor_year, anchor_month)[1])
    anchor = date(anchor_year, anchor_month, anchor_day)
    if anchor > end_dt:
        months -= 1
        anchor_year = start_dt.year + (start_dt.month - 1 + months) // 12
        anchor_month = (start_dt.month - 1 + months) % 12 + 1
        anchor_day = min(start_dt.day, monthrange(anchor_year, anchor_month)[1])
        anchor = date(anchor_year, anchor_month, anchor_day)
    rem_days = (end_dt - anchor).days
    return max(0, months), max(0, rem_days)


def filter_ledgers_as_of(
    ledgers: List[CostAndCashLedger],
    as_of: Optional[date] = None,
) -> Tuple[List[CostAndCashLedger], int]:
    """严格按数据截止日过滤台账，严禁未来发生/到账记录污染历史时点结果。"""
    if as_of is None:
        return list(ledgers), 0
    filtered: List[CostAndCashLedger] = []
    excluded_future = 0
    for item in ledgers:
        dt = _parse_date(item.occurred_date)
        cutoff = _parse_date(item.batch_as_of) if item.amount_scope == "cumulative" else None
        if (dt is not None and dt > as_of) or (cutoff is not None and cutoff > as_of):
            excluded_future += 1
            continue
        filtered.append(item)
    return filtered, excluded_future


def effective_ledgers_for_type(
    scoped_ledgers: List[CostAndCashLedger], entry_type: str,
) -> tuple[List[CostAndCashLedger], str, int]:
    """选取当前累计快照及截止日之后的增量流水。"""
    def cumulative_key(row: CostAndCashLedger) -> tuple[str, int]:
        return row.batch_as_of or row.occurred_date, row.import_batch_id or 0

    rows = [row for row in scoped_ledgers if row.entry_type == entry_type]
    cumulative = [row for row in rows if row.amount_scope == "cumulative"]
    if not cumulative:
        return rows, "", 0
    latest = max(map(cumulative_key, cumulative))
    flows = [row for row in rows if row.amount_scope != "cumulative"]
    after = [row for row in flows if row.occurred_date > latest[0]]
    return [row for row in cumulative if cumulative_key(row) == latest] + after, latest[0], len(flows) - len(after)


def monthly_ledger_series(ledgers: list[dict], snapshots: list[dict], as_of: date) -> tuple[dict, bool]:
    """用跨月快照增量折算累计口径，同区间逐笔流水仅计一次。"""
    metrics = {
        "收入确认": "recognized_revenue", "实际成本": "actual_cost",
        "回款到账": "received_amount", "现金支出": "cash_outflow", "分包借款": "cash_outflow",
    }
    buckets = defaultdict(lambda: dict.fromkeys(metrics.values(), 0.0))
    ref = as_of.isoformat()
    monthly = {}
    for snap in sorted(snapshots, key=lambda row: (row["snapshot_date"], row.get("id") or 0)):
        if snap["snapshot_date"] <= ref:
            monthly[snap["snapshot_date"][:7]] = snap
    ordered = list(monthly.values())
    scoped = [
        row for row in ledgers if not row.get("is_voided") and (day := _parse_date(row.get("occurred_date"))) and day <= as_of
    ]
    cumulative_types = {
        row["entry_type"] for row in scoped
        if row.get("amount_scope") == "cumulative" and (row.get("batch_as_of") or row["occurred_date"]) <= ref
    }
    covered = defaultdict(list)
    for kind in cumulative_types & metrics.keys():
        metric = metrics[kind]
        for previous, current in zip(ordered, ordered[1:]):
            prev_metrics, curr_metrics = previous["metrics"], current["metrics"]
            if (current.get("rule_version") == previous.get("rule_version")
                and curr_metrics.get("ledger_coverage", {}).get(kind)
                and metric in prev_metrics and metric in curr_metrics):
                prev_day, curr_day = previous["snapshot_date"], current["snapshot_date"]
                covered[kind].append((prev_day, curr_day))
                buckets[curr_day[:7]][metric] += max(0.0, curr_metrics[metric] - prev_metrics[metric])

    for row in scoped:
        kind, day = row.get("entry_type"), row["occurred_date"]
        if kind not in metrics or row.get("amount_scope") == "cumulative":
            continue
        coverage_kind = "现金支出" if kind == "分包借款" else kind
        if not any(start < day <= end for start, end in covered.get(coverage_kind, [])):
            buckets[day[:7]][metrics[kind]] += float(row["amount"])

    return dict(sorted(buckets.items())), bool((cumulative_types & metrics.keys()) - covered.keys())


def resize_cost_items(items: Dict[str, float], target: float) -> Dict[str, float]:
    if not items or sum(items.values()) <= 0:
        return {}
    ratio = target / sum(items.values())
    adjusted = {key: round(value * ratio, 2) for key, value in items.items()}
    largest = max(items, key=items.get)
    adjusted[largest] = round(adjusted[largest] + target - sum(adjusted.values()), 2)
    return adjusted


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
    """以实际决算日期校验发生日，允许决算前业务的历史补录。"""
    completed = _parse_date(settlement.settlement_completed_date) if settlement else None
    occurred = _parse_date(occurred_date) or date.today()
    if completed and occurred > completed:
        raise RuleViolationError(
            "RULE_5_SETTLEMENT_SEALED",
            f"项目「{project.name}」实际决算日为 {completed}，「{action_name}」的发生日 {occurred} 已超过封口日。",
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
    if settlement.settlement_status != "已完成" or not _parse_date(settlement.settlement_completed_date):
        missing_items.append("缺项目决算报告或实际完成日")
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

    if target_status == "已关闭":
        validate_closeout_conditions(project, settlement, actual_received)


def evaluate_schedule_alert(
    planned_duration_days: int,
    actual_elapsed_days: int,
    milestones: Optional[List[Dict[str, Any]]] = None,
    as_of: Optional[date] = None,
    original_planned_duration_days: Optional[int] = None,
) -> Dict[str, Any]:
    """第十七条 & 第四十四条：综合关键里程碑延期与总工期消耗偏差，缺失计划时明确标为数据不足。"""
    ref_date = as_of or date.today()
    ms_list = list(milestones or [])

    owners = {
        "红": "总经理办公会 / 项目管理部专项督办",
        "橙": "项目管理部专项督办+报分管领导",
        "黄": "分支机构督办",
        "蓝": "项目经理",
        "未评估": "数据不足",
    }
    final_indices = {
        idx for idx, ms in enumerate(ms_list)
        if ms.get("is_final_acceptance") is True
        or ("is_final_acceptance" not in ms and is_final_acceptance(str(ms.get("name") or "")))
    }
    if ms_list and not final_indices and not all("is_final_acceptance" in ms for ms in ms_list):
        final_indices.add(max(range(len(ms_list)), key=lambda idx: (ms_list[idx].get("planned_end") or "", idx)))

    milestone_details = []
    for idx, ms in enumerate(ms_list):
        name = str(ms.get("name") or f"里程碑 {idx + 1}")
        status = str(ms.get("status") or "未开始")
        planned_end = _parse_date(ms.get("planned_end"))
        actual_end = _parse_date(ms.get("actual_end"))
        actual_start = _parse_date(ms.get("actual_start"))
        if actual_end and actual_end > ref_date:
            actual_end = None
            status = "进行中"
        if actual_start and actual_start > ref_date:
            actual_start = None
            status = "未开始"
        planned_start = _parse_date(ms.get("planned_start"))
        planned_days = int(ms.get("planned_days") or 0)
        if planned_days <= 0 and planned_start and planned_end:
            planned_days = (planned_end - planned_start).days
        evaluated_end = actual_end or (ref_date if status != "已完成" else None)
        delay = max(0, (evaluated_end - planned_end).days) if evaluated_end and planned_end else 0
        final = idx in final_indices
        months, ratio = 0, None
        if evaluated_end is None:
            level = "蓝"
            basis = "里程碑已标记完成但缺少实际完成日，暂不按截止日计延期"
        elif final and planned_end:
            months, _ = calendar_months_between(planned_end, evaluated_end)
            level = next((level for limit, level in TERMINAL_MILESTONE_MONTH_TIERS if months >= limit), "蓝")
            basis = "终验按超过计划完成日的完整自然月分级"
        elif not final and planned_start and planned_days > 0:
            elapsed = max(0, (evaluated_end - (actual_start or planned_start)).days)
            ratio = (elapsed - planned_days) / planned_days * 100
            level = _duration_alert(ratio)
            basis = "阶段按实际已耗工期相对计划工期的延期率分级"
        elif not final and planned_end:
            level = next((level for limit, level in (
                (MILESTONE_DELAY_RED_DAYS, "红"), (MILESTONE_DELAY_ORANGE_DAYS, "橙"),
                (MILESTONE_DELAY_YELLOW_DAYS, "黄"),
            ) if delay >= limit), "蓝")
            basis = "因缺阶段开始日期，按延期天数辅助提醒"
        else:
            level = "黄" if status == "已滞后" else "未评估"
            basis = "缺少计划完成日期"
        milestone_details.append({
            **ms, "name": name, "status": status, "is_key": bool(ms.get("is_key", True)),
            "planned_end": ms.get("planned_end") or "",
            "actual_start": actual_start.isoformat() if actual_start else "",
            "actual_end": actual_end.isoformat() if actual_end else "",
            "planned_days": planned_days, "is_final_acceptance": final, "explicit_final_acceptance": ms.get("is_final_acceptance") is True, "delay_days": delay,
            "delay_calendar_months": months, "delay_ratio_pct": round(ratio, 2) if ratio is not None else None,
            "is_delayed": delay > 0 or (ratio is not None and ratio > 0) or status == "已滞后",
            "alert_level": level, "calculation_basis": basis,
        })

    key_milestones = [ms for ms in milestone_details if ms["is_key"] or ms["is_final_acceptance"]]
    delayed_milestones = [ms for ms in key_milestones if ms["is_delayed"]]
    max_ms_delay_days = max((ms["delay_days"] for ms in delayed_milestones), default=0)
    ms_level = max((ms["alert_level"] for ms in key_milestones), key=ALERT_SEVERITY.get, default="未评估")
    ms_owner = owners[ms_level]
    ms_label = (
        f"关键里程碑延期（最长 {max_ms_delay_days} 天）" if delayed_milestones
        else ("缺少里程碑计划" if ms_level == "未评估" else "里程碑按期推进")
    )

    # 2. 总工期偏差检查
    has_duration_plan = planned_duration_days is not None and int(planned_duration_days) > 0
    if not has_duration_plan and not ms_list:
        return {
            "assessment_status": "data_missing",
            "planned_duration_days": int(planned_duration_days or 0),
            "original_planned_duration_days": int(original_planned_duration_days or 0),
            "baseline_duration_adjustment_days": 0,
            "actual_elapsed_days": int(actual_elapsed_days or 0),
            "delay_days": 0,
            "delay_ratio_pct": None,
            "vs_original_delay_ratio_pct": None,
            "duration_alert_level": "未评估",
            "milestone_alert_level": "未评估",
            "alert_level": "未评估",
            "supervision_owner": "数据不足",
            "label": "数据不足（缺少计划工期与里程碑计划，无法评估进度）",
            "milestones": [],
            "delayed_milestones_count": 0,
            "max_milestone_delay_days": 0,
            "policy_clause": "第17条、第44条",
        }

    orig_dur = int(original_planned_duration_days or planned_duration_days or 0)
    dur_adj_days = int(planned_duration_days or 0) - orig_dur if (has_duration_plan and orig_dur > 0) else 0

    if has_duration_plan:
        delay_days = int(actual_elapsed_days or 0) - int(planned_duration_days)
        delay_ratio_pct: Optional[float] = round((delay_days / int(planned_duration_days)) * 100.0, 2)
        vs_orig_delay_pct: Optional[float] = (
            round(((int(actual_elapsed_days or 0) - orig_dur) / orig_dur) * 100.0, 2) if orig_dur > 0 else delay_ratio_pct
        )
        dur_level = _duration_alert(delay_days / int(planned_duration_days) * 100)
        dur_owner = owners[dur_level]
        dur_label = "总工期正常" if delay_days <= 0 else f"总工期延期（+{delay_ratio_pct:.1f}%）"
    else:
        delay_days = 0
        delay_ratio_pct = None
        vs_orig_delay_pct = None
        dur_level, dur_owner, dur_label = "未评估", "数据不足", "缺少计划工期"

    # 3. 综合进度预警：关键里程碑延期与总工期偏差取较高风险
    if ALERT_SEVERITY[ms_level] >= ALERT_SEVERITY[dur_level] and ms_level != "未评估":
        final_level = ms_level
        final_owner = ms_owner if ALERT_SEVERITY[ms_level] > ALERT_SEVERITY[dur_level] else dur_owner
        final_label = ms_label if ALERT_SEVERITY[ms_level] > ALERT_SEVERITY[dur_level] else (
            f"{dur_label}；{ms_label}" if delayed_milestones else dur_label
        )
    else:
        final_level = dur_level
        final_owner = dur_owner
        final_label = f"{dur_label}；{ms_label}" if delayed_milestones else dur_label

    return {
        "assessment_status": "evaluated",
        "planned_duration_days": int(planned_duration_days or 0),
        "original_planned_duration_days": orig_dur,
        "baseline_duration_adjustment_days": dur_adj_days,
        "actual_elapsed_days": int(actual_elapsed_days or 0),
        "delay_days": delay_days,
        "delay_ratio_pct": delay_ratio_pct if delay_ratio_pct is not None else 0.0,
        "delay_ratio_reliable": delay_ratio_pct is not None,
        "vs_original_delay_ratio_pct": vs_orig_delay_pct,
        "duration_alert_level": dur_level,
        "milestone_alert_level": ms_level,
        "alert_level": final_level,
        "supervision_owner": final_owner,
        "label": final_label,
        "milestones": milestone_details,
        "delayed_milestones_count": len(delayed_milestones),
        "max_milestone_delay_days": max_ms_delay_days,
        "policy_clause": "第17条、第44条",
    }


def evaluate_quality_alert(satisfaction_score: Optional[float]) -> Dict[str, Any]:
    """第四十四条 & 附件 19：客户满意度质量风险评估（未评价标为未评估而非正常）。"""
    if satisfaction_score is None:
        return {
            "assessment_status": "data_missing",
            "satisfaction_score": None,
            "alert_level": "未评估",
            "label": "待评价（暂无客户满意度数据）",
            "policy_clause": "第44条、附件19",
        }
    score = float(satisfaction_score)
    if score < 80:
        return {"assessment_status": "evaluated", "satisfaction_score": score, "alert_level": "橙", "label": f"三级质量风险（{score:.0f}分 < 80）", "policy_clause": "第44条、附件19"}
    if score < 85:
        return {"assessment_status": "evaluated", "satisfaction_score": score, "alert_level": "黄", "label": f"二级质量关注（{score:.0f}分）", "policy_clause": "第44条、附件19"}
    if score < 90:
        return {"assessment_status": "evaluated", "satisfaction_score": score, "alert_level": "蓝", "label": f"一级基本满意（{score:.0f}分）", "policy_clause": "第44条、附件19"}
    return {"assessment_status": "evaluated", "satisfaction_score": score, "alert_level": "蓝", "label": f"非常满意（{score:.0f}分）", "policy_clause": "第44条、附件19"}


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
                pending.append((day, row.amount))
            continue
        remaining = row.amount
        while pending and remaining > 0.01:
            day, balance = pending.popleft()
            applied = min(balance, remaining)
            remaining = round(remaining - applied, 2)
            if balance - applied > 0.01:
                pending.appendleft((day, round(balance - applied, 2)))

    oldest = pending[0][0] if pending else None
    outstanding = round(sum(amount for _, amount in pending), 2)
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


def match_payment_milestone(name: str, milestones: list[dict]) -> tuple[Optional[dict], str]:
    if not name:
        return None, "未填写前置里程碑名称"
    matches = [row for row in milestones if str(row.get("name") or "").strip() == name]
    if len(matches) == 1:
        return matches[0], ""
    return None, "存在多个同名里程碑，请核对" if matches else "未找到同名里程碑，请核对"


def evaluate_receivable_overdue(
    baseline: Optional[BaselinePlan],
    received_or_ledgers: Union[float, List[CostAndCashLedger]],
    as_of: Optional[date] = None,
    milestones: Optional[List[Dict[str, Any]]] = None,
    evidences: Optional[List[EvidenceItem]] = None,
) -> Dict[str, Any]:
    """第四十九条 & 第四十四条：
    - 严禁未来到账记录冲抵历史截止日 as_of 的逾期；
    - 优先按 payment_milestone 精准匹配节点，未指定节点的回款按计划日期升序冲抵并标注回退模式；
    - 采用自然月精确计算逾期月数（1/3/6/9 个自然月四档督办），不用固定 30 天折算；
    - 无回款计划时明确标注 data_missing，不误判正常。
    """
    ref_date = as_of or date.today()
    payment_plan = list(baseline.payment_plan) if (baseline and baseline.payment_plan) else []

    if not payment_plan:
        return {
            "assessment_status": "data_missing",
            "as_of_date": ref_date.isoformat(),
            "allocation_mode": "none",
            "total_overdue_amount": 0.0,
            "max_overdue_days": 0,
            "max_overdue_calendar_months": 0,
            "max_overdue_months": 0.0,
            "supervision_level": "数据不足",
            "alert_level": "未评估",
            "unallocated_receipts": 0.0,
            "items": [],
            "policy_clause": "第49条、第44条",
        }

    # 准备节点结构（保留原索引，按计划日期升序作为未指定节点回款的兜底冲抵顺序）
    nodes: List[Dict[str, Any]] = []
    for idx, node in enumerate(payment_plan):
        nodes.append(
            {
                "orig_idx": idx,
                "name": str(node.get("name", f"第{idx + 1}期回款")).strip(),
                "planned_date": str(node.get("planned_date", "")).strip(),
                "planned_dt": _parse_date(str(node.get("planned_date", ""))),
                "planned_amount": round(float(node.get("amount") or 0.0), 2),
                "has_planned_amount": node.get("amount") is not None,
                "invoiced_amount": None,
                "explicit_received": 0.0,
                "fallback_received": 0.0,
                "precondition_milestone": str(node.get("precondition_milestone", "")).strip(),
                "payment_condition": str(node.get("payment_condition", "")).strip(),
            }
        )

    explicit_used = False
    fallback_used = False
    unassigned_pool = 0.0
    unallocated_receipts = 0.0

    if isinstance(received_or_ledgers, list):
        scoped, _ = filter_ledgers_as_of(received_or_ledgers, ref_date)
        receipts, _, _ = effective_ledgers_for_type(scoped, "回款到账")
        invoices, _, _ = effective_ledgers_for_type(scoped, "开票记录")
        invoiced_by_node: Dict[str, float] = {}
        for invoice in invoices:
            key = invoice.payment_milestone.strip()
            invoiced_by_node[key] = invoiced_by_node.get(key, 0.0) + invoice.amount
        for node in nodes:
            if node["name"] in invoiced_by_node:
                node["invoiced_amount"] = round(invoiced_by_node[node["name"]], 2)
        for r in receipts:
            amt = round(float(r.amount or 0.0), 2)
            if amt <= 0:
                continue
            target_key = (r.payment_milestone or "").strip()
            matched_node = None
            if target_key:
                # 按已批准回款节点名称精确匹配。
                for nd in nodes:
                    if nd["name"] == target_key:
                        matched_node = nd
                        break
            if matched_node is not None:
                explicit_used = True
                remaining_cap = max(0.0, round(matched_node["planned_amount"] - matched_node["explicit_received"], 2))
                applied = min(amt, remaining_cap)
                matched_node["explicit_received"] = round(matched_node["explicit_received"] + applied, 2)
                overflow = round(amt - applied, 2)
                if overflow > 0.01:
                    unassigned_pool = round(unassigned_pool + overflow, 2)
            else:
                unassigned_pool = round(unassigned_pool + amt, 2)
    else:
        unassigned_pool = max(0.0, round(float(received_or_ledgers or 0.0), 2))

    # 对未标注节点的回款，按计划日期升序（而非数组顺序）依次冲抵未结清节点
    if unassigned_pool > 0.01:
        fallback_used = True
        date_sorted = sorted(
            nodes,
            key=lambda x: (x["planned_dt"] is None, x["planned_dt"] or date.max, x["orig_idx"]),
        )
        rem = unassigned_pool
        for nd in date_sorted:
            if rem <= 0.01:
                break
            already = nd["explicit_received"] + nd["fallback_received"]
            need = max(0.0, round(nd["planned_amount"] - already, 2))
            if need <= 0.01:
                continue
            applied = min(rem, need)
            nd["fallback_received"] = round(nd["fallback_received"] + applied, 2)
            rem = round(rem - applied, 2)
        unallocated_receipts = round(rem, 2)

    if explicit_used and fallback_used:
        allocation_mode = "mixed"
    elif explicit_used:
        allocation_mode = "explicit"
    elif fallback_used:
        allocation_mode = "date_order_fallback"
    else:
        allocation_mode = "none"

    overdue_items: List[Dict[str, Any]] = []
    max_overdue_days = 0
    max_cal_months = 0
    total_overdue_amount = 0.0
    highest_supervision = "正常"
    highest_alert = "蓝"

    for nd in nodes:
        covered = round(nd["explicit_received"] + nd["fallback_received"], 2)
        unpaid = round(max(0.0, nd["planned_amount"] - covered), 2)
        due_dt = nd["planned_dt"]

        overdue_days = 0
        cal_months = 0
        rem_days = 0
        supervision = "正常"
        alert = "蓝"

        if unpaid > 0.01 and due_dt is not None and ref_date > due_dt:
            overdue_days = (ref_date - due_dt).days
            cal_months, rem_days = calendar_months_between(due_dt, ref_date)
            for min_months, tier_label, tier_alert in RECEIVABLE_OVERDUE_MONTH_TIERS:
                if cal_months >= min_months:
                    supervision = tier_label
                    alert = tier_alert
                    break
            if cal_months >= 1:
                total_overdue_amount = round(total_overdue_amount + unpaid, 2)
                if cal_months > max_cal_months or (cal_months == max_cal_months and overdue_days > max_overdue_days):
                    max_cal_months = cal_months
                    max_overdue_days = overdue_days
                    highest_supervision = supervision
                if ALERT_SEVERITY[alert] > ALERT_SEVERITY[highest_alert]:
                    highest_alert = alert
            else:
                # 逾期不足 1 个自然月：不触发督办，但记录轻微逾期提醒
                supervision = f"逾期未满1个月({overdue_days}天)"
                if overdue_days > max_overdue_days and max_cal_months == 0:
                    max_overdue_days = overdue_days

        pre_ms_name = nd["precondition_milestone"]
        precondition_status = "无前置绑定"
        precondition_message = ""
        overdue_root_cause = ""
        if pre_ms_name or nd["payment_condition"]:
            matched_ms, precondition_message = match_payment_milestone(pre_ms_name, milestones or [])
            if not matched_ms:
                precondition_status = "匹配待核对"
            else:
                ev = next((e for e in reversed(evidences or [])
                           if e.verification_status in ("已确认完成", "确认未完成") and
                           ((e.related_milestone or "").strip() == pre_ms_name or
                            (e.check_key == "final_acceptance" and matched_ms.get("is_final_acceptance")
                             and sum(bool(m.get("is_final_acceptance")) for m in milestones or []) == 1))), None)
                if ev:
                    precondition_status = ev.verification_status
                elif matched_ms.get("status") == "已完成" and not matched_ms.get("is_final_acceptance"):
                    precondition_status = "已确认完成"
                elif matched_ms.get("actual_start") and not matched_ms.get("is_final_acceptance"):
                    precondition_status = "进行中"
                else:
                    precondition_status = "缺少证据待核实"

        if unpaid > 0.01 and overdue_days > 0:
            if precondition_status == "确认未完成":
                overdue_root_cause = "前置里程碑/验收未完成（未达合同收款条件）"
            elif precondition_status in ("缺少证据待核实", "匹配待核对"):
                overdue_root_cause = "缺少验收/前置完成证据（待核实是否已达收款条件）"
            elif nd["invoiced_amount"] is not None and nd["invoiced_amount"] < nd["planned_amount"]:
                overdue_root_cause = "已达条件但未足额开票"
            elif nd["invoiced_amount"] is not None and nd["invoiced_amount"] >= nd["planned_amount"]:
                overdue_root_cause = "已开票客户拖欠"
            else:
                overdue_root_cause = "待核查验收与开票进度"

        overdue_items.append(
            {
                "name": nd["name"],
                "planned_date": nd["planned_date"],
                "planned_amount": nd["planned_amount"] if nd["has_planned_amount"] else None,
                "invoiced_amount": nd["invoiced_amount"],
                "received_covered": covered,
                "explicit_received": nd["explicit_received"],
                "fallback_received": nd["fallback_received"],
                "unpaid_amount": unpaid,
                "overdue_days": overdue_days,
                "overdue_calendar_months": cal_months,
                "overdue_remainder_days": rem_days,
                "overdue_months": round(cal_months + rem_days / 30.0, 1) if overdue_days > 0 else 0.0,
                "supervision_level": supervision,
                "alert_level": alert,
                "precondition_milestone": pre_ms_name,
                "payment_condition": nd["payment_condition"],
                "precondition_status": precondition_status,
                "precondition_message": precondition_message,
                "overdue_root_cause": overdue_root_cause,
            }
        )

    has_plan = any(nd["has_planned_amount"] and nd["planned_dt"] for nd in nodes)
    return {
        "assessment_status": "evaluated" if has_plan else "data_missing",
        "as_of_date": ref_date.isoformat(),
        "allocation_mode": allocation_mode,
        "planned_receivable_to_date": round(sum(
            nd["planned_amount"] for nd in nodes if nd["planned_dt"] and nd["planned_dt"] <= ref_date
        ), 2),
        "missing_planned_amount": any(not nd["has_planned_amount"] for nd in nodes),
        "total_overdue_amount": round(total_overdue_amount, 2),
        "max_overdue_days": max_overdue_days,
        "max_overdue_calendar_months": max_cal_months,
        "max_overdue_months": round(max_cal_months + (max_overdue_days % 30) / 30.0, 1) if max_cal_months > 0 else round(max_overdue_days / 30.0, 1),
        "supervision_level": highest_supervision,
        "alert_level": highest_alert if has_plan else "未评估",
        "unallocated_receipts": unallocated_receipts,
        "items": overdue_items,
        "policy_clause": "第49条、第44条",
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
    *, matrix_only: bool = False,
) -> Dict[str, Any]:
    """区分业务预警与综合风险等级；仅在已评估维度中取最高等级，若核心维度均缺失则返回「未评估」。"""
    core_candidates = [
        ("进度", schedule_eval["alert_level"]),
        ("实际成本", cost_eval.get("actual_cost_alert_level", cost_eval["cost_alert_level"])),
        ("完工预测", cost_eval.get("eac_forecast_alert_level", "未评估")),
        ("同期计划", cost_eval.get("period_plan", {}).get("alert_level", "未评估")),
        ("毛利", cost_eval["margin_alert_level"]),
        ("回款", receivable_eval["alert_level"]),
    ]
    extra_candidates: List[Tuple[str, str]] = [("质量", quality_eval["alert_level"])]
    if matrix_only:
        core_candidates = [pair for pair in core_candidates if pair[0] not in ("完工预测", "同期计划")]
    loan = cost_eval.get("subcontract_loan") or {}
    if not matrix_only and (float(loan.get("outstanding_loan_amount", 0.0) or 0.0) > 0 or loan.get("alert_level") in ("黄", "橙", "红")):
        extra_candidates.append(("借款", loan.get("alert_level", "蓝")))
    for risk_level in open_risk_alerts:
        if risk_level in ALERT_SEVERITY and risk_level != "未评估":
            extra_candidates.append(("风险", risk_level))

    all_candidates = core_candidates + extra_candidates
    core_evaluated = [lvl for _, lvl in core_candidates if lvl != "未评估"]
    extra_warnings = [lvl for _, lvl in extra_candidates if lvl in ("黄", "橙", "红")]
    if not core_evaluated and not extra_warnings:
        return {"overall_alert_level": "未评估", "alert_reasons": ["核心经营数据不足，暂无法判定综合等级"]}

    overall = "蓝"
    reasons: List[str] = []
    for dimension, lvl in all_candidates:
        if lvl == "未评估":
            continue
        if ALERT_SEVERITY[lvl] > ALERT_SEVERITY[overall]:
            overall = lvl
        if ALERT_SEVERITY[lvl] >= ALERT_SEVERITY["黄"]:
            reasons.append(f"{dimension}:{lvl}")

    return {"overall_alert_level": overall, "alert_reasons": reasons}
