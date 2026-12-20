"""应用依赖容器：集中管理 Database、读写用例、Excel 导入服务与 AI 编排实例。"""

from __future__ import annotations

from dataclasses import dataclass

from pmp.ai.pilot_analyst import PilotAIAnalyst
from pmp.ai.workflows import AIWorkflows
from pmp.application.analytics_query import AnalyticsQuery
from pmp.application.data_governance import DataGovernanceCoordinator
from pmp.application.entity_resolution_service import EntityResolutionService
from pmp.application.excel_import import ExcelImportService
from pmp.application.graph_kg_service import GraphKGService
from pmp.application.pilot_service import PilotReconcileService
from pmp.application.proactive_analysis_service import ProactiveAnalysisService
from pmp.application.project_cmd import ProjectCommands
from pmp.application.risk_case_service import RiskCaseService
from pmp.infra.database import DEFAULT_DB_PATH, Database
from pmp.infra.seed import seed_demo_data


@dataclass
class AppContainer:
    db: Database
    queries: AnalyticsQuery
    commands: ProjectCommands
    imports: ExcelImportService
    pilot: PilotReconcileService
    pilot_analyst: PilotAIAnalyst
    cases: RiskCaseService
    graph_kg: GraphKGService
    entity_resolution: EntityResolutionService
    governance: DataGovernanceCoordinator
    ai: AIWorkflows
    proactive: ProactiveAnalysisService

    @classmethod
    def build(cls, db_path: str = DEFAULT_DB_PATH, seed: bool = True) -> "AppContainer":
        db = Database(db_path=db_path)
        if seed:
            seed_demo_data(db)
        queries = AnalyticsQuery(db)
        governance = DataGovernanceCoordinator(db)
        commands = ProjectCommands(db, queries, governance=governance)
        imports = ExcelImportService(db, queries, governance=governance)
        pilot = PilotReconcileService(db, governance=governance)
        cases = RiskCaseService(db, queries, governance=governance)
        graph_kg = GraphKGService(queries)
        governance.bind(cases=cases, graph_kg=graph_kg)
        if seed:
            with db.read_session() as conn:
                has_cases = bool(conn.execute("SELECT 1 FROM risk_cases LIMIT 1").fetchone())
            if not has_cases:
                cases.sync_cases()
        entity_resolution = EntityResolutionService(
            db, on_mutation=lambda reason: governance.after_commit(project_id=None, reason=reason, reconcile_cases=False)
        )
        ai = AIWorkflows(queries, graph_kg=graph_kg, cases=cases, governance=governance)
        pilot_analyst = PilotAIAnalyst(pilot, client=ai.client)
        proactive = ProactiveAnalysisService(db, queries, ai, graph_kg=graph_kg)
        return cls(
            db=db,
            queries=queries,
            commands=commands,
            imports=imports,
            pilot=pilot,
            pilot_analyst=pilot_analyst,
            cases=cases,
            graph_kg=graph_kg,
            entity_resolution=entity_resolution,
            governance=governance,
            ai=ai,
            proactive=proactive,
        )
