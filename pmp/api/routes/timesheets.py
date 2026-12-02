"""一日一填报快捷工时与审核路由。"""

from __future__ import annotations

from typing import List, Optional

from fastapi import APIRouter, Request, status
from pydantic import BaseModel, Field

from pmp.api.schemas import TimesheetBatchRequest, TimesheetReviewRequest, TimesheetUpdateRequest, to_dict


router = APIRouter(prefix="/api/timesheets", tags=["快捷工时"])


class TimesheetSettleBatchRequest(BaseModel):
    project_ids: List[int] = Field(..., min_length=1)
    operator: str = "项目经理"
    month_label: str = ""


@router.get("")
def list_timesheets(
    request: Request,
    project_id: Optional[int] = None,
    review_status: Optional[str] = None,
):
    items = request.app.state.container.queries.list_timesheets(
        project_id=project_id,
        review_status=review_status,
    )
    return {"items": items}


@router.post("/batch", status_code=status.HTTP_201_CREATED)
def create_batch(request: Request, body: TimesheetBatchRequest):
    items = request.app.state.container.commands.create_timesheets_batch(
        entries=[to_dict(e) for e in body.entries],
        operator=body.operator,
    )
    return {"items": items}


@router.put("/{entry_id}")
def update_timesheet(request: Request, entry_id: int, body: TimesheetUpdateRequest):
    raw = {k: v for k, v in to_dict(body).items() if v is not None}
    return request.app.state.container.commands.update_timesheet(entry_id, raw)


@router.delete("/{entry_id}")
def delete_timesheet(request: Request, entry_id: int, operator: str = "一线人员", reason: str = "删除误录工时草稿"):
    return request.app.state.container.commands.delete_timesheet(entry_id, operator=operator, reason=reason)


@router.post("/review")
def review_batch(request: Request, body: TimesheetReviewRequest):
    items = request.app.state.container.commands.review_timesheets(
        entry_ids=body.entry_ids,
        review_status=body.review_status,
        reviewer=body.reviewer,
        reason=body.reason,
    )
    return {"items": items}


@router.post("/settle-batch")
def settle_batch(request: Request, body: TimesheetSettleBatchRequest):
    return request.app.state.container.commands.settle_timesheets_batch(
        project_ids=body.project_ids,
        operator=body.operator,
        month_label=body.month_label,
    )
