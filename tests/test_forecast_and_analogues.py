"""单元测试：第一层确定性趋势外推引擎（置信度/脏数据边界/6大维度）+ 第二层历史同类项目正反案例召回 + 总览初筛。"""

from __future__ import annotations

import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path

from pmp.application.analytics_query import AnalyticsQuery
from pmp.application.project_cmd import ProjectCommands
from pmp.domain.forecast import build_project_trend_forecast
from pmp.infra.database import Database
from pmp.infra.seed import seed_demo_data


class ForecastAndAnaloguesTest(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.db_path = Path(self._tmp.name) / "test_forecast.db"
        self.db = Database(self.db_path)
        self.db.init_schema()
        seed_demo_data(self.db)
        self.queries = AnalyticsQuery(self.db)
        self.commands = ProjectCommands(self.db, self.queries)

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def test_seed_projects_forecast_bundle_and_dashboard_slippage_pool(self) -> None:
        """真实种子数据下，单项目趋势证据包与总览潜在滑坡候选池均能正常产出。"""
        dash = self.queries.get_dashboard()
        self.assertIn("potential_slippage_projects", dash)
        slip_list = dash["potential_slippage_projects"]
        self.assertGreater(len(slip_list), 0, "种子数据中应存在至少 1 个未来 30~60 天潜在滑坡候选项目")
        first = slip_list[0]
        for key in ("id", "trajectory_verdict", "slippage_score", "confidence_level", "primary_reason"):
            self.assertIn(key, first)

        bundle = self.queries.get_project_forecast_bundle(first["id"])
        fc = bundle["forecast"]
        self.assertEqual(len(fc["dimension_list"]), 6)
        self.assertIn(fc["confidence"]["code"], {"high", "medium", "low", "insufficient"})
        self.assertIn(fc["trajectory_verdict"], {"良性可控", "隐性滑坡", "加速恶化", "数据不足"})
        self.assertIn("negative_lessons", fc["historical_analogues"])
        self.assertIn("positive_benchmarks", fc["historical_analogues"])

    def test_sparse_and_dirty_data_guardrail_no_forced_extrapolation(self) -> None:
        """仅单期快照、缺 ETC 且进度未填报（进度滞后脏数据）时，必须降级为低置信并拒绝强行线性外推。"""
        proj = self.commands.create_project({
            "project_code": "XM-TEST-DIRTY",
            "name": "稀疏脏数据边界测试项目",
            "customer_name": "测试客户A",
            "business_type": "软件技术类项目",
            "project_source": "集团外项目",
            "decision_type": "非战略性项目",
            "branch": "华东分公司",
            "project_manager": "测试PM",
            "contract_amount": 2_000_000.0,
            "target_margin_rate": 25.0,
            "operator": "测试员",
        })
        pid = proj["project"]["id"]
        # 补齐正式立项必填字段并建基线（无 ETC、actual_elapsed_days=0）
        self.commands.update_project_profile(pid, {
            "custom_fields": {"confidential_level": "内部"},
            "operator": "测试员",
            "reason": "测试补齐字段",
        })
        self.commands.create_or_adjust_baseline(pid, {
            "cost_items": {"自有员工成本": 1_000_000.0, "外协服务费": 500_000.0},
            "planned_duration_days": 180,
            "actual_elapsed_days": 0,
            "etc_cost": None,
            "change_reason": "测试首版基线",
            "operator": "测试员",
        })
        self.commands.transition_status(pid, "已立项执行", operator="测试员", reason="测试立项", project_code="XM-TEST-DIRTY")
        # 仅录单月大额成本（超过 15% 目标成本），但无工期推进、无收入确认
        self.commands.add_ledger_entry(pid, {
            "entry_type": "实际成本",
            "category": "外协服务费",
            "amount": 400_000.0,
            "occurred_date": date.today().isoformat(),
            "description": "集中入账测试",
            "operator": "测试员",
        })

        bundle = self.queries.get_project_forecast_bundle(pid)
        fc = bundle["forecast"]
        self.assertEqual(fc["confidence"]["code"], "low")
        self.assertTrue(fc["confidence"]["progress_lag_suspected"])
        self.assertFalse(fc["dimensions"]["cost_burn"]["extrapolated"])
        self.assertFalse(fc["dimensions"]["schedule_progress"]["extrapolated"])
        self.assertIn("成本燃尽与毛利", fc["not_extrapolated_dimensions"])
        self.assertIn("进度与产值斜率", fc["not_extrapolated_dimensions"])

    def test_six_dimensions_and_multi_snapshot_high_confidence(self) -> None:
        """验证多期快照高置信度、成本燃尽斜率、30/60/90天逾期爬坡、变更滞后、里程碑-回款连锁与外包集中度。"""
        ref = date(2026, 6, 15)
        fake_detail = {
            "project": {
                "id": 999,
                "project_code": "XM-SIM-001",
                "name": "多维滑坡模拟项目",
                "business_type": "系统集成类项目",
                "scale_level": "中型",
                "branch": "华东分公司",
                "project_source": "集团外项目",
                "status": "已立项执行",
                "project_manager": "王工",
            },
            "current_baseline": {
                "planned_duration_days": 180,
                "actual_elapsed_days": 110,
                "milestones": [
                    {"name": "系统初验", "planned_date": "2026-05-10", "status": "进行中"},
                    {"name": "终验上线", "planned_date": "2026-07-05", "status": "未开始"},
                ],
            },
            "metrics": {
                "as_of_date": ref.isoformat(),
                "overall_alert_level": "黄",
                "contract_amount": 5_000_000.0,
                "target_cost": 4_000_000.0,
                "actual_cost": 3_400_000.0,
                "projected_total_cost": 4_450_000.0,
                "eac_reliable": True,
                "eac_overrun_pct": 11.3,
                "cost_overrun_pct": -15.0,
                "target_margin_rate": 18.0,
                "estimated_margin_rate": 11.0,
                "recognized_revenue": 1_500_000.0,
                "net_cash_flow": -800_000.0,
                "cash_gap": 800_000.0,
                "baseline_adjusted": False,
                "top_overrun_category": {"category": "外协服务费", "variance": 350_000.0},
                "subcontract_loan": {"outstanding_loan_amount": 200_000.0},
                "schedule": {"delay_ratio_pct": 15.0, "max_milestone_delay_days": 36},
                "cost_structure_variance": [
                    {"category": "外协服务费", "budget": 1_500_000.0, "actual": 1_850_000.0, "variance": 350_000.0, "is_overrun": True},
                    {"category": "自有员工成本", "budget": 1_500_000.0, "actual": 1_000_000.0, "variance": -500_000.0, "is_overrun": False},
                    {"category": "软硬件采购/租赁费", "budget": 1_000_000.0, "actual": 550_000.0, "variance": -450_000.0, "is_overrun": False},
                ],
                "receivable": {
                    "total_overdue_amount": 0.0,
                    "items": [
                        {"node_name": "初验款(30%)", "planned_date": "2026-05-25", "unpaid_amount": 1_500_000.0},
                        {"node_name": "终验款(20%)", "planned_date": "2026-07-10", "unpaid_amount": 1_000_000.0},
                    ],
                },
            },
            "ledgers": [],
            "changes_and_risks": [
                {
                    "record_type": "变更申请",
                    "approval_status": "待审批",
                    "cost_impact": 300_000.0,
                    "revenue_impact": 0.0,
                    "created_at": "2026-05-20T10:00:00",
                }
            ],
            "snapshots": [
                {"id": 1, "snapshot_date": "2026-04-15", "metrics": {"actual_cost": 2_200_000.0, "schedule": {"delay_ratio_pct": 2.0}}},
                {"id": 2, "snapshot_date": "2026-05-15", "metrics": {"actual_cost": 2_750_000.0, "schedule": {"delay_ratio_pct": 8.0}}},
                {"id": 3, "snapshot_date": "2026-06-15", "metrics": {"actual_cost": 3_400_000.0, "schedule": {"delay_ratio_pct": 15.0}}},
            ],
            "data_gaps": [],
        }

        # 构造同业务、同规模的历史反面教训 + 正面标杆 + 同 PM 并行项目
        all_summaries = [
            {
                "project": {"id": 101, "project_code": "XM-HIST-NEG", "name": "历史同类超支项目", "business_type": "系统集成类项目", "scale_level": "中型", "branch": "华东分公司", "project_source": "集团外项目", "status": "已关闭", "project_manager": "李工"},
                "metrics": {"overall_alert_level": "红", "contract_amount": 4_800_000.0, "target_cost": 3_900_000.0, "actual_cost": 4_500_000.0, "eac_overrun_pct": 15.4, "estimated_margin_rate": 6.2, "target_margin_rate": 18.0, "margin_alert": True, "top_overrun_category": {"category": "外协服务费"}, "receivable": {"total_overdue_amount": 0.0}, "schedule": {"delay_ratio_pct": 22.0}},
            },
            {
                "project": {"id": 102, "project_code": "XM-HIST-POS", "name": "历史同类标杆项目", "business_type": "系统集成类项目", "scale_level": "中型", "branch": "华东分公司", "project_source": "集团外项目", "status": "已关闭", "project_manager": "赵工"},
                "metrics": {"overall_alert_level": "蓝", "contract_amount": 5_200_000.0, "target_cost": 4_100_000.0, "actual_cost": 4_000_000.0, "eac_overrun_pct": -2.4, "estimated_margin_rate": 23.1, "target_margin_rate": 18.0, "margin_alert": False, "top_overrun_category": {}, "receivable": {"total_overdue_amount": 0.0}, "schedule": {"delay_ratio_pct": 0.0}},
            },
            {
                "project": {"id": 103, "project_code": "XM-PM-BUSY-1", "name": "王工并行高风险项目1", "business_type": "软件技术类项目", "scale_level": "小型", "branch": "华东分公司", "status": "已立项执行", "project_manager": "王工"},
                "metrics": {"overall_alert_level": "红", "contract_amount": 1_000_000.0, "target_cost": 700_000.0, "actual_cost": 800_000.0, "eac_overrun_pct": 14.0, "estimated_margin_rate": 10.0, "target_margin_rate": 25.0, "receivable": {"total_overdue_amount": 0.0}, "schedule": {"delay_ratio_pct": 0.0}},
            },
            {
                "project": {"id": 104, "project_code": "XM-PM-BUSY-2", "name": "王工并行高风险项目2", "business_type": "软件技术类项目", "scale_level": "小型", "branch": "华东分公司", "status": "已立项执行", "project_manager": "王工"},
                "metrics": {"overall_alert_level": "橙", "contract_amount": 1_000_000.0, "target_cost": 700_000.0, "actual_cost": 750_000.0, "eac_overrun_pct": 7.0, "estimated_margin_rate": 18.0, "target_margin_rate": 25.0, "receivable": {"total_overdue_amount": 0.0}, "schedule": {"delay_ratio_pct": 0.0}},
            },
        ]
        settlements_map = {
            101: {"profit_variance_reasons": ["成本超支"], "retrospective_notes": "外协签证未控住导致完工成本超支 15.4%。"},
            102: {"profit_variance_reasons": [], "retrospective_notes": "采用里程碑闭环验收与背靠背外协付款，保住 23.1% 毛利。"},
        }

        fc = build_project_trend_forecast(fake_detail, all_summaries, settlements_map, as_of=ref)
        self.assertEqual(fc["confidence"]["code"], "high")
        self.assertEqual(fc["trajectory_verdict"], "加速恶化")
        self.assertTrue(fc["is_early_slippage_candidate"])

        # 1. 成本燃尽：2 个月烧了 120 万，月均 60 万，剩余预算 60 万 -> 1.0 个月突破预算
        self.assertTrue(fc["dimensions"]["cost_burn"]["extrapolated"])
        self.assertAlmostEqual(fc["dimensions"]["cost_burn"]["months_to_budget_breach"], 1.0, delta=0.2)
        # 2. 进度与产值：成本消耗 85% vs 收入 30% -> 错配 > 25pct
        self.assertEqual(fc["dimensions"]["schedule_progress"]["status"], "恶化")
        # 3. 30/60/90天回款逾期爬坡：5-25 到期的 150 万将在 30 天内跨过 1 自然月逾期，7-10 的 100 万在 60 天内逾期
        self.assertGreaterEqual(fc["dimensions"]["receivable_cashflow"]["projected_overdue_30d"], 1_500_000.0)
        self.assertGreaterEqual(fc["dimensions"]["receivable_cashflow"]["projected_overdue_60d"], 2_500_000.0)
        # 4. 变更滞后：待审批变更挂起 26 天
        self.assertEqual(fc["dimensions"]["change_supplement_lag"]["status"], "恶化")
        self.assertEqual(fc["dimensions"]["change_supplement_lag"]["pending_change_count"], 1)
        # 5. 里程碑-回款连锁：初验延期 36 天波及初验款与终验款
        self.assertEqual(fc["dimensions"]["milestone_receivable_coupling"]["status"], "恶化")
        self.assertGreaterEqual(fc["dimensions"]["milestone_receivable_coupling"]["at_risk_receivable_amount"], 1_500_000.0)
        # 6. 外包与 PM 集中度：外协占比 > 50%，PM 同时负责多个高风险项目
        self.assertEqual(fc["dimensions"]["resource_outsourcing_concentration"]["status"], "恶化")
        self.assertGreaterEqual(fc["dimensions"]["resource_outsourcing_concentration"]["pm_high_risk_project_count"], 2)

        # 第二层：正反两面案例均应召回
        neg = fc["historical_analogues"]["negative_lessons"]
        pos = fc["historical_analogues"]["positive_benchmarks"]
        self.assertEqual(len(neg), 1)
        self.assertEqual(neg[0]["project_code"], "XM-HIST-NEG")
        self.assertEqual(len(pos), 1)
        self.assertEqual(pos[0]["project_code"], "XM-HIST-POS")


if __name__ == "__main__":
    unittest.main()
