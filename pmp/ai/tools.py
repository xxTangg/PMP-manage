"""AI 只读工具注册表（Text-to-Tool 底座，严禁模型绕过规则直查裸 SQL）。"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any, Callable, Dict, List, Optional

from pmp.application.analytics_query import AnalyticsQuery

if TYPE_CHECKING:
    from pmp.application.graph_kg_service import GraphKGService
    from pmp.application.risk_case_service import RiskCaseService


class AIToolRegistry:
    """将确定性只读查询注册为标准 Function Calling Schema。"""

    def __init__(
        self,
        queries: AnalyticsQuery,
        graph_kg: Optional["GraphKGService"] = None,
        cases: Optional["RiskCaseService"] = None,
    ) -> None:
        self.queries = queries
        self.graph_kg = graph_kg
        self.cases = cases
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
            "graph_loss_attribution": lambda project_id: self._graph_call(
                lambda kg: kg.query_project_loss_attribution(int(project_id))
            ),
            "graph_node_compliance": lambda project_id, activity_code="": self._graph_call(
                lambda kg: kg.query_node_policy_compliance(int(project_id), activity_code=str(activity_code or ""))
            ),
            "graph_downstream_impact": lambda project_id, activity_code="", max_hops=4: self._graph_call(
                lambda kg: kg.query_downstream_impact_chain(
                    int(project_id), activity_code=str(activity_code or ""), max_hops=int(max_hops or 4)
                )
            ),
            "graph_upstream_root_cause": lambda project_id, activity_code="", max_hops=4: self._graph_call(
                lambda kg: kg.query_upstream_root_cause_chain(
                    int(project_id), activity_code=str(activity_code or ""), max_hops=int(max_hops or 4)
                )
            ),
            "graph_portfolio_diagnosis": lambda limit=10: self._graph_call(
                lambda kg: kg.query_portfolio_loss_and_violations(limit=int(limit or 10))
            ),
            "graph_field_lineage": lambda table="", column="", keyword="", limit=30: self._graph_call(
                lambda kg: kg.query_field_lineage(
                    table=str(table or ""),
                    column=str(column or ""),
                    keyword=str(keyword or ""),
                    limit=int(limit or 30),
                )
            ),
            "graph_attachment_mapping": lambda attachment_no=0: self._graph_call(
                lambda kg: kg.query_attachment_mapping(attachment_no=int(attachment_no or 0))
            ),
            "graph_overdue_field_gaps": lambda project_id=0, owner_role="", overdue_only=False, limit=50: self._graph_call(
                lambda kg: kg.query_overdue_field_gaps(
                    project_id=int(project_id or 0),
                    owner_role=str(owner_role or ""),
                    overdue_only=bool(overdue_only),
                    limit=int(limit or 50),
                )
            ),
            "list_risk_cases": lambda **kw: self._list_risk_cases(**kw),
            "get_data_completeness": lambda project_id: self._get_data_completeness(int(project_id)),
            "find_budget_masking_projects": lambda **_: self._find_budget_masking_projects(),
            "find_acceptance_at_risk_projects": lambda **_: self._find_acceptance_at_risk_projects(),
        }

    def _graph_call(self, fn: Callable[["GraphKGService"], Any]) -> Any:
        if not self.graph_kg or not self.graph_kg.client.enabled:
            return {
                "enabled": False,
                "message": "Neo4j 知识图谱未启用或未连接，请改用 trace_ontology_skeleton / inspect_rule_evidence。",
            }
        st = self.graph_kg.check_sync_consistency()
        if not st.get("in_sync"):
            return {
                "enabled": True,
                "graph_blocked": True,
                "sync_state": st.get("sync_state"),
                "diffs": st.get("diffs") or [],
                "message": "Neo4j 图谱与 SQLite 事实源失步，已禁止参与查询，请改用 SQLite 权威工具（trace_ontology_skeleton / inspect_rule_evidence / get_project_detail）。",
            }
        return fn(self.graph_kg)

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
                    "eac_cost": m["eac_cost"] if m.get("eac_reliable") else None,
                    "eac_overrun_pct": m["eac_overrun_pct"] if m.get("eac_reliable") else None,
                    "estimated_margin_rate": m["estimated_margin_rate"] if m.get("estimated_margin_reliable") else None,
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
                    "eac_reliable": bool(m.get("eac_reliable", False)),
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

    def _list_risk_cases(self, **kw: Any) -> Dict[str, Any]:
        pid = int(kw["project_id"]) if kw.get("project_id") else None
        status = str(kw.get("status") or "").strip() or None
        risk_status = str(kw.get("risk_status") or "").strip() or None
        if self.cases is not None:
            res = self.cases.list_cases(project_id=pid, status=status)
            items = list(res.get("items") or [])
        else:
            sql = """
                SELECT rc.*, p.name AS project_name, p.project_code, p.project_manager, p.branch
                FROM risk_cases rc
                JOIN projects p ON p.id = rc.project_id
                WHERE 1=1
            """
            params: List[Any] = []
            if pid is not None:
                sql += " AND rc.project_id = ?"
                params.append(pid)
            if status:
                sql += " AND rc.case_status = ?"
                params.append(status)
            sql += " ORDER BY rc.id DESC"
            with self.queries.db.read_session() as conn:
                items = [dict(r) for r in conn.execute(sql, params).fetchall()]
            res = {"counts": {"total": len(items)}, "items": items}
        if risk_status:
            items = [x for x in items if (x.get("risk_status") or "") == risk_status]
        return {"counts": res.get("counts") or {}, "items": items[:80]}

    def _get_data_completeness(self, project_id: int) -> Dict[str, Any]:
        d = self.queries.get_project_detail(project_id)
        p = d.get("project") or {}
        return {
            "project_id": project_id,
            "project_code": p.get("project_code"),
            "project_name": p.get("name"),
            "data_completeness": d.get("data_completeness") or {},
            "data_gaps": d.get("data_gaps") or [],
        }

    def _find_budget_masking_projects(self) -> Dict[str, Any]:
        rows = self.queries.list_projects()
        flagged: List[Dict[str, Any]] = []
        for item in rows:
            p = item["project"]
            m = item["metrics"]
            orig_target = float(m.get("original_target_cost") or 0.0)
            curr_target = float(m.get("target_cost") or 0.0)
            actual = float(m.get("actual_cost") or 0.0)
            eac = float(m.get("eac_cost") or actual)
            expansion = round(curr_target - orig_target, 2)
            if orig_target <= 0 or expansion <= 1.0:
                continue
            exceeds_orig = (actual > orig_target + 1.0) or (eac > orig_target + 1.0)
            masked_under_curr = actual <= curr_target + 1.0 or eac <= curr_target + 1.0
            if exceeds_orig or m.get("baseline_adjusted"):
                flagged.append({
                    "project_id": p["id"],
                    "project_code": p.get("project_code"),
                    "name": p.get("name"),
                    "branch": p.get("branch"),
                    "project_manager": p.get("project_manager"),
                    "original_target_cost": round(orig_target, 2),
                    "current_target_cost": round(curr_target, 2),
                    "baseline_expansion": expansion,
                    "actual_cost": round(actual, 2),
                    "eac_cost": round(eac, 2),
                    "vs_original_overrun": round(actual - orig_target, 2),
                    "vs_current_remaining": round(curr_target - actual, 2),
                    "masked_actual_under_current_target": bool(actual > orig_target + 1.0 and actual <= curr_target + 1.0),
                    "masked_eac_under_current_target": bool(eac > orig_target + 1.0 and masked_under_curr),
                    "actual_cost_alert_level": m.get("actual_cost_alert_level"),
                })
        flagged.sort(key=lambda x: (-float(x["baseline_expansion"]), -float(x["vs_original_overrun"])))
        return {"count": len(flagged), "projects": flagged}

    def _find_acceptance_at_risk_projects(self) -> Dict[str, Any]:
        rows = self.queries.list_projects()
        flagged: List[Dict[str, Any]] = []
        for item in rows:
            p = item["project"]
            if p.get("status") in ("已关闭", "异常关闭", "商机筹备"):
                continue
            m = item["metrics"]
            sch = m.get("schedule") or {}
            delay_days = int(sch.get("max_milestone_delay_days") or 0)
            unverified = bool(sch.get("has_unverified_completions"))
            delayed_ms = [
                ms for ms in (sch.get("milestones") or [])
                if ms.get("is_delayed") or ms.get("completion_evidence_missing")
            ]
            accept_gap = any(
                (g.get("gap_key") or "") in ("missing_acceptance_docs", "unverified_milestone_completions", "missing_actual_progress")
                for g in (item.get("data_gaps") or [])
            )
            if delay_days > 0 or unverified or delayed_ms or accept_gap or sch.get("alert_level") in ("红", "橙", "黄"):
                flagged.append({
                    "project_id": p["id"],
                    "project_code": p.get("project_code"),
                    "name": p.get("name"),
                    "branch": p.get("branch"),
                    "project_manager": p.get("project_manager"),
                    "status": p.get("status"),
                    "schedule_alert_level": sch.get("alert_level"),
                    "schedule_label": sch.get("label"),
                    "max_milestone_delay_days": delay_days,
                    "has_unverified_completions": unverified,
                    "delayed_milestones": [
                        {
                            "name": ms.get("name"),
                            "planned_end": ms.get("planned_end"),
                            "actual_end": ms.get("actual_end"),
                            "delay_days": ms.get("delay_days"),
                            "completion_evidence_missing": bool(ms.get("completion_evidence_missing")),
                        }
                        for ms in delayed_ms[:5]
                    ],
                })
        flagged.sort(key=lambda x: (-int(x["max_milestone_delay_days"]), 0 if x["has_unverified_completions"] else 1))
        return {"count": len(flagged), "projects": flagged}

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
            {
                "type": "function",
                "function": {
                    "name": "graph_loss_attribution",
                    "description": "【Neo4j Cypher 归因】查询单项目亏损/超支金额、分项成本（人工/外协/采购）归属的流程活动节点（含 trigger/outcome 语义）、对应制度条款（含规则原文 expression）及触发的违规告警与变更风险事件。",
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
                    "name": "graph_node_compliance",
                    "description": "【Neo4j Cypher 制度执行核查】查询单项目在各流程节点（或指定活动编码如 PM.05.05 / PM.06.04）的执行状态、活动触发/产出语义（trigger/outcome）、责任角色、输入输出对象、适用《销售项目管理办法》条款原文（expression）与触发的规则告警。",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "project_id": {"type": "integer"},
                            "activity_code": {"type": "string", "description": "可选活动编码如 PM.05.05；留空则返回异常及已执行节点清单"},
                        },
                        "required": ["project_id"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "graph_downstream_impact",
                    "description": "【Neo4j Cypher 下游传导】从项目异常节点或指定活动编码出发，沿流程路由与跨流程交接门户追踪下游受阻环节，并返回起止节点的 trigger/outcome 业务语义。",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "project_id": {"type": "integer"},
                            "activity_code": {"type": "string", "description": "可选起点活动编码；留空自动从该项目红/橙/倒挂节点起算"},
                            "max_hops": {"type": "integer", "minimum": 1, "maximum": 6},
                        },
                        "required": ["project_id"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "graph_upstream_root_cause",
                    "description": "【Neo4j Cypher 上游追因】从项目异常节点或指定活动编码出发，向上游沿同流程前置路由、跨流程交接及对象产出/消费依赖追查前置缺口、超期、倒挂与规则告警，并返回节点 trigger/outcome 与规则原文。",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "project_id": {"type": "integer"},
                            "activity_code": {"type": "string", "description": "可选目标活动编码；留空自动从该项目红/橙/黄/倒挂或缺失节点起算"},
                            "max_hops": {"type": "integer", "minimum": 1, "maximum": 6},
                        },
                        "required": ["project_id"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "graph_portfolio_diagnosis",
                    "description": "【Neo4j Cypher 全局图谱诊断】跨项目汇总亏损/超支排行、全公司高频违规制度条款与高发异常流程节点。",
                    "parameters": {
                        "type": "object",
                        "properties": {"limit": {"type": "integer", "minimum": 1, "maximum": 50}},
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "graph_field_lineage",
                    "description": "【Neo4j Cypher 字段血缘反查】按数据库表名（如 labor_allocations、cost_and_cash_ledger）、字段名或中文关键词反查该字段对应的业务对象、制度附件（附件1~20）、归属流程活动节点（产出/使用）及适用制度条款。",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "table": {"type": "string", "description": "可选数据库表名，如 labor_allocations"},
                            "column": {"type": "string", "description": "可选数据库字段名或语义字段名，如 operations_signed"},
                            "keyword": {"type": "string", "description": "可选中文/英文关键词，如 分摊、分包、附件9"},
                            "limit": {"type": "integer", "minimum": 1, "maximum": 100},
                        },
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "graph_attachment_mapping",
                    "description": "【Neo4j Cypher 制度附件映射】查询《销售项目管理办法》20个附件（或指定附件编号 1~20）分别对应哪些业务对象、数据库表字段、流程节点与约束条款。",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "attachment_no": {"type": "integer", "minimum": 0, "maximum": 20, "description": "附件编号 1~20；传 0 返回全部 20 个附件总览"},
                        },
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "graph_overdue_field_gaps",
                    "description": "【Neo4j Cypher 超时未填与字段缺口督办】按项目或责任角色查询超时未填报的时限项、缺失表单记录与必填空值字段，返回具体库表字段、制度附件编号、责任角色与超期天数。",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "project_id": {"type": "integer", "description": "项目 ID；传 0 表示查全公司所有项目"},
                            "owner_role": {"type": "string", "description": "按主责角色过滤，如 项目经理、财资部"},
                            "overdue_only": {"type": "boolean", "description": "是否仅返回已超时未填项"},
                            "limit": {"type": "integer", "minimum": 1, "maximum": 200},
                        },
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "list_risk_cases",
                    "description": "查询风险整改与复核台账，支持按项目、工单状态（待核实/处理中/待复核/风险仍存在/已办结）和风险本质状态（经营风险仍存在/经营风险已解除/经授权接受风险/经确认属于误判）过滤。",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "project_id": {"type": "integer"},
                            "status": {"type": "string"},
                            "risk_status": {"type": "string"},
                        },
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "get_data_completeness",
                    "description": "查询单项目 18 维经营数据完整性评分、各资料数据状态（已确认/待核实/数据不足/不适用）、可信度及受影响的经营判断。",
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
                    "name": "find_budget_masking_projects",
                    "description": "识别是否存在通过批准调增目标成本基线来掩盖相对原始预算超支的项目（返回原始预算、当前批准预算、增幅、实际成本及两口径偏差）。",
                    "parameters": {"type": "object", "properties": {}},
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "find_acceptance_at_risk_projects",
                    "description": "识别存在关键里程碑延期、已标记完成但缺少实际完成日期或验收凭据（可能无法按期验收）的项目清单。",
                    "parameters": {"type": "object", "properties": {}},
                },
            },
        ]

    def execute(self, name: str, arguments: Dict[str, Any]) -> Any:
        if name not in self._handlers:
            raise KeyError(f"未注册的只读工具：{name}")
        return self._handlers[name](**arguments)
