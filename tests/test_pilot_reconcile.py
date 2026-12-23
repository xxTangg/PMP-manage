"""极简盘账（云安全部 Demo 第 2 轮升级）自动化验收测试。

覆盖范围：
1. 诊断逻辑 3 处硬伤修复：
   - 薄利（毛利率 < 5%）/ 超目标成本高危判定（不误判为 projected_profit）；
   - total_cost > contract 且漏报人工时，亏损优先级高于漏报人工（confirmed_loss + missing_or_fake 双保留）；
   - 已结项且缺 ETC 直接按合同 - 累计投入结算最终盈亏（settled_profit / confirmed_loss）；
2. 13 列跨年多行保存与幂等性：
   - 同名项目跨 2024/2025/2026 多行保存时，合同额按最新年度去重绝不翻倍；
   - 单年度修改覆写互不冲刷其他年度台账；
   - 向下兼容旧 12 列 Excel/CSV 与未分年 "ALL"；
3. 在线改名与删行同步：
   - 携带 row_meta 改名时原地更新项目名而不产生重复项目；
   - 删除单年度行同步清理对应年度台账，删除某项目所有行同步清理该项目；
   - 文件上传（/api/pilot/upload）保持增量 upsert，不误删未在文件中的项目；
4. get_overview(year="all") 与 get_overview(year="2026") 的 5 类经营指标、by_owner、executive_diagnosis、unassigned_year_count；
5. GET /api/pilot/export 返回有效 .xlsx 且包含 3 个工作表（经营诊断总览 / 项目诊断明细 / 负责人汇总）；
6. 前端默认入口严格收敛为 2 个导航页。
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
    db_path = Path(tmp_dir) / "pilot_test_v2.db"
    app = create_app(db_path=str(db_path), seed=False)
    return TestClient(app), db_path


def test_diagnosis_three_bug_fixes():
    """验证第 2 轮 3 处诊断硬伤修复：薄利/超目标成本高危、亏损优先于漏报人工、已结项缺 ETC 结算。"""
    ref = date(2026, 12, 20)

    # 1a. 薄利高危：有 ETC 且预计盈利 >= 0，但毛利率 < 5% -> 必须判为 high_risk_loss (danger)
    thin = diagnose_pilot_project(
        project_id=1,
        project_code="CS-1",
        name="薄利项目",
        owner="周明轩",
        pilot_status="执行中",
        contract_amount=2_000_000.0,
        target_cost=1_950_000.0,
        labor_cost=1_200_000.0,
        subcontract_cost=400_000.0,
        procurement_cost=120_000.0,
        etc_cost=200_000.0,  # EAC = 192 万，毛利 8 万 = 4.0% < 5%
        received_amount=1_000_000.0,
        planned_end_date="2027-03-01",
        as_of=ref,
    )
    assert thin["profit_code"] == "high_risk_loss"
    assert thin["profit_level"] == "danger"
    assert "薄利/超目标成本高危" in thin["profit_label"]
    assert "4.0%" in thin["profit_label"]
    assert "loss_or_risk" in thin["filter_buckets"]

    # 1b. 超目标成本高危：毛利率 10% >= 5%，但 EAC 180 万 > 目标成本 150 万 -> high_risk_loss (danger)
    over_target = diagnose_pilot_project(
        project_id=2,
        project_code="CS-2",
        name="超目标成本项目",
        owner="周明轩",
        pilot_status="执行中",
        contract_amount=2_000_000.0,
        target_cost=1_500_000.0,
        labor_cost=1_000_000.0,
        subcontract_cost=400_000.0,
        procurement_cost=100_000.0,
        etc_cost=300_000.0,  # EAC = 180 万 > 目标 150 万
        received_amount=1_000_000.0,
        planned_end_date="2027-03-01",
        as_of=ref,
    )
    assert over_target["profit_code"] == "high_risk_loss"
    assert over_target["profit_level"] == "danger"
    assert "loss_or_risk" in over_target["filter_buckets"]

    # 2. 亏损优先级高于漏报人工：total_cost > contract 且 labor_cost is None
    loss_no_labor = diagnose_pilot_project(
        project_id=3,
        project_code="CS-3",
        name="外协超支且漏人工项目",
        owner="陈志远",
        pilot_status="执行中",
        contract_amount=2_000_000.0,
        target_cost=1_600_000.0,
        labor_cost=None,
        subcontract_cost=1_680_000.0,
        procurement_cost=460_000.0,  # 合计 214 万 > 合同 200 万
        etc_cost=None,
        received_amount=1_000_000.0,
        planned_end_date="2027-01-15",
        as_of=ref,
    )
    assert loss_no_labor["profit_code"] == "confirmed_loss"
    assert loss_no_labor["profit_level"] == "danger"
    assert "已铁定亏损" in loss_no_labor["profit_label"]
    assert "未含人工" in loss_no_labor["profit_label"]
    assert "loss_or_risk" in loss_no_labor["filter_buckets"]
    assert "missing_or_fake" in loss_no_labor["filter_buckets"]
    assert "疑似漏报人工" in loss_no_labor["risk_tags"]

    # 3. 已结项且缺 ETC：直接按 contract - total_cost 结算最终盈亏（不判 temp_headroom）
    settled_ok = diagnose_pilot_project(
        project_id=4,
        project_code="CS-4",
        name="已结项盈利项目",
        owner="林致远",
        pilot_status="已结项",
        contract_amount=2_400_000.0,
        target_cost=1_800_000.0,
        labor_cost=1_000_000.0,
        subcontract_cost=300_000.0,
        procurement_cost=400_000.0,  # 合计 170 万
        etc_cost=None,
        received_amount=2_160_000.0,
        planned_end_date="2025-11-30",
        as_of=ref,
    )
    assert settled_ok["profit_code"] == "settled_profit"
    assert settled_ok["profit_level"] == "ok"
    assert "已结项盈利 70 万" in settled_ok["profit_label"]
    assert settled_ok["accepted_uncollected_wan"] == 24.0


def test_cross_year_14col_idempotency_and_legacy_compat():
    """验证 14 列 3 分区跨年多行防合同额翻倍、客户甲方去重、单年覆写不冲刷其他年度，以及兼容旧 12/13 列与 ALL 未分年。"""
    with tempfile.TemporaryDirectory() as tmp:
        client, db_path = _make_client(tmp)

        rows_14 = [
            list(PILOT_HEADERS),
            ["跨年云安全项目", "华东某市大数据局", "林致远", 300, 220, "2024", 40, 10, 10, 90, "执行中", "", "2026-12-31", "2024 首年"],
            ["跨年云安全项目", "华东某市大数据局", "林致远", 300, 220, "2025", 60, 20, 15, 120, "执行中", "", "2026-12-31", "2025 续建"],
            ["跨年云安全项目", "华东某市大数据局（新）", "林致远", 300, 220, "2026", 30, 5, 5, 0, "待验收", 10, "2026-12-31", "2026 收尾"],
        ]

        # 保存 2 次验证完全幂等且合同额绝不翻倍、客户/甲方按最新年度去重
        r1 = client.post("/api/pilot/save-grid", json={"rows": rows_14, "as_of": FIXED_TODAY})
        assert r1.status_code == 200
        r2 = client.post("/api/pilot/save-grid", json={"rows": rows_14, "as_of": FIXED_TODAY})
        assert r2.status_code == 200

        ov_all = r2.json()["overview"]
        assert ov_all["summary"]["project_count"] == 1
        assert ov_all["summary"]["total_contract_wan"] == 300.0  # 绝不是 900！
        assert ov_all["summary"]["total_cost_wan"] == 195.0  # 60 + 95 + 40
        assert ov_all["summary"]["total_received_wan"] == 210.0  # 90 + 120 + 0
        assert ov_all["items"][0]["customer_name"] == "华东某市大数据局（新）"
        assert ov_all["available_years"] == ["2026", "2025", "2024"]

        # 通过上传局部文件仅更新 2026 年人工（30 -> 50），验证 2024 / 2025 台账未被冲刷
        patch_2026 = [
            list(PILOT_HEADERS),
            ["跨年云安全项目", "华东某市大数据局（新）", "林致远", 300, 220, "2026", 50, 5, 5, 30, "待验收", 10, "2026-12-31", "2026 补录"],
        ]
        u1 = client.post(
            "/api/pilot/upload",
            json={
                "filename": "仅2026更新.xlsx",
                "content_base64": base64.b64encode(write_xlsx_bytes({PILOT_SHEET_NAME: patch_2026})).decode("ascii"),
                "as_of": FIXED_TODAY,
            },
        )
        assert u1.status_code == 200
        ov_after = u1.json()["overview"]
        assert ov_after["summary"]["total_cost_wan"] == 215.0  # 60 + 95 + 60
        assert ov_after["summary"]["total_received_wan"] == 240.0  # 90 + 120 + 30

        # 兼容旧 12 列（无统计年度/无客户列、使用旧表头名）上传 -> 自动归入 ALL 未分年，且不误删已有跨年项目
        old_12_headers = [
            "项目名称", "负责人", "当前状态", "合同金额(万)", "目标成本/预算(万)",
            "总人工成本(万)", "外协/分包成本(万)", "采购及其他费(万)", "预计还要花(万)",
            "累计已回款(万)", "计划完工/验收日", "卡点/备注",
        ]
        old_12_rows = [
            old_12_headers,
            ["老旧历史项目", "唐景行", "执行中", 120, 90, 40, 10, 10, "", 50, "2027-01-01", "旧12列导入"],
        ]
        u2 = client.post(
            "/api/pilot/upload",
            json={
                "filename": "旧12列模板.xlsx",
                "content_base64": base64.b64encode(write_xlsx_bytes({PILOT_SHEET_NAME: old_12_rows})).decode("ascii"),
                "as_of": FIXED_TODAY,
            },
        )
        assert u2.status_code == 200

        # 兼容旧 13 列（含统计年度、使用旧表头名）上传
        old_13_headers = [
            "项目名称", "统计年度", "负责人", "当前状态", "合同金额(万)", "目标成本/预算(万)",
            "总人工成本(万)", "外协/分包成本(万)", "采购及其他费(万)", "预计还要花(万)",
            "累计已回款(万)", "计划完工/验收日", "卡点/备注",
        ]
        old_13_rows = [
            old_13_headers,
            ["旧13列兼容项目", "2025", "王明", "执行中", 150, 110, 30, 10, 5, 20, 60, "2027-06-01", "旧13列导入"],
        ]
        u3 = client.post(
            "/api/pilot/upload",
            json={
                "filename": "旧13列模板.xlsx",
                "content_base64": base64.b64encode(write_xlsx_bytes({PILOT_SHEET_NAME: old_13_rows})).decode("ascii"),
                "as_of": FIXED_TODAY,
            },
        )
        assert u3.status_code == 200
        ov_compat = u3.json()["overview"]
        assert ov_compat["summary"]["project_count"] == 3
        assert ov_compat["unassigned_year_count"] == 1
        by_name = {it["name"]: it for it in ov_compat["items"]}
        assert by_name["旧13列兼容项目"]["total_cost_wan"] == 45.0
        assert by_name["旧13列兼容项目"]["received_wan"] == 60.0

        # 检查底层 service_period 存储
        db = Database(str(db_path))
        with db.connect() as conn:
            periods = {
                r["service_period"]
                for r in conn.execute("SELECT DISTINCT service_period FROM cost_and_cash_ledger WHERE is_voided = 0").fetchall()
            }
            assert periods == {"2024", "2025", "2026", "ALL"}


def test_single_year_keeps_black_box_projects():
    """回归测试 Bug 2：单年视图必须保留显式标记为该年度、但成本与回款全空的黑盒项目。"""
    with tempfile.TemporaryDirectory() as tmp:
        client, _ = _make_client(tmp)

        rows = [
            list(PILOT_HEADERS),
            ["2026未报账黑盒项目", "某省网信办", "赵六", 180, 140, "2026", "", "", "", "", "执行中", "", "2027-06-30", "刚签约尚未报账"],
            ["2026正常推进项目", "某城商行", "钱七", 200, 150, "2026", 40, 10, 5, 80, "执行中", 30, "2027-06-30", ""],
        ]
        res = client.post("/api/pilot/save-grid", json={"rows": rows, "as_of": FIXED_TODAY})
        assert res.status_code == 200

        ov_26 = client.get(f"/api/pilot/overview?year=2026&as_of={FIXED_TODAY}").json()
        assert ov_26["summary"]["project_count"] == 2
        assert ov_26["summary"]["missing_or_fake_count"] == 1
        by_name = {it["name"]: it for it in ov_26["items"]}
        assert "2026未报账黑盒项目" in by_name
        bb = by_name["2026未报账黑盒项目"]
        assert bb["profit_code"] == "black_box"
        assert bb["is_missing_or_fake"] is True
        assert bb["customer_name"] == "某省网信办"


def test_online_rename_and_row_deletion_sync():
    """验证携带 row_meta 在线改名不产生重复项目、删单年行清理该年台账、删全部行清理项目。"""
    with tempfile.TemporaryDirectory() as tmp:
        client, _ = _make_client(tmp)

        init_rows = [
            list(PILOT_HEADERS),
            ["待改名项目", "某国企信息中心", "林致远", 200, 150, "2025", 50, 10, 10, 80, "执行中", "", "2026-12-31", ""],
            ["待改名项目", "某国企信息中心", "林致远", 200, 150, "2026", 40, 5, 5, 40, "执行中", 10, "2026-12-31", ""],
            ["待删除项目", "某科技公司", "陈志远", 100, 80, "2026", 30, 0, 0, 20, "执行中", "", "2026-12-31", ""],
        ]
        client.post("/api/pilot/save-grid", json={"rows": init_rows, "as_of": FIXED_TODAY})

        grid = client.get("/api/pilot/grid").json()
        rows = grid["rows"]
        meta = grid["row_meta"]
        assert len(rows) == 4  # 1 表头 + 3 数据行
        assert len(meta) == 3

        # 1) 原地改名（把「待改名项目」2026 行改为「已更名项目」），同时删掉 2025 行和「待删除项目」的全部行
        kept_rows = [rows[0]]
        kept_meta = []
        for idx, r in enumerate(rows[1:]):
            if r[0] == "待改名项目" and r[5] == "2026":
                new_r = list(r)
                new_r[0] = "已更名项目"
                kept_rows.append(new_r)
                kept_meta.append(meta[idx])

        res = client.post(
            "/api/pilot/save-grid",
            json={"rows": kept_rows, "row_meta": kept_meta, "as_of": FIXED_TODAY},
        )
        assert res.status_code == 200
        body = res.json()
        assert body["deleted_count"] == 1
        ov = body["overview"]
        assert ov["summary"]["project_count"] == 1
        item = ov["items"][0]
        assert item["name"] == "已更名项目"
        assert item["customer_name"] == "某国企信息中心"
        # 2025 行被删后，仅剩 2026 年的投入 50 万与回款 40 万
        assert item["total_cost_wan"] == 50.0
        assert item["received_wan"] == 40.0
        assert ov["available_years"] == ["2026"]


def test_overview_all_vs_single_year_five_metrics_and_export_xlsx():
    """验证 6 个跨年样板在全周期 vs 2026 单年下的 5 类指标、客户甲方透出、by_owner、executive_diagnosis 与 3 表导出。"""
    with tempfile.TemporaryDirectory() as tmp:
        client, _ = _make_client(tmp)
        reset_resp = client.post("/api/pilot/reset-demo", json={"as_of": FIXED_TODAY})
        assert reset_resp.status_code == 200
        assert reset_resp.json()["total_saved"] == 6

        # 1) 全周期视角 year="all"
        ov_all = client.get(f"/api/pilot/overview?year=all&as_of={FIXED_TODAY}").json()
        assert ov_all["selected_year"] == "all"
        assert ov_all["available_years"] == ["2026", "2025", "2024"]
        assert ov_all["unassigned_year_count"] == 1

        s_all = ov_all["summary"]
        assert s_all["project_count"] == 6
        assert s_all["total_contract_wan"] == 1090.0  # 240+180+200+320+0+150，跨年合同绝不翻倍
        assert s_all["accepted_uncollected_wan"] == 280.0  # 能源集团 256 万 + 态势感知结项质保金 24 万
        assert s_all["loss_or_risk_count"] == 3  # 政务云薄利高危 + 零信任铁定亏损 + 省厅无合同纯失血
        assert s_all["missing_or_fake_count"] == 2  # 零信任(亏且漏人工) + 老旧安全网关(漏人工)
        assert s_all["overall_margin_pct"] is not None
        assert s_all["collection_rate_pct"] is not None
        assert len(s_all["stage_distribution"]) == 5
        assert len(ov_all["by_owner"]) == 6
        assert ov_all["executive_diagnosis"]["headline"]
        top_actions = ov_all["executive_diagnosis"]["top_actions"]
        assert 1 <= len(top_actions) <= 3
        # 优先动作文案中自然带出客户/甲方
        assert any("甲方：" in act["title"] for act in top_actions)

        items_all = {it["name"]: it for it in ov_all["items"]}
        assert items_all["云安全态势感知平台一期建设"]["profit_code"] == "settled_profit"
        assert items_all["云安全态势感知平台一期建设"]["customer_name"] == "华东某市大数据局"
        assert items_all["政务云等保三级持续托管改造"]["profit_code"] == "high_risk_loss"
        assert items_all["金融行业零信任网关集成项目"]["profit_code"] == "confirmed_loss"
        assert "未含人工" in items_all["金融行业零信任网关集成项目"]["profit_label"]
        assert items_all["能源集团云原生安全防护体系"]["accepted_uncollected_wan"] == 256.0
        assert items_all["能源集团云原生安全防护体系"]["customer_name"] == "某能源集团数科公司"
        assert items_all["某省厅攻防演练驻场应急保障"]["profit_code"] == "no_contract_bleed"
        assert items_all["老旧安全网关运维历史遗留账"]["profit_code"] == "missing_labor"

        # 2) 单年视角 year="2026"（排除仅 2024-2025 的结项项目与 ALL 未分年老账）
        ov_26 = client.get(f"/api/pilot/overview?year=2026&as_of={FIXED_TODAY}").json()
        assert ov_26["selected_year"] == "2026"
        assert ov_26["unassigned_year_count"] == 1
        s_26 = ov_26["summary"]
        assert s_26["project_count"] == 4  # 政务云 + 零信任 + 能源集团 + 省厅
        assert s_26["year_total_cost_wan"] == 283.0  # 48 + 92 + 75 + 68
        assert s_26["year_received_wan"] == 0.0
        assert s_26["year_net_cashflow_wan"] == -283.0
        assert s_26["yoy_cost_pct"] is not None  # 有 2025 年数据可比
        assert len(ov_26["by_owner"]) == 4
        # 单年视角仍保留全周期盈亏判断对照
        it_26 = {it["name"]: it for it in ov_26["items"]}
        assert "老旧安全网关运维历史遗留账" not in it_26
        assert "云安全态势感知平台一期建设" not in it_26
        assert it_26["金融行业零信任网关集成项目"]["year_total_cost_wan"] == 92.0
        assert it_26["金融行业零信任网关集成项目"]["profit_code"] == "confirmed_loss"

        # 3) 导出 Excel 诊断报告（全周期与 2026 年度均返回 3 个工作表，且项目诊断明细含客户/甲方列）
        exp_all = client.get(f"/api/pilot/export?year=all&as_of={FIXED_TODAY}")
        assert exp_all.status_code == 200
        sheets_all = read_xlsx_bytes(exp_all.content)
        assert list(sheets_all.keys()) == ["经营诊断总览", "项目诊断明细", "负责人汇总"]
        assert "客户/甲方" in sheets_all["项目诊断明细"][0]
        assert len(sheets_all["项目诊断明细"]) == 7  # 1 表头 + 6 项目
        assert len(sheets_all["负责人汇总"]) == 7  # 1 表头 + 6 负责人

        exp_26 = client.get(f"/api/pilot/export?year=2026&as_of={FIXED_TODAY}")
        assert exp_26.status_code == 200
        sheets_26 = read_xlsx_bytes(exp_26.content)
        assert list(sheets_26.keys()) == ["经营诊断总览", "项目诊断明细", "负责人汇总"]
        assert "客户/甲方" in sheets_26["项目诊断明细"][0]
        assert len(sheets_26["项目诊断明细"]) == 5  # 1 表头 + 4 活跃项目

        # 4) 14 列 3 分区模板下载验证
        t_blank = client.get("/api/pilot/template")
        assert t_blank.status_code == 200
        assert read_xlsx_bytes(t_blank.content)[PILOT_SHEET_NAME][0] == list(PILOT_HEADERS)
        assert len(PILOT_HEADERS) == 14


def test_minimal_three_page_frontend_entry():
    """验证阶段 B 默认首页保持严格 3 个导航入口（盘账总览 / AI 经营分析 / 在线盘账），绝不恢复旧版复杂菜单。"""
    with tempfile.TemporaryDirectory() as tmp:
        client, _ = _make_client(tmp)
        resp = client.get("/")
        assert resp.status_code == 200
        html = resp.text

        nav_views = re.findall(r'<button[^>]*class="nav-item[^"]*"[^>]*data-view="([^"]+)"', html)
        assert nav_views == ["pilot_overview", "pilot_ai", "pilot_sheet"], f"期望 3 个极简入口，实际为: {nav_views}"
        assert "盘账总览" in html
        assert "AI 经营分析" in html
        assert "在线盘账 / 导表" in html
        for forbidden in ("知识图谱", "制度与口径", "工时补录", "模式切换"):
            assert forbidden not in html


def test_lineage_portfolio_and_project_upstream():
    """验证 GET /api/pilot/lineage 部门级与项目级溯源，以及项目详情附带 lineage。"""
    with tempfile.TemporaryDirectory() as tmp:
        client, _ = _make_client(tmp)
        reset_resp = client.post("/api/pilot/reset-demo", json={"as_of": FIXED_TODAY})
        assert reset_resp.status_code == 200

        # 1) 部门级指标向上溯源：已验收未回款
        r_uncol = client.get(f"/api/pilot/lineage?target=accepted_uncollected&year=all&as_of={FIXED_TODAY}")
        assert r_uncol.status_code == 200
        d_uncol = r_uncol.json()
        assert d_uncol["scope"] == "portfolio"
        assert d_uncol["target"] == "accepted_uncollected"
        assert d_uncol["value_wan"] == 280.0
        assert d_uncol["formula"]
        assert d_uncol["definition"]
        assert len(d_uncol["source_batches"]) >= 1
        assert d_uncol["source_batches"][0]["filename"] == "云安全部_跨年6个典型烂账演示样板.xlsx"
        assert d_uncol["source_batches"][0]["data_as_of"] == FIXED_TODAY
        # 逐项目贡献按降序排列：能源集团 256 万排第一
        assert d_uncol["contributions"][0]["project_name"] == "能源集团云原生安全防护体系"
        assert d_uncol["contributions"][0]["contribution_wan"] == 256.0
        assert d_uncol["contributions"][0]["customer_name"] == "某能源集团数科公司"

        # 2) 部门级指标向上溯源：2026 年度净现金流
        r_cf = client.get(f"/api/pilot/lineage?target=year_net_cashflow&year=2026&as_of={FIXED_TODAY}")
        assert r_cf.status_code == 200
        d_cf = r_cf.json()
        assert d_cf["selected_year"] == "2026"
        assert d_cf["value_wan"] == -283.0
        assert len(d_cf["contributions"]) == 4

        # 3) 项目级 L0→L1→L2→L3 向上溯源（挑漏报人工的「老旧安全网关运维历史遗留账」）
        ov = client.get(f"/api/pilot/overview?year=all&as_of={FIXED_TODAY}").json()
        legacy = next(it for it in ov["items"] if it["name"] == "老旧安全网关运维历史遗留账")
        pid = legacy["project_id"]

        r_proj = client.get(f"/api/pilot/lineage?target=diagnosis&project_id={pid}&as_of={FIXED_TODAY}")
        assert r_proj.status_code == 200
        d_proj = r_proj.json()
        assert d_proj["scope"] == "project"
        assert d_proj["project_id"] == pid
        assert d_proj["source_meta"]["filename"] == "云安全部_跨年6个典型烂账演示样板.xlsx"
        assert len(d_proj["layers"]["L0"]) >= 3
        assert len(d_proj["layers"]["L1"]) >= 1
        assert any(r["rule_code"] == "missing_labor" for r in d_proj["layers"]["L2"])
        assert len(d_proj["layers"]["L3"]) == 3
        bp_fields = {bp["field"] for bp in d_proj["missing_breakpoints"]}
        assert "labor_cost" in bp_fields
        assert "etc_cost" in bp_fields
        assert "fiscal_year" in bp_fields
        assert len(d_proj["evidence_chain"]) == 3

        # 4) GET /api/pilot/projects/{pid}/details 包含 lineage
        det = client.get(f"/api/pilot/projects/{pid}/details?as_of={FIXED_TODAY}").json()
        assert "lineage" in det
        assert det["lineage"]["project_id"] == pid
        assert len(det["lineage"]["nodes"]["L0"]) == 14
        assert len(det["lineage"]["nodes"]["L1"]) == 10
        assert len(det["lineage"]["evidence_chain"]) == 3


def test_simulate_field_impact_pure_in_memory():
    """验证 POST /api/pilot/simulate 纯内存向下推演准确，且绝不修改数据库原值。"""
    with tempfile.TemporaryDirectory() as tmp:
        client, _ = _make_client(tmp)
        client.post("/api/pilot/reset-demo", json={"as_of": FIXED_TODAY})

        ov_before = client.get(f"/api/pilot/overview?year=all&as_of={FIXED_TODAY}").json()
        by_name = {it["name"]: it for it in ov_before["items"]}

        # 场景 1：给漏报人工的「老旧安全网关运维历史遗留账」（合同150、目标105、采购22）补填人工 60 万 + ETC 10 万
        # 总成本 82 + ETC 10 = 92 <= 目标 105，利润 58 万（38.7%）-> 从 missing_labor 翻转为 projected_profit
        legacy = by_name["老旧安全网关运维历史遗留账"]
        sim1 = client.post(
            "/api/pilot/simulate",
            json={
                "project_id": legacy["project_id"],
                "year": "all",
                "overrides": {"labor_wan": 60, "etc_wan": 10},
                "as_of": FIXED_TODAY,
            },
        )
        assert sim1.status_code == 200
        body1 = sim1.json()
        assert body1["before"]["project"]["profit_code"] == "missing_labor"
        assert body1["after"]["project"]["profit_code"] == "projected_profit"
        assert body1["delta"]["project"]["rating_flipped"] is True
        assert body1["after"]["project"]["projected_profit_wan"] == 58.0
        assert body1["delta"]["portfolio"]["missing_or_fake_count"] == -1

        # 场景 2：给「能源集团云原生安全防护体系」（已验收未回款 256 万，当前回款 64 万）增加回款到 264 万（+200 万）
        # 部门净垫资同步下降 200 万，部门已验收未回款同步下降 200 万
        energy = by_name["能源集团云原生安全防护体系"]
        sim2 = client.post(
            "/api/pilot/simulate",
            json={
                "project_id": energy["project_id"],
                "year": "all",
                "overrides": {"received_wan": 264},
                "as_of": FIXED_TODAY,
            },
        )
        assert sim2.status_code == 200
        body2 = sim2.json()
        assert body2["delta"]["project"]["net_advance_wan"] == -200.0
        assert body2["delta"]["project"]["accepted_uncollected_wan"] == -200.0
        assert body2["delta"]["portfolio"]["total_net_advance_wan"] == -200.0
        assert body2["delta"]["portfolio"]["accepted_uncollected_wan"] == -200.0

        # 严格校验数据库原值未被修改
        ov_after = client.get(f"/api/pilot/overview?year=all&as_of={FIXED_TODAY}").json()
        assert ov_after["summary"]["total_net_advance_wan"] == ov_before["summary"]["total_net_advance_wan"]
        assert ov_after["summary"]["accepted_uncollected_wan"] == ov_before["summary"]["accepted_uncollected_wan"]
        after_legacy = next(it for it in ov_after["items"] if it["project_id"] == legacy["project_id"])
        assert after_legacy["profit_code"] == "missing_labor"
        assert after_legacy["labor_wan"] is None


def test_build_lineage_fact_packet_structure():
    """验证 build_lineage_fact_packet 输出紧凑且结构完整（供阶段 B AI 经营分析师复用）。"""
    with tempfile.TemporaryDirectory() as tmp:
        db_path = Path(tmp) / "pilot_packet_test.db"
        app = create_app(db_path=str(db_path), seed=False)
        client = TestClient(app)
        client.post("/api/pilot/reset-demo", json={"as_of": FIXED_TODAY})

        packet = app.state.container.pilot.get_lineage_fact_packet(
            year="all",
            as_of=date.fromisoformat(FIXED_TODAY),
        )
        assert packet["schema_version"] == "1.0"
        assert packet["as_of"] == FIXED_TODAY
        assert packet["selected_year"] == "all"
        assert packet["portfolio_metrics"]["project_count"] == 6
        assert packet["portfolio_metrics"]["total_contract_wan"] == 1090.0
        assert len(packet["projects"]) == 6
        assert packet["missing_breakpoints_summary"]["total_count"] > 0
        assert len(packet["missing_breakpoints_summary"]["by_field"]) >= 1

        sample_proj = packet["projects"][0]
        assert set(sample_proj.keys()) == {
            "project_id",
            "project_code",
            "name",
            "customer_name",
            "owner",
            "pilot_status",
            "l0_fields",
            "l1_metrics",
            "l2_rules",
            "l3_conclusion",
            "missing_breakpoints",
            "source_meta",
        }
        assert len(sample_proj["l0_fields"]) == 14
        assert len(sample_proj["l1_metrics"]) == 10


def test_pilot_ai_unconfigured_returns_503():
    """验证未配置真实 DEEPSEEK_API_KEY 时：状态接口返回 disabled，分析接口严格返回 HTTP 503（绝不伪造 AI 报告）。"""
    from pmp.ai.client import AIConfig, OpenAICompatibleClient

    with tempfile.TemporaryDirectory() as tmp:
        db_path = Path(tmp) / "pilot_ai_503.db"
        app = create_app(db_path=str(db_path), seed=False)
        app.state.container.pilot_analyst.client = OpenAICompatibleClient(
            AIConfig(base_url="https://api.deepseek.com", api_key="", model="deepseek-flash")
        )
        client = TestClient(app)
        client.post("/api/pilot/reset-demo", json={"as_of": FIXED_TODAY})

        st = client.get("/api/pilot/ai/status")
        assert st.status_code == 200
        assert st.json()["enabled"] is False

        res = client.post("/api/pilot/ai/analyze", json={"mode": "diagnosis", "year": "all", "as_of": FIXED_TODAY})
        assert res.status_code == 503
        body = res.json()
        assert body["error_code"] == "AI_SERVICE_ERROR"
        assert "DEEPSEEK_API_KEY" in body["error"]


def test_pilot_ai_analyst_tools_and_simulations():
    """验证 AI 经营分析师复用阶段 A 3 个只读血缘工具、收集 What-If 推演卡片且绝不写库。"""
    from pmp.ai.client import AIConfig, OpenAICompatibleClient

    class _StubDeepSeekClient(OpenAICompatibleClient):
        def __init__(self, target_pid: int) -> None:
            super().__init__(AIConfig(base_url="https://api.deepseek.com", api_key="sk-test-stub-key", model="deepseek-flash"))
            self.target_pid = target_pid

        def chat_with_tools(self, messages, tools, tool_executor, *, temperature=0.2, max_rounds=4):
            assert max_rounds == 5
            assert temperature == 0.2
            tool_names = [t["function"]["name"] for t in tools]
            assert tool_names == ["get_lineage_fact_packet", "trace_lineage", "simulate_what_if"]

            pkt = tool_executor("get_lineage_fact_packet", {"year": "all"})
            assert pkt["portfolio_metrics"]["project_count"] == 6

            tr = tool_executor("trace_lineage", {"target": "accepted_uncollected", "year": "all"})
            assert tr["value_wan"] == 280.0

            sim = tool_executor(
                "simulate_what_if",
                {"project_id": self.target_pid, "overrides": {"received_wan": 264}, "year": "all"},
            )
            assert sim["delta"]["portfolio"]["accepted_uncollected_wan"] == -200.0

            return {
                "content": (
                    f"### 核心结论\n"
                    f"- 优先催收 [能源集团云原生安全防护体系](lineage://project/{self.target_pid})，"
                    f"可将 [已验收未回款](lineage://kpi/accepted_uncollected) 压降 200 万。"
                ),
                "reasoning_content": "",
                "tool_calls_used": [
                    {"name": "get_lineage_fact_packet", "arguments": {"year": "all"}},
                    {"name": "trace_lineage", "arguments": {"target": "accepted_uncollected", "year": "all"}},
                    {"name": "simulate_what_if", "arguments": {"project_id": self.target_pid, "overrides": {"received_wan": 264}}},
                ],
                "model": "deepseek-flash",
                "usage": {"total_tokens": 420},
                "latency_ms": 120,
            }

    with tempfile.TemporaryDirectory() as tmp:
        db_path = Path(tmp) / "pilot_ai_ok.db"
        app = create_app(db_path=str(db_path), seed=False)
        client = TestClient(app)
        client.post("/api/pilot/reset-demo", json={"as_of": FIXED_TODAY})

        ov_before = client.get(f"/api/pilot/overview?year=all&as_of={FIXED_TODAY}").json()
        energy = next(it for it in ov_before["items"] if it["name"] == "能源集团云原生安全防护体系")
        energy_pid = energy["project_id"]

        app.state.container.pilot_analyst.client = _StubDeepSeekClient(energy_pid)

        # 1) 状态就绪
        st = client.get("/api/pilot/ai/status").json()
        assert st["enabled"] is True
        assert st["model"] == "deepseek-flash"

        # 2) 深度经营归因报告（diagnosis）
        r_diag = client.post("/api/pilot/ai/analyze", json={"mode": "diagnosis", "year": "all", "as_of": FIXED_TODAY})
        assert r_diag.status_code == 200
        d_diag = r_diag.json()
        assert d_diag["mode"] == "diagnosis"
        assert f"lineage://project/{energy_pid}" in d_diag["content"]
        assert "lineage://kpi/accepted_uncollected" in d_diag["content"]
        assert len(d_diag["tool_traces"]) == 3
        assert len(d_diag["simulations"]) == 1
        assert d_diag["simulations"][0]["delta"]["portfolio"]["total_net_advance_wan"] == -200.0
        assert d_diag["simulations"][0]["delta"]["portfolio"]["accepted_uncollected_wan"] == -200.0

        # 3) 自由追问（qa）及空问题校验
        r_bad = client.post("/api/pilot/ai/analyze", json={"mode": "qa", "question": "   ", "year": "all"})
        assert r_bad.status_code == 400

        r_qa = client.post(
            "/api/pilot/ai/analyze",
            json={"mode": "qa", "question": "如果能源集团回款200万，部门垫资降多少？", "year": "all", "as_of": FIXED_TODAY},
        )
        assert r_qa.status_code == 200
        assert r_qa.json()["mode"] == "qa"
        assert len(r_qa.json()["simulations"]) == 1

        # 4) 只读安全校验：数据库原值零修改
        ov_after = client.get(f"/api/pilot/overview?year=all&as_of={FIXED_TODAY}").json()
        assert ov_after["summary"]["accepted_uncollected_wan"] == ov_before["summary"]["accepted_uncollected_wan"]
        assert ov_after["summary"]["total_net_advance_wan"] == ov_before["summary"]["total_net_advance_wan"]

        # 5) 四宫格过会汇报模式（mode='quadrant'）
        r_quad = client.post("/api/pilot/ai/analyze", json={"mode": "quadrant", "year": "all", "as_of": FIXED_TODAY})
        assert r_quad.status_code == 200
        assert r_quad.json()["mode"] == "quadrant"


def test_meeting_dashboard_lights_countdown_decisions_quadrant_and_grid_options():
    """验证“一屏清”过会驾驶舱：红黄绿灯、30天倒计时、[需拍板]/[需协调]待决策议题、四宫格与在线表下拉选项。"""
    with tempfile.TemporaryDirectory() as tmp:
        client, _ = _make_client(tmp)

        rows = [
            list(PILOT_HEADERS),
            # 红灯 + 已超期 + 无合同 + 显式 [需拍板]
            ["省厅应急项目", "某省厅", "张三", 0, 50, "2026", 30, 10, 0, 0, "无合同先实施", "", "2026-11-20", "[需拍板] 无合同继续垫资需领导定是否止损"],
            # 黄灯（30天内待验收 + 显式 [需协调]）
            ["国企二期项目", "某国企", "李四", 200, 150, "2026", 60, 20, 10, 120, "待验收", 10, "2027-01-10", "[需协调] 甲方验收签字卡在信息中心"],
            # 黄灯（缺人工）
            ["历史运维项目", "某银行", "张三", 150, 110, "2026", "", 10, 10, 60, "执行中", "", "2027-06-30", "人工成本待补"],
            # 绿灯（正常推进，毛利健康、未超期且无待决策标记）
            ["标杆受控项目", "某央企", "李四", 200, 150, "2026", 50, 10, 10, 100, "执行中", 30, "2027-08-30", "正常推进"],
        ]
        res = client.post("/api/pilot/save-grid", json={"rows": rows, "as_of": FIXED_TODAY})
        assert res.status_code == 200

        ov = res.json()["overview"]
        s = ov["summary"]
        by_name = {it["name"]: it for it in ov["items"]}

        # 1) 红黄绿灯分类与负责人红黄绿灯统计
        assert by_name["省厅应急项目"]["health_light"] == "red"
        assert by_name["国企二期项目"]["health_light"] == "yellow"
        assert by_name["历史运维项目"]["health_light"] == "yellow"
        assert by_name["标杆受控项目"]["health_light"] == "green"
        assert s["health_lights"] == {"red": 1, "yellow": 2, "green": 1}

        owners = {o["owner"]: o for o in ov["by_owner"]}
        assert owners["张三"]["red_count"] == 1
        assert owners["张三"]["yellow_count"] == 1
        assert owners["张三"]["overdue_count"] == 1
        assert owners["李四"]["yellow_count"] == 1
        assert owners["李四"]["green_count"] == 1

        # 2) 30天验收倒计时与过会倒计时条
        assert by_name["省厅应急项目"]["days_to_acceptance"] == -30
        assert by_name["国企二期项目"]["days_to_acceptance"] == 21
        assert by_name["国企二期项目"]["is_due_within_30d"] is True
        assert s["countdown"]["overdue_count"] == 1
        assert s["countdown"]["max_overdue_days"] == 30
        assert s["countdown"]["due_within_30d_count"] == 1
        assert s["countdown"]["no_contract_count"] == 1
        assert s["countdown"]["needs_decision_count"] == 2

        # 3) [需拍板]/[需协调] 标记与待决策议题专区 + 过滤桶
        assert by_name["省厅应急项目"]["decision_tags"] == ["需拍板"]
        assert by_name["国企二期项目"]["decision_tags"] == ["需协调"]
        assert "needs_decision" in by_name["国企二期项目"]["filter_buckets"]
        assert "due_30d" in by_name["国企二期项目"]["filter_buckets"]
        assert "no_contract" in by_name["省厅应急项目"]["filter_buckets"]
        assert "light_red" in by_name["省厅应急项目"]["filter_buckets"]
        assert "light_green" in by_name["标杆受控项目"]["filter_buckets"]

        dec_names = [d["project_name"] for d in s["decision_items"]]
        assert "省厅应急项目" in dec_names
        assert "国企二期项目" in dec_names

        # 4) 确定性四宫格汇报结构
        mq = s["meeting_quadrant"]
        assert set(mq.keys()) == {"progress", "issues", "next_actions", "support_needed"}
        assert len(mq["issues"]) >= 1
        assert len(mq["support_needed"]) >= 1

        # 5) GET /api/pilot/grid 返回下拉选项（状态锁定 5 枚举 + 负责人/年度候选）
        grid = client.get("/api/pilot/grid").json()
        assert grid["status_options"] == ["执行中", "待验收", "已验收未结清", "已结项", "无合同先实施"]
        assert "张三" in grid["owner_options"]
        assert "李四" in grid["owner_options"]
        assert "2026" in grid["year_options"]

        # 6) 导出 Excel 包含健康灯分布、30天内待验收、需拍板/协调统计，以及明细表健康灯与过会标记列
        exp = client.get(f"/api/pilot/export?year=all&as_of={FIXED_TODAY}")
        assert exp.status_code == 200
        exp_sheets = read_xlsx_bytes(exp.content)
        ov_sheet_text = "\n".join(str(cell) for row in exp_sheets["经营诊断总览"] for cell in row)
        assert "健康灯分布（红/黄/绿）" in ov_sheet_text
        assert "30天内待验收项目数" in ov_sheet_text
        assert "标记需拍板/协调项目数" in ov_sheet_text
        detail_headers = exp_sheets["项目诊断明细"][0]
        assert "健康灯" in detail_headers
        assert "过会标记" in detail_headers

        # 7) 血缘展示文案零 ETC / EAC 缩写
        hist_pid = by_name["历史运维项目"]["project_id"]
        lin = client.get(f"/api/pilot/lineage?target=diagnosis&project_id={hist_pid}&as_of={FIXED_TODAY}").json()
        for step in lin["evidence_chain"]:
            for it in step.get("items") or []:
                for k in ("label", "value", "formula", "actual", "threshold"):
                    val = str(it.get(k) or "")
                    assert "ETC" not in val and "EAC" not in val, f"血缘文案残留术语: {val}"
        for bp in lin["missing_breakpoints"]:
            assert "ETC" not in bp["label"] and "EAC" not in bp["label"]



