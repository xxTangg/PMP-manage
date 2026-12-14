"""验证 PMPSystem 运行态本体规则编译闭环、占位符拦截、叶子证据与 3 个本体骨架 AI 只读工具。"""

from __future__ import annotations

import json
import os
import tempfile
import unittest

from pmp.ai.tools import AIToolRegistry
from pmp.ai.workflows import AIWorkflows
from pmp.application.analytics_query import AnalyticsQuery
from pmp.domain.ontology import (
    eval_expression,
    eval_expression_with_evidence,
    format_evidence_summary,
    is_placeholder_expression,
    load_ontology,
    validate_rule_ast,
)
from pmp.infra.database import Database
from pmp.infra.repos import AuditRepo, CompiledRuleRepo
from pmp.infra.seed import seed_demo_data


class _StubLLMClient:
    """仅用于单测中验证 AIWorkflows.compile_ontology_rule_draft 的编排与安全校验护栏。"""

    def __init__(self, responses):
        self.enabled = True
        self._responses = list(responses)
        self.calls = []

    def chat_with_meta(self, system_prompt, user_prompt, **kwargs):
        self.calls.append((system_prompt, user_prompt, kwargs))
        payload = self._responses.pop(0)
        return {
            "model": "deepseek-chat-test",
            "latency_ms": 12,
            "content": json.dumps(payload, ensure_ascii=False),
            "reasoning_content": "",
        }


class TestOntologyASTAndEvidence(unittest.TestCase):
    def test_placeholder_detection_and_ast_validation(self):
        # 1. `是 == 是` 占位恒真表达式必须拦截
        placeholder_true = {"cmp": "eq", "left": {"value": True}, "right": {"value": True}}
        self.assertTrue(is_placeholder_expression(placeholder_true))
        ok, errs = validate_rule_ast(placeholder_true, allowed_fields=["amount"])
        self.assertFalse(ok)
        self.assertTrue(any("占位" in e for e in errs))

        # 2. 自比较 `x == x`（含嵌套在 all/any 内）及空集合 in 必须拦截
        self_cmp = {"cmp": "eq", "left": {"prop": "amount"}, "right": {"prop": "amount"}}
        self.assertTrue(is_placeholder_expression(self_cmp))
        ok, _ = validate_rule_ast(self_cmp, allowed_fields=["amount"])
        self.assertFalse(ok)

        nested_self_cmp = {"all": [{"cmp": "eq", "left": {"prop": "amount"}, "right": {"prop": "amount"}}]}
        ok, errs = validate_rule_ast(nested_self_cmp, allowed_fields=["amount"])
        self.assertFalse(ok)
        self.assertTrue(any("自比较" in e for e in errs))

        empty_in = {"in": {"value": {"prop": "status"}, "set": []}}
        ok, errs = validate_rule_ast(empty_in, allowed_fields=["status"])
        self.assertFalse(ok)
        self.assertTrue(any("非空" in e for e in errs))

        # 3. 幻觉字段必须拦截
        hallucinated = {"cmp": "gt", "left": {"prop": "non_existent_field"}, "right": {"value": 100}}
        ok, errs = validate_rule_ast(hallucinated, allowed_fields=["amount", "status"])
        self.assertFalse(ok)
        self.assertTrue(any("non_existent_field" in e for e in errs))

        # 4. 非法节点键（如试图注入 exec）必须拦截
        malicious = {"exec": "import os"}
        ok, _ = validate_rule_ast(malicious, allowed_fields=["amount"])
        self.assertFalse(ok)

        # 5. 非布尔顶层节点必须拦截
        non_bool_root = {"arith": {"op": "add", "left": {"prop": "amount"}, "right": {"value": 1}}}
        ok, _ = validate_rule_ast(non_bool_root, allowed_fields=["amount"])
        self.assertFalse(ok)

        # 6. 合法复杂 AST（含 dateDiffDays + abs + arith + all）必须通过
        valid_ast = {
            "all": [
                {
                    "cmp": "gt",
                    "left": {"dateDiffDays": {"start": {"prop": "planned_date"}, "end": {"today": True}}},
                    "right": {"value": 30},
                },
                {
                    "cmp": "gte",
                    "left": {"abs": {"arith": {"op": "sub", "left": {"prop": "actual_cost"}, "right": {"prop": "budget"}}}},
                    "right": {"value": 10000},
                },
            ]
        }
        self.assertFalse(is_placeholder_expression(valid_ast))
        ok, errs = validate_rule_ast(valid_ast, allowed_fields=["planned_date", "actual_cost", "budget"])
        self.assertTrue(ok, f"Unexpected errors: {errs}")

    def test_eval_expression_date_math_and_evidence(self):
        ast = {
            "all": [
                {
                    "cmp": "gt",
                    "left": {"dateDiffDays": {"start": {"prop": "due_date"}, "end": {"today": True}}},
                    "right": {"value": 30},
                },
                {
                    "cmp": "gt",
                    "left": {"prop": "unpaid_amount"},
                    "right": {"value": 0},
                },
            ]
        }
        val, ev = eval_expression_with_evidence(
            ast,
            {"due_date": "2026-01-01", "unpaid_amount": 50000.0},
            {},
            as_of="2026-03-01",
        )
        self.assertTrue(val)
        self.assertEqual([e["field"] for e in ev], ["due_date", "unpaid_amount"])
        self.assertIn("due_date=2026-01-01", format_evidence_summary(ev))
        self.assertIn("unpaid_amount=50000", format_evidence_summary(ev))

        # addDays
        add_ast = {
            "cmp": "lt",
            "left": {"addDays": {"date": {"prop": "start"}, "days": {"value": 10}}},
            "right": {"today": True},
        }
        self.assertTrue(eval_expression(add_ast, {"start": "2026-01-01"}, {}, as_of="2026-01-20"))

        # bool 不参与算术运算与数值比较（防止 Python True == 1 / False == 0 / 1 in [True] 误判）
        bool_arith = {"arith": {"op": "add", "left": {"prop": "flag"}, "right": {"value": 1}}}
        self.assertIsNone(eval_expression(bool_arith, {"flag": True}, {}))
        self.assertIsNone(
            eval_expression({"cmp": "eq", "left": {"prop": "flag"}, "right": {"value": 1}}, {"flag": True}, {})
        )
        self.assertIsNone(
            eval_expression({"cmp": "gt", "left": {"prop": "flag"}, "right": {"value": 0}}, {"flag": True}, {})
        )
        self.assertFalse(
            eval_expression({"in": {"value": {"prop": "num"}, "set": [True, False]}}, {"num": 1}, {})
        )


class TestCompiledRulesAndSkeletonToolsE2E(unittest.TestCase):
    def setUp(self):
        self._tmpdir = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self._tmpdir.name, "pmp_test.db")
        self.db = Database(self.db_path)
        seed_demo_data(self.db)
        self.queries = AnalyticsQuery(self.db)
        self.tools = AIToolRegistry(self.queries)

    def tearDown(self):
        self._tmpdir.cleanup()

    def test_schema_keeps_user_version_300(self):
        with self.db.read_session() as conn:
            ver = conn.execute("PRAGMA user_version").fetchone()[0]
            self.assertEqual(ver, 300)
            row = conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name='compiled_ontology_rules'"
            ).fetchone()
            self.assertIsNotNone(row)

    def test_runtime_compile_dry_run_activate_stale_and_disable_loop(self):
        statuses = self.queries.list_ontology_rule_statuses()
        ontology = load_ontology()
        self.assertEqual(statuses["total"], len(ontology.rules))

        # 选择一条尚未真实编译（placeholder）且绑定对象有真实投影实例的规则
        target_item = None
        ctx = None
        for item in statuses["items"]:
            if item["compile_status"] == "placeholder" and item["bound_activities"]:
                candidate_ctx = self.queries.get_rule_compilation_context(item["rule_id"])
                if candidate_ctx["instance_count"] > 0 and candidate_ctx["allowed_fields"]:
                    target_item = item
                    ctx = candidate_ctx
                    break
        self.assertIsNotNone(target_item, "应至少找到一条可验证的未编译本体规则")
        assert target_item is not None and ctx is not None

        rule_id = target_item["rule_id"]
        obj_id = ctx["target_object_id"]
        sample_fields = ctx["samples"][0]["fields"]
        # 挑一个非空字段构造必定命中至少 1 条真实实例的合法 AST
        chosen_field = next((k for k, v in sample_fields.items() if v not in (None, "")), ctx["allowed_fields"][0])
        valid_ast = {"isPresent": {"prop": chosen_field}}

        stub_llm = _StubLLMClient([
            # 1) 幻觉 object_id -> 优雅返回不可编译，不抛 KeyError
            {
                "object_id": "hallucinated_object_id",
                "match_when": "true",
                "ast_json": valid_ast,
                "explanation": "测试幻觉对象拦截",
                "cannot_compile_reason": "",
            },
            # 2) 幻觉字段草案 -> 必须被拒绝
            {
                "object_id": obj_id,
                "match_when": "true",
                "ast_json": {"isPresent": {"prop": "hallucinated_xyz_field"}},
                "explanation": "测试幻觉字段拦截",
                "cannot_compile_reason": "",
            },
            # 3) 占位符草案 `true == true` -> 必须被拒绝
            {
                "object_id": obj_id,
                "match_when": "true",
                "ast_json": {"cmp": "eq", "left": {"value": True}, "right": {"value": True}},
                "explanation": "测试占位符拦截",
                "cannot_compile_reason": "",
            },
            # 4) 合法草案 -> 干跑通过且命中真实实例
            {
                "object_id": obj_id,
                "match_when": "true",
                "ast_json": valid_ast,
                "explanation": f"当字段 {chosen_field} 存在时触发测试验证",
                "cannot_compile_reason": "",
            },
        ])
        wf = AIWorkflows(self.queries, client=stub_llm)

        draft_bad_obj = wf.compile_ontology_rule_draft(rule_id, object_id=obj_id)
        self.assertFalse(draft_bad_obj["compilable"])
        self.assertIn("不存在的目标对象", draft_bad_obj["cannot_compile_reason"])

        draft_bad_field = wf.compile_ontology_rule_draft(rule_id, object_id=obj_id)
        self.assertFalse(draft_bad_field["compilable"])
        self.assertFalse(draft_bad_field["dry_run"]["valid"])

        draft_placeholder = wf.compile_ontology_rule_draft(rule_id, object_id=obj_id)
        self.assertFalse(draft_placeholder["compilable"])
        self.assertFalse(draft_placeholder["dry_run"]["valid"])

        draft_ok = wf.compile_ontology_rule_draft(rule_id, object_id=obj_id)
        self.assertTrue(draft_ok["compilable"])
        self.assertTrue(draft_ok["dry_run"]["valid"])
        self.assertGreater(draft_ok["dry_run"]["summary"]["matched_count"], 0)
        matched_pid = draft_ok["dry_run"]["matched_samples"][0]["project_id"]

        # 批准并启用 -> 持久化 + 审计留痕
        activated = self.queries.activate_compiled_rule(
            rule_id=rule_id,
            object_id=obj_id,
            ast_json=valid_ast,
            match_when="true",
            explanation=draft_ok["draft"]["explanation"],
            operator="测试审批人",
            model_name="deepseek-chat-test",
        )
        self.assertEqual(activated["compiled_rule"]["status"], "active")

        # 单项目详情与全组合列表都必须生效并携带叶子字段证据
        detail = self.queries.get_project_detail(matched_pid)
        detail_alerts = [a for a in detail["process_lifecycle"]["rule_alerts"] if a.get("rule_id") == rule_id]
        self.assertEqual(len(detail_alerts), 1)
        self.assertEqual(detail_alerts[0]["compile_status"], "compiled_active")
        self.assertTrue(detail_alerts[0]["evidence"])
        self.assertIn("字段证据：", detail_alerts[0]["fact"])

        portfolio = self.queries.list_projects()
        port_proj = next(p for p in portfolio if p["project"]["id"] == matched_pid)
        port_alerts = [a for a in port_proj["process_lifecycle"]["rule_alerts"] if a.get("rule_id") == rule_id]
        self.assertEqual(len(port_alerts), 1)
        self.assertEqual(port_alerts[0]["compile_status"], "compiled_active")

        # 模拟 AutoOnto 规则原文变更导致哈希漂移 -> 状态变为 stale 且停止执行过期 AST
        with self.db.transaction() as conn:
            conn.execute(
                "UPDATE compiled_ontology_rules SET source_text_hash = 'drifted_hash' WHERE rule_id = ?",
                (rule_id,),
            )
        stale_statuses = self.queries.list_ontology_rule_statuses()
        stale_entry = next(i for i in stale_statuses["items"] if i["rule_id"] == rule_id)
        self.assertEqual(stale_entry["compile_status"], "stale")
        self.assertFalse(stale_entry["executable"])

        detail_after_drift = self.queries.get_project_detail(matched_pid)
        drifted_alerts = [
            a for a in detail_after_drift["process_lifecycle"]["rule_alerts"] if a.get("rule_id") == rule_id
        ]
        self.assertEqual(drifted_alerts, [])

        # 停用规则并验证审计日志
        disabled = self.queries.disable_compiled_rule(rule_id, operator="测试审批人", reason="测试回滚")
        self.assertTrue(disabled["disabled"])
        with self.db.read_session() as conn:
            self.assertIsNone(CompiledRuleRepo.get_active(conn, rule_id))
            audits = AuditRepo.list(conn, limit=20)
            actions = {a.action for a in audits}
            self.assertIn("ACTIVATE_COMPILED_RULE", actions)
            self.assertIn("DISABLE_COMPILED_RULE", actions)

    def test_three_generic_skeleton_ai_tools(self):
        schemas = self.tools.tool_schemas()
        names = {s["function"]["name"] for s in schemas}
        self.assertIn("trace_ontology_skeleton", names)
        self.assertIn("inspect_rule_evidence", names)
        self.assertIn("list_object_instances", names)
        self.assertGreaterEqual(len(names), 27)
        self.assertEqual(len(names), len(self.tools._handlers))

        projects = self.queries.list_projects()
        self.assertTrue(projects)
        pid = projects[0]["project"]["id"]

        # 1. trace_ontology_skeleton
        trace = self.tools.execute("trace_ontology_skeleton", {"project_id": pid, "direction": "both", "max_hops": 3})
        self.assertEqual(trace["project"]["id"], pid)
        self.assertTrue(trace["anchors"])
        self.assertTrue(trace["visited_stages"])

        # 2. inspect_rule_evidence
        inspected = self.tools.execute("inspect_rule_evidence", {"project_id": pid})
        self.assertEqual(inspected["project_id"], pid)
        self.assertGreater(inspected["rule_count"], 0)
        self.assertIn("compile_status", inspected["rules"][0])

        # 3. list_object_instances
        objs = self.tools.execute("list_object_instances", {"project_id": pid, "limit": 10})
        self.assertEqual(objs["project_id"], pid)
        self.assertTrue(objs["available_object_types"])
        self.assertGreater(objs["total_matched"], 0)

        first_type = objs["available_object_types"][0]["object_id"]
        filtered = self.tools.execute(
            "list_object_instances",
            {"project_id": pid, "object_type": first_type, "limit": 5},
        )
        self.assertGreater(filtered["total_matched"], 0)
        self.assertTrue(all(item["object_id"] == first_type for item in filtered["items"]))


if __name__ == "__main__":
    unittest.main()
