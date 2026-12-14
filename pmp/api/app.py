"""FastAPI 应用工厂：注册全部业务路由、防前端旧模块缓存中间件与静态托管。"""

from __future__ import annotations

import os
import re

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from pmp.ai.client import AIServiceError
from pmp.api.deps import AppContainer
from pmp.api.routes import ai, cases, dashboard, fields, graph_kg, imports, ontology_rules, projects, timesheets
from pmp.domain.config import RULE_ENGINE_VERSION
from pmp.domain.rules import RuleViolationError
from pmp.infra.database import DEFAULT_DB_PATH
from pmp.infra.neo4j_client import Neo4jError


STATIC_DIR = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
    "static",
)


def create_app(db_path: str = DEFAULT_DB_PATH, seed: bool = True) -> FastAPI:
    app = FastAPI(
        title="销售项目管理办法 MVP",
        description="AI 项目经营体检工作台：Excel 接入 + 确定性规则引擎 + 五问可解释异常 + 历史快照复核",
        version=RULE_ENGINE_VERSION,
    )
    app.state.container = AppContainer.build(db_path=db_path, seed=seed)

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

    _project_sub_re = re.compile(r"^/api/projects/(\d+)/")

    @app.middleware("http")
    async def auto_sync_graph_on_mutation(request: Request, call_next):
        response = await call_next(request)
        path = request.url.path
        if (
            request.method in ("POST", "PUT", "PATCH", "DELETE")
            and response.status_code < 400
            and path.startswith("/api/")
            and not path.startswith("/api/ai/")
            and not path.startswith("/api/graph/")
            and not path.startswith("/api/imports/parse")
            and path != "/api/imports/preview"
            and not path.endswith("/compile-draft")
            and not path.endswith("/dry-run")
        ):
            m = _project_sub_re.match(path)
            pid = int(m.group(1)) if m else None
            app.state.container.graph_kg.schedule_sync(project_id=pid)
        return response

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
    app.include_router(ai.router)
    app.include_router(ontology_rules.router)
    app.include_router(graph_kg.router)

    if os.path.isdir(STATIC_DIR):
        app.mount("/", StaticFiles(directory=STATIC_DIR, html=True), name="static")

    return app
