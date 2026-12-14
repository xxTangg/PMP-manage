"""应用依赖容器：集中管理 Database、读写用例、Excel 导入服务与 AI 编排实例。"""

from __future__ import annotations

from dataclasses import dataclass

from pmp.ai.workflows import AIWorkflows
from pmp.application.analytics_query import AnalyticsQuery
from pmp.application.entity_resolution_service import EntityResolutionService
from pmp.application.excel_import import ExcelImportService
from pmp.application.graph_kg_service import GraphKGService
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
    cases: RiskCaseService
    graph_kg: GraphKGService
    entity_resolution: EntityResolutionService
    ai: AIWorkflows
    proactive: ProactiveAnalysisService

    @classmethod
    def build(cls, db_path: str = DEFAULT_DB_PATH, seed: bool = True) -> "AppContainer":
        db = Database(db_path=db_path)
        if seed:
            seed_demo_data(db)
        queries = AnalyticsQuery(db)
        commands = ProjectCommands(db, queries)
        imports = ExcelImportService(db, queries)
        cases = RiskCaseService(db, queries)
        graph_kg = GraphKGService(queries)
        entity_resolution = EntityResolutionService(
            db, on_mutation=lambda _reason: graph_kg.schedule_sync(project_id=None)
        )
        ai = AIWorkflows(queries, graph_kg=graph_kg, cases=cases)
        proactive = ProactiveAnalysisService(db, queries, ai, graph_kg=graph_kg)
        return cls(
            db=db,
            queries=queries,
            commands=commands,
            imports=imports,
            cases=cases,
            graph_kg=graph_kg,
            entity_resolution=entity_resolution,
            ai=ai,
            proactive=proactive,
        )
