"""趋势预测共享常量、基础辅助函数与数据置信度评估。"""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any, Dict, List, Optional, Tuple

from pmp.domain.config import (
    ALERT_SEVERITY,
    RECEIVABLE_OVERDUE_MONTH_TIERS,
    SCALE_LEVELS,
)
from pmp.domain.rules import _parse_date, monthly_ledger_series


_OUTSOURCING_CATEGORIES = {"外协服务费", "劳务派遣成本", "外协分包", "分包/外协", "劳务外包"}

_ACTIVE_STATUSES = {"已立项执行", "验收中", "决算中"}

_SOFTWARE_FAMILY = {"软件销售类项目", "软件技术类项目", "网络安全类项目"}

_DELIVERY_FAMILY = {"系统集成类项目", "算力服务类项目", "设备销售类项目", "系统运维项目"}

def _calendar_months_between(start: date, end: date) -> int:
    """精确计算 start 到 end 之间满多少个自然月（与 rules.py 口径一致）。"""
    if end <= start:
        return 0
    months = (end.year - start.year) * 12 + (end.month - start.month)
    if end.day < start.day:
        months -= 1
    return max(0, months)

def _safe_float(val: Any, default: float = 0.0) -> float:
    try:
        return float(val) if val is not None else default
    except (TypeError, ValueError):
        return default

def _top_overrun_name(val: Any) -> str:
    if isinstance(val, dict):
        val = val.get("category") or ""
    s = str(val or "").strip()
    return "" if s in ("", "无超支分项", "无超支项", "数据不足") else s

def _fmt_wan(amount: float) -> str:
    return f"¥{amount / 10000.0:.2f}万"

def _supervision_tier_for_months(months: int) -> Tuple[str, str]:
    for threshold, label, alert in RECEIVABLE_OVERDUE_MONTH_TIERS:
        if months >= threshold:
            return label, alert
    return "正常", "蓝"

def _parse_iso_prefix(val: Optional[str]) -> Optional[date]:
    if not val:
        return None
    return _parse_date(str(val)[:10])

def _dedup_snapshots_asc(snapshots: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """将快照按 snapshot_date 升序排列，同一天仅保留最新一条。"""
    by_date: Dict[str, Dict[str, Any]] = {}
    for snap in sorted(snapshots, key=lambda x: (str(x.get("snapshot_date") or ""), int(x.get("id") or 0))):
        d = str(snap.get("snapshot_date") or "")[:10]
        if d:
            by_date[d] = snap
    return [by_date[k] for k in sorted(by_date.keys())]

def _evaluate_confidence(
    project: Dict[str, Any],
    metrics: Dict[str, Any],
    baseline: Optional[Dict[str, Any]],
    ordered_snaps: List[Dict[str, Any]],
    monthly_series: Dict[str, Dict[str, float]],
    data_gaps: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """评估趋势外推的数据质量与置信度，给出显式边界说明。"""
    status = project.get("status", "")
    contract_amount = _safe_float(metrics.get("contract_amount"))
    target_cost = _safe_float(metrics.get("target_cost"))
    actual_cost = _safe_float(metrics.get("actual_cost"))
    recognized_revenue = _safe_float(metrics.get("recognized_revenue"))
    eac_reliable = bool(metrics.get("eac_reliable"))
    planned_days = int((baseline or {}).get("planned_duration_days") or 0)
    elapsed_days = int((baseline or {}).get("actual_elapsed_days") or 0)

    notes: List[str] = []
    snap_count = len(ordered_snaps)
    snap_span_days = 0
    if snap_count >= 2:
        d0 = _parse_date(ordered_snaps[0].get("snapshot_date"))
        d1 = _parse_date(ordered_snaps[-1].get("snapshot_date"))
        if d0 and d1:
            snap_span_days = max(0, (d1 - d0).days)

    cost_months = [ym for ym, v in monthly_series.items() if v["actual_cost"] > 0]
    cash_months = [ym for ym, v in monthly_series.items() if v["received_amount"] > 0 or v["cash_outflow"] > 0]

    if status in ("商机筹备", "已终止") or not baseline or contract_amount <= 0 or target_cost <= 0:
        reason = "项目尚处商机筹备/已终止阶段，或缺少有效合同额与目标成本基线，暂不进行趋势外推。"
        return {
            "level": "数据不足",
            "code": "insufficient",
            "snapshot_count": snap_count,
            "snapshot_span_days": snap_span_days,
            "cost_month_count": len(cost_months),
            "reason": reason,
            "data_quality_notes": [reason],
        }

    # 进度填报滞后检测：成本已消耗超 15%，但实际已过工期与确认收入均为 0
    progress_lag_suspected = (
        actual_cost > target_cost * 0.15
        and elapsed_days == 0
        and recognized_revenue <= 0
    )
    if progress_lag_suspected:
        notes.append("成本已发生但实际工期与收入进度均未填报，进度斜率暂不外推，避免将补录/集中入账误判为失速。")
    if not eac_reliable:
        notes.append("尚未填报剩余预计成本（ETC），完工成本与毛利仅基于已发生成本与时间序列表现参考，暂不作完工强外推。")
    if snap_count < 2:
        if len(cost_months) >= 2:
            notes.append(f"当前仅 {snap_count} 期快照，成本燃尽速率依据近 {len(cost_months)} 个月台账流水推算，建议定期留存快照提升精度。")
        else:
            notes.append("当前仅单期数据且缺少多月台账序列，成本线性燃尽暂不外推，主要基于回款节点与基线静态结构预警。")
    if len(data_gaps) >= 2:
        notes.append(f"当前存在 {len(data_gaps)} 项数据完整性提醒，部分推演结果需结合现场核实。")

    # 分级判定
    if snap_count >= 3 and snap_span_days >= 20 and eac_reliable and not progress_lag_suspected:
        level, code = "高置信", "high"
        reason = f"具备 {snap_count} 期连续快照（跨度 {snap_span_days} 天）且 ETC 与进度口径完整。"
    elif (snap_count >= 2 and snap_span_days >= 7) or (len(cost_months) >= 3 and eac_reliable):
        level, code = "中置信", "medium"
        reason = (
            f"具备 {snap_count} 期快照（跨度 {snap_span_days} 天）与 {len(cost_months)} 个月成本流水，趋势方向具备参考性。"
            if snap_count >= 2
            else f"单期快照但具备 {len(cost_months)} 个月连续成本流水，可识别阶段燃尽趋势。"
        )
    else:
        level, code = "低置信", "low"
        reason = (
            f"仅 {snap_count} 期快照、{len(cost_months)} 个月成本流水"
            + ("且存在进度/ETC 缺口" if (progress_lag_suspected or not eac_reliable) else "")
            + "，仅输出确定性静态结构与节点到期预警。"
        )

    return {
        "level": level,
        "code": code,
        "snapshot_count": snap_count,
        "snapshot_span_days": snap_span_days,
        "cost_month_count": len(cost_months),
        "cash_month_count": len(cash_months),
        "progress_lag_suspected": progress_lag_suspected,
        "eac_reliable": eac_reliable,
        "planned_days": planned_days,
        "reason": reason,
        "data_quality_notes": notes,
    }

def _estimate_remaining_months(
    baseline: Optional[Dict[str, Any]],
    metrics: Dict[str, Any],
    as_of: date,
) -> float:
    """估算剩余交付月数（优先未完成里程碑最晚计划日 + 延期惯性，其次剩余计划工期）。"""
    milestones = (baseline or {}).get("milestones") or []
    unfinished_dates = []
    max_delay_days = 0
    for m in milestones:
        if m.get("status") == "已完成":
            continue
        dt = _parse_date(m.get("planned_end") or m.get("planned_date"))
        if dt:
            unfinished_dates.append(dt)
            if dt < as_of:
                max_delay_days = max(max_delay_days, (as_of - dt).days)
    if unfinished_dates:
        latest_plan = max(unfinished_dates)
        proj_end = latest_plan + timedelta(days=int(max_delay_days * 0.5)) if latest_plan >= as_of else as_of + timedelta(days=30)
        rem_days = max(15, (proj_end - as_of).days)
        return round(rem_days / 30.0, 2)
    planned_days = int((baseline or {}).get("planned_duration_days") or 0)
    elapsed_days = int((baseline or {}).get("actual_elapsed_days") or 0)
    if planned_days > 0:
        rem_days = max(0, planned_days - elapsed_days)
        if rem_days > 0:
            return round(rem_days / 30.0, 2)
    return 0.0
