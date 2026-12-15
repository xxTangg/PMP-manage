"""v3.0 新增仓储：发票流转追踪台账（InvoiceTrackingRepo）与 AI 情境研判缓存（AITriageRepo）。"""

from __future__ import annotations

import json
import sqlite3
from collections import defaultdict
from typing import Any, Dict, List, Optional

from pmp.domain.models import AITriageReport, CompiledOntologyRule, InvoiceTracking
from pmp.infra.database import now_iso
from pmp.infra.repos.audit_repo import AuditRepo


class InvoiceTrackingRepo:
    @staticmethod
    def _from_row(row: sqlite3.Row) -> InvoiceTracking:
        return InvoiceTracking(
            id=row["id"],
            project_id=row["project_id"],
            invoice_no=row["invoice_no"],
            payment_milestone=row["payment_milestone"],
            invoice_date=row["invoice_date"],
            amount=float(row["amount"]),
            customer_recipient=row["customer_recipient"],
            customer_flow_status=row["customer_flow_status"],
            status_updated_at=row["status_updated_at"],
            follow_up_owner=row["follow_up_owner"],
            note=row["note"],
            source_ref=row["source_ref"],
            import_batch_id=row["import_batch_id"],
            is_voided=bool(row["is_voided"]),
            created_at=row["created_at"],
            updated_at=row["updated_at"],
        )

    @classmethod
    def get(cls, conn: sqlite3.Connection, invoice_id: int) -> Optional[InvoiceTracking]:
        row = conn.execute("SELECT * FROM invoice_trackings WHERE id = ?", (invoice_id,)).fetchone()
        return cls._from_row(row) if row else None

    @classmethod
    def list_by_project(
        cls, conn: sqlite3.Connection, project_id: int, include_voided: bool = False
    ) -> List[InvoiceTracking]:
        if include_voided:
            rows = conn.execute(
                "SELECT * FROM invoice_trackings WHERE project_id = ? ORDER BY invoice_date DESC, id DESC",
                (project_id,),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM invoice_trackings WHERE project_id = ? AND is_voided = 0 ORDER BY invoice_date DESC, id DESC",
                (project_id,),
            ).fetchall()
        return [cls._from_row(r) for r in rows]

    @classmethod
    def group_all_by_project(cls, conn: sqlite3.Connection) -> Dict[int, List[InvoiceTracking]]:
        grouped: Dict[int, List[InvoiceTracking]] = defaultdict(list)
        rows = conn.execute(
            "SELECT * FROM invoice_trackings WHERE is_voided = 0 ORDER BY invoice_date ASC, id ASC"
        ).fetchall()
        for r in rows:
            item = cls._from_row(r)
            grouped[item.project_id].append(item)
        return grouped

    @classmethod
    def upsert(
        cls,
        conn: sqlite3.Connection,
        item: InvoiceTracking,
        operator: str,
        reason: str = "更新发票流转台账",
    ) -> InvoiceTracking:
        ts = now_iso()
        existing = None
        if item.id is not None:
            existing = cls.get(conn, item.id)
        elif (item.invoice_no or "").strip():
            row = conn.execute(
                "SELECT * FROM invoice_trackings WHERE project_id = ? AND invoice_no = ? AND is_voided = 0 LIMIT 1",
                (item.project_id, item.invoice_no.strip()),
            ).fetchone()
            if row:
                existing = cls._from_row(row)
        else:
            row = conn.execute(
                """
                SELECT * FROM invoice_trackings
                WHERE project_id = ? AND payment_milestone = ? AND invoice_date = ? AND ROUND(amount, 2) = ? AND is_voided = 0
                LIMIT 1
                """,
                (
                    item.project_id,
                    (item.payment_milestone or "").strip(),
                    (item.invoice_date or "").strip(),
                    round(float(item.amount or 0.0), 2),
                ),
            ).fetchone()
            if row:
                existing = cls._from_row(row)

        if existing:
            before = existing.to_dict()
            new_flow_status = item.customer_flow_status or existing.customer_flow_status
            status_changed = bool(new_flow_status and new_flow_status != existing.customer_flow_status)
            eff_status_updated_at = (
                (item.status_updated_at or ts[:10])
                if (status_changed or not existing.status_updated_at)
                else existing.status_updated_at
            )
            conn.execute(
                """
                UPDATE invoice_trackings SET
                    invoice_no = ?, payment_milestone = ?, invoice_date = ?, amount = ?,
                    customer_recipient = ?, customer_flow_status = ?, status_updated_at = ?,
                    follow_up_owner = ?, note = ?, source_ref = ?, import_batch_id = COALESCE(?, import_batch_id),
                    is_voided = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    (item.invoice_no or existing.invoice_no).strip(),
                    item.payment_milestone if item.payment_milestone != "" else existing.payment_milestone,
                    item.invoice_date or existing.invoice_date,
                    round(float(item.amount if item.amount else existing.amount), 2),
                    item.customer_recipient if item.customer_recipient != "" else existing.customer_recipient,
                    new_flow_status,
                    eff_status_updated_at,
                    item.follow_up_owner if item.follow_up_owner != "" else existing.follow_up_owner,
                    item.note if item.note != "" else existing.note,
                    item.source_ref or existing.source_ref,
                    item.import_batch_id,
                    int(bool(item.is_voided)),
                    ts,
                    existing.id,
                ),
            )
            updated = cls.get(conn, existing.id)
            assert updated is not None
            AuditRepo.write(
                conn,
                item.project_id,
                "InvoiceTracking",
                existing.id,
                "VOID_INVOICE_TRACKING" if updated.is_voided else "UPDATE_INVOICE_TRACKING",
                operator,
                reason,
                before,
                updated.to_dict(),
            )
            return updated

        cur = conn.execute(
            """
            INSERT INTO invoice_trackings (
                project_id, invoice_no, payment_milestone, invoice_date, amount,
                customer_recipient, customer_flow_status, status_updated_at,
                follow_up_owner, note, source_ref, import_batch_id, is_voided,
                created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                item.project_id,
                (item.invoice_no or "").strip(),
                (item.payment_milestone or "").strip(),
                (item.invoice_date or "").strip(),
                round(float(item.amount), 2),
                (item.customer_recipient or "").strip(),
                item.customer_flow_status or "待确认",
                (item.status_updated_at or item.invoice_date or ts[:10]).strip(),
                (item.follow_up_owner or "").strip(),
                (item.note or "").strip(),
                (item.source_ref or "").strip(),
                item.import_batch_id,
                int(bool(item.is_voided)),
                ts,
                ts,
            ),
        )
        new_id = int(cur.lastrowid)
        created = cls.get(conn, new_id)
        assert created is not None
        AuditRepo.write(
            conn,
            item.project_id,
            "InvoiceTracking",
            new_id,
            "CREATE_INVOICE_TRACKING",
            operator,
            reason,
            {},
            created.to_dict(),
        )
        return created


class AITriageRepo:
    @staticmethod
    def _from_row(row: sqlite3.Row) -> AITriageReport:
        return AITriageReport(
            id=row["id"],
            project_id=row["project_id"],
            as_of_date=row["as_of_date"],
            fact_packet_hash=row["fact_packet_hash"],
            model=row["model"],
            ai_attention_level=row["ai_attention_level"],
            hard_alert_level=row["hard_alert_level"],
            noise_reduction_note=row["noise_reduction_note"],
            root_cause_hypotheses=json.loads(row["root_cause_hypotheses_json"] or "[]"),
            unadjusted_outlook=json.loads(row["unadjusted_outlook_json"] or "[]"),
            tailored_actions=json.loads(row["tailored_actions_json"] or "{}"),
            raw_summary=row["raw_summary"],
            created_at=row["created_at"],
        )

    @classmethod
    def get_by_hash(
        cls, conn: sqlite3.Connection, project_id: int, fact_packet_hash: str
    ) -> Optional[AITriageReport]:
        row = conn.execute(
            """
            SELECT * FROM ai_triage_reports
            WHERE project_id = ? AND fact_packet_hash = ?
            ORDER BY id DESC LIMIT 1
            """,
            (project_id, fact_packet_hash),
        ).fetchone()
        return cls._from_row(row) if row else None

    @classmethod
    def get_latest(cls, conn: sqlite3.Connection, project_id: int) -> Optional[AITriageReport]:
        row = conn.execute(
            "SELECT * FROM ai_triage_reports WHERE project_id = ? ORDER BY id DESC LIMIT 1",
            (project_id,),
        ).fetchone()
        return cls._from_row(row) if row else None

    @classmethod
    def map_latest_by_project(cls, conn: sqlite3.Connection) -> Dict[int, AITriageReport]:
        rows = conn.execute(
            """
            SELECT r.* FROM ai_triage_reports r
            INNER JOIN (
                SELECT project_id, MAX(id) AS max_id
                FROM ai_triage_reports
                GROUP BY project_id
            ) latest ON r.id = latest.max_id
            """
        ).fetchall()
        return {int(r["project_id"]): cls._from_row(r) for r in rows}

    @classmethod
    def save(cls, conn: sqlite3.Connection, report: AITriageReport) -> AITriageReport:
        ts = now_iso()
        cur = conn.execute(
            """
            INSERT INTO ai_triage_reports (
                project_id, as_of_date, fact_packet_hash, model,
                ai_attention_level, hard_alert_level, noise_reduction_note,
                root_cause_hypotheses_json, unadjusted_outlook_json, tailored_actions_json,
                raw_summary, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                report.project_id,
                report.as_of_date,
                report.fact_packet_hash,
                report.model,
                report.ai_attention_level,
                report.hard_alert_level,
                report.noise_reduction_note,
                json.dumps(report.root_cause_hypotheses or [], ensure_ascii=False),
                json.dumps(report.unadjusted_outlook or [], ensure_ascii=False),
                json.dumps(report.tailored_actions or {}, ensure_ascii=False),
                report.raw_summary,
                ts,
            ),
        )
        new_id = int(cur.lastrowid)
        row = conn.execute("SELECT * FROM ai_triage_reports WHERE id = ?", (new_id,)).fetchone()
        return cls._from_row(row)


class CompiledRuleRepo:
    """运行态 AI 编译并人工批准的本体规则 AST 持久化仓储。"""

    @staticmethod
    def _from_row(row: sqlite3.Row) -> CompiledOntologyRule:
        return CompiledOntologyRule(
            id=row["id"],
            rule_id=row["rule_id"],
            rule_name=row["rule_name"],
            source_text_hash=row["source_text_hash"],
            object_id=row["object_id"],
            match_when=row["match_when"],
            ast_json=json.loads(row["ast_json"] or "{}"),
            explanation=row["explanation"],
            status=row["status"],
            compiled_by=row["compiled_by"],
            model_name=row["model_name"],
            dry_run_summary=json.loads(row["dry_run_summary_json"] or "{}"),
            approved_by=row["approved_by"],
            approved_at=row["approved_at"],
            created_at=row["created_at"],
            updated_at=row["updated_at"],
        )

    @classmethod
    def get_active(cls, conn: sqlite3.Connection, rule_id: str) -> Optional[CompiledOntologyRule]:
        row = conn.execute(
            """
            SELECT * FROM compiled_ontology_rules
            WHERE rule_id = ? AND status = 'active'
            ORDER BY id DESC LIMIT 1
            """,
            (rule_id,),
        ).fetchone()
        return cls._from_row(row) if row else None

    @classmethod
    def list_active_map(cls, conn: sqlite3.Connection) -> Dict[str, CompiledOntologyRule]:
        rows = conn.execute(
            """
            SELECT r.* FROM compiled_ontology_rules r
            INNER JOIN (
                SELECT rule_id, MAX(id) AS max_id
                FROM compiled_ontology_rules
                WHERE status = 'active'
                GROUP BY rule_id
            ) latest ON r.id = latest.max_id
            """
        ).fetchall()
        return {str(r["rule_id"]): cls._from_row(r) for r in rows}

    @classmethod
    def list_all(cls, conn: sqlite3.Connection) -> List[CompiledOntologyRule]:
        rows = conn.execute(
            "SELECT * FROM compiled_ontology_rules ORDER BY updated_at DESC, id DESC"
        ).fetchall()
        return [cls._from_row(r) for r in rows]

    @classmethod
    def activate(
        cls,
        conn: sqlite3.Connection,
        rule: CompiledOntologyRule,
        operator: str,
        reason: str = "批准并启用运行态编译规则",
    ) -> CompiledOntologyRule:
        ts = now_iso()
        prev = cls.get_active(conn, rule.rule_id)
        before = prev.to_dict() if prev else {}
        if prev:
            conn.execute(
                "UPDATE compiled_ontology_rules SET status = 'disabled', updated_at = ? WHERE rule_id = ? AND status = 'active'",
                (ts, rule.rule_id),
            )
        cur = conn.execute(
            """
            INSERT INTO compiled_ontology_rules (
                rule_id, rule_name, source_text_hash, object_id, match_when,
                ast_json, explanation, status, compiled_by, model_name,
                dry_run_summary_json, approved_by, approved_at, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                rule.rule_id,
                rule.rule_name,
                rule.source_text_hash,
                rule.object_id,
                rule.match_when if rule.match_when in ("true", "false") else "true",
                json.dumps(rule.ast_json or {}, ensure_ascii=False),
                rule.explanation or "",
                rule.compiled_by or operator,
                rule.model_name or "",
                json.dumps(rule.dry_run_summary or {}, ensure_ascii=False),
                operator,
                ts,
                ts,
                ts,
            ),
        )
        new_id = int(cur.lastrowid)
        row = conn.execute("SELECT * FROM compiled_ontology_rules WHERE id = ?", (new_id,)).fetchone()
        created = cls._from_row(row)
        AuditRepo.write(
            conn,
            None,
            "CompiledOntologyRule",
            new_id,
            "ACTIVATE_COMPILED_RULE",
            operator,
            reason,
            before,
            created.to_dict(),
        )
        return created

    @classmethod
    def disable(
        cls,
        conn: sqlite3.Connection,
        rule_id: str,
        operator: str,
        reason: str = "停用运行态编译规则",
    ) -> Optional[CompiledOntologyRule]:
        prev = cls.get_active(conn, rule_id)
        if not prev:
            return None
        ts = now_iso()
        conn.execute(
            "UPDATE compiled_ontology_rules SET status = 'disabled', updated_at = ? WHERE rule_id = ? AND status = 'active'",
            (ts, rule_id),
        )
        row = conn.execute("SELECT * FROM compiled_ontology_rules WHERE id = ?", (prev.id,)).fetchone()
        disabled = cls._from_row(row)
        AuditRepo.write(
            conn,
            None,
            "CompiledOntologyRule",
            prev.id,
            "DISABLE_COMPILED_RULE",
            operator,
            reason,
            prev.to_dict(),
            disabled.to_dict(),
        )
        return disabled
