"""工时记录仓储（支持自有人员与劳务外包区分）。"""

from __future__ import annotations

import sqlite3
from typing import List, Optional

from pmp.domain.models import TimesheetEntry
from pmp.infra.database import now_iso
from pmp.infra.repos.audit_repo import AuditRepo


class TimesheetRepo:
    @staticmethod
    def _from_row(row: sqlite3.Row) -> TimesheetEntry:
        keys = set(row.keys())
        return TimesheetEntry(
            id=row["id"],
            project_id=row["project_id"],
            employee_name=row["employee_name"],
            staff_type=row["staff_type"] if "staff_type" in keys else "自有人员",
            work_date=row["work_date"],
            hours=row["hours"],
            work_content=row["work_content"],
            review_status=row["review_status"],
            daily_rate=row["daily_rate"],
            allocated_cost=row["allocated_cost"],
            reviewer=row["reviewer"],
            reviewed_at=row["reviewed_at"],
            settled_to_ledger=bool(row["settled_to_ledger"]),
            created_at=row["created_at"],
        )

    @classmethod
    def list(
        cls,
        conn: sqlite3.Connection,
        project_id: Optional[int] = None,
        review_status: Optional[str] = None,
    ) -> List[TimesheetEntry]:
        clauses, params = [], []
        if project_id is not None:
            clauses.append("project_id = ?")
            params.append(project_id)
        if review_status:
            clauses.append("review_status = ?")
            params.append(review_status)
        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        rows = conn.execute(
            f"SELECT * FROM timesheet_entries {where} ORDER BY work_date DESC, id DESC",
            params,
        ).fetchall()
        return [cls._from_row(r) for r in rows]

    @classmethod
    def create(cls, conn: sqlite3.Connection, entry: TimesheetEntry, operator: str) -> TimesheetEntry:
        ts = now_iso()
        cur = conn.execute(
            """
            INSERT INTO timesheet_entries (
                project_id, employee_name, staff_type, work_date, hours, work_content,
                review_status, daily_rate, allocated_cost, reviewer, reviewed_at,
                settled_to_ledger, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                entry.project_id,
                entry.employee_name.strip(),
                entry.staff_type or "自有人员",
                entry.work_date,
                float(entry.hours),
                entry.work_content.strip(),
                entry.review_status,
                float(entry.daily_rate),
                float(entry.allocated_cost),
                entry.reviewer,
                entry.reviewed_at,
                int(entry.settled_to_ledger),
                ts,
            ),
        )
        entry_id = int(cur.lastrowid)
        created = cls._from_row(conn.execute("SELECT * FROM timesheet_entries WHERE id = ?", (entry_id,)).fetchone())
        AuditRepo.write(
            conn, entry.project_id, "TimesheetEntry", entry_id, "CREATE_TIMESHEET", operator,
            f"{entry.employee_name}({entry.staff_type}) {entry.work_date} {entry.hours}h", {}, created.to_dict(),
        )
        return created

    @classmethod
    def update_review(
        cls,
        conn: sqlite3.Connection,
        entry_id: int,
        review_status: str,
        reviewer: str,
        reason: str = "",
    ) -> TimesheetEntry:
        row = conn.execute("SELECT * FROM timesheet_entries WHERE id = ?", (entry_id,)).fetchone()
        if not row:
            raise KeyError(f"工时记录 ID {entry_id} 不存在")
        before = cls._from_row(row).to_dict()
        conn.execute(
            "UPDATE timesheet_entries SET review_status = ?, reviewer = ?, reviewed_at = ? WHERE id = ?",
            (review_status, reviewer, now_iso(), entry_id),
        )
        updated = cls._from_row(conn.execute("SELECT * FROM timesheet_entries WHERE id = ?", (entry_id,)).fetchone())
        AuditRepo.write(
            conn, updated.project_id, "TimesheetEntry", entry_id, "REVIEW_TIMESHEET", reviewer,
            reason or f"审核状态变更为 {review_status}",
            {"review_status": before["review_status"]},
            {"review_status": updated.review_status, "allocated_cost": updated.allocated_cost},
        )
        return updated

    @classmethod
    def get(cls, conn: sqlite3.Connection, entry_id: int) -> Optional[TimesheetEntry]:
        row = conn.execute("SELECT * FROM timesheet_entries WHERE id = ?", (entry_id,)).fetchone()
        return cls._from_row(row) if row else None

    @classmethod
    def update(
        cls,
        conn: sqlite3.Connection,
        entry_id: int,
        updates: dict,
        operator: str,
        reason: str = "修改工时记录",
    ) -> TimesheetEntry:
        existing = cls.get(conn, entry_id)
        if not existing:
            raise KeyError(f"工时记录 ID {entry_id} 不存在")
        before = existing.to_dict()
        allowed = {"employee_name", "staff_type", "work_date", "hours", "daily_rate", "allocated_cost", "work_content"}
        clauses, params = [], []
        for k, v in updates.items():
            if k in allowed:
                clauses.append(f"{k} = ?")
                params.append(v)
        if clauses:
            params.append(entry_id)
            conn.execute(f"UPDATE timesheet_entries SET {', '.join(clauses)} WHERE id = ?", params)
        updated = cls.get(conn, entry_id)
        assert updated is not None
        AuditRepo.write(
            conn, updated.project_id, "TimesheetEntry", entry_id, "UPDATE_TIMESHEET", operator,
            reason, before, updated.to_dict(),
        )
        return updated

    @classmethod
    def delete(cls, conn: sqlite3.Connection, entry_id: int, operator: str, reason: str = "删除工时草稿") -> None:
        existing = cls.get(conn, entry_id)
        if not existing:
            raise KeyError(f"工时记录 ID {entry_id} 不存在")
        before = existing.to_dict()
        conn.execute("DELETE FROM timesheet_entries WHERE id = ?", (entry_id,))
        AuditRepo.write(
            conn, existing.project_id, "TimesheetEntry", entry_id, "DELETE_TIMESHEET", operator,
            reason, before, {},
        )

    @staticmethod
    def mark_settled(conn: sqlite3.Connection, entry_ids: List[int]) -> None:
        if not entry_ids:
            return
        placeholders = ",".join("?" for _ in entry_ids)
        conn.execute(f"UPDATE timesheet_entries SET settled_to_ledger = 1 WHERE id IN ({placeholders})", entry_ids)
