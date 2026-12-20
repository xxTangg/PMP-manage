"""极简盘账（云安全部 Demo）自动化验收测试。

覆盖范围：
1. 6 个典型云安全“烂账”样板项目的 3 层自动诊断（盈亏判断 / 亏在哪 / 经营管理动作）与顶部硬账汇总；
2. 边界降级场景（全空黑盒项目、成本结构未拆兼容、0 vs None 严格区分、缺 ETC 暂有空间）；
3. POST /api/pilot/save-grid 与 POST /api/pilot/upload (.xlsx) 严格幂等性验证
   （原样保存 2 次 + 修改总人工成本保存 1 次，验证总投入/总回款/底层记录数不翻倍，且 .xlsx 原件归档）；
4. 模板下载（空白/样板）、单项目里程碑与回款节点选填明细（且重存主表不丢失明细）；
5. 前端默认入口严格收敛为 2 个导航页（盘账总览 / 在线盘账 / 导表），无多余菜单或模式开关。
"""

from __future__ import annotations

import base64
import re
import tempfile
from datetime import date
from pathlib import Path

from fastapi.testclient import TestClient

from pmp.api.app import create_app
from pmp.application.excel_tables import PILOT_HEADERS, PILOT_SHEET_NAME
from pmp.domain.pilot_diagnosis import diagnose_pilot_project
from pmp.infra.database import Database
from pmp.infra.xlsx_reader import read_xlsx_bytes, write_xlsx_bytes


FIXED_TODAY = "2026-12-20"


def _make_client(tmp_dir: str) -> tuple[TestClient, Path]:
    db_path = Path(tmp_dir) / "pilot_test.db"
    app = create_app(db_path=str(db_path), seed=False)
    return TestClient(app), db_path


def test_six_cloud_security_demo_cases_three_layer_diagnosis():
    """验证 6 个云安全典型烂账样板的 3 层自动诊断结果与硬账汇总。"""
    with tempfile.TemporaryDirectory() as tmp:
        client, _ = _make_client(tmp)

        reset_resp = client.post("/api/pilot/reset-demo", json={"as_of": FIXED_TODAY})
        assert reset_resp.status_code == 200
        reset_data = reset_resp.json()
        assert reset_data["total_saved"] == 6

        ov_resp = client.get(f"/api/pilot/overview?as_of={FIXED_TODAY}")
        assert ov_resp.status_code == 200
        ov = ov_resp.json()

        summary = ov["summary"]
        items = {item["name"]: item for item in ov["items"]}
        assert summary["project_count"] == 6
        assert len(items) == 6

        # 1. 正常盈利项目
        p1 = items["云安全态势感知平台一期建设"]
        assert p1["profit_code"] == "projected_profit"
        assert "预计盈利 70 万" in p1["profit_label"]
        assert "29.2%" in p1["profit_label"]
        assert p1["where_lost_label"] == "成本与回款结构正常"
        assert "正常推进" in p1["management_action"]
        assert p1["filter_buckets"] == ["all"]

        # 2. 人工拖垮超期项目（缺 ETC，计划终验日已过 125 天，人工 122 / 154 = 79%，已超目标成本 140 且 >= 合同 80%）
        p2 = items["政务云等保三级持续托管改造"]
        assert p2["profit_code"] == "high_risk_loss"
        assert "高危隐性亏损" in p2["profit_label"]
        assert "labor_drag" in p2["driver_codes"]
        assert "人工拖垮" in p2["where_lost_label"]
        assert "125 天" in p2["where_lost_label"]
        assert "限期收口" in p2["management_action"]
        assert "loss_or_risk" in p2["filter_buckets"]

        # 3. 外协超支铁定亏损项目（已投入 220 > 合同 200，外协 126 占比最高）
        p3 = items["金融行业零信任网关集成项目"]
        assert p3["profit_code"] == "confirmed_loss"
        assert "已铁定亏损" in p3["profit_label"]
        assert "20 万" in p3["profit_label"]
        assert "subcontract_high" in p3["driver_codes"]
        assert "外协分包过高" in p3["where_lost_label"]
        assert "止损锁底" in p3["management_action"]
        assert "loss_or_risk" in p3["filter_buckets"]

        # 4. 纸面盈利、严重垫资项目（已验收未结清，已投入 215、已回款 64、净垫资 151 万）
        p4 = items["能源集团云原生安全防护体系"]
        assert p4["profit_code"] == "projected_profit"
        assert "预计盈利 100 万" in p4["profit_label"]
        assert p4["overdue_days"] == 0  # 已验收未结清不误判为超期未验收
        assert "heavy_advance" in p4["driver_codes"]
        assert "纸面盈利、严重垫资" in p4["where_lost_label"]
        assert "151 万" in p4["where_lost_label"]
        assert "催收优先" in p4["management_action"]
        assert "heavy_advance" in p4["filter_buckets"]

        # 5. 无合同纯失血项目（合同额为 0，无合同先实施，已贴入 68 万）
        p5 = items["某省厅攻防演练驻场应急保障"]
        assert p5["profit_code"] == "no_contract_bleed"
        assert "无边界纯失血" in p5["profit_label"]
        assert "68 万" in p5["profit_label"]
        assert "立即止血" in p5["management_action"]
        assert "loss_or_risk" in p5["filter_buckets"]

        # 6. 疑似漏报人工 / 黑盒项目（填了合同 150 万与采购 22 万，人工留空）
        p6 = items["云安全合规审计与漏洞扫描服务"]
        assert p6["profit_code"] == "missing_labor"
        assert "疑似漏报人工" in p6["profit_label"]
        assert "限期交底" in p6["management_action"]
        assert "missing_or_fake" in p6["filter_buckets"]

        # 汇总校验：亏损/高危 3 项（p2, p3, p5），缺数与假盈利 1 项（p6）
        assert summary["loss_or_risk_count"] == 3
        assert summary["missing_or_fake_count"] == 1
        assert summary["total_contract_wan"] == 1090.0
        assert summary["total_cost_wan"] == 829.0
        assert summary["total_received_wan"] == 425.0
        assert summary["total_net_advance_wan"] == 404.0


def test_diagnosis_edge_cases_black_box_unsplit_and_zero_vs_none():
    """验证黑盒项目、成本结构未拆、0 vs None 严格区分与暂有空间降级规则。"""
    ref = date(2026, 12, 20)

    # 1. 黑盒项目（所有投入均为空）
    black = diagnose_pilot_project(
        project_id=1,
        project_code="PLT-001",
        name="未报账项目",
        owner="张三",
        pilot_status="执行中",
        contract_amount=1_000_000.0,
        target_cost=None,
        labor_cost=None,
        subcontract_cost=None,
        procurement_cost=None,
        etc_cost=None,
        received_amount=0.0,
        planned_end_date="2027-03-01",
        as_of=ref,
    )
    assert black["profit_code"] == "black_box"
    assert "黑盒项目" in black["profit_label"]
    assert "限期交底" in black["management_action"]

    # 2. 成本结构未拆（仅填总投入，不误判为疑似漏报人工）
    unsplit = diagnose_pilot_project(
        project_id=2,
        project_code="PLT-002",
        name="老项目粗账",
        owner="李四",
        pilot_status="执行中",
        contract_amount=1_000_000.0,
        target_cost=None,
        labor_cost=None,
        subcontract_cost=None,
        procurement_cost=None,
        etc_cost=None,
        received_amount=300_000.0,
        planned_end_date="2027-06-01",
        cost_unsplit=True,
        unsplit_total_cost=500_000.0,
        as_of=ref,
    )
    assert unsplit["profit_code"] == "temp_headroom"
    assert "暂有空间 50 万" in unsplit["profit_label"]
    assert "成本结构未拆" in unsplit["risk_tags"]

    # 3. etc_cost = 0.0（真实为 0，不再花钱）vs etc_cost = None（未填）必须严格区分
    zero_etc = diagnose_pilot_project(
        project_id=3,
        project_code="PLT-003",
        name="完工零剩余投入项目",
        owner="王五",
        pilot_status="待验收",
        contract_amount=1_000_000.0,
        target_cost=800_000.0,
        labor_cost=600_000.0,
        subcontract_cost=100_000.0,
        procurement_cost=0.0,
        etc_cost=0.0,
        received_amount=800_000.0,
        planned_end_date="2027-01-10",
        as_of=ref,
    )
    assert zero_etc["profit_code"] == "projected_profit"
    assert zero_etc["projected_profit"] == 300_000.0
    assert "预计盈利 30 万" in zero_etc["profit_label"]


def test_save_grid_and_xlsx_upload_strict_idempotency():
    """核心幂等测试：同一批项目原样保存 2 次 + 修改总人工成本保存 1 次，总投入/总回款/记录数绝不翻倍。"""
    with tempfile.TemporaryDirectory() as tmp:
        client, db_path = _make_client(tmp)

        rows = [
            list(PILOT_HEADERS),
            [
                "幂等测试云安全项目A",
                "林致远",
                "执行中",
                200,
                150,
                80,
                20,
                10,
                30,
                90,
                "2027-05-01",
                "首批测试",
            ],
            [
                "幂等测试云安全项目B",
                "陈志远",
                "待验收",
                100,
                80,
                50,
                10,
                5,
                "",
                40,
                "2026-10-01",
                "二批测试",
            ],
        ]

        # 第 1 次在线保存
        r1 = client.post("/api/pilot/save-grid", json={"rows": rows, "as_of": FIXED_TODAY})
        assert r1.status_code == 200
        ov1 = r1.json()["overview"]
        assert ov1["summary"]["project_count"] == 2
        assert ov1["summary"]["total_cost_wan"] == 175.0  # (80+20+10) + (50+10+5)
        assert ov1["summary"]["total_received_wan"] == 130.0  # 90 + 40

        # 第 2 次原样保存（完全重复提交）
        r2 = client.post("/api/pilot/save-grid", json={"rows": rows, "as_of": FIXED_TODAY})
        assert r2.status_code == 200
        ov2 = r2.json()["overview"]
        assert ov2["summary"]["project_count"] == 2
        assert ov2["summary"]["total_cost_wan"] == 175.0
        assert ov2["summary"]["total_received_wan"] == 130.0

        # 第 3 次修改项目A 的总人工成本（80 -> 95），其余不变
        rows_mod = [list(r) for r in rows]
        rows_mod[1][5] = 95
        r3 = client.post("/api/pilot/save-grid", json={"rows": rows_mod, "as_of": FIXED_TODAY})
        assert r3.status_code == 200
        ov3 = r3.json()["overview"]
        assert ov3["summary"]["project_count"] == 2
        assert ov3["summary"]["total_cost_wan"] == 190.0  # 175 + 15
        assert ov3["summary"]["total_received_wan"] == 130.0

        # 第 4 次通过 .xlsx 上传相同数据，再修改总人工成本（95 -> 100）上传 1 次
        xlsx_bytes_same = write_xlsx_bytes({PILOT_SHEET_NAME: rows_mod})
        u1 = client.post(
            "/api/pilot/upload",
            json={
                "filename": "云安全盘账_测试1.xlsx",
                "content_base64": base64.b64encode(xlsx_bytes_same).decode("ascii"),
                "as_of": FIXED_TODAY,
            },
        )
        assert u1.status_code == 200
        u1_data = u1.json()
        assert u1_data["overview"]["summary"]["total_cost_wan"] == 190.0
        assert u1_data["overview"]["summary"]["total_received_wan"] == 130.0
        u1_batch_id = u1_data["import_batch_id"]

        rows_mod2 = [list(r) for r in rows_mod]
        rows_mod2[1][5] = 100
        xlsx_bytes_mod = write_xlsx_bytes({PILOT_SHEET_NAME: rows_mod2})
        u2 = client.post(
            "/api/pilot/upload",
            json={
                "filename": "云安全盘账_测试2.xlsx",
                "content_base64": base64.b64encode(xlsx_bytes_mod).decode("ascii"),
                "as_of": FIXED_TODAY,
            },
        )
        assert u2.status_code == 200
        assert u2.json()["overview"]["summary"]["total_cost_wan"] == 195.0
        assert u2.json()["overview"]["summary"]["total_received_wan"] == 130.0

        # 直接核查 SQLite 底层表：.xlsx 原件已归档，项目数不翻倍，有效成本/回款记录数与金额完全一致
        db = Database(str(db_path))
        with db.connect() as conn:
            stored = conn.execute(
                "SELECT stored_path FROM import_batches WHERE id = ?", (u1_batch_id,)
            ).fetchone()
            assert stored is not None and stored["stored_path"]
            assert Path(stored["stored_path"]).exists()

            proj_cnt = conn.execute("SELECT COUNT(*) FROM projects").fetchone()[0]
            assert proj_cnt == 2

            # 项目A：3 条有效成本记录（人工100万 + 外协20万 + 采购10万）+ 1 条有效回款（90万），且无重复新增行
            cost_rows_a = conn.execute(
                """
                SELECT le.category, le.amount
                FROM cost_and_cash_ledger le
                JOIN projects p ON p.id = le.project_id
                WHERE p.name = '幂等测试云安全项目A'
                  AND le.entry_type = '实际成本'
                  AND le.is_voided = 0
                """
            ).fetchall()
            assert len(cost_rows_a) == 3
            assert round(sum(float(r["amount"]) for r in cost_rows_a), 2) == 1_300_000.0

            # 含历史作废行在内总数也不翻倍（因为原地 UPDATE，不追加冗余行）
            total_cost_rows_a = conn.execute(
                """
                SELECT COUNT(*) FROM cost_and_cash_ledger le
                JOIN projects p ON p.id = le.project_id
                WHERE p.name = '幂等测试云安全项目A' AND le.entry_type = '实际成本'
                """
            ).fetchone()[0]
            assert total_cost_rows_a == 3

            rec_rows_a = conn.execute(
                """
                SELECT le.amount
                FROM cost_and_cash_ledger le
                JOIN projects p ON p.id = le.project_id
                WHERE p.name = '幂等测试云安全项目A'
                  AND le.entry_type = '回款到账'
                  AND le.is_voided = 0
                """
            ).fetchall()
            assert len(rec_rows_a) == 1
            assert round(float(rec_rows_a[0]["amount"]), 2) == 900_000.0


def test_template_grid_and_optional_details_roundtrip():
    """验证 12 列模板下载、grid 导出及单项目里程碑/回款节点选填明细读写。"""
    with tempfile.TemporaryDirectory() as tmp:
        client, _ = _make_client(tmp)

        # 空白模板与样板模板均可正常解析
        t_blank = client.get("/api/pilot/template")
        assert t_blank.status_code == 200
        sheets_blank = read_xlsx_bytes(t_blank.content)
        assert PILOT_SHEET_NAME in sheets_blank
        assert sheets_blank[PILOT_SHEET_NAME][0] == list(PILOT_HEADERS)

        t_sample = client.get("/api/pilot/template?include_sample=true")
        assert t_sample.status_code == 200
        sheets_sample = read_xlsx_bytes(t_sample.content)
        assert len(sheets_sample[PILOT_SHEET_NAME]) == 7  # 1 表头 + 6 样板

        # 初始化样板并导出 grid
        client.post("/api/pilot/reset-demo", json={"as_of": FIXED_TODAY})
        grid_resp = client.get("/api/pilot/grid")
        assert grid_resp.status_code == 200
        grid = grid_resp.json()
        assert grid["headers"] == list(PILOT_HEADERS)
        assert len(grid["rows"]) == 7

        # 读写单项目明细，并确认重存主表后明细不丢失
        ov = client.get(f"/api/pilot/overview?as_of={FIXED_TODAY}").json()
        target_id = ov["items"][0]["project_id"]

        put_resp = client.put(
            f"/api/pilot/projects/{target_id}/details",
            json={
                "milestones": [{"name": "补录终验节点", "planned_end": "2027-02-01", "status": "进行中"}],
                "payment_plan": [{"name": "补录尾款", "planned_date": "2027-03-01", "amount": 500000, "received_amount": 0}],
                "note": "已更新卡点说明",
            },
        )
        assert put_resp.status_code == 200
        det = put_resp.json()
        assert det["milestones"][0]["name"] == "补录终验节点"
        assert det["payment_plan"][0]["name"] == "补录尾款"
        assert det["diagnosis"]["note"] == "已更新卡点说明"

        # 再次原样保存 grid，验证里程碑/回款节点未被清空
        grid2 = client.get("/api/pilot/grid").json()["rows"]
        client.post("/api/pilot/save-grid", json={"rows": grid2, "as_of": FIXED_TODAY})
        det_after = client.get(f"/api/pilot/projects/{target_id}/details").json()
        assert det_after["milestones"][0]["name"] == "补录终验节点"
        assert det_after["payment_plan"][0]["name"] == "补录尾款"


def test_minimal_two_page_frontend_entry():
    """验证默认首页严格收敛为 2 个导航入口，无模式切换开关或多余菜单。"""
    with tempfile.TemporaryDirectory() as tmp:
        client, _ = _make_client(tmp)
        resp = client.get("/")
        assert resp.status_code == 200
        html = resp.text

        nav_views = re.findall(r'<button[^>]*class="nav-item[^"]*"[^>]*data-view="([^"]+)"', html)
        assert nav_views == ["pilot_overview", "pilot_sheet"], f"期望 2 个极简入口，实际为: {nav_views}"
        assert "盘账总览" in html
        assert "在线盘账 / 导表" in html
        for forbidden in ("AI 经营分析", "知识图谱", "制度与口径", "工时补录", "模式切换"):
            assert forbidden not in html
