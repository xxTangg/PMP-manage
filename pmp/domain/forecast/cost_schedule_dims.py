"""趋势预测维度 1–2：成本/水位线燃尽与进度产值斜率。"""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any, Dict, List, Optional, Tuple

from pmp.domain.config import (
    ALERT_SEVERITY,
    DEFAULT_MARGIN_BY_BUSINESS_TYPE,
    DEFAULT_TARGET_MARGIN_RATE,
    RECEIVABLE_OVERDUE_MONTH_TIERS,
    SCALE_LEVELS,
)
from pmp.domain.rules import _parse_date, monthly_ledger_series

from pmp.domain.forecast.common import _estimate_remaining_months, _fmt_wan, _safe_float


def _compute_cost_burn_dimension(
    metrics: Dict[str, Any],
    ordered_snaps: List[Dict[str, Any]],
    monthly_series: Dict[str, Dict[str, float]],
    confidence: Dict[str, Any],
    *,
    baseline: Optional[Dict[str, Any]] = None,
    as_of: Optional[date] = None,
) -> Dict[str, Any]:
    """维度 1：成本/人天水位计、Trend-EAC 与 ETC 打假、三道毛利红线倒计时。"""
    ref_date = as_of or date.today()
    contract_amount = _safe_float(metrics.get("contract_amount"))
    target_cost = _safe_float(metrics.get("target_cost"))
    actual_cost = _safe_float(metrics.get("actual_cost"))
    eac_cost = _safe_float(metrics.get("projected_total_cost"))
    eac_reliable = bool(metrics.get("eac_reliable"))
    eac_overrun_pct = _safe_float(metrics.get("eac_overrun_pct"))
    cost_overrun_pct = _safe_float(metrics.get("cost_overrun_pct"))
    target_margin_rate = _safe_float(
        metrics.get("target_margin_rate"),
        DEFAULT_MARGIN_BY_BUSINESS_TYPE.get(str(metrics.get("business_type") or ""), DEFAULT_TARGET_MARGIN_RATE),
    )
    est_margin_reliable = bool(metrics.get("estimated_margin_reliable"))
    est_margin_rate = _safe_float(metrics.get("estimated_margin_rate")) if est_margin_reliable else None
    margin_cost_ceiling = round(contract_amount * (1.0 - target_margin_rate / 100.0), 2) if contract_amount > 0 else 0.0
    floor_3pct_ceiling = round(contract_amount * 0.97, 2) if contract_amount > 0 else 0.0
    loss_0pct_ceiling = round(contract_amount, 2) if contract_amount > 0 else 0.0
    cost_consumption_pct = round((actual_cost / target_cost) * 100.0, 1) if target_cost > 0 else 0.0
    margin_ceiling_waterline_pct = round((actual_cost / margin_cost_ceiling) * 100.0, 1) if margin_cost_ceiling > 0 else 0.0

    if cost_consumption_pct >= 100.0 or margin_ceiling_waterline_pct >= 100.0:
        waterline_tier = "已破水位"
    elif cost_consumption_pct >= 90.0 or margin_ceiling_waterline_pct >= 90.0:
        waterline_tier = "逼近红线"
    elif cost_consumption_pct >= 75.0 or margin_ceiling_waterline_pct >= 75.0:
        waterline_tier = "关注"
    else:
        waterline_tier = "正常"

    # 计算月均燃尽速率（优先用跨期快照增量，其次用多月台账流水）
    monthly_burn_rate: Optional[float] = None
    burn_source = ""
    accelerating = False

    if len(ordered_snaps) >= 2:
        first_s, last_s = ordered_snaps[0], ordered_snaps[-1]
        d0 = _parse_date(first_s.get("snapshot_date"))
        d1 = _parse_date(last_s.get("snapshot_date"))
        if d0 and d1 and (d1 - d0).days >= 7:
            c0 = _safe_float((first_s.get("metrics") or {}).get("actual_cost"))
            c1 = _safe_float((last_s.get("metrics") or {}).get("actual_cost"))
            delta = c1 - c0
            if delta > 0:
                monthly_burn_rate = round(delta / ((d1 - d0).days / 30.0), 2)
                burn_source = f"近 {len(ordered_snaps)} 期快照（{(d1 - d0).days} 天）"
                if len(ordered_snaps) >= 3:
                    mid_s = ordered_snaps[-2]
                    dm = _parse_date(mid_s.get("snapshot_date"))
                    if dm and (d1 - dm).days >= 5:
                        recent_rate = (c1 - _safe_float((mid_s.get("metrics") or {}).get("actual_cost"))) / ((d1 - dm).days / 30.0)
                        if recent_rate > monthly_burn_rate * 1.2:
                            accelerating = True

    if monthly_burn_rate is None:
        cost_months = [(ym, v["actual_cost"]) for ym, v in monthly_series.items() if v["actual_cost"] > 0]
        if len(cost_months) >= 2:
            recent = cost_months[-4:]
            monthly_burn_rate = round(sum(x[1] for x in recent) / len(recent), 2)
            burn_source = f"近 {len(recent)} 个月成本台账"
            if len(recent) >= 3 and recent[-1][1] > (sum(x[1] for x in recent[:-1]) / (len(recent) - 1)) * 1.25:
                accelerating = True
        elif len(cost_months) == 1 and cost_months[0][1] > 0 and eac_reliable and not confidence.get("progress_lag_suspected"):
            elapsed_days = int((baseline or {}).get("actual_elapsed_days") or 0)
            months_elapsed = max(1.0, elapsed_days / 30.0) if elapsed_days > 0 else 1.0
            monthly_burn_rate = round(cost_months[0][1] / months_elapsed, 2)
            burn_source = "单月成本流水折算"

    if confidence["code"] == "insufficient" or monthly_burn_rate is None:
        status = "暂不外推"
        summary = "缺少多期快照或多月连续成本流水，暂不外推线性燃尽速率。"
        if eac_reliable and eac_overrun_pct >= 5.0:
            status = "恶化" if eac_overrun_pct >= 10.0 else "关注"
            summary = f"虽暂不作线性外推，但当前完工预测(EAC)已超目标成本 +{eac_overrun_pct:.1f}%，预计毛利率 {est_margin_rate:.1f}%（控制线 {target_margin_rate:.1f}%）。"
        elif cost_overrun_pct > 0:
            status = "恶化"
            summary = f"实际成本已超目标成本 +{cost_overrun_pct:.1f}%（{_fmt_wan(actual_cost - target_cost)}），需立即控本。"
        elif waterline_tier in ("逼近红线", "已破水位"):
            status = "关注"
            summary = f"预算消耗水位已达 {cost_consumption_pct:.1f}%（{waterline_tier}），需防范剩余成本击穿毛利底线。"
        return {
            "dimension": "成本燃尽与毛利",
            "status": status,
            "extrapolated": False,
            "cost_consumption_pct": cost_consumption_pct,
            "budget_waterline_pct": cost_consumption_pct,
            "margin_ceiling_waterline_pct": margin_ceiling_waterline_pct,
            "waterline_tier": waterline_tier,
            "monthly_burn_rate": None,
            "burn_source": "",
            "accelerating": False,
            "projected_cost_30d": None,
            "projected_cost_60d": None,
            "remaining_projected_months": None,
            "trend_eac": None,
            "etc_understatement_flag": False,
            "etc_understatement_gap": 0.0,
            "months_to_budget_breach": None,
            "months_to_margin_breach": None,
            "months_to_target_margin_breach": None,
            "months_to_3pct_floor": None,
            "months_to_loss_0pct": None,
            "margin_cost_ceiling": margin_cost_ceiling,
            "summary": summary,
        }

    proj_30d = round(actual_cost + monthly_burn_rate, 2)
    proj_60d = round(actual_cost + monthly_burn_rate * 2.0, 2)
    rem_budget = target_cost - actual_cost
    rem_margin_room = margin_cost_ceiling - actual_cost
    rem_3pct_room = floor_3pct_ceiling - actual_cost
    rem_0pct_room = loss_0pct_ceiling - actual_cost

    months_to_budget = 0.0 if rem_budget <= 0 else round(rem_budget / monthly_burn_rate, 1)
    months_to_margin = 0.0 if rem_margin_room <= 0 else round(rem_margin_room / monthly_burn_rate, 1)
    months_to_3pct = (0.0 if rem_3pct_room <= 0 else round(rem_3pct_room / monthly_burn_rate, 1)) if contract_amount > 0 else None
    months_to_0pct = (0.0 if rem_0pct_room <= 0 else round(rem_0pct_room / monthly_burn_rate, 1)) if contract_amount > 0 else None

    rem_months = _estimate_remaining_months(baseline, metrics, ref_date)
    trend_eac = round(actual_cost + monthly_burn_rate * rem_months, 2) if rem_months > 0 else None
    etc_understatement_gap = 0.0
    etc_understatement_flag = False
    if trend_eac is not None and eac_reliable and target_cost > 0:
        gap = round(trend_eac - eac_cost, 2)
        if gap > target_cost * 0.10:
            etc_understatement_flag = True
            etc_understatement_gap = gap

    if (
        rem_budget <= 0
        or (eac_reliable and eac_overrun_pct >= 10.0)
        or (months_to_budget <= 1.5 and cost_consumption_pct >= 75.0)
        or etc_understatement_flag
        or waterline_tier == "已破水位"
    ):
        status = "恶化"
    elif (
        (eac_reliable and eac_overrun_pct >= 5.0)
        or (months_to_budget <= 2.5)
        or (months_to_margin <= 2.0)
        or accelerating
        or waterline_tier == "逼近红线"
    ):
        status = "关注"
    else:
        status = "可控"

    parts = [f"预算水位 {cost_consumption_pct:.1f}%（{waterline_tier}），按{burn_source}测算月均燃尽 {_fmt_wan(monthly_burn_rate)}"]
    if accelerating:
        parts.append("且近期燃尽呈加速态势")
    if etc_understatement_flag:
        parts.append(f"趋势完工成本(Trend-EAC) {_fmt_wan(trend_eac)} 高于申报 EAC {_fmt_wan(eac_cost)} 达 {_fmt_wan(etc_understatement_gap)}（申报 ETC 疑似严重低估）")
    if rem_budget <= 0:
        parts.append(f"账面成本已超目标成本 {_fmt_wan(abs(rem_budget))}")
    elif months_to_budget <= 2.5:
        parts.append(f"若维持当前节奏预计约 {months_to_budget:.1f} 个月突破目标成本")
    if rem_margin_room <= 0:
        parts.append(f"已跌破 {target_margin_rate:.1f}% 毛利控制线")
    elif months_to_margin <= 2.5:
        parts.append(f"预计约 {months_to_margin:.1f} 个月触及毛利控制线（{_fmt_wan(margin_cost_ceiling)}）")
    if months_to_3pct is not None and 0 < months_to_3pct <= 3.0:
        parts.append(f"约 {months_to_3pct:.1f} 个月跌破 3% 橙灯底线")
    if months_to_0pct is not None and 0 < months_to_0pct <= 3.0:
        parts.append(f"约 {months_to_0pct:.1f} 个月转亏")

    return {
        "dimension": "成本燃尽与毛利",
        "status": status,
        "extrapolated": True,
        "cost_consumption_pct": cost_consumption_pct,
        "budget_waterline_pct": cost_consumption_pct,
        "margin_ceiling_waterline_pct": margin_ceiling_waterline_pct,
        "waterline_tier": waterline_tier,
        "monthly_burn_rate": monthly_burn_rate,
        "burn_source": burn_source,
        "accelerating": accelerating,
        "projected_cost_30d": proj_30d,
        "projected_cost_60d": proj_60d,
        "remaining_projected_months": rem_months,
        "trend_eac": trend_eac,
        "etc_understatement_flag": etc_understatement_flag,
        "etc_understatement_gap": etc_understatement_gap,
        "months_to_budget_breach": months_to_budget,
        "months_to_margin_breach": months_to_margin,
        "months_to_target_margin_breach": months_to_margin,
        "months_to_3pct_floor": months_to_3pct,
        "months_to_loss_0pct": months_to_0pct,
        "margin_cost_ceiling": margin_cost_ceiling,
        "summary": "，".join(parts) + "。",
    }

def _compute_schedule_progress_dimension(
    metrics: Dict[str, Any],
    baseline: Optional[Dict[str, Any]],
    ordered_snaps: List[Dict[str, Any]],
    confidence: Dict[str, Any],
) -> Dict[str, Any]:
    """维度 2：进度推进斜率与成本-产值错配分离分析。"""
    if confidence["code"] == "insufficient" or confidence.get("progress_lag_suspected"):
        return {
            "dimension": "进度与产值斜率",
            "status": "暂不外推",
            "extrapolated": False,
            "elapsed_pct": 0.0,
            "revenue_progress_pct": 0.0,
            "milestone_completion_pct": None,
            "cost_vs_output_gap_pct": None,
            "delay_ratio_delta_pct": None,
            "summary": "工期或收入进度填报滞后，暂不外推进度斜率，建议先核实实际完成进度。",
        }

    contract_amount = _safe_float(metrics.get("contract_amount"))
    target_cost = _safe_float(metrics.get("target_cost"))
    actual_cost = _safe_float(metrics.get("actual_cost"))
    recognized_revenue = _safe_float(metrics.get("recognized_revenue"))
    sched = metrics.get("schedule") or {}
    delay_ratio_pct = _safe_float(sched.get("delay_ratio_pct"))
    max_ms_delay = int(sched.get("max_milestone_delay_days") or 0)

    planned_days = int((baseline or {}).get("planned_duration_days") or 0)
    elapsed_days = int((baseline or {}).get("actual_elapsed_days") or 0)
    elapsed_pct = round((elapsed_days / planned_days) * 100.0, 1) if planned_days > 0 else 0.0
    rev_pct = round((recognized_revenue / contract_amount) * 100.0, 1) if contract_amount > 0 else 0.0
    cost_pct = round((actual_cost / target_cost) * 100.0, 1) if target_cost > 0 else 0.0

    milestones = (baseline or {}).get("milestones") or []
    ms_pct: Optional[float] = None
    if milestones:
        done = sum(1 for m in milestones if m.get("status") == "已完成")
        ms_pct = round((done / len(milestones)) * 100.0, 1)

    # 以确认收入进度与里程碑完成率的较高者作为产值推进参考（若都为0则退回工期进度）
    output_ref = max(rev_pct, ms_pct if ms_pct is not None else 0.0)
    if output_ref <= 0 and elapsed_pct > 0:
        output_ref = min(elapsed_pct, 100.0)
    cost_vs_output_gap = round(cost_pct - output_ref, 1)

    delay_delta: Optional[float] = None
    if len(ordered_snaps) >= 2:
        prev_delay = _safe_float(((ordered_snaps[-2].get("metrics") or {}).get("schedule") or {}).get("delay_ratio_pct"))
        curr_delay = _safe_float(((ordered_snaps[-1].get("metrics") or {}).get("schedule") or {}).get("delay_ratio_pct"))
        delay_delta = round(curr_delay - prev_delay, 1)

    if delay_ratio_pct >= 50.0 or max_ms_delay >= 60 or cost_vs_output_gap >= 25.0 or (delay_delta is not None and delay_delta >= 10.0):
        status = "恶化"
    elif delay_ratio_pct >= 25.0 or max_ms_delay >= 30 or cost_vs_output_gap >= 15.0 or (delay_delta is not None and delay_delta >= 5.0):
        status = "关注"
    else:
        status = "可控"

    parts = [f"成本消耗 {cost_pct:.1f}% vs 确认收入 {rev_pct:.1f}%"]
    if ms_pct is not None:
        parts.append(f"里程碑完成 {ms_pct:.1f}%")
    if cost_vs_output_gap >= 15.0:
        parts.append(f"花钱快于产值推进 +{cost_vs_output_gap:.1f}pct")
    if delay_ratio_pct > 0:
        parts.append(f"总工期滞后 +{delay_ratio_pct:.1f}%")
    if delay_delta is not None and delay_delta >= 5.0:
        parts.append(f"较上期滞后扩大 +{delay_delta:.1f}pct")
    if max_ms_delay > 0:
        parts.append(f"关键节点最长延期 {max_ms_delay} 天")

    return {
        "dimension": "进度与产值斜率",
        "status": status,
        "extrapolated": True,
        "elapsed_pct": elapsed_pct,
        "revenue_progress_pct": rev_pct,
        "milestone_completion_pct": ms_pct,
        "cost_vs_output_gap_pct": cost_vs_output_gap,
        "delay_ratio_delta_pct": delay_delta,
        "summary": "，".join(parts) + "。",
    }
