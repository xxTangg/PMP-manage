"""制度常量、状态机、预警阈值与成本分项归类映射（统一收口）。"""

from __future__ import annotations

BUSINESS_TYPES = [
    "系统集成",
    "软件开发",
    "运维服务",
    "咨询规划",
    "数据治理",
    "云与基础设施",
    "安全合规",
    "智能硬件",
    "联合研发",
]

PROJECT_SOURCES = ["集团外", "集团内", "内部"]
DECISION_TYPES = ["战略", "非战略"]
SCALE_LEVELS = ["重大", "中型", "小型", "零星"]
BRANCHES = ["华东分公司", "华北分公司", "华南分公司", "西南分公司", "总部直属"]

PROJECT_STATUSES = [
    "商机筹备",
    "已立项执行",
    "验收中",
    "决算中",
    "已关闭",
    "已终止",
]

ALLOWED_STATUS_TRANSITIONS = {
    "商机筹备": ["已立项执行", "已终止"],
    "已立项执行": ["验收中", "决算中", "已终止"],
    "验收中": ["决算中", "已立项执行", "已终止"],
    "决算中": ["已关闭", "已终止"],
    "已关闭": [],
    "已终止": [],
}

SEALED_STATUSES = {"决算中", "已关闭", "已终止"}

ALERT_LEVELS = ["蓝", "黄", "橙", "红"]
ALERT_SEVERITY = {"蓝": 0, "黄": 1, "橙": 2, "红": 3}

# 进度滞后四级预警阈值 (%)
SCHEDULE_DELAY_YELLOW_PCT = 25.0
SCHEDULE_DELAY_ORANGE_PCT = 50.0
SCHEDULE_DELAY_RED_PCT = 75.0

# 成本 / EAC 超支预警阈值 (%)
COST_OVERRUN_ORANGE_PCT = 5.0
COST_OVERRUN_RED_PCT = 10.0

# 回款逾期分级阈值 (天, 按 30 天 = 1 个月)
RECEIVABLE_OVERDUE_LEVELS = [
    (270, "公司层面督办", "红"),
    (180, "项目管理部督办", "红"),
    (90, "重点督办", "橙"),
    (30, "1个月提示", "黄"),
]

# 5 大标准成本分项与台账细类归口映射
STANDARD_COST_CATEGORIES = [
    "人力成本",
    "分包/外协",
    "软硬件/采购",
    "差旅/专项",
    "间接/税费",
]

COST_CATEGORY_MAP = {
    "人工分摊": "人力成本",
    "人力成本": "人力成本",
    "外协分包": "分包/外协",
    "分包/外协": "分包/外协",
    "采购分包": "软硬件/采购",
    "软硬件/采购": "软硬件/采购",
    "硬件采购": "软硬件/采购",
    "差旅专项": "差旅/专项",
    "差旅/专项": "差旅/专项",
    "间接税费": "间接/税费",
    "间接/税费": "间接/税费",
}

DEFAULT_ARCHIVE_CHECKLIST = [
    {"key": "initiation_baseline", "label": "立项审批与目标基线文件", "checked": False},
    {"key": "contract_docs", "label": "合同协议及补充协议", "checked": False},
    {"key": "acceptance_report", "label": "预验收与正式验收报告", "checked": False},
    {"key": "settlement_report", "label": "项目决算核算报告", "checked": False},
    {"key": "change_risk_log", "label": "变更审批与风险闭环记录", "checked": False},
    {"key": "retrospective_summary", "label": "项目复盘总结材料", "checked": False},
]

DEFAULT_TARGET_MARGIN_RATE = 20.0
HOURS_PER_PERSON_DAY = 8.0
