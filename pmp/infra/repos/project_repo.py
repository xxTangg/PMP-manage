"""项目主档仓储。"""

from __future__ import annotations

import json
import sqlite3
from typing import Any, Dict, List, Optional

from pmp.domain.config import DEFAULT_ARCHIVE_CHECKLIST
from pmp.domain.models import Project
from pmp.infra.database import now_iso
from pmp.infra.repos.audit_repo import AuditRepo


class ProjectRepo:
    @staticmethod
    def _from_row(row: sqlite3.Row) -> Project:
        return Project(
            id=row["id"],
            project_code=row["project_code"],
            name=row["name"],
            source=row["source"],
            decision_type=row["decision_type"],
            scale_level=row["scale_level"],
            business_type=row["business_type"],
            contract_amount=row["contract_amount"],
            target_margin_rate=row["target_margin_rate"],
            project_manager=row["project_manager"],
            branch=row["branch"],
            status=row["status"],
            created_at=row["created_at"],
            updated_at=row["updated_at"],
        )

    @staticmethod
    def count(conn: sqlite3.Connection) -> int:
        return int(conn.execute("SELECT COUNT(*) AS cnt FROM projects").fetchone()["cnt"])

    @classmethod
    def list_all(cls, conn: sqlite3.Connection) -> List[Project]:
        rows = conn.execute("SELECT * FROM projects ORDER BY id DESC").fetchall()
        return [cls._from_row(r) for r in rows]

    @classmethod
    def get(cls, conn: sqlite3.Connection, project_id: int) -> Optional[Project]:
        row = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
        return cls._from_row(row) if row else None

    @classmethod
    def create(cls, conn: sqlite3.Connection, project: Project, operator: str, reason: str = "项目建档") -> Project:
        ts = now_iso()
        cur = conn.execute(
            """
            INSERT INTO projects (
                project_code, name, source, decision_type, scale_level, business_type,
                contract_amount, target_margin_rate, project_manager, branch, status,
                created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                project.project_code.strip(),
                project.name.strip(),
                project.source,
                project.decision_type,
                project.scale_level,
                project.business_type,
                float(project.contract_amount),
                float(project.target_margin_rate),
                project.project_manager.strip(),
                project.branch,
                project.status,
                ts,
                ts,
            ),
        )
        project_id = int(cur.lastrowid)
        conn.execute(
            """
            INSERT INTO settlement_and_closeout (
                project_id, archive_checklist_json, updated_by, updated_at
            ) VALUES (?, ?, ?, ?)
            """,
            (project_id, json.dumps(DEFAULT_ARCHIVE_CHECKLIST, ensure_ascii=False), operator, ts),
        )
        project.id = project_id
        project.created_at = ts
        project.updated_at = ts
        AuditRepo.write(conn, project_id, "Project", project_id, "CREATE_PROJECT", operator, reason, {}, project.to_dict())
        return project

    @classmethod
    def update(
        cls,
        conn: sqlite3.Connection,
        project_id: int,
        updates: Dict[str, Any],
        operator: str,
        reason: str,
        action: str = "UPDATE_PROJECT",
    ) -> Project:
        existing = cls.get(conn, project_id)
        if not existing:
            raise KeyError(f"项目 ID {project_id} 不存在")
        before = existing.to_dict()
        ts = now_iso()
        allowed = {
            "project_code", "name", "source", "decision_type", "scale_level",
            "business_type", "contract_amount", "target_margin_rate",
            "project_manager", "branch", "status",
        }
        clauses, params = [], []
        for k, v in updates.items():
            if k in allowed:
                clauses.append(f"{k} = ?")
                params.append(v)
        clauses.append("updated_at = ?")
        params.extend([ts, project_id])
        conn.execute(f"UPDATE projects SET {', '.join(clauses)} WHERE id = ?", params)
        updated = cls.get(conn, project_id)
        assert updated is not None
        AuditRepo.write(conn, project_id, "Project", project_id, action, operator, reason, before, updated.to_dict())
        return updated
