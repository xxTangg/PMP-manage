"""元数据、经营驾驶舱与审计日志路由。"""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Request


router = APIRouter(prefix="/api", tags=["驾驶舱与元数据"])


@router.get("/meta")
def get_meta(request: Request):
    return request.app.state.container.queries.get_metadata()


@router.get("/dashboard")
def get_dashboard(request: Request):
    return request.app.state.container.queries.get_dashboard()


@router.get("/audits")
def list_audits(request: Request, project_id: Optional[int] = None, limit: int = 80):
    items = request.app.state.container.queries.list_audits(project_id=project_id, limit=limit)
    return {"items": items}
