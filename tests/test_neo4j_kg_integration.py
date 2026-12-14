from __future__ import annotations

import os
import sys
import tempfile
import unittest
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from fastapi.testclient import TestClient

from pmp.ai.tools import AIToolRegistry
from pmp.api.app import create_app
from pmp.application.graph_kg_service import GraphKGService
from pmp.infra.neo4j_client import Neo4jClient, Neo4jConfig, Neo4jError


class FakeNeo4jClient(Neo4jClient):
    """用于单测的轻量内存 Neo4j Stub。"""

    def __init__(self) -> None:
        super().__init__(Neo4jConfig(http_url="http://mock-neo4j:7474"))
        self.writes: List[Tuple[str, Dict[str, Any]]] = []
        self.reads: List[Tuple[str, Dict[str, Any]]] = []

    def run_cypher(
        self, statement: str, parameters: Optional[Dict[str, Any]] = None
    ) -> List[Dict[str, Any]]:
        self.writes.append((statement, parameters or {}))
        return []

    def run_batch(
        self, statements: List[Tuple[str, Dict[str, Any]]]
    ) -> List[List[Dict[str, Any]]]:
        for stmt, params in statements:
            self.writes.append((stmt, params or {}))
        return [[] for _ in statements]

    def run_readonly_cypher(
        self, statement: str, parameters: Optional[Dict[str, Any]] = None
    ) -> List[Dict[str, Any]]:
        from pmp.infra.neo4j_client import _WRITE_CLAUSE_RE

        if _WRITE_CLAUSE_RE.search(statement or ""):
            raise Neo4jError("blocked write clause")
        self.reads.append((statement, parameters or {}))
        if "RETURN 1 AS ok" in statement:
            return [{"ok": 1}]
        if "p_cnt" in statement and "f_cnt" in statement:
            return [{"p_cnt": 12, "f_cnt": 141}]
        if "RETURN count(f) AS f_cnt" in statement:
            return [{"f_cnt": 141}]
        if "RETURN count(p) AS cnt" in statement:
            return [{"cnt": 12}]
        if "MATCH (t:DBTable)-[:HAS_COLUMN]->(f:FieldBinding)" in statement:
            return [
                {
                    "table": "labor_allocations",
                    "column": "operations_signed",
                    "is_constant": False,
                    "semantic_field": "operations_signed",
                    "field_type": "boolean",
                    "required": False,
                    "where_filter": "",
                    "object_id": "7310f0ffdb175281b5a071953eec19b9",
                    "object_name": "项目人工成本分摊",
                    "attachments": [{"no": 9, "code": "附件9", "name": "自有/劳务外包人工成本分摊明细表"}],
                    "producer_activities": [{"code": "PM.05.05", "name": "项目管理部与经营管理部双签", "role": "项目管理部", "process": "工时填报、人工成本分摊及入账"}],
                    "consumer_activities": [],
                    "object_rules": [{"id": "cb9b59a5bdc65bfda1dea6c1dfe334b7", "name": "人工成本分摊双签", "citation": "《销售项目管理办法》版次1 第30—32条"}],
                    "activity_rules": [],
                }
            ]
        if "MATCH (a:Activity)-[:PRODUCES|CONSUMES]->(o:ObjectType)" in statement:
            return [
                {
                    "activity_code": "PM.05.05",
                    "activity_name": "项目管理部与经营管理部双签",
                    "object_name": "项目人工成本分摊",
                    "table": "labor_allocations",
                    "column": "dual_signed",
                    "semantic_field": "operations_signed",
                    "required": False,
                    "attachment_codes": ["附件9"],
                }
            ]
        if statement.lstrip().startswith("MATCH (att:Attachment)"):
            return [
                {
                    "no": 9,
                    "code": "附件9",
                    "name": "自有/劳务外包人工成本分摊明细表",
                    "summary": "人工成本、分摊比例和金额",
                    "object_names": ["项目人工成本分摊"],
                    "db_tables": ["labor_allocations"],
                    "sample_fields": [{"table": "labor_allocations", "column": "operations_signed", "semantic_field": "operations_signed"}],
                    "required_by_activities": [{"code": "PM.05.05", "name": "项目管理部与经营管理部双签", "role": "项目管理部", "process": "工时填报、人工成本分摊及入账", "check_title": "两部门双签人工分摊表"}],
                    "governed_rules": [{"name": "人工成本分摊双签", "citation": "第30—32条"}],
                }
            ]
        if "MATCH path = (up:Activity)-[rels:NEXT_STEP*1.." in statement:
            return [
                {
                    "from_code": "PM.05.02",
                    "from_name": "工时填报与项目经理审核",
                    "from_process": "工时填报、人工成本分摊及入账",
                    "from_role": "项目经理",
                    "from_trigger": "项目组成员提交周工时",
                    "from_outcome": "已审核项目工时台账",
                    "to_code": "PM.05.05",
                    "to_name": "项目管理部与经营管理部双签",
                    "hops": 1,
                    "route_conditions": ["工时汇总完成"],
                    "upstream_state": "blocked",
                    "upstream_status": "滞后",
                    "upstream_color": "orange",
                    "upstream_missing_count": 1,
                    "upstream_inversion_count": 0,
                    "upstream_alerts": ["工时审核超时未完成"],
                    "upstream_field_gaps": ["工时表填报超期"],
                }
            ]
        if "MATCH (up:Activity)-[h:HANDOFF_TO]->(tp:Process)-[:HAS_ACTIVITY]->(target:Activity)" in statement:
            return [
                {
                    "from_code": "PM.04.03",
                    "from_name": "外协/劳务进场确认",
                    "from_process": "分包采购与外协管控",
                    "from_role": "项目经理",
                    "from_trigger": "外协合同签署完成",
                    "from_outcome": "外协人员考勤与工作量确认",
                    "to_code": "PM.05.05",
                    "to_name": "项目管理部与经营管理部双签",
                    "to_process": "工时填报、人工成本分摊及入账",
                    "is_mandatory_gate": True,
                    "payload": "外协人工分摊明细",
                    "condition": "外协人工费进入月度分摊",
                    "upstream_status": "已完成",
                    "upstream_color": "green",
                    "upstream_missing_count": 0,
                    "upstream_inversion_count": 0,
                }
            ]
        if "MATCH (up:Activity)-[:PRODUCES]->(o:ObjectType)<-[:CONSUMES]-(target:Activity)" in statement:
            return [
                {
                    "producer_code": "PM.05.02",
                    "producer_name": "工时填报与项目经理审核",
                    "producer_role": "项目经理",
                    "producer_outcome": "已审核项目工时台账",
                    "object_id": "obj_timesheet",
                    "object_name": "项目工时台账",
                    "consumer_code": "PM.05.05",
                    "consumer_name": "项目管理部与经营管理部双签",
                    "producer_status": "滞后",
                    "producer_color": "orange",
                    "producer_missing_count": 1,
                    "producer_inversion_count": 0,
                    "object_rules": [
                        {
                            "id": "rule_ts_1",
                            "name": "工时周报按期审核",
                            "citation": "《销售项目管理办法》第30条",
                            "expression": "每周工时须在下周一前完成项目经理审核",
                        }
                    ],
                }
            ]
        if "HAS_FIELD_GAP" in statement:
            return [
                {
                    "uid": "1:gap:sla:PM.05.05:sla:PM.05.05/periods",
                    "project_id": (parameters or {}).get("project_id") or 1,
                    "project_code": "PMP-001",
                    "project_name": "测试项目",
                    "activity_code": "PM.05.05",
                    "activity_name": "项目管理部与经营管理部双签",
                    "owner_role": "项目管理部",
                    "gap_type": "overdue_sla",
                    "severity": "高",
                    "is_overdue": True,
                    "overdue_days": 45,
                    "due_date": "2026-09-12",
                    "title": "人工成本分摊双签报送（逾期未填）",
                    "fact": "连续 4 个月未完成双签",
                    "policy_clause": "第31条",
                    "object_name": "项目人工成本分摊",
                    "table": "labor_allocations",
                    "column": "operations_signed",
                    "semantic_field": "operations_signed",
                    "entry_hash": "#/imports/timesheet",
                    "entry_label": "数据中心 · 工时与分摊",
                    "attachments": [{"no": 9, "code": "附件9", "name": "自有/劳务外包人工成本分摊明细表"}],
                }
            ]
        if "count(DISTINCT al) AS alert_count" in statement:
            return [
                {
                    "activity_code": "PM.05.05",
                    "state": "blocked",
                    "status": "被阻塞",
                    "color": "orange",
                    "missing_count": 1,
                    "inversion_count": 0,
                    "alert_count": 1,
                }
            ]
        if "MATCH (p:Project {id: $project_id})-[:EXECUTES_STAGE]->(s:StageExecution)" in statement:
            return [
                {
                    "activity_code": "PM.05.05",
                    "activity_name": "项目管理部与经营管理部双签",
                    "trigger": "月度工时汇总并生成分摊表",
                    "outcome": "双签确认的人工成本分摊表",
                    "process_name": "工时填报、人工成本分摊及入账",
                    "state": "blocked",
                    "status": "被阻塞",
                    "color": "orange",
                    "missing_count": 1,
                    "inversion_count": 0,
                    "owner_roles": ["企管法务部/经营管理部"],
                    "rules": [
                        {
                            "id": "cb9b59a5bdc65bfda1dea6c1dfe334b7",
                            "name": "人工成本分摊双签",
                            "citation": "第30—32条",
                            "expression": "自有及劳务外包人工成本分摊明细表须经项目管理部与经营管理部双签确认",
                            "mandatory": True,
                            "executable": True,
                        }
                    ],
                    "input_objects": ["项目人工成本分摊"],
                    "output_objects": ["项目人工成本分摊"],
                    "triggered_alerts": [{"title": "人工成本分摊双签", "alert_level": "橙", "risk_kind": "本体规则", "fact": "dual_signed=False", "policy_clause": "第30—32条"}],
                }
            ]
        if "UNWIND labels(n) AS label" in statement:
            return [{"label": "Activity", "cnt": 110}, {"label": "Project", "cnt": 12}]
        if "RETURN count(r) AS cnt" in statement:
            return [{"cnt": 320}]
        if "MATCH (p:Project {id: $project_id})-[:HAS_COST_ITEM]->(c:CostVariance)" in statement:
            return [
                {
                    "code": "C01",
                    "group": "人工成本",
                    "category": "自有员工成本",
                    "budget": 500000.0,
                    "actual": 620000.0,
                    "variance": 120000.0,
                    "variance_pct": 24.0,
                    "is_overrun": True,
                    "budget_missing": False,
                    "activity_code": "PM.05.05",
                    "activity_name": "项目管理部与经营管理部双签",
                    "activity_trigger": "月度工时汇总并生成分摊表",
                    "activity_outcome": "双签确认的人工成本分摊表",
                    "owner_role": "项目管理部",
                    "process_name": "工时填报、人工成本分摊及入账",
                    "governed_rules": [
                        {
                            "id": "cb9b59a5bdc65bfda1dea6c1dfe334b7",
                            "name": "人工成本分摊双签",
                            "citation": "第30—32条",
                            "expression": "自有及劳务外包人工成本分摊明细表须经项目管理部与经营管理部双签确认",
                        }
                    ],
                }
            ]
        if "MATCH (p:Project {id: $project_id})" in statement and "estimated_gross_profit" in statement:
            return [
                {
                    "id": (parameters or {}).get("project_id", 1),
                    "project_code": "PMP-001",
                    "name": "测试项目",
                    "estimated_gross_profit": -170000.0,
                    "eac_overrun_amount": 120000.0,
                    "is_loss": True,
                }
            ]
        return []


def _make_temp_db() -> str:
    fd, path = tempfile.mkstemp(suffix=".db")
    os.close(fd)
    return path


class TestNeo4jKGIntegration(unittest.TestCase):
    def test_readonly_cypher_guard_blocks_mutations(self):
        client = Neo4jClient(Neo4jConfig(http_url="http://mock-neo4j:7474"))
        for bad in [
            "CREATE (n:Test) RETURN n",
            "MATCH (n) DETACH DELETE n",
            "MATCH (n) SET n.x = 1 RETURN n",
            "MERGE (n:Test {id: 1}) RETURN n",
            "CALL dbms.components()",
        ]:
            with self.assertRaises(Neo4jError):
                client.run_readonly_cypher(bad)

    def test_build_sync_payload_aligns_ontology_and_runtime(self):
        db_path = _make_temp_db()
        try:
            app = create_app(db_path=db_path, seed=True)
            kg = app.state.container.graph_kg
            payload = kg.build_sync_payload()

            self.assertEqual(len(payload["processes"]), 10)
            self.assertEqual(len(payload["activities"]), 110)
            self.assertEqual(len(payload["object_types"]), 25)
            self.assertEqual(len(payload["rules"]), 35)
            self.assertEqual(len(payload["attachments"]), 20)
            self.assertEqual(len(payload["db_tables"]), 12)
            self.assertEqual(len(payload["field_bindings"]), 141)
            self.assertEqual(len(payload["projects"]), 12)
            self.assertEqual(len(payload["stages"]), 12 * 110)
            self.assertTrue(
                any(
                    c["activity_code"] in ("PM.05.05", "PM.04.06", "PM.06.04")
                    for c in payload["cost_items"]
                )
            )
            self.assertGreater(len(payload["events"]), 0)
            self.assertGreater(len(payload["field_gaps"]), 0)
        finally:
            if os.path.exists(db_path):
                os.remove(db_path)

    def test_sync_and_cypher_tools_and_routes(self):
        db_path = _make_temp_db()
        try:
            app = create_app(db_path=db_path, seed=True)
            fake = FakeNeo4jClient()
            kg = GraphKGService(app.state.container.queries, client=fake)
            app.state.container.graph_kg = kg
            app.state.container.ai.tools = AIToolRegistry(app.state.container.queries, graph_kg=kg)

            sync_res = kg.sync_all()
            self.assertTrue(sync_res["ok"])
            self.assertEqual(sync_res["counts"]["activities"], 110)
            self.assertEqual(sync_res["counts"]["projects"], 12)
            self.assertTrue(any("DETACH DELETE" in s for s, _ in fake.writes))

            tool_names = {t["function"]["name"] for t in app.state.container.ai.tools.tool_schemas()}
            self.assertTrue(
                {
                    "graph_loss_attribution",
                    "graph_node_compliance",
                    "graph_downstream_impact",
                    "graph_upstream_root_cause",
                    "graph_portfolio_diagnosis",
                    "graph_field_lineage",
                    "graph_attachment_mapping",
                    "graph_overdue_field_gaps",
                }.issubset(tool_names)
            )

            loss = app.state.container.ai.tools.execute("graph_loss_attribution", {"project_id": 1})
            self.assertEqual(loss["source"], "neo4j_cypher")
            self.assertTrue(loss["project"]["is_loss"])
            self.assertEqual(loss["cost_attributions"][0]["activity_trigger"], "月度工时汇总并生成分摊表")
            self.assertEqual(loss["cost_attributions"][0]["activity_outcome"], "双签确认的人工成本分摊表")
            self.assertIn("双签确认", loss["cost_attributions"][0]["governed_rules"][0]["expression"])

            upstream = app.state.container.ai.tools.execute(
                "graph_upstream_root_cause", {"project_id": 1, "activity_code": "PM.05.05"}
            )
            self.assertEqual(upstream["source"], "neo4j_cypher")
            self.assertEqual(upstream["seed_activities"], ["PM.05.05"])
            self.assertEqual(upstream["intra_process_upstreams"][0]["from_code"], "PM.05.02")
            self.assertEqual(upstream["intra_process_upstreams"][0]["from_trigger"], "项目组成员提交周工时")
            self.assertEqual(upstream["intra_process_upstreams"][0]["from_outcome"], "已审核项目工时台账")
            self.assertEqual(upstream["cross_process_upstreams"][0]["from_code"], "PM.04.03")
            self.assertEqual(upstream["object_dependencies"][0]["object_name"], "项目工时台账")
            self.assertIn("expression", upstream["object_dependencies"][0]["object_rules"][0])

            lineage = app.state.container.ai.tools.execute(
                "graph_field_lineage", {"table": "labor_allocations", "column": "operations_signed"}
            )
            self.assertEqual(lineage["fields"][0]["attachments"][0]["code"], "附件9")

            gaps_tool = app.state.container.ai.tools.execute(
                "graph_overdue_field_gaps", {"project_id": 1, "overdue_only": True}
            )
            self.assertEqual(gaps_tool["summary"]["overdue_count"], 1)
            self.assertEqual(gaps_tool["gaps"][0]["overdue_days"], 45)

            with TestClient(app) as client:
                r_status = client.get("/api/graph/status")
                self.assertEqual(r_status.status_code, 200)
                self.assertTrue(r_status.json()["connected"])

                r_loss = client.get("/api/graph/projects/1/loss-attribution")
                self.assertEqual(r_loss.status_code, 200)
                self.assertEqual(r_loss.json()["project"]["project_code"], "PMP-001")
                self.assertIn("activity_trigger", r_loss.json()["cost_attributions"][0])

                r_comp = client.get(
                    "/api/graph/projects/1/compliance", params={"activity_code": "PM.05.05"}
                )
                self.assertEqual(r_comp.status_code, 200)
                self.assertEqual(r_comp.json()["activity_code"], "PM.05.05")
                self.assertEqual(r_comp.json()["stages"][0]["trigger"], "月度工时汇总并生成分摊表")
                self.assertEqual(r_comp.json()["stages"][0]["outcome"], "双签确认的人工成本分摊表")
                self.assertIn("expression", r_comp.json()["stages"][0]["rules"][0])

                r_up = client.get(
                    "/api/graph/projects/1/upstream", params={"activity_code": "PM.05.05"}
                )
                self.assertEqual(r_up.status_code, 200)
                self.assertEqual(r_up.json()["seed_activities"], ["PM.05.05"])
                self.assertEqual(r_up.json()["intra_process_upstreams"][0]["from_code"], "PM.05.02")
                self.assertEqual(r_up.json()["cross_process_upstreams"][0]["from_code"], "PM.04.03")
                self.assertEqual(r_up.json()["object_dependencies"][0]["producer_code"], "PM.05.02")

                r_fld = client.get(
                    "/api/graph/lineage/fields",
                    params={"table": "labor_allocations", "column": "operations_signed"},
                )
                self.assertEqual(r_fld.status_code, 200)
                self.assertEqual(r_fld.json()["fields"][0]["object_name"], "项目人工成本分摊")

                r_att = client.get("/api/graph/lineage/attachments", params={"attachment_no": 9})
                self.assertEqual(r_att.status_code, 200)
                self.assertEqual(r_att.json()["attachments"][0]["code"], "附件9")

                r_gap = client.get("/api/graph/gaps/overdue", params={"project_id": 1, "overdue_only": True})
                self.assertEqual(r_gap.status_code, 200)
                self.assertEqual(r_gap.json()["gaps"][0]["activity_code"], "PM.05.05")
                self.assertEqual(r_gap.json()["gaps"][0]["entry_hash"], "#/imports/timesheet")

                inc_res = client.post("/api/graph/sync/1")
                self.assertEqual(inc_res.status_code, 200)
                self.assertEqual(inc_res.json()["mode"], "incremental")
                self.assertTrue(any("DETACH DELETE child, p" in s for s, _ in fake.writes))

                ev_res = client.get("/api/graph/projects/1/evidence")
                self.assertEqual(ev_res.status_code, 200)
                ev_json = ev_res.json()
                self.assertEqual(ev_json["source"], "neo4j_cypher")
                self.assertEqual(ev_json["related_field_lineage"][0]["table"], "labor_allocations")
                self.assertEqual(ev_json["stage_states"][0]["activity_code"], "PM.05.05")
                self.assertEqual(ev_json["stage_states"][0]["alert_count"], 1)
                self.assertEqual(ev_json["field_gaps"][0]["overdue_days"], 45)
                self.assertIn("upstream_root_causes", ev_json)
                self.assertEqual(ev_json["upstream_root_causes"]["intra_process_upstreams"][0]["from_code"], "PM.05.02")

                # 业务写入口自动触发 schedule_sync，且 AI/Graph 路径不触发
                scheduled: List[Optional[int]] = []
                kg.schedule_sync = lambda project_id=None: scheduled.append(project_id)  # type: ignore[method-assign]
                app.state.container.ai.graph_kg = kg
                self.assertIsNotNone(app.state.container.ai._safe_project_graph_evidence(1))
                client.post("/api/graph/sync/1")
                self.assertEqual(scheduled, [])
                client.post("/api/projects/1/snapshots", json={"snapshot_label": "自动同步测试"})
                self.assertEqual(scheduled, [1])
        finally:
            if os.path.exists(db_path):
                os.remove(db_path)


    def test_prompt_tool_references_and_triage_contract(self):
        import re
        from pmp.ai.prompts import ASSISTANT_QA_SYSTEM, CONTEXTUAL_TRIAGE_SYSTEM

        forbidden_tokens = [
            "submit_answer",
            "read_definition",
            "traverse_definition",
            "query_objects",
            "traverse_links",
            "query_handovers",
            "query_network",
            "query_concept_usages",
            "analyze_rule_change",
            "evaluate_rule",
            "verify_object",
            "simulate_process",
            "probe_chain",
        ]
        for tok in forbidden_tokens:
            self.assertNotIn(tok, ASSISTANT_QA_SYSTEM)

        from pmp.ai.investigation_tools import InvestigationToolRegistry

        registered = {t["function"]["name"] for t in InvestigationToolRegistry.tool_schemas()}
        backtick_ids = set(re.findall(r"`([a-z][a-z0-9_]+)`", ASSISTANT_QA_SYSTEM))
        non_tool_identifiers = {
            "trigger", "outcome", "expression", "primary_role", "co_roles",
            "portfolio", "project", "cost_trace", "closeout", "completeness",
            "profit_bridge", "change_history", "correlations", "budget_masking",
            "acceptance_risk", "is_voided",
        }
        mentioned_tools = {x for x in backtick_ids if x not in non_tool_identifiers}
        self.assertTrue(mentioned_tools.issubset(registered), f"未知工具引用: {mentioned_tools - registered}")
        self.assertEqual(mentioned_tools, registered)

        for key in (
            "ai_attention_level",
            "noise_reduction_applied",
            "noise_reduction_reason",
            "executive_verdict",
            "root_cause_hypotheses",
            "unadjusted_scenarios",
            "tailored_actions",
            "业务常态降噪",
            "程序确定事实",
            "AI交叉研判·待核实",
        ):
            self.assertIn(key, CONTEXTUAL_TRIAGE_SYSTEM)


if __name__ == "__main__":
    unittest.main()
