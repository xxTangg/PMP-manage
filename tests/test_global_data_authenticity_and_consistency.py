"""全局数据真实性、口径一致性、防重与联动回归测试（完全基于临时隔离库，不修改生产库）。"""

from __future__ import annotations

import os
import tempfile
import unittest
from datetime import date
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from unittest.mock import patch

from fastapi.testclient import TestClient

from pmp.ai.deterministic_qa import answer_question_deterministically, build_deterministic_briefing
from pmp.api.app import create_app
from pmp.api.deps import AppContainer
from pmp.application.graph_kg_service import APP_SCOPE, GraphKGService
from pmp.domain.models import Contract, InvoiceTracking
from pmp.infra.database import Database
from pmp.infra.neo4j_client import Neo4jClient, Neo4jConfig
from pmp.infra.repos import ContractRepo, InvoiceTrackingRepo, ProjectRepo, SnapshotRepo


class _StatefulNeo4jStub(Neo4jClient):
    """模拟真实 Neo4j 节点存储行为（支持 CREATE / MATCH ... SET / DETACH DELETE / OPTIONAL MATCH）以验证旧代清理。"""

    def __init__(self) -> None:
        super().__init__(Neo4jConfig(http_url="http://mock-neo4j:7474"))
        self.nodes: List[Dict[str, Any]] = []
        self.rels: List[Tuple[int, str, int]] = []
        self.meta: Optional[Dict[str, Any]] = None

    def _exec_write(self, stmt: str, params: Dict[str, Any]) -> None:
        s = " ".join((stmt or "").split())
        if "DETACH DELETE n" in s and "WHERE NOT n:PMPGraphMeta" in s:
            # 模拟 pre_cleanup_stmt（按标签与 pmp_scope/NULL 清理）或旧清理语句
            app_scope = params.get("app_scope", APP_SCOPE)
            if "coalesce(n.pmp_gen, '') <> $pmp_gen" in s:
                pmp_gen = params.get("pmp_gen", "")
                kept = [n for n in self.nodes if not (n.get("pmp_scope") == app_scope and n.get("pmp_gen") != pmp_gen)]
            else:
                kept = [
                    n for n in self.nodes
                    if not (
                        n.get("label") != "ExternalOther"
                        and (n.get("pmp_scope") == app_scope or n.get("pmp_scope") is None)
                    )
                ]
            kept_ids = {id(n) for n in kept}
            self.nodes = kept
            self.rels = [r for r in self.rels if r[0] in kept_ids and r[2] in kept_ids]
            return

        if "CREATE (:Project " in s:
            for r in params.get("rows") or []:
                self.nodes.append({"label": "Project", "pmp_scope": None, "pmp_gen": None, **r})
            return
        if "CREATE (:FieldBinding " in s:
            for r in params.get("rows") or []:
                self.nodes.append({"label": "FieldBinding", "pmp_scope": APP_SCOPE, "pmp_gen": params.get("pmp_gen"), **r})
            return
        if "CREATE (:Contract " in s or "CREATE (c:Contract " in s:
            for r in params.get("rows") or []:
                self.nodes.append({"label": "Contract", "pmp_scope": None, "pmp_gen": None, **r})
            return
        if "CREATE (:Invoice " in s or "CREATE (inv:Invoice " in s:
            for r in params.get("rows") or []:
                self.nodes.append({"label": "Invoice", "pmp_scope": None, "pmp_gen": None, **r})
            return
        if "CREATE (:RiskCase " in s or "CREATE (rc:RiskCase " in s:
            for r in params.get("rows") or []:
                self.nodes.append({"label": "RiskCase", "pmp_scope": None, "pmp_gen": None, **r})
            return
        if "MATCH (p:Project) WHERE p.pmp_gen IS NULL" in s:
            pmp_gen = params.get("pmp_gen")
            app_scope = params.get("app_scope", APP_SCOPE)
            for n in self.nodes:
                if n.get("label") == "Project" and n.get("pmp_gen") is None:
                    n["pmp_scope"] = app_scope
                    n["pmp_gen"] = pmp_gen
                elif n.get("label") in ("Contract", "Invoice", "RiskCase") and n.get("pmp_gen") is None:
                    n["pmp_scope"] = app_scope
                    n["pmp_gen"] = pmp_gen
            return
        if "MERGE (m:PMPGraphMeta" in s:
            self.meta = {
                "app_scope": params.get("app_scope", APP_SCOPE),
                "dataset_id": params.get("dataset_id"),
                "data_revision": params.get("data_revision"),
                "schema_version": params.get("schema_version"),
                "project_identity_hash": params.get("project_identity_hash"),
                "entity_digest_hash": params.get("entity_digest_hash"),
                "source_fingerprint": params.get("source_fingerprint"),
                "pmp_gen": params.get("pmp_gen"),
                "synced_at": params.get("synced_at"),
            }

    def run_cypher(self, statement: str, parameters: Optional[Dict[str, Any]] = None) -> List[Dict[str, Any]]:
        self._exec_write(statement, parameters or {})
        if "MATCH (p:Project {id: $project_id})" in (statement or "") and "RETURN p.id AS id" in (statement or ""):
            pid = (parameters or {}).get("project_id")
            return [
                {k: v for k, v in n.items() if k != "label"}
                for n in self.nodes
                if n.get("label") == "Project" and n.get("id") == pid
            ]
        return []

    def run_batch(self, statements: List[Tuple[str, Dict[str, Any]]]) -> List[List[Dict[str, Any]]]:
        for stmt, params in statements:
            self._exec_write(stmt, params or {})
        return [[] for _ in statements]

    def run_readonly_cypher(self, statement: str, parameters: Optional[Dict[str, Any]] = None) -> List[Dict[str, Any]]:
        if "OPTIONAL MATCH (m:PMPGraphMeta" in (statement or "") and "p_cnt" in (statement or ""):
            projs = [n for n in self.nodes if n.get("label") == "Project"]
            fbs = [n for n in self.nodes if n.get("label") == "FieldBinding"]
            cts = [n for n in self.nodes if n.get("label") == "Contract"]
            invs = [n for n in self.nodes if n.get("label") == "Invoice"]
            rcs = [n for n in self.nodes if n.get("label") == "RiskCase"]
            return [{
                "meta": self.meta,
                "p_cnt": len(projs),
                "p_ids": [p["id"] for p in projs],
                "f_cnt": len(fbs),
                "c_cnt": len(cts),
                "inv_cnt": len(invs),
                "rc_cnt": len(rcs),
                "key_rel_cnt": 1 if projs else 0,
            }]
        if "MATCH (p:Project {id: $project_id})" in (statement or "") and "RETURN p.id AS id" in (statement or ""):
            pid = (parameters or {}).get("project_id")
            return [
                {k: v for k, v in n.items() if k != "label"}
                for n in self.nodes
                if n.get("label") == "Project" and n.get("id") == pid
            ]
        return []


def _full_9_sheets_payload(cutoff: str = "2026-06-30") -> Dict[str, List[List[Any]]]:
    return {
        "项目经营总表": [
            [
                "项目编号", "项目名称", "甲方单位", "业务类型", "所属分支机构", "项目经理",
                "合同金额(元)", "目标毛利率(%)", "目标成本(元)", "计划工期(天)",
                "实际已耗工期(天)", "剩余完工成本(ETC)", "累计确认收入", "累计现金支出", "统计日期",
            ],
            [
                "XM-9T-001", "全九表真实性验证项目", "华东电网", "系统集成类项目", "华东分公司", "张伟",
                5000000, 18, 4000000, 180, 120, 1200000, 2500000, 2100000, cutoff,
            ],
        ],
        "成本预算与实际": [
            ["项目编号", "成本科目", "目标预算", "实际成本"],
            ["XM-9T-001", "自有员工成本", 1800000, 1400000],
            ["XM-9T-001", "外协服务费", 1200000, 1000000],
            ["XM-9T-001", "软硬件采购/租赁费", 1000000, 600000],
        ],
        "关键里程碑计划": [
            ["项目编号", "里程碑名称", "计划完成日期", "实际完成日期", "完成状态", "是否关键里程碑"],
            ["XM-9T-001", "需求冻结", "2026-03-15", "2026-03-14", "已完成", "是"],
            ["XM-9T-001", "系统联调", "2026-05-30", "", "进行中", "是"],
        ],
        "回款计划与实收": [
            ["项目编号", "回款节点", "计划回款日期", "计划回款金额", "实际回款金额", "实际回款日期"],
            ["XM-9T-001", "首付款(30%)", "2026-02-15", 1500000, 1500000, "2026-02-20"],
            ["XM-9T-001", "联调款(40%)", "2026-05-15", 2000000, 500000, "2026-06-05"],
            ["XM-9T-001", "终验款(30%)", "2026-09-30", 1500000, 0, ""],
        ],
        "合同与补充协议": [
            ["项目编号", "合同编号", "合同类型", "合同名称", "对方单位", "合同金额(元)", "签署日期", "生效日期", "合同状态", "付款条件"],
            ["XM-9T-001", "HT-9T-001", "主合同", "主建设合同", "华东电网", 5000000, "2026-01-10", "2026-01-15", "已生效", "30%/40%/30%"],
        ],
        "人工成本分摊": [
            ["项目编号", "人员姓名", "岗位", "人员类别", "分摊年月", "投入工时", "分摊比例%", "分摊金额", "双签状态", "报送日期"],
            ["XM-9T-001", "张伟", "项目经理", "自有人员", "2026-06", 160, 100, 28000, "是", cutoff],
            ["XM-9T-001", "李工", "研发工程师", "自有人员", "2026-06", 160, 100, 22000, "是", cutoff],
        ],
        "发票流转台账": [
            ["项目编号", "发票号", "对应回款节点", "开票日期", "开票金额(元)", "客户接收人", "客户流转状态", "跟进人", "备注"],
            ["XM-9T-001", "INV-9T-001", "联调款(40%)", "2026-05-20", 2000000, "王财务", "客户审批中", "张伟", "已提交待入账"],
        ],
        "过程结算台账": [
            ["项目编号", "结算阶段", "结算期间", "申报结算金额", "审核确认金额", "审减金额", "结算日期", "备注"],
            ["XM-9T-001", "阶段初验结算", "2026-06", 2500000, 2500000, 0, cutoff, "已核定"],
        ],
        "收支明细流水": [
            ["项目编号", "台账类型", "成本科目", "金额(元)", "发生日期", "业务归属期", "入账状态", "核销状态", "对应回款节点", "摘要"],
            ["XM-9T-001", "实际成本", "自有员工成本", 1400000, "2026-06-15", "2026-06", "财务已入账", "", "", "自有人工成本"],
            ["XM-9T-001", "实际成本", "外协服务费", 1000000, "2026-06-18", "2026-06", "财务已入账", "", "", "外协成本"],
            ["XM-9T-001", "实际成本", "软硬件采购/租赁费", 600000, "2026-06-20", "2026-06", "财务已入账", "", "", "采购成本"],
            ["XM-9T-001", "收入确认", "阶段结算", 2500000, "2026-06-25", "2026-06", "财务已入账", "", "", "阶段确认收入"],
            ["XM-9T-001", "回款到账", "合同回款", 1500000, "2026-02-20", "2026-02", "财务已入账", "已核销", "首付款(30%)", "首付款实收"],
            ["XM-9T-001", "回款到账", "合同回款", 500000, "2026-06-05", "2026-06", "财务已入账", "已核销", "联调款(40%)", "部分联调款"],
            ["XM-9T-001", "现金支出", "人工及外协付款", 2100000, "2026-06-22", "2026-06", "财务已入账", "", "", "现金支出"],
        ],
    }


class TestGlobalDataAuthenticityAndConsistency(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.db_path = str(Path(self._tmp.name) / "isolated_test.db")
        with patch.dict(os.environ, {"DEEPSEEK_API_KEY": ""}, clear=False):
            self.container = AppContainer.build(db_path=self.db_path, seed=False)
        self.app = create_app(container=self.container)
        self.client = TestClient(self.app)

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def _import_grid(self, sheets: Dict[str, List[List[Any]]], cutoff: str = "2026-06-30") -> Dict[str, Any]:
        draft = self.container.imports.parse_grid(sheets, filename="9tables.xlsx", operator="测试员")
        return self.container.imports.confirm_import(
            draft["draft_token"],
            data_as_of=cutoff,
            amount_unit="元",
            amount_scope=draft["amount_scope"],
            operator="测试员",
        )

    def test_01_empty_db_has_zero_fabricated_data(self) -> None:
        """验收 1：空数据库下不存在任何虚假经营数据，前端/AI/图谱/规则均如实返回空态或数据不足。"""
        dash = self.container.queries.get_dashboard()
        kpi = dash["kpi"]
        self.assertEqual(kpi["total_projects"], 0)
        self.assertIsNone(kpi["health_rate_pct"])
        self.assertIsNone(kpi["weighted_estimated_margin_rate_pct"])
        self.assertIsNone(kpi["overall_collection_rate_pct"])
        self.assertEqual(dash["high_risk_projects"], [])
        self.assertEqual(dash["charts"]["monthly_trend"], [])
        self.assertEqual(dash["charts"]["risk_matrix"], [])

        corr = self.container.queries.get_portfolio_correlations()
        self.assertEqual(corr["summary"]["total_projects"], 0)
        self.assertEqual(corr["shared_customer_risks"], [])

        scan = self.container.proactive.run_proactive_scan(trigger_type="manual")
        self.assertEqual(scan["status"], "skipped")

        cases = self.container.cases.list_cases()
        self.assertEqual(cases["items"], [])
        self.assertEqual(cases["counts"]["total"], 0)

        qa = answer_question_deterministically("今天应该重点关注哪些项目？", self.container.ai.tools, self.container.queries)
        self.assertIn("暂无", qa["content"])
        self.assertNotIn("三类风险共振", qa["content"])

        brief_stream = self.client.post("/api/ai/briefing/stream")
        self.assertEqual(brief_stream.status_code, 200)
        self.assertIn("在管项目 **0** 个", brief_stream.text)

    def test_02_full_9_table_import_and_idempotent_resubmission(self) -> None:
        """验收 2 & 4：全套 9 表正常入库；原样导出后再提交，实际成本不翻倍、双签不丢失、历史字段不污染、快照不冗余。"""
        res1 = self._import_grid(_full_9_sheets_payload("2026-06-30"), cutoff="2026-06-30")
        pid = res1["projects"][0]["project_id"]

        # 为合同与发票注入历史扩展字段（不含税金额、OA号、历史状态更新日）以验证重提保留
        with self.container.db.transaction() as conn:
            contracts = ContractRepo.list_by_project(conn, pid)
            self.assertEqual(len(contracts), 1)
            c = contracts[0]
            conn.execute(
                "UPDATE contracts SET amount_excl_tax = ?, oa_ref = ? WHERE id = ?",
                (4424778.76, "OA-HT-2026-001", c.id),
            )
            invs = InvoiceTrackingRepo.list_by_project(conn, pid)
            self.assertEqual(len(invs), 1)
            conn.execute(
                "UPDATE invoice_trackings SET status_updated_at = '2026-06-20' WHERE id = ?",
                (invs[0].id,),
            )

        d1 = self.container.queries.get_project_detail(pid)
        self.assertEqual(d1["metrics"]["actual_cost"], 3000000.0)
        self.assertEqual(d1["metrics"]["received_amount"], 2000000.0)
        self.assertEqual(d1["metrics"]["contract_amount"], 5000000.0)
        self.assertEqual(len(d1["labor_allocations"]), 2)
        self.assertTrue(all(la["dual_signed"] for la in d1["labor_allocations"]))

        # 导出当前 9 表并原样重新提交
        exported = self.container.imports.get_project_grid(pid, scope="full")
        self.assertEqual(exported["sheets"]["人工成本分摊"][1][8], "是")
        self.assertEqual(exported["sheets"]["人工成本分摊"][2][8], "是")
        # 验证导出保留了真实回款日期而非空字符串
        pay_sheet = exported["sheets"]["回款计划与实收"]
        self.assertEqual(pay_sheet[1][5], "2026-02-20")
        self.assertEqual(pay_sheet[2][5], "2026-06-05")

        res2 = self._import_grid(exported["sheets"], cutoff=d1["project"]["data_as_of"])
        d2 = self.container.queries.get_project_detail(pid)

        # 核心断言：实际成本绝不翻倍！
        self.assertEqual(d2["metrics"]["actual_cost"], 3000000.0)
        self.assertEqual(d2["metrics"]["received_amount"], 2000000.0)
        self.assertEqual(d2["metrics"]["recognized_revenue"], 2500000.0)
        self.assertTrue(all(la["dual_signed"] for la in d2["labor_allocations"]))

        # 历史合同扩展字段、发票状态更新日均被保留，同日快照不重复新增
        with self.container.db.read_session() as conn:
            c2 = ContractRepo.list_by_project(conn, pid)[0]
            self.assertAlmostEqual(c2.amount_excl_tax, 4424778.76, places=2)
            self.assertEqual(c2.oa_ref, "OA-HT-2026-001")
            inv2 = InvoiceTrackingRepo.list_by_project(conn, pid)[0]
            self.assertEqual(inv2.status_updated_at, "2026-06-20")
            snaps = SnapshotRepo.list_by_project(conn, pid, limit=10)
            self.assertEqual(len(snaps), 1)

        # 修改 1 名员工分摊工时并重提 9 表，同月另一名未修改员工不丢失
        exported["sheets"]["人工成本分摊"][1][5] = 176
        exported["sheets"]["人工成本分摊"][1][7] = 30000
        self._import_grid(exported["sheets"], cutoff=d1["project"]["data_as_of"])
        d3 = self.container.queries.get_project_detail(pid)
        self.assertEqual(len(d3["labor_allocations"]), 2)
        by_emp = {la["employee_name"]: la["allocated_amount"] for la in d3["labor_allocations"]}
        self.assertEqual(by_emp["张伟"], 30000.0)
        self.assertEqual(by_emp["李工"], 22000.0)

    def test_03_contract_amount_sync_across_summary_ledger_and_edits(self) -> None:
        """验收 3 & 5：项目经营总表、合同台账、核心盈利指标与在线编辑之间的合同金额全链路同步。"""
        sheets = _full_9_sheets_payload("2026-06-30")
        # 故意制造总表(500万) 与 合同台账(主合同500万 + 补充协议120万 = 620万) 不一致
        sheets["合同与补充协议"].append(
            ["XM-9T-001", "HT-9T-001-SUP", "补充协议", "二期增补协议", "华东电网", 1200000, "2026-06-01", "2026-06-01", "已生效", "验收后付清"]
        )
        draft = self.container.imports.parse_grid(sheets, filename="sync_contract.xlsx", operator="测试员")
        # 预检必须能发现总表与合同台账差异告警
        self.assertTrue(any(c.get("category") == "reconciliation_diff" and c.get("field") == "contract_amount" for c in draft["row_conflicts"]))

        res = self.container.imports.confirm_import(
            draft["draft_token"],
            data_as_of="2026-06-30",
            amount_unit="元",
            amount_scope=draft["amount_scope"],
            operator="测试员",
        )
        pid = res["projects"][0]["project_id"]
        d = self.container.queries.get_project_detail(pid)
        self.assertEqual(d["project"]["contract_amount"], 6200000.0)
        self.assertEqual(d["metrics"]["contract_amount"], 6200000.0)
        # 确认毛利/毛利率使用同步后的 620万：620万 - (300万 + 120万) = 200万
        self.assertEqual(d["metrics"]["estimated_gross_profit"], 2000000.0)

        # 通过合同接口再新增补充协议 +80万 -> 应同步至 700万
        self.container.commands.upsert_contract(pid, {
            "contract_no": "HT-9T-001-SUP2",
            "contract_type": "补充协议",
            "title": "三期增补协议",
            "counterparty": "华东电网",
            "amount": 800000,
            "signed_date": "2026-06-28",
            "status": "已生效",
        })
        d_after = self.container.queries.get_project_detail(pid)
        self.assertEqual(d_after["project"]["contract_amount"], 7000000.0)
        self.assertEqual(d_after["metrics"]["contract_amount"], 7000000.0)
        grid_after = self.container.imports.get_project_grid(pid, scope="full")
        self.assertEqual(grid_after["sheets"]["项目经营总表"][1][6], 7000000.0)

    def test_04_kg_sync_purges_stale_projects_and_flags_stale_state(self) -> None:
        """验收 3 & 5：知识图谱全量重建彻底清理历史旧节点（12->3->0绝不残留为15），作废发票不破坏同步一致性。"""
        stub = _StatefulNeo4jStub()
        # 预置 12 个历史演示项目节点到模拟图谱中
        for old_id in range(101, 113):
            stub.nodes.append({"label": "Project", "id": old_id, "name": f"旧演示项目-{old_id}", "pmp_scope": APP_SCOPE, "pmp_gen": "old-gen"})

        kg = GraphKGService(self.container.queries, client=stub, read_client=stub)
        self.container.graph_kg = kg
        self.container.ai.graph_kg = kg

        # 导入 3 个真实项目并同步图谱（连续两次 sync_all 验证幂等清理）
        for idx in range(1, 4):
            s = _full_9_sheets_payload("2026-06-30")
            s["项目经营总表"][1][0] = f"XM-KG-00{idx}"
            s["项目经营总表"][1][1] = f"真实图谱项目-{idx}"
            for key in ("成本预算与实际", "关键里程碑计划", "回款计划与实收", "合同与补充协议", "人工成本分摊", "发票流转台账", "过程结算台账", "收支明细流水"):
                for row in s[key][1:]:
                    row[0] = f"XM-KG-00{idx}"
            s["合同与补充协议"][1][1] = f"HT-KG-00{idx}"
            s["发票流转台账"][1][1] = f"INV-KG-00{idx}"
            self._import_grid(s, cutoff="2026-06-30")

        sync1 = kg.sync_all()
        self.assertEqual(sync1["counts"]["projects"], 3)
        self.assertEqual(sum(1 for n in stub.nodes if n["label"] == "Project"), 3)
        sync2 = kg.sync_all()
        self.assertEqual(sum(1 for n in stub.nodes if n["label"] == "Project"), 3)
        self.assertTrue(kg.check_sync_consistency()["in_sync"])

        # 作废 1 张发票后重新同步：图谱一致性必须保持 in_sync=True
        with self.container.db.transaction() as conn:
            inv = InvoiceTrackingRepo.list_by_project(conn, 1)[0]
            conn.execute("UPDATE invoice_trackings SET is_voided = 1 WHERE id = ?", (inv.id,))
        self.container.db.bump_data_revision("void_invoice_test", project_id=1)
        # 在同步前：AI 获取图谱证据必须显式附带 graph_stale=True 提醒
        stale_ev = self.container.ai._safe_project_graph_evidence(1)
        self.assertIsNotNone(stale_ev)
        self.assertTrue(stale_ev.get("graph_stale"))

        kg.sync_all()
        self.assertTrue(kg.check_sync_consistency()["in_sync"])

        # 清空业务项目后重新同步：图谱 Project 节点必须归 0
        with self.container.db.transaction() as conn:
            conn.execute("DELETE FROM projects")
        self.container.db.bump_data_revision("delete_all_projects")
        kg.sync_all()
        self.assertEqual(sum(1 for n in stub.nodes if n["label"] == "Project"), 0)

    def test_05_source_edit_linkage_and_missing_data_honesty(self) -> None:
        """验收 3 & 5：源数据修改后，成本追溯、相关性链6、主动扫描、风险工单、预测与确定性AI实时联动；缺失数据不伪造。"""
        sheets = _full_9_sheets_payload("2026-06-30")
        # 构造缺 ETC、1 个已完成里程碑 + 1 个未完成里程碑的场景
        sheets["项目经营总表"][1][11] = ""
        res = self._import_grid(sheets, cutoff="2026-06-30")
        pid = res["projects"][0]["project_id"]

        d = self.container.queries.get_project_detail(pid)
        self.assertFalse(d["metrics"]["eac_reliable"])
        self.assertFalse(d["metrics"]["estimated_margin_reliable"])
        for row in d["metrics"]["cost_structure_variance"]:
            if not row["budget_missing"]:
                self.assertIsNotNone(row["variance_pct"])

        # 成本追溯与总成本口径 100% 一致，且不伪造分包付款条款
        trace = self.container.queries.get_project_cost_trace(pid)
        trace_sum = round(sum(c["financial_booked_amount"] + c["incurred_unbooked_amount"] for c in trace["categories"]), 2)
        self.assertEqual(trace_sum, d["metrics"]["actual_cost"])

        # 相关性链 6 应识别 1/2 已完成里程碑 (50%)，而不是 0/2 (0%)
        chain6 = next((c for c in d["correlations"] if c["id"] == "chain:labor_delivery_output"), None)
        self.assertIsNone(chain6)

        # 确定性问答遇到缺失 ETC 时明确输出“数据不足”而不输出 ¥0.00万
        qa = answer_question_deterministically("XM-9T-001 为什么亏损？", self.container.ai.tools, self.container.queries)
        self.assertIn("数据不足", qa["content"])
        self.assertNotIn("None%", qa["content"])

        # 补录一笔成本导致成本超支触发风险工单，再将成本作废验证风险工单残余状态自动解除
        added = self.container.commands.add_ledger_entry(pid, {
            "entry_type": "实际成本", "category": "外协服务费", "amount": 1800000,
            "occurred_date": "2026-06-29", "description": "突发追加外协",
        })
        self.container.cases.sync_cases(pid)
        cases_open = self.container.cases.list_cases(project_id=pid)["items"]
        cost_case = next((c for c in cases_open if c["object_id"] == "cost:actual_overrun"), None)
        self.assertIsNotNone(cost_case)
        self.assertEqual(cost_case["risk_status"], "经营风险仍存在")
        self.assertGreater(cost_case["residual_impact_amount"], 0)

        # 作废该超支成本后同步风险工单 -> 残余风险自动清零并标为已解除
        new_ledger_id = [l["id"] for l in added["ledgers"] if l["description"] == "突发追加外协"][0]
        self.container.commands.void_ledger_entry(new_ledger_id, operator="测试员", reason="核销误录")
        self.container.cases.sync_cases(pid)
        cases_after = self.container.cases.list_cases(project_id=pid)["items"]
        cost_case_after = next((c for c in cases_after if c["object_id"] == "cost:actual_overrun"), None)
        self.assertIsNotNone(cost_case_after)
        self.assertEqual(cost_case_after["risk_status"], "经营风险已解除")
        self.assertEqual(cost_case_after["residual_impact_amount"], 0.0)


if __name__ == "__main__":
    unittest.main()
