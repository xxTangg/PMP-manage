"""最小 Excel 经营数据接入与同项目重复更新服务（零强依赖 AI · 保留原件与来源 · 复用历史映射 · 自动防重与快照）。"""

from __future__ import annotations

import csv
import hashlib
import io
import json
import os
import re
import sqlite3
import uuid
from dataclasses import replace
from datetime import date, datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from pmp.application.analytics_query import AnalyticsQuery
from pmp.application.data_governance import DataGovernanceCoordinator
from pmp.application.excel_import_data import (
    MISSING_PAYMENT_AMOUNT, ProjectImport, baseline_drift, collect_projects, consolidate_progress_tasks, proposed_baseline,
)
from pmp.application.excel_tables import ROLE_SYNONYMS, _attachment_hint, _period_key, _stat_date, detect_scope, extract_sheet, match_headers
from pmp.domain.config import (
    BUSINESS_TYPES, DATA_SOURCE_TRUST_LEVELS, DEFAULT_MARGIN_BY_BUSINESS_TYPE, RULE_ENGINE_VERSION, normalize_business_type,
)
from pmp.domain.diagnosis import compare_snapshots
from pmp.domain.models import ChangeAndRiskRecord, Contract, CostAndCashLedger, ImportBatch, InvoiceTracking, ProcessSettlement, Project
from pmp.domain.rules import _parse_date, determine_scale_level, match_payment_milestone, merge_milestone_progress, validate_not_sealed
from pmp.infra.database import Database
from pmp.infra.repos import BaselineRepo, ChangeRiskRepo, ContractRepo, ImportRepo, InvoiceTrackingRepo, LedgerRepo, ProjectRepo, SnapshotRepo
from pmp.infra.repos.labor_repo import LaborRepo
from pmp.infra.repos.process_repo import sync_project_contract_amount
from pmp.infra.repos.settlement_repo import ProcessSettlementRepo, SettlementRepo
from pmp.infra.xlsx_reader import read_xlsx_bytes, write_xlsx_bytes


def _project_key(data: ProjectImport) -> str:
    return f"code:{data.code}" if data.code else f"name:{data.name}"


def _project_profile(data: ProjectImport, existing: Optional[Project], business_override: str | None = None) -> dict:
    fields = (
        "customer_name", "business_type", "project_manager", "branch", "status", "satisfaction_score",
        "target_margin_rate", "contract_amount", "contract_amount_excl_tax", "bid_budget",
        "contract_signed_date", "formal_initiation_date", "start_date", "end_date", "program_group",
    )
    profile = {key: data.summary[key] for key in fields if key in data.summary}
    raw_business = profile.get("business_type")
    if business_override or raw_business:
        business = business_override or normalize_business_type(raw_business)[0]
        profile["business_type"] = business
        if existing and business != existing.business_type:
            profile.setdefault("target_margin_rate", DEFAULT_MARGIN_BY_BUSINESS_TYPE[business])
    if "contract_amount" in profile:
        profile["scale_level"] = determine_scale_level(profile["contract_amount"])
    if existing and existing.project_code == "" and data.code:
        profile["project_code"] = data.code
    if existing and data.name and existing.name == existing.project_code:
        profile["name"] = data.name
    return profile


def _project_from_import(data: ProjectImport, profile: dict, operator: str) -> Project:
    business = profile.get("business_type", "系统集成类项目")
    defaults = {
        "business_type": business, "contract_amount": 0.0, "scale_level": "零星",
        "target_margin_rate": DEFAULT_MARGIN_BY_BUSINESS_TYPE[business],
        "project_manager": operator, "branch": "总部直属", "status": "已立项执行",
    }
    return Project(
        id=None, project_code=data.code, name=data.name or data.code, source="集团外项目",
        decision_type="非战略性项目", **{**defaults, **profile},
    )


class ExcelImportService:
    """最小 Excel 数据接入与重复更新服务。"""

    def __init__(
        self,
        db: Database,
        queries: AnalyticsQuery,
        upload_dir: Optional[str] = None,
        governance: Optional[DataGovernanceCoordinator] = None,
    ) -> None:
        self.db = db
        self.queries = queries
        self.governance = governance
        default_dir = os.path.join(os.path.dirname(os.path.abspath(db.db_path)), "uploads")
        self.upload_dir = upload_dir or default_dir
        os.makedirs(self.upload_dir, exist_ok=True)
        # 内存中保存解析草稿（key = draft_token）
        self._drafts: Dict[str, Dict[str, Any]] = {}

    MAX_EDITABLE_GRID_ROWS = 300

    @staticmethod
    def _clean_cell_value(val: Any) -> Any:
        if val is None:
            return ""
        if isinstance(val, (int, float, bool)):
            return val
        s = str(val)
        # 剔除 XML 1.0 非法控制字符，防止序列化为 .xlsx 时报错
        s = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", s)
        return s.strip()

    @classmethod
    def _clean_grid_sheets(cls, sheets: Dict[str, List[List[Any]]]) -> Dict[str, List[List[Any]]]:
        if not isinstance(sheets, dict) or not sheets:
            raise ValueError("表格数据为空，请至少填写或粘贴一个工作表。")
        cleaned: Dict[str, List[List[Any]]] = {}
        for raw_name, raw_rows in sheets.items():
            sname = re.sub(r"[:\\/?*\[\]\x00-\x1f]", "_", str(raw_name or "").strip())[:31] or "Sheet1"
            if not isinstance(raw_rows, list):
                continue
            norm_rows: List[List[Any]] = []
            for row in raw_rows:
                if not isinstance(row, list):
                    continue
                vals = [cls._clean_cell_value(c) for c in row]
                # 去掉行尾空单元格
                while vals and vals[-1] == "":
                    vals.pop()
                norm_rows.append(vals)
            # 去掉表尾全空行
            while norm_rows and all(c == "" for c in norm_rows[-1]):
                norm_rows.pop()
            if norm_rows:
                cleaned[sname] = norm_rows
        if not cleaned:
            raise ValueError("所有工作表均为空，请先填写或粘贴有效数据。")
        return cleaned

    def get_template_grid(self, include_sample: bool = False, scope: str = "full") -> Dict[str, List[List[Any]]]:
        """返回内置在线表格编辑器使用的标准模板（pilot=极简12列1表 / core=核心4表 / full=全套9表，支持空白或样例数据）。"""
        if scope == "pilot":
            from pmp.application.pilot_service import PilotReconcileService
            return PilotReconcileService.get_template_grid(include_sample=include_sample)
        today_str = date.today().isoformat()
        month_str = today_str[:7]
        if include_sample:
            sheets: Dict[str, List[List[Any]]] = {
                "项目经营总表": [
                    ["项目编号", "项目名称", "甲方单位", "业务类型", "所属分支机构", "项目经理", "合同金额(元)", "目标毛利率(%)", "目标成本(元)", "计划工期(天)", "实际已耗工期(天)", "剩余完工成本(ETC)", "累计确认收入", "累计现金支出", "统计日期"],
                    ["XM-2026-DEMO", "智慧能源管控平台建设项目", "某能源科技公司", "系统集成类项目", "华东分公司", "陈志远", 5000000, 20, 4000000, 180, 120, 1200000, 2500000, 2600000, today_str],
                ],
                "成本预算与实际": [
                    ["项目编号", "成本科目", "目标预算", "实际成本"],
                    ["XM-2026-DEMO", "自有员工成本", 1800000, 1650000],
                    ["XM-2026-DEMO", "外协服务费", 1000000, 1150000],
                    ["XM-2026-DEMO", "软硬件采购/租赁费", 1000000, 800000],
                    ["XM-2026-DEMO", "其他直接费(差旅/招待/交通)", 200000, 120000],
                ],
                "关键里程碑计划": [
                    ["项目编号", "里程碑名称", "计划完成日期", "实际完成日期", "完成状态", "是否关键里程碑"],
                    ["XM-2026-DEMO", "需求冻结与方案评审", "2026-03-15", "2026-03-18", "已完成", "是"],
                    ["XM-2026-DEMO", "核心模块联调交付", "2026-05-01", "", "进行中", "是"],
                ],
                "回款计划与实收": [
                    ["项目编号", "回款节点", "计划回款日期", "计划回款金额", "实际回款金额", "实际回款日期"],
                    ["XM-2026-DEMO", "首付款(30%)", "2026-02-01", 1500000, 1500000, "2026-02-10"],
                    ["XM-2026-DEMO", "联调验收款(40%)", "2026-04-15", 2000000, 500000, "2026-05-20"],
                    ["XM-2026-DEMO", "终验尾款(30%)", "2026-09-30", 1500000, 0, ""],
                ],
            }
            if scope == "full":
                sheets.update({
                    "合同与补充协议": [
                        ["项目编号", "合同编号", "合同类型", "合同名称", "对方单位", "合同金额(元)", "签署日期", "生效日期", "合同状态", "付款条件"],
                        ["XM-2026-DEMO", "HT-2026-DEMO-01", "主合同", "智慧能源管控平台主合同", "某能源科技公司", 5000000, "2026-01-15", "2026-01-20", "已生效", "30%首付/40%验收/30%终验"],
                    ],
                    "人工成本分摊": [
                        ["项目编号", "人员姓名", "岗位", "人员类别", "分摊年月", "投入工时", "分摊比例%", "分摊金额", "双签状态", "报送日期"],
                        ["XM-2026-DEMO", "陈志远", "项目经理", "自有人员", month_str, 160, 100, 28000, "是", today_str],
                    ],
                    "发票流转台账": [
                        ["项目编号", "发票号", "对应回款节点", "开票日期", "开票金额(元)", "客户接收人", "客户流转状态", "跟进人", "备注"],
                        ["XM-2026-DEMO", "INV-2026-001", "联调验收款(40%)", "2026-04-20", 2000000, "客户财务李主管", "客户审批中", "陈志远", "已递交客户财务待入账"],
                    ],
                    "过程结算台账": [
                        ["项目编号", "结算阶段", "结算期间", "申报结算金额", "审核确认金额", "审减金额", "结算日期", "备注"],
                        ["XM-2026-DEMO", "阶段初验过程结算", month_str, 2500000, 2500000, 0, today_str, "初验工作量已核定"],
                    ],
                    "收支明细流水": [
                        ["项目编号", "台账类型", "成本科目", "金额(元)", "发生日期", "业务归属期", "入账状态", "核销状态", "对应回款节点", "摘要"],
                        ["XM-2026-DEMO", "实际成本", "外协服务费", 350000, today_str, month_str, "财务已入账", "", "", "一期接口开发外协结算"],
                    ],
                })
            return sheets

        sheets = {
            "项目经营总表": [
                ["项目编号", "项目名称", "甲方单位", "业务类型", "所属分支机构", "项目经理", "合同金额(元)", "目标毛利率(%)", "目标成本(元)", "计划工期(天)", "实际已耗工期(天)", "剩余完工成本(ETC)", "累计确认收入", "累计现金支出", "统计日期"],
                ["", "", "", "", "", "", "", "", "", "", "", "", "", "", today_str],
            ],
            "成本预算与实际": [
                ["项目编号", "成本科目", "目标预算", "实际成本"],
                ["", "自有员工成本", "", ""],
                ["", "外协服务费", "", ""],
                ["", "软硬件采购/租赁费", "", ""],
            ],
            "关键里程碑计划": [
                ["项目编号", "里程碑名称", "计划完成日期", "实际完成日期", "完成状态", "是否关键里程碑"],
                ["", "", "", "", "进行中", "是"],
            ],
            "回款计划与实收": [
                ["项目编号", "回款节点", "计划回款日期", "计划回款金额", "实际回款金额", "实际回款日期"],
                ["", "", "", "", "", ""],
            ],
        }
        if scope == "full":
            sheets.update({
                "合同与补充协议": [
                    ["项目编号", "合同编号", "合同类型", "合同名称", "对方单位", "合同金额(元)", "签署日期", "生效日期", "合同状态", "付款条件"],
                ],
                "人工成本分摊": [
                    ["项目编号", "人员姓名", "岗位", "人员类别", "分摊年月", "投入工时", "分摊比例%", "分摊金额", "双签状态", "报送日期"],
                ],
                "发票流转台账": [
                    ["项目编号", "发票号", "对应回款节点", "开票日期", "开票金额(元)", "客户接收人", "客户流转状态", "跟进人", "备注"],
                ],
                "过程结算台账": [
                    ["项目编号", "结算阶段", "结算期间", "申报结算金额", "审核确认金额", "审减金额", "结算日期", "备注"],
                ],
                "收支明细流水": [
                    ["项目编号", "台账类型", "成本科目", "金额(元)", "发生日期", "业务归属期", "入账状态", "核销状态", "对应回款节点", "摘要"],
                ],
            })
        return sheets

    def get_project_grid(self, project_id: int, scope: str = "full") -> Dict[str, Any]:
        """将已有项目的当前经营数据导出为标准 4 表或全套 9 表二维数组，供在线表格快速微调更新。"""
        detail = self.queries.get_project_detail(project_id)
        p = detail["project"]
        m = detail["metrics"]
        bl = detail.get("current_baseline") or {}
        code = p.get("project_code") or ""
        today_str = date.today().isoformat()
        export_as_of = p.get("data_as_of") or today_str

        summary_rows: List[List[Any]] = [
            ["项目编号", "项目名称", "甲方单位", "业务类型", "所属分支机构", "项目经理", "合同金额(元)", "目标毛利率(%)", "目标成本(元)", "计划工期(天)", "实际已耗工期(天)", "剩余完工成本(ETC)", "累计确认收入", "累计现金支出", "统计日期"],
            [
                code,
                p.get("name", ""),
                p.get("customer_name", ""),
                p.get("business_type", ""),
                p.get("branch", ""),
                p.get("project_manager", ""),
                m.get("contract_amount", 0),
                m.get("target_margin_rate", 20),
                m.get("target_cost", 0),
                bl.get("planned_duration_days", 0),
                bl.get("actual_elapsed_days", 0),
                bl.get("etc_cost") if bl.get("etc_cost") is not None else "",
                m.get("recognized_revenue", 0),
                m.get("cash_outflow_amount", 0),
                export_as_of,
            ],
        ]

        budget_rows: List[List[Any]] = [["项目编号", "成本科目", "目标预算", "实际成本"]]
        for item in (m.get("cost_structure_variance") or []):
            if float(item.get("budget") or 0) > 0 or float(item.get("actual") or 0) > 0:
                budget_rows.append([code, item.get("category", ""), item.get("budget", 0), item.get("actual", 0)])
        if len(budget_rows) == 1:
            budget_rows.append([code, "自有员工成本", 0, 0])

        ms_rows: List[List[Any]] = [["项目编号", "里程碑名称", "计划完成日期", "实际完成日期", "完成状态", "是否关键里程碑"]]
        for ms in (bl.get("milestones") or []):
            ms_rows.append([
                code,
                ms.get("name", ""),
                ms.get("planned_end", ""),
                ms.get("actual_end", ""),
                ms.get("status", "进行中"),
                "是" if ms.get("is_key", True) else "否",
            ])
        if len(ms_rows) == 1:
            ms_rows.append([code, "", "", "", "进行中", "是"])

        rec_items = (m.get("receivable") or {}).get("items") or []
        receipt_dates_by_node: Dict[str, str] = {}
        for lg in (detail.get("ledgers") or []):
            if (
                not lg.get("is_voided")
                and lg.get("entry_type") == "回款到账"
                and lg.get("date_is_actual")
                and lg.get("occurred_date")
            ):
                pm = str(lg.get("payment_milestone") or "").strip()
                od = str(lg.get("occurred_date") or "").strip()
                if pm and od > receipt_dates_by_node.get(pm, ""):
                    receipt_dates_by_node[pm] = od
        pay_rows: List[List[Any]] = [["项目编号", "回款节点", "计划回款日期", "计划回款金额", "实际回款金额", "实际回款日期"]]
        for it in rec_items:
            node_name = str(it.get("name", "") or "")
            actual_rec_date = (
                receipt_dates_by_node.get(node_name)
                or receipt_dates_by_node.get(str(it.get("id") or ""))
                or receipt_dates_by_node.get(str(it.get("key") or ""))
                or ""
            )
            pay_rows.append([
                code,
                node_name,
                it.get("planned_date", ""),
                it.get("planned_amount", 0),
                it.get("received_covered", 0),
                actual_rec_date,
            ])
        if len(pay_rows) == 1:
            pay_rows.append([code, "", "", "", "", ""])

        sheets: Dict[str, List[List[Any]]] = {
            "项目经营总表": summary_rows,
            "成本预算与实际": budget_rows,
            "关键里程碑计划": ms_rows,
            "回款计划与实收": pay_rows,
        }

        if scope == "full":
            contract_rows: List[List[Any]] = [
                ["项目编号", "合同编号", "合同类型", "合同名称", "对方单位", "合同金额(元)", "签署日期", "生效日期", "合同状态", "付款条件"]
            ]
            for c in (detail.get("contracts") or []):
                contract_rows.append([
                    code,
                    c.get("contract_no", ""),
                    c.get("contract_type", "主合同"),
                    c.get("title", ""),
                    c.get("counterparty", ""),
                    c.get("amount", 0),
                    c.get("signed_date", ""),
                    c.get("effective_date", ""),
                    c.get("status", "已生效"),
                    c.get("payment_terms_summary", ""),
                ])

            labor_rows: List[List[Any]] = [
                ["项目编号", "人员姓名", "岗位", "人员类别", "分摊年月", "投入工时", "分摊比例%", "分摊金额", "双签状态", "报送日期"]
            ]
            for la in (detail.get("labor_allocations") or []):
                dual_str = "是" if la.get("dual_signed") else "否"
                labor_rows.append([
                    code,
                    la.get("employee_name", ""),
                    la.get("role_name", ""),
                    la.get("staff_type", ""),
                    la.get("allocation_month", ""),
                    la.get("hours", 0),
                    la.get("allocation_ratio_pct", 0),
                    la.get("allocated_amount", 0),
                    dual_str,
                    la.get("submission_date", ""),
                ])

            invoice_rows: List[List[Any]] = [
                ["项目编号", "发票号", "对应回款节点", "开票日期", "开票金额(元)", "客户接收人", "客户流转状态", "跟进人", "备注"]
            ]
            for inv in (detail.get("invoices") or []):
                invoice_rows.append([
                    code,
                    inv.get("invoice_no", ""),
                    inv.get("payment_milestone", ""),
                    inv.get("invoice_date", ""),
                    inv.get("amount", 0),
                    inv.get("customer_recipient", ""),
                    inv.get("customer_flow_status", ""),
                    inv.get("follow_up_owner", ""),
                    inv.get("note", ""),
                ])

            sett_rows: List[List[Any]] = [
                ["项目编号", "结算阶段", "结算期间", "申报结算金额", "审核确认金额", "审减金额", "结算日期", "备注"]
            ]
            for ps in (detail.get("process_settlements") or []):
                sett_rows.append([
                    code,
                    ps.get("stage_name", ""),
                    ps.get("settlement_period", ""),
                    ps.get("submitted_amount", 0),
                    ps.get("approved_amount", 0),
                    ps.get("deducted_amount", 0),
                    ps.get("settlement_date", ""),
                    ps.get("remark", ""),
                ])

            contract_id_to_no = {c.get("id"): c.get("contract_no", "") for c in (detail.get("contracts") or [])}
            ledger_rows: List[List[Any]] = [
                ["项目编号", "台账类型", "成本科目", "金额(元)", "发生日期", "业务归属期", "入账状态", "核销状态", "对应回款节点", "口径", "往来方", "凭证号", "合同编号", "摘要"]
            ]
            for lg in (detail.get("ledgers") or []):
                if lg.get("is_voided"):
                    continue
                ledger_rows.append([
                    code,
                    lg.get("entry_type", ""),
                    lg.get("category", ""),
                    lg.get("amount", 0),
                    lg.get("occurred_date", ""),
                    lg.get("service_period", ""),
                    lg.get("accounting_status", ""),
                    lg.get("reconciliation_status", ""),
                    lg.get("payment_milestone", ""),
                    lg.get("amount_scope", "transaction"),
                    lg.get("counterparty", ""),
                    lg.get("voucher_no", ""),
                    contract_id_to_no.get(lg.get("contract_id"), ""),
                    lg.get("description", ""),
                ])

            sheets.update({
                "合同与补充协议": contract_rows,
                "人工成本分摊": labor_rows,
                "发票流转台账": invoice_rows,
                "过程结算台账": sett_rows,
                "收支明细流水": ledger_rows,
            })

        return {
            "project_id": p["id"],
            "project_code": code,
            "project_name": p.get("name", ""),
            "filename": f"{code or '项目'}_{p.get('name', '在线更新')}_{today_str}.xlsx",
            "sheets": sheets,
        }

    def parse_grid(
        self,
        sheets: Dict[str, List[List[Any]]],
        *,
        filename: str = "",
        operator: str = "项目经理",
    ) -> Dict[str, Any]:
        """将在线表格编辑/粘贴的二维数组序列化为标准 .xlsx 并复用 parse_workbook 全链路。"""
        cleaned = self._clean_grid_sheets(sheets)
        non_empty_sheets = {
            k: v for k, v in cleaned.items()
            if len(v) >= 2 and any(any(str(c).strip() != "" for c in row) for row in v[1:])
        }
        if non_empty_sheets:
            cleaned = non_empty_sheets
        safe_fname = (filename or "").strip() or f"在线表格录入_{datetime.now().strftime('%Y%m%d_%H%M%S')}.xlsx"
        if not safe_fname.lower().endswith(".xlsx"):
            safe_fname += ".xlsx"
        xlsx_bytes = write_xlsx_bytes(cleaned)
        parsed = self.parse_workbook(filename=safe_fname, content_bytes=xlsx_bytes, operator=operator)
        token = parsed.get("draft_token")
        if token and token in self._drafts:
            self._drafts[token]["from_online_grid"] = True
        return parsed

    def build_sample_template_bytes(self, scope: str = "full") -> bytes:
        """生成符合《销售项目管理办法》附件口径的标准经营台账样例 .xlsx。"""
        return write_xlsx_bytes(self.get_template_grid(include_sample=True, scope=scope))

    def parse_workbook(
        self,
        filename: str,
        content_bytes: bytes,
        *,
        operator: str = "项目经理",
    ) -> Dict[str, Any]:
        """Step 1：解析上传的 .xlsx，识别多 Sheet、表头映射、单位/口径与已有项目，并留存原件。"""
        suffix = Path(filename).suffix.lower()
        if suffix == ".xlsx":
            raw_sheets = read_xlsx_bytes(content_bytes)
        elif suffix == ".csv":
            try:
                content = content_bytes.decode("utf-8-sig")
            except UnicodeDecodeError:
                content = content_bytes.decode("gb18030")
            try:
                dialect = csv.Sniffer().sniff(content[:8192], delimiters=",;\t")
            except csv.Error:
                dialect = csv.excel
            raw_sheets = {Path(filename).stem: list(csv.reader(io.StringIO(content, newline=""), dialect=dialect))}
        else:
            raise ValueError("请选择 .xlsx 或 .csv 文件。")
        if not raw_sheets:
            raise ValueError("Excel 文件中未读取到任何工作表内容。")
        tables = [extract_sheet(name, rows) for name, rows in raw_sheets.items()]
        fingerprint = "|".join(f"{table['sheet_name']}:{','.join(table['headers'])}" for table in tables)
        profile_key = "header_hash:" + hashlib.sha256(
            f"{RULE_ENGINE_VERSION}:{fingerprint}".encode("utf-8"),
        ).hexdigest()[:16]
        units = {table["amount_unit"] for table in tables if table["amount_unit"]}
        unit = next(iter(units)) if len(units) == 1 else "元"
        dates = {table["sheet_meta"].get("data_as_of", "") for table in tables if table["role"] != "ignore"}
        for table in tables:
            if table["role"] == "project_summary" and (date_header := table["mapping"].get("data_as_of")):
                dates.update(_stat_date(row.get(date_header)) for _, row in table["records"])
            if table["role"] == "labor_allocation" and not table["sheet_meta"].get("data_as_of"):
                for key in ("allocation_month", "fill_date", "submission_date"):
                    if header := table["mapping"].get(key):
                        dates.update(_stat_date(row.get(header)) for _, row in table["records"])
        cutoff = max(dates, default="") or date.today().isoformat()
        flow_table = next((table for table in tables if table["role"] == "ledger"), None)
        scope = detect_scope(flow_table["headers"], flow_table["sheet_name"]) if flow_table else "cumulative"

        matched, warnings, drift_warnings = [], [], []
        progress_previews, business_previews, lifecycle_previews = [], [], []
        with self.db.read_session() as conn:
            saved = ImportRepo.get_mapping_profile(conn, profile_key)
            if saved:
                for table in tables:
                    profile = saved.sheet_mappings.get(table["sheet_name"], {})
                    if profile:
                        table["role"] = profile["role"]
                        table["mapping"] = {key: value for key, value in profile["mapping"].items() if value in table["headers"]}
                        if not table["amount_unit"]:
                            table["amount_unit"] = profile.get("amount_unit") or ""
                if not units:
                    unit = saved.amount_unit
            projects = collect_projects(tables, filename, cutoff, unit, scope)
            for data in projects:
                existing = ProjectRepo.find_by_code_or_name(conn, data.code, data.name)
                if not existing and not data.name:
                    warnings.append(f"项目「{data.code}」缺少名称，将暂用编号，请核对。")
                snapshots = SnapshotRepo.list_by_project(conn, existing.id) if existing else []
                snapshot_dates = sorted({snap.snapshot_date for snap in snapshots}, reverse=True)
                matched.append({
                    "project_id": existing.id if existing else None,
                    "project_code": existing.project_code if existing else data.code,
                    "name": existing.name if existing else data.name or data.code,
                    "action": "update_existing" if existing else "create_new",
                    "prev_data_as_of": existing.data_as_of if existing else "",
                    "existing_snapshot_dates": snapshot_dates,
                })
                if cutoff in snapshot_dates:
                    warnings.append(f"项目「{existing.name}」已有 {cutoff} 的体检快照，本次将新增同日快照。")
                current = BaselineRepo.get_current(conn, existing.id) if existing else None
                candidate = proposed_baseline(data, current, existing.id if existing else 0, {})
                profile = _project_profile(data, existing)
                if raw := data.summary.get("business_type"):
                    canonical, _, message = normalize_business_type(raw)
                    if message:
                        warnings.append(f"项目「{data.name}」{message}")
                    business_previews.append({
                        "key": _project_key(data), "project_name": data.name, "raw": raw,
                        "business_type": canonical, "message": message, "unrecognized": canonical != raw and "无法识别" in message,
                    })
                if current:
                    original = BaselineRepo.get_original(conn, existing.id)
                    drift = baseline_drift(replace(existing, **profile), current, original, candidate)
                    if drift:
                        drift_warnings.append(drift)
                _, previews = consolidate_progress_tasks(candidate, data.progress_tasks, date.fromisoformat(cutoff))
                progress_previews.extend({**row, "project_name": data.name} for row in previews)
                if any(node.get("attachment_15") and node.get("amount") is None for node in candidate.payment_plan):
                    warnings.append(f"项目「{data.name}」{MISSING_PAYMENT_AMOUNT}")

        if projects:
            lifecycle_previews, preview_warnings = self._preview_lifecycle(
                projects, filename, cutoff, unit, scope, operator)
            warnings.extend(preview_warnings)

        roles = {table["role"] for table in tables}
        if "milestones" not in roles:
            warnings.append("未识别到「关键里程碑」工作表。")
        if "payment_plan" not in roles:
            warnings.append("未识别到「回款计划」工作表。")

        token = uuid.uuid4().hex[:16]
        file_hash = hashlib.sha256(content_bytes).hexdigest()[:16]
        safe_name = re.sub(r"[^\w.\-]+", "_", filename)
        path = os.path.join(self.upload_dir, f"{token}_{safe_name}")
        with open(path, "wb") as file:
            file.write(content_bytes)
        self._drafts[token] = {
            "filename": filename, "stored_path": path, "file_hash": file_hash,
            "header_fingerprint": profile_key, "raw_sheets": raw_sheets, "tables": tables,
            "data_as_of": cutoff,
        }

        sheets = []
        for table in tables:
            records = table["records"]
            headers = table["headers"]
            sheets.append({
                **{key: value for key, value in table.items() if key != "records"},
                "amount_unit": table["amount_unit"] or unit,
                "period_columns": [key for key in match_headers(headers, "cost_plan") if _period_key(key)],
                "unmapped_headers": [header for header in headers if header not in table["mapping"].values()],
                "row_count": len(records), "sample_rows": [row for _, row in records[:5]],
                "grid_rows": [headers, *[[row.get(header, "") for header in headers]
                                         for _, row in records[:self.MAX_EDITABLE_GRID_ROWS]]] if headers else [],
                "grid_truncated": len(records) > self.MAX_EDITABLE_GRID_ROWS,
            })
        row_conflicts = self._detect_import_conflicts(tables, projects, unit, scope, cutoff)
        return {
            "draft_token": token, "filename": filename, "file_hash": file_hash, "data_as_of": cutoff,
            "amount_unit": unit, "amount_scope": scope, "reused_mapping_profile": bool(saved),
            "sheets": sheets, "matched_projects": matched, "missing_warnings": warnings,
            "row_conflicts": row_conflicts,
            "baseline_drift_warnings": drift_warnings,
            "progress_task_previews": progress_previews,
            "lifecycle_previews": lifecycle_previews,
            "business_type_previews": business_previews,
            "business_type_options": BUSINESS_TYPES,
            "default_margin_by_business_type": DEFAULT_MARGIN_BY_BUSINESS_TYPE,
            "data_source_trust_options": DATA_SOURCE_TRUST_LEVELS,
            "security_notice": "请上传脱敏的业务台账。文件在本地解析，原始数据不会发送给外部模型。",
        }

    @staticmethod
    def _detect_import_conflicts(
        tables: List[Dict[str, Any]],
        projects: List[ProjectImport],
        amount_unit: str,
        amount_scope: str,
        cutoff: str,
    ) -> List[Dict[str, Any]]:
        """P1.4：解析前结构化冲突检测（重复行、同名异人、单位/日期异常、累计/本期口径冲突、跨表对账与引用差异）。"""
        conflicts: List[Dict[str, Any]] = []
        cutoff_date = _parse_date(cutoff) or date.today()
        contract_nos_in_book: set[str] = set()
        payment_nodes_in_book: set[str] = set()
        for p in projects:
            for c in p.contracts:
                if c.get("contract_no"):
                    contract_nos_in_book.add(str(c["contract_no"]).strip())
            for pn in (p.payments or {}).values():
                if pn.get("name"):
                    payment_nodes_in_book.add(str(pn["name"]).strip())

        for table in tables:
            role = table.get("role", "ignore")
            if role == "ignore":
                continue
            sheet_name = table.get("sheet_name", "")
            mapping = table.get("mapping") or {}
            headers = table.get("headers") or []
            records = table.get("records") or []

            # 1) 同表完全重复行检测
            seen_rows: Dict[tuple, int] = {}
            for row_idx, row in records:
                key = tuple(str(row.get(h, "")).strip() for h in headers)
                if not any(key):
                    continue
                if key in seen_rows:
                    conflicts.append({
                        "sheet_name": sheet_name,
                        "row_index": row_idx,
                        "field": "整行",
                        "severity": "warning",
                        "category": "duplicate_row",
                        "message": f"工作表「{sheet_name}」第 {row_idx} 行与第 {seen_rows[key]} 行完全重复，可能导致重复计入。",
                        "suggested_fix": "请核对是否为重复录入，必要时在线删除重复行。",
                    })
                else:
                    seen_rows[key] = row_idx

            # 2) 累计/本期口径冲突检测
            header_blob = " ".join(headers) + " " + sheet_name
            if role in ("ledger", "budget_cost"):
                if amount_scope == "period" and "累计" in header_blob and "本期" not in header_blob:
                    conflicts.append({
                        "sheet_name": sheet_name,
                        "row_index": None,
                        "field": "amount_scope",
                        "severity": "warning",
                        "category": "scope_conflict",
                        "message": f"工作表「{sheet_name}」表头含“累计”字样，但当前选择了“本期发生额”口径。",
                        "suggested_fix": "请确认统计口径应为“累计发生额”还是“本期发生额”。",
                    })
                elif amount_scope == "cumulative" and role == "ledger" and any(k in header_blob for k in ("逐笔", "明细流水", "本期")):
                    conflicts.append({
                        "sheet_name": sheet_name,
                        "row_index": None,
                        "field": "amount_scope",
                        "severity": "warning",
                        "category": "scope_conflict",
                        "message": f"工作表「{sheet_name}」疑似逐笔/本期流水，但当前口径为“累计发生额”。",
                        "suggested_fix": "若为逐笔流水请切换口径为“原始逐笔流水”以启用凭证级防重。",
                    })

            # 3) 同名人员不同用工类别/岗位冲突检测
            if role == "labor_allocation":
                emp_col = mapping.get("employee_name")
                staff_col = mapping.get("staff_type")
                role_col = mapping.get("role_name")
                if emp_col:
                    seen_person_attrs: Dict[str, Tuple[str, str, int]] = {}
                    for row_idx, row in records:
                        emp = str(row.get(emp_col, "")).strip()
                        if not emp:
                            continue
                        st = str(row.get(staff_col, "")).strip() if staff_col else ""
                        rl = str(row.get(role_col, "")).strip() if role_col else ""
                        prev = seen_person_attrs.get(emp)
                        if prev is None:
                            seen_person_attrs[emp] = (st, rl, row_idx)
                        elif (st and prev[0] and st != prev[0]) or (rl and prev[1] and rl != prev[1]):
                            conflicts.append({
                                "sheet_name": sheet_name,
                                "row_index": row_idx,
                                "field": emp_col,
                                "severity": "warning",
                                "category": "homonym_person",
                                "message": f"人员「{emp}」在第 {prev[2]} 行（{prev[0] or '未标用工类型'}/{prev[1] or '未标岗位'}）与第 {row_idx} 行（{st or '未标用工类型'}/{rl or '未标岗位'}）属性不同，系统不会自动合并同名人员。",
                                "suggested_fix": "若为同名异人请补充工号/部门区分；若为同一人请统一用工类型与岗位或在实体治理页手工确认。",
                            })

            # 4) 金额单位与日期异常检测
            if role == "project_summary":
                amt_col = mapping.get("contract_amount")
                eff_unit = table.get("amount_unit") or amount_unit
                if amt_col:
                    for row_idx, row in records:
                        raw_val = row.get(amt_col)
                        try:
                            num = float(str(raw_val).replace(",", "").strip()) if raw_val not in (None, "") else 0.0
                        except ValueError:
                            continue
                        if eff_unit == "元" and 0 < num < 1000:
                            conflicts.append({
                                "sheet_name": sheet_name,
                                "row_index": row_idx,
                                "field": amt_col,
                                "severity": "warning",
                                "category": "unit_or_date_anomaly",
                                "message": f"工作表「{sheet_name}」第 {row_idx} 行合同额为 {num}，但当前单位为“元”，疑似“万元”口径。",
                                "suggested_fix": "请确认该表金额单位是否为“万元”并调整单位选项。",
                            })
                        elif eff_unit == "万元" and num >= 100000:
                            conflicts.append({
                                "sheet_name": sheet_name,
                                "row_index": row_idx,
                                "field": amt_col,
                                "severity": "warning",
                                "category": "unit_or_date_anomaly",
                                "message": f"工作表「{sheet_name}」第 {row_idx} 行合同额为 {num}，当前单位为“万元”，换算后将超过 10 亿元，疑似原表单位为“元”。",
                                "suggested_fix": "请将金额单位调整为“元”。",
                            })

            date_fields = [k for k in ("occurred_date", "planned_date", "received_date", "planned_end", "actual_end", "invoice_date", "settlement_date") if mapping.get(k)]
            for df in date_fields:
                col = mapping[df]
                for row_idx, row in records:
                    raw_val = row.get(col)
                    raw_d = "" if raw_val is None else str(raw_val).strip()
                    if not raw_d or raw_d in ("-", "—", "/", "无", "待定"):
                        continue
                    parsed_d = _parse_date(raw_d)
                    if parsed_d is None:
                        conflicts.append({
                            "sheet_name": sheet_name,
                            "row_index": row_idx,
                            "field": col,
                            "severity": "error",
                            "category": "unit_or_date_anomaly",
                            "message": f"工作表「{sheet_name}」第 {row_idx} 行日期字段「{col}」值“{raw_d}”无法解析。",
                            "suggested_fix": "请修改为 YYYY-MM-DD 标准日期格式。",
                        })
                    elif parsed_d.year < 2000 or (df in ("occurred_date", "actual_end", "received_date") and (parsed_d - cutoff_date).days > 30):
                        conflicts.append({
                            "sheet_name": sheet_name,
                            "row_index": row_idx,
                            "field": col,
                            "severity": "warning",
                            "category": "unit_or_date_anomaly",
                            "message": f"工作表「{sheet_name}」第 {row_idx} 行日期「{raw_d}」早于 2000 年或显著晚于统计截止日 {cutoff}。",
                            "suggested_fix": "请核对日期是否录入错误。",
                        })

            # 5) 跨表引用差异检测（合同号 / 回款节点）
            if role in ("ledger", "payment_plan") and contract_nos_in_book and mapping.get("contract_no"):
                c_col = mapping["contract_no"]
                for row_idx, row in records:
                    cno = str(row.get(c_col, "")).strip()
                    if cno and cno not in contract_nos_in_book:
                        conflicts.append({
                            "sheet_name": sheet_name,
                            "row_index": row_idx,
                            "field": c_col,
                            "severity": "warning",
                            "category": "cross_sheet_mismatch",
                            "message": f"工作表「{sheet_name}」第 {row_idx} 行引用的合同编号「{cno}」未出现在合同明细表中。",
                            "suggested_fix": "请核对合同编号拼写或在合同表中补齐对应合同。",
                        })
            if role == "invoice_tracking" and payment_nodes_in_book and mapping.get("payment_milestone"):
                pm_col = mapping["payment_milestone"]
                for row_idx, row in records:
                    pm_name = str(row.get(pm_col, "")).strip()
                    if pm_name and pm_name not in payment_nodes_in_book:
                        conflicts.append({
                            "sheet_name": sheet_name,
                            "row_index": row_idx,
                            "field": pm_col,
                            "severity": "warning",
                            "category": "cross_sheet_mismatch",
                            "message": f"发票台账第 {row_idx} 行引用的回款节点「{pm_name}」在回款计划表中未匹配到同名节点。",
                            "suggested_fix": "请统一回款节点名称以便回款与发票准确关联。",
                        })

        # 6) 项目级跨表对账差异检测
        for p in projects:
            contract_amt = float(p.summary.get("contract_amount") or 0.0)
            active_rev_contracts = [
                c for c in (p.contracts or [])
                if c.get("contract_type") in ("主合同", "补充协议") and c.get("status") != "已终止"
            ]
            if active_rev_contracts:
                contracts_amt = round(sum(float(c.get("amount") or 0.0) for c in active_rev_contracts), 2)
                if contract_amt > 0 and contracts_amt > 0 and abs(contract_amt - contracts_amt) > 1.0:
                    conflicts.append({
                        "sheet_name": "合同与补充协议",
                        "row_index": None,
                        "field": "contract_amount",
                        "severity": "warning",
                        "category": "reconciliation_diff",
                        "message": (
                            f"项目「{p.name or p.code}」总表合同金额（{contract_amt:,.2f}）"
                            f"与合同台账生效主合同+补充协议合计（{contracts_amt:,.2f}）不一致，确认导入后将以合同台账合计自动同步。"
                        ),
                        "suggested_fix": "请核对总表与合同及补充协议金额是否一致。",
                    })
            total_received = sum(float(pn.get("actual_received") or 0.0) for pn in (p.payments or {}).values())
            if contract_amt > 0 and total_received > contract_amt * 1.05:
                conflicts.append({
                    "sheet_name": "回款计划与实收",
                    "row_index": None,
                    "field": "received_amount",
                    "severity": "warning",
                    "category": "reconciliation_diff",
                    "message": f"项目「{p.name or p.code}」回款计划实收合计（{total_received:,.2f}）超过合同金额（{contract_amt:,.2f}）5% 以上。",
                    "suggested_fix": "请核对是否存在未登记补充协议或重复填报实收金额。",
                })
            summary_cost = float(p.summary.get("actual_cost") or 0.0)
            detail_cost = sum(
                float(lg.get("amount") or 0.0)
                for lg in (p.ledgers or [])
                if lg.get("entry_type") == "实际成本" and lg.get("role") == "budget_cost"
            )
            if summary_cost > 0 and detail_cost > 0 and abs(detail_cost - summary_cost) / max(summary_cost, 1.0) > 0.05:
                conflicts.append({
                    "sheet_name": "成本预算与实际",
                    "row_index": None,
                    "field": "actual_cost",
                    "severity": "warning",
                    "category": "reconciliation_diff",
                    "message": f"项目「{p.name or p.code}」总表实际成本（{summary_cost:,.2f}）与分科目实际成本合计（{detail_cost:,.2f}）存在超过 5% 差异。",
                    "suggested_fix": "请核对总表与明细表口径是否一致。",
                })
        return conflicts

    def _preview_lifecycle(self, projects, filename, cutoff, unit, scope, operator, *,
                           trust="填报数据", approved=False, basis="", dual_signed=False,
                           task_assignments=None, business_type_overrides=None):
        ref_date = date.fromisoformat(cutoff)
        previews, warnings = [], []
        with self.db.transaction() as conn:
            conn.execute("SAVEPOINT lifecycle_preview")
            try:
                batch = ImportRepo.create_batch(conn, ImportBatch(
                    id=None, filename=filename, stored_path="", file_hash="", data_as_of=cutoff,
                    amount_unit=unit, amount_scope=scope, operator=operator, data_source_trust=trust,
                ))
                for data in projects:
                    existing = ProjectRepo.find_by_code_or_name(conn, data.code, data.name)
                    prior = self.queries.get_project_lifecycle(existing.id, ref_date, connection=conn)["lifecycle"] if existing else {}
                    project, _, messages = self._store_project(
                        conn, data, batch, approved, basis, dual_signed, task_assignments or {},
                        (business_type_overrides or {}).get(_project_key(data)),
                    )
                    warnings.extend(messages)
                    lifecycle = self.queries.get_project_lifecycle(project.id, ref_date, connection=conn)["lifecycle"]
                    before = {check["key"] for stage in prior.get("stages", []) for check in stage["checks"]
                              if check["color"] == "green"}
                    previews.append({
                        "project_name": project.name,
                        "completed_steps": [
                            {"order": stage["order"], "name": stage["name"], "checks": improved}
                            for stage in lifecycle["stages"]
                            if (improved := [check["title"] for check in stage["checks"]
                                             if check["color"] == "green" and check["key"] not in before])
                        ],
                        "prerequisite_missing_count": lifecycle["prerequisite_missing_count"],
                        "remaining_gaps": lifecycle["evidence_gaps"],
                    })
            finally:
                conn.execute("ROLLBACK TO lifecycle_preview")
                conn.execute("RELEASE lifecycle_preview")
        return previews, warnings

    def recalculate_preview(self, draft_token: str, *, data_as_of: str, amount_unit: str, amount_scope: str,
                            sheet_configs=None, edited_sheets=None, operator="项目经理", note="",
                            data_source_trust="填报数据", baseline_change_approved=False, baseline_change_basis="",
                            labor_dual_signed=False, task_assignments=None, business_type_overrides=None):
        draft = self._drafts.get(draft_token)
        if not draft:
            raise KeyError("导入草稿已失效，请重新上传或粘贴。")
        cutoff = date.fromisoformat(data_as_of).isoformat()
        basis = baseline_change_basis.strip()
        if baseline_change_approved and not basis:
            raise ValueError("请填写附件 10 变更审批依据。")
        tables, *_ = self._confirmed_tables(draft, sheet_configs, edited_sheets, archive=False)
        projects = collect_projects(tables, draft["filename"], cutoff, amount_unit, amount_scope,
                                    replaced_cutoff=draft["data_as_of"])
        previews, warnings = self._preview_lifecycle(
            projects, draft["filename"], cutoff, amount_unit, amount_scope, operator,
            trust=data_source_trust, approved=baseline_change_approved, basis=basis, dual_signed=labor_dual_signed,
            task_assignments=task_assignments, business_type_overrides=business_type_overrides,
        )
        row_conflicts = self._detect_import_conflicts(tables, projects, amount_unit, amount_scope, cutoff)
        return {
            "lifecycle_previews": previews,
            "warnings": list(dict.fromkeys(warnings)),
            "row_conflicts": row_conflicts,
            "attachment_hints": {table["sheet_name"]: _attachment_hint(table["role"], table["sheet_name"], table["mapping"])
                                 for table in tables},
        }

    def confirm_import(
        self,
        draft_token: str,
        *,
        data_as_of: str,
        amount_unit: str = "元",
        amount_scope: str = "cumulative",
        sheet_configs: Optional[List[Dict[str, Any]]] = None,
        edited_sheets: Optional[Dict[str, List[List[Any]]]] = None,
        operator: str = "项目经理",
        note: str = "",
        data_source_trust: str = "填报数据",
        baseline_change_approved: bool = False,
        baseline_change_basis: str = "",
        labor_dual_signed: bool = False,
        task_assignments: Optional[dict[str, str]] = None,
        business_type_overrides: Optional[dict[str, str]] = None,
    ) -> Dict[str, Any]:
        ref_date = _parse_date(data_as_of)
        if ref_date is None:
            raise ValueError(f"统计截止日期格式无效：{data_as_of}（需为 YYYY-MM-DD）")
        if amount_unit not in ("元", "万元") or amount_scope not in ("cumulative", "period", "transaction"):
            raise ValueError("金额单位或统计口径无效。")
        if data_source_trust not in DATA_SOURCE_TRUST_LEVELS:
            raise ValueError("数据可信等级无效。")
        if any(value not in BUSINESS_TYPES for value in (business_type_overrides or {}).values()):
            raise ValueError("请选择制度规定的标准业务类型。")
        basis = baseline_change_basis.strip()
        if baseline_change_approved and not basis:
            raise ValueError("请填写附件 10 变更审批依据。")

        draft = self._drafts.pop(draft_token, None)
        if not draft:
            raise KeyError("导入草稿已失效或不存在，请重新上传 Excel 文件。")
        cutoff = ref_date.isoformat()
        try:
            tables, raw_sheets, archive_path, file_hash = self._confirmed_tables(draft, sheet_configs, edited_sheets)
            projects = collect_projects(
                tables, draft["filename"], cutoff, amount_unit, amount_scope,
                replaced_cutoff=draft["data_as_of"],
            )
            if not projects:
                raise ValueError("未能从 Excel 解析有效项目数据，请检查角色与字段映射。")

            # P0.1：阻止核算的错误禁止静默确认
            row_conflicts = self._detect_import_conflicts(tables, projects, amount_unit, amount_scope, cutoff)
            blocking_errors = [c for c in row_conflicts if c.get("severity") == "error"]
            if blocking_errors:
                err_summary = "；".join(str(c.get("message") or "") for c in blocking_errors[:3])
                raise ValueError(f"导入预检存在 {len(blocking_errors)} 项阻止核算的错误，禁止静默确认，请先修正：{err_summary}")

            from_online_grid = bool(draft.get("from_online_grid"))
            edited_roles = {
                table["role"] for table in tables
                if table.get("role") != "ignore"
                and (from_online_grid or (edited_sheets and table["sheet_name"] in edited_sheets))
            }
            configs = {table["sheet_name"]: {key: table[key] for key in ("role", "mapping", "amount_unit")}
                       for table in tables}
            warnings, results = [], []
            created_count = 0
            affected_pids: list[int] = []
            with self.db.transaction() as conn:
                batch = ImportRepo.create_batch(conn, ImportBatch(
                    id=None, filename=(f"{Path(draft['filename']).stem}_edited.xlsx" if edited_sheets else draft["filename"]),
                    stored_path=archive_path, file_hash=file_hash,
                    data_as_of=cutoff, amount_unit=amount_unit, amount_scope=amount_scope,
                    data_source_trust=data_source_trust, sheet_names=list(raw_sheets), mapping_used=configs,
                    operator=operator,
                ))
                for data in projects:
                    project, created, messages = self._store_project(
                        conn, data, batch, baseline_change_approved, basis, labor_dual_signed,
                        task_assignments or {}, (business_type_overrides or {}).get(_project_key(data)),
                        edited_roles=edited_roles,
                    )
                    created_count += created
                    affected_pids.append(int(project.id))
                    warnings.extend(messages)
                    # 幂等快照：若同日已有指标/诊断/缺口/基线/状态完全一致的快照，则复用而不重复生成
                    detail_now = self.queries.get_project_detail(project.id, as_of=ref_date, connection=conn)
                    latest_snaps = SnapshotRepo.list_by_project(conn, project.id, limit=1, as_of=cutoff)
                    latest_same_day = next((s for s in latest_snaps if s.snapshot_date == cutoff), None)
                    cur_bl_ver = int((detail_now.get("current_baseline") or {}).get("version") or 1)
                    def _findings_sig(items: list[dict]) -> list[tuple]:
                        return sorted(
                            (
                                str(f.get("finding_key") or ""),
                                str(f.get("alert_level") or ""),
                                str(f.get("title") or ""),
                                str(f.get("fact") or ""),
                                round(float(f.get("impact_amount") or 0.0), 2),
                                round(float(f.get("impact_metric_value") or 0.0), 2),
                            )
                            for f in (items or [])
                        )

                    if (
                        latest_same_day is not None
                        and latest_same_day.metrics == detail_now["metrics"]
                        and _findings_sig(latest_same_day.findings) == _findings_sig(detail_now["findings"])
                        and latest_same_day.data_gaps == detail_now["data_gaps"]
                        and int(latest_same_day.current_baseline_version or 1) == cur_bl_ver
                        and (latest_same_day.project_status or "") == (detail_now["project"].get("status") or "")
                    ):
                        snap = latest_same_day.to_dict()
                        snapshot_reused = True
                    else:
                        snap = self.queries.create_project_snapshot(
                            project.id, snapshot_date=cutoff, import_batch_id=batch.id, amount_scope=amount_scope,
                            note=note or f"Excel 导入：{batch.filename}", operator=operator, connection=conn,
                        )
                        snapshot_reused = False
                    earlier = next((item for item in SnapshotRepo.list_by_project(conn, project.id, limit=-1)
                                    if (item.snapshot_date, item.id) < (snap["snapshot_date"], snap["id"])), None)
                    results.append({
                        "project_id": project.id, "project_code": project.project_code, "project_name": project.name,
                        "snapshot_id": snap["id"], "snapshot_date": snap["snapshot_date"],
                        "snapshot_reused": snapshot_reused,
                        "overall_alert_level": snap["metrics"]["overall_alert_level"],
                        "findings_count": len(snap["findings"]), "data_gaps_count": len(snap["data_gaps"]),
                        "lifecycle": detail_now["process_lifecycle"],
                        "comparison": compare_snapshots(earlier.to_dict(), snap) if earlier else None,
                    })
                ImportRepo.upsert_mapping_profile(conn, draft["header_fingerprint"], None, configs, amount_unit, amount_scope)
                updated_count = len(results) - created_count
                conn.execute("UPDATE import_batches SET project_ids_json = ?, summary_json = ? WHERE id = ?", (
                    json.dumps([item["project_id"] for item in results]),
                    json.dumps({"created": created_count, "updated": updated_count, "note": note,
                                "warnings": warnings}, ensure_ascii=False),
                    batch.id,
                ))
                if self.governance is not None:
                    self.governance.record_in_tx(conn, project_ids=affected_pids, reason=f"import_batch:{batch.id}")
                else:
                    self.db.bump_data_revision(reason=f"import_batch:{batch.id}", project_ids=affected_pids, conn=conn)
        except Exception:
            self._drafts[draft_token] = draft
            raise

        gov_res: Dict[str, Any] = {}
        if self.governance is not None:
            gov_res = self.governance.after_commit(
                project_ids=affected_pids,
                reason=f"import_batch:{batch.id}",
                operator=operator,
                reconcile_cases=True,
                sync_graph=True,
            )

        return {
            "import_batch_id": batch.id, "filename": batch.filename, "data_as_of": cutoff,
            "created_count": created_count, "updated_count": updated_count,
            "data_source_trust": data_source_trust, "warnings": warnings, "projects": results,
            "risk_reconciliation": gov_res.get("risk_reconciliation"),
            "graph_sync": gov_res.get("graph_sync"),
        }

    def _confirmed_tables(self, draft: dict, sheet_configs: Optional[list], edited_sheets: Optional[dict],
                          *, archive: bool = True) -> tuple:
        raw_sheets = dict(draft["raw_sheets"])
        archive_path, file_hash = draft["stored_path"], draft["file_hash"]
        tables = {table["sheet_name"]: dict(table) for table in draft["tables"]}
        if edited_sheets:
            for name, rows in self._clean_grid_sheets(edited_sheets).items():
                table = tables[name]
                if not table["header_row"] or len(table["records"]) > self.MAX_EDITABLE_GRID_ROWS:
                    raise ValueError(f"工作表「{name}」无法在线修改。")
                prefix = raw_sheets[name][:table["header_row"] - 1]
                raw_sheets[name] = prefix + rows
                tables[name] = extract_sheet(name, raw_sheets[name])
            if archive:
                content = write_xlsx_bytes(raw_sheets)
                file_hash = hashlib.sha256(content).hexdigest()[:16]
                archive_path = f"{os.path.splitext(archive_path)[0]}_edited.xlsx"
                with open(archive_path, "wb") as file:
                    file.write(content)
        for config in sheet_configs or []:
            table = tables[config["sheet_name"]]
            role = config["role"]
            table["role"] = role
            fields = ROLE_SYNONYMS.get(role, {})
            table["mapping"] = {
                key: value for key, value in config["mapping"].items()
                if value in table["headers"] and (key in fields or (role == "cost_plan" and _period_key(key) == key))
            }
            if config.get("amount_unit"):
                table["amount_unit"] = config["amount_unit"]
        return list(tables.values()), raw_sheets, archive_path, file_hash

    def _store_project(self, conn: sqlite3.Connection, data: ProjectImport, batch: ImportBatch,
                       approved: bool, basis: str, labor_dual_signed: bool, task_assignments: dict[str, str],
                       business_override: str | None, edited_roles: Optional[set[str]] = None) -> tuple[Project, bool, list[str]]:
        existing = ProjectRepo.find_by_code_or_name(conn, data.code, data.name)
        profile = _project_profile(data, existing, business_override)
        operator, filename, cutoff = batch.operator, batch.filename, batch.data_as_of
        if not existing or cutoff >= existing.data_as_of:
            profile.update({"data_as_of": cutoff, "last_import_batch_id": batch.id})
        source = {"import_batch_id": batch.id, "filename": filename, "data_as_of": cutoff,
                  "source_ref": data.summary.get("_source_ref", f"{filename}（截止 {cutoff}）")}
        label = f"Excel 导入：{filename}（截止 {cutoff}）"
        current = BaselineRepo.get_current(conn, existing.id) if existing else None
        candidate = proposed_baseline(data, current, existing.id if existing else 0, source)
        payment_warnings = []
        for node in candidate.payment_plan:
            if node.get("payment_condition") or node.get("precondition_milestone"):
                _, message = match_payment_milestone(str(node.get("precondition_milestone") or "").strip(), candidate.milestones)
                if message:
                    payment_warnings.append(f"项目「{data.name or data.code}」回款节点「{node['name']}」：{message}。")
        drift = {}
        if existing:
            if current:
                original = BaselineRepo.get_original(conn, existing.id)
                drift = baseline_drift(replace(existing, **profile), current, original, candidate)
                if drift and not approved:
                    for key in ("start_date", "end_date"):
                        if getattr(existing, key):
                            profile.pop(key, None)
                if drift and approved:
                    validate_not_sealed(existing, "批准变更并刷新基线", SettlementRepo.get(conn, existing.id), cutoff)
            project = ProjectRepo.update(conn, existing.id, profile, operator, label)
        else:
            project = ProjectRepo.create(conn, _project_from_import(data, profile, operator), operator, label)

        if current and drift and not approved:
            candidate = replace(candidate, milestones=merge_milestone_progress(current.milestones, candidate.milestones))
        candidate, previews = consolidate_progress_tasks(candidate, data.progress_tasks, date.fromisoformat(cutoff), task_assignments)

        has_baseline_data = bool(candidate.milestones or candidate.payment_plan or candidate.cost_plan_periods
                                 or candidate.planned_duration_days or candidate.cost_items or candidate.total_target_cost)
        if current is None and has_baseline_data:
            BaselineRepo.create_version(conn, replace(candidate, project_id=project.id, change_reason=label,
                                                     source_meta={**candidate.source_meta, "version_as_of": cutoff}), operator)
        elif drift and approved:
            change = ChangeRiskRepo.create(conn, ChangeAndRiskRecord(
                id=None, project_id=project.id, record_type="变更申请", change_level=drift["change_level"],
                category="基线", title="附件 10 基线变更", description=basis,
                impact_budget_delta=round(candidate.total_target_cost - current.total_target_cost, 2),
                impact_days_delta=candidate.planned_duration_days - current.planned_duration_days,
                alert_level=drift["risk_alert_level"], approval_status="已批准", approver=operator,
                oa_ref=basis, occurred_date=cutoff,
            ), operator)
            BaselineRepo.create_version(conn, replace(
                candidate, linked_change_id=change.id, unapproved_drift={},
                source_meta={**candidate.source_meta, "version_as_of": cutoff},
                change_reason=f"{label}，审批依据 {basis}",
            ), operator)
        elif current:
            BaselineRepo.update_progress(
                conn, current.id, candidate.actual_elapsed_days, candidate.etc_cost,
                candidate.milestones,
                operator=operator, reason=label, source_meta=candidate.source_meta, payment_plan=candidate.payment_plan,
                cost_plan_periods=None if drift else candidate.cost_plan_periods,
                unapproved_drift={**drift, **source} if drift else None,
            )

        for row in data.contracts:
            ContractRepo.upsert(conn, Contract(id=None, project_id=project.id, **row), operator)
        if data.contracts:
            sync_project_contract_amount(conn, project.id, operator, reason="导入合同与补充协议同步项目合同额")
            refreshed = ProjectRepo.get(conn, project.id)
            if refreshed:
                project = refreshed
        contracts = {record.contract_no: record.id for record in ContractRepo.list_by_project(conn, project.id)}
        # P1.4 幂等防重：按 (allocation_month, source_attachment) 整组比对最新批次，避免只改单人导致同月其余人员被最新批次截断丢弃
        def _labor_sig(la: Any) -> tuple:
            return (
                la.allocation_month,
                la.source_attachment,
                la.employee_name,
                la.role_name,
                la.staff_type,
                round(float(la.hours or 0.0), 2),
                round(float(la.allocated_amount or 0.0), 2),
                bool(la.dual_signed),
                str(la.submission_date or ""),
            )

        existing_labor_by_group: Dict[tuple, List[Any]] = {}
        for la in LaborRepo.list_by_project(conn, project.id):
            existing_labor_by_group.setdefault((la.allocation_month, la.source_attachment), []).append(la)
        latest_sig_counts_by_group: Dict[tuple, Dict[tuple, int]] = {}
        for grp, grp_rows in existing_labor_by_group.items():
            latest_bid = max((r.import_batch_id or 0) for r in grp_rows)
            counts: Dict[tuple, int] = {}
            for r in grp_rows:
                if (r.import_batch_id or 0) == latest_bid:
                    s = _labor_sig(r)
                    counts[s] = counts.get(s, 0) + 1
            latest_sig_counts_by_group[grp] = counts

        incoming_by_group: Dict[tuple, List[Any]] = {}
        for lr in data.labor_rows:
            incoming_by_group.setdefault((lr.allocation_month, lr.source_attachment), []).append(lr)
        fresh_labor_rows = []
        for grp, grp_rows in incoming_by_group.items():
            in_counts: Dict[tuple, int] = {}
            for lr in grp_rows:
                eff_lr = replace(lr, dual_signed=bool(lr.source_attachment == 9 and (lr.dual_signed or labor_dual_signed)))
                s = _labor_sig(eff_lr)
                in_counts[s] = in_counts.get(s, 0) + 1
            if in_counts != latest_sig_counts_by_group.get(grp):
                fresh_labor_rows.extend(grp_rows)
        if edited_roles and "labor_allocation" in edited_roles:
            incoming_attachments = {lr.source_attachment for lr in data.labor_rows}
            incoming_labor_sigs = {
                (
                    lr.allocation_month,
                    lr.source_attachment,
                    lr.employee_name,
                    lr.role_name,
                    lr.staff_type,
                    round(float(lr.hours or 0.0), 2),
                    round(float(lr.allocated_amount or 0.0), 2),
                )
                for lr in data.labor_rows
            }
            for la in LaborRepo.list_by_project(conn, project.id):
                if incoming_attachments and la.source_attachment not in incoming_attachments:
                    continue
                sig = (
                    la.allocation_month,
                    la.source_attachment,
                    la.employee_name,
                    la.role_name,
                    la.staff_type,
                    round(float(la.hours or 0.0), 2),
                    round(float(la.allocated_amount or 0.0), 2),
                )
                if sig not in incoming_labor_sigs and la.id is not None:
                    conn.execute("DELETE FROM labor_allocations WHERE id = ?", (la.id,))
        if fresh_labor_rows:
            LaborRepo.append_batch(conn, project.id, batch.id, batch.data_source_trust, fresh_labor_rows, labor_dual_signed)
        ledger_rows, warnings = data.collect_ledgers(cutoff, batch.amount_scope)
        if not existing and not data.name:
            warnings.append(f"项目「{data.code}」缺少名称，已暂用编号。")
        if unaligned := sum(not row["suggested_milestone"] for row in previews):
            warnings.append(f"项目「{project.name}」有 {unaligned} 条进度任务待归属。")
        if any(node.get("attachment_15") and node.get("amount") is None for node in candidate.payment_plan):
            warnings.append(f"项目「{project.name}」{MISSING_PAYMENT_AMOUNT}")
        warnings.extend(payment_warnings)
        if drift and not approved:
            warnings.append(f"项目「{project.name}」保留已批准基线 v{current.version}，已标记待审批差异。")

        def signature(row: CostAndCashLedger, row_as_of: str = "", include_party_voucher: bool = True) -> tuple:
            eff_as_of = row_as_of or row.batch_as_of or ""
            base = (
                row.entry_type,
                row.category,
                round(float(row.amount or 0.0), 2),
                row.occurred_date,
                row.payment_milestone,
                row.description,
                row.amount_scope,
                row.date_is_actual,
            )
            if include_party_voucher:
                base = (*base, (row.counterparty or "").strip(), (row.voucher_no or "").strip())
            if row.amount_scope == "cumulative":
                return (*base, eff_as_of)
            return base

        # P0.1 幂等防重：累计口径按统计期(batch_as_of)隔离防跨期吞并，逐笔口径保留凭证号/往来方区分
        existing_ledgers = LedgerRepo.list_by_project(conn, project.id)
        signatures: Dict[tuple, CostAndCashLedger] = {signature(row): row for row in existing_ledgers}
        fallback_buckets: Dict[tuple, List[CostAndCashLedger]] = {}
        for row in existing_ledgers:
            fallback_buckets.setdefault(signature(row, include_party_voucher=False), []).append(row)
        matched_ids: set[int] = set()
        incoming_ledger_sigs: set[tuple] = set()
        for row in ledger_rows:
            contract_no = row.pop("contract_no", "")
            if contract_no and contract_no not in contracts:
                warnings.append(f"{row['source_ref']} 的合同编号「{contract_no}」未找到，请核对。")
            row.setdefault("batch_as_of", cutoff)
            entry = CostAndCashLedger(id=None, project_id=project.id, import_batch_id=batch.id,
                                      contract_id=contracts.get(contract_no),
                                      data_source_trust=batch.data_source_trust, **row)
            sig = signature(entry, cutoff)
            incoming_ledger_sigs.add(sig)
            previous = signatures.get(sig)
            if previous is not None and previous.id in matched_ids and entry.amount_scope != "cumulative":
                previous = None
            if previous is None and not (entry.counterparty or "").strip() and not (entry.voucher_no or "").strip():
                fb_sig = signature(entry, cutoff, include_party_voucher=False)
                previous = next((cand for cand in fallback_buckets.get(fb_sig, []) if cand.id not in matched_ids), None)
            if previous is not None:
                if previous.id is not None:
                    matched_ids.add(previous.id)
                trust = max((entry.data_source_trust, previous.data_source_trust), key=DATA_SOURCE_TRUST_LEVELS.index)
                if entry.amount_scope != "cumulative" and not (entry.voucher_no or "").strip() and not (previous.voucher_no or "").strip():
                    warnings.append(
                        f"项目「{project.name}」存在无凭证号疑似重复流水（{entry.entry_type}/{entry.occurred_date}/{entry.amount}元），已按同签名跳过，请核对凭证号。"
                    )
                conn.execute("""UPDATE cost_and_cash_ledger
                              SET import_batch_id = ?, data_source_trust = ?, accounting_status = ?, contract_id = ?,
                                  service_period = ?, reconciliation_status = ?, counterparty = ?, voucher_no = ?
                              WHERE id = ?""", (
                    batch.id if entry.amount_scope == "cumulative" else previous.import_batch_id,
                    trust,
                    entry.accounting_status or previous.accounting_status,
                    entry.contract_id or previous.contract_id,
                    entry.service_period or previous.service_period,
                    entry.reconciliation_status or previous.reconciliation_status,
                    entry.counterparty or previous.counterparty,
                    entry.voucher_no or previous.voucher_no,
                    previous.id,
                ))
                continue
            created_entry = LedgerRepo.create(conn, entry, operator)
            signatures[sig] = created_entry
            if created_entry.id is not None:
                matched_ids.add(created_entry.id)
        if edited_roles and "ledger" in edited_roles:
            for prev_lg in existing_ledgers:
                if prev_lg.id not in matched_ids and signature(prev_lg) not in incoming_ledger_sigs and prev_lg.id is not None:
                    LedgerRepo.void(conn, prev_lg.id, operator, f"在线改表同步作废（批次 #{batch.id}）")
        existing_invoices = InvoiceTrackingRepo.list_by_project(conn, project.id)
        incoming_invoice_sigs: set[tuple] = set()
        for row in data.invoices:
            inv = InvoiceTracking(id=None, project_id=project.id, **row)
            incoming_invoice_sigs.add((
                (inv.invoice_no or "").strip(),
                (inv.payment_milestone or "").strip(),
                inv.invoice_date or "",
                round(float(inv.amount or 0.0), 2),
            ))
            InvoiceTrackingRepo.upsert(conn, inv, operator)
        if edited_roles and "invoice_tracking" in edited_roles:
            for prev_inv in existing_invoices:
                p_sig = (
                    (prev_inv.invoice_no or "").strip(),
                    (prev_inv.payment_milestone or "").strip(),
                    prev_inv.invoice_date or "",
                    round(float(prev_inv.amount or 0.0), 2),
                )
                if p_sig not in incoming_invoice_sigs and prev_inv.id is not None:
                    conn.execute(
                        "UPDATE invoice_trackings SET is_voided = 1, updated_at = datetime('now', 'localtime') WHERE id = ?",
                        (prev_inv.id,),
                    )
        incoming_sett_sigs = {
            (
                row.get("stage_name", ""),
                row.get("settlement_period", ""),
                round(float(row.get("submitted_amount") or 0.0), 2),
                round(float(row.get("approved_amount") or 0.0), 2),
                row.get("settlement_date", ""),
            )
            for row in data.settlements
        }
        if edited_roles and "process_settlement" in edited_roles:
            for ps in ProcessSettlementRepo.list_by_project(conn, project.id):
                p_sig = (
                    ps.stage_name,
                    ps.settlement_period,
                    round(float(ps.submitted_amount or 0.0), 2),
                    round(float(ps.approved_amount or 0.0), 2),
                    ps.settlement_date,
                )
                if p_sig not in incoming_sett_sigs and ps.id is not None:
                    ProcessSettlementRepo.void(conn, ps.id)
        existing_setts = {(ps.stage_name, ps.settlement_period): ps for ps in ProcessSettlementRepo.list_by_project(conn, project.id)}
        for row in data.settlements:
            s_key = (row.get("stage_name", ""), row.get("settlement_period", ""))
            sub_amt = round(float(row.get("submitted_amount") or 0.0), 2)
            app_amt = round(float(row.get("approved_amount") or 0.0), 2)
            ded_amt = round(float(row.get("deducted_amount") or 0.0), 2)
            s_date = row.get("settlement_date", "")
            s_remark = row.get("remark", "")
            prev_sett = existing_setts.get(s_key)
            if prev_sett is not None:
                if (
                    round(float(prev_sett.submitted_amount or 0.0), 2) == sub_amt
                    and round(float(prev_sett.approved_amount or 0.0), 2) == app_amt
                    and prev_sett.settlement_date == s_date
                    and (prev_sett.remark or "") == (s_remark or "")
                ):
                    continue
                if prev_sett.data_as_of == cutoff:
                    conn.execute(
                        """UPDATE process_settlements
                           SET submitted_amount = ?, approved_amount = ?, deducted_amount = ?,
                               settlement_date = ?, remark = ?, import_batch_id = ?,
                               data_source_trust = ?, source_ref = ?
                           WHERE id = ?""",
                        (
                            sub_amt, app_amt, ded_amt, s_date, s_remark,
                            batch.id, batch.data_source_trust, row.get("source_ref", ""), prev_sett.id,
                        ),
                    )
                    continue
            created_sett = ProcessSettlementRepo.create(conn, ProcessSettlement(
                id=None, project_id=project.id, import_batch_id=batch.id,
                data_source_trust=batch.data_source_trust, **row,
            ))
            existing_setts[s_key] = created_sett
        return project, existing is None, warnings

    def list_import_batches(self, limit: int = 30) -> List[Dict[str, Any]]:
        with self.db.read_session() as conn:
            return [b.to_dict() for b in ImportRepo.list_batches(conn, limit=limit)]

    def get_batch_file(self, batch_id: int) -> Tuple[str, bytes]:
        with self.db.read_session() as conn:
            batch = ImportRepo.get_batch(conn, batch_id)
            if not batch:
                raise KeyError(f"导入批次 #{batch_id} 不存在")
        if not batch.stored_path or not os.path.isfile(batch.stored_path):
            raise FileNotFoundError(f"批次 #{batch_id} 的原始文件「{batch.filename}」在服务器上已不存在")
        with open(batch.stored_path, "rb") as f:
            return batch.filename, f.read()
