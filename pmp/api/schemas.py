"""Pydantic 接口入参校验契约（支持两阶段建档、11 项成本、管理字段配置与附件 17 决算归因）。"""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field


def to_dict(model: BaseModel) -> Dict[str, Any]:
    if hasattr(model, "model_dump"):
        return model.model_dump()
    return model.dict()  # pragma: no cover


class FieldDefinitionRequest(BaseModel):
    field_key: str
    label: str
    field_type: str = "text"
    options: List[str] = Field(default_factory=list)
    applicable_business_types: List[str] = Field(default_factory=list)
    applicable_scale_levels: List[str] = Field(default_factory=list)
    required_stage: str = "选填"
    show_in_list: bool = False
    sort_order: int = 100
    is_active: bool = True


class FieldDefinitionUpdateRequest(BaseModel):
    label: Optional[str] = None
    field_type: Optional[str] = None
    options: Optional[List[str]] = None
    applicable_business_types: Optional[List[str]] = None
    applicable_scale_levels: Optional[List[str]] = None
    required_stage: Optional[str] = None
    show_in_list: Optional[bool] = None
    sort_order: Optional[int] = None
    is_active: Optional[bool] = None


class BaselineInput(BaseModel):
    labor_budget: float = 0.0
    subcontract_budget: float = 0.0
    procurement_budget: float = 0.0
    travel_special_budget: float = 0.0
    indirect_tax_budget: float = 0.0
    cost_items: Dict[str, float] = Field(default_factory=dict)
    cost_plan_periods: Dict[str, Dict[str, Any]] = Field(default_factory=dict)
    planned_duration_days: int = 90
    actual_elapsed_days: int = 0
    etc_cost: Optional[float] = None
    milestones: List[Dict[str, Any]] = Field(default_factory=list)
    payment_plan: List[Dict[str, Any]] = Field(default_factory=list)
    change_reason: str = "目标基线制定/调整"
    operator: Optional[str] = None


class ProjectCreateRequest(BaseModel):
    name: str
    project_code: str = ""
    opportunity_code: str = ""
    contract_no: str = ""
    initiation_basis: str = ""
    customer_name: str = ""
    status: str = "商机筹备"
    source: str = "集团外项目"
    decision_type: str = "非战略性项目"
    scale_level: str = ""
    business_type: str = "系统集成类项目"
    contract_amount: float = 0.0
    contract_amount_excl_tax: float = 0.0
    bid_budget: float = 0.0
    contract_signed_date: str = ""
    formal_initiation_date: str = ""
    target_margin_rate: Optional[float] = None
    project_manager: str = "未指定"
    sales_owner: str = ""
    tech_owner: str = ""
    branch: str = "华东分公司"
    start_date: str = ""
    end_date: str = ""
    is_confidential: bool = False
    confidential_approved: bool = False
    low_margin_approved: bool = False
    satisfaction_score: Optional[float] = None
    program_group: str = ""
    custom_fields: Dict[str, Any] = Field(default_factory=dict)
    operator: Optional[str] = None
    reason: Optional[str] = None
    baseline: Optional[BaselineInput] = None


class ProjectProfileUpdateRequest(BaseModel):
    name: Optional[str] = None
    project_code: Optional[str] = None
    contract_no: Optional[str] = None
    initiation_basis: Optional[str] = None
    customer_name: Optional[str] = None
    business_type: Optional[str] = None
    branch: Optional[str] = None
    contract_amount: Optional[float] = None
    contract_amount_excl_tax: Optional[float] = None
    bid_budget: Optional[float] = None
    contract_signed_date: Optional[str] = None
    formal_initiation_date: Optional[str] = None
    target_margin_rate: Optional[float] = None
    project_manager: Optional[str] = None
    sales_owner: Optional[str] = None
    tech_owner: Optional[str] = None
    is_confidential: Optional[bool] = None
    confidential_approved: Optional[bool] = None
    low_margin_approved: Optional[bool] = None
    satisfaction_score: Optional[float] = None
    program_group: Optional[str] = None
    custom_fields: Optional[Dict[str, Any]] = None
    operator: Optional[str] = None
    reason: Optional[str] = None


class TransitionRequest(BaseModel):
    target_status: str
    operator: str = "项目经理"
    reason: str = ""
    project_code: Optional[str] = None


class ProgressUpdateRequest(BaseModel):
    actual_elapsed_days: int = 0
    etc_cost: Optional[float] = None
    milestones: Optional[List[Dict[str, Any]]] = None
    operator: str = "项目经理"
    reason: str = "更新实际工期与剩余完工预测"


class LedgerCreateRequest(BaseModel):
    entry_type: str
    data_source_trust: Literal["填报数据", "项目管理部复核", "财资部确认"] = "填报数据"
    accounting_status: str = ""
    contract_id: Optional[int] = None
    milestone_id: str = ""
    allow_uninitiated: bool = False
    category: str = "其他"
    amount: float
    occurred_date: Optional[str] = None
    planned_due_date: str = ""
    payment_milestone: str = ""
    service_period: str = ""
    reconciliation_status: str = ""
    counterparty: str = ""
    voucher_no: str = ""
    allow_reversal: bool = False
    description: str = ""
    operator: Optional[str] = None


class TimesheetSettleRequest(BaseModel):
    operator: str = "项目经理"
    month_label: str = ""


class TimesheetBatchItem(BaseModel):
    project_id: int
    employee_name: Optional[str] = None
    staff_type: str = "自有人员"
    work_date: Optional[str] = None
    hours: float
    daily_rate: float = 1200.0
    work_content: str = "项目交付实施"


class TimesheetBatchRequest(BaseModel):
    entries: List[TimesheetBatchItem]
    operator: str = "一线人员"


class TimesheetReviewRequest(BaseModel):
    entry_ids: List[int]
    review_status: str = "已审核"
    reviewer: str = "项目经理"
    reason: str = ""


class TimesheetUpdateRequest(BaseModel):
    employee_name: Optional[str] = None
    staff_type: Optional[str] = None
    work_date: Optional[str] = None
    hours: Optional[float] = None
    daily_rate: Optional[float] = None
    work_content: Optional[str] = None
    operator: str = "一线人员"
    reason: str = "修改工时草稿"


class ChangeRiskCreateRequest(BaseModel):
    occurred_date: str = ""
    record_type: str = "变更申请"
    change_level: str = ""
    category: str = "预算"
    title: str
    description: str = ""
    impact_budget_delta: float = 0.0
    impact_cost_category: str = ""
    approval_basis: str = ""
    impact_days_delta: int = 0
    alert_level: str = "黄"
    rectification_plan: str = ""
    measure_status: Literal["推进中", "按时", "滞后", "取消"] = "推进中"
    control_result: str = ""
    owner: Optional[str] = None
    due_date: str = ""
    progress_pct: int = 0
    co_departments: List[str] = Field(default_factory=list)
    oa_ref: str = ""
    finding_key: str = ""
    operator: Optional[str] = None


class ChangeRiskHandleRequest(BaseModel):
    approval_status: Optional[str] = None
    approver: Optional[str] = None
    operator: Optional[str] = None
    reason: Optional[str] = None
    rectification_plan: Optional[str] = None
    measure_status: Optional[Literal["推进中", "按时", "滞后", "取消"]] = None
    control_result: Optional[str] = None
    alert_level: Optional[str] = None
    owner: Optional[str] = None
    due_date: Optional[str] = None
    progress_pct: Optional[int] = None


class SettlementUpdateRequest(BaseModel):
    pre_acceptance_status: Optional[str] = None
    pre_acceptance_date: Optional[str] = None
    final_acceptance_status: Optional[str] = None
    final_acceptance_date: Optional[str] = None
    settlement_status: Optional[str] = None
    settlement_completed_date: Optional[str] = None
    archive_completed_date: Optional[str] = None
    final_revenue: Optional[float] = None
    final_cost: Optional[float] = None
    receivable_cleared: Optional[bool] = None
    archive_checklist: Optional[List[Dict[str, Any]]] = None
    archive_completed: Optional[bool] = None
    profit_variance_reasons: Optional[List[str]] = None
    retrospective_notes: Optional[str] = None
    typical_project: Optional[bool] = None
    abnormal_close_approved: Optional[bool] = None
    abnormal_close_reason: Optional[str] = None
    abnormal_close_approver: Optional[str] = None
    abnormal_close_approved_at: Optional[str] = None
    abnormal_close_followup: Optional[str] = None
    finance_confirmed_cleared: Optional[bool] = None
    finance_confirmed_by: Optional[str] = None
    reconciliation_diff_reason: Optional[str] = None
    reconciliation_diff_evidence: Optional[str] = None
    operator: Optional[str] = None
    reason: Optional[str] = None


class ContractUpsertRequest(BaseModel):
    id: Optional[int] = None
    contract_no: str = ""
    contract_type: Literal["主合同", "补充协议", "分包合同"] = "主合同"
    title: str = ""
    counterparty: str = ""
    amount: float = 0.0
    amount_excl_tax: float = 0.0
    signed_date: str = ""
    effective_date: str = ""
    status: str = "已生效"
    payment_terms_summary: str = ""
    oa_ref: str = ""
    source_ref: str = ""
    operator: Optional[str] = None


class EvidenceVerifyRequest(BaseModel):
    id: Optional[int] = None
    stage_key: str
    check_key: str
    attachment_name: str = ""
    attachment_base64: str = ""
    title: str = ""
    verification_status: Literal["已确认完成", "确认未完成", "缺少证据待核实", "特批豁免"] = "缺少证据待核实"
    evidence_date: str = ""
    related_milestone: str = ""
    related_contract_no: str = ""
    oa_ref: str = ""
    file_ref: str = ""
    note: str = ""
    operator: Optional[str] = None


class EntityLinkCreateRequest(BaseModel):
    src_type: str
    src_id: str
    rel_type: str = "impacts"
    dst_type: str
    dst_id: str
    link_kind: Literal["hard_dependency", "observed_association"] = "hard_dependency"
    ref_clause: str = ""
    note: str = ""
    operator: Optional[str] = None


class ClueCreateRequest(BaseModel):
    source_doc_type: str = "会议纪要"
    source_doc_name: str = "手工登记"
    clue_type: str = "管理承诺"
    title: str
    content: str
    excerpt: str = ""
    suggested_stage_key: str = ""
    suggested_owner: str = ""
    suggested_due_date: str = ""
    operator: Optional[str] = None


class ClueReviewRequest(BaseModel):
    review_status: Literal["待核实", "已采纳", "已驳回"] = "已采纳"
    adopt_action: Literal["record_only", "to_risk", "to_evidence"] = "record_only"
    operator: str = "项目经理"
    review_note: str = ""


class InvoiceTrackingUpsertRequest(BaseModel):
    id: Optional[int] = None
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
    is_voided: bool = False
    operator: Optional[str] = None
    reason: Optional[str] = None
