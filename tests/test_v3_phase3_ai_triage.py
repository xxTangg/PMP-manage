"""v3.0 Phase 3（v3.0.0 AI 情境研判大脑与工程护栏）回归测试集。

覆盖 V3.0 设计方案第 2.3、7、8、10.2 节验收标准：
1. ProjectFactPacket 统一事实包组装与确定性 SHA-256 哈希；
2. 护栏 2（红灯不可降噪）：红灯项目上即使 LLM 返回「业务常态降噪」，服务端强制兜底为「立即干预」；
3. 护栏 4（SHA-256 哈希缓存）：数据未变化时二次调用命中缓存且零外部 LLM 调用，force_refresh=True 强制刷新；
4. 扩展 4 类新线索（质量返工、范围蔓延、发票流转、客户异动）抽取落库；
5. 新增 4 个 AIToolRegistry 只读工具与批量研判扫描（generate_batch_triage）。
"""

from __future__ import annotations

import json
import os
import tempfile
import unittest
from datetime import date
from typing import Any, Dict

from pmp.ai.tools import AIToolRegistry
from pmp.ai.workflows import AIWorkflows
from pmp.application.analytics_query import AnalyticsQuery
from pmp.application.project_cmd import ProjectCommands
from pmp.domain.config import RULE_ENGINE_VERSION
from pmp.infra.database import Database


class _MockLLMClient:
    """可控测试桩：记录调用次数并返回预设 JSON，用于验证工程护栏与哈希缓存。"""

    def __init__(self, response_obj: Dict[str, Any]) -> None:
        self.enabled = True
        self.response_obj = response_obj
        self.call_count = 0

    def chat_with_meta(self, system_prompt: str, user_prompt: str, **kwargs: Any) -> Dict[str, Any]:
        self.call_count += 1
        return {
            "model": "deepseek-chat-test",
            "latency_ms": 120,
            "content": json.dumps(self.response_obj, ensure_ascii=False),
            "reasoning_content": "",
        }


class TestV3Phase3AITriage(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self._tmp.name, "test_v3_p3.db")
        self.db = Database(self.db_path)
        self.query = AnalyticsQuery(self.db)
        self.cmd = ProjectCommands(self.db, self.query)

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def _create_red_project(self) -> int:
        proj = self.cmd.create_project({
            "project_code": "RED-01",
            "name": "某省政务云安全升级项目",
            "business_type": "网络安全类项目",
            "contract_amount": 5_000_000,
            "target_margin_rate": 25.0,
            "project_manager": "陈工",
            "branch": "华东分公司",
            "status": "已立项执行",
            "program_group": "云安全一期群",
            "data_as_of": "2026-06-30",
            "baseline": {
                "cost_items": {"自有员工成本": 2_500_000, "外协服务费": 1_250_000},
                "planned_duration_days": 180,
                "actual_elapsed_days": 150,
                "etc_cost": 1_800_000,
            },
        })
        pid = proj["project"]["id"]
        # 累计成本 360 万 + ETC 180 万 = EAC 540 万 > 合同 500 万 -> 亏损红灯
        self.cmd.add_ledger_entry(pid, {
            "entry_type": "实际成本", "category": "自有员工成本",
            "amount": 3_600_000, "occurred_date": "2026-06-15",
        })
        return pid

    def test_01_fact_packet_and_guardrail_red_no_noise_reduction_and_hash_cache(self) -> None:
        """红灯项目护栏兜底（禁止降噪） + SHA-256 哈希缓存命中与 force_refresh。"""
        self.assertEqual(RULE_ENGINE_VERSION, "3.0.0")
        pid = self._create_red_project()

        built1 = self.query.build_project_fact_packet(pid, as_of=date(2026, 6, 30))
        built2 = self.query.build_project_fact_packet(pid, as_of=date(2026, 6, 30))
        self.assertEqual(built1["fact_packet_hash"], built2["fact_packet_hash"])
        self.assertEqual(built1["fact_packet"]["hard_alerts"]["overall_alert_level"], "红")

        # 故意让模拟 LLM 返回「业务常态降噪」以测试服务端护栏 2
        mock_client = _MockLLMClient({
            "ai_attention_level": "业务常态降噪",
            "noise_reduction_applied": True,
            "noise_reduction_reason": "测试错误降噪",
            "executive_verdict": "项目预计亏损，须立即介入控本与锁定范围。",
            "root_cause_hypotheses": [
                {
                    "rank": 1,
                    "cause_type": "交付质量返工",
                    "certainty": "AI交叉研判·待核实",
                    "confidence": "高",
                    "summary": "成本已达 360 万且 ETC 180 万，预计亏损。",
                    "evidence_refs": ["budget_waterline_pct: 96.0%"],
                    "verify_question": "请核实 180 万剩余成本中返工占比多少？",
                }
            ],
            "unadjusted_scenarios": [
                {"horizon": "30天内", "scenario": "成本持续燃尽导致亏损扩大", "severity": "高"},
            ],
            "tailored_actions": {
                "project_manager": ["冻结非核心需求并逐项核验 ETC"],
                "sales": ["评估客户补充协议可行性"],
                "finance": ["复核在途未入账成本"],
                "management": ["经营会专题督办止损"],
            },
        })
        wf = AIWorkflows(self.query, client=mock_client)

        # 第一次调用：触发 LLM，但服务端护栏应强制将「业务常态降噪」改写为「立即干预」
        r1 = wf.generate_contextual_triage(pid, as_of=date(2026, 6, 30))
        self.assertFalse(r1["cache_hit"])
        self.assertTrue(r1["guardrail_overridden"])
        self.assertEqual(r1["ai_attention_level"], "立即干预")
        self.assertEqual(r1["noise_reduction_note"], "")
        self.assertEqual(mock_client.call_count, 1)

        # 第二次调用（数据未变化）：必须命中 SHA-256 缓存，LLM 调用次数仍为 1
        r2 = wf.generate_contextual_triage(pid, as_of=date(2026, 6, 30))
        self.assertTrue(r2["cache_hit"])
        self.assertEqual(r2["mode"], "cache")
        self.assertEqual(r2["ai_attention_level"], "立即干预")
        self.assertEqual(mock_client.call_count, 1)

        # 强制刷新：绕过缓存触发第 2 次 LLM 调用
        r3 = wf.generate_contextual_triage(pid, force_refresh=True, as_of=date(2026, 6, 30))
        self.assertFalse(r3["cache_hit"])
        self.assertEqual(mock_client.call_count, 2)

        # 批量扫描：应自动命中刚写入的缓存，不再触发新 LLM 调用
        batch_res = wf.generate_batch_triage(project_ids=[pid], as_of=date(2026, 6, 30))
        self.assertEqual(batch_res["total"], 1)
        self.assertEqual(batch_res["cache_hits"], 1)
        self.assertEqual(batch_res["refreshed"], 0)

    def test_02_extract_four_new_clue_types(self) -> None:
        """验证 4 类新线索（质量返工、范围蔓延、发票流转、客户异动）可正常抽取入库。"""
        pid = self._create_red_project()
        mock_client = _MockLLMClient({
            "clues": [
                {"clue_type": "质量返工", "title": "权限模块三次测试未过", "content": "需增派研发驻场返工", "excerpt": "连续三次测试不通过"},
                {"clue_type": "范围蔓延", "title": "客户口头要求新增报表", "content": "未签补充协议直接开发", "excerpt": "口头要求增加5张定制报表"},
                {"clue_type": "发票流转", "title": "发票卡在客户财务王主任处", "content": "已递交但未进审批流", "excerpt": "发票已交给王主任尚未入账"},
                {"clue_type": "客户异动", "title": "客户信息中心主任调岗", "content": "验收签字可能延期", "excerpt": "李主任下月调离"},
            ]
        })
        wf = AIWorkflows(self.query, client=mock_client)
        res = wf.extract_unstructured_clues(pid, "会议纪要", "12月周会纪要.txt", "权限模块连续三次测试不通过...")
        self.assertEqual(res["extracted_count"], 4)
        types = {c["clue_type"] for c in res["clues"]}
        self.assertEqual(types, {"质量返工", "范围蔓延", "发票流转", "客户异动"})

    def test_03_four_new_ai_read_only_tools(self) -> None:
        """验证 AIToolRegistry 新增 4 个 v3.0 只读工具均可正常调用。"""
        pid = self._create_red_project()
        registry = AIToolRegistry(self.query)
        names = {t["function"]["name"] for t in registry.tool_schemas()}
        self.assertTrue({
            "get_project_attribution_tree",
            "get_portfolio_forecast_sandbox",
            "get_program_group_consolidation",
            "get_project_ai_triage",
        }.issubset(names))

        attr = registry.execute("get_project_attribution_tree", {"project_id": pid})
        self.assertIn("attribution", attr)

        sandbox = registry.execute("get_portfolio_forecast_sandbox", {})
        self.assertIn("portfolio_forecast", sandbox)

        cons = registry.execute("get_program_group_consolidation", {"program_group": "云安全一期群"})
        self.assertEqual(cons["program_group"], "云安全一期群")

        triage = registry.execute("get_project_ai_triage", {"project_id": pid})
        self.assertFalse(triage["cached"])


if __name__ == "__main__":
    unittest.main()
