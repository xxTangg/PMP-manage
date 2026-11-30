"""一日一填报快捷工时与审核路由。"""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Request, status

from pmp.api.schemas import TimesheetBatchRequest, TimesheetReviewRequest, to_dict


router = APIRouter(prefix="/api/timesheets", tags=["快捷工时"])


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


@router.post("/review")
def review_batch(request: Request, body: TimesheetReviewRequest):
    items = request.app.state.container.commands.review_timesheets(
        entry_ids=body.entry_ids,
        review_status=body.review_status,
        reviewer=body.reviewer,
        reason=body.reason,
    )
    return {"items": items}
