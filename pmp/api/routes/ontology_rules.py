"""运行态本体规则编译治理路由：状态总览 / 编译上下文 / AI编译草案 / 全库干跑 / 人工批准启用 / 停用。"""

from __future__ import annotations

from typing import Any, Dict, Optional

from fastapi import APIRouter, Query, Request
from pydantic import BaseModel, Field


router = APIRouter(prefix="/api/ontology-rules", tags=["本体规则运行态编译"])


class CompileDraftRequest(BaseModel):
    object_id: Optional[str] = None
    instruction: str = Field(default="", max_length=1000)


class DryRunRuleRequest(BaseModel):
    object_id: str = Field(..., min_length=1)
    ast_json: Dict[str, Any]
    match_when: str = Field(default="true", pattern="^(true|false)$")


class ActivateRuleRequest(BaseModel):
    object_id: str = Field(..., min_length=1)
    ast_json: Dict[str, Any]
    match_when: str = Field(default="true", pattern="^(true|false)$")
    explanation: str = Field(default="", max_length=2000)
    operator: str = Field(default="项目管理部", max_length=64)
    compiled_by: str = Field(default="", max_length=64)
    model_name: str = Field(default="", max_length=64)
    reason: str = Field(default="干跑验证通过并启用", max_length=200)


class DisableRuleRequest(BaseModel):
    operator: str = Field(default="项目管理部", max_length=64)
    reason: str = Field(default="停用运行态编译规则", max_length=200)


from pmp.domain.ontology import build_ontology_catalog, load_ontology


@router.get("/catalog")
def get_ontology_catalog():
    return build_ontology_catalog(load_ontology())


@router.get("/status")
def list_ontology_rule_statuses(request: Request):
    return request.app.state.container.queries.list_ontology_rule_statuses()


@router.get("/{rule_id}/context")
def get_rule_compilation_context(
    request: Request,
    rule_id: str,
    object_id: Optional[str] = Query(default=None),
):
    return request.app.state.container.queries.get_rule_compilation_context(
        rule_id=rule_id,
        object_id=object_id,
    )


@router.post("/{rule_id}/compile-draft")
def compile_rule_draft(request: Request, rule_id: str, payload: CompileDraftRequest):
    return request.app.state.container.ai.compile_ontology_rule_draft(
        rule_id=rule_id,
        object_id=payload.object_id,
        instruction=payload.instruction,
    )


@router.post("/{rule_id}/dry-run")
def dry_run_compiled_rule(request: Request, rule_id: str, payload: DryRunRuleRequest):
    return request.app.state.container.queries.dry_run_compiled_rule(
        rule_id=rule_id,
        object_id=payload.object_id,
        ast_json=payload.ast_json,
        match_when=payload.match_when,
    )


@router.post("/{rule_id}/activate")
def activate_compiled_rule(request: Request, rule_id: str, payload: ActivateRuleRequest):
    return request.app.state.container.queries.activate_compiled_rule(
        rule_id=rule_id,
        object_id=payload.object_id,
        ast_json=payload.ast_json,
        match_when=payload.match_when,
        explanation=payload.explanation,
        operator=payload.operator,
        compiled_by=payload.compiled_by,
        model_name=payload.model_name,
        reason=payload.reason,
    )


@router.post("/{rule_id}/disable")
def disable_compiled_rule(request: Request, rule_id: str, payload: DisableRuleRequest):
    return request.app.state.container.queries.disable_compiled_rule(
        rule_id=rule_id,
        operator=payload.operator,
        reason=payload.reason,
    )
