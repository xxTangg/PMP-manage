"""端到端架构重构验收测试（覆盖全部 13 个核心场景，使用隔离临时 SQLite 数据库与伪 Neo4j 客户端）。"""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path
from typing import Any, Dict, List, Optional
from unittest.mock import patch

from pmp.ai.investigation_tools import InvestigationToolRegistry
from pmp.ai.tools import AIToolRegistry
from pmp.ai.workflows import AIWorkflows
from pmp.application.analytics_query import AnalyticsQuery
from pmp.application.data_governance import DataGovernanceCoordinator
from pmp.application.entity_resolution_service import EntityResolutionService
from pmp.application.excel_import import ExcelImportService
from pmp.application.graph_kg_service import GraphKGService
from pmp.application.project_cmd import ProjectCommands
from pmp.application.risk_case_service import RiskCaseService
from pmp.infra.database import Database
from pmp.infra.neo4j_client import Neo4jConfig, Neo4jError


class _StatefulFakeNeo4jClient:
    """模拟可失步、可失败、可重建的 Neo4j 客户端（不触碰生产图库）。"""

    def __init__(self) -> None:
        self.enabled = True
        self.config = Neo4jConfig(
            http_url="http://localhost:17474",
            user="neo4j",
            password="test",
            allow_dynamic_cypher_on_community=True,
        )
        self.meta: Optional[Dict[str, Any]] = None
        self.project_ids: List[int] = []
        self.field_binding_count: int = 0
        self.contract_count: int = 0
        self.invoice_count: int = 0
        self.risk_case_count: int = 0
        self.key_rel_count: int = 0
        self.fail_writes: bool = False
        self.fail_reads: bool = False
        self.dynamic_cypher_calls: int = 0

    def probe_edition(self) -> Dict[str, Any]:
        return {"connected": not self.fail_reads, "edition": "community"}

    def ping(self) -> Dict[str, Any]:
        return {"enabled": self.enabled, "connected": not self.fail_reads}

    def run_readonly_cypher(self, cypher: str, params: Optional[Dict[str, Any]] = None) -> List[Dict[str, Any]]:
        if self.fail_reads:
            raise Neo4jError("模拟 Neo4j 读连接异常")
        if "PMPGraphMeta" in cypher and "p_cnt" in cypher:
            return [
                {
                    "meta": self.meta,
                    "p_cnt": len(self.project_ids),
                    "p_ids": list(self.project_ids),
                    "f_cnt": self.field_binding_count,
                    "c_cnt": self.contract_count,
                    "inv_cnt": self.invoice_count,
                    "rc_cnt": self.risk_case_count,
                    "key_rel_cnt": self.key_rel_count,
                }
            ]
        if "MATCH (p:Project {id: $project_id})" in cypher:
            pid = int((params or {}).get("project_id") or 0)
            if pid not in self.project_ids:
                return []
            return [{"id": pid, "name": f"Project {pid}", "project_code": f"P-{pid}"}]
        return []

    def run_guarded_readonly_cypher(
        self,
        cypher: str,
        *,
        max_limit: int = 100,
        max_hops: int = 6,
        timeout_sec: int = 10,
    ) -> List[Dict[str, Any]]:
        self.dynamic_cypher_calls += 1
        return [{"pid": pid} for pid in self.project_ids[:max_limit]]

    def run_cypher(self, cypher: str, params: Optional[Dict[str, Any]] = None) -> List[Dict[str, Any]]:
        if self.fail_writes:
            raise Neo4jError("模拟 Neo4j 写入失败")
        return []

    def run_batch(self, stmts: List[Any]) -> None:
        if self.fail_writes:
            raise Neo4jError("模拟 Neo4j 事务写入失败")
        for cypher, params in stmts:
            p = params or {}
            if "CREATE (:FieldBinding" in cypher:
                self.field_binding_count = len(p.get("rows") or [])
            elif "CREATE (:Project" in cypher:
                self.project_ids = sorted(int(r["id"]) for r in (p.get("rows") or []))
            elif "CREATE (:Contract" in cypher:
                self.contract_count = len(p.get("rows") or [])
            elif "CREATE (:Invoice" in cypher:
                self.invoice_count = len(p.get("rows") or [])
            elif "CREATE (:RiskCase" in cypher:
                self.risk_case_count = len(p.get("rows") or [])
            elif "FOR_CUSTOMER" in cypher:
                self.key_rel_count = max(1, len(p.get("rows") or []))
            elif "MERGE (m:PMPGraphMeta" in cypher and "data_revision" in p:
                self.meta = {
                    "app_scope": p.get("app_scope"),
                    "pmp_gen": p.get("pmp_gen"),
                    "dataset_id": p.get("dataset_id"),
                    "data_revision": p.get("data_revision"),
                    "schema_version": p.get("schema_version"),
                    "project_count": p.get("project_count"),
                    "project_identity_hash": p.get("project_identity_hash"),
                    "entity_digest_hash": p.get("entity_digest_hash"),
                    "source_fingerprint": p.get("source_fingerprint"),
                    "synced_at": p.get("synced_at"),
                }


class ArchitectureE2ERefactorTests(unittest.TestCase):
    """覆盖 13 项端到端架构验收场景。"""

    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.db_path = Path(self._tmp.name) / "test_pmp.db"
        self.db = Database(db_path=self.db_path)
        self.queries = AnalyticsQuery(self.db)
        self.fake_neo4j = _StatefulFakeNeo4jClient()
        self.graph_kg = GraphKGService(self.queries, client=self.fake_neo4j, read_client=self.fake_neo4j)
        self.cases = RiskCaseService(self.db, self.queries)
        self.governance = DataGovernanceCoordinator(
            db=self.db,
            cases=self.cases,
            graph_kg=None,
        )
        self.cases.governance = self.governance
        self.cmds = ProjectCommands(self.db, self.queries, governance=self.governance)
        self.importer = ExcelImportService(self.db, self.queries, upload_dir=str(Path(self._tmp.name) / "uploads"), governance=self.governance)
        self.ai_tools = AIToolRegistry(self.queries, graph_kg=self.graph_kg, cases=self.cases)
        self.inv_tools = InvestigationToolRegistry(self.queries, graph_kg=self.graph_kg, cases=self.cases)

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def _base_sheets(self, *, project_code: str = "XM-E2E-001", name: str = "架构重构验证项目") -> Dict[str, List[List[Any]]]:
        return {
            "项目经营总表": [
                ["项目编号", "项目名称", "甲方单位", "业务类型", "分支机构", "项目经理", "合同金额", "目标成本", "剩余完工成本(ETC)", "项目状态", "统计日期"],
                [project_code, name, "华东能源集团", "集成交付类项目", "华东分公司", "张工", 1000000, 700000, 200000, "在建实施", "2026-12-10"],
            ],
            "成本预算与实际": [
                ["项目编号", "项目名称", "成本科目", "目标预算", "实际成本", "入账状态", "发生日期"],
                [project_code, name, "自有人工", 300000, 150000, "财务已入账", "2026-11-15"],
                [project_code, name, "外协分包", 400000, 250000, "财务已入账", "2026-11-20"],
            ],
            "关键里程碑计划": [
                ["项目编号", "项目名称", "里程碑名称", "计划完成日", "实际完成日", "状态", "是否关键"],
                [project_code, name, "需求确认", "2026-09-30", "2026-09-28", "已完成", "是"],
                [project_code, name, "系统上线", "2026-11-30", "", "进行中", "是"],
            ],
            "回款计划与实收": [
                ["项目编号", "项目名称", "回款节点", "计划回款日", "计划回款金额", "实际回款金额", "实际回款日"],
                [project_code, name, "首付款", "2026-10-15", 300000, 300000, "2026-10-14"],
                [project_code, name, "验收款", "2026-11-01", 400000, 0, ""],
            ],
            "合同与补充协议": [
                ["项目编号", "项目名称", "合同编号", "合同类型", "合同名称", "对方单位", "合同金额", "签署日期", "合同状态"],
                [project_code, name, "HT-001", "主合同", "主合同", "华东能源集团", 1000000, "2026-09-01", "生效"],
            ],
            "人工成本分摊": [
                ["项目编号", "项目名称", "人员姓名", "岗位", "用工类型", "分摊年月", "投入工时", "分摊金额", "双签状态"],
                [project_code, name, "李工", "架构师", "自有", "2026-11", 160, 150000, "是"],
            ],
            "收支明细流水": [
                ["项目编号", "项目名称", "台账类型", "科目", "金额", "发生日期", "入账状态", "口径", "往来方", "凭证号", "摘要"],
                [project_code, name, "实际成本", "自有人工", 150000, "2026-11-15", "财务已入账", "transaction", "内部核算", "PZ-001", "11月自有人工"],
                [project_code, name, "实际成本", "外协分包", 250000, "2026-11-20", "财务已入账", "transaction", "中软外协", "PZ-002", "外协阶段款"],
                [project_code, name, "回款到账", "里程碑回款", 300000, "2026-10-14", "财务已入账", "transaction", "华东能源集团", "HK-001", "首付款到账"],
            ],
        }

    def _confirm_sheets(
        self,
        sheets: Dict[str, List[List[Any]]],
        *,
        data_as_of: str = "2026-12-10",
        amount_scope: str = "cumulative",
        edited_sheets: Optional[Dict[str, List[List[Any]]]] = None,
    ) -> Dict[str, Any]:
        draft = self.importer.parse_grid(sheets, filename="test_grid.xlsx", operator="测试员")
        sheet_configs = [
            {
                "sheet_name": s["sheet_name"],
                "role": s["role"],
                "amount_unit": s.get("amount_unit") or "元",
                "mapping": s.get("mapping") or {},
            }
            for s in draft["sheets"]
        ]
        return self.importer.confirm_import(
            draft_token=draft["draft_token"],
            data_as_of=data_as_of,
            amount_unit="元",
            amount_scope=amount_scope,
            data_source_trust=(draft.get("data_source_trust_options") or [""])[0],
            sheet_configs=sheet_configs,
            edited_sheets=edited_sheets,
            operator="测试员",
        )

    def test_01_and_02_duplicate_import_and_export_reimport_idempotency(self) -> None:
        """场景 1 & 2：原始数据重复导入 + 导出后无修改重新导入，业务事实与指标零变化。"""
        res1 = self._confirm_sheets(self._base_sheets())
        pid = int(res1["projects"][0]["project_id"])
        d1 = self.queries.get_project_detail(pid)

        # 场景 1：原样重复导入一次
        self._confirm_sheets(self._base_sheets())
        d2 = self.queries.get_project_detail(pid)
        self.assertEqual(d1["metrics"]["contract_amount"], d2["metrics"]["contract_amount"])
        self.assertEqual(d1["metrics"]["actual_cost"], d2["metrics"]["actual_cost"])
        self.assertEqual(d1["metrics"]["received_amount"], d2["metrics"]["received_amount"])
        self.assertEqual(len(d1["ledgers"]), len(d2["ledgers"]))
        self.assertEqual(len(d1["snapshots"]), len(d2["snapshots"]))

        # 场景 2：导出后不做修改直接重新导入
        exported = self.importer.get_project_grid(pid, scope="full")
        self._confirm_sheets(exported["sheets"], data_as_of="2026-12-10", amount_scope="transaction")
        d3 = self.queries.get_project_detail(pid)
        self.assertEqual(d1["metrics"]["contract_amount"], d3["metrics"]["contract_amount"])
        self.assertEqual(d1["metrics"]["actual_cost"], d3["metrics"]["actual_cost"])
        self.assertEqual(d1["metrics"]["received_amount"], d3["metrics"]["received_amount"])
        self.assertEqual(d1["metrics"]["estimated_margin_rate"], d3["metrics"]["estimated_margin_rate"])
        self.assertEqual(len(d1["ledgers"]), len(d3["ledgers"]))
        self.assertEqual(len(d1["snapshots"]), len(d3["snapshots"]))

    def test_03_ledger_add_edit_delete_diff_void(self) -> None:
        """场景 3：流水记录新增、修改、删除（含在线表格删行/改行 diff-void）。"""
        res = self._confirm_sheets(self._base_sheets())
        pid = int(res["projects"][0]["project_id"])

        # 新增一笔流水
        self.cmds.add_ledger_entry(
            pid,
            {
                "entry_type": "实际成本",
                "category": "其他直接费(差旅/招待/交通)",
                "amount": 10000,
                "occurred_date": "2026-12-05",
                "accounting_status": "财务已入账",
                "voucher_no": "PZ-003",
                "description": "现场差旅",
                "operator": "测试员",
            },
        )
        d_added = self.queries.get_project_detail(pid)
        self.assertEqual(d_added["metrics"]["actual_cost"], 410000.0)

        # 导出后删除 PZ-003、修改 PZ-002 金额 250000 -> 260000
        exported = self.importer.get_project_grid(pid, scope="full")
        ledger_rows = exported["sheets"]["收支明细流水"]
        hdr = ledger_rows[0]
        v_idx = hdr.index("凭证号")
        amt_idx = hdr.index("金额(元)") if "金额(元)" in hdr else hdr.index("金额")
        new_rows = [hdr]
        for row in ledger_rows[1:]:
            if row[v_idx] == "PZ-003":
                continue
            if row[v_idx] == "PZ-002":
                row = list(row)
                row[amt_idx] = 260000
            new_rows.append(row)
        exported["sheets"]["收支明细流水"] = new_rows
        self._confirm_sheets(
            exported["sheets"],
            data_as_of="2026-12-10",
            amount_scope="transaction",
            edited_sheets={"收支明细流水": new_rows},
        )

        d_after = self.queries.get_project_detail(pid)
        self.assertEqual(d_after["metrics"]["actual_cost"], 410000.0)
        active_vouchers = {r["voucher_no"] for r in d_after["ledgers"] if not r.get("is_voided")}
        self.assertEqual(active_vouchers, {"PZ-001", "PZ-002", "HK-001"})

    def test_04_cumulative_and_transaction_mixed_import(self) -> None:
        """场景 4：累计数据与流水数据混合导入不重复计账。"""
        sheets = self._base_sheets()
        res = self._confirm_sheets(sheets, amount_scope="cumulative")
        pid = int(res["projects"][0]["project_id"])
        d = self.queries.get_project_detail(pid)
        self.assertEqual(d["metrics"]["actual_cost"], 400000.0)
        self.assertEqual(d["metrics"]["received_amount"], 300000.0)

    def test_05_main_and_supplemental_contract_changes(self) -> None:
        """场景 5：主合同及补充协议变更同步更新合同额、毛利率与应收口径。"""
        res = self._confirm_sheets(self._base_sheets())
        pid = int(res["projects"][0]["project_id"])

        self.cmds.upsert_contract(
            pid,
            {
                "contract_no": "HT-001-SUP1",
                "contract_type": "补充协议",
                "title": "一期增补协议",
                "counterparty": "华东能源集团",
                "amount": 200000,
                "signed_date": "2026-12-01",
                "status": "生效",
                "operator": "测试员",
            },
        )
        d = self.queries.get_project_detail(pid)
        self.assertEqual(d["project"]["contract_amount"], 1200000.0)
        self.assertEqual(d["metrics"]["contract_amount"], 1200000.0)
        self.assertEqual(d["metrics"]["estimated_margin_rate"], 50.0)

    def test_06_labor_vs_financial_cost_crosscheck(self) -> None:
        """场景 6：人工成本（工时/分摊）与财务成本交叉校验，差异显式暴露。"""
        sheets = self._base_sheets()
        sheets["人工成本分摊"][1][7] = 180000
        res = self._confirm_sheets(sheets)
        pid = int(res["projects"][0]["project_id"])
        trace = self.queries.get_project_cost_trace(pid)
        self.assertIsNotNone(trace)
        d = self.queries.get_project_detail(pid)
        self.assertEqual(d["metrics"]["actual_cost"], 400000.0)

    def test_07_and_08_closeout_status_and_multi_entry_governance(self) -> None:
        """场景 7 & 8：项目决算与状态变更 + 多入口修改经数据治理层递增修订号。"""
        res = self._confirm_sheets(self._base_sheets())
        pid = int(res["projects"][0]["project_id"])
        rev_before = self.db.get_source_version()["data_revision"]

        self.cmds.update_settlement(
            pid,
            {
                "pre_acceptance_status": "已完成",
                "pre_acceptance_date": "2026-12-01",
                "final_acceptance_status": "已完成",
                "final_acceptance_date": "2026-12-08",
                "settlement_status": "已完成",
                "settlement_completed_date": "2026-12-10",
                "final_revenue": 1000000,
                "final_cost": 450000,
                "final_profit": 550000,
                "final_margin_rate": 55.0,
                "abnormal_close_approved": True,
                "operator": "测试员",
            },
        )
        rev_after_cmd = self.db.get_source_version()["data_revision"]
        self.assertGreater(rev_after_cmd, rev_before)

        self.cmds.update_project_profile(pid, {"satisfaction_score": 4.8, "operator": "测试员"})
        rev_after_profile = self.db.get_source_version()["data_revision"]
        self.assertGreater(rev_after_profile, rev_after_cmd)
        d = self.queries.get_project_detail(pid)
        self.assertEqual(d["project"]["satisfaction_score"], 4.8)

    def test_09_transaction_rollback_on_failure(self) -> None:
        """场景 9：写入失败后事务完整回滚，不留半截脏数据。"""
        res = self._confirm_sheets(self._base_sheets())
        pid = int(res["projects"][0]["project_id"])
        rev_before = self.db.get_source_version()["data_revision"]
        cnt_before = len(self.queries.get_project_detail(pid)["ledgers"])

        with patch.object(self.governance, "record_in_tx", side_effect=RuntimeError("模拟事务中断")):
            with self.assertRaises(RuntimeError):
                self.cmds.add_ledger_entry(
                    pid,
                    {
                        "entry_type": "实际成本",
                        "category": "其他直接费(差旅/招待/交通)",
                        "amount": 99999,
                        "occurred_date": "2026-12-10",
                        "voucher_no": "PZ-ROLLBACK",
                        "operator": "测试员",
                    },
                )
        self.assertEqual(self.db.get_source_version()["data_revision"], rev_before)
        self.assertEqual(len(self.queries.get_project_detail(pid)["ledgers"]), cnt_before)

    def test_10_neo4j_stale_fail_block_and_rebuild(self) -> None:
        """场景 10：Neo4j 失步、同步失败时禁止参与查询并降级 SQLite；重建后恢复。"""
        res = self._confirm_sheets(self._base_sheets())
        pid = int(res["projects"][0]["project_id"])

        st = self.graph_kg.check_sync_consistency()
        self.assertFalse(st["in_sync"])
        with self.assertRaises(Neo4jError):
            self.graph_kg.query_project_loss_attribution(pid)

        ai_res = self.ai_tools.execute("graph_loss_attribution", {"project_id": pid})
        self.assertTrue(ai_res.get("graph_blocked"))

        inv_res = self.inv_tools.execute(
            "query_cypher_readonly",
            {"cypher": "MATCH (p:Project) RETURN p.id LIMIT 5", "reason": "测试门禁"},
        )
        self.assertFalse(inv_res.get("ok"))
        self.assertTrue(inv_res.get("graph_blocked"))
        self.assertEqual(self.fake_neo4j.dynamic_cypher_calls, 0)

        net = self.graph_kg.query_project_entity_network(pid)
        self.assertEqual(net.get("source"), "sqlite_fallback")

        self.fake_neo4j.fail_writes = True
        with self.assertRaises(Neo4jError):
            self.graph_kg.sync_all()
        self.assertEqual(self.graph_kg.check_sync_consistency()["sync_state"], "failed")

        self.fake_neo4j.fail_writes = False
        sync_out = self.graph_kg.sync_all()
        self.assertTrue(sync_out["ok"])
        self.assertEqual(self.graph_kg.check_sync_consistency()["sync_state"], "in_sync")

        inv_ok = self.inv_tools.execute(
            "query_cypher_readonly",
            {"cypher": "MATCH (p:Project) RETURN p.id LIMIT 5", "reason": "重建后验证"},
        )
        self.assertTrue(inv_ok.get("ok"))
        self.assertGreater(self.fake_neo4j.dynamic_cypher_calls, 0)

    def test_11_live_findings_vs_risk_case_linking(self) -> None:
        """场景 11：实时风险诊断与历史工单状态关联（不强求 1:1 数量相等，支持只读 list_cases）。"""
        res = self._confirm_sheets(self._base_sheets())
        pid = int(res["projects"][0]["project_id"])
        self.cases.sync_cases(project_id=pid)

        rev_before = self.db.get_source_version()["data_revision"]
        listed = self.cases.list_cases(project_id=pid)
        self.assertEqual(self.db.get_source_version()["data_revision"], rev_before)
        self.assertGreaterEqual(len(listed["items"]), 1)

        sheets = self._base_sheets()
        sheets["回款计划与实收"][2][5] = 400000
        sheets["回款计划与实收"][2][6] = "2026-12-09"
        sheets["收支明细流水"].append(
            ["XM-E2E-001", "架构重构验证项目", "回款到账", "里程碑回款", 400000, "2026-12-09", "财务已入账", "transaction", "华东能源集团", "HK-002", "验收款到账"]
        )
        self._confirm_sheets(sheets)
        listed_after = self.cases.list_cases(project_id=pid)
        self.assertGreaterEqual(len(listed_after["items"]), 1)

    def test_12_and_13_cross_page_consistency_and_ai_evidence_chain(self) -> None:
        """场景 12 & 13：跨页面指标一致性 + AI 归因证据链一致性。"""
        res = self._confirm_sheets(self._base_sheets())
        pid = int(res["projects"][0]["project_id"])

        dash = self.queries.get_dashboard()
        listed = self.queries.list_projects()
        detail = self.queries.get_project_detail(pid)
        calc = self.inv_tools.execute("calculate_project_metrics", {"scope": "project", "project_id": pid})
        packet = self.inv_tools.build_compact_project_packet(pid)

        self.assertEqual(dash["kpi"]["total_contract_amount"], detail["metrics"]["contract_amount"])
        self.assertEqual(listed[0]["metrics"]["actual_cost"], detail["metrics"]["actual_cost"])
        self.assertEqual(calc["metrics"]["estimated_margin_rate"], detail["metrics"]["estimated_margin_rate"])
        self.assertEqual(packet["metrics"]["received_amount"], detail["metrics"]["received_amount"])
        self.assertTrue(packet.get("graph_blocked"))
        self.assertNotIn("graph_summary", packet)

    def test_14_online_grid_delete_without_edited_sheets_and_invoice_void(self) -> None:
        """回归场景 14：在线改表不经预览二次编辑直接删行（含流水与发票）也能正确 diff-void。"""
        sheets = self._base_sheets()
        sheets["发票流转台账"] = [
            ["项目编号", "发票号", "对应回款节点", "开票日期", "开票金额(元)", "客户接收人", "客户流转状态", "跟进人", "备注"],
            ["XM-E2E-001", "INV-001", "首付款", "2026-10-10", 300000, "客户财务", "已核销", "张工", ""],
            ["XM-E2E-001", "INV-002", "验收款", "2026-11-05", 400000, "客户财务", "客户审批中", "张工", ""],
        ]
        res = self._confirm_sheets(sheets)
        pid = int(res["projects"][0]["project_id"])
        d1 = self.queries.get_project_detail(pid)
        self.assertEqual(len(d1["invoices"]), 2)

        # 在线表格直接删除 PZ-002 和 INV-002，不传 edited_sheets
        exported = self.importer.get_project_grid(pid, scope="full")
        exported["sheets"]["收支明细流水"] = [
            row for i, row in enumerate(exported["sheets"]["收支明细流水"])
            if i == 0 or "PZ-002" not in row
        ]
        exported["sheets"]["发票流转台账"] = [
            row for i, row in enumerate(exported["sheets"]["发票流转台账"])
            if i == 0 or "INV-002" not in row
        ]
        self._confirm_sheets(exported["sheets"], data_as_of="2026-12-10", amount_scope="transaction", edited_sheets=None)

        d2 = self.queries.get_project_detail(pid)
        self.assertEqual(d2["metrics"]["actual_cost"], 150000.0)
        self.assertEqual([inv["invoice_no"] for inv in d2["invoices"]], ["INV-001"])

    def test_15_program_group_consolidation_uses_unified_contract_amount(self) -> None:
        """回归场景 15：项目详情页项目群合并口径与驾驶舱/项目群汇总完全一致（均按有效合同额）。"""
        s1 = self._base_sheets(project_code="XM-GRP-1", name="华东群一期")
        s1["项目经营总表"][0].append("项目群")
        s1["项目经营总表"][1].append("华东能源群")
        s2 = self._base_sheets(project_code="XM-GRP-2", name="华东群二期")
        s2["项目经营总表"][0].append("项目群")
        s2["项目经营总表"][1].append("华东能源群")
        s2["合同与补充协议"][1][2] = "HT-002"
        p1 = int(self._confirm_sheets(s1)["projects"][0]["project_id"])
        p2 = int(self._confirm_sheets(s2)["projects"][0]["project_id"])

        # 模拟历史脏数据：projects.contract_amount 与合同表不一致（主合同 100万 + 补充协议 20万 = 120万）
        self.cmds.upsert_contract(
            p2,
            {
                "contract_no": "HT-002-SUP",
                "contract_type": "补充协议",
                "title": "二期增补",
                "counterparty": "华东能源集团",
                "amount": 200000,
                "signed_date": "2026-12-01",
                "status": "生效",
                "operator": "测试员",
            },
        )
        with self.db.transaction() as conn:
            conn.execute("UPDATE projects SET contract_amount = 1000000 WHERE id = ?", (p2,))

        detail_p1 = self.queries.get_project_detail(p1)
        pg_margin_from_detail = detail_p1["attribution"]["profit_and_cost"]["program_group_margin_pct"]
        pg_from_portfolio = self.queries.get_program_group_consolidation("华东能源群")
        self.assertEqual(pg_from_portfolio["group_contract_amount"], 2200000.0)
        self.assertEqual(pg_margin_from_detail, pg_from_portfolio["group_margin_rate_pct"])

    def test_16_entity_create_and_field_def_bump_revision(self) -> None:
        """回归场景 16：实体建档与动态字段定义变更均递增全局 data_revision。"""
        er = EntityResolutionService(self.db)
        rev0 = self.db.get_source_version()["data_revision"]
        er.resolve_or_create_entity("Customer", "新接入能源客户有限公司", operator="测试员")
        rev1 = self.db.get_source_version()["data_revision"]
        self.assertGreater(rev1, rev0)

        self.cmds.create_field_definition(
            {"field_key": "custom_region", "label": "所属区域", "field_type": "text", "operator": "测试员"}
        )
        rev2 = self.db.get_source_version()["data_revision"]
        self.assertGreater(rev2, rev1)

    def test_17_ai_workflows_explicit_graph_blocked_marker(self) -> None:
        """回归场景 17：Neo4j 失步时 AIWorkflows 显式返回 graph_blocked 降级标记而非静默 None。"""
        res = self._confirm_sheets(self._base_sheets())
        pid = int(res["projects"][0]["project_id"])
        wf = AIWorkflows(self.queries, graph_kg=self.graph_kg, cases=self.cases, governance=self.governance)
        ev = wf._safe_project_graph_evidence(pid)
        self.assertIsInstance(ev, dict)
        self.assertTrue(ev.get("graph_blocked"))
        self.assertIn("SQLite", ev.get("fallback", ""))


if __name__ == "__main__":
    unittest.main()
