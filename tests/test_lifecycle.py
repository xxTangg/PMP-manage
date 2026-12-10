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
from pmp.domain.causal_view import _ProjectFacts, build_scoped_causal_graph
from pmp.domain.ontology import load_ontology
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
        pid = self.new_project()
        self.ledger(pid, "实际成本", "2026-01-02", 3000)
        self.commands.upsert_contract(pid, {"contract_no": "HT-QA", "signed_date": "2026-01-10"})
        reference = date(2026, 6, 13)
        lifecycle = self.lifecycle(pid, reference)
        self.assertEqual(len(lifecycle["stages"]), len(load_ontology().steps))
        self.assertEqual(len(lifecycle["processes"]), len(load_ontology().processes))
        self.assertEqual(len(lifecycle["handoffs"]), len(load_ontology().handoffs))
        detail = self.queries.get_project_detail(pid, reference)
        self.assertEqual(detail["process_lifecycle"], self.queries.list_projects(as_of=reference)[0]["process_lifecycle"])
        self.assertEqual(self.queries.get_dashboard(reference)["kpi"]["red_count"], 1)
        self.assertIn("process:work_before_contract", {i["inversion_key"] for i in lifecycle["inversions"]})
        self.assertNotIn("process:work_before_contract", {
            i["inversion_key"] for i in self.lifecycle(pid, date(2026, 1, 9))["inversions"]
        })

        exception = {"stage_key": "PM.01.03", "check_key": "contract", "verification_status": "特批豁免"}
        with self.assertRaises(RuleViolationError):
            self.commands.verify_evidence(pid, exception)
        updated = self.commands.verify_evidence(pid, {**exception, "oa_ref": "OA-QA-12", "note": "已专项批准"})
        self.assertEqual(check(updated["process_lifecycle"], "contract")["status"], "已报备")
        self.assertEqual(check(updated["process_lifecycle"], "contract")["exception"]["oa_ref"], "OA-QA-12")

    def test_deadline_boundaries_and_backdated_actuals(self):
        pid = self.new_project()
        self.commands.update_settlement(pid, {
            "final_acceptance_status": "已通过", "final_acceptance_date": "2026-01-05",
            "settlement_status": "已完成", "settlement_completed_date": "2026-01-31",
        })
        for key, deadline in (("PM.08.04", date(2026, 1, 19)), ("PM.09.05", date(2026, 2, 28))):
            with self.subTest(key=key):
                self.assertFalse(any(a["stage_key"] == key for a in self.lifecycle(pid, deadline)["sla_alerts"]))
                self.assertTrue(any(a["stage_key"] == key for a in
                                    self.lifecycle(pid, deadline + timedelta(days=1))["sla_alerts"]))
        self.commands.add_ledger_entry(pid, {"entry_type": "实际成本", "category": "自有员工成本",
                                            "amount": 10, "occurred_date": "2026-01-31"})
        self.ledger(pid, "实际成本", "2026-02-01", 20, date_is_actual=False)
        self.ledger(pid, "实际成本", "2026-02-05", 30)
        self.assertNotIn("process:post_settlement_spend", {
            a["inversion_key"] for a in self.lifecycle(pid, date(2026, 2, 4))["inversions"]})
        self.assertIn("process:post_settlement_spend", {
            a["inversion_key"] for a in self.lifecycle(pid, date(2026, 2, 5))["inversions"]})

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

    def test_project_profile_approvals_retain_project_facts(self):
        pid = self.new_project(is_confidential=True, confidential_approved=True, low_margin_approved=True,
                               contract_amount=100000, bid_budget=98000)
        detail = self.queries.get_project_detail(pid)
        self.assertTrue(detail["project"]["confidential_approved"])
        self.assertTrue(detail["project"]["low_margin_approved"])
        stages = {x["key"]: x for x in detail["process_lifecycle"]["stages"]}
        self.assertIn("classification", {c["key"] for c in stages["PM.01.06"]["checks"]})
        self.assertIn("low_margin", {c["key"] for c in stages["PM.01.02"]["checks"]})

    def test_approved_timesheet_does_not_prove_dual_sign(self):
        pid = self.new_project()
        with patch("pmp.infra.repos.timesheet_repo.now_iso", return_value="2026-02-02 09:00:00"):
            row, *_ = self.commands.create_timesheets_batch([
                {"project_id": pid, "work_date": "2026-01-31", "hours": 8},
            ], "测试经理")
            self.commands.review_timesheets([row["id"]], "已审核", "测试经理")
        lifecycle = self.lifecycle(pid, date(2026, 2, 13))
        stages = {s["key"]: s for s in lifecycle["stages"]}
        self.assertTrue(stages["PM.05.02"]["output_ids"])
        self.assertNotEqual(stages["PM.05.05"]["state"], "completed")
        self.assertFalse(stages["PM.05.05"]["output_ids"])

    def test_period_slas_keep_four_months_without_repeating_paths(self):
        pid = self.new_project()
        self.ledger(pid, "实际成本", "2026-01-05", 80000)
        cutoff = date(2026, 5, 13)
        detail = self.queries.get_project_detail(pid, cutoff)
        lifecycle = detail["process_lifecycle"]
        paths = detail["attribution"]["flow_paths"]
        for code in ("PM.05.02", "PM.05.05"):
            alerts = [item for item in lifecycle["sla_alerts"] if item["stage_key"] == code]
            self.assertEqual(len(alerts), 1)
            self.assertEqual(alerts[0]["sla_key"], f"sla:{code}/periods")
            self.assertEqual([period["month"] for period in alerts[0]["periods"]],
                             ["2026-01", "2026-02", "2026-03", "2026-04"])
            self.assertTrue(all(not period["submitted"] for period in alerts[0]["periods"]))
            self.assertEqual(check(lifecycle, f"{code}/periods")["periods"], alerts[0]["periods"])
            self.assertEqual(sum(p["finding_key"].startswith(f"sla:{code}/") for p in paths), 1)
        self.assertTrue(any(not p["finding_key"].startswith("sla:") for p in paths))
        self.assertEqual([p["finding_key"].startswith("sla:") for p in paths],
                         sorted(p["finding_key"].startswith("sla:") for p in paths))
        packet = self.queries.build_project_fact_packet(pid, cutoff)["fact_packet"]
        self.assertEqual([p["finding_key"] for p in packet["ontology_flow_paths"]],
                         [p["finding_key"] for p in paths[:10]])
        self.assertTrue(all(len(p["upstream"]) <= 3 and len(p["downstream"]) <= 3 and len(p["evidence"]) <= 4
                            for p in packet["ontology_flow_paths"]))

    def test_executable_cost_rule_keeps_one_prefix_and_exact_local_evidence(self):
        pid = self.new_project(baseline={
            "cost_items": {"自有员工成本": 50000}, "planned_duration_days": 120,
            "cost_plan_periods": {"2026-01": {"total": 50000, "items": {"自有员工成本": 50000}}},
        })
        self.ledger(pid, "实际成本", "2026-01-05", 80000)
        detail = self.queries.get_project_detail(pid, date(2026, 2, 15))
        lifecycle = detail["process_lifecycle"]
        rule = next(item for item in lifecycle["rule_alerts"] if item["title"] == "实际成本超计划10%的红色预警")
        self.assertTrue(rule["rule_key"].startswith("rule:"))
        self.assertNotIn("rule:rule:", rule["rule_key"])
        path = next(item for item in detail["attribution"]["flow_paths"] if item["finding_key"] == rule["rule_key"])
        self.assertTrue(set(rule["instance_ids"]).intersection(item["instance_id"] for item in path["evidence"]))
        stage = next(item for item in lifecycle["stages"] if item["key"] == rule["stage_key"])
        bound = next(item for item in stage["bound_rules"] if item["id"] == rule["rule_key"].removeprefix("rule:"))
        self.assertTrue(bound["executable"] and bound["triggered"])

    def test_business_inventory_excludes_rule_instances_and_links(self):
        pid = self.new_project(satisfaction_score=75)
        detail = self.queries.get_project_detail(pid, date(2026, 2, 15))
        lifecycle = detail["process_lifecycle"]
        ids = {row["id"] for row in lifecycle["objects"]}
        self.assertTrue(ids)
        self.assertTrue(all(row["source"]["table"] != "ontology_rules" and row["object"] != "项目管理制度依据"
                            for row in lifecycle["objects"]))
        self.assertTrue(all(edge["source"] in ids and edge["target"] in ids for edge in lifecycle["entity_links"]))
        for stage in lifecycle["stages"]:
            for spec in stage["input_specs"] + stage["output_specs"]:
                self.assertNotEqual(spec["name"], "项目管理制度依据")
                self.assertEqual(spec["present"], bool(spec["instance_ids"]))
                self.assertTrue(set(spec["instance_ids"]) <= ids)
        quality = next(path for path in detail["attribution"]["flow_paths"] if path["finding_key"] == "quality:satisfaction")
        self.assertTrue(any(item["object"] == "项目绩效与满意度记录" and item["source"]["id"] == str(pid)
                            for item in quality["evidence"]))

    def test_overdue_path_points_to_blocked_acceptance_and_its_payment_node(self):
        pid = self.new_project(status="验收中", contract_no="HT-QA", contract_signed_date="2026-01-01", baseline={
            "milestones": [{"name": "客户终验", "planned_end": "2026-01-22", "is_final_acceptance": True}],
            "payment_plan": [
                {"name": "终验款", "planned_date": "2026-02-01", "amount": 70000,
                 "precondition_milestone": "客户终验", "payment_condition": "签署终验单"},
                {"name": "质保款", "planned_date": "2026-12-31", "amount": 10000},
            ],
        })
        with patch("pmp.infra.repos.process_repo.now_iso", return_value="2026-02-01 09:00:00"):
            self.commands.verify_evidence(pid, {
                "stage_key": "PM.08.02", "check_key": "final_acceptance", "related_milestone": "客户终验",
                "verification_status": "确认未完成", "note": "客户终验未通过",
            })
            self.commands.verify_evidence(pid, {
                "stage_key": "PM.08.06", "check_key": "invoice_delivery",
                "verification_status": "确认未完成", "note": "尚未形成开票交接凭据",
            })
            self.commands.verify_evidence(pid, {
                "stage_key": "PM.08.10", "check_key": "payment_precondition",
                "verification_status": "确认未完成", "note": "未达到过程结算条件",
            })
        page = self.queries.get_project_impact_graph(pid, date(2026, 5, 13))
        self.assertEqual(len(page["processes"]), 10)
        self.assertEqual(len(page["handoffs"]), len(load_ontology().handoffs))
        self.assertEqual(len(page["stage_summary"]), len(load_ontology().steps))
        overdue = next(path for path in page["flow_paths"] if path["finding_key"] == "receivable:overdue")
        payment = next(path for path in page["flow_paths"] if path["finding_key"].startswith("rule:payment:"))
        payment_id = payment["finding_key"].removeprefix("rule:payment:")
        for path in (overdue, payment):
            self.assertIn(payment_id, {item["source"]["id"] for item in path["evidence"]
                                       if item["object"] == "项目合同回款节点"})
            upstream = {item["activity"]: item for item in path["upstream"]}
            self.assertEqual(upstream["PM.08.02"]["state"], "blocked")
            self.assertEqual(upstream["PM.08.06"]["kind"], "route")
            self.assertEqual(upstream["PM.08.10"]["hop"], 3)
            self.assertLessEqual(len(path["downstream"]), 5)
            self.assertTrue(all(item["hop"] <= 4 and item["impact_tier"] in ("直接阻塞", "间接波及")
                                for item in path["downstream"]))

    def scoped_payment_project(self, *, receive_first=True):
        pid = self.new_project(status="验收中", contract_amount=1_295_000, baseline={
            "milestones": [{"id": f"accept-{suffix}", "name": "客户终验", "contract_no": f"HT-{suffix}",
                            "is_final_acceptance": True, "planned_end": "2026-01-22"}
                           for suffix in ("A", "B")],
            "payment_plan": [{"id": f"final-{suffix}", "name": "终验款", "contract_no": f"HT-{suffix}",
                              "planned_date": "2026-02-01", "amount": amount,
                              "precondition_milestone": "客户终验", "payment_condition": "终验签章"}
                             for suffix, amount in (("A", 500_000), ("B", 795_000))],
        })
        for suffix in ("A", "B"):
            self.commands.upsert_contract(pid, {"contract_no": f"HT-{suffix}", "signed_date": "2026-01-01"})
        with patch("pmp.infra.repos.process_repo.now_iso", return_value="2026-02-02 09:00:00"):
            self.commands.verify_evidence(pid, {
                "stage_key": "PM.08.02", "check_key": "final_acceptance", "related_contract_no": "HT-A",
                "related_milestone": "客户终验", "verification_status": "已确认完成", "oa_ref": "OA-HT-A",
            })
        if receive_first:
            self.commands.add_ledger_entry(pid, {"entry_type": "回款到账", "category": "合同回款",
                                                "occurred_date": "2026-02-16", "amount": 500_000,
                                                "payment_milestone": "final-A"})
        return pid

    def confirm_scoped_acceptance_failure(self, pid):
        with patch("pmp.infra.repos.process_repo.now_iso", return_value="2026-02-02 10:00:00"):
            self.commands.verify_evidence(pid, {
                "stage_key": "PM.08.02", "check_key": "final_acceptance", "related_contract_no": "HT-B",
                "related_milestone": "客户终验", "verification_status": "确认未完成", "note": "客户确认终验未通过",
                "oa_ref": "OA-HT-B",
            })

    def test_causal_view_isolates_contracts_and_merges_payment_findings(self):
        pid = self.scoped_payment_project()
        self.confirm_scoped_acceptance_failure(pid)
        cutoff = date(2026, 8, 13)
        detail = self.queries.get_project_detail(pid, cutoff)
        page = self.queries.get_project_impact_graph(pid, cutoff)
        self.assertEqual(page["issue_chains"], detail["issue_chains"])
        self.assertEqual(page["causal_graphs"], detail["causal_graphs"])
        payments = [issue for issue in detail["issue_chains"] if issue["scope"].get("payment")]
        self.assertEqual(len(payments), 1)
        issue = payments[0]
        self.assertEqual(issue["scope"], {"contract": "HT-B", "payment": "final-B", "milestone": "accept-B"})
        self.assertIn("79.50万", issue["title"])
        graph = issue["causal_graph"]
        self.assertIn(("PM.08.02", "PM.08.07", "confirmed_blocker"),
                      [(e["source"], e["target"], e["kind"]) for e in graph["edges"]])
        self.assertNotIn("HT-A", str(graph))
        self.assertNotIn("final-A", str(graph))
        self.assertTrue(any(row["source"]["ref"] == "OA-HT-B" for row in graph["evidence"]))
        lane = next(row for row in detail["swimlanes"] if row["id"] == issue["process_id"])
        node = next(row for row in lane["nodes"] if row["code"] == "PM.08.07")
        self.assertEqual({row["scope"]["payment"]: row["status"] for row in node["instances"] if "received_amount" in row},
                         {"final-A": "已回款", "final-B": "前置未完成 · 逾期"})

    def test_causal_view_distinguishes_evidence_gap_from_confirmed_failure(self):
        pid = self.scoped_payment_project()

        def acceptance_edge():
            page = self.queries.get_project_impact_graph(pid, date(2026, 8, 13))
            graph = page["causal_graphs"]["issue:receivable:overdue:final-B"]
            return next(edge["kind"] for edge in graph["edges"] if edge["source"] == "PM.08.02")

        self.assertEqual(acceptance_edge(), "unverified")
        self.confirm_scoped_acceptance_failure(pid)
        self.assertEqual(acceptance_edge(), "confirmed_blocker")

    def test_causal_view_creates_one_issue_per_overdue_payment(self):
        pid = self.scoped_payment_project(receive_first=False)
        self.confirm_scoped_acceptance_failure(pid)
        detail = self.queries.get_project_detail(pid, date(2026, 8, 13))
        issues = [issue for issue in detail["issue_chains"] if issue["scope"].get("payment")]
        self.assertEqual([issue["scope"]["payment"] for issue in issues], ["final-B", "final-A"])
        self.assertNotIn("HT-A", str(issues[0]["causal_graph"]))
        self.assertNotIn("HT-B", str(issues[1]["causal_graph"]))

    def test_causal_view_requires_an_outstanding_subcontract_loan_for_cash_impact(self):
        pid = self.scoped_payment_project()
        cutoff = date(2026, 8, 13)

        def loan_edges():
            page = self.queries.get_project_impact_graph(pid, cutoff)
            graph = page["causal_graphs"]["issue:receivable:overdue:final-B"]
            return [edge["kind"] for edge in graph["edges"] if edge["target"] == "PM.04.10"]

        self.assertEqual(loan_edges(), [])
        self.ledger(pid, "分包借款", "2026-03-10", 300_000)
        self.assertEqual(loan_edges(), ["confirmed_block"])
        self.ledger(pid, "借款冲抵", "2026-03-11", 300_000)
        self.assertEqual(loan_edges(), [])

    def test_causal_view_preserves_long_scoped_paths_and_converging_edges_without_cycles(self):
        pid = self.scoped_payment_project()
        self.confirm_scoped_acceptance_failure(pid)
        detail = self.queries.get_project_detail(pid, date(2026, 8, 13))
        lifecycle = detail["process_lifecycle"]
        issue = next(row for row in detail["issue_chains"] if row["scope"].get("payment") == "final-B")
        issue.update(anchor_refs=issue["causal_graph"]["center"]["instance_refs"], payment=True)
        center, acceptance, billing, shared, deep = "PM.08.07", "PM.08.02", "PM.08.06", "PM.08.10", "PM.05.06"
        roots = ["PM.05.04", "PM.05.05", "PM.06.04", "PM.06.05"]
        other_contract = "PM.05.02"
        downstream = ["PM.08.08", "PM.08.09", "PM.09.01", "PM.09.02"]
        stages = {row["key"]: row for row in lifecycle["stages"]}
        for code in [acceptance, billing, shared, deep, *roots, other_contract]:
            state = "unverified" if code == roots[0] else "inverted" if code == roots[-1] else "blocked"
            scope = {"contract": "HT-A" if code == other_contract else "HT-B"}
            evidences = [row for item in stages[code]["checks"] for row in item.get("evidences", ())]
            stages[code].update(state=state, checks=[{
                "key": code, "state": state, "scopes": [scope], "fact": code, "title": code, "evidences": evidences,
            }])
        explicit = [(acceptance, center), (billing, center), (shared, acceptance), (shared, billing), (deep, shared)]
        upstream_pairs = [*explicit, *((root, deep) for root in roots)]
        lifecycle["routes"] = [
            {"source": source, "target": target, "kind": "advance", "state": "pending", "condition": ""}
            for source, target in [*upstream_pairs, (shared, billing), (acceptance, deep), (other_contract, deep)]
        ]
        lifecycle["entity_links"] = []
        downstream_pairs = list(zip([center, *downstream], downstream))
        lifecycle["handoffs"] = []
        for index, (source, target) in enumerate(downstream_pairs):
            stages[target].update(state="ready", eligible=True, eligible_scopes=[issue["scope"]])
            missing = [{"scope": issue["scope"], "object": "凭据"}] if index != 1 else []
            lifecycle["handoffs"].append({"source": source, "target": target, "state": "missing" if missing else "ready",
                                          "required": True, "missing": missing})

        graph = build_scoped_causal_graph(_ProjectFacts(detail), issue)
        pairs = [(edge["source"], edge["target"]) for edge in graph["edges"]]
        self.assertCountEqual(pairs, [*upstream_pairs, *downstream_pairs])
        nodes = {row["activity"]: row for row in graph["nodes"]}
        self.assertEqual(nodes[shared]["col"], -2)
        self.assertEqual(nodes[deep]["col"], -3)
        self.assertEqual(nodes[downstream[-1]]["col"], 4)
        self.assertEqual([row["activity"] for row in graph["nodes"] if row["col"] == -4],
                         [roots[-1], roots[1], roots[2], roots[0]])
        self.assertEqual(graph["meta"], {"total_nodes": 13, "confirmed_count": 11, "unverified_count": 1,
                                         "max_up_hops": 4, "max_down_hops": 4})
        self.assertNotIn(other_contract, nodes)

    def test_causal_view_leaves_unmatched_prerequisite_unconnected(self):
        pid = self.new_project(status="验收中", baseline={
            "payment_plan": [{"id": "unmatched", "name": "尾款", "planned_date": "2026-02-01", "amount": 90_000,
                              "precondition_milestone": "未登记的客户验收", "payment_condition": "签章"}],
        })
        detail = self.queries.get_project_detail(pid, date(2026, 8, 13))
        graph = detail["causal_graphs"]["issue:receivable:overdue:unmatched"]
        self.assertEqual([row["activity"] for row in graph["nodes"]], ["PM.08.07"])
        self.assertEqual(graph["edges"], [])
        self.assertEqual(graph["meta"]["max_up_hops"], 0)
        self.assertTrue(graph["unverified_items"])

    def test_role_swimlanes_render_each_activity_once_in_topological_columns(self):
        pid = self.new_project()
        detail = self.queries.get_project_detail(pid, date(2026, 8, 13))
        swimlanes = detail["swimlanes"]
        self.assertEqual(len(swimlanes), 10)
        expected = load_ontology().steps
        all_codes = [node["code"] for lane in swimlanes for node in lane["nodes"]]
        self.assertCountEqual(all_codes, expected.keys())
        for lane in swimlanes:
            nodes = {node["code"]: node for node in lane["nodes"]}
            for node in nodes.values():
                roles = expected[node["code"]]["roles"]
                self.assertEqual(lane["lanes"][node["lane_index"]], roles[0])
                self.assertEqual(node["co_roles"], roles[1:])
            for route in lane["routes"]:
                if route["kind"] not in ("return", "withdraw"):
                    self.assertLess(nodes[route["source"]]["col_index"], nodes[route["target"]]["col_index"])

    def test_healthy_project_shows_ready_activities(self):
        pid = self.new_project(status="商机筹备", formal_initiation_date="", baseline={})
        detail = self.queries.get_project_detail(pid, date(2026, 1, 1))
        self.assertEqual(detail["issue_chains"], [])
        self.assertEqual(detail["causal_graphs"], {})
        stage_by_code = {row["key"]: row for row in detail["process_lifecycle"]["stages"]}
        self.assertEqual(len(detail["next_todos"]), 3)
        for row in detail["next_todos"]:
            stage = stage_by_code[row["activity"]]
            self.assertEqual(stage["state"], "ready")
            self.assertTrue(row["owner"])
            self.assertEqual(row["inputs"], [item["name"] for item in stage["input_specs"]])

    def test_initiation_date_order_distinguishes_unknown_from_inversion(self):
        pid = self.new_project(formal_initiation_date="", initiation_basis="待定")
        self.ledger(pid, "实际成本", "2026-01-02", 1000)
        lifecycle = self.lifecycle(pid)
        self.assertTrue(any(g["check_key"] == "initiation" for g in lifecycle["evidence_gaps"]))
        self.assertFalse(any(g["inversion_key"] == "process:work_before_initiation" for g in lifecycle["inversions"]))
        self.commands.verify_evidence(pid, {"stage_key": "PM.01.07", "check_key": "initiation",
                                            "verification_status": "已确认完成", "evidence_date": "2026-01-05",
                                            "oa_ref": "OA-initiation"})
        self.assertTrue(any(g["inversion_key"] == "process:work_before_initiation"
                            for g in self.lifecycle(pid)["inversions"]))

    def test_screenshot_registration_and_separate_verification(self):
        pid = self.new_project(status="验收中")
        sample = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jGZcAAAAASUVORK5CYII=")
        scope = {"stage_key": "PM.08.02", "check_key": "final_acceptance"}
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
        self.assertIn("process:work_before_contract", {i["inversion_key"] for i in self.lifecycle(pid)["inversions"]})
        sample = b"%PDF-1.4\n"
        for scope, key, status, extra, expected in (
            ("PM.08.02", "final_acceptance", "已确认完成", {}, "已确认完成"),
            ("PM.01.03", "contract", "特批豁免", {"oa_ref": "OA-QA-13", "note": "专项批准先行投入"}, "已报备"),
        ):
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

    def test_fresh_demo_health_and_published_graph(self):
        self.assertEqual(seed_demo_data(self.db), 12)
        rows = self.queries.list_projects()
        dashboard = self.queries.get_dashboard()
        self.assertEqual(sum(stage["current_count"] for stage in dashboard["lifecycle_distribution"]), 12)
        self.assertEqual(len(dashboard["lifecycle_distribution"]), 110)
        processes = dashboard["process_distribution"]
        self.assertEqual(len(processes), 10)
        self.assertEqual(sum(item["current_project_count"] for item in processes), 12)
        for process in processes:
            self.assertEqual(process["affected_project_count"], sum(
                process["id"] in item["lifecycle_attention"]["process_ids"] for item in dashboard["focus_projects"]
            ))
            self.assertTrue(all(any(stage[field] for field in ("current_count", "missing_count", "inversion_count",
                                                              "blocked_count", "rule_alert_count", "signal_count"))
                                for stage in process["hotspot_stages"]))
        for project in rows:
            lifecycle = project["process_lifecycle"]
            self.assertEqual(len(lifecycle["stages"]), len(load_ontology().steps))
            self.assertEqual({s["key"] for s in lifecycle["stages"]}, set(load_ontology().steps))
            self.assertTrue(lifecycle["objects"])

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
                    self.assertEqual(len(result["projects"][0]["lifecycle"]["stages"]), len(load_ontology().steps))
                row = query.list_projects()[0]
                lifecycle = row["process_lifecycle"]
                self.assertEqual({c["contract_type"] for c in row["contracts"]}, {"主合同", "补充协议"})
                bridge = row["metrics"]["dual_profit_view"]
                self.assertEqual(bridge["cost_states"]["financial_booked_cost"], 300)
                self.assertEqual(bridge["cost_states"]["incurred_unbooked_cost"], 200)
                self.assertTrue(next(s for s in lifecycle["stages"] if s["key"] == "PM.05.05")["output_ids"])
                self.assertTrue(any(edge["type"] == "requires" for edge in lifecycle["graph"]["edges"]))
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
            "stage_key": "PM.08.02", "check_key": "final_acceptance",
            "related_milestone": "终验", "verification_status": "确认未完成", "note": "客户确认尚未验收",
        })
        self.assertTrue(any(c["state"] == "blocked" and c.get("contract_no") is not None
                            for s in updated["process_lifecycle"]["stages"] if s["key"] == "PM.08.07"
                            for c in s["checks"]))
        self.assertEqual(self.queries.list_projects()[0]["findings"], updated["findings"])
        draft = self.imports.parse_grid({
            "里程碑明细": [["项目编号", "里程碑名称", "计划完成日期", "是否终验"],
                       ["QA-01", "终验", "2026-06-05", "是"], ["QA-01", "终验", "2026-06-10", "是"]],
        })
        self.assertTrue(any("多个同名里程碑" in warning for warning in draft["missing_warnings"]))

    def test_graph_uses_explicit_payment_dependencies_and_published_handoffs(self):
        pid = self.new_project(baseline={
            "milestones": [{"name": "接口联调"}, {"name": "客户终验", "is_final_acceptance": True}],
            "payment_plan": [
                {"name": "联调款", "amount": 5000, "payment_condition": "通过联调验收",
                 "precondition_milestone": "接口联调"},
                {"name": "终验款(30%)", "amount": 30000},
            ],
        })
        lifecycle = self.lifecycle(pid, date(2026, 6, 20))
        objects = {item["id"]: item for item in lifecycle["objects"]}
        deps = [e for e in lifecycle["entity_links"] if e["type"] == "requires"]
        self.assertEqual([(objects[e["source"]]["label"], objects[e["target"]]["label"]) for e in deps],
                         [("联调款", "接口联调")])
        self.assertIn(("PM.05.06", "PM.06.03"), {(e["source"], e["target"]) for e in lifecycle["handoffs"]})

    def test_same_named_payment_nodes_scoped_to_contract(self):
        pid = self.new_project(baseline={
            "payment_plan": [
                {"name": "终验款", "contract_no": "HT-A", "planned_date": "2026-05-20", "amount": 10000},
                {"name": "终验款", "contract_no": "HT-B", "planned_date": "2026-05-21", "amount": 30000},
            ],
        })
        uncertain = self.commands.add_ledger_entry(pid, {
            "entry_type": "回款到账", "category": "合同回款", "occurred_date": "2026-05-26", "amount": 1000,
            "payment_milestone": "终验款",
        })
        metrics = uncertain["metrics"]["receivable"]
        self.assertEqual(metrics["unallocated_receipts"], 1000)
        items = {node["contract_no"]: node for node in metrics["items"]}
        self.assertEqual(len(items), 2)
        self.assertNotEqual(items["HT-A"]["id"], items["HT-B"]["id"])
        confirmed = self.commands.add_ledger_entry(pid, {
            "entry_type": "回款到账", "category": "合同回款", "occurred_date": "2026-05-27", "amount": 2000,
            "payment_milestone": items["HT-B"]["id"],
        })
        items = {node["contract_no"]: node for node in confirmed["metrics"]["receivable"]["items"]}
        self.assertEqual(items["HT-A"]["received_covered"], 0)
        self.assertEqual(items["HT-B"]["received_covered"], 2000)
        unlinked = next(row for row in confirmed["process_lifecycle"]["unresolved_bindings"]
                        if row["reference"] == "终验款")
        self.commands.create_entity_link(pid, {
            "src_type": "ledger", "src_id": unlinked["id"], "rel_type": "maps_to",
            "dst_type": "payment_node", "dst_id": items["HT-A"]["id"],
        })
        result = self.queries.get_project_detail(pid)
        items = {node["contract_no"]: node for node in result["metrics"]["receivable"]["items"]}
        self.assertEqual(items["HT-A"]["received_covered"], 1000)
        self.assertEqual(items["HT-B"]["received_covered"], 2000)
        self.assertFalse(result["process_lifecycle"]["unresolved_bindings"])

    def test_structured_routes_use_separate_contract_decisions(self):
        pid = self.new_project()
        base = {"stage_key": "PM.08.10", "check_key": "decision:settlement_readiness",
                "verification_status": "已确认完成"}
        self.commands.verify_evidence(pid, {**base, "related_contract_no": "HT-A", "note": "已满足"})
        detail = self.commands.verify_evidence(pid, {**base, "related_contract_no": "HT-B", "note": "待满足"})
        route = next(r for r in detail["process_lifecycle"]["routes"]
                     if r["source"] == "PM.08.10" and r["target"] == "PM.08.05")
        self.assertEqual(route["state"], "active")
        self.assertEqual(route["active_scopes"], [{"contract_no": "HT-A", "milestone": ""}])

    def test_published_cost_rule_uses_project_period_totals(self):
        pid = self.new_project(contract_signed_date="2026-04-10", baseline={
            "cost_plan_periods": {"ATP+1": {"total": 100, "items": {"自有员工成本": 100}}},
        })
        self.ledger(pid, "实际成本", "2026-05-10", 60)
        self.ledger(pid, "实际成本", "2026-05-20", 51)
        lifecycle = self.lifecycle(pid, date(2026, 5, 31))
        matched = [item for item in lifecycle["rule_alerts"]
                   if item["title"] == "实际成本超计划10%的红色预警"]
        self.assertEqual(len(matched), 1)
        self.assertEqual(matched[0]["alert_level"], "红")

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
            "stage_key": "PM.08.02", "check_key": "final_acceptance",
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
        self.assertTrue(any(p["activity"] == "PM.08.07" and p["finding_key"].startswith("rule:payment:")
                            for p in bundle["flow_paths"]))
