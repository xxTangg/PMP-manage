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


def test_cross_year_13col_idempotency_and_12col_compat():
    """验证 13 列跨年多行防合同额翻倍、单年覆写不冲刷其他年度，以及兼容旧 12 列与 ALL 未分年。"""
    with tempfile.TemporaryDirectory() as tmp:
        client, db_path = _make_client(tmp)

        rows_13 = [
            list(PILOT_HEADERS),
            ["跨年云安全项目", "2024", "林致远", "执行中", 300, 220, 40, 10, 10, "", 90, "2026-12-31", "2024 首年"],
            ["跨年云安全项目", "2025", "林致远", "执行中", 300, 220, 60, 20, 15, "", 120, "2026-12-31", "2025 续建"],
            ["跨年云安全项目", "2026", "林致远", "待验收", 300, 220, 30, 5, 5, 10, 0, "2026-12-31", "2026 收尾"],
        ]

        # 保存 2 次验证完全幂等且合同额绝不翻倍
        r1 = client.post("/api/pilot/save-grid", json={"rows": rows_13, "as_of": FIXED_TODAY})
        assert r1.status_code == 200
        r2 = client.post("/api/pilot/save-grid", json={"rows": rows_13, "as_of": FIXED_TODAY})
        assert r2.status_code == 200

        ov_all = r2.json()["overview"]
        assert ov_all["summary"]["project_count"] == 1
        assert ov_all["summary"]["total_contract_wan"] == 300.0  # 绝不是 900！
        assert ov_all["summary"]["total_cost_wan"] == 195.0  # 60 + 95 + 40
        assert ov_all["summary"]["total_received_wan"] == 210.0  # 90 + 120 + 0
        assert ov_all["available_years"] == ["2026", "2025", "2024"]

        # 通过上传局部文件仅更新 2026 年人工（30 -> 50），验证 2024 / 2025 台账未被冲刷
        patch_2026 = [
            list(PILOT_HEADERS),
            ["跨年云安全项目", "2026", "林致远", "待验收", 300, 220, 50, 5, 5, 10, 30, "2026-12-31", "2026 补录"],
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

        # 兼容旧 12 列（无统计年度列）上传 -> 自动归入 ALL 未分年，且不误删已有跨年项目
        old_12_headers = [h for h in PILOT_HEADERS if h != "统计年度"]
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
        ov_compat = u2.json()["overview"]
        assert ov_compat["summary"]["project_count"] == 2
        assert ov_compat["unassigned_year_count"] == 1

        # 检查底层 service_period 存储
        db = Database(str(db_path))
        with db.connect() as conn:
            periods = {
                r["service_period"]
                for r in conn.execute("SELECT DISTINCT service_period FROM cost_and_cash_ledger WHERE is_voided = 0").fetchall()
            }
            assert periods == {"2024", "2025", "2026", "ALL"}


def test_online_rename_and_row_deletion_sync():
    """验证携带 row_meta 在线改名不产生重复项目、删单年行清理该年台账、删全部行清理项目。"""
    with tempfile.TemporaryDirectory() as tmp:
        client, _ = _make_client(tmp)

        init_rows = [
            list(PILOT_HEADERS),
            ["待改名项目", "2025", "林致远", "执行中", 200, 150, 50, 10, 10, "", 80, "2026-12-31", ""],
            ["待改名项目", "2026", "林致远", "执行中", 200, 150, 40, 5, 5, 10, 40, "2026-12-31", ""],
            ["待删除项目", "2026", "陈志远", "执行中", 100, 80, 30, 0, 0, "", 20, "2026-12-31", ""],
        ]
        client.post("/api/pilot/save-grid", json={"rows": init_rows, "as_of": FIXED_TODAY})

        grid = client.get("/api/pilot/grid").json()
        rows = grid["rows"]
        meta = grid["row_meta"]
        assert len(rows) == 4  # 1 表头 + 3 数据行
        assert len(meta) == 3

        # 1) 原地改名（把「待改名项目」两行均改为「已更名项目」），同时删掉「待改名项目」的 2025 行和「待删除项目」的全部行
        kept_rows = [rows[0]]
        kept_meta = []
        for idx, r in enumerate(rows[1:]):
            if r[0] == "待改名项目" and r[1] == "2026":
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
        # 2025 行被删后，仅剩 2026 年的投入 50 万与回款 40 万
        assert item["total_cost_wan"] == 50.0
        assert item["received_wan"] == 40.0
        assert ov["available_years"] == ["2026"]


def test_overview_all_vs_single_year_five_metrics_and_export_xlsx():
    """验证 6 个跨年样板在全周期 vs 2026 单年下的 5 类指标、by_owner、executive_diagnosis 与 3 表导出。"""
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
        assert 1 <= len(ov_all["executive_diagnosis"]["top_actions"]) <= 3

        items_all = {it["name"]: it for it in ov_all["items"]}
        assert items_all["云安全态势感知平台一期建设"]["profit_code"] == "settled_profit"
        assert items_all["政务云等保三级持续托管改造"]["profit_code"] == "high_risk_loss"
        assert items_all["金融行业零信任网关集成项目"]["profit_code"] == "confirmed_loss"
        assert "未含人工" in items_all["金融行业零信任网关集成项目"]["profit_label"]
        assert items_all["能源集团云原生安全防护体系"]["accepted_uncollected_wan"] == 256.0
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

        # 3) 导出 Excel 诊断报告（全周期与 2026 年度均返回 3 个工作表）
        exp_all = client.get(f"/api/pilot/export?year=all&as_of={FIXED_TODAY}")
        assert exp_all.status_code == 200
        sheets_all = read_xlsx_bytes(exp_all.content)
        assert list(sheets_all.keys()) == ["经营诊断总览", "项目诊断明细", "负责人汇总"]
        assert len(sheets_all["项目诊断明细"]) == 7  # 1 表头 + 6 项目
        assert len(sheets_all["负责人汇总"]) == 7  # 1 表头 + 6 负责人

        exp_26 = client.get(f"/api/pilot/export?year=2026&as_of={FIXED_TODAY}")
        assert exp_26.status_code == 200
        sheets_26 = read_xlsx_bytes(exp_26.content)
        assert list(sheets_26.keys()) == ["经营诊断总览", "项目诊断明细", "负责人汇总"]
        assert len(sheets_26["项目诊断明细"]) == 5  # 1 表头 + 4 活跃项目

        # 4) 13 列模板下载验证
        t_blank = client.get("/api/pilot/template")
        assert t_blank.status_code == 200
        assert read_xlsx_bytes(t_blank.content)[PILOT_SHEET_NAME][0] == list(PILOT_HEADERS)
        assert len(PILOT_HEADERS) == 13


def test_minimal_two_page_frontend_entry():
    """验证默认首页保持严格 2 个导航入口，无模式切换开关或多余菜单。"""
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
