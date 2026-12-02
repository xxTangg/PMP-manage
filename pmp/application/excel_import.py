"""最小 Excel 经营数据接入与同项目重复更新服务（零强依赖 AI · 保留原件与来源 · 复用历史映射 · 自动防重与快照）。"""

from __future__ import annotations

import hashlib
import os
import re
import uuid
from datetime import date, datetime
from typing import Any, Dict, List, Optional, Tuple

from pmp.application.analytics_query import AnalyticsQuery
from pmp.domain.config import (
    BUSINESS_TYPES,
    COST_CATEGORY_MAP,
    DEFAULT_MARGIN_BY_BUSINESS_TYPE,
    DEFAULT_TARGET_MARGIN_RATE,
    STANDARD_COST_ITEM_NAMES,
)
from pmp.domain.models import BaselinePlan, CostAndCashLedger, ImportBatch, Project
from pmp.domain.rules import _parse_date, determine_scale_level
from pmp.infra.database import Database
from pmp.infra.repos import BaselineRepo, ImportRepo, LedgerRepo, ProjectRepo
from pmp.infra.xlsx_reader import read_xlsx_bytes, write_xlsx_bytes


# ---- 标准字段同义词词典（零 AI 依赖即可识别常见企业 Excel 表头差异）----

SUMMARY_HEADER_SYNONYMS: Dict[str, List[str]] = {
    "project_code": ["项目编号", "立项编号", "编号", "项目代码", "project_code"],
    "name": ["项目名称", "项目名", "名称", "project_name"],
    "customer_name": ["甲方单位", "客户名称", "客户", "甲方"],
    "business_type": ["业务类型", "项目类型", "业务分类"],
    "branch": ["所属分支机构", "分支机构", "分公司", "实施部门", "部门"],
    "project_manager": ["项目经理", "负责人", "PM"],
    "contract_amount": ["合同金额", "合同额", "合同总价", "合同总金额", "签约金额", "合同金额(元)", "合同金额(万)", "合同额(万元)"],
    "target_margin_rate": ["目标毛利率", "毛利控制线", "目标毛利率(%)", "行业毛利控制线"],
    "target_cost": ["目标成本", "目标总成本", "预算成本", "预算总额", "总预算", "目标成本(元)", "目标成本(万)"],
    "actual_cost": ["累计实际成本", "实际成本", "累计成本", "已发生成本", "实际支出成本"],
    "etc_cost": ["剩余完工成本", "预计剩余成本", "ETC", "剩余预算", "尚需成本"],
    "recognized_revenue": ["累计确认收入", "确认收入", "已确认收入", "收入确认"],
    "received_amount": ["累计回款", "已回款", "回款金额", "实收金额", "累计实收"],
    "cash_outflow": ["累计现金支出", "现金支出", "实际付款", "累计付款"],
    "planned_duration_days": ["计划工期", "计划工期(天)", "计划天数", "合同工期"],
    "actual_elapsed_days": ["实际已耗工期", "已耗工期", "实际工期", "已执行天数", "当前工期(天)"],
    "status": ["项目状态", "当前状态", "阶段", "状态"],
    "data_as_of": ["统计日期", "数据截止日", "截止日期", "统计截止日", "报告日期"],
    "satisfaction_score": ["客户满意度", "满意度得分", "满意度"],
}

BUDGET_HEADER_SYNONYMS: Dict[str, List[str]] = {
    "project_code": ["项目编号", "编号"],
    "project_name": ["项目名称", "项目"],
    "category": ["成本科目", "费用科目", "科目名称", "预算科目", "科目", "费用类别"],
    "budget_amount": ["目标预算", "预算金额", "目标成本", "计划预算", "预算(元)", "预算(万)", "预算"],
    "actual_amount": ["实际成本", "累计实际", "已发生成本", "实际支出", "实际(元)", "实际(万)", "实际"],
}

LEDGER_HEADER_SYNONYMS: Dict[str, List[str]] = {
    "project_code": ["项目编号", "编号"],
    "project_name": ["项目名称", "项目"],
    "entry_type": ["台账类型", "流水类型", "类型", "收支类型", "业务类型"],
    "category": ["成本科目", "费用科目", "科目", "细类", "类别"],
    "amount": ["金额", "发生额", "金额(元)", "金额(万)", "金额(万元)", "本期金额", "累计金额"],
    "occurred_date": ["发生日期", "日期", "入账日期", "到账日期", "统计日期"],
    "payment_milestone": ["对应回款节点", "回款节点", "里程碑节点", "期次"],
    "description": ["摘要", "说明", "备注", "凭证依据", "描述"],
}

MILESTONE_HEADER_SYNONYMS: Dict[str, List[str]] = {
    "project_code": ["项目编号", "编号"],
    "project_name": ["项目名称", "项目"],
    "name": ["里程碑名称", "里程碑", "阶段名称", "关键节点", "节点名称"],
    "planned_end": ["计划完成日期", "计划完成时间", "计划日期", "计划截止日", "planned_end"],
    "actual_end": ["实际完成日期", "实际完成时间", "实际日期", "actual_end"],
    "planned_days": ["计划天数", "计划工期"],
    "status": ["完成状态", "状态", "进展状态"],
    "is_key": ["是否关键里程碑", "关键里程碑", "是否关键"],
}

PAYMENT_HEADER_SYNONYMS: Dict[str, List[str]] = {
    "project_code": ["项目编号", "编号"],
    "project_name": ["项目名称", "项目"],
    "name": ["回款节点", "节点名称", "款项名称", "期次", "回款阶段"],
    "planned_date": ["计划回款日期", "应收日期", "计划日期", "约定付款日", "planned_date"],
    "amount": ["计划回款金额", "应收金额", "计划金额", "节点金额", "金额"],
    "received_amount": ["实际回款金额", "已回款金额", "实收金额", "已收金额", "回款金额"],
    "received_date": ["实际回款日期", "到账日期", "实收日期", "回款日期"],
}

SHEET_ROLE_KEYWORDS: List[Tuple[str, List[str]]] = [
    ("milestones", ["里程碑", "进度计划", "节点计划", "进度"]),
    ("payment_plan", ["回款计划", "回款", "收款", "应收"]),
    ("budget_cost", ["成本预算", "预算明细", "科目预算", "预算与实际", "成本明细", "成本"]),
    ("ledger", ["收支台账", "流水", "资金收支", "收支明细", "财务台账"]),
    ("project_summary", ["项目总表", "项目台账", "经营总览", "基本信息", "项目概况", "总表", "汇总"]),
]

VALID_LEDGER_TYPES = {"实际成本", "收入确认", "开票记录", "回款到账", "现金支出", "分包借款", "借款冲抵"}


def _norm_header(h: Any) -> str:
    s = str(h or "").strip()
    s = re.sub(r"\s+", "", s)
    return s


def _parse_number(val: Any, unit_multiplier: float = 1.0) -> Optional[float]:
    if val is None:
        return None
    if isinstance(val, (int, float)):
        return round(float(val) * unit_multiplier, 2)
    s = str(val).strip()
    if not s or s in ("-", "--", "N/A", "无", "空"):
        return None
    # 检测单元格自带“万”单位
    local_mult = unit_multiplier
    if "万" in s and unit_multiplier == 1.0:
        local_mult = 10000.0
    s_clean = re.sub(r"[¥￥,，元万元%\s]", "", s)
    try:
        return round(float(s_clean) * local_mult, 2)
    except ValueError:
        return None


def _parse_raw_float(val: Any) -> Optional[float]:
    if val is None:
        return None
    if isinstance(val, (int, float)):
        return float(val)
    s = re.sub(r"[%,，\s天元万]", "", str(val).strip())
    if not s or s in ("-", "--", "N/A"):
        return None
    try:
        return float(s)
    except ValueError:
        return None


def _detect_unit_from_headers(headers: List[str]) -> str:
    joined = " ".join(headers)
    if "万元" in joined or "(万)" in joined or "（万）" in joined:
        return "万元"
    return "元"


def _detect_scope_from_headers(headers: List[str], sheet_name: str) -> str:
    joined = sheet_name + " " + " ".join(headers)
    if any(k in joined for k in ("流水", "明细", "发生日期", "凭证")):
        return "transaction"
    if any(k in joined for k in ("本期", "本月", "当期")):
        return "period"
    return "cumulative"


def _match_headers(headers: List[str], synonyms: Dict[str, List[str]]) -> Dict[str, str]:
    """返回 {canonical_field: original_header_name}。"""
    mapping: Dict[str, str] = {}
    norm_headers = [(_norm_header(h), h) for h in headers]
    for canon, syns in synonyms.items():
        norm_syns = [_norm_header(x) for x in syns]
        # 1. 精确匹配优先
        matched = None
        for nh, orig in norm_headers:
            if nh in norm_syns:
                matched = orig
                break
        # 2. 包含匹配兜底
        if not matched:
            for nh, orig in norm_headers:
                if nh and any(ns in nh or nh in ns for ns in norm_syns if len(ns) >= 2):
                    if orig not in mapping.values():
                        matched = orig
                        break
        if matched:
            mapping[canon] = matched
    return mapping


def _classify_sheet_role(sheet_name: str, headers: List[str]) -> str:
    # 1. 按表头特征优先打分
    scores = {
        "project_summary": len(_match_headers(headers, SUMMARY_HEADER_SYNONYMS)),
        "budget_cost": len(_match_headers(headers, BUDGET_HEADER_SYNONYMS)),
        "ledger": len(_match_headers(headers, LEDGER_HEADER_SYNONYMS)),
        "milestones": len(_match_headers(headers, MILESTONE_HEADER_SYNONYMS)),
        "payment_plan": len(_match_headers(headers, PAYMENT_HEADER_SYNONYMS)),
    }
    # 2. 按 Sheet 名称关键词加权
    for role, kws in SHEET_ROLE_KEYWORDS:
        if any(k in sheet_name for k in kws):
            scores[role] = scores.get(role, 0) + 3

    best_role = max(scores.items(), key=lambda kv: kv[1])[0]
    if scores[best_role] == 0:
        return "ignore"
    return best_role


def _synonyms_for_role(role: str) -> Dict[str, List[str]]:
    return {
        "project_summary": SUMMARY_HEADER_SYNONYMS,
        "budget_cost": BUDGET_HEADER_SYNONYMS,
        "ledger": LEDGER_HEADER_SYNONYMS,
        "milestones": MILESTONE_HEADER_SYNONYMS,
        "payment_plan": PAYMENT_HEADER_SYNONYMS,
    }.get(role, {})


def _header_fingerprint(sheets_meta: Dict[str, List[str]]) -> str:
    raw = "|".join(f"{k}:{','.join(v)}" for k, v in sorted(sheets_meta.items()))
    return "header_hash:" + hashlib.md5(raw.encode("utf-8")).hexdigest()[:16]


def _extract_table(rows: List[List[Any]]) -> Tuple[int, List[str], List[Tuple[int, Dict[str, Any]]]]:
    """自动跳过空行或合并标题行，识别首个有效表头行并返回 (header_row_1based, headers, [(row_num, row_dict), ...])。"""
    header_idx = -1
    headers: List[str] = []
    for idx, row in enumerate(rows[:10]):
        non_empty = [str(c).strip() for c in row if c is not None and str(c).strip() != ""]
        if len(non_empty) >= 2:
            header_idx = idx
            headers = [str(c).strip() if c is not None else f"列{i+1}" for i, c in enumerate(row)]
            break
    if header_idx < 0:
        return 0, [], []

    records: List[Tuple[int, Dict[str, Any]]] = []
    for r_idx in range(header_idx + 1, len(rows)):
        row = rows[r_idx]
        if all(c is None or str(c).strip() == "" for c in row):
            continue
        rec: Dict[str, Any] = {}
        for c_i, h in enumerate(headers):
            rec[h] = row[c_i] if c_i < len(row) else None
        records.append((r_idx + 1, rec))
    return header_idx + 1, headers, records


class ExcelImportService:
    """最小 Excel 数据接入与重复更新服务。"""

    def __init__(self, db: Database, queries: AnalyticsQuery, upload_dir: Optional[str] = None) -> None:
        self.db = db
        self.queries = queries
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

    def get_template_grid(self, include_sample: bool = False) -> Dict[str, List[List[Any]]]:
        """返回内置在线表格编辑器使用的标准 4 Sheet 模板（支持空白表或样例数据）。"""
        today_str = date.today().isoformat()
        if include_sample:
            return {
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
        return {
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

    def get_project_grid(self, project_id: int) -> Dict[str, Any]:
        """将已有项目的当前经营数据导出为标准 4 Sheet 二维数组，供在线表格快速微调更新。"""
        detail = self.queries.get_project_detail(project_id)
        p = detail["project"]
        m = detail["metrics"]
        bl = detail.get("current_baseline") or {}
        code = p.get("project_code") or ""
        today_str = date.today().isoformat()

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
                today_str,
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
        pay_rows: List[List[Any]] = [["项目编号", "回款节点", "计划回款日期", "计划回款金额", "实际回款金额", "实际回款日期"]]
        for it in rec_items:
            pay_rows.append([
                code,
                it.get("name", ""),
                it.get("planned_date", ""),
                it.get("planned_amount", 0),
                it.get("received_covered", 0),
                "",
            ])
        if len(pay_rows) == 1:
            pay_rows.append([code, "", "", "", "", ""])

        return {
            "project_id": p["id"],
            "project_code": code,
            "project_name": p.get("name", ""),
            "filename": f"{code or '项目'}_{p.get('name', '在线更新')}_{today_str}.xlsx",
            "sheets": {
                "项目经营总表": summary_rows,
                "成本预算与实际": budget_rows,
                "关键里程碑计划": ms_rows,
                "回款计划与实收": pay_rows,
            },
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
        safe_fname = (filename or "").strip() or f"在线表格录入_{datetime.now().strftime('%Y%m%d_%H%M%S')}.xlsx"
        if not safe_fname.lower().endswith(".xlsx"):
            safe_fname += ".xlsx"
        xlsx_bytes = write_xlsx_bytes(cleaned)
        return self.parse_workbook(filename=safe_fname, content_bytes=xlsx_bytes, operator=operator)

    def build_sample_template_bytes(self) -> bytes:
        """生成符合《销售项目管理办法》附件口径的标准经营台账样例 .xlsx。"""
        return write_xlsx_bytes(self.get_template_grid(include_sample=True))

    def parse_workbook(
        self,
        filename: str,
        content_bytes: bytes,
        *,
        operator: str = "项目经理",
    ) -> Dict[str, Any]:
        """Step 1：解析上传的 .xlsx，识别多 Sheet、表头映射、单位/口径与已有项目，并留存原件。"""
        if not filename.lower().endswith(".xlsx"):
            raise ValueError("目前仅支持标准 .xlsx 格式的 Excel 文件。")

        file_hash = hashlib.sha256(content_bytes).hexdigest()[:16]
        safe_name = re.sub(r"[^\w.\-\u4e00-\u9fff]+", "_", filename)
        stored_name = f"{datetime.now().strftime('%Y%m%d_%H%M%S')}_{file_hash}_{safe_name}"
        stored_path = os.path.join(self.upload_dir, stored_name)
        with open(stored_path, "wb") as f:
            f.write(content_bytes)

        raw_sheets = read_xlsx_bytes(content_bytes)
        if not raw_sheets:
            raise ValueError("Excel 文件中未读取到任何工作表内容。")

        sheets_headers_map: Dict[str, List[str]] = {}
        sheets_info: List[Dict[str, Any]] = []
        detected_as_of = ""
        detected_unit = "元"
        detected_scope = "cumulative"
        candidate_codes: List[Tuple[str, str]] = []

        for sname, rows in raw_sheets.items():
            h_row, headers, records = _extract_table(rows)
            sheets_headers_map[sname] = headers
            if not headers:
                sheets_info.append({
                    "sheet_name": sname,
                    "role": "ignore",
                    "header_row": 0,
                    "headers": [],
                    "mapping": {},
                    "unmapped_headers": [],
                    "row_count": 0,
                    "sample_rows": [],
                })
                continue

            role = _classify_sheet_role(sname, headers)
            mapping = _match_headers(headers, _synonyms_for_role(role))
            if _detect_unit_from_headers(headers) == "万元":
                detected_unit = "万元"
            if role == "ledger":
                detected_scope = _detect_scope_from_headers(headers, sname)

            # 提取候选项目身份与统计日期
            if role == "project_summary":
                code_h = mapping.get("project_code")
                name_h = mapping.get("name")
                asof_h = mapping.get("data_as_of")
                for _, rec in records:
                    c = str(rec.get(code_h) or "").strip() if code_h else ""
                    n = str(rec.get(name_h) or "").strip() if name_h else ""
                    if c or n:
                        candidate_codes.append((c, n))
                    if asof_h and not detected_as_of:
                        dt = _parse_date(str(rec.get(asof_h) or ""))
                        if dt:
                            detected_as_of = dt.isoformat()

            unmapped = [h for h in headers if h not in mapping.values()]
            grid_truncated = len(records) > self.MAX_EDITABLE_GRID_ROWS
            editable_recs = records[: self.MAX_EDITABLE_GRID_ROWS]
            grid_rows: List[List[Any]] = [list(headers)]
            for _, rec in editable_recs:
                grid_rows.append(["" if rec.get(h) is None else rec.get(h) for h in headers])
            sheets_info.append({
                "sheet_name": sname,
                "role": role,
                "header_row": h_row,
                "headers": headers,
                "mapping": mapping,
                "unmapped_headers": unmapped,
                "row_count": len(records),
                "sample_rows": [rec for _, rec in records[:5]],
                "grid_rows": grid_rows,
                "grid_truncated": grid_truncated,
            })

        # 匹配已有项目并尝试复用历史映射配置
        matched_projects: List[Dict[str, Any]] = []
        reused_profile: Optional[Dict[str, Any]] = None
        h_fp = _header_fingerprint(sheets_headers_map)
        effective_as_of = detected_as_of or date.today().isoformat()
        duplicate_snapshot_warnings: List[str] = []

        with self.db.read_session() as conn:
            for code, name in candidate_codes:
                existing = ProjectRepo.find_by_code_or_name(conn, code, name)
                if existing:
                    existing_dates = [
                        row["snapshot_date"]
                        for row in conn.execute(
                            "SELECT DISTINCT snapshot_date FROM project_snapshots WHERE project_id = ?",
                            (existing.id,),
                        ).fetchall()
                    ]
                    if effective_as_of in existing_dates:
                        duplicate_snapshot_warnings.append(
                            f"项目「{existing.name}」已存在 {effective_as_of} 的体检快照，若不修改截止日期将新增同日对比快照。"
                        )
                    matched_projects.append({
                        "project_id": existing.id,
                        "project_code": existing.project_code,
                        "name": existing.name,
                        "action": "update_existing",
                        "prev_data_as_of": existing.data_as_of,
                        "existing_snapshot_dates": existing_dates,
                    })
                    if reused_profile is None:
                        prof = ImportRepo.get_mapping_profile(conn, f"project:{existing.id}")
                        if prof:
                            reused_profile = prof.to_dict()
                else:
                    matched_projects.append({
                        "project_id": None,
                        "project_code": code,
                        "name": name,
                        "action": "create_new",
                        "prev_data_as_of": "",
                        "existing_snapshot_dates": [],
                    })
            if reused_profile is None:
                prof = ImportRepo.get_mapping_profile(conn, h_fp)
                if prof:
                    reused_profile = prof.to_dict()

        # 若命中历史映射配置，自动覆盖对应 Sheet 的字段映射
        if reused_profile:
            saved_sheets = reused_profile.get("sheet_mappings") or {}
            detected_unit = reused_profile.get("amount_unit") or detected_unit
            detected_scope = reused_profile.get("amount_scope") or detected_scope
            for sinfo in sheets_info:
                sname = sinfo["sheet_name"]
                if sname in saved_sheets:
                    saved = saved_sheets[sname]
                    if saved.get("role"):
                        sinfo["role"] = saved["role"]
                    if isinstance(saved.get("mapping"), dict):
                        valid_map = {k: v for k, v in saved["mapping"].items() if v in sinfo["headers"]}
                        sinfo["mapping"].update(valid_map)
                        sinfo["unmapped_headers"] = [h for h in sinfo["headers"] if h not in sinfo["mapping"].values()]

        # 识别可能缺失的关键经营字段（提前告知用户）
        missing_warnings: List[str] = list(duplicate_snapshot_warnings)
        roles_present = {s["role"] for s in sheets_info}
        summary_sheet = next((s for s in sheets_info if s["role"] == "project_summary"), None)
        if summary_sheet:
            m = summary_sheet["mapping"]
            if "contract_amount" not in m:
                missing_warnings.append("未识别到「合同金额」列，毛利率与回款率将暂不判定。")
            if "etc_cost" not in m:
                missing_warnings.append("未识别到「剩余完工成本(ETC)」列，系统将仅评估已发生成本，不编造 EAC 预测。")
            if "target_cost" not in m and "budget_cost" not in roles_present:
                missing_warnings.append("未识别到「目标成本/预算明细」，将无法评估预算超支比例。")
        if "milestones" not in roles_present:
            missing_warnings.append("未识别到「关键里程碑」工作表，进度体检将仅依赖总工期（如有）。")
        if "payment_plan" not in roles_present:
            missing_warnings.append("未识别到「回款计划」工作表，将无法计算逾期账龄与督办级别。")

        draft_token = uuid.uuid4().hex[:16]
        self._drafts[draft_token] = {
            "filename": filename,
            "stored_path": stored_path,
            "file_hash": file_hash,
            "header_fingerprint": h_fp,
            "raw_sheets": raw_sheets,
            "operator": operator,
        }

        return {
            "draft_token": draft_token,
            "filename": filename,
            "file_hash": file_hash,
            "data_as_of": detected_as_of or date.today().isoformat(),
            "amount_unit": detected_unit,
            "amount_scope": detected_scope,
            "reused_mapping_profile": bool(reused_profile),
            "sheets": sheets_info,
            "matched_projects": matched_projects,
            "missing_warnings": missing_warnings,
            "security_notice": "请确认文件已脱敏，严禁上传盖章扫描件或涉密原件；本解析过程默认完全在本地确定性执行，未向外部模型发送原始业务数据。",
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
    ) -> Dict[str, Any]:
        """Step 2：按用户确认后的映射与口径落库，自动防重、保留原始基线并生成新一期经营快照。"""
        draft = self._drafts.get(draft_token)
        if not draft:
            raise KeyError("导入草稿已失效或不存在，请重新上传 Excel 文件。")

        as_of_dt = _parse_date(data_as_of)
        if as_of_dt is None:
            raise ValueError(f"统计截止日期格式无效：{data_as_of}（需为 YYYY-MM-DD）")
        as_of_str = as_of_dt.isoformat()
        unit_mult = 10000.0 if amount_unit == "万元" else 1.0
        scope = amount_scope if amount_scope in ("cumulative", "period", "transaction") else "cumulative"

        raw_sheets: Dict[str, List[List[Any]]] = dict(draft["raw_sheets"])
        filename: str = draft["filename"]
        stored_path: str = draft["stored_path"]
        file_hash: str = draft["file_hash"]

        # 若用户在确认页内置表格中进行了原地修改/增删行，合并并重新归档 .xlsx 保证留痕一致
        if edited_sheets:
            cleaned_edits = self._clean_grid_sheets(edited_sheets)
            for sname, erows in cleaned_edits.items():
                raw_sheets[sname] = erows
            updated_bytes = write_xlsx_bytes(raw_sheets)
            file_hash = hashlib.sha256(updated_bytes).hexdigest()[:16]
            with open(stored_path, "wb") as f:
                f.write(updated_bytes)
            draft["file_hash"] = file_hash

        # 组织每个 Sheet 的最终角色与字段映射
        cfg_by_sheet: Dict[str, Dict[str, Any]] = {}
        if sheet_configs:
            for sc in sheet_configs:
                cfg_by_sheet[str(sc["sheet_name"])] = {
                    "role": str(sc.get("role") or "ignore"),
                    "mapping": dict(sc.get("mapping") or {}),
                }
        else:
            for sname, rows in raw_sheets.items():
                _, headers, _ = _extract_table(rows)
                role = _classify_sheet_role(sname, headers) if headers else "ignore"
                cfg_by_sheet[sname] = {
                    "role": role,
                    "mapping": _match_headers(headers, _synonyms_for_role(role)) if headers else {},
                }

        # 提取结构化数据（按 project_key 分组）
        projects_data: Dict[str, Dict[str, Any]] = {}

        def _ensure_bucket(code: str, name: str) -> str:
            key = code.strip() or name.strip() or "DEFAULT_PROJECT"
            if key not in projects_data:
                projects_data[key] = {
                    "code": code.strip(),
                    "name": name.strip() or code.strip() or os.path.splitext(filename)[0],
                    "summary": {},
                    "budget_items": {},
                    "actual_cost_items": [],
                    "ledgers": [],
                    "milestones": [],
                    "payment_plan": [],
                    "source_refs": [],
                }
            else:
                if code.strip() and not projects_data[key]["code"]:
                    projects_data[key]["code"] = code.strip()
                if name.strip() and not projects_data[key]["name"]:
                    projects_data[key]["name"] = name.strip()
            return key

        # 先处理 project_summary 确立主项目清单
        for sname, rows in raw_sheets.items():
            cfg = cfg_by_sheet.get(sname) or {}
            if cfg.get("role") != "project_summary":
                continue
            _, _, records = _extract_table(rows)
            m = cfg.get("mapping") or {}
            for r_num, rec in records:
                code = str(rec.get(m.get("project_code", "")) or "").strip()
                name = str(rec.get(m.get("name", "")) or "").strip()
                if not code and not name:
                    continue
                pk = _ensure_bucket(code, name)
                src_ref = f"{filename} / {sname}!Row {r_num}"
                projects_data[pk]["source_refs"].append(src_ref)
                sdata = projects_data[pk]["summary"]
                sdata["_source_ref"] = src_ref
                for str_field in ("customer_name", "business_type", "branch", "project_manager", "status"):
                    h = m.get(str_field)
                    if h and rec.get(h) is not None and str(rec.get(h)).strip() != "":
                        sdata[str_field] = str(rec.get(h)).strip()
                for money_field in ("contract_amount", "target_cost", "actual_cost", "etc_cost", "recognized_revenue", "received_amount", "cash_outflow"):
                    h = m.get(money_field)
                    if h:
                        val = _parse_number(rec.get(h), unit_mult)
                        if val is not None:
                            sdata[money_field] = val
                for raw_field in ("target_margin_rate", "planned_duration_days", "actual_elapsed_days", "satisfaction_score"):
                    h = m.get(raw_field)
                    if h:
                        val = _parse_raw_float(rec.get(h))
                        if val is not None:
                            sdata[raw_field] = val

        default_key = next(iter(projects_data.keys()), None)

        # 再处理 budget_cost / ledger / milestones / payment_plan
        for sname, rows in raw_sheets.items():
            cfg = cfg_by_sheet.get(sname) or {}
            role = cfg.get("role")
            if role in (None, "ignore", "project_summary"):
                continue
            _, _, records = _extract_table(rows)
            m = cfg.get("mapping") or {}

            for r_num, rec in records:
                code = str(rec.get(m.get("project_code", "")) or "").strip()
                pname = str(rec.get(m.get("project_name", "")) or "").strip()
                pk = (code or pname) if (code or pname) else (default_key or _ensure_bucket("", ""))
                if pk not in projects_data:
                    pk = _ensure_bucket(code, pname)
                bucket = projects_data[pk]
                src_ref = f"{filename} / {sname}!Row {r_num}"

                if role == "budget_cost":
                    cat_raw = str(rec.get(m.get("category", "")) or "").strip()
                    if not cat_raw or cat_raw in ("合计", "总计", "小计"):
                        continue
                    b_val = _parse_number(rec.get(m.get("budget_amount", "")), unit_mult) if m.get("budget_amount") else None
                    a_val = _parse_number(rec.get(m.get("actual_amount", "")), unit_mult) if m.get("actual_amount") else None
                    canon_cat = COST_CATEGORY_MAP.get(cat_raw, cat_raw)
                    if b_val is not None and canon_cat in STANDARD_COST_ITEM_NAMES:
                        bucket["budget_items"][canon_cat] = round(bucket["budget_items"].get(canon_cat, 0.0) + b_val, 2)
                    if a_val is not None and a_val > 0:
                        bucket["actual_cost_items"].append({
                            "category": cat_raw,
                            "amount": a_val,
                            "occurred_date": as_of_str,
                            "source_ref": src_ref,
                        })

                elif role == "ledger":
                    etype = str(rec.get(m.get("entry_type", "")) or "实际成本").strip()
                    if etype not in VALID_LEDGER_TYPES:
                        etype = "实际成本"
                    amt = _parse_number(rec.get(m.get("amount", "")), unit_mult)
                    if amt is None or amt <= 0:
                        continue
                    cat = str(rec.get(m.get("category", "")) or "其他").strip()
                    dt_raw = str(rec.get(m.get("occurred_date", "")) or "")
                    dt_parsed = _parse_date(dt_raw)
                    occ_date = dt_parsed.isoformat() if dt_parsed else as_of_str
                    ms_ref = str(rec.get(m.get("payment_milestone", "")) or "").strip()
                    desc = str(rec.get(m.get("description", "")) or "").strip()
                    bucket["ledgers"].append({
                        "entry_type": etype,
                        "category": cat,
                        "amount": amt,
                        "occurred_date": occ_date,
                        "payment_milestone": ms_ref,
                        "description": desc,
                        "source_ref": src_ref,
                    })

                elif role == "milestones":
                    ms_name = str(rec.get(m.get("name", "")) or "").strip()
                    if not ms_name:
                        continue
                    p_end_dt = _parse_date(str(rec.get(m.get("planned_end", "")) or ""))
                    a_end_dt = _parse_date(str(rec.get(m.get("actual_end", "")) or ""))
                    p_days = _parse_raw_float(rec.get(m.get("planned_days", ""))) if m.get("planned_days") else None
                    st = str(rec.get(m.get("status", "")) or ("已完成" if a_end_dt else "进行中")).strip()
                    is_key_raw = str(rec.get(m.get("is_key", "")) or "是").strip()
                    is_key = is_key_raw not in ("否", "0", "false", "False", "N")
                    bucket["milestones"].append({
                        "name": ms_name,
                        "planned_end": p_end_dt.isoformat() if p_end_dt else "",
                        "actual_end": a_end_dt.isoformat() if a_end_dt else "",
                        "planned_days": int(p_days) if p_days else 0,
                        "status": st,
                        "is_key": is_key,
                        "source_ref": src_ref,
                    })

                elif role == "payment_plan":
                    node_name = str(rec.get(m.get("name", "")) or "").strip()
                    if not node_name or node_name in ("合计", "总计"):
                        continue
                    p_dt = _parse_date(str(rec.get(m.get("planned_date", "")) or ""))
                    p_amt = _parse_number(rec.get(m.get("amount", "")), unit_mult) or 0.0
                    r_amt = _parse_number(rec.get(m.get("received_amount", "")), unit_mult) if m.get("received_amount") else None
                    r_dt = _parse_date(str(rec.get(m.get("received_date", "")) or "")) if m.get("received_date") else None
                    bucket["payment_plan"].append({
                        "name": node_name,
                        "planned_date": p_dt.isoformat() if p_dt else "",
                        "amount": p_amt,
                        "source_ref": src_ref,
                    })
                    if r_amt is not None and r_amt > 0:
                        bucket["ledgers"].append({
                            "entry_type": "回款到账",
                            "category": "合同回款",
                            "amount": r_amt,
                            "occurred_date": r_dt.isoformat() if r_dt else as_of_str,
                            "payment_milestone": node_name,
                            "description": f"回款计划表导入（{node_name}）",
                            "source_ref": src_ref,
                        })

        if not projects_data:
            raise ValueError("未能从 Excel 中解析出任何有效项目数据，请检查工作表角色与字段映射。")

        imported_project_ids: List[int] = []
        created_count = 0
        updated_count = 0

        with self.db.transaction() as conn:
            # 1. 创建导入批次记录
            batch = ImportRepo.create_batch(
                conn,
                ImportBatch(
                    id=None,
                    filename=filename,
                    stored_path=draft["stored_path"],
                    file_hash=draft["file_hash"],
                    data_as_of=as_of_str,
                    amount_unit=amount_unit,
                    amount_scope=scope,
                    sheet_names=list(raw_sheets.keys()),
                    mapping_used=cfg_by_sheet,
                    project_ids=[],
                    summary={"note": note},
                    operator=operator,
                ),
            )
            batch_id = int(batch.id)  # type: ignore[arg-type]

            # 2. 逐项目落库（自动匹配防重 + 保留原始基线 v1 + 累计防重复累加）
            for _, pdata in projects_data.items():
                sdata = pdata["summary"]
                existing = ProjectRepo.find_by_code_or_name(conn, pdata["code"], pdata["name"])
                btype = sdata.get("business_type") if sdata.get("business_type") in BUSINESS_TYPES else "系统集成类项目"
                contract_amt = float(sdata.get("contract_amount", existing.contract_amount if existing else 0.0) or 0.0)
                def_margin = DEFAULT_MARGIN_BY_BUSINESS_TYPE.get(btype, DEFAULT_TARGET_MARGIN_RATE)
                margin_rate = float(sdata.get("target_margin_rate", existing.target_margin_rate if existing else def_margin) or def_margin)

                if existing is None:
                    proj = ProjectRepo.create(
                        conn,
                        Project(
                            id=None,
                            project_code=pdata["code"],
                            name=pdata["name"],
                            source="集团外项目",
                            decision_type="非战略性项目",
                            scale_level=determine_scale_level(contract_amt),
                            business_type=btype,
                            contract_amount=contract_amt,
                            target_margin_rate=margin_rate,
                            project_manager=sdata.get("project_manager") or operator,
                            branch=sdata.get("branch") or "总部直属",
                            status=sdata.get("status") or "已立项执行",
                            customer_name=sdata.get("customer_name") or "",
                            satisfaction_score=sdata.get("satisfaction_score"),
                            data_as_of=as_of_str,
                            last_import_batch_id=batch_id,
                        ),
                        operator=operator,
                        reason=f"Excel 导入建档：{filename}（截止 {as_of_str}）",
                    )
                    pid = int(proj.id)  # type: ignore[arg-type]
                    created_count += 1
                else:
                    pid = int(existing.id)  # type: ignore[arg-type]
                    updates: Dict[str, Any] = {
                        "data_as_of": as_of_str,
                        "last_import_batch_id": batch_id,
                    }
                    if "contract_amount" in sdata:
                        updates["contract_amount"] = contract_amt
                        updates["scale_level"] = determine_scale_level(contract_amt)
                    for k in ("customer_name", "project_manager", "branch", "status", "satisfaction_score", "target_margin_rate"):
                        if k in sdata and sdata[k] is not None:
                            updates[k] = sdata[k]
                    ProjectRepo.update(
                        conn, pid, updates, operator=operator,
                        reason=f"Excel 增量更新：{filename}（截止 {as_of_str}）",
                    )
                    updated_count += 1

                imported_project_ids.append(pid)

                # 基线处理：保留原始基线 v1；仅在预算或计划工期变动时新增版本，否则原地更新进度/ETC/里程碑/回款计划
                cur_bl = BaselineRepo.get_current(conn, pid)
                new_cost_items = dict(pdata["budget_items"]) if pdata["budget_items"] else (dict(cur_bl.cost_items) if cur_bl else {})
                new_target_cost = (
                    round(sum(new_cost_items.values()), 2)
                    if new_cost_items
                    else float(sdata.get("target_cost", cur_bl.total_target_cost if cur_bl else 0.0) or 0.0)
                )
                new_planned_days = int(sdata.get("planned_duration_days", cur_bl.planned_duration_days if cur_bl else 0) or 0)
                new_elapsed_days = int(sdata.get("actual_elapsed_days", cur_bl.actual_elapsed_days if cur_bl else 0) or 0)
                new_etc = sdata.get("etc_cost") if "etc_cost" in sdata else (cur_bl.etc_cost if cur_bl else None)
                new_milestones = pdata["milestones"] if pdata["milestones"] else (cur_bl.milestones if cur_bl else [])
                new_payment_plan = pdata["payment_plan"] if pdata["payment_plan"] else (cur_bl.payment_plan if cur_bl else [])

                src_meta = {
                    "import_batch_id": batch_id,
                    "filename": filename,
                    "data_as_of": as_of_str,
                    "source_ref": sdata.get("_source_ref") or f"{filename}（截止 {as_of_str}）",
                }

                has_any_baseline_info = (
                    new_target_cost > 0 or new_planned_days > 0 or new_elapsed_days > 0
                    or new_etc is not None or bool(new_milestones) or bool(new_payment_plan)
                )
                if has_any_baseline_info:
                    budget_changed = cur_bl is not None and abs(new_target_cost - cur_bl.total_target_cost) > 0.01
                    duration_changed = cur_bl is not None and new_planned_days != cur_bl.planned_duration_days
                    if cur_bl is None or budget_changed or duration_changed:
                        reason_parts = [f"Excel 导入（{filename}，截止 {as_of_str}）"]
                        if budget_changed and cur_bl:
                            reason_parts.append(f"目标成本 {cur_bl.total_target_cost:,.0f}→{new_target_cost:,.0f}")
                        if duration_changed and cur_bl:
                            reason_parts.append(f"计划工期 {cur_bl.planned_duration_days}→{new_planned_days}天")
                        BaselineRepo.create_version(
                            conn,
                            BaselinePlan(
                                id=None,
                                project_id=pid,
                                version=0,
                                is_current=True,
                                labor_budget=0.0,
                                subcontract_budget=0.0,
                                procurement_budget=0.0,
                                travel_special_budget=0.0,
                                indirect_tax_budget=0.0,
                                total_target_cost=new_target_cost,
                                planned_duration_days=new_planned_days,
                                actual_elapsed_days=new_elapsed_days,
                                etc_cost=new_etc,
                                cost_items=new_cost_items,
                                milestones=new_milestones,
                                payment_plan=new_payment_plan,
                                change_reason="；".join(reason_parts),
                                created_by=operator,
                                source_meta=src_meta,
                            ),
                            operator=operator,
                        )
                    else:
                        # 仅更新进度、ETC、里程碑与回款计划，不产生无意义的基线版本
                        BaselineRepo.update_progress(
                            conn,
                            int(cur_bl.id),  # type: ignore[arg-type]
                            new_elapsed_days,
                            new_etc,
                            new_milestones,
                            operator=operator,
                            reason=f"Excel 更新进度与里程碑（{filename}，截止 {as_of_str}）",
                            source_meta=src_meta,
                        )
                        if pdata["payment_plan"]:
                            import json as _json
                            conn.execute(
                                "UPDATE baseline_plans SET payment_plan_json = ? WHERE id = ?",
                                (_json.dumps(new_payment_plan, ensure_ascii=False), cur_bl.id),
                            )

                # 台账入库（区分累计口径防重复累加 vs 明细流水去重）
                to_insert: List[CostAndCashLedger] = []
                # (a) 来自预算与实际明细表的累计成本项
                for item in pdata["actual_cost_items"]:
                    to_insert.append(CostAndCashLedger(
                        id=None, project_id=pid, entry_type="实际成本", category=item["category"],
                        amount=item["amount"], occurred_date=item["occurred_date"],
                        description=f"Excel 累计实际成本（{filename}）", operator=operator,
                        import_batch_id=batch_id, amount_scope="cumulative", source_ref=item["source_ref"],
                    ))
                # (b) 若无分项实际成本，但总表有累计实际成本
                if not pdata["actual_cost_items"] and sdata.get("actual_cost", 0) > 0:
                    to_insert.append(CostAndCashLedger(
                        id=None, project_id=pid, entry_type="实际成本", category="总表汇总成本",
                        amount=float(sdata["actual_cost"]), occurred_date=as_of_str,
                        description=f"Excel 总表累计实际成本（{filename}）", operator=operator,
                        import_batch_id=batch_id, amount_scope="cumulative", source_ref=sdata.get("_source_ref", ""),
                    ))
                # (c) 总表累计确认收入 / 现金支出 / 回款（若无回款明细表）
                if sdata.get("recognized_revenue", 0) > 0:
                    to_insert.append(CostAndCashLedger(
                        id=None, project_id=pid, entry_type="收入确认", category="阶段结算",
                        amount=float(sdata["recognized_revenue"]), occurred_date=as_of_str,
                        description=f"Excel 总表累计确认收入（{filename}）", operator=operator,
                        import_batch_id=batch_id, amount_scope="cumulative", source_ref=sdata.get("_source_ref", ""),
                    ))
                if sdata.get("cash_outflow", 0) > 0:
                    to_insert.append(CostAndCashLedger(
                        id=None, project_id=pid, entry_type="现金支出", category="累计现金支出",
                        amount=float(sdata["cash_outflow"]), occurred_date=as_of_str,
                        description=f"Excel 总表累计现金支出（{filename}）", operator=operator,
                        import_batch_id=batch_id, amount_scope="cumulative", source_ref=sdata.get("_source_ref", ""),
                    ))
                has_receipt_ledgers = any(x["entry_type"] == "回款到账" for x in pdata["ledgers"])
                if not has_receipt_ledgers and sdata.get("received_amount", 0) > 0:
                    to_insert.append(CostAndCashLedger(
                        id=None, project_id=pid, entry_type="回款到账", category="合同回款",
                        amount=float(sdata["received_amount"]), occurred_date=as_of_str,
                        description=f"Excel 总表累计回款（{filename}）", operator=operator,
                        import_batch_id=batch_id, amount_scope="cumulative", source_ref=sdata.get("_source_ref", ""),
                    ))
                # (d) 明细流水或回款计划表中的实收记录
                for litem in pdata["ledgers"]:
                    l_scope = "cumulative" if (scope == "cumulative" and litem["entry_type"] != "回款到账") else scope
                    # 回款计划表按节点导入的实收金额本质上也是截至该日期的累计已收金额，覆盖上期同口径避免重复累加
                    if "回款计划表导入" in litem.get("description", ""):
                        l_scope = "cumulative"
                    to_insert.append(CostAndCashLedger(
                        id=None, project_id=pid, entry_type=litem["entry_type"], category=litem["category"],
                        amount=litem["amount"], occurred_date=litem["occurred_date"],
                        payment_milestone=litem.get("payment_milestone", ""),
                        description=litem.get("description", ""), operator=operator,
                        import_batch_id=batch_id, amount_scope=l_scope, source_ref=litem.get("source_ref", ""),
                    ))

                # 清理同项目上期 cumulative 口径记录（避免重复累计！）
                cum_types = list({x.entry_type for x in to_insert if x.amount_scope == "cumulative"})
                if cum_types:
                    LedgerRepo.delete_cumulative_for_project(conn, pid, cum_types)

                # 对 transaction/period 流水做幂等去重
                existing_ledgers = LedgerRepo.list_by_project(conn, pid)
                existing_sigs = {
                    (x.entry_type, x.category, round(x.amount, 2), x.occurred_date, x.payment_milestone, x.description)
                    for x in existing_ledgers
                }
                for entry in to_insert:
                    sig = (entry.entry_type, entry.category, round(entry.amount, 2), entry.occurred_date, entry.payment_milestone, entry.description)
                    if entry.amount_scope != "cumulative" and sig in existing_sigs:
                        continue
                    LedgerRepo.create(conn, entry, operator=operator)
                    existing_sigs.add(sig)

                # 保存可复用字段映射配置（按项目 ID + 按表头指纹）
                ImportRepo.upsert_mapping_profile(conn, f"project:{pid}", pid, cfg_by_sheet, amount_unit, scope)
            ImportRepo.upsert_mapping_profile(conn, draft["header_fingerprint"], None, cfg_by_sheet, amount_unit, scope)

            # 更新 batch 的 project_ids
            import json as _json
            conn.execute(
                "UPDATE import_batches SET project_ids_json = ?, summary_json = ? WHERE id = ?",
                (
                    _json.dumps(imported_project_ids),
                    _json.dumps({"created": created_count, "updated": updated_count, "note": note}, ensure_ascii=False),
                    batch_id,
                ),
            )

        # 3. 为每个导入/更新的项目自动固化一期经营体检快照，并计算与上期的跨期对比
        results: List[Dict[str, Any]] = []
        for pid in imported_project_ids:
            snap = self.queries.create_project_snapshot(
                pid,
                snapshot_date=as_of_str,
                import_batch_id=batch_id,
                amount_scope=scope,
                note=note or f"Excel 导入：{filename}",
                operator=operator,
            )
            diff_bundle = self.queries.get_project_snapshots_and_diff(pid)
            results.append({
                "project_id": pid,
                "project_code": diff_bundle["project_code"],
                "project_name": diff_bundle["project_name"],
                "snapshot_id": snap["id"],
                "snapshot_date": snap["snapshot_date"],
                "overall_alert_level": snap["metrics"]["overall_alert_level"],
                "findings_count": len(snap["findings"]),
                "data_gaps_count": len(snap["data_gaps"]),
                "comparison": diff_bundle["comparison"],
            })

        # 清理一次性草稿
        self._drafts.pop(draft_token, None)

        return {
            "import_batch_id": batch_id,
            "filename": filename,
            "data_as_of": as_of_str,
            "created_count": created_count,
            "updated_count": updated_count,
            "projects": results,
        }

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
