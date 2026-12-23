"""原型全字段台账工作区持久化与 AI 经营分析接口（SQLite 实时同步 + DeepSeek 过会汇报与追问）。"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Request
from pydantic import BaseModel

router = APIRouter(prefix="/api/workspace", tags=["workspace"])

_DEFAULT_KEY = "default"

_DDL = """
CREATE TABLE IF NOT EXISTS prototype_workspace_state (
    workspace_key TEXT PRIMARY KEY,
    state_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
)
"""


class WorkspaceStatePayload(BaseModel):
    state: Dict[str, Any]


class WorkspaceAIAnalyzePayload(BaseModel):
    mode: str = "quadrant"  # "quadrant" | "diagnosis" | "qa"
    question: str = ""
    scope: str = "all"  # "all" or specific project_id
    fact_packet: Optional[Dict[str, Any]] = None


def _ensure_table(conn: Any) -> None:
    conn.execute(_DDL)


@router.get("/state")
def get_workspace_state(request: Request) -> Dict[str, Any]:
    db = request.app.state.container.db
    with db.transaction() as conn:
        _ensure_table(conn)
        row = conn.execute(
            "SELECT state_json, updated_at FROM prototype_workspace_state WHERE workspace_key = ?",
            (_DEFAULT_KEY,),
        ).fetchone()
    if not row:
        return {"has_state": False, "state": None, "updated_at": None}
    try:
        parsed = json.loads(row["state_json"])
    except (TypeError, ValueError):
        return {"has_state": False, "state": None, "updated_at": None}
    if not isinstance(parsed, dict) or not isinstance(parsed.get("projects"), list) or len(parsed["projects"]) == 0:
        return {"has_state": False, "state": None, "updated_at": None}
    return {
        "has_state": True,
        "state": parsed,
        "updated_at": str(row["updated_at"] or ""),
    }


@router.put("/state")
def save_workspace_state(payload: WorkspaceStatePayload, request: Request) -> Dict[str, Any]:
    state = payload.state
    projects = state.get("projects")
    if not isinstance(projects, list) or len(projects) == 0:
        raise ValueError("工作区状态必须包含至少一个项目（projects 列表不能为空）。")

    now_iso = datetime.now(timezone.utc).isoformat()
    raw_json = json.dumps(state, ensure_ascii=False)
    db = request.app.state.container.db
    with db.transaction() as conn:
        _ensure_table(conn)
        conn.execute(
            """
            INSERT INTO prototype_workspace_state (workspace_key, state_json, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT(workspace_key) DO UPDATE SET
                state_json = excluded.state_json,
                updated_at = excluded.updated_at
            """,
            (_DEFAULT_KEY, raw_json, now_iso),
        )
        db.bump_data_revision(reason="workspace_state_save", conn=conn)
    return {
        "saved": True,
        "project_count": len(projects),
        "updated_at": now_iso,
    }


@router.post("/reset")
def reset_workspace_state(request: Request, payload: Optional[WorkspaceStatePayload] = None) -> Dict[str, Any]:
    now_iso = datetime.now(timezone.utc).isoformat()
    db = request.app.state.container.db
    with db.transaction() as conn:
        _ensure_table(conn)
        if payload is not None and isinstance(payload.state, dict) and payload.state.get("projects"):
            raw_json = json.dumps(payload.state, ensure_ascii=False)
            conn.execute(
                """
                INSERT INTO prototype_workspace_state (workspace_key, state_json, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(workspace_key) DO UPDATE SET
                    state_json = excluded.state_json,
                    updated_at = excluded.updated_at
                """,
                (_DEFAULT_KEY, raw_json, now_iso),
            )
        else:
            conn.execute(
                "DELETE FROM prototype_workspace_state WHERE workspace_key = ?",
                (_DEFAULT_KEY,),
            )
        db.bump_data_revision(reason="workspace_state_reset", conn=conn)
    return {"reset": True, "updated_at": now_iso}


@router.get("/ai/status")
def get_workspace_ai_status(request: Request) -> Dict[str, Any]:
    client = request.app.state.container.ai.client
    return {
        "enabled": bool(client.enabled),
        "model": str(client.config.model),
        "provider": str(client.config.provider),
    }


def _compact_fact_packet(packet: Dict[str, Any], max_chars: int = 18000) -> str:
    raw = json.dumps(packet, ensure_ascii=False)
    if len(raw) <= max_chars:
        return raw
    return raw[:max_chars] + "...(已截断)"


@router.post("/ai/analyze")
def analyze_workspace_ai(payload: WorkspaceAIAnalyzePayload, request: Request) -> Dict[str, Any]:
    client = request.app.state.container.ai.client
    packet = payload.fact_packet
    if not packet:
        saved = get_workspace_state(request)
        if not saved.get("has_state"):
            raise ValueError("当前工作区暂无项目数据，请先录入或加载示例项目。")
        packet = {"raw_workspace": saved["state"]}

    mode = (payload.mode or "quadrant").strip().lower()
    scope_desc = "全部在管项目组合" if payload.scope == "all" else f"指定项目（ID: {payload.scope}）"
    fact_json = _compact_fact_packet(packet)

    system_prompt = (
        "你是企业项目经营分析专家，专门把复杂的项目台账（WBS、成本、变更、风险、采购、回款、EVM）"
        "翻译成面向非计算机背景业务领导的「大白话过会结论」。\n"
        "严格遵守以下铁律：\n"
        "1. 所有金额、百分比、天数、项目名称、负责人必须严格来自下方 JSON 事实包，严禁编造或脑补未出现的数字。\n"
        "2. 禁止堆砌专业缩写（如 SPI/CPI/BAC/EV/EAC/TCPI），一律翻译成领导听得懂的大白话（如「进度滞后 X%」「预计超支 X 万」「预计毛利率 X%」「回款逾期 X 天」）。\n"
        "3. 结论先行、条理清晰、直指责任人与需领导拍板的动作，不写空话套话。"
    )

    if mode == "quadrant":
        user_prompt = (
            f"请基于以下【{scope_desc}】的实时台账事实包，生成一份可直接用于周会/月度管委会的**四宫格过会汇报**，"
            "严格使用以下 4 个二级标题输出：\n"
            "## 1. 本期核心进度\n"
            "## 2. 当前主要问题与风险\n"
            "## 3. 下阶段重点计划\n"
            "## 4. 需领导拍板与协调支持\n\n"
            f"【实时台账事实包】\n{fact_json}"
        )
    elif mode == "diagnosis":
        user_prompt = (
            f"请对【{scope_desc}】做一次深度经营体检，按以下结构输出：\n"
            "## 一、一句话经营定性\n"
            "## 二、钱、进度、回款三大维度穿透诊断\n"
            "## 三、最急需拍板的 Top 3 行动项（写明项目、责任人、涉及金额与具体动作）\n\n"
            f"【实时台账事实包】\n{fact_json}"
        )
    else:
        q = (payload.question or "").strip()
        if not q:
            raise ValueError("请输入您想追问的问题。")
        user_prompt = (
            f"领导针对【{scope_desc}】提出追问：「{q}」\n"
            "请先用 1~2 句话直接给出明确答案，再分点列明台账中的支撑数据、责任人及建议动作。\n\n"
            f"【实时台账事实包】\n{fact_json}"
        )

    res = client.chat_with_meta(system_prompt, user_prompt, temperature=0.2, max_tokens=2000)
    return {
        "mode": mode,
        "scope": payload.scope,
        "question": payload.question,
        "content": res["content"],
        "model": res["model"],
        "latency_ms": res["latency_ms"],
        "usage": res.get("usage") or {},
    }
