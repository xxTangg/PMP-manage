"""6 大核心领域实体 + 审计日志 + 可配置管理字段定义（1:1 对齐附件 3~20）。"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any, Dict, List, Optional


@dataclass
class Project:
    """实体 1: 项目主档（融合附件 3 商机立项单 + 附件 4 项目立项申请单 + 附件 19 满意度）。"""

    id: Optional[int]
    project_code: str
    name: str
    source: str
    decision_type: str
    scale_level: str
    business_type: str
    contract_amount: float
    target_margin_rate: float
    project_manager: str
    branch: str
    status: str = "商机筹备"
    opportunity_code: str = ""
    contract_no: str = ""
    initiation_basis: str = ""  # 生效合同 | 中标通知书 | 委托函
    customer_name: str = ""
    sales_owner: str = ""
    tech_owner: str = ""
    contract_amount_excl_tax: float = 0.0
    start_date: str = ""
    end_date: str = ""
    is_confidential: bool = False
    confidential_approved: bool = False
    low_margin_approved: bool = False
    satisfaction_score: Optional[float] = None
    custom_fields: Dict[str, Any] = field(default_factory=dict)
    created_at: str = ""
    updated_at: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class BaselinePlan:
    """实体 2: 基线与预算计划（附件 5/6/8：11 项标准成本科目 + 里程碑 + 回款计划 + ETC）。"""

    id: Optional[int]
    project_id: int
    version: int
    is_current: bool
    labor_budget: float
    subcontract_budget: float
    procurement_budget: float
    travel_special_budget: float
    indirect_tax_budget: float
    total_target_cost: float
    planned_duration_days: int
    actual_elapsed_days: int
    etc_cost: float = 0.0
    cost_items: Dict[str, float] = field(default_factory=dict)  # 11 项标准成本科目预算
    milestones: List[Dict[str, Any]] = field(default_factory=list)
    payment_plan: List[Dict[str, Any]] = field(default_factory=list)
    change_reason: str = ""
    created_by: str = ""
    created_at: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class TimesheetEntry:
    """实体 3: 工时记录（附件 9/12：支持自有人员/劳务外包区分）。"""

    id: Optional[int]
    project_id: int
    employee_name: str
    work_date: str
    hours: float
    work_content: str
    review_status: str = "草稿"
    staff_type: str = "自有人员"  # 自有人员 | 劳务外包
    daily_rate: float = 1200.0
    allocated_cost: float = 0.0
    reviewer: str = ""
    reviewed_at: str = ""
    settled_to_ledger: bool = False
    created_at: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class CostAndCashLedger:
    """实体 4: 成本与收支台账（含第 27 条分包借款/借款冲抵，严格区分权责与现金口径）。"""

    id: Optional[int]
    project_id: int
    entry_type: str  # 实际成本 | 收入确认 | 开票记录 | 回款到账 | 现金支出 | 分包借款 | 借款冲抵
    category: str
    amount: float
    occurred_date: str
    planned_due_date: str = ""
    payment_milestone: str = ""
    description: str = ""
    operator: str = ""
    created_at: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class ChangeAndRiskRecord:
    """实体 5: 变更与风险/整改闭环记录（附件 10/18）。"""

    id: Optional[int]
    project_id: int
    record_type: str  # 变更申请 | 风险预警
    change_level: str  # 一般变更 | 重要变更 | 重大变更 | ""
    category: str
    title: str
    description: str
    impact_budget_delta: float = 0.0
    impact_days_delta: int = 0
    alert_level: str = "蓝"
    approval_status: str = "待审批"
    rectification_plan: str = ""
    owner: str = ""
    due_date: str = ""
    progress_pct: int = 0
    operator: str = ""
    approver: str = ""
    created_at: str = ""
    updated_at: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class SettlementAndCloseout:
    """实体 6: 验收、决算与关闭单（附件 17：含 5 类利润偏差归因）。"""

    id: Optional[int]
    project_id: int
    pre_acceptance_status: str = "未开始"
    pre_acceptance_date: str = ""
    final_acceptance_status: str = "未开始"
    final_acceptance_date: str = ""
    settlement_status: str = "未开始"
    final_revenue: float = 0.0
    final_cost: float = 0.0
    final_profit: float = 0.0
    final_margin_rate: float = 0.0
    receivable_cleared: bool = False
    archive_checklist: List[Dict[str, Any]] = field(default_factory=list)
    archive_completed: bool = False
    profit_variance_reasons: List[str] = field(default_factory=list)
    retrospective_notes: str = ""
    abnormal_close_approved: bool = False
    abnormal_close_reason: str = ""
    closed_at: str = ""
    updated_by: str = ""
    updated_at: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class FieldDefinition:
    """可配置管理字段定义（元数据驱动，按业务类型/规模分级与阶段动态生效）。"""

    id: Optional[int]
    field_key: str
    label: str
    field_type: str = "text"  # text | number | date | select
    options: List[str] = field(default_factory=list)
    applicable_business_types: List[str] = field(default_factory=list)
    applicable_scale_levels: List[str] = field(default_factory=list)
    required_stage: str = "选填"  # 选填 | 商机筹备 | 已立项执行 | 决算中
    show_in_list: bool = False
    sort_order: int = 100
    is_active: bool = True
    created_at: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class AuditLog:
    """全链路可追溯审计日志。"""

    id: Optional[int]
    project_id: Optional[int]
    entity_type: str
    entity_id: Optional[int]
    action: str
    operator: str
    reason: str
    before_state: Dict[str, Any] = field(default_factory=dict)
    after_state: Dict[str, Any] = field(default_factory=dict)
    created_at: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)
