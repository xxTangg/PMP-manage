"""合同、制度节点证据、业务关系边与 AI 线索仓储。"""

from __future__ import annotations

import sqlite3
from collections import defaultdict
from typing import Dict, List, Optional

from pmp.domain.models import Contract, EntityLink, EvidenceItem, ExtractedClue
from pmp.domain.rules import determine_scale_level
from pmp.infra.database import now_iso
from pmp.infra.repos.audit_repo import AuditRepo
from pmp.infra.repos.project_repo import ProjectRepo


def sync_project_contract_amount(
    conn: sqlite3.Connection,
    project_id: int,
    operator: str,
    reason: str = "同步合同台账金额至项目主档",
) -> None:
    """以生效主合同与补充协议台账为准，同步项目主档 contract_amount、scale_level 及签署信息。"""
    proj = ProjectRepo.get(conn, project_id)
    if not proj:
        return
    rows = conn.execute(
        """
        SELECT contract_no, contract_type, amount, amount_excl_tax, signed_date
        FROM contracts
        WHERE project_id = ? AND contract_type IN ('主合同', '补充协议') AND status != '已终止'
        ORDER BY id ASC
        """,
        (project_id,),
    ).fetchall()
    if not rows:
        return
    sum_amt = round(sum(float(r["amount"] or 0.0) for r in rows), 2)
    sum_excl = round(sum(float(r["amount_excl_tax"] or 0.0) for r in rows), 2)
    updates: Dict[str, object] = {}
    if sum_amt > 0 and abs(sum_amt - round(float(proj.contract_amount or 0.0), 2)) > 0.005:
        updates["contract_amount"] = sum_amt
        new_scale = determine_scale_level(sum_amt)
        if new_scale != proj.scale_level:
            updates["scale_level"] = new_scale
    if sum_excl > 0 and abs(sum_excl - round(float(proj.contract_amount_excl_tax or 0.0), 2)) > 0.005:
        updates["contract_amount_excl_tax"] = sum_excl
    main_contracts = [r for r in rows if r["contract_type"] == "主合同"]
    if main_contracts:
        mc = main_contracts[0]
        mc_no = str(mc["contract_no"] or "").strip()
        if mc_no and not (proj.contract_no or "").strip():
            updates["contract_no"] = mc_no
    if updates:
        ProjectRepo.update(conn, project_id, updates, operator=operator, reason=reason)


class ContractRepo:
    @staticmethod
    def _from_row(row: sqlite3.Row) -> Contract:
        return Contract(
            id=row["id"],
            project_id=row["project_id"],
            contract_no=row["contract_no"],
            contract_type=row["contract_type"],
            title=row["title"],
            counterparty=row["counterparty"],
            amount=float(row["amount"] or 0.0),
            amount_excl_tax=float(row["amount_excl_tax"] or 0.0),
            signed_date=row["signed_date"],
            effective_date=row["effective_date"],
            status=row["status"],
            payment_terms_summary=row["payment_terms_summary"],
            oa_ref=row["oa_ref"],
            source_ref=row["source_ref"],
            created_at=row["created_at"],
            updated_at=row["updated_at"],
        )

    @classmethod
    def get(cls, conn: sqlite3.Connection, contract_id: int) -> Optional[Contract]:
        row = conn.execute("SELECT * FROM contracts WHERE id = ?", (contract_id,)).fetchone()
        return cls._from_row(row) if row else None

    @classmethod
    def list_by_project(cls, conn: sqlite3.Connection, project_id: int) -> List[Contract]:
        rows = conn.execute(
            "SELECT * FROM contracts WHERE project_id = ? ORDER BY id ASC",
            (project_id,),
        ).fetchall()
        return [cls._from_row(r) for r in rows]

    @classmethod
    def group_all_by_project(cls, conn: sqlite3.Connection) -> Dict[int, List[Contract]]:
        grouped: Dict[int, List[Contract]] = defaultdict(list)
        rows = conn.execute("SELECT * FROM contracts ORDER BY id ASC").fetchall()
        for r in rows:
            item = cls._from_row(r)
            grouped[item.project_id].append(item)
        return grouped

    @classmethod
    def upsert(cls, conn: sqlite3.Connection, item: Contract, operator: str) -> Contract:
        ts = now_iso()
        existing = None
        if item.id:
            existing = cls.get(conn, item.id)
        elif item.contract_no.strip():
            row = conn.execute(
                "SELECT * FROM contracts WHERE project_id = ? AND contract_no = ?",
                (item.project_id, item.contract_no.strip()),
            ).fetchone()
            existing = cls._from_row(row) if row else None
        else:
            row = conn.execute(
                """
                SELECT * FROM contracts
                WHERE project_id = ? AND contract_type = ? AND title = ? AND counterparty = ?
                ORDER BY id ASC LIMIT 1
                """,
                (item.project_id, item.contract_type, item.title.strip(), item.counterparty.strip()),
            ).fetchone()
            existing = cls._from_row(row) if row else None

        if existing:
            before = existing.to_dict()
            new_excl = round(float(item.amount_excl_tax or 0.0), 2)
            eff_excl = new_excl if new_excl > 0 else round(float(existing.amount_excl_tax or 0.0), 2)
            conn.execute(
                """
                UPDATE contracts
                SET contract_no = ?, contract_type = ?, title = ?, counterparty = ?,
                    amount = ?, amount_excl_tax = ?, signed_date = ?, effective_date = ?,
                    status = ?, payment_terms_summary = ?, oa_ref = ?, source_ref = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    item.contract_no.strip() or existing.contract_no,
                    item.contract_type,
                    item.title.strip() or existing.title,
                    item.counterparty.strip() or existing.counterparty,
                    round(float(item.amount), 2),
                    eff_excl,
                    item.signed_date.strip() or existing.signed_date,
                    item.effective_date.strip() or existing.effective_date,
                    item.status or existing.status,
                    item.payment_terms_summary.strip() or existing.payment_terms_summary,
                    item.oa_ref.strip() or existing.oa_ref,
                    item.source_ref.strip() or existing.source_ref,
                    ts,
                    existing.id,
                ),
            )
            updated = cls.get(conn, int(existing.id))  # type: ignore[arg-type]
            assert updated is not None
            AuditRepo.write(
                conn, item.project_id, "Contract", updated.id, "UPDATE_CONTRACT",
                operator, f"更新合同 {updated.contract_no}", before, updated.to_dict(),
            )
            return updated

        cur = conn.execute(
            """
            INSERT INTO contracts (
                project_id, contract_no, contract_type, title, counterparty,
                amount, amount_excl_tax, signed_date, effective_date, status,
                payment_terms_summary, oa_ref, source_ref, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                item.project_id,
                item.contract_no.strip(),
                item.contract_type,
                item.title.strip(),
                item.counterparty.strip(),
                round(float(item.amount), 2),
                round(float(item.amount_excl_tax), 2),
                item.signed_date.strip(),
                item.effective_date.strip(),
                item.status,
                item.payment_terms_summary.strip(),
                item.oa_ref.strip(),
                item.source_ref.strip(),
                ts,
                ts,
            ),
        )
        cid = int(cur.lastrowid)
        created = cls.get(conn, cid)
        assert created is not None
        AuditRepo.write(
            conn, item.project_id, "Contract", cid, "CREATE_CONTRACT",
            operator, f"登记合同 {created.contract_no or created.title}", {}, created.to_dict(),
        )
        return created


class EvidenceRepo:
    @staticmethod
    def _from_row(row: sqlite3.Row) -> EvidenceItem:
        return EvidenceItem(
            id=row["id"],
            project_id=row["project_id"],
            stage_key=row["stage_key"],
            evidence_type=row["evidence_type"],
            check_key=row["check_key"],
            attachment_token=row["attachment_token"],
            attachment_name=row["attachment_name"],
            title=row["title"],
            verification_status=row["verification_status"],
            evidence_date=row["evidence_date"],
            related_milestone=row["related_milestone"],
            related_contract_no=row["related_contract_no"],
            oa_ref=row["oa_ref"],
            file_ref=row["file_ref"],
            note=row["note"],
            verified_by=row["verified_by"],
            verified_at=row["verified_at"],
            created_at=row["created_at"],
            updated_at=row["updated_at"],
        )

    @classmethod
    def get(cls, conn: sqlite3.Connection, evidence_id: int) -> Optional[EvidenceItem]:
        row = conn.execute("SELECT * FROM evidence_items WHERE id = ?", (evidence_id,)).fetchone()
        return cls._from_row(row) if row else None

    @classmethod
    def list_by_project(cls, conn: sqlite3.Connection, project_id: int) -> List[EvidenceItem]:
        rows = conn.execute(
            "SELECT * FROM evidence_items WHERE project_id = ? ORDER BY id ASC",
            (project_id,),
        ).fetchall()
        return [cls._from_row(r) for r in rows]

    @classmethod
    def group_all_by_project(cls, conn: sqlite3.Connection) -> Dict[int, List[EvidenceItem]]:
        grouped: Dict[int, List[EvidenceItem]] = defaultdict(list)
        rows = conn.execute("SELECT * FROM evidence_items ORDER BY id ASC").fetchall()
        for r in rows:
            item = cls._from_row(r)
            grouped[item.project_id].append(item)
        return grouped

    @classmethod
    def record(cls, conn: sqlite3.Connection, item: EvidenceItem, operator: str) -> EvidenceItem:
        ts = now_iso()
        verified = item.verification_status != "缺少证据待核实"
        cursor = conn.execute(
            """
            INSERT INTO evidence_items (
                project_id, stage_key, check_key, evidence_type, title, verification_status, evidence_date,
                related_milestone, related_contract_no, oa_ref, file_ref, attachment_token, attachment_name,
                note, verified_by, verified_at, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (item.project_id, item.stage_key, item.check_key, item.evidence_type, item.title,
             item.verification_status, item.evidence_date, item.related_milestone, item.related_contract_no,
             item.oa_ref, item.file_ref, item.attachment_token, item.attachment_name, item.note,
             operator if verified else "", ts if verified else "", ts, ts),
        )
        saved = cls.get(conn, int(cursor.lastrowid))
        assert saved is not None
        action = "VERIFY_EVIDENCE" if verified else "REGISTER_EVIDENCE"
        AuditRepo.write(conn, item.project_id, "EvidenceItem", saved.id, action,
                        operator, f"{saved.title}：{saved.verification_status}", {}, saved.to_dict())
        return saved


class EntityLinkRepo:
    @staticmethod
    def _from_row(row: sqlite3.Row) -> EntityLink:
        return EntityLink(
            id=row["id"],
            project_id=row["project_id"],
            src_type=row["src_type"],
            src_id=row["src_id"],
            rel_type=row["rel_type"],
            dst_type=row["dst_type"],
            dst_id=row["dst_id"],
            link_kind=row["link_kind"],
            ref_clause=row["ref_clause"],
            note=row["note"],
            created_at=row["created_at"],
        )

    @classmethod
    def list_by_project(cls, conn: sqlite3.Connection, project_id: int) -> List[EntityLink]:
        rows = conn.execute(
            "SELECT * FROM entity_links WHERE project_id = ? ORDER BY id ASC",
            (project_id,),
        ).fetchall()
        return [cls._from_row(r) for r in rows]

    @classmethod
    def group_all_by_project(cls, conn: sqlite3.Connection) -> Dict[int, List[EntityLink]]:
        grouped: Dict[int, List[EntityLink]] = defaultdict(list)
        rows = conn.execute("SELECT * FROM entity_links ORDER BY id ASC").fetchall()
        for r in rows:
            item = cls._from_row(r)
            grouped[item.project_id].append(item)
        return grouped

    @classmethod
    def create(cls, conn: sqlite3.Connection, item: EntityLink, operator: str) -> EntityLink:
        ts = now_iso()
        cur = conn.execute(
            """
            INSERT INTO entity_links (
                project_id, src_type, src_id, rel_type, dst_type, dst_id,
                link_kind, ref_clause, note, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                item.project_id,
                item.src_type,
                str(item.src_id),
                item.rel_type,
                item.dst_type,
                str(item.dst_id),
                item.link_kind,
                item.ref_clause,
                item.note,
                ts,
            ),
        )
        lid = int(cur.lastrowid)
        row = conn.execute("SELECT * FROM entity_links WHERE id = ?", (lid,)).fetchone()
        created = cls._from_row(row)
        AuditRepo.write(
            conn, item.project_id, "EntityLink", lid, "CREATE_ENTITY_LINK",
            operator, f"{created.src_type}:{created.src_id} -[{created.rel_type}]-> {created.dst_type}:{created.dst_id}",
            {}, created.to_dict(),
        )
        return created


class ClueRepo:
    @staticmethod
    def _from_row(row: sqlite3.Row) -> ExtractedClue:
        return ExtractedClue(
            id=row["id"],
            project_id=row["project_id"],
            source_doc_type=row["source_doc_type"],
            source_doc_name=row["source_doc_name"],
            clue_type=row["clue_type"],
            title=row["title"],
            content=row["content"],
            excerpt=row["excerpt"],
            suggested_stage_key=row["suggested_stage_key"],
            suggested_owner=row["suggested_owner"],
            suggested_due_date=row["suggested_due_date"],
            review_status=row["review_status"],
            reviewed_by=row["reviewed_by"],
            reviewed_at=row["reviewed_at"],
            review_note=row["review_note"],
            created_at=row["created_at"],
        )

    @classmethod
    def get(cls, conn: sqlite3.Connection, clue_id: int) -> Optional[ExtractedClue]:
        row = conn.execute("SELECT * FROM extracted_clues WHERE id = ?", (clue_id,)).fetchone()
        return cls._from_row(row) if row else None

    @classmethod
    def list_by_project(cls, conn: sqlite3.Connection, project_id: int) -> List[ExtractedClue]:
        rows = conn.execute(
            "SELECT * FROM extracted_clues WHERE project_id = ? ORDER BY id DESC",
            (project_id,),
        ).fetchall()
        return [cls._from_row(r) for r in rows]

    @classmethod
    def group_all_by_project(cls, conn: sqlite3.Connection) -> Dict[int, List[ExtractedClue]]:
        grouped: Dict[int, List[ExtractedClue]] = defaultdict(list)
        rows = conn.execute("SELECT * FROM extracted_clues ORDER BY id DESC").fetchall()
        for r in rows:
            item = cls._from_row(r)
            grouped[item.project_id].append(item)
        return grouped

    @classmethod
    def create(cls, conn: sqlite3.Connection, item: ExtractedClue, operator: str) -> ExtractedClue:
        ts = now_iso()
        cur = conn.execute(
            """
            INSERT INTO extracted_clues (
                project_id, source_doc_type, source_doc_name, clue_type, title,
                content, excerpt, suggested_stage_key, suggested_owner, suggested_due_date,
                review_status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                item.project_id,
                item.source_doc_type,
                item.source_doc_name,
                item.clue_type,
                item.title,
                item.content,
                item.excerpt,
                item.suggested_stage_key,
                item.suggested_owner,
                item.suggested_due_date,
                item.review_status or "待核实",
                ts,
            ),
        )
        cid = int(cur.lastrowid)
        created = cls.get(conn, cid)
        assert created is not None
        AuditRepo.write(
            conn, item.project_id, "ExtractedClue", cid, "CREATE_CLUE",
            operator, f"登记线索 {created.title}", {}, created.to_dict(),
        )
        return created

    @classmethod
    def review(
        cls, conn: sqlite3.Connection, clue_id: int, review_status: str, operator: str, review_note: str = ""
    ) -> ExtractedClue:
        existing = cls.get(conn, clue_id)
        if not existing:
            raise KeyError(f"线索 ID {clue_id} 不存在")
        before = existing.to_dict()
        ts = now_iso()
        conn.execute(
            "UPDATE extracted_clues SET review_status = ?, reviewed_by = ?, reviewed_at = ?, review_note = ? WHERE id = ?",
            (review_status, operator, ts, review_note, clue_id),
        )
        updated = cls.get(conn, clue_id)
        assert updated is not None
        AuditRepo.write(
            conn, updated.project_id, "ExtractedClue", clue_id, "REVIEW_CLUE",
            operator, f"复核线索 -> {review_status}", before, updated.to_dict(),
        )
        return updated
