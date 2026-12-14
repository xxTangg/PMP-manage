"""Phase 2 实体关系图谱升级回归与契约测试。

覆盖：
1. build_sync_payload() 兼容保留原有设计态与运行态计数，同时提取 Customer/Branch/Person/Vendor/Contract/Invoice/RiskCase/ProcessSettlement/SettlementCloseout；
2. sync_all() 与 sync_project() 幂等写入：共享实体统一 MERGE，单项目增量同步安全 DETACH DELETE child, p 并清理孤立共享节点；
3. query_project_entity_network()：SQLite 降级模式 + Neo4j Cypher 模式（含二跳跨项目关联与 404 KeyError 透传）；
4. query_cross_project_entity_links()：SQLite 降级模式 + Neo4j Cypher 模式（含 entity_type / keyword 筛选与风险排序）；
5. Agent 6 原语 _GRAPH_STATIC_SCHEMA 已同步 Phase 2 实体标签与关系；
6. 可选 FastAPI TestClient 端到端路由验证（若环境已安装 fastapi）。
"""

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

try:
    from fastapi.testclient import TestClient  # type: ignore
    from pmp.api.app import create_app  # type: ignore

    HAS_FASTAPI = True
except ModuleNotFoundError:
    HAS_FASTAPI = False

from pmp.ai.investigation_tools import InvestigationToolRegistry, _GRAPH_STATIC_SCHEMA
from pmp.application.analytics_query import AnalyticsQuery
from pmp.application.graph_entity_ext import ENTITY_CHILD_RELS, ORPHAN_SHARED_PRUNE_CYPHER
from pmp.application.graph_kg_service import GraphKGService
from pmp.infra.database import Database
from pmp.infra.neo4j_client import Neo4jClient, Neo4jConfig, Neo4jError
from pmp.infra.seed import seed_demo_data


class FakeEntityNeo4jClient(Neo4jClient):
    """用于 Phase 2 实体图谱单测的轻量内存 Neo4j Stub。"""

    def __init__(self, fail_reads: bool = False) -> None:
        super().__init__(Neo4jConfig(http_url="http://mock-neo4j:7474"))
        self.fail_reads = fail_reads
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
        if self.fail_reads:
            raise Neo4jError("模拟 Neo4j 服务不可达")
        self.reads.append((statement, parameters or {}))
        if "p_cnt" in statement and "f_cnt" in statement:
            return [{"p_cnt": 12, "f_cnt": 141}]
        if "RETURN count(f) AS f_cnt" in statement:
            return [{"f_cnt": 141}]
        if "MATCH (p:Project {id: $project_id})" in statement and "p.estimated_margin_rate" in statement:
            pid = int((parameters or {}).get("project_id") or 1)
            if pid == 99999:
                return []
            return [
                {
                    "id": pid,
                    "project_code": "PMP-001",
                    "name": "测试实体项目",
                    "branch": "华东分公司",
                    "customer_name": "华能集团",
                    "project_manager": "张伟",
                    "status": "实施中",
                    "overall_alert_level": "红",
                    "contract_amount": 1200000.0,
                    "estimated_margin_rate": 12.5,
                    "overdue_amount": 300000.0,
                }
            ]
        if "HAS_CONTRACT|HAS_INVOICE|HAS_RISK_CASE" in statement:
            return [
                {"rel_type": "FOR_CUSTOMER", "rel_props": {}, "label": "Customer", "props": {"name": "华能集团"}},
                {"rel_type": "IN_BRANCH", "rel_props": {}, "label": "Branch", "props": {"name": "华东分公司"}},
                {"rel_type": "MANAGED_BY", "rel_props": {}, "label": "Person", "props": {"name": "张伟"}},
                {
                    "rel_type": "HAS_CONTRACT",
                    "rel_props": {},
                    "label": "Contract",
                    "props": {"uid": "1:ct:1", "contract_no": "SUB-001", "contract_type": "分包合同", "amount": 250000.0},
                },
            ]
        if "MATCH (pe:Person)-[r:WORKED_ON]->(p:Project" in statement:
            return [
                {
                    "rel_type": "WORKED_ON",
                    "rel_props": {"staff_type": "自有人员", "total_hours": 120.0},
                    "label": "Person",
                    "props": {"name": "李明"},
                }
            ]
        if "SIGNED_WITH|SIGNED_WITH_CUSTOMER" in statement and "HAS_CONTRACT" in statement and "MATCH (p:Project" in statement:
            return [
                {"contract_uid": "1:ct:1", "rel_type": "SIGNED_WITH", "label": "Vendor", "props": {"name": "蓝海分包科技"}}
            ]
        if "OWNS_CASE" in statement and "HAS_RISK_CASE" in statement and "RETURN rc.uid" in statement:
            return []
        if "shared:Customer OR shared:Person OR shared:Vendor" in statement:
            return [
                {
                    "id": 2,
                    "project_code": "PMP-002",
                    "name": "同客户关联项目",
                    "status": "实施中",
                    "overall_alert_level": "橙",
                    "contract_amount": 900000.0,
                    "overdue_amount": 100000.0,
                    "shared_via": ["Customer:华能集团"],
                }
            ]
        if "MATCH (p:Project {id: $project_id})-[:HAS_CONTRACT]->(:Contract)-[:SIGNED_WITH]->(v:Vendor)" in statement:
            return [
                {
                    "id": 3,
                    "project_code": "PMP-003",
                    "name": "同分包商关联项目",
                    "status": "实施中",
                    "overall_alert_level": "红",
                    "contract_amount": 800000.0,
                    "overdue_amount": 50000.0,
                    "shared_via": ["Vendor:蓝海分包科技"],
                }
            ]
        if "WHERE (e:Customer OR e:Vendor OR e:Person OR e:Branch)" in statement:
            return [
                {
                    "entity_type": "Customer",
                    "name": "华能集团",
                    "raw_projs": [
                        {"id": 1, "project_code": "PMP-001", "name": "项目A", "status": "实施中", "overall_alert_level": "红", "contract_amount": 1200000.0, "overdue_amount": 300000.0, "estimated_margin_rate": 12.0, "is_loss": True, "relation": "FOR_CUSTOMER"},
                        {"id": 2, "project_code": "PMP-002", "name": "项目B", "status": "实施中", "overall_alert_level": "橙", "contract_amount": 800000.0, "overdue_amount": 100000.0, "estimated_margin_rate": 18.0, "is_loss": False, "relation": "FOR_CUSTOMER"},
                    ],
                },
                {
                    "entity_type": "Vendor",
                    "name": "蓝海分包科技",
                    "raw_projs": [
                        {"id": 1, "project_code": "PMP-001", "name": "项目A", "status": "实施中", "overall_alert_level": "红", "contract_amount": 1200000.0, "overdue_amount": 300000.0, "estimated_margin_rate": 12.0, "is_loss": True, "relation": "SIGNED_WITH"},
                        {"id": 3, "project_code": "PMP-003", "name": "项目C", "status": "实施中", "overall_alert_level": "绿", "contract_amount": 500000.0, "overdue_amount": 0.0, "estimated_margin_rate": 25.0, "is_loss": False, "relation": "TRANSACTED_WITH"},
                    ],
                },
            ]
        return []


class TestPhase2EntityGraph(unittest.TestCase):
    def setUp(self) -> None:
        self._tmpdir = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self._tmpdir.name, "phase2_test.db")
        self.db = Database(self.db_path)
        seed_demo_data(self.db)
        self.queries = AnalyticsQuery(self.db)

    def tearDown(self) -> None:
        self._tmpdir.cleanup()

    def test_build_sync_payload_preserves_legacy_counts_and_extracts_entities(self) -> None:
        kg = GraphKGService(self.queries, client=FakeEntityNeo4jClient())
        payload = kg.build_sync_payload()

        # 原有设计态与运行态计数零回归
        self.assertEqual(len(payload["processes"]), 10)
        self.assertEqual(len(payload["activities"]), 110)
        self.assertEqual(len(payload["object_types"]), 25)
        self.assertEqual(len(payload["rules"]), 35)
        self.assertEqual(len(payload["attachments"]), 20)
        self.assertEqual(len(payload["db_tables"]), 12)
        self.assertEqual(len(payload["field_bindings"]), 141)
        self.assertEqual(len(payload["projects"]), 12)
        self.assertEqual(len(payload["stages"]), 12 * 110)

        # Phase 2 业务实体节点与边均成功提取且共享实体已去重
        self.assertGreater(len(payload["customers"]), 0)
        self.assertGreater(len(payload["branches"]), 0)
        self.assertGreater(len(payload["persons"]), 0)
        self.assertGreater(len(payload["contracts"]), 0)
        self.assertEqual(len(payload["customers"]), len({c["name"] for c in payload["customers"]}))
        self.assertEqual(len(payload["persons"]), len({p["name"] for p in payload["persons"]}))
        self.assertEqual(len(payload["vendors"]), len({v["name"] for v in payload["vendors"]}))

    def test_sync_all_and_sync_project_merge_shared_and_prune_orphans(self) -> None:
        fake = FakeEntityNeo4jClient()
        kg = GraphKGService(self.queries, client=fake)

        full_res = kg.sync_all()
        self.assertTrue(full_res["ok"])
        self.assertEqual(full_res["mode"], "full")
        self.assertGreater(full_res["counts"]["customers"], 0)
        self.assertGreater(full_res["counts"]["persons"], 0)
        self.assertTrue(any("MERGE (:Customer" in s for s, _ in fake.writes))
        self.assertTrue(any("MERGE (:Person" in s for s, _ in fake.writes))
        self.assertTrue(any("FOR_CUSTOMER" in s for s, _ in fake.writes))
        self.assertTrue(any("HAS_CONTRACT" in s for s, _ in fake.writes))

        fake.writes.clear()
        inc_res = kg.sync_project(1)
        self.assertTrue(inc_res["ok"])
        self.assertEqual(inc_res["mode"], "incremental")
        # 必须保留旧测试依赖的 DETACH DELETE child, p 并覆盖新业务实体子边
        self.assertTrue(any("DETACH DELETE child, p" in s and ENTITY_CHILD_RELS in s for s, _ in fake.writes))
        # 增量同步末尾必须清理孤立共享实体
        self.assertTrue(any(ORPHAN_SHARED_PRUNE_CYPHER in s for s, _ in fake.writes))
        # 共享实体使用 MERGE 而非 CREATE
        self.assertFalse(any("CREATE (:Customer" in s for s, _ in fake.writes))
        self.assertFalse(any("CREATE (:Vendor" in s for s, _ in fake.writes))

    def test_project_entity_network_sqlite_and_neo4j(self) -> None:
        # 1) Neo4j 未启用 -> SQLite 降级直出
        offline_kg = GraphKGService(self.queries, client=Neo4jClient(Neo4jConfig(http_url="")))
        net_sql = offline_kg.query_project_entity_network(1)
        self.assertEqual(net_sql["source"], "sqlite_fallback")
        self.assertEqual(net_sql["project"]["id"], 1)
        self.assertGreater(net_sql["summary"]["node_count"], 2)
        self.assertGreater(net_sql["summary"]["edge_count"], 1)
        node_types = {n["entity_type"] for n in net_sql["nodes"]}
        self.assertIn("Project", node_types)
        self.assertIn("Person", node_types)

        # 不存在的项目应抛 KeyError
        with self.assertRaises(KeyError):
            offline_kg.query_project_entity_network(99999)

        # 2) Neo4j 启用且连通 -> Neo4j Cypher 模式（合并合同供应商二跳关联）
        online_kg = GraphKGService(self.queries, client=FakeEntityNeo4jClient())
        net_neo = online_kg.query_project_entity_network(1)
        self.assertEqual(net_neo["source"], "neo4j_cypher")
        rel_ids = {rp["id"] for rp in net_neo["related_projects"]}
        self.assertEqual(rel_ids, {2, 3})
        with self.assertRaises(KeyError):
            online_kg.query_project_entity_network(99999)

        # 3) Neo4j 配置但不可达 -> 自动降级 SQLite 并附带 fallback_reason
        broken_kg = GraphKGService(self.queries, client=FakeEntityNeo4jClient(fail_reads=True))
        net_fb = broken_kg.query_project_entity_network(1)
        self.assertEqual(net_fb["source"], "sqlite_fallback")
        self.assertIn("fallback_reason", net_fb)

    def test_cross_project_entity_links_sqlite_and_neo4j(self) -> None:
        # 1) SQLite 降级：验证 >=2 项目过滤与 entity_type / keyword 筛选
        offline_kg = GraphKGService(self.queries, client=Neo4jClient(Neo4jConfig(http_url="")))
        all_cross = offline_kg.query_cross_project_entity_links(limit=50)
        self.assertEqual(all_cross["source"], "sqlite_fallback")
        self.assertGreater(all_cross["summary"]["total_shared_entities"], 0)
        for ent in all_cross["entities"]:
            self.assertGreaterEqual(ent["project_count"], 2)

        only_branch = offline_kg.query_cross_project_entity_links(entity_type="Branch", limit=50)
        self.assertTrue(all(e["entity_type"] == "Branch" for e in only_branch["entities"]))

        # 2) Neo4j 模式
        online_kg = GraphKGService(self.queries, client=FakeEntityNeo4jClient())
        neo_cross = online_kg.query_cross_project_entity_links(limit=20)
        self.assertEqual(neo_cross["source"], "neo4j_cypher")
        self.assertEqual(len(neo_cross["entities"]), 2)
        self.assertEqual(neo_cross["entities"][0]["name"], "华能集团")

        neo_kw = online_kg.query_cross_project_entity_links(keyword="蓝海", limit=20)
        self.assertEqual(len(neo_kw["entities"]), 1)
        self.assertEqual(neo_kw["entities"][0]["entity_type"], "Vendor")

    def test_agent_static_graph_schema_includes_phase2_entities(self) -> None:
        labels = {item["label"] for item in _GRAPH_STATIC_SCHEMA["node_labels"]}
        for required in (
            "Customer",
            "Branch",
            "Person",
            "Vendor",
            "Contract",
            "Invoice",
            "RiskCase",
            "ProcessSettlement",
            "SettlementCloseout",
        ):
            self.assertIn(required, labels)

        rel_text = "\n".join(_GRAPH_STATIC_SCHEMA["relationship_types"])
        for rel in ("FOR_CUSTOMER", "IN_BRANCH", "MANAGED_BY", "WORKED_ON", "SIGNED_WITH", "TRANSACTED_WITH", "HAS_RISK_CASE", "OWNS_CASE"):
            self.assertIn(rel, rel_text)

        tools = InvestigationToolRegistry(self.queries)
        cat = tools.execute("get_semantic_catalog", {"section": "graph"})
        cat_labels = {item["label"] for item in cat["graph_schema"]["node_labels"]}
        self.assertIn("Vendor", cat_labels)
        self.assertIn("Customer", cat_labels)

    @unittest.skipUnless(HAS_FASTAPI, "sandbox environment does not have fastapi installed")
    def test_fastapi_entity_graph_routes(self) -> None:
        app = create_app(db_path=self.db_path, seed=False)
        with TestClient(app) as client:
            r1 = client.get("/api/graph/projects/1/entities")
            self.assertEqual(r1.status_code, 200)
            self.assertEqual(r1.json()["project"]["id"], 1)

            r2 = client.get("/api/graph/entities/cross-project")
            self.assertEqual(r2.status_code, 200)
            self.assertIn("entities", r2.json())

            r3 = client.get("/api/graph/projects/99999/entities")
            self.assertEqual(r3.status_code, 404)


if __name__ == "__main__":
    unittest.main()
