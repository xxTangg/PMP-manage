"""P0.1 - P0.4 核心可信度、安全切换、统一身份权限与逐条核验必过验收测试。"""

from __future__ import annotations

import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock

from fastapi.testclient import TestClient

from pmp.ai.investigation_tools import InvestigationToolRegistry
from pmp.ai.report_verifier import verify_investigation_report
from pmp.api.app import create_app
from pmp.api.deps import AppContainer
from pmp.application.access_control import build_access_context
from pmp.application.graph_kg_service import APP_SCOPE, GraphKGService
from pmp.domain.rules.ledger import from_cents, sum_money, to_cents
from pmp.infra.xlsx_reader import write_xlsx_bytes


class _StatefulFakeNeo4j:
    """模拟可检测外部节点保护、安全切换失败回滚与实际实体缺失的 Neo4j 客户端。"""

    def __init__(self, *, fail_on_batch: bool = False):
        self.enabled = True
        self.fail_on_batch = fail_on_batch
        self.config = MagicMock(allow_dynamic_cypher_on_community=True)
        self.meta: dict | None = None
        self.project_ids: set[int] = set()
        self.field_binding_count: int = 0
        self.contract_count: int = 0
        self.invoice_count: int = 0
        self.risk_case_count: int = 0
        self.key_rel_count: int = 0
        self.external_nodes: set[str] = {"ExternalCustomer:ACME"}
        self.batch_calls: int = 0
        self.executed_cyphers: list[str] = []

    def ping(self):
        return {"enabled": True, "connected": True, "edition": "community"}

    def probe_edition(self):
        return {"connected": True, "edition": "community"}

    def run_cypher(self, cypher: str, params=None):
        self.executed_cyphers.append(cypher)
        # 绝不允许清理无 pmp_scope 的外部节点
        if "DETACH DELETE" in cypher and "pmp_scope IS NULL" in cypher:
            self.external_nodes.clear()
        return []

    def run_batch(self, stmts):
        self.batch_calls += 1
        for q, _ in stmts:
            self.executed_cyphers.append(q)
        if self.fail_on_batch:
            raise RuntimeError("模拟 Neo4j 写入中途中断")
        for q, p in stmts:
            params = p or {}
            if "MERGE (m:PMPGraphMeta" in q and "data_revision" in params:
                self.meta = {
                    "app_scope": APP_SCOPE,
                    "dataset_id": params.get("dataset_id"),
                    "data_revision": params.get("data_revision"),
                    "schema_version": params.get("schema_version"),
                    "project_identity_hash": params.get("project_identity_hash"),
                    "entity_digest_hash": params.get("entity_digest_hash"),
                    "source_fingerprint": params.get("source_fingerprint"),
                    "pmp_gen": params.get("pmp_gen"),
                    "synced_at": params.get("synced_at"),
                }
            if "CREATE (:FieldBinding" in q and isinstance(params.get("rows"), list):
                self.field_binding_count = len(params["rows"])
            if "CREATE (:Project" in q and isinstance(params.get("rows"), list):
                for r in params["rows"]:
                    self.project_ids.add(int(r["id"]))
                self.key_rel_count = max(self.key_rel_count, len(self.project_ids))
            if "CREATE (:Contract" in q and isinstance(params.get("rows"), list):
                self.contract_count = len(params["rows"])
            if "CREATE (:Invoice" in q and isinstance(params.get("rows"), list):
                self.invoice_count = len(params["rows"])
            if "CREATE (:RiskCase" in q and isinstance(params.get("rows"), list):
                self.risk_case_count = len(params["rows"])
        return []

    def run_readonly_cypher(self, cypher: str, params=None):
        self.executed_cyphers.append(cypher)
        if "PMPGraphMeta" in cypher:
            return [
                {
                    "meta": self.meta,
                    "p_cnt": len(self.project_ids),
                    "p_ids": sorted(self.project_ids),
                    "f_cnt": self.field_binding_count,
                    "c_cnt": self.contract_count,
                    "inv_cnt": self.invoice_count,
                    "rc_cnt": self.risk_case_count,
                    "key_rel_cnt": self.key_rel_count,
                }
            ]
        return []

    def run_guarded_readonly_cypher(self, cypher: str, **kwargs):
        self.executed_cyphers.append(cypher)
        return [{"ok": 1}]


class TestP0Acceptance(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.db_path = str(Path(self._tmp.name) / "p0_test.db")
        self.container = AppContainer.build(db_path=self.db_path, seed=True)
        self.app = create_app(container=self.container)
        self.client = TestClient(self.app)

    def tearDown(self):
        self._tmp.cleanup()

    def test_p01_decimal_money_and_blocking_import_error_and_unified_kpi(self):
        # 1) 分位确定性金额计算无浮点尾差
        self.assertEqual(to_cents(0.1) + to_cents(0.2), 30)
        self.assertEqual(from_cents(to_cents(0.1) + to_cents(0.2)), 0.3)
        self.assertEqual(sum_money([0.1, 0.2, 123456.78]), 123457.08)

        # 2) 含无效日期错误的行禁止静默确认
        bad_xlsx = write_xlsx_bytes(
            {
                "项目经营总表": [
                    ["项目编号", "项目名称", "业务类型", "合同金额(元)", "统计日期"],
                    ["XM-BAD-01", "错误日期测试项目", "软件技术类项目", 1000000, "2026-06-30"],
                ],
                "关键里程碑计划": [
                    ["项目编号", "里程碑名称", "计划完成日期", "实际完成日期", "完成状态"],
                    ["XM-BAD-01", "初验", "NOT-A-DATE", "", "进行中"],
                ],
            }
        )
        parsed = self.container.imports.parse_workbook("bad.xlsx", bad_xlsx, operator="测试员")
        self.assertTrue(any(c.get("severity") == "error" for c in parsed["row_conflicts"]))
        with self.assertRaises(ValueError):
            self.container.imports.confirm_import(
                parsed["draft_token"],
                data_as_of="2026-06-30",
                amount_unit="元",
                amount_scope="cumulative",
            )

        # 3) 驾驶舱与 AI 工具 calculate_project_metrics 口径 100% 一致
        dash = self.client.get("/api/dashboard?business_type=软件技术类项目").json()
        tools = InvestigationToolRegistry(self.container.queries, graph_kg=self.container.graph_kg)
        ai_res = tools.execute(
            "calculate_project_metrics",
            {"scope": "portfolio", "filters": {"business_type": "软件技术类项目"}},
        )
        self.assertEqual(dash["kpi"]["total_projects"], ai_res["kpi"]["total_projects"])
        self.assertEqual(dash["kpi"]["total_contract_amount"], ai_res["kpi"]["total_contract_amount"])
        self.assertEqual(dash["kpi"]["total_actual_cost"], ai_res["kpi"]["total_actual_cost"])
        self.assertEqual(dash["kpi"]["total_eac_cost"], ai_res["kpi"]["total_eac_cost"])

    def test_p02_safe_switch_external_node_protection_and_missing_contract_detection(self):
        fake = _StatefulFakeNeo4j()
        kg = GraphKGService(self.container.queries, client=fake, read_client=fake)
        # 初次全量同步成功
        res = kg.sync_all()
        self.assertTrue(res["ok"])
        self.assertIn("ExternalCustomer:ACME", fake.external_nodes)
        self.assertTrue(kg.check_sync_consistency()["in_sync"])

        # 中途失败时保留旧代与旧元数据
        old_meta = dict(fake.meta)
        fake.fail_on_batch = True
        with self.assertRaises(RuntimeError):
            kg.sync_all()
        self.assertEqual(fake.meta, old_meta)
        self.assertIn("ExternalCustomer:ACME", fake.external_nodes)
        fake.fail_on_batch = False

        # 人为删除图谱中 1 条 Contract（不改 PMPGraphMeta）-> check_sync_consistency 必须识别为 stale
        fake.contract_count = max(0, fake.contract_count - 1)
        st = kg.check_sync_consistency()
        self.assertFalse(st["in_sync"])
        self.assertTrue(any("合同节点" in d for d in st["diffs"]))

        # 只读查询路径绝不触发整图重建
        before_batches = fake.batch_calls
        tools = InvestigationToolRegistry(self.container.queries, graph_kg=kg)
        cy_res = tools.execute("query_cypher_readonly", {"cypher": "MATCH (p:Project) RETURN p LIMIT 5", "reason": "测试只读"})
        self.assertTrue(cy_res["ok"])
        self.assertTrue(cy_res.get("graph_stale"))
        self.assertEqual(fake.batch_calls, before_batches)

    def test_p03_server_side_identity_and_route_isolation(self):
        users_cfg = {
            "branch_east": {"role": "branch", "display_name": "华东主管", "branches": ["华东分公司"]},
        }
        old_env = os.environ.get("PMP_USERS_JSON")
        os.environ["PMP_USERS_JSON"] = json.dumps(users_cfg, ensure_ascii=False)
        try:
            # 1) 未知用户绝不授予全库权限，即使伪造 x-pmp-role: executive
            r_unknown = self.client.get(
                "/api/projects",
                headers={"x-pmp-user": "evil_unknown", "x-pmp-role": "executive"},
            )
            self.assertEqual(r_unknown.status_code, 200)
            self.assertEqual(len(r_unknown.json()["items"]), 0)

            # 2) 受限用户只能看自己分支的项目，尝试访问他分支项目详情/图谱返回 403
            all_projs = self.client.get("/api/projects").json()["items"]
            other_proj = next(
                (p["project"] for p in all_projs if p["project"].get("branch") != "华东分公司"),
                None,
            )
            self.assertIsNotNone(other_proj)
            other_pid = int(other_proj["id"])
            r_detail = self.client.get(
                f"/api/projects/{other_pid}",
                headers={"x-pmp-user": "branch_east"},
            )
            self.assertEqual(r_detail.status_code, 403)
            r_graph = self.client.get(
                f"/api/graph/projects/{other_pid}/entities",
                headers={"x-pmp-user": "branch_east"},
            )
            self.assertEqual(r_graph.status_code, 403)
        finally:
            if old_env is None:
                os.environ.pop("PMP_USERS_JSON", None)
            else:
                os.environ["PMP_USERS_JSON"] = old_env

    def test_p04_per_finding_verification_sign_unit_empty_evidence_and_citations(self):
        # 1) 证据无数字时，编造 9999万元 绝不能通过核验
        res_empty = verify_investigation_report(
            "- 已确认事实：项目亏损高达 9999万元 [E1]。",
            evidence_index=[{"evidence_id": "E1", "project_ids": [1], "key_numbers": [], "sample_values": {}}],
        )
        self.assertNotEqual(res_empty["status"], "verified")
        self.assertTrue(len(res_empty["numeric_mismatches"]) >= 1)

        # 2) 正负号核验：证据为 -35%，报告写成 +35% 必须失败
        res_sign = verify_investigation_report(
            "- 已确认事实：毛利率为 +35% [E1]。",
            evidence_index=[{"evidence_id": "E1", "project_ids": [1], "key_numbers": [-35.0], "sample_values": {}}],
        )
        self.assertNotEqual(res_sign["status"], "verified")
        self.assertTrue(len(res_sign["numeric_mismatches"]) >= 1)

        # 3) 逐条隔离：结论1正确(150万元匹配1500000元)，结论2错误(引用不存在的[E99]与编造数字)
        res_iso = verify_investigation_report(
            "- 已确认事实：合同实际回款 150万元 [E1]。\n- 已确认事实：额外隐藏亏损 888万元 [E99]。",
            evidence_index=[{"evidence_id": "E1", "project_ids": [1], "key_numbers": [1500000.0], "sample_values": {}, "links": ["#/projects/1/ledger"]}],
        )
        self.assertEqual(len(res_iso["findings"]), 2)
        self.assertEqual(res_iso["findings"][0]["verification_status"], "verified")
        self.assertEqual(res_iso["findings"][0]["evidence_ids"], ["E1"])
        self.assertIn(res_iso["findings"][1]["verification_status"], ("downgraded", "unverifiable"))
        self.assertEqual(res_iso["findings"][1]["evidence_ids"], [])
        self.assertEqual(res_iso["verified_finding_count"], 1)
        self.assertEqual(res_iso["downgraded_finding_count"], 1)


if __name__ == "__main__":
    unittest.main()
