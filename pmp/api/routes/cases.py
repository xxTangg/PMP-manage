"""经营问题与督办闭环路由：列表、详情、人工建单、分派、提交复核、独立复核裁定。"""

from __future__ import annotations

from datetime import date
from typing import Optional

from fastapi import APIRouter, Body, Query, Request


router = APIRouter(prefix="/api/cases", tags=["cases"])


@router.get("")
def list_cases(
    request: Request,
    project_id: Optional[int] = Query(default=None),
    status: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    owner: Optional[str] = Query(default=None),
    unassigned_only: bool = Query(default=False),
    overdue_only: bool = Query(default=False),
    as_of: Optional[date] = Query(default=None),
):
    return request.app.state.container.cases.list_cases(
        project_id=project_id,
        status=status,
        category=category,
        owner=owner,
        unassigned_only=unassigned_only,
        overdue_only=overdue_only,
        as_of=as_of,
    )


@router.get("/{case_id}")
def get_case(request: Request, case_id: int):
    return request.app.state.container.cases.get_case(case_id)


@router.post("")
def create_case(request: Request, payload: dict = Body(...)):
    return request.app.state.container.cases.create_manual_case(payload)


@router.post("/{case_id}/note")
def add_case_note(request: Request, case_id: int, payload: dict = Body(...)):
    return request.app.state.container.cases.add_note(case_id, payload)


@router.post("/{case_id}/assign")
def assign_case(request: Request, case_id: int, payload: dict = Body(...)):
    return request.app.state.container.cases.assign_case(case_id, payload)


@router.post("/{case_id}/submit-review")
def submit_review(request: Request, case_id: int, payload: dict = Body(...)):
    return request.app.state.container.cases.submit_review(case_id, payload)


@router.post("/{case_id}/review")
def review_case(request: Request, case_id: int, payload: dict = Body(...)):
    return request.app.state.container.cases.review_case(case_id, payload)


@router.post("/reconcile")
def reconcile_cases(request: Request, payload: dict = Body(default_factory=dict)):
    project_ids = payload.get("project_ids")
    operator = str(payload.get("operator") or "规则引擎")
    return request.app.state.container.cases.reconcile_after_data_update(
        project_ids=project_ids,
        operator=operator,
    )
