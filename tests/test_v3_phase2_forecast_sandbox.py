"""v3.0 Phase 2（v2.10.0 联动式不作为预测与公司沙盘）回归测试集。

覆盖 V3.0 设计方案第 6 节与第 10.2 节验收标准：
1. 软件交付场景 1：500 万预算花到 458 万水位警戒 + Trend-EAC 与手工 ETC 打假 + 三道毛利红线倒计时 + 撞线时间轴；
2. 里程碑-成本-回款多米诺联动顺延与每拖延 1 个月量化代价；
3. 分包借款满 90 天红线倒计时接入 breach_timeline；
4. 公司级 30/60/90 天不作为恶化沙盘（portfolio_forecast）与经营会督办统计（supervision_summary）。
"""

from __future__ import annotations

import os
import tempfile
import unittest
from datetime import date

from pmp.application.analytics_query import AnalyticsQuery
from pmp.application.project_cmd import ProjectCommands
from pmp.infra.database import Database


class TestV3Phase2ForecastSandbox(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self._tmp.name, "test_v3_p2.db")
        self.db = Database(self.db_path)
        self.query = AnalyticsQuery(self.db)
        self.cmd = ProjectCommands(self.db, self.query)

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def test_01_waterline_trend_eac_etc_understatement_and_breach_timeline(self) -> None:
        """软件交付场景 1：500 万花到 458 万、月烧 60 万、人工填报 ETC 20 万 -> 水位逼近红线 + ETC 打假 + 撞线时间轴。"""
        proj = self.cmd.create_project({
            "project_code": "SW-458",
            "name": "核心交易中台定制开发",
            "business_type": "软件技术类项目",
            "contract_amount": 6_000_000,
            "target_margin_rate": 16.0,
            "project_manager": "赵明",
            "branch": "华东分公司",
            "status": "已立项执行",
            "data_as_of": "2026-06-30",
            "baseline": {
                "cost_items": {"自有员工成本": 3_500_000, "外协服务费": 1_500_000},
                "planned_duration_days": 240,
                "actual_elapsed_days": 180,
                "etc_cost": 200_000,  # 人工低报 ETC 仅 20 万（申报 EAC 478 万）
                "milestones": [
                    {"name": "系统终验上线", "planned_end": "2026-08-30", "status": "进行中", "is_final_acceptance": True},
                ],
                "payment_plan": [
                    {"name": "终验款", "planned_date": "2026-09-15", "amount": 3_000_000, "precondition_milestone": "系统终验上线"},
                ],
            },
        })
        pid = proj["project"]["id"]
        # 构造连续多月成本流水：前序 278 万 + 4月 60 万 + 5月 60 万 + 6月 60 万 = 458 万（近 4 个月均烧钱 >= 60 万/月）
        for dt_str, amt in [
            ("2026-01-15", 1_580_000),
            ("2026-02-15", 600_000),
            ("2026-03-15", 600_000),
            ("2026-04-15", 600_000),
            ("2026-05-15", 600_000),
            ("2026-06-15", 600_000),
        ]:
            self.cmd.add_ledger_entry(pid, {
                "entry_type": "实际成本",
                "category": "自有员工成本",
                "amount": amt,
                "occurred_date": dt_str,
            })

        bundle = self.query.get_project_forecast_bundle(pid, as_of=date(2026, 6, 30))
        fc = bundle["forecast"]
        wl = fc["waterline"]
        dim_cost = fc["dimensions"]["cost_burn"]

        self.assertAlmostEqual(wl["budget_waterline_pct"], 91.6, places=1)
        self.assertEqual(wl["waterline_tier"], "逼近红线")
        self.assertTrue(wl["etc_understatement_flag"])
        self.assertGreater(wl["etc_understatement_gap"], 500_000)
        self.assertAlmostEqual(dim_cost["monthly_burn_rate"], 600_000.0, places=0)
        # 500万 - 458万 = 42万 -> 约 0.7 个月破目标成本；3%底线 582万 -> 124万 -> 约 2.1 个月；0%转亏 600万 -> 142万 -> 约 2.4 个月
        self.assertIsNotNone(wl["months_to_3pct_floor"])
        self.assertLessEqual(wl["months_to_3pct_floor"], 2.5)
        self.assertIsNotNone(wl["months_to_loss_0pct"])
        self.assertLessEqual(wl["months_to_loss_0pct"], 2.6)

        titles = [ev["event_title"] for ev in fc["breach_timeline"]]
        self.assertTrue(any("突破目标预算" in t for t in titles))
        self.assertTrue(any("3% 底线" in t for t in titles))
        self.assertTrue(any("转亏" in t for t in titles))

    def test_02_domino_coupling_and_subcontract_loan_breach_timeline(self) -> None:
        """多米诺联动顺延（里程碑延期 -> 回款顺延 + 每月烧钱代价）与分包借款 90 天倒计时。"""
        proj = self.cmd.create_project({
            "project_code": "DM-01",
            "name": "电力调度集成项目",
            "business_type": "系统集成类项目",
            "contract_amount": 5_000_000,
            "target_margin_rate": 18.0,
            "project_manager": "林涛",
            "branch": "华北分公司",
            "status": "已立项执行",
            "data_as_of": "2026-06-30",
            "baseline": {
                "cost_items": {"自有员工成本": 2_000_000, "外协服务费": 2_000_000},
                "planned_duration_days": 180,
                "actual_elapsed_days": 140,
                "etc_cost": 1_000_000,
                "milestones": [
                    {"name": "核心联调验收", "planned_end": "2026-05-20", "status": "进行中", "is_key": True},
                ],
                "payment_plan": [
                    {"name": "联调验收款", "planned_date": "2026-06-10", "amount": 2_000_000, "precondition_milestone": "核心联调验收"},
                ],
            },
        })
        pid = proj["project"]["id"]
        # 连续 3 个月成本，月均 40 万
        for dt_str, amt in [("2026-04-10", 400_000), ("2026-05-10", 400_000), ("2026-06-10", 400_000)]:
            self.cmd.add_ledger_entry(pid, {
                "entry_type": "实际成本", "category": "自有员工成本", "amount": amt, "occurred_date": dt_str,
            })
        # 分包借款于 2026-04-19 借出，截至 2026-06-30 已借 72 天 -> 距 90 天红线剩 18 天
        self.cmd.add_ledger_entry(pid, {
            "entry_type": "分包借款", "category": "分包加急借款", "amount": 450_000, "occurred_date": "2026-04-19",
        })

        bundle = self.query.get_project_forecast_bundle(pid, as_of=date(2026, 6, 30))
        fc = bundle["forecast"]
        penalty = fc["monthly_delay_penalty"]

        self.assertEqual(len(penalty["shifted_payment_nodes"]), 1)
        self.assertAlmostEqual(penalty["delayed_receivable_amount"], 2_000_000.0, places=1)
        self.assertAlmostEqual(penalty["monthly_margin_erosion_pct"], 8.0, places=1)
        self.assertIn("新增烧钱", penalty["summary"])

        loan_events = [ev for ev in fc["breach_timeline"] if "分包借款" in ev["event_title"]]
        self.assertEqual(len(loan_events), 1)
        self.assertEqual(loan_events[0]["days_from_now"], 18)
        self.assertEqual(loan_events[0]["horizon"], "30天内")
        self.assertEqual(loan_events[0]["projected_alert_level"], "红")

    def test_03_dashboard_portfolio_forecast_and_supervision_summary(self) -> None:
        """公司驾驶舱返回 portfolio_forecast（30/60/90 天沙盘）与 supervision_summary。"""
        # 复用场景 1 + 场景 2 创建两个项目
        self.test_01_waterline_trend_eac_etc_understatement_and_breach_timeline()
        self.test_02_domino_coupling_and_subcontract_loan_breach_timeline()

        dash = self.query.get_dashboard(as_of=date(2026, 6, 30))
        self.assertIn("portfolio_forecast", dash)
        self.assertIn("supervision_summary", dash)
        pf = dash["portfolio_forecast"]
        self.assertGreaterEqual(pf["projected_new_red_90d"], 1)
        self.assertGreaterEqual(pf["projected_overdue_60d"], 2_000_000.0)
        self.assertGreaterEqual(len(pf["top_worsening_projects"]), 1)
        self.assertTrue(pf["top_worsening_projects"][0]["primary_lesion"])


if __name__ == "__main__":
    unittest.main()
