"""FastAPI 应用工厂：注册路由、统一确定性规则异常映射与静态前端托管。"""

from __future__ import annotations

import os

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from pmp.api.deps import AppContainer
from pmp.api.routes import ai, dashboard, projects, timesheets
from pmp.domain.rules import RuleViolationError
from pmp.infra.database import DEFAULT_DB_PATH


STATIC_DIR = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
    "static",
)


def create_app(db_path: str = DEFAULT_DB_PATH, seed: bool = True) -> FastAPI:
    app = FastAPI(
        title="销售项目管理办法 MVP",
        description="确定性规则引擎 + 离线 ECharts 经营看板 + 异常归因整改闭环 + AI 外挂扩展层",
        version="2.0.0",
    )
    app.state.container = AppContainer.build(db_path=db_path, seed=seed)

    @app.exception_handler(RuleViolationError)
    async def rule_violation_handler(_: Request, exc: RuleViolationError) -> JSONResponse:
        return JSONResponse(status_code=400, content={"error": exc.message, "rule_code": exc.rule_code})

    @app.exception_handler(KeyError)
    async def not_found_handler(_: Request, exc: KeyError) -> JSONResponse:
        return JSONResponse(status_code=404, content={"error": str(exc).strip("'")})

    @app.exception_handler(ValueError)
    async def value_error_handler(_: Request, exc: ValueError) -> JSONResponse:
        return JSONResponse(status_code=400, content={"error": str(exc)})

    app.include_router(dashboard.router)
    app.include_router(projects.router)
    app.include_router(timesheets.router)
    app.include_router(ai.router)

    if os.path.isdir(STATIC_DIR):
        app.mount("/", StaticFiles(directory=STATIC_DIR, html=True), name="static")

    return app
