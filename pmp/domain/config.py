"""《销售项目管理办法》(版次:1) 制度常量、9类业务、规模分级线、11项成本科目与预警阈值配置。"""

from __future__ import annotations

import re
import unicodedata
from typing import Dict, List, Tuple

# 第二条 & 第三条(四)：9 类业务类型（原文 1:1）
BUSINESS_TYPES: List[str] = [
    "软件销售类项目",
    "软件技术类项目",
    "网络安全类项目",
    "咨询服务类项目",
    "系统集成类项目",
    "算力服务类项目",
    "设备销售类项目",
    "系统运维项目",
    "定向任务项目",
]

# 各业务类型默认行业毛利控制线 (%)（第五条参考基线，可在项目上覆盖）
DEFAULT_MARGIN_BY_BUSINESS_TYPE: Dict[str, float] = {
    "软件销售类项目": 35.0,
    "软件技术类项目": 25.0,
    "网络安全类项目": 25.0,
    "咨询服务类项目": 30.0,
    "系统集成类项目": 18.0,
    "算力服务类项目": 20.0,
    "设备销售类项目": 12.0,
    "系统运维项目": 22.0,
    "定向任务项目": 10.0,
}

BUSINESS_TYPE_SYNONYMS = {
    "软件研发类项目": "软件技术类项目",
    "软件研发": "软件技术类项目",
    "软件开发": "软件技术类项目",
    "智能化工程类项目": "系统集成类项目",
    "智能化工程": "系统集成类项目",
    "智慧园区集成": "系统集成类项目",
    "运维服务": "系统运维项目",
    "安全测评": "网络安全类项目",
    "等保": "网络安全类项目",
    "硬件销售": "设备销售类项目",
}


def normalize_business_type(raw: str) -> tuple[str, bool, str]:
    name = "".join(unicodedata.normalize("NFKC", raw).split())
    if name in BUSINESS_TYPES:
        return name, True, ""
    matched = BUSINESS_TYPE_SYNONYMS.get(name)
    canonical = matched or "系统集成类项目"
    rate = DEFAULT_MARGIN_BY_BUSINESS_TYPE[canonical]
    if matched:
        message = f"业务类型「{raw}」已映射为「{canonical}」（默认毛利控制线 {rate:g}%）。"
    elif name:
        message = f"业务类型「{raw}」无法识别，暂按「{canonical}」（默认毛利控制线 {rate:g}%）归类，请在确认页核对。"
    else:
        message = ""
    return canonical, False, message


# 第三条(一)：项目来源（原文 1:1）
PROJECT_SOURCES: List[str] = ["母公司内项目", "集团内项目", "集团外项目"]

# 第三条(二)：决策属性
DECISION_TYPES: List[str] = ["战略性项目", "非战略性项目"]

# 第三条(三)：项目规模分级及金额划档线（元）
SCALE_LEVELS: List[str] = ["重大", "中型", "小型", "零星"]
SCALE_THRESHOLDS: List[Tuple[float, str]] = [
    (10_000_000.0, "重大"),  # ≥ 1000 万元
    (3_000_000.0, "中型"),   # 300 万 ~ 1000 万元
    (300_000.0, "小型"),     # 30 万 ~ 300 万元
    (0.0, "零星"),           # < 30 万元
]

# 第七条：正式立项依据类型
INITIATION_BASIS_TYPES: List[str] = ["生效合同", "中标通知书", "委托函"]

# 分支机构
BRANCHES: List[str] = ["华东分公司", "华北分公司", "华南分公司", "西南分公司", "总部直属"]

# 生命周期状态（第五条商机立项 → 第七条正式立项 → 第十二章验收/决算/关闭）
PROJECT_STATUSES: List[str] = [
    "商机筹备",
    "已立项执行",
    "验收中",
    "决算中",
    "已关闭",
    "已终止",
]

ALLOWED_STATUS_TRANSITIONS: Dict[str, List[str]] = {
    "商机筹备": ["已立项执行", "已终止"],
    "已立项执行": ["验收中", "决算中", "已终止"],
    "验收中": ["决算中", "已立项执行", "已终止"],
    "决算中": ["已关闭", "已终止"],
    "已关闭": [],
    "已终止": [],
}

RULE_ENGINE_VERSION = "3.0.0"
COST_LEDGER_EVIDENCE = "附件 13 实际成本"
DATED_CUMULATIVE_RECEIPT = "回款台账已列实际回款日"
UNDATED_RECEIPT = "回款台账未列实际回款日"
RISK_MEASURE_STATUSES = ("推进中", "按时", "滞后", "取消")
DATA_SOURCE_TRUST_LEVELS = ("填报数据", "项目管理部复核", "财资部确认")
DATA_STATUSES = ("已确认", "已填报待确认", "待核实", "数据不足", "数据冲突", "数据过期", "不适用")
RISK_LIFECYCLE_STATUSES = (
    "问题已发现",
    "待核实",
    "整改处理中",
    "整改措施已完成",
    "待独立复核",
    "经营风险仍存在",
    "经营风险已解除",
    "经授权接受风险",
    "经确认属于误判",
)
ACCOUNTING_STATUSES = ("已发生未入账", "已结算未入账", "财务已入账", "暂估")
EVIDENCE_STATUSES = ("已确认完成", "确认未完成", "缺少证据待核实", "特批豁免")
CONTRACT_TYPES = ("主合同", "补充协议", "分包合同")
CLUE_REVIEW_STATUSES = ("待核实", "已采纳", "已驳回")
CLUE_TYPES = (
    "付款条件",
    "验收标准",
    "管理承诺",
    "变更线索",
    "风险线索",
    "质量返工",
    "范围蔓延",
    "发票流转",
    "客户异动",
)
INVOICE_FLOW_STATUSES = (
    "未寄出",
    "已寄出待签收",
    "客户待入账",
    "客户审批中",
    "待付款",
    "已核销",
    "待确认",
)
RECONCILIATION_STATUSES = ("", "财务已核销", "业务已到账待核销")
AI_ATTENTION_LEVELS = ("立即干预", "重点观察", "业务常态降噪", "数据不足")
STAGNANT_SNAPSHOT_THRESHOLD = 2
CHURN_ALERT_PCT = 30.0
ENTITY_LINK_KINDS = ("hard_dependency", "observed_association", "rejected_association")
LINK_TRUST_STATES = ("已明确关联", "规则匹配", "疑似关联", "尚未关联", "存在冲突", "已明确驳回")
RELATION_SEMANTICS = ("verified_dependency", "temporal_sequence", "co_occurrence")
LINK_KIND_TO_TRUST_STATE = {
    "hard_dependency": "已明确关联",
    "observed_association": "疑似关联",
    "rejected_association": "已明确驳回",
}
TRUST_STATE_TO_LINK_KIND = {
    "已明确关联": "hard_dependency",
    "规则匹配": "observed_association",
    "疑似关联": "observed_association",
    "尚未关联": "observed_association",
    "存在冲突": "observed_association",
    "已明确驳回": "rejected_association",
}
TIMESHEET_MONTHLY_DEADLINE_DAY = 3
ACCEPTANCE_ARCHIVE_WORKDAYS = 10
TERMINAL_MILESTONE_MONTH_TIERS = ((6, "红"), (3, "橙"), (2, "黄"), (1, "蓝"))
DATA_STALE_DAYS = 30
UNMAPPED_COST_CATEGORY = "其他未归类成本"

ALERT_LEVELS: List[str] = ["蓝", "黄", "橙", "红"]
ALERT_SEVERITY: Dict[str, int] = {"未评估": -1, "蓝": 0, "黄": 1, "橙": 2, "红": 3}

# 第十七条 & 第四十四条：进度滞后四级预警阈值 (%) 及关键里程碑延期天数阈值
SCHEDULE_DELAY_YELLOW_PCT = 25.0
SCHEDULE_DELAY_ORANGE_PCT = 50.0
SCHEDULE_DELAY_RED_PCT = 75.0
MILESTONE_DELAY_YELLOW_DAYS = 30
MILESTONE_DELAY_ORANGE_DAYS = 60
MILESTONE_DELAY_RED_DAYS = 90

# 第三十七条 & 第四十四条：成本超支与毛利底线 (%)
COST_OVERRUN_ORANGE_PCT = 5.0
COST_OVERRUN_RED_PCT = 10.0
MARGIN_CRITICAL_FLOOR_PCT = 3.0  # 第四十四条三级成本风险：毛利率低于 3%

# 第十二条 & 第四十四条：变更分级比例阈值 (%)
CHANGE_IMPORTANT_PCT = 10.0
CHANGE_MAJOR_PCT = 20.0

# 第四十九条 & 第四十四条：回款逾期四级督办阈值（按自然月精确计算，不再用固定 30 天折算）
RECEIVABLE_OVERDUE_MONTH_TIERS: List[Tuple[int, str, str]] = [
    (9, "公司层面督办", "红"),
    (6, "项目管理部督办", "橙"),
    (3, "重点督办", "黄"),
    (1, "1个月提示", "蓝"),
]

# 第二十七条：分包项目借款最长天数
SUBCONTRACT_LOAN_MAX_DAYS = 90

# 附件 5 / 8 / 13：11 项标准成本科目（原文 1:1）
STANDARD_COST_ITEMS: List[Dict[str, str]] = [
    {"code": "1.1", "name": "自有员工成本", "group": "直接成本", "summary_field": "labor_budget"},
    {"code": "1.2", "name": "劳务派遣成本", "group": "直接成本", "summary_field": "labor_budget"},
    {"code": "1.3", "name": "外协服务费", "group": "直接成本", "summary_field": "subcontract_budget"},
    {"code": "1.4", "name": "软硬件采购/租赁费", "group": "直接成本", "summary_field": "procurement_budget"},
    {"code": "1.5", "name": "项目专项费用", "group": "直接成本", "summary_field": "travel_special_budget"},
    {"code": "1.6", "name": "其他直接费(差旅/招待/交通)", "group": "直接成本", "summary_field": "travel_special_budget"},
    {"code": "2.1", "name": "职能管理分摊成本", "group": "间接成本", "summary_field": "indirect_tax_budget"},
    {"code": "2.2", "name": "办公运营公摊成本", "group": "间接成本", "summary_field": "indirect_tax_budget"},
    {"code": "3.1", "name": "不可预见预备费", "group": "预备费", "summary_field": "indirect_tax_budget"},
    {"code": "4.1", "name": "专线费用", "group": "其他费用", "summary_field": "travel_special_budget"},
    {"code": "4.2", "name": "税费", "group": "其他费用", "summary_field": "indirect_tax_budget"},
]

STANDARD_COST_ITEM_NAMES: List[str] = [x["name"] for x in STANDARD_COST_ITEMS]

# 兼容旧细类名称归口到 11 项标准科目
COST_CATEGORY_MAP: Dict[str, str] = {
    "自有员工成本": "自有员工成本",
    "人工分摊": "自有员工成本",
    "人力成本": "自有员工成本",
    "劳务派遣成本": "劳务派遣成本",
    "劳务外包": "劳务派遣成本",
    "外协服务费": "外协服务费",
    "分包/外协": "外协服务费",
    "外协分包": "外协服务费",
    "软硬件采购/租赁费": "软硬件采购/租赁费",
    "软硬件/采购": "软硬件采购/租赁费",
    "采购分包": "软硬件采购/租赁费",
    "项目专项费用": "项目专项费用",
    "其他直接费(差旅/招待/交通)": "其他直接费(差旅/招待/交通)",
    "差旅/专项": "其他直接费(差旅/招待/交通)",
    "差旅专项": "其他直接费(差旅/招待/交通)",
    "职能管理分摊成本": "职能管理分摊成本",
    "办公运营公摊成本": "办公运营公摊成本",
    "不可预见预备费": "不可预见预备费",
    "专线费用": "专线费用",
    "税费": "税费",
    "间接/税费": "税费",
    "间接税费": "税费",
}

def normalize_cost_category(raw: str) -> tuple[str, bool]:
    """识别制度成本台账的叶子科目和汇总行。"""
    name = re.sub(r"\s+", "", unicodedata.normalize("NFKC", raw))
    name = name.removeprefix("三、") if name == "三、不可预见预备费" else name
    if re.match(r"^[一二三四五][、.]", name) or any(
        word in name for word in ("合计", "总计", "小计", "项目总预算", "累计完成比例", "成本预警")
    ):
        return name, True
    match = re.match(r"^(\d+(?:\.\d+)?)[、.]?(.*)$", name)
    if match:
        code, name = match.groups()
        if code == "4.1" and name in ("专项费用", "专线费用"):
            name = "专线费用"
    if name.startswith("其他直接费("):
        name = "其他直接费(差旅/招待/交通)"
    return COST_CATEGORY_MAP.get(name, name), False


# 附件 17：决算利润偏差 5 大标准归因
PROFIT_VARIANCE_REASONS: List[str] = [
    "成本超支",
    "收入减少",
    "资金成本",
    "分摊调整",
    "管理因素",
]

# 台账类型与合法科目映射（单一数据源：前后端联动下拉与后端强校验共用）
LEDGER_CATEGORIES_BY_TYPE: Dict[str, List[str]] = {
    "实际成本": STANDARD_COST_ITEM_NAMES,
    "收入确认": ["合同收入", "阶段结算", "验收收入"],
    "开票记录": ["合同开票", "阶段开票"],
    "回款到账": ["合同回款", "首付款", "进度款", "验收款", "尾款", "退款/冲销"],
    "现金支出": ["采购付款", "外协付款", "人工发放", "费用报销", "税费缴纳", "累计现金支出"],
    "分包借款": ["分包加急借款", "外协垫资借款"],
    "借款冲抵": ["回款冲抵分包借款", "分包借款归还"],
}

# 第五十条 & 第五十三条：决算归档清单（原文 1:1 精简版）
DEFAULT_ARCHIVE_CHECKLIST: List[Dict[str, object]] = [
    {"key": "initiation_baseline", "label": "立项材料与项目整体实施策划方案", "checked": False},
    {"key": "contract_docs", "label": "投标文件、项目合同及补充协议", "checked": False},
    {"key": "acceptance_report", "label": "内部预验收、客户正式验收文件与满意度反馈表", "checked": False},
    {"key": "settlement_report", "label": "项目成本决算报告、回款与发票记录", "checked": False},
    {"key": "change_risk_log", "label": "变更审批文件、风险管控记录与工时分摊表", "checked": False},
    {"key": "retrospective_summary", "label": "项目经营复盘报告（涉密项目含载体移交）", "checked": False},
]

# 预置可配置管理字段（按业务类型/规模分级动态管控）
DEFAULT_MANAGEMENT_FIELDS: List[Dict[str, object]] = [
    {
        "field_key": "confidential_level",
        "label": "项目密级",
        "field_type": "select",
        "options": ["非密", "内部", "秘密", "机密"],
        "applicable_business_types": [],
        "applicable_scale_levels": [],
        "required_stage": "已立项执行",
        "show_in_list": True,
        "sort_order": 10,
    },
    {
        "field_key": "san_zhong_yi_da_no",
        "label": "三重一大决策文号",
        "field_type": "text",
        "options": [],
        "applicable_business_types": [],
        "applicable_scale_levels": ["重大"],
        "required_stage": "已立项执行",
        "show_in_list": False,
        "sort_order": 20,
    },
    {
        "field_key": "compute_spec",
        "label": "算力/机柜租期与规格",
        "field_type": "text",
        "options": [],
        "applicable_business_types": ["算力服务类项目"],
        "applicable_scale_levels": [],
        "required_stage": "已立项执行",
        "show_in_list": False,
        "sort_order": 30,
    },
    {
        "field_key": "framework_contract_no",
        "label": "信息化服务框架协议编号",
        "field_type": "text",
        "options": [],
        "applicable_business_types": ["定向任务项目"],
        "applicable_scale_levels": [],
        "required_stage": "已立项执行",
        "show_in_list": False,
        "sort_order": 40,
    },
    {
        "field_key": "security_level",
        "label": "等保/安全合规级别",
        "field_type": "select",
        "options": ["等保二级", "等保三级", "关基保护", "常规合规"],
        "applicable_business_types": ["网络安全类项目"],
        "applicable_scale_levels": [],
        "required_stage": "选填",
        "show_in_list": False,
        "sort_order": 50,
    },
    {
        "field_key": "warranty_months",
        "label": "质保/维保期（月）",
        "field_type": "number",
        "options": [],
        "applicable_business_types": ["系统集成类项目", "设备销售类项目", "系统运维项目"],
        "applicable_scale_levels": [],
        "required_stage": "选填",
        "show_in_list": False,
        "sort_order": 60,
    },
]

DEFAULT_TARGET_MARGIN_RATE = 20.0
HOURS_PER_PERSON_DAY = 8.0
