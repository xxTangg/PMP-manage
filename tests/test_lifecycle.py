from __future__ import annotations

import base64
import csv
import io
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path
from unittest.mock import patch

from pmp.application.analytics_query import AnalyticsQuery
from pmp.application.excel_import import ExcelImportService
from pmp.application.project_cmd import ProjectCommands
from pmp.domain.models import CostAndCashLedger
from pmp.domain.rules import RuleViolationError, evaluate_schedule_alert
from pmp.infra.database import Database
from pmp.infra.repos import LedgerRepo
from pmp.infra.seed import seed_demo_data
from pmp.infra.xlsx_reader import write_xlsx_bytes


def check(lifecycle, key):
    return next(item for stage in lifecycle["stages"] for item in stage["checks"] if item["key"] == key)


class LifecycleTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.db = Database(str(self.root / "test.db"))
        self.queries = AnalyticsQuery(self.db)
        self.commands = ProjectCommands(self.db, self.queries)
        self.imports = ExcelImportService(self.db, self.queries)

    def new_project(self, **overrides):
        project = {"project_code": "QA-01", "name": "生命周期验收项目", "status": "已立项执行",
                   "business_type": "软件技术类项目", "project_manager": "测试经理",
                   "formal_initiation_date": "2026-01-01", "contract_amount": 100000,
                   "baseline": {"cost_items": {"自有员工成本": 50000}, "planned_duration_days": 120}}
        project.update(overrides)
        return self.commands.create_project(project)["project"]["id"]

    def lifecycle(self, pid, cutoff=None):
        return self.queries.get_project_lifecycle(pid, cutoff)["lifecycle"]

    def ledger(self, pid, kind, when, amount, date_is_actual=True):
        with self.db.transaction() as conn:
            LedgerRepo.create(conn, CostAndCashLedger(
                id=None, project_id=pid, entry_type=kind, category="自有员工成本" if kind == "实际成本" else "分包加急借款",
                amount=amount, occurred_date=when, date_is_actual=date_is_actual,
            ), "测试经理")

    def test_dashboard_list_detail_consistency_and_local_exception(self):
        pid = self.new_project(
            status="验收中",
            baseline={"milestones": [{"name": "客户终验", "planned_end": "2026-05-04", "is_final_acceptance": True}]},
        )
        self.ledger(pid, "实际成本", "2026-01-02", 3000)
        reference = date(2026, 6, 13)
        current = self.lifecycle(pid, reference)
        self.assertEqual(len(current["stages"]), 12)
        self.assertEqual(current["current_stage"]["order"], 9)
        self.assertEqual(len(current["stages"][6]["tracks"]), 4)
        self.assertEqual(check(current, "payment_plan")["color"], "yellow")
        self.assertTrue(check(current, "dual_sign")["missing"])
        self.assertEqual(check(current, "classification")["status"], "不适用")
        self.assertEqual(check(current, "contract")["color"], "yellow")
        self.assertEqual(check(current, "final_acceptance")["color"], "yellow")

        self.commands.upsert_contract(pid, {"contract_no": "HT-QA", "signed_date": "2026-01-10"})
        before_contract = self.lifecycle(pid, date(2026, 1, 9))
        self.assertEqual(check(before_contract, "contract")["color"], "yellow")
        detail = self.queries.get_project_detail(pid, reference)
        row = self.queries.list_projects(as_of=reference)[0]
        dash = self.queries.get_dashboard(reference)
        self.assertEqual(detail["process_lifecycle"], row["process_lifecycle"])
        self.assertEqual(dash["focus_projects"][0]["metrics"]["overall_alert_level"], detail["metrics"]["overall_alert_level"])
        self.assertEqual(dash["kpi"]["red_count"], 1)
        self.assertEqual(dash["lifecycle_distribution"][2]["inversion_count"], 1)
        self.assertEqual(check(detail["process_lifecycle"], "contract")["color"], "red")

        exception = {"stage_key": "contract_basis", "check_key": "contract", "verification_status": "特批豁免"}
        with self.assertRaises(RuleViolationError):
            self.commands.verify_evidence(pid, exception)
        prior_dual_sign = check(self.lifecycle(pid), "dual_sign")
        new = self.commands.verify_evidence(pid, {**exception, "oa_ref": "OA-QA-12", "note": "专项批准先行驻场"})
        waived = check(new["process_lifecycle"], "contract")
        self.assertEqual(waived["status"], "已报备")
        self.assertIn("2026-01-02", waived["fact"])
        self.assertEqual(waived["exception"]["oa_ref"], "OA-QA-12")
        self.assertEqual(check(new["process_lifecycle"], "dual_sign"), prior_dual_sign)
        self.assertTrue(any(item["action"] == "VERIFY_EVIDENCE" for item in new["audits"]))
        self.assertEqual(check(self.lifecycle(pid, reference), "contract")["color"], "red")

    def test_deadline_boundaries_and_backdated_actuals(self):
        pid = self.new_project()
        self.ledger(pid, "分包借款", "2026-01-01", 10000)
        for key, deadline in (("timesheet", date(2026, 2, 3)), ("dual_sign", date(2026, 2, 12)),
                              ("loan", date(2026, 1, 1) + timedelta(days=90))):
            with self.subTest(key=key):
                self.assertNotIn(check(self.lifecycle(pid, deadline), key)["color"], ("red", "orange"))
                self.assertIn(check(self.lifecycle(pid, deadline + timedelta(days=1)), key)["color"], ("red", "orange"))
        self.commands.update_settlement(pid, {
            "final_acceptance_status": "已通过", "final_acceptance_date": "2026-01-05",
            "settlement_status": "已完成", "settlement_completed_date": "2026-01-31",
        })
        for key, deadline in (("acceptance_archive", date(2026, 1, 19)), ("full_archive", date(2026, 2, 28))):
            with self.subTest(key=key):
                self.assertEqual(check(self.lifecycle(pid, deadline), key)["color"], "gray")
                self.assertEqual(check(self.lifecycle(pid, deadline + timedelta(days=1)), key)["color"], "orange")
        self.commands.add_ledger_entry(pid, {"entry_type": "实际成本", "category": "自有员工成本",
                                            "amount": 10, "occurred_date": "2026-01-31"})
        self.ledger(pid, "实际成本", "2026-02-01", 20, date_is_actual=False)
        self.assertEqual(check(self.lifecycle(pid, date(2026, 2, 2)), "settlement_seal")["color"], "green")
        self.ledger(pid, "实际成本", "2026-02-05", 30)
        self.assertEqual(check(self.lifecycle(pid, date(2026, 2, 4)), "settlement_seal")["color"], "green")
        later = self.lifecycle(pid, date(2026, 2, 5))
        self.assertEqual(check(later, "settlement_seal")["color"], "red")
        self.assertEqual(next(i for i in later["inversions"] if i["check_key"] == "settlement_seal")["impact_amount"], 30)

    def test_completed_milestone_without_end_date_does_not_accrue_delay(self):
        cutoff = date(2026, 6, 1)
        for final in (False, True):
            with self.subTest(final=final):
                result = evaluate_schedule_alert(160, 160, [{
                    "planned_start": (cutoff - timedelta(days=110)).isoformat(),
                    "planned_end": (cutoff - timedelta(days=100)).isoformat(),
                    "planned_days": 10, "is_final_acceptance": final, "status": "已完成", "actual_end": "",
                }], as_of=cutoff)
                milestone = result["milestones"][0]
                self.assertEqual(result["alert_level"], "蓝")
                self.assertEqual(milestone["delay_days"], 0)
                self.assertEqual(milestone["delay_calendar_months"], 0)
                self.assertIsNone(milestone["delay_ratio_pct"])
                self.assertFalse(milestone["is_delayed"])

    def test_project_profile_approvals_pass_lifecycle_checks(self):
        pid = self.new_project(is_confidential=True, confidential_approved=True, low_margin_approved=True,
                               contract_amount=100000, bid_budget=98000)
        lifecycle = self.lifecycle(pid)
        self.assertEqual(check(lifecycle, "low_margin")["color"], "green")
        self.assertEqual(check(lifecycle, "classification")["color"], "green")

    def test_builtin_timesheet_uses_reporting_date_and_keeps_dual_sign_separate(self):
        pid = self.new_project()
        cutoff = date(2026, 2, 13)
        with patch("pmp.infra.repos.timesheet_repo.now_iso", return_value="2026-02-02 09:00:00"):
            row, *_ = self.commands.create_timesheets_batch([
                {"project_id": pid, "work_date": "2026-01-31", "hours": 8},
                {"project_id": pid, "work_date": "2026-02-01", "hours": 8},
            ], "测试经理")
        lifecycle = self.lifecycle(pid, cutoff)
        self.assertEqual(check(lifecycle, "timesheet")["color"], "green")
        self.assertEqual(check(lifecycle, "dual_sign")["color"], "orange")

        with patch("pmp.infra.repos.timesheet_repo.now_iso", return_value="2026-02-10 09:00:00"):
            self.commands.review_timesheets([row["id"]], "已审核", "测试经理")
        for as_of, reported in ((date(2026, 2, 8), "2026-02-08"), (cutoff, "2026-02-10")):
            with self.subTest(as_of=as_of):
                timesheet = check(self.lifecycle(pid, as_of), "timesheet")
                self.assertEqual(timesheet["color"], "orange")
                self.assertIn(f"实际报送日 {reported}", timesheet["fact"])

    def test_contract_and_initiation_complete_without_dates_but_enforce_sequence_with_dates(self):
        for index, basis in enumerate((
            {"contract_no": "HT-QA", "initiation_basis": "待定"},
            {"initiation_basis": "中标通知书"},
            {"initiation_basis": "委托函"},
            {"initiation_basis": "待定"},
        )):
            with self.subTest(basis=basis):
                pid = self.new_project(project_code=f"QA-{index}", formal_initiation_date="", **basis)
                if index == 3:
                    self.commands.upsert_contract(pid, {"contract_no": "HT-QA-UNDATED"})
                self.ledger(pid, "实际成本", "2026-01-02", 1000)
                cutoff = date.today()
                lifecycle = self.lifecycle(pid, cutoff)
                for key, hint in (("contract", "补充签订日"), ("initiation", "补充正式立项日期")):
                    self.assertEqual(check(lifecycle, key)["color"], "green")
                    self.assertIn(hint, check(lifecycle, key)["fact"])
                self.commands.update_project_profile(pid, {
                    "contract_signed_date": "2026-01-05", "formal_initiation_date": "2026-01-06",
                })
                lifecycle = self.lifecycle(pid, cutoff)
                for key in ("contract", "initiation"):
                    self.assertEqual(check(lifecycle, key)["color"], "red")
                    self.assertIn("2026-01-02", check(lifecycle, key)["fact"])

    def test_screenshot_registration_and_separate_verification(self):
        pid = self.new_project(status="验收中")
        sample = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jGZcAAAAASUVORK5CYII=")
        scope = {"stage_key": "final_acceptance", "check_key": "final_acceptance"}
        result = self.commands.verify_evidence(pid, {**scope, "attachment_name": "验收截图.png",
                                                     "attachment_base64": base64.b64encode(sample).decode()})
        evidence = result["evidences"][0]
        self.assertEqual(evidence["verification_status"], "缺少证据待核实")
        self.assertEqual(evidence["verified_at"], "")
        path, name, media = self.commands.get_evidence_file(pid, evidence["id"])
        self.assertEqual((path.read_bytes(), name, media), (sample, "验收截图.png", "image/png"))
        with self.assertRaises(KeyError):
            self.commands.get_evidence_file(pid + 1, evidence["id"])
        self.commands.verify_evidence(pid, {**scope, "id": evidence["id"], "verification_status": "已确认完成"})
        self.assertEqual(check(self.lifecycle(pid), "final_acceptance")["color"], "green")

    def test_verify_and_waive_with_original_in_one_submission(self):
        pid = self.new_project(status="验收中", contract_no="HT-QA", contract_signed_date="2026-01-05")
        self.ledger(pid, "实际成本", "2026-01-02", 1000)
        self.assertEqual(check(self.lifecycle(pid), "contract")["color"], "red")
        sample = b"%PDF-1.4\n"
        for scope, status, extra, expected in (
            ("final_acceptance", "已确认完成", {}, "已确认完成"),
            ("contract_basis", "特批豁免", {"oa_ref": "OA-QA-13", "note": "专项批准先行投入"}, "已报备"),
        ):
            key = "contract" if scope == "contract_basis" else scope
            with self.subTest(status=status):
                result = self.commands.verify_evidence(pid, {
                    "stage_key": scope, "check_key": key, "verification_status": status,
                    "attachment_name": "签章凭据.pdf", "attachment_base64": base64.b64encode(sample).decode(), **extra,
                })
                item = check(result["process_lifecycle"], key)
                self.assertEqual(item["status"], expected)
                evidence = item["evidences"][-1]
                self.assertEqual(evidence["verification_status"], status)
                self.assertTrue(evidence["verified_at"])
                path, name, media = self.commands.get_evidence_file(pid, evidence["id"])
                self.assertEqual((path.read_bytes(), name, media), (sample, "签章凭据.pdf", "application/pdf"))

    def test_fresh_demo_health_and_representative_issues(self):
        self.assertEqual(seed_demo_data(self.db), 12)
        dash = self.queries.get_dashboard()
        rows = {row["project"]["project_code"]: row for row in dash["focus_projects"]}
        for code in ("XM-2025-009", "XM-2026-019"):
            self.assertEqual(rows[code]["metrics"]["overall_alert_level"], "蓝", code)
            self.assertEqual(rows[code]["lifecycle_attention"]["prerequisite_missing_count"], 0, code)
        # XM-2026-003 存在大额 ETC 低估（防刷信用卡），缺陷 I 修复后应自动升灯并产出 cost:etc_understatement
        self.assertIn(rows["XM-2026-003"]["metrics"]["overall_alert_level"], ("橙", "红"))
        self.assertIn("cost:etc_understatement", {f["finding_key"] for f in rows["XM-2026-003"]["findings"]})
        self.assertIn(rows["XM-2026-021"]["metrics"]["overall_alert_level"], ("黄", "橙"))
        for code, key, color in (
            ("XM-2026-002", "contract", "red"),
            ("XM-2026-004", "payment_precondition", "yellow"),
            ("XM-2025-042", "dual_sign", "orange"),
            ("XM-2026-001", "loan", "orange"),
        ):
            lifecycle = self.lifecycle(rows[code]["project"]["id"])
            self.assertEqual(check(lifecycle, key)["color"], color, code)
        for color, label in (("red", "红"), ("orange", "橙")):
            self.assertEqual(dash["kpi"][f"{color}_count"],
                             sum(row["metrics"]["overall_alert_level"] == label for row in rows.values()))
        self.assertEqual(sum(stage["current_count"] for stage in dash["lifecycle_distribution"]), 12)
        self.assertEqual(sum(stage["missing_count"] for stage in dash["lifecycle_distribution"]),
                         sum(row["lifecycle_attention"]["prerequisite_missing_count"] for row in rows.values()))

    def test_same_contracts_costs_payment_and_labor_through_three_inputs(self):
        sheets = {
            "项目经营总表": [["项目编号", "项目名称", "业务类型", "项目状态", "正式立项日期", "合同金额", "统计日期"],
                         ["LAB-1", "表格直入项目", "软件技术类项目", "验收中", "2026-07-01", 10000, "2026-08-13"]],
            "合同与补充协议": [["项目编号", "项目名称", "合同编号", "合同类型", "合同金额", "签订日期"],
                          ["LAB-1", "表格直入项目", "C-1", "主合同", 10000, "2026-07-01"],
                          ["LAB-1", "表格直入项目", "C-2", "补充协议", 2000, "2026-07-02"]],
            "收支流水": [["项目编号", "台账类型", "费用科目", "金额", "发生日期", "入账状态", "合同编号"],
                     ["LAB-1", "实际成本", "自有员工成本", 300, "2026-07-03", "已入账", "C-1"],
                     ["LAB-1", "实际成本", "外协服务费", 200, "2026-07-03", "已发生未入账", "C-1"]],
            "里程碑": [["项目编号", "里程碑名称", "计划完成日期", "是否终验"],
                      ["LAB-1", "客户终验", "2026-08-01", "是"]],
            "回款计划": [["项目编号", "回款节点", "计划回款日期", "计划回款金额", "付款条件", "前置里程碑"],
                     ["LAB-1", "终验款", "2026-08-10", 5000, "签章后付款", "客户终验"]],
            "附件9": [["项目编号", "姓名", "分摊年月", "投入工时", "分摊金额", "双签状态", "报送日期"],
                     ["LAB-1", "甲", "2026-07", 8, 300, "已双签", "2026-08-12"]],
        }
        for mode in ("excel", "csv", "grid"):
            with self.subTest(mode=mode):
                db = Database(str(self.root / (mode + ".db")))
                query = AnalyticsQuery(db)
                service = ExcelImportService(db, query, upload_dir=str(self.root / mode))
                if mode == "excel":
                    drafts = [(None, write_xlsx_bytes(sheets))]
                elif mode == "csv":
                    drafts = []
                    for name, rows in sheets.items():
                        output = io.StringIO(newline="")
                        csv.writer(output).writerows(rows)
                        drafts.append((name + ".csv", output.getvalue().encode("utf-8-sig")))
                else:
                    drafts = [(None, None)]
                for filename, raw in drafts:
                    existing = len(query.list_projects())
                    if mode == "grid":
                        draft = service.parse_grid(sheets)
                    else:
                        draft = service.parse_workbook(filename or "经营台账.xlsx", raw)
                    self.assertTrue(draft["lifecycle_previews"])
                    self.assertEqual(len(query.list_projects()), existing)
                    result = service.confirm_import(draft["draft_token"], data_as_of="2026-08-13", amount_scope="transaction")
                    self.assertEqual(len(result["projects"][0]["lifecycle"]["stages"]), 12)
                row = query.list_projects()[0]
                lifecycle = row["process_lifecycle"]
                self.assertEqual({c["contract_type"] for c in row["contracts"]}, {"主合同", "补充协议"})
                bridge = row["metrics"]["dual_profit_view"]
                self.assertEqual(bridge["cost_states"]["financial_booked_cost"], 300)
                self.assertEqual(bridge["cost_states"]["incurred_unbooked_cost"], 200)
                self.assertEqual(check(lifecycle, "dual_sign")["color"], "green")
                self.assertTrue(any(edge["rel_type"] == "precondition_for_payment" for edge in lifecycle["graph"]["edges"]))
                self.assertEqual(row["metrics"]["receivable"]["items"][0]["payment_condition"], "签章后付款")
                self.assertEqual(row["metrics"]["actual_cost"], 500)
                self.assertEqual(row["metrics"]["receivable"]["items"][0]["precondition_status"], "缺少证据待核实")

    def test_duplicate_milestones_and_confirmed_payment_block(self):
        pid = self.new_project(
            status="验收中",
            baseline={"milestones": [{"name": "终验", "planned_end": "2026-06-05", "is_final_acceptance": True}],
                      "payment_plan": [{"name": "尾款", "planned_date": "2026-06-20", "amount": 5000,
                                        "precondition_milestone": "终验", "payment_condition": "签章"}]},
        )
        updated = self.commands.verify_evidence(pid, {
            "stage_key": "final_acceptance", "check_key": "final_acceptance",
            "related_milestone": "终验", "verification_status": "确认未完成", "note": "客户确认尚未验收",
        })
        self.assertEqual(check(updated["process_lifecycle"], "payment_precondition")["color"], "orange")
        self.assertEqual(self.queries.list_projects()[0]["findings"], updated["findings"])
        draft = self.imports.parse_grid({
            "里程碑明细": [["项目编号", "里程碑名称", "计划完成日期", "是否终验"],
                       ["QA-01", "终验", "2026-06-05", "是"], ["QA-01", "终验", "2026-06-10", "是"]],
        })
        self.assertTrue(any("多个同名里程碑" in warning for warning in draft["missing_warnings"]))

    def test_impact_flow_distinguishes_contract_conditions_from_inferred_links(self):
        pid = self.new_project(
            status="验收中", contract_no="HT-QA", contract_signed_date="2025-12-29",
            baseline={
                "cost_items": {"自有员工成本": 50000}, "etc_cost": 10000,
                "milestones": [
                    {"name": "接口联调", "planned_end": "2026-03-10", "status": "已滞后"},
                    {"name": "客户终验", "planned_end": "2026-06-05", "is_final_acceptance": True},
                ],
                "payment_plan": [
                    {"name": "联调款", "planned_date": "2026-06-01", "amount": 5000,
                     "precondition_milestone": "接口联调", "payment_condition": "通过联调验收"},
                    {"name": "终验款(30%)", "planned_date": "2026-10-01", "amount": 30000},
                ],
            },
        )
        self.ledger(pid, "实际成本", "2026-01-03", 80000)
        cutoff = date(2026, 6, 20)
        graph = self.queries.get_project_impact_graph(pid, cutoff)["graph"]
        nodes = {node["id"]: node for node in graph["nodes"]}
        edges = {(edge["source"], edge["target"]): edge for edge in graph["edges"]}
        self.assertEqual({node["column"] for node in nodes.values()}, {1, 2, 3, 4})
        self.assertTrue(all(not node_id.startswith(("stage:", "track:", "project:")) for node_id in nodes))
        for (source, target), link in edges.items():
            self.assertLess(nodes[source]["column"], nodes[target]["column"])
            self.assertRegex(link["label"], r"^[\u4e00-\u9fff]+$")
        explicit = edges[("milestone:接口联调", "payment:联调款")]
        inferred = edges[("milestone:客户终验", "payment:终验款(30%)")]
        self.assertEqual((explicit["label"], explicit["link_kind"], explicit["active"]),
                         ("前置验收条件", "hard_dependency", False))
        self.assertEqual((inferred["label"], inferred["link_kind"], inferred["active"]),
                         ("待核实关联", "observed_association", False))
        self.assertEqual(nodes["impact:payment:联调款"]["amount"], 5000)
        self.assertEqual(nodes["impact:margin"]["amount"], 15000)
        self.assertEqual(graph["summary"]["blocked_chain_count"], 0)
        self.assertEqual(graph["summary"]["affected_receivable"], 5000)
        self.assertEqual(graph["summary"]["cost_variance"], 40000)

        self.commands.verify_evidence(pid, {
            "stage_key": "execution_and_monitoring", "check_key": "quality",
            "related_milestone": "接口联调", "verification_status": "确认未完成", "note": "联调验收未通过",
        })
        updated = self.queries.get_project_impact_graph(pid)["graph"]
        self.assertEqual(updated["summary"]["blocked_chain_count"], 1)
        affected = [node for node in updated["nodes"] if node["id"].startswith("impact:payment:")]
        self.assertEqual(updated["summary"]["affected_receivable"], sum(node["amount"] for node in affected))
        self.assertTrue(next(edge for edge in updated["edges"] if edge["target"] == "payment:联调款")["active"])

    def test_impact_flow_leaves_ambiguous_payment_bindings_unconfirmed(self):
        pid = self.new_project(baseline={
            "milestones": [
                {"name": "客户终验", "planned_end": "2026-05-01", "is_final_acceptance": True},
                {"name": "客户终验", "planned_end": "2026-05-02", "is_final_acceptance": True},
            ],
            "payment_plan": [
                {"name": "终验款", "planned_date": "2026-05-20", "amount": 10000},
                {"name": "终验款", "planned_date": "2026-05-21", "amount": 30000, "precondition_milestone": "客户终验"},
            ],
        })
        graph = self.queries.get_project_impact_graph(pid, date(2026, 6, 20))["graph"]
        nodes = graph["nodes"]
        self.assertEqual(len({node["id"] for node in nodes}), len(nodes))
        self.assertFalse(any(edge["source"].startswith("milestone:") for edge in graph["edges"]))
        self.assertEqual(graph["summary"]["blocked_chain_count"], 0)
        self.assertEqual(graph["summary"]["affected_receivable"], 40000)

    def test_portfolio_correlations_detects_four_systemic_dimensions(self):
        # 构造两个同客户、同项目经理、共性超支科目与共性流程缺项的项目，验证四维全公司关联发现
        p1 = self.new_project(
            project_code="SYS-01",
            name="华东电网一期",
            customer_name="华东电网有限公司",
            project_manager="王统筹",
            status="验收中",
            contract_amount=5_000_000,
            baseline={
                "cost_items": {"自有员工成本": 1_000_000, "外协服务费": 500_000},
                "milestones": [{"name": "客户终验", "planned_end": "2026-03-01", "is_final_acceptance": True}],
                "payment_plan": [{"name": "终验款", "planned_date": "2026-03-15", "amount": 1_000_000}],
            },
        )
        p2 = self.new_project(
            project_code="SYS-02",
            name="华东电网二期",
            customer_name="华东电网有限公司",
            project_manager="王统筹",
            status="已立项执行",
            contract_amount=6_000_000,
            baseline={
                "cost_items": {"自有员工成本": 1_200_000},
                "milestones": [{"name": "上线试运行", "planned_end": "2026-06-01"}],
                "payment_plan": [{"name": "首付款", "planned_date": "2026-02-01", "amount": 500_000}],
            },
        )
        self.ledger(p1, "实际成本", "2026-02-10", 1_400_000)
        self.ledger(p2, "实际成本", "2026-02-15", 1_500_000)

        portfolio = self.queries.get_portfolio_correlations(date(2026, 6, 20))
        summary = portfolio["summary"]
        self.assertEqual(summary["shared_customer_count"], 1)
        self.assertEqual(summary["shared_manager_count"], 1)
        self.assertGreaterEqual(summary["systemic_cost_category_count"], 1)
        self.assertGreaterEqual(summary["systemic_gap_count"], 1)
        self.assertTrue(summary["headline"])

        cust = portfolio["shared_customer_risks"][0]
        self.assertEqual(cust["customer_name"], "华东电网有限公司")
        self.assertGreaterEqual(cust["total_overdue_amount"], 1_000_000)

        pm = portfolio["shared_manager_overload"][0]
        self.assertEqual(pm["project_manager"], "王统筹")
        self.assertEqual(pm["project_count"], 2)
        self.assertGreaterEqual(pm["high_risk_count"], 2)

        cost_item = portfolio["systemic_cost_overruns"][0]
        self.assertEqual(cost_item["category"], "自有员工成本")
        self.assertEqual(cost_item["project_count"], 2)
        self.assertEqual(cost_item["total_variance"], 700_000)
        self.assertEqual(portfolio["charts"]["cost_overrun_by_category"][0]["category"], "自有员工成本")
        self.assertTrue(portfolio["charts"]["lifecycle_gap_cooccurrence"])

    def test_single_project_five_chain_correlations_and_certainty(self):
        # 同时构造 5 条联动链：终验前置阻塞回款 + 变更成本进度超支 + 逾期分包借款 + 未入账/流程倒挂 + 同类历史项目镜鉴
        seed_demo_data(self.db)
        pid = self.new_project(
            project_code="CH-05",
            name="五链联动验证项目",
            customer_name="测试电网客户",
            project_manager="联动测试经理",
            business_type="定制软件项目",
            status="验收中",
            contract_no="HT-CH-05",
            contract_signed_date="2026-01-15",
            formal_initiation_date="2026-01-15",
            contract_amount=2_000_000,
            baseline={
                "cost_items": {"自有员工成本": 800_000},
                "etc_cost": 400_000,
                "milestones": [{"name": "客户终验", "planned_end": "2026-04-01", "is_final_acceptance": True}],
                "payment_plan": [
                    {"name": "终验款", "planned_date": "2026-04-15", "amount": 600_000,
                     "precondition_milestone": "客户终验", "payment_condition": "签署客户终验单"}
                ],
            },
        )
        # 1) 合同签订前发生投入触发流程倒挂，同时计入已发生未入账成本
        with self.db.transaction() as conn:
            LedgerRepo.create(conn, CostAndCashLedger(
                id=None, project_id=pid, entry_type="实际成本", category="自有员工成本",
                amount=1_100_000, occurred_date="2026-01-05", accounting_status="已发生未入账",
            ), "测试经理")
        self.ledger(pid, "分包借款", "2026-01-20", 300_000)
        self.commands.add_change_or_risk(pid, {
            "record_type": "变更申请", "title": "接口范围扩增", "impact_budget_delta": 100_000, "impact_days_delta": 15,
        })
        self.commands.verify_evidence(pid, {
            "stage_key": "final_acceptance", "check_key": "final_acceptance",
            "related_milestone": "客户终验", "verification_status": "确认未完成", "note": "现场联调未过",
        })

        bundle = self.queries.get_project_impact_graph(pid)
        corrs = {item["id"]: item for item in bundle["observed_correlations"]}
        self.assertEqual(corrs["chain:schedule_acceptance_receivable"]["certainty"], "已确认阻塞")
        self.assertEqual(corrs["chain:schedule_change_cost"]["certainty"], "待核实关联")
        self.assertEqual(corrs["chain:receivable_loan_cashflow"]["certainty"], "待核实关联")
        self.assertEqual(corrs["chain:process_profit_distortion"]["certainty"], "已确认阻塞")
        self.assertIn("chain:historical_analogue", corrs)
        self.assertEqual(corrs["chain:historical_analogue"]["certainty"], "历史参考")
        self.assertTrue(corrs["chain:historical_analogue"]["related_projects"])
        self.assertGreaterEqual(bundle["graph"]["summary"]["blocked_chain_count"], 1)
