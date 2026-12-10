"""只读查询与经营分析聚合用例统一门面（组合 Core / ProjectViews / FactPacket / Dashboard）。"""

from __future__ import annotations

from pmp.application.analytics.core import CoreAnalyticsMixin
from pmp.application.analytics.dashboard import DashboardQueryMixin, _branch_performance
from pmp.application.analytics.fact_packet import FactPacketQueryMixin
from pmp.application.analytics.ontology_rules import OntologyRulesQueryMixin
from pmp.application.analytics.project_views import ProjectViewsQueryMixin
from pmp.infra.database import Database


class AnalyticsQuery(
    OntologyRulesQueryMixin,
    DashboardQueryMixin,
    FactPacketQueryMixin,
    ProjectViewsQueryMixin,
    CoreAnalyticsMixin,
):
    """只读查询服务（同时作为 Web API 读端与 AI Text-to-Tool 确定性底座）。"""

    def __init__(self, db: Database) -> None:
        self.db = db


__all__ = ["AnalyticsQuery", "_branch_performance"]
