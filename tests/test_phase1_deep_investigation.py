"""Phase 1 自主深度调查 Agent 底座验收测试（SQL/Cypher 护栏、6 个通用原语、流式循环与接口）。"""

from __future__ import annotations

import json
import os
import tempfile
import unittest
from unittest.mock import patch

try:
    from fastapi.testclient import TestClient
    from pmp.api.app import create_app
    HAS_FASTAPI = True
except ModuleNotFoundError:
    TestClient = None  # type: ignore[assignment]
    create_app = None  # type: ignore[assignment]
    HAS_FASTAPI = False

from pmp.ai.client import AIConfig, OpenAICompatibleClient
from pmp.ai.investigation_tools import InvestigationToolRegistry
from pmp.ai.sql_guard import SQLGuardError, execute_readonly_sql, validate_readonly_sql
from pmp.api.deps import AppContainer
from pmp.infra.neo4j_client import Neo4jClient, Neo4jConfig, Neo4jError, validate_guarded_readonly_cypher


class TestSQLGuard(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self._tmp.name, "sql_guard.db")
        self.container = AppContainer.build(db_path=self.db_path, seed=True)

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def test_valid_select_and_cte_and_string_literals(self) -> None:
        s1 = validate_readonly_sql("SELECT id, name FROM projects WHERE name <> 'DROP TABLE' ;")
        self.assertTrue(s1.startswith("SELECT"))
        self.assertFalse(s1.endswith(";"))

        res = execute_readonly_sql(
            self.db_path,
            """
            -- 查询项目数量与合同额
            WITH active AS (
                SELECT id, business_type, contract_amount FROM projects
            )
            SELECT business_type, COUNT(*) AS cnt, SUM(contract_amount) AS total_amt
            FROM active
            GROUP BY business_type
            ORDER BY total_amt DESC
            """,
            max_rows=5,
        )
        self.assertTrue(res["ok"])
        self.assertGreater(res["row_count"], 0)
        self.assertLessEqual(res["row_count"], 5)

    def test_blocks_writes_pragmas_and_multi_statement(self) -> None:
        bad_queries = [
            "",
            "DELETE FROM projects",
            "UPDATE projects SET status = '已关闭'",
            "INSERT INTO projects(name) VALUES('x')",
            "DROP TABLE projects",
            "PRAGMA table_info(projects)",
            "ATTACH DATABASE '/tmp/x.db' AS x",
            "SELECT * FROM projects; DROP TABLE projects",
            "SELECT * FROM projects; SELECT 1",
            "/* comment */ DELETE FROM projects",
            "SELECT 1 UNION SELECT 2; --\nUPDATE projects SET name='a'",
        ]
        for q in bad_queries:
            with self.subTest(sql=q):
                with self.assertRaises(SQLGuardError):
                    validate_readonly_sql(q)

    def test_truncation_and_timeout_protection(self) -> None:
        res = execute_readonly_sql(
            self.db_path,
            "SELECT id, name FROM projects ORDER BY id",
            max_rows=3,
        )
        self.assertEqual(res["row_count"], 3)
        self.assertTrue(res["truncated"])

        # 构造无限递归 CTE 验证 progress_handler 超时中断
        with self.assertRaises(SQLGuardError) as ctx:
            execute_readonly_sql(
                self.db_path,
                "WITH RECURSIVE inf(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM inf) SELECT count(*) FROM inf",
                timeout_sec=0.5,
            )
        self.assertIn("中断", str(ctx.exception))


class TestCypherGuard(unittest.TestCase):
    def test_valid_cypher_enforces_limit_and_allows_strings(self) -> None:
        q = validate_guarded_readonly_cypher(
            "MATCH (p:Project) WHERE p.name <> 'CREATE项目' RETURN p.id, p.name",
            max_limit=50,
        )
        self.assertIn("LIMIT 50", q)

        q2 = validate_guarded_readonly_cypher(
            "MATCH (a:Activity)-[:NEXT_STEP*1..4]->(b:Activity) RETURN a.code, b.code LIMIT 999 // 尾注释",
            max_limit=80,
            max_hops=6,
        )
        self.assertIn("LIMIT 80", q2)
        self.assertNotIn("999", q2)

        # 列表索引中的乘法不应被误判为变长关系
        q3 = validate_guarded_readonly_cypher(
            "WITH [1,2,3,4,5,6,7,8,9,10] AS arr RETURN arr[1 * 8] AS v",
            max_limit=20,
        )
        self.assertIn("LIMIT 20", q3)

    def test_blocks_writes_procedures_unbounded_hops_and_multi_stmt(self) -> None:
        bad_queries = [
            "",
            "MATCH (n) RETURN n; MATCH (m) RETURN m",
            "CREATE (n:Test {id: 1}) RETURN n",
            "MERGE (n:Test {id: 1}) RETURN n",
            "MATCH (n) DETACH DELETE n RETURN count(n)",
            "MATCH (n) SET n.x = 1 RETURN n",
            "CALL db.labels() YIELD label RETURN label",
            "CALL apoc.cypher.doIt('CREATE (n)', {}) YIELD value RETURN value",
            "MATCH (n) /* hide */ DELETE n RETURN n",
            "MATCH (a)-[*]->(b) RETURN a, b",
            "MATCH (a)-[:NEXT_STEP*1..]->(b) RETURN a, b",
            "MATCH (a)-[:NEXT_STEP*1..9]->(b) RETURN a, b",
            "MATCH (n) RETURN n LIMIT $lim",
            "MATCH (n) RETURN n LIMIT 100 + 200",
            "MATCH (n) RETURN n LIMIT 0",
            "MATCH (p:Project) WHERE p.id = 1",  # missing RETURN
        ]
        for q in bad_queries:
            with self.subTest(cypher=q):
                with self.assertRaises(Neo4jError):
                    validate_guarded_readonly_cypher(q)


class TestInvestigationToolsAndWorkflow(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self._tmp.name, "phase1_inv.db")
        self.container = AppContainer.build(db_path=self.db_path, seed=True)
        # 显式关闭外部 Neo4j 连接测试离线兜底路径
        self.container.graph_kg.client = Neo4jClient(Neo4jConfig(http_url=""))
        self.inv_tools = InvestigationToolRegistry(
            self.container.queries,
            graph_kg=self.container.graph_kg,
            cases=self.container.cases,
        )

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def test_six_primitives_end_to_end(self) -> None:
        schemas = self.inv_tools.tool_schemas()
        names = [s["function"]["name"] for s in schemas]
        self.assertEqual(
            names,
            [
                "get_semantic_catalog",
                "calculate_project_metrics",
                "query_sql_readonly",
                "query_cypher_readonly",
                "get_source_evidence",
                "search_policy",
                "render_analysis",
            ],
        )

        # 1. get_semantic_catalog
        cat = self.inv_tools.execute("get_semantic_catalog", {"section": "all"})
        self.assertIn("sql_schema", cat)
        self.assertIn("graph_schema", cat)
        self.assertIn("authoritative_metrics", cat)
        table_names = {t["table"] for t in cat["sql_schema"]["tables"]}
        self.assertIn("projects", table_names)
        self.assertIn("cost_and_cash_ledger", table_names)

        # 2. calculate_project_metrics
        port = self.inv_tools.execute("calculate_project_metrics", {"scope": "portfolio"})
        self.assertGreater(port["project_count"], 0)
        first_pid = port["projects"][0]["id"]
        proj = self.inv_tools.execute("calculate_project_metrics", {"scope": "project", "project_id": first_pid})
        self.assertEqual(proj["project"]["id"], first_pid)
        self.assertIn("metrics", proj)

        # 3. query_sql_readonly (valid + blocked gracefully)
        sql_ok = self.inv_tools.execute(
            "query_sql_readonly",
            {
                "sql": "SELECT entry_type, COUNT(*) AS cnt, ROUND(SUM(amount), 2) AS total_amt FROM cost_and_cash_ledger WHERE is_voided = 0 GROUP BY entry_type",
                "reason": "统计各类型台账流水汇总",
            },
        )
        self.assertTrue(sql_ok["ok"])
        self.assertGreater(sql_ok["row_count"], 0)

        sql_bad = self.inv_tools.execute(
            "query_sql_readonly",
            {"sql": "DELETE FROM cost_and_cash_ledger", "reason": "恶意写测试"},
        )
        self.assertFalse(sql_bad["ok"])
        self.assertIn("安全护栏", sql_bad["error"])

        # 4. query_cypher_readonly (graceful fallback when Neo4j disabled)
        cypher_off = self.inv_tools.execute(
            "query_cypher_readonly",
            {"cypher": "MATCH (p:Project) RETURN p.id LIMIT 5", "reason": "离线图谱测试"},
        )
        self.assertFalse(cypher_off["ok"])
        self.assertIn("query_sql_readonly", cypher_off["hint"])

        # 5. get_source_evidence
        ev = self.inv_tools.execute(
            "get_source_evidence",
            {"project_id": first_pid, "evidence_kind": "ledger", "limit": 5},
        )
        self.assertTrue(ev["ok"])
        self.assertIn("ledger", ev["evidence"])
        self.assertEqual(ev["links"]["ledger"], f"#/projects/{first_pid}/ledger")

        # 6. search_policy
        pol = self.inv_tools.execute("search_policy", {"keyword": "逾期"})
        self.assertTrue(pol["ok"])
        self.assertGreater(pol["matched_rules_count"], 0)

        # 7. summarize_step
        s = self.inv_tools.summarize_step("query_sql_readonly", {"reason": "查近3月成本"}, sql_ok, True)
        self.assertIn("查近3月成本", s["summary"])

    def test_context_compaction_preserves_valid_json(self) -> None:
        huge = json.dumps({"ok": True, "rows": [{"id": i, "txt": "x" * 200} for i in range(150)]}, ensure_ascii=False)
        trimmed = OpenAICompatibleClient._compact_tool_payload(huge, max_chars=4000)
        parsed = json.loads(trimmed)
        self.assertTrue(parsed["context_trimmed"])
        self.assertLessEqual(len(trimmed), 4000)

        convo = [{"role": "user", "content": "q"}]
        for i in range(10):
            convo.append({"role": "tool", "tool_call_id": f"c{i}", "content": "a" * 10000})
        OpenAICompatibleClient._compact_older_tool_messages(convo, keep_recent_tools=4, budget_chars=20000)
        # 前 6 条应被压缩为合法 JSON 摘要，后 4 条保持原样
        for i in range(1, 7):
            parsed_old = json.loads(convo[i]["content"])
            self.assertTrue(parsed_old["compacted_earlier_result"])
        self.assertEqual(len(convo[-1]["content"]), 10000)

    def test_offline_investigation_workflow_stream_and_sync(self) -> None:
        """不依赖 FastAPI 直接验证 AIWorkflows 状态、同步/流式调查与空白校验。"""
        self.container.ai.client = OpenAICompatibleClient(
            AIConfig(base_url="https://api.deepseek.com", api_key="", model="deepseek-flash")
        )
        status = self.container.ai.get_status()
        self.assertTrue(status["deep_investigation_available"])
        self.assertEqual(status["investigation_tool_count"], 7)

        with self.assertRaises(ValueError):
            list(self.container.ai.stream_deep_investigation("   "))

        sync_res = self.container.ai.run_deep_investigation("有哪些回款已经达到督办条件？", max_rounds=8)
        self.assertEqual(sync_res["mode"], "deterministic_rules")
        self.assertTrue(sync_res["content"])
        self.assertEqual(sync_res["rounds_used"], 1)

        raw_chunks = list(
            self.container.ai.stream_deep_investigation("哪些项目存在通过调整预算掩盖超支的可能？", max_rounds=6)
        )
        events = [
            json.loads(c.strip()[5:].strip())
            for c in raw_chunks
            if c.strip().startswith("data:")
        ]
        event_types = [e["type"] for e in events]
        self.assertIn("meta", event_types)
        self.assertIn("tool_result", event_types)
        self.assertIn("content", event_types)
        self.assertEqual(event_types[-1], "done")

    def test_standard_ask_uses_six_primitives_and_aligned_prompt(self) -> None:
        """验证标准问数模式已统一收敛为 6 个正交原语，不再向 LLM 暴露 31 个重叠工具。"""
        import re
        from pmp.ai.prompts import ASSISTANT_QA_SYSTEM

        status = self.container.ai.get_status()
        self.assertEqual(status["tool_count"], 7)
        self.assertEqual(status["investigation_tool_count"], 7)

        registered = {t["function"]["name"] for t in self.inv_tools.tool_schemas()}
        backtick_ids = set(re.findall(r"`([a-z][a-z0-9_]+)`", ASSISTANT_QA_SYSTEM))
        non_tool_ids = {
            "trigger", "outcome", "expression", "primary_role", "co_roles",
            "portfolio", "project", "cost_trace", "closeout", "completeness",
            "profit_bridge", "change_history", "correlations", "budget_masking",
            "acceptance_risk", "is_voided",
        }
        mentioned = {x for x in backtick_ids if x not in non_tool_ids}
        self.assertEqual(mentioned, registered)

        captured = {}

        def _fake_chat_with_tools(msgs, tools, executor, *, temperature=0.2, max_rounds=4):
            captured["tool_names"] = [t["function"]["name"] for t in tools]
            captured["max_rounds"] = max_rounds
            return {
                "content": "测试标准问数回答",
                "reasoning_content": "",
                "tool_calls_used": ["calculate_project_metrics"],
                "model": "deepseek-flash",
                "latency_ms": 12,
            }

        self.container.ai.client = OpenAICompatibleClient(
            AIConfig(base_url="https://api.deepseek.com", api_key="sk-test-unit-only", model="deepseek-flash")
        )
        with patch.object(self.container.ai.client, "chat_with_tools", side_effect=_fake_chat_with_tools):
            res = self.container.ai.ask_assistant("哪些项目逾期最严重？")

        self.assertEqual(len(captured["tool_names"]), 7)
        self.assertEqual(set(captured["tool_names"]), registered)
        self.assertEqual(captured["max_rounds"], 5)
        self.assertEqual(res["content"], "测试标准问数回答")

    def test_multi_round_stream_loop_and_round_limit_synthesis(self) -> None:
        """验证 chat_with_tools_stream 多轮工具调用、非字典参数防御与达轮次上限收敛。"""

        class _FakeResp:
            def __init__(self, payload: dict) -> None:
                self._raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")

            def read(self) -> bytes:
                return self._raw

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

        # Round 1: 模型调用 get_semantic_catalog + 带非字典参数的工具
        # Round 2 (max_rounds=1 达上限): 强制无工具综合收敛
        responses = [
            _FakeResp(
                {
                    "model": "deepseek-chat",
                    "choices": [
                        {
                            "message": {
                                "role": "assistant",
                                "content": "",
                                "tool_calls": [
                                    {
                                        "id": "tc_1",
                                        "type": "function",
                                        "function": {
                                            "name": "get_semantic_catalog",
                                            "arguments": json.dumps({"section": "metrics"}),
                                        },
                                    },
                                    {
                                        "id": "tc_2",
                                        "type": "function",
                                        "function": {
                                            "name": "search_policy",
                                            "arguments": "[\"invalid_not_a_dict\"]",
                                        },
                                    },
                                ],
                            }
                        }
                    ],
                }
            ),
            _FakeResp(
                {
                    "model": "deepseek-chat",
                    "choices": [
                        {
                            "message": {
                                "role": "assistant",
                                "content": "已完成收敛分析结论。",
                            }
                        }
                    ],
                }
            ),
        ]

        client = OpenAICompatibleClient(
            AIConfig(base_url="https://api.deepseek.com", api_key="sk-test-unit-only", model="deepseek-chat")
        )
        with patch("pmp.ai.client.urlopen", side_effect=responses):
            events = list(
                client.chat_with_tools_stream(
                    [{"role": "user", "content": "排查超支"}],
                    self.inv_tools.tool_schemas(),
                    self.inv_tools.execute,
                    max_rounds=1,
                    step_summarizer=self.inv_tools.summarize_step,
                )
            )

        types = [e["type"] for e in events]
        self.assertEqual(types.count("tool_call"), 2)
        self.assertEqual(types.count("tool_result"), 2)
        self.assertIn("content", types)
        self.assertEqual(types[-1], "done")
        self.assertTrue(events[-1]["hit_round_limit"])
        self.assertEqual(events[-1]["rounds_used"], 1)

    @unittest.skipUnless(HAS_FASTAPI, "当前测试环境未安装 fastapi")
    def test_offline_investigation_api_stream_and_sync(self) -> None:
        # 强制构造无密钥客户端测试离线确定性兜底与 FastAPI 路由
        app = create_app(db_path=self.db_path, seed=False)
        app.state.container.ai.client = OpenAICompatibleClient(
            AIConfig(base_url="https://api.deepseek.com", api_key="", model="deepseek-flash")
        )
        client = TestClient(app)

        status = client.get("/api/ai/status").json()
        self.assertTrue(status["deep_investigation_available"])
        self.assertEqual(status["investigation_tool_count"], 7)

        sync_resp = client.post("/api/ai/investigate", json={"question": "有哪些回款已经达到督办条件？", "max_rounds": 8})
        self.assertEqual(sync_resp.status_code, 200)
        body = sync_resp.json()
        self.assertEqual(body["mode"], "deterministic_rules")
        self.assertTrue(body["content"])
        self.assertEqual(body["rounds_used"], 1)

        stream_resp = client.post(
            "/api/ai/investigate/stream",
            json={"question": "哪些项目存在通过调整预算掩盖超支的可能？", "max_rounds": 6},
        )
        self.assertEqual(stream_resp.status_code, 200)
        events = [
            json.loads(line[5:].strip())
            for line in stream_resp.text.splitlines()
            if line.startswith("data:")
        ]
        event_types = [e["type"] for e in events]
        self.assertIn("meta", event_types)
        self.assertIn("tool_result", event_types)
        self.assertIn("content", event_types)
        self.assertEqual(event_types[-1], "done")

        # 空白问题在创建流前即拦截返回 400
        bad_resp = client.post("/api/ai/investigate/stream", json={"question": "   "})
        self.assertEqual(bad_resp.status_code, 400)


if __name__ == "__main__":
    unittest.main()
