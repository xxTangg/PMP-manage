"""第二层：多维加权历史同类项目正反案例匹配。"""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any, Dict, List, Optional, Tuple

from pmp.domain.config import (
    ALERT_SEVERITY,
    RECEIVABLE_OVERDUE_MONTH_TIERS,
    SCALE_LEVELS,
)
from pmp.domain.rules import _parse_date, monthly_ledger_series

from pmp.domain.forecast.common import _DELIVERY_FAMILY, _SOFTWARE_FAMILY, _fmt_wan, _safe_float, _top_overrun_name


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
    t_source = tp.get("source") or tp.get("project_source") or ""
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
        if (cp.get("source") or cp.get("project_source")) == t_source and t_source:
            score += 4

        if score < 35:
            continue

        sett = all_settlements_map.get(int(cid)) if cid is not None else None
        variance_reasons = list((sett or {}).get("profit_variance_reasons") or [])
        retro_notes = str((sett or {}).get("retrospective_notes") or "").strip()

        lvl = cm.get("overall_alert_level", "未评估")
        eac_reliable = bool(cm["eac_reliable"]) if "eac_reliable" in cm else (cm.get("eac_overrun_pct") is not None or cm.get("eac_cost") is not None)
        est_margin_reliable = bool(cm["estimated_margin_reliable"]) if "estimated_margin_reliable" in cm else (cm.get("estimated_margin_rate") is not None)
        eac_overrun = _safe_float(cm.get("eac_overrun_pct")) if eac_reliable else _safe_float(cm.get("cost_overrun_pct"))
        est_margin = _safe_float(cm.get("estimated_margin_rate")) if est_margin_reliable else None
        tgt_margin = _safe_float(cm.get("target_margin_rate"), 18.0)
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
            and est_margin is not None
            and est_margin >= tgt_margin
            and eac_overrun < 5.0
        )

        # 为复盘文本补足确定性摘要（若决算复盘笔记为空）
        if not retro_notes:
            est_margin_str = f"{est_margin:.1f}%" if est_margin is not None else "待补ETC暂不可算"
            cost_lbl = "EAC 偏差" if eac_reliable else "实际成本偏差"
            if is_negative:
                retro_notes = (
                    f"当前/最终为{lvl}灯，{cost_lbl} {eac_overrun:+.1f}%，预计毛利率 {est_margin_str}（控制线 {tgt_margin:.1f}%）"
                    + (f"，逾期回款 {_fmt_wan(overdue_amt)}" if overdue_amt > 0 else "")
                    + (f"，最大超支项为「{c_top_cat}」" if c_top_cat else "")
                    + "。"
                )
            else:
                retro_notes = (
                    f"毛利率维持 {est_margin_str}（高于控制线 {tgt_margin:.1f}%），成本偏差 {eac_overrun:+.1f}%，"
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
            "estimated_margin_rate": round(est_margin, 1) if est_margin is not None else None,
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
    positives.sort(key=lambda x: (-x["similarity_score"], -(1 if x["status"] in ("已关闭", "决算中") else 0), -(x["estimated_margin_rate"] if x["estimated_margin_rate"] is not None else -9999.0)))

    return {
        "negative_lessons": negatives[:max_negative],
        "positive_benchmarks": positives[:max_positive],
        "total_matched": len(negatives) + len(positives),
    }
