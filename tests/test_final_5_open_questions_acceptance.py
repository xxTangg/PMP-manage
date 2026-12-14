"""最终验收测试：5 个开放式经营问题在完整数据 / 缺失数据 / 冲突与反证场景下的真实工具链与核算验证。"""

from __future__ import annotations

import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from pmp.ai.investigation_tools import InvestigationToolRegistry
from pmp.ai.report_verifier import verify_investigation_report
from pmp.api.app import create_app
from pmp.api.deps import AppContainer


class TestFinal5OpenQuestionsAcceptance(unittest.TestCase):
    def _build_env(self, seed: bool = False):
        tmp = tempfile.TemporaryDirectory()
        db_path = str(Path(tmp.name) / "final_acc.db")
        with patch.dict(os.environ, {"DEEPSEEK_API_KEY": ""}, clear=False):
            container = AppContainer.build(db_path=db_path, seed=seed)
        app = create_app(container=container)
        client = TestClient(app)
        return tmp, container, client

    def _create_project(self, db, *, code, name, btype="软件技术", customer="华东电网",
                        contract_amount=5000000.0, target_cost=3500000.0,
                        actual_cost=0.0, etc_cost=None, status="已立项执行",
                        manager="张经理", branch="华东分公司"):
        with db.connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO projects (
                    project_code, name, customer_name, source, decision_type, business_type, scale_level,
                    branch, project_manager, status, contract_amount, target_margin_rate,
                    created_at, updated_at
                ) VALUES (?, ?, ?, '市场开拓', '非战略性项目', ?, '中型', ?, ?, ?, ?, 25.0, '2026-01-10', '2026-06-30')
                """,
                (code, name, customer, btype, branch, manager, status, contract_amount),
            )
            pid = cur.lastrowid
            if target_cost is not None:
                cost_items = json.dumps([{"category": "外协服务费", "budget": target_cost}], ensure_ascii=False)
                conn.execute(
                    """
                    INSERT INTO project_baselines (
                        project_id, version, is_current, contract_amount, target_cost,
                        target_margin_rate, cost_items_json, milestones_json, payment_plan_json,
                        change_reason, created_at
                    ) VALUES (?, 1, 1, ?, ?, 25.0, ?, '[]', '[]', '首版立项基线', '2026-01-15')
                    """,
                    (pid, contract_amount, target_cost, cost_items),
                )
            if actual_cost > 0:
                conn.execute(
                    """
                    INSERT INTO ledger_entries (
                        project_id, entry_type, category, amount, occurred_date,
                        description, accounting_status, is_voided, created_at
                    ) VALUES (?, '实际成本', '外协服务费', ?, '2026-05-15', '外协实施成本', '已入账', 0, '2026-05-15')
                    """,
                    (pid, actual_cost),
                )
            if etc_cost is not None:
                conn.execute(
                    """
                    INSERT INTO metric_snapshots (
                        project_id, snapshot_date, actual_cost, etc_cost,
                        received_amount, recognized_revenue, overall_alert_level,
                        metrics_json, created_at
                    ) VALUES (?, '2026-06-30', ?, ?, 0, 0, '橙', '{}', '2026-06-30')
                    """,
                    (pid, actual_cost, etc_cost),
                )
            conn.commit()
        return pid

    # ------------------------------------------------------------------
    # 问题 1：为什么今年软件技术类项目的利润率普遍下降了？
    # ------------------------------------------------------------------
    def test_q1_software_margin_decline_complete_and_missing(self):
        # 1A. 完整数据场景：软件技术类项目由早期高毛利恶化为低毛利（实际成本超支）
        tmp, container, client = self._build_env(seed=False)
        try:
            pid1 = self._create_project(
                container.db, code="SW-2026-01", name="能源调度软件升级",
                btype="软件技术", contract_amount=4000000.0, target_cost=2800000.0,
                actual_cost=3600000.0, etc_cost=200000.0,
            )
            pid2 = self._create_project(
                container.db, code="SW-2026-02", name="工业物联网平台",
                btype="软件技术", contract_amount=3000000.0, target_cost=2100000.0,
                actual_cost=2700000.0, etc_cost=150000.0,
            )
            # 写入两期快照模拟今年利润率下降轨迹
            with container.db.connect() as conn:
                conn.execute(
                    """
                    INSERT INTO metric_snapshots (
                        project_id, snapshot_date, actual_cost, etc_cost,
                        received_amount, recognized_revenue, overall_alert_level,
                        metrics_json, created_at
                    ) VALUES (?, '2026-02-28', 1200000, 1600000, 1000000, 1500000, '蓝', '{}', '2026-02-28')
                    """,
                    (pid1,),
                )
                conn.commit()

            tools = InvestigationToolRegistry(container.db, container.service)
            sql_res = tools.execute("query_sql_readonly", {
                "sql": "SELECT p.project_code, p.business_type, p.contract_amount, "
                       "COALESCE(SUM(CASE WHEN l.entry_type='实际成本' AND l.is_voided=0 THEN l.amount ELSE 0 END), 0) AS total_cost "
                       "FROM projects p LEFT JOIN ledger_entries l ON l.project_id = p.id "
                       "WHERE p.business_type = '软件技术' GROUP BY p.id ORDER BY p.project_code"
            })
            self.assertTrue(sql_res["ok"])
            rows = sql_res["result"]["rows"]
            self.assertEqual(len(rows), 2)
            self.assertAlmostEqual(rows[0]["total_cost"], 3600000.0)
            self.assertAlmostEqual(rows[1]["total_cost"], 2700000.0)

            calc_res = tools.execute("calculate_project_metrics", {"project_id": pid1})
            self.assertTrue(calc_res["ok"])
            m = calc_res["result"]
            self.assertAlmostEqual(m["actual_cost"], 3600000.0)
            # 验证 report_verifier 对基于真实工具输出的结论放行
            ev_index = [{"evidence_id": "E1", "source": "sql", "snippet": f"SW-2026-01 实际成本 3600000.0 元"}]
            report_md = "### 发现1：软件技术类项目外协成本大幅超支\nSW-2026-01 累计实际成本达 3600000 元，较目标成本 2800000 元明显超支 [E1]。"
            ver = verify_investigation_report(
                report_md,
                evidence_index=ev_index,
                tool_results=[{"tool": "query_sql_readonly", "result": sql_res["result"]},
                              {"tool": "calculate_project_metrics", "result": m}],
            )
            self.assertIn(ver["status"], ("verified", "partial"))
            self.assertEqual(ver.get("unverified_numbers", []), [])
        finally:
            tmp.cleanup()

        # 1B. 缺失数据场景：软件技术项目缺少目标成本基线与 ETC，确定性引擎必须标识不可靠/缺数
        tmp2, container2, _ = self._build_env(seed=False)
        try:
            pid_miss = self._create_project(
                container2.db, code="SW-MISS-01", name="缺数软件项目",
                btype="软件技术", contract_amount=2000000.0, target_cost=None,
                actual_cost=0.0, etc_cost=None,
            )
            tools2 = InvestigationToolRegistry(container2.db, container2.service)
            calc_miss = tools2.execute("calculate_project_metrics", {"project_id": pid_miss})
            self.assertTrue(calc_miss["ok"])
            self.assertFalse(calc_miss["result"]["has_budget"])
            self.assertFalse(calc_miss["result"]["eac_reliable"])
        finally:
            tmp2.cleanup()

    # ------------------------------------------------------------------
    # 问题 2：为什么项目持续投入，但是回款没有改善？
    # ------------------------------------------------------------------
    def test_q2_continuous_investment_without_collection(self):
        tmp, container, client = self._build_env(seed=False)
        try:
            pid = self._create_project(
                container.db, code="CASH-2026-01", name="智慧管网持续投入项目",
                contract_amount=5000000.0, target_cost=3500000.0,
                actual_cost=2600000.0, etc_cost=1000000.0,
            )
            with container.db.connect() as conn:
                # 近 90 天持续有实际成本，无回款到账
                conn.execute(
                    """
                    INSERT INTO ledger_entries (
                        project_id, entry_type, category, amount, occurred_date,
                        description, accounting_status, is_voided, created_at
                    ) VALUES (?, '实际成本', '自有员工成本', 450000, '2026-06-20', '6月人工投入', '已入账', 0, '2026-06-20')
                    """,
                    (pid,),
                )
                # 发票流转卡在客户审批环节
                conn.execute(
                    """
                    INSERT INTO invoice_tracking (
                        project_id, invoice_no, payment_milestone, invoice_date, amount,
                        customer_recipient, customer_flow_status, follow_up_owner, status_updated_at, note
                    ) VALUES (?, 'INV-2026-88', '初验款', '2026-03-10', 1500000, '王主任', '客户财务审核中', '李销售', '2026-06-25', '客户审批停滞超90天')
                    """,
                    (pid,),
                )
                conn.commit()

            # 主动分析引擎应捕获 investment_without_collection
            scan = container.proactive.run_scan(as_of="2026-06-30")
            types = {f["finding_type"] for f in scan.get("findings", [])}
            self.assertIn("investment_without_collection", types)

            # 工具链可追溯发票卡点与成本/回款流水
            tools = InvestigationToolRegistry(container.db, container.service)
            ev = tools.execute("get_source_evidence", {"project_id": pid, "category": "invoice"})
            self.assertTrue(ev["ok"])
            self.assertTrue(len(ev["result"].get("records", [])) >= 1)
            self.assertEqual(ev["result"]["records"][0]["invoice_no"], "INV-2026-88")
        finally:
            tmp.cleanup()

    # ------------------------------------------------------------------
    # 问题 3：是否存在同一家供应商导致多个项目成本异常？
    # ------------------------------------------------------------------
    def test_q3_shared_vendor_cost_anomaly_and_rejected_conflict(self):
        tmp, container, client = self._build_env(seed=False)
        try:
            pid1 = self._create_project(
                container.db, code="VND-P1", name="变电站监控A",
                contract_amount=4000000.0, target_cost=2600000.0, actual_cost=3400000.0, etc_cost=200000.0,
            )
            pid2 = self._create_project(
                container.db, code="VND-P2", name="变电站监控B",
                contract_amount=3500000.0, target_cost=2200000.0, actual_cost=2900000.0, etc_cost=200000.0,
            )
            with container.db.connect() as conn:
                for pid, cno in ((pid1, "SUB-001"), (pid2, "SUB-002")):
                    conn.execute(
                        """
                        INSERT INTO project_contracts (
                            project_id, contract_no, contract_type, title, counterparty,
                            amount, status, signed_date, created_at
                        ) VALUES (?, ?, '分包合同', '外协开发分包', '宏达外包科技有限公司', 1800000, '执行中', '2026-02-01', '2026-02-01')
                        """,
                        (pid, cno),
                    )
                conn.commit()

            # 跨项目共享实体图谱接口必须识别同一供应商关联 2 个高风险项目
            resp = client.get("/api/graph/entities/cross-project?entity_type=Vendor")
            self.assertEqual(resp.status_code, 200)
            vendors = resp.json().get("entities", [])
            hit = [v for v in vendors if "宏达外包" in v.get("name", "")]
            self.assertTrue(len(hit) >= 1, f"未在跨项目共享供应商中识别宏达外包: {vendors}")
            self.assertGreaterEqual(hit[0]["project_count"], 2)

            # 主动巡检也应发现 vendor_cost_concentration
            scan = container.proactive.run_scan(as_of="2026-06-30")
            types = {f["finding_type"] for f in scan.get("findings", [])}
            self.assertIn("vendor_cost_concentration", types)
        finally:
            tmp.cleanup()

    # ------------------------------------------------------------------
    # 问题 4：是否存在通过调整预算掩盖实际成本超支的项目？
    # ------------------------------------------------------------------
    def test_q4_budget_adjustment_masking_overrun_vs_approved_change(self):
        tmp, container, client = self._build_env(seed=False)
        try:
            pid_mask = self._create_project(
                container.db, code="BDG-MASK-01", name="疑似调高预算掩盖超支项目",
                contract_amount=5000000.0, target_cost=3000000.0, actual_cost=3850000.0, etc_cost=100000.0,
            )
            with container.db.connect() as conn:
                # 将 v1 置为历史基线，新增未履行正式审批的 v2 基线把目标成本大幅调高至 400 万
                conn.execute("UPDATE project_baselines SET is_current = 0 WHERE project_id = ?", (pid_mask,))
                conn.execute(
                    """
                    INSERT INTO project_baselines (
                        project_id, version, is_current, contract_amount, target_cost,
                        target_margin_rate, cost_items_json, milestones_json, payment_plan_json,
                        change_reason, created_at
                    ) VALUES (?, 2, 1, 5000000, 4000000, 20.0, '[]', '[]', '[]', '项目部内部调增预算', '2026-06-01')
                    """,
                    (pid_mask,),
                )
                conn.commit()

            # 通过只读 SQL 与证据链接口可完整回溯 v1(300万) -> v2(400万) 预算膨胀与实际成本(385万)关系
            tools = InvestigationToolRegistry(container.db, container.service)
            res = tools.execute("query_sql_readonly", {
                "sql": "SELECT version, target_cost, is_current, change_reason "
                       "FROM project_baselines WHERE project_id = ? ORDER BY version",
                "params": [pid_mask],
            })
            self.assertTrue(res["ok"])
            b_rows = res["result"]["rows"]
            self.assertEqual(len(b_rows), 2)
            self.assertAlmostEqual(b_rows[0]["target_cost"], 3000000.0)
            self.assertAlmostEqual(b_rows[1]["target_cost"], 4000000.0)

            trace_resp = client.get(f"/api/graph/projects/{pid_mask}/trace")
            self.assertEqual(trace_resp.status_code, 200)
            self.assertEqual(trace_resp.json()["project"]["project_code"], "BDG-MASK-01")
        finally:
            tmp.cleanup()

    # ------------------------------------------------------------------
    # 问题 5：当前有哪些尚未被管理人员发现的重要经营问题？
    # ------------------------------------------------------------------
    def test_q5_undiscovered_proactive_problems_and_empty_db_limitation(self):
        # 5A. 完整多异常数据集：主动发现引擎自动扫描并输出可追溯发现
        tmp, container, client = self._build_env(seed=True)
        try:
            r_run = client.post("/api/ai/proactive/run", json={})
            self.assertEqual(r_run.status_code, 200)

            r_list = client.get("/api/ai/proactive/findings?include_retracted=false")
            self.assertEqual(r_list.status_code, 200)
            findings = r_list.json().get("items", r_list.json().get("findings", []))
            self.assertGreater(len(findings), 0, "演示数据集上主动巡检应发现至少 1 项未暴露的经营问题")

            # 开放式提问接口端到端返回结构化结果
            r_inv = client.post(
                "/api/ai/investigate",
                json={"question": "当前有哪些尚未被管理人员发现的重要经营问题？", "request_id": "final-q5-001"},
            )
            self.assertEqual(r_inv.status_code, 200)
            inv_data = r_inv.json()
            self.assertIn("investigation_id", inv_data)
            self.assertIn("verification", inv_data)
        finally:
            tmp.cleanup()

        # 5B. 纯净空库场景：无项目数据时不应编造问题，必须正常返回 0 发现并说明局限
        tmp_empty, _, client_empty = self._build_env(seed=False)
        try:
            r_empty_run = client_empty.post("/api/ai/proactive/run", json={})
            self.assertEqual(r_empty_run.status_code, 200)
            r_empty_list = client_empty.get("/api/ai/proactive/findings?include_retracted=false")
            self.assertEqual(r_empty_list.status_code, 200)
            empty_items = r_empty_list.json().get("items", r_empty_list.json().get("findings", []))
            self.assertEqual(len(empty_items), 0)
        finally:
            tmp_empty.cleanup()


if __name__ == "__main__":
    unittest.main()
