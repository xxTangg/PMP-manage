from __future__ import annotations

import tempfile
import unittest
from datetime import date
from pathlib import Path

from pmp.ai.tools import AIToolRegistry
from pmp.application.analytics_query import AnalyticsQuery
from pmp.application.excel_import import ExcelImportService
from pmp.application.project_cmd import ProjectCommands
from pmp.domain.models import CostAndCashLedger
from pmp.domain.rules import evaluate_subcontract_loans, RuleViolationError
from pmp.infra.database import Database


class PhaseTwoTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.path = Path(temporary.name) / "phase2.db"
        self.db = Database(str(self.path))
        self.queries = AnalyticsQuery(self.db)
        self.imports = ExcelImportService(self.db, self.queries)
        self.commands = ProjectCommands(self.db, self.queries)

    def load_excel(self, sheets, cutoff="2026-04-30", **options):
        draft = self.imports.parse_grid(sheets, filename="验收模拟.xlsx")
        result = self.imports.confirm_import(draft["draft_token"], data_as_of=cutoff, **options)
        return draft, result["projects"][0]["project_id"]

    def test_old_schema_initialization_preserves_data_and_supports_import(self):
        _, pid = self.load_excel({"项目经营总表": [
            ["项目编号", "项目名称", "目标成本", "实际成本"], ["OLD-1", "原项目", 500000, 10000],
        ]})
        removed = {
            "projects": ("bid_budget", "contract_signed_date"),
            "baseline_plans": ("cost_plan_periods_json", "approval_status", "linked_change_id", "unapproved_drift_json"),
            "cost_and_cash_ledger": ("data_source_trust", "batch_as_of"),
            "import_batches": ("data_source_trust",),
            "change_and_risk_records": ("measure_status", "control_result"),
        }
        with self.db.transaction() as conn:
            conn.execute("DROP TABLE labor_allocations")
            conn.execute("DROP TABLE process_settlements")
            for table, columns in removed.items():
                for column in columns:
                    conn.execute(f"ALTER TABLE {table} DROP COLUMN {column}")
        updated = Database(str(self.path))
        self.queries = AnalyticsQuery(updated)
        self.imports = ExcelImportService(updated, self.queries)
        self.assertEqual(self.queries.list_projects()[0]["project"]["id"], pid)
        self.assertEqual(self.queries.get_dashboard()["kpi"]["total_actual_cost"], 10000)
        self.load_excel({"项目经营总表": [
            ["项目编号", "项目名称", "投标预算", "实际成本"], ["OLD-1", "原项目", 600000, 20000],
        ]}, "2026-05-31")
        self.assertEqual(self.queries.get_project_detail(pid)["metrics"]["bid_budget"], 600000)
        self.assertEqual([row["rule_version"] for row in self.queries.get_project_detail(pid)["snapshots"]],
                         ["2.5.0", "2.5.0"])
        Database(str(self.path))

    def test_labor_separate_replacement_and_four_crosschecks(self):
        project = ["项目编号", "L-1", "项目名称", "人工核查"]
        _, pid = self.load_excel({"附件6": [
            project, ["序号", "项目阶段", "计划开始", "计划完成", "计划人天"], [1, "实施", "2026-01-01", "2026-05-31", 100],
        ]})
        labor = {"附件9 自有及劳务外包分摊": [
            project, ["分摊年月", 2026, "年", 3, "月", "分摊工时", 880],
            ["序号", "姓名", "岗位", "人员类别", "月人工成本(万元)", "分摊比例%", "分摊工时"],
            [1, "张工", "开发", "自有人员", 20, "70%", 880],
        ]}
        draft, _ = self.load_excel(labor)
        self.assertEqual(draft["sheets"][0]["attachment_hint"], "识别为附件 9")
        self.assertEqual(draft["sheets"][0]["sheet_meta"]["allocation_month"], "2026-03")
        detail = self.queries.get_project_detail(pid)
        self.assertEqual(detail["metrics"]["actual_cost"], 0)
        self.assertIn("labor:missing_cost_ledger", {g["gap_key"] for g in detail["data_gaps"]})
        self.load_excel({"附件13 项目成本台账": [
            project + ["统计年月", "2026-04"],
            ["成本科目", "累计实际(元)"], ["1.1 自有员工成本", 100000], ["2.1 职能管理分摊成本", 10000],
        ], "附件12 项目工时台账": [
            project, ["序号", "人员姓名", "岗位", "填报日期", "具体工作内容", "填报工时(h)"],
            [1, "张工", "开发", "2026-03-31", "交付工作", 1040],
        ]})
        detail = self.queries.get_project_detail(pid)
        labor_eval = detail["metrics"]["labor_crosscheck"]
        self.assertEqual(detail["metrics"]["actual_cost"], 110000)
        self.assertEqual(labor_eval["used_person_days"], 130)
        self.assertEqual(labor_eval["staff_amounts"][0]["allocated_amount"], 140000)
        self.assertIn("labor:overhead_double_count", {g["gap_key"] for g in detail["data_gaps"]})
        alerts = {row["finding_key"]: row["alert_level"] for row in detail["findings"]}
        self.assertEqual(alerts["labor:allocation_mismatch"], "橙")
        self.assertEqual(alerts["labor:unconfirmed_dual_sign"], "黄")
        self.assertEqual(alerts["labor:person_day_overburn"], "橙")
        labor["附件9 自有及劳务外包分摊"][-1][5] = "50%"
        self.load_excel(labor, labor_dual_signed=True)
        detail = self.queries.get_project_detail(pid)
        self.assertEqual(len(detail["labor_allocations"]), 2)
        self.assertEqual(detail["metrics"]["labor_crosscheck"]["staff_amounts"][0]["allocated_amount"], 100000)
        self.assertEqual(detail["metrics"]["actual_cost"], 110000)
        self.assertFalse({"labor:allocation_mismatch", "labor:unconfirmed_dual_sign"} &
                         {f["finding_key"] for f in detail["findings"]})

    def test_progress_tasks_align_and_never_rewrite_approved_parent_plan(self):
        head = ["项目编号", "STAGE-1", "项目名称", "任务对齐"]
        milestones = [
            head, ["项目阶段", "计划开始", "计划完成", "计划人天"],
            ["设计阶段", "2026-01-01", "2026-01-31", 40], ["实施阶段", "2026-02-01", "2026-02-28", 80],
            ["终验阶段", "2026-03-01", "2026-03-31", 20],
        ]
        _, pid = self.load_excel({"附件6": milestones})
        tasks = [
            head, ["阶段", "任务名称", "责任人", "计划开始", "计划完成", "实际开始", "实际完成", "完成进度", "状态"],
            ["未知", "补充说明", "刘工", "2026-06-01", "2026-06-05", "", "", 0, "未开始"],
            ["实施", "实施长任务", "王工", "2026-02-11", "2026-02-28", "2026-02-11", "", 50, "进行中"],
            ["一、 设计阶段", "详细设计", "刘工", "2026-01-11", "2026-01-29", "2026-01-12", "2026-01-27", 100, "已完成"],
            ["人员交接", "终验演练", "王工", "2026-03-05", "2026-03-12", "2026-03-05", "2026-03-11", 100, "已完成"],
            ["阶段1：设计阶段", "概要设计", "张工", "2026-01-01", "2026-01-10", "2026-01-02", "2026-01-09", 100, "已完成"],
            ["实施阶段", "实施短任务", "张工", "2026-02-01", "2026-02-10", "2026-02-03", "2026-02-08", 100, "已完成"],
        ]
        changed = [r[:] for r in milestones]
        changed[2][2] = "2026-02-15"
        draft, _ = self.load_excel({"附件11 项目进度台账": tasks, "附件6": changed})
        self.assertTrue(draft["baseline_drift_warnings"])
        detail = self.queries.get_project_detail(pid)
        plan = detail["current_baseline"]
        self.assertEqual(len(plan["milestones"]), 3)
        design, implementation, final = plan["milestones"]
        self.assertEqual((design["planned_end"], design["planned_person_days"]), ("2026-01-31", 40))
        self.assertEqual((design["actual_start"], design["actual_end"], design["status"]), ("2026-01-02", "2026-01-27", "已完成"))
        self.assertEqual((implementation["progress_pct"], implementation["actual_end"]), (67.9, ""))
        self.assertEqual(final["tasks"][0]["alignment"], "时间窗口推荐")
        self.assertEqual(plan["source_meta"]["unaligned_tasks"][0]["task_name"], "补充说明")
        self.assertIn("progress:unaligned_tasks", {g["gap_key"] for g in detail["data_gaps"]})

        draft = self.imports.parse_grid({"附件11 项目进度台账": tasks}, filename="人工归属.xlsx")
        unresolved = next(task for task in draft["progress_task_previews"] if not task["suggested_milestone"])
        self.imports.confirm_import(draft["draft_token"], data_as_of="2026-04-30",
                                    task_assignments={unresolved["key"]: "终验阶段"})
        plan = self.queries.get_project_detail(pid)["current_baseline"]
        self.assertEqual(plan["milestones"][2]["planned_end"], "2026-03-31")
        self.assertIn("补充说明", {task["task_name"] for task in plan["milestones"][2]["tasks"]})
        self.assertFalse(plan["source_meta"]["unaligned_tasks"])

    def test_branch_margin_uses_only_reliable_eac_and_drilldown_totals(self):
        headers = ["项目编号", "项目名称", "分支机构", "合同金额", "目标成本", "目标毛利率", "实际成本", "ETC"]
        self.load_excel({"项目经营总表": [
            headers,
            ["B1", "一", "华东分公司", 100000, 70000, 20, 60000, 10000],
            ["B2", "二", "华东分公司", 300000, 230000, 20, 210000, 30000],
            ["B3", "三", "华东分公司", 1000000, 900000, 20, 10000, ""],
            ["B4", "四", "总部直属", 9000000, 4000000, 20, 1000, ""],
        ]})
        branch = next(row for row in self.queries.get_dashboard()["by_branch"] if row["branch"] == "华东分公司")
        self.assertEqual(branch["weighted_margin_rate_pct"], 22.5)
        self.assertEqual((branch["eac_cost"], branch["eac_missing_count"], branch["margin_coverage_count"]), (310000, 1, 2))
        self.assertEqual(branch["cost_overrun_amount"], 10000)
        self.assertEqual(branch["weighted_target_margin_rate_pct"], 20.0)
        filtered = self.queries.list_projects(branch="华东分公司")
        self.assertEqual(branch["count"], len(filtered))
        self.assertEqual(branch["actual_cost"], sum(row["metrics"]["actual_cost"] for row in filtered))
        self.assertIn(branch, AIToolRegistry(self.queries)._compact_dashboard()["by_branch"])

    def test_dated_receipt_priority_and_later_offset(self):
        _, pid = self.load_excel({"项目经营总表": [
            ["项目编号", "项目名称", "合同金额"], ["LOAN-1", "分包项目", 1000000],
        ]}, "2026-02-20")
        for kind, category, amount, day in (
            ("分包借款", "分包加急借款", 500000, "2026-01-10"),
            ("回款到账", "合同回款", 600000, "2026-02-15"),
        ):
            self.commands.add_ledger_entry(pid, {"entry_type": kind, "category": category, "amount": amount, "occurred_date": day})
        detail = self.queries.get_project_detail(pid)
        loan = detail["metrics"]["subcontract_loan"]
        self.assertTrue(loan["priority_offset_violated"])
        self.assertEqual(loan["alert_level"], "黄")
        self.assertEqual(loan["unoffset_receipt_after_loan"], 500000)
        self.assertIn("loan:unoffset_after_receipt", {f["finding_key"] for f in detail["findings"]})
        self.commands.add_ledger_entry(pid, {"entry_type": "借款冲抵", "category": "回款冲抵分包借款",
                                             "amount": 500000, "occurred_date": "2026-02-16"})
        self.assertFalse(self.queries.get_project_detail(pid)["metrics"]["subcontract_loan"]["priority_offset_violated"])
        undated = [
            CostAndCashLedger(None, pid, "分包借款", "分包加急借款", 500000, "2026-01-10"),
            CostAndCashLedger(None, pid, "回款到账", "合同回款", 600000, "2026-02-20",
                              amount_scope="cumulative", batch_as_of="2026-02-20"),
        ]
        self.assertFalse(evaluate_subcontract_loans(undated, date(2026, 2, 20))["priority_offset_violated"])
        _, without_dated_receipt = self.load_excel({"逐笔收支": [
            ["项目编号", "台账类型", "科目", "金额", "发生日期"],
            ["UNDATED-1", "分包借款", "分包加急借款", 500000, "2026-01-10"],
            ["UNDATED-1", "回款到账", "合同回款", 600000, ""],
        ]}, "2026-02-20", amount_scope="transaction")
        loan = self.queries.get_project_detail(without_dated_receipt)["metrics"]["subcontract_loan"]
        self.assertFalse(loan["priority_offset_violated"])

    def test_business_type_normalizes_and_can_be_corrected_at_confirmation(self):
        fields = ["项目编号", "项目名称", "业务类型", "合同金额"]
        draft, pid = self.load_excel({"项目经营总表": [
            fields, ["BT-1", "软件项目", "软件研发类项目", 1000000],
            ["BT-2", "未知分类项目", "未知神秘业务", 1000000],
        ]})
        self.assertEqual(self.queries.get_project_detail(pid)["project"]["business_type"], "软件技术类项目")
        self.assertEqual(self.queries.get_project_detail(pid)["project"]["target_margin_rate"], 25)
        self.assertTrue(any("未知神秘业务" in message and "无法识别" in message for message in draft["missing_warnings"]))
        check = next(project for project in draft["business_type_previews"] if project["unrecognized"])
        self.assertEqual(check["business_type"], "系统集成类项目")
        _, pid = self.load_excel({"项目经营总表": [fields, ["BT-2", "未知分类项目", "未知神秘业务", 1000000]]},
                                 business_type_overrides={check["key"]: "系统运维项目"})
        self.assertEqual(self.queries.get_project_detail(pid)["project"]["target_margin_rate"], 22)

    def test_custom_fields_are_advisory_and_review_fields_are_audited(self):
        self.commands.create_field_definition({"field_key": "review_note", "label": "阶段复核意见", "required_stage": "已立项执行"})
        project = self.commands.create_project({
            "name": "复核项目", "status": "已立项执行", "project_code": "R-01",
            "contract_amount": 600000, "baseline": {"cost_items": {"自有员工成本": 100000}, "planned_duration_days": 30},
        })
        pid = project["project"]["id"]
        self.commands.transition_status(pid, "验收中", "项目经理")
        registered = self.commands.add_change_or_risk(pid, {"title": "已批工期变更", "impact_days_delta": 2, "approval_basis": "批文-001"})
        self.assertEqual(registered["current_baseline"]["version"], 2)
        self.assertEqual(registered["changes_and_risks"][0]["approval_status"], "已批准")
        self.assertIn("批文-001", registered["changes_and_risks"][0]["description"])
        self.commands.transition_status(pid, "决算中", "项目经理")
        self.assertIn("missing_custom_fields", {g["gap_key"] for g in self.queries.get_project_detail(pid)["data_gaps"]})
        with self.assertRaises(RuleViolationError):
            self.commands.transition_status(pid, "已关闭", "项目经理")
        detail = self.commands.add_change_or_risk(pid, {"record_type": "风险预警", "title": "核查回款"})
        record = detail["changes_and_risks"][0]
        result = self.commands.handle_change_or_risk(record["id"], {"measure_status": "滞后", "control_result": "继续督办"})
        updated = result["changes_and_risks"][0]
        self.assertEqual((updated["measure_status"], updated["control_result"]), ("滞后", "继续督办"))
        audit = next(row for row in result["audits"] if row["action"] == "UPDATE_CHANGE_OR_RISK")
        self.assertEqual(audit["before_state"]["measure_status"], "推进中")
        self.assertEqual(audit["after_state"]["control_result"], "继续督办")


if __name__ == "__main__":
    unittest.main()
