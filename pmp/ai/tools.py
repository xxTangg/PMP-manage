"""AI 只读工具注册表（Text-to-Tool 底座，严禁模型绕过规则直查裸 SQL）。"""

from __future__ import annotations

from typing import Any, Callable, Dict, List

from pmp.application.analytics_query import AnalyticsQuery


class AIToolRegistry:
    """将确定性只读查询注册为标准 Function Calling Schema。"""

    def __init__(self, queries: AnalyticsQuery) -> None:
        self.queries = queries
        self._handlers: Dict[str, Callable[..., Any]] = {
            "get_dashboard": lambda **_: self._compact_dashboard(),
            "list_projects": lambda **kw: self._compact_projects(**kw),
            "get_project_anomaly_panel": lambda project_id: self.queries.get_project_anomaly_panel(int(project_id)),
            "get_project_detail": lambda project_id: self._compact_detail(int(project_id)),
            "get_overdue_and_loans_summary": lambda **_: self._overdue_and_loans(),
            "list_timesheets": lambda **kw: self.queries.list_timesheets(
                project_id=int(kw["project_id"]) if kw.get("project_id") else None,
                review_status=kw.get("review_status") or None,
            )[:40],
            "get_project_change_history": lambda project_id: self.queries.get_project_snapshots_and_diff(int(project_id)),
            "get_project_lifecycle": lambda project_id: self.queries.get_project_lifecycle(int(project_id)),
            "get_profit_bridge": lambda project_id: self.queries.get_project_profit_bridge(int(project_id)),
            "get_risk_impact_graph": lambda project_id: self.queries.get_project_impact_graph(int(project_id)),
            "get_portfolio_correlations": lambda **_: self.queries.get_portfolio_correlations(),
            "get_policy_rules": lambda **_: self.queries.get_metadata()["rule_governance"],
            "get_project_attribution_tree": lambda project_id: self.queries.get_project_attribution(int(project_id)),
            "get_portfolio_forecast_sandbox": lambda **_: self._portfolio_forecast_sandbox(),
            "get_program_group_consolidation": lambda program_group: self.queries.get_program_group_consolidation(str(program_group)),
            "get_project_ai_triage": lambda project_id: self._project_ai_triage(int(project_id)),
            "trace_ontology_skeleton": lambda project_id, start_activity="", direction="both", max_hops=4: self.queries.trace_ontology_skeleton(
                int(project_id),
                start_activity=str(start_activity or ""),
                direction=str(direction or "both"),
                max_hops=int(max_hops or 4),
            ),
            "inspect_rule_evidence": lambda project_id, rule_id="", activity_code="": self.queries.inspect_rule_evidence(
                int(project_id),
                rule_id=str(rule_id or ""),
                activity_code=str(activity_code or ""),
            ),
            "list_object_instances": lambda project_id, object_type="", field_filters=None, limit=30: self.queries.list_object_instances(
                int(project_id),
                object_type=str(object_type or ""),
                field_filters=field_filters if isinstance(field_filters, dict) else None,
                limit=int(limit or 30),
            ),
        }

    def _compact_dashboard(self) -> Dict[str, Any]:
        dash = self.queries.get_dashboard()
        return {
            "kpi": dash["kpi"],
            "by_branch": dash["by_branch"],
            "high_risk_projects": dash["high_risk_projects"],
            "overdue_projects": dash["overdue_projects"],
            "overdue_aging_buckets": dash["charts"]["overdue_aging_buckets"],
        }

    def _compact_projects(self, **kw: Any) -> List[Dict[str, Any]]:
        rows = self.queries.list_projects(
            business_type=kw.get("business_type") or "",
            scale_level=kw.get("scale_level") or "",
            branch=kw.get("branch") or "",
            status=kw.get("status") or "",
            alert_level=kw.get("alert_level") or "",
            keyword=kw.get("keyword") or "",
        )
        out = []
        for item in rows:
            p = item["project"]
            m = item["metrics"]
            rec = m.get("receivable") or {}
            sch = m.get("schedule") or {}
            loan = m.get("subcontract_loan") or {}
            out.append(
                {
                    "id": p["id"],
                    "project_code": p["project_code"],
                    "name": p["name"],
                    "business_type": p["business_type"],
                    "scale_level": p["scale_level"],
                    "branch": p["branch"],
                    "status": p["status"],
                    "project_manager": p["project_manager"],
                    "contract_amount": m["contract_amount"],
                    "target_cost": m["target_cost"],
                    "actual_cost": m["actual_cost"],
                    "eac_cost": m["eac_cost"],
                    "eac_overrun_pct": m["eac_overrun_pct"],
                    "estimated_margin_rate": m["estimated_margin_rate"],
                    "target_margin_rate": m["target_margin_rate"],
                    "received_amount": m["received_amount"],
                    "overdue_amount": rec.get("total_overdue_amount", 0.0),
                    "max_overdue_months": rec.get("max_overdue_months", 0.0),
                    "supervision_level": rec.get("supervision_level", "正常"),
                    "net_cash_flow": m["net_cash_flow"],
                    "delay_ratio_pct": sch.get("delay_ratio_pct", 0.0),
                    "overall_alert_level": m["overall_alert_level"],
                    "top_overrun_category": m["top_overrun_category"],
                    "subcontract_loan_alert": loan.get("alert_level", "蓝"),
                    "unrepaid_loan_amount": loan.get("outstanding_loan_amount", 0.0),
                    "max_loan_days": loan.get("max_loan_days", 0),
                    "eac_reliable": m.get("eac_reliable", True),
                    "data_gaps_count": len(item.get("data_gaps") or []),
                }
            )
        return out

    def _compact_detail(self, project_id: int) -> Dict[str, Any]:
        d = self.queries.get_project_detail(project_id)
        return {
            "project": d["project"],
            "metrics": d["metrics"],
            "settlement": d["settlement"],
            "changes_and_risks": (d.get("changes_and_risks") or [])[:15],
        }

    def _overdue_and_loans(self) -> Dict[str, Any]:
        rows = self.queries.list_projects()
        overdue = []
        loans = []
        for item in rows:
            p = item["project"]
            m = item["metrics"]
            rec = m.get("receivable") or {}
            loan = m.get("subcontract_loan") or {}
            overdue_amt = float(rec.get("total_overdue_amount", 0.0) or 0.0)
            if overdue_amt > 0:
                overdue.append(
                    {
                        "id": p["id"],
                        "name": p["name"],
                        "branch": p["branch"],
                        "project_manager": p["project_manager"],
                        "overdue_amount": overdue_amt,
                        "max_overdue_months": rec.get("max_overdue_months", 0.0),
                        "supervision_level": rec.get("supervision_level", "正常"),
                    }
                )
            unrepaid = float(loan.get("outstanding_loan_amount", 0.0) or 0.0)
            if unrepaid > 0:
                max_days = int(loan.get("max_outstanding_days", loan.get("max_loan_days", 0)) or 0)
                loans.append(
                    {
                        "id": p["id"],
                        "name": p["name"],
                        "branch": p["branch"],
                        "project_manager": p["project_manager"],
                        "unrepaid_loan_amount": unrepaid,
                        "max_loan_days": max_days,
                        "subcontract_loan_alert": loan.get("status_label") or loan.get("alert_level", "正常"),
                    }
                )
        overdue.sort(key=lambda x: (-float(x["max_overdue_months"]), -float(x["overdue_amount"])))
        loans.sort(key=lambda x: (-int(x["max_loan_days"]), -float(x["unrepaid_loan_amount"])))
        return {"overdue_projects": overdue, "active_subcontract_loans": loans}

    def _portfolio_forecast_sandbox(self) -> Dict[str, Any]:
        dash = self.queries.get_dashboard()
        return {
            "as_of_date": dash["kpi"]["as_of_date"],
            "portfolio_forecast": dash.get("portfolio_forecast") or {},
            "supervision_summary": dash.get("supervision_summary") or {},
        }

    def _project_ai_triage(self, project_id: int) -> Dict[str, Any]:
        report = self.queries.get_latest_ai_triage(project_id)
        if not report:
            return {
                "project_id": project_id,
                "cached": False,
                "message": "该项目尚未生成 AI 情境研判报告，可在项目详情页点击「AI 情境研判」触发。",
            }
        return {"cached": True, **report}

    @staticmethod
    def tool_schemas() -> List[Dict[str, Any]]:
        return [
            {
                "type": "function",
                "function": {
                    "name": "get_dashboard",
                    "description": "获取全局经营驾驶舱 KPI、红橙预警项目清单、逾期回款 4 档督办汇总。",
                    "parameters": {"type": "object", "properties": {}},
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "list_projects",
                    "description": "按业务类型、规模档位、分支机构、项目状态、预警等级或关键词筛选项目并获取确定性 EAC、毛利率、回款与分包借款指标。",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "business_type": {"type": "string"},
                            "scale_level": {"type": "string", "enum": ["重大", "中型", "小型", "零星"]},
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
                    "description": "获取单个项目的异常归因详情（EAC超支、成本分项偏差、逾期回款节点与在途整改任务）。",
                    "parameters": {
                        "type": "object",
                        "properties": {"project_id": {"type": "integer"}},
                        "required": ["project_id"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "get_project_detail",
                    "description": "获取单个项目的完整台账详情（含决算状态、变更留痕、分包借款记录与客户满意度）。",
                    "parameters": {
                        "type": "object",
                        "properties": {"project_id": {"type": "integer"}},
                        "required": ["project_id"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "get_overdue_and_loans_summary",
                    "description": "专项汇总所有存在逾期回款（含逾期月数与督办档位）以及未结清分包借款（含90天红灯监控）的项目清单。",
                    "parameters": {"type": "object", "properties": {}},
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "list_timesheets",
                    "description": "查询工时填报与审核记录，可按项目 ID 或审核状态（草稿/已审核/异常）过滤。",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "project_id": {"type": "integer"},
                            "review_status": {"type": "string", "enum": ["草稿", "已审核", "异常"]},
                        },
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "get_project_change_history",
                    "description": "获取单个项目的历史经营体检快照及最近两期变化复核对比（新增/改善/恶化/基线调整识别）。",
                    "parameters": {
                        "type": "object",
                        "properties": {"project_id": {"type": "integer"}},
                        "required": ["project_id"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "get_project_lifecycle",
                    "description": "获取项目的本体活动、跨流程交接、前置缺项、本地证据、倒挂和制度时限。",
                    "parameters": {
                        "type": "object",
                        "properties": {"project_id": {"type": "integer"}},
                        "required": ["project_id"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "get_profit_bridge",
                    "description": "获取单个项目的财务已入账口径 vs 项目经营测算口径双利润视图及逐项差额拆解（已发生未入账成本、ETC估算、未入账收入）。",
                    "parameters": {
                        "type": "object",
                        "properties": {"project_id": {"type": "integer"}},
                        "required": ["project_id"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "get_risk_impact_graph",
                    "description": "获取单个项目的五维关联结论、业务实体关系图与硬依赖传导链（区分已确认阻塞、待核实关联与历史镜鉴）。",
                    "parameters": {
                        "type": "object",
                        "properties": {"project_id": {"type": "integer"}},
                        "required": ["project_id"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "get_portfolio_correlations",
                    "description": "获取全公司跨项目四维关联诊断结果：同客户信用联动、同项目经理多项目负荷、跨项目共性超支科目、跨项目制度断层与经营异常共现。",
                    "parameters": {"type": "object", "properties": {}},
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "get_policy_rules",
                    "description": "获取《销售项目管理办法》当前生效的确定性规则版本、阈值与条款说明。",
                    "parameters": {"type": "object", "properties": {}},
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "get_project_attribution_tree",
                    "description": "获取单项目 4 条归因定位树（利润/成本归因、回款核销与发票卡点、交付过程与反线下循环信号、跨期停滞项）及关联项目群并表信息。",
                    "parameters": {
                        "type": "object",
                        "properties": {"project_id": {"type": "integer"}},
                        "required": ["project_id"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "get_portfolio_forecast_sandbox",
                    "description": "获取全公司 30/60/90 天不作为恶化沙盘（预计新增红灯/转亏数、逾期爬坡、联动资金缺口、恶化 Top 5 项目）及四级督办统计。",
                    "parameters": {"type": "object", "properties": {}},
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "get_program_group_consolidation",
                    "description": "获取同一项目群（program_group）内多合同/多项目合并口径与单项目口径的盈亏毛利对照。",
                    "parameters": {
                        "type": "object",
                        "properties": {"program_group": {"type": "string"}},
                        "required": ["program_group"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "get_project_ai_triage",
                    "description": "读取单项目最近一次缓存的 AI 情境研判报告（含双态归因假设、不作为演进剧本与分角色动作）。",
                    "parameters": {
                        "type": "object",
                        "properties": {"project_id": {"type": "integer"}},
                        "required": ["project_id"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "trace_ontology_skeleton",
                    "description": "沿 AutoOnto 流程活动、分支路由与跨流程交接骨架，从指定活动（或自动定位全部异常活动）向上游/下游追溯因果链、缺口与倒挂。",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "project_id": {"type": "integer"},
                            "start_activity": {"type": "string", "description": "可选活动编码如 PM.06.02；留空自动从全部异常活动起算"},
                            "direction": {"type": "string", "enum": ["upstream", "downstream", "both"]},
                            "max_hops": {"type": "integer", "minimum": 1, "maximum": 8},
                        },
                        "required": ["project_id"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "inspect_rule_evidence",
                    "description": "穿透查看单项目上指定本体规则（或指定活动下全部规则）的求值结果、编译状态与叶子字段证据值。",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "project_id": {"type": "integer"},
                            "rule_id": {"type": "string", "description": "可选本体规则 ID"},
                            "activity_code": {"type": "string", "description": "可选活动编码如 PM.06.02"},
                        },
                        "required": ["project_id"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "list_object_instances",
                    "description": "按本体对象类型（canonical_id 或中文对象名，如合同、回款节点、项目风险等）与字段条件通用检索单项目的本体投影实例。",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "project_id": {"type": "integer"},
                            "object_type": {"type": "string", "description": "本体对象 canonical_id 或中文名称关键词，留空返回全部类型汇总与样本"},
                            "field_filters": {"type": "object", "description": "可选字段键值对过滤条件"},
                            "limit": {"type": "integer", "minimum": 1, "maximum": 100},
                        },
                        "required": ["project_id"],
                    },
                },
            },
        ]

    def execute(self, name: str, arguments: Dict[str, Any]) -> Any:
        if name not in self._handlers:
            raise KeyError(f"未注册的只读工具：{name}")
        return self._handlers[name](**arguments)
