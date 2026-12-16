"""AI 辅助分析路由（流式简报 / 异常整改回填 / 只读经营问数 / 决算复盘起草 / 连通检测）。"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Query, Request
from fastapi.responses import PlainTextResponse, StreamingResponse
from pydantic import BaseModel, Field

from pmp.application.access_control import narrow_with_frontend_scope, resolve_access_context_from_request


router = APIRouter(prefix="/api/ai", tags=["AI 辅助分析"])


class AssistantAskRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=1000)
    history: List[Dict[str, str]] = Field(default_factory=list)
    scope_project_ids: Optional[List[int]] = None
    scope_branches: Optional[List[str]] = None


class InvestigateRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=1000)
    history: List[Dict[str, str]] = Field(default_factory=list)
    max_rounds: int = Field(default=12, ge=1, le=20)
    max_llm_calls: int = Field(default=3, ge=1, le=5)
    scope_project_ids: Optional[List[int]] = None
    scope_branches: Optional[List[str]] = None
    scope_override: Optional[str] = None
    response_mode: str = Field(default="auto", max_length=16)
    request_id: str = Field(default="", max_length=80)


class SaveReportRequest(BaseModel):
    title: str = Field(default="", max_length=120)
    question: str = Field(..., min_length=1, max_length=2000)
    parent_report_id: Optional[int] = None
    followup_finding_id: str = ""
    scope: Dict[str, Any] = Field(default_factory=dict)
    data_revision: int = 0
    source_fingerprint: str = ""
    mode: str = "llm"
    model: str = ""
    early_stop_reason: str = ""
    markdown_content: str = ""
    content: str = ""
    verification: Dict[str, Any] = Field(default_factory=dict)
    charts: List[Dict[str, Any]] = Field(default_factory=list)
    graph_paths: List[Dict[str, Any]] = Field(default_factory=list)
    round_logs: List[Dict[str, Any]] = Field(default_factory=list)
    evidence_index: List[Dict[str, Any]] = Field(default_factory=list)
    findings: List[Dict[str, Any]] = Field(default_factory=list)
    usage_stats: Dict[str, Any] = Field(default_factory=dict)
    scope_preflight: Dict[str, Any] = Field(default_factory=dict)
    supplement_reason: str = ""
    coverage_summary: Dict[str, Any] = Field(default_factory=dict)


class FollowupReportRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=1000)
    finding_id: str = ""
    max_rounds: int = Field(default=12, ge=1, le=20)
    request_id: str = Field(default="", max_length=80)


class ClueExtractRequest(BaseModel):
    source_doc_type: str = "会议纪要"
    source_doc_name: str = ""
    raw_text: str = Field(..., min_length=5, max_length=20000)
    operator: str = "项目经理"


class BatchTriageRequest(BaseModel):
    project_ids: Optional[List[int]] = None
    force: bool = False
    limit: int = Field(default=10, ge=1, le=30)


@router.get("/status")
def ai_status(request: Request):
    return request.app.state.container.ai.get_status()


@router.post("/test")
def ai_test_connection(request: Request):
    return request.app.state.container.ai.test_connection()


@router.post("/briefing")
def executive_briefing(request: Request):
    return request.app.state.container.ai.generate_executive_briefing()


@router.post("/briefing/stream")
def executive_briefing_stream(request: Request):
    return StreamingResponse(
        request.app.state.container.ai.stream_executive_briefing(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/anomaly-advice/{project_id}")
def anomaly_advice(request: Request, project_id: int):
    return request.app.state.container.ai.generate_anomaly_advice(project_id)


@router.post("/ask")
def assistant_ask(request: Request, payload: AssistantAskRequest):
    ctx = narrow_with_frontend_scope(
        resolve_access_context_from_request(request, request.app.state.container.db),
        requested_project_ids=payload.scope_project_ids,
        requested_branches=payload.scope_branches,
    )
    return request.app.state.container.ai.ask_assistant(
        payload.question, payload.history, access_context=ctx
    )


@router.post("/investigate")
def assistant_investigate(request: Request, payload: InvestigateRequest):
    q = (payload.question or "").strip()
    if not q:
        raise ValueError("请输入您想深入调查的经营问题。")
    ctx = narrow_with_frontend_scope(
        resolve_access_context_from_request(request, request.app.state.container.db),
        requested_project_ids=payload.scope_project_ids,
        requested_branches=payload.scope_branches,
    )
    return request.app.state.container.ai.run_deep_investigation(
        q,
        payload.history,
        max_rounds=payload.max_rounds,
        max_llm_calls=payload.max_llm_calls,
        access_context=ctx,
        request_id=payload.request_id,
        scope_override=payload.scope_override,
        response_mode=payload.response_mode,
    )


@router.post("/investigate/stream")
def assistant_investigate_stream(request: Request, payload: InvestigateRequest):
    q = (payload.question or "").strip()
    if not q:
        raise ValueError("请输入您想深入调查的经营问题。")
    ctx = narrow_with_frontend_scope(
        resolve_access_context_from_request(request, request.app.state.container.db),
        requested_project_ids=payload.scope_project_ids,
        requested_branches=payload.scope_branches,
    )
    return StreamingResponse(
        request.app.state.container.ai.stream_deep_investigation(
            q,
            payload.history,
            max_rounds=payload.max_rounds,
            max_llm_calls=payload.max_llm_calls,
            access_context=ctx,
            request_id=payload.request_id,
            scope_override=payload.scope_override,
            response_mode=payload.response_mode,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/settlement-review/{project_id}")
def settlement_review(request: Request, project_id: int):
    return request.app.state.container.ai.generate_settlement_review(project_id)


@router.post("/trend-forecast/{project_id}")
def trend_forecast_advice(request: Request, project_id: int):
    return request.app.state.container.ai.generate_trend_forecast_advice(project_id)


@router.post("/extract-clues/{project_id}")
def extract_clues(request: Request, project_id: int, payload: ClueExtractRequest):
    return request.app.state.container.ai.extract_unstructured_clues(
        project_id=project_id,
        source_doc_type=payload.source_doc_type,
        source_doc_name=payload.source_doc_name,
        raw_text=payload.raw_text,
        operator=payload.operator,
    )


@router.post("/triage/batch")
def batch_contextual_triage(request: Request, payload: BatchTriageRequest):
    return request.app.state.container.ai.generate_batch_triage(
        project_ids=payload.project_ids,
        force_refresh=payload.force,
        limit=payload.limit,
    )


@router.get("/triage/{project_id}")
def get_cached_triage(request: Request, project_id: int):
    queries = request.app.state.container.queries
    report = queries.get_latest_ai_triage(project_id)
    is_stale = False
    if report:
        try:
            current = queries.build_project_fact_packet(project_id)
            is_stale = str(report.get("fact_packet_hash") or "") != str(current.get("fact_packet_hash") or "")
        except Exception:
            is_stale = False
    return {"cached": bool(report), "report": report, "is_stale": is_stale}


@router.post("/triage/{project_id}")
def run_contextual_triage(request: Request, project_id: int, force: bool = Query(default=False)):
    return request.app.state.container.ai.generate_contextual_triage(
        project_id=project_id,
        force_refresh=force,
    )


@router.post("/investigate/{investigation_id}/stop")
def stop_investigation(request: Request, investigation_id: str):
    stopped = request.app.state.container.ai.stop_investigation(investigation_id)
    return {"ok": True, "investigation_id": investigation_id, "stopped": stopped}


@router.post("/reports")
def save_report(request: Request, payload: SaveReportRequest):
    ctx = resolve_access_context_from_request(request, request.app.state.container.db)
    return request.app.state.container.ai.save_investigation_report(
        payload.model_dump(), access_context=ctx
    )


@router.get("/reports")
def list_reports(request: Request, limit: int = Query(default=50, ge=1, le=200)):
    ctx = resolve_access_context_from_request(request, request.app.state.container.db)
    reports = request.app.state.container.ai.list_investigation_reports(
        access_context=ctx, limit=limit
    )
    return {"count": len(reports), "reports": reports}


@router.get("/reports/{report_id}")
def get_report(request: Request, report_id: int):
    ctx = resolve_access_context_from_request(request, request.app.state.container.db)
    return request.app.state.container.ai.get_investigation_report(
        report_id, access_context=ctx
    )


@router.delete("/reports/{report_id}")
def delete_report(request: Request, report_id: int):
    ctx = resolve_access_context_from_request(request, request.app.state.container.db)
    return request.app.state.container.ai.delete_investigation_report(
        report_id, access_context=ctx
    )


@router.get("/reports/{report_id}/export")
def export_report(
    request: Request,
    report_id: int,
    fmt: str = Query(default=""),
    format: str = Query(default=""),
):
    chosen_fmt = (fmt or format or "markdown").strip().lower()
    ctx = resolve_access_context_from_request(request, request.app.state.container.db)
    res = request.app.state.container.ai.export_investigation_report(
        report_id, fmt=chosen_fmt, access_context=ctx
    )
    if chosen_fmt == "json":
        return res
    disp = "attachment; filename=\"" + str(res["filename"]) + "\""
    return PlainTextResponse(
        res["content"],
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": disp},
    )


@router.post("/reports/{report_id}/followup")
def followup_report(request: Request, report_id: int, payload: FollowupReportRequest):
    ctx = resolve_access_context_from_request(request, request.app.state.container.db)
    return request.app.state.container.ai.followup_investigation_report(
        report_id,
        payload.question,
        finding_id=payload.finding_id,
        max_rounds=payload.max_rounds,
        access_context=ctx,
        request_id=payload.request_id,
    )


class ProactiveConfigUpdateRequest(BaseModel):
    periodic_llm_enabled: Optional[bool] = None
    enabled_triggers: Optional[List[str]] = None
    max_llm_calls_per_run: Optional[int] = Field(default=None, ge=1, le=30)
    max_concurrent_runs: Optional[int] = Field(default=None, ge=1, le=3)


class ProactiveRunRequest(BaseModel):
    trigger_type: str = "manual"
    trigger_source: str = ""
    use_llm: Optional[bool] = None


class ProactiveReviewRequest(BaseModel):
    action: str
    note: str = ""


class ProactiveFollowupRequest(BaseModel):
    question: str = ""
    max_rounds: int = Field(default=10, ge=1, le=20)


class ProactivePromoteRequest(BaseModel):
    project_id: int
    evidence_note: str = Field(..., min_length=4, max_length=1000)
    operator: str = "系统用户"


@router.get("/proactive/config")
def get_proactive_config(request: Request):
    return request.app.state.container.proactive.get_config()


@router.put("/proactive/config")
def update_proactive_config(request: Request, payload: ProactiveConfigUpdateRequest):
    ctx = resolve_access_context_from_request(request, request.app.state.container.db)
    body = {k: v for k, v in payload.model_dump().items() if v is not None}
    return request.app.state.container.proactive.update_config(body, access_context=ctx)


@router.post("/proactive/run")
def run_proactive_scan(request: Request, payload: ProactiveRunRequest):
    ctx = resolve_access_context_from_request(request, request.app.state.container.db)
    return request.app.state.container.proactive.run_proactive_scan(
        trigger_type=payload.trigger_type,
        trigger_source=payload.trigger_source,
        use_llm=payload.use_llm,
        access_context=ctx,
    )


@router.get("/proactive/tasks")
def list_proactive_tasks(request: Request, limit: int = Query(default=20, ge=1, le=100)):
    items = request.app.state.container.proactive.list_tasks(limit=limit)
    return {"count": len(items), "tasks": items}


@router.get("/proactive/findings")
def list_proactive_findings(
    request: Request,
    status: Optional[str] = Query(default=None),
    include_retracted: bool = Query(default=True),
    limit: int = Query(default=50, ge=1, le=200),
):
    ctx = resolve_access_context_from_request(request, request.app.state.container.db)
    items = request.app.state.container.proactive.list_findings(
        status=status,
        include_retracted=include_retracted,
        access_context=ctx,
        limit=limit,
    )
    return {"count": len(items), "findings": items}


@router.post("/proactive/findings/{finding_id}/review")
def review_proactive_finding(request: Request, finding_id: int, payload: ProactiveReviewRequest):
    ctx = resolve_access_context_from_request(request, request.app.state.container.db)
    return request.app.state.container.proactive.review_finding(
        finding_id,
        action=payload.action,
        note=payload.note,
        access_context=ctx,
    )


@router.post("/proactive/findings/{finding_id}/followup")
def followup_proactive_finding(request: Request, finding_id: int, payload: ProactiveFollowupRequest):
    ctx = resolve_access_context_from_request(request, request.app.state.container.db)
    return request.app.state.container.proactive.followup_finding(
        finding_id,
        question=payload.question,
        max_rounds=payload.max_rounds,
        access_context=ctx,
    )


@router.post("/proactive/findings/{finding_id}/promote")
def promote_proactive_finding(request: Request, finding_id: int, payload: ProactivePromoteRequest):
    ctx = resolve_access_context_from_request(request, request.app.state.container.db)
    return request.app.state.container.proactive.promote_to_risk_case(
        finding_id,
        project_id=payload.project_id,
        evidence_note=payload.evidence_note,
        operator=payload.operator,
        risk_case_service=request.app.state.container.cases,
        access_context=ctx,
    )
