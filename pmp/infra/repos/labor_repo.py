"""附件 9/12 核查明细仓储。"""

from __future__ import annotations

import sqlite3
from collections import defaultdict

from pmp.domain.models import LaborAllocation
from pmp.infra.database import now_iso


class LaborRepo:
    @staticmethod
    def append_batch(conn: sqlite3.Connection, project_id: int, batch_id: int, trust: str,
                       rows: list[LaborAllocation], dual_signed: bool) -> None:
        timestamp = now_iso()
        conn.executemany(
            """INSERT INTO labor_allocations (
                   project_id, allocation_month, source_attachment, employee_name, role_name, staff_type,
                   hours, person_days, monthly_labor_cost, allocation_ratio_pct, allocated_amount,
                   dual_signed, import_batch_id, data_source_trust, source_ref, submission_date, created_at
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            [(project_id, row.allocation_month, row.source_attachment, row.employee_name, row.role_name, row.staff_type,
              row.hours, row.person_days, row.monthly_labor_cost, row.allocation_ratio_pct, row.allocated_amount,
              int(row.source_attachment == 9 and (row.dual_signed or dual_signed)),
              batch_id, trust, row.source_ref, row.submission_date, timestamp) for row in rows],
        )

    @staticmethod
    def _list(conn: sqlite3.Connection, project_id: int | None = None) -> list[LaborAllocation]:
        sql = """SELECT l.id, l.project_id, l.allocation_month, l.source_attachment, l.employee_name,
                        l.role_name, l.staff_type, l.hours, l.person_days, l.monthly_labor_cost,
                        l.allocation_ratio_pct, l.allocated_amount, l.dual_signed, l.import_batch_id,
                        l.data_source_trust, l.source_ref, l.submission_date, b.data_as_of
                 FROM labor_allocations l
                 JOIN import_batches b ON b.id = l.import_batch_id"""
        params = ()
        if project_id is not None:
            sql += " WHERE l.project_id = ?"
            params = (project_id,)
        rows = conn.execute(sql + " ORDER BY l.allocation_month DESC, l.source_attachment, l.id", params)
        return [LaborAllocation(**{**dict(row), "dual_signed": bool(row["dual_signed"])}) for row in rows]

    @classmethod
    def list_by_project(cls, conn: sqlite3.Connection, project_id: int) -> list[LaborAllocation]:
        return cls._list(conn, project_id)

    @classmethod
    def group_all_by_project(cls, conn: sqlite3.Connection) -> dict[int, list[LaborAllocation]]:
        result = defaultdict(list)
        for row in cls._list(conn):
            result[row.project_id].append(row)
        return dict(result)
