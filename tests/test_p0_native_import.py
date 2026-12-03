
from __future__ import annotations

import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import patch

from pmp.application.analytics_query import AnalyticsQuery
from pmp.application.excel_import import ExcelImportService
from pmp.application.project_cmd import ProjectCommands
from pmp.domain.rules import evaluate_schedule_alert
from pmp.infra.database import Database
from pmp.infra.xlsx_reader import write_xlsx_bytes


def native_workbook():
    project = ["项目编号：", "P0-001", "项目名称：", "北区平台"]
    dated = project + ["统计年月", "2026年3月"]
    return {
        "附件4 项目立项申请单": [
            ["项目立项申请单"], project,
            ["项目收入（含税）", 5000000, "项目收入（不含税）", 4700000, "投标预算", 9000000],
            ["签订日期", "2026-01-10"],
        ],
        "附件5 预算编制": [
            ["项目预算编制清单"], project, ["合同金额（元）", 5000000],
            ["计划工期（月）", 12], ["成本科目", "预算金额（元）", "备注"],
            ["一、直接成本", 9950000], ["1.1 自有员工成本", 9000000],
            ["1.4 软硬件采购/\n租赁费", 900000], ["1.5 项目专项费用", 50000],
            ["三、不可预见预备费", 30000], ["4.1 专项费用", 20000],
            ["项目总预算", 10000000], ["审核意见", "无"],
        ],
        "附件6 项目里程碑": [
            project, ["序号", "项目阶段", "计划开始时间", "计划结束时间", "计划人天", "备注"],
            [1, "终验", "2026-02-01", "2026-03-31", 37], ["项目经理：", "张三"],
        ],
        "附件8 项目成本计划表": [
            project, ["序号", "成本科目", "目标成本（元）", "ATP+\n1", "ATP+2", "ATP+3", "合计", "备注"],
            ["一", "直接成本", 9000000, 1000000, 1000000, 7000000, 9000000],
            ["1.1", "自有员工成本", 9000000, 1000000, 1000000, 7000000, 9000000],
            ["", "计划成本合计", 9000000, 1000000, 1000000, 7000000, 9000000],
        ],
        "附件11 项目进度台账": [
            dated, ["序号", "阶段", "任务名称", "计划开始", "计划完成", "实际开\n始", "实际完成", "完成进\n度%"],
            [1, "实施", "接口交付", "2026-02-01", "2026-02-21", "2026-02-01", "2026-03-01", 100],
        ],
        "附件13 项目成本台账": [
            ["项目成本台账"], dated, ["成本科目", "本期计划（万元）", "本期实际\n(万元)", "累计实际（万元）"],
            ["一、直接成本", 100, 150, 300], ["1.1 自有员工成本", 100, 150, 300],
            ["计划成本合计", 100, 150, 300], ["成本预警", "超计划"],
        ],
        "附件14 项目收入台账": [
            dated, ["序号", "阶段/里程碑", "确收方式", "合同该项金额(含税)", "本期应确认", "累计已确认", "确认进度（%）"],
            [1, "首期", "阶段验收", 1500000, 500000, 1850000, 50],
        ],
        "附件15 项目资金收支台账": [
            dated, ["序号", "回款节点", "计划回款时间", "开票金额(含税)", "实际回款日期", "实际回款金额", "回款状态", "逾期说明", "措施"],
            [1, "首期", "2026-02-10", 1000000, "", 0, "待回款", "客户审批", "跟踪"],
        ],
        "附件16 过程结算台账": [
            dated, ["序号", "结算阶段", "结算期间", "申报结算金额", "审核确认金额", "审减金额", "结算日期", "备注"],
            [1, "首期", "2026-01~2026-03", 2000000, 1600000, "", "2026-03-20", "含税"],
        ],
    }


class NativeImportTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.db = Database(str(Path(temp.name) / "p0.db"))
        self.analytics = AnalyticsQuery(self.db)
        self.imports = ExcelImportService(self.db, self.analytics)
        self.commands = ProjectCommands(self.db, self.analytics)

    def parse(self, sheets):
        return self.imports.parse_workbook("原表.xlsx", write_xlsx_bytes(sheets))

    def confirm(self, draft, day=None, **options):
        result = self.imports.confirm_import(draft["draft_token"], data_as_of=day or draft["data_as_of"], **options)
        return result, result["projects"][0]["project_id"]

    def test_native_forms_funnel_period_plan_and_trust(self):
        draft = self.parse(native_workbook())
        self.assertEqual(draft["data_as_of"], "2026-03-31")
        sheets = {sheet["role"]: sheet for sheet in draft["sheets"] if sheet["role"] != "budget_cost"}
        self.assertEqual(set(sheets), {"project_summary", "cost_plan", "milestones", "revenue_ledger", "payment_plan", "process_settlement"})
        budget, cost = [sheet for sheet in draft["sheets"] if sheet["role"] == "budget_cost"]
        self.assertEqual((budget["amount_unit"], cost["amount_unit"]), ("元", "万元"))
        self.assertEqual(cost["sheet_meta"]["project_code"], "P0-001")
        self.assertEqual(cost["header_row"], 3)
        self.assertNotIn("amount", sheets["payment_plan"]["mapping"])
        self.assertTrue(any("附件 15 缺少计划回款金额" in warning for warning in draft["missing_warnings"]))
        _, pid = self.confirm(draft, data_source_trust="财资部确认")
        panel = self.analytics.get_project_anomaly_panel(pid)
        detail = self.analytics.get_project_detail(pid)
        m = panel["metrics"]
        self.assertEqual((m["bid_budget"], m["contract_amount_excl_tax"], m["target_cost"], m["actual_cost"]),
                         (9000000, 4700000, 10000000, 3000000))
        self.assertEqual(detail["current_baseline"]["planned_duration_days"], 360)
        self.assertEqual(detail["current_baseline"]["cost_items"]["专线费用"], 20000)
        self.assertEqual(detail["current_baseline"]["cost_items"]["不可预见预备费"], 30000)
        self.assertEqual(m["actual_cost_alert_level"], "蓝")
        self.assertEqual(m["period_plan"]["cum_planned_cost_to_date"], 2000000)
        self.assertEqual(m["period_plan"]["period_plan_variance_pct"], 50)
        self.assertEqual(m["period_plan"]["current_period_variance_pct"], 50)
        self.assertEqual(m["period_plan"]["alert_level"], "红")
        funnel = m["commercial_funnel"]
        self.assertEqual((funnel["submitted_settlement_amount"], funnel["approved_settlement_amount"],
                          funnel["deducted_settlement_amount"], funnel["deduction_rate_pct"]), (2000000, 1600000, 400000, 20))
        self.assertEqual((funnel["recognized_revenue"], funnel["invoiced_amount"], funnel["received_amount"]), (1850000, 1000000, 0))
        self.assertEqual(m["receivable"]["assessment_status"], "data_missing")
        self.assertIn("attachment_15_missing_planned_receivable", {gap["gap_key"] for gap in panel["data_gaps"]})
        self.assertTrue(all(row["data_source_trust"] == "财资部确认" for row in detail["ledgers"]))
        self.assertEqual(self.imports.list_import_batches()[0]["data_source_trust"], "财资部确认")
        self.assertEqual(m["trust_summary"]["revenue_trust"], "财资部确认")
        self.assertEqual(panel["process_settlements"][0]["data_source_trust"], "财资部确认")
        findings = {finding["finding_key"]: finding for finding in panel["findings"]}
        self.assertEqual(findings["settlement:high_deduction"]["alert_level"], "红")
        self.assertEqual(findings["cost:period_plan_overrun"]["alert_level"], "红")
        self.assertIn("cost:bid_to_target_drift", findings)
        self.assertIn("审定未开票差额", findings["commercial:funnel_gap"]["fact"])

        plan = self.parse({"回款计划": [["项目编号", "回款节点", "计划回款日期", "计划回款金额"],
                                    ["P0-001", "首期", "2026-02-08", 1500000]]})
        self.confirm(plan, "2026-03-31")
        attachment = native_workbook()["附件15 项目资金收支台账"]
        reimport = self.parse({"附件15 项目资金收支台账": attachment})
        self.assertFalse(any("附件 15 缺少" in warning for warning in reimport["missing_warnings"]))
        self.confirm(reimport)
        panel = self.analytics.get_project_anomaly_panel(pid)
        self.assertEqual(panel["overdue_nodes"][0]["planned_date"], "2026-02-08")
        self.assertEqual(panel["metrics"]["commercial_funnel"]["planned_receivable_to_date"], 1500000)
        self.assertEqual(panel["metrics"]["commercial_funnel"]["total_overdue_amount"], 1500000)
        findings = {finding["finding_key"]: finding for finding in panel["findings"]}
        self.assertEqual(findings["receivable:overdue"]["alert_level"], "蓝")
        self.assertIn("未足额开票逾期", findings["commercial:funnel_gap"]["fact"])

    def test_same_workbook_and_monthly_cumulative_do_not_double_count(self):
        summary = {"项目经营总表": [["项目编号", "项目名称", "合同金额", "累计实际成本"], ["C-1", "成本项目", 2000000, 2000]]}
        _, pid = self.confirm(self.parse(summary), "2026-01-31")
        self.commands.create_timesheets_batch([{"project_id": pid, "work_date": "2026-02-11", "hours": 8,
                                                "employee_name": "王工", "daily_rate": 1200}], "填报人")
        entries = self.analytics.list_timesheets(pid)
        self.commands.review_timesheets([entries[0]["id"]], "已审核", "审核员")
        self.commands.settle_timesheets(pid, "审核员", "2026-02")
        sheets = {
            "附件13": [["项目编号", "C-1", "统计年月", "2026-02"],
                       ["成本科目", "累计实际(元)"], ["1.1 自有员工成本", 20000]],
            "实际明细": [["项目编号", "台账类型", "科目", "金额", "发生日期"],
                         ["C-1", "实际成本", "自有员工成本", 20000, "2026-02-25"]],
        }
        result, _ = self.confirm(self.parse(sheets), amount_scope="transaction")
        self.assertTrue(any("已忽略重复的成本流水" in warning for warning in result["warnings"]))
        metrics = self.analytics.get_project_detail(pid)["metrics"]
        self.assertEqual(metrics["actual_cost"], 20000)
        self.assertEqual(metrics["ledger_coverage"]["实际成本"]["superseded_flow_count"], 1)
        self.assertEqual(metrics["trust_summary"]["cost_trust"], "填报数据")
        dash = self.analytics.get_dashboard(date(2026, 2, 28))["charts"]
        trend = {row["month"]: row for row in dash["monthly_trend"]}
        self.assertEqual(trend["2026-02"]["actual_cost"], 18000)
        self.assertFalse(any(row["actual_cost"] == 2000 for row in trend.values()))
        first_month = self.analytics.get_dashboard(date(2026, 1, 31))["charts"]
        self.assertTrue(first_month["monthly_trend_note"])
        self.assertFalse(any(row["actual_cost"] for row in first_month["monthly_trend"]))

    def test_manual_change_accumulates_against_v1_and_approval_is_idempotent(self):
        sheets = {"项目经营总表": [
            ["项目编号", "项目名称", "合同金额", "目标成本"],
            ["CH-1", "变更项目", 500000, 100000],
        ], "预算明细": [["项目编号", "成本科目", "预算金额"],
                        ["CH-1", "1.1 自有员工成本", 60000], ["CH-1", "1.3 外协服务费", 40000]]}
        _, pid = self.confirm(self.parse(sheets), "2026-01-31")
        for amount, category, expected in ((8000, "", "一般变更"), (8640, "外协服务费", "重要变更")):
            result = self.commands.add_change_or_risk(pid, {"title": "预算调整", "impact_budget_delta": amount,
                                                            "impact_cost_category": category})
            change = result["changes_and_risks"][0]
            self.assertEqual(change["change_level"], expected)
            updated = self.commands.handle_change_or_risk(change["id"], {"approval_status": "已批准"})
            retry = self.commands.handle_change_or_risk(change["id"], {"approval_status": "已批准"})
            self.assertEqual(retry["current_baseline"]["version"], updated["current_baseline"]["version"])
        self.assertEqual(retry["original_baseline"]["total_target_cost"], 100000)
        self.assertEqual(retry["current_baseline"]["total_target_cost"], 116640)
        self.assertEqual(retry["current_baseline"]["cost_items"], {"自有员工成本": 64800, "外协服务费": 51840})

    def test_settlement_corrections_and_snapshot_failure_roll_back(self):
        draft = self.parse(native_workbook())
        with patch.object(self.analytics, "create_project_snapshot", side_effect=ValueError("test rollback")):
            with self.assertRaises(ValueError):
                self.confirm(draft)
        self.assertEqual(self.imports.list_import_batches(), [])
        self.assertEqual(self.analytics.list_projects(), [])
        _, pid = self.confirm(draft)
        update = native_workbook()["附件16 过程结算台账"]
        update[0][-1] = "2026-04"
        update[-1][4] = 1700000
        self.confirm(self.parse({"附件16": update}))
        self.assertEqual(self.analytics.get_project_detail(pid)["metrics"]["commercial_funnel"]["approved_settlement_amount"], 1700000)
        self.assertEqual(self.analytics.get_project_detail(pid, date(2026, 3, 31))["metrics"]["commercial_funnel"]["approved_settlement_amount"], 1600000)

    def test_natural_month_tiers_and_stage_ratio(self):
        draft = self.parse({"回款计划": [["项目编号", "回款节点", "计划回款日期", "计划回款金额"],
                                       ["D-1", "首期", "2026-01-31", 100000]]})
        _, pid = self.confirm(draft, "2026-01-31")
        for day, color in ((date(2026, 2, 28), "蓝"), (date(2026, 4, 30), "黄"),
                           (date(2026, 7, 31), "橙"), (date(2026, 10, 31), "红")):
            panel = self.analytics.get_project_anomaly_panel(pid, day)
            self.assertEqual(panel["metrics"]["receivable"]["alert_level"], color)
            self.assertEqual(panel["overall_alert_level"], color)
        milestones = [{"name": "最终验收", "planned_end": "2026-01-31"}]
        for day, color in ((date(2026, 2, 28), "蓝"), (date(2026, 3, 31), "黄"),
                           (date(2026, 4, 30), "橙"), (date(2026, 7, 31), "红")):
            self.assertEqual(evaluate_schedule_alert(0, 0, milestones, day)["alert_level"], color)
        phases = [{"name": "交付", "planned_start": "2026-01-01", "planned_days": 20, "is_final_acceptance": False}]
        self.assertEqual(evaluate_schedule_alert(0, 0, phases, date(2026, 1, 31))["alert_level"], "橙")
