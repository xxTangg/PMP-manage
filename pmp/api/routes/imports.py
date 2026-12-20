"""Excel 经营数据接入、字段映射确认、历史批次查询与样例模板下载路由。"""

from __future__ import annotations

import base64
from typing import Any, Dict, List, Literal, Optional

from fastapi import APIRouter, Request
from fastapi.responses import Response
from pydantic import BaseModel, Field


router = APIRouter(prefix="/api/imports", tags=["Excel 经营数据接入"])


class ExcelParseRequest(BaseModel):
    filename: str = Field(..., min_length=1)
    content_base64: str = Field(..., min_length=1)
    operator: str = "项目经理"


class SheetConfigInput(BaseModel):
    sheet_name: str
    role: Literal["project_summary", "budget_cost", "cost_plan", "milestones", "revenue_ledger",
                  "process_settlement", "payment_plan", "labor_allocation", "ledger", "contracts",
                  "invoice_tracking", "ignore"] = "ignore"
    amount_unit: Optional[Literal["元", "万元"]] = None
    mapping: Dict[str, str] = Field(default_factory=dict)


class ExcelConfirmRequest(BaseModel):
    draft_token: str
    data_as_of: str
    amount_unit: Literal["元", "万元"] = "元"
    amount_scope: Literal["cumulative", "period", "transaction"] = "cumulative"
    data_source_trust: Literal["填报数据", "项目管理部复核", "财资部确认"] = "填报数据"
    baseline_change_approved: bool = False
    baseline_change_basis: str = ""
    labor_dual_signed: bool = False
    task_assignments: Dict[str, str] = Field(default_factory=dict)
    business_type_overrides: Dict[str, str] = Field(default_factory=dict)
    sheet_configs: Optional[List[SheetConfigInput]] = None
    edited_sheets: Optional[Dict[str, List[List[Any]]]] = None
    operator: str = "项目经理"
    note: str = ""


class GridParseRequest(BaseModel):
    sheets: Dict[str, List[List[Any]]]
    filename: str = ""
    operator: str = "项目经理"


@router.get("/batches")
def list_import_batches(request: Request, limit: int = 30):
    items = request.app.state.container.imports.list_import_batches(limit=limit)
    return {"items": items}


@router.get("/template")
def download_sample_template(request: Request, scope: Literal["core", "full", "pilot"] = "full"):
    data = request.app.state.container.imports.build_sample_template_bytes(scope=scope)
    return Response(
        content=data,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="pmp_operating_ledger_template.xlsx"'},
    )


@router.get("/grid/template")
def get_grid_template(request: Request, include_sample: bool = False, scope: Literal["core", "full", "pilot"] = "full"):
    sheets = request.app.state.container.imports.get_template_grid(include_sample=include_sample, scope=scope)
    return {"sheets": sheets}


@router.get("/projects/{project_id}/grid")
def get_project_grid(request: Request, project_id: int, scope: Literal["core", "full"] = "full"):
    return request.app.state.container.imports.get_project_grid(project_id, scope=scope)


@router.post("/parse-grid")
def parse_grid_data(request: Request, body: GridParseRequest):
    return request.app.state.container.imports.parse_grid(
        sheets=body.sheets,
        filename=body.filename,
        operator=body.operator,
    )


@router.get("/batches/{batch_id}/download")
def download_import_batch_file(request: Request, batch_id: int):
    filename, content_bytes = request.app.state.container.imports.get_batch_file(batch_id)
    from urllib.parse import quote
    encoded = quote(filename)
    return Response(
        content=content_bytes,
        media_type=("text/csv" if filename.lower().endswith(".csv") else
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{encoded}"},
    )


@router.post("/parse")
def parse_excel(request: Request, body: ExcelParseRequest):
    try:
        raw_bytes = base64.b64decode(body.content_base64)
    except Exception as exc:
        raise ValueError(f"文件 Base64 解码失败：{exc}") from exc
    return request.app.state.container.imports.parse_workbook(
        filename=body.filename,
        content_bytes=raw_bytes,
        operator=body.operator,
    )


@router.post("/preview")
def preview_import(request: Request, body: ExcelConfirmRequest):
    return request.app.state.container.imports.recalculate_preview(**body.model_dump())


@router.post("/confirm")
def confirm_excel_import(request: Request, body: ExcelConfirmRequest):
    res = request.app.state.container.imports.confirm_import(**body.model_dump())
    try:
        proactive_res = request.app.state.container.proactive.on_import_complete(
            batch_id=res.get("import_batch_id") or res.get("batch_id"),
            operator=body.operator,
        )
        res["proactive_scan"] = proactive_res
        if isinstance(res.get("risk_reconciliation"), dict):
            res["risk_reconciliation"]["retracted_findings_count"] = int(
                (proactive_res or {}).get("findings_retracted") or 0
            )
    except Exception:
        pass
    try:
        request.app.state.container.cases.sync_cases()
    except Exception:
        pass
    return res
