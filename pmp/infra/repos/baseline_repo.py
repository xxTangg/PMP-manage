"""基线计划与版本快照仓储。"""

from __future__ import annotations

import json
import sqlite3
from typing import Any, Dict, List, Optional

from pmp.domain.models import BaselinePlan
from pmp.infra.database import now_iso
from pmp.infra.repos.audit_repo import AuditRepo


class BaselineRepo:
    @staticmethod
    def _from_row(row: sqlite3.Row) -> BaselinePlan:
        keys = row.keys()
        return BaselinePlan(
            id=row["id"],
            project_id=row["project_id"],
            version=row["version"],
            is_current=bool(row["is_current"]),
            labor_budget=row["labor_budget"],
            subcontract_budget=row["subcontract_budget"],
            procurement_budget=row["procurement_budget"],
            travel_special_budget=row["travel_special_budget"],
            indirect_tax_budget=row["indirect_tax_budget"],
            total_target_cost=row["total_target_cost"],
            planned_duration_days=row["planned_duration_days"],
            actual_elapsed_days=row["actual_elapsed_days"],
            etc_cost=row["etc_cost"] if "etc_cost" in keys else 0.0,
            milestones=json.loads(row["milestones_json"] or "[]"),
            payment_plan=json.loads(row["payment_plan_json"] or "[]"),
            change_reason=row["change_reason"],
            created_by=row["created_by"],
            created_at=row["created_at"],
        )

    @classmethod
    def list_by_project(cls, conn: sqlite3.Connection, project_id: int) -> List[BaselinePlan]:
        rows = conn.execute(
            "SELECT * FROM baseline_plans WHERE project_id = ? ORDER BY version DESC",
            (project_id,),
        ).fetchall()
        return [cls._from_row(r) for r in rows]

    @classmethod
    def get_current(cls, conn: sqlite3.Connection, project_id: int) -> Optional[BaselinePlan]:
        row = conn.execute(
            "SELECT * FROM baseline_plans WHERE project_id = ? AND is_current = 1 ORDER BY version DESC LIMIT 1",
            (project_id,),
        ).fetchone()
        return cls._from_row(row) if row else None

    @classmethod
    def map_all_current(cls, conn: sqlite3.Connection) -> Dict[int, BaselinePlan]:
        """批量预加载全部项目的当前生效基线（消除 N+1）。"""
        rows = conn.execute(
            "SELECT * FROM baseline_plans WHERE is_current = 1 ORDER BY version ASC"
        ).fetchall()
        result: Dict[int, BaselinePlan] = {}
        for r in rows:
            bl = cls._from_row(r)
            result[bl.project_id] = bl
        return result

    @classmethod
    def create_version(cls, conn: sqlite3.Connection, plan: BaselinePlan, operator: str) -> BaselinePlan:
        ts = now_iso()
        total = round(
            float(plan.labor_budget)
            + float(plan.subcontract_budget)
            + float(plan.procurement_budget)
            + float(plan.travel_special_budget)
            + float(plan.indirect_tax_budget),
            2,
        )
        prev = cls.get_current(conn, plan.project_id)
        before = prev.to_dict() if prev else {}
        next_version = (prev.version + 1) if prev else 1

        conn.execute("UPDATE baseline_plans SET is_current = 0 WHERE project_id = ?", (plan.project_id,))
        cur = conn.execute(
            """
            INSERT INTO baseline_plans (
                project_id, version, is_current, labor_budget, subcontract_budget,
                procurement_budget, travel_special_budget, indirect_tax_budget,
                total_target_cost, planned_duration_days, actual_elapsed_days, etc_cost,
                milestones_json, payment_plan_json, change_reason, created_by, created_at
            ) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                plan.project_id,
                next_version,
                float(plan.labor_budget),
                float(plan.subcontract_budget),
                float(plan.procurement_budget),
                float(plan.travel_special_budget),
                float(plan.indirect_tax_budget),
                total,
                int(plan.planned_duration_days),
                int(plan.actual_elapsed_days),
                float(plan.etc_cost),
                json.dumps(plan.milestones, ensure_ascii=False),
                json.dumps(plan.payment_plan, ensure_ascii=False),
                plan.change_reason or f"基线 v{next_version}",
                operator,
                ts,
            ),
        )
        plan_id = int(cur.lastrowid)
        row = conn.execute("SELECT * FROM baseline_plans WHERE id = ?", (plan_id,)).fetchone()
        created = cls._from_row(row)
        AuditRepo.write(
            conn, plan.project_id, "BaselinePlan", plan_id,
            f"BASELINE_V{next_version}", operator, created.change_reason, before, created.to_dict(),
        )
        return created

    @classmethod
    def update_progress(
        cls,
        conn: sqlite3.Connection,
        baseline_id: int,
        actual_elapsed_days: int,
        etc_cost: Optional[float],
        milestones: Optional[List[Dict[str, Any]]],
        operator: str,
        reason: str,
    ) -> BaselinePlan:
        row = conn.execute("SELECT * FROM baseline_plans WHERE id = ?", (baseline_id,)).fetchone()
        if not row:
            raise KeyError(f"基线 ID {baseline_id} 不存在")
        before = cls._from_row(row).to_dict()
        new_milestones = milestones if milestones is not None else before["milestones"]
        new_etc = float(etc_cost) if etc_cost is not None else float(before.get("etc_cost", 0.0))
        conn.execute(
            "UPDATE baseline_plans SET actual_elapsed_days = ?, etc_cost = ?, milestones_json = ? WHERE id = ?",
            (int(actual_elapsed_days), new_etc, json.dumps(new_milestones, ensure_ascii=False), baseline_id),
        )
        updated = cls._from_row(conn.execute("SELECT * FROM baseline_plans WHERE id = ?", (baseline_id,)).fetchone())
        AuditRepo.write(
            conn, updated.project_id, "BaselinePlan", baseline_id, "UPDATE_PROGRESS_ETC", operator, reason,
            {"actual_elapsed_days": before["actual_elapsed_days"], "etc_cost": before.get("etc_cost", 0.0)},
            {"actual_elapsed_days": updated.actual_elapsed_days, "etc_cost": updated.etc_cost},
        )
        return updated
