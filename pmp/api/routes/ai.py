"""AI 辅助分析路由（流式简报 / 异常整改回填 / 只读经营问数 / 决算复盘起草 / 连通检测）。"""

from __future__ import annotations

from typing import Dict, List

from fastapi import APIRouter, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field


router = APIRouter(prefix="/api/ai", tags=["AI 辅助分析"])


class AssistantAskRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=1000)
    history: List[Dict[str, str]] = Field(default_factory=list)


class ClueExtractRequest(BaseModel):
    source_doc_type: str = "会议纪要"
    source_doc_name: str = ""
    raw_text: str = Field(..., min_length=5, max_length=20000)
    operator: str = "项目经理"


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
    request.app.state.container.ai._require_llm()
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
    return request.app.state.container.ai.ask_assistant(payload.question, payload.history)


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
