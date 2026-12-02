"""第一层（确定性趋势外推引擎）与第二层（历史同类项目正反案例匹配）。

设计原则：
1. 所有数值斜率、30/60/90天逾期爬坡、变更滞后、里程碑-回款连锁、外包/PM集中度均由确定性规则计算，
   绝不依赖大模型编造数字。
2. 脏数据与稀疏快照防翻车：显式输出趋势置信度（高/中/低/数据不足）与暂不外推清单，数据不足时拒绝硬算。
3. 历史同类项目匹配采用多维加权打分，同时召回“反面教训”与“正面标杆”，为第三层 DeepSeek 情景推演提供证据包。
"""

from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta
from typing import Any, Dict, List, Optional, Tuple

from pmp.domain.config import (
    ALERT_SEVERITY,
    RECEIVABLE_OVERDUE_MONTH_TIERS,
    SCALE_LEVELS,
)
from pmp.domain.rules import _parse_date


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


def _extract_monthly_series(
    ledgers: List[Dict[str, Any]],
    as_of: date,
) -> Dict[str, Dict[str, float]]:
    """按自然月汇总截止日之前的实际成本、确认收入、回款与现金支出。"""
    buckets: Dict[str, Dict[str, float]] = defaultdict(
        lambda: {"actual_cost": 0.0, "recognized_revenue": 0.0, "received_amount": 0.0, "cash_outflow": 0.0}
    )
    for row in ledgers:
        if row.get("is_voided"):
            continue
        dt = _parse_date(row.get("occurred_date"))
        if dt is not None and dt > as_of:
            continue
        ym = str(row.get("occurred_date") or "")[:7]
        if len(ym) != 7:
            continue
        amt = _safe_float(row.get("amount"))
        et = row.get("entry_type", "")
        if et == "实际成本":
            buckets[ym]["actual_cost"] += amt
        elif et == "收入确认":
            buckets[ym]["recognized_revenue"] += amt
        elif et == "回款到账":
            buckets[ym]["received_amount"] += amt
        elif et in ("现金支出", "分包借款"):
            buckets[ym]["cash_outflow"] += amt
    return dict(sorted(buckets.items()))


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


def _compute_cost_burn_dimension(
    metrics: Dict[str, Any],
    ordered_snaps: List[Dict[str, Any]],
    monthly_series: Dict[str, Dict[str, float]],
    confidence: Dict[str, Any],
) -> Dict[str, Any]:
    """维度 1：成本燃尽斜率与毛利跌破控制线预判。"""
    contract_amount = _safe_float(metrics.get("contract_amount"))
    target_cost = _safe_float(metrics.get("target_cost"))
    actual_cost = _safe_float(metrics.get("actual_cost"))
    eac_cost = _safe_float(metrics.get("projected_total_cost"))
    eac_reliable = bool(metrics.get("eac_reliable"))
    eac_overrun_pct = _safe_float(metrics.get("eac_overrun_pct"))
    cost_overrun_pct = _safe_float(metrics.get("cost_overrun_pct"))
    target_margin_rate = _safe_float(metrics.get("target_margin_rate"), 20.0)
    est_margin_rate = _safe_float(metrics.get("estimated_margin_rate"))
    margin_cost_ceiling = round(contract_amount * (1.0 - target_margin_rate / 100.0), 2) if contract_amount > 0 else 0.0
    cost_consumption_pct = round((actual_cost / target_cost) * 100.0, 1) if target_cost > 0 else 0.0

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
            # 最多取最近 4 个有发生成本的月份
            recent = cost_months[-4:]
            monthly_burn_rate = round(sum(x[1] for x in recent) / len(recent), 2)
            burn_source = f"近 {len(recent)} 个月成本台账"
            if len(recent) >= 3 and recent[-1][1] > (sum(x[1] for x in recent[:-1]) / (len(recent) - 1)) * 1.25:
                accelerating = True

    if confidence["code"] == "insufficient" or monthly_burn_rate is None:
        # 不强行线性外推，但仍基于账面/EAC 给出客观状态
        status = "暂不外推"
        summary = "缺少多期快照或多月连续成本流水，暂不外推线性燃尽速率。"
        if eac_reliable and eac_overrun_pct >= 5.0:
            status = "恶化" if eac_overrun_pct >= 10.0 else "关注"
            summary = f"虽暂不作线性外推，但当前完工预测(EAC)已超目标成本 +{eac_overrun_pct:.1f}%，预计毛利率 {est_margin_rate:.1f}%（控制线 {target_margin_rate:.1f}%）。"
        elif cost_overrun_pct > 0:
            status = "恶化"
            summary = f"实际成本已超目标成本 +{cost_overrun_pct:.1f}%（{_fmt_wan(actual_cost - target_cost)}），需立即控本。"
        return {
            "dimension": "成本燃尽与毛利",
            "status": status,
            "extrapolated": False,
            "cost_consumption_pct": cost_consumption_pct,
            "monthly_burn_rate": None,
            "burn_source": "",
            "accelerating": False,
            "projected_cost_30d": None,
            "projected_cost_60d": None,
            "months_to_budget_breach": None,
            "months_to_margin_breach": None,
            "margin_cost_ceiling": margin_cost_ceiling,
            "summary": summary,
        }

    proj_30d = round(actual_cost + monthly_burn_rate, 2)
    proj_60d = round(actual_cost + monthly_burn_rate * 2.0, 2)
    rem_budget = target_cost - actual_cost
    rem_margin_room = margin_cost_ceiling - actual_cost

    months_to_budget = 0.0 if rem_budget <= 0 else round(rem_budget / monthly_burn_rate, 1)
    months_to_margin = 0.0 if rem_margin_room <= 0 else round(rem_margin_room / monthly_burn_rate, 1)

    if rem_budget <= 0 or (eac_reliable and eac_overrun_pct >= 10.0) or (months_to_budget <= 1.5 and cost_consumption_pct >= 75.0):
        status = "恶化"
    elif (eac_reliable and eac_overrun_pct >= 5.0) or (months_to_budget <= 2.5) or (months_to_margin <= 2.0) or accelerating:
        status = "关注"
    else:
        status = "可控"

    parts = [f"按{burn_source}测算月均燃尽 {_fmt_wan(monthly_burn_rate)}"]
    if accelerating:
        parts.append("且近期燃尽呈加速态势")
    if rem_budget <= 0:
        parts.append(f"账面成本已超目标成本 {_fmt_wan(abs(rem_budget))}")
    elif months_to_budget <= 2.5:
        parts.append(f"若维持当前节奏预计约 {months_to_budget:.1f} 个月突破目标成本")
    if rem_margin_room <= 0:
        parts.append(f"已跌破 {target_margin_rate:.1f}% 毛利控制线")
    elif months_to_margin <= 2.5:
        parts.append(f"预计约 {months_to_margin:.1f} 个月触及毛利控制线（{_fmt_wan(margin_cost_ceiling)}）")
    else:
        parts.append(f"60 天外推累计成本约 {_fmt_wan(proj_60d)}")

    return {
        "dimension": "成本燃尽与毛利",
        "status": status,
        "extrapolated": True,
        "cost_consumption_pct": cost_consumption_pct,
        "monthly_burn_rate": monthly_burn_rate,
        "burn_source": burn_source,
        "accelerating": accelerating,
        "projected_cost_30d": proj_30d,
        "projected_cost_60d": proj_60d,
        "months_to_budget_breach": months_to_budget,
        "months_to_margin_breach": months_to_margin,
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


def _compute_receivable_cashflow_dimension(
    metrics: Dict[str, Any],
    as_of: date,
    monthly_burn_rate: Optional[float],
) -> Dict[str, Any]:
    """维度 3：未来 30/60/90 天回款逾期爬坡与现金流缺口推演。"""
    rec = metrics.get("receivable") or {}
    items = rec.get("items") or []
    curr_overdue = _safe_float(rec.get("total_overdue_amount"))
    net_cash_flow = _safe_float(metrics.get("net_cash_flow"))
    cash_gap = _safe_float(metrics.get("cash_gap"))
    loan_amt = _safe_float((metrics.get("subcontract_loan") or {}).get("outstanding_loan_amount"))

    horizons = {30: as_of + timedelta(days=30), 60: as_of + timedelta(days=60), 90: as_of + timedelta(days=90)}
    overdue_proj = {30: 0.0, 60: 0.0, 90: 0.0}
    due_within = {30: 0.0, 60: 0.0, 90: 0.0}
    escalating_nodes: List[Dict[str, Any]] = []
    upcoming_nodes: List[Dict[str, Any]] = []

    for node in items:
        unpaid = _safe_float(node.get("unpaid_amount"))
        if unpaid <= 0:
            continue
        pdate = _parse_date(node.get("planned_date"))
        if not pdate:
            continue

        curr_m = _calendar_months_between(pdate, as_of) if pdate < as_of else 0
        curr_tier, curr_alert = _supervision_tier_for_months(curr_m)

        nlabel = str(node.get("name") or node.get("node_name") or "回款节点")
        days_to_due = (pdate - as_of).days
        if 0 <= days_to_due <= 90:
            upcoming_nodes.append({
                "node_name": nlabel,
                "planned_date": node.get("planned_date", ""),
                "unpaid_amount": round(unpaid, 2),
                "days_to_due": days_to_due,
            })
            for h in (30, 60, 90):
                if days_to_due <= h:
                    due_within[h] = round(due_within[h] + unpaid, 2)

        for h, ref_h in horizons.items():
            if pdate < ref_h:
                m_h = _calendar_months_between(pdate, ref_h)
                if m_h >= 1:
                    overdue_proj[h] = round(overdue_proj[h] + unpaid, 2)
                if h in (30, 60):
                    next_tier, next_alert = _supervision_tier_for_months(m_h)
                    if ALERT_SEVERITY.get(next_alert, 0) > ALERT_SEVERITY.get(curr_alert, 0) or (
                        next_tier != curr_tier and m_h > curr_m and next_tier != "正常"
                    ):
                        # 避免同一节点在 30d 和 60d 重复记录两次，优先记录最早触发档位
                        if not any(e["node_name"] == nlabel for e in escalating_nodes):
                            escalating_nodes.append({
                                "node_name": nlabel,
                                "planned_date": node.get("planned_date", ""),
                                "unpaid_amount": round(unpaid, 2),
                                "horizon_days": h,
                                "current_tier": curr_tier,
                                "projected_tier": next_tier,
                            })

    projected_cash_gap_60d = round(max(0.0, -(net_cash_flow - (monthly_burn_rate or 0.0) * 2.0)), 2) if monthly_burn_rate else cash_gap

    if overdue_proj[60] > curr_overdue + 50_000 or any(e["projected_tier"] in ("项目管理部督办", "公司层面督办") for e in escalating_nodes) or (cash_gap > 0 and due_within[60] > 0):
        status = "恶化"
    elif escalating_nodes or due_within[60] > 0 or curr_overdue > 0 or loan_amt > 0:
        status = "关注"
    else:
        status = "可控"

    parts: List[str] = []
    if curr_overdue > 0:
        parts.append(f"当前已逾期 {_fmt_wan(curr_overdue)}")
    if overdue_proj[60] > curr_overdue:
        parts.append(f"若 60 天内无新回款，逾期将爬坡至 {_fmt_wan(overdue_proj[60])}（90 天 {_fmt_wan(overdue_proj[90])}）")
    elif due_within[60] > 0:
        parts.append(f"未来 60 天有 {_fmt_wan(due_within[60])} 回款到期（{len([u for u in upcoming_nodes if u['days_to_due'] <= 60])} 个节点）")
    if escalating_nodes:
        top_e = escalating_nodes[0]
        parts.append(f"「{top_e['node_name']}」将在 {top_e['horizon_days']} 天内从{top_e['current_tier']}升档为{top_e['projected_tier']}")
    if net_cash_flow < 0:
        parts.append(f"当前净现金流 -{_fmt_wan(abs(net_cash_flow))}，存在垫资压力")
    if not parts:
        parts.append("未来 90 天暂无大额到期逾期爬坡压力，现金流整体平稳")

    return {
        "dimension": "30/60/90天回款与现金流",
        "status": status,
        "extrapolated": True,
        "current_overdue_amount": round(curr_overdue, 2),
        "due_in_30d_amount": due_within[30],
        "due_in_60d_amount": due_within[60],
        "due_in_90d_amount": due_within[90],
        "projected_overdue_30d": overdue_proj[30],
        "projected_overdue_60d": overdue_proj[60],
        "projected_overdue_90d": overdue_proj[90],
        "net_cash_flow": round(net_cash_flow, 2),
        "projected_cash_gap_60d": projected_cash_gap_60d,
        "escalating_nodes": escalating_nodes[:5],
        "upcoming_nodes": upcoming_nodes[:5],
        "summary": "；".join(parts) + "。",
    }


def _compute_change_supplement_lag_dimension(
    metrics: Dict[str, Any],
    changes_and_risks: List[Dict[str, Any]],
    as_of: date,
) -> Dict[str, Any]:
    """维度 4：合同变更与增补落地滞后风险。"""
    changes = [c for c in changes_and_risks if c.get("record_type") == "变更申请" and c.get("approval_status") != "已作废"]
    pending = [c for c in changes if c.get("approval_status") == "待审批"]
    pending_cost = round(sum(_safe_float(c.get("impact_budget_delta") if c.get("impact_budget_delta") is not None else c.get("cost_impact")) for c in pending), 2)
    pending_rev = round(sum(_safe_float(c.get("revenue_impact")) for c in pending), 2)
    max_pending_days = 0
    for c in pending:
        dt = _parse_iso_prefix(c.get("created_at"))
        if dt and as_of >= dt:
            max_pending_days = max(max_pending_days, (as_of - dt).days)

    eac_overrun_pct = _safe_float(metrics.get("eac_overrun_pct"))
    cost_overrun_pct = _safe_float(metrics.get("cost_overrun_pct"))
    baseline_adjusted = bool(metrics.get("baseline_adjusted"))
    unrecorded_scope_creep = (
        (eac_overrun_pct >= 5.0 or cost_overrun_pct >= 5.0)
        and not baseline_adjusted
        and len(pending) == 0
    )

    if (pending and (max_pending_days >= 15 or pending_cost > 0)) or (unrecorded_scope_creep and max(eac_overrun_pct, cost_overrun_pct) >= 10.0):
        status = "恶化"
    elif pending or unrecorded_scope_creep:
        status = "关注"
    else:
        status = "可控"

    parts: List[str] = []
    if pending:
        parts.append(
            f"存在 {len(pending)} 项待审批变更申请（涉及成本影响 {_fmt_wan(pending_cost)}、收入增补 {_fmt_wan(pending_rev)}"
            + (f"，最长已挂起 {max_pending_days} 天" if max_pending_days > 0 else "")
            + "）"
        )
    if unrecorded_scope_creep:
        parts.append(
            f"成本/EAC 已超目标 +{max(eac_overrun_pct, cost_overrun_pct):.1f}% 但尚未发生正式基线调整或补充协议立项，疑似范围蔓延或外协增项未及时确权"
        )
    if not parts:
        parts.append("暂无滞后未批变更申请，成本与合同基线口径一致")

    return {
        "dimension": "合同变更与增补滞后",
        "status": status,
        "extrapolated": True,
        "pending_change_count": len(pending),
        "pending_cost_impact": pending_cost,
        "pending_revenue_impact": pending_rev,
        "max_pending_days": max_pending_days,
        "unrecorded_scope_creep": unrecorded_scope_creep,
        "summary": "；".join(parts) + "。",
    }


def _compute_milestone_receivable_coupling_dimension(
    metrics: Dict[str, Any],
    baseline: Optional[Dict[str, Any]],
    as_of: date,
) -> Dict[str, Any]:
    """维度 5：里程碑与回款强绑定连锁延期风险。"""
    milestones = (baseline or {}).get("milestones") or []
    rec_items = (metrics.get("receivable") or {}).get("items") or []

    delayed_ms: List[Dict[str, Any]] = []
    imminent_ms: List[Dict[str, Any]] = []
    for m in milestones:
        if m.get("status") == "已完成":
            continue
        pdate_str = str(m.get("planned_end") or m.get("planned_date") or "")
        pdate = _parse_date(pdate_str)
        if not pdate:
            continue
        diff = (as_of - pdate).days
        if diff > 0:
            delayed_ms.append({"name": m.get("name", ""), "planned_date": pdate_str, "delay_days": diff, "pdate": pdate})
        elif -30 <= diff <= 0:
            imminent_ms.append({"name": m.get("name", ""), "planned_date": pdate_str, "days_left": -diff, "pdate": pdate})

    coupled_pairs: List[Dict[str, Any]] = []
    at_risk_amount = 0.0
    seen_nodes = set()

    for node in rec_items:
        unpaid = _safe_float(node.get("unpaid_amount"))
        if unpaid <= 0:
            continue
        rdate = _parse_date(node.get("planned_date"))
        if not rdate:
            continue
        # 仅关注已到期未回或未来 90 天内到期的回款节点
        if (rdate - as_of).days > 90:
            continue
        nname = str(node.get("name") or node.get("node_name") or "")
        for ms in delayed_ms:
            # 若回款节点计划日在延期里程碑之后（或前后 15 天内强关联）
            if rdate >= ms["pdate"] - timedelta(days=15):
                coupled_pairs.append({
                    "milestone_name": ms["name"],
                    "milestone_delay_days": ms["delay_days"],
                    "receivable_node": nname,
                    "receivable_planned_date": node.get("planned_date", ""),
                    "unpaid_amount": round(unpaid, 2),
                })
                if nname not in seen_nodes:
                    seen_nodes.add(nname)
                    at_risk_amount = round(at_risk_amount + unpaid, 2)
                break

    if coupled_pairs and (at_risk_amount >= 300_000 or any(p["milestone_delay_days"] >= 30 for p in coupled_pairs)):
        status = "恶化"
    elif coupled_pairs or (imminent_ms and any(_safe_float(n.get("unpaid_amount")) > 0 for n in rec_items)):
        status = "关注"
    else:
        status = "可控"

    if coupled_pairs:
        top = coupled_pairs[0]
        summary = (
            f"关键里程碑「{top['milestone_name']}」已延期 {top['milestone_delay_days']} 天，"
            f"可能直接顺延「{top['receivable_node']}」等 {len(seen_nodes)} 个回款节点，连锁影响回款 {_fmt_wan(at_risk_amount)}。"
        )
    elif imminent_ms:
        top_im = imminent_ms[0]
        summary = f"未来 30 天内有 {len(imminent_ms)} 个里程碑临近到期（如「{top_im['name']}」剩 {top_im['days_left']} 天），需防交付延期波及回款验收。"
    else:
        summary = "当前无延期里程碑引发的连锁回款顺延风险。"

    return {
        "dimension": "里程碑-回款连锁延期",
        "status": status,
        "extrapolated": True,
        "delayed_milestone_count": len(delayed_ms),
        "imminent_milestone_count": len(imminent_ms),
        "at_risk_receivable_amount": at_risk_amount,
        "coupled_pairs": coupled_pairs[:4],
        "summary": summary,
    }


def _compute_resource_outsourcing_dimension(
    project: Dict[str, Any],
    metrics: Dict[str, Any],
    all_project_summaries: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """维度 6：交付资源（PM 并行负荷）与外包依赖集中度。"""
    actual_cost = _safe_float(metrics.get("actual_cost"))
    target_cost = _safe_float(metrics.get("target_cost"))
    cost_struct = metrics.get("cost_structure_variance") or []

    outsource_actual = sum(
        _safe_float(c.get("actual")) for c in cost_struct if c.get("category") in _OUTSOURCING_CATEGORIES
    )
    outsource_budget = sum(
        _safe_float(c.get("budget")) for c in cost_struct if c.get("category") in _OUTSOURCING_CATEGORIES
    )
    outsource_actual_pct = round((outsource_actual / actual_cost) * 100.0, 1) if actual_cost > 0 else 0.0
    outsource_budget_pct = round((outsource_budget / target_cost) * 100.0, 1) if target_cost > 0 else 0.0
    top_overrun_name = _top_overrun_name(metrics.get("top_overrun_category"))
    outsource_is_top_overrun = top_overrun_name in _OUTSOURCING_CATEGORIES

    pm = str(project.get("project_manager") or "").strip()
    pm_active_projects: List[Dict[str, Any]] = []
    pm_high_risk_count = 0
    if pm:
        for s in all_project_summaries:
            sp = s.get("project") or {}
            sm = s.get("metrics") or {}
            if sp.get("project_manager") == pm and sp.get("status") in _ACTIVE_STATUSES:
                lvl = sm.get("overall_alert_level", "未评估")
                pm_active_projects.append({
                    "id": sp.get("id"),
                    "project_code": sp.get("project_code"),
                    "name": sp.get("name"),
                    "overall_alert_level": lvl,
                })
                if lvl in ("红", "橙"):
                    pm_high_risk_count += 1

    if outsource_actual_pct >= 50.0 or (outsource_is_top_overrun and outsource_actual_pct >= 30.0) or pm_high_risk_count >= 2:
        status = "恶化"
    elif outsource_actual_pct >= 35.0 or outsource_budget_pct >= 40.0 or len(pm_active_projects) >= 3:
        status = "关注"
    else:
        status = "可控"

    parts: List[str] = []
    if outsource_actual_pct >= 30.0 or outsource_budget_pct >= 35.0:
        parts.append(f"外协/劳务占比达 {outsource_actual_pct:.1f}%（预算占比 {outsource_budget_pct:.1f}%）")
        if outsource_is_top_overrun:
            parts.append(f"且「{top_overrun_name}」为当前最大超支项")
    if pm and len(pm_active_projects) >= 2:
        parts.append(
            f"项目经理 {pm} 同时负责 {len(pm_active_projects)} 个在建项目"
            + (f"（含 {pm_high_risk_count} 个红/橙灯）" if pm_high_risk_count > 0 else "")
        )
    if not parts:
        parts.append(f"外包占比 {outsource_actual_pct:.1f}%，项目经理并行负荷正常，交付资源集中度可控")

    return {
        "dimension": "外包依赖与资源集中度",
        "status": status,
        "extrapolated": True,
        "outsourcing_actual_pct": outsource_actual_pct,
        "outsourcing_budget_pct": outsource_budget_pct,
        "outsourcing_is_top_overrun": outsource_is_top_overrun,
        "pm_name": pm,
        "pm_active_project_count": len(pm_active_projects),
        "pm_high_risk_project_count": pm_high_risk_count,
        "summary": "，".join(parts) + "。",
    }


def match_historical_analogues(
    target_detail: Dict[str, Any],
    all_project_summaries: List[Dict[str, Any]],
    all_settlements_map: Dict[int, Dict[str, Any]],
    *,
    max_negative: int = 2,
    max_positive: int = 2,
) -> Dict[str, Any]:
    """第二层：多维加权历史同类项目匹配（同时召回反面教训与正面标杆，防止伪相似）。"""
    tp = target_detail["project"]
    tm = target_detail["metrics"]
    tid = tp.get("id")
    t_btype = tp.get("business_type", "")
    t_scale = tp.get("scale_level", "")
    t_branch = tp.get("branch", "")
    t_source = tp.get("project_source", "")
    t_top_cat = _top_overrun_name(tm.get("top_overrun_category"))
    t_has_overdue = _safe_float((tm.get("receivable") or {}).get("total_overdue_amount")) > 0
    t_has_delay = _safe_float((tm.get("schedule") or {}).get("delay_ratio_pct")) >= 20.0
    t_cost_pct = (
        (_safe_float(tm.get("actual_cost")) / _safe_float(tm.get("target_cost")) * 100.0)
        if _safe_float(tm.get("target_cost")) > 0
        else 0.0
    )

    scale_idx = {s: i for i, s in enumerate(SCALE_LEVELS)}
    t_scale_i = scale_idx.get(t_scale, -1)

    negatives: List[Dict[str, Any]] = []
    positives: List[Dict[str, Any]] = []

    for s in all_project_summaries:
        cp = s.get("project") or {}
        cm = s.get("metrics") or {}
        cid = cp.get("id")
        if cid == tid or cp.get("status") in ("商机筹备", "已终止"):
            continue

        score = 0
        match_reasons: List[str] = []

        # 1. 业务类型（权重 35）
        c_btype = cp.get("business_type", "")
        if c_btype == t_btype:
            score += 35
            match_reasons.append(f"同业务类型({c_btype})")
        elif (c_btype in _SOFTWARE_FAMILY and t_btype in _SOFTWARE_FAMILY) or (
            c_btype in _DELIVERY_FAMILY and t_btype in _DELIVERY_FAMILY
        ):
            score += 15
            match_reasons.append(f"相近业务线({c_btype})")

        # 2. 规模量级（权重 20）
        c_scale = cp.get("scale_level", "")
        c_scale_i = scale_idx.get(c_scale, -1)
        if c_scale == t_scale:
            score += 20
            match_reasons.append(f"同规模({c_scale})")
        elif t_scale_i >= 0 and c_scale_i >= 0 and abs(t_scale_i - c_scale_i) == 1:
            score += 10
            match_reasons.append(f"相邻规模({c_scale})")

        # 3. 阶段对齐（权重 15）：优先已关闭/决算中（有完整结局），其次进度达到或超过当前项目
        c_status = cp.get("status", "")
        c_cost_pct = (
            (_safe_float(cm.get("actual_cost")) / _safe_float(cm.get("target_cost")) * 100.0)
            if _safe_float(cm.get("target_cost")) > 0
            else 0.0
        )
        if c_status in ("已关闭", "决算中"):
            score += 15
            match_reasons.append(f"已进入{c_status}复盘")
        elif c_status == "验收中" or c_cost_pct >= max(30.0, t_cost_pct - 10.0):
            score += 10
            match_reasons.append("阶段可对照")

        # 4. 风险/异常模式重叠（权重 20）
        c_top_cat = _top_overrun_name(cm.get("top_overrun_category"))
        c_has_overdue = _safe_float((cm.get("receivable") or {}).get("total_overdue_amount")) > 0
        c_has_delay = _safe_float((cm.get("schedule") or {}).get("delay_ratio_pct")) >= 20.0
        pattern_hits = 0
        if t_top_cat and c_top_cat == t_top_cat:
            pattern_hits += 10
            match_reasons.append(f"同类超支项({c_top_cat})")
        if t_has_overdue and c_has_overdue:
            pattern_hits += 5
            match_reasons.append("均有回款逾期")
        if t_has_delay and c_has_delay:
            pattern_hits += 5
            match_reasons.append("均有进度滞后")
        score += min(20, pattern_hits)

        # 5. 分公司/来源（权重 10）
        if cp.get("branch") == t_branch and t_branch:
            score += 6
        if cp.get("project_source") == t_source and t_source:
            score += 4

        if score < 35:
            continue

        sett = all_settlements_map.get(int(cid)) if cid is not None else None
        variance_reasons = list((sett or {}).get("profit_variance_reasons") or [])
        retro_notes = str((sett or {}).get("retrospective_notes") or "").strip()

        lvl = cm.get("overall_alert_level", "未评估")
        eac_overrun = _safe_float(cm.get("eac_overrun_pct"))
        est_margin = _safe_float(cm.get("estimated_margin_rate"))
        tgt_margin = _safe_float(cm.get("target_margin_rate"), 20.0)
        overdue_amt = _safe_float((cm.get("receivable") or {}).get("total_overdue_amount"))

        is_negative = (
            lvl in ("红", "橙")
            or bool(cm.get("margin_alert"))
            or eac_overrun >= 5.0
            or bool(variance_reasons)
        )
        is_positive = (
            lvl in ("蓝", "黄")
            and not cm.get("margin_alert")
            and est_margin >= tgt_margin
            and eac_overrun < 5.0
        )

        # 为复盘文本补足确定性摘要（若决算复盘笔记为空）
        if not retro_notes:
            if is_negative:
                retro_notes = (
                    f"当前/最终为{lvl}灯，EAC 偏差 {eac_overrun:+.1f}%，预计毛利率 {est_margin:.1f}%（控制线 {tgt_margin:.1f}%）"
                    + (f"，逾期回款 {_fmt_wan(overdue_amt)}" if overdue_amt > 0 else "")
                    + (f"，最大超支项为「{c_top_cat}」" if c_top_cat else "")
                    + "。"
                )
            else:
                retro_notes = (
                    f"毛利率维持 {est_margin:.1f}%（高于控制线 {tgt_margin:.1f}%），成本偏差 {eac_overrun:+.1f}%，"
                    + ("回款正常无逾期。" if overdue_amt <= 0 else f"局部回款提醒 {_fmt_wan(overdue_amt)}。")
                )

        record = {
            "project_id": cid,
            "project_code": cp.get("project_code") or "未编号",
            "name": cp.get("name", ""),
            "business_type": c_btype,
            "scale_level": c_scale,
            "branch": cp.get("branch", ""),
            "status": c_status,
            "similarity_score": score,
            "match_reasons": match_reasons[:4],
            "outcome_type": "反面教训" if is_negative else "正面标杆",
            "overall_alert_level": lvl,
            "contract_amount": _safe_float(cm.get("contract_amount")),
            "eac_overrun_pct": round(eac_overrun, 1),
            "estimated_margin_rate": round(est_margin, 1),
            "target_margin_rate": round(tgt_margin, 1),
            "overdue_amount": round(overdue_amt, 2),
            "top_overrun_category": c_top_cat,
            "profit_variance_reasons": variance_reasons,
            "retrospective_notes": retro_notes,
        }

        if is_negative:
            negatives.append(record)
        elif is_positive:
            positives.append(record)

    # 反面案例优先按相似度 + 有复盘归因/已结项排序；正面标杆按相似度 + 毛利表现排序
    negatives.sort(key=lambda x: (-x["similarity_score"], -(1 if x["profit_variance_reasons"] else 0), -ALERT_SEVERITY.get(x["overall_alert_level"], 0)))
    positives.sort(key=lambda x: (-x["similarity_score"], -(1 if x["status"] in ("已关闭", "决算中") else 0), -x["estimated_margin_rate"]))

    return {
        "negative_lessons": negatives[:max_negative],
        "positive_benchmarks": positives[:max_positive],
        "total_matched": len(negatives) + len(positives),
    }


def build_project_trend_forecast(
    target_detail: Dict[str, Any],
    all_project_summaries: List[Dict[str, Any]],
    all_settlements_map: Dict[int, Dict[str, Any]],
    as_of: Optional[date] = None,
) -> Dict[str, Any]:
    """构建单项目第一层确定性趋势预判 + 第二层历史同类项目镜鉴证据包。"""
    project = target_detail["project"]
    metrics = target_detail["metrics"]
    baseline = target_detail.get("current_baseline")
    ledgers = target_detail.get("ledgers") or []
    changes_risks = target_detail.get("changes_and_risks") or []
    snapshots = target_detail.get("snapshots") or []
    data_gaps = target_detail.get("data_gaps") or []

    ref_date = as_of or _parse_date(metrics.get("as_of_date")) or date.today()
    ordered_snaps = _dedup_snapshots_asc(snapshots)
    monthly_series = _extract_monthly_series(ledgers, ref_date)

    confidence = _evaluate_confidence(project, metrics, baseline, ordered_snaps, monthly_series, data_gaps)

    dim_cost = _compute_cost_burn_dimension(metrics, ordered_snaps, monthly_series, confidence)
    dim_sched = _compute_schedule_progress_dimension(metrics, baseline, ordered_snaps, confidence)
    dim_cash = _compute_receivable_cashflow_dimension(metrics, ref_date, dim_cost.get("monthly_burn_rate"))
    dim_change = _compute_change_supplement_lag_dimension(metrics, changes_risks, ref_date)
    dim_coupling = _compute_milestone_receivable_coupling_dimension(metrics, baseline, ref_date)
    dim_resource = _compute_resource_outsourcing_dimension(project, metrics, all_project_summaries)

    dimensions = [dim_cost, dim_sched, dim_cash, dim_change, dim_coupling, dim_resource]
    not_extrapolated = [d["dimension"] for d in dimensions if not d.get("extrapolated")]

    # 计算综合滑坡风险分（0~100）
    score = 0
    weights = {
        "成本燃尽与毛利": (28, 15),
        "进度与产值斜率": (20, 10),
        "30/60/90天回款与现金流": (22, 12),
        "合同变更与增补滞后": (12, 6),
        "里程碑-回款连锁延期": (10, 5),
        "外包依赖与资源集中度": (8, 4),
    }
    slippage_reasons: List[str] = []
    for d in dimensions:
        w_bad, w_warn = weights.get(d["dimension"], (10, 5))
        if d["status"] == "恶化":
            score += w_bad
            slippage_reasons.append(f"[{d['dimension']}] {d['summary']}")
        elif d["status"] == "关注":
            score += w_warn
            slippage_reasons.append(f"[{d['dimension']}] {d['summary']}")

    score = min(100, score)
    curr_lvl = metrics.get("overall_alert_level", "未评估")

    if confidence["code"] == "insufficient":
        verdict = "数据不足"
    elif score >= 55 or (curr_lvl == "红" and score >= 35):
        verdict = "加速恶化"
    elif score >= 25:
        verdict = "隐性滑坡"
    else:
        verdict = "良性可控"

    analogues = match_historical_analogues(target_detail, all_project_summaries, all_settlements_map)

    return {
        "as_of_date": ref_date.isoformat(),
        "confidence": confidence,
        "trajectory_verdict": verdict,
        "slippage_score": score,
        "current_alert_level": curr_lvl,
        "is_early_slippage_candidate": (
            confidence["code"] != "insufficient"
            and project.get("status") in _ACTIVE_STATUSES
            and (verdict in ("隐性滑坡", "加速恶化"))
        ),
        "not_extrapolated_dimensions": not_extrapolated,
        "slippage_reasons": slippage_reasons[:4],
        "dimensions": {
            "cost_burn": dim_cost,
            "schedule_progress": dim_sched,
            "receivable_cashflow": dim_cash,
            "change_supplement_lag": dim_change,
            "milestone_receivable_coupling": dim_coupling,
            "resource_outsourcing_concentration": dim_resource,
        },
        "dimension_list": dimensions,
        "historical_analogues": analogues,
    }
