"""Neo4j 语义对齐知识图谱 REST API：状态探测、全量同步与 Cypher 归因查询。"""

from __future__ import annotations

from fastapi import APIRouter, Query, Request

from pmp.application.access_control import (
    require_project_access_from_request,
    resolve_access_context_from_request,
)


router = APIRouter(prefix="/api/graph", tags=["语义知识图谱"])


@router.get("/status")
def get_graph_status(request: Request):
    return request.app.state.container.graph_kg.get_status()


@router.get("/consistency")
def get_graph_consistency(request: Request):
    return request.app.state.container.graph_kg.check_sync_consistency()


@router.post("/sync")
def sync_graph(request: Request):
    return request.app.state.container.graph_kg.sync_all()


@router.post("/sync/{project_id}")
def sync_project_graph(request: Request, project_id: int):
    c = request.app.state.container
    require_project_access_from_request(request, c.db, project_id, action="同步该项目图谱")
    return c.graph_kg.sync_project(project_id)


@router.get("/projects/{project_id}/evidence")
def get_project_semantic_evidence(request: Request, project_id: int):
    c = request.app.state.container
    require_project_access_from_request(request, c.db, project_id, action="查看项目语义证据")
    return c.graph_kg.build_project_semantic_evidence(project_id)


@router.get("/projects/{project_id}/loss-attribution")
def get_project_loss_attribution(request: Request, project_id: int):
    c = request.app.state.container
    require_project_access_from_request(request, c.db, project_id, action="查看项目亏损归因图谱")
    return c.graph_kg.query_project_loss_attribution(project_id)


@router.get("/projects/{project_id}/compliance")
def get_project_node_compliance(
    request: Request,
    project_id: int,
    activity_code: str = Query(default="", max_length=32),
):
    c = request.app.state.container
    require_project_access_from_request(request, c.db, project_id, action="查看项目合规图谱")
    return c.graph_kg.query_node_policy_compliance(
        project_id, activity_code=activity_code
    )


@router.get("/projects/{project_id}/impact")
def get_project_downstream_impact(
    request: Request,
    project_id: int,
    activity_code: str = Query(default="", max_length=32),
    max_hops: int = Query(default=4, ge=1, le=6),
):
    c = request.app.state.container
    require_project_access_from_request(request, c.db, project_id, action="查看项目下游影响图谱")
    return c.graph_kg.query_downstream_impact_chain(
        project_id, activity_code=activity_code, max_hops=max_hops
    )


@router.get("/projects/{project_id}/upstream")
def get_project_upstream_root_cause(
    request: Request,
    project_id: int,
    activity_code: str = Query(default="", max_length=32),
    max_hops: int = Query(default=4, ge=1, le=6),
):
    c = request.app.state.container
    require_project_access_from_request(request, c.db, project_id, action="查看项目上游根因图谱")
    return c.graph_kg.query_upstream_root_cause_chain(
        project_id, activity_code=activity_code, max_hops=max_hops
    )


@router.get("/portfolio/summary")
def get_portfolio_graph_summary(
    request: Request,
    limit: int = Query(default=10, ge=1, le=50),
):
    c = request.app.state.container
    ctx = resolve_access_context_from_request(request, c.db)
    res = c.graph_kg.query_portfolio_loss_and_violations(limit=limit)
    if not ctx.is_full_access and isinstance(res, dict):
        allowed = set(ctx.allowed_project_ids or [])
        for key in ("loss_and_overrun_projects", "projects", "loss_projects", "top_violations"):
            if isinstance(res.get(key), list):
                res[key] = [
                    it for it in res[key]
                    if int(it.get("project_id") or it.get("id") or 0) in allowed
                ]
        if isinstance(res.get("policy_violation_hotspots"), list):
            for hotspot in res["policy_violation_hotspots"]:
                if isinstance(hotspot.get("projects"), list):
                    hotspot["projects"] = [
                        pr for pr in hotspot["projects"]
                        if int(pr.get("project_id") or pr.get("id") or 0) in allowed
                    ]
                    hotspot["project_count"] = len(hotspot["projects"])
        if isinstance(res.get("problematic_activities"), list):
            for act in res["problematic_activities"]:
                if isinstance(act.get("projects"), list):
                    act["projects"] = [
                        pr for pr in act["projects"]
                        if int(pr.get("project_id") or pr.get("id") or 0) in allowed
                    ]
                    act["project_count"] = len(act["projects"])
    return res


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


@router.get("/projects/{project_id}/entities")
def get_project_entity_network(request: Request, project_id: int):
    c = request.app.state.container
    require_project_access_from_request(request, c.db, project_id, action="查看项目实体网络")
    return c.graph_kg.query_project_entity_network(project_id)


@router.get("/entities/cross-project")
def get_cross_project_entity_links(
    request: Request,
    entity_type: str = Query(default="", max_length=32),
    keyword: str = Query(default="", max_length=64),
    limit: int = Query(default=30, ge=1, le=100),
):
    c = request.app.state.container
    ctx = resolve_access_context_from_request(request, c.db)
    res = c.graph_kg.query_cross_project_entity_links(
        entity_type=entity_type,
        keyword=keyword,
        limit=limit,
    )
    if not ctx.is_full_access and isinstance(res, dict):
        allowed = set(ctx.allowed_project_ids or [])
        items = res.get("items") or res.get("entities") or []
        filtered = []
        for it in items:
            pids = [int(p.get("project_id") or p.get("id") or 0) for p in (it.get("projects") or []) if isinstance(p, dict)]
            if not pids or any(pid in allowed for pid in pids):
                filtered.append(it)
        if "items" in res:
            res["items"] = filtered
        if "entities" in res:
            res["entities"] = filtered
    return res


# ------------------------------------------------------------------
# P1.2 & P1.3：实体稳定标识、别名、合并/拆分/撤销与五态关联可信度 API
# ------------------------------------------------------------------


@router.get("/entities/canonical")
def list_canonical_entities(
    request: Request,
    entity_type: str = Query(default="", max_length=32),
    keyword: str = Query(default="", max_length=64),
    include_merged: bool = Query(default=False),
):
    return request.app.state.container.entity_resolution.list_entities(
        entity_type=entity_type,
        keyword=keyword,
        include_merged=include_merged,
    )


@router.post("/entities/resolve")
async def resolve_canonical_entity(request: Request):
    body = await request.json()
    return request.app.state.container.entity_resolution.resolve_or_create_entity(
        entity_type=str(body.get("entity_type") or ""),
        name=str(body.get("name") or ""),
        external_code=str(body.get("external_code") or ""),
        branch=str(body.get("branch") or ""),
        staff_type=str(body.get("staff_type") or ""),
        operator=str(body.get("operator") or "管理员"),
    )


@router.post("/entities/alias")
async def register_entity_alias(request: Request):
    body = await request.json()
    return request.app.state.container.entity_resolution.register_alias(
        canonical_entity_id=int(body["canonical_entity_id"]),
        alias_name=str(body.get("alias_name") or ""),
        context_branch=str(body.get("context_branch") or ""),
        context_staff_type=str(body.get("context_staff_type") or ""),
        match_status=str(body.get("match_status") or "已明确关联"),
        operator=str(body.get("operator") or "管理员"),
        reason=str(body.get("reason") or ""),
    )


@router.post("/entities/merge")
async def confirm_entity_merge(request: Request):
    body = await request.json()
    return request.app.state.container.entity_resolution.confirm_merge(
        source_entity_id=int(body["source_entity_id"]),
        target_entity_id=int(body["target_entity_id"]),
        operator=str(body.get("operator") or "管理员"),
        reason=str(body.get("reason") or ""),
    )


@router.post("/entities/split")
async def split_canonical_entity(request: Request):
    body = await request.json()
    return request.app.state.container.entity_resolution.split_entity(
        canonical_entity_id=int(body["canonical_entity_id"]),
        alias_name=str(body.get("alias_name") or ""),
        new_branch=str(body.get("new_branch") or ""),
        new_staff_type=str(body.get("new_staff_type") or ""),
        operator=str(body.get("operator") or "管理员"),
        reason=str(body.get("reason") or ""),
    )


@router.post("/entities/undo/{audit_id}")
async def undo_entity_resolution(request: Request, audit_id: int):
    body = await request.json() if (await request.body()) else {}
    return request.app.state.container.entity_resolution.undo_resolution(
        audit_id=audit_id,
        operator=str(body.get("operator") or "管理员"),
        reason=str(body.get("reason") or ""),
    )


@router.get("/entities/audits")
def list_entity_resolution_audits(
    request: Request,
    entity_type: str = Query(default="", max_length=32),
    limit: int = Query(default=50, ge=1, le=200),
):
    return {
        "items": request.app.state.container.entity_resolution.list_audits(
            entity_type=entity_type,
            limit=limit,
        )
    }


@router.get("/projects/{project_id}/links")
def list_project_trust_links(request: Request, project_id: int):
    return request.app.state.container.entity_resolution.list_project_links(project_id)


@router.post("/links/confirm")
async def confirm_trust_link(request: Request):
    body = await request.json()
    return request.app.state.container.entity_resolution.confirm_or_upsert_link(
        project_id=int(body["project_id"]),
        src_type=str(body["src_type"]),
        src_id=str(body["src_id"]),
        rel_type=str(body.get("rel_type") or "maps_to"),
        dst_type=str(body["dst_type"]),
        dst_id=str(body["dst_id"]),
        trust_state=str(body.get("trust_state") or "已明确关联"),
        relation_semantics=str(body.get("relation_semantics") or "verified_dependency"),
        link_source=str(body.get("link_source") or "manual_confirm"),
        rule_version=str(body.get("rule_version") or ""),
        evidence_ref=str(body.get("evidence_ref") or ""),
        confirmed_by=str(body.get("confirmed_by") or "管理员"),
        note=str(body.get("note") or ""),
    )


@router.post("/links/{link_id}/state")
async def update_trust_link_state(request: Request, link_id: int):
    body = await request.json()
    return request.app.state.container.entity_resolution.update_link_state(
        link_id=link_id,
        trust_state=str(body.get("trust_state") or "尚未关联"),
        operator=str(body.get("operator") or "管理员"),
        note=str(body.get("note") or ""),
    )


@router.get("/projects/{project_id}/trace")
def get_project_evidence_chain_trace(
    request: Request,
    project_id: int,
    direction: str = Query(default="both", pattern="^(both|forward|backward)$"),
):
    from pmp.application.graph_entity_ext import query_project_evidence_chain_trace

    c = request.app.state.container
    require_project_access_from_request(request, c.db, project_id, action="查看项目正反向证据穿透链路")
    return query_project_evidence_chain_trace(c.db, project_id, direction=direction)
