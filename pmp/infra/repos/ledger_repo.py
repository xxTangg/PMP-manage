"""成本与收支台账仓储。"""

from __future__ import annotations

import sqlite3
from collections import defaultdict
from typing import Dict, List

from pmp.domain.models import CostAndCashLedger
from pmp.infra.database import now_iso
from pmp.infra.repos.audit_repo import AuditRepo


class LedgerRepo:
    @staticmethod
    def _from_row(row: sqlite3.Row) -> CostAndCashLedger:
        return CostAndCashLedger(
            id=row["id"],
            project_id=row["project_id"],
            entry_type=row["entry_type"],
            category=row["category"],
            amount=row["amount"],
            occurred_date=row["occurred_date"],
            planned_due_date=row["planned_due_date"],
            payment_milestone=row["payment_milestone"],
            description=row["description"],
            operator=row["operator"],
            created_at=row["created_at"],
        )

    @classmethod
    def list_by_project(cls, conn: sqlite3.Connection, project_id: int) -> List[CostAndCashLedger]:
        rows = conn.execute(
            "SELECT * FROM cost_and_cash_ledger WHERE project_id = ? ORDER BY occurred_date DESC, id DESC",
            (project_id,),
        ).fetchall()
        return [cls._from_row(r) for r in rows]

    @classmethod
    def list_all(cls, conn: sqlite3.Connection) -> List[CostAndCashLedger]:
        rows = conn.execute("SELECT * FROM cost_and_cash_ledger ORDER BY occurred_date ASC, id ASC").fetchall()
        return [cls._from_row(r) for r in rows]

    @classmethod
    def group_all_by_project(cls, conn: sqlite3.Connection) -> Dict[int, List[CostAndCashLedger]]:
        """批量预加载全部台账并按 project_id 分组（消除 N+1）。"""
        grouped: Dict[int, List[CostAndCashLedger]] = defaultdict(list)
        for item in cls.list_all(conn):
            grouped[item.project_id].append(item)
        return grouped

    @classmethod
    def create(cls, conn: sqlite3.Connection, item: CostAndCashLedger, operator: str) -> CostAndCashLedger:
        ts = now_iso()
        cur = conn.execute(
            """
            INSERT INTO cost_and_cash_ledger (
                project_id, entry_type, category, amount, occurred_date,
                planned_due_date, payment_milestone, description, operator, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                item.project_id,
                item.entry_type,
                item.category,
                round(float(item.amount), 2),
                item.occurred_date,
                item.planned_due_date,
                item.payment_milestone,
                item.description,
                operator,
                ts,
            ),
        )
        item_id = int(cur.lastrowid)
        created = cls._from_row(conn.execute("SELECT * FROM cost_and_cash_ledger WHERE id = ?", (item_id,)).fetchone())
        AuditRepo.write(
            conn, item.project_id, "CostAndCashLedger", item_id, f"CREATE_LEDGER_{item.entry_type}",
            operator, item.description or f"{item.entry_type}-{item.category} ¥{item.amount:,.2f}", {}, created.to_dict(),
        )
        return created
