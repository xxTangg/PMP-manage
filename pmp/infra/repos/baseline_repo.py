"""基线计划与版本快照仓储（支持 11 项标准成本科目、原始基线 v1 查询、允许 ETC 为空与来源元信息）。"""

from __future__ import annotations

import json
import sqlite3
from typing import Any, Dict, List, Optional

from pmp.domain.models import BaselinePlan
from pmp.domain.payment_nodes import identify_plan_nodes
from pmp.domain.rules import summarize_cost_items
from pmp.infra.database import now_iso
from pmp.infra.repos.audit_repo import AuditRepo


class BaselineRepo:
    @staticmethod
    def _from_row(row: sqlite3.Row) -> BaselinePlan:
        keys = set(row.keys())
        raw_etc = row["etc_cost"] if "etc_cost" in keys else None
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
            etc_cost=float(raw_etc) if raw_etc is not None else None,
            cost_items=json.loads(row["cost_items_json"] or "{}") if "cost_items_json" in keys else {},
            milestones=json.loads(row["milestones_json"] or "[]"),
            payment_plan=json.loads(row["payment_plan_json"] or "[]"),
            change_reason=row["change_reason"],
            created_by=row["created_by"],
            created_at=row["created_at"],
            cost_plan_periods=json.loads(row["cost_plan_periods_json"]),
            approval_status=row["approval_status"],
            linked_change_id=row["linked_change_id"],
            unapproved_drift=json.loads(row["unapproved_drift_json"]),
            source_meta=json.loads(row["source_meta_json"] or "{}") if "source_meta_json" in keys else {},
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
            "SELECT * FROM baseline_plans WHERE project_id = ? AND is_current = 1 AND approval_status = '已批准' ORDER BY version DESC LIMIT 1",
            (project_id,),
        ).fetchone()
        return cls._from_row(row) if row else None

    @classmethod
    def get_original(cls, conn: sqlite3.Connection, project_id: int) -> Optional[BaselinePlan]:
        row = conn.execute(
            "SELECT * FROM baseline_plans WHERE project_id = ? ORDER BY version ASC LIMIT 1",
            (project_id,),
        ).fetchone()
        return cls._from_row(row) if row else None

    @classmethod
    def map_all_current(cls, conn: sqlite3.Connection) -> Dict[int, BaselinePlan]:
        rows = conn.execute("SELECT * FROM baseline_plans WHERE is_current = 1 AND approval_status = '已批准' ORDER BY version ASC").fetchall()
        result: Dict[int, BaselinePlan] = {}
        for r in rows:
            bl = cls._from_row(r)
            result[bl.project_id] = bl
        return result

    @classmethod
    def map_all_original(cls, conn: sqlite3.Connection) -> Dict[int, BaselinePlan]:
        rows = conn.execute("SELECT * FROM baseline_plans ORDER BY version ASC, id ASC").fetchall()
        result: Dict[int, BaselinePlan] = {}
        for r in rows:
            bl = cls._from_row(r)
            if bl.project_id not in result:
                result[bl.project_id] = bl
        return result

    @classmethod
    def create_version(cls, conn: sqlite3.Connection, plan: BaselinePlan, operator: str) -> BaselinePlan:
        ts = now_iso()
        if plan.cost_items:
            sums = summarize_cost_items(plan.cost_items)
            labor = sums["labor_budget"]
            subcontract = sums["subcontract_budget"]
            procurement = sums["procurement_budget"]
            travel = sums["travel_special_budget"]
            indirect = sums["indirect_tax_budget"]
            total = sums["total_target_cost"]
        else:
            labor = float(plan.labor_budget)
            subcontract = float(plan.subcontract_budget)
            procurement = float(plan.procurement_budget)
            travel = float(plan.travel_special_budget)
            indirect = float(plan.indirect_tax_budget)
            total = round(labor + subcontract + procurement + travel + indirect, 2)
            if plan.total_target_cost > 0:
                total = round(float(plan.total_target_cost), 2)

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
                cost_items_json, milestones_json, payment_plan_json, change_reason, created_by, created_at,
                source_meta_json, cost_plan_periods_json, approval_status, linked_change_id, unapproved_drift_json
            ) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                plan.project_id,
                next_version,
                labor,
                subcontract,
                procurement,
                travel,
                indirect,
                total,
                int(plan.planned_duration_days),
                int(plan.actual_elapsed_days),
                float(plan.etc_cost) if plan.etc_cost is not None else None,
                json.dumps(plan.cost_items or {}, ensure_ascii=False),
                json.dumps(identify_plan_nodes(plan.milestones), ensure_ascii=False),
                json.dumps(identify_plan_nodes(plan.payment_plan), ensure_ascii=False),
                plan.change_reason or f"基线 v{next_version}",
                operator,
                ts,
                json.dumps(plan.source_meta, ensure_ascii=False),
                json.dumps(plan.cost_plan_periods, ensure_ascii=False),
                plan.approval_status,
                plan.linked_change_id,
                json.dumps(plan.unapproved_drift, ensure_ascii=False),
            ),
        )
        plan_id = int(cur.lastrowid)
        created = cls._from_row(conn.execute("SELECT * FROM baseline_plans WHERE id = ?", (plan_id,)).fetchone())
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
        source_meta: Optional[Dict[str, Any]] = None,
        payment_plan: Optional[List[Dict[str, Any]]] = None,
        unapproved_drift: Optional[Dict[str, Any]] = None,
        cost_plan_periods: Optional[Dict[str, Any]] = None,
    ) -> BaselinePlan:
        row = conn.execute("SELECT * FROM baseline_plans WHERE id = ?", (baseline_id,)).fetchone()
        if not row:
            raise KeyError(f"基线 ID {baseline_id} 不存在")
        before_obj = cls._from_row(row)
        before = before_obj.to_dict()
        new_milestones = identify_plan_nodes(milestones) if milestones is not None else before["milestones"]
        new_etc = float(etc_cost) if etc_cost is not None else before_obj.etc_cost
        new_src = dict(before_obj.source_meta or {})
        if source_meta:
            new_src.update(source_meta)
        conn.execute(
            """UPDATE baseline_plans
               SET actual_elapsed_days = ?, etc_cost = ?, milestones_json = ?, source_meta_json = ?,
                   payment_plan_json = ?, unapproved_drift_json = ?, cost_plan_periods_json = ? WHERE id = ?""",
            (
                int(actual_elapsed_days),
                new_etc,
                json.dumps(new_milestones, ensure_ascii=False),
                json.dumps(new_src, ensure_ascii=False),
                json.dumps(before_obj.payment_plan if payment_plan is None else identify_plan_nodes(payment_plan),
                           ensure_ascii=False),
                json.dumps(before_obj.unapproved_drift if unapproved_drift is None else unapproved_drift, ensure_ascii=False),
                json.dumps(before_obj.cost_plan_periods if cost_plan_periods is None else cost_plan_periods, ensure_ascii=False),
                baseline_id,
            ),
        )
        updated = cls._from_row(conn.execute("SELECT * FROM baseline_plans WHERE id = ?", (baseline_id,)).fetchone())
        AuditRepo.write(
            conn, updated.project_id, "BaselinePlan", baseline_id, "UPDATE_PROGRESS_ETC", operator, reason,
            {"actual_elapsed_days": before["actual_elapsed_days"], "etc_cost": before.get("etc_cost")},
            {"actual_elapsed_days": updated.actual_elapsed_days, "etc_cost": updated.etc_cost},
        )
        return updated
