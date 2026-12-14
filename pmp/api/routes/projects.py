"""项目、主档扩展、基线、收支台账、变更整改与决算路由。"""

from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Request, status
from fastapi.responses import FileResponse

from pmp.api.schemas import (
    BaselineInput,
    ChangeRiskCreateRequest,
    ChangeRiskHandleRequest,
    ClueCreateRequest,
    ClueReviewRequest,
    ContractUpsertRequest,
    EntityLinkCreateRequest,
    EvidenceVerifyRequest,
    InvoiceTrackingUpsertRequest,
    LedgerCreateRequest,
    ProgressUpdateRequest,
    ProjectCreateRequest,
    ProjectProfileUpdateRequest,
    SettlementUpdateRequest,
    TimesheetSettleRequest,
    TransitionRequest,
    to_dict,
)


from pmp.application.access_control import (
    require_project_access_from_request,
    resolve_access_context_from_request,
)

router = APIRouter(prefix="/api", tags=["项目与闭环管理"])


@router.get("/projects")
def list_projects(
    request: Request,
    business_type: str = "",
    scale_level: str = "",
    status_filter: str = "",
    alert_level: str = "",
    branch: str = "",
    keyword: str = "",
    as_of: date | None = None,
):
    c = request.app.state.container
    ctx = resolve_access_context_from_request(request, c.db)
    st = request.query_params.get("status", status_filter)
    items = c.queries.list_projects(
        business_type=business_type,
        scale_level=scale_level,
        status=st,
        alert_level=alert_level,
        branch=branch,
        keyword=keyword,
        as_of=as_of,
    )
    items = ctx.filter_project_summaries(items)
    return {"items": items}


@router.post("/projects", status_code=status.HTTP_201_CREATED)
def create_project(request: Request, body: ProjectCreateRequest):
    return request.app.state.container.commands.create_project(to_dict(body))


@router.get("/projects/{project_id}")
def get_project_detail(request: Request, project_id: int, as_of: date | None = None):
    c = request.app.state.container
    require_project_access_from_request(request, c.db, project_id, action="查看项目详情")
    return c.queries.get_project_detail(project_id, as_of=as_of)


@router.put("/projects/{project_id}/profile")
def update_project_profile(request: Request, project_id: int, body: ProjectProfileUpdateRequest):
    c = request.app.state.container
    require_project_access_from_request(request, c.db, project_id, action="更新项目信息")
    raw = {k: v for k, v in to_dict(body).items() if v is not None}
    return c.commands.update_project_profile(project_id, raw)


@router.delete("/projects/{project_id}")
def delete_opportunity_project(request: Request, project_id: int, operator: str = "项目经理", reason: str = "删除误建商机项目"):
    c = request.app.state.container
    require_project_access_from_request(request, c.db, project_id, action="删除项目")
    return c.commands.delete_opportunity_project(project_id, operator=operator, reason=reason)


@router.get("/projects/{project_id}/anomaly-panel")
def get_project_anomaly(request: Request, project_id: int):
    c = request.app.state.container
    require_project_access_from_request(request, c.db, project_id, action="查看项目异常面板")
    return c.queries.get_project_anomaly_panel(project_id)


@router.get("/projects/{project_id}/forecast")
def get_project_forecast(request: Request, project_id: int):
    c = request.app.state.container
    require_project_access_from_request(request, c.db, project_id, action="查看项目趋势预测")
    return c.queries.get_project_forecast_bundle(project_id)


@router.get("/projects/{project_id}/lifecycle")
def get_project_lifecycle(request: Request, project_id: int, as_of: date | None = None):
    c = request.app.state.container
    require_project_access_from_request(request, c.db, project_id, action="查看项目流程状态")
    return c.queries.get_project_lifecycle(project_id, as_of=as_of)


@router.get("/projects/{project_id}/profit-bridge")
def get_project_profit_bridge(request: Request, project_id: int):
    c = request.app.state.container
    require_project_access_from_request(request, c.db, project_id, action="查看项目毛利桥")
    return c.queries.get_project_profit_bridge(project_id)


@router.get("/projects/{project_id}/cost-trace")
def get_project_cost_trace(request: Request, project_id: int, as_of: date | None = None):
    c = request.app.state.container
    require_project_access_from_request(request, c.db, project_id, action="查看项目成本追溯")
    return c.queries.get_project_cost_trace(project_id, as_of=as_of)


@router.get("/projects/{project_id}/impact-graph")
def get_project_impact_graph(request: Request, project_id: int, as_of: date | None = None):
    c = request.app.state.container
    require_project_access_from_request(request, c.db, project_id, action="查看项目影响链路")
    return c.queries.get_project_impact_graph(project_id, as_of=as_of)


@router.get("/projects/{project_id}/attribution")
def get_project_attribution(request: Request, project_id: int, as_of: date | None = None):
    c = request.app.state.container
    require_project_access_from_request(request, c.db, project_id, action="查看项目归因分析")
    return c.queries.get_project_attribution(project_id, as_of=as_of)


@router.get("/programs/{program_group}/consolidation")
def get_program_group_consolidation(request: Request, program_group: str, as_of: date | None = None):
    return request.app.state.container.queries.get_program_group_consolidation(program_group, as_of=as_of)


@router.get("/projects/{project_id}/invoices")
def list_project_invoices(request: Request, project_id: int):
    c = request.app.state.container
    require_project_access_from_request(request, c.db, project_id, action="查看项目发票台账")
    return c.queries.list_project_invoices(project_id)


@router.post("/projects/{project_id}/invoices", status_code=status.HTTP_201_CREATED)
def upsert_project_invoice(request: Request, project_id: int, body: InvoiceTrackingUpsertRequest):
    return request.app.state.container.commands.upsert_invoice_tracking(project_id, to_dict(body))


@router.post("/projects/{project_id}/contracts", status_code=status.HTTP_201_CREATED)
def upsert_contract(request: Request, project_id: int, body: ContractUpsertRequest):
    return request.app.state.container.commands.upsert_contract(project_id, to_dict(body))


@router.post("/projects/{project_id}/evidences/verify")
def verify_evidence(request: Request, project_id: int, body: EvidenceVerifyRequest):
    return request.app.state.container.commands.verify_evidence(project_id, to_dict(body))


@router.get("/projects/{project_id}/evidences/{evidence_id}/file")
def get_evidence_file(request: Request, project_id: int, evidence_id: int, download: bool = False):
    path, name, media = request.app.state.container.commands.get_evidence_file(project_id, evidence_id)
    return FileResponse(path, media_type=media, filename=name,
                        content_disposition_type="attachment" if download else "inline",
                        headers={"X-Content-Type-Options": "nosniff"})


@router.post("/projects/{project_id}/links", status_code=status.HTTP_201_CREATED)
def create_entity_link(request: Request, project_id: int, body: EntityLinkCreateRequest):
    return request.app.state.container.commands.create_entity_link(project_id, to_dict(body))


@router.post("/projects/{project_id}/clues", status_code=status.HTTP_201_CREATED)
def create_manual_clue(request: Request, project_id: int, body: ClueCreateRequest):
    return request.app.state.container.commands.create_manual_clue(project_id, to_dict(body))


@router.post("/clues/{clue_id}/review")
def review_clue(request: Request, clue_id: int, body: ClueReviewRequest):
    return request.app.state.container.commands.review_clue(
        clue_id, body.review_status, body.operator, body.review_note, body.adopt_action
    )


@router.post("/projects/{project_id}/transition")
def transition_project(request: Request, project_id: int, body: TransitionRequest):
    return request.app.state.container.commands.transition_status(
        project_id=project_id,
        target_status=body.target_status,
        operator=body.operator,
        reason=body.reason,
        project_code=body.project_code,
    )


@router.post("/projects/{project_id}/baselines", status_code=status.HTTP_201_CREATED)
def create_baseline(request: Request, project_id: int, body: BaselineInput):
    return request.app.state.container.commands.create_initial_baseline(project_id, to_dict(body))


@router.post("/projects/{project_id}/progress")
def update_progress(request: Request, project_id: int, body: ProgressUpdateRequest):
    return request.app.state.container.commands.update_progress(
        project_id=project_id,
        actual_elapsed_days=body.actual_elapsed_days,
        milestones=body.milestones,
        operator=body.operator,
        reason=body.reason,
        etc_cost=body.etc_cost,
    )


@router.post("/projects/{project_id}/ledgers", status_code=status.HTTP_201_CREATED)
def add_ledger(request: Request, project_id: int, body: LedgerCreateRequest):
    return request.app.state.container.commands.add_ledger_entry(project_id, to_dict(body))


@router.post("/ledgers/{ledger_id}/void")
def void_ledger(request: Request, ledger_id: int, operator: str = "项目经理", reason: str = "手工纠错作废"):
    return request.app.state.container.commands.void_ledger_entry(ledger_id, operator=operator, reason=reason)


@router.post("/projects/{project_id}/timesheets/settle")
def settle_timesheets(request: Request, project_id: int, body: TimesheetSettleRequest):
    return request.app.state.container.commands.settle_timesheets(
        project_id=project_id,
        operator=body.operator,
        month_label=body.month_label,
    )


@router.post("/projects/{project_id}/changes", status_code=status.HTTP_201_CREATED)
def add_change_or_risk(request: Request, project_id: int, body: ChangeRiskCreateRequest):
    return request.app.state.container.commands.add_change_or_risk(project_id, to_dict(body))


@router.post("/changes/{record_id}/handle")
def handle_change_or_risk(request: Request, record_id: int, body: ChangeRiskHandleRequest):
    raw = {k: v for k, v in to_dict(body).items() if v is not None}
    return request.app.state.container.commands.handle_change_or_risk(record_id, raw)


@router.post("/changes/{record_id}/void")
def void_change_or_risk(request: Request, record_id: int, operator: str = "项目经理", reason: str = "作废误录备忘"):
    return request.app.state.container.commands.void_change_or_risk(record_id, operator=operator, reason=reason)


@router.get("/projects/{project_id}/closeout-check")
def get_project_closeout_check(request: Request, project_id: int, as_of: date | None = None):
    return request.app.state.container.queries.get_project_closeout_check(project_id, as_of=as_of)


@router.put("/projects/{project_id}/settlement")
def update_settlement(request: Request, project_id: int, body: SettlementUpdateRequest):
    raw = {k: v for k, v in to_dict(body).items() if v is not None}
    return request.app.state.container.commands.update_settlement(project_id, raw)


@router.get("/projects/{project_id}/snapshots")
def list_project_snapshots(
    request: Request,
    project_id: int,
    prev_id: int = 0,
    curr_id: int = 0,
):
    return request.app.state.container.queries.get_project_snapshots_and_diff(
        project_id,
        prev_snapshot_id=prev_id or None,
        curr_snapshot_id=curr_id or None,
    )


@router.post("/projects/{project_id}/snapshots", status_code=status.HTTP_201_CREATED)
def create_project_snapshot(request: Request, project_id: int, snapshot_date: str = "", note: str = "", operator: str = "项目经理"):
    return request.app.state.container.queries.create_project_snapshot(
        project_id,
        snapshot_date=snapshot_date or None,
        note=note,
        operator=operator,
    )
