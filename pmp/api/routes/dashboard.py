"""元数据、经营驾驶舱与审计日志路由。"""

from __future__ import annotations

from datetime import date
from typing import Optional

from fastapi import APIRouter, Request


router = APIRouter(prefix="/api", tags=["驾驶舱与元数据"])


@router.get("/meta")
def get_meta(request: Request):
    return request.app.state.container.queries.get_metadata()


@router.get("/dashboard")
def get_dashboard(request: Request, as_of: date | None = None):
    return request.app.state.container.queries.get_dashboard(as_of=as_of)


@router.get("/correlations/portfolio")
def get_portfolio_correlations(request: Request, as_of: date | None = None):
    return request.app.state.container.queries.get_portfolio_correlations(as_of=as_of)


@router.get("/as-of-dates")
def get_as_of_dates(request: Request):
    return request.app.state.container.queries.get_available_as_of_dates()


@router.get("/audits")
def list_audits(request: Request, project_id: Optional[int] = None, limit: int = 80):
    items = request.app.state.container.queries.list_audits(project_id=project_id, limit=limit)
    return {"items": items}
