"""可配置管理字段仓储（支持项目管理部动态增删改字段与适用范围）。"""

from __future__ import annotations

import json
import sqlite3
from typing import Any, Dict, List, Optional

from pmp.domain.config import DEFAULT_MANAGEMENT_FIELDS
from pmp.domain.models import FieldDefinition
from pmp.infra.database import now_iso


class FieldDefRepo:
    @staticmethod
    def _from_row(row: sqlite3.Row) -> FieldDefinition:
        return FieldDefinition(
            id=row["id"],
            field_key=row["field_key"],
            label=row["label"],
            field_type=row["field_type"],
            options=json.loads(row["options_json"] or "[]"),
            applicable_business_types=json.loads(row["applicable_business_types_json"] or "[]"),
            applicable_scale_levels=json.loads(row["applicable_scale_levels_json"] or "[]"),
            required_stage=row["required_stage"],
            show_in_list=bool(row["show_in_list"]),
            sort_order=int(row["sort_order"]),
            is_active=bool(row["is_active"]),
            created_at=row["created_at"],
        )

    @classmethod
    def list_all(cls, conn: sqlite3.Connection, active_only: bool = False) -> List[FieldDefinition]:
        where = "WHERE is_active = 1" if active_only else ""
        rows = conn.execute(f"SELECT * FROM field_definitions {where} ORDER BY sort_order ASC, id ASC").fetchall()
        return [cls._from_row(r) for r in rows]

    @classmethod
    def get(cls, conn: sqlite3.Connection, field_id: int) -> Optional[FieldDefinition]:
        row = conn.execute("SELECT * FROM field_definitions WHERE id = ?", (field_id,)).fetchone()
        return cls._from_row(row) if row else None

    @classmethod
    def create(cls, conn: sqlite3.Connection, fd: FieldDefinition) -> FieldDefinition:
        ts = now_iso()
        cur = conn.execute(
            """
            INSERT INTO field_definitions (
                field_key, label, field_type, options_json,
                applicable_business_types_json, applicable_scale_levels_json,
                required_stage, show_in_list, sort_order, is_active, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                fd.field_key.strip(),
                fd.label.strip(),
                fd.field_type,
                json.dumps(fd.options, ensure_ascii=False),
                json.dumps(fd.applicable_business_types, ensure_ascii=False),
                json.dumps(fd.applicable_scale_levels, ensure_ascii=False),
                fd.required_stage,
                int(bool(fd.show_in_list)),
                int(fd.sort_order),
                int(bool(fd.is_active)),
                ts,
            ),
        )
        created = cls.get(conn, int(cur.lastrowid))
        assert created is not None
        return created

    @classmethod
    def update(cls, conn: sqlite3.Connection, field_id: int, updates: Dict[str, Any]) -> FieldDefinition:
        existing = cls.get(conn, field_id)
        if not existing:
            raise KeyError(f"管理字段 ID {field_id} 不存在")
        merged = existing.to_dict()
        merged.update(updates)
        conn.execute(
            """
            UPDATE field_definitions
            SET label = ?, field_type = ?, options_json = ?,
                applicable_business_types_json = ?, applicable_scale_levels_json = ?,
                required_stage = ?, show_in_list = ?, sort_order = ?, is_active = ?
            WHERE id = ?
            """,
            (
                str(merged["label"]).strip(),
                str(merged["field_type"]),
                json.dumps(merged["options"] or [], ensure_ascii=False),
                json.dumps(merged["applicable_business_types"] or [], ensure_ascii=False),
                json.dumps(merged["applicable_scale_levels"] or [], ensure_ascii=False),
                str(merged["required_stage"]),
                int(bool(merged["show_in_list"])),
                int(merged["sort_order"]),
                int(bool(merged["is_active"])),
                field_id,
            ),
        )
        updated = cls.get(conn, field_id)
        assert updated is not None
        return updated

    @staticmethod
    def delete(conn: sqlite3.Connection, field_id: int) -> None:
        conn.execute("DELETE FROM field_definitions WHERE id = ?", (field_id,))

    @classmethod
    def seed_defaults(cls, conn: sqlite3.Connection) -> int:
        cnt = int(conn.execute("SELECT COUNT(*) AS cnt FROM field_definitions").fetchone()["cnt"])
        if cnt > 0:
            return 0
        for item in DEFAULT_MANAGEMENT_FIELDS:
            cls.create(
                conn,
                FieldDefinition(
                    id=None,
                    field_key=str(item["field_key"]),
                    label=str(item["label"]),
                    field_type=str(item["field_type"]),
                    options=list(item["options"]),  # type: ignore[arg-type]
                    applicable_business_types=list(item["applicable_business_types"]),  # type: ignore[arg-type]
                    applicable_scale_levels=list(item["applicable_scale_levels"]),  # type: ignore[arg-type]
                    required_stage=str(item["required_stage"]),
                    show_in_list=bool(item["show_in_list"]),
                    sort_order=int(item["sort_order"]),  # type: ignore[arg-type]
                ),
            )
        return len(DEFAULT_MANAGEMENT_FIELDS)
