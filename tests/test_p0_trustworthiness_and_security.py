"""P0 阶段自动化验收测试：数据一致性、指标口径与筛选聚合、制度溯源、权限隔离与预算护栏。"""

from __future__ import annotations

import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from pmp.ai.client import AIConfig, OpenAICompatibleClient
from pmp.ai.sql_guard import SQLGuardError, execute_readonly_sql
from pmp.api.app import create_app
from pmp.api.deps import AppContainer
from pmp.application.access_control import (
    AccessContext,
    AccessDeniedError,
    build_access_context,
    narrow_with_frontend_scope,
)
from pmp.application.graph_kg_service import APP_SCOPE, GraphKGService
from pmp.domain.config import LEDGER_CATEGORIES_BY_TYPE
from pmp.infra.neo4j_client import Neo4jClient, Neo4jConfig, Neo4jError


class StatefulFakeNeo4jClient:
    """记录写入语句并维护 :PMPGraphMeta 状态的模拟 Neo4j 客户端，用于验证一致性与隔离策略。"""

    def __init__(self, *, edition: str = "community") -> None:
        self.config = Neo4jConfig(
            http_url="http://mock-neo4j:7474",
            read_only=False,
            allow_dynamic_cypher_on_community=True,
        )
        self.writes: list[tuple[str, dict]] = []
        self.meta: dict | None = None
        self.project_ids: list[int] = []
        self.field_binding_count: int = 0
        self.edition = edition

    @property
    def enabled(self) -> bool:
        return True

    def ping(self) -> dict:
        return {
            "enabled": True,
            "connected": True,
            "url": self.config.http_url,
            "database": "neo4j",
            "neo4j_edition": self.edition,
            "supports_db_rbac": self.edition == "enterprise",
        }

    def probe_edition(self) -> dict:
        return {
            "edition": self.edition,
            "version": "5.26.0",
            "supports_db_rbac": self.edition == "enterprise",
        }

    def run_cypher(self, statement: str, parameters: dict | None = None, **kwargs) -> list[dict]:
        params = dict(parameters or {})
        self.writes.append((statement, params))
        return []

    def run_batch(self, statements: list[tuple[str, dict]]) -> list[list[dict]]:
        for stmt, params in statements:
            self.writes.append((stmt, dict(params or {})))
            if "MERGE (m:PMPGraphMeta" in stmt:
                self.meta = dict(params or {})
            if "CREATE (:Project" in stmt and isinstance((params or {}).get("rows"), list):
                self.project_ids = [int(r["id"]) for r in params["rows"]]
            if "CREATE (:FieldBinding" in stmt and isinstance((params or {}).get("rows"), list):
                self.field_binding_count = len(params["rows"])
            if "DETACH DELETE child, p" in stmt and "project_id" in (params or {}):
                pid = int(params["project_id"])
                self.project_ids = [x for x in self.project_ids if x != pid]
        return [[] for _ in statements]

    def run_readonly_cypher(self, statement: str, parameters: dict | None = None, **kwargs) -> list[dict]:
        if "PMPGraphMeta" in statement:
            return [
                {
                    "meta": self.meta,
                    "p_cnt": len(self.project_ids),
                    "p_ids": list(self.project_ids),
                    "f_cnt": self.field_binding_count,
                }
            ]
        if "UNWIND labels(n)" in statement:
            return [{"label": "Project", "cnt": len(self.project_ids)}]
        if "count(r)" in statement:
            return [{"cnt": 10}]
        return []

    def run_guarded_readonly_cypher(self, statement: str, **kwargs) -> list[dict]:
        return [{"ok": 1}]


class TestP0TrustworthinessAndSecurity(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self._tmp.name, "p0_test.db")
        self.container = AppContainer.build(db_path=self.db_path, seed=True)

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def test_p01_graph_consistency_swap_detection_and_safe_rebuild(self) -> None:
        fake = StatefulFakeNeo4jClient()
        kg = GraphKGService(self.container.queries, client=fake)

        # 未同步前为 stale
        c0 = kg.check_sync_consistency()
        self.assertFalse(c0["in_sync"])
        self.assertEqual(c0["sync_state"], "stale")

        # 首次同步后应为 in_sync，且绝不使用无条件全库 DETACH DELETE
        res = kg.sync_all()
        self.assertTrue(res["ok"])
        self.assertFalse(
            any(stmt.strip().upper() == "MATCH (N) DETACH DELETE N" for stmt, _ in fake.writes)
        )
        self.assertTrue(any("pmp_scope" in stmt for stmt, _ in fake.writes))

        c1 = kg.check_sync_consistency()
        self.assertTrue(c1["in_sync"], c1["diffs"])
        self.assertEqual(c1["sync_state"], "in_sync")

        # 模拟换库（同项目数但不同 dataset_id）：必须识别为 stale
        fake.meta["dataset_id"] = "pmp-ds-another-database"
        c2 = kg.check_sync_consistency()
        self.assertFalse(c2["in_sync"])
        self.assertEqual(c2["sync_state"], "stale")
        self.assertTrue(any("dataset_id" in d for d in c2["diffs"]))

        # 模拟数据修订号递增：必须识别为 stale
        fake.meta["dataset_id"] = self.container.db.get_source_version()["dataset_id"]
        self.container.db.bump_data_revision(reason="test_mutation")
        c3 = kg.check_sync_consistency()
        self.assertFalse(c3["in_sync"])
        self.assertTrue(any("data_revision" in d for d in c3["diffs"]))

    def test_p01_missing_etc_not_written_as_zero_and_project_delete_sync(self) -> None:
        # 将某项目 baseline 的 etc_cost 设为 NULL，确认图谱同步载荷中 eac_cost/estimated_margin_rate 为 None 而非 0.0
        with self.container.db.transaction() as conn:
            pid = int(conn.execute("SELECT id FROM projects ORDER BY id LIMIT 1").fetchone()["id"])
            conn.execute("UPDATE baseline_plans SET etc_cost = NULL WHERE project_id = ?", (pid,))
            conn.execute("UPDATE projects SET status = '已立项执行' WHERE id = ?", (pid,))
            conn.execute("UPDATE settlement_and_closeout SET settlement_status = '未开始' WHERE project_id = ?", (pid,))
            # 确保实际成本小于合同额，避免触发 actual > contract 的已超额亏损路径
            conn.execute("UPDATE projects SET contract_amount = 90000000 WHERE id = ?", (pid,))

        fake = StatefulFakeNeo4jClient()
        kg = GraphKGService(self.container.queries, client=fake)
        rows = kg._build_project_runtime_rows(pid)
        proj_node = rows["projects"][0]
        self.assertFalse(proj_node["eac_reliable"])
        self.assertIsNone(proj_node["eac_cost"])
        self.assertIsNone(proj_node["estimated_margin_rate"])
        self.assertIsNone(proj_node["estimated_gross_profit"])

        # 同步后删除项目，sync_project 应返回 incremental_delete 并移除图谱节点
        kg.sync_all()
        with self.container.db.transaction() as conn:
            conn.execute("DELETE FROM projects WHERE id = ?", (pid,))
        del_res = kg.sync_project(pid)
        self.assertEqual(del_res["mode"], "incremental_delete")
        self.assertNotIn(pid, fake.project_ids)

    def test_p02_semantic_catalog_filtered_kpi_and_period_comparison(self) -> None:
        tools = self.container.ai.investigation_tools

        # 1) 语义目录必须使用真实枚举「实际成本」而非「成本发生」
        cat = tools.execute("get_semantic_catalog", {"section": "sql"})
        enums = cat["sql_schema"]["enums"]["cost_and_cash_ledger.entry_type"]
        self.assertEqual(enums, list(LEDGER_CATEGORIES_BY_TYPE.keys()))
        self.assertIn("实际成本", enums)
        self.assertNotIn("成本发生", enums)
        ledger_table = next(t for t in cat["sql_schema"]["tables"] if t["table"] == "cost_and_cash_ledger")
        self.assertIn("实际成本", ledger_table["description"])
        self.assertNotIn("成本发生", ledger_table["description"])

        # 2) 筛选组合聚合：KPI 严格按筛选子集计算，不返回全公司总数
        all_port = tools.execute("calculate_project_metrics", {"scope": "portfolio"})
        soft_port = tools.execute(
            "calculate_project_metrics",
            {"scope": "portfolio", "filters": {"business_type": "软件技术"}},
        )
        self.assertGreater(all_port["project_count"], soft_port["project_count"])
        self.assertEqual(soft_port["kpi"]["total_projects"], soft_port["project_count"])
        expected_contract = round(sum(float(p["contract_amount"] or 0.0) for p in soft_port["projects"]), 2)
        self.assertAlmostEqual(soft_port["kpi"]["total_contract_amount"], expected_contract, places=2)

        # 3) 零匹配筛选返回 0 和 None，绝不回退全公司
        zero_port = tools.execute(
            "calculate_project_metrics",
            {"scope": "portfolio", "filters": {"business_type": "不存在的类型"}},
        )
        self.assertEqual(zero_port["project_count"], 0)
        self.assertEqual(zero_port["kpi"]["total_projects"], 0)
        self.assertEqual(zero_port["kpi"]["total_contract_amount"], 0.0)
        self.assertIsNone(zero_port["kpi"]["weighted_estimated_margin_rate_pct"])
        self.assertIsNone(zero_port["kpi"]["overall_collection_rate_pct"])

        # 4) 跨期对比：无历史数据的早期基准日返回 prior_period_available=False 且变化率为 None
        cmp_res = tools.execute(
            "calculate_project_metrics",
            {
                "scope": "period_comparison",
                "as_of": "2026-12-14",
                "compare_as_of": "2010-01-01",
            },
        )
        self.assertFalse(cmp_res["prior_period_available"])
        self.assertIsNone(cmp_res["previous_kpi"])
        self.assertIsNone(cmp_res["comparison"]["total_actual_cost"]["change_pct"])

    def test_p03_policy_source_types_and_missing_dir_warning(self) -> None:
        tools = self.container.ai.investigation_tools
        res = tools.execute("search_policy", {"keyword": "逾期", "clause": "第49条"})
        self.assertTrue(res["ok"])
        self.assertIn("source_types_legend", res)
        if res["policy_doc_snippets"]:
            sn = res["policy_doc_snippets"][0]
            self.assertIn(sn["source_type"], ("official_text", "policy_digest"))
            self.assertIn("file_name", sn)
            self.assertIn("line_start", sn)
            self.assertIn("line_end", sn)
        if res["rules"]:
            self.assertEqual(res["rules"][0]["source_type"], "rule_summary")

        # 指向不存在的制度目录时必须显式提示缺失，不得静默返回空列表
        with patch.dict(os.environ, {"PMP_POLICY_DIR": "/nonexistent/policy/dir"}):
            missing_res = tools.execute("search_policy", {"keyword": "逾期"})
            self.assertTrue(missing_res["missing_sources"])
            self.assertTrue(missing_res["warnings"])

        # 验证 Dockerfile 与 .dockerignore 已纳入制度文件
        root = Path(__file__).resolve().parents[1]
        self.assertIn("制度文件/项目管理制度梳理.md", (root / "Dockerfile").read_text(encoding="utf-8"))
        self.assertIn("!制度文件/项目管理制度梳理.md", (root / ".dockerignore").read_text(encoding="utf-8"))

    def test_p04_row_level_isolation_access_control_and_cypher_guard(self) -> None:
        with self.container.db.read_session() as conn:
            pids = [int(r["id"]) for r in conn.execute("SELECT id FROM projects ORDER BY id LIMIT 2").fetchall()]
            pid1, pid2 = pids[0], pids[1]
            ctx = build_access_context(
                conn,
                user_id="pm_restricted",
                role="pm",
                display_name="受限项目经理",
                explicit_project_ids=[pid1],
            )

        # 1) SQL 行级视图隔离：仅可见 pid1，无法查到 pid2，且禁止 main.projects 绕过
        sql_res = execute_readonly_sql(
            self.db_path,
            "SELECT id, name FROM projects ORDER BY id",
            allowed_project_ids=[pid1],
        )
        self.assertEqual([r["id"] for r in sql_res["rows"]], [pid1])
        with self.assertRaises(SQLGuardError):
            execute_readonly_sql(
                self.db_path,
                "SELECT id FROM main.projects",
                allowed_project_ids=[pid1],
            )

        # 2) 工具层强制权限校验：访问未授权项目 pid2 抛 AccessDeniedError
        tools = self.container.ai.investigation_tools
        with self.assertRaises(AccessDeniedError):
            tools.execute("calculate_project_metrics", {"scope": "project", "project_id": pid2}, access_context=ctx)
        with self.assertRaises(AccessDeniedError):
            tools.execute("get_source_evidence", {"project_id": pid2}, access_context=ctx)

        # 3) 前端上下文只能收窄，不能扩大服务端授权范围
        with self.assertRaises(AccessDeniedError):
            narrow_with_frontend_scope(ctx, requested_project_ids=[pid1, pid2])

        # 4) 受限用户禁止执行任意动态 Cypher
        fake = StatefulFakeNeo4jClient()
        tools.graph_kg = GraphKGService(self.container.queries, client=fake)
        cypher_res = tools.execute(
            "query_cypher_readonly",
            {"cypher": "MATCH (p:Project) RETURN p.id LIMIT 5", "reason": "越权探测"},
            access_context=ctx,
        )
        self.assertFalse(cypher_res["ok"])
        self.assertTrue(cypher_res.get("permission_denied"))

        # 5) Neo4j 只读客户端禁止调用写入接口
        ro_client = Neo4jClient(Neo4jConfig(http_url="http://mock:7474", read_only=True))
        with self.assertRaises(Neo4jError):
            ro_client.run_cypher("CREATE (:Test)")
        with self.assertRaises(Neo4jError):
            ro_client.run_batch([("CREATE (:Test)", {})])

        # 6) FastAPI 路由越权返回 HTTP 403
        app = create_app(db_path=self.db_path, seed=False)
        with TestClient(app) as client:
            r403 = client.post(
                "/api/ai/investigate",
                headers={"x-pmp-role": "pm", "x-pmp-project-ids": str(pid1)},
                json={"question": "查项目2", "scope_project_ids": [pid2]},
            )
            self.assertEqual(r403.status_code, 403)
            self.assertEqual(r403.json()["error_code"], "ACCESS_DENIED")

            r_cons = client.get("/api/graph/consistency")
            self.assertEqual(r_cons.status_code, 200)
            self.assertIn("sync_state", r_cons.json())

    def test_p04_budget_duplicate_guard_and_data_revision_drift(self) -> None:
        """验证调查循环的重复查询熔断、数据版本漂移提示与审计日志落库。"""
        client = OpenAICompatibleClient(
            AIConfig(base_url="https://api.deepseek.com", api_key="sk-test-valid-mock", model="deepseek-flash")
        )
        revs = [1, 1, 2, 2]
        rev_idx = {"i": 0}

        def _rev_checker() -> int:
            i = min(rev_idx["i"], len(revs) - 1)
            rev_idx["i"] += 1
            return revs[i]

        # 模拟模型连续提交完全相同的 SQL 查询，触发 duplicate_query_guard 早停
        call_count = {"n": 0}

        class _FakeResp:
            def __init__(self, payload: dict) -> None:
                self._raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")

            def read(self) -> bytes:
                return self._raw

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

        def _fake_urlopen(req, timeout=90):
            call_count["n"] += 1
            if call_count["n"] <= 3:
                return _FakeResp(
                    {
                        "model": "deepseek-flash",
                        "choices": [
                            {
                                "message": {
                                    "role": "assistant",
                                    "content": "",
                                    "tool_calls": [
                                        {
                                            "id": f"tc_{call_count['n']}",
                                            "type": "function",
                                            "function": {
                                                "name": "query_sql_readonly",
                                                "arguments": json.dumps(
                                                    {"sql": "SELECT count(*) AS c FROM projects", "reason": "统计项目数"},
                                                    ensure_ascii=False,
                                                ),
                                            },
                                        }
                                    ],
                                }
                            }
                        ],
                    }
                )
            return _FakeResp(
                {
                    "model": "deepseek-flash",
                    "choices": [{"message": {"role": "assistant", "content": "已基于证据完成收敛结论。"}}],
                }
            )

        events = []
        with patch("pmp.ai.client.urlopen", side_effect=_fake_urlopen):
            for ev in client.chat_with_tools_stream(
                [{"role": "user", "content": "测试早停"}],
                self.container.ai.investigation_tools.tool_schemas(),
                self.container.ai.investigation_tools.execute,
                max_rounds=6,
                source_version_checker=_rev_checker,
            ):
                events.append(ev)

        done_ev = next(e for e in events if e["type"] == "done")
        self.assertEqual(done_ev["early_stop_reason"], "duplicate_query_guard")
        self.assertTrue(done_ev["data_version_changed"])
        self.assertTrue(any(e["type"] == "warning" and e.get("code") == "DATA_VERSION_CHANGED" for e in events))

        # 验证离线调查也会记录脱敏审计日志
        self.container.ai.client = OpenAICompatibleClient(
            AIConfig(base_url="https://api.deepseek.com", api_key="", model="deepseek-flash")
        )
        self.container.ai.run_deep_investigation("有哪些项目逾期？")
        with self.container.db.read_session() as conn:
            cnt = int(conn.execute("SELECT COUNT(*) FROM investigation_audit_logs").fetchone()[0])
            self.assertGreaterEqual(cnt, 1)


if __name__ == "__main__":
    unittest.main()
