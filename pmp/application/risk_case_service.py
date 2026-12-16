"""经营问题（RiskCase）独立对象管理服务：自动归并项目预警、分派任务、独立复核闭环。"""

from __future__ import annotations

import json
from datetime import date
from typing import Any, Dict, List, Optional, TYPE_CHECKING

from pmp.application.analytics_query import AnalyticsQuery

if TYPE_CHECKING:
    from pmp.application.data_governance import DataGovernanceCoordinator
from pmp.domain.config import RISK_LIFECYCLE_STATUSES
from pmp.domain.risk_semantics import (
    TRACKING_STATUSES,
    build_risk_case_semantics,
    build_typed_forecast_summary,
    infer_tracking_status,
    normalize_objective_risk_status,
)
from pmp.domain.rules import RuleViolationError, _parse_date
from pmp.infra.database import Database, now_iso
from pmp.infra.repos.audit_repo import AuditRepo


VALID_CASE_STATUSES = ("待核实", "处理中", "待复核", "风险仍存在", "已办结")
VALID_TASK_STATUSES = ("待办理", "处理中", "已完成")
VALID_REVIEW_RESULTS = ("解除风险", "任务完成但风险仍存在", "更正误判", "授权接受", "退回重办")
ALERT_RANK = {"红": 0, "橙": 1, "黄": 2, "蓝": 3, "未评估": 4}
STATUS_RANK = {"待复核": 0, "风险仍存在": 1, "待核实": 2, "处理中": 3, "已办结": 4}


def _today_str() -> str:
    return date.today().isoformat()


def _priority_for(alert_level: str, is_inversion: bool = False) -> str:
    if alert_level == "红" or is_inversion:
        return "P1"
    if alert_level == "橙":
        return "P2"
    return "P3"


def _fmt_impact(amount: float, days: int, risk_type: str = "") -> str:
    if amount and amount > 0:
        if amount >= 10000:
            return f"¥{amount / 10000:.2f}万"
        return f"¥{amount:,.0f}"
    if days and days > 0:
        return f"延期 {days} 天"
    if risk_type:
        return risk_type
    return "—"


class RiskCaseService:
    """将分散的规则预警与流程倒挂沉淀为可跨期跟踪、分派、复核的经营问题对象。"""

    def __init__(
        self,
        db: Database,
        queries: AnalyticsQuery,
        governance: Optional["DataGovernanceCoordinator"] = None,
    ) -> None:
        self.db = db
        self.queries = queries
        self.governance = governance

    def _record_in_tx(
        self,
        conn: Any,
        *,
        project_id: Optional[int] = None,
        project_ids: Optional[List[int]] = None,
        reason: str = "",
    ) -> None:
        if self.governance is not None:
            self.governance.record_in_tx(conn, project_id=project_id, project_ids=project_ids, reason=reason)
        else:
            self.db.bump_data_revision(reason=reason, conn=conn, project_id=project_id, project_ids=project_ids)

    def _after_case_mutation(self, project_id: int, reason: str) -> None:
        if self.governance is not None:
            self.governance.after_commit(
                project_id=project_id,
                reason=reason,
                reconcile_cases=False,
                sync_graph=True,
            )

    def sync_cases(self, project_id: Optional[int] = None) -> None:
        """从确定性规则引擎幂等同步活跃经营问题（按 project_id + business_key 去重）。"""
        summaries = (
            [self.queries.get_project_detail(project_id)]
            if project_id is not None
            else self.queries.list_projects()
        )
        today = _today_str()
        ts = now_iso()
        changed_pids: List[int] = []

        with self.db.transaction() as conn:
            for item in summaries:
                proj = item.get("project") or {}
                pid = int(proj["id"])
                as_of = proj.get("data_as_of") or today
                findings = item.get("findings") or []
                inversions = [
                    inv
                    for inv in (item.get("process_lifecycle") or {}).get("inversions", [])
                    if inv.get("risk_kind") == "倒挂"
                ]

                candidates: List[Dict[str, Any]] = []
                for f in findings:
                    fkey = str(f.get("finding_key") or "").strip()
                    if not fkey or fkey.startswith(("evidence:", "gap:")):
                        continue
                    if f.get("risk_nature") == "口径归因提示":
                        continue
                    amt = float(f.get("impact_amount") or 0)
                    days = int(f.get("impact_metric_value") or 0) if f.get("risk_type") == "进度风险" else 0
                    verify_actions = f.get("verify_actions") or []
                    missing_ev = "；".join(verify_actions[:2]) if verify_actions else "待核实对应合同条款、业务流水或签认凭据"
                    candidates.append(
                        {
                            "business_key": f"finding:{fkey}",
                            "rule_family": fkey.split(":")[0] if ":" in fkey else "operating",
                            "object_type": "finding",
                            "object_id": fkey,
                            "category": f.get("risk_type") or "经营风险",
                            "alert_level": f.get("alert_level") or "橙",
                            "priority": _priority_for(f.get("alert_level") or "橙"),
                            "title": f.get("title") or "经营预警事项",
                            "confirmed_fact": " ".join(x for x in [f.get("fact"), f.get("impact")] if x),
                            "missing_evidence": missing_ev,
                            "possible_causes": f.get("calculation_basis") or f.get("impact") or "",
                            "policy_clause": f.get("policy_clause") or "",
                            "stage_key": f.get("stage_key") or "",
                            "stage_name": f.get("stage_name") or "",
                            "impact_amount": amt,
                            "impact_days": days,
                            "impact_label": _fmt_impact(amt, days, f.get("risk_type") or ""),
                        }
                    )

                finding_keys = {str(f.get("finding_key") or "").strip() for f in findings if f.get("finding_key")}
                for idx, inv in enumerate(inversions):
                    inv_key = str(inv.get("inversion_key") or "").strip()
                    if inv_key and inv_key in finding_keys:
                        continue
                    skey = str(inv.get("stage_key") or idx)
                    amt = float(inv.get("impact_amount") or 0)
                    candidates.append(
                        {
                            "business_key": f"inversion:{skey}",
                            "rule_family": "process_inversion",
                            "object_type": "activity",
                            "object_id": skey,
                            "category": "流程倒挂",
                            "alert_level": "红",
                            "priority": "P1",
                            "title": inv.get("title") or "流程顺序倒挂",
                            "confirmed_fact": inv.get("fact") or inv.get("detail") or inv.get("reason") or "未完成前置必要流程即触发后续动作。",
                            "missing_evidence": "待核实前置审批、立项或验收签认凭据是否补齐",
                            "possible_causes": inv.get("reason") or "业务执行先于制度前置审批节点",
                            "policy_clause": inv.get("policy_clause") or "销售项目管理办法 · 流程前置控制",
                            "stage_key": skey,
                            "stage_name": inv.get("stage_name") or "",
                            "impact_amount": amt,
                            "impact_days": 0,
                            "impact_label": _fmt_impact(amt, 0, "流程倒挂"),
                        }
                    )

                for c in candidates:
                    existing = conn.execute(
                        "SELECT * FROM risk_cases WHERE project_id = ? AND business_key = ?",
                        (pid, c["business_key"]),
                    ).fetchone()
                    if existing:
                        ex_dict = dict(existing)
                        is_recurrence = (
                            ex_dict.get("case_status") == "已办结"
                            and ex_dict.get("risk_status") in ("经营风险已解除", "风险已解除")
                        )
                        if is_recurrence:
                            next_rec_count = int(ex_dict.get("recurrence_count") or 0) + 1
                            next_reopen = int(ex_dict.get("reopen_count") or 0) + 1
                            conn.execute(
                                """
                                UPDATE risk_cases
                                SET alert_level = ?, priority = ?, title = ?, confirmed_fact = ?,
                                    missing_evidence = ?, possible_causes = ?, policy_clause = ?,
                                    stage_key = ?, stage_name = ?, impact_amount = ?, impact_days = ?,
                                    impact_label = ?, case_status = '待核实', task_status = '待办理',
                                    risk_status = '经营风险仍存在', residual_impact_amount = ?,
                                    residual_impact_days = ?, residual_summary = ?,
                                    recurrence_count = ?, reopen_count = ?,
                                    last_seen_date = ?, updated_at = ?
                                WHERE id = ?
                                """,
                                (
                                    c["alert_level"],
                                    c["priority"],
                                    c["title"],
                                    c["confirmed_fact"],
                                    c["missing_evidence"],
                                    c["possible_causes"],
                                    c["policy_clause"],
                                    c["stage_key"],
                                    c["stage_name"],
                                    c["impact_amount"],
                                    c["impact_days"],
                                    c["impact_label"],
                                    c["impact_amount"],
                                    c["impact_days"],
                                    f"已办结风险再次复发（第 {next_rec_count} 次）：{c['confirmed_fact']}",
                                    next_rec_count,
                                    next_reopen,
                                    as_of,
                                    ts,
                                    existing["id"],
                                ),
                            )
                            conn.execute(
                                """
                                INSERT INTO case_reviews (case_id, action, reviewer, before_status, after_status, metric_snapshot_json, evidence_ref, comment, created_at)
                                VALUES (?, '风险复发', '规则引擎', ?, '待核实', ?, '', ?, ?)
                                """,
                                (
                                    int(existing["id"]),
                                    ex_dict.get("case_status") or "已办结",
                                    json.dumps({"impact_amount": c["impact_amount"], "impact_days": c["impact_days"]}, ensure_ascii=False),
                                    f"历史已解除风险再次触发（复发第 {next_rec_count} 次）：{c['confirmed_fact']}",
                                    ts,
                                ),
                            )
                            AuditRepo.write(
                                conn,
                                pid,
                                "RiskCase",
                                int(existing["id"]),
                                "REOPEN_RECURRENCE",
                                "规则引擎",
                                f"风险复发重开（第 {next_rec_count} 次）",
                                {"case_status": ex_dict.get("case_status"), "risk_status": ex_dict.get("risk_status")},
                                {"case_status": "待核实", "risk_status": "经营风险仍存在", "recurrence_count": next_rec_count},
                            )
                            changed_pids.append(pid)
                        else:
                            conn.execute(
                                """
                                UPDATE risk_cases
                                SET alert_level = ?, priority = ?, title = ?, confirmed_fact = ?,
                                    missing_evidence = ?, possible_causes = ?, policy_clause = ?,
                                    stage_key = ?, stage_name = ?, impact_amount = ?, impact_days = ?,
                                    impact_label = ?, risk_status = CASE WHEN case_status != '已办结' THEN '经营风险仍存在' ELSE risk_status END,
                                    residual_impact_amount = CASE WHEN case_status != '已办结' THEN ? ELSE residual_impact_amount END,
                                    residual_impact_days = CASE WHEN case_status != '已办结' THEN ? ELSE residual_impact_days END,
                                    last_seen_date = ?, updated_at = ?
                                WHERE id = ?
                                """,
                                (
                                    c["alert_level"],
                                    c["priority"],
                                    c["title"],
                                    c["confirmed_fact"],
                                    c["missing_evidence"],
                                    c["possible_causes"],
                                    c["policy_clause"],
                                    c["stage_key"],
                                    c["stage_name"],
                                    c["impact_amount"],
                                    c["impact_days"],
                                    c["impact_label"],
                                    c["impact_amount"],
                                    c["impact_days"],
                                    as_of,
                                    ts,
                                    existing["id"],
                                ),
                            )
                    else:
                        cur = conn.execute(
                            """
                            INSERT INTO risk_cases (
                                case_no, project_id, business_key, rule_family, object_type, object_id,
                                category, alert_level, priority, title, confirmed_fact, missing_evidence,
                                possible_causes, policy_clause, stage_key, stage_name,
                                impact_amount, impact_days, impact_label,
                                case_status, task_status, risk_status, residual_impact_amount, residual_impact_days,
                                owner, co_owner, due_date,
                                deliverable, action_plan, evidence_note, review_conclusion,
                                first_seen_date, last_seen_date, reopen_count, recurrence_count, created_at, updated_at
                            ) VALUES (
                                '', ?, ?, ?, ?, ?,
                                ?, ?, ?, ?, ?, ?,
                                ?, ?, ?, ?,
                                ?, ?, ?,
                                '待核实', '待办理', '经营风险仍存在', ?, ?,
                                '', '', '',
                                '', '', '', '',
                                ?, ?, 0, 0, ?, ?
                            )
                            """,
                            (
                                pid,
                                c["business_key"],
                                c["rule_family"],
                                c["object_type"],
                                c["object_id"],
                                c["category"],
                                c["alert_level"],
                                c["priority"],
                                c["title"],
                                c["confirmed_fact"],
                                c["missing_evidence"],
                                c["possible_causes"],
                                c["policy_clause"],
                                c["stage_key"],
                                c["stage_name"],
                                c["impact_amount"],
                                c["impact_days"],
                                c["impact_label"],
                                c["impact_amount"],
                                c["impact_days"],
                                as_of,
                                as_of,
                                ts,
                                ts,
                            ),
                        )
                        new_id = int(cur.lastrowid)
                        case_no = f"RC-{as_of[:4] or '2026'}-{new_id:04d}"
                        conn.execute("UPDATE risk_cases SET case_no = ? WHERE id = ?", (case_no, new_id))
                        changed_pids.append(pid)
            if changed_pids:
                self._record_in_tx(conn, project_ids=sorted(set(changed_pids)), reason="同步实时风险诊断工单")

                # 若源数据修正后原有预警不再触发，同步更新未办结风险单的残余事实状态，避免残留虚假在途金额
                active_keys = [c["business_key"] for c in candidates]
                if active_keys:
                    ph = ",".join("?" for _ in active_keys)
                    conn.execute(
                        f"""
                        UPDATE risk_cases
                        SET risk_status = '经营风险已解除',
                            residual_impact_amount = 0.0,
                            residual_impact_days = 0,
                            residual_summary = '最新经营台账复核显示该预警触发条件已消除，可在复核后办结。',
                            updated_at = ?
                        WHERE project_id = ?
                          AND case_status != '已办结'
                          AND (business_key LIKE 'finding:%' OR business_key LIKE 'inversion:%')
                          AND business_key NOT IN ({ph})
                        """,
                        (ts, pid, *active_keys),
                    )
                else:
                    conn.execute(
                        """
                        UPDATE risk_cases
                        SET risk_status = '经营风险已解除',
                            residual_impact_amount = 0.0,
                            residual_impact_days = 0,
                            residual_summary = '最新经营台账复核显示该预警触发条件已消除，可在复核后办结。',
                            updated_at = ?
                        WHERE project_id = ?
                          AND case_status != '已办结'
                          AND (business_key LIKE 'finding:%' OR business_key LIKE 'inversion:%')
                        """,
                        (ts, pid),
                    )

    @staticmethod
    def _row_to_dict(row: Any, today: str) -> Dict[str, Any]:
        d = dict(row)
        due = str(d.get("due_date") or "").strip()
        is_overdue = bool(due and due < today and d.get("case_status") != "已办结")
        d["is_overdue"] = is_overdue
        rc = d.get("review_conclusion") or ""
        if not d.get("risk_status"):
            if d.get("case_status") == "已办结":
                d["risk_status"] = (
                    "经授权接受" if rc == "授权接受"
                    else "风险已解除"
                )
            else:
                d["risk_status"] = "风险持续"
        d["objective_risk_status"] = normalize_objective_risk_status(
            d.get("risk_status"),
            review_conclusion=rc,
        )
        d["tracking_status"] = infer_tracking_status(d)
        d["semantics"] = build_risk_case_semantics(d)
        return d

    @staticmethod
    def _verify_case_risk_fact(case_row: Dict[str, Any], detail: Dict[str, Any]) -> Dict[str, Any]:
        """按风险类型重新核对最新业务事实，绝不因其他无关风险阻止当前问题正常解除。"""
        bkey = str(case_row.get("business_key") or "")
        obj_id = str(case_row.get("object_id") or "")
        category = str(case_row.get("category") or "")
        m = detail.get("metrics") or {}
        findings = detail.get("findings") or []
        matching_finding = next((f for f in findings if f.get("finding_key") == obj_id), None)

        if obj_id.startswith("receivable:") or category == "回款风险":
            rec = m.get("receivable") or {}
            due_unpaid = float(rec.get("due_unpaid_amount", rec.get("total_overdue_amount", 0.0)) or 0.0)
            overdue_ge_1m = float(rec.get("total_overdue_amount", 0.0) or 0.0)
            unreconciled = float(rec.get("unreconciled_received_amount", 0.0) or 0.0)
            max_days = int(rec.get("max_overdue_days", 0) or 0)
            overdue_nodes = [
                n for n in (rec.get("items") or [])
                if float(n.get("unpaid_amount") or 0.0) > 0.01 and int(n.get("overdue_days") or 0) > 0
            ]
            if obj_id == "receivable:reconciliation_gap":
                still_exists = unreconciled > 0.01
                residual_amt = unreconciled
                summary = (
                    f"财务系统尚有 ¥{unreconciled / 10000:.2f}万 业务已到账待核销挂账，未完成财务核销。"
                    if still_exists else "所有业务已到账回款均已完成财务核销。"
                )
            else:
                still_exists = due_unpaid > 0.01 or overdue_ge_1m > 0.01
                residual_amt = max(due_unpaid, overdue_ge_1m)
                summary = (
                    f"最新台账仍存在到期未收金额 ¥{residual_amt / 10000:.2f}万（最长逾期 {max_days} 天，涉及 {len(overdue_nodes)} 个节点），实际资金未到账，不可认定风险已解除。"
                    if still_exists else "对应合同回款节点已足额到账，原回款逾期风险事实已消除。"
                )
            return {
                "risk_domain": "回款风险",
                "still_exists": still_exists,
                "can_clear_risk": not still_exists,
                "residual_amount": round(residual_amt, 2),
                "residual_days": max_days if still_exists else 0,
                "summary": summary,
                "checked_items": [
                    f"合同应收总额：¥{float(rec.get('contract_receivable_total', m.get('contract_amount', 0)) or 0)/10000:.2f}万",
                    f"累计实收：¥{float(m.get('received_amount', 0) or 0)/10000:.2f}万",
                    f"到期未收：¥{due_unpaid/10000:.2f}万（其中满1个月逾期 ¥{overdue_ge_1m/10000:.2f}万）",
                    f"待核销金额：¥{unreconciled/10000:.2f}万",
                ],
            }

        if obj_id.startswith("cost:") or category == "成本风险":
            period_plan = m.get("period_plan") or {}
            baseline_note = ""
            if m.get("baseline_adjusted"):
                baseline_note = (
                    f"（注：当前目标成本较原始基线已调增 ¥{float(m.get('baseline_cost_adjustment') or 0)/10000:.2f}万，"
                    f"相对原始基线偏差 {m.get('vs_original_cost_overrun_pct') or 0:+.1f}%，历史超支事实已保留）"
                )
            if obj_id == "cost:period_plan_overrun":
                p_lvl = period_plan.get("alert_level", "未评估")
                still_exists = p_lvl in ("橙", "红") or (matching_finding is not None)
                cum_plan = float(period_plan.get("cum_planned_cost_to_date") or 0.0)
                residual_amt = round(max(0.0, float(m.get("actual_cost") or 0.0) - cum_plan), 2) if cum_plan > 0 else 0.0
                summary = (
                    f"同期计划成本仍存在超支（偏差 {period_plan.get('period_plan_variance_pct') or 0:+.1f}%，超支 ¥{residual_amt/10000:.2f}万）{baseline_note}。"
                    if still_exists else f"同期计划成本偏差已回到受控区间{baseline_note}。"
                )
            elif obj_id == "cost:eac_forecast":
                still_exists = m.get("eac_forecast_alert_level") in ("黄", "橙", "红")
                residual_amt = round(max(0.0, float(m.get("eac_variance") or 0.0)), 2)
                summary = (
                    f"预计完工成本(EAC)仍超当前批准目标基线 ¥{residual_amt/10000:.2f}万{baseline_note}。"
                    if still_exists else f"预计完工成本(EAC)已受控{baseline_note}。"
                )
            elif obj_id == "cost:margin_risk":
                still_exists = bool(m.get("margin_alert"))
                residual_amt = round(max(0.0, float(m.get("target_gross_profit") or 0.0) - float(m.get("estimated_gross_profit") or 0.0)), 2)
                summary = (
                    f"项目预计毛利率（{m.get('estimated_margin_rate')}%）仍低于控制线（{m.get('target_margin_rate')}%）{baseline_note}。"
                    if still_exists else f"项目毛利率已恢复至控制线以上{baseline_note}。"
                )
            elif obj_id == "cost:etc_understatement":
                still_exists = matching_finding is not None
                residual_amt = round(float((matching_finding or {}).get("impact_amount") or 0.0), 2)
                summary = (
                    str(matching_finding.get("fact") or f"申报剩余成本(ETC)仍疑似低估 ¥{residual_amt/10000:.2f}万，需核实剩余人工、外协与验收整改成本并修正 ETC。")
                    if still_exists else "申报剩余成本(ETC)已与当前进度及趋势完工成本对齐，ETC 低估风险事实已消除。"
                )
            else:
                cost_var = round(max(0.0, float(m.get("cost_variance") or 0.0)), 2)
                if matching_finding is not None and cost_var <= 0.01:
                    still_exists = True
                    residual_amt = round(float(matching_finding.get("impact_amount") or 0.0), 2)
                    summary = str(matching_finding.get("fact") or f"对应成本风险（{matching_finding.get('title')}）在最新台账中仍存在。")
                else:
                    still_exists = m.get("actual_cost_alert_level") in ("黄", "橙", "红") or (matching_finding is not None)
                    residual_amt = cost_var
                    summary = (
                        f"累计实际成本仍超当前目标成本 ¥{residual_amt/10000:.2f}万{baseline_note}。"
                        if still_exists else f"累计实际成本未超当前批准目标成本{baseline_note}。"
                    )
            checked_items = [
                f"原始目标成本：¥{float(m.get('original_target_cost') or 0)/10000:.2f}万",
                f"当前批准目标成本：¥{float(m.get('target_cost') or 0)/10000:.2f}万",
                f"累计实际成本：¥{float(m.get('actual_cost') or 0)/10000:.2f}万",
                f"预计完工成本(EAC)：{('¥' + str(round(float(m.get('eac_cost') or 0)/10000, 2)) + '万') if m.get('eac_reliable') else '待补充ETC'}",
            ]
            if obj_id == "cost:etc_understatement":
                checked_items.append(f"当前申报剩余成本(ETC)：¥{float(m.get('etc_cost') or 0)/10000:.2f}万")
            return {
                "risk_domain": "成本风险",
                "still_exists": still_exists,
                "can_clear_risk": not still_exists,
                "residual_amount": residual_amt if still_exists else 0.0,
                "residual_days": 0,
                "summary": summary,
                "checked_items": checked_items,
            }

        if obj_id.startswith("schedule:") or category == "进度风险":
            sch = m.get("schedule") or {}
            delayed_ms = [ms for ms in (sch.get("milestones") or []) if ms.get("is_delayed")]
            unverified_ms = [ms for ms in (sch.get("milestones") or []) if ms.get("completion_evidence_missing")]
            if obj_id == "schedule:missing_completion_evidence":
                still_exists = len(unverified_ms) > 0
                max_days = int(sch.get("max_milestone_delay_days") or 0)
                summary = (
                    f"尚有 {len(unverified_ms)} 个已标记完成里程碑缺少实际完成日期或确认凭据。"
                    if still_exists else "所有已完成里程碑均已补齐实际完成日期与凭据。"
                )
            else:
                still_exists = sch.get("alert_level") in ("黄", "橙", "红") or len(delayed_ms) > 0
                max_days = max(int(sch.get("max_milestone_delay_days") or 0), max(0, int(sch.get("delay_days") or 0)))
                summary = (
                    f"进度仍存在滞后（{len(delayed_ms)} 个延期里程碑，最长延期 {max_days} 天）。"
                    if still_exists else "进度与关键里程碑已恢复按期推进。"
                )
            return {
                "risk_domain": "进度风险",
                "still_exists": still_exists,
                "can_clear_risk": not still_exists,
                "residual_amount": 0.0,
                "residual_days": max_days if still_exists else 0,
                "summary": summary,
                "checked_items": [
                    f"计划工期 / 已耗工期：{sch.get('planned_duration_days', 0)}天 / {sch.get('actual_elapsed_days', 0)}天",
                    f"延期关键里程碑数：{len(delayed_ms)} 个",
                    f"缺完成日期/凭据里程碑数：{len(unverified_ms)} 个",
                ],
            }

        if bkey.startswith("inversion:") or category in ("流程倒挂", "流程合规"):
            invs = [
                inv for inv in ((detail.get("process_lifecycle") or {}).get("inversions") or [])
                if str(inv.get("stage_key") or "") == obj_id or str(inv.get("inversion_key") or "") == obj_id
            ]
            still_exists = len(invs) > 0 or (matching_finding is not None)
            residual_amt = float(invs[0].get("impact_amount") or 0.0) if invs else float(case_row.get("impact_amount") or 0.0)
            summary = (
                f"流程活动 {obj_id} 的前置审批/凭据/时间顺序异常仍存在（{invs[0].get('title') if invs else case_row.get('title')}）。"
                if still_exists else "对应流程前置审批与凭据已补齐核验。"
            )
            return {
                "risk_domain": "流程风险",
                "still_exists": still_exists,
                "can_clear_risk": not still_exists,
                "residual_amount": round(residual_amt, 2) if still_exists else 0.0,
                "residual_days": 0,
                "summary": summary,
                "checked_items": [f"核查流程活动：{obj_id or case_row.get('stage_key') or '流程前置'}"],
            }

        if obj_id.startswith("inventory:") or category == "存货与垫资风险":
            still_exists = matching_finding is not None
            actual_cost = float(m.get("actual_cost") or 0.0)
            recognized_rev = float(m.get("recognized_revenue") or 0.0)
            received_amt = float(m.get("received_amount") or 0.0)
            unconfirmed_cost = max(0.0, actual_cost - recognized_rev)
            residual_amt = round(float((matching_finding or {}).get("impact_amount") or unconfirmed_cost), 2)
            summary = (
                str(matching_finding.get("fact") or f"当前未确权存货仍达 ¥{residual_amt/10000:.2f}万，需推进阶段验收与收入确认。")
                if still_exists else "未确权存货已回落至受控范围，存货滞留风险事实已消除。"
            )
            return {
                "risk_domain": "存货与垫资风险",
                "still_exists": still_exists,
                "can_clear_risk": not still_exists,
                "residual_amount": residual_amt if still_exists else 0.0,
                "residual_days": 0,
                "summary": summary,
                "checked_items": [
                    f"累计实际成本：¥{actual_cost/10000:.2f}万",
                    f"累计确认收入：¥{recognized_rev/10000:.2f}万",
                    f"未确权存货：¥{unconfirmed_cost/10000:.2f}万",
                    f"累计实收：¥{received_amt/10000:.2f}万",
                ],
            }

        if bkey.startswith("finding:") and obj_id:
            still_exists = matching_finding is not None
            residual_amt = float(matching_finding.get("impact_amount") or 0.0) if matching_finding else 0.0
            checked_items = []
            if matching_finding:
                if matching_finding.get("stage_name"):
                    checked_items.append(f"关联环节：{matching_finding.get('stage_key') or ''} {matching_finding.get('stage_name')}".strip())
                if matching_finding.get("policy_clause"):
                    checked_items.append(f"制度依据：{matching_finding.get('policy_clause')}")
            if not checked_items and case_row.get("policy_clause"):
                checked_items.append(f"制度依据：{case_row.get('policy_clause')}")
            return {
                "risk_domain": category or "专项风险",
                "still_exists": still_exists,
                "can_clear_risk": not still_exists,
                "residual_amount": round(residual_amt, 2),
                "residual_days": 0,
                "summary": (
                    str(matching_finding.get("fact") or f"对应风险事项（{matching_finding.get('title')}）在最新数据中依然存在。")
                    if still_exists else "对应风险事项在最新业务数据中已低于触发条件。"
                ),
                "checked_items": checked_items,
            }

        return {
            "risk_domain": category or "人工登记事项",
            "still_exists": False,
            "can_clear_risk": True,
            "residual_amount": 0.0,
            "residual_days": 0,
            "summary": "人工专项督办单，请结合经办凭据与最新项目快照进行复核裁定。",
            "checked_items": ["人工建单复核项"],
        }

    def list_cases(
        self,
        project_id: Optional[int] = None,
        status: Optional[str] = None,
        category: Optional[str] = None,
        owner: Optional[str] = None,
        unassigned_only: bool = False,
        overdue_only: bool = False,
        as_of: Optional[date] = None,
        sync: bool = False,
    ) -> Dict[str, Any]:
        if sync and as_of is None:
            self.sync_cases(project_id=project_id)
        today = (as_of or date.today()).isoformat()
        sql = """
            SELECT rc.*, p.name AS project_name, p.project_code, p.customer_name,
                   p.project_manager, p.branch, p.status AS project_status, p.data_as_of
            FROM risk_cases rc
            JOIN projects p ON p.id = rc.project_id
            WHERE 1=1
        """
        params: List[Any] = []
        if project_id is not None:
            sql += " AND rc.project_id = ?"
            params.append(int(project_id))

        with self.db.read_session() as conn:
            rows = conn.execute(sql, params).fetchall()
            reviews_by_case: Dict[int, List[Dict[str, Any]]] = {}
            if as_of is not None:
                rev_rows = conn.execute("SELECT * FROM case_reviews ORDER BY id ASC").fetchall()
                for rv in rev_rows:
                    reviews_by_case.setdefault(int(rv["case_id"]), []).append(dict(rv))

        all_items: List[Dict[str, Any]] = []
        for r in rows:
            item = self._row_to_dict(r, today)
            if as_of is not None:
                first_seen = str(item.get("first_seen_date") or item.get("created_at") or "")[:10]
                if first_seen and first_seen > today:
                    continue
                hist_reviews = [
                    rv for rv in reviews_by_case.get(int(item["id"]), [])
                    if str(rv.get("created_at") or "")[:10] <= today
                ]
                if hist_reviews:
                    last_rv = hist_reviews[-1]
                    item["case_status"] = last_rv["after_status"] or item["case_status"]
                elif any(str(rv.get("created_at") or "")[:10] > today for rv in reviews_by_case.get(int(item["id"]), [])):
                    item["case_status"] = "待核实"
                    item["task_status"] = "待办理"
                    item["risk_status"] = "经营风险仍存在"
                    item["review_conclusion"] = ""
            all_items.append(item)
        counts = {s: 0 for s in VALID_CASE_STATUSES}
        counts["total"] = len(all_items)
        counts["active"] = 0
        counts["overdue"] = 0
        counts["unassigned"] = 0
        counts["risk_persists"] = 0
        for it in all_items:
            st = it["case_status"]
            if st in counts:
                counts[st] += 1
            if st != "已办结":
                counts["active"] += 1
                if not it["owner"]:
                    counts["unassigned"] += 1
                if it["is_overdue"]:
                    counts["overdue"] += 1
            if it.get("risk_status") == "经营风险仍存在":
                counts["risk_persists"] += 1

        filtered = []
        for it in all_items:
            if status and status in VALID_CASE_STATUSES and it["case_status"] != status:
                continue
            if category and it["category"] != category:
                continue
            if owner and owner.strip() and owner.strip() not in (it["owner"] or "") and owner.strip() not in (it["project_manager"] or ""):
                continue
            if unassigned_only and (it["owner"] or it["case_status"] == "已办结"):
                continue
            if overdue_only and not it["is_overdue"]:
                continue
            filtered.append(it)

        filtered.sort(
            key=lambda x: (
                0 if x["is_overdue"] else 1,
                STATUS_RANK.get(x["case_status"], 9),
                ALERT_RANK.get(x["alert_level"], 9),
                -float(x.get("impact_amount") or 0),
                -int(x.get("impact_days") or 0),
                x["id"],
            )
        )
        return {"counts": counts, "items": filtered}

    def get_case(self, case_id: int) -> Dict[str, Any]:
        today = _today_str()
        with self.db.read_session() as conn:
            row = conn.execute(
                """
                SELECT rc.*, p.name AS project_name, p.project_code, p.customer_name,
                       p.project_manager, p.branch, p.status AS project_status, p.data_as_of
                FROM risk_cases rc
                JOIN projects p ON p.id = rc.project_id
                WHERE rc.id = ?
                """,
                (int(case_id),),
            ).fetchone()
            if not row:
                raise KeyError(f"经营问题 ID {case_id} 不存在")
            case = self._row_to_dict(row, today)
            reviews = [
                dict(r)
                for r in conn.execute(
                    "SELECT * FROM case_reviews WHERE case_id = ? ORDER BY id DESC",
                    (int(case_id),),
                ).fetchall()
            ]

        detail = self.queries.get_project_detail(int(case["project_id"]))
        metrics = (detail or {}).get("metrics") or {}
        verification = self._verify_case_risk_fact(case, detail)
        case["semantics"] = build_risk_case_semantics(case, detail=detail, verification=verification)
        case["objective_risk_status"] = case["semantics"]["risk_status"]
        typed_forecast = build_typed_forecast_summary(
            case,
            detail=detail,
            forecast=(detail or {}).get("trend_forecast"),
        )
        return {
            "case": case,
            "reviews": reviews,
            "verification": verification,
            "semantics": case["semantics"],
            "typed_forecast": typed_forecast,
            "project_snapshot": {
                "contract_amount": metrics.get("contract_amount", 0),
                "target_cost": metrics.get("target_cost", 0),
                "actual_cost": metrics.get("actual_cost", 0),
                "eac_cost": metrics.get("eac_cost", 0),
                "estimated_margin_rate": metrics.get("estimated_margin_rate"),
                "target_margin_rate": metrics.get("target_margin_rate"),
                "overdue_amount": (metrics.get("receivable") or {}).get("total_overdue_amount", 0),
                "due_unpaid_amount": (metrics.get("receivable") or {}).get("due_unpaid_amount", 0),
                "net_cash_flow": metrics.get("net_cash_flow", 0),
                "payment_nodes": (metrics.get("receivable") or {}).get("items") or [],
            },
        }

    def create_manual_case(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        pid = int(payload["project_id"])
        title = str(payload.get("title") or "").strip()
        if not title:
            raise ValueError("问题标题不能为空")
        operator = str(payload.get("operator") or "系统用户").strip()
        ts = now_iso()
        today = _today_str()
        biz_key = f"manual:{ts}:{title[:24]}"
        owner = str(payload.get("owner") or "").strip()
        due_date = str(payload.get("due_date") or "").strip()
        case_status = "处理中" if owner else "待核实"
        task_status = "处理中" if owner else "待办理"
        alert_level = str(payload.get("alert_level") or "橙")
        amt = float(payload.get("impact_amount") or 0)

        with self.db.transaction() as conn:
            cur = conn.execute(
                """
                INSERT INTO risk_cases (
                    case_no, project_id, business_key, rule_family, object_type, object_id,
                    category, alert_level, priority, title, confirmed_fact, missing_evidence,
                    possible_causes, policy_clause, stage_key, stage_name,
                    impact_amount, impact_days, impact_label,
                    case_status, task_status, risk_status, residual_impact_amount, owner, co_owner, due_date,
                    deliverable, action_plan, evidence_note, review_conclusion,
                    first_seen_date, last_seen_date, reopen_count, recurrence_count, created_at, updated_at
                ) VALUES (
                    '', ?, ?, 'manual', 'project', ?,
                    ?, ?, ?, ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, 0, ?,
                    ?, ?, '经营风险仍存在', ?, ?, ?, ?,
                    ?, ?, '', '',
                    ?, ?, 0, 0, ?, ?
                )
                """,
                (
                    pid,
                    biz_key,
                    str(pid),
                    str(payload.get("category") or "经营风险"),
                    alert_level,
                    _priority_for(alert_level),
                    title,
                    str(payload.get("confirmed_fact") or title),
                    str(payload.get("missing_evidence") or "待补充核查依据"),
                    str(payload.get("possible_causes") or ""),
                    str(payload.get("policy_clause") or "人工登记专项督办"),
                    str(payload.get("stage_key") or ""),
                    str(payload.get("stage_name") or ""),
                    amt,
                    _fmt_impact(amt, 0, str(payload.get("category") or "经营风险")),
                    case_status,
                    task_status,
                    amt,
                    owner,
                    str(payload.get("co_owner") or "").strip(),
                    due_date,
                    str(payload.get("deliverable") or "").strip(),
                    str(payload.get("action_plan") or "").strip(),
                    today,
                    today,
                    ts,
                    ts,
                ),
            )
            new_id = int(cur.lastrowid)
            case_no = f"RC-{today[:4]}-{new_id:04d}"
            conn.execute("UPDATE risk_cases SET case_no = ? WHERE id = ?", (case_no, new_id))
            conn.execute(
                """
                INSERT INTO case_reviews (case_id, action, reviewer, before_status, after_status, metric_snapshot_json, evidence_ref, comment, created_at)
                VALUES (?, '人工建单', ?, '', ?, '{}', '', ?, ?)
                """,
                (new_id, operator, case_status, str(payload.get("action_plan") or title), ts),
            )
            AuditRepo.write(conn, pid, "RiskCase", new_id, "CREATE_RISK_CASE", operator, title, {}, {"case_no": case_no, "case_status": case_status})
            self._record_in_tx(conn, project_id=pid, reason="人工新建风险工单")
        self._after_case_mutation(pid, "人工新建风险工单")
        return self.get_case(new_id)

    def assign_case(self, case_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
        owner = str(payload.get("owner") or "").strip()
        if not owner:
            raise ValueError("必须指定实名主责人")
        due_date = str(payload.get("due_date") or "").strip()
        if not due_date:
            raise ValueError("必须指定办理期限")
        operator = str(payload.get("operator") or "系统用户").strip()
        co_owner = str(payload.get("co_owner") or "").strip()
        deliverable = str(payload.get("deliverable") or "").strip()
        action_plan = str(payload.get("action_plan") or "").strip()
        ts = now_iso()

        with self.db.transaction() as conn:
            row = conn.execute("SELECT * FROM risk_cases WHERE id = ?", (int(case_id),)).fetchone()
            if not row:
                raise KeyError(f"经营问题 ID {case_id} 不存在")
            before_status = row["case_status"]
            # 严禁人工分派覆盖客观 risk_status，仅更新轻量跟进状态 tracking_status
            conn.execute(
                """
                UPDATE risk_cases
                SET owner = ?, co_owner = ?, due_date = ?, deliverable = ?, action_plan = ?,
                    case_status = '处理中', task_status = '处理中', tracking_status = '跟进中', updated_at = ?
                WHERE id = ?
                """,
                (owner, co_owner, due_date, deliverable, action_plan, ts, int(case_id)),
            )
            conn.execute(
                """
                INSERT INTO case_reviews (case_id, action, reviewer, before_status, after_status, metric_snapshot_json, evidence_ref, comment, created_at)
                VALUES (?, '分派核查', ?, ?, '处理中', '{}', ?, ?, ?)
                """,
                (
                    int(case_id),
                    operator,
                    before_status,
                    deliverable,
                    f"分派主责人：{owner}（期限 {due_date}）{('；措施：' + action_plan) if action_plan else ''}",
                    ts,
                ),
            )
            AuditRepo.write(
                conn,
                int(row["project_id"]),
                "RiskCase",
                int(case_id),
                "ASSIGN_RISK_CASE",
                operator,
                f"分派给 {owner}",
                {"case_status": before_status, "owner": row["owner"]},
                {"case_status": "处理中", "owner": owner, "due_date": due_date},
            )
            pid = int(row["project_id"])
            self._record_in_tx(conn, project_id=pid, reason="分派风险工单")
        self._after_case_mutation(pid, "分派风险工单")
        return self.get_case(case_id)

    def add_note(self, case_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
        """轻量记录跟进备忘并可选更新责任人/目标日期，不强迫走 OA 审批流。"""
        note = str(payload.get("note") or "").strip()
        owner = str(payload.get("owner") or "").strip()
        co_owner = str(payload.get("co_owner") or "").strip()
        due_date = str(payload.get("due_date") or "").strip()
        action_plan = str(payload.get("action_plan") or "").strip()
        req_tracking = str(payload.get("tracking_status") or "").strip()
        operator = str(payload.get("operator") or "系统用户").strip()
        if req_tracking and req_tracking not in TRACKING_STATUSES:
            raise ValueError(f"跟进状态无效，须为：{' / '.join(TRACKING_STATUSES)}")
        if not note and not owner and not due_date and not action_plan and not req_tracking:
            raise ValueError("请填写跟进备忘或更新跟进状态/责任人/目标日期")
        ts = now_iso()

        with self.db.transaction() as conn:
            row = conn.execute("SELECT * FROM risk_cases WHERE id = ?", (int(case_id),)).fetchone()
            if not row:
                raise KeyError(f"经营问题 ID {case_id} 不存在")
            before_status = row["case_status"]
            next_owner = owner or (row["owner"] or "")
            next_co_owner = co_owner if "co_owner" in payload else (row["co_owner"] or "")
            next_due = due_date if "due_date" in payload else (row["due_date"] or "")
            next_plan = action_plan if action_plan else (row["action_plan"] or "")
            next_evidence = note if note else (row["evidence_note"] or "")
            if req_tracking:
                next_tracking = req_tracking
            elif action_plan or note:
                next_tracking = "已记录措施"
            elif next_owner:
                next_tracking = "跟进中"
            else:
                next_tracking = infer_tracking_status(dict(row))
            if before_status == "待核实" and (next_owner or note or req_tracking in ("跟进中", "已记录措施")):
                after_status = "处理中"
                next_task_status = "处理中"
            else:
                after_status = before_status
                next_task_status = row["task_status"] or "处理中"
            # 严格保持客观 risk_status 不受人工跟进动作影响
            conn.execute(
                """
                UPDATE risk_cases
                SET owner = ?, co_owner = ?, due_date = ?, action_plan = ?, evidence_note = ?,
                    case_status = ?, task_status = ?, tracking_status = ?, updated_at = ?
                WHERE id = ?
                """,
                (next_owner, next_co_owner, next_due, next_plan, next_evidence, after_status, next_task_status, next_tracking, ts, int(case_id)),
            )
            parts = []
            if note:
                parts.append(note)
            if owner and owner != (row["owner"] or ""):
                parts.append(f"责任人更新为 {owner}")
            if due_date and due_date != (row["due_date"] or ""):
                parts.append(f"目标日期更新为 {due_date}")
            comment_text = "；".join(parts) or "更新跟进信息"
            conn.execute(
                """
                INSERT INTO case_reviews (case_id, action, reviewer, before_status, after_status, metric_snapshot_json, evidence_ref, comment, created_at)
                VALUES (?, '跟进备忘', ?, ?, ?, '{}', '', ?, ?)
                """,
                (int(case_id), operator, before_status, after_status, comment_text, ts),
            )
            AuditRepo.write(
                conn,
                int(row["project_id"]),
                "RiskCase",
                int(case_id),
                "ADD_CASE_NOTE",
                operator,
                comment_text,
                {"case_status": before_status, "owner": row["owner"], "due_date": row["due_date"]},
                {"case_status": after_status, "owner": next_owner, "due_date": next_due},
            )
            pid = int(row["project_id"])
            self._record_in_tx(conn, project_id=pid, reason="更新工单跟进备忘")
        self._after_case_mutation(pid, "更新工单跟进备忘")
        return self.get_case(case_id)

    def submit_review(self, case_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
        """任务完成仅将问题推进至「待复核」，严禁直接销项为「已办结」。"""
        evidence_note = str(payload.get("evidence_note") or "").strip()
        if not evidence_note:
            raise ValueError("提交复核前必须填写整改结果与凭据说明")
        operator = str(payload.get("operator") or "系统用户").strip()
        ts = now_iso()

        with self.db.transaction() as conn:
            row = conn.execute("SELECT * FROM risk_cases WHERE id = ?", (int(case_id),)).fetchone()
            if not row:
                raise KeyError(f"经营问题 ID {case_id} 不存在")
            if row["case_status"] == "已办结":
                raise ValueError("该问题已办结，无需重复提交复核")
            before_status = row["case_status"]
            # 提交复核仅更新人工跟进状态，不改写客观 risk_status
            conn.execute(
                """
                UPDATE risk_cases
                SET task_status = '已完成', case_status = '待复核', tracking_status = '已记录措施', evidence_note = ?, updated_at = ?
                WHERE id = ?
                """,
                (evidence_note, ts, int(case_id)),
            )
            conn.execute(
                """
                INSERT INTO case_reviews (case_id, action, reviewer, before_status, after_status, metric_snapshot_json, evidence_ref, comment, created_at)
                VALUES (?, '提交复核', ?, ?, '待复核', '{}', ?, ?, ?)
                """,
                (int(case_id), operator, before_status, evidence_note, f"经办任务已完成，提交独立复核：{evidence_note}", ts),
            )
            AuditRepo.write(
                conn,
                int(row["project_id"]),
                "RiskCase",
                int(case_id),
                "SUBMIT_CASE_REVIEW",
                operator,
                "提交独立复核",
                {"case_status": before_status, "task_status": row["task_status"]},
                {"case_status": "待复核", "task_status": "已完成"},
            )
            pid = int(row["project_id"])
            self._record_in_tx(conn, project_id=pid, reason="提交工单复核")
        self._after_case_mutation(pid, "提交工单复核")
        return self.get_case(case_id)

    def review_case(self, case_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
        """独立复核裁定：复核时实时核验最新业务数据，严禁在经营事实仍支持风险时直接认定已解除。"""
        result = str(payload.get("result") or "").strip()
        if result not in VALID_REVIEW_RESULTS:
            raise ValueError(f"复核结果无效，须为：{' / '.join(VALID_REVIEW_RESULTS)}")
        comment = str(payload.get("comment") or "").strip()
        if not comment:
            raise ValueError("必须填写复核意见与事实依据")
        operator = str(payload.get("operator") or "系统用户").strip()
        evidence_ref = str(payload.get("evidence_ref") or "").strip()
        accepted_by = str(payload.get("accepted_by") or operator).strip()
        accepted_basis = str(payload.get("accepted_basis") or evidence_ref or comment).strip()
        ts = now_iso()

        with self.db.transaction() as conn:
            row = conn.execute("SELECT * FROM risk_cases WHERE id = ?", (int(case_id),)).fetchone()
            if not row:
                raise KeyError(f"经营问题 ID {case_id} 不存在")
            case_dict = dict(row)
            before_status = case_dict["case_status"]
            detail = self.queries.get_project_detail(int(case_dict["project_id"]))
            verification = self._verify_case_risk_fact(case_dict, detail)
            m = (detail or {}).get("metrics") or {}
            snap = {
                "overall_alert_level": m.get("overall_alert_level"),
                "estimated_margin_rate": m.get("estimated_margin_rate"),
                "overdue_amount": (m.get("receivable") or {}).get("total_overdue_amount", 0),
                "due_unpaid_amount": (m.get("receivable") or {}).get("due_unpaid_amount", 0),
                "actual_cost": m.get("actual_cost", 0),
                "eac_cost": m.get("eac_cost", 0),
                "verification": verification,
            }

            if result == "解除风险" and verification["still_exists"]:
                raise RuleViolationError(
                    "RULE_RISK_STILL_EXISTS",
                    f"禁止直接认定风险已解除：{verification['summary']} "
                    "如经办人已完成跟进动作但风险尚未消除，请选择「任务完成但风险仍存在」继续跟踪，或「退回重办」/「授权接受」。",
                )

            reopen = int(case_dict.get("reopen_count") or 0)
            residual_amt = float(verification.get("residual_amount") or 0.0)
            residual_days = int(verification.get("residual_days") or 0)
            residual_summary = str(verification.get("summary") or "")

            if result == "退回重办":
                after_status = "处理中"
                next_task_status = "处理中"
                next_risk_status = "经营风险仍存在"
                reopen += 1
            elif result == "任务完成但风险仍存在":
                after_status = "风险仍存在"
                next_task_status = "已完成"
                next_risk_status = "经营风险仍存在"
            elif result == "授权接受":
                if not accepted_basis:
                    raise RuleViolationError("RULE_ACCEPT_BASIS_REQUIRED", "选择「授权接受」必须填写授权审批人与依据。")
                after_status = "已办结"
                next_task_status = "已完成"
                next_risk_status = "经授权接受风险"
            elif result == "更正误判":
                after_status = "已办结"
                next_task_status = "已完成"
                next_risk_status = "经确认属于误判"
                residual_amt = 0.0
                residual_days = 0
            else:
                after_status = "已办结"
                next_task_status = "已完成"
                next_risk_status = "经营风险已解除"
                residual_amt = 0.0
                residual_days = 0

            conn.execute(
                """
                UPDATE risk_cases
                SET case_status = ?, task_status = ?, risk_status = ?,
                    residual_impact_amount = ?, residual_impact_days = ?, residual_summary = ?,
                    accepted_by = ?, accepted_basis = ?, verification_detail_json = ?,
                    review_conclusion = ?, reopen_count = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    after_status,
                    next_task_status,
                    next_risk_status,
                    residual_amt,
                    residual_days,
                    residual_summary,
                    accepted_by if result == "授权接受" else "",
                    accepted_basis if result == "授权接受" else "",
                    json.dumps(verification, ensure_ascii=False),
                    result,
                    reopen,
                    ts,
                    int(case_id),
                ),
            )
            conn.execute(
                """
                INSERT INTO case_reviews (case_id, action, reviewer, before_status, after_status, metric_snapshot_json, evidence_ref, comment, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    int(case_id),
                    result,
                    operator,
                    before_status,
                    after_status,
                    json.dumps(snap, ensure_ascii=False),
                    evidence_ref,
                    comment,
                    ts,
                ),
            )
            AuditRepo.write(
                conn,
                int(case_dict["project_id"]),
                "RiskCase",
                int(case_id),
                f"REVIEW_{result}",
                operator,
                comment,
                {"case_status": before_status, "risk_status": case_dict.get("risk_status")},
                {
                    "case_status": after_status,
                    "task_status": next_task_status,
                    "risk_status": next_risk_status,
                    "review_conclusion": result,
                    "residual_impact_amount": residual_amt,
                },
            )
            pid = int(case_dict["project_id"])
            self._record_in_tx(conn, project_id=pid, reason=f"复核裁定：{result}")
        self._after_case_mutation(pid, f"复核裁定：{result}")
        return self.get_case(case_id)

    def reconcile_after_data_update(
        self,
        project_ids: Optional[List[int]] = None,
        operator: str = "规则引擎",
    ) -> Dict[str, Any]:
        """数据更新后触发规则重算与客观风险复核，自动解除已消除风险并生成结构化复核回执。"""
        scoped_pids = sorted({int(pid) for pid in (project_ids or []) if pid is not None})
        ts = now_iso()

        with self.db.read_session() as conn:
            if scoped_pids:
                ph = ",".join("?" for _ in scoped_pids)
                before_rows = conn.execute(
                    f"SELECT id, case_no, project_id, business_key, title, category, alert_level, case_status, risk_status, residual_impact_amount, recurrence_count FROM risk_cases WHERE project_id IN ({ph})",
                    tuple(scoped_pids),
                ).fetchall()
            else:
                before_rows = conn.execute(
                    "SELECT id, case_no, project_id, business_key, title, category, alert_level, case_status, risk_status, residual_impact_amount, recurrence_count FROM risk_cases"
                ).fetchall()
        before_map = {int(r["id"]): dict(r) for r in before_rows}

        if scoped_pids:
            for pid in scoped_pids:
                self.sync_cases(project_id=pid)
        else:
            self.sync_cases(project_id=None)

        with self.db.read_session() as conn:
            if scoped_pids:
                ph = ",".join("?" for _ in scoped_pids)
                after_rows = conn.execute(
                    f"SELECT rc.*, p.name AS project_name FROM risk_cases rc JOIN projects p ON p.id = rc.project_id WHERE rc.project_id IN ({ph})",
                    tuple(scoped_pids),
                ).fetchall()
            else:
                after_rows = conn.execute(
                    "SELECT rc.*, p.name AS project_name FROM risk_cases rc JOIN projects p ON p.id = rc.project_id"
                ).fetchall()

        detail_cache: Dict[int, Dict[str, Any]] = {}
        reconcile_changed_pids: List[int] = []
        cleared_cases: List[Dict[str, Any]] = []
        worsened_cases: List[Dict[str, Any]] = []
        mitigated_cases: List[Dict[str, Any]] = []
        new_cases: List[Dict[str, Any]] = []
        reopened_cases: List[Dict[str, Any]] = []

        with self.db.transaction() as conn:
            for row in after_rows:
                c = dict(row)
                cid = int(c["id"])
                pid = int(c["project_id"])
                prev = before_map.get(cid)

                if prev is None:
                    new_cases.append({
                        "case_id": cid,
                        "case_no": c.get("case_no") or "",
                        "project_id": pid,
                        "project_name": c.get("project_name") or "",
                        "title": c.get("title") or "",
                        "category": c.get("category") or "",
                        "alert_level": c.get("alert_level") or "",
                        "impact_label": c.get("impact_label") or "",
                    })
                    continue

                if int(c.get("recurrence_count") or 0) > int(prev.get("recurrence_count") or 0):
                    reopened_cases.append({
                        "case_id": cid,
                        "case_no": c.get("case_no") or "",
                        "project_id": pid,
                        "project_name": c.get("project_name") or "",
                        "title": c.get("title") or "",
                        "recurrence_count": int(c.get("recurrence_count") or 0),
                    })
                    continue

                if c.get("risk_status") in ("经授权接受", "经授权接受风险", "经确认属于误判"):
                    continue
                if c.get("case_status") == "已办结":
                    continue
                if c.get("rule_family") in ("manual", "promoted_finding"):
                    continue

                if pid not in detail_cache:
                    detail_cache[pid] = self.queries.get_project_detail(pid)
                verification = self._verify_case_risk_fact(c, detail_cache[pid])
                prev_amt = float(prev.get("residual_impact_amount") or 0.0)
                curr_amt = float(verification.get("residual_amount") or 0.0)

                if not verification.get("still_exists"):
                    conn.execute(
                        """
                        UPDATE risk_cases
                        SET case_status = '已办结', risk_status = '风险已解除',
                            residual_impact_amount = 0, residual_impact_days = 0,
                            residual_summary = ?, verification_detail_json = ?,
                            review_conclusion = '数据更新自动解除', updated_at = ?
                        WHERE id = ?
                        """,
                        (
                            str(verification.get("summary") or "最新业务数据核验显示原风险已消除。"),
                            json.dumps(verification, ensure_ascii=False),
                            ts,
                            cid,
                        ),
                    )
                    conn.execute(
                        """
                        INSERT INTO case_reviews (case_id, action, reviewer, before_status, after_status, metric_snapshot_json, evidence_ref, comment, created_at)
                        VALUES (?, '数据复核解除', '规则引擎', ?, '已办结', ?, ?, ?, ?)
                        """,
                        (
                            cid,
                            c.get("case_status") or "待核实",
                            json.dumps(verification, ensure_ascii=False),
                            f"data_update:{operator}",
                            str(verification.get("summary") or "最新业务数据核验显示风险已消除，系统自动解除风险。"),
                            ts,
                        ),
                    )
                    AuditRepo.write(
                        conn,
                        pid,
                        "RiskCase",
                        cid,
                        "AUTO_CLEAR_RISK_CASE",
                        "规则引擎",
                        str(verification.get("summary") or "数据更新自动解除风险"),
                        {"case_status": c.get("case_status"), "risk_status": c.get("risk_status")},
                        {"case_status": "已办结", "risk_status": "风险已解除"},
                    )
                    reconcile_changed_pids.append(pid)
                    cleared_cases.append({
                        "case_id": cid,
                        "case_no": c.get("case_no") or "",
                        "project_id": pid,
                        "project_name": c.get("project_name") or "",
                        "title": c.get("title") or "",
                        "summary": str(verification.get("summary") or ""),
                    })
                else:
                    next_obj_status = "风险持续"
                    if curr_amt > prev_amt + 0.01:
                        next_obj_status = "风险恶化"
                        worsened_cases.append({
                            "case_id": cid,
                            "case_no": c.get("case_no") or "",
                            "project_id": pid,
                            "project_name": c.get("project_name") or "",
                            "title": c.get("title") or "",
                            "delta_amount": round(curr_amt - prev_amt, 2),
                        })
                    elif prev_amt > curr_amt + 0.01:
                        next_obj_status = "风险缓解"
                        mitigated_cases.append({
                            "case_id": cid,
                            "case_no": c.get("case_no") or "",
                            "project_id": pid,
                            "project_name": c.get("project_name") or "",
                            "title": c.get("title") or "",
                            "delta_amount": round(curr_amt - prev_amt, 2),
                        })
                    if next_obj_status != prev.get("risk_status") or abs(curr_amt - prev_amt) > 0.01:
                        reconcile_changed_pids.append(pid)
                    conn.execute(
                        """
                        UPDATE risk_cases
                        SET risk_status = ?, residual_impact_amount = ?, residual_impact_days = ?,
                            residual_summary = ?, verification_detail_json = ?, updated_at = ?
                        WHERE id = ?
                        """,
                        (
                            next_obj_status,
                            curr_amt,
                            int(verification.get("residual_days") or 0),
                            str(verification.get("summary") or ""),
                            json.dumps(verification, ensure_ascii=False),
                            ts,
                            cid,
                        ),
                    )
            if reconcile_changed_pids:
                self._record_in_tx(conn, project_ids=sorted(set(reconcile_changed_pids)), reason="数据更新后自动复核工单")

        return {
            "reconciled_at": ts,
            "project_ids": scoped_pids,
            "cleared_count": len(cleared_cases),
            "worsened_count": len(worsened_cases),
            "mitigated_count": len(mitigated_cases),
            "new_count": len(new_cases),
            "reopened_count": len(reopened_cases),
            "cleared_cases": cleared_cases,
            "worsened_cases": worsened_cases,
            "mitigated_cases": mitigated_cases,
            "new_cases": new_cases,
            "reopened_cases": reopened_cases,
        }
