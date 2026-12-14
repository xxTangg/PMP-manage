"""Neo4j 语义对齐知识图谱 REST API：状态探测、全量同步与 Cypher 归因查询。"""

from __future__ import annotations

from fastapi import APIRouter, Query, Request


router = APIRouter(prefix="/api/graph", tags=["语义知识图谱"])


@router.get("/status")
def get_graph_status(request: Request):
    return request.app.state.container.graph_kg.get_status()


@router.post("/sync")
def sync_graph(request: Request):
    return request.app.state.container.graph_kg.sync_all()


@router.post("/sync/{project_id}")
def sync_project_graph(request: Request, project_id: int):
    return request.app.state.container.graph_kg.sync_project(project_id)


@router.get("/projects/{project_id}/evidence")
def get_project_semantic_evidence(request: Request, project_id: int):
    return request.app.state.container.graph_kg.build_project_semantic_evidence(project_id)


@router.get("/projects/{project_id}/loss-attribution")
def get_project_loss_attribution(request: Request, project_id: int):
    return request.app.state.container.graph_kg.query_project_loss_attribution(project_id)


@router.get("/projects/{project_id}/compliance")
def get_project_node_compliance(
    request: Request,
    project_id: int,
    activity_code: str = Query(default="", max_length=32),
):
    return request.app.state.container.graph_kg.query_node_policy_compliance(
        project_id, activity_code=activity_code
    )


@router.get("/projects/{project_id}/impact")
def get_project_downstream_impact(
    request: Request,
    project_id: int,
    activity_code: str = Query(default="", max_length=32),
    max_hops: int = Query(default=4, ge=1, le=6),
):
    return request.app.state.container.graph_kg.query_downstream_impact_chain(
        project_id, activity_code=activity_code, max_hops=max_hops
    )


@router.get("/projects/{project_id}/upstream")
def get_project_upstream_root_cause(
    request: Request,
    project_id: int,
    activity_code: str = Query(default="", max_length=32),
    max_hops: int = Query(default=4, ge=1, le=6),
):
    return request.app.state.container.graph_kg.query_upstream_root_cause_chain(
        project_id, activity_code=activity_code, max_hops=max_hops
    )


@router.get("/portfolio/summary")
def get_portfolio_graph_summary(
    request: Request,
    limit: int = Query(default=10, ge=1, le=50),
):
    return request.app.state.container.graph_kg.query_portfolio_loss_and_violations(limit=limit)


@router.get("/lineage/fields")
def get_field_lineage(
    request: Request,
    table: str = Query(default="", max_length=64),
    column: str = Query(default="", max_length=64),
    keyword: str = Query(default="", max_length=64),
    limit: int = Query(default=30, ge=1, le=100),
):
    return request.app.state.container.graph_kg.query_field_lineage(
        table=table, column=column, keyword=keyword, limit=limit
    )


@router.get("/lineage/attachments")
def get_attachment_mapping(
    request: Request,
    attachment_no: int = Query(default=0, ge=0, le=20),
):
    return request.app.state.container.graph_kg.query_attachment_mapping(attachment_no=attachment_no)


@router.get("/gaps/overdue")
def get_overdue_field_gaps(
    request: Request,
    project_id: int = Query(default=0, ge=0),
    owner_role: str = Query(default="", max_length=64),
    overdue_only: bool = Query(default=False),
    limit: int = Query(default=50, ge=1, le=200),
):
    return request.app.state.container.graph_kg.query_overdue_field_gaps(
        project_id=project_id,
        owner_role=owner_role,
        overdue_only=overdue_only,
        limit=limit,
    )
