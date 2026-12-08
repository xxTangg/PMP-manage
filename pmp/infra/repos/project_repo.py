"""项目主档仓储（支持附件 3/4 核心字段、满意度评分与 custom_fields）。"""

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
        keys = set(row.keys())
        return Project(
            id=row["id"],
            project_code=row["project_code"],
            opportunity_code=row["opportunity_code"] if "opportunity_code" in keys else "",
            contract_no=row["contract_no"] if "contract_no" in keys else "",
            initiation_basis=row["initiation_basis"] if "initiation_basis" in keys else "",
            name=row["name"],
            customer_name=row["customer_name"] if "customer_name" in keys else "",
            source=row["source"],
            decision_type=row["decision_type"],
            scale_level=row["scale_level"],
            business_type=row["business_type"],
            contract_amount=row["contract_amount"],
            contract_amount_excl_tax=row["contract_amount_excl_tax"] if "contract_amount_excl_tax" in keys else 0.0,
            bid_budget=row["bid_budget"],
            contract_signed_date=row["contract_signed_date"],
            formal_initiation_date=row["formal_initiation_date"],
            target_margin_rate=row["target_margin_rate"],
            project_manager=row["project_manager"],
            sales_owner=row["sales_owner"] if "sales_owner" in keys else "",
            tech_owner=row["tech_owner"] if "tech_owner" in keys else "",
            branch=row["branch"],
            start_date=row["start_date"] if "start_date" in keys else "",
            end_date=row["end_date"] if "end_date" in keys else "",
            is_confidential=bool(row["is_confidential"]) if "is_confidential" in keys else False,
            confidential_approved=bool(row["confidential_approved"]) if "confidential_approved" in keys else False,
            low_margin_approved=bool(row["low_margin_approved"]) if "low_margin_approved" in keys else False,
            satisfaction_score=row["satisfaction_score"] if "satisfaction_score" in keys else None,
            custom_fields=json.loads(row["custom_fields_json"] or "{}") if "custom_fields_json" in keys else {},
            program_group=row["program_group"] if "program_group" in keys else "",
            status=row["status"],
            created_at=row["created_at"],
            updated_at=row["updated_at"],
            data_as_of=row["data_as_of"] if "data_as_of" in keys else "",
            last_import_batch_id=row["last_import_batch_id"] if "last_import_batch_id" in keys else None,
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
    def find_by_code_or_name(cls, conn: sqlite3.Connection, project_code: str = "", name: str = "") -> Optional[Project]:
        code = (project_code or "").strip()
        if code:
            row = conn.execute("SELECT * FROM projects WHERE project_code = ? LIMIT 1", (code,)).fetchone()
            if row:
                return cls._from_row(row)
        nm = (name or "").strip()
        if nm:
            row = conn.execute(
                "SELECT * FROM projects WHERE name = ? AND (? = '' OR project_code = '') LIMIT 2",
                (nm, code),
            ).fetchall()
            if len(row) > 1:
                raise ValueError(f"项目名称「{nm}」存在同名项目，请填写准确的项目编号。")
            if row:
                return cls._from_row(row[0])
        return None

    @classmethod
    def create(cls, conn: sqlite3.Connection, project: Project, operator: str, reason: str = "项目建档") -> Project:
        ts = now_iso()
        cur = conn.execute(
            """
            INSERT INTO projects (
                project_code, opportunity_code, contract_no, initiation_basis,
                name, customer_name, source, decision_type, scale_level, business_type,
                contract_amount, contract_amount_excl_tax, bid_budget, contract_signed_date, formal_initiation_date, target_margin_rate,
                project_manager, sales_owner, tech_owner, branch,
                start_date, end_date, is_confidential, confidential_approved,
                low_margin_approved, satisfaction_score, custom_fields_json,
                program_group, status, created_at, updated_at, data_as_of, last_import_batch_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                project.project_code.strip(),
                project.opportunity_code.strip(),
                project.contract_no.strip(),
                project.initiation_basis.strip(),
                project.name.strip(),
                project.customer_name.strip(),
                project.source,
                project.decision_type,
                project.scale_level,
                project.business_type,
                float(project.contract_amount),
                float(project.contract_amount_excl_tax),
                project.bid_budget,
                project.contract_signed_date,
                project.formal_initiation_date,
                float(project.target_margin_rate),
                project.project_manager.strip(),
                project.sales_owner.strip(),
                project.tech_owner.strip(),
                project.branch,
                project.start_date.strip(),
                project.end_date.strip(),
                int(bool(project.is_confidential)),
                int(bool(project.confidential_approved)),
                int(bool(project.low_margin_approved)),
                project.satisfaction_score,
                json.dumps(project.custom_fields or {}, ensure_ascii=False),
                (project.program_group or "").strip(),
                project.status,
                ts,
                ts,
                project.data_as_of or "",
                project.last_import_batch_id,
            ),
        )
        project_id = int(cur.lastrowid)
        # 若未指定商机编号，自动生成标准商机立项编号（附件 3）
        if not project.opportunity_code.strip():
            opp_code = f"SJ-{ts[:4]}-{project_id:04d}"
            conn.execute("UPDATE projects SET opportunity_code = ? WHERE id = ?", (opp_code, project_id))
            project.opportunity_code = opp_code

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
            "project_code", "opportunity_code", "contract_no", "initiation_basis",
            "name", "customer_name", "source", "decision_type", "scale_level",
            "business_type", "contract_amount", "contract_amount_excl_tax",
            "bid_budget", "contract_signed_date", "formal_initiation_date", "target_margin_rate", "project_manager", "sales_owner", "tech_owner",
            "branch", "start_date", "end_date", "is_confidential",
            "confidential_approved", "low_margin_approved", "satisfaction_score", "program_group", "status",
            "data_as_of", "last_import_batch_id",
        }
        clauses, params = [], []
        for k, v in updates.items():
            if k == "custom_fields" and isinstance(v, dict):
                merged_cf = dict(existing.custom_fields or {})
                merged_cf.update(v)
                clauses.append("custom_fields_json = ?")
                params.append(json.dumps(merged_cf, ensure_ascii=False))
            elif k in allowed:
                clauses.append(f"{k} = ?")
                if k in ("is_confidential", "confidential_approved", "low_margin_approved"):
                    params.append(int(bool(v)))
                else:
                    params.append(v)
        clauses.append("updated_at = ?")
        params.extend([ts, project_id])
        conn.execute(f"UPDATE projects SET {', '.join(clauses)} WHERE id = ?", params)
        updated = cls.get(conn, project_id)
        assert updated is not None
        AuditRepo.write(conn, project_id, "Project", project_id, action, operator, reason, before, updated.to_dict())
        return updated

    @classmethod
    def delete(cls, conn: sqlite3.Connection, project_id: int, operator: str, reason: str = "删除误建商机项目") -> None:
        existing = cls.get(conn, project_id)
        if not existing:
            raise KeyError(f"项目 ID {project_id} 不存在")
        before = existing.to_dict()
        conn.execute("DELETE FROM project_snapshots WHERE project_id = ?", (project_id,))
        conn.execute("DELETE FROM baseline_plans WHERE project_id = ?", (project_id,))
        conn.execute("DELETE FROM settlement_and_closeout WHERE project_id = ?", (project_id,))
        conn.execute("DELETE FROM projects WHERE id = ?", (project_id,))
        AuditRepo.write(conn, None, "Project", project_id, "DELETE_OPPORTUNITY_PROJECT", operator, reason, before, {})
