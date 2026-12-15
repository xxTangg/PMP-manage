"""归因链 C & D：交付过程反线下循环信号与跨期快照停滞项识别。"""

from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta
from typing import Any, Dict, List, Optional, Tuple

from pmp.domain.config import (
    ALERT_SEVERITY,
    CHURN_ALERT_PCT,
    STAGNANT_SNAPSHOT_THRESHOLD,
    normalize_cost_category,
)
from pmp.domain.models import (
    BaselinePlan,
    ChangeAndRiskRecord,
    Contract,
    CostAndCashLedger,
    EvidenceItem,
    InvoiceTracking,
    LaborAllocation,
    Project,
    SettlementAndCloseout,
    TimesheetEntry,
)
from pmp.domain.rules import _parse_date, effective_ledgers_for_type, filter_ledgers_as_of

from pmp.domain.attribution.common import _make_finding


def evaluate_delivery_process_signals(
    project: Project,
    baseline: Optional[BaselinePlan],
    ledgers: List[CostAndCashLedger],
    timesheets: List[TimesheetEntry],
    labor_rows: List[LaborAllocation],
    changes_risks: List[ChangeAndRiskRecord],
    evidences: List[EvidenceItem],
    settlement: Optional[SettlementAndCloseout],
    cost_eval: Dict[str, Any],
    schedule_eval: Dict[str, Any],
    as_of: date,
    *,
    clues: Optional[List[Any]] = None,
) -> Dict[str, Any]:
    """归因链 C：人员突增/高频折损、口头进度打假、独立拆分「交付质量返工」与「客户范围蔓延未确权」。"""
    findings: List[Dict[str, Any]] = []

    # C1. 月度独立人员集合 U_m（融合 timesheets 与 labor_allocations）
    users_by_month: Dict[str, set] = defaultdict(set)
    hours_by_month: Dict[str, float] = defaultdict(float)
    cutoff_ym = as_of.isoformat()[:7]

    for t in timesheets:
        ym = (t.work_date or "")[:7]
        emp = (t.employee_name or "").strip()
        if emp and ym and ym <= cutoff_ym:
            users_by_month[ym].add(emp)
            hours_by_month[ym] += float(t.hours or 0.0)
    for r in labor_rows:
        ym = (r.allocation_month or "")[:7]
        emp = (r.employee_name or "").strip()
        if emp and ym and ym <= cutoff_ym:
            users_by_month[ym].add(emp)

    sorted_months = sorted(users_by_month.keys())
    monthly_headcount_delta_pct = 0.0
    monthly_churn_rate_pct = 0.0
    consecutive_high_churn = 0
    surge_flag = False
    churn_flag = False

    if len(sorted_months) >= 2:
        churn_series: List[Tuple[str, float, int]] = []
        for idx in range(1, len(sorted_months)):
            prev_u = users_by_month[sorted_months[idx - 1]]
            curr_u = users_by_month[sorted_months[idx]]
            if len(prev_u) >= 4:
                left = len(prev_u - curr_u)
                rate = round((left / len(prev_u)) * 100.0, 1)
                churn_series.append((sorted_months[idx], rate, len(prev_u)))
        if churn_series:
            monthly_churn_rate_pct = churn_series[-1][1]
            for _, rate, _ in reversed(churn_series):
                if rate >= CHURN_ALERT_PCT:
                    consecutive_high_churn += 1
                else:
                    break
            churn_flag = consecutive_high_churn >= 2

    if len(sorted_months) >= 3:
        prev2_avg = (len(users_by_month[sorted_months[-3]]) + len(users_by_month[sorted_months[-2]])) / 2.0
        curr_cnt = len(users_by_month[sorted_months[-1]])
        if prev2_avg > 0:
            monthly_headcount_delta_pct = round(((curr_cnt - prev2_avg) / prev2_avg) * 100.0, 1)
        recent_ms_done = any(
            m.get("status") == "已完成"
            and _parse_date(m.get("actual_end")) is not None
            and 0 <= (as_of - _parse_date(m.get("actual_end"))).days <= 30
            for m in (schedule_eval.get("milestones") or [])
        )
        if monthly_headcount_delta_pct >= 40.0 and (curr_cnt - prev2_avg) >= 3.0 and not recent_ms_done:
            surge_flag = True

    if churn_flag or surge_flag:
        reasons = []
        if churn_flag:
            reasons.append(f"连续 {consecutive_high_churn} 个月人员离出率 >= {CHURN_ALERT_PCT:.0f}%（最新 {monthly_churn_rate_pct:.1f}%）")
        if surge_flag:
            reasons.append(f"当月投入人数较前两月均值突增 +{monthly_headcount_delta_pct:.1f}% 且近 30 天无里程碑完工")
        findings.append(
            _make_finding(
                "delivery:resource_churn_or_surge",
                "交付过程信号",
                "橙",
                "人员失控加码或高频流动折损预警",
                "；".join(reasons) + "。",
                "频繁换人或盲目加人会导致新人熟悉成本与沟通返工剧增，形成隐性人力黑洞。",
                f"月度独立人员流转率连续 2 月 >= {CHURN_ALERT_PCT:.0f}%（基数 >=4 人）或人头突增 >=40% 且净增 >=3 人无里程碑产出。",
                "《销售项目管理办法》第28–30条、第57条",
                [
                    "核查项目组核心骨干稳定性，排查是否存在应急抽调“打补丁”式高频换人。",
                    "未厘清范围和交付卡点前，谨慎审批继续增派人手。",
                ],
                impact_metric_value=max(monthly_churn_rate_pct, monthly_headcount_delta_pct),
            )
        )

    # C2. 口头进度打假（高进度低客观证据）
    verified_delivery = [ev for ev in evidences if ev.verification_status == "已确认完成"
                         and ev.check_key in ("progress", "quality", "stage_acceptance",
                                               "pre_acceptance", "final_acceptance")]
    final_milestone_count = sum(m.get("is_final_acceptance", False) for m in schedule_eval.get("milestones", ()))
    unverified_milestones: List[str] = []
    for m in schedule_eval.get("milestones") or []:
        prog = float(m.get("progress_pct") or 0.0)
        is_high = prog >= 70.0 or m.get("status") == "已完成"
        if not is_high:
            continue
        ms_name = str(m.get("name") or "")
        has_ev = any(
            ev.related_milestone == ms_name or (
                not ev.related_milestone and ev.check_key == "final_acceptance"
                and m.get("is_final_acceptance") and final_milestone_count == 1
            )
            for ev in verified_delivery
        )
        if not has_ev:
            unverified_milestones.append(f"{ms_name}({int(prog) if prog else 100}%)")

    unverified_progress_flag = bool(unverified_milestones)
    if unverified_progress_flag:
        findings.append(
            _make_finding(
                "schedule:unverified_progress",
                "交付过程信号",
                "黄",
                f"口头进度缺少客观交付物证据（{len(unverified_milestones)} 项里程碑）",
                f"里程碑「{'、'.join(unverified_milestones[:3])}」已填报高进度（>=70%）或已完成，但证据库中未见已确认的验收单/测试报告等客观凭据。",
                "若日会口头进度与真实可验收产出脱节，后期极易在终验阶段集中爆发延期与返工。",
                "里程碑 progress_pct >= 70% 或状态已完成，但无对应已确认完成证据记录。",
                "《销售项目管理办法》第15–17条、第46条",
                [
                    "要求项目经理补充阶段交付物、客户签收单或测试报告并完成三态证据核验。",
                ],
                impact_metric_value=float(len(unverified_milestones)),
                risk_nature="待核实线索",
            )
        )

    # C3. 拆分「交付质量返工（找交付/研发）」与「客户范围蔓延未确权（找销售/PM）」
    scoped, _ = filter_ledgers_as_of(ledgers, as_of)
    cost_rows = effective_ledgers_for_type(scoped, "实际成本")[0]

    active_clues = [
        c for c in (clues or [])
        if (c.get("review_status") if isinstance(c, dict) else getattr(c, "review_status", "")) != "已驳回"
    ]
    rework_clues = [
        c for c in active_clues
        if (c.get("clue_type") if isinstance(c, dict) else getattr(c, "clue_type", "")) == "质量返工"
    ]
    creep_clues = [
        c for c in active_clues
        if (c.get("clue_type") if isinstance(c, dict) else getattr(c, "clue_type", "")) == "范围蔓延"
    ]

    # C3a. 客户范围蔓延未确权（第 11–14 条）
    recent_changes = [
        ch for ch in changes_risks
        if ch.record_type == "变更申请"
        and _parse_date(ch.occurred_date or ch.created_at) is not None
        and 0 <= (as_of - _parse_date(ch.occurred_date or ch.created_at)).days <= 60
    ]
    labor_sub_monthly: Dict[str, float] = defaultdict(float)
    for r in cost_rows:
        if normalize_cost_category(r.category)[0] in ("自有员工成本", "劳务派遣成本", "外协服务费"):
            ym = (r.service_period or r.occurred_date or "")[:7]
            if ym:
                labor_sub_monthly[ym] += float(r.amount or 0.0)
    ls_months = sorted(labor_sub_monthly.keys())
    creep_cost_spike = False
    if not recent_changes and len(ls_months) >= 3 and float(cost_eval.get("cost_variance", 0.0) or 0.0) > 0:
        m0, m1, m2 = labor_sub_monthly[ls_months[-3]], labor_sub_monthly[ls_months[-2]], labor_sub_monthly[ls_months[-1]]
        if m0 > 0 and m1 > m0 * 1.25 and m2 > m1 * 1.25:
            creep_cost_spike = True

    scope_creep_uncontracted = creep_cost_spike or bool(creep_clues)
    if scope_creep_uncontracted:
        creep_parts = []
        if creep_cost_spike:
            creep_parts.append("近 60 天无变更申请记录，但人工/外协成本连续两月环比激增 >25% 且已超预算")
        if creep_clues:
            titles = "、".join((c.get("title") if isinstance(c, dict) else getattr(c, "title", "")) for c in creep_clues[:2])
            creep_parts.append(f"会议/材料线索提及范围蔓延（{titles}）")
        findings.append(
            _make_finding(
                "delivery:scope_creep_uncontracted",
                "变更与范围归因",
                "橙" if creep_cost_spike else "黄",
                "疑似客户范围蔓延未签变更/补协",
                "；".join(creep_parts) + "。",
                "绕开变更审批私下承接客户新增定制需求，会导致白干无法结算增收，直接拉垮毛利。",
                "无变更申请而人工/外协连月激增 >25% 且超预算，或文本线索检出「范围蔓延」。",
                "《销售项目管理办法》第11–14条、附件10",
                [
                    "核对新增功能是否超出原合同交付边界，立即要求销售与项目经理补走附件 10 变更与补充协议。",
                ],
                impact_metric_value=25.0 if creep_cost_spike else float(len(creep_clues)),
                risk_nature="已发生事实" if creep_cost_spike else "待核实线索",
            )
        )

    # C3b. 内部交付质量返工（第 18–22 条）
    post_acceptance_rework = False
    post_acc_hours = 0.0
    if settlement:
        acc_dt = _parse_date(settlement.final_acceptance_date) or _parse_date(settlement.pre_acceptance_date)
        if acc_dt and (as_of - acc_dt).days > 30:
            after_30d = acc_dt + timedelta(days=30)
            post_acc_hours = round(
                sum(
                    float(t.hours or 0.0) for t in timesheets
                    if (_parse_date(t.work_date) or date.min) > after_30d
                    and getattr(t, "review_status", "") not in ("草稿", "已驳回")
                ), 1
            )
            post_acc_cost = round(
                sum(float(r.amount or 0.0) for r in cost_rows if (_parse_date(r.occurred_date) or date.min) > after_30d), 2
            )
            target_cost = float(cost_eval.get("target_cost", 0.0) or 0.0)
            if post_acc_hours > 40.0 or (target_cost > 0 and post_acc_cost > target_cost * 0.05):
                post_acceptance_rework = True

    quality_rework_signal = post_acceptance_rework or bool(rework_clues)
    if quality_rework_signal:
        rework_parts = []
        if post_acceptance_rework:
            rework_parts.append(f"验收通过超 30 天后仍发生持续工时投入（{post_acc_hours:.1f} 小时）或超预算修补成本")
        if rework_clues:
            titles = "、".join((c.get("title") if isinstance(c, dict) else getattr(c, "title", "")) for c in rework_clues[:2])
            rework_parts.append(f"缺陷/会议线索提及质量返工（{titles}）")
        findings.append(
            _make_finding(
                "delivery:quality_rework_signal",
                "质量与交付归因",
                "橙" if post_acceptance_rework else "黄",
                "疑似内部交付质量返工（现场反复修补）",
                "；".join(rework_parts) + "。",
                "内部测试把关不足导致现场反复打补丁，消耗额外人天且无法向客户追偿，直接吞噬利润。",
                "验收 30 天后仍持续大额工时（>40h）或修补成本（>预算 5%），或文本线索检出「质量返工」。",
                "《销售项目管理办法》第18–22条、第46条",
                [
                    "由技术负责人与项目经理复核缺陷单与返工工时，先锁质量止血再关闭现场修补。",
                ],
                impact_metric_value=post_acc_hours if post_acceptance_rework else float(len(rework_clues)),
                risk_nature="已发生事实" if post_acceptance_rework else "待核实线索",
            )
        )

    suspected_rework_or_creep = quality_rework_signal or scope_creep_uncontracted

    return {
        "monthly_headcount_delta_pct": monthly_headcount_delta_pct,
        "monthly_churn_rate_pct": monthly_churn_rate_pct,
        "consecutive_high_churn_months": consecutive_high_churn,
        "resource_churn_or_surge": churn_flag or surge_flag,
        "unverified_progress_flag": unverified_progress_flag,
        "unverified_milestones": unverified_milestones,
        "quality_rework_signal": quality_rework_signal,
        "scope_creep_uncontracted": scope_creep_uncontracted,
        "suspected_rework_or_creep": suspected_rework_or_creep,
        "findings": findings,
    }

def detect_stagnant_items(
    snapshots: List[Dict[str, Any]],
    changes_risks: Optional[List[Any]] = None,
    threshold: int = STAGNANT_SNAPSHOT_THRESHOLD,
) -> List[Dict[str, Any]]:
    """归因链 D：扫描最近连续 K 期快照，检出连续停滞的红/橙灯异常、缺证据项或整改项。"""
    if not snapshots or len(snapshots) < threshold:
        return []

    # 统一按时间正序排列（最早 -> 最新）
    ordered = sorted(snapshots, key=lambda s: (s.get("snapshot_date") or "", int(s.get("id") or 0)))
    latest = ordered[-1]
    stagnant: List[Dict[str, Any]] = []

    # 1. 红/橙灯 finding 连续存在且 impact_amount 未下降超 5%
    latest_findings = {
        f["finding_key"]: f
        for f in (latest.get("findings") or [])
        if f.get("alert_level") in ("红", "橙")
    }
    for fkey, lf in latest_findings.items():
        streak = 1
        first_seen = latest.get("snapshot_date") or ""
        curr_amt = float(lf.get("impact_amount", 0.0) or 0.0)
        for snap in reversed(ordered[:-1]):
            pmap = {f["finding_key"]: f for f in (snap.get("findings") or [])}
            pf = pmap.get(fkey)
            if not pf or pf.get("alert_level") not in ("红", "橙"):
                break
            prev_amt = float(pf.get("impact_amount", 0.0) or 0.0)
            # 若金额下降超过 5%，视为有实质推进，不算停滞
            if prev_amt > 0 and curr_amt < prev_amt * 0.95:
                break
            streak += 1
            first_seen = snap.get("snapshot_date") or first_seen
            curr_amt = prev_amt
        if streak >= threshold:
            stagnant.append({
                "item_key": fkey,
                "item_type": "高危异常",
                "title": lf.get("title") or fkey,
                "stagnant_periods": streak,
                "first_seen_date": first_seen,
                "owner": lf.get("supervision_level") or "项目经理",
                "badge_label": f"[连续 {streak} 期停滞]",
            })

    # 2. 非提示类 data_gaps / 证据缺口连续未补齐
    latest_gaps = {
        g["gap_key"]: g
        for g in (latest.get("data_gaps") or [])
        if not g.get("informational")
    }
    for gkey, lg in latest_gaps.items():
        streak = 1
        first_seen = latest.get("snapshot_date") or ""
        for snap in reversed(ordered[:-1]):
            gkeys = {g["gap_key"] for g in (snap.get("data_gaps") or []) if not g.get("informational")}
            if gkey not in gkeys:
                break
            streak += 1
            first_seen = snap.get("snapshot_date") or first_seen
        if streak >= threshold:
            stagnant.append({
                "item_key": f"gap:{gkey}",
                "item_type": "数据/证据缺口",
                "title": f"{lg.get('field') or gkey}缺失未补齐",
                "stagnant_periods": streak,
                "first_seen_date": first_seen,
                "owner": "项目经理",
                "badge_label": f"[连续 {streak} 期停滞]",
            })

    # 3. 整改项/线索转化风险连续 >= threshold 期无进度推进
    if changes_risks and len(ordered) >= threshold:
        cutoff_snap_date = str(ordered[-threshold].get("snapshot_date") or "")[:10]
        for rec in changes_risks:
            rtype = rec.get("record_type") if isinstance(rec, dict) else getattr(rec, "record_type", "")
            st = rec.get("approval_status") if isinstance(rec, dict) else getattr(rec, "approval_status", "")
            if rtype != "风险预警" or st == "已闭环":
                continue
            prog = int((rec.get("progress_pct") if isinstance(rec, dict) else getattr(rec, "progress_pct", 0)) or 0)
            if prog >= 100:
                continue
            created = str((rec.get("occurred_date") or rec.get("created_at") or "") if isinstance(rec, dict) else (getattr(rec, "occurred_date", "") or getattr(rec, "created_at", "")))[:10]
            updated = str((rec.get("updated_at") or created) if isinstance(rec, dict) else (getattr(rec, "updated_at", "") or created))[:10]
            if created and cutoff_snap_date and created <= cutoff_snap_date and updated <= cutoff_snap_date:
                streak = sum(1 for s in ordered if str(s.get("snapshot_date") or "")[:10] >= updated)
                if streak >= threshold:
                    rid = rec.get("id") if isinstance(rec, dict) else getattr(rec, "id", "")
                    title = (rec.get("title") if isinstance(rec, dict) else getattr(rec, "title", "")) or f"整改项#{rid}"
                    owner = (rec.get("owner") if isinstance(rec, dict) else getattr(rec, "owner", "")) or "项目经理"
                    stagnant.append({
                        "item_key": f"rect:{rid}",
                        "item_type": "整改停滞",
                        "title": title,
                        "stagnant_periods": streak,
                        "first_seen_date": created,
                        "owner": owner,
                        "badge_label": f"[连续 {streak} 期停滞]",
                    })

    stagnant.sort(key=lambda x: (-x["stagnant_periods"], x["item_key"]))
    return stagnant
