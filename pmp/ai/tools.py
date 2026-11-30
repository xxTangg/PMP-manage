"""AI 只读工具注册表（Text-to-Tool 底座，严禁模型绕过规则直查裸 SQL）。"""

from __future__ import annotations

from typing import Any, Callable, Dict, List

from pmp.application.analytics_query import AnalyticsQuery


class AIToolRegistry:
    """将确定性只读查询注册为标准 Function Calling Schema。"""

    def __init__(self, queries: AnalyticsQuery) -> None:
        self.queries = queries
        self._handlers: Dict[str, Callable[..., Any]] = {
            "get_dashboard": lambda **_: self.queries.get_dashboard(),
            "list_projects": lambda **kw: self.queries.list_projects(**kw),
            "get_project_anomaly_panel": lambda project_id: self.queries.get_project_anomaly_panel(int(project_id)),
        }

    @staticmethod
    def tool_schemas() -> List[Dict[str, Any]]:
        return [
            {
                "type": "function",
                "function": {
                    "name": "get_dashboard",
                    "description": "获取全局经营驾驶舱 KPI、风险矩阵、回款逾期4档督办分布与月度现金流趋势。",
                    "parameters": {"type": "object", "properties": {}},
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "list_projects",
                    "description": "按业务类型、分支机构、项目状态、预警等级筛选项目并获取确定性 EAC 与回款指标。",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "business_type": {"type": "string"},
                            "branch": {"type": "string"},
                            "status": {"type": "string"},
                            "alert_level": {"type": "string", "enum": ["蓝", "黄", "橙", "红"]},
                            "keyword": {"type": "string"},
                        },
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "get_project_anomaly_panel",
                    "description": "获取单个项目的异常归因详情（EAC超支、5大成本分项偏差、逾期回款节点与整改任务清单）。",
                    "parameters": {
                        "type": "object",
                        "properties": {"project_id": {"type": "integer"}},
                        "required": ["project_id"],
                    },
                },
            },
        ]

    def execute(self, name: str, arguments: Dict[str, Any]) -> Any:
        if name not in self._handlers:
            raise KeyError(f"未注册的只读工具：{name}")
        return self._handlers[name](**arguments)
