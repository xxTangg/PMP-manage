"""P1 自动化验收测试：业务事实与事件入图、关联可信状态、实体治理与同名防误合并、导入冲突检测与幂等防重。"""

from __future__ import annotations

import os
import tempfile
import unittest
from datetime import date

from pmp.application.analytics_query import AnalyticsQuery
from pmp.application.entity_resolution_service import EntityResolutionService
from pmp.application.excel_import import ExcelImportService
from pmp.application.graph_kg_service import GraphKGService
from pmp.domain.models import (
    BaselinePlan,
    ChangeAndRiskRecord,
    Contract,
    CostAndCashLedger,
    Project,
    SettlementAndCloseout,
)
from pmp.infra.database import Database
from pmp.infra.repos import BaselineRepo, ChangeRiskRepo, ContractRepo, LedgerRepo, ProjectRepo, SettlementRepo


class _FakeNeo4j:
    def __init__(self) -> None:
        self.writes = []

    def is_enabled(self) -> bool:
        return True

    def ping(self):
        return {"ok": True, "uri": "bolt://fake:7687", "database": "neo4j"}

    def run_write_batch(self, statements):
        self.writes.extend(statements)
        return len(statements)

    def run_read(self, cypher, params=None):
        return []


class TestP1FactsEntitiesAndImport(unittest.TestCase):
    def setUp(self) -> None:
        self.tmpdir = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self.tmpdir.name, "p1_test.db")
        self.db = Database(self.db_path)
        self.db.init_schema()
        self.queries = AnalyticsQuery(self.db)
        self.fake_neo4j = _FakeNeo4j()
        self.graph_kg = GraphKGService(self.queries, self.fake_neo4j)
        self.entity_res = EntityResolutionService(self.db)
        self.imports = ExcelImportService(self.db, self.queries, upload_dir=os.path.join(self.tmpdir.name, "uploads"))

    def tearDown(self) -> None:
        self.tmpdir.cleanup()

    def _seed_ambiguous_receipt_project(self) -> int:
        with self.db.transaction() as conn:
            proj = ProjectRepo.create(
                conn,
                Project(
                    id=None,
                    project_code="P1-AMB-01",
                    name="多回款模糊归属测试项目",
                    customer_name="华东电力集团",
                    source="集团外项目",
                    decision_type="非战略性项目",
                    business_type="软件技术类项目",
                    contract_amount=3000000.0,
                    scale_level="中型",
                    target_margin_rate=30.0,
                    project_manager="王明",
                    branch="华东分公司",
                    status="已立项执行",
                    data_as_of="2026-06-30",
                ),
                "tester",
                "seed",
            )
            BaselineRepo.create_version(
                conn,
                BaselinePlan(
                    id=None,
                    project_id=proj.id,
                    version=1,
                    is_current=True,
                    total_target_cost=2100000.0,
                    labor_budget=1200000.0,
                    subcontract_budget=600000.0,
                    procurement_budget=200000.0,
                    travel_special_budget=50000.0,
                    indirect_tax_budget=50000.0,
                    planned_duration_days=180,
                    actual_elapsed_days=120,
                    milestones=[
                        {"name": "初验里程碑", "planned_end": "2026-04-30", "actual_end": "2026-05-05", "status": "已完成", "is_key": True},
                        {"name": "终验里程碑", "planned_end": "2026-08-30", "actual_end": "", "status": "进行中", "is_key": True},
                    ],
                    payment_plan=[
                        {"name": "初验款", "planned_date": "2026-05-15", "amount": 1500000.0, "received_amount": 0.0, "precondition_milestone": "初验里程碑"},
                        {"name": "终验款", "planned_date": "2026-09-15", "amount": 1500000.0, "received_amount": 0.0, "precondition_milestone": "终验里程碑"},
                    ],
                ),
                "tester",
            )
            ContractRepo.upsert(
                conn,
                Contract(
                    id=None,
                    project_id=proj.id,
                    contract_no="HT-AMB-001",
                    contract_type="主合同",
                    title="主合同",
                    counterparty="华东电力集团",
                    amount=3000000.0,
                    signed_date="2026-01-10",
                    status="已生效",
                ),
                "tester",
            )
            # 3 笔模糊回款：均未指明对应哪一个回款节点
            for idx, (dt, amt) in enumerate([("2026-03-10", 400000.0), ("2026-05-20", 500000.0), ("2026-06-15", 300000.0)], 1):
                LedgerRepo.create(
                    conn,
                    CostAndCashLedger(
                        id=None,
                        project_id=proj.id,
                        entry_type="实际回款",
                        category="银行回款",
                        amount=amt,
                        occurred_date=dt,
                        payment_milestone="",
                        description=f"客户分批汇款#{idx}",
                        amount_scope="transaction",
                    ),
                    "tester",
                )
            ChangeRiskRepo.create(
                conn,
                ChangeAndRiskRecord(
                    id=None,
                    project_id=proj.id,
                    record_type="变更申请",
                    change_level="较大变更",
                    category="范围",
                    title="接口扩容变更",
                    description="新增 4 个调度接口",
                    approval_status="已批准",
                    occurred_date="2026-04-15",
                ),
                "tester",
            )
            SettlementRepo.upsert(
                conn,
                proj.id,
                {"pre_acceptance_status": "已通过", "pre_acceptance_date": "2026-05-05"},
                "tester",
                "seed",
            )
        return proj.id

    def test_p1_1_and_p1_2_ambiguous_receipts_and_link_lifecycle(self) -> None:
        pid = self._seed_ambiguous_receipt_project()

        # 1) 验证新事实节点进入图谱，且模糊回款不得编造已确认归属边
        payload = self.graph_kg.build_sync_payload()
        self.assertGreaterEqual(len(payload["payment_nodes"]), 2)
        self.assertGreaterEqual(len(payload["milestones"]), 2)
        self.assertGreaterEqual(len(payload["acceptance_events"]), 1)
        self.assertGreaterEqual(len(payload["change_approvals"]), 1)
        self.assertGreaterEqual(len(payload["ledger_events"]), 3)
        sample_evt = payload["ledger_events"][0]
        for key in ("source_table", "source_id", "event_date", "status", "evidence_locator"):
            self.assertIn(key, sample_evt)
        # 1 合同 + 3 笔无节点标识回款 + 2 个回款节点 => 不得凭空生成 verified_payment_links
        self.assertEqual(len(payload["verified_payment_links"]), 0)

        # 2) list_project_links 应将 3 笔回款列为尚未关联
        links_info = self.entity_res.list_project_links(pid)
        self.assertEqual(len(links_info["unlinked_items"]), 3)
        self.assertTrue(all(it["trust_state"] == "尚未关联" for it in links_info["unlinked_items"]))

        # 3) 人工确认其中 1 笔回款归属到「初验款」-> 数据版本递增，图谱同步载荷出现 MAPS_TO_PAYMENT_NODE
        rev_before = self.db.get_source_version()["data_revision"]
        target_ledger_id = links_info["unlinked_items"][0]["source_id"]
        target_node_key = links_info["unlinked_items"][0]["candidate_payment_nodes"][0]["node_key"]
        confirmed = self.entity_res.confirm_or_upsert_link(
            project_id=pid,
            src_type="ledger",
            src_id=str(target_ledger_id),
            rel_type="MAPS_TO_PAYMENT_NODE",
            dst_type="payment_node",
            dst_id=target_node_key,
            trust_state="已明确关联",
            relation_semantics="verified_dependency",
            evidence_ref="银行回单#20260310",
            confirmed_by="财务复核员",
        )
        self.assertEqual(confirmed["trust_state"], "已明确关联")
        self.assertGreater(self.db.get_source_version()["data_revision"], rev_before)

        payload_after = self.graph_kg.build_sync_payload()
        self.assertEqual(len(payload_after["verified_payment_links"]), 1)
        self.assertEqual(payload_after["verified_payment_links"][0]["relation_semantics"], "verified_dependency")

        # 4) 撤回/改判为「存在冲突」后，已确认边消失
        revoked = self.entity_res.update_link_state(
            link_id=confirmed["id"],
            trust_state="存在冲突",
            note="客户对账单认为该笔款对应预付款",
            operator="财务复核员",
        )
        self.assertEqual(revoked["trust_state"], "存在冲突")
        payload_revoked = self.graph_kg.build_sync_payload()
        self.assertEqual(len(payload_revoked["verified_payment_links"]), 0)

    def test_p1_3_homonym_person_isolation_merge_split_undo(self) -> None:
        # 同名不同分支/用工类型的「张伟」不得自动合并
        p1 = self.entity_res.resolve_or_create_entity(
            entity_type="Person",
            name="张伟",
            branch="华东分公司",
            staff_type="自有人员",
            operator="tester",
        )
        p2 = self.entity_res.resolve_or_create_entity(
            entity_type="Person",
            name="张伟",
            branch="华北分公司",
            staff_type="外协人员",
            operator="tester",
        )
        self.assertNotEqual(p1["id"], p2["id"])
        self.assertTrue(p2["homonym_warning"])
        self.assertIn(p1["id"], p2["homonym_candidate_ids"])

        # 别名登记 + 手工合并 + 撤销 + 拆分 + 审计留痕
        alias = self.entity_res.register_alias(
            canonical_entity_id=p1["id"],
            alias_name="张伟(华东)",
            context_branch="华东分公司",
            context_staff_type="自有人员",
            operator="tester",
        )
        self.assertEqual(alias["alias_name"], "张伟(华东)")

        merged = self.entity_res.confirm_merge(
            source_entity_id=p2["id"],
            target_entity_id=p1["id"],
            reason="测试确认合并",
            operator="admin",
        )
        self.assertEqual(merged["source_entity_id"], p2["id"])
        self.assertEqual(merged["status"], "merged")

        # 撤销合并
        undone = self.entity_res.undo_resolution(merged["audit_id"], operator="admin")
        self.assertEqual(undone["original_action"], "confirm_merge")
        listing = self.entity_res.list_entities(entity_type="Person", include_merged=False)
        active_ids = {e["id"] for e in listing["items"]}
        self.assertIn(p1["id"], active_ids)
        self.assertIn(p2["id"], active_ids)
        self.assertGreaterEqual(len(listing["homonym_groups"]), 1)

        # 拆分实体
        split_res = self.entity_res.split_entity(
            canonical_entity_id=p1["id"],
            alias_name="张伟(华东)",
            new_branch="华东分公司",
            new_staff_type="外协人员",
            reason="确认拆分",
            operator="admin",
        )
        self.assertNotEqual(split_res["new_entity_id"], p1["id"])
        audits = self.entity_res.list_audits(limit=20)
        actions = {a["action"] for a in audits}
        self.assertTrue({"confirm_merge", "undo", "split_entity"}.issubset(actions))

    def test_p1_4_import_conflicts_and_idempotency(self) -> None:
        sheets = {
            "项目经营总表": [
                ["项目编号", "项目名称", "甲方单位", "业务类型", "所属分支机构", "项目经理", "合同金额(元)", "目标毛利率(%)", "目标成本(元)", "累计实际成本", "统计日期"],
                ["XM-P1-01", "P1幂等测试项目", "测试客户", "软件技术类项目", "华东分公司", "陈工", 500, 30, 350000, 400000, "2026-06-30"],
            ],
            "成本预算与实际": [
                ["项目编号", "成本科目", "目标预算", "实际成本"],
                ["XM-P1-01", "自有员工成本", 200000, 180000],
                ["XM-P1-01", "自有员工成本", 200000, 180000],  # 重复行
                ["XM-P1-01", "外协服务费", 150000, 100000],
            ],
            "人工成本分摊": [
                ["项目编号", "人员姓名", "岗位", "人员类别", "分摊年月", "投入工时", "分摊比例%", "分摊金额", "双签状态", "报送日期"],
                ["XM-P1-01", "李强", "开发", "自有人员", "2026-06", 160, 100, 25000, "是", "2026-06-30"],
                ["XM-P1-01", "李强", "外协测试", "外协人员", "2026-06", 120, 100, 18000, "否", "2026-06-30"],
            ],
            "合同与补充协议": [
                ["项目编号", "合同编号", "合同类型", "合同名称", "对方单位", "合同金额(元)", "签署日期", "合同状态"],
                ["XM-P1-01", "HT-P1-01", "主合同", "测试主合同", "测试客户", 500000, "2026-01-10", "已生效"],
            ],
            "回款计划与实收": [
                ["项目编号", "回款节点", "计划回款日期", "计划回款金额", "实际回款金额", "实际回款日期", "合同编号"],
                ["XM-P1-01", "首付款", "2026-02-01", 200000, 200000, "2026-02-10", "HT-MISSING-99"],
            ],
            "过程结算台账": [
                ["项目编号", "结算阶段", "结算期间", "申报结算金额", "审核确认金额", "审减金额", "结算日期"],
                ["XM-P1-01", "初验结算", "2026-06", 250000, 250000, 0, "2026-06-28"],
            ],
        }

        draft1 = self.imports.parse_grid(sheets, filename="p1_conflict.xlsx", operator="tester")
        categories = {c["category"] for c in draft1["row_conflicts"]}
        self.assertIn("duplicate_row", categories)
        self.assertIn("homonym_person", categories)
        self.assertIn("unit_or_date_anomaly", categories)
        self.assertIn("cross_sheet_mismatch", categories)
        self.assertIn("reconciliation_diff", categories)
        dup_conflict = next(c for c in draft1["row_conflicts"] if c["category"] == "duplicate_row")
        self.assertEqual(dup_conflict["sheet_name"], "成本预算与实际")
        self.assertIsNotNone(dup_conflict["row_index"])

        # 幂等导入验收：同一份干净表格连续导入两次，流水、人工分摊、过程结算均不双计
        clean_sheets = {
            "项目经营总表": [
                ["项目编号", "项目名称", "甲方单位", "业务类型", "所属分支机构", "项目经理", "合同金额(元)", "目标毛利率(%)", "目标成本(元)", "统计日期"],
                ["XM-P1-IDEM", "幂等校验项目", "测试客户", "软件技术类项目", "华东分公司", "陈工", 1000000, 30, 700000, "2026-06-30"],
            ],
            "成本预算与实际": [
                ["项目编号", "成本科目", "目标预算", "实际成本"],
                ["XM-P1-IDEM", "自有员工成本", 400000, 320000],
                ["XM-P1-IDEM", "外协服务费", 300000, 280000],
            ],
            "人工成本分摊": [
                ["项目编号", "人员姓名", "岗位", "人员类别", "分摊年月", "投入工时", "分摊比例%", "分摊金额", "双签状态", "报送日期"],
                ["XM-P1-IDEM", "赵敏", "开发", "自有人员", "2026-06", 160, 100, 30000, "是", "2026-06-30"],
            ],
            "过程结算台账": [
                ["项目编号", "结算阶段", "结算期间", "申报结算金额", "审核确认金额", "审减金额", "结算日期"],
                ["XM-P1-IDEM", "初验结算", "2026-06", 500000, 500000, 0, "2026-06-28"],
            ],
        }
        d1 = self.imports.parse_grid(clean_sheets, filename="idem_1.xlsx", operator="tester")
        r1 = self.imports.confirm_import(d1["draft_token"], data_as_of="2026-06-30", amount_unit="元", amount_scope="cumulative", operator="tester")
        pid = r1["projects"][0]["project_id"]

        with self.db.read_session() as conn:
            ledger_cnt_1 = conn.execute("SELECT COUNT(*) FROM cost_and_cash_ledger WHERE project_id = ? AND is_voided = 0", (pid,)).fetchone()[0]
            labor_cnt_1 = conn.execute("SELECT COUNT(*) FROM labor_allocations WHERE project_id = ?", (pid,)).fetchone()[0]
            sett_cnt_1 = conn.execute("SELECT COUNT(*) FROM process_settlements WHERE project_id = ? AND is_voided = 0", (pid,)).fetchone()[0]

        # 第二次重复导入完全相同的台账
        d2 = self.imports.parse_grid(clean_sheets, filename="idem_2.xlsx", operator="tester")
        self.imports.confirm_import(d2["draft_token"], data_as_of="2026-06-30", amount_unit="元", amount_scope="cumulative", operator="tester")

        with self.db.read_session() as conn:
            ledger_cnt_2 = conn.execute("SELECT COUNT(*) FROM cost_and_cash_ledger WHERE project_id = ? AND is_voided = 0", (pid,)).fetchone()[0]
            labor_cnt_2 = conn.execute("SELECT COUNT(*) FROM labor_allocations WHERE project_id = ?", (pid,)).fetchone()[0]
            sett_cnt_2 = conn.execute("SELECT COUNT(*) FROM process_settlements WHERE project_id = ? AND is_voided = 0", (pid,)).fetchone()[0]

        self.assertEqual(ledger_cnt_1, ledger_cnt_2)
        self.assertEqual(labor_cnt_1, labor_cnt_2)
        self.assertEqual(sett_cnt_1, sett_cnt_2)


if __name__ == "__main__":
    unittest.main()
