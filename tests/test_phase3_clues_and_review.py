"""Phase 3 自动化验收测试：
1. 非结构化材料 AI 线索抽取：无密钥时严格报错（禁止假装 AI 降级），有模型返回时按契约入库为「待核实」并保留原文摘录；
2. 人工复核闭环：采纳转整改跟踪（to_risk）、采纳登记证据并即时重算生命线（to_evidence）、驳回不污染正式台账。
"""

from __future__ import annotations

import json
import os
import tempfile
import unittest
from datetime import date
from typing import Any, Dict

from pmp.ai.client import AIServiceError, AIConfig, OpenAICompatibleClient
from pmp.ai.workflows import AIWorkflows
from pmp.application.analytics_query import AnalyticsQuery
from pmp.application.project_cmd import ProjectCommands
from pmp.infra.database import Database


class _StubLLMClient(OpenAICompatibleClient):
    """测试专用桩客户端：模拟真实 DeepSeek JSON 响应结构。"""

    def __init__(self, payload: Dict[str, Any]) -> None:
        super().__init__(AIConfig(base_url="https://stub", api_key="sk-stub", model="deepseek-chat"))
        self._payload = payload

    @property
    def enabled(self) -> bool:
        return True

    def chat_with_meta(self, system_prompt: str, user_prompt: str, **kwargs: Any) -> Dict[str, Any]:
        return {
            "content": json.dumps(self._payload, ensure_ascii=False),
            "reasoning_content": "",
            "model": "deepseek-chat",
            "latency_ms": 120,
        }


class TestPhase3CluesAndReview(unittest.TestCase):
    def setUp(self) -> None:
        self._tmpdir = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self._tmpdir.name, "test_phase3.db")
        self.db = Database(self.db_path)
        self.queries = AnalyticsQuery(self.db)
        self.commands = ProjectCommands(self.db, self.queries)

        proj = self.commands.create_project({
            "name": "智慧园区二期交付项目",
            "project_code": "XM-2026-P3",
            "contract_no": "HT-2026-P3",
            "status": "已立项执行",
            "business_type": "系统集成类项目",
            "contract_amount": 2_000_000.0,
            "project_manager": "陈经理",
            "branch": "华东分公司",
            "baseline": {
                "cost_items": {"自有员工成本": 1_000_000.0},
                "planned_duration_days": 120,
                "actual_elapsed_days": 110,
                "milestones": [
                    {"name": "客户终验", "planned_end": "2026-05-01", "status": "进行中", "is_final_acceptance": True}
                ],
                "payment_plan": [
                    {"name": "终验款", "planned_date": "2026-05-20", "amount": 800_000.0, "precondition_milestone": "客户终验"}
                ],
            },
        })
        self.pid = proj["project"]["id"]

    def tearDown(self) -> None:
        self._tmpdir.cleanup()

    def test_extract_clues_requires_real_llm_when_unconfigured(self) -> None:
        """未配置真实模型密钥时必须显式抛出 AIServiceError，严禁伪造 AI 抽取结果。"""
        disabled_client = OpenAICompatibleClient(AIConfig(base_url="", api_key="", model="deepseek-chat"))
        wf = AIWorkflows(self.queries, client=disabled_client)
        with self.assertRaises(AIServiceError):
            wf.extract_unstructured_clues(
                self.pid, "会议纪要", "12月经营会.docx", "项目经理承诺6月底前完成终验并回款80万。"
            )

    def test_extract_clues_persists_pending_review_and_adopts_into_risk_and_evidence(self) -> None:
        """AI 抽取线索入库为待核实 -> 人工采纳转整改跟踪 + 采纳转证据并重算生命线 + 驳回。"""
        stub = _StubLLMClient({
            "clues": [
                {
                    "clue_type": "管理承诺",
                    "title": "6月底前提交客户终验并回款",
                    "content": "经营会上承诺在 2026-06-30 前推动客户完成终验签字并收回 80 万尾款。",
                    "excerpt": "陈经理在会上明确承诺6月30日前完成终验签字并回款80万元。",
                    "suggested_stage_key": "PM.08.02",
                    "suggested_owner": "陈经理",
                    "suggested_due_date": "2026-06-30",
                },
                {
                    "clue_type": "验收标准",
                    "title": "客户正式验收单（已签章）",
                    "content": "客户已于 2026-06-28 签署终验单原件。",
                    "excerpt": "甲方信息部已于6月28日完成终验单盖章确认。",
                    "suggested_stage_key": "PM.08.02",
                    "suggested_owner": "陈经理",
                    "suggested_due_date": "2026-06-28",
                },
                {
                    "clue_type": "风险线索",
                    "title": "误识别的无关事项",
                    "content": "非本项目相关讨论。",
                    "excerpt": "其他项目讨论片段",
                    "suggested_stage_key": "PM.07.01",
                    "suggested_owner": "陈经理",
                    "suggested_due_date": "",
                },
            ]
        })
        wf = AIWorkflows(self.queries, client=stub)
        res = wf.extract_unstructured_clues(
            self.pid, "会议纪要", "12月生产经营会.docx", "陈经理在会上明确承诺6月30日前完成终验签字并回款80万元。", "钱总"
        )
        self.assertEqual(res["extracted_count"], 3)
        self.assertTrue(all(c["review_status"] == "待核实" for c in res["clues"]))

        c1, c2, c3 = res["clues"]

        # 1. 采纳线索 1 -> 转为整改跟踪项
        r1 = self.commands.review_clue(c1["id"], "已采纳", "钱总", "纳入重点督办", adopt_action="to_risk")
        self.assertEqual(r1["clue"]["review_status"], "已采纳")
        risks = [x for x in r1["project_detail"]["changes_and_risks"] if x["record_type"] == "风险预警"]
        self.assertTrue(any("[线索采纳]" in x["title"] for x in risks))

        # 2. 采纳线索 2 -> 写入节点证据并触发项目生命线重算
        r2 = self.commands.review_clue(c2["id"], "已采纳", "陈经理", "已核对盖章扫描件", adopt_action="to_evidence")
        fin_stage = next(
            s for s in r2["project_detail"]["process_lifecycle"]["stages"] if s["key"] == "PM.08.02"
        )
        check = next(c for c in fin_stage["checks"] if c["key"] == "final_acceptance")
        self.assertEqual(check["evidences"][0]["check_key"], "final_acceptance")
        self.assertEqual(check["evidences"][0]["verification_status"], "缺少证据待核实")

        # 3. 驳回线索 3 -> 不新增风险或证据
        r3 = self.commands.review_clue(c3["id"], "已驳回", "陈经理", "非本项目事项")
        self.assertEqual(r3["clue"]["review_status"], "已驳回")

    def test_manual_clue_registration(self) -> None:
        """无大模型时也可手工登记会议承诺线索并走人工复核闭环。"""
        clue = self.commands.create_manual_clue(self.pid, {
            "source_doc_type": "会议纪要",
            "source_doc_name": "周例会纪要",
            "clue_type": "管理承诺",
            "title": "下周五前补齐外协分包合同",
            "content": "需在 2026-07-10 前补签外协合同并关联 OA 单号。",
            "suggested_owner": "陈经理",
            "suggested_due_date": "2026-07-10",
        })
        self.assertEqual(clue["review_status"], "待核实")
        self.assertEqual(len(self.queries.get_project_detail(self.pid)["clues"]), 1)
        self.assertEqual(len(self.queries.get_project_detail(self.pid, as_of=date(2026, 7, 1))["clues"]), 0)


if __name__ == "__main__":
    unittest.main()
