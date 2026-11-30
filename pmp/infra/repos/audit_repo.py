"""审计日志仓储。"""

from __future__ import annotations

import json
import sqlite3
from typing import Any, Dict, List, Optional

from pmp.domain.models import AuditLog
from pmp.infra.database import now_iso


class AuditRepo:
    @staticmethod
    def _from_row(row: sqlite3.Row) -> AuditLog:
        return AuditLog(
            id=row["id"],
            project_id=row["project_id"],
            entity_type=row["entity_type"],
            entity_id=row["entity_id"],
            action=row["action"],
            operator=row["operator"],
            reason=row["reason"],
            before_state=json.loads(row["before_json"] or "{}"),
            after_state=json.loads(row["after_json"] or "{}"),
            created_at=row["created_at"],
        )

    @staticmethod
    def write(
        conn: sqlite3.Connection,
        project_id: Optional[int],
        entity_type: str,
        entity_id: Optional[int],
        action: str,
        operator: str,
        reason: str = "",
        before_state: Optional[Dict[str, Any]] = None,
        after_state: Optional[Dict[str, Any]] = None,
    ) -> int:
        cur = conn.execute(
            """
            INSERT INTO audit_logs (
                project_id, entity_type, entity_id, action, operator, reason,
                before_json, after_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                project_id,
                entity_type,
                entity_id,
                action,
                operator or "系统",
                reason or "",
                json.dumps(before_state or {}, ensure_ascii=False),
                json.dumps(after_state or {}, ensure_ascii=False),
                now_iso(),
            ),
        )
        return int(cur.lastrowid)

    @classmethod
    def list(cls, conn: sqlite3.Connection, project_id: Optional[int] = None, limit: int = 80) -> List[AuditLog]:
        if project_id is not None:
            rows = conn.execute(
                "SELECT * FROM audit_logs WHERE project_id = ? ORDER BY id DESC LIMIT ?",
                (project_id, limit),
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
        return [cls._from_row(r) for r in rows]
