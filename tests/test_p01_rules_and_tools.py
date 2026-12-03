"""P0-1 核心单元测试：数据缺失识别、未知科目隔离、自然月逾期、节点精准匹配、历史时点隔离、里程碑优先、AI 工具契约。"""

from __future__ import annotations

import os
import tempfile
import unittest
from datetime import date

from pmp.ai.tools import AIToolRegistry
from pmp.application.analytics_query import AnalyticsQuery
from pmp.domain.config import RULE_ENGINE_VERSION, UNMAPPED_COST_CATEGORY
from pmp.domain.diagnosis import build_structured_findings, collect_data_gaps, compare_snapshots
from pmp.domain.models import BaselinePlan, CostAndCashLedger, Project
from pmp.domain.rules import (
    calendar_months_between,
    compute_overall_alert,
    evaluate_cost_and_margin,
    evaluate_quality_alert,
    evaluate_receivable_overdue,
    evaluate_schedule_alert,
)
from pmp.infra.database import Database
from pmp.infra.seed import seed_demo_data


def _make_project(**kw) -> Project:
    defaults = dict(
        id=1,
        project_code="XM-TEST-001",
        name="测试项目",
        source="集团外项目",
        decision_type="非战略性项目",
        scale_level="中型",
        business_type="系统集成类项目",
        contract_amount=5_000_000.0,
        target_margin_rate=20.0,
        project_manager="张工",
        branch="华东分公司",
        status="已立项执行",
        data_as_of="2026-06-30",
    )
    defaults.update(kw)
    return Project(**defaults)


def _make_baseline(**kw) -> BaselinePlan:
    defaults = dict(
        id=1,
        project_id=1,
        version=1,
        is_current=True,
        labor_budget=2_000_000.0,
        subcontract_budget=1_000_000.0,
        procurement_budget=1_000_000.0,
        travel_special_budget=0.0,
        indirect_tax_budget=0.0,
        total_target_cost=4_000_000.0,
        planned_duration_days=180,
        actual_elapsed_days=100,
        etc_cost=1_000_000.0,
        cost_items={
            "自有员工成本": 2_000_000.0,
            "外协服务费": 1_000_000.0,
            "软硬件采购/租赁费": 1_000_000.0,
        },
        milestones=[],
        payment_plan=[],
    )
    defaults.update(kw)
    return BaselinePlan(**defaults)


class TestP01RulesAndReliability(unittest.TestCase):
    def test_missing_contract_budget_schedule_payment_not_misjudged(self) -> None:
        """缺少合同额、预算、工期计划、回款计划时，必须标为 data_missing / 未评估，不得误判为正常或红灯。"""
        proj = _make_project(contract_amount=0.0)
        cost_eval = evaluate_cost_and_margin(proj, None, [], as_of=date(2026, 6, 30))
        sch_eval = evaluate_schedule_alert(0, 0, milestones=[], as_of=date(2026, 6, 30))
        rec_eval = evaluate_receivable_overdue(None, [], as_of=date(2026, 6, 30))
        q_eval = evaluate_quality_alert(None)
        overall = compute_overall_alert(sch_eval, cost_eval, rec_eval, q_eval, [])

        self.assertEqual(cost_eval["cost_assessment_status"], "data_missing")
        self.assertEqual(cost_eval["actual_cost_alert_level"], "未评估")
        self.assertEqual(cost_eval["eac_forecast_alert_level"], "未评估")
        self.assertEqual(cost_eval["margin_alert_level"], "未评估")
        self.assertFalse(cost_eval["margin_alert"])
        self.assertEqual(sch_eval["assessment_status"], "data_missing")
        self.assertEqual(sch_eval["alert_level"], "未评估")
        self.assertEqual(rec_eval["assessment_status"], "data_missing")
        self.assertEqual(rec_eval["alert_level"], "未评估")
        self.assertEqual(overall["overall_alert_level"], "未评估")

        gaps = collect_data_gaps(proj, None, cost_eval, sch_eval, rec_eval, as_of=date(2026, 6, 30), reference_today=date(2026, 7, 1))
        gap_keys = {g["gap_key"] for g in gaps}
        self.assertTrue({"missing_contract_amount", "missing_budget_baseline", "missing_etc", "missing_schedule_plan", "missing_payment_plan"}.issubset(gap_keys))

    def test_etc_missing_does_not_fabricate_eac_or_margin(self) -> None:
        """ETC 缺失时不得伪造 EAC 与完工毛利率，仅评估已发生成本。"""
        proj = _make_project(contract_amount=5_000_000.0)
        bl = _make_baseline(etc_cost=None)
        ledgers = [
            CostAndCashLedger(1, 1, "实际成本", "自有员工成本", 2_500_000.0, "2026-06-15"),
        ]
        cost_eval = evaluate_cost_and_margin(proj, bl, ledgers, as_of=date(2026, 6, 30))
        self.assertFalse(cost_eval["eac_reliable"])
        self.assertIsNone(cost_eval["eac_cost"])
        self.assertEqual(cost_eval["eac_forecast_alert_level"], "未评估")
        self.assertEqual(cost_eval["margin_alert_level"], "未评估")
        # 但自有员工成本 250万 > 预算 200万，实际成本应触发单项超预算黄灯
        self.assertEqual(cost_eval["actual_cost_alert_level"], "黄")

    def test_unknown_cost_category_not_mapped_to_hardware(self) -> None:
        """未知成本科目不得默认归入软硬件采购/租赁费。"""
        proj = _make_project()
        bl = _make_baseline()
        ledgers = [
            CostAndCashLedger(1, 1, "实际成本", "神秘第三方测试费", 600_000.0, "2026-06-10"),
        ]
        cost_eval = evaluate_cost_and_margin(proj, bl, ledgers, as_of=date(2026, 6, 30))
        hw_row = next(x for x in cost_eval["cost_structure_variance"] if x["category"] == "软硬件采购/租赁费")
        unmapped_row = next(x for x in cost_eval["cost_structure_variance"] if x["category"] == UNMAPPED_COST_CATEGORY)
        self.assertEqual(hw_row["actual"], 0.0)
        self.assertEqual(unmapped_row["actual"], 600_000.0)
        self.assertEqual(cost_eval["unmapped_cost_categories"][0]["raw_category"], "神秘第三方测试费")

    def test_actual_vs_eac_vs_margin_separated(self) -> None:
        """实际成本未超支但 EAC 超支 >10% 时，实际成本与预测风险必须分离。"""
        proj = _make_project(contract_amount=5_000_000.0, target_margin_rate=20.0)
        bl = _make_baseline(total_target_cost=4_000_000.0, etc_cost=1_600_000.0)
        ledgers = [
            CostAndCashLedger(1, 1, "实际成本", "自有员工成本", 1_900_000.0, "2026-06-15"),
            CostAndCashLedger(2, 1, "实际成本", "外协服务费", 950_000.0, "2026-06-20"),
        ]
        # actual = 285万 < target 400万（实际受控=蓝），EAC = 445万（超支+11.25%=红），毛利率 = 11% < 20%（红）
        cost_eval = evaluate_cost_and_margin(proj, bl, ledgers, as_of=date(2026, 6, 30))
        self.assertEqual(cost_eval["actual_cost_alert_level"], "蓝")
        self.assertEqual(cost_eval["eac_forecast_alert_level"], "红")
        self.assertEqual(cost_eval["margin_alert_level"], "橙")

    def test_key_milestone_delay_not_masked_by_total_duration(self) -> None:
        """总工期未超，但最末里程碑已延期满 2 个月时，必须识别为进度黄灯。"""
        ms = [
            {"name": "核心模块联调", "planned_end": "2026-04-20", "status": "进行中", "is_key": True},
        ]
        sch = evaluate_schedule_alert(200, 110, milestones=ms, as_of=date(2026, 6, 30))
        self.assertEqual(sch["duration_alert_level"], "蓝")
        self.assertEqual(sch["milestone_alert_level"], "黄")
        self.assertEqual(sch["alert_level"], "黄")
        self.assertEqual(sch["max_milestone_delay_days"], 71)

    def test_calendar_months_and_node_matching_and_no_future_contamination(self) -> None:
        """测试：自然月精确计算 + 按节点名精准匹配回款 + 未来到账绝不冲抵历史逾期。"""
        # 2026-01-01 到 2026-03-31 跨越 90 天，但仅 2 个完整自然月零 30 天，未满 3 个自然月！
        m, d = calendar_months_between(date(2026, 1, 1), date(2026, 3, 31))
        self.assertEqual((m, d), (2, 30))

        bl = _make_baseline(
            payment_plan=[
                {"name": "首付款", "planned_date": "2026-01-01", "amount": 1_000_000.0},
                {"name": "验收款", "planned_date": "2026-03-01", "amount": 2_000_000.0},
            ]
        )
        ledgers = [
            # 明确对应「验收款」的部分回款（在 2026-03-20 到账），不应按数组顺序错配到「首付款」！
            CostAndCashLedger(1, 1, "回款到账", "合同回款", 500_000.0, "2026-03-20", payment_milestone="验收款"),
            # 2026-05-15 的未来回款，查询 2026-03-31 历史时点时绝不能冲抵！
            CostAndCashLedger(2, 1, "回款到账", "合同回款", 1_000_000.0, "2026-05-15", payment_milestone="首付款"),
        ]
        rec_hist = evaluate_receivable_overdue(bl, ledgers, as_of=date(2026, 3, 31))
        self.assertEqual(rec_hist["allocation_mode"], "explicit")
        first_node = rec_hist["items"][0]
        second_node = rec_hist["items"][1]
        # 2026-03-31 时，首付款 100万 仍全额未收，且自然月为 2 个月（黄灯 1个月提示，而非 90天=3个月橙灯！）
        self.assertEqual(first_node["unpaid_amount"], 1_000_000.0)
        self.assertEqual(first_node["overdue_calendar_months"], 2)
        self.assertEqual(first_node["alert_level"], "蓝")
        self.assertEqual(first_node["supervision_level"], "1个月提示")
        # 验收款 200万 已精准核销 50万，余 150万未收（3月1日到3月31日仅30天，未满1个自然月）
        self.assertEqual(second_node["received_covered"], 500_000.0)
        self.assertEqual(second_node["unpaid_amount"], 1_500_000.0)
        self.assertEqual(second_node["overdue_calendar_months"], 0)

    def test_ai_tools_contracts_fixed(self) -> None:
        """验证 AI 工具 max_loan_days 键名与 list_timesheets 状态枚举修复。"""
        with tempfile.TemporaryDirectory() as td:
            db = Database(os.path.join(td, "test.db"))
            seed_demo_data(db)
            queries = AnalyticsQuery(db)
            tools = AIToolRegistry(queries)

            projects = tools.execute("list_projects", {})
            # 演示数据第 1 个项目有超过 90 天的分包借款
            loan_projs = [p for p in projects if p["unrepaid_loan_amount"] > 0]
            self.assertTrue(len(loan_projs) > 0)
            self.assertGreater(loan_projs[0]["max_loan_days"], 90)

            drafts = tools.execute("list_timesheets", {"review_status": "草稿"})
            self.assertGreater(len(drafts), 0)
            # 校验 Schema 枚举与实现一致
            ts_schema = next(t for t in tools.tool_schemas() if t["function"]["name"] == "list_timesheets")
            self.assertEqual(ts_schema["function"]["parameters"]["properties"]["review_status"]["enum"], ["草稿", "已审核", "异常"])
            # 校验规则版本工具可调用
            rules_info = tools.execute("get_policy_rules", {})
            self.assertEqual(rules_info["rule_version"], RULE_ENGINE_VERSION)


if __name__ == "__main__":
    unittest.main()
