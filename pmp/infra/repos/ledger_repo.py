"""成本与收支台账仓储（支持导入批次、累计/流水口径标记与来源定位）。"""

from __future__ import annotations

import sqlite3
from collections import defaultdict
from typing import Dict, List, Optional

from pmp.domain.models import CostAndCashLedger
from pmp.infra.database import now_iso
from pmp.infra.repos.audit_repo import AuditRepo


class LedgerRepo:
    @staticmethod
    def _from_row(row: sqlite3.Row) -> CostAndCashLedger:
        keys = set(row.keys())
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
            import_batch_id=row["import_batch_id"] if "import_batch_id" in keys else None,
            amount_scope=row["amount_scope"] if "amount_scope" in keys else "transaction",
            data_source_trust=row["data_source_trust"],
            accounting_status=row["accounting_status"] if "accounting_status" in keys else "",
            contract_id=row["contract_id"] if "contract_id" in keys else None,
            milestone_id=row["milestone_id"] if "milestone_id" in keys else "",
            batch_as_of=row["batch_as_of"],
            source_ref=row["source_ref"] if "source_ref" in keys else "",
        )

    @classmethod
    def get(cls, conn: sqlite3.Connection, ledger_id: int) -> Optional[CostAndCashLedger]:
        row = conn.execute("SELECT * FROM cost_and_cash_ledger WHERE id = ? AND is_voided = 0", (ledger_id,)).fetchone()
        return cls._from_row(row) if row else None

    @classmethod
    def list_by_project(cls, conn: sqlite3.Connection, project_id: int) -> List[CostAndCashLedger]:
        rows = conn.execute(
            "SELECT * FROM cost_and_cash_ledger WHERE project_id = ? AND is_voided = 0 ORDER BY occurred_date DESC, id DESC",
            (project_id,),
        ).fetchall()
        return [cls._from_row(r) for r in rows]

    @classmethod
    def list_all(cls, conn: sqlite3.Connection) -> List[CostAndCashLedger]:
        rows = conn.execute("SELECT * FROM cost_and_cash_ledger WHERE is_voided = 0 ORDER BY occurred_date ASC, id ASC").fetchall()
        return [cls._from_row(r) for r in rows]

    @classmethod
    def void(cls, conn: sqlite3.Connection, ledger_id: int, operator: str, reason: str) -> CostAndCashLedger:
        existing = cls.get(conn, ledger_id)
        if not existing:
            raise KeyError(f"台账记录 ID {ledger_id} 不存在或已作废")
        conn.execute(
            "UPDATE cost_and_cash_ledger SET is_voided = 1, void_reason = ? WHERE id = ?",
            (reason, ledger_id),
        )
        AuditRepo.write(
            conn, existing.project_id, "CostAndCashLedger", ledger_id, f"VOID_LEDGER_{existing.entry_type}",
            operator, reason or "作废台账记录", existing.to_dict(), {"is_voided": True, "void_reason": reason},
        )
        return existing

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
                planned_due_date, payment_milestone, description, operator, created_at,
                import_batch_id, amount_scope, source_ref, data_source_trust, accounting_status,
                contract_id, milestone_id, batch_as_of
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
                item.import_batch_id,
                item.amount_scope or "transaction",
                item.source_ref,
                item.data_source_trust,
                item.accounting_status,
                item.contract_id,
                item.milestone_id,
                item.batch_as_of,
            ),
        )
        item_id = int(cur.lastrowid)
        created = cls._from_row(conn.execute("SELECT * FROM cost_and_cash_ledger WHERE id = ?", (item_id,)).fetchone())
        AuditRepo.write(
            conn, item.project_id, "CostAndCashLedger", item_id, f"CREATE_LEDGER_{item.entry_type}",
            operator, item.description or f"{item.entry_type}-{item.category} ¥{item.amount:,.2f}", {}, created.to_dict(),
        )
        return created
