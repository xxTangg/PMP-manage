"""Excel 导入批次与可复用字段映射配置仓储。"""

from __future__ import annotations

import json
import sqlite3
from typing import Any, Dict, List, Optional

from pmp.domain.models import ImportBatch, MappingProfile
from pmp.infra.database import now_iso


class ImportRepo:
    @staticmethod
    def _batch_from_row(row: sqlite3.Row) -> ImportBatch:
        return ImportBatch(
            id=row["id"],
            filename=row["filename"],
            stored_path=row["stored_path"],
            file_hash=row["file_hash"],
            data_as_of=row["data_as_of"],
            amount_unit=row["amount_unit"],
            amount_scope=row["amount_scope"],
            data_source_trust=row["data_source_trust"],
            sheet_names=json.loads(row["sheet_names_json"] or "[]"),
            mapping_used=json.loads(row["mapping_used_json"] or "{}"),
            project_ids=json.loads(row["project_ids_json"] or "[]"),
            summary=json.loads(row["summary_json"] or "{}"),
            operator=row["operator"],
            created_at=row["created_at"],
        )

    @staticmethod
    def _profile_from_row(row: sqlite3.Row) -> MappingProfile:
        return MappingProfile(
            id=row["id"],
            profile_key=row["profile_key"],
            project_id=row["project_id"],
            sheet_mappings=json.loads(row["sheet_mappings_json"] or "{}"),
            amount_unit=row["amount_unit"],
            amount_scope=row["amount_scope"],
            updated_at=row["updated_at"],
        )

    @classmethod
    def create_batch(cls, conn: sqlite3.Connection, batch: ImportBatch) -> ImportBatch:
        ts = now_iso()
        cur = conn.execute(
            """
            INSERT INTO import_batches (
                filename, stored_path, file_hash, data_as_of, amount_unit, amount_scope,
                data_source_trust, sheet_names_json, mapping_used_json, project_ids_json, summary_json, operator, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                batch.filename,
                batch.stored_path,
                batch.file_hash,
                batch.data_as_of,
                batch.amount_unit,
                batch.amount_scope,
                batch.data_source_trust,
                json.dumps(batch.sheet_names or [], ensure_ascii=False),
                json.dumps(batch.mapping_used or {}, ensure_ascii=False),
                json.dumps(batch.project_ids or [], ensure_ascii=False),
                json.dumps(batch.summary or {}, ensure_ascii=False),
                batch.operator,
                ts,
            ),
        )
        bid = int(cur.lastrowid)
        return cls._batch_from_row(conn.execute("SELECT * FROM import_batches WHERE id = ?", (bid,)).fetchone())

    @classmethod
    def get_batch(cls, conn: sqlite3.Connection, batch_id: int) -> Optional[ImportBatch]:
        row = conn.execute("SELECT * FROM import_batches WHERE id = ?", (batch_id,)).fetchone()
        return cls._batch_from_row(row) if row else None

    @classmethod
    def list_batches(cls, conn: sqlite3.Connection, limit: int = 30) -> List[ImportBatch]:
        rows = conn.execute("SELECT * FROM import_batches ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
        return [cls._batch_from_row(r) for r in rows]

    @classmethod
    def upsert_mapping_profile(
        cls,
        conn: sqlite3.Connection,
        profile_key: str,
        project_id: Optional[int],
        sheet_mappings: Dict[str, Any],
        amount_unit: str = "元",
        amount_scope: str = "cumulative",
    ) -> MappingProfile:
        ts = now_iso()
        existing = conn.execute("SELECT * FROM mapping_profiles WHERE profile_key = ?", (profile_key,)).fetchone()
        if existing:
            conn.execute(
                """
                UPDATE mapping_profiles
                SET project_id = ?, sheet_mappings_json = ?, amount_unit = ?, amount_scope = ?, updated_at = ?
                WHERE profile_key = ?
                """,
                (project_id, json.dumps(sheet_mappings, ensure_ascii=False), amount_unit, amount_scope, ts, profile_key),
            )
        else:
            conn.execute(
                """
                INSERT INTO mapping_profiles (
                    profile_key, project_id, sheet_mappings_json, amount_unit, amount_scope, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?)
                """,
                (profile_key, project_id, json.dumps(sheet_mappings, ensure_ascii=False), amount_unit, amount_scope, ts),
            )
        row = conn.execute("SELECT * FROM mapping_profiles WHERE profile_key = ?", (profile_key,)).fetchone()
        return cls._profile_from_row(row)

    @classmethod
    def get_mapping_profile(cls, conn: sqlite3.Connection, profile_key: str) -> Optional[MappingProfile]:
        row = conn.execute("SELECT * FROM mapping_profiles WHERE profile_key = ?", (profile_key,)).fetchone()
        return cls._profile_from_row(row) if row else None
