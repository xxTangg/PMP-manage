"""极简盘账应用服务：14 列 3 分区跨年幂等入库、年度切片与全周期对照、4 层字段血缘溯源与假设试算、Excel 诊断报告导出。"""

from __future__ import annotations

import csv
import hashlib
import io
import json
import os
import re
import sqlite3
import uuid
from datetime import date, datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from pmp.application.data_governance import DataGovernanceCoordinator
from pmp.application.excel_tables import (
    PILOT_HEADERS,
    PILOT_SHEET_NAME,
    _parse_number,
    _stat_date,
    match_pilot_headers,
)
from pmp.domain.config import DEFAULT_MARGIN_BY_BUSINESS_TYPE, UNMAPPED_COST_CATEGORY
from pmp.domain.models import BaselinePlan, CostAndCashLedger, ImportBatch, Project
from pmp.domain.pilot_diagnosis import (
    PILOT_STATUSES,
    diagnose_pilot_project,
    summarize_pilot_portfolio,
)
from pmp.domain.pilot_lineage import (
    build_lineage_fact_packet,
    build_project_lineage,
    simulate_field_impact,
    trace_upstream,
)
from pmp.domain.rules import determine_scale_level
from pmp.infra.database import Database
from pmp.infra.pilot_seed import get_pilot_demo_grid_rows, get_pilot_demo_specs
from pmp.infra.repos import BaselineRepo, FieldDefRepo, ImportRepo, LedgerRepo, ProjectRepo
from pmp.infra.xlsx_reader import read_xlsx_bytes, write_xlsx_bytes


PILOT_TO_CORE_STATUS: Dict[str, str] = {
    "执行中": "已立项执行",
    "待验收": "验收中",
    "已验收未结清": "决算中",
    "已结项": "已关闭",
    "无合同先实施": "已立项执行",
}

CORE_TO_PILOT_STATUS: Dict[str, str] = {
    "商机筹备": "执行中",
    "已立项执行": "执行中",
    "验收中": "待验收",
    "决算中": "已验收未结清",
    "已关闭": "已结项",
    "已终止": "已结项",
}

LABOR_CATEGORIES = {"自有员工成本", "劳务派遣成本", "人工分摊", "人力成本"}
SUBCONTRACT_CATEGORIES = {"外协服务费", "分包/外协", "外协分包"}
FISCAL_YEAR_ALL = "ALL"


def _clean_text(val: Any) -> str:
    if val is None:
        return ""
    s = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", str(val))
    return s.strip()


def _parse_wan_to_yuan(val: Any) -> Optional[float]:
    """解析以万元为主的数值，严格区分未填(None)与真实0(0.0)；若自带'元'字则按元解析。"""
    if val is None:
        return None
    if isinstance(val, str) and not val.strip():
        return None
    return _parse_number(val, unit_multiplier=10000.0)


def _format_yuan_to_grid_wan(val: Optional[float]) -> Any:
    if val is None:
        return ""
    w = round(float(val) / 10000.0, 2)
    return int(round(w)) if abs(w - round(w)) < 1e-6 else w


def _normalize_fiscal_year(raw: Any, row_num: Optional[int] = None) -> str:
    """规范化统计年度：4 位年份返回 'YYYY'；留空或 '累计'/'历史累计'/'ALL' 返回 'ALL'。"""
    if raw is None:
        return FISCAL_YEAR_ALL
    if isinstance(raw, (int, float)):
        iv = int(round(float(raw)))
        if 1990 <= iv <= 2100 and abs(float(raw) - iv) < 1e-6:
            return str(iv)
    s = _clean_text(raw)
    if not s or s.upper() in ("ALL", "累计", "历史累计", "未分年", "全部", "总计", "-", "--"):
        return FISCAL_YEAR_ALL
    m = re.fullmatch(r"(?:FY)?(\d{4})(?:年|年度)?", s, flags=re.IGNORECASE)
    if m:
        yr = int(m.group(1))
        if 1990 <= yr <= 2100:
            return str(yr)
    prefix = f"第 {row_num} 行" if row_num is not None else ""
    raise ValueError(f"{prefix}统计年度格式无效：「{s}」（请填 4 位年份如 2026，或留空表示未分年累计）。")


def _normalize_ledger_period(service_period: str) -> str:
    s = _clean_text(service_period)
    if not s or s.upper() == FISCAL_YEAR_ALL:
        return FISCAL_YEAR_ALL
    m = re.match(r"^(\d{4})", s)
    return m.group(1) if m else FISCAL_YEAR_ALL


def _year_sort_key_desc(fy: str) -> Tuple[int, int]:
    """年份优先级排序键（降序用）：4 位年份越大越优先，其次 'ALL'。"""
    if fy != FISCAL_YEAR_ALL and fy.isdigit():
        return (1, int(fy))
    return (0, 0)


def _year_sort_key_asc(fy: str) -> Tuple[int, int]:
    """表格展示排序键（升序用）：4 位年份升序在前，未分年 'ALL' 置后。"""
    if fy != FISCAL_YEAR_ALL and fy.isdigit():
        return (0, int(fy))
    return (1, 0)


def _normalize_pilot_status(raw: str, contract_amount: Optional[float]) -> str:
    s = _clean_text(raw)
    if s in PILOT_STATUSES:
        return s
    aliases = {
        "已立项执行": "执行中",
        "进行中": "执行中",
        "实施中": "执行中",
        "验收中": "待验收",
        "决算中": "已验收未结清",
        "已验收": "已验收未结清",
        "已关闭": "已结项",
        "已完成": "已结项",
        "结项": "已结项",
        "无合同": "无合同先实施",
    }
    if s in aliases:
        return aliases[s]
    if contract_amount is not None and contract_amount <= 0 and "无合同" in s:
        return "无合同先实施"
    return "执行中"


def _delete_project_cascade(conn: sqlite3.Connection, project_id: int) -> None:
    """在线删行且项目无剩余年度行时，同步清理项目及关联台账记录。"""
    child_tables = [
        "cost_and_cash_ledger",
        "timesheet_entries",
        "labor_allocations",
        "process_settlements",
        "change_and_risk_records",
        "settlement_and_closeout",
        "contracts",
        "invoice_trackings",
        "evidence_items",
        "entity_links",
        "extracted_clues",
        "project_snapshots",
        "risk_cases",
        "ai_triage_reports",
        "baseline_plans",
    ]
    for tbl in child_tables:
        try:
            conn.execute(f"DELETE FROM {tbl} WHERE project_id = ?", (project_id,))
        except sqlite3.OperationalError:
            pass
    conn.execute("DELETE FROM projects WHERE id = ?", (project_id,))


class PilotReconcileService:
    """极简盘账 13 列模板、跨年幂等入库、年度切片诊断与 Excel 报告导出服务。"""

    def __init__(
        self,
        db: Database,
        upload_dir: Optional[str] = None,
        governance: Optional[DataGovernanceCoordinator] = None,
    ) -> None:
        self.db = db
        self.governance = governance
        default_dir = os.path.join(os.path.dirname(os.path.abspath(db.db_path)), "uploads")
        self.upload_dir = upload_dir or default_dir
        os.makedirs(self.upload_dir, exist_ok=True)

    # ------------------------------------------------------------------
    # 模板与在线表格导出（14 列 3 分区 + row_meta）
    # ------------------------------------------------------------------
    @staticmethod
    def get_template_grid(include_sample: bool = False) -> Dict[str, List[List[Any]]]:
        if include_sample:
            return {PILOT_SHEET_NAME: get_pilot_demo_grid_rows()}
        return {
            PILOT_SHEET_NAME: [
                list(PILOT_HEADERS),
                ["", "", "", "", "", str(date.today().year), "", "", "", "", "执行中", "", "", ""],
            ]
        }

    @classmethod
    def build_template_bytes(cls, include_sample: bool = False) -> bytes:
        return write_xlsx_bytes(cls.get_template_grid(include_sample=include_sample))

    @staticmethod
    def _extract_period_amounts(
        ledgers: List[CostAndCashLedger],
        period_meta: Optional[Dict[str, Any]] = None,
        fallback_cf: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """从一组台账（全周期或单一年度）提取人工/外协/采购/未拆总投入/回款，严格区分 None 与 0.0。"""
        pm = period_meta if isinstance(period_meta, dict) else {}
        cf = fallback_cf if isinstance(fallback_cf, dict) else {}

        cost_entries = [lg for lg in ledgers if lg.entry_type == "实际成本"]
        recv_entries = [lg for lg in ledgers if lg.entry_type == "回款到账"]

        cost_unsplit = bool(pm.get("cost_unsplit")) if "cost_unsplit" in pm else bool(cf.get("pilot_cost_unsplit"))
        unsplit_total: Optional[float] = None

        if cost_unsplit:
            unsplit_rows = [lg for lg in cost_entries if lg.category == UNMAPPED_COST_CATEGORY]
            rows_use = unsplit_rows or cost_entries
            unsplit_total = round(sum(float(lg.amount) for lg in rows_use), 2) if rows_use else None
            labor_cost = None
            subcontract_cost = None
            procurement_cost = None
        else:
            labor_sum = 0.0
            sub_sum = 0.0
            proc_sum = 0.0
            has_labor = False
            has_sub = False
            has_proc = False
            for lg in cost_entries:
                amt = float(lg.amount or 0.0)
                if lg.category in LABOR_CATEGORIES:
                    labor_sum += amt
                    has_labor = True
                elif lg.category in SUBCONTRACT_CATEGORIES:
                    sub_sum += amt
                    has_sub = True
                else:
                    proc_sum += amt
                    has_proc = True

            def _resolve(has_row: bool, total: float, pm_key: str, cf_key: str) -> Optional[float]:
                if has_row:
                    return round(total, 2)
                if pm_key in pm:
                    return None if pm[pm_key] else 0.0
                if cf_key in cf:
                    return None if cf[cf_key] else 0.0
                return None

            labor_cost = _resolve(has_labor, labor_sum, "labor_is_blank", "pilot_labor_is_blank")
            subcontract_cost = _resolve(has_sub, sub_sum, "subcontract_is_blank", "pilot_subcontract_is_blank")
            procurement_cost = _resolve(has_proc, proc_sum, "procurement_is_blank", "pilot_procurement_is_blank")

        if recv_entries:
            received_amount: Optional[float] = round(sum(float(lg.amount or 0.0) for lg in recv_entries), 2)
        elif "received_is_blank" in pm:
            received_amount = None if pm["received_is_blank"] else 0.0
        elif "pilot_received_is_blank" in cf:
            received_amount = None if cf["pilot_received_is_blank"] else 0.0
        else:
            received_amount = 0.0

        if cost_unsplit:
            total_cost = unsplit_total
        else:
            parts = [v for v in (labor_cost, subcontract_cost, procurement_cost) if v is not None]
            total_cost = round(sum(parts), 2) if parts else None

        return {
            "labor_cost": labor_cost,
            "subcontract_cost": subcontract_cost,
            "procurement_cost": procurement_cost,
            "total_cost": total_cost,
            "received_amount": received_amount,
            "cost_unsplit": cost_unsplit,
            "unsplit_total_cost": unsplit_total,
        }

    def _group_project_periods(
        self,
        proj: Project,
        ledgers: List[CostAndCashLedger],
    ) -> Dict[str, List[CostAndCashLedger]]:
        """将项目台账按规范化后的统计年度分组（'' 视为 'ALL'），并补齐 meta 中记录的空发生年度。"""
        by_period: Dict[str, List[CostAndCashLedger]] = {}
        for lg in ledgers:
            if lg.entry_type not in ("实际成本", "回款到账"):
                continue
            fy = _normalize_ledger_period(lg.service_period)
            by_period.setdefault(fy, []).append(lg)

        cf = proj.custom_fields or {}
        period_meta_map = cf.get("pilot_period_meta")
        if isinstance(period_meta_map, dict):
            for fy in period_meta_map.keys():
                norm_fy = _normalize_ledger_period(str(fy))
                by_period.setdefault(norm_fy, [])

        if not by_period:
            by_period[FISCAL_YEAR_ALL] = []
        return by_period

    def _extract_project_pilot_fields(
        self,
        proj: Project,
        baseline: Optional[BaselinePlan],
        ledgers: List[CostAndCashLedger],
    ) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
        """提取项目全周期 3 层诊断入参 + 分年度拆解明细列表。"""
        cf = proj.custom_fields or {}
        pilot_status = cf.get("pilot_status") or CORE_TO_PILOT_STATUS.get(proj.status, "执行中")
        if cf.get("pilot_contract_is_blank"):
            contract_amount: Optional[float] = None
        else:
            contract_amount = round(float(proj.contract_amount), 2)

        target_cost: Optional[float] = None
        if baseline and baseline.total_target_cost and baseline.total_target_cost > 0:
            target_cost = round(float(baseline.total_target_cost), 2)
        elif cf.get("pilot_target_cost_is_zero"):
            target_cost = 0.0

        etc_cost: Optional[float] = baseline.etc_cost if baseline is not None else None

        by_period = self._group_project_periods(proj, ledgers)
        period_meta_map = cf.get("pilot_period_meta") if isinstance(cf.get("pilot_period_meta"), dict) else {}

        # 汇总全周期三项成本与回款（跨年度合并）
        full_amounts = self._extract_period_amounts(ledgers, period_meta=None, fallback_cf=cf)

        # 分年度拆解明细
        yearly_breakdown: List[Dict[str, Any]] = []
        for fy in sorted(by_period.keys(), key=_year_sort_key_asc):
            p_meta = period_meta_map.get(fy) if isinstance(period_meta_map, dict) else None
            p_amt = self._extract_period_amounts(by_period[fy], period_meta=p_meta, fallback_cf=cf if not period_meta_map else None)
            tc = float(p_amt["total_cost"] or 0.0)
            rc = float(p_amt["received_amount"] or 0.0)
            yearly_breakdown.append({
                "fiscal_year": fy,
                "label": "未分年累计" if fy == FISCAL_YEAR_ALL else f"{fy} 年",
                "labor_cost": p_amt["labor_cost"],
                "subcontract_cost": p_amt["subcontract_cost"],
                "procurement_cost": p_amt["procurement_cost"],
                "total_cost": p_amt["total_cost"],
                "received_amount": p_amt["received_amount"],
                "net_cashflow": round(rc - tc, 2),
                "labor_wan": round(p_amt["labor_cost"] / 10000.0, 2) if p_amt["labor_cost"] is not None else None,
                "subcontract_wan": round(p_amt["subcontract_cost"] / 10000.0, 2) if p_amt["subcontract_cost"] is not None else None,
                "procurement_wan": round(p_amt["procurement_cost"] / 10000.0, 2) if p_amt["procurement_cost"] is not None else None,
                "total_cost_wan": round(p_amt["total_cost"] / 10000.0, 2) if p_amt["total_cost"] is not None else None,
                "received_wan": round(p_amt["received_amount"] / 10000.0, 2) if p_amt["received_amount"] is not None else None,
                "net_cashflow_wan": round((rc - tc) / 10000.0, 2),
                "cost_unsplit": p_amt["cost_unsplit"],
            })

        fields = {
            "project_id": int(proj.id or 0),
            "project_code": proj.project_code,
            "name": proj.name,
            "customer_name": _clean_text(proj.customer_name),
            "owner": proj.project_manager,
            "pilot_status": pilot_status,
            "contract_amount": contract_amount,
            "target_cost": target_cost,
            "labor_cost": full_amounts["labor_cost"],
            "subcontract_cost": full_amounts["subcontract_cost"],
            "procurement_cost": full_amounts["procurement_cost"],
            "etc_cost": etc_cost,
            "received_amount": full_amounts["received_amount"],
            "planned_end_date": proj.end_date or "",
            "note": str(cf.get("pilot_note") or ""),
            "progress_pct": cf.get("pilot_progress_pct"),
            "cost_unsplit": full_amounts["cost_unsplit"],
            "unsplit_total_cost": full_amounts["unsplit_total_cost"],
        }
        return fields, yearly_breakdown

    def export_grid(self) -> Dict[str, Any]:
        """一次导出当前所有项目为 14 列 3 分区二维数组（万元，一行一年）及行级 row_meta。"""
        with self.db.read_session() as conn:
            projects = list(reversed(ProjectRepo.list_all(conn)))
            baselines = BaselineRepo.map_all_current(conn)
            ledgers_map = LedgerRepo.group_all_by_project(conn)

        rows: List[List[Any]] = [list(PILOT_HEADERS)]
        row_meta: List[Optional[Dict[str, Any]]] = []
        progress_by_project: Dict[str, Optional[int]] = {}
        for proj in projects:
            pid = int(proj.id or 0)
            f, breakdown = self._extract_project_pilot_fields(proj, baselines.get(pid), ledgers_map.get(pid, []))
            raw_prog = f.get("progress_pct")
            if raw_prog is not None:
                try:
                    progress_by_project[str(pid)] = max(0, min(100, int(round(float(raw_prog)))))
                except (TypeError, ValueError):
                    progress_by_project[str(pid)] = None
            else:
                progress_by_project[str(pid)] = None
            latest_fy = max((b["fiscal_year"] for b in breakdown), key=_year_sort_key_desc) if breakdown else FISCAL_YEAR_ALL
            for b in breakdown:
                fy = b["fiscal_year"]
                fy_display = "" if fy == FISCAL_YEAR_ALL else fy
                is_latest = fy == latest_fy
                rows.append([
                    # 项目底盘区 (0-4)
                    f["name"],
                    f["customer_name"],
                    f["owner"],
                    _format_yuan_to_grid_wan(f["contract_amount"]),
                    _format_yuan_to_grid_wan(f["target_cost"]),
                    # 本年发生区 (5-9)
                    fy_display,
                    _format_yuan_to_grid_wan(b["labor_cost"]),
                    _format_yuan_to_grid_wan(b["subcontract_cost"]),
                    _format_yuan_to_grid_wan(b["procurement_cost"]),
                    _format_yuan_to_grid_wan(b["received_amount"]),
                    # 当前收口区 (10-13)
                    f["pilot_status"],
                    _format_yuan_to_grid_wan(f["etc_cost"]) if is_latest else "",
                    f["planned_end_date"],
                    f["note"] if is_latest else "",
                ])
                row_meta.append({"project_id": pid, "fiscal_year": fy})

        if len(rows) == 1:
            rows.append(["", "", "", "", "", str(date.today().year), "", "", "", "", "执行中", "", "", ""])
            row_meta.append(None)

        owners = sorted({str(p.project_manager or "").strip() for p in projects if str(p.project_manager or "").strip()})
        years_set = {str(date.today().year), str(date.today().year - 1), str(date.today().year + 1)}
        for m in row_meta:
            if isinstance(m, dict):
                fy = str(m.get("fiscal_year") or "").strip()
                if fy.isdigit() and len(fy) == 4:
                    years_set.add(fy)

        return {
            "sheet_name": PILOT_SHEET_NAME,
            "headers": list(PILOT_HEADERS),
            "sheets": {PILOT_SHEET_NAME: rows},
            "rows": rows,
            "row_meta": row_meta,
            "progress_by_project": progress_by_project,
            "project_count": len(projects),
            "row_count": len(rows) - 1,
            "owner_options": owners,
            "status_options": list(PILOT_STATUSES),
            "year_options": sorted(years_set, reverse=True),
        }

    # ------------------------------------------------------------------
    # 一键跨年幂等保存（在线表格 / Excel / CSV 统一入口）
    # ------------------------------------------------------------------
    def _parse_rows_to_records(
        self,
        raw_rows: List[List[Any]],
        row_meta: Optional[List[Optional[Dict[str, Any]]]] = None,
    ) -> List[Dict[str, Any]]:
        """解析 13 列（兼容旧 12 列与总投入列）二维数组，行唯一键为 (name, fiscal_year)。"""
        if not raw_rows or not any(
            isinstance(r, list) and any(_clean_text(c) != "" for c in r) for r in raw_rows
        ):
            raise ValueError("盘账表格为空，请至少填写一行项目数据。")

        # 定位表头行（前 5 行内匹配至少 2 个盘账表头词）
        header_idx: Optional[int] = None
        col_map: Dict[str, int] = {}
        for idx, row in enumerate(raw_rows[:5]):
            if not isinstance(row, list):
                continue
            headers = [_clean_text(c) for c in row]
            matched = match_pilot_headers(headers)
            if "name" in matched and len(matched) >= 2:
                header_idx = idx
                col_map = matched
                break

        if header_idx is not None:
            data_start = header_idx + 1
        else:
            data_start = 0
            first_non_empty = next(
                (r for r in raw_rows if isinstance(r, list) and any(_clean_text(c) != "" for c in r)),
                [],
            )
            if len(first_non_empty) >= 14:
                # 14 列 3 分区顺序（项目底盘 0-4 / 本年发生 5-9 / 当前收口 10-13）
                col_map = {
                    "name": 0, "customer_name": 1, "owner": 2, "contract_amount": 3, "target_cost": 4,
                    "fiscal_year": 5, "labor_cost": 6, "subcontract_cost": 7, "procurement_cost": 8, "received_amount": 9,
                    "pilot_status": 10, "etc_cost": 11, "planned_end_date": 12, "note": 13,
                }
            elif len(first_non_empty) == 13:
                # 兼容无表头的旧 13 列数组
                col_map = {
                    "name": 0, "fiscal_year": 1, "owner": 2, "pilot_status": 3, "contract_amount": 4,
                    "target_cost": 5, "labor_cost": 6, "subcontract_cost": 7,
                    "procurement_cost": 8, "etc_cost": 9, "received_amount": 10,
                    "planned_end_date": 11, "note": 12,
                }
            else:
                # 兼容无表头的旧 12 列数组
                col_map = {
                    "name": 0, "owner": 1, "pilot_status": 2, "contract_amount": 3,
                    "target_cost": 4, "labor_cost": 5, "subcontract_cost": 6,
                    "procurement_cost": 7, "etc_cost": 8, "received_amount": 9,
                    "planned_end_date": 10, "note": 11,
                }

        def cell(row: List[Any], key: str) -> Any:
            idx = col_map.get(key)
            if idx is None or idx >= len(row):
                return None
            return row[idx]

        records: List[Dict[str, Any]] = []
        seen_keys: set[Tuple[str, str]] = set()
        for data_idx, row in enumerate(raw_rows[data_start:]):
            row_num = data_start + data_idx + 1
            if not isinstance(row, list) or not any(_clean_text(c) != "" for c in row):
                continue
            name = _clean_text(cell(row, "name"))
            customer_name = _clean_text(cell(row, "customer_name"))
            owner = _clean_text(cell(row, "owner"))
            if not name:
                raise ValueError(f"第 {row_num} 行缺少必填项「项目名称」。")
            fiscal_year = _normalize_fiscal_year(cell(row, "fiscal_year"), row_num=row_num)
            row_key = (name, fiscal_year)
            if row_key in seen_keys:
                yr_txt = "未分年累计" if fiscal_year == FISCAL_YEAR_ALL else f"{fiscal_year} 年"
                raise ValueError(f"第 {row_num} 行项目「{name}」的 {yr_txt} 记录重复，请合并后再保存。")
            seen_keys.add(row_key)

            meta_item = row_meta[data_idx] if (row_meta is not None and data_idx < len(row_meta)) else None
            bound_pid: Optional[int] = None
            if isinstance(meta_item, dict) and meta_item.get("project_id") is not None:
                try:
                    bound_pid = int(meta_item["project_id"])
                except (TypeError, ValueError):
                    bound_pid = None

            contract_amt = _parse_wan_to_yuan(cell(row, "contract_amount"))
            target_cost = _parse_wan_to_yuan(cell(row, "target_cost"))
            labor_cost = _parse_wan_to_yuan(cell(row, "labor_cost"))
            sub_cost = _parse_wan_to_yuan(cell(row, "subcontract_cost"))
            proc_cost = _parse_wan_to_yuan(cell(row, "procurement_cost"))
            etc_cost = _parse_wan_to_yuan(cell(row, "etc_cost"))
            received_amt = _parse_wan_to_yuan(cell(row, "received_amount"))
            fallback_total = _parse_wan_to_yuan(cell(row, "total_cost_fallback"))

            cost_unsplit = (
                fallback_total is not None
                and labor_cost is None
                and sub_cost is None
                and proc_cost is None
            )

            raw_end = _clean_text(cell(row, "planned_end_date"))
            planned_end = _stat_date(raw_end) if raw_end else ""
            raw_status = _clean_text(cell(row, "pilot_status"))
            pilot_status = _normalize_pilot_status(raw_status, contract_amt) if raw_status else ""
            note = _clean_text(cell(row, "note"))

            records.append({
                "name": name,
                "customer_name": customer_name,
                "fiscal_year": fiscal_year,
                "bound_project_id": bound_pid,
                "owner": owner,
                "pilot_status": pilot_status,
                "contract_amount": contract_amt,
                "target_cost": target_cost,
                "labor_cost": labor_cost,
                "subcontract_cost": sub_cost,
                "procurement_cost": proc_cost,
                "etc_cost": etc_cost,
                "received_amount": received_amt,
                "planned_end_date": planned_end,
                "note": note,
                "cost_unsplit": cost_unsplit,
                "unsplit_total_cost": fallback_total if cost_unsplit else None,
            })

        if not records:
            raise ValueError("未解析到任何有效项目行，请至少填写一个项目。")
        return records

    @staticmethod
    def _generate_internal_code(conn: sqlite3.Connection, year: int) -> str:
        """为无编号项目自动生成内部编号（CS-YYYY-NNN），避免卡死老项目。"""
        prefix = f"CS-{year}-"
        rows = conn.execute(
            "SELECT project_code FROM projects WHERE project_code LIKE ?",
            (f"{prefix}%",),
        ).fetchall()
        max_seq = 0
        for r in rows:
            m = re.match(rf"^{re.escape(prefix)}(\d+)$", str(r["project_code"] or ""))
            if m:
                max_seq = max(max_seq, int(m.group(1)))
        return f"{prefix}{max_seq + 1:03d}"

    @staticmethod
    def _overwrite_ledger_group(
        conn: sqlite3.Connection,
        *,
        project_id: int,
        entry_type: str,
        service_period: str,
        amount_scope: str,
        target_by_category: Dict[str, float],
        cutoff: str,
        batch_id: int,
        operator: str,
    ) -> None:
        """严格按 (project_id, entry_type, service_period) 幂等覆写台账，互不冲刷其他年度。"""
        norm_sp = _normalize_ledger_period(service_period)
        existing = [
            lg for lg in LedgerRepo.list_by_project(conn, project_id)
            if lg.entry_type == entry_type and _normalize_ledger_period(lg.service_period) == norm_sp
        ]
        by_cat: Dict[str, List[CostAndCashLedger]] = {}
        for lg in existing:
            by_cat.setdefault(lg.category, []).append(lg)

        desired = {
            cat: round(float(amt), 2)
            for cat, amt in target_by_category.items()
            if amt is not None and float(amt) > 0
        }

        for cat, rows in by_cat.items():
            if cat not in desired:
                for row in rows:
                    if row.id is not None:
                        conn.execute(
                            "UPDATE cost_and_cash_ledger SET is_voided = 1, void_reason = ? WHERE id = ?",
                            (f"极简盘账覆写清零（{norm_sp}，批次 #{batch_id}）", row.id),
                        )
            else:
                target_amt = desired[cat]
                primary = rows[0]
                for extra in rows[1:]:
                    if extra.id is not None:
                        conn.execute(
                            "UPDATE cost_and_cash_ledger SET is_voided = 1, void_reason = ? WHERE id = ?",
                            (f"极简盘账覆写合并去重（{norm_sp}，批次 #{batch_id}）", extra.id),
                        )
                if (
                    round(float(primary.amount or 0.0), 2) != target_amt
                    or primary.amount_scope != amount_scope
                    or (primary.service_period or "") != norm_sp
                ):
                    conn.execute(
                        """UPDATE cost_and_cash_ledger
                           SET amount = ?, occurred_date = ?, batch_as_of = ?,
                               import_batch_id = ?, amount_scope = ?, service_period = ?,
                               source_ref = ?, operator = ?
                           WHERE id = ?""",
                        (
                            target_amt,
                            cutoff,
                            cutoff,
                            batch_id,
                            amount_scope,
                            norm_sp,
                            f"{PILOT_SHEET_NAME}({norm_sp}，批次 #{batch_id})",
                            operator,
                            primary.id,
                        ),
                    )

        for cat, target_amt in desired.items():
            if cat not in by_cat:
                LedgerRepo.create(
                    conn,
                    CostAndCashLedger(
                        id=None,
                        project_id=project_id,
                        entry_type=entry_type,
                        category=cat,
                        amount=target_amt,
                        occurred_date=cutoff,
                        description=f"{PILOT_SHEET_NAME}覆写更新（{norm_sp}）",
                        operator=operator,
                        import_batch_id=batch_id,
                        amount_scope=amount_scope,
                        data_source_trust="填报数据",
                        batch_as_of=cutoff,
                        source_ref=f"{PILOT_SHEET_NAME}({norm_sp}，批次 #{batch_id})",
                        service_period=norm_sp,
                    ),
                    operator=operator,
                )

    def _upsert_pilot_records(
        self,
        records: List[Dict[str, Any]],
        *,
        archive_bytes: bytes,
        filename: str,
        operator: str,
        as_of: Optional[date] = None,
        sync_deletions: bool = False,
        progress_updates: Optional[Dict[str, Optional[float]]] = None,
    ) -> Dict[str, Any]:
        cutoff_date = as_of or date.today()
        cutoff = cutoff_date.isoformat()

        token = uuid.uuid4().hex[:12]
        file_hash = hashlib.sha256(archive_bytes).hexdigest()[:16]
        safe_name = re.sub(r"[^\w.\-]+", "_", filename or f"{PILOT_SHEET_NAME}_{cutoff}.xlsx")
        archive_path = os.path.join(self.upload_dir, f"pilot_{token}_{safe_name}")
        with open(archive_path, "wb") as f:
            f.write(archive_bytes)

        created_count = 0
        updated_count = 0
        deleted_projects_count = 0
        affected_pids: List[int] = []
        submitted_periods_by_pid: Dict[int, set[str]] = {}

        with self.db.transaction() as conn:
            FieldDefRepo.seed_defaults(conn)
            batch = ImportRepo.create_batch(
                conn,
                ImportBatch(
                    id=None,
                    filename=filename or f"{PILOT_SHEET_NAME}_{cutoff}.xlsx",
                    stored_path=archive_path,
                    file_hash=file_hash,
                    data_as_of=cutoff,
                    amount_unit="万元",
                    amount_scope="annual",
                    data_source_trust="填报数据",
                    sheet_names=[PILOT_SHEET_NAME],
                    mapping_used={"scope": "pilot", "columns": 14},
                    operator=operator,
                ),
            )
            batch_id = int(batch.id or 0)

            # 1) 按项目归并多年度行（防合同额翻倍 + 支持改名原地更新）
            existing_all = {int(p.id): p for p in ProjectRepo.list_all(conn) if p.id is not None}
            name_to_pid = {p.name: pid for pid, p in existing_all.items()}

            grouped_rows: Dict[Tuple[str, Any], List[Dict[str, Any]]] = {}
            group_order: List[Tuple[str, Any]] = []
            for rec in records:
                bpid = rec.get("bound_project_id")
                if bpid is not None and bpid in existing_all:
                    gkey: Tuple[str, Any] = ("pid", bpid)
                elif rec["name"] in name_to_pid:
                    gkey = ("pid", name_to_pid[rec["name"]])
                else:
                    gkey = ("new", rec["name"])
                if gkey not in grouped_rows:
                    grouped_rows[gkey] = []
                    group_order.append(gkey)
                grouped_rows[gkey].append(rec)

            for gkey in group_order:
                prows = grouped_rows[gkey]
                # 按年份降序排列，最新年度的非空值决定项目级属性（合同额绝不累加）
                ordered_desc = sorted(prows, key=lambda r: _year_sort_key_desc(r["fiscal_year"]), reverse=True)

                def _first_text(field: str, default: str = "") -> str:
                    for r in ordered_desc:
                        val = _clean_text(r.get(field))
                        if val:
                            return val
                    return default

                def _first_not_none(field: str) -> Optional[float]:
                    for r in ordered_desc:
                        if r.get(field) is not None:
                            return float(r[field])
                    return None

                proj_name = _first_text("name")
                customer_name = _first_text("customer_name", "")
                owner = _first_text("owner", "待指定")
                contract_amt = _first_not_none("contract_amount")
                target_cost = _first_not_none("target_cost")
                etc_cost = _first_not_none("etc_cost")
                planned_end = _first_text("planned_end_date", "")
                note = _first_text("note", "")
                raw_status = _first_text("pilot_status", "执行中")
                pilot_status = _normalize_pilot_status(raw_status, contract_amt)
                contract_val = float(contract_amt) if contract_amt is not None else 0.0
                core_status = PILOT_TO_CORE_STATUS.get(pilot_status, "已立项执行")

                existing = existing_all.get(gkey[1]) if gkey[0] == "pid" else None
                prev_cf = dict(existing.custom_fields or {}) if existing else {}
                period_meta_map: Dict[str, Dict[str, Any]] = dict(
                    prev_cf.get("pilot_period_meta") if isinstance(prev_cf.get("pilot_period_meta"), dict) else {}
                )

                submitted_fys: set[str] = set()
                for r in prows:
                    fy = r["fiscal_year"]
                    submitted_fys.add(fy)
                    period_meta_map[fy] = {
                        "labor_is_blank": r["labor_cost"] is None,
                        "subcontract_is_blank": r["subcontract_cost"] is None,
                        "procurement_is_blank": r["procurement_cost"] is None,
                        "received_is_blank": r["received_amount"] is None,
                        "cost_unsplit": bool(r["cost_unsplit"]),
                    }

                if sync_deletions:
                    # 仅保留本次提交仍在表格中的年度元数据
                    period_meta_map = {k: v for k, v in period_meta_map.items() if k in submitted_fys}

                all_labor_blank = all(m.get("labor_is_blank", True) for m in period_meta_map.values())
                all_sub_blank = all(m.get("subcontract_is_blank", True) for m in period_meta_map.values())
                all_proc_blank = all(m.get("procurement_is_blank", True) for m in period_meta_map.values())
                all_recv_blank = all(m.get("received_is_blank", True) for m in period_meta_map.values())
                all_unsplit = bool(period_meta_map) and all(m.get("cost_unsplit", False) for m in period_meta_map.values())

                next_progress = prev_cf.get("pilot_progress_pct")
                if isinstance(progress_updates, dict) and proj_name in progress_updates:
                    raw_p = progress_updates.get(proj_name)
                    if raw_p is None or str(raw_p).strip() == "":
                        next_progress = None
                    else:
                        try:
                            next_progress = max(0, min(100, int(round(float(raw_p)))))
                        except (TypeError, ValueError):
                            next_progress = None

                cf_updates = {
                    "pilot_status": pilot_status,
                    "pilot_note": note,
                    "pilot_progress_pct": next_progress,
                    "pilot_contract_is_blank": contract_amt is None,
                    "pilot_target_cost_is_zero": target_cost is not None and target_cost == 0.0,
                    "pilot_labor_is_blank": all_labor_blank,
                    "pilot_subcontract_is_blank": all_sub_blank,
                    "pilot_procurement_is_blank": all_proc_blank,
                    "pilot_received_is_blank": all_recv_blank,
                    "pilot_cost_unsplit": all_unsplit,
                    "pilot_period_meta": period_meta_map,
                }

                if existing is None:
                    code = self._generate_internal_code(conn, cutoff_date.year)
                    proj = ProjectRepo.create(
                        conn,
                        Project(
                            id=None,
                            project_code=code,
                            name=proj_name,
                            customer_name=customer_name,
                            source="集团外项目",
                            decision_type="非战略性项目",
                            scale_level=determine_scale_level(contract_val),
                            business_type="网络安全类项目",
                            contract_amount=contract_val,
                            target_margin_rate=DEFAULT_MARGIN_BY_BUSINESS_TYPE["网络安全类项目"],
                            project_manager=owner,
                            branch="云安全部",
                            status=core_status,
                            end_date=planned_end,
                            custom_fields=cf_updates,
                            data_as_of=cutoff,
                            last_import_batch_id=batch_id,
                        ),
                        operator=operator,
                        reason=f"极简盘账建档（批次 #{batch_id}）",
                    )
                    created_count += 1
                else:
                    proj = ProjectRepo.update(
                        conn,
                        int(existing.id),  # type: ignore[arg-type]
                        {
                            "name": proj_name,
                            "customer_name": customer_name,
                            "project_manager": owner,
                            "contract_amount": contract_val,
                            "scale_level": determine_scale_level(contract_val),
                            "status": core_status,
                            "end_date": planned_end,
                            "data_as_of": cutoff,
                            "last_import_batch_id": batch_id,
                            "custom_fields": cf_updates,
                        },
                        operator=operator,
                        reason=f"极简盘账覆写更新（批次 #{batch_id}）",
                    )
                    updated_count += 1

                pid = int(proj.id or 0)
                affected_pids.append(pid)
                submitted_periods_by_pid[pid] = submitted_fys

                # 更新或创建基线（项目级属性，不跨年累加）
                current_bl = BaselineRepo.get_current(conn, pid)
                target_cost_val = float(target_cost) if target_cost is not None else 0.0
                if current_bl is None:
                    BaselineRepo.create_version(
                        conn,
                        BaselinePlan(
                            id=None,
                            project_id=pid,
                            version=1,
                            is_current=True,
                            labor_budget=0.0,
                            subcontract_budget=0.0,
                            procurement_budget=0.0,
                            travel_special_budget=0.0,
                            indirect_tax_budget=0.0,
                            total_target_cost=target_cost_val,
                            planned_duration_days=0,
                            actual_elapsed_days=0,
                            etc_cost=etc_cost,
                            milestones=[],
                            payment_plan=[],
                            change_reason=f"极简盘账初始化基线（批次 #{batch_id}）",
                            created_by=operator,
                            source_meta={"import_batch_id": batch_id, "scope": "pilot"},
                        ),
                        operator=operator,
                    )
                else:
                    conn.execute(
                        "UPDATE baseline_plans SET total_target_cost = ?, etc_cost = ? WHERE id = ?",
                        (
                            round(target_cost_val, 2),
                            round(float(etc_cost), 2) if etc_cost is not None else None,
                            current_bl.id,
                        ),
                    )

                # 按年度幂等覆写台账（互不冲刷其他年份）
                for r in prows:
                    fy = r["fiscal_year"]
                    scope = "cumulative" if fy == FISCAL_YEAR_ALL else "annual"
                    if r["cost_unsplit"]:
                        cost_targets = {UNMAPPED_COST_CATEGORY: float(r["unsplit_total_cost"] or 0.0)}
                    else:
                        cost_targets = {
                            "自有员工成本": float(r["labor_cost"] or 0.0),
                            "外协服务费": float(r["subcontract_cost"] or 0.0),
                            "软硬件采购/租赁费": float(r["procurement_cost"] or 0.0),
                        }
                    self._overwrite_ledger_group(
                        conn,
                        project_id=pid,
                        entry_type="实际成本",
                        service_period=fy,
                        amount_scope=scope,
                        target_by_category=cost_targets,
                        cutoff=cutoff,
                        batch_id=batch_id,
                        operator=operator,
                    )

                    recv_targets = {"合同回款": float(r["received_amount"] or 0.0)}
                    self._overwrite_ledger_group(
                        conn,
                        project_id=pid,
                        entry_type="回款到账",
                        service_period=fy,
                        amount_scope=scope,
                        target_by_category=recv_targets,
                        cutoff=cutoff,
                        batch_id=batch_id,
                        operator=operator,
                    )

                # 在线全量保存时，同步作废被删掉的年度行台账
                if sync_deletions:
                    all_active = LedgerRepo.list_by_project(conn, pid)
                    for lg in all_active:
                        if lg.entry_type not in ("实际成本", "回款到账"):
                            continue
                        norm_sp = _normalize_ledger_period(lg.service_period)
                        if norm_sp not in submitted_fys and lg.id is not None:
                            conn.execute(
                                "UPDATE cost_and_cash_ledger SET is_voided = 1, void_reason = ? WHERE id = ?",
                                (f"在线盘账删行清理（{norm_sp}，批次 #{batch_id}）", lg.id),
                            )

            # 在线全量保存时，若某项目的所有年度行均被删除，同步删除该项目
            if sync_deletions:
                affected_set = set(affected_pids)
                for old_pid in existing_all.keys():
                    if old_pid not in affected_set:
                        _delete_project_cascade(conn, old_pid)
                        deleted_projects_count += 1

            conn.execute(
                "UPDATE import_batches SET project_ids_json = ?, summary_json = ? WHERE id = ?",
                (
                    json.dumps(affected_pids),
                    json.dumps(
                        {
                            "created": created_count,
                            "updated": updated_count,
                            "deleted": deleted_projects_count,
                            "scope": "pilot",
                        },
                        ensure_ascii=False,
                    ),
                    batch_id,
                ),
            )
            if self.governance is not None:
                self.governance.record_in_tx(conn, project_ids=affected_pids, reason=f"pilot_save:{batch_id}")
            else:
                self.db.bump_data_revision(reason=f"pilot_save:{batch_id}", project_ids=affected_pids, conn=conn)

        if self.governance is not None:
            try:
                self.governance.after_commit(
                    project_ids=affected_pids,
                    reason=f"pilot_save:{batch_id}",
                    operator=operator,
                    reconcile_cases=False,
                    sync_graph=True,
                )
            except Exception:
                pass

        return {
            "import_batch_id": batch_id,
            "filename": filename,
            "data_as_of": cutoff,
            "created_count": created_count,
            "updated_count": updated_count,
            "deleted_count": deleted_projects_count,
            "total_saved": len(affected_pids),
            "project_ids": affected_pids,
            "overview": self.get_overview(as_of=cutoff_date),
        }

    def save_grid(
        self,
        rows: Optional[List[List[Any]]] = None,
        *,
        sheets: Optional[Dict[str, List[List[Any]]]] = None,
        row_meta: Optional[List[Optional[Dict[str, Any]]]] = None,
        progress_updates: Optional[Dict[str, Optional[float]]] = None,
        filename: str = "",
        operator: str = "云安全部",
        as_of: Optional[date] = None,
    ) -> Dict[str, Any]:
        """一键保存在线表格（支持 14 列跨年、3 分表联动、改名不重复、删行同步清理）并归档 .xlsx 原件。"""
        grid_rows: List[List[Any]] = []
        if rows is not None:
            grid_rows = rows
        elif isinstance(sheets, dict) and sheets:
            if PILOT_SHEET_NAME in sheets:
                grid_rows = sheets[PILOT_SHEET_NAME]
            else:
                grid_rows = next(iter(sheets.values()))
        else:
            raise ValueError("请提供盘账表格数据。")

        records = self._parse_rows_to_records(grid_rows, row_meta=row_meta)
        export_rows = [list(PILOT_HEADERS)] + [
            [
                r["name"],
                r["customer_name"],
                r["owner"],
                _format_yuan_to_grid_wan(r["contract_amount"]),
                _format_yuan_to_grid_wan(r["target_cost"]),
                "" if r["fiscal_year"] == FISCAL_YEAR_ALL else r["fiscal_year"],
                _format_yuan_to_grid_wan(r["labor_cost"]),
                _format_yuan_to_grid_wan(r["subcontract_cost"]),
                _format_yuan_to_grid_wan(r["procurement_cost"]),
                _format_yuan_to_grid_wan(r["received_amount"]),
                r["pilot_status"] or "执行中",
                _format_yuan_to_grid_wan(r["etc_cost"]),
                r["planned_end_date"],
                r["note"],
            ]
            for r in records
        ]
        xlsx_bytes = write_xlsx_bytes({PILOT_SHEET_NAME: export_rows})
        fname = (filename or "").strip() or f"{PILOT_SHEET_NAME}_在线保存_{datetime.now().strftime('%Y%m%d_%H%M%S')}.xlsx"
        if not fname.lower().endswith(".xlsx"):
            fname += ".xlsx"
        return self._upsert_pilot_records(
            records,
            archive_bytes=xlsx_bytes,
            filename=fname,
            operator=operator,
            as_of=as_of,
            sync_deletions=row_meta is not None,
            progress_updates=progress_updates,
        )

    def upload_file(
        self,
        filename: str,
        content_bytes: bytes,
        *,
        operator: str = "云安全部",
        as_of: Optional[date] = None,
    ) -> Dict[str, Any]:
        """一键上传 .xlsx 或 .csv 盘账表（增量 upsert，不误删未出现在上传文件中的其他项目）。"""
        suffix = Path(filename or "").suffix.lower()
        if suffix == ".xlsx":
            raw_sheets = read_xlsx_bytes(content_bytes)
            if not raw_sheets:
                raise ValueError("Excel 文件中未读取到工作表。")
            chosen_rows = raw_sheets.get(PILOT_SHEET_NAME)
            if chosen_rows is None:
                best_score = -1
                for srows in raw_sheets.values():
                    for r in srows[:5]:
                        score = len(match_pilot_headers([_clean_text(c) for c in r]))
                        if score > best_score:
                            best_score = score
                            chosen_rows = srows
                if chosen_rows is None:
                    chosen_rows = next(iter(raw_sheets.values()))
        elif suffix == ".csv":
            try:
                text = content_bytes.decode("utf-8-sig")
            except UnicodeDecodeError:
                text = content_bytes.decode("gb18030")
            try:
                dialect = csv.Sniffer().sniff(text[:8192], delimiters=",;\t")
            except csv.Error:
                dialect = csv.excel
            chosen_rows = list(csv.reader(io.StringIO(text, newline=""), dialect=dialect))
        else:
            raise ValueError("仅支持上传 .xlsx 或 .csv 格式的盘账表。")

        records = self._parse_rows_to_records(chosen_rows, row_meta=None)
        return self._upsert_pilot_records(
            records,
            archive_bytes=content_bytes,
            filename=filename,
            operator=operator,
            as_of=as_of,
            sync_deletions=False,
        )

    # ------------------------------------------------------------------
    # 盘账总览（年度切片 + 全周期盈亏对照 + 5 类指标 + 经营总诊断）
    # ------------------------------------------------------------------
    @staticmethod
    def _normalize_query_year(year: Optional[str]) -> str:
        s = _clean_text(year)
        if not s or s.lower() == "all":
            return "all"
        if re.fullmatch(r"\d{4}", s):
            return s
        raise ValueError(f"年度参数无效：「{s}」（应为 'all' 或 4 位年份如 '2026'）")

    def get_overview(
        self,
        as_of: Optional[date] = None,
        year: Optional[str] = "all",
    ) -> Dict[str, Any]:
        """计算全周期或指定年度的 3 层烂账诊断、5 类核心经营指标与经营总诊断。"""
        ref_date = as_of or date.today()
        selected_year = self._normalize_query_year(year)

        with self.db.read_session() as conn:
            projects = ProjectRepo.list_all(conn)
            baselines = BaselineRepo.map_all_current(conn)
            ledgers_map = LedgerRepo.group_all_by_project(conn)

        available_years_set: set[str] = set()
        unassigned_year_count = 0
        prev_year_str = str(int(selected_year) - 1) if selected_year != "all" else ""
        prev_year_total_cost = 0.0
        has_prev_year_data = False

        items: List[Dict[str, Any]] = []
        for proj in projects:
            pid = int(proj.id or 0)
            bl = baselines.get(pid)
            proj_ledgers = ledgers_map.get(pid, [])
            f, breakdown = self._extract_project_pilot_fields(proj, bl, proj_ledgers)

            # 统计库内出现过的 4 位年份及未分年历史项目数
            has_unassigned = False
            breakdown_by_fy: Dict[str, Dict[str, Any]] = {}
            for b in breakdown:
                fy = b["fiscal_year"]
                breakdown_by_fy[fy] = b
                if fy == FISCAL_YEAR_ALL:
                    has_unassigned = True
                elif fy.isdigit() and len(fy) == 4:
                    available_years_set.add(fy)

            if has_unassigned:
                unassigned_year_count += 1

            if prev_year_str and prev_year_str in breakdown_by_fy:
                prev_b = breakdown_by_fy[prev_year_str]
                prev_tc = float(prev_b["total_cost"] or 0.0)
                if prev_tc > 0 or float(prev_b["received_amount"] or 0.0) > 0:
                    prev_year_total_cost += prev_tc
                    has_prev_year_data = True

            # 全周期 3 层诊断（无论选择全周期还是具体年度，均保留全周期盈亏判断供对照）
            diag = diagnose_pilot_project(**f, as_of=ref_date)
            diag["yearly_breakdown"] = breakdown
            diag["active_years"] = [b["fiscal_year"] for b in breakdown if b["fiscal_year"] != FISCAL_YEAR_ALL]
            diag["has_unassigned_year"] = has_unassigned

            if selected_year != "all":
                yb = breakdown_by_fy.get(selected_year)
                if not yb:
                    continue
                y_tc = float(yb["total_cost"] or 0.0)
                y_rc = float(yb["received_amount"] or 0.0)
                y_cf = round(y_rc - y_tc, 2)
                diag.update({
                    "year_labor": yb["labor_cost"],
                    "year_subcontract": yb["subcontract_cost"],
                    "year_procurement": yb["procurement_cost"],
                    "year_total_cost": round(y_tc, 2),
                    "year_received": round(y_rc, 2),
                    "year_net_cashflow": y_cf,
                    "year_labor_wan": yb["labor_wan"],
                    "year_subcontract_wan": yb["subcontract_wan"],
                    "year_procurement_wan": yb["procurement_wan"],
                    "year_total_cost_wan": round(y_tc / 10000.0, 2),
                    "year_received_wan": round(y_rc / 10000.0, 2),
                    "year_net_cashflow_wan": round(y_cf / 10000.0, 2),
                })

            items.append(diag)

        items.sort(key=lambda x: (x["sort_rank"], -float(x["net_advance"] or 0.0), x["name"]))
        available_years = sorted(available_years_set, key=lambda y: int(y), reverse=True)
        summary = summarize_pilot_portfolio(
            items,
            selected_year=selected_year,
            prev_year_total_cost=round(prev_year_total_cost, 2) if has_prev_year_data else None,
        )

        return {
            "as_of": ref_date.isoformat(),
            "selected_year": selected_year,
            "available_years": available_years,
            "unassigned_year_count": unassigned_year_count,
            "summary": summary,
            "executive_diagnosis": summary["executive_diagnosis"],
            "by_owner": summary["by_owner"],
            "items": items,
        }

    # ------------------------------------------------------------------
    # Excel 诊断报告导出（3 个工作表：经营诊断总览 / 项目诊断明细 / 负责人汇总）
    # ------------------------------------------------------------------
    def export_diagnosis_xlsx(
        self,
        as_of: Optional[date] = None,
        year: Optional[str] = "all",
    ) -> Tuple[bytes, str]:
        ov = self.get_overview(as_of=as_of, year=year)
        selected_year = ov["selected_year"]
        is_year = selected_year != "all"
        s = ov["summary"]
        ed = ov["executive_diagnosis"]
        cs = s["cost_structure"]

        scope_label = f"{selected_year}年度" if is_year else "全周期"
        filename = f"云安全部_{scope_label}_盘账诊断报告.xlsx"

        # Sheet 1: 经营诊断总览
        overview_rows: List[List[Any]] = [
            ["云安全部项目经营诊断报告", f"统计视角：{scope_label}", f"核算日期：{ov['as_of']}", "单位：万元"],
            [],
            ["一、经营总定性", ed["headline"]],
            [],
            ["二、核心经营指标", "数值", "口径说明"],
            ["在盘/活跃项目数", s["project_count"], f"{scope_label}纳入统计的项目数"],
            ["合同总额(万)", s["total_contract_wan"], "同名跨年项目已去重，不重复累加"],
            [
                "当年总投入(万)" if is_year else "累计已投入(万)",
                s["year_total_cost_wan"] if is_year else s["total_cost_wan"],
                f"较上年同比 {s['yoy_cost_pct']:+.1f}%" if (is_year and s.get("yoy_cost_pct") is not None) else "人工+外协+采购及其他",
            ],
            [
                "当年总回款(万)" if is_year else "累计已回款(万)",
                s["year_received_wan"] if is_year else s["total_received_wan"],
                f"整体回款率 {s['collection_rate_pct']}%" if (not is_year and s.get("collection_rate_pct") is not None) else "",
            ],
            [
                "当年净现金流(万)" if is_year else "部门净垫资(万)",
                s["year_net_cashflow_wan"] if is_year else s["total_net_advance_wan"],
                "当年回款 - 当年投入" if is_year else "累计已投入 - 累计已回款",
            ],
            ["已验收未回款(万)", s["accepted_uncollected_wan"], f"涉及 {s['accepted_uncollected_count']} 个已验收/已结项项目"],
            ["可预测项目总盈亏(万)", s["predictable_profit_wan"] if s["predictable_profit_wan"] is not None else "暂缺", f"整体预测毛利率 {s['overall_margin_pct']}%" if s.get("overall_margin_pct") is not None else ""],
            ["健康灯分布（红/黄/绿）", f"红 {s.get('health_lights', {}).get('red', 0)} / 黄 {s.get('health_lights', {}).get('yellow', 0)} / 绿 {s.get('health_lights', {}).get('green', 0)}", "红灯为亏损/超预算/无合同/超期高危，黄灯为垫资/缺数/临期/待决策"],
            ["亏损 / 高危项目数", s["loss_or_risk_count"], f"风险敞口 {s['risk_exposure_wan']} 万"],
            ["缺数与假盈利项目数", s["missing_or_fake_count"], f"未分年历史项目 {ov['unassigned_year_count']} 个"],
            ["超期未验收项目数", s["overdue_count"], f"最长超期 {s['max_overdue_days']} 天"],
            ["30天内待验收项目数", s.get("countdown", {}).get("due_within_30d_count", 0), "近期需盯紧验收签字节点"],
            ["标记需拍板/协调项目数", s.get("countdown", {}).get("needs_decision_count", 0), "卡点备注含 [需拍板] 或 [需协调]"],
            [],
            ["三、优先拍板动作 (Top 3)", "类型", "项目与负责人", "涉及金额/口径", "建议动作"],
        ]
        for act in ed.get("top_actions") or []:
            overview_rows.append([
                f"P{act['priority']}",
                act["category"],
                f"{act['project_name']}（{act['owner']}）",
                act["amount_label"],
                act["action"],
            ])
        overview_rows.extend([
            [],
            ["四、三类成本结构", "金额(万)", "占比(%)"],
            ["总人工成本", cs["labor_wan"], cs["labor_pct"]],
            ["外协/分包成本", cs["subcontract_wan"], cs["subcontract_pct"]],
            ["采购及其他费", cs["procurement_wan"], cs["procurement_pct"]],
            ["未拆结构投入", cs["unsplit_wan"], cs["unsplit_pct"]],
            [],
            ["五、各阶段分布", "项目数", "合同额(万)", "投入(万)", "净垫资(万)"],
        ])
        for st in s.get("stage_distribution") or []:
            overview_rows.append([st["status"], st["count"], st["contract_wan"], st["cost_wan"], st["net_advance_wan"]])

        # Sheet 2: 项目诊断明细
        if is_year:
            detail_headers = [
                "项目编号", "项目名称", "客户/甲方", "负责人", "当前状态", "合同额(万)",
                f"{selected_year}投入(万)", f"{selected_year}回款(万)", f"{selected_year}净现金流(万)",
                "全周期已投入(万)", "全周期已回款(万)", "全周期净垫资(万)",
                "全周期盈亏判断", "亏在哪", "超期天数", "建议管理动作", "卡点/备注", "健康灯", "过会标记",
            ]
        else:
            detail_headers = [
                "项目编号", "项目名称", "客户/甲方", "负责人", "当前状态", "合同额(万)", "目标成本(万)",
                "人工(万)", "外协(万)", "采购及其他(万)", "累计已投入(万)", "预计还要花(万)",
                "累计已回款(万)", "净垫资(万)", "已验收未回款(万)",
                "盈亏判断", "亏在哪", "超期天数", "建议管理动作", "卡点/备注", "健康灯", "过会标记",
            ]
        detail_rows: List[List[Any]] = [detail_headers]
        for it in ov["items"]:
            dec_tags_str = "、".join(it.get("decision_tags") or [])
            if is_year:
                detail_rows.append([
                    it["project_code"], it["name"], it.get("customer_name") or "", it["owner"], it["pilot_status"],
                    it["contract_wan"],
                    it.get("year_total_cost_wan"), it.get("year_received_wan"), it.get("year_net_cashflow_wan"),
                    it["total_cost_wan"], it["received_wan"], it["net_advance_wan"],
                    it["profit_label"], it["where_lost_label"], it["overdue_days"],
                    it["management_action"], it["note"], it.get("health_light_label") or "", dec_tags_str,
                ])
            else:
                detail_rows.append([
                    it["project_code"], it["name"], it.get("customer_name") or "", it["owner"], it["pilot_status"],
                    it["contract_wan"], it["target_cost_wan"],
                    it["labor_wan"], it["subcontract_wan"], it["procurement_wan"],
                    it["total_cost_wan"], it["etc_wan"],
                    it["received_wan"], it["net_advance_wan"], it["accepted_uncollected_wan"],
                    it["profit_label"], it["where_lost_label"], it["overdue_days"],
                    it["management_action"], it["note"], it.get("health_light_label") or "", dec_tags_str,
                ])

        # Sheet 3: 负责人汇总
        owner_rows: List[List[Any]] = [[
            "负责人", "项目数", "合同额(万)",
            f"{selected_year}投入(万)" if is_year else "累计已投入(万)",
            f"{selected_year}回款(万)" if is_year else "累计已回款(万)",
            f"{selected_year}净现金流(万)" if is_year else "净垫资(万)",
            "已验收未回款(万)", "亏损/高危项", "缺数与假盈利项",
        ]]
        for o in ov["by_owner"]:
            owner_rows.append([
                o["owner"], o["project_count"], o["contract_wan"],
                o["total_cost_wan"], o["received_wan"],
                o["net_cashflow_wan"] if is_year else o["net_advance_wan"],
                o["accepted_uncollected_wan"], o["loss_or_risk_count"], o["missing_or_fake_count"],
            ])

        xlsx_bytes = write_xlsx_bytes({
            "经营诊断总览": overview_rows,
            "项目诊断明细": detail_rows,
            "负责人汇总": owner_rows,
        })
        return xlsx_bytes, filename

    # ------------------------------------------------------------------
    # 4 层字段血缘溯源、纯内存假设试算（What-If）与标准事实包
    # ------------------------------------------------------------------
    @staticmethod
    def _load_batch_meta_map(
        conn: sqlite3.Connection,
        projects: List[Project],
    ) -> Dict[int, Dict[str, Any]]:
        batch_ids = sorted({int(p.last_import_batch_id) for p in projects if p.last_import_batch_id})
        if not batch_ids:
            return {}
        placeholders = ",".join("?" for _ in batch_ids)
        rows = conn.execute(
            f"SELECT id, filename, data_as_of FROM import_batches WHERE id IN ({placeholders})",
            batch_ids,
        ).fetchall()
        return {
            int(r["id"]): {
                "import_batch_id": int(r["id"]),
                "filename": str(r["filename"] or ""),
                "data_as_of": str(r["data_as_of"] or ""),
            }
            for r in rows
        }

    def _build_source_meta(
        self,
        proj: Project,
        batch_map: Dict[int, Dict[str, Any]],
    ) -> Dict[str, Any]:
        bid = int(proj.last_import_batch_id) if proj.last_import_batch_id else None
        if bid and bid in batch_map:
            return dict(batch_map[bid])
        return {
            "import_batch_id": bid,
            "filename": "在线盘账台账",
            "data_as_of": str(proj.data_as_of or ""),
        }

    def _collect_lineage_context(
        self,
        *,
        as_of: Optional[date] = None,
        year: Optional[str] = "all",
    ) -> Tuple[Dict[str, Any], Dict[int, Dict[str, Any]], List[Dict[str, Any]]]:
        ref_date = as_of or date.today()
        selected_year = self._normalize_query_year(year)

        with self.db.read_session() as conn:
            projects = ProjectRepo.list_all(conn)
            baselines = BaselineRepo.map_all_current(conn)
            ledgers_map = LedgerRepo.group_all_by_project(conn)
            batch_map = self._load_batch_meta_map(conn, projects)

        overview = self.get_overview(as_of=ref_date, year=selected_year)
        diag_by_pid = {int(it["project_id"]): it for it in overview["items"]}

        project_lineages: Dict[int, Dict[str, Any]] = {}
        all_inputs: List[Dict[str, Any]] = []
        for proj in projects:
            pid = int(proj.id or 0)
            f, breakdown = self._extract_project_pilot_fields(proj, baselines.get(pid), ledgers_map.get(pid, []))
            all_inputs.append({"fields": f, "yearly_breakdown": breakdown})
            diag = diag_by_pid.get(pid) or diagnose_pilot_project(**f, as_of=ref_date)
            src_meta = self._build_source_meta(proj, batch_map)
            project_lineages[pid] = build_project_lineage(
                f,
                breakdown,
                diag,
                source_meta=src_meta,
                year=selected_year,
            )

        return overview, project_lineages, all_inputs

    def get_lineage(
        self,
        *,
        target: str,
        project_id: Optional[int] = None,
        year: Optional[str] = "all",
        as_of: Optional[date] = None,
    ) -> Dict[str, Any]:
        """向上溯源：支持部门级 KPI 指标与单项目 L0→L1→L2→L3 血缘证据链。"""
        overview, project_lineages, _ = self._collect_lineage_context(as_of=as_of, year=year)
        return trace_upstream(target, overview, project_lineages, project_id=project_id)

    def simulate_impact(
        self,
        *,
        project_id: int,
        overrides: Dict[str, Any],
        year: Optional[str] = "all",
        fiscal_year: Optional[str] = None,
        as_of: Optional[date] = None,
    ) -> Dict[str, Any]:
        """纯内存向下影响推演（What-If，绝不写库）。"""
        ref_date = as_of or date.today()
        selected_year = self._normalize_query_year(year)
        norm_fy = None
        if fiscal_year is not None and str(fiscal_year).strip():
            norm_fy = _normalize_fiscal_year(fiscal_year)

        with self.db.read_session() as conn:
            projects = ProjectRepo.list_all(conn)
            baselines = BaselineRepo.map_all_current(conn)
            ledgers_map = LedgerRepo.group_all_by_project(conn)

        all_inputs: List[Dict[str, Any]] = []
        for proj in projects:
            pid = int(proj.id or 0)
            f, breakdown = self._extract_project_pilot_fields(proj, baselines.get(pid), ledgers_map.get(pid, []))
            all_inputs.append({"fields": f, "yearly_breakdown": breakdown})

        return simulate_field_impact(
            target_project_id=project_id,
            overrides=overrides,
            all_project_inputs=all_inputs,
            as_of=ref_date,
            year=selected_year,
            fiscal_year=norm_fy,
        )

    def get_lineage_fact_packet(
        self,
        *,
        year: Optional[str] = "all",
        as_of: Optional[date] = None,
    ) -> Dict[str, Any]:
        """生成标准只读血缘事实包（供阶段 B AI 经营分析师消费）。"""
        overview, project_lineages, _ = self._collect_lineage_context(as_of=as_of, year=year)
        return build_lineage_fact_packet(overview, project_lineages)

    # ------------------------------------------------------------------
    # 单项目详情（分年度投入/回款拆解明细 + 三项成本构成 + 4 层血缘 + 卡点备注）
    # ------------------------------------------------------------------
    def get_project_details(self, project_id: int, as_of: Optional[date] = None) -> Dict[str, Any]:
        ref_date = as_of or date.today()
        with self.db.read_session() as conn:
            proj = ProjectRepo.get(conn, project_id)
            if not proj:
                raise KeyError(f"项目 ID {project_id} 不存在")
            bl = BaselineRepo.get_current(conn, project_id)
            ledgers = LedgerRepo.list_by_project(conn, project_id)
            batch_map = self._load_batch_meta_map(conn, [proj])

        f, breakdown = self._extract_project_pilot_fields(proj, bl, ledgers)
        diag = diagnose_pilot_project(**f, as_of=ref_date)
        src_meta = self._build_source_meta(proj, batch_map)
        lineage = build_project_lineage(f, breakdown, diag, source_meta=src_meta, year="all")
        return {
            "diagnosis": diag,
            "yearly_breakdown": breakdown,
            "lineage": lineage,
            "milestones": list(bl.milestones) if bl else [],
            "payment_plan": list(bl.payment_plan) if bl else [],
        }

    def update_project_details(
        self,
        project_id: int,
        *,
        milestones: Optional[List[Dict[str, Any]]] = None,
        payment_plan: Optional[List[Dict[str, Any]]] = None,
        note: Optional[str] = None,
        progress_pct: Optional[float] = None,
        operator: str = "云安全部",
    ) -> Dict[str, Any]:
        """更新单项目卡点备注与当前进度（及兼容保留的里程碑/回款节点）。"""
        with self.db.transaction() as conn:
            proj = ProjectRepo.get(conn, project_id)
            if not proj:
                raise KeyError(f"项目 ID {project_id} 不存在")
            cf_patch: Dict[str, Any] = {}
            if note is not None:
                cf_patch["pilot_note"] = _clean_text(note)
            if progress_pct is not None:
                try:
                    cf_patch["pilot_progress_pct"] = max(0, min(100, int(round(float(progress_pct)))))
                except (TypeError, ValueError):
                    pass
            if cf_patch:
                ProjectRepo.update(
                    conn,
                    project_id,
                    {"custom_fields": cf_patch},
                    operator=operator,
                    reason="更新极简盘账卡点备注与进度",
                )
            if milestones is not None or payment_plan is not None:
                bl = BaselineRepo.get_current(conn, project_id)
                if bl is None:
                    BaselineRepo.create_version(
                        conn,
                        BaselinePlan(
                            id=None,
                            project_id=project_id,
                            version=1,
                            is_current=True,
                            labor_budget=0.0,
                            subcontract_budget=0.0,
                            procurement_budget=0.0,
                            travel_special_budget=0.0,
                            indirect_tax_budget=0.0,
                            total_target_cost=0.0,
                            planned_duration_days=0,
                            actual_elapsed_days=0,
                            etc_cost=None,
                            milestones=milestones or [],
                            payment_plan=payment_plan or [],
                            change_reason="更新选填里程碑与回款节点",
                            created_by=operator,
                        ),
                        operator=operator,
                    )
                else:
                    BaselineRepo.update_progress(
                        conn,
                        int(bl.id),  # type: ignore[arg-type]
                        bl.actual_elapsed_days,
                        bl.etc_cost,
                        milestones if milestones is not None else bl.milestones,
                        operator=operator,
                        reason="更新选填里程碑与回款节点",
                        payment_plan=payment_plan if payment_plan is not None else bl.payment_plan,
                    )
            self.db.bump_data_revision(reason="pilot_update_details", project_id=project_id, conn=conn)

        return self.get_project_details(project_id)

    # ------------------------------------------------------------------
    # 重置 6 个云安全跨年/烂账演示样板
    # ------------------------------------------------------------------
    def reset_demo(self, *, operator: str = "演示初始化", as_of: Optional[date] = None) -> Dict[str, Any]:
        """清空当前项目台账并一键灌入 6 个云安全跨年/烂账演示样板。"""
        ref_date = as_of or date.today()
        tables_to_clear = [
            "cost_and_cash_ledger",
            "timesheet_entries",
            "labor_allocations",
            "process_settlements",
            "change_and_risk_records",
            "settlement_and_closeout",
            "contracts",
            "invoice_trackings",
            "evidence_items",
            "entity_links",
            "extracted_clues",
            "project_snapshots",
            "risk_cases",
            "case_reviews",
            "ai_triage_reports",
            "baseline_plans",
            "projects",
        ]
        with self.db.transaction() as conn:
            for tbl in tables_to_clear:
                try:
                    conn.execute(f"DELETE FROM {tbl}")
                except sqlite3.OperationalError:
                    pass
            FieldDefRepo.seed_defaults(conn)
            self.db.bump_data_revision(reason="pilot_reset_demo", conn=conn)

        specs = get_pilot_demo_specs(ref_date)
        rows: List[List[Any]] = [list(PILOT_HEADERS)]
        for spec in specs:
            for r in spec["rows"]:
                rows.append(list(r))

        return self.save_grid(
            rows=rows,
            filename="云安全部_跨年6个典型烂账演示样板.xlsx",
            operator=operator,
            as_of=ref_date,
        )
