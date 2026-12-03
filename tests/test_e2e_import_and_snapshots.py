"""端到端验收测试（场景 A/B/C + 全部 6 大反例 + 重复上传防重与映射复用 + 驾驶舱与详情口径一致）。

注：本测试使用《销售项目管理办法》附件口径构造明确标识的模拟 .xlsx 样本，
用于验证规则、导入与快照对比引擎的确定性正确性，不替代真实企业 Excel 验收。
"""

from __future__ import annotations

import os
import tempfile
import unittest
from datetime import date

from pmp.application.analytics_query import AnalyticsQuery
from pmp.application.excel_import import ExcelImportService
from pmp.domain.diagnosis import compare_snapshots
from pmp.infra.database import Database
from pmp.infra.xlsx_reader import write_xlsx_bytes


def _build_period1_xlsx() -> bytes:
    """【模拟样本】第一期经营台账（截至 2026-06-30）：存在外协超支、里程碑延期与回款逾期。"""
    return write_xlsx_bytes({
        "项目经营总表": [
            ["项目编号", "项目名称", "甲方单位", "业务类型", "所属分支机构", "项目经理",
             "合同金额(元)", "目标毛利率(%)", "目标成本(元)", "计划工期(天)", "实际已耗工期(天)",
             "剩余完工成本(ETC)", "累计确认收入", "累计现金支出", "统计日期"],
            ["XM-E2E-001", "【测试样本】省网调度数据治理平台", "某能源集团", "系统集成类项目", "华东分公司", "陈志远",
             5000000, 20, 4000000, 180, 150, 900000, 2500000, 3200000, "2026-06-30"],
        ],
        "成本预算与实际": [
            ["项目编号", "成本科目", "目标预算", "实际成本"],
            ["XM-E2E-001", "自有员工成本", 1800000, 1750000],
            ["XM-E2E-001", "外协服务费", 1000000, 1450000],  # 超支 +45万
            ["XM-E2E-001", "软硬件采购/租赁费", 1000000, 950000],
            ["XM-E2E-001", "其他直接费(差旅/招待/交通)", 200000, 150000],
            # 累计实际成本 = 430万（超 400万 +7.5% 橙灯）；EAC = 430+90 = 520万（超合同500万，红灯亏损！）
        ],
        "关键里程碑计划": [
            ["项目编号", "里程碑名称", "计划完成日期", "实际完成日期", "完成状态", "是否关键里程碑"],
            ["XM-E2E-001", "需求冻结与方案评审", "2026-02-28", "2026-03-02", "已完成", "是"],
            ["XM-E2E-001", "核心数据治理联调", "2026-04-20", "", "进行中", "是"],  # 截至6/30延期71天 -> 橙灯
            ["XM-E2E-001", "终验上线", "2026-08-31", "", "未开始", "是"],
        ],
        "回款计划与实收": [
            ["项目编号", "回款节点", "计划回款日期", "计划回款金额", "实际回款金额", "实际回款日期"],
            ["XM-E2E-001", "首付款(30%)", "2026-01-15", 1500000, 1500000, "2026-01-20"],
            ["XM-E2E-001", "中期款(40%)", "2026-03-15", 2000000, 0, ""],  # 截至6/30逾期3个自然月15天 -> 黄灯重点督办
            ["XM-E2E-001", "终验尾款(30%)", "2026-09-30", 1500000, 0, ""],
        ],
    })


class TestE2EImportAndCounterexamples(unittest.TestCase):
    def setUp(self) -> None:
        self._td = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self._td.name, "e2e.db")
        self.db = Database(self.db_path)
        self.queries = AnalyticsQuery(self.db)
        self.imports = ExcelImportService(self.db, self.queries, upload_dir=os.path.join(self._td.name, "uploads"))

    def tearDown(self) -> None:
        self._td.cleanup()

    def _import_xlsx(self, filename: str, content: bytes, as_of: str, scope: str = "cumulative", note: str = "", **options) -> dict:
        parsed = self.imports.parse_workbook(filename, content, operator="测试项目经理")
        return self.imports.confirm_import(
            parsed["draft_token"],
            data_as_of=as_of,
            amount_unit=parsed["amount_unit"],
            amount_scope=scope,
            operator="测试项目经理",
            note=note,
            **options,
        )

    def test_scenarios_abc_and_dashboard_detail_consistency(self) -> None:
        """端到端场景 A/B + 重复上传复用映射 + 公司总览与项目详情口径 100% 一致。"""
        # 场景 A：上传第一期 Excel
        res1 = self._import_xlsx("sample_period1.xlsx", _build_period1_xlsx(), as_of="2026-06-30", note="第一期基线体检")
        self.assertEqual(res1["created_count"], 1)
        self.assertEqual(res1["updated_count"], 0)
        pid = res1["projects"][0]["project_id"]

        # 验证原始文件留存
        batches = self.imports.list_import_batches()
        self.assertEqual(len(batches), 1)
        self.assertTrue(os.path.isfile(batches[0]["stored_path"]))

        # 场景 B：验证经营状态还原 + 五问结构化异常 + 关联风险提示
        detail = self.queries.get_project_detail(pid, as_of=date(2026, 6, 30))
        m = detail["metrics"]
        self.assertEqual(m["actual_cost"], 4_300_000.0)
        self.assertEqual(m["eac_cost"], 5_200_000.0)
        self.assertEqual(m["actual_cost_alert_level"], "橙")
        self.assertEqual(m["eac_forecast_alert_level"], "红")
        self.assertEqual(m["margin_alert_level"], "红")
        self.assertEqual(m["schedule"]["alert_level"], "橙")
        self.assertEqual(m["schedule"]["max_milestone_delay_days"], 71)
        self.assertEqual(m["receivable"]["total_overdue_amount"], 2_000_000.0)
        self.assertEqual(m["receivable"]["max_overdue_calendar_months"], 3)
        self.assertEqual(m["receivable"]["supervision_level"], "重点督办")

        # 验证五问完整字段与来源定位
        finding_keys = {f["finding_key"] for f in detail["findings"]}
        self.assertTrue({"cost:actual_overrun", "cost:eac_forecast", "cost:margin_risk", "schedule:delay", "receivable:overdue"}.issubset(finding_keys))
        for f in detail["findings"]:
            self.assertTrue(f["fact"] and f["impact"] and f["calculation_basis"] and f["policy_clause"] and f["verify_actions"])
            self.assertTrue(any("sample_period1.xlsx" in s for s in f["source_refs"]))
        # 验证关联风险提示（严格区分事实与推测）
        self.assertGreaterEqual(len(detail["correlations"]), 2)
        self.assertIn("非既定因果", detail["correlations"][0]["hypothesis_to_verify"])

        # 验证公司总览与项目详情一致
        dash = self.queries.get_dashboard(as_of=date(2026, 6, 30))
        self.assertEqual(dash["kpi"]["total_actual_cost"], m["actual_cost"])
        self.assertEqual(dash["kpi"]["total_overdue_amount"], m["receivable"]["total_overdue_amount"])
        self.assertEqual(dash["kpi"]["red_count"], 1)

        # 验证同项目再次上传自动复用映射且不重复创建/不重复累加
        parsed_again = self.imports.parse_workbook("sample_period1_reupload.xlsx", _build_period1_xlsx(), operator="测试项目经理")
        self.assertTrue(parsed_again["reused_mapping_profile"])
        self.assertEqual(parsed_again["matched_projects"][0]["action"], "update_existing")
        res2 = self.imports.confirm_import(parsed_again["draft_token"], data_as_of="2026-06-30", operator="测试项目经理")
        self.assertEqual(res2["created_count"], 0)
        self.assertEqual(res2["updated_count"], 1)
        detail_after = self.queries.get_project_detail(pid, as_of=date(2026, 6, 30))
        self.assertEqual(detail_after["metrics"]["actual_cost"], 4_300_000.0)  # 绝未翻倍！

    def test_counterexample_1_budget_only_raised(self) -> None:
        """反例 1：仅提高预算，实际经营情况未变 -> 绝不能判定为经营改善，且保留原始基线 v1 偏差。"""
        res1 = self._import_xlsx("p1.xlsx", _build_period1_xlsx(), as_of="2026-06-30")
        pid = res1["projects"][0]["project_id"]

        # 第二期：仅把外协预算从 100万 提高到 200万（总预算 400万 -> 500万），实际成本完全不变
        p2_bytes = write_xlsx_bytes({
            "项目经营总表": [
                ["项目编号", "项目名称", "合同金额(元)", "目标成本(元)", "计划工期(天)", "实际已耗工期(天)", "剩余完工成本(ETC)", "统计日期"],
                ["XM-E2E-001", "【测试样本】省网调度数据治理平台", 5000000, 5000000, 180, 150, 900000, "2026-07-15"],
            ],
            "成本预算与实际": [
                ["项目编号", "成本科目", "目标预算", "实际成本"],
                ["XM-E2E-001", "自有员工成本", 1800000, 1750000],
                ["XM-E2E-001", "外协服务费", 2000000, 1450000],  # 仅拉高预算！
                ["XM-E2E-001", "软硬件采购/租赁费", 1000000, 950000],
                ["XM-E2E-001", "其他直接费(差旅/招待/交通)", 200000, 150000],
            ],
        })
        parsed = self.imports.parse_workbook("p2_raise_budget.xlsx", p2_bytes)
        self.assertEqual(parsed["baseline_drift_warnings"][0]["change_level"], "重大变更")
        self.imports.confirm_import(parsed["draft_token"], data_as_of="2026-07-15")
        blocked = self.queries.get_project_detail(pid)
        self.assertEqual(blocked["current_baseline"]["version"], 1)
        self.assertEqual(blocked["metrics"]["target_cost"], 4_000_000.0)
        self.assertIn("baseline:unapproved_drift", {finding["finding_key"] for finding in blocked["findings"]})
        self.assertTrue(blocked["latest_change"]["baseline_adjustment_flags"])
        res2 = self._import_xlsx("p2_raise_budget.xlsx", p2_bytes, as_of="2026-07-15",
                                 baseline_change_approved=True, baseline_change_basis="BG-001")
        comp = res2["projects"][0]["comparison"]
        self.assertTrue(comp["budget_only_raised"])
        cost_rc = next(r for r in comp["risk_changes"] if r["finding_key"] == "cost:actual_overrun")
        self.assertEqual(cost_rc["status"], "合法基线变更所致变化（非经营改善）")
        # 确认原始基线 v1 仍为 400万，且相对原始基线偏差仍为 +7.5%
        detail = self.queries.get_project_detail(pid, as_of=date(2026, 7, 15))
        self.assertEqual(detail["metrics"]["original_target_cost"], 4_000_000.0)
        self.assertEqual(detail["metrics"]["target_cost"], 5_000_000.0)
        self.assertEqual(detail["metrics"]["vs_original_cost_overrun_pct"], 7.5)
        self.assertFalse(detail["metrics"]["unapproved_drift"])
        self.assertEqual(detail["current_baseline"]["linked_change_id"], detail["changes_and_risks"][0]["id"])
        self.assertEqual(detail["changes_and_risks"][0]["description"], "BG-001")

    def test_counterexample_2_schedule_only_extended(self) -> None:
        """反例 2：仅延长计划工期，实际进度未变 -> 绝不能判定为进度改善。"""
        p1 = write_xlsx_bytes({
            "项目经营总表": [
                ["项目编号", "项目名称", "合同金额(元)", "目标成本(元)", "计划工期(天)", "实际已耗工期(天)", "统计日期"],
                ["XM-SCH-01", "工期反例测试", 3000000, 2400000, 100, 160, "2026-06-30"],  # +60% 橙灯
            ],
        })
        self._import_xlsx("sch_p1.xlsx", p1, as_of="2026-06-30")
        p2 = write_xlsx_bytes({
            "项目经营总表": [
                ["项目编号", "项目名称", "合同金额(元)", "目标成本(元)", "计划工期(天)", "实际已耗工期(天)", "统计日期"],
                ["XM-SCH-01", "工期反例测试", 3000000, 2400000, 200, 160, "2026-07-15"],  # 仅放宽计划工期到 200 天！
            ],
        })
        blocked = self._import_xlsx("sch_p2.xlsx", p2, as_of="2026-07-15")
        detail = self.queries.get_project_detail(blocked["projects"][0]["project_id"])
        self.assertEqual(detail["metrics"]["schedule"]["planned_duration_days"], 100)
        self.assertEqual(detail["metrics"]["unapproved_drift"]["changes"][0]["proposed"], 200)
        res2 = self._import_xlsx("sch_p2.xlsx", p2, as_of="2026-07-15",
                                 baseline_change_approved=True, baseline_change_basis="BG-002")
        comp = res2["projects"][0]["comparison"]
        self.assertTrue(comp["schedule_only_extended"])
        sch_rc = next(r for r in comp["risk_changes"] if r["finding_key"] == "schedule:delay")
        self.assertEqual(sch_rc["status"], "合法基线变更所致变化（非经营改善）")
        self.assertEqual(comp["overall_trend"], "仅基线调整（经营未实质改善）")

    def test_counterexample_3_and_4_partial_receipt_and_no_future_contamination(self) -> None:
        """反例 3 & 4：部分回款到账仅标「部分改善」而非「已解除」；未来回款绝不冲抵历史时点逾期。"""
        res1 = self._import_xlsx("p1.xlsx", _build_period1_xlsx(), as_of="2026-06-30")
        pid = res1["projects"][0]["project_id"]

        # 第二期（2026-07-31）：中期款 200万 仅收回 80万，且另有一笔 2026-08-20 的未来回款记录 120万
        p2 = write_xlsx_bytes({
            "项目经营总表": [
                ["项目编号", "项目名称", "合同金额(元)", "目标成本(元)", "计划工期(天)", "实际已耗工期(天)", "剩余完工成本(ETC)", "统计日期"],
                ["XM-E2E-001", "【测试样本】省网调度数据治理平台", 5000000, 4000000, 180, 150, 900000, "2026-07-31"],
            ],
            "回款计划与实收": [
                ["项目编号", "回款节点", "计划回款日期", "计划回款金额", "实际回款金额", "实际回款日期"],
                ["XM-E2E-001", "首付款(30%)", "2026-01-15", 1500000, 1500000, "2026-01-20"],
                ["XM-E2E-001", "中期款(40%)", "2026-03-15", 2000000, 800000, "2026-07-10"],
                ["XM-E2E-001", "终验尾款(30%)", "2026-09-30", 1500000, 0, ""],
            ],
            "收支台账": [
                ["项目编号", "台账类型", "科目", "金额", "发生日期", "对应回款节点", "摘要"],
                ["XM-E2E-001", "回款到账", "合同回款", 1200000, "2026-08-20", "中期款(40%)", "未来到账测试记录"],
            ],
        })
        res2 = self._import_xlsx("p2_partial.xlsx", p2, as_of="2026-07-31", scope="transaction")
        comp = res2["projects"][0]["comparison"]

        # 截至 2026-07-31：未来 2026-08-20 的 120万 必须被排除，中期款仍逾期 120万 -> 部分改善！
        rec_rc = next(r for r in comp["risk_changes"] if r["finding_key"] == "receivable:overdue")
        self.assertEqual(rec_rc["status"], "部分改善")
        self.assertEqual(comp["metric_deltas"]["overdue_amount"]["curr"], 1_200_000.0)

        # 回看历史时点 2026-06-30：2026-07-10 的 80万 和 2026-08-20 的 120万 均不得污染 2026-06-30！
        hist_detail = self.queries.get_project_detail(pid, as_of=date(2026, 6, 30))
        self.assertEqual(hist_detail["metrics"]["receivable"]["total_overdue_amount"], 2_000_000.0)
        self.assertGreaterEqual(hist_detail["metrics"]["excluded_future_ledger_count"], 2)

    def test_counterexample_5_missing_data_or_scope_or_rule_version_change(self) -> None:
        """反例 5：数据缺失变化、统计口径变化或规则版本不一致时必须明确提示，不得强行判定改善/恶化。"""
        self._import_xlsx("p1.xlsx", _build_period1_xlsx(), as_of="2026-06-30", scope="cumulative")
        # 第二期：未提供 ETC（缺失），且金额口径切换为 period
        p2_no_etc = write_xlsx_bytes({
            "项目经营总表": [
                ["项目编号", "项目名称", "合同金额(元)", "目标成本(元)", "计划工期(天)", "实际已耗工期(天)", "统计日期"],
                ["XM-E2E-001", "【测试样本】省网调度数据治理平台", 5000000, 4000000, 180, 160, "2026-07-31"],
            ],
        })
        res2 = self._import_xlsx("p2_missing.xlsx", p2_no_etc, as_of="2026-07-31", scope="period")
        comp = res2["projects"][0]["comparison"]
        self.assertTrue(any("金额统计口径发生变化" in w for w in comp["warnings"]))

        # 验证规则版本不一致时 comparable = False
        snaps = self.queries.get_project_snapshots_and_diff(res2["projects"][0]["project_id"])["snapshots"]
        fake_old = dict(snaps[1], rule_version="1.0.0")
        diff_ver = compare_snapshots(fake_old, snaps[0])
        self.assertFalse(diff_ver["comparable"])
        self.assertIn("规则版本不一致", diff_ver["warnings"][0])

    def test_counterexample_6_cost_increase_with_progress_advance(self) -> None:
        """反例 6：成本继续增加，但相应工作进度（里程碑/确认收入）也同步推进 -> 必须明确提示结合产出效率判断。"""
        self._import_xlsx("p1.xlsx", _build_period1_xlsx(), as_of="2026-06-30")
        p2_prog = write_xlsx_bytes({
            "项目经营总表": [
                ["项目编号", "项目名称", "合同金额(元)", "目标成本(元)", "计划工期(天)", "实际已耗工期(天)",
                 "剩余完工成本(ETC)", "累计确认收入", "统计日期"],
                ["XM-E2E-001", "【测试样本】省网调度数据治理平台", 5000000, 4000000, 180, 170, 500000, 4000000, "2026-07-31"],
            ],
            "成本预算与实际": [
                ["项目编号", "成本科目", "目标预算", "实际成本"],
                ["XM-E2E-001", "自有员工成本", 1800000, 1950000],
                ["XM-E2E-001", "外协服务费", 1000000, 1550000],
                ["XM-E2E-001", "软硬件采购/租赁费", 1000000, 950000],
                ["XM-E2E-001", "其他直接费(差旅/招待/交通)", 200000, 150000],
            ],
            "关键里程碑计划": [
                ["项目编号", "里程碑名称", "计划完成日期", "实际完成日期", "完成状态", "是否关键里程碑"],
                ["XM-E2E-001", "需求冻结与方案评审", "2026-02-28", "2026-03-02", "已完成", "是"],
                ["XM-E2E-001", "核心数据治理联调", "2026-04-20", "2026-07-20", "已完成", "是"],  # 新增完成里程碑！
                ["XM-E2E-001", "终验上线", "2026-08-31", "", "进行中", "是"],
            ],
        })
        res2 = self._import_xlsx("p2_progress.xlsx", p2_prog, as_of="2026-07-31")
        comp = res2["projects"][0]["comparison"]
        self.assertGreater(comp["metric_deltas"]["actual_cost"]["delta"], 0)
        self.assertEqual(comp["metric_deltas"]["completed_milestones"]["delta"], 1)
        self.assertGreater(comp["metric_deltas"]["recognized_revenue"]["delta"], 0)
        self.assertTrue(len(comp["cost_with_progress_notes"]) > 0)
        self.assertIn("不可孤立认定为单纯成本恶化", comp["cost_with_progress_notes"][0])


if __name__ == "__main__":
    unittest.main()
