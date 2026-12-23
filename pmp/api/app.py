"""FastAPI 应用工厂：注册全部业务路由、防前端旧模块缓存中间件与静态托管。"""

from __future__ import annotations

import os
import re

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from pmp.ai.client import AIServiceError
from pmp.api.deps import AppContainer
from pmp.api.routes import ai, cases, dashboard, fields, graph_kg, imports, ontology_rules, pilot, projects, timesheets, workspace
from pmp.application.access_control import AccessDeniedError
from pmp.domain.config import RULE_ENGINE_VERSION
from pmp.domain.rules import RuleViolationError
from pmp.infra.database import DEFAULT_DB_PATH
from pmp.infra.neo4j_client import Neo4jError


STATIC_DIR = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
    "static",
)


def create_app(
    db_path: str = DEFAULT_DB_PATH,
    seed: bool = True,
    container: AppContainer | None = None,
) -> FastAPI:
    app = FastAPI(
        title="销售项目管理办法 MVP",
        description="AI 自主经营分析系统：SQLite 事实核算 + Neo4j 业务图谱 + 证据闭环",
        version=RULE_ENGINE_VERSION,
    )
    app.state.container = container if container is not None else AppContainer.build(db_path=db_path, seed=seed)

    @app.middleware("http")
    async def no_cache_frontend_assets(request: Request, call_next):
        response = await call_next(request)
        path = request.url.path
        if not path.startswith("/vendor/") and (
            path == "/" or path.endswith((".html", ".js", ".css"))
        ):
            response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
            response.headers["Pragma"] = "no-cache"
        return response

    _project_sub_re = re.compile(r"^/api/projects/(\d+)(?:/|$)")

    @app.middleware("http")
    async def auto_sync_graph_on_mutation(request: Request, call_next):
        path = request.url.path
        is_business_mutation = (
            request.method in ("POST", "PUT", "PATCH", "DELETE")
            and path.startswith("/api/")
            and (not path.startswith("/api/ai/") or path.startswith("/api/ai/extract-clues/"))
            and not path.startswith("/api/graph/")
            and not path.startswith("/api/imports/parse")
            and not path.startswith("/api/pilot/simulate")
            and not path.startswith("/api/pilot/ai/")
            and not path.startswith("/api/workspace/")
            and path != "/api/imports/preview"
            and not path.endswith("/compile-draft")
            and not path.endswith("/dry-run")
        )
        rev_before = None
        if is_business_mutation:
            try:
                rev_before = app.state.container.db.get_source_version().get("data_revision")
            except Exception:
                rev_before = None
        response = await call_next(request)
        if is_business_mutation and response.status_code < 400:
            m = _project_sub_re.match(path)
            pid = int(m.group(1)) if m else None
            needs_fallback = False
            try:
                rev_after = app.state.container.db.get_source_version().get("data_revision")
                if rev_before is not None and rev_after == rev_before:
                    app.state.container.db.bump_data_revision(
                        reason=f"{request.method} {path}",
                        project_id=pid,
                    )
                    needs_fallback = True
            except Exception:
                needs_fallback = True
            if needs_fallback:
                app.state.container.graph_kg.schedule_sync(project_id=pid)
        return response

    @app.exception_handler(AccessDeniedError)
    async def access_denied_handler(_: Request, exc: AccessDeniedError) -> JSONResponse:
        return JSONResponse(status_code=403, content={"error": str(exc), "error_code": "ACCESS_DENIED"})

    @app.exception_handler(RuleViolationError)
    async def rule_violation_handler(_: Request, exc: RuleViolationError) -> JSONResponse:
        return JSONResponse(status_code=400, content={"error": exc.message, "rule_code": exc.rule_code})

    @app.exception_handler(KeyError)
    async def not_found_handler(_: Request, exc: KeyError) -> JSONResponse:
        return JSONResponse(status_code=404, content={"error": str(exc).strip("'")})

    @app.exception_handler(ValueError)
    async def value_error_handler(_: Request, exc: ValueError) -> JSONResponse:
        return JSONResponse(status_code=400, content={"error": str(exc)})

    @app.exception_handler(AIServiceError)
    async def ai_service_error_handler(_: Request, exc: AIServiceError) -> JSONResponse:
        return JSONResponse(status_code=503, content={"error": str(exc), "error_code": "AI_SERVICE_ERROR"})

    @app.exception_handler(Neo4jError)
    async def neo4j_error_handler(_: Request, exc: Neo4jError) -> JSONResponse:
        return JSONResponse(status_code=503, content={"error": str(exc), "error_code": "NEO4J_ERROR"})

    app.include_router(dashboard.router)
    app.include_router(projects.router)
    app.include_router(cases.router)
    app.include_router(timesheets.router)
    app.include_router(fields.router)
    app.include_router(imports.router)
    app.include_router(pilot.router)
    app.include_router(workspace.router)
    app.include_router(ai.router)
    app.include_router(ontology_rules.router)
    app.include_router(graph_kg.router)

    if os.path.isdir(STATIC_DIR):
        app.mount("/", StaticFiles(directory=STATIC_DIR, html=True), name="static")

    return app
