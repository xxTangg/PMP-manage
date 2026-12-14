"""P3 主动经营分析阶段自动化测试（临时隔离库 + Mock LLM / 离线降级）。"""

from __future__ import annotations

import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from pmp.ai.client import OpenAICompatibleClient
from pmp.api.app import create_app
from pmp.api.deps import AppContainer
from pmp.application.access_control import AccessContext
from pmp.infra.database import now_iso


def _seed_proactive_samples(container: AppContainer) -> dict[str, int]:
    """写入跨项目同供应商异常、毛利背离与持续投入无回款的合成样本。"""
    ts = now_iso()
    with container.db.transaction() as conn:
        # 项目 1：华东智算项目（目标毛利 25%，合同 100万，成本 92万 -> 毛利大幅下滑，且供应商 优科外包 异常）
        c1 = conn.execute(
            """
            INSERT INTO projects(
                project_code, name, customer_name, source, decision_type, scale_level, business_type,
                contract_amount, contract_amount_excl_tax, bid_budget, target_margin_rate,
                project_manager, branch, status, created_at, updated_at
            ) VALUES ('P-PA-01', '智算平台项目A', '某政务云客户', '公开投标', '非战略性项目', '中型', '软件技术',
                      1000000, 943396, 750000, 25.0, '王强', '华东分公司', '已立项执行', ?, ?)
            """,
            (ts, ts),
        )
        p1 = int(c1.lastrowid)
        conn.execute(
            """
            INSERT INTO baseline_plans(
                project_id, version, is_current, labor_budget, subcontract_budget, procurement_budget,
                travel_special_budget, indirect_tax_budget, total_target_cost, etc_cost, created_at
            ) VALUES (?, 1, 1, 300000, 350000, 50000, 30000, 20000, 750000, 0, ?)
            """,
            (p1, ts),
        )
        conn.execute(
            """
            INSERT INTO cost_and_cash_ledger(
                project_id, entry_type, category, amount, occurred_date, counterparty, description, created_at
            ) VALUES (?, '成本', '分包成本', 920000, '2026-12-01', '优科外包公司', '核心外包增补费用', ?)
            """,
            (p1, ts),
        )

        # 项目 2：华东数据项目B（同供应商 优科外包公司 集中大额成本 + 成本超支）
        c2 = conn.execute(
            """
            INSERT INTO projects(
                project_code, name, customer_name, source, decision_type, scale_level, business_type,
                contract_amount, contract_amount_excl_tax, bid_budget, target_margin_rate,
                project_manager, branch, status, created_at, updated_at
            ) VALUES ('P-PA-02', '数据治理项目B', '某政务云客户', '公开投标', '非战略性项目', '中型', '软件技术',
                      800000, 754717, 600000, 22.0, '李敏', '华东分公司', '验收中', ?, ?)
            """,
            (ts, ts),
        )
        p2 = int(c2.lastrowid)
        conn.execute(
            """
            INSERT INTO baseline_plans(
                project_id, version, is_current, labor_budget, subcontract_budget, procurement_budget,
                travel_special_budget, indirect_tax_budget, total_target_cost, etc_cost, created_at
            ) VALUES (?, 1, 1, 200000, 350000, 30000, 10000, 10000, 600000, 0, ?)
            """,
            (p2, ts),
        )
        conn.execute(
            """
            INSERT INTO cost_and_cash_ledger(
                project_id, entry_type, category, amount, occurred_date, counterparty, description, created_at
            ) VALUES (?, '成本', '分包成本', 650000, '2026-12-02', '优科外包公司', '外包二期集中结算', ?)
            """,
            (p2, ts),
        )
        # 为两个项目制造客户侧开票流转停滞记录
        for pid, inv_no in [(p1, "INV-PA-01"), (p2, "INV-PA-02")]:
            conn.execute(
                """
                INSERT INTO invoice_trackings(
                    project_id, invoice_no, payment_milestone, invoice_date, amount,
                    customer_flow_status, created_at, updated_at
                ) VALUES (?, ?, '阶段验收款', '2026-11-15', 200000, '停滞', ?, ?)
                """,
                (pid, inv_no, ts, ts),
            )
    container.db.bump_data_revision("seed_p3_samples")
    return {"p1": p1, "p2": p2}


class TestP3ProactiveAnalysis(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = str(Path(self.tmp_dir.name) / "p3_test.db")
        with patch.dict(os.environ, {"DEEPSEEK_API_KEY": ""}, clear=False):
            self.container = AppContainer.build(db_path=self.db_path, seed=False)
        self.pids = _seed_proactive_samples(self.container)
        self.app = create_app(container=self.container)
        self.client = TestClient(self.app)

    def tearDown(self) -> None:
        self.tmp_dir.cleanup()

    def test_proactive_cross_project_discovery_dedup_and_offline_fallback(self) -> None:
        # 1. 无 LLM 密钥时手动扫描：应发现跨项目供应商异常、毛利背离、客户验收停滞与持续投入无回款，且保留规则预警统计
        r1 = self.client.post("/api/ai/proactive/run", json={"trigger_type": "manual"})
        self.assertEqual(r1.status_code, 200)
        d1 = r1.json()
        self.assertEqual(d1["status"], "completed")
        self.assertFalse(d1["llm_used"])
        self.assertGreaterEqual(d1["findings_created"], 3)
        self.assertIn("确定性规则", d1["offline_notice"])

        findings = self.client.get("/api/ai/proactive/findings").json()["findings"]
        types = {f["hypothesis_type"] for f in findings}
        self.assertIn("vendor_cross_project_cost", types)
        self.assertIn("revenue_margin_divergence", types)
        self.assertIn("customer_acceptance_delay", types)
        self.assertIn("ongoing_cost_no_collection", types)

        # 2. 无新证据重复触发：不应重复生成发现（dedup_skipped > 0 且 findings_created == 0）
        r2 = self.client.post("/api/ai/proactive/run", json={"trigger_type": "import_complete"})
        self.assertEqual(r2.status_code, 200)
        d2 = r2.json()
        self.assertEqual(d2["findings_created"], 0)
        self.assertEqual(d2["findings_updated"], 0)
        self.assertGreaterEqual(d2["dedup_skipped"], 3)

    def test_proactive_retraction_and_revision_on_counter_evidence(self) -> None:
        self.client.post("/api/ai/proactive/run", json={"trigger_type": "manual"})
        findings_before = self.client.get("/api/ai/proactive/findings").json()["findings"]
        vendor_finding = next(f for f in findings_before if f["hypothesis_type"] == "vendor_cross_project_cost")
        self.assertEqual(vendor_finding["status"], "待核实")

        # 制造反证：将项目2中供应商 优科外包公司 的成本台账作废 -> 跨项目条件不再满足
        with self.container.db.transaction() as conn:
            conn.execute(
                "UPDATE cost_and_cash_ledger SET is_voided = 1, void_reason = '反证核销' WHERE project_id = ?",
                (self.pids["p2"],),
            )
        self.container.db.bump_data_revision("counter_evidence_void_vendor")

        r_recheck = self.client.post("/api/ai/proactive/run", json={"trigger_type": "period_close"})
        self.assertEqual(r_recheck.status_code, 200)
        self.assertGreaterEqual(r_recheck.json()["findings_retracted"], 1)

        findings_after = self.client.get("/api/ai/proactive/findings?include_retracted=true").json()["findings"]
        retracted = next(f for f in findings_after if f["finding_key"] == vendor_finding["finding_key"])
        self.assertEqual(retracted["status"], "已撤回")
        self.assertIn("反证", retracted["revision_note"])

    def test_periodic_llm_requires_admin_opt_in_and_respects_budget(self) -> None:
        # 即使配置了 LLM Key，默认 periodic_llm_enabled=False，定时触发不得调用外部 LLM
        fake_client = OpenAICompatibleClient()
        fake_client.config.api_key = "test-key-mock"
        self.container.ai.client = fake_client

        # 非管理员尝试开启定时 LLM 应被拒绝 (403)
        r_deny = self.client.put(
            "/api/ai/proactive/config",
            json={"periodic_llm_enabled": True},
            headers={"X-PMP-User": "pm_wang", "X-PMP-Role": "pm"},
        )
        self.assertEqual(r_deny.status_code, 403)

        # 默认未开启时，scheduled 触发不调用 LLM
        with patch.object(self.container.ai, "run_deep_investigation") as mock_deep:
            r_sched = self.client.post("/api/ai/proactive/run", json={"trigger_type": "scheduled"})
            self.assertEqual(r_sched.status_code, 200)
            self.assertFalse(r_sched.json()["llm_used"])
            mock_deep.assert_not_called()

        # 管理员显式开启后，scheduled 触发才允许调用 LLM 且受预算限制
        r_ok = self.client.put(
            "/api/ai/proactive/config",
            json={"periodic_llm_enabled": True, "max_llm_calls_per_run": 2},
            headers={"X-PMP-User": "admin", "X-PMP-Role": "admin"},
        )
        self.assertEqual(r_ok.status_code, 200)
        self.assertTrue(r_ok.json()["periodic_llm_enabled"])

        # 新增一点变更证据使证据指纹变化，触发重新评估
        with self.container.db.transaction() as conn:
            conn.execute(
                "INSERT INTO cost_and_cash_ledger(project_id, entry_type, category, amount, occurred_date, counterparty, created_at) "
                "VALUES (?, '成本', '分包成本', 10000, '2026-12-05', '优科外包公司', ?)",
                (self.pids["p1"], now_iso()),
            )
        self.container.db.bump_data_revision("add_cost_for_llm_budget")

        with patch.object(
            self.container.ai,
            "run_deep_investigation",
            return_value={
                "mode": "llm",
                "model": "deepseek-chat",
                "content": "已核实供应商跨项目成本异常，请人工复核。",
                "verification": {"status": "verified", "findings": []},
                "charts": [],
                "graph_paths": [],
                "round_logs": [],
                "evidence_index": [],
                "source_revision": 3,
                "source_fingerprint": "fp",
            },
        ) as mock_deep:
            r_sched2 = self.client.post("/api/ai/proactive/run", json={"trigger_type": "scheduled"})
            self.assertEqual(r_sched2.status_code, 200)
            d_sched2 = r_sched2.json()
            self.assertTrue(d_sched2["llm_used"])
            self.assertLessEqual(d_sched2["llm_calls_used"], 2)
            self.assertLessEqual(mock_deep.call_count, 2)

    def test_review_annotate_dismiss_and_followup(self) -> None:
        self.client.post("/api/ai/proactive/run", json={"trigger_type": "manual"})
        findings = self.client.get("/api/ai/proactive/findings").json()["findings"]
        fid = findings[0]["id"]

        # 标注
        r_ann = self.client.post(
            f"/api/ai/proactive/findings/{fid}/review",
            json={"action": "annotate", "note": "已转财务核对分包发票"},
            headers={"X-PMP-User": "analyst_1", "X-PMP-Role": "biz_ops"},
        )
        self.assertEqual(r_ann.status_code, 200)
        self.assertEqual(r_ann.json()["status"], "已标注")
        self.assertEqual(r_ann.json()["user_note"], "已转财务核对分包发票")

        # 继续调查（离线模式下也能返回确定性深挖结果并保存报告）
        r_fu = self.client.post(f"/api/ai/proactive/findings/{fid}/followup", json={"question": ""})
        self.assertEqual(r_fu.status_code, 200)
        self.assertTrue(r_fu.json()["saved_report"]["id"] > 0)

        # 忽略
        r_dis = self.client.post(
            f"/api/ai/proactive/findings/{fid}/review",
            json={"action": "dismiss", "note": "已知晓"},
        )
        self.assertEqual(r_dis.status_code, 200)
        self.assertEqual(r_dis.json()["status"], "已忽略")


if __name__ == "__main__":
    unittest.main()
