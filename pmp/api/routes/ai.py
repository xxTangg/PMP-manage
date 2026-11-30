"""AI 辅助分析路由（经营简报 / 异常整改建议 / 协议状态）。"""

from __future__ import annotations

from fastapi import APIRouter, Request


router = APIRouter(prefix="/api/ai", tags=["AI 辅助分析"])


@router.get("/status")
def ai_status(request: Request):
    return request.app.state.container.ai.get_status()


@router.post("/briefing")
def executive_briefing(request: Request):
    return request.app.state.container.ai.generate_executive_briefing()


@router.post("/anomaly-advice/{project_id}")
def anomaly_advice(request: Request, project_id: int):
    return request.app.state.container.ai.generate_anomaly_advice(project_id)
