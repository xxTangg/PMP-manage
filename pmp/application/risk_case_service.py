"""经营问题（RiskCase）独立对象管理服务：自动归并项目预警、分派任务、独立复核闭环。"""

from __future__ import annotations

import json
from datetime import date
from typing import Any, Dict, List, Optional

from pmp.application.analytics_query import AnalyticsQuery
from pmp.infra.database import Database, now_iso
from pmp.infra.repos.audit_repo import AuditRepo


VALID_CASE_STATUSES = ("待核实", "处理中", "待复核", "已办结")
VALID_TASK_STATUSES = ("待办理", "处理中", "已完成")
VALID_REVIEW_RESULTS = ("解除风险", "更正误判", "授权接受", "退回重办")
ALERT_RANK = {"红": 0, "橙": 1, "黄": 2, "蓝": 3, "未评估": 4}
STATUS_RANK = {"待复核": 0, "待核实": 1, "处理中": 2, "已办结": 3}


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

    def __init__(self, db: Database, queries: AnalyticsQuery) -> None:
        self.db = db
        self.queries = queries

    def sync_cases(self, project_id: Optional[int] = None) -> None:
        """从确定性规则引擎幂等同步活跃经营问题（按 project_id + business_key 去重）。"""
        summaries = (
            [self.queries.get_project_detail(project_id)]
            if project_id is not None
            else self.queries.list_projects()
        )
        today = _today_str()
        ts = now_iso()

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
                    if not fkey or fkey.startswith("evidence:"):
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

                for idx, inv in enumerate(inversions):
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
                            "confirmed_fact": inv.get("detail") or inv.get("reason") or "未完成前置必要流程即触发后续动作。",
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
                        "SELECT id, case_status FROM risk_cases WHERE project_id = ? AND business_key = ?",
                        (pid, c["business_key"]),
                    ).fetchone()
                    if existing:
                        conn.execute(
                            """
                            UPDATE risk_cases
                            SET alert_level = ?, priority = ?, title = ?, confirmed_fact = ?,
                                missing_evidence = ?, possible_causes = ?, policy_clause = ?,
                                stage_key = ?, stage_name = ?, impact_amount = ?, impact_days = ?,
                                impact_label = ?, last_seen_date = ?, updated_at = ?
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
                                case_status, task_status, owner, co_owner, due_date,
                                deliverable, action_plan, evidence_note, review_conclusion,
                                first_seen_date, last_seen_date, reopen_count, created_at, updated_at
                            ) VALUES (
                                '', ?, ?, ?, ?, ?,
                                ?, ?, ?, ?, ?, ?,
                                ?, ?, ?, ?,
                                ?, ?, ?,
                                '待核实', '待办理', '', '', '',
                                '', '', '', '',
                                ?, ?, 0, ?, ?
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
                                as_of,
                                as_of,
                                ts,
                                ts,
                            ),
                        )
                        new_id = int(cur.lastrowid)
                        case_no = f"RC-{as_of[:4] or '2026'}-{new_id:04d}"
                        conn.execute("UPDATE risk_cases SET case_no = ? WHERE id = ?", (case_no, new_id))

    @staticmethod
    def _row_to_dict(row: Any, today: str) -> Dict[str, Any]:
        d = dict(row)
        due = str(d.get("due_date") or "").strip()
        is_overdue = bool(due and due < today and d.get("case_status") != "已办结")
        d["is_overdue"] = is_overdue
        return d

    def list_cases(
        self,
        project_id: Optional[int] = None,
        status: Optional[str] = None,
        category: Optional[str] = None,
        owner: Optional[str] = None,
        unassigned_only: bool = False,
        overdue_only: bool = False,
    ) -> Dict[str, Any]:
        self.sync_cases(project_id=project_id)
        today = _today_str()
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

        all_items = [self._row_to_dict(r, today) for r in rows]
        counts = {s: 0 for s in VALID_CASE_STATUSES}
        counts["total"] = len(all_items)
        counts["active"] = 0
        counts["overdue"] = 0
        counts["unassigned"] = 0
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
        return {
            "case": case,
            "reviews": reviews,
            "project_snapshot": {
                "contract_amount": metrics.get("contract_amount", 0),
                "target_cost": metrics.get("target_cost", 0),
                "actual_cost": metrics.get("actual_cost", 0),
                "eac_cost": metrics.get("eac_cost", 0),
                "estimated_margin_rate": metrics.get("estimated_margin_rate"),
                "target_margin_rate": metrics.get("target_margin_rate"),
                "overdue_amount": (metrics.get("receivable") or {}).get("total_overdue_amount", 0),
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
                    case_status, task_status, owner, co_owner, due_date,
                    deliverable, action_plan, evidence_note, review_conclusion,
                    first_seen_date, last_seen_date, reopen_count, created_at, updated_at
                ) VALUES (
                    '', ?, ?, 'manual', 'project', ?,
                    ?, ?, ?, ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, 0, ?,
                    ?, ?, ?, ?, ?,
                    ?, ?, '', '',
                    ?, ?, 0, ?, ?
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
            conn.execute(
                """
                UPDATE risk_cases
                SET owner = ?, co_owner = ?, due_date = ?, deliverable = ?, action_plan = ?,
                    case_status = '处理中', task_status = '处理中', updated_at = ?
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
            conn.execute(
                """
                UPDATE risk_cases
                SET task_status = '已完成', case_status = '待复核', evidence_note = ?, updated_at = ?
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
        return self.get_case(case_id)

    def review_case(self, case_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
        """独立复核裁定：解除风险 / 更正误判 / 授权接受 -> 已办结；退回重办 -> 处理中。"""
        result = str(payload.get("result") or "").strip()
        if result not in VALID_REVIEW_RESULTS:
            raise ValueError(f"复核结果无效，须为：{' / '.join(VALID_REVIEW_RESULTS)}")
        comment = str(payload.get("comment") or "").strip()
        if not comment:
            raise ValueError("必须填写复核意见与事实依据")
        operator = str(payload.get("operator") or "系统用户").strip()
        evidence_ref = str(payload.get("evidence_ref") or "").strip()
        ts = now_iso()

        with self.db.transaction() as conn:
            row = conn.execute("SELECT * FROM risk_cases WHERE id = ?", (int(case_id),)).fetchone()
            if not row:
                raise KeyError(f"经营问题 ID {case_id} 不存在")
            before_status = row["case_status"]
            if result == "退回重办":
                after_status = "处理中"
                next_task_status = "处理中"
                reopen = int(row["reopen_count"] or 0) + 1
            else:
                after_status = "已办结"
                next_task_status = "已完成"
                reopen = int(row["reopen_count"] or 0)

            detail = self.queries.get_project_detail(int(row["project_id"]))
            m = (detail or {}).get("metrics") or {}
            snap = {
                "overall_alert_level": m.get("overall_alert_level"),
                "estimated_margin_rate": m.get("estimated_margin_rate"),
                "overdue_amount": (m.get("receivable") or {}).get("total_overdue_amount", 0),
                "actual_cost": m.get("actual_cost", 0),
                "eac_cost": m.get("eac_cost", 0),
            }

            conn.execute(
                """
                UPDATE risk_cases
                SET case_status = ?, task_status = ?, review_conclusion = ?, reopen_count = ?, updated_at = ?
                WHERE id = ?
                """,
                (after_status, next_task_status, result, reopen, ts, int(case_id)),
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
                int(row["project_id"]),
                "RiskCase",
                int(case_id),
                f"REVIEW_{result}",
                operator,
                comment,
                {"case_status": before_status},
                {"case_status": after_status, "review_conclusion": result},
            )
        return self.get_case(case_id)
