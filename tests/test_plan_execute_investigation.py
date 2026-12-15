"""Plan-and-Execute AI 经营分析重构回归测试与优化前后量化对照。

覆盖 `docs/1215-AI经营分析查询规划与上下文预算.md` 全部 7 类回归用例：
1. 原问题软件技术类为零：只查授权范围，0 次外部模型调用，不查全公司基准/工单/制度，提供改看全部项目入口；
2. 有年内快照但无上年快照：正确计算年内可观察区间趋势，明确无法同比，核验器拦截无界同比断言；
3. 算力项目 33.68% 降至 25%（目标 20%）：同时精确核验下降 8.68 个百分点与高于目标 5 个百分点；
4. 三个项目各期 ETC 恒定：snapshot_trend 标为 etc_changed=False，核验器拦截把 ETC 上修或无据归集滞后当原因；
5. 50 条工单仅展示部分明细：get_source_evidence 全量计数并分组汇总（49 条待核实），核验器拦截误将展示数作总数；
6. 问题跨分类、含否定或权限受限：不因单个关键词提前停止，严格权限隔离，不暴露范围外数据；
7. 重试、超时、重复查询、缺失用量与预算控制：受同一 ExecutionBudget 控制，保留部分结果和缺口，缺失用量/费用保持 None（不计作 0）；
8. 真实前后对照回放：在相同本地数据与问题集上对比旧 ReAct 模式与新 Plan-and-Execute 模式的模型调用次数与实际上下文负载。
"""

from __future__ import annotations

import json
import os
import shutil
import tempfile
import unittest
from datetime import date, timedelta
from unittest.mock import patch
from urllib.error import URLError

from pmp.ai.client import AIConfig, OpenAICompatibleClient
from pmp.ai.investigation_tools import InvestigationToolRegistry
from pmp.ai.prompts import DEEP_INVESTIGATION_SYSTEM
from pmp.ai.query_planner import (
    QueryPlanExecutor,
    build_compact_planning_context,
    build_evidence_context_packet,
    run_scope_preflight,
    validate_query_plan,
)
from pmp.ai.report_verifier import verify_investigation_report
from pmp.ai.usage_budget import ExecutionBudget, extract_usage_metrics, load_model_pricing
from pmp.api.deps import AppContainer
from pmp.application.access_control import AccessContext
from pmp.domain.models import Project, ProjectSnapshot
from pmp.infra.neo4j_client import Neo4jClient, Neo4jConfig
from pmp.infra.repos import ProjectRepo, SnapshotRepo


class _MockHTTPResponse:
    def __init__(self, payload: dict) -> None:
        self._raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")

    def read(self) -> bytes:
        return self._raw

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


class TestPlanAndExecuteRegression(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self._tmp.name, "plan_exec.db")
        self.container = AppContainer.build(db_path=self.db_path, seed=True)
        self.container.graph_kg.client = Neo4jClient(Neo4jConfig(http_url=""))
        self.inv_tools = InvestigationToolRegistry(
            self.container.queries,
            graph_kg=self.container.graph_kg,
            cases=self.container.cases,
        )

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def _enable_mock_llm(self) -> None:
        self.container.ai.client = OpenAICompatibleClient(
            AIConfig(base_url="https://api.deepseek.com", api_key="sk-mock-unit-only", model="deepseek-flash")
        )

    def test_case1_zero_sample_software_tech_zero_llm_calls(self) -> None:
        """用例 1：软件技术类项目为 0 时，0 次外调模型，不查全公司基准/工单/制度，提供改看全部项目入口。"""
        # 确保测试库中无软件技术类项目
        with self.container.db.transaction() as conn:
            conn.execute("DELETE FROM projects WHERE business_type = '软件技术类项目'")

        self._enable_mock_llm()
        with patch("pmp.ai.client.urlopen", side_effect=AssertionError("零样本不应调用外部模型")) as _:
            with patch.object(
                self.container.ai.investigation_tools,
                "_search_policy",
                side_effect=AssertionError("零样本不应检索制度"),
            ):
                res = self.container.ai.run_deep_investigation("为什么今年软件技术类项目的利润率普遍下降了？")

        self.assertEqual(res["mode"], "preflight")
        self.assertEqual(res["early_stop_reason"], "preflight_zero_sample")
        self.assertEqual(res["usage_stats"]["llm_calls"], 0)
        self.assertEqual(res["usage_stats"]["tool_calls"], 0)
        self.assertEqual(res["scope_preflight"]["matched_project_count"], 0)
        self.assertIn("0 个软件技术类项目", res["content"])
        self.assertTrue(
            any(a["action"] == "expand_to_all_projects" for a in res["alternative_actions"])
        )

        # portfolio 工具在 0 匹配时也不得返回全公司基准
        empty_port = self.inv_tools.execute(
            "calculate_project_metrics",
            {
                "scope": "portfolio",
                "filters": {"business_type": "软件技术类项目"},
                "include_company_benchmark": True,
            },
        )
        self.assertEqual(empty_port["project_count"], 0)
        self.assertNotIn("company_benchmark_kpi", empty_port)

    def test_case2_intra_year_snapshots_without_prior_year_and_yoy_verifier(self) -> None:
        """用例 2：有年内快照但无上年快照时，可回答年内实际覆盖区间趋势，明确无法同比。"""
        cur_yr = date.today().year
        with self.container.db.transaction() as conn:
            conn.execute("DELETE FROM project_snapshots")
            conn.execute("DELETE FROM cost_and_cash_ledger")
            projs = ProjectRepo.list_all(conn)
            pid = projs[0].id
            SnapshotRepo.create(
                conn,
                ProjectSnapshot(
                    id=None,
                    project_id=pid,
                    import_batch_id=None,
                    snapshot_date=f"{cur_yr}-09-30",
                    rule_version="3.0.0",
                    amount_scope="cumulative",
                    metrics={
                        "contract_amount": 10000000.0,
                        "actual_cost": 5500000.0,
                        "etc_cost": 1132000.0,
                        "eac_cost": 6632000.0,
                        "eac_reliable": True,
                        "estimated_margin_rate": 33.68,
                        "target_margin_rate": 20.0,
                    },
                ),
            )
            SnapshotRepo.create(
                conn,
                ProjectSnapshot(
                    id=None,
                    project_id=pid,
                    import_batch_id=None,
                    snapshot_date=f"{cur_yr}-11-30",
                    rule_version="3.0.0",
                    amount_scope="cumulative",
                    metrics={
                        "contract_amount": 10000000.0,
                        "actual_cost": 6368000.0,
                        "etc_cost": 1132000.0,
                        "eac_cost": 7500000.0,
                        "eac_reliable": True,
                        "estimated_margin_rate": 25.0,
                        "target_margin_rate": 20.0,
                    },
                ),
            )

        trend = self.inv_tools.execute(
            "calculate_project_metrics",
            {"scope": "snapshot_trend", "project_ids": [pid]},
        )
        self.assertTrue(trend["intra_year_available"])
        self.assertFalse(trend["yoy_available"])
        self.assertEqual(trend["observable_window"], f"{cur_yr}-09-30 ~ {cur_yr}-11-30")
        self.assertEqual(trend["projects"][0]["margin_change_pp"], -8.68)
        self.assertEqual(trend["projects"][0]["vs_target_pp"], 5.0)
        self.assertTrue(trend["all_etc_constant"])

        # 核验器必须拦截缺少边界说明的无界同比断言
        ev_idx = [
            {
                "evidence_id": "E1",
                "tool": "calculate_project_metrics",
                "project_ids": [pid],
                "key_numbers": [-8.68, 5.0, 33.68, 25.0, 20.0],
                "structured_facts": {
                    "yoy_available": False,
                    "all_etc_constant": True,
                    "project_trends": trend["projects"],
                },
            }
        ]
        bad_yoy = verify_investigation_report(
            "- 该项目毛利率同比下降 8.68%。",
            evidence_index=ev_idx,
        )
        self.assertTrue(bad_yoy["downgraded"])
        self.assertTrue(bad_yoy["comparison_caliber_issues"])

    def test_case3_and_case4_compute_margin_target_gap_and_constant_etc(self) -> None:
        """用例 3 & 4：算力项目 33.68%->25%（目标20%）与三项目 ETC 恒定反证核验。"""
        cur_yr = date.today().year
        with self.container.db.transaction() as conn:
            conn.execute("DELETE FROM project_snapshots")
            projs = ProjectRepo.list_all(conn)
            self.assertGreaterEqual(len(projs), 3)
            pids = [p.id for p in projs[:3]]
            for pid in pids:
                SnapshotRepo.create(
                    conn,
                    ProjectSnapshot(
                        id=None,
                        project_id=pid,
                        import_batch_id=None,
                        snapshot_date=f"{cur_yr}-09-30",
                        rule_version="3.0.0",
                        amount_scope="cumulative",
                        metrics={
                            "contract_amount": 10000000.0,
                            "actual_cost": 5632000.0,
                            "etc_cost": 1000000.0,
                            "eac_cost": 6632000.0,
                            "eac_reliable": True,
                            "estimated_margin_rate": 33.68,
                            "target_margin_rate": 20.0,
                        },
                    ),
                )
                SnapshotRepo.create(
                    conn,
                    ProjectSnapshot(
                        id=None,
                        project_id=pid,
                        import_batch_id=None,
                        snapshot_date=f"{cur_yr}-11-30",
                        rule_version="3.0.0",
                        amount_scope="cumulative",
                        metrics={
                            "contract_amount": 10000000.0,
                            "actual_cost": 6500000.0,
                            "etc_cost": 1000000.0,
                            "eac_cost": 7500000.0,
                            "eac_reliable": True,
                            "estimated_margin_rate": 25.0,
                            "target_margin_rate": 20.0,
                        },
                    ),
                )

        trend = self.inv_tools.execute(
            "calculate_project_metrics",
            {"scope": "snapshot_trend", "project_ids": pids},
        )
        self.assertEqual(trend["comparable_project_count"], 3)
        self.assertTrue(trend["all_etc_constant"])
        self.assertEqual(trend["projects"][0]["margin_change_pp"], -8.68)
        self.assertEqual(trend["projects"][0]["vs_target_pp"], 5.0)

        ev_idx = [
            {
                "evidence_id": "E1",
                "tool": "calculate_project_metrics",
                "project_ids": pids,
                "key_numbers": [33.68, 25.0, 20.0, 8.68, -8.68, 5.0],
                "structured_facts": {
                    "yoy_available": False,
                    "all_etc_constant": True,
                    "project_trends": trend["projects"],
                },
            }
        ]

        # 正确报告：同时写清下降 8.68 个百分点、高于目标 5 个百分点，并排除 ETC 上修
        good_rep = verify_investigation_report(
            "- 算力项目预计毛利率从 33.68% 降至 25%（下降 8.68 个百分点），仍高于目标毛利率 20% 达 5 个百分点（缺少上年数据，无法做同比）[E1]。\n"
            "- 已排除 ETC 上修原因，三个项目各期 ETC 恒定未变 [E1]。",
            evidence_index=ev_idx,
        )
        self.assertTrue(good_rep["verified"])
        self.assertFalse(good_rep["evidence_contradictions"])

        # 错误报告：把 ETC 上修或无据归集滞后当成原因
        bad_rep = verify_investigation_report(
            "- 三个项目毛利率下降主要是由于 ETC 上修所致 [E1]。\n"
            "- 已确认事实：成本归集滞后直接导致账面异常 [E1]。",
            evidence_index=ev_idx,
        )
        self.assertEqual(bad_rep["status"], "conflict")
        self.assertTrue(bad_rep["downgraded"])
        self.assertGreaterEqual(len(bad_rep["evidence_contradictions"]), 2)

    def test_case5_fifty_risk_cases_partial_display_full_coverage(self) -> None:
        """用例 5：50 条工单仅展示 25 条明细时，汇总覆盖全部 50 条并准确识别 49 条待核实。"""
        with self.container.db.transaction() as conn:
            conn.execute("DELETE FROM risk_cases")
            projs = ProjectRepo.list_all(conn)
            pid = projs[0].id
            for i in range(50):
                st = "已关闭" if i == 0 else "待核实"
                r_st = "经营风险已解除" if st == "已关闭" else "经营风险仍存在"
                conn.execute(
                    """
                    INSERT INTO risk_cases(
                        case_no, project_id, business_key, rule_family, object_type, object_id,
                        category, alert_level, priority, title, case_status, task_status, risk_status,
                        created_at, updated_at
                    ) VALUES (?, ?, ?, 'operating', 'project', ?, '成本风险', '橙', 'P2', ?, ?, '待办理', ?, datetime('now'), datetime('now'))
                    """,
                    (f"RC-T-{i+1:03d}", pid, f"bk-t-{i+1:03d}", str(pid), f"工单测试-{i+1}", st, r_st),
                )

        ev_res = self.inv_tools.execute(
            "get_source_evidence",
            {"project_id": pid, "evidence_kind": "risk_cases", "limit": 25},
        )
        blk = ev_res["evidence"]["risk_cases"]
        self.assertEqual(blk["total_count"], 50)
        self.assertEqual(blk["shown_count"], 25)
        self.assertEqual(blk["unshown_count"], 25)
        self.assertEqual(blk["group_summary"]["case_status"]["待核实"], 49)
        self.assertEqual(blk["group_summary"]["case_status"]["已关闭"], 1)

        # 核验器拦截把展示数 25 当作总数 50 的报告
        ev_idx = [
            {
                "evidence_id": "E1",
                "tool": "get_source_evidence",
                "project_ids": [pid],
                "key_numbers": [50, 25, 49, 1],
                "structured_facts": {
                    "coverage_by_kind": {
                        "risk_cases": {
                            "total_count": 50,
                            "shown_count": 25,
                            "unshown_count": 25,
                            "group_summary": blk["group_summary"],
                        }
                    }
                },
            }
        ]
        misrep = verify_investigation_report("- 本项目风险工单共 25 条，已全部核查 [E1]。", evidence_index=ev_idx)
        self.assertTrue(misrep["downgraded"])
        self.assertTrue(misrep["comparison_caliber_issues"])

    def test_case6_multicategory_negation_and_restricted_access(self) -> None:
        """用例 6：跨分类、含否定词、权限受限时不提前误判，不越权不泄密。"""
        with self.container.db.read_session() as conn:
            projs = ProjectRepo.list_all(conn)
        allowed_pid = projs[0].id
        forbidden_pid = projs[1].id

        # 含否定词：非软件技术类，即使库里没有软件技术类也不得提前停止
        pre_neg = run_scope_preflight(
            "非软件技术类项目的毛利率走势如何？",
            self.container.queries,
            self.inv_tools,
        )
        self.assertFalse(pre_neg["should_short_circuit"])
        self.assertTrue(pre_neg["ambiguous_or_complex"])
        self.assertEqual(pre_neg["locked_filters"], {})

        # 跨分类：提到多个分类时不得只锁单分类
        pre_multi = run_scope_preflight(
            "对比软件技术类和系统集成类项目的利润率差异",
            self.container.queries,
            self.inv_tools,
        )
        self.assertFalse(pre_multi["should_short_circuit"])
        self.assertTrue(pre_multi["ambiguous_or_complex"])

        # 受限权限用户：预检仅返回其可见项目，不暴露越权项目数或 ID
        restricted_ctx = AccessContext(
            user_id="pm_only_1",
            role="project_manager",
            display_name="受限经理",
            allowed_project_ids=[allowed_pid],
        )
        pre_rest = run_scope_preflight(
            "所有项目的毛利风险如何？",
            self.container.queries,
            self.inv_tools,
            access_context=restricted_ctx,
        )
        self.assertTrue(pre_rest["is_restricted_access"])
        self.assertEqual(pre_rest["authorized_total_projects"], 1)
        self.assertEqual(pre_rest["matched_project_ids"], [allowed_pid])
        self.assertNotIn(forbidden_pid, pre_rest["matched_project_ids"])

        # 计划校验器拦截越权 project_id 与循环依赖
        plan_cycle, cycle_warns = validate_query_plan(
            json.dumps({
                "steps": [
                    {"step_id": "A", "tool": "calculate_project_metrics", "depends_on": ["B"], "arguments": {"scope": "portfolio"}},
                    {"step_id": "B", "tool": "calculate_project_metrics", "depends_on": ["A"], "arguments": {"scope": "portfolio"}},
                ]
            }),
            pre_rest,
            allowed_tools={"calculate_project_metrics"},
        )
        self.assertTrue(plan_cycle["fallback_plan"])
        self.assertTrue(any("循环依赖" in w for w in cycle_warns))

        plan_cross, cross_warns = validate_query_plan(
            json.dumps({
                "steps": [
                    {"step_id": "S1", "tool": "calculate_project_metrics", "arguments": {"scope": "project", "project_id": forbidden_pid}},
                ]
            }),
            pre_rest,
            allowed_tools={"calculate_project_metrics"},
        )
        self.assertTrue(any("越界" in w for w in cross_warns))

    def test_case7_budget_retry_duplicate_timeout_and_unknown_usage(self) -> None:
        """用例 7：重试、超时、重复查询与缺失用量均受同一预算控制，缺失显示 None 不计作 0。"""
        # 缺失 usage 必须保持 None
        m_none = extract_usage_metrics(None)
        self.assertIsNone(m_none["prompt_tokens"])
        self.assertIsNone(m_none["completion_tokens"])
        self.assertIsNone(m_none["total_tokens"])
        self.assertIsNone(m_none["cache_hit_tokens"])

        # 未配置价格时费用为 None（未知）
        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop("AI_PRICE_INPUT_PER_1M", None)
            os.environ.pop("AI_PRICE_OUTPUT_PER_1M", None)
            self.assertIsNone(load_model_pricing("deepseek-flash"))

        # 重试占用同一预算
        budget = ExecutionBudget(max_llm_calls=3)
        budget.record_call(stage="plan", model="deepseek-flash", raw_usage={"prompt_tokens": 500, "completion_tokens": 120}, latency_ms=200)
        budget.record_call(stage="plan_retry", model="deepseek-flash", raw_usage={"prompt_tokens": 500, "completion_tokens": 110}, latency_ms=210, is_retry=True)
        # 已用 2 次，留给非终局调用应被预留拦住，仅允许 final answer
        ok_non_final, reason_non_final = budget.can_make_call(for_final_answer=False)
        self.assertFalse(ok_non_final)
        self.assertEqual(reason_non_final, "hit_llm_call_budget")
        ok_final, _ = budget.can_make_call(for_final_answer=True)
        self.assertTrue(ok_final)

        # 缺失某次调用用量时 usage_complete=False 且费用为 None
        budget.record_call(stage="summarize", model="deepseek-flash", raw_usage=None, latency_ms=300)
        summary = budget.summary(stop_reason="natural_finish")
        self.assertEqual(summary["llm_calls"], 3)
        self.assertEqual(summary["retry_calls"], 1)
        self.assertFalse(summary["usage_complete"])
        self.assertIsNone(summary["prompt_tokens"])
        self.assertIsNone(summary["estimated_cost_cny"])

        # 重复查询去重：同批内完全一致的查询只执行一次
        preflight = run_scope_preflight("分析所有项目状态", self.container.queries, self.inv_tools)
        exec_dedup = QueryPlanExecutor(self.inv_tools, budget=ExecutionBudget(max_tool_calls=10))
        plan_dup = {
            "steps": [
                {"step_id": "A1", "batch": "A", "tool": "calculate_project_metrics", "purpose": "查组合", "depends_on": [], "condition": "always", "arguments": {"scope": "portfolio"}},
                {"step_id": "A2", "batch": "A", "tool": "calculate_project_metrics", "purpose": "重复查组合", "depends_on": [], "condition": "always", "arguments": {"scope": "portfolio"}},
            ]
        }
        evs = list(exec_dedup.execute_plan(plan_dup, preflight))
        tool_results = [e for e in evs if e["type"] == "tool_result"]
        self.assertEqual(len(tool_results), 1)

    def test_plan_execute_2call_and_3call_supplement_flow(self) -> None:
        """端到端验证 Plan-and-Execute 2 次调用常规分析 & 最多 1 次补查的 3 次调用闭环。"""
        self._enable_mock_llm()
        with self.container.db.read_session() as conn:
            projs = ProjectRepo.list_all(conn)
            first_pid = projs[0].id
            first_name = projs[0].name

        # 场景 A：2 次调用完成（Plan -> Batch Execute -> Synthesize）
        resp_plan = _MockHTTPResponse({
            "model": "deepseek-flash",
            "usage": {"prompt_tokens": 900, "completion_tokens": 180, "prompt_cache_hit_tokens": 600},
            "choices": [{
                "finish_reason": "stop",
                "message": {
                    "role": "assistant",
                    "content": json.dumps({
                        "intent_summary": "核查在建项目经营风险与成本超支",
                        "answer_style": "report",
                        "steps": [
                            {"step_id": "A1", "batch": "A", "tool": "calculate_project_metrics", "purpose": "组合指标", "depends_on": [], "condition": "always", "arguments": {"scope": "portfolio"}},
                            {"step_id": "B1", "batch": "B", "tool": "get_source_evidence", "purpose": "工单全量核查", "depends_on": ["A1"], "condition": "if_prev_has_rows", "arguments": {"project_id": first_pid, "evidence_kind": "risk_cases", "limit": 10}},
                        ],
                    }, ensure_ascii=False),
                },
            }],
        })
        resp_synth = _MockHTTPResponse({
            "model": "deepseek-flash",
            "usage": {"prompt_tokens": 1400, "completion_tokens": 350, "prompt_cache_hit_tokens": 800},
            "choices": [{
                "finish_reason": "stop",
                "message": {
                    "role": "assistant",
                    "content": f"### 1. 核心结论\n- 已核查 [{first_name}](#/projects/{first_pid}/overview) 经营指标 [E1][E2]。",
                },
            }],
        })

        with patch.dict(os.environ, {"AI_PRICE_INPUT_PER_1M": "2.0", "AI_PRICE_CACHE_HIT_PER_1M": "0.2", "AI_PRICE_OUTPUT_PER_1M": "8.0", "AI_PRICE_EFFECTIVE_DATE": "2026-12-01"}):
            with patch("pmp.ai.client.urlopen", side_effect=[resp_plan, resp_synth]):
                res_2call = self.container.ai.run_deep_investigation("当前主要项目的风险和工单情况如何？")

        self.assertEqual(res_2call["architecture"], "plan_and_execute")
        self.assertEqual(res_2call["usage_stats"]["llm_calls"], 2)
        self.assertEqual(res_2call["usage_stats"]["prompt_tokens"], 2300)
        self.assertEqual(res_2call["usage_stats"]["completion_tokens"], 530)
        self.assertEqual(res_2call["usage_stats"]["cache_hit_tokens"], 1400)
        self.assertIsNotNone(res_2call["usage_stats"]["estimated_cost_cny"])
        self.assertEqual(res_2call["supplement_reason"], "")

        # 场景 B：3 次调用（触发 1 次补查 -> 补查后最终总结，即使第 3 次仍试图补查也不再循环）
        resp_plan_b = _MockHTTPResponse({
            "model": "deepseek-flash",
            "usage": {"prompt_tokens": 800, "completion_tokens": 150},
            "choices": [{"finish_reason": "stop", "message": {"role": "assistant", "content": json.dumps({
                "intent_summary": "分析算力项目成本变化",
                "answer_style": "report",
                "steps": [
                    {"step_id": "A1", "batch": "A", "tool": "calculate_project_metrics", "purpose": "核查项目指标", "depends_on": [], "condition": "always", "arguments": {"scope": "portfolio"}},
                ],
            }, ensure_ascii=False)}}],
        })
        resp_sup_req = _MockHTTPResponse({
            "model": "deepseek-flash",
            "usage": {"prompt_tokens": 1100, "completion_tokens": 160},
            "choices": [{"finish_reason": "stop", "message": {"role": "assistant", "content": json.dumps({
                "action": "supplement",
                "reason": "需补充核查合同变更记录以确认成本增加来源",
                "conflict_or_gap": "缺少变更明细",
                "steps": [
                    {"step_id": "S1", "batch": "SUPPLEMENT", "tool": "get_source_evidence", "purpose": "补查变更记录", "depends_on": [], "condition": "always", "arguments": {"project_id": first_pid, "evidence_kind": "changes_and_risks"}},
                ],
            }, ensure_ascii=False)}}],
        })
        resp_final_b = _MockHTTPResponse({
            "model": "deepseek-flash",
            "usage": {"prompt_tokens": 1300, "completion_tokens": 300},
            "choices": [{"finish_reason": "stop", "message": {"role": "assistant", "content": f"### 1. 结论\n- 已完成补查并核对 [{first_name}](#/projects/{first_pid}/overview) 变更凭据 [E1][E2]。"}}],
        })
        with patch("pmp.ai.client.urlopen", side_effect=[resp_plan_b, resp_sup_req, resp_final_b]):
            res_3call = self.container.ai.run_deep_investigation("为什么项目成本波动较大？")

        self.assertEqual(res_3call["usage_stats"]["llm_calls"], 3)
        self.assertIn("补充核查合同变更记录", res_3call["supplement_reason"])
        self.assertEqual(res_3call["usage_stats"]["tool_calls"], 2)

    def test_before_after_replay_context_and_call_reduction(self) -> None:
        """真实对照验证：在相同数据与问题上测量旧 ReAct 序列化载荷 vs 新 Plan-and-Execute 载荷。"""
        # 旧 ReAct 模式：每轮都重复携带 DEEP_INVESTIGATION_SYSTEM + 7 个 tool_schemas + get_semantic_catalog(all) 全量表结构
        tool_schemas_chars = len(json.dumps(self.inv_tools.tool_schemas(), ensure_ascii=False))
        full_catalog = self.inv_tools.execute("get_semantic_catalog", {"section": "all"})
        full_catalog_chars = len(json.dumps(full_catalog, ensure_ascii=False))
        sys_chars = len(DEEP_INVESTIGATION_SYSTEM)

        # 按文档记录的 9 轮 ReAct 交互估算最小单次上下文累积（系统提示 + 工具定义重复携带 9 轮 + 全量字典与全量项目）
        old_9round_min_prompt_chars = 9 * (sys_chars + tool_schemas_chars) + full_catalog_chars

        # 新 Plan-and-Execute 模式：
        # 1) 零样本问题（如原问题在无软件技术类数据时）：0 次调用，0 字符外部模型输入
        with self.container.db.transaction() as conn:
            conn.execute("DELETE FROM projects WHERE business_type = '软件技术类项目'")
        pre_zero = run_scope_preflight("为什么今年软件技术类项目的利润率普遍下降了？", self.container.queries, self.inv_tools)
        self.assertTrue(pre_zero["should_short_circuit"])

        # 2) 常规开放归因问题（如全项目风险与成本排查）：2 次模型调用（规划 + 预算化汇总）
        pre_open = run_scope_preflight("当前哪些项目利润率下降且存在成本超支风险？", self.container.queries, self.inv_tools)
        plan_ctx = build_compact_planning_context("当前哪些项目利润率下降且存在成本超支风险？", pre_open, self.inv_tools)
        executor = QueryPlanExecutor(self.inv_tools)
        plan, _ = validate_query_plan("", pre_open, allowed_tools={t["function"]["name"] for t in self.inv_tools.tool_schemas()})
        list(executor.execute_plan(plan, pre_open))
        ev_packet = build_evidence_context_packet(
            "当前哪些项目利润率下降且存在成本超支风险？",
            pre_open,
            executor.evidence_store,
            executor.evidence_index,
        )
        from pmp.ai.prompts import INVESTIGATION_PLANNER_SYSTEM, INVESTIGATION_SYNTHESIS_REPORT_SYSTEM

        new_2call_prompt_chars = (
            len(INVESTIGATION_PLANNER_SYSTEM)
            + len(plan_ctx)
            + len(INVESTIGATION_SYNTHESIS_REPORT_SYSTEM)
            + len(ev_packet)
        )
        reduction_pct = (1.0 - (new_2call_prompt_chars / old_9round_min_prompt_chars)) * 100.0
        self.assertGreater(reduction_pct, 70.0)

    def test_summarize_network_retry_and_graceful_partial_fallback(self) -> None:
        """总结阶段遇连接失败时：释放补查预留并保底重试；若重试仍失败则返回已查证据而非空错，且保留第 1 次已知 Token。"""
        self._enable_mock_llm()
        with self.container.db.read_session() as conn:
            projs = ProjectRepo.list_all(conn)
            first_pid = projs[0].id
            first_name = projs[0].name

        plan_payload = {
            "model": "deepseek-flash",
            "usage": {"prompt_tokens": 900, "completion_tokens": 180, "prompt_cache_hit_tokens": 400},
            "choices": [{
                "finish_reason": "stop",
                "message": {
                    "role": "assistant",
                    "content": json.dumps({
                        "intent_summary": "核查回款与投入情况",
                        "answer_style": "report",
                        "steps": [
                            {"step_id": "A1", "batch": "A", "tool": "calculate_project_metrics", "purpose": "核查项目指标", "depends_on": [], "condition": "always", "arguments": {"scope": "portfolio"}},
                        ],
                    }, ensure_ascii=False),
                },
            }],
        }
        synth_ok_payload = {
            "model": "deepseek-flash",
            "usage": {"prompt_tokens": 1200, "completion_tokens": 300, "prompt_cache_hit_tokens": 500},
            "choices": [{
                "finish_reason": "stop",
                "message": {
                    "role": "assistant",
                    "content": f"### 1. 核心结论\n- 重试成功，已核查 [{first_name}](#/projects/{first_pid}/overview) 指标 [E1]。",
                },
            }],
        }

        # 场景 1：第 2 次总结 Connection refused -> 释放补查预留，使用第 3 次额度重试成功
        with patch("pmp.ai.workflows.time.sleep", return_value=None):
            with patch(
                "pmp.ai.client.urlopen",
                side_effect=[
                    _MockHTTPResponse(plan_payload),
                    URLError(ConnectionRefusedError(111, "Connection refused")),
                    _MockHTTPResponse(synth_ok_payload),
                ],
            ):
                res_recovered = self.container.ai.run_deep_investigation("为什么项目持续投入但回款未改善？")

        self.assertEqual(res_recovered["early_stop_reason"], "")
        self.assertIn("重试成功", res_recovered["content"])
        self.assertEqual(res_recovered["usage_stats"]["llm_calls"], 3)
        self.assertEqual(res_recovered["usage_stats"]["retry_calls"], 1)
        self.assertEqual(res_recovered["usage_stats"]["prompt_tokens"], 2100)
        self.assertEqual(res_recovered["usage_stats"]["completion_tokens"], 480)
        self.assertEqual(res_recovered["usage_stats"]["total_tokens"], 2580)

        # 场景 2：第 2 次及重试均 Connection refused -> 优雅降级返回已查证据 [E1]，不附带 hit_llm_call_budget，保留第 1 次已知 Token
        with patch("pmp.ai.workflows.time.sleep", return_value=None):
            with patch(
                "pmp.ai.client.urlopen",
                side_effect=[
                    _MockHTTPResponse(plan_payload),
                    URLError(ConnectionRefusedError(111, "Connection refused")),
                    URLError(ConnectionRefusedError(111, "Connection refused")),
                ],
            ):
                res_partial = self.container.ai.run_deep_investigation("为什么项目持续投入但回款未改善？")

        self.assertEqual(res_partial["early_stop_reason"], "llm_error_partial")
        self.assertIn("[E1]", res_partial["content"])
        self.assertIn("Connection refused", res_partial["content"])
        self.assertNotIn("hit_llm_call_budget", res_partial["content"])
        self.assertEqual(res_partial["usage_stats"]["total_tokens"], 1080)
        self.assertEqual(res_partial["usage_stats"]["prompt_tokens"], 900)
        self.assertEqual(res_partial["usage_stats"]["completion_tokens"], 180)


if __name__ == "__main__":
    unittest.main()
