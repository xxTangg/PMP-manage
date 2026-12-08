"""变更申请与风险整改闭环仓储。"""

from __future__ import annotations

import json
import sqlite3
from collections import defaultdict
from typing import Any, Dict, List, Optional

from pmp.domain.models import ChangeAndRiskRecord
from pmp.infra.database import now_iso
from pmp.infra.repos.audit_repo import AuditRepo


class ChangeRiskRepo:
    @staticmethod
    def _from_row(row: sqlite3.Row) -> ChangeAndRiskRecord:
        keys = row.keys()
        return ChangeAndRiskRecord(
            id=row["id"],
            project_id=row["project_id"],
            record_type=row["record_type"],
            change_level=row["change_level"],
            category=row["category"],
            title=row["title"],
            description=row["description"],
            impact_budget_delta=row["impact_budget_delta"],
            impact_days_delta=row["impact_days_delta"],
            alert_level=row["alert_level"],
            approval_status=row["approval_status"],
            rectification_plan=row["rectification_plan"],
            measure_status=row["measure_status"],
            control_result=row["control_result"],
            owner=row["owner"] if "owner" in keys else "",
            due_date=row["due_date"] if "due_date" in keys else "",
            progress_pct=int(row["progress_pct"]) if "progress_pct" in keys else 0,
            co_departments=json.loads(row["co_departments_json"] or "[]") if "co_departments_json" in keys else [],
            oa_ref=row["oa_ref"] if "oa_ref" in keys else "",
            finding_key=row["finding_key"] if "finding_key" in keys else "",
            operator=row["operator"],
            approver=row["approver"],
            occurred_date=row["occurred_date"],
            created_at=row["created_at"],
            updated_at=row["updated_at"],
        )

    @classmethod
    def get(cls, conn: sqlite3.Connection, record_id: int) -> Optional[ChangeAndRiskRecord]:
        row = conn.execute("SELECT * FROM change_and_risk_records WHERE id = ? AND is_voided = 0", (record_id,)).fetchone()
        return cls._from_row(row) if row else None

    @classmethod
    def list_by_project(cls, conn: sqlite3.Connection, project_id: int) -> List[ChangeAndRiskRecord]:
        rows = conn.execute(
            "SELECT * FROM change_and_risk_records WHERE project_id = ? AND is_voided = 0 ORDER BY id DESC",
            (project_id,),
        ).fetchall()
        return [cls._from_row(r) for r in rows]

    @classmethod
    def group_all_by_project(cls, conn: sqlite3.Connection) -> Dict[int, List[ChangeAndRiskRecord]]:
        """批量预加载全部变更与风险记录并按 project_id 分组（消除 N+1）。"""
        grouped: Dict[int, List[ChangeAndRiskRecord]] = defaultdict(list)
        rows = conn.execute("SELECT * FROM change_and_risk_records WHERE is_voided = 0 ORDER BY id DESC").fetchall()
        for r in rows:
            item = cls._from_row(r)
            grouped[item.project_id].append(item)
        return grouped

    @classmethod
    def create(cls, conn: sqlite3.Connection, rec: ChangeAndRiskRecord, operator: str) -> ChangeAndRiskRecord:
        ts = now_iso()
        cur = conn.execute(
            """
            INSERT INTO change_and_risk_records (
                project_id, record_type, change_level, category, title, description,
                impact_budget_delta, impact_days_delta, alert_level, approval_status,
                rectification_plan, measure_status, control_result, owner, due_date, progress_pct,
                co_departments_json, oa_ref, finding_key,
                operator, approver, occurred_date, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                rec.project_id,
                rec.record_type,
                rec.change_level,
                rec.category,
                rec.title.strip(),
                rec.description.strip(),
                float(rec.impact_budget_delta),
                int(rec.impact_days_delta),
                rec.alert_level,
                rec.approval_status,
                rec.rectification_plan,
                rec.measure_status,
                rec.control_result,
                rec.owner.strip(),
                rec.due_date.strip(),
                max(0, min(100, int(rec.progress_pct))),
                json.dumps(rec.co_departments or [], ensure_ascii=False),
                rec.oa_ref.strip(),
                rec.finding_key.strip(),
                operator,
                rec.approver,
                rec.occurred_date,
                ts,
                ts,
            ),
        )
        rec_id = int(cur.lastrowid)
        created = cls.get(conn, rec_id)
        assert created is not None
        AuditRepo.write(
            conn, rec.project_id, "ChangeAndRiskRecord", rec_id, f"CREATE_{rec.record_type}",
            operator, rec.title, {}, created.to_dict(),
        )
        return created

    @classmethod
    def update(
        cls,
        conn: sqlite3.Connection,
        record_id: int,
        updates: Dict[str, Any],
        operator: str,
        reason: str,
    ) -> ChangeAndRiskRecord:
        existing = cls.get(conn, record_id)
        if not existing:
            raise KeyError(f"变更/风险记录 ID {record_id} 不存在")
        before = existing.to_dict()
        allowed = {"approval_status", "change_level", "approver", "rectification_plan", "measure_status", "control_result", "alert_level", "owner", "due_date", "progress_pct"}
        clauses, params = [], []
        for k, v in updates.items():
            if k in allowed:
                clauses.append(f"{k} = ?")
                params.append(max(0, min(100, int(v))) if k == "progress_pct" else v)
        clauses.append("updated_at = ?")
        params.extend([now_iso(), record_id])
        conn.execute(f"UPDATE change_and_risk_records SET {', '.join(clauses)} WHERE id = ?", params)
        updated = cls.get(conn, record_id)
        assert updated is not None
        AuditRepo.write(
            conn, updated.project_id, "ChangeAndRiskRecord", record_id, "UPDATE_CHANGE_OR_RISK",
            operator, reason, before, updated.to_dict(),
        )
        return updated

    @classmethod
    def void(cls, conn: sqlite3.Connection, record_id: int, operator: str, reason: str) -> ChangeAndRiskRecord:
        existing = cls.get(conn, record_id)
        if not existing:
            raise KeyError(f"变更/风险记录 ID {record_id} 不存在或已作废")
        conn.execute(
            "UPDATE change_and_risk_records SET is_voided = 1, void_reason = ?, updated_at = ? WHERE id = ?",
            (reason, now_iso(), record_id),
        )
        AuditRepo.write(
            conn, existing.project_id, "ChangeAndRiskRecord", record_id, f"VOID_{existing.record_type}",
            operator, reason or "作废记录", existing.to_dict(), {"is_voided": True, "void_reason": reason},
        )
        return existing
