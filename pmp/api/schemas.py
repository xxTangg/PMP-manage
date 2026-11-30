"""Pydantic 接口入参校验契约（同时可复用给 AI Tool Schema）。"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


def to_dict(model: BaseModel) -> Dict[str, Any]:
    if hasattr(model, "model_dump"):
        return model.model_dump()  # Pydantic v2
    return model.dict()  # pragma: no cover


class BaselineInput(BaseModel):
    labor_budget: float = 0.0
    subcontract_budget: float = 0.0
    procurement_budget: float = 0.0
    travel_special_budget: float = 0.0
    indirect_tax_budget: float = 0.0
    planned_duration_days: int = 90
    actual_elapsed_days: int = 0
    etc_cost: float = 0.0
    milestones: List[Dict[str, Any]] = Field(default_factory=list)
    payment_plan: List[Dict[str, Any]] = Field(default_factory=list)
    change_reason: str = "目标基线制定/调整"
    operator: Optional[str] = None


class ProjectCreateRequest(BaseModel):
    name: str
    project_code: str = ""
    status: str = "商机筹备"
    source: str = "集团外"
    decision_type: str = "非战略"
    scale_level: str = "中型"
    business_type: str = "系统集成"
    contract_amount: float = 0.0
    target_margin_rate: float = 20.0
    project_manager: str = "未指定"
    branch: str = "华东分公司"
    operator: Optional[str] = None
    reason: Optional[str] = None
    baseline: Optional[BaselineInput] = None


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
    category: str = "其他"
    amount: float
    occurred_date: Optional[str] = None
    planned_due_date: str = ""
    payment_milestone: str = ""
    description: str = ""
    operator: Optional[str] = None


class TimesheetSettleRequest(BaseModel):
    operator: str = "项目经理"
    month_label: str = ""


class TimesheetBatchItem(BaseModel):
    project_id: int
    employee_name: Optional[str] = None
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


class ChangeRiskCreateRequest(BaseModel):
    record_type: str = "变更申请"
    change_level: str = ""
    category: str = "预算"
    title: str
    description: str = ""
    impact_budget_delta: float = 0.0
    impact_days_delta: int = 0
    alert_level: str = "黄"
    rectification_plan: str = ""
    owner: Optional[str] = None
    due_date: str = ""
    progress_pct: int = 0
    operator: Optional[str] = None


class ChangeRiskHandleRequest(BaseModel):
    approval_status: Optional[str] = None
    approver: Optional[str] = None
    operator: Optional[str] = None
    reason: Optional[str] = None
    rectification_plan: Optional[str] = None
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
    final_revenue: Optional[float] = None
    final_cost: Optional[float] = None
    receivable_cleared: Optional[bool] = None
    archive_checklist: Optional[List[Dict[str, Any]]] = None
    archive_completed: Optional[bool] = None
    retrospective_notes: Optional[str] = None
    abnormal_close_approved: Optional[bool] = None
    abnormal_close_reason: Optional[str] = None
    operator: Optional[str] = None
    reason: Optional[str] = None
