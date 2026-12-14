"""v4.0 独立业务验收测试集（覆盖《销售项目管理办法》15 大核心业务场景、P0–P3 能力及前后端一致性）。

所有测试使用 tempfile.TemporaryDirectory() 创建独立临时库，严禁触碰或污染真实业务库 data/pmp_lifecycle.db。
"""

from __future__ import annotations

import os
import tempfile
import unittest
from datetime import date, timedelta

from fastapi.testclient import TestClient

from pmp.ai.client import AIConfig, OpenAICompatibleClient
from pmp.ai.workflows import AIWorkflows
from pmp.api.app import create_app
from pmp.api.deps import AppContainer
from pmp.domain.models import BaselinePlan, Project
from pmp.domain.rules import (
    RuleViolationError,
    determine_scale_level,
    evaluate_cost_and_margin,
    evaluate_period_cost_plan,
)
from pmp.domain.rules.receivable import evaluate_receivable_overdue


class TestV4BusinessAcceptance(unittest.TestCase):
    def setUp(self) -> None:
        self._tmpdir = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self._tmpdir.name, "v4_accept.db")
        self.container = AppContainer.build(db_path=self.db_path, seed=False)
        self.queries = self.container.queries
        self.commands = self.container.commands
        self.cases = self.container.cases
        self.app = create_app(db_path=self.db_path, seed=False)
        self.client = TestClient(self.app)

    def tearDown(self) -> None:
        self._tmpdir.cleanup()

    def _create_standard_project(self, code: str, name: str, contract_amt: float, **kwargs):
        payload = {
            "project_code": code,
            "name": name,
            "status": "已立项执行",
            "business_type": "系统集成类项目",
            "project_source": "集团外项目",
            "decision_type": "非战略性项目",
            "customer_name": "某核心客户",
            "branch": "华东分公司",
            "project_manager": "张经理",
            "contract_amount": contract_amt,
            "formal_initiation_date": "2026-01-05",
            "initiation_basis": "生效合同",
            "baseline": {
                "cost_items": {"自有员工成本": round(contract_amt * 0.5, 2), "外协服务费": round(contract_amt * 0.3, 2)},
                "planned_duration_days": 180,
                "actual_elapsed_days": 60,
                "milestones": [],
                "payment_plan": [],
            },
        }
        payload.update(kwargs)
        return self.commands.create_project(payload)["project"]["id"]

    # 场景 1：项目规模边界 + 低金额战略项目独立判断
    def test_scenario_01_scale_boundaries_and_strategic_override(self) -> None:
        self.assertEqual(determine_scale_level(299_900.0), "零星")
        self.assertEqual(determine_scale_level(300_000.0), "小型")
        self.assertEqual(determine_scale_level(2_999_900.0), "小型")
        self.assertEqual(determine_scale_level(3_000_000.0), "中型")
        self.assertEqual(determine_scale_level(9_999_900.0), "中型")
        self.assertEqual(determine_scale_level(10_000_000.0), "重大")

        # 低金额（<30万）战略性项目应单独识别战略属性且不混淆规模档位
        pid = self._create_standard_project(
            "SC01-STRAT",
            "低金额战略试点项目",
            299_900.0,
            decision_type="战略性项目",
            target_margin_rate=8.0,
            low_margin_approved=True,
            baseline={"cost_items": {"自有员工成本": 220_000.0}, "planned_duration_days": 90},
        )
        detail = self.queries.get_project_detail(pid)
        self.assertEqual(detail["project"]["scale_level"], "零星")
        self.assertEqual(detail["project"]["decision_type"], "战略性项目")
        self.assertEqual(detail["metrics"]["target_margin_rate"], 8.0)

    # 场景 2：立项依据缺失（提示待核实，不得自动补为生效合同）
    def test_scenario_02_missing_initiation_basis(self) -> None:
        pid = self.commands.create_project({
            "project_code": "SC02-MISS",
            "name": "缺立项依据在建项目",
            "status": "已立项执行",
            "business_type": "软件技术类项目",
            "branch": "华东分公司",
            "project_manager": "李经理",
            "contract_amount": 2_000_000.0,
            "initiation_basis": "",
            "baseline": {"cost_items": {"自有员工成本": 1_200_000.0}, "planned_duration_days": 120},
        })["project"]["id"]
        self.commands.add_ledger_entry(pid, {
            "entry_type": "实际成本",
            "category": "自有员工成本",
            "amount": 150_000.0,
            "occurred_date": "2026-02-10",
            "data_source_trust": "财资部确认",
        })
        detail = self.queries.get_project_detail(pid)
        self.assertEqual(detail["project"]["initiation_basis"], "")
        fkeys = {f["finding_key"]: f for f in detail["findings"]}
        self.assertIn("initiation:basis_missing", fkeys)
        self.assertEqual(fkeys["initiation:basis_missing"]["risk_nature"], "待核实线索")
        self.assertIn("missing_initiation_basis", {g["gap_key"] for g in detail["data_gaps"]})

    # 场景 3：基线变更（400万调增至440万，实际420万）
    def test_scenario_03_baseline_adjustment_no_false_improvement(self) -> None:
        pid = self._create_standard_project(
            "SC03-BASE",
            "基线调整对照项目",
            6_000_000.0,
            baseline={
                "cost_items": {"自有员工成本": 2_500_000.0, "外协服务费": 1_500_000.0},
                "planned_duration_days": 180,
                "etc_cost": 0.0,
            },
        )
        # 批准调增目标成本至 440 万（+40 万）
        self.commands.add_change_or_risk(pid, {
            "record_type": "变更申请",
            "title": "客户补充技术要求调增预算40万",
            "impact_budget_delta": 400_000.0,
            "impact_cost_category": "自有员工成本",
            "approval_basis": "OA-CHG-2026-003",
            "occurred_date": "2026-02-20",
        })
        # 实际发生成本 420 万
        self.commands.add_ledger_entry(pid, {
            "entry_type": "实际成本",
            "category": "自有员工成本",
            "amount": 2_700_000.0,
            "occurred_date": "2026-03-01",
            "data_source_trust": "财资部确认",
        })
        self.commands.add_ledger_entry(pid, {
            "entry_type": "实际成本",
            "category": "外协服务费",
            "amount": 1_500_000.0,
            "occurred_date": "2026-03-05",
            "data_source_trust": "财资部确认",
        })
        detail = self.queries.get_project_detail(pid)
        m = detail["metrics"]
        self.assertAlmostEqual(m["original_target_cost"], 4_000_000.0, delta=1.0)
        self.assertAlmostEqual(m["target_cost"], 4_400_000.0, delta=1.0)
        self.assertAlmostEqual(m["actual_cost"], 4_200_000.0, delta=1.0)
        self.assertAlmostEqual(m["baseline_cost_adjustment"], 400_000.0, delta=1.0)
        self.assertAlmostEqual(m["vs_original_cost_overrun_pct"], 5.0, delta=0.1)
        self.assertAlmostEqual(m["cost_variance"], -200_000.0, delta=1.0)  # 尚余 20 万
        disclosures = {d["key"]: d for d in m["profit_attribution"]["non_additive_disclosures"]}
        self.assertIn("不代表成本真实压降", disclosures["baseline_budget_adjustment"]["note"])

        masking = self.container.ai.tools.execute("find_budget_masking_projects", {})
        self.assertTrue(any(p["project_id"] == pid and p["masked_actual_under_current_target"] for p in masking["projects"]))

    # 场景 4：同期成本超支与 5% / >5% / 10% / >10% 边界
    def test_scenario_04_period_cost_overrun_and_thresholds(self) -> None:
        # 边界精确测试
        p_dummy = Project(
            id=1, project_code="T", name="T", customer_name="C",
            source="集团外项目", decision_type="非战略性项目", scale_level="小型",
            business_type="系统集成类项目", target_margin_rate=20.0,
            project_manager="张经理", branch="华东分公司", contract_amount=1_000_000.0,
        )
        bl_dummy = BaselinePlan(
            id=1, project_id=1, version=1, is_current=True,
            labor_budget=800_000.0, subcontract_budget=0.0, procurement_budget=0.0,
            travel_special_budget=0.0, indirect_tax_budget=0.0,
            total_target_cost=800_000.0, planned_duration_days=100, actual_elapsed_days=30,
            cost_plan_periods={"2026-01": {"total": 100_000.0}},
        )
        self.assertEqual(evaluate_period_cost_plan(p_dummy, bl_dummy, 100_000.0, date(2026, 1, 31))["alert_level"], "蓝")  # 0% 受控
        self.assertEqual(evaluate_period_cost_plan(p_dummy, bl_dummy, 105_000.0, date(2026, 1, 31))["alert_level"], "黄")  # 恰好 5%（<=5% 为黄）
        self.assertEqual(evaluate_period_cost_plan(p_dummy, bl_dummy, 105_100.0, date(2026, 1, 31))["alert_level"], "橙")  # 超过 5%
        self.assertEqual(evaluate_period_cost_plan(p_dummy, bl_dummy, 110_000.0, date(2026, 1, 31))["alert_level"], "橙")  # 恰好 10%（<=10% 为橙）
        self.assertEqual(evaluate_period_cost_plan(p_dummy, bl_dummy, 110_100.0, date(2026, 1, 31))["alert_level"], "红")  # 超过 10%

        # 合同500万、总目标400万、同期计划200万、实际224万（同期超12%红灯，全项目累计未超总预算）
        pid = self._create_standard_project(
            "SC04-PER",
            "同期成本超支测试项目",
            5_000_000.0,
            baseline={
                "cost_items": {"自有员工成本": 2_500_000.0, "外协服务费": 1_500_000.0},
                "planned_duration_days": 200,
                "cost_plan_periods": {"2026-01": {"total": 1_000_000.0}, "2026-02": {"total": 1_000_000.0}},
            },
        )
        self.commands.add_ledger_entry(pid, {
            "entry_type": "实际成本",
            "category": "自有员工成本",
            "amount": 2_240_000.0,
            "occurred_date": "2026-02-20",
            "service_period": "2026-02",
            "data_source_trust": "财资部确认",
        })
        detail = self.queries.get_project_detail(pid, as_of=date(2026, 2, 28))
        pp = detail["metrics"]["period_plan"]
        self.assertEqual(pp["alert_level"], "红")
        self.assertAlmostEqual(pp["cum_planned_cost_to_date"], 2_000_000.0, delta=1.0)
        self.assertAlmostEqual(pp["period_plan_variance_pct"], 12.0, delta=0.1)
        self.assertEqual(detail["metrics"]["actual_cost_alert_level"], "蓝")  # 全项目 224 < 400 未超总预算
        f_per = next(f for f in detail["findings"] if f["finding_key"] == "cost:period_plan_overrun")
        self.assertIn("第37条", f_per["policy_clause"])
        self.assertIn("累计实际成本", f_per["fact"])

    # 场景 5：缺少 ETC
    def test_scenario_05_missing_etc_handling(self) -> None:
        pid = self._create_standard_project(
            "SC05-ETC",
            "缺少ETC项目",
            3_000_000.0,
            baseline={
                "cost_items": {"自有员工成本": 1_800_000.0},
                "planned_duration_days": 150,
                "etc_cost": None,
            },
        )
        self.commands.add_ledger_entry(pid, {
            "entry_type": "实际成本",
            "category": "自有员工成本",
            "amount": 900_000.0,
            "occurred_date": "2026-02-15",
            "data_source_trust": "财资部确认",
        })
        detail = self.queries.get_project_detail(pid)
        m = detail["metrics"]
        self.assertFalse(m["eac_reliable"])
        self.assertIsNone(m["eac_cost"])
        self.assertIsNone(m["estimated_margin_rate_nullable"])
        self.assertEqual(m["data_statuses"]["etc"], "数据不足")

        # 特殊情形：实际成本已超过合同额（即便缺ETC也确定触发红灯）
        self.commands.add_ledger_entry(pid, {
            "entry_type": "实际成本",
            "category": "自有员工成本",
            "amount": 2_300_000.0,
            "occurred_date": "2026-03-01",
            "data_source_trust": "财资部确认",
        })
        detail_over = self.queries.get_project_detail(pid)
        self.assertEqual(detail_over["metrics"]["overall_alert_level"], "红")

    # 场景 6：关键进度延期 & 缺失完成日期/凭据
    def test_scenario_06_milestone_delay_and_unverified_completion(self) -> None:
        today = date.today()
        pid = self._create_standard_project(
            "SC06-SCH",
            "里程碑延期与缺失凭据项目",
            3_500_000.0,
            baseline={
                "cost_items": {"自有员工成本": 2_000_000.0},
                "planned_duration_days": 200,
                "actual_elapsed_days": 100,  # 总工期未超
                "milestones": [
                    {"name": "核心原型交付", "planned_end": (today - timedelta(days=95)).isoformat(), "actual_end": "", "status": "进行中"},
                    {"name": "初验报告", "planned_end": (today - timedelta(days=5)).isoformat(), "actual_end": "", "status": "已完成"},
                ],
            },
        )
        detail = self.queries.get_project_detail(pid, as_of=today)
        sch = detail["metrics"]["schedule"]
        self.assertEqual(sch["alert_level"], "红")
        self.assertTrue(sch["has_unverified_completions"])
        fkeys = {f["finding_key"] for f in detail["findings"]}
        self.assertIn("schedule:delay", fkeys)
        self.assertIn("schedule:missing_completion_evidence", fkeys)

    # 场景 7：历史回款（as_of 截止日回溯严格隔离未来到账）
    def test_scenario_07_historical_receivable_as_of_isolation(self) -> None:
        pid = self._create_standard_project(
            "SC07-HIST",
            "历史回款隔离项目",
            3_000_000.0,
            baseline={
                "cost_items": {"自有员工成本": 1_800_000.0},
                "planned_duration_days": 180,
                "payment_plan": [
                    {"name": "首期验收款", "planned_date": "2026-04-15", "amount": 1_000_000.0},
                ],
            },
        )
        # 6月1日实际到账 100 万
        self.commands.add_ledger_entry(pid, {
            "entry_type": "回款到账",
            "category": "合同回款",
            "amount": 1_000_000.0,
            "occurred_date": "2026-06-01",
            "date_is_actual": True,
            "data_source_trust": "财资部确认",
        })
        d_may = self.queries.get_project_detail(pid, as_of=date(2026, 5, 31))
        rec_may = d_may["metrics"]["receivable"]
        self.assertAlmostEqual(rec_may["total_overdue_amount"], 1_000_000.0, delta=1.0)
        self.assertEqual(d_may["metrics"]["received_amount"], 0.0)

        d_jun = self.queries.get_project_detail(pid, as_of=date(2026, 6, 1))
        rec_jun = d_jun["metrics"]["receivable"]
        self.assertEqual(rec_jun["total_overdue_amount"], 0.0)
        self.assertAlmostEqual(d_jun["metrics"]["received_amount"], 1_000_000.0, delta=1.0)

    # 场景 8：未满月逾期（750万合同、已收550万、到期未收200万逾期16天，严禁显示回款正常）
    def test_scenario_08_overdue_under_one_month_truthful_display(self) -> None:
        as_of = date(2026, 5, 17)
        due_dt = (as_of - timedelta(days=16)).isoformat()  # 2026-05-01
        pid = self._create_standard_project(
            "SC08-16D",
            "未满月逾期真实呈现项目",
            7_500_000.0,
            baseline={
                "cost_items": {"自有员工成本": 5_000_000.0},
                "planned_duration_days": 240,
                "payment_plan": [
                    {"name": "前期款", "planned_date": "2026-02-01", "amount": 5_500_000.0},
                    {"name": "阶段款", "planned_date": due_dt, "amount": 2_000_000.0},
                ],
            },
        )
        self.commands.add_ledger_entry(pid, {
            "entry_type": "回款到账",
            "category": "合同回款",
            "amount": 5_500_000.0,
            "occurred_date": "2026-02-10",
            "data_source_trust": "财资部确认",
        })
        detail = self.queries.get_project_detail(pid, as_of=as_of)
        rec = detail["metrics"]["receivable"]
        self.assertAlmostEqual(rec["due_unpaid_amount"], 2_000_000.0, delta=1.0)
        self.assertAlmostEqual(rec["overdue_under_1m_amount"], 2_000_000.0, delta=1.0)
        self.assertEqual(rec["overdue_ge_1m_amount"], 0.0)
        self.assertEqual(rec["max_overdue_days"], 16)
        self.assertEqual(rec["supervision_level"], "未达督办条件")
        self.assertNotEqual(rec["receivable_fact_status"], "回款正常")
        self.assertIn("16", rec["advisory_message"])
        self.assertIn("未达", rec["advisory_message"])

    # 场景 9：风险复核与整改解除阻断
    def test_scenario_09_risk_review_blocks_false_clear_and_isolates_unrelated_risks(self) -> None:
        as_of = date.today()
        overdue_dt = (as_of - timedelta(days=45)).isoformat()
        pid = self._create_standard_project(
            "SC09-REV",
            "风险复核事实拦截项目",
            4_000_000.0,
            baseline={
                "cost_items": {"自有员工成本": 2_400_000.0},
                "planned_duration_days": 180,
                "payment_plan": [
                    {"name": "到期逾期款", "planned_date": overdue_dt, "amount": 1_000_000.0},
                ],
            },
        )
        # 无关成本风险已实际消弭或手工建一条已解决风险以验证不相互阻塞
        manual_res = self.cases.create_manual_case({
            "project_id": pid,
            "category": "其他风险",
            "alert_level": "黄",
            "title": "无关临时文档补充事项",
            "confirmed_fact": "临时文档归档待补充",
            "owner": "王助理",
        })
        manual_cid = manual_res["case"]["id"]
        self.cases.assign_case(manual_cid, {"owner": "王助理", "due_date": as_of.isoformat()})
        self.cases.submit_review(manual_cid, {"evidence_note": "已补充归档"})

        cases_res = self.cases.list_cases(project_id=pid)
        rec_case = next(c for c in cases_res["items"] if c["object_id"] == "receivable:overdue")
        cid = rec_case["id"]

        self.cases.assign_case(cid, {"owner": "张经理", "due_date": as_of.isoformat()})
        self.cases.submit_review(cid, {"evidence_note": "已电话联系客户催款，客户口头承诺下周付款"})

        # 资金未到账时强行解除风险 -> 后端必须拒绝
        with self.assertRaises(RuleViolationError) as ctx:
            self.cases.review_case(cid, {"result": "解除风险", "comment": "已沟通客户"})
        self.assertEqual(ctx.exception.rule_code, "RULE_RISK_STILL_EXISTS")

        # 记录任务完成但风险仍存在 -> 成功保留风险跟踪
        reviewed = self.cases.review_case(cid, {"result": "任务完成但风险仍存在", "comment": "催收已送达，但100万尚未到账"})
        self.assertEqual(reviewed["case"]["task_status"], "已完成")
        self.assertEqual(reviewed["case"]["case_status"], "风险仍存在")
        self.assertEqual(reviewed["case"]["risk_status"], "经营风险仍存在")
        self.assertGreater(reviewed["case"]["residual_impact_amount"], 990_000.0)

        # 同时存在未解除的回款风险时，无关独立风险可正常解除
        cleared_manual = self.cases.review_case(manual_cid, {"result": "解除风险", "comment": "文档已归档完毕"})
        self.assertEqual(cleared_manual["case"]["case_status"], "已办结")
        self.assertEqual(cleared_manual["case"]["risk_status"], "经营风险已解除")

    # 场景 10：项目关闭（500万合同仅收100万，人工勾选已结清仍拦截正常关闭）
    def test_scenario_10_closeout_blocks_uncollected_and_preserves_abnormal_risk(self) -> None:
        pid = self._create_standard_project(
            "SC10-CLS",
            "关闭条件核验项目",
            5_000_000.0,
            status="决算中",
        )
        self.commands.add_ledger_entry(pid, {
            "entry_type": "回款到账",
            "category": "合同回款",
            "amount": 1_000_000.0,
            "occurred_date": "2026-03-10",
            "data_source_trust": "财资部确认",
        })
        # 验收、决算、归档全部勾选且人工勾选回款结清
        self.commands.update_settlement(pid, {
            "pre_acceptance_status": "已完成",
            "pre_acceptance_date": "2026-03-15",
            "final_acceptance_status": "已完成",
            "final_acceptance_date": "2026-03-20",
            "settlement_status": "已完成",
            "settlement_completed_date": "2026-03-25",
            "receivable_cleared": True,
            "finance_confirmed_cleared": True,
            "archive_completed": True,
            "archive_completed_date": "2026-03-28",
        })
        detail = self.queries.get_project_detail(pid)
        cc = detail["closeout_check"]
        self.assertFalse(cc["can_normal_close"])
        self.assertAlmostEqual(cc["uncollected_amount"], 4_000_000.0, delta=1.0)
        self.assertTrue(cc["has_reconciliation_diff"])
        self.assertAlmostEqual(cc["reconciliation_diff_amount"], 4_000_000.0, delta=1.0)

        with self.assertRaises(RuleViolationError):
            self.commands.transition_status(pid, "已关闭", "管理员", "尝试正常关闭")

        # 走异常关闭审批流程，保留未收款项与残余风险快照
        self.commands.update_settlement(pid, {
            "abnormal_close_approved": True,
            "abnormal_close_reason": "客户破产清算转入长期法务追偿",
            "abnormal_close_basis": "OA-EX-2026-888 总经理特批纪要",
            "abnormal_close_approver": "钱总",
            "abnormal_close_followup": "法务部每季度跟进破产债权清偿",
        })
        closed = self.commands.transition_status(pid, "已关闭", "钱总", "特批异常关闭")
        self.assertEqual(closed["project"]["status"], "已关闭")
        self.assertAlmostEqual(closed["settlement"]["abnormal_close_uncollected"], 4_000_000.0, delta=1.0)
        self.assertEqual(closed["settlement"]["abnormal_close_approver"], "钱总")

    # 场景 11：业务与财务成本差异（发生300万、入账220万，揭示80万不重复计算）
    def test_scenario_11_business_vs_finance_cost_diff(self) -> None:
        pid = self._create_standard_project("SC11-DIFF", "业财入账差异项目", 5_000_000.0)
        self.commands.add_ledger_entry(pid, {
            "entry_type": "实际成本",
            "category": "自有员工成本",
            "amount": 2_200_000.0,
            "occurred_date": "2026-03-01",
            "data_source_trust": "财资部确认",
        })
        self.commands.add_ledger_entry(pid, {
            "entry_type": "实际成本",
            "category": "外协服务费",
            "amount": 800_000.0,
            "occurred_date": "2026-03-10",
            "data_source_trust": "填报数据",
        })
        detail = self.queries.get_project_detail(pid)
        m = detail["metrics"]
        cs = m["dual_profit_view"]["cost_states"]
        self.assertAlmostEqual(m["actual_cost"], 3_000_000.0, delta=1.0)
        self.assertAlmostEqual(cs["financial_booked_cost"], 2_200_000.0, delta=1.0)
        self.assertAlmostEqual(cs["incurred_unbooked_cost"], 800_000.0, delta=1.0)

        trace = self.queries.get_project_cost_trace(pid)
        self.assertAlmostEqual(trace["summary"]["incurred_unbooked_cost"], 800_000.0, delta=1.0)
        self.assertEqual(len(trace["categories"]), 2)

    # 场景 12：多合同、部分回款、未归属收款与退款冲销
    def test_scenario_12_multi_contract_partial_and_refund_receipts(self) -> None:
        pid = self._create_standard_project(
            "SC12-MULT",
            "多合同与部分退款项目",
            2_000_000.0,
            baseline={
                "cost_items": {"自有员工成本": 1_200_000.0},
                "planned_duration_days": 180,
                "payment_plan": [
                    {"name": "节点A", "contract_no": "HT-SC12-MAIN", "planned_date": "2026-02-01", "amount": 1_000_000.0},
                    {"name": "节点B", "contract_no": "HT-SC12-ADD", "planned_date": "2026-03-01", "amount": 1_500_000.0},
                ],
            },
        )
        # 登记主合同与补充协议（多合同）
        self.commands.upsert_contract(pid, {
            "contract_no": "HT-SC12-MAIN",
            "contract_type": "主合同",
            "title": "一期主合同",
            "amount": 2_000_000.0,
            "signed_date": "2026-01-05",
            "effective_date": "2026-01-05",
        })
        self.commands.upsert_contract(pid, {
            "contract_no": "HT-SC12-ADD",
            "contract_type": "补充协议",
            "title": "二期增项补充协议",
            "amount": 500_000.0,
            "signed_date": "2026-02-05",
            "effective_date": "2026-02-05",
        })
        # 部分收款 60万（显式匹配节点A） + 跨合同未明确归属待核销 30万 + 退款冲销 -10万
        self.commands.add_ledger_entry(pid, {
            "entry_type": "回款到账",
            "category": "进度款",
            "amount": 600_000.0,
            "occurred_date": "2026-02-10",
            "payment_milestone": "节点A",
            "data_source_trust": "财资部确认",
        })
        self.commands.add_ledger_entry(pid, {
            "entry_type": "回款到账",
            "category": "合同回款",
            "amount": 300_000.0,
            "occurred_date": "2026-02-12",
            "reconciliation_status": "业务已到账待核销",
            "data_source_trust": "填报数据",
        })
        self.commands.add_ledger_entry(pid, {
            "entry_type": "回款到账",
            "category": "退款/冲销",
            "amount": -100_000.0,
            "occurred_date": "2026-02-18",
            "payment_milestone": "节点A",
            "description": "多收款退回冲销",
            "data_source_trust": "财资部确认",
        })
        detail = self.queries.get_project_detail(pid, as_of=date(2026, 4, 15))
        m = detail["metrics"]
        rec = m["receivable"]
        self.assertAlmostEqual(m["received_amount"], 800_000.0, delta=1.0)
        self.assertAlmostEqual(rec["refund_or_reversal_amount"], 100_000.0, delta=1.0)
        self.assertAlmostEqual(rec["unallocated_receipts"], 300_000.0, delta=1.0)
        self.assertAlmostEqual(rec["unreconciled_received_amount"], 300_000.0, delta=1.0)

    # 场景 13：缺少业务数据（18 维完整性检查与 7 统一数据状态）
    def test_scenario_13_missing_business_data_completeness(self) -> None:
        pid = self.commands.create_project({
            "project_code": "SC13-GAP",
            "name": "多维数据缺口项目",
            "status": "已立项执行",
            "business_type": "系统集成类项目",
            "branch": "华北分公司",
            "project_manager": "赵经理",
            "contract_amount": 3_000_000.0,
            "initiation_basis": "",
            "baseline": {"cost_items": {}, "planned_duration_days": 0, "milestones": [], "payment_plan": []},
        })["project"]["id"]
        detail = self.queries.get_project_detail(pid)
        dc = detail["data_completeness"]
        self.assertEqual(len(dc["items"]), 18)
        self.assertLess(dc["credibility_score"], 70.0)
        dims = {d["key"]: d for d in dc["items"]}
        self.assertEqual(dims["cost_baseline"]["status"], "数据不足")
        self.assertEqual(dims["period_cost_plan"]["status"], "数据不足")
        self.assertEqual(dims["payment_plan"]["status"], "数据不足")
        self.assertEqual(dims["milestones"]["status"], "数据不足")
        self.assertEqual(detail["metrics"]["data_statuses"]["budget"], "数据不足")

    # 场景 14：风险复发（已办结解除的风险再次发生，保留历史并计数 recurrence_count）
    def test_scenario_14_risk_recurrence_preserves_history(self) -> None:
        as_of = date.today()
        overdue_dt = (as_of - timedelta(days=40)).isoformat()
        pid = self._create_standard_project(
            "SC14-REC",
            "风险复发追踪项目",
            4_000_000.0,
            baseline={
                "cost_items": {"自有员工成本": 2_000_000.0},
                "planned_duration_days": 180,
                "payment_plan": [
                    {"name": "首期款", "planned_date": overdue_dt, "amount": 1_000_000.0},
                    {"name": "尾款", "planned_date": (as_of + timedelta(days=20)).isoformat(), "amount": 1_000_000.0},
                ],
            },
        )
        # 1. 首期逾期触发工单并实收到账解除
        cid = next(c["id"] for c in self.cases.list_cases(project_id=pid)["items"] if c["object_id"] == "receivable:overdue")
        self.commands.add_ledger_entry(pid, {
            "entry_type": "回款到账",
            "category": "合同回款",
            "amount": 1_000_000.0,
            "occurred_date": as_of.isoformat(),
            "data_source_trust": "财资部确认",
        })
        self.cases.assign_case(cid, {"owner": "张经理", "due_date": as_of.isoformat()})
        self.cases.submit_review(cid, {"evidence_note": "首期100万已实收到账"})
        self.cases.review_case(cid, {"result": "解除风险", "comment": "核对银行回单，首期风险已解除"})

        # 2. 尾款后来又发生逾期（同一 object_id receivable:overdue 再次触发）
        with self.container.db.transaction() as conn:
            conn.execute(
                "UPDATE baseline_plans SET payment_plan_json = ? WHERE project_id = ? AND is_current = 1",
                (
                    f'[{{"name": "首期款", "planned_date": "{overdue_dt}", "amount": 1000000}}, '
                    f'{{"name": "尾款", "planned_date": "{overdue_dt}", "amount": 1000000}}]',
                    pid,
                ),
            )
        refreshed = self.cases.list_cases(project_id=pid)["items"]
        rec_again = next(c for c in refreshed if c["id"] == cid)
        self.assertEqual(rec_again["recurrence_count"], 1)
        self.assertEqual(rec_again["case_status"], "待核实")
        self.assertEqual(rec_again["risk_status"], "经营风险仍存在")
        reviews = self.cases.get_case(cid)["reviews"]
        self.assertTrue(any("风险复发" in r["action"] or "解除风险" in r["action"] for r in reviews))

    # 场景 15：跨期经营变化对比
    def test_scenario_15_cross_period_snapshot_attribution(self) -> None:
        pid = self._create_standard_project(
            "SC15-SNAP",
            "跨期经营对比项目",
            4_000_000.0,
            baseline={
                "cost_items": {"自有员工成本": 2_000_000.0, "外协服务费": 1_000_000.0},
                "planned_duration_days": 180,
                "etc_cost": 500_000.0,
            },
        )
        self.commands.add_ledger_entry(pid, {
            "entry_type": "实际成本",
            "category": "自有员工成本",
            "amount": 1_000_000.0,
            "occurred_date": "2026-02-15",
            "data_source_trust": "财资部确认",
        })
        s1 = self.queries.create_project_snapshot(pid, snapshot_date="2026-02-28", note="2月快照")
        # 3月新增实际成本导致预计利润下降
        self.commands.add_ledger_entry(pid, {
            "entry_type": "实际成本",
            "category": "外协服务费",
            "amount": 1_800_000.0,
            "occurred_date": "2026-03-20",
            "data_source_trust": "财资部确认",
        })
        s2 = self.queries.create_project_snapshot(pid, snapshot_date="2026-03-31", note="3月快照")
        hist = self.queries.get_project_snapshots_and_diff(pid, prev_snapshot_id=s1["id"], curr_snapshot_id=s2["id"])
        comp = hist["comparison"]
        self.assertIsNotNone(comp)
        buckets = comp["change_attribution_buckets"]
        self.assertLess(buckets["estimated_profit_delta"], 0.0)
        self.assertTrue(any("实际发生成本变化" in note for note in buckets["real_operational_changes"]))

    # 横切验收：7大关联分析链 + 4档确定性 + 10个自然语言离线AI问答 + 全局口径一致性
    def test_crosscutting_correlations_offline_qa_and_consistency(self) -> None:
        # 构造同时触发人工+进度、票款差、未入账与整改仍存在的大综合项目
        as_of = date.today()
        past = (as_of - timedelta(days=45)).isoformat()
        pid = self._create_standard_project(
            "SC-CC",
            "星辰综合验收项目",
            5_000_000.0,
            initiation_basis="",
            baseline={
                "cost_items": {"自有员工成本": 1_000_000.0, "外协服务费": 1_500_000.0},
                "planned_duration_days": 120,
                "actual_elapsed_days": 140,
                "etc_cost": 500_000.0,
                "milestones": [{"name": "初验交付", "planned_end": past, "actual_end": "", "status": "进行中"}],
                "payment_plan": [{"name": "首付款", "planned_date": past, "amount": 1_500_000.0}],
            },
        )
        self.commands.add_ledger_entry(pid, {
            "entry_type": "实际成本",
            "category": "自有员工成本",
            "amount": 1_400_000.0,
            "occurred_date": as_of.isoformat(),
            "data_source_trust": "填报数据",
        })
        detail = self.queries.get_project_detail(pid, as_of=as_of)
        corr_ids = {c["id"] for c in detail["correlations"]}
        self.assertIn("chain:schedule_labor_cost", corr_ids)
        self.assertIn("chain:schedule_acceptance_receivable", corr_ids)
        allowed_levels = {"已证实的因果关系", "有业务依据的关联关系", "可能存在的原因", "需要进一步核实的假设"}
        for c in detail["correlations"]:
            self.assertIn(c["certainty_level"], allowed_levels)

        # 验证 10 个核心管理问题在无大模型时均可得到 10 段式确定性回答与站内链接
        disabled_client = OpenAICompatibleClient(AIConfig(base_url="", api_key="", model="deepseek-chat"))
        wf = AIWorkflows(self.queries, client=disabled_client, cases=self.cases)
        questions = [
            "星辰综合验收项目为什么亏损？",
            "哪些项目最值得我今天关注？",
            "为什么项目经理说赚钱，财务却说亏损？",
            "本月利润下降主要是什么原因？",
            "有哪些回款已经达到督办条件？",
            "哪些项目发生了成本，但缺少立项依据？",
            "哪些整改已完成但经营风险依然存在？",
            "哪些项目存在通过调整预算掩盖超支的可能？",
            "哪些项目可能无法按期验收？",
            "哪些问题需要公司领导协调？",
        ]
        for q in questions:
            res = wf.ask_assistant(q)
            self.assertEqual(res["mode"], "deterministic_rules")
            for sec in ("### 1. 核心结论", "### 2. 关键经营数字", "### 7. 制度依据", "### 10. 可点击业务明细入口"):
                self.assertIn(sec, res["content"])
            self.assertIn("#/", res["content"])

        # 验证 HTTP API 口径一致性（Dashboard / List / Detail / RiskCenter / CloseoutCheck / CostTrace / AsOfDates）
        dash_r = self.client.get("/api/dashboard").json()
        list_r = self.client.get("/api/projects").json()
        det_r = self.client.get(f"/api/projects/{pid}").json()
        cls_r = self.client.get(f"/api/projects/{pid}/closeout-check").json()
        trc_r = self.client.get(f"/api/projects/{pid}/cost-trace").json()
        asof_r = self.client.get("/api/as-of-dates").json()
        self.assertIn("total_due_unpaid_amount", dash_r["kpi"])
        self.assertEqual(len(list_r["items"]), dash_r["kpi"]["total_projects"])
        self.assertEqual(det_r["project"]["id"], pid)
        self.assertIn("can_normal_close", cls_r)
        self.assertAlmostEqual(trc_r["summary"]["actual_cost"], det_r["metrics"]["actual_cost"], delta=1.0)
        self.assertIsInstance(asof_r["dates"], list)


if __name__ == "__main__":
    unittest.main()
