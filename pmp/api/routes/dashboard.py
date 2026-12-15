"""元数据、经营驾驶舱与审计日志路由。"""

from __future__ import annotations

from datetime import date
from typing import Optional

from fastapi import APIRouter, Request

from pmp.application.access_control import resolve_access_context_from_request


router = APIRouter(prefix="/api", tags=["驾驶舱与元数据"])


@router.get("/meta")
def get_meta(request: Request):
    return request.app.state.container.queries.get_metadata()


@router.get("/dashboard")
def get_dashboard(
    request: Request,
    as_of: date | None = None,
    business_type: str = "",
    branch: str = "",
):
    c = request.app.state.container
    ctx = resolve_access_context_from_request(request, c.db)
    allowed = None if ctx.is_full_access else set(ctx.allowed_project_ids or [])
    return c.queries.get_dashboard(
        as_of=as_of,
        business_type=business_type,
        branch=branch,
        allowed_project_ids=allowed,
    )


@router.get("/correlations/portfolio")
def get_portfolio_correlations(request: Request, as_of: date | None = None):
    c = request.app.state.container
    ctx = resolve_access_context_from_request(request, c.db)
    corr = c.queries.get_portfolio_correlations(as_of=as_of)
    if not ctx.is_full_access:
        allowed = set(ctx.allowed_project_ids or [])
        for key in (
            "shared_customer_risks",
            "shared_manager_overload",
            "systemic_cost_overruns",
            "systemic_lifecycle_gaps",
            "labor_allocation_anomalies",
            "high_risk_inventory_projects",
        ):
            if isinstance(corr.get(key), list):
                filtered_groups = []
                for g in corr[key]:
                    if isinstance(g.get("projects"), list):
                        projs = [p for p in g["projects"] if int(p.get("id") or p.get("project_id") or 0) in allowed]
                        if projs:
                            filtered_groups.append({**g, "projects": projs, "project_count": len(projs)})
                    else:
                        pid = g.get("project_id") or g.get("id")
                        if pid is not None and int(pid) in allowed:
                            filtered_groups.append(g)
                corr[key] = filtered_groups
    return corr


@router.get("/as-of-dates")
def get_as_of_dates(request: Request):
    return request.app.state.container.queries.get_available_as_of_dates()


@router.get("/audits")
def list_audits(request: Request, project_id: Optional[int] = None, limit: int = 80):
    c = request.app.state.container
    ctx = resolve_access_context_from_request(request, c.db)
    if not ctx.is_full_access:
        allowed = set(ctx.allowed_project_ids or [])
        if project_id is not None and int(project_id) not in allowed:
            return {"items": []}
        items = c.queries.list_audits(project_id=project_id, limit=limit)
        items = [it for it in items if it.get("project_id") in allowed]
        return {"items": items}
    items = c.queries.list_audits(project_id=project_id, limit=limit)
    return {"items": items}
