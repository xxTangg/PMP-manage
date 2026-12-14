"""v3.0 Phase 1（v2.9.0 归因定位与反线下循环底座）回归测试集。

覆盖 V3.0 设计方案第 10.2 节验收标准：
1. 数据库平滑升级（user_version 280 -> 300）与旧版拒绝保护；
2. 案例 1：704 万挂账对账（业务已到账待核销 vs 客户真违约）；
3. 案例 2：一张网多合同并表（program_group 合并与单拆盈亏对照）；
4. 案例 3：跨项目人工分摊 != 100% 与跨期成本失真（service_period）；
5. 案例 4：营业收现率虚绿（确收/回款双滞后导致 95% 假健康）；
6. 案例 5：发票客户流转卡点（>35 天停滞 + 影响图谱 invoice_stall 节点）；
7. 软件交付场景 2：团队震荡（churn >= 30% 连续两月）+ 虚报进度 + 未签合同先投入死存货；
8. 链条 D：跨期连续停滞红/橙灯检出；
9. Excel 可选列（关联项目群、业务归属期、核销状态）与「发票流转台账」Sheet 导入。
"""

from __future__ import annotations

import os
import sqlite3
import tempfile
import unittest
from datetime import date

from pmp.application.analytics_query import AnalyticsQuery
from pmp.application.excel_import import ExcelImportService
from pmp.application.project_cmd import ProjectCommands
from pmp.domain.config import RULE_ENGINE_VERSION
from pmp.domain.diagnosis import compare_snapshots
from pmp.domain.models import ImportBatch, LaborAllocation, TimesheetEntry
from pmp.infra.database import Database
from pmp.infra.repos import ImportRepo, TimesheetRepo
from pmp.infra.repos.labor_repo import LaborRepo
from pmp.infra.xlsx_reader import write_xlsx_bytes


class TestV3Phase1Attribution(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self._tmp.name, "test_v3_p1.db")
        self.db = Database(self.db_path)
        self.query = AnalyticsQuery(self.db)
        self.cmd = ProjectCommands(self.db, self.query)
        self.importer = ExcelImportService(self.db, self.query, upload_dir=os.path.join(self._tmp.name, "uploads"))

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def test_01_current_schema_and_legacy_rejection(self) -> None:
        """新建数据库使用当前结构，历史库不自动迁移。"""
        mig_path = os.path.join(self._tmp.name, "v280.db")
        conn = sqlite3.connect(mig_path)
        conn.executescript("""
            CREATE TABLE projects (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                project_code TEXT DEFAULT '',
                name TEXT NOT NULL
            );
            CREATE TABLE cost_and_cash_ledger (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                project_id INTEGER NOT NULL,
                entry_type TEXT NOT NULL,
                category TEXT NOT NULL,
                amount REAL NOT NULL,
                occurred_date TEXT NOT NULL
            );
            PRAGMA user_version = 280;
        """)
        conn.commit()
        conn.close()

        with self.assertRaises(ValueError):
            Database(mig_path)
        c = sqlite3.connect(mig_path)
        try:
            self.assertEqual(c.execute("PRAGMA user_version").fetchone()[0], 280)
        finally:
            c.close()
        with self.db.read_session() as c:
            ver = c.execute("PRAGMA user_version").fetchone()[0]
            self.assertEqual(ver, 300)
            proj_cols = {r[1] for r in c.execute("PRAGMA table_info(projects)").fetchall()}
            ledger_cols = {r[1] for r in c.execute("PRAGMA table_info(cost_and_cash_ledger)").fetchall()}
            tables = {r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
            self.assertIn("program_group", proj_cols)
            self.assertIn("service_period", ledger_cols)
            self.assertIn("reconciliation_status", ledger_cols)
            self.assertIn("invoice_trackings", tables)
            self.assertIn("ai_triage_reports", tables)

        old_path = os.path.join(self._tmp.name, "v260.db")
        conn2 = sqlite3.connect(old_path)
        conn2.execute("CREATE TABLE projects (id INTEGER PRIMARY KEY)")
        conn2.execute("PRAGMA user_version = 260")
        conn2.commit()
        conn2.close()
        with self.assertRaises(ValueError):
            Database(old_path)

    def test_02_case1_reconciliation_gap_704w(self) -> None:
        """案例 1：704 万业务已到账待核销 -> 检出 receivable:reconciliation_gap，区分财务已核销与待核销。"""
        proj = self.cmd.create_project({
            "project_code": "XM-704",
            "name": "省网核心机房改造项目",
            "business_type": "系统集成类项目",
            "contract_amount": 10_000_000,
            "target_margin_rate": 20.0,
            "project_manager": "张伟",
            "branch": "总部直属",
            "status": "已立项执行",
            "contract_signed_date": "2025-06-01",
            "data_as_of": "2026-06-01",
            "baseline": {
                "cost_items": {"自有员工成本": 8_000_000},
                "planned_duration_days": 300,
                "payment_plan": [
                    {"name": "进度款", "planned_date": "2026-01-15", "amount": 7_040_000},
                    {"name": "尾款", "planned_date": "2026-09-30", "amount": 2_960_000},
                ],
            },
        })
        pid = proj["project"]["id"]
        self.cmd.add_ledger_entry(pid, {
            "entry_type": "回款到账",
            "category": "合同回款",
            "amount": 7_040_000,
            "occurred_date": "2026-02-10",
            "payment_milestone": "进度款",
            "reconciliation_status": "业务已到账待核销",
        })

        attr = self.query.get_project_attribution(pid, as_of=date(2026, 6, 1))
        rec_attr = attr["attribution"]["receivable_and_invoice"]
        self.assertAlmostEqual(rec_attr["business_reported_unreconciled"], 7_040_000.0, places=1)
        self.assertAlmostEqual(rec_attr["financial_verified_received"], 0.0, places=1)
        fkeys = {f["finding_key"] for f in attr["findings"]}
        self.assertIn("receivable:reconciliation_gap", fkeys)

    def test_03_case2_program_group_consolidation(self) -> None:
        """案例 2：一张网多合同并表 -> 单项 -30.63% vs 合并 +9.1%。"""
        pa = self.cmd.create_project({
            "project_code": "YNW-A",
            "name": "一张网-主干网一期",
            "business_type": "系统集成类项目",
            "contract_amount": 10_000_000,
            "target_margin_rate": 15.0,
            "project_manager": "李明",
            "branch": "华东分公司",
            "status": "已立项执行",
            "program_group": "一张网主干群",
            "data_as_of": "2026-06-01",
            "baseline": {
                "cost_items": {"自有员工成本": 8_500_000},
                "planned_duration_days": 180,
                "etc_cost": 0,
            },
        })
        self.cmd.add_ledger_entry(pa["project"]["id"], {
            "entry_type": "实际成本", "category": "自有员工成本",
            "amount": 13_063_000, "occurred_date": "2026-05-20",
        })
        pb = self.cmd.create_project({
            "project_code": "YNW-B",
            "name": "一张网-配套运维二期",
            "business_type": "系统集成类项目",
            "contract_amount": 20_000_000,
            "target_margin_rate": 15.0,
            "project_manager": "李明",
            "branch": "华东分公司",
            "status": "已立项执行",
            "program_group": "一张网主干群",
            "data_as_of": "2026-06-01",
            "baseline": {
                "cost_items": {"自有员工成本": 17_000_000},
                "planned_duration_days": 180,
                "etc_cost": 0,
            },
        })
        self.cmd.add_ledger_entry(pb["project"]["id"], {
            "entry_type": "实际成本", "category": "自有员工成本",
            "amount": 14_207_000, "occurred_date": "2026-05-20",
        })

        cons = self.query.get_program_group_consolidation("一张网主干群", as_of=date(2026, 6, 1))
        self.assertEqual(cons["project_count"], 2)
        self.assertAlmostEqual(cons["group_contract_amount"], 30_000_000.0, places=1)
        self.assertAlmostEqual(cons["group_margin_rate_pct"], 9.1, places=1)

        attr_a = self.query.get_project_attribution(pa["project"]["id"], as_of=date(2026, 6, 1))
        self.assertAlmostEqual(attr_a["attribution"]["profit_and_cost"]["program_group_margin_pct"], 9.1, places=1)
        self.assertGreater(attr_a["attribution"]["profit_and_cost"]["scope_margin_delta_pct"], 30.0)

    def test_04_case3_labor_allocation_and_cross_period_cost(self) -> None:
        """案例 3：跨项目人工分摊 != 100%（130%/60%）与跨期成本失真（>15%）。"""
        p1 = self.cmd.create_project({
            "project_code": "CS-01", "name": "云安全底座项目", "business_type": "软件技术类项目",
            "contract_amount": 4_000_000, "project_manager": "王芳",
            "status": "已立项执行", "data_as_of": "2026-06-30",
            "baseline": {"cost_items": {"自有员工成本": 3_000_000}, "planned_duration_days": 180},
        })
        p2 = self.cmd.create_project({
            "project_code": "CS-02", "name": "零信任网关项目", "business_type": "软件技术类项目",
            "contract_amount": 3_000_000, "project_manager": "王芳",
            "status": "已立项执行", "data_as_of": "2026-06-30",
            "baseline": {"cost_items": {"自有员工成本": 2_200_000}, "planned_duration_days": 180},
        })
        p1_id, p2_id = p1["project"]["id"], p2["project"]["id"]
        with self.db.transaction() as conn:
            batch = ImportRepo.create_batch(conn, ImportBatch(
                id=None, filename="labor.xlsx", stored_path="", file_hash="abc",
                data_as_of="2026-06-05", operator="测试",
            ))
            LaborRepo.append_batch(conn, p1_id, batch.id, "填报数据", [
                LaborAllocation("2026-05", 9, "赵工", "开发", "自有人员", 112.0, 14.0, 30000.0, 70.0, 21000.0, True, "附件9", data_as_of="2026-06-05"),
                LaborAllocation("2026-05", 9, "钱工", "开发", "自有人员", 96.0, 12.0, 30000.0, 60.0, 18000.0, True, "附件9", data_as_of="2026-06-05"),
            ], False)
            LaborRepo.append_batch(conn, p2_id, batch.id, "填报数据", [
                LaborAllocation("2026-05", 9, "赵工", "开发", "自有人员", 96.0, 12.0, 30000.0, 60.0, 18000.0, True, "附件9", data_as_of="2026-06-05"),
            ], False)

        portfolio_corr = self.query.get_portfolio_correlations(as_of=date(2026, 6, 30))
        anomalies = portfolio_corr["labor_allocation_anomalies"]
        by_emp = {a["employee_name"]: a for a in anomalies}
        self.assertIn("赵工", by_emp)
        self.assertAlmostEqual(by_emp["赵工"]["total_ratio_pct"], 130.0, places=1)
        self.assertEqual(by_emp["赵工"]["anomaly_type"], "重复分摊虚增成本")
        self.assertIn("钱工", by_emp)
        self.assertAlmostEqual(by_emp["钱工"]["total_ratio_pct"], 60.0, places=1)
        self.assertEqual(by_emp["钱工"]["anomaly_type"], "人工成本漏归集")

        self.cmd.add_ledger_entry(p1_id, {
            "entry_type": "实际成本", "category": "外协服务费",
            "amount": 500_000, "occurred_date": "2026-06-15", "service_period": "2025-11",
        })
        self.cmd.add_ledger_entry(p1_id, {
            "entry_type": "实际成本", "category": "自有员工成本",
            "amount": 500_000, "occurred_date": "2026-06-15", "service_period": "2026-06",
        })
        attr = self.query.get_project_attribution(p1_id, as_of=date(2026, 6, 30))
        fkeys = {f["finding_key"] for f in attr["findings"]}
        self.assertIn("cost:cross_period_distortion", fkeys)

    def test_05_case4_false_green_cash_ratio(self) -> None:
        """案例 4：确收 100 万、回款 95 万（95%），但合同 1000 万且成本已耗 75% -> 检出虚绿。"""
        p = self.cmd.create_project({
            "project_code": "FG-01", "name": "大型集成交付项目", "business_type": "系统集成类项目",
            "contract_amount": 10_000_000, "project_manager": "陈强",
            "status": "已立项执行", "data_as_of": "2026-06-30",
            "baseline": {"cost_items": {"自有员工成本": 8_000_000}, "planned_duration_days": 200},
        })
        pid = p["project"]["id"]
        self.cmd.add_ledger_entry(pid, {"entry_type": "实际成本", "category": "自有员工成本", "amount": 6_000_000, "occurred_date": "2026-06-10"})
        self.cmd.add_ledger_entry(pid, {"entry_type": "收入确认", "category": "阶段结算", "amount": 1_000_000, "occurred_date": "2026-06-10"})
        self.cmd.add_ledger_entry(pid, {"entry_type": "回款到账", "category": "合同回款", "amount": 950_000, "occurred_date": "2026-06-12"})

        attr = self.query.get_project_attribution(pid, as_of=date(2026, 6, 30))
        fkeys = {f["finding_key"] for f in attr["findings"]}
        self.assertIn("commercial:false_green_cash_ratio", fkeys)

    def test_06_case5_invoice_stall_and_impact_graph(self) -> None:
        """案例 5：发票停滞在客户审批中 >35 天 -> 检出 invoice:customer_stalled 并挂载影响图谱节点。"""
        p = self.cmd.create_project({
            "project_code": "INV-01", "name": "智慧政务二期", "business_type": "软件技术类项目",
            "contract_amount": 5_000_000, "project_manager": "刘洋",
            "status": "已立项执行", "data_as_of": "2026-06-15",
            "baseline": {
                "cost_items": {"自有员工成本": 3_500_000},
                "planned_duration_days": 180,
                "payment_plan": [{"name": "初验款", "planned_date": "2026-04-01", "amount": 2_000_000}],
            },
        })
        pid = p["project"]["id"]
        self.cmd.upsert_invoice_tracking(pid, {
            "invoice_no": "FP-2026-0088",
            "payment_milestone": "初验款",
            "invoice_date": "2026-04-10",
            "amount": 2_000_000,
            "customer_recipient": "客户财务王主任",
            "customer_flow_status": "客户审批中",
            "status_updated_at": "2026-04-20",
            "follow_up_owner": "刘洋",
        })

        attr = self.query.get_project_attribution(pid, as_of=date(2026, 6, 15))
        fkeys = {f["finding_key"] for f in attr["findings"]}
        self.assertIn("invoice:customer_stalled", fkeys)

        impact = self.query.get_project_impact_graph(pid, as_of=date(2026, 6, 15))
        path = next(p for p in impact["flow_paths"] if p["finding_key"] == "invoice:customer_stalled")
        self.assertEqual(path["activity"], "PM.08.06")
        self.assertTrue(any(row["source"]["table"] == "invoice_trackings" for row in path["evidence"]))

    def test_07_software_delivery_churn_unverified_progress_and_dead_inventory(self) -> None:
        """软件交付场景 2：连续两月 churn>=30% + 里程碑 80% 无佐证 + 未签合同先投入 50 万死存货。"""
        p = self.cmd.create_project({
            "project_code": "DEV-02", "name": "自研低代码平台定制", "business_type": "软件技术类项目",
            "contract_amount": 0, "project_manager": "周涛",
            "status": "商机筹备", "data_as_of": "2026-06-30",
            "baseline": {
                "cost_items": {"自有员工成本": 1_500_000},
                "planned_duration_days": 180,
                "milestones": [{"name": "核心功能开发", "planned_end": "2026-07-01", "progress_pct": 80, "status": "进行中"}],
            },
        })
        pid = p["project"]["id"]
        self.cmd.add_ledger_entry(pid, {
            "entry_type": "实际成本", "category": "自有员工成本",
            "amount": 500_000, "occurred_date": "2026-05-15", "allow_uninitiated": True,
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
                        work_date=f"{ym}-15", hours=40.0, work_content="核心模块开发",
                        allocated_cost=8000.0, review_status="已审核",
                    ), "测试")

        attr = self.query.get_project_attribution(pid, as_of=date(2026, 6, 30))
        fkeys = {f["finding_key"] for f in attr["findings"]}
        self.assertIn("inventory:uncontracted_cost", fkeys)
        self.assertIn("delivery:resource_churn_or_surge", fkeys)
        self.assertIn("schedule:unverified_progress", fkeys)

    def test_08_chain_d_stagnant_items_detection(self) -> None:
        """链条 D：连续 2 期以上未消除的红/橙灯风险检出为 stagnant_items。"""
        snap1 = {
            "id": 1, "snapshot_date": "2026-04-30", "rule_version": RULE_ENGINE_VERSION, "amount_scope": "cumulative",
            "metrics": {"actual_cost": 100, "eac_cost": 120, "eac_reliable": True, "cost_overrun_pct": 15.0,
                        "eac_overrun_pct": 20.0, "receivable": {"total_overdue_amount": 0}, "schedule": {"delay_ratio_pct": 0},
                        "overall_alert_level": "红", "target_cost": 100, "original_target_cost": 100},
            "findings": [{"finding_key": "cost:overrun", "risk_type": "成本超支", "title": "成本超支", "alert_level": "红", "impact_amount": 20}],
            "data_gaps": [],
        }
        snap2 = {**snap1, "id": 2, "snapshot_date": "2026-05-31"}
        diff = compare_snapshots(snap1, snap2, ordered_snapshots=[snap2, snap1])
        self.assertEqual(len(diff["stagnant_items"]), 1)
        self.assertEqual(diff["stagnant_items"][0]["stagnant_periods"], 2)
        self.assertIn("连续 2 期停滞", diff["stagnant_items"][0]["badge_label"])

    def test_09_excel_optional_columns_and_invoice_sheet_import(self) -> None:
        """Excel 可选列（关联项目群、业务归属期、核销状态）与发票流转台账 Sheet 无感导入。"""
        sheets = {
            "项目经营总表": [
                ["项目编号", "项目名称", "甲方单位", "业务类型", "项目经理", "合同金额(元)", "目标成本(元)", "关联项目群", "统计日期"],
                ["XM-XLS-01", "政务云二期集成", "某政务局", "系统集成类项目", "孙明", 8000000, 6400000, "政务云大群", "2026-06-30"],
            ],
            "经营台账流水": [
                ["项目编号", "台账类型", "成本科目", "金额(元)", "发生日期", "对应回款节点", "业务归属期", "核销状态"],
                ["XM-XLS-01", "实际成本", "外协服务费", 1200000, "2026-06-10", "", "2025-12", ""],
                ["XM-XLS-01", "回款到账", "合同回款", 2000000, "2026-05-15", "首付款", "", "业务已到账待核销"],
            ],
            "发票流转台账": [
                ["项目编号", "发票号", "对应回款节点", "开票日期", "开票金额(元)", "客户接收人", "客户流转状态", "状态更新日期", "跟进人"],
                ["XM-XLS-01", "FP-XLS-001", "进度款", "2026-04-01", 3000000, "李会计", "客户财务排款中", "2026-04-15", "孙明"],
            ],
        }
        content = write_xlsx_bytes(sheets)
        parsed = self.importer.parse_workbook("v3_optional_test.xlsx", content, operator="测试员")
        roles = {s["sheet_name"]: s["role"] for s in parsed["sheets"]}
        self.assertEqual(roles["发票流转台账"], "invoice_tracking")

        res = self.importer.confirm_import(
            parsed["draft_token"],
            data_as_of="2026-06-30",
            amount_unit="元",
            amount_scope="transaction",
            operator="测试员",
        )
        pid = res["projects"][0]["project_id"]
        detail = self.query.get_project_detail(pid, as_of=date(2026, 6, 30))
        self.assertEqual(detail["project"]["program_group"], "政务云大群")
        self.assertEqual(len(detail["invoices"]), 1)
        self.assertEqual(detail["invoices"][0]["invoice_no"], "FP-XLS-001")
        fkeys = {f["finding_key"] for f in detail["findings"]}
        self.assertIn("receivable:reconciliation_gap", fkeys)
        self.assertIn("cost:cross_period_distortion", fkeys)
        self.assertIn("invoice:customer_stalled", fkeys)

    def test_10_full_9sheet_grid_template_project_grid_and_invoice_role(self) -> None:
        """全套 9 表在线模板/项目导出、空白扩展表自动忽略与 SheetConfigInput(invoice_tracking) 验证。"""
        from pmp.api.routes.imports import SheetConfigInput

        cfg = SheetConfigInput(sheet_name="发票流转台账", role="invoice_tracking")
        self.assertEqual(cfg.role, "invoice_tracking")

        core_tpl = self.importer.get_template_grid(include_sample=True, scope="core")
        self.assertEqual(len(core_tpl), 4)

        full_tpl = self.importer.get_template_grid(include_sample=True, scope="full")
        self.assertEqual(len(full_tpl), 9)

        parsed = self.importer.parse_grid(full_tpl, filename="full_9sheet_demo.xlsx", operator="测试员")
        roles = {s["sheet_name"]: s["role"] for s in parsed["sheets"]}
        self.assertEqual(roles["合同与补充协议"], "contracts")
        self.assertEqual(roles["人工成本分摊"], "labor_allocation")
        self.assertEqual(roles["发票流转台账"], "invoice_tracking")
        self.assertEqual(roles["过程结算台账"], "process_settlement")
        self.assertEqual(roles["收支明细流水"], "ledger")

        confirmed = self.importer.confirm_import(
            parsed["draft_token"],
            data_as_of=date.today().isoformat(),
            amount_unit="元",
            amount_scope="cumulative",
            sheet_configs=[
                {"sheet_name": s["sheet_name"], "role": s["role"], "mapping": s["mapping"]}
                for s in parsed["sheets"]
            ],
            operator="测试员",
        )
        pid = confirmed["projects"][0]["project_id"]

        exported_full = self.importer.get_project_grid(pid, scope="full")
        self.assertEqual(len(exported_full["sheets"]), 9)
        self.assertGreaterEqual(len(exported_full["sheets"]["发票流转台账"]), 2)
        self.assertGreaterEqual(len(exported_full["sheets"]["合同与补充协议"]), 2)

        # 对空扩展表仅保留表头，parse_grid 应自动忽略空扩展表
        p2 = self.cmd.create_project({
            "project_code": "MIN-02",
            "name": "仅核心四表项目",
            "business_type": "系统运维项目",
            "contract_amount": 500000,
            "project_manager": "李工",
            "status": "已立项执行",
            "baseline": {"cost_items": {"自有员工成本": 300000}, "planned_duration_days": 90},
        })
        pid2 = p2["project"]["id"]
        min_grid = self.importer.get_project_grid(pid2, scope="full")
        self.assertEqual(len(min_grid["sheets"]), 9)
        self.assertEqual(len(min_grid["sheets"]["发票流转台账"]), 1)
        self.assertEqual(len(min_grid["sheets"]["过程结算台账"]), 1)

        parsed_min = self.importer.parse_grid(min_grid["sheets"], operator="测试员")
        parsed_min_names = {s["sheet_name"] for s in parsed_min["sheets"]}
        self.assertNotIn("发票流转台账", parsed_min_names)
        self.assertNotIn("过程结算台账", parsed_min_names)
        self.assertIn("项目经营总表", parsed_min_names)


if __name__ == "__main__":
    unittest.main()
