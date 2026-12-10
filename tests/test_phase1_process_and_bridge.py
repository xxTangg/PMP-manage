"""Phase 1 (P0) 自动化验收测试：
1. 场景 A：财务已入账口径 vs 项目经营测算口径双利润视图与差额桥（Profit Bridge）；
2. 场景 B：合同付款前置里程碑 + 证据三态（缺少证据待核实 -> 人工核实 -> 自动重算）；
3. 流程倒挂检出：“先干后签 / 未正式立项先实施”非阻塞预警与硬依赖传导链；
4. 制度时限 SLA 检出：次月 3 日工时、客户验收后 10 工作日归档、决算后 1 个月归档；
5. AI 只读工具（get_project_lifecycle / get_profit_bridge / get_risk_impact_graph）及可选 HTTP 路由验证。
"""

from __future__ import annotations

import os
import tempfile
import unittest
from datetime import date

from pmp.ai.tools import AIToolRegistry
from pmp.application.analytics_query import AnalyticsQuery
from pmp.application.project_cmd import ProjectCommands
from pmp.infra.database import Database
from pmp.infra.seed import seed_demo_data


class TestPhase1ProcessAndBridge(unittest.TestCase):
    def setUp(self) -> None:
        self._tmpdir = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self._tmpdir.name, "test_phase1.db")
        self.db = Database(self.db_path)
        self.queries = AnalyticsQuery(self.db)
        self.commands = ProjectCommands(self.db, self.queries)

    def tearDown(self) -> None:
        self._tmpdir.cleanup()

    def test_scenario_a_dual_profit_bridge(self) -> None:
        """场景 A：验证财务已入账利润 vs 经营测算口径利润及逐项差额拆解精确闭合。"""
        proj = self.commands.create_project({
            "name": "某能源集团数据治理项目",
            "project_code": "XM-2026-A01",
            "contract_no": "HT-2026-A01",
            "status": "已立项执行",
            "business_type": "软件技术类项目",
            "contract_amount": 2_000_000.0,
            "project_manager": "张经理",
            "branch": "华东分公司",
            "baseline": {
                "cost_items": {"自有员工成本": 800_000.0, "外协服务费": 600_000.0},
                "planned_duration_days": 120,
                "actual_elapsed_days": 60,
                "etc_cost": 400_000.0,
            },
        })
        pid = proj["project"]["id"]

        # 财务已入账收入 100 万，业务已确收未入账 30 万
        self.commands.add_ledger_entry(pid, {
            "entry_type": "收入确认", "category": "阶段结算", "amount": 1_000_000.0,
            "occurred_date": "2026-06-15", "data_source_trust": "财资部确认",
            "accounting_status": "财务已入账",
        })
        self.commands.add_ledger_entry(pid, {
            "entry_type": "收入确认", "category": "验收收入", "amount": 300_000.0,
            "occurred_date": "2026-06-25", "data_source_trust": "填报数据",
            "accounting_status": "已发生未入账",
        })
        # 财务已入账成本 70 万，业务已发生未入账在途外协 50 万
        self.commands.add_ledger_entry(pid, {
            "entry_type": "实际成本", "category": "自有员工成本", "amount": 700_000.0,
            "occurred_date": "2026-06-10", "data_source_trust": "财资部确认",
            "accounting_status": "财务已入账",
        })
        self.commands.add_ledger_entry(pid, {
            "entry_type": "实际成本", "category": "外协服务费", "amount": 500_000.0,
            "occurred_date": "2026-06-20", "data_source_trust": "填报数据",
            "accounting_status": "已发生未入账",
        })

        bridge = self.queries.get_project_profit_bridge(pid, as_of=date(2026, 6, 30))
        dp = bridge["dual_profit_view"]

        # 财务口径：100万 - 70万 = +30万
        self.assertEqual(dp["financial_basis"]["revenue"], 1_000_000.0)
        self.assertEqual(dp["financial_basis"]["cost"], 700_000.0)
        self.assertEqual(dp["financial_basis"]["profit"], 300_000.0)

        # 经营测算口径：合同200万 - (已入账70万 + 未入账50万 + ETC 40万) = +40万
        self.assertEqual(dp["management_basis"]["revenue"], 2_000_000.0)
        self.assertEqual(dp["management_basis"]["cost"], 1_600_000.0)
        self.assertEqual(dp["management_basis"]["profit"], 400_000.0)
        self.assertEqual(dp["cost_states"]["incurred_unbooked_cost"], 500_000.0)
        self.assertEqual(dp["profit_gap"], 100_000.0)

        # 差额桥各项合计严格等于 profit_gap
        bridge_sum = round(sum(item["amount"] for item in dp["bridge_items"]), 2)
        self.assertEqual(bridge_sum, dp["profit_gap"])

    def test_scenario_b_acceptance_precondition_and_three_state_evidence_recalc(self) -> None:
        """场景 B：逾期回款绑定前置终验里程碑，缺证据时标为「缺少证据待核实」，人工核实后自动重算。"""
        proj = self.commands.create_project({
            "name": "某省电网调度平台二期",
            "project_code": "XM-2026-B01",
            "contract_no": "HT-2026-B01",
            "status": "已立项执行",
            "business_type": "系统集成类项目",
            "contract_amount": 3_000_000.0,
            "project_manager": "李经理",
            "branch": "华北分公司",
            "baseline": {
                "cost_items": {"自有员工成本": 1_200_000.0, "软硬件采购/租赁费": 1_000_000.0},
                "planned_duration_days": 150,
                "actual_elapsed_days": 140,
                "etc_cost": 100_000.0,
                "milestones": [
                    {
                        "name": "客户终验",
                        "planned_end": "2026-04-30",
                        "status": "进行中",
                        "is_final_acceptance": True,
                    }
                ],
                "payment_plan": [
                    {
                        "name": "终验款",
                        "planned_date": "2026-05-15",
                        "amount": 1_200_000.0,
                        "precondition_milestone": "客户终验",
                        "payment_condition": "取得客户签章版终验单后 15 日内支付 40%",
                    }
                ],
            },
        })
        pid = proj["project"]["id"]

        # 1. 初始体检（2026-07-01）：未上传验收证据 -> 标为「缺少证据待核实」而非直接判未完成
        detail_before = self.queries.get_project_detail(pid, as_of=date(2026, 7, 1))
        rec_item = detail_before["metrics"]["receivable"]["items"][0]
        self.assertEqual(rec_item["precondition_status"], "缺少证据待核实")
        self.assertIn("缺少验收", rec_item["overdue_root_cause"])

        lc_before = detail_before["process_lifecycle"]
        cash_stage = next(s for s in lc_before["stages"] if s["key"] == "PM.08.07")
        self.assertTrue(any(check.get("payment_node_id") == rec_item["id"] and check["state"] == "unverified"
                            for check in cash_stage["checks"]))

        # 2. 人工核实补充客户终验单（已确认完成）-> 系统立即重算
        self.commands.verify_evidence(pid, {
            "stage_key": "PM.08.02",
            "check_key": "final_acceptance",
            "verification_status": "已确认完成",
            "evidence_date": "2026-06-25",
            "related_milestone": "客户终验",
            "file_ref": "OA-YS-20260625.pdf",
            "operator": "李经理",
        })
        detail_after = self.queries.get_project_detail(pid)
        self.assertFalse(self.queries.get_project_detail(pid, as_of=date(2026, 7, 1))["evidences"])
        rec_after = detail_after["metrics"]["receivable"]["items"][0]
        self.assertEqual(rec_after["precondition_status"], "已确认完成")
        fin_stage_after = next(s for s in detail_after["process_lifecycle"]["stages"] if s["key"] == "PM.08.02")
        self.assertEqual(fin_stage_after["checks"][0]["status"], "已确认完成")
        self.assertFalse(any(gap["check_key"] == f'payment:{rec_after["id"]}'
                             for gap in detail_after["process_lifecycle"]["evidence_gaps"]))

    def test_process_inversion_work_before_contract(self) -> None:
        """流程倒挂：非阻塞录入“先干后签”（商机筹备阶段无生效合同却已发生成本），自动检出倒挂与传导链。"""
        proj = self.commands.create_project({
            "name": "先干后签试点项目",
            "status": "商机筹备",
            "business_type": "咨询服务类项目",
            "contract_amount": 0.0,
            "project_manager": "王经理",
            "branch": "总部直属",
        })
        pid = proj["project"]["id"]

        # 模拟现实中先干后签：allow_uninitiated=True 允许真实成本事实入库
        self.commands.add_ledger_entry(pid, {
            "entry_type": "实际成本",
            "category": "自有员工成本",
            "amount": 350_000.0,
            "occurred_date": "2026-08-10",
            "allow_uninitiated": True,
            "description": "客户口头要求先派驻场团队",
        })

        detail = self.queries.get_project_detail(pid, as_of=date(2026, 8, 20))
        lifecycle = detail["process_lifecycle"]
        self.assertTrue(any(row["check_key"] == "contract" for row in lifecycle["evidence_gaps"]))
        self.assertNotIn("process:work_before_contract", {row["inversion_key"] for row in lifecycle["inversions"]})

        self.commands.upsert_contract(pid, {
            "contract_no": "HT-2026-补签01",
            "contract_type": "主合同",
            "title": "补签咨询服务合同",
            "amount": 1_500_000.0,
            "signed_date": "2026-08-25",
            "status": "已生效",
        })
        lc_after = self.queries.get_project_lifecycle(pid, as_of=date(2026, 8, 26))["lifecycle"]
        self.assertIn("process:work_before_contract", {row["inversion_key"] for row in lc_after["inversions"]})
        self.assertIn("process:work_before_contract", {row["chain_id"] for row in lc_after["impact_chains"]})
        self.assertEqual(self.queries.get_project_detail(pid)["metrics"]["overall_alert_level"], "红")

    def test_policy_sla_checks(self) -> None:
        """制度时限 SLA：次月 3 日工时未报 & 验收后 10 个工作日资料未归档。"""
        proj = self.commands.create_project({
            "name": "制度时限测试项目",
            "project_code": "XM-2026-S01",
            "contract_no": "HT-2026-S01",
            "status": "已立项执行",
            "business_type": "软件技术类项目",
            "contract_amount": 1_000_000.0,
            "start_date": "2026-01-10",
            "project_manager": "赵经理",
            "branch": "华南分公司",
            "baseline": {
                "cost_items": {"自有员工成本": 500_000.0},
                "planned_duration_days": 180,
                "actual_elapsed_days": 90,
            },
        })
        pid = proj["project"]["id"]

        # 1. 截至 2026-05-08（已过 5 月 3 日）且 2026-04 无工时记录 -> 触发 3 日工时 SLA
        lc1 = self.queries.get_project_lifecycle(pid, as_of=date(2026, 5, 8))
        timesheet = next(s for s in lc1["lifecycle"]["sla_alerts"] if s["stage_key"] == "PM.05.02")
        self.assertEqual(timesheet["sla_key"], "sla:PM.05.02/periods")
        self.assertIn({"month": "2026-04", "deadline": "2026-05-03", "submitted": ""}, timesheet["periods"])

        # 2. 客户验收于 2026-05-04 通过，截至 2026-05-25（超过 10 工作日）未归档 -> 触发 10 工作日归档 SLA
        self.commands.update_settlement(pid, {
            "final_acceptance_status": "已通过",
            "final_acceptance_date": "2026-05-04",
        })
        lc2 = self.queries.get_project_lifecycle(pid, as_of=date(2026, 5, 25))
        sla_keys2 = [s["sla_key"] for s in lc2["lifecycle"]["sla_alerts"]]
        self.assertTrue(any(key.startswith("sla:PM.08.04/") for key in sla_keys2))

    def test_ai_tools_and_optional_api_routes(self) -> None:
        """验证新增 AI 只读工具注册表与（如已安装 FastAPI 时）REST API 路由。"""
        seed_demo_data(self.db)
        projects = self.queries.list_projects()
        self.assertGreater(len(projects), 0)
        pid = projects[0]["project"]["id"]

        registry = AIToolRegistry(self.queries)
        tool_names = {t["function"]["name"] for t in registry.tool_schemas()}
        self.assertTrue({"get_project_lifecycle", "get_profit_bridge", "get_risk_impact_graph"}.issubset(tool_names))
        lc_res = registry.execute("get_project_lifecycle", {"project_id": pid})
        pb_res = registry.execute("get_profit_bridge", {"project_id": pid})
        ig_res = registry.execute("get_risk_impact_graph", {"project_id": pid})
        self.assertIn("stages", lc_res["lifecycle"])
        self.assertIn("dual_profit_view", pb_res)
        self.assertIn("graph", ig_res)

        try:
            from fastapi.testclient import TestClient
            from pmp.api.app import create_app
        except ImportError:
            return

        app = create_app(db_path=self.db_path, seed=False)
        client = TestClient(app)
        self.assertEqual(client.get(f"/api/projects/{pid}/lifecycle").status_code, 200)
        self.assertEqual(client.get(f"/api/projects/{pid}/profit-bridge").status_code, 200)
        self.assertEqual(client.get(f"/api/projects/{pid}/impact-graph").status_code, 200)


if __name__ == "__main__":
    unittest.main()
