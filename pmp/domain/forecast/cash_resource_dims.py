"""趋势预测维度 3–6：回款逾期爬坡、变更滞后、里程碑连锁与外包资源集中度。"""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any, Dict, List, Optional, Tuple

from pmp.domain.config import (
    ALERT_SEVERITY,
    RECEIVABLE_OVERDUE_MONTH_TIERS,
    SCALE_LEVELS,
)
from pmp.domain.rules import _parse_date, monthly_ledger_series

from pmp.domain.forecast.common import (
    _ACTIVE_STATUSES, _OUTSOURCING_CATEGORIES, _calendar_months_between,
    _fmt_wan, _parse_iso_prefix, _safe_float, _supervision_tier_for_months, _top_overrun_name,
)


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
