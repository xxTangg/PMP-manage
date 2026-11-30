"""应用依赖容器：集中管理 Database、读写用例与 AI 编排实例。"""

from __future__ import annotations

from dataclasses import dataclass

from pmp.ai.workflows import AIWorkflows
from pmp.application.analytics_query import AnalyticsQuery
from pmp.application.project_cmd import ProjectCommands
from pmp.infra.database import DEFAULT_DB_PATH, Database
from pmp.infra.seed import seed_demo_data


@dataclass
class AppContainer:
    db: Database
    queries: AnalyticsQuery
    commands: ProjectCommands
    ai: AIWorkflows

    @classmethod
    def build(cls, db_path: str = DEFAULT_DB_PATH, seed: bool = True) -> "AppContainer":
        db = Database(db_path=db_path)
        if seed:
            seed_demo_data(db)
        queries = AnalyticsQuery(db)
        commands = ProjectCommands(db, queries)
        ai = AIWorkflows(queries)
        return cls(db=db, queries=queries, commands=commands, ai=ai)
