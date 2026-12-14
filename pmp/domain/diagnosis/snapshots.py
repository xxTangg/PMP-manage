"""确定性跨期经营快照对比与基线调整反例防御。"""

from __future__ import annotations

from datetime import date
from typing import Any, Dict, List, Optional

from pmp.domain.config import ALERT_SEVERITY, DATA_STALE_DAYS, RULE_ENGINE_VERSION
from pmp.domain.models import BaselinePlan, CostAndCashLedger, Project
from pmp.domain.rules import _parse_date

from pmp.domain.attribution import detect_stagnant_items
from pmp.domain.diagnosis.common import _fmt_wan


def compare_snapshots(
    prev_snap: Dict[str, Any],
    curr_snap: Dict[str, Any],
    *,
    ordered_snapshots: Optional[List[Dict[str, Any]]] = None,
    changes_risks: Optional[List[Any]] = None,
) -> Dict[str, Any]:
    """确定性跨期经营快照对比：
    - 校验规则版本、统计口径与数据缺失变化；
    - 严格区分经营事实变化 vs 预算/工期基线调整（绝不把调高预算或拉长工期误判为经营改善）；
    - 识别风险：新增 / 恶化 / 持续 / 部分改善 / 改善 / 已解除 / 基线调整所致变化；
    - 识别成本增加伴随进度/收入同步推进的情形。
    """
    prev_m = prev_snap.get("metrics") or {}
    curr_m = curr_snap.get("metrics") or {}
    prev_sch = prev_m.get("schedule") or {}
    curr_sch = curr_m.get("schedule") or {}
    prev_rec = prev_m.get("receivable") or {}
    curr_rec = curr_m.get("receivable") or {}

    warnings: List[str] = []
    comparable = True

    prev_rv = prev_snap.get("rule_version") or ""
    curr_rv = curr_snap.get("rule_version") or RULE_ENGINE_VERSION
    if prev_rv and curr_rv and prev_rv != curr_rv:
        comparable = False
        warnings.append(f"规则版本不一致（上期 v{prev_rv} vs 本期 v{curr_rv}），跨期对比结果仅供参考，请勿直接等同比较。")

    prev_scope = prev_snap.get("amount_scope") or "cumulative"
    curr_scope = curr_snap.get("amount_scope") or "cumulative"
    if prev_scope != curr_scope:
        warnings.append(f"金额统计口径发生变化（上期「{prev_scope}」 vs 本期「{curr_scope}」），请核对金额差异是否受口径影响。")

    prev_gap_keys = {g.get("gap_key") for g in (prev_snap.get("data_gaps") or []) if not g.get("informational")}
    curr_gap_keys = {g.get("gap_key") for g in (curr_snap.get("data_gaps") or []) if not g.get("informational")}
    if prev_gap_keys != curr_gap_keys:
        added_gaps = curr_gap_keys - prev_gap_keys
        resolved_gaps = prev_gap_keys - curr_gap_keys
        parts = []
        if added_gaps:
            parts.append(f"本期新增数据缺失({', '.join(sorted(added_gaps))})")
        if resolved_gaps:
            parts.append(f"本期补齐了上期缺失项({', '.join(sorted(resolved_gaps))})")
        warnings.append("数据完整性发生变化：" + "；".join(parts) + "，受影响维度的风险变化不可直接判定为经营改善或恶化。")

    def _delta(a: Optional[float], b: Optional[float]) -> Optional[float]:
        if a is None or b is None:
            return None
        return round(float(b) - float(a), 2)

    prev_actual = float(prev_m.get("actual_cost", 0.0) or 0.0)
    curr_actual = float(curr_m.get("actual_cost", 0.0) or 0.0)
    prev_target = float(prev_m.get("target_cost", 0.0) or 0.0)
    curr_target = float(curr_m.get("target_cost", 0.0) or 0.0)
    prev_eac = prev_m.get("eac_cost") if prev_m.get("eac_reliable") else None
    curr_eac = curr_m.get("eac_cost") if curr_m.get("eac_reliable") else None
    prev_rev = float(prev_m.get("recognized_revenue", 0.0) or 0.0)
    curr_rev = float(curr_m.get("recognized_revenue", 0.0) or 0.0)
    prev_recv = float(prev_m.get("received_amount", 0.0) or 0.0)
    curr_recv = float(curr_m.get("received_amount", 0.0) or 0.0)
    prev_overdue = float(prev_rec.get("total_overdue_amount", 0.0) or 0.0)
    curr_overdue = float(curr_rec.get("total_overdue_amount", 0.0) or 0.0)
    prev_planned_days = int(prev_sch.get("planned_duration_days", 0) or 0)
    curr_planned_days = int(curr_sch.get("planned_duration_days", 0) or 0)
    prev_elapsed_days = int(prev_sch.get("actual_elapsed_days", 0) or 0)
    curr_elapsed_days = int(curr_sch.get("actual_elapsed_days", 0) or 0)
    prev_ms_done = sum(1 for m in (prev_sch.get("milestones") or []) if m.get("status") == "已完成")
    curr_ms_done = sum(1 for m in (curr_sch.get("milestones") or []) if m.get("status") == "已完成")
    prev_ms_delay = int(prev_sch.get("max_milestone_delay_days", 0) or 0)
    curr_ms_delay = int(curr_sch.get("max_milestone_delay_days", 0) or 0)

    delta_actual = round(curr_actual - prev_actual, 2)
    delta_target = round(curr_target - prev_target, 2)
    delta_eac = _delta(prev_eac, curr_eac)
    delta_rev = round(curr_rev - prev_rev, 2)
    delta_recv = round(curr_recv - prev_recv, 2)
    delta_overdue = round(curr_overdue - prev_overdue, 2)
    delta_planned_days = curr_planned_days - prev_planned_days
    delta_elapsed_days = curr_elapsed_days - prev_elapsed_days
    delta_ms_done = curr_ms_done - prev_ms_done

    # 基线调整与业务实质识别（反例防御核心）
    baseline_flags: List[str] = []
    if curr_m.get("unapproved_drift"):
        baseline_flags.append("存在未经审批的计划调整（已拦截未生效，仍按原基线考核）。")
    approved_version_changed = int(curr_snap.get("current_baseline_version", 1)) > int(prev_snap.get("current_baseline_version", 1))
    budget_only_raised = approved_version_changed and delta_target > 0.01 and delta_actual >= -0.01 and (delta_eac is None or delta_eac >= -0.01)
    if budget_only_raised:
        baseline_flags.append(
            f"预算基线上调 {_fmt_wan(delta_target)}（从 {_fmt_wan(prev_target)} 调至 {_fmt_wan(curr_target)}），"
            f"但实际成本未下降（变化 {_fmt_wan(delta_actual)}）；指标偏差缩小系基线调整所致，并非实际经营改善。"
        )
    elif abs(delta_target) > 0.01:
        baseline_flags.append(f"目标成本基线变动 {_fmt_wan(delta_target)}（{_fmt_wan(prev_target)} → {_fmt_wan(curr_target)}）。")

    prev_milestones = {node["name"]: node for node in prev_sch.get("milestones", [])}
    comparable_milestones = [
        (prev_milestones[node["name"]], node) for node in curr_sch.get("milestones", []) if node["name"] in prev_milestones
    ]
    milestones_extended = any(
        (latest.get("planned_end") or "") > (previous.get("planned_end") or "") > ""
        for previous, latest in comparable_milestones
    )
    progress_advanced = delta_ms_done > 0 or any(
        (latest.get("progress_pct") or 0) > (previous.get("progress_pct") or 0)
        for previous, latest in comparable_milestones
    )
    schedule_only_extended = (
        approved_version_changed and (delta_planned_days > 0 or milestones_extended)
        and not progress_advanced and delta_elapsed_days >= 0
    )
    schedule_change = (
        f"计划工期延长 +{delta_planned_days} 天（{prev_planned_days}天 → {curr_planned_days}天）"
        if delta_planned_days > 0 else "里程碑计划完成日推后"
    )
    if schedule_only_extended:
        baseline_flags.append(
            f"{schedule_change}，"
            f"但实际进度与里程碑完成情况未见推进；滞后比例下降系计划放宽所致，并非实际进度改善。"
        )
    elif delta_planned_days != 0:
        baseline_flags.append(f"计划工期调整 {delta_planned_days:+d} 天（{prev_planned_days}天 → {curr_planned_days}天）。")

    cost_with_progress_notes: List[str] = []
    if delta_actual > 0.01 and (delta_ms_done > 0 or delta_rev > 0.01):
        prog_parts = []
        if delta_ms_done > 0:
            prog_parts.append(f"新增完成 {delta_ms_done} 个里程碑")
        if delta_rev > 0.01:
            prog_parts.append(f"确认收入增加 {_fmt_wan(delta_rev)}")
        cost_with_progress_notes.append(
            f"本期实际成本增加 {_fmt_wan(delta_actual)}，同时工作进度同步推进（{'、'.join(prog_parts)}），"
            "需结合产出效率综合判断，不可孤立认定为单纯成本恶化。"
        )

    # 逐项风险演变判定
    prev_fmap = {f["finding_key"]: f for f in (prev_snap.get("findings") or [])
                 if f.get("risk_nature") != "待核实线索"}
    curr_fmap = {f["finding_key"]: f for f in (curr_snap.get("findings") or [])
                 if f.get("risk_nature") != "待核实线索"}
    all_keys = list(dict.fromkeys(list(curr_fmap.keys()) + list(prev_fmap.keys())))

    risk_changes: List[Dict[str, Any]] = []
    for k in all_keys:
        pf = prev_fmap.get(k)
        cf = curr_fmap.get(k)

        # 检查该维度是否受缺失项变化影响
        if k.startswith("cost:eac") and ("missing_etc" in (prev_gap_keys ^ curr_gap_keys)):
            risk_changes.append({
                "finding_key": k,
                "risk_type": (cf or pf)["risk_type"],
                "title": (cf or pf)["title"],
                "prev_level": pf["alert_level"] if pf else "未评估",
                "curr_level": cf["alert_level"] if cf else "未评估",
                "status": "无法对比（口径/缺失变化）",
                "explanation": "两期 ETC 数据完整性不一致，无法直接判定完工预测风险改善或恶化。",
            })
            continue
        if k == "receivable:overdue" and ("missing_payment_plan" in (prev_gap_keys ^ curr_gap_keys)):
            risk_changes.append({
                "finding_key": k,
                "risk_type": "回款风险",
                "title": (cf or pf)["title"],
                "prev_level": pf["alert_level"] if pf else "未评估",
                "curr_level": cf["alert_level"] if cf else "未评估",
                "status": "无法对比（口径/缺失变化）",
                "explanation": "两期回款计划完整性不一致，无法直接判定逾期风险演变。",
            })
            continue
        if k == "schedule:delay" and ("missing_schedule_plan" in (prev_gap_keys ^ curr_gap_keys)):
            risk_changes.append({
                "finding_key": k,
                "risk_type": "进度风险",
                "title": (cf or pf)["title"],
                "prev_level": pf["alert_level"] if pf else "未评估",
                "curr_level": cf["alert_level"] if cf else "未评估",
                "status": "无法对比（口径/缺失变化）",
                "explanation": "两期进度计划完整性不一致，无法直接判定进度风险演变。",
            })
            continue

        if pf is None and cf is not None:
            risk_changes.append({
                "finding_key": k,
                "risk_type": cf["risk_type"],
                "title": cf["title"],
                "prev_level": "无",
                "curr_level": cf["alert_level"],
                "status": "新增",
                "explanation": f"本期新识别该风险（{cf['alert_level']}灯）：{cf['fact']}",
            })
        elif pf is not None and cf is None:
            # 区分真实解除 vs 仅因提高预算/延长工期而消失
            if k in ("cost:actual_overrun", "cost:eac_forecast") and budget_only_raised:
                status_lbl = "合法基线变更所致变化（非经营改善）"
                expl = f"预警消失系目标成本上调 {_fmt_wan(delta_target)} 所致，实际成本并未下降，不判定为经营改善。"
            elif k == "schedule:delay" and schedule_only_extended:
                status_lbl = "合法基线变更所致变化（非经营改善）"
                expl = f"预警消失系{schedule_change}所致，未观察到实际进度推进。"
            elif k == "baseline:unapproved_drift" and approved_version_changed:
                status_lbl = "合法基线变更所致变化（非经营改善）"
                expl = "本期已记录合法基线升版并清除未批差异。"
            else:
                status_lbl = "已解除"
                expl = f"上期为 {pf['alert_level']}灯，本期已低于预警阈值。"
            risk_changes.append({
                "finding_key": k,
                "risk_type": pf["risk_type"],
                "title": pf["title"],
                "prev_level": pf["alert_level"],
                "curr_level": "无",
                "status": status_lbl,
                "explanation": expl,
            })
        elif pf is not None and cf is not None:
            p_sev = ALERT_SEVERITY.get(pf["alert_level"], 0)
            c_sev = ALERT_SEVERITY.get(cf["alert_level"], 0)
            p_val = float(pf.get("impact_metric_value", 0.0) or 0.0)
            c_val = float(cf.get("impact_metric_value", 0.0) or 0.0)

            if k == "receivable:overdue":
                if curr_overdue > prev_overdue + 0.01:
                    st, ex = "恶化", f"逾期金额由 {_fmt_wan(prev_overdue)} 增至 {_fmt_wan(curr_overdue)}。"
                elif curr_overdue < prev_overdue - 0.01 and curr_overdue > 0.01:
                    st, ex = "部分改善", f"本期回款增加 {_fmt_wan(delta_recv)}，逾期金额由 {_fmt_wan(prev_overdue)} 降至 {_fmt_wan(curr_overdue)}，但尚未足额收回。"
                elif c_sev > p_sev:
                    st, ex = "恶化", f"逾期账龄升至 {cf['alert_level']}灯。"
                else:
                    st, ex = "持续", f"逾期金额维持在 {_fmt_wan(curr_overdue)}，风险持续存在。"
            elif k in ("cost:actual_overrun", "cost:eac_forecast"):
                if budget_only_raised and (c_sev < p_sev or c_val < p_val):
                    st = "合法基线变更所致变化（非经营改善）"
                    ex = f"相对当前基线的偏差率下降系目标成本上调 {_fmt_wan(delta_target)} 所致，实际成本变化 {_fmt_wan(delta_actual)}，不认定为经营改善。"
                elif c_sev > p_sev or (c_val > p_val + 0.1):
                    st = "恶化"
                    ex = f"偏差由 {p_val:+.1f}% 扩大至 {c_val:+.1f}%。" + (f"（注：{cost_with_progress_notes[0]}）" if cost_with_progress_notes else "")
                elif c_sev < p_sev or (c_val < p_val - 0.1):
                    st = "改善"
                    ex = f"偏差由 {p_val:+.1f}% 收窄至 {c_val:+.1f}%。"
                else:
                    st = "持续"
                    ex = f"成本风险持续处于 {cf['alert_level']}灯（{c_val:+.1f}%）。"
            elif k == "schedule:delay":
                if schedule_only_extended and (c_sev < p_sev or c_val < p_val):
                    st = "合法基线变更所致变化（非经营改善）"
                    ex = f"预警缓解系{schedule_change}所致，未观察到实际进度推进。"
                elif c_sev > p_sev or c_val > p_val:
                    st = "恶化"
                    ex = f"进度延期由 {p_val:.0f} 天扩大至 {c_val:.0f} 天。"
                elif c_sev < p_sev or c_val < p_val:
                    st = "改善"
                    ex = f"进度延期由 {p_val:.0f} 天收窄至 {c_val:.0f} 天。"
                else:
                    st = "持续"
                    ex = f"进度风险持续处于 {cf['alert_level']}灯。"
            else:
                if c_sev > p_sev:
                    st, ex = "恶化", f"预警等级由 {pf['alert_level']}灯 升至 {cf['alert_level']}灯。"
                elif c_sev < p_sev:
                    st, ex = "改善", f"预警等级由 {pf['alert_level']}灯 降至 {cf['alert_level']}灯。"
                else:
                    st, ex = "持续", f"风险持续处于 {cf['alert_level']}灯。"

            risk_changes.append({
                "finding_key": k,
                "risk_type": cf["risk_type"],
                "title": cf["title"],
                "prev_level": pf["alert_level"],
                "curr_level": cf["alert_level"],
                "status": st,
                "explanation": ex,
            })

    # 综合演变结论（严禁把相关性表述为某措施已证明有效）
    statuses = {rc["status"] for rc in risk_changes}
    if not comparable:
        overall_trend = "规则口径变化（不可直接对比）"
    elif "恶化" in statuses or "新增" in statuses:
        overall_trend = "风险恶化/新增"
    elif "合法基线变更所致变化（非经营改善）" in statuses and not (statuses & {"改善", "部分改善", "已解除"}):
        overall_trend = "仅基线调整（经营未实质改善）"
    elif "部分改善" in statuses:
        overall_trend = "部分改善（风险未清零）"
    elif statuses & {"改善", "已解除"}:
        overall_trend = "经营指标改善"
    elif "持续" in statuses:
        overall_trend = "风险持续存在"
    else:
        overall_trend = "保持稳定"

    # 四类跨期变化归因桶（严格区分：真实经营变化 / 数据补录变化 / 基线调整 / 核算口径或规则变化）
    prev_est_profit = prev_m.get("estimated_gross_profit") if prev_m.get("estimated_margin_reliable") else None
    curr_est_profit = curr_m.get("estimated_gross_profit") if curr_m.get("estimated_margin_reliable") else None
    delta_est_profit = _delta(prev_est_profit, curr_est_profit)

    real_ops_notes: List[str] = []
    if abs(delta_actual) > 0.01:
        real_ops_notes.append(f"实际发生成本变化 {delta_actual:+,.2f} 元")
    if abs(delta_recv) > 0.01:
        real_ops_notes.append(f"实际回款变化 {delta_recv:+,.2f} 元")
    if abs(delta_rev) > 0.01:
        real_ops_notes.append(f"确认收入变化 {delta_rev:+,.2f} 元")
    if delta_ms_done != 0:
        real_ops_notes.append(f"已完成里程碑变化 {delta_ms_done:+d} 个")

    data_backfill_notes: List[str] = []
    if prev_gap_keys != curr_gap_keys:
        resolved_gaps = sorted(prev_gap_keys - curr_gap_keys)
        added_gaps = sorted(curr_gap_keys - prev_gap_keys)
        if resolved_gaps:
            data_backfill_notes.append(f"本期补齐数据：{', '.join(resolved_gaps)}")
        if added_gaps:
            data_backfill_notes.append(f"本期新增数据缺口：{', '.join(added_gaps)}")

    accounting_or_rule_notes: List[str] = []
    if prev_rv and curr_rv and prev_rv != curr_rv:
        accounting_or_rule_notes.append(f"规则版本变化：v{prev_rv} → v{curr_rv}")
    if prev_scope != curr_scope:
        accounting_or_rule_notes.append(f"金额统计口径变化：{prev_scope} → {curr_scope}")

    change_attribution_buckets = {
        "real_operational_changes": real_ops_notes,
        "data_backfill_changes": data_backfill_notes,
        "baseline_adjustments": baseline_flags,
        "accounting_or_rule_changes": accounting_or_rule_notes,
        "estimated_profit_delta": delta_est_profit,
    }

    return {
        "comparable": comparable,
        "prev_snapshot_id": prev_snap.get("id"),
        "curr_snapshot_id": curr_snap.get("id"),
        "prev_date": prev_snap.get("snapshot_date"),
        "curr_date": curr_snap.get("snapshot_date"),
        "prev_rule_version": prev_rv,
        "curr_rule_version": curr_rv,
        "overall_trend": overall_trend,
        "warnings": warnings,
        "baseline_adjustment_flags": baseline_flags,
        "budget_only_raised": budget_only_raised,
        "schedule_only_extended": schedule_only_extended,
        "cost_with_progress_notes": cost_with_progress_notes,
        "change_attribution_buckets": change_attribution_buckets,
        "metric_deltas": {
            "actual_cost": {"prev": prev_actual, "curr": curr_actual, "delta": delta_actual},
            "target_cost": {"prev": prev_target, "curr": curr_target, "delta": delta_target},
            "eac_cost": {"prev": prev_eac, "curr": curr_eac, "delta": delta_eac},
            "estimated_gross_profit": {"prev": prev_est_profit, "curr": curr_est_profit, "delta": delta_est_profit},
            "recognized_revenue": {"prev": prev_rev, "curr": curr_rev, "delta": delta_rev},
            "received_amount": {"prev": prev_recv, "curr": curr_recv, "delta": delta_recv},
            "overdue_amount": {"prev": prev_overdue, "curr": curr_overdue, "delta": delta_overdue},
            "planned_duration_days": {"prev": prev_planned_days, "curr": curr_planned_days, "delta": delta_planned_days},
            "actual_elapsed_days": {"prev": prev_elapsed_days, "curr": curr_elapsed_days, "delta": delta_elapsed_days},
            "completed_milestones": {"prev": prev_ms_done, "curr": curr_ms_done, "delta": delta_ms_done},
            "max_milestone_delay_days": {"prev": prev_ms_delay, "curr": curr_ms_delay, "delta": curr_ms_delay - prev_ms_delay},
        },
        "risk_changes": risk_changes,
        "stagnant_items": detect_stagnant_items(ordered_snapshots or [prev_snap, curr_snap], changes_risks=changes_risks),
    }
