"""多米诺联动推演、30/60/90 天撞线时间轴与综合趋势预判组装。"""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any, Dict, List, Optional, Tuple

from pmp.domain.config import (
    ALERT_SEVERITY,
    RECEIVABLE_OVERDUE_MONTH_TIERS,
    SCALE_LEVELS,
)
from pmp.domain.rules import _parse_date, monthly_ledger_series

from pmp.domain.forecast.analogues import match_historical_analogues
from pmp.domain.forecast.cash_resource_dims import (
    _compute_change_supplement_lag_dimension, _compute_milestone_receivable_coupling_dimension,
    _compute_receivable_cashflow_dimension, _compute_resource_outsourcing_dimension,
)
from pmp.domain.forecast.common import (
    _ACTIVE_STATUSES, _calendar_months_between, _dedup_snapshots_asc,
    _evaluate_confidence, _fmt_wan, _safe_float,
)
from pmp.domain.forecast.cost_schedule_dims import (
    _compute_cost_burn_dimension, _compute_schedule_progress_dimension,
)


def _compute_domino_coupling(
    metrics: Dict[str, Any],
    baseline: Optional[Dict[str, Any]],
    as_of: date,
    monthly_burn_rate: Optional[float],
    dim_coupling: Dict[str, Any],
    dim_cash: Dict[str, Any],
) -> Dict[str, Any]:
    """6.2 里程碑-成本-回款多米诺联动推演与每拖延 1 个月代价测算。"""
    contract_amount = _safe_float(metrics.get("contract_amount"))
    milestones = (baseline or {}).get("milestones") or []
    rec_items = (metrics.get("receivable") or {}).get("items") or []

    ms_proj_end: Dict[str, Tuple[date, int]] = {}
    for m in milestones:
        if m.get("status") == "已完成":
            continue
        mname = str(m.get("name") or "").strip()
        pdate = _parse_date(m.get("planned_end") or m.get("planned_date"))
        if not mname or not pdate:
            continue
        delay_days = max(0, (as_of - pdate).days)
        if delay_days > 0:
            proj_end = as_of + timedelta(days=max(15, int(delay_days * 0.5)))
            ms_proj_end[mname] = (proj_end, delay_days)

    shifted_nodes: List[Dict[str, Any]] = []
    delayed_receivable_amount = 0.0
    for node in rec_items:
        unpaid = _safe_float(node.get("unpaid_amount"))
        if unpaid <= 0:
            continue
        pdate = _parse_date(node.get("planned_date"))
        pre_ms = str(node.get("precondition_milestone") or "").strip()
        if pre_ms and pre_ms in ms_proj_end:
            proj_end, ms_delay = ms_proj_end[pre_ms]
            proj_coll = max(pdate, proj_end) if pdate else proj_end
            shift_days = (proj_coll - pdate).days if pdate and proj_coll > pdate else ms_delay
            shifted_nodes.append({
                "payment_node": str(node.get("name") or ""),
                "precondition_milestone": pre_ms,
                "planned_date": node.get("planned_date") or "",
                "projected_collection_date": proj_coll.isoformat(),
                "shift_days": shift_days,
                "unpaid_amount": round(unpaid, 2),
            })
            delayed_receivable_amount = round(delayed_receivable_amount + unpaid, 2)

    if delayed_receivable_amount <= 0:
        delayed_receivable_amount = _safe_float(dim_coupling.get("at_risk_receivable_amount"))

    burn = _safe_float(monthly_burn_rate) if monthly_burn_rate else 0.0
    monthly_margin_erosion_pct = round((burn / contract_amount) * 100.0, 2) if (burn > 0 and contract_amount > 0) else 0.0

    linked_cash_gap_60d = _safe_float(dim_cash.get("projected_cash_gap_60d"))
    shifted_out_60d = round(
        sum(
            s["unpaid_amount"]
            for s in shifted_nodes
            if (_parse_date(s["projected_collection_date"]) or as_of) > as_of + timedelta(days=60)
            and (_parse_date(s["planned_date"]) or (as_of + timedelta(days=999))) <= as_of + timedelta(days=60)
        ),
        2,
    )
    linked_cash_gap_60d = round(linked_cash_gap_60d + shifted_out_60d, 2)

    # 基于联动预计回款日重算 30/60/90 天联动逾期额（绑定延期里程碑的未收节点在顺延窗口内持续处于逾期/未收回状态）
    linked_overdue = {
        30: _safe_float(dim_cash.get("projected_overdue_30d")),
        60: _safe_float(dim_cash.get("projected_overdue_60d")),
        90: _safe_float(dim_cash.get("projected_overdue_90d")),
    }
    for s in shifted_nodes:
        pdate = _parse_date(s["planned_date"])
        proj_coll = _parse_date(s["projected_collection_date"])
        if not pdate or not proj_coll:
            continue
        for h in (30, 60, 90):
            ref_h = as_of + timedelta(days=h)
            # 若原本在 ref_h 前已到期且因里程碑顺延导致 ref_h 时仍无法收回，但此前未满 1 自然月未计入逾期，则补计联动滞留敞口
            if pdate <= ref_h and proj_coll >= ref_h and proj_coll > pdate and _calendar_months_between(pdate, ref_h) == 0:
                linked_overdue[h] = round(linked_overdue[h] + s["unpaid_amount"], 2)

    if burn > 0:
        penalty_summary = (
            f"若交付继续顺延，每多拖 1 个月预计新增烧钱 {_fmt_wan(burn)}"
            + (f"（毛利率再掉 {monthly_margin_erosion_pct:.2f} 个百分点）" if monthly_margin_erosion_pct > 0 else "")
            + (f"，并导致 {_fmt_wan(delayed_receivable_amount)} 回款节点同步后移。" if delayed_receivable_amount > 0 else "。")
        )
    elif delayed_receivable_amount > 0:
        penalty_summary = f"关键里程碑延期将联动导致 {_fmt_wan(delayed_receivable_amount)} 回款节点同步顺延。"
    else:
        penalty_summary = "当前暂无显著的多米诺联动顺延放大效应。"

    return {
        "monthly_burn_rate": round(burn, 2) if burn > 0 else None,
        "monthly_margin_erosion_pct": monthly_margin_erosion_pct,
        "delayed_receivable_amount": delayed_receivable_amount,
        "linked_cash_gap_60d": linked_cash_gap_60d,
        "linked_overdue_30d": linked_overdue[30],
        "linked_overdue_60d": linked_overdue[60],
        "linked_overdue_90d": linked_overdue[90],
        "shifted_payment_nodes": shifted_nodes[:5],
        "summary": penalty_summary,
    }

def _build_breach_timeline(
    metrics: Dict[str, Any],
    dim_cost: Dict[str, Any],
    dim_cash: Dict[str, Any],
    as_of: date,
) -> List[Dict[str, Any]]:
    """6.3 统一 30 / 60 / 90 天制度撞线时间轴（按 days_from_now 升序）。"""
    events: List[Dict[str, Any]] = []

    def horizon_label(days: int) -> str:
        if days <= 30:
            return "30天内"
        if days <= 60:
            return "60天内"
        return "90天内"

    def add_event(days: int, clause: str, title: str, curr: str, proj: str, impact: float, severity: str = "橙") -> None:
        if days < 0 or days > 90:
            return
        events.append({
            "days_from_now": days,
            "projected_date": (as_of + timedelta(days=days)).isoformat(),
            "horizon": horizon_label(days),
            "rule_clause": clause,
            "event_title": title,
            "current_state": curr,
            "projected_state": proj,
            "impact_amount": round(float(impact), 2),
            "projected_alert_level": severity,
        })

    loan = metrics.get("subcontract_loan") or {}
    loan_amt = _safe_float(loan.get("outstanding_loan_amount"))
    loan_days = int(loan.get("max_loan_days") or 0)
    if loan_amt > 0 and 0 < loan_days < 90:
        days_left = 90 - loan_days
        add_event(
            days_left,
            "第27条",
            "分包借款满90天红线",
            f"在途 {_fmt_wan(loan_amt)}（已借 {loan_days} 天）",
            "升级为四级红灯（公司层面督办）",
            loan_amt,
            "红",
        )

    contract_amount = _safe_float(metrics.get("contract_amount"))
    target_margin = _safe_float(metrics.get("target_margin_rate"), 18.0)
    est_margin_reliable = bool(metrics.get("estimated_margin_reliable"))
    est_margin = _safe_float(metrics.get("estimated_margin_rate")) if est_margin_reliable else None
    est_margin_label = f"{est_margin:.1f}%" if est_margin is not None else "待补ETC暂不可算"
    waterline_pct = _safe_float(dim_cost.get("budget_waterline_pct"))
    burn = _safe_float(dim_cost.get("monthly_burn_rate"))

    if dim_cost.get("extrapolated") and burn > 0:
        m_budget = dim_cost.get("months_to_budget_breach")
        if m_budget is not None and 0 < m_budget <= 3.0:
            add_event(
                max(1, int(round(m_budget * 30))),
                "第37条",
                "累计实际成本突破目标预算",
                f"当前预算水位 {waterline_pct:.1f}%（月燃尽 {_fmt_wan(burn)}）",
                "进入实际成本超支区间，需提交附件 10 变更或止损方案",
                round(burn * m_budget, 2),
                "橙",
            )
        m_tgt = dim_cost.get("months_to_target_margin_breach")
        if m_tgt is not None and 0 < m_tgt <= 3.0:
            add_event(
                max(1, int(round(m_tgt * 30))),
                "第44条",
                f"预计跌破 {target_margin:.1f}% 行业毛利控制线",
                f"当前预计毛利 {est_margin_label}（预算水位 {waterline_pct:.1f}%）",
                "触及行业毛利控制线，须分支机构/项目管理部预警核查",
                round(contract_amount * (target_margin / 100.0), 2),
                "黄",
            )
        m_3pct = dim_cost.get("months_to_3pct_floor")
        if m_3pct is not None and 0 < m_3pct <= 3.0:
            add_event(
                max(1, int(round(m_3pct * 30))),
                "第44条",
                "毛利率预计跌破 3% 底线",
                f"当前预计毛利 {est_margin_label}（预算水位 {waterline_pct:.1f}%）",
                "触发三级橙灯，须项目管理部专项会督办",
                round(contract_amount * 0.03, 2),
                "橙",
            )
        m_0pct = dim_cost.get("months_to_loss_0pct")
        if m_0pct is not None and 0 < m_0pct <= 3.0:
            add_event(
                max(1, int(round(m_0pct * 30))),
                "第44条",
                "项目预计跌破 0% 毛利转亏",
                f"当前预算水位 {waterline_pct:.1f}%（月燃尽 {_fmt_wan(burn)}）",
                "升级为四级红灯（项目亏损，总办会督办）",
                round(burn, 2),
                "红",
            )

    for esc in dim_cash.get("escalating_nodes") or []:
        h_days = int(esc.get("horizon_days") or 30)
        proj_tier = str(esc.get("projected_tier") or "")
        sev = "红" if proj_tier == "公司层面督办" else "橙" if proj_tier == "项目管理部督办" else "黄"
        add_event(
            h_days,
            "第49条",
            f"回款节点「{esc['node_name']}」升档为{proj_tier}",
            f"当前：{esc['current_tier']}（未收 {_fmt_wan(_safe_float(esc.get('unpaid_amount')))}）",
            f"升级为「{proj_tier}」",
            _safe_float(esc.get("unpaid_amount")),
            sev,
        )

    events.sort(key=lambda x: (x["days_from_now"], -ALERT_SEVERITY.get(x["projected_alert_level"], 0)))
    return events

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
    monthly_series, _ = monthly_ledger_series(ledgers, ordered_snaps, ref_date)

    confidence = _evaluate_confidence(project, metrics, baseline, ordered_snaps, monthly_series, data_gaps)

    dim_cost = _compute_cost_burn_dimension(
        metrics, ordered_snaps, monthly_series, confidence, baseline=baseline, as_of=ref_date,
    )
    dim_sched = _compute_schedule_progress_dimension(metrics, baseline, ordered_snaps, confidence)
    dim_cash = _compute_receivable_cashflow_dimension(metrics, ref_date, dim_cost.get("monthly_burn_rate"))
    dim_change = _compute_change_supplement_lag_dimension(metrics, changes_risks, ref_date)
    dim_coupling = _compute_milestone_receivable_coupling_dimension(metrics, baseline, ref_date)
    dim_resource = _compute_resource_outsourcing_dimension(project, metrics, all_project_summaries)

    monthly_delay_penalty = _compute_domino_coupling(
        metrics, baseline, ref_date, dim_cost.get("monthly_burn_rate"), dim_coupling, dim_cash,
    )
    # 将多米诺联动顺延重算后的 30/60/90 天逾期额回写至现金流维度，确保单项目与公司沙盘口径一致
    for h in (30, 60, 90):
        dim_cash[f"projected_overdue_{h}d"] = max(
            _safe_float(dim_cash.get(f"projected_overdue_{h}d")),
            _safe_float(monthly_delay_penalty.get(f"linked_overdue_{h}d")),
        )
    breach_timeline = _build_breach_timeline(metrics, dim_cost, dim_cash, ref_date)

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
        "waterline": {
            "budget_waterline_pct": dim_cost.get("budget_waterline_pct"),
            "margin_ceiling_waterline_pct": dim_cost.get("margin_ceiling_waterline_pct"),
            "waterline_tier": dim_cost.get("waterline_tier"),
            "trend_eac": dim_cost.get("trend_eac"),
            "etc_understatement_flag": dim_cost.get("etc_understatement_flag"),
            "etc_understatement_gap": dim_cost.get("etc_understatement_gap"),
            "months_to_target_margin_breach": dim_cost.get("months_to_target_margin_breach"),
            "months_to_3pct_floor": dim_cost.get("months_to_3pct_floor"),
            "months_to_loss_0pct": dim_cost.get("months_to_loss_0pct"),
        },
        "monthly_delay_penalty": monthly_delay_penalty,
        "breach_timeline": breach_timeline,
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
