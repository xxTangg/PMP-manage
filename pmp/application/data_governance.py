"""统一数据治理协调器：集中管理事务内版本递增与事务后派生数据协同（风险工单对账 + 图谱投影同步）。"""

from __future__ import annotations

import sqlite3
from typing import TYPE_CHECKING, Any, Dict, List, Optional

from pmp.infra.database import Database

if TYPE_CHECKING:
    from pmp.application.graph_kg_service import GraphKGService
    from pmp.application.risk_case_service import RiskCaseService


class DataGovernanceCoordinator:
    """所有业务写入入口共享的数据治理枢纽，确保 SQLite 真源与派生投影严格协同。"""

    def __init__(
        self,
        db: Database,
        cases: Optional["RiskCaseService"] = None,
        graph_kg: Optional["GraphKGService"] = None,
    ) -> None:
        self.db = db
        self.cases = cases
        self.graph_kg = graph_kg

    def bind(
        self,
        *,
        cases: Optional["RiskCaseService"] = None,
        graph_kg: Optional["GraphKGService"] = None,
    ) -> None:
        if cases is not None:
            self.cases = cases
        if graph_kg is not None:
            self.graph_kg = graph_kg

    def record_in_tx(
        self,
        conn: sqlite3.Connection,
        *,
        project_id: Optional[int] = None,
        project_ids: Optional[List[int]] = None,
        reason: str = "",
    ) -> int:
        """必须在业务写入同一 SQLite 事务内调用：递增 data_revision 并标记待同步项目。"""
        return self.db.bump_data_revision(
            reason=reason,
            conn=conn,
            project_id=project_id,
            project_ids=project_ids,
        )

    def after_commit(
        self,
        *,
        project_id: Optional[int] = None,
        project_ids: Optional[List[int]] = None,
        reason: str = "",
        operator: str = "",
        reconcile_cases: bool = True,
        sync_graph: bool = True,
    ) -> Dict[str, Any]:
        """SQLite 事务提交后统一触发派生更新：实时风险工单对账 + Neo4j 增量/全量投影调度。"""
        scoped_ids = sorted(
            {
                int(x)
                for x in (project_ids if project_ids is not None else ([project_id] if project_id is not None else []))
                if x is not None
            }
        )
        reconcile_result: Optional[Dict[str, Any]] = None
        if reconcile_cases and self.cases is not None:
            reconcile_result = self.cases.reconcile_after_data_update(
                project_ids=scoped_ids or None,
                operator=operator or reason or "数据治理协同",
            )
        if sync_graph and self.graph_kg is not None:
            if scoped_ids:
                for pid in scoped_ids:
                    self.graph_kg.schedule_sync(project_id=pid)
            else:
                self.graph_kg.schedule_sync(project_id=None)
        return {
            "project_ids": scoped_ids,
            "reconcile_result": reconcile_result,
        }
