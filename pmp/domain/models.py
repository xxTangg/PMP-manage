"""核心领域实体 + Excel 导入批次/映射配置 + 历史经营快照 + 审计日志。"""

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
    data_as_of: str = ""  # 最近一次经营数据统计截止日 YYYY-MM-DD
    last_import_batch_id: Optional[int] = None
    bid_budget: float = 0.0
    contract_signed_date: str = ""
    formal_initiation_date: str = ""
    program_group: str = ""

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
    etc_cost: Optional[float] = None  # None 表示未提供 ETC（数据缺失），0.0 表示确认为零
    cost_items: Dict[str, float] = field(default_factory=dict)  # 11 项标准成本科目预算
    milestones: List[Dict[str, Any]] = field(default_factory=list)
    payment_plan: List[Dict[str, Any]] = field(default_factory=list)
    change_reason: str = ""
    created_by: str = ""
    created_at: str = ""
    source_meta: Dict[str, Any] = field(default_factory=dict)
    cost_plan_periods: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    approval_status: str = "已批准"
    linked_change_id: Optional[int] = None
    unapproved_drift: Dict[str, Any] = field(default_factory=dict)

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
    import_batch_id: Optional[int] = None
    amount_scope: str = "transaction"  # transaction(原始流水) | cumulative(累计口径) | period(本期发生)
    data_source_trust: str = "填报数据"
    accounting_status: str = ""  # 已发生未入账 | 已结算未入账 | 财务已入账（空值按可信度推断）
    contract_id: Optional[int] = None
    milestone_id: str = ""
    batch_as_of: str = ""
    source_ref: str = ""  # 如 "项目经营台账.xlsx / 成本明细!Row 12"
    date_is_actual: bool = True
    service_period: str = ""  # 业务实际归属月份 YYYY-MM（空值默认同 occurred_date）
    reconciliation_status: str = ""  # '' | 财务已核销 | 业务已到账待核销
    counterparty: str = ""  # 供应商/往来方
    voucher_no: str = ""  # 原始凭证号/合同单号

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
    measure_status: str = "推进中"
    control_result: str = ""
    owner: str = ""
    due_date: str = ""
    progress_pct: int = 0
    co_departments: List[str] = field(default_factory=list)
    oa_ref: str = ""
    finding_key: str = ""
    operator: str = ""
    approver: str = ""
    occurred_date: str = ""
    created_at: str = ""
    updated_at: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class LaborAllocation:
    allocation_month: str
    source_attachment: int
    employee_name: str
    role_name: str
    staff_type: str
    hours: float
    person_days: float
    monthly_labor_cost: float
    allocation_ratio_pct: float
    allocated_amount: float
    dual_signed: bool
    source_ref: str
    submission_date: str = ""
    id: Optional[int] = None
    project_id: Optional[int] = None
    import_batch_id: Optional[int] = None
    data_source_trust: str = "填报数据"
    data_as_of: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class ProcessSettlement:
    id: Optional[int]
    project_id: int
    stage_name: str
    settlement_period: str = ""
    submitted_amount: float = 0.0
    approved_amount: float = 0.0
    deducted_amount: float = 0.0
    settlement_date: str = ""
    remark: str = ""
    import_batch_id: Optional[int] = None
    data_source_trust: str = "填报数据"
    source_ref: str = ""
    created_at: str = ""
    data_as_of: str = ""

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
    settlement_completed_date: str = ""
    archive_completed_date: str = ""
    final_revenue: float = 0.0
    final_cost: float = 0.0
    final_profit: float = 0.0
    final_margin_rate: float = 0.0
    receivable_cleared: bool = False
    archive_checklist: List[Dict[str, Any]] = field(default_factory=list)
    archive_completed: bool = False
    profit_variance_reasons: List[str] = field(default_factory=list)
    retrospective_notes: str = ""
    typical_project: bool = False
    abnormal_close_approved: bool = False
    abnormal_close_reason: str = ""
    abnormal_close_approver: str = ""
    abnormal_close_approved_at: str = ""
    abnormal_close_followup: str = ""
    abnormal_close_uncollected: float = 0.0
    abnormal_close_risk_snapshot: Dict[str, Any] = field(default_factory=dict)
    finance_confirmed_cleared: bool = False
    finance_confirmed_by: str = ""
    finance_confirmed_at: str = ""
    reconciliation_diff_amount: float = 0.0
    reconciliation_diff_reason: str = ""
    reconciliation_diff_evidence: str = ""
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


@dataclass
class ImportBatch:
    """Excel 经营数据导入批次（保留原始文件、数据截止日、口径与映射溯源）。"""

    id: Optional[int]
    filename: str
    stored_path: str
    file_hash: str
    data_as_of: str
    amount_unit: str = "元"  # 元 | 万元
    amount_scope: str = "cumulative"  # cumulative | period | transaction
    data_source_trust: str = "填报数据"
    sheet_names: List[str] = field(default_factory=list)
    mapping_used: Dict[str, Any] = field(default_factory=dict)
    project_ids: List[int] = field(default_factory=list)
    summary: Dict[str, Any] = field(default_factory=dict)
    operator: str = ""
    created_at: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class MappingProfile:
    """可复用的 Excel 表头映射配置（同项目或同表头指纹再次上传时自动复用）。"""

    id: Optional[int]
    profile_key: str  # project:<project_id> 或 header_hash:<md5>
    project_id: Optional[int]
    sheet_mappings: Dict[str, Any] = field(default_factory=dict)
    amount_unit: str = "元"
    amount_scope: str = "cumulative"
    updated_at: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class ProjectSnapshot:
    """项目历史经营体检快照（按数据截止日固化指标、基线对照、异常依据与规则版本）。"""

    id: Optional[int]
    project_id: int
    import_batch_id: Optional[int]
    snapshot_date: str  # 数据截止日 YYYY-MM-DD
    rule_version: str
    amount_scope: str = "cumulative"
    original_baseline_version: int = 1
    current_baseline_version: int = 1
    metrics: Dict[str, Any] = field(default_factory=dict)
    findings: List[Dict[str, Any]] = field(default_factory=list)
    data_gaps: List[Dict[str, Any]] = field(default_factory=list)
    source_summary: Dict[str, Any] = field(default_factory=dict)
    note: str = ""
    created_by: str = ""
    created_at: str = ""
    baseline: Dict[str, Any] = field(default_factory=dict)
    project_status: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class Contract:
    """独立合同实体：主合同 / 补充协议 / 分包合同。"""

    id: Optional[int]
    project_id: int
    contract_no: str
    contract_type: str = "主合同"  # 主合同 | 补充协议 | 分包合同
    title: str = ""
    counterparty: str = ""
    amount: float = 0.0
    amount_excl_tax: float = 0.0
    signed_date: str = ""
    effective_date: str = ""
    status: str = "已生效"  # 拟定中 | 审批中 | 已生效 | 已终止
    payment_terms_summary: str = ""
    oa_ref: str = ""
    source_ref: str = ""
    created_at: str = ""
    updated_at: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class EvidenceItem:
    """制度流程节点证据对象：严格区分已确认完成 / 确认未完成 / 缺少证据待核实。"""

    id: Optional[int]
    project_id: int
    stage_key: str  # AutoOnto 活动编码，例如 PM.08.02
    evidence_type: str  # 如：客户正式验收单 / 立项批复 / 定密审核单 / 双签人工分摊表
    title: str = ""
    verification_status: str = "缺少证据待核实"  # 已确认完成 | 确认未完成 | 缺少证据待核实
    evidence_date: str = ""
    related_milestone: str = ""
    related_contract_no: str = ""
    oa_ref: str = ""
    file_ref: str = ""
    note: str = ""
    check_key: str = ""
    attachment_token: str = ""
    attachment_name: str = ""
    verified_by: str = ""
    verified_at: str = ""
    created_at: str = ""
    updated_at: str = ""

    def to_dict(self) -> Dict[str, Any]:
        data = asdict(self)
        del data["attachment_token"]
        return data


@dataclass
class EntityLink:
    """轻量业务对象关系边：严格区分制度/合同硬依赖与经营现象关联。"""

    id: Optional[int]
    project_id: int
    src_type: str  # project | contract | milestone | payment_node | evidence | ledger | risk
    src_id: str
    rel_type: str  # requires | blocks | triggers | backed_by | impacts
    dst_type: str
    dst_id: str
    link_kind: str = "hard_dependency"  # hard_dependency | observed_association
    ref_clause: str = ""
    note: str = ""
    created_at: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class ExtractedClue:
    """AI 从非结构化材料抽取的候选线索/承诺（人工核实后方可写入正式事实）。"""

    id: Optional[int]
    project_id: int
    source_doc_type: str  # 合同 | 会议纪要 | 验收材料 | 其他
    source_doc_name: str = ""
    clue_type: str = "管理承诺"  # 付款条件 | 验收标准 | 管理承诺 | 变更线索 | 风险线索
    title: str = ""
    content: str = ""
    excerpt: str = ""
    suggested_stage_key: str = ""
    suggested_owner: str = ""
    suggested_due_date: str = ""
    review_status: str = "待核实"  # 待核实 | 已采纳 | 已驳回
    reviewed_by: str = ""
    reviewed_at: str = ""
    review_note: str = ""
    created_at: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class InvoiceTracking:
    """发票流转追踪台账（精准定位发票在客户内部的卡点环节与停滞天数）。"""

    id: Optional[int]
    project_id: int
    invoice_no: str = ""
    payment_milestone: str = ""
    invoice_date: str = ""
    amount: float = 0.0
    customer_recipient: str = ""
    customer_flow_status: str = "待确认"
    status_updated_at: str = ""
    follow_up_owner: str = ""
    note: str = ""
    source_ref: str = ""
    import_batch_id: Optional[int] = None
    is_voided: bool = False
    created_at: str = ""
    updated_at: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class AITriageReport:
    """AI 情境研判缓存报告（基于 ProjectFactPacket SHA-256 哈希去重缓存）。"""

    id: Optional[int]
    project_id: int
    as_of_date: str
    fact_packet_hash: str
    model: str = ""
    ai_attention_level: str = "重点观察"
    hard_alert_level: str = "未评估"
    noise_reduction_note: str = ""
    root_cause_hypotheses: List[Dict[str, Any]] = field(default_factory=list)
    unadjusted_outlook: List[Dict[str, Any]] = field(default_factory=list)
    tailored_actions: Dict[str, Any] = field(default_factory=dict)
    raw_summary: str = ""
    created_at: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class CompiledOntologyRule:
    """PMPSystem 运行态本地编译并经人工批准持久化的确定性本体规则 AST。"""

    id: Optional[int]
    rule_id: str
    rule_name: str
    source_text_hash: str
    object_id: str
    match_when: str = "true"  # true: 表达式为 True 时触发预警；false: 表达式为 False 时触发违规
    ast_json: Dict[str, Any] = field(default_factory=dict)
    explanation: str = ""
    status: str = "active"  # active | disabled
    compiled_by: str = ""
    model_name: str = ""
    dry_run_summary: Dict[str, Any] = field(default_factory=dict)
    approved_by: str = ""
    approved_at: str = ""
    created_at: str = ""
    updated_at: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)
