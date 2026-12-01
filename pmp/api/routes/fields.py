"""可配置管理字段（FieldDefinition）维护路由。"""

from __future__ import annotations

from fastapi import APIRouter, Request, status

from pmp.api.schemas import FieldDefinitionRequest, FieldDefinitionUpdateRequest, to_dict


router = APIRouter(prefix="/api/fields", tags=["管理字段配置"])


@router.get("")
def list_fields(request: Request, active_only: bool = False):
    return {"items": request.app.state.container.queries.list_field_definitions(active_only=active_only)}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_field(request: Request, body: FieldDefinitionRequest):
    return request.app.state.container.commands.create_field_definition(to_dict(body))


@router.put("/{field_id}")
def update_field(request: Request, field_id: int, body: FieldDefinitionUpdateRequest):
    raw = {k: v for k, v in to_dict(body).items() if v is not None}
    return request.app.state.container.commands.update_field_definition(field_id, raw)


@router.delete("/{field_id}")
def delete_field(request: Request, field_id: int):
    request.app.state.container.commands.delete_field_definition(field_id)
    return {"deleted": True, "id": field_id}
