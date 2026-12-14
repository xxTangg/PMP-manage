"""进度里程碑、质量满意度与综合预警等级评估。"""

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

from pmp.domain.rules.ledger import _parse_date, calendar_months_between
from pmp.domain.rules.governance import _duration_alert, is_final_acceptance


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
        completion_evidence_missing = (status == "已完成" and actual_end is None)
        if evaluated_end is None:
            level = "蓝"
            basis = "里程碑已标记完成但缺少实际完成日，缺完成凭据（待核实）"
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
            "completion_evidence_missing": completion_evidence_missing,
            "data_status": "待核实" if completion_evidence_missing else ("已确认" if status == "已完成" and actual_end else ("数据不足" if not planned_end else "已填报待确认")),
            "is_delayed": delay > 0 or (ratio is not None and ratio > 0) or status == "已滞后",
            "alert_level": level, "calculation_basis": basis,
        })

    key_milestones = [ms for ms in milestone_details if ms["is_key"] or ms["is_final_acceptance"]]
    delayed_milestones = [ms for ms in key_milestones if ms["is_delayed"]]
    unverified_completed_ms = [ms for ms in milestone_details if ms.get("completion_evidence_missing")]
    max_ms_delay_days = max((ms["delay_days"] for ms in delayed_milestones), default=0)
    ms_level = max((ms["alert_level"] for ms in key_milestones), key=ALERT_SEVERITY.get, default="未评估")
    ms_owner = owners[ms_level]
    ms_label = (
        f"关键里程碑延期（最长 {max_ms_delay_days} 天）" if delayed_milestones
        else (f"已完成节点缺日期/凭据（{len(unverified_completed_ms)}个待核实）" if unverified_completed_ms
              else ("缺少里程碑计划" if ms_level == "未评估" else "里程碑按期推进"))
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
            f"{dur_label}；{ms_label}" if (delayed_milestones or unverified_completed_ms) else dur_label
        )
    else:
        final_level = dur_level
        final_owner = dur_owner
        final_label = f"{dur_label}；{ms_label}" if (delayed_milestones or unverified_completed_ms) else dur_label
    if unverified_completed_ms and final_label == "总工期正常":
        final_label = f"总工期未超限，但{len(unverified_completed_ms)}个已完成里程碑缺实际完成日期/凭据（待核实）"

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
        "missing_evidence_milestones_count": len(unverified_completed_ms),
        "has_unverified_completions": bool(unverified_completed_ms),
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
