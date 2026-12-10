"""v3.0 缺口闭环专项回归测试（严格对照《系统升级设计方案 v3.0》12 处缺口逐项验证）。"""

from __future__ import annotations

import os
import tempfile
import unittest
from datetime import date

from pmp.application.analytics_query import AnalyticsQuery
from pmp.application.project_cmd import ProjectCommands
from pmp.domain.config import RULE_ENGINE_VERSION
from pmp.domain.diagnosis import compare_snapshots
from pmp.domain.models import AITriageReport, TimesheetEntry
from pmp.infra.database import Database
from pmp.infra.repos import AITriageRepo, TimesheetRepo


class TestV3GapFixes(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self._tmp.name, "test_v3_gaps.db")
        self.db = Database(self.db_path)
        self.query = AnalyticsQuery(self.db)
        self.cmd = ProjectCommands(self.db, self.query)

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def test_01_program_group_emits_scope_gap_in_detail_and_dashboard(self) -> None:
        """缺口 #1：多项目 program_group 毛利差 >=10pct 应在详情、归因、驾驶舱均触发 profit:multi_contract_scope_gap。"""
        pa = self.cmd.create_project({
            "project_code": "PG-A", "name": "一张网一期", "business_type": "系统集成类项目",
            "contract_amount": 10_000_000, "target_margin_rate": 15.0,
            "project_manager": "李明", "branch": "华东分公司",
            "status": "已立项执行", "program_group": "一张网群", "data_as_of": "2026-06-01",
            "baseline": {"cost_items": {"自有员工成本": 8_500_000}, "planned_duration_days": 180, "etc_cost": 0},
        })
        self.cmd.add_ledger_entry(pa["project"]["id"], {
            "entry_type": "实际成本", "category": "自有员工成本", "amount": 13_000_000, "occurred_date": "2026-05-20",
        })
        pb = self.cmd.create_project({
            "project_code": "PG-B", "name": "一张网二期", "business_type": "系统集成类项目",
            "contract_amount": 20_000_000, "target_margin_rate": 15.0,
            "project_manager": "李明", "branch": "华东分公司",
            "status": "已立项执行", "program_group": "一张网群", "data_as_of": "2026-06-01",
            "baseline": {"cost_items": {"自有员工成本": 17_000_000}, "planned_duration_days": 180, "etc_cost": 0},
        })
        self.cmd.add_ledger_entry(pb["project"]["id"], {
            "entry_type": "实际成本", "category": "自有员工成本", "amount": 14_000_000, "occurred_date": "2026-05-20",
        })

        detail_a = self.query.get_project_detail(pa["project"]["id"], as_of=date(2026, 6, 1))
        self.assertIn("profit:multi_contract_scope_gap", {f["finding_key"] for f in detail_a["findings"]})

        dash = self.query.get_dashboard(as_of=date(2026, 6, 1))
        row_a = next(r for r in dash["focus_projects"] if r["project"]["id"] == pa["project"]["id"])
        self.assertIn("profit:multi_contract_scope_gap", {f["finding_key"] for f in row_a["findings"]})

    def test_02_reconciliation_no_double_deduction_and_dual_profit_view(self) -> None:
        """缺口 #2：704 万待核销不重复扣减逾期，且 dual_profit_view 拆分财务已核销与待核销。"""
        p = self.cmd.create_project({
            "project_code": "REC-704", "name": "核心机房改造", "business_type": "系统集成类项目",
            "contract_amount": 10_000_000, "project_manager": "张伟",
            "status": "已立项执行", "data_as_of": "2026-06-01",
            "baseline": {
                "cost_items": {"自有员工成本": 8_000_000}, "planned_duration_days": 300,
                "payment_plan": [
                    {"name": "进度款", "planned_date": "2026-01-15", "amount": 7_040_000},
                    {"name": "验收款", "planned_date": "2026-02-01", "amount": 1_000_000},
                ],
            },
        })
        pid = p["project"]["id"]
        self.cmd.add_ledger_entry(pid, {
            "entry_type": "回款到账", "category": "合同回款", "amount": 7_040_000,
            "occurred_date": "2026-02-10", "payment_milestone": "进度款",
            "reconciliation_status": "业务已到账待核销",
        })
        detail = self.query.get_project_detail(pid, as_of=date(2026, 6, 1))
        ra = detail["attribution"]["receivable_and_invoice"]
        # 真实客户逾期应保持 100 万（验收款），不能被 704 万再次扣成 0
        self.assertAlmostEqual(ra["net_true_overdue_after_reconciliation"], 1_000_000.0, places=1)
        self.assertAlmostEqual(ra["book_financial_overdue"], 8_040_000.0, places=1)
        rec_bridge = detail["metrics"]["dual_profit_view"]["receivable_reconciliation"]
        self.assertAlmostEqual(rec_bridge["business_reported_unreconciled"], 7_040_000.0, places=1)
        self.assertAlmostEqual(rec_bridge["financial_verified_received"], 0.0, places=1)

    def test_03_rectification_stagnation_and_cross_period_monthly_and_no_budget_false_green(self) -> None:
        """缺口 #3 整改项停滞 + 缺口 #11 无预算工期回退虚绿 + 缺口 #12a 跨期月度重排对照。"""
        # #3 整改项连续 2 期无推进
        snap1 = {
            "id": 1, "snapshot_date": "2026-04-30", "rule_version": RULE_ENGINE_VERSION, "amount_scope": "cumulative",
            "metrics": {"actual_cost": 100, "eac_cost": 100, "eac_reliable": True, "cost_overrun_pct": 0.0,
                        "eac_overrun_pct": 0.0, "receivable": {"total_overdue_amount": 0}, "schedule": {"delay_ratio_pct": 0},
                        "overall_alert_level": "黄", "target_cost": 100, "original_target_cost": 100},
            "findings": [], "data_gaps": [],
        }
        snap2 = {**snap1, "id": 2, "snapshot_date": "2026-05-31"}
        rect_item = {
            "id": 99, "record_type": "风险预警", "approval_status": "整改中",
            "title": "客户验收签字催办", "owner": "张三", "progress_pct": 20,
            "occurred_date": "2026-04-10", "updated_at": "2026-04-15",
        }
        diff = compare_snapshots(snap1, snap2, ordered_snapshots=[snap1, snap2], changes_risks=[rect_item])
        self.assertTrue(any(st["item_key"] == "rect:99" and st["item_type"] == "整改停滞" for st in diff["stagnant_items"]))

        # #11 无预算时回退工期进度检出虚绿 + #12a 跨期月度重排对照
        p = self.cmd.create_project({
            "project_code": "NB-01", "name": "无预算回退测试", "business_type": "软件技术类项目",
            "contract_amount": 10_000_000, "project_manager": "赵六",
            "status": "已立项执行", "data_as_of": "2026-06-30",
            "baseline": {"cost_items": {}, "planned_duration_days": 100, "actual_elapsed_days": 80},
        })
        pid = p["project"]["id"]
        self.cmd.add_ledger_entry(pid, {"entry_type": "实际成本", "category": "外协服务费", "amount": 500_000, "occurred_date": "2026-06-15", "service_period": "2026-01"})
        self.cmd.add_ledger_entry(pid, {"entry_type": "收入确认", "category": "阶段结算", "amount": 1_000_000, "occurred_date": "2026-06-15"})
        self.cmd.add_ledger_entry(pid, {"entry_type": "回款到账", "category": "合同回款", "amount": 900_000, "occurred_date": "2026-06-20"})
        detail = self.query.get_project_detail(pid, as_of=date(2026, 6, 30))
        self.assertIn("commercial:false_green_cash_ratio", {f["finding_key"] for f in detail["findings"]})
        self.assertAlmostEqual(detail["attribution"]["receivable_and_invoice"]["cost_burn_pct"], 80.0, places=1)
        cp_cmp = detail["attribution"]["profit_and_cost"]["cross_period_monthly_comparison"]
        self.assertTrue(any(r["month"] == "2026-01" and r["service_amount"] == 500_000.0 for r in cp_cmp))

    def test_04_delivery_signal_graph_node_portfolio_inventory_and_dashboard_ai_triage(self) -> None:
        """缺口 #4 影响图交付信号节点 + 缺口 #5 全公司高危存货清单 + 缺口 #6 驾驶舱 AI 立即干预挂载。"""
        p = self.cmd.create_project({
            "project_code": "DEL-INV-01", "name": "无合同高流失交付项目", "business_type": "软件技术类项目",
            "contract_amount": 0, "project_manager": "周涛",
            "status": "商机筹备", "data_as_of": "2026-06-30",
            "baseline": {"cost_items": {"自有员工成本": 1_000_000}, "planned_duration_days": 180},
        })
        pid = p["project"]["id"]
        self.cmd.add_ledger_entry(pid, {
            "entry_type": "实际成本", "category": "自有员工成本", "amount": 600_000,
            "occurred_date": "2026-05-15", "allow_uninitiated": True,
        })
        with self.db.transaction() as conn:
            for ym, members in [
                ("2026-03", ["A", "B", "C", "D"]),
                ("2026-04", ["A", "B", "E", "F"]),
                ("2026-05", ["A", "E", "G", "H"]),
            ]:
                for emp in members:
                    TimesheetRepo.create(conn, TimesheetEntry(
                        id=None, project_id=pid, employee_name=emp,
                        work_date=f"{ym}-15", hours=40.0, work_content="模块开发",
                        allocated_cost=8000.0, review_status="已审核",
                    ), "测试")
            AITriageRepo.save(conn, AITriageReport(
                id=None, project_id=pid, as_of_date="2026-06-30",
                fact_packet_hash="dummyhash", model="deepseek-chat",
                ai_attention_level="立即干预", hard_alert_level="红",
                noise_reduction_note="", root_cause_hypotheses=[],
                unadjusted_outlook=[], tailored_actions={}, raw_summary="高危需立即干预",
            ))

        # #4 交付异常沿已发布活动给出可追溯的归因。
        impact = self.query.get_project_impact_graph(pid, as_of=date(2026, 6, 30))
        self.assertTrue(any(path["finding_key"].startswith(("delivery:", "schedule:")) and
                            path["activity"].startswith("PM.") for path in impact["flow_paths"]))

        # #5 全公司关联诊断包含 high_risk_inventory_projects
        port = self.query.get_portfolio_correlations(as_of=date(2026, 6, 30))
        self.assertEqual(port["summary"]["high_risk_inventory_count"], 1)
        self.assertEqual(port["high_risk_inventory_projects"][0]["inventory_type"], "无合同死存货")

        # #6 驾驶舱挂载 ai_attention_level 与 supervision_summary.ai_immediate_intervention
        dash = self.query.get_dashboard(as_of=date(2026, 6, 30))
        self.assertEqual(dash["supervision_summary"]["ai_immediate_intervention"], 1)
        row = next(r for r in dash["focus_projects"] if r["project"]["id"] == pid)
        self.assertEqual(row["ai_attention_level"], "立即干预")

    def test_05_domino_linked_overdue_feedback(self) -> None:
        """缺口 #7：多米诺顺延回写 30/60/90 天联动逾期额。"""
        p = self.cmd.create_project({
            "project_code": "DOM-01", "name": "多米诺联动测试", "business_type": "软件技术类项目",
            "contract_amount": 5_000_000, "project_manager": "孙明",
            "status": "已立项执行", "data_as_of": "2026-06-01",
            "baseline": {
                "cost_items": {"自有员工成本": 3_500_000},
                "planned_duration_days": 180,
                "milestones": [{"name": "初验", "planned_end": "2026-04-01", "status": "进行中"}],
                "payment_plan": [{"name": "初验款", "planned_date": "2026-06-20", "amount": 1_500_000, "precondition_milestone": "初验"}],
            },
        })
        bundle = self.query.get_project_forecast_bundle(p["project"]["id"], as_of=date(2026, 6, 1))
        fc = bundle["forecast"]
        domino = fc["monthly_delay_penalty"]
        self.assertIn("linked_overdue_30d", domino)
        self.assertGreaterEqual(domino["linked_overdue_30d"], 1_500_000.0)
        self.assertGreaterEqual(fc["dimensions"]["receivable_cashflow"]["projected_overdue_30d"], 1_500_000.0)


if __name__ == "__main__":
    unittest.main()
