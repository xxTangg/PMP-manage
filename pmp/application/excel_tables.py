"""制度 Excel 工作表的表头、单位与表单元信息识别。"""

from __future__ import annotations

import math
import re
import unicodedata
from calendar import monthrange
from datetime import date
from typing import Any, Dict, List

from pmp.domain.rules import _parse_date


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
    "etc_cost": ["剩余完工成本", "预计剩余成本", "ETC", "剩余完工成本(ETC)", "剩余预算", "尚需成本"],
    "recognized_revenue": ["累计确认收入", "确认收入", "已确认收入", "收入确认"],
    "received_amount": ["累计回款", "已回款", "回款金额", "实收金额", "累计实收"],
    "cash_outflow": ["累计现金支出", "现金支出", "实际付款", "累计付款"],
    "planned_duration_days": ["计划工期", "计划工期(天)", "计划天数", "合同工期"],
    "actual_elapsed_days": ["实际已耗工期", "已耗工期", "实际工期", "已执行天数", "当前工期(天)"],
    "status": ["项目状态", "当前状态", "阶段", "状态"],
    "data_as_of": ["统计日期", "数据截止日", "截止日期", "统计截止日", "报告日期"],
    "satisfaction_score": ["客户满意度", "满意度得分", "满意度"],
    "program_group": ["关联项目群", "项目群", "项目群名称", "合并项目群"],
}

BUDGET_HEADER_SYNONYMS: Dict[str, List[str]] = {
    "project_code": ["项目编号", "编号"],
    "project_name": ["项目名称", "项目"],
    "category": ["成本科目", "费用科目", "科目名称", "预算科目", "科目", "费用类别"],
    "budget_amount": ["目标预算", "预算金额", "目标成本", "计划预算", "预算(元)", "预算(万)", "预算"],
    "actual_amount": ["实际成本", "已发生成本", "实际支出", "实际(元)", "实际(万)", "实际"],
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
    "payment_node_id": ["回款节点编号", "付款节点编号", "payment_node_id"],
    "planned_date": ["计划回款日期", "应收日期", "计划日期", "约定付款日", "planned_date"],
    "amount": ["计划回款金额", "应收金额", "计划金额", "节点金额"],
    "received_amount": ["实际回款金额", "已回款金额", "实收金额", "已收金额", "回款金额"],
    "received_date": ["实际回款日期", "到账日期", "实收日期", "回款日期"],
}

ACCOUNTING_HEADERS = ["入账状态", "核算状态", "财务入账状态", "入账口径"]
CONTRACT_NUMBER_HEADERS = ["合同编号", "合同号", "对应合同号", "补充协议编号", "协议编号"]
SERVICE_PERIOD_HEADERS = ["业务归属期", "所属月份", "归属月份", "归属期间", "所属期间"]
RECONCILIATION_HEADERS = ["核销状态", "到账状态", "对账核销状态"]
LEDGER_HEADER_SYNONYMS.update({
    "accounting_status": ACCOUNTING_HEADERS, "contract_no": CONTRACT_NUMBER_HEADERS,
    "service_period": SERVICE_PERIOD_HEADERS, "reconciliation_status": RECONCILIATION_HEADERS,
    "amount_scope": ["口径", "统计口径", "金额口径", "amount_scope"],
    "counterparty": ["往来方", "对方单位", "供应商", "客户", "counterparty"],
    "voucher_no": ["凭证号", "单据号", "财务凭证号", "voucher_no"],
})
BUDGET_HEADER_SYNONYMS.update({
    "accounting_status": ACCOUNTING_HEADERS, "contract_no": CONTRACT_NUMBER_HEADERS,
    "occurred_date": ["发生日期", "成本发生日期", "记账日期"],
    "service_period": SERVICE_PERIOD_HEADERS,
})
SUMMARY_HEADER_SYNONYMS.update({
    "formal_initiation_date": ["正式立项日期", "立项批准日期", "立项日期"],
    "bid_budget": ["投标预算", "投标概算", "概算金额", "客户预算/项目概算"],
    "contract_amount_excl_tax": ["不含税合同额", "不含税合同金额", "合同金额(不含税)", "项目收入(不含税)"],
    "contract_signed_date": ["合同签订日", "合同签订日期", "合同签订时间", "签订日期", "ATP"],
    "start_date": ["启动日期", "开始日期", "开工日期", "计划开工日期"],
    "end_date": ["结束日期", "完成日期", "完工日期", "计划完工日期"],
    "planned_months": ["计划工期(月)"],
})
SUMMARY_HEADER_SYNONYMS["contract_amount"] += ["合同金额(含税)", "项目收入(含税)"]
SUMMARY_HEADER_SYNONYMS["target_cost"] += ["项目成本(含税)"]
SUMMARY_HEADER_SYNONYMS["project_manager"] += ["项目负责人"]
SUMMARY_HEADER_SYNONYMS["data_as_of"] += ["统计年月", "填报日期"]
BUDGET_HEADER_SYNONYMS.update({
    "period_plan_amount": ["本期计划", "本月计划", "当期计划"],
    "period_actual_amount": ["本期实际", "本月实际", "当期实际"],
    "cumulative_actual_amount": ["累计实际", "累计实际成本", "累计发生成本"],
})
MILESTONE_HEADER_SYNONYMS.update({
    "stage": ["阶段", "项目阶段", "阶段名称"],
    "task_name": ["任务名称", "任务"],
    "owner": ["责任人", "负责人", "任务负责人"],
    "planned_start": ["计划开始", "计划开始时间", "计划开始日期"],
    "actual_start": ["实际开始", "实际开始时间", "实际开始日期"],
    "progress_pct": ["完成进度", "完成进度%", "进度", "进度%"],
    "planned_person_days": ["计划人天", "计划人日"],
    "is_final_acceptance": ["是否终验", "终验里程碑", "最终验收节点"],
})
MILESTONE_HEADER_SYNONYMS["name"].remove("阶段名称")
MILESTONE_HEADER_SYNONYMS["planned_end"] += ["计划完成", "计划结束", "计划结束时间", "计划结束日期"]
MILESTONE_HEADER_SYNONYMS["actual_end"] += ["实际完成", "实际结束", "实际结束时间"]
PAYMENT_HEADER_SYNONYMS["planned_date"] += ["计划回款时间"]
PAYMENT_HEADER_SYNONYMS.update({
    "invoiced_amount": ["开票金额", "开票金额(含税)", "已开票金额", "已开票额"],
    "invoice_date": ["开票日期", "开票时间"],
    "overdue_reason": ["逾期说明", "逾期原因"],
    "collection_measures": ["措施", "催收措施", "回款措施"],
    "payment_status": ["回款状态"],
    "payment_condition": ["付款条件", "回款条件", "收款条件", "支付条件"],
    "precondition_milestone": ["前置里程碑", "前置里程碑/验收节点", "前置验收节点", "验收节点", "前置节点", "付款前置节点"],
    "contract_no": CONTRACT_NUMBER_HEADERS, "accounting_status": ACCOUNTING_HEADERS,
    "reconciliation_status": RECONCILIATION_HEADERS,
})
PROJECT_KEYS = {"project_code": ["项目编号", "项目代码"], "project_name": ["项目名称", "项目"]}
ROLE_SYNONYMS = {
    "contracts": {**PROJECT_KEYS, "contract_no": CONTRACT_NUMBER_HEADERS,
        "contract_type": ["合同类型", "协议类型"],
        "title": ["合同名称", "协议名称"], "counterparty": ["甲方", "对方单位", "客户名称"],
        "amount": SUMMARY_HEADER_SYNONYMS["contract_amount"] + ["协议金额", "补充协议金额"],
        "amount_excl_tax": SUMMARY_HEADER_SYNONYMS["contract_amount_excl_tax"],
        "signed_date": SUMMARY_HEADER_SYNONYMS["contract_signed_date"] + ["签署日期"],
        "effective_date": ["生效日期", "合同生效日"], "status": ["合同状态", "生效状态"],
        "payment_terms_summary": PAYMENT_HEADER_SYNONYMS["payment_condition"],
        "oa_ref": ["OA单号", "审批单号", "外部单号"],
    },
    "project_summary": SUMMARY_HEADER_SYNONYMS,
    "budget_cost": BUDGET_HEADER_SYNONYMS,
    "cost_plan": {**PROJECT_KEYS, "category": BUDGET_HEADER_SYNONYMS["category"],
                  "target_cost": ["目标成本", "目标预算", "预算金额"]},
    "milestones": MILESTONE_HEADER_SYNONYMS,
    "revenue_ledger": {**PROJECT_KEYS,
        "stage": ["阶段/里程碑", "阶段", "里程碑"],
        "recognition_method": ["确收方式", "确认方式"],
        "contract_item_amount": ["合同该项金额", "合同该项金额(含税)"],
        "period_recognized": ["本期应确认", "本期确认"],
        "cumulative_recognized": ["累计已确认", "累计确认收入"],
        "recognition_pct": ["确认进度", "确认进度(%)", "确认进度%"],
        "accounting_status": ACCOUNTING_HEADERS, "contract_no": CONTRACT_NUMBER_HEADERS,
        "remark": ["备注"],
    },
    "process_settlement": {**PROJECT_KEYS,
        "stage_name": ["结算阶段", "阶段"],
        "settlement_period": ["结算期间", "结算期"],
        "submitted_amount": ["申报结算金额", "申报金额"],
        "approved_amount": ["审核确认金额", "审定金额"],
        "deducted_amount": ["审减金额"],
        "settlement_date": ["结算日期", "结算时间"],
        "remark": ["备注", "说明"],
    },
    "labor_allocation": {**PROJECT_KEYS,
        "employee_name": ["姓名", "人员姓名", "员工姓名"],
        "role_name": ["岗位", "角色"],
        "staff_type": ["人员类别", "用工类型", "人员类型"],
        "allocation_month": ["分摊年月", "月份", "统计年月"],
        "fill_date": ["填报日期", "日期", "工作日期"],
        "work_content": ["具体工作内容", "工作内容"],
        "hours": ["填报工时", "填报工时(h)", "分摊工时", "投入工时", "工时(h)", "工时"],
        "person_days": ["投入人天", "实际人天", "人天"],
        "monthly_labor_cost": ["月人工成本"],
        "allocation_ratio_pct": ["分摊比例", "分摊比例%"],
        "allocated_amount": ["分摊金额", "分摊成本"],
        "dual_signed": ["双签状态", "是否双签", "已双签", "项目管理部与经营管理部双签"],
        "submission_date": ["报送日期", "提交日期", "双签报送日期", "双签日期"],
    },
    "payment_plan": PAYMENT_HEADER_SYNONYMS,
    "ledger": LEDGER_HEADER_SYNONYMS,
    "invoice_tracking": {**PROJECT_KEYS,
        "invoice_no": ["发票号", "发票号码", "发票编号", "invoice_no"],
        "payment_milestone": ["对应回款节点", "回款节点", "节点名称", "款项名称"],
        "invoice_date": ["开票日期", "开票时间", "开票日"],
        "amount": ["开票金额", "发票金额", "金额", "金额(元)", "金额(万)", "金额(万元)"],
        "customer_recipient": ["客户接收人", "接收人", "收票人", "客户对接人"],
        "customer_flow_status": ["客户流转状态", "流转状态", "发票状态", "审批状态"],
        "follow_up_owner": ["跟进人", "内部跟进人", "催收跟进人", "负责人"],
        "status_updated_at": ["状态更新日期", "状态更新时间"],
        "note": ["备注", "说明", "卡点说明"],
    },
}

META_FIELDS = {
    "project_name" if key == "name" else key: SUMMARY_HEADER_SYNONYMS[key]
    for key in (
        "project_code", "name", "contract_amount", "contract_amount_excl_tax", "contract_signed_date",
        "start_date", "end_date", "planned_months", "planned_duration_days", "target_cost",
        "bid_budget", "data_as_of", "project_manager", "business_type", "branch", "customer_name",
        "program_group",
    )
}
META_FIELDS["project_code"] = ["项目编号", "项目代码", "立项编号"]
META_FIELDS["project_name"] = ["项目名称", "项目名"]
META_FIELDS["allocation_month"] = ["分摊年月"]
META_FIELDS["total_hours"] = ["分摊工时"]

def _parse_number(val: Any, unit_multiplier: float = 1.0) -> Optional[float]:
    if val is None:
        return None
    if isinstance(val, (int, float)):
        return round(float(val) * unit_multiplier, 2) if math.isfinite(val) else None
    s = unicodedata.normalize("NFKC", str(val)).strip()
    if not s or s in ("-", "--", "N/A", "无", "空"):
        return None
    # 检测单元格自带“万”单位
    local_mult = 10000.0 if "万" in s else 1.0 if "元" in s else unit_multiplier
    s_clean = re.sub(r"[¥￥,，元万元%\s]", "", s)
    try:
        parsed = float(s_clean) * local_mult
        return round(parsed, 2) if math.isfinite(parsed) else None
    except ValueError:
        return None


def _parse_raw_float(val: Any) -> Optional[float]:
    if val is None:
        return None
    if isinstance(val, (int, float)):
        return float(val) if math.isfinite(val) else None
    s = re.sub(r"[%,，\s天元万]", "", unicodedata.normalize("NFKC", str(val)).strip())
    if not s or s in ("-", "--", "N/A"):
        return None
    try:
        parsed = float(s)
        return parsed if math.isfinite(parsed) else None
    except ValueError:
        return None



def _norm_header(value: Any) -> str:
    text = re.sub(r"\s+", "", unicodedata.normalize("NFKC", str(value or ""))).rstrip(":")
    text = re.sub(r"\((?:单位:)?(?:万元|万|元|天|%)\)$", "", text)
    return text.casefold()


def _period_key(value: Any) -> str:
    text = _norm_header(value)
    if re.fullmatch(r"atp(?:\+\d{1,3})?", text):
        return text.upper()
    match = re.fullmatch(r"(\d{4})[-/.年](\d{1,2})(?:月)?", text)
    if match and 1 <= int(match[2]) <= 12:
        return f"{match[1]}-{int(match[2]):02d}"
    return ""


def _period_header(value: Any) -> str:
    key = _period_key(value)
    if key:
        return key
    day = _parse_date(value)
    return day.isoformat()[:7] if day else ""


def _stat_date(value: Any) -> str:
    month = _period_key(value)
    if month and not month.startswith("ATP"):
        year, number = map(int, month.split("-"))
        if year > 0:
            return date(year, number, monthrange(year, number)[1]).isoformat()
    parsed = _parse_date(value)
    if parsed:
        return parsed.isoformat()
    match = re.fullmatch(r"(\d{4})年(\d{1,2})月(\d{1,2})日", str(value or "").strip())
    parsed = _parse_date("-".join(match.groups())) if match else None
    return parsed.isoformat() if parsed else ""


def match_headers(headers: list[str], role: str) -> dict[str, str]:
    by_name = {_norm_header(header): header for header in headers}
    mapping = {}
    used = set()
    for key, aliases in ROLE_SYNONYMS.get(role, {}).items():
        for alias in (key, *aliases):
            header = by_name.get(_norm_header(alias))
            if header and header not in used:
                mapping[key] = header
                used.add(header)
                break
    if role == "cost_plan":
        mapping.update({period: header for header in headers if (period := _period_header(header))})
    return mapping


def _classify_sheet(name: str, headers: list[str]) -> str:
    mappings = {role: match_headers(headers, role) for role in ROLE_SYNONYMS}
    if "category" in mappings["cost_plan"] and any(_period_header(value) for value in headers):
        return "cost_plan"
    if "stage_name" in mappings["process_settlement"] and (
        {"submitted_amount", "approved_amount", "deducted_amount"} & mappings["process_settlement"].keys()
    ):
        return "process_settlement"
    labor = mappings["labor_allocation"]
    if "employee_name" in labor and ({"allocated_amount", "allocation_ratio_pct", "hours"} & labor.keys()):
        return "labor_allocation"
    inv = mappings["invoice_tracking"]
    if "invoice_no" in inv and ({"invoice_date", "customer_flow_status", "amount", "customer_recipient"} & inv.keys() or "发票" in name):
        return "invoice_tracking"
    if "entry_type" in mappings["ledger"] and "amount" in mappings["ledger"]:
        return "ledger"
    if "stage" in mappings["revenue_ledger"] and (
        {"period_recognized", "cumulative_recognized"} & mappings["revenue_ledger"].keys()
    ):
        return "revenue_ledger"
    if "name" in mappings["payment_plan"] and (
        {"planned_date", "amount", "invoiced_amount", "received_amount", "payment_condition", "precondition_milestone"} & mappings["payment_plan"].keys()
    ):
        return "payment_plan"
    if {"name", "stage", "task_name"} & mappings["milestones"].keys() and (
        {"planned_end", "planned_start", "actual_end", "progress_pct"} & mappings["milestones"].keys()
    ):
        return "milestones"
    if "category" in mappings["budget_cost"] and len(mappings["budget_cost"].keys() - PROJECT_KEYS.keys()) > 1:
        return "budget_cost"
    contracts = mappings["contracts"]
    if "contract_no" in contracts and (contracts.keys() - PROJECT_KEYS.keys() - {"contract_no"} or "合同" in name or "协议" in name):
        return "contracts"
    if {"project_code", "name"} <= mappings["project_summary"].keys() or "经营总表" in name:
        return "project_summary"
    if "amount" in mappings["ledger"] and ("流水" in name or "category" in mappings["ledger"]):
        return "ledger"
    return "ignore"


def _meta_pairs(row: list[Any]) -> dict[str, Any]:
    aliases = {_norm_header(alias): key for key, names in META_FIELDS.items() for alias in names}
    known = {
        _norm_header(alias) for fields in ROLE_SYNONYMS.values()
        for key, names in fields.items() for alias in (key, *names)
    } | set(aliases)
    cells = [value for value in row if value is not None and str(value).strip()]
    result = {}
    for index, cell in enumerate(cells):
        label, _, inline = unicodedata.normalize("NFKC", str(cell)).partition(":")
        key = aliases.get(_norm_header(label))
        following = cells[index + 1] if index + 1 < len(cells) else None
        if key and inline.strip():
            result[key] = inline.strip()
        elif (
            key and following is not None
            and _norm_header(re.split(r"[:：]", str(following), maxsplit=1)[0]) not in known
            and (key not in ("target_cost", "contract_amount") or not _period_header(following))
        ):
            result[key] = following
    allocation = result.get("allocation_month")
    if allocation and str(allocation).isdigit() and len(str(allocation)) == 4:
        text = " ".join(str(cell) for cell in cells)
        if match := re.search(r"分摊年月\s*[:：]?\s*(\d{4})\s*年?\s*[-/.]?\s*(\d{1,2})\s*月", text):
            result["allocation_month"] = f"{match[1]}-{match[2]}"
    return result


def _attachment_hint(role: str, name: str, mapping: dict[str, str]) -> str:
    attachments = {"cost_plan": 8, "revenue_ledger": 14, "process_settlement": 16}
    if role == "labor_allocation":
        attachments[role] = labor_attachment(mapping)
    if role == "milestones" and ("task_name" in mapping or "stage" in mapping or "进度台账" in name):
        attachments[role] = 11 if "task_name" in mapping or "progress_pct" in mapping else 6
    if role == "budget_cost":
        if cost_ledger_attachment(mapping, name):
            attachments[role] = 13
        elif "预算编制" in name or "附件5" in name:
            attachments[role] = 5
    if role == "payment_plan" and "invoiced_amount" in mapping:
        attachments[role] = 15
    if role == "project_summary" and "立项申请" in name:
        attachments[role] = 4
    number = attachments.get(role)
    return f"识别为附件 {number}" if number else ""


def labor_attachment(mapping: dict) -> int:
    return 9 if {"allocated_amount", "allocation_ratio_pct", "monthly_labor_cost"} & mapping.keys() else 12


def cost_ledger_attachment(mapping: dict, name: str) -> bool:
    return bool(
        {"period_plan_amount", "period_actual_amount", "cumulative_actual_amount"} & mapping.keys()
        or re.search(r"附件\s*13\b|项目(?:实际)?成本台账", name)
    )


def detect_scope(headers: list[str], sheet_name: str) -> str:
    joined = sheet_name + " " + " ".join(headers)
    if "累计" in joined:
        return "cumulative"
    if any(word in joined for word in ("本期", "本月", "当期")):
        return "period"
    if any(word in joined for word in ("流水", "明细", "发生日期", "凭证")):
        return "transaction"
    return "cumulative"


def extract_sheet(sheet_name: str, rows: list[list[Any]]) -> dict[str, Any]:
    """定位数据表头，保留原始行号，以及在表头之前填写的项目信息。"""
    title = sheet_name + " " + " ".join(str(cell) for row in rows[:3] for cell in row if cell)
    form = "项目立项申请单" in title and any(_meta_pairs(row) for row in rows[:15])
    known = {_norm_header(alias) for fields in ROLE_SYNONYMS.values() for key, names in fields.items() for alias in (key, *names)}
    known.add("序号")
    candidates = []
    fallback = None
    for index, row in enumerate(rows[:15]):
        values = [cell for cell in row if cell is not None and str(cell).strip()]
        if len(values) < 2:
            continue
        if fallback is None:
            fallback = index
        if _meta_pairs(row):
            continue
        score = sum(_norm_header(cell) in known or bool(_period_header(cell)) for cell in values)
        if score >= 2:
            candidates.append((score, -index))
    index = -max(candidates)[1] if candidates else fallback
    if form:
        index = None

    headers = []
    records = []
    if index is not None:
        for col, value in enumerate(rows[index], 1):
            header = str(value or "").strip() or f"列{col}"
            headers.append(header if header not in headers else f"{header} [{col}]")
        for row_num, row in enumerate(rows[index + 1:], index + 2):
            first = next((str(cell).strip() for cell in row if cell is not None and str(cell).strip()), "")
            if not first or re.match(r"^(项目经理|部门负责人|项目管理部|注|说明)[^：:]*[：:]|^(审核意见|成本预警)", first):
                continue
            records.append((row_num, dict(zip(headers, row))))

    meta = {}
    for row in rows[:index] if index is not None else rows:
        meta.update(_meta_pairs(row))
    if month := _stat_date(meta.get("allocation_month")):
        meta["allocation_month"] = month[:7]
    if "total_hours" in meta:
        meta["total_hours"] = _parse_raw_float(meta["total_hours"])
    as_of = _stat_date(meta.get("data_as_of") or meta.get("allocation_month"))
    if as_of:
        meta["data_as_of"] = as_of
        meta["stat_month"] = as_of[:7]
    elif "data_as_of" in meta:
        del meta["data_as_of"]
    for key in ("contract_signed_date", "start_date", "end_date"):
        if key in meta:
            meta[key] = _stat_date(meta[key])
    for key, output in (("start_date", "planned_start"), ("end_date", "planned_end")):
        if meta.get(key):
            meta[output] = meta[key]
    unit_text = unicodedata.normalize("NFKC", " ".join(
        str(cell) for row in (rows[:index + 1] if index is not None else rows) for cell in row if cell
    ))
    unit = "万元" if re.search(r"万元|\(万\)", unit_text) else (
        "元" if re.search(r"\(元\)|单位\s*:\s*元", unit_text) else ""
    )
    role = "project_summary" if form else _classify_sheet(title, headers)
    mapping = match_headers(headers, role)
    return {
        "sheet_name": sheet_name, "header_row": index + 1 if index is not None else 0,
        "role": role, "headers": headers, "records": records, "mapping": mapping,
        "sheet_meta": meta, "amount_unit": unit, "attachment_hint": _attachment_hint(role, title, mapping),
    }


# ---------------------------------------------------------------------------
# 极简盘账 14 列 3 分区《项目盘账表》表头定义与智能列匹配（兼容旧 12/13 列）
# ---------------------------------------------------------------------------

PILOT_SHEET_NAME = "项目盘账表"

PILOT_HEADERS: List[str] = [
    # 项目底盘区（列 0-4）
    "项目名称",
    "客户/甲方",
    "负责人",
    "合同金额(万)",
    "目标成本/预算(万)",
    # 本年发生区（列 5-9）
    "统计年度",
    "本年人工(万)",
    "本年外协(万)",
    "本年采购及其他(万)",
    "本年回款(万)",
    # 当前收口区（列 10-13）
    "当前状态",
    "预计还要花(万)",
    "计划完工/验收日",
    "卡点/备注",
]

PILOT_HEADER_SYNONYMS: Dict[str, List[str]] = {
    "name": ["项目名称", "项目名", "名称", "项目"],
    "customer_name": ["客户/甲方", "甲方", "甲方单位", "客户名称", "客户"],
    "owner": ["负责人", "项目经理", "项目负责人", "PM"],
    "contract_amount": ["合同金额(万)", "合同金额", "合同额(万)", "合同额", "合同金额(万元)", "签约金额"],
    "target_cost": ["目标成本/预算(万)", "目标成本", "预算(万)", "预算成本", "目标预算", "目标成本(万)"],
    "fiscal_year": ["统计年度", "年度", "年份", "归属年度", "财年"],
    "labor_cost": ["本年人工(万)", "本年人工", "总人工成本(万)", "总人工成本", "人工成本(万)", "人工成本", "自有员工成本", "总人工"],
    "subcontract_cost": ["本年外协(万)", "本年外协", "外协/分包成本(万)", "外协/分包成本", "外协成本", "分包成本", "外协服务费", "外协"],
    "procurement_cost": ["本年采购及其他(万)", "本年采购及其他", "采购及其他费(万)", "采购及其他费", "采购成本", "软硬件采购/租赁费", "采购费", "采购及其他"],
    "received_amount": ["本年回款(万)", "本年回款", "当年回款(万)", "当年回款", "累计已回款(万)", "累计已回款", "已回款(万)", "已回款", "累计回款", "累计实收"],
    "pilot_status": ["当前状态", "项目状态", "状态", "阶段"],
    "etc_cost": ["预计还要花(万)", "预计还要花", "剩余完工成本", "预计剩余成本", "ETC", "还要花"],
    "planned_end_date": ["计划完工/验收日", "计划完工日", "计划验收日", "计划完工日期", "计划完成日期", "完工日期"],
    "note": ["卡点/备注", "备注", "卡点", "卡点说明", "说明"],
    # 兼容：仅提供总投入未拆三项
    "total_cost_fallback": ["累计已投入(万)", "累计已投入", "累计实际成本", "实际成本", "总投入(万)", "总投入"],
}


def match_pilot_headers(headers: List[str]) -> Dict[str, int]:
    """将输入表头（含同义词）映射为列索引，支持 14 列 3 分区、旧 12/13 列及总投入兼容列。"""
    norm_to_idx: Dict[str, int] = {}
    for idx, h in enumerate(headers):
        key = _norm_header(h)
        if key and key not in norm_to_idx:
            norm_to_idx[key] = idx
    mapping: Dict[str, int] = {}
    used: set[int] = set()
    for field_key, aliases in PILOT_HEADER_SYNONYMS.items():
        for alias in (field_key, *aliases):
            idx = norm_to_idx.get(_norm_header(alias))
            if idx is not None and idx not in used:
                mapping[field_key] = idx
                used.add(idx)
                break
    return mapping

