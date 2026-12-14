"""验收、决算与归档关闭单仓储（含附件 17 利润偏差 5 大归因）。"""

from __future__ import annotations

import json
import sqlite3
from collections import defaultdict
from typing import Any, Dict, Optional

from pmp.domain.config import DEFAULT_ARCHIVE_CHECKLIST
from pmp.domain.models import ProcessSettlement, SettlementAndCloseout
from pmp.infra.database import now_iso
from pmp.infra.repos.audit_repo import AuditRepo


class SettlementRepo:
    @staticmethod
    def _from_row(row: sqlite3.Row) -> SettlementAndCloseout:
        keys = set(row.keys())
        return SettlementAndCloseout(
            id=row["id"],
            project_id=row["project_id"],
            pre_acceptance_status=row["pre_acceptance_status"],
            pre_acceptance_date=row["pre_acceptance_date"],
            final_acceptance_status=row["final_acceptance_status"],
            final_acceptance_date=row["final_acceptance_date"],
            settlement_status=row["settlement_status"],
            settlement_completed_date=row["settlement_completed_date"],
            archive_completed_date=row["archive_completed_date"],
            final_revenue=row["final_revenue"],
            final_cost=row["final_cost"],
            final_profit=row["final_profit"],
            final_margin_rate=row["final_margin_rate"],
            receivable_cleared=bool(row["receivable_cleared"]),
            archive_checklist=json.loads(row["archive_checklist_json"] or "[]"),
            archive_completed=bool(row["archive_completed"]),
            profit_variance_reasons=json.loads(row["profit_variance_reasons_json"] or "[]")
            if "profit_variance_reasons_json" in keys
            else [],
            retrospective_notes=row["retrospective_notes"],
            typical_project=bool(row["typical_project"]),
            abnormal_close_approved=bool(row["abnormal_close_approved"]),
            abnormal_close_reason=row["abnormal_close_reason"],
            abnormal_close_approver=row["abnormal_close_approver"] if "abnormal_close_approver" in keys else "",
            abnormal_close_approved_at=row["abnormal_close_approved_at"] if "abnormal_close_approved_at" in keys else "",
            abnormal_close_followup=row["abnormal_close_followup"] if "abnormal_close_followup" in keys else "",
            abnormal_close_uncollected=float(row["abnormal_close_uncollected"] or 0.0) if "abnormal_close_uncollected" in keys else 0.0,
            abnormal_close_risk_snapshot=json.loads(row["abnormal_close_risk_snapshot_json"] or "{}") if "abnormal_close_risk_snapshot_json" in keys else {},
            finance_confirmed_cleared=bool(row["finance_confirmed_cleared"]) if "finance_confirmed_cleared" in keys else False,
            finance_confirmed_by=row["finance_confirmed_by"] if "finance_confirmed_by" in keys else "",
            finance_confirmed_at=row["finance_confirmed_at"] if "finance_confirmed_at" in keys else "",
            reconciliation_diff_amount=float(row["reconciliation_diff_amount"] or 0.0) if "reconciliation_diff_amount" in keys else 0.0,
            reconciliation_diff_reason=row["reconciliation_diff_reason"] if "reconciliation_diff_reason" in keys else "",
            reconciliation_diff_evidence=row["reconciliation_diff_evidence"] if "reconciliation_diff_evidence" in keys else "",
            closed_at=row["closed_at"],
            updated_by=row["updated_by"],
            updated_at=row["updated_at"],
        )

    @classmethod
    def get(cls, conn: sqlite3.Connection, project_id: int) -> Optional[SettlementAndCloseout]:
        row = conn.execute("SELECT * FROM settlement_and_closeout WHERE project_id = ?", (project_id,)).fetchone()
        return cls._from_row(row) if row else None

    @classmethod
    def map_all(cls, conn: sqlite3.Connection) -> Dict[int, SettlementAndCloseout]:
        rows = conn.execute("SELECT * FROM settlement_and_closeout").fetchall()
        return {int(r["project_id"]): cls._from_row(r) for r in rows}

    @classmethod
    def upsert(
        cls,
        conn: sqlite3.Connection,
        project_id: int,
        updates: Dict[str, Any],
        operator: str,
        reason: str = "更新验收与决算单",
    ) -> SettlementAndCloseout:
        ts = now_iso()
        existing = cls.get(conn, project_id)
        if not existing:
            conn.execute(
                "INSERT INTO settlement_and_closeout (project_id, archive_checklist_json, updated_by, updated_at) VALUES (?, ?, ?, ?)",
                (project_id, json.dumps(DEFAULT_ARCHIVE_CHECKLIST, ensure_ascii=False), operator, ts),
            )
            existing = cls.get(conn, project_id)
            assert existing is not None
        before = existing.to_dict()

        checklist = updates.get("archive_checklist", before["archive_checklist"])
        archive_completed = bool(checklist) and all(bool(item.get("checked")) for item in checklist)
        if "archive_completed" in updates and not checklist:
            archive_completed = bool(updates["archive_completed"])

        reasons = updates.get("profit_variance_reasons", before["profit_variance_reasons"])
        final_revenue = float(updates.get("final_revenue", before["final_revenue"]))
        final_cost = float(updates.get("final_cost", before["final_cost"]))
        final_profit = round(final_revenue - final_cost, 2)
        final_margin_rate = round((final_profit / final_revenue) * 100.0, 2) if final_revenue > 0 else 0.0

        conn.execute(
            """
            UPDATE settlement_and_closeout
            SET pre_acceptance_status = ?, pre_acceptance_date = ?,
                final_acceptance_status = ?, final_acceptance_date = ?,
                settlement_status = ?, settlement_completed_date = ?, archive_completed_date = ?, final_revenue = ?, final_cost = ?,
                final_profit = ?, final_margin_rate = ?, receivable_cleared = ?,
                archive_checklist_json = ?, archive_completed = ?,
                profit_variance_reasons_json = ?, retrospective_notes = ?, typical_project = ?,
                abnormal_close_approved = ?, abnormal_close_reason = ?,
                abnormal_close_approver = ?, abnormal_close_approved_at = ?,
                abnormal_close_followup = ?, abnormal_close_uncollected = ?,
                abnormal_close_risk_snapshot_json = ?,
                finance_confirmed_cleared = ?, finance_confirmed_by = ?, finance_confirmed_at = ?,
                reconciliation_diff_amount = ?, reconciliation_diff_reason = ?, reconciliation_diff_evidence = ?,
                closed_at = ?, updated_by = ?, updated_at = ?
            WHERE project_id = ?
            """,
            (
                updates.get("pre_acceptance_status", before["pre_acceptance_status"]),
                updates.get("pre_acceptance_date", before["pre_acceptance_date"]),
                updates.get("final_acceptance_status", before["final_acceptance_status"]),
                updates.get("final_acceptance_date", before["final_acceptance_date"]),
                updates.get("settlement_status", before["settlement_status"]),
                updates.get("settlement_completed_date", before["settlement_completed_date"]),
                updates.get("archive_completed_date", before["archive_completed_date"]),
                final_revenue,
                final_cost,
                final_profit,
                final_margin_rate,
                int(bool(updates.get("receivable_cleared", before["receivable_cleared"]))),
                json.dumps(checklist, ensure_ascii=False),
                int(archive_completed),
                json.dumps(reasons or [], ensure_ascii=False),
                updates.get("retrospective_notes", before["retrospective_notes"]),
                int(updates.get("typical_project", before["typical_project"])),
                int(bool(updates.get("abnormal_close_approved", before["abnormal_close_approved"]))),
                updates.get("abnormal_close_reason", before["abnormal_close_reason"]),
                updates.get("abnormal_close_approver", before["abnormal_close_approver"]),
                updates.get("abnormal_close_approved_at", before["abnormal_close_approved_at"]),
                updates.get("abnormal_close_followup", before["abnormal_close_followup"]),
                float(updates.get("abnormal_close_uncollected", before["abnormal_close_uncollected"]) or 0.0),
                json.dumps(updates.get("abnormal_close_risk_snapshot", before["abnormal_close_risk_snapshot"]) or {}, ensure_ascii=False),
                int(bool(updates.get("finance_confirmed_cleared", before["finance_confirmed_cleared"]))),
                updates.get("finance_confirmed_by", before["finance_confirmed_by"]),
                updates.get("finance_confirmed_at", before["finance_confirmed_at"]),
                float(updates.get("reconciliation_diff_amount", before["reconciliation_diff_amount"]) or 0.0),
                updates.get("reconciliation_diff_reason", before["reconciliation_diff_reason"]),
                updates.get("reconciliation_diff_evidence", before["reconciliation_diff_evidence"]),
                updates.get("closed_at", before["closed_at"]),
                operator,
                ts,
                project_id,
            ),
        )
        updated = cls.get(conn, project_id)
        assert updated is not None
        AuditRepo.write(
            conn, project_id, "SettlementAndCloseout", updated.id, "UPDATE_SETTLEMENT",
            operator, reason, before, updated.to_dict(),
        )
        return updated


class ProcessSettlementRepo:
    @staticmethod
    def _list(conn: sqlite3.Connection, project_id: Optional[int] = None) -> list[ProcessSettlement]:
        sql = """SELECT s.id, s.project_id, s.stage_name, s.settlement_period, s.submitted_amount,
                        s.approved_amount, s.deducted_amount, s.settlement_date, s.remark,
                        s.import_batch_id, s.data_source_trust, s.source_ref, s.created_at,
                        COALESCE(b.data_as_of, s.settlement_date) AS data_as_of
                 FROM process_settlements s LEFT JOIN import_batches b ON s.import_batch_id = b.id
                 WHERE s.is_voided = 0"""
        params = ()
        if project_id is not None:
            sql += " AND s.project_id = ?"
            params = (project_id,)
        rows = conn.execute(sql + " ORDER BY s.settlement_date, s.id", params)
        return [ProcessSettlement(**dict(row)) for row in rows]

    @classmethod
    def list_by_project(cls, conn: sqlite3.Connection, project_id: int) -> list[ProcessSettlement]:
        return cls._list(conn, project_id)

    @classmethod
    def group_all_by_project(cls, conn: sqlite3.Connection) -> dict[int, list[ProcessSettlement]]:
        grouped = defaultdict(list)
        for item in cls._list(conn):
            grouped[item.project_id].append(item)
        return dict(grouped)

    @staticmethod
    def create(conn: sqlite3.Connection, item: ProcessSettlement) -> ProcessSettlement:
        item.created_at = now_iso()
        cur = conn.execute(
            """INSERT INTO process_settlements (
                   project_id, stage_name, settlement_period, submitted_amount, approved_amount,
                   deducted_amount, settlement_date, remark, import_batch_id, data_source_trust, source_ref, created_at
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (item.project_id, item.stage_name, item.settlement_period, item.submitted_amount, item.approved_amount,
             item.deducted_amount, item.settlement_date, item.remark, item.import_batch_id, item.data_source_trust,
             item.source_ref, item.created_at),
        )
        item.id = cur.lastrowid
        return item

    @staticmethod
    def void(conn: sqlite3.Connection, settlement_id: int) -> None:
        conn.execute("UPDATE process_settlements SET is_voided = 1 WHERE id = ?", (settlement_id,))
