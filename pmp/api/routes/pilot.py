"""极简盘账 API 路由：13 列跨年在线盘账表、模板与诊断报告导出、一键幂等入库、年度切片总览与演示样板重置。"""

from __future__ import annotations

import base64
from datetime import date
from typing import Any, Dict, List, Optional
from urllib.parse import quote

from fastapi import APIRouter, Request
from fastapi.responses import Response
from pydantic import BaseModel, Field


router = APIRouter(prefix="/api/pilot", tags=["极简盘账"])


class PilotSaveGridRequest(BaseModel):
    rows: Optional[List[List[Any]]] = None
    sheets: Optional[Dict[str, List[List[Any]]]] = None
    row_meta: Optional[List[Optional[Dict[str, Any]]]] = None
    filename: str = ""
    operator: str = "云安全部"
    as_of: Optional[str] = None


class PilotUploadRequest(BaseModel):
    filename: str = Field(..., min_length=1)
    content_base64: str = Field(..., min_length=1)
    operator: str = "云安全部"
    as_of: Optional[str] = None


class PilotDetailsUpdateRequest(BaseModel):
    milestones: Optional[List[Dict[str, Any]]] = None
    payment_plan: Optional[List[Dict[str, Any]]] = None
    note: Optional[str] = None
    operator: str = "云安全部"


class PilotResetDemoRequest(BaseModel):
    operator: str = "演示初始化"
    as_of: Optional[str] = None


def _parse_as_of(raw: Optional[str]) -> Optional[date]:
    if not raw or not raw.strip():
        return None
    try:
        return date.fromisoformat(raw.strip())
    except ValueError as exc:
        raise ValueError(f"日期格式无效：{raw}（需为 YYYY-MM-DD）") from exc


@router.get("/overview")
def get_pilot_overview(request: Request, year: Optional[str] = None, as_of: Optional[str] = None):
    return request.app.state.container.pilot.get_overview(
        as_of=_parse_as_of(as_of),
        year=year or "all",
    )


@router.get("/export")
def export_pilot_diagnosis_report(request: Request, year: Optional[str] = None, as_of: Optional[str] = None):
    data, fname = request.app.state.container.pilot.export_diagnosis_xlsx(
        as_of=_parse_as_of(as_of),
        year=year or "all",
    )
    encoded = quote(fname)
    return Response(
        content=data,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{encoded}"},
    )


@router.get("/grid")
def get_pilot_grid(request: Request):
    return request.app.state.container.pilot.export_grid()


@router.get("/template")
def download_pilot_template(request: Request, include_sample: bool = False):
    data = request.app.state.container.pilot.build_template_bytes(include_sample=include_sample)
    fname = "项目盘账表_13列样板.xlsx" if include_sample else "项目盘账表_13列空白模板.xlsx"
    encoded = quote(fname)
    return Response(
        content=data,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{encoded}"},
    )


@router.post("/save-grid")
def save_pilot_grid(request: Request, body: PilotSaveGridRequest):
    return request.app.state.container.pilot.save_grid(
        rows=body.rows,
        sheets=body.sheets,
        row_meta=body.row_meta,
        filename=body.filename,
        operator=body.operator,
        as_of=_parse_as_of(body.as_of),
    )


@router.post("/upload")
def upload_pilot_file(request: Request, body: PilotUploadRequest):
    try:
        raw_bytes = base64.b64decode(body.content_base64)
    except Exception as exc:
        raise ValueError(f"文件 Base64 解码失败：{exc}") from exc
    return request.app.state.container.pilot.upload_file(
        filename=body.filename,
        content_bytes=raw_bytes,
        operator=body.operator,
        as_of=_parse_as_of(body.as_of),
    )


@router.post("/reset-demo")
def reset_pilot_demo(request: Request, body: Optional[PilotResetDemoRequest] = None):
    payload = body or PilotResetDemoRequest()
    return request.app.state.container.pilot.reset_demo(
        operator=payload.operator,
        as_of=_parse_as_of(payload.as_of),
    )


@router.get("/projects/{project_id}/details")
def get_pilot_project_details(request: Request, project_id: int, as_of: Optional[str] = None):
    return request.app.state.container.pilot.get_project_details(
        project_id, as_of=_parse_as_of(as_of)
    )


@router.put("/projects/{project_id}/details")
def update_pilot_project_details(request: Request, project_id: int, body: PilotDetailsUpdateRequest):
    return request.app.state.container.pilot.update_project_details(
        project_id,
        milestones=body.milestones,
        payment_plan=body.payment_plan,
        note=body.note,
        operator=body.operator,
    )
