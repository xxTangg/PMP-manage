"""极简盘账应用服务：12 列在线/Excel 一步幂等入库、3 层烂账诊断总览、演示样板重置与选填明细。"""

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
from typing import Any, Dict, List, Optional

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
from pmp.domain.rules import determine_scale_level
from pmp.infra.database import Database, now_iso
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


class PilotReconcileService:
    """极简盘账 12 列模板、一键幂等入库与 3 层烂账诊断服务。"""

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
    # 模板与在线表格导出
    # ------------------------------------------------------------------
    @staticmethod
    def get_template_grid(include_sample: bool = False) -> Dict[str, List[List[Any]]]:
        if include_sample:
            return {PILOT_SHEET_NAME: get_pilot_demo_grid_rows()}
        return {
            PILOT_SHEET_NAME: [
                list(PILOT_HEADERS),
                ["", "", "执行中", "", "", "", "", "", "", "", "", ""],
            ]
        }

    @classmethod
    def build_template_bytes(cls, include_sample: bool = False) -> bytes:
        return write_xlsx_bytes(cls.get_template_grid(include_sample=include_sample))

    def _extract_project_pilot_fields(
        self,
        proj: Project,
        baseline: Optional[BaselinePlan],
        ledgers: List[CostAndCashLedger],
    ) -> Dict[str, Any]:
        """从底层 SQLite 事实表提取极简盘账 12 列字段，严格区分 None 与 0.0。"""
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

        # 汇总有效成本与回款（优先取最新累计口径，兼容历史逐笔）
        cost_entries = [lg for lg in ledgers if lg.entry_type == "实际成本"]
        recv_entries = [lg for lg in ledgers if lg.entry_type == "回款到账"]

        cost_unsplit = bool(cf.get("pilot_cost_unsplit"))
        unsplit_total: Optional[float] = None

        labor_sum = 0.0
        sub_sum = 0.0
        proc_sum = 0.0
        has_labor_row = False
        has_sub_row = False
        has_proc_row = False

        if cost_unsplit:
            unsplit_rows = [lg for lg in cost_entries if lg.category == UNMAPPED_COST_CATEGORY]
            if unsplit_rows:
                unsplit_total = round(sum(float(lg.amount) for lg in unsplit_rows), 2)
            elif cost_entries:
                unsplit_total = round(sum(float(lg.amount) for lg in cost_entries), 2)
            labor_cost = None
            subcontract_cost = None
            procurement_cost = None
        else:
            for lg in cost_entries:
                amt = float(lg.amount or 0.0)
                if lg.category in LABOR_CATEGORIES:
                    labor_sum += amt
                    has_labor_row = True
                elif lg.category in SUBCONTRACT_CATEGORIES:
                    sub_sum += amt
                    has_sub_row = True
                else:
                    proc_sum += amt
                    has_proc_row = True

            if cf.get("pilot_labor_is_blank") and not has_labor_row:
                labor_cost = None
            elif has_labor_row:
                labor_cost = round(labor_sum, 2)
            elif "pilot_labor_is_blank" in cf:
                labor_cost = 0.0
            else:
                labor_cost = None

            if cf.get("pilot_subcontract_is_blank") and not has_sub_row:
                subcontract_cost = None
            elif has_sub_row:
                subcontract_cost = round(sub_sum, 2)
            elif "pilot_subcontract_is_blank" in cf:
                subcontract_cost = 0.0
            else:
                subcontract_cost = None

            if cf.get("pilot_procurement_is_blank") and not has_proc_row:
                procurement_cost = None
            elif has_proc_row:
                procurement_cost = round(proc_sum, 2)
            elif "pilot_procurement_is_blank" in cf:
                procurement_cost = 0.0
            else:
                procurement_cost = None

        if recv_entries:
            received_amount: Optional[float] = round(sum(float(lg.amount or 0.0) for lg in recv_entries), 2)
        elif cf.get("pilot_received_is_blank"):
            received_amount = None
        elif "pilot_received_is_blank" in cf:
            received_amount = 0.0
        else:
            received_amount = 0.0

        return {
            "project_id": int(proj.id or 0),
            "project_code": proj.project_code,
            "name": proj.name,
            "owner": proj.project_manager,
            "pilot_status": pilot_status,
            "contract_amount": contract_amount,
            "target_cost": target_cost,
            "labor_cost": labor_cost,
            "subcontract_cost": subcontract_cost,
            "procurement_cost": procurement_cost,
            "etc_cost": etc_cost,
            "received_amount": received_amount,
            "planned_end_date": proj.end_date or "",
            "note": str(cf.get("pilot_note") or ""),
            "cost_unsplit": cost_unsplit,
            "unsplit_total_cost": unsplit_total,
        }

    def export_grid(self) -> Dict[str, Any]:
        """一次导出当前所有项目为 12 列二维数组（万元），供在线表格直接编辑。"""
        with self.db.read_session() as conn:
            projects = list(reversed(ProjectRepo.list_all(conn)))
            baselines = BaselineRepo.map_all_current(conn)
            ledgers_map = LedgerRepo.group_all_by_project(conn)

        rows: List[List[Any]] = [list(PILOT_HEADERS)]
        for proj in projects:
            pid = int(proj.id or 0)
            f = self._extract_project_pilot_fields(proj, baselines.get(pid), ledgers_map.get(pid, []))
            rows.append([
                f["name"],
                f["owner"],
                f["pilot_status"],
                _format_yuan_to_grid_wan(f["contract_amount"]),
                _format_yuan_to_grid_wan(f["target_cost"]),
                _format_yuan_to_grid_wan(f["labor_cost"]),
                _format_yuan_to_grid_wan(f["subcontract_cost"]),
                _format_yuan_to_grid_wan(f["procurement_cost"]),
                _format_yuan_to_grid_wan(f["etc_cost"]),
                _format_yuan_to_grid_wan(f["received_amount"]),
                f["planned_end_date"],
                f["note"],
            ])

        if len(rows) == 1:
            rows.append(["", "", "执行中", "", "", "", "", "", "", "", "", ""])

        return {
            "sheet_name": PILOT_SHEET_NAME,
            "headers": list(PILOT_HEADERS),
            "sheets": {PILOT_SHEET_NAME: rows},
            "rows": rows,
            "project_count": len(projects),
        }

    # ------------------------------------------------------------------
    # 一键幂等保存（在线表格 / Excel / CSV 统一入口）
    # ------------------------------------------------------------------
    def _parse_rows_to_records(self, raw_rows: List[List[Any]]) -> List[Dict[str, Any]]:
        """解析 12 列（或含总投入兼容列）二维数组为结构化记录，严格区分 None 与 0。"""
        non_empty = [
            row for row in (raw_rows or [])
            if isinstance(row, list) and any(_clean_text(c) != "" for c in row)
        ]
        if not non_empty:
            raise ValueError("盘账表格为空，请至少填写一行项目数据。")

        # 定位表头行（前 5 行内匹配至少 2 个盘账表头词）
        header_idx: Optional[int] = None
        col_map: Dict[str, int] = {}
        for idx, row in enumerate(non_empty[:5]):
            headers = [_clean_text(c) for c in row]
            matched = match_pilot_headers(headers)
            if "name" in matched and len(matched) >= 2:
                header_idx = idx
                col_map = matched
                break

        if header_idx is not None:
            data_rows = non_empty[header_idx + 1:]
        else:
            # 无显式表头时按标准 12 列顺序解析
            data_rows = non_empty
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
        seen_names: set[str] = set()
        for row_num, row in enumerate(data_rows, start=(header_idx + 2 if header_idx is not None else 1)):
            if not any(_clean_text(c) != "" for c in row):
                continue
            name = _clean_text(cell(row, "name"))
            owner = _clean_text(cell(row, "owner"))
            if not name:
                raise ValueError(f"第 {row_num} 行缺少必填项「项目名称」。")
            if name in seen_names:
                raise ValueError(f"第 {row_num} 行项目名称「{name}」重复，请合并后再保存。")
            seen_names.add(name)
            if not owner:
                owner = "待指定"

            contract_amt = _parse_wan_to_yuan(cell(row, "contract_amount"))
            target_cost = _parse_wan_to_yuan(cell(row, "target_cost"))
            labor_cost = _parse_wan_to_yuan(cell(row, "labor_cost"))
            sub_cost = _parse_wan_to_yuan(cell(row, "subcontract_cost"))
            proc_cost = _parse_wan_to_yuan(cell(row, "procurement_cost"))
            etc_cost = _parse_wan_to_yuan(cell(row, "etc_cost"))
            received_amt = _parse_wan_to_yuan(cell(row, "received_amount"))
            fallback_total = _parse_wan_to_yuan(cell(row, "total_cost_fallback"))

            # 仅提供总投入未拆三项的兼容处理
            cost_unsplit = (
                fallback_total is not None
                and labor_cost is None
                and sub_cost is None
                and proc_cost is None
            )

            raw_end = _clean_text(cell(row, "planned_end_date"))
            planned_end = _stat_date(raw_end) if raw_end else ""
            pilot_status = _normalize_pilot_status(_clean_text(cell(row, "pilot_status")), contract_amt)
            note = _clean_text(cell(row, "note"))

            records.append({
                "name": name,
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
        target_by_category: Dict[str, float],
        cutoff: str,
        batch_id: int,
        operator: str,
    ) -> None:
        """严格幂等覆写指定项目的某一类台账（实际成本 / 回款到账），绝不重复累加翻倍。"""
        existing = [
            lg for lg in LedgerRepo.list_by_project(conn, project_id)
            if lg.entry_type == entry_type
        ]
        by_cat: Dict[str, List[CostAndCashLedger]] = {}
        for lg in existing:
            by_cat.setdefault(lg.category, []).append(lg)

        desired = {cat: round(float(amt), 2) for cat, amt in target_by_category.items() if amt is not None and float(amt) > 0}

        # 1) 对已不存在于本次提交的旧科目，或同一科目有多条历史流水的，清理多余记录
        for cat, rows in by_cat.items():
            if cat not in desired:
                for row in rows:
                    if row.id is not None:
                        conn.execute(
                            "UPDATE cost_and_cash_ledger SET is_voided = 1, void_reason = ? WHERE id = ?",
                            (f"极简盘账覆写清零（批次 #{batch_id}）", row.id),
                        )
            else:
                target_amt = desired[cat]
                primary = rows[0]
                # 作废同科目多余记录，保证每科目仅 1 条权威记录
                for extra in rows[1:]:
                    if extra.id is not None:
                        conn.execute(
                            "UPDATE cost_and_cash_ledger SET is_voided = 1, void_reason = ? WHERE id = ?",
                            (f"极简盘账覆写合并去重（批次 #{batch_id}）", extra.id),
                        )
                # 若金额或口径变化则原地更新，若完全一致则保持不动（绝对幂等、不增行）
                if (
                    round(float(primary.amount or 0.0), 2) != target_amt
                    or primary.amount_scope != "cumulative"
                ):
                    conn.execute(
                        """UPDATE cost_and_cash_ledger
                           SET amount = ?, occurred_date = ?, batch_as_of = ?,
                               import_batch_id = ?, amount_scope = 'cumulative',
                               source_ref = ?, operator = ?
                           WHERE id = ?""",
                        (
                            target_amt,
                            cutoff,
                            cutoff,
                            batch_id,
                            f"{PILOT_SHEET_NAME}（批次 #{batch_id}）",
                            operator,
                            primary.id,
                        ),
                    )

        # 2) 新增本次提交中此前不存在的科目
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
                        description=f"{PILOT_SHEET_NAME}覆写更新",
                        operator=operator,
                        import_batch_id=batch_id,
                        amount_scope="cumulative",
                        data_source_trust="填报数据",
                        batch_as_of=cutoff,
                        source_ref=f"{PILOT_SHEET_NAME}（批次 #{batch_id}）",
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
    ) -> Dict[str, Any]:
        cutoff_date = as_of or date.today()
        cutoff = cutoff_date.isoformat()

        # 归档原始 .xlsx / .csv 文件
        token = uuid.uuid4().hex[:12]
        file_hash = hashlib.sha256(archive_bytes).hexdigest()[:16]
        safe_name = re.sub(r"[^\w.\-]+", "_", filename or f"{PILOT_SHEET_NAME}_{cutoff}.xlsx")
        archive_path = os.path.join(self.upload_dir, f"pilot_{token}_{safe_name}")
        with open(archive_path, "wb") as f:
            f.write(archive_bytes)

        created_count = 0
        updated_count = 0
        affected_pids: List[int] = []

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
                    amount_scope="cumulative",
                    data_source_trust="填报数据",
                    sheet_names=[PILOT_SHEET_NAME],
                    mapping_used={"scope": "pilot"},
                    operator=operator,
                ),
            )
            batch_id = int(batch.id or 0)

            for rec in records:
                name = rec["name"]
                existing = ProjectRepo.find_by_code_or_name(conn, "", name)
                contract_val = float(rec["contract_amount"]) if rec["contract_amount"] is not None else 0.0
                core_status = PILOT_TO_CORE_STATUS.get(rec["pilot_status"], "已立项执行")
                cf_updates = {
                    "pilot_status": rec["pilot_status"],
                    "pilot_note": rec["note"],
                    "pilot_contract_is_blank": rec["contract_amount"] is None,
                    "pilot_target_cost_is_zero": rec["target_cost"] is not None and rec["target_cost"] == 0.0,
                    "pilot_labor_is_blank": rec["labor_cost"] is None,
                    "pilot_subcontract_is_blank": rec["subcontract_cost"] is None,
                    "pilot_procurement_is_blank": rec["procurement_cost"] is None,
                    "pilot_received_is_blank": rec["received_amount"] is None,
                    "pilot_cost_unsplit": bool(rec["cost_unsplit"]),
                }

                if existing is None:
                    code = self._generate_internal_code(conn, cutoff_date.year)
                    proj = ProjectRepo.create(
                        conn,
                        Project(
                            id=None,
                            project_code=code,
                            name=name,
                            source="集团外项目",
                            decision_type="非战略性项目",
                            scale_level=determine_scale_level(contract_val),
                            business_type="网络安全类项目",
                            contract_amount=contract_val,
                            target_margin_rate=DEFAULT_MARGIN_BY_BUSINESS_TYPE["网络安全类项目"],
                            project_manager=rec["owner"],
                            branch="云安全部",
                            status=core_status,
                            end_date=rec["planned_end_date"],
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
                            "project_manager": rec["owner"],
                            "contract_amount": contract_val,
                            "scale_level": determine_scale_level(contract_val),
                            "status": core_status,
                            "end_date": rec["planned_end_date"],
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

                # 更新或创建基线（原地更新目标成本与 ETC，严格保留 None 与已有里程碑/回款节点）
                current_bl = BaselineRepo.get_current(conn, pid)
                target_cost_val = float(rec["target_cost"]) if rec["target_cost"] is not None else 0.0
                etc_val = rec["etc_cost"]  # None or float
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
                            etc_cost=etc_val,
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
                            round(float(etc_val), 2) if etc_val is not None else None,
                            current_bl.id,
                        ),
                    )

                # 严格幂等覆写三项成本（或未拆总投入）
                if rec["cost_unsplit"]:
                    cost_targets = {UNMAPPED_COST_CATEGORY: float(rec["unsplit_total_cost"] or 0.0)}
                else:
                    cost_targets = {
                        "自有员工成本": float(rec["labor_cost"] or 0.0),
                        "外协服务费": float(rec["subcontract_cost"] or 0.0),
                        "软硬件采购/租赁费": float(rec["procurement_cost"] or 0.0),
                    }
                self._overwrite_ledger_group(
                    conn,
                    project_id=pid,
                    entry_type="实际成本",
                    target_by_category=cost_targets,
                    cutoff=cutoff,
                    batch_id=batch_id,
                    operator=operator,
                )

                # 严格幂等覆写累计已回款
                recv_targets = {"合同回款": float(rec["received_amount"] or 0.0)}
                self._overwrite_ledger_group(
                    conn,
                    project_id=pid,
                    entry_type="回款到账",
                    target_by_category=recv_targets,
                    cutoff=cutoff,
                    batch_id=batch_id,
                    operator=operator,
                )

            conn.execute(
                "UPDATE import_batches SET project_ids_json = ?, summary_json = ? WHERE id = ?",
                (
                    json.dumps(affected_pids),
                    json.dumps(
                        {"created": created_count, "updated": updated_count, "scope": "pilot"},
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
            "total_saved": len(affected_pids),
            "project_ids": affected_pids,
            "overview": self.get_overview(as_of=cutoff_date),
        }

    def save_grid(
        self,
        rows: Optional[List[List[Any]]] = None,
        *,
        sheets: Optional[Dict[str, List[List[Any]]]] = None,
        filename: str = "",
        operator: str = "云安全部",
        as_of: Optional[date] = None,
    ) -> Dict[str, Any]:
        """一键保存在线表格（含 Ctrl+V 粘贴）并归档 .xlsx 原件。"""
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

        records = self._parse_rows_to_records(grid_rows)
        # 构造归档用 .xlsx
        export_rows = [list(PILOT_HEADERS)] + [
            [
                r["name"], r["owner"], r["pilot_status"],
                _format_yuan_to_grid_wan(r["contract_amount"]),
                _format_yuan_to_grid_wan(r["target_cost"]),
                _format_yuan_to_grid_wan(r["labor_cost"]),
                _format_yuan_to_grid_wan(r["subcontract_cost"]),
                _format_yuan_to_grid_wan(r["procurement_cost"]),
                _format_yuan_to_grid_wan(r["etc_cost"]),
                _format_yuan_to_grid_wan(r["received_amount"]),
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
        )

    def upload_file(
        self,
        filename: str,
        content_bytes: bytes,
        *,
        operator: str = "云安全部",
        as_of: Optional[date] = None,
    ) -> Dict[str, Any]:
        """一键上传 .xlsx 或 .csv 盘账表，一步解析、覆写更新、归档原件并重算。"""
        suffix = Path(filename or "").suffix.lower()
        if suffix == ".xlsx":
            raw_sheets = read_xlsx_bytes(content_bytes)
            if not raw_sheets:
                raise ValueError("Excel 文件中未读取到工作表。")
            chosen_rows = raw_sheets.get(PILOT_SHEET_NAME)
            if chosen_rows is None:
                # 自动挑选最像 12 列盘账表的工作表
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

        records = self._parse_rows_to_records(chosen_rows)
        return self._upsert_pilot_records(
            records,
            archive_bytes=content_bytes,
            filename=filename,
            operator=operator,
            as_of=as_of,
        )

    # ------------------------------------------------------------------
    # 盘账总览（3 层自动诊断）
    # ------------------------------------------------------------------
    def get_overview(self, as_of: Optional[date] = None) -> Dict[str, Any]:
        """计算全部项目的 3 层烂账诊断结论与顶部硬账汇总。"""
        ref_date = as_of or date.today()
        with self.db.read_session() as conn:
            projects = ProjectRepo.list_all(conn)
            baselines = BaselineRepo.map_all_current(conn)
            ledgers_map = LedgerRepo.group_all_by_project(conn)

        items: List[Dict[str, Any]] = []
        for proj in projects:
            pid = int(proj.id or 0)
            bl = baselines.get(pid)
            f = self._extract_project_pilot_fields(proj, bl, ledgers_map.get(pid, []))
            diag = diagnose_pilot_project(**f, as_of=ref_date)
            diag["milestones_count"] = len(bl.milestones) if bl else 0
            diag["payment_nodes_count"] = len(bl.payment_plan) if bl else 0
            items.append(diag)

        items.sort(key=lambda x: (x["sort_rank"], -float(x["net_advance"] or 0.0), x["name"]))
        summary = summarize_pilot_portfolio(items)
        return {
            "as_of": ref_date.isoformat(),
            "summary": summary,
            "items": items,
        }

    # ------------------------------------------------------------------
    # 单项目选填明细（里程碑与非定期回款节点）
    # ------------------------------------------------------------------
    def get_project_details(self, project_id: int, as_of: Optional[date] = None) -> Dict[str, Any]:
        ref_date = as_of or date.today()
        with self.db.read_session() as conn:
            proj = ProjectRepo.get(conn, project_id)
            if not proj:
                raise KeyError(f"项目 ID {project_id} 不存在")
            bl = BaselineRepo.get_current(conn, project_id)
            ledgers = LedgerRepo.list_by_project(conn, project_id)

        f = self._extract_project_pilot_fields(proj, bl, ledgers)
        diag = diagnose_pilot_project(**f, as_of=ref_date)
        return {
            "diagnosis": diag,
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
        operator: str = "云安全部",
    ) -> Dict[str, Any]:
        """更新单项目选填的里程碑、非定期回款节点与卡点备注。"""
        with self.db.transaction() as conn:
            proj = ProjectRepo.get(conn, project_id)
            if not proj:
                raise KeyError(f"项目 ID {project_id} 不存在")
            if note is not None:
                ProjectRepo.update(
                    conn,
                    project_id,
                    {"custom_fields": {"pilot_note": _clean_text(note)}},
                    operator=operator,
                    reason="更新极简盘账卡点备注",
                )
            bl = BaselineRepo.get_current(conn, project_id)
            if bl is None:
                bl = BaselineRepo.create_version(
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
                        change_reason="补充选填里程碑与回款节点",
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
    # 重置 6 个云安全典型烂账演示样板
    # ------------------------------------------------------------------
    def reset_demo(self, *, operator: str = "演示初始化", as_of: Optional[date] = None) -> Dict[str, Any]:
        """清空当前项目台账并一键灌入 6 个云安全典型烂账演示样板。"""
        ref_date = as_of or date.today()
        # 清理业务事实表（保留表结构与可配置字段定义）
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
        rows = [list(PILOT_HEADERS)] + [list(s["row"]) for s in specs]
        result = self.save_grid(
            rows=rows,
            filename="云安全部_6个典型烂账演示样板.xlsx",
            operator=operator,
            as_of=ref_date,
        )

        # 补充选填的里程碑与非定期回款节点（供抽屉查看）
        with self.db.read_session() as conn:
            name_to_id = {p.name: int(p.id) for p in ProjectRepo.list_all(conn) if p.id is not None}
        for spec in specs:
            pname = str(spec["row"][0])
            pid = name_to_id.get(pname)
            if pid and (spec.get("milestones") or spec.get("payment_plan")):
                self.update_project_details(
                    pid,
                    milestones=spec.get("milestones") or [],
                    payment_plan=spec.get("payment_plan") or [],
                    operator=operator,
                )

        result["overview"] = self.get_overview(as_of=ref_date)
        return result
