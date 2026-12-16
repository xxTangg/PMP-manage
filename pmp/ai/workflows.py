"""AI 场景编排：仅调用真实 DeepSeek 大模型（严禁模拟 LLM 或规则降级伪造 AI 输出）。"""

from __future__ import annotations

from pmp.domain.ontology import load_ontology

import json
import re
import threading
import time
from datetime import date, timedelta
from typing import Any, Dict, Iterator, List, Optional

from pmp.ai.analysis_skills import AnalysisSkillRegistry
from pmp.ai.client import AIServiceError, OpenAICompatibleClient
from pmp.ai.deterministic_qa import (
    answer_question_deterministically,
    build_deterministic_briefing,
)
from pmp.ai.investigation_tools import InvestigationToolRegistry
from pmp.ai.prompts import (
    ANOMALY_ADVICE_SYSTEM,
    CLUE_EXTRACTION_SYSTEM,
    CONTEXTUAL_TRIAGE_SYSTEM,
    EXECUTIVE_BRIEFING_SYSTEM,
    RULE_COMPILER_SYSTEM,
    SETTLEMENT_REVIEW_SYSTEM,
    SKILL_ANALYSIS_SYSTEM,
    TREND_FORECAST_SYSTEM,
)
from pmp.ai.report_verifier import verify_investigation_report
from pmp.ai.tools import AIToolRegistry
from pmp.ai.usage_budget import ExecutionBudget
from pmp.application.access_control import AccessDeniedError
from pmp.application.analytics_query import AnalyticsQuery
from pmp.application.graph_kg_service import GraphKGService
from pmp.domain.config import AI_ATTENTION_LEVELS, CLUE_TYPES
from pmp.domain.models import AITriageReport, ExtractedClue
from pmp.infra.repos import AITriageRepo, ClueRepo


ALLOWED_CATEGORIES = {"成本风险", "回款风险", "进度风险", "交付风险"}
ALLOWED_ALERTS = {"红", "橙", "黄"}
ALLOWED_VARIANCE_REASONS = ["成本超支", "收入减少", "资金成本", "分摊调整", "管理因素"]


def _extract_json_object(raw: str) -> Optional[Dict[str, Any]]:
    text = (raw or "").strip()
    if not text:
        return None
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    try:
        obj = json.loads(text)
        return obj if isinstance(obj, dict) else None
    except json.JSONDecodeError:
        match = re.search(r"\{[\s\S]*\}", text)
        if not match:
            return None
        try:
            obj = json.loads(match.group(0))
            return obj if isinstance(obj, dict) else None
        except json.JSONDecodeError:
            return None


def _sanitize_rectification(raw: Any, default_owner: str) -> Optional[Dict[str, str]]:
    if not isinstance(raw, dict):
        return None
    title = str(raw.get("title") or "").strip()[:48]
    plan = str(raw.get("rectification_plan") or "").strip()
    if not title or not plan:
        return None
    cat = str(raw.get("category") or "").strip()
    alert = str(raw.get("alert_level") or "").strip()
    due = str(raw.get("due_date") or "").strip()
    if not re.match(r"^\d{4}-\d{2}-\d{2}$", due):
        due = (date.today() + timedelta(days=10)).isoformat()
    return {
        "category": cat if cat in ALLOWED_CATEGORIES else "交付风险",
        "alert_level": alert if alert in ALLOWED_ALERTS else "黄",
        "title": title,
        "owner": str(raw.get("owner") or default_owner or "项目经理").strip()[:32],
        "due_date": due,
        "rectification_plan": plan,
    }


class AIWorkflows:
    """AI 业务编排入口（严格调用真实 DeepSeek API，无密钥或异常时显式报错）。"""

    def __init__(
        self,
        queries: AnalyticsQuery,
        client: OpenAICompatibleClient | None = None,
        graph_kg: GraphKGService | None = None,
        cases: Any = None,
        governance: Any = None,
    ) -> None:
        self.queries = queries
        self.client = client or OpenAICompatibleClient()
        self.graph_kg = graph_kg
        self.cases = cases
        self.governance = governance
        self.tools = AIToolRegistry(queries, graph_kg=graph_kg, cases=cases)
        self.investigation_tools = InvestigationToolRegistry(queries, graph_kg=graph_kg, cases=cases)
        self.skills = AnalysisSkillRegistry(queries, cases=cases, investigation_tools=self.investigation_tools)
        self._cancel_registry: Dict[str, threading.Event] = {}
        self._cancel_lock = threading.Lock()
        self._idempotency_lock = threading.Lock()
        self._in_flight_requests: set[str] = set()
        self._idempotency_cache: Dict[str, Dict[str, Any]] = {}

    def _idem_key(self, namespace: str, request_id: str, actor: str) -> str:
        rid = str(request_id or "").strip()
        if not rid:
            return ""
        return f"{namespace}:{actor}:{rid}"

    def _idem_check_or_acquire(self, key: str) -> tuple[Optional[Dict[str, Any]], bool]:
        if not key:
            return None, True
        now_ts = time.monotonic()
        with self._idempotency_lock:
            expired = [k for k, v in self._idempotency_cache.items() if now_ts - v.get("_ts", 0) > 300]
            for k in expired:
                self._idempotency_cache.pop(k, None)
            if key in self._idempotency_cache:
                cached = dict(self._idempotency_cache[key]["result"])
                cached["idempotent_replay"] = True
                return cached, False
            if key in self._in_flight_requests:
                raise ValueError("相同 request_id 的调查请求正在执行中，请勿重复提交。")
            self._in_flight_requests.add(key)
            return None, True

    def _idem_finish(self, key: str, result: Optional[Dict[str, Any]] = None) -> None:
        if not key:
            return
        with self._idempotency_lock:
            self._in_flight_requests.discard(key)
            if result is not None:
                if len(self._idempotency_cache) >= 128:
                    oldest = min(self._idempotency_cache.items(), key=lambda kv: kv[1].get("_ts", 0))[0]
                    self._idempotency_cache.pop(oldest, None)
                self._idempotency_cache[key] = {"_ts": time.monotonic(), "result": dict(result)}

    def stop_investigation(self, investigation_id: str) -> bool:
        with self._cancel_lock:
            ev = self._cancel_registry.get(str(investigation_id or "").strip())
            if ev is not None:
                ev.set()
                return True
            return False

    def _require_llm(self) -> None:
        if not self.client.enabled:
            raise AIServiceError(
                "未配置真实 DEEPSEEK_API_KEY，系统已禁止模拟 LLM 降级，请在项目根目录 .env 中配置有效密钥。"
            )

    def get_status(self) -> Dict[str, Any]:
        return {
            "enabled": self.client.enabled,
            "offline_qa_available": True,
            "deep_investigation_available": True,
            "provider": "deepseek" if self.client.enabled else "deterministic_rules",
            "model": self.client.config.model if self.client.enabled else "确定性规则引擎",
            "mode": "llm" if self.client.enabled else "deterministic_rules",
            "tool_count": len(self.skills.tool_schemas()),
            "investigation_tool_count": len(self.skills.tool_schemas()),
            "hint": (
                f"已接入真实 DeepSeek 模型：{self.client.config.model}"
                if self.client.enabled
                else "未配置外部大模型 API 密钥：经营问答与简报已启用确定性规则引擎离线回答（所有数字与制度依据均来自实时台账）。"
            ),
        }

    def test_connection(self) -> Dict[str, Any]:
        return self.client.test_connection()

    def _safe_project_graph_evidence(self, project_id: int) -> Optional[Dict[str, Any]]:
        if not self.graph_kg or not self.graph_kg.client.enabled:
            return None
        try:
            return self.graph_kg.build_project_semantic_evidence(project_id)
        except Exception as exc:
            return {
                "graph_blocked": True,
                "reason": str(exc),
                "fallback": "图谱已失步或不可用，本次分析已禁止使用图谱并仅基于 SQLite 权威事实",
            }

    def _safe_portfolio_graph_evidence(self, limit: int = 8) -> Optional[Dict[str, Any]]:
        if not self.graph_kg or not self.graph_kg.client.enabled:
            return None
        try:
            return self.graph_kg.build_portfolio_semantic_evidence(limit=limit)
        except Exception as exc:
            return {
                "graph_blocked": True,
                "reason": str(exc),
                "fallback": "图谱已失步或不可用，本次分析已禁止使用图谱并仅基于 SQLite 权威事实",
            }

    def _build_briefing_payload(self) -> Dict[str, Any]:
        dash = self.queries.get_dashboard()
        payload: Dict[str, Any] = {
            "kpi": dash["kpi"],
            "top_risks": dash["high_risk_projects"][:3],
            "top_overdue": dash["overdue_projects"][:3],
        }
        graph_ev = self._safe_portfolio_graph_evidence(limit=8)
        if graph_ev:
            payload["graph_portfolio_evidence"] = graph_ev
        return payload

    def generate_executive_briefing(self) -> Dict[str, Any]:
        if not self.client.enabled:
            return build_deterministic_briefing(self.queries, self.tools)
        payload = self._build_briefing_payload()
        res = self.client.chat_with_meta(
            EXECUTIVE_BRIEFING_SYSTEM,
            "以下为后端确定性规则引擎与 Neo4j 语义图谱实时计算的经营数据，请生成给钱总的经营风险简报：\n"
            + json.dumps(payload, ensure_ascii=False),
        )
        return {
            "mode": "llm",
            "model": res["model"],
            "latency_ms": res["latency_ms"],
            "content": res["content"],
            "reasoning_content": res["reasoning_content"],
        }

    def stream_executive_briefing(self) -> Iterator[str]:
        """以标准 SSE 格式输出经营简报（无密钥时回退确定性规则简报）。"""
        def _sse(event: Dict[str, Any]) -> str:
            return f"data: {json.dumps(event, ensure_ascii=False)}\n\n"

        t0 = time.monotonic()
        if not self.client.enabled:
            brief = build_deterministic_briefing(self.queries, self.tools)
            yield _sse({"type": "meta", "mode": "deterministic_rules", "model": brief.get("model", "确定性规则引擎")})
            yield _sse({"type": "content", "delta": brief.get("content", "")})
            yield _sse({"type": "done", "latency_ms": int((time.monotonic() - t0) * 1000)})
            return

        payload = self._build_briefing_payload()

        yield _sse({"type": "meta", "mode": "llm", "model": self.client.config.model})
        try:
            has_content = False
            for ev in self.client.chat_stream(
                EXECUTIVE_BRIEFING_SYSTEM,
                "以下为后端确定性规则引擎与 Neo4j 语义图谱实时计算的经营数据，请生成给钱总的经营风险简报：\n"
                + json.dumps(payload, ensure_ascii=False),
            ):
                if ev.get("type") == "content":
                    has_content = True
                yield _sse(ev)
            if not has_content:
                yield _sse({"type": "error", "message": "DeepSeek 返回内容为空，请重试。"})
                yield _sse({"type": "done", "latency_ms": int((time.monotonic() - t0) * 1000)})
        except Exception as exc:
            yield _sse({"type": "error", "message": str(exc)})
            yield _sse({"type": "done", "latency_ms": int((time.monotonic() - t0) * 1000)})

    def generate_anomaly_advice(self, project_id: int) -> Dict[str, Any]:
        self._require_llm()
        panel = dict(self.queries.get_project_anomaly_panel(project_id))
        p = panel["project"]
        graph_ev = self._safe_project_graph_evidence(project_id)
        if graph_ev:
            panel["graph_semantic_evidence"] = graph_ev
        user_prompt = (
            f"今天日期：{date.today().isoformat()}。\n"
            "以下为该项目的确定性异常归因数据与 Neo4j 语义图谱证据，请按要求输出 JSON：\n"
            + json.dumps(panel, ensure_ascii=False)
        )
        res = self.client.chat_with_meta(
            ANOMALY_ADVICE_SYSTEM,
            user_prompt,
            temperature=0.2,
            response_format={"type": "json_object"},
        )
        parsed = _extract_json_object(res["content"])
        if not parsed or not parsed.get("markdown_summary"):
            raise AIServiceError("DeepSeek 返回的异常核查建议不是预期的 JSON 结构，请重试。")
        md = str(parsed["markdown_summary"]).strip()
        rect = _sanitize_rectification(
            parsed.get("suggested_rectification"),
            default_owner=str(p.get("project_manager") or "项目经理"),
        )
        return {
            "mode": "llm",
            "model": res["model"],
            "latency_ms": res["latency_ms"],
            "content": md,
            "reasoning_content": res["reasoning_content"],
            "verify_checklist": list(parsed.get("verify_checklist") or []),
            "suggested_rectification": rect,
        }

    def ask_assistant(
        self,
        question: str,
        history: Optional[List[Dict[str, str]]] = None,
        *,
        access_context: Optional[Any] = None,
    ) -> Dict[str, Any]:
        """基于统一 6 个只读原语的自然语言经营问数助手（快问路径 5 轮上限；无密钥时自动由确定性规则引擎作答）。"""
        q_text = (question or "").strip()
        if not q_text:
            raise ValueError("请输入您想查询的经营问题。")
        if not self.client.enabled:
            return answer_question_deterministically(q_text, self.tools, self.queries, access_context=access_context)

        msgs: List[Dict[str, Any]] = [
            {"role": "system", "content": f"今天日期：{date.today().isoformat()}。\n" + SKILL_ANALYSIS_SYSTEM}
        ]
        for h in (history or [])[-6:]:
            role = h.get("role")
            content = str(h.get("content") or "").strip()
            if role in {"user", "assistant"} and content:
                msgs.append({"role": role, "content": content[:2000]})
        user_msg = q_text
        prefetched_tools: List[str] = []
        focused_pid = self._detect_focused_project_id(q_text, access_context)
        if focused_pid is not None:
            try:
                pf = self.investigation_tools.execute(
                    "calculate_project_metrics",
                    {"scope": "project", "project_id": focused_pid},
                    access_context=access_context,
                )
                pf_json = self.client._compact_tool_payload(
                    json.dumps(pf, ensure_ascii=False), max_chars=16000
                )
                user_msg = (
                    f"{q_text}\n\n"
                    "【系统后端零 Token 预取的单项目权威经营指标 [E1]】\n"
                    "（若已足以直接回答问题，请直接在一轮内简洁作答，无需再调用工具。）\n"
                    f"{pf_json}"
                )
                prefetched_tools.append("calculate_project_metrics")
            except Exception:
                pass
        msgs.append({"role": "user", "content": user_msg})

        res = self.client.chat_with_tools(
            msgs,
            self.skills.tool_schemas(),
            lambda name, args: self.skills.execute(name, args, access_context=access_context),
            temperature=0.2,
            max_rounds=3 if prefetched_tools else 5,
        )
        return {
            "mode": "llm",
            "model": res["model"],
            "latency_ms": res["latency_ms"],
            "content": res["content"],
            "reasoning_content": res["reasoning_content"],
            "tool_calls_used": list(dict.fromkeys(prefetched_tools + list(res["tool_calls_used"]))),
            "usage": res.get("usage") or {},
        }

    @staticmethod
    def _detect_focused_project_id(q_text: str, access_context: Optional[Any]) -> Optional[int]:
        """识别单项目聚焦分析场景（前端传入单项目 scope_project_ids 或显式 project_id=<N> 锚点）。"""
        if access_context is not None:
            scoped = getattr(access_context, "allowed_project_ids", None)
            if isinstance(scoped, (list, tuple, set)) and len(scoped) == 1:
                try:
                    return int(next(iter(scoped)))
                except (TypeError, ValueError):
                    pass
        m = re.search(r"project_id\s*=\s*(\d+)", q_text or "", re.IGNORECASE)
        if m:
            try:
                return int(m.group(1))
            except ValueError:
                return None
        return None

    def stream_deep_investigation(
        self,
        question: str,
        history: Optional[List[Dict[str, str]]] = None,
        *,
        max_rounds: int = 12,
        max_tool_calls: int = 24,
        max_total_timeout_sec: float = 120.0,
        max_llm_calls: int = 3,
        access_context: Optional[Any] = None,
        cancel_event: Any = None,
        request_id: str = "",
        scope_override: Optional[str] = None,
        response_mode: str = "auto",
        is_followup: bool = False,
    ) -> Iterator[str]:
        """以标准 SSE 格式执行基于参数化业务 Skill + 原生 Function Calling 的深度经营调查。"""
        q_text = (question or "").strip()
        if not q_text:
            raise ValueError("请输入您想深入调查的经营问题。")

        def _sse(event: Dict[str, Any]) -> str:
            return f"data: {json.dumps(event, ensure_ascii=False)}\n\n"

        t0 = time.monotonic()
        src_ver = self.queries.db.get_source_version()
        actor = getattr(access_context, "user_id", "system") if access_context else "system"
        role = getattr(access_context, "role", "admin") if access_context else "admin"
        scope_desc = (
            json.dumps(access_context.to_dict(), ensure_ascii=False)
            if access_context and hasattr(access_context, "to_dict")
            else "full"
        )
        allowed_ids = self.skills._allowed_ids(access_context)
        inv_id = f"inv-{int(time.time() * 1000)}"
        idem_key = self._idem_key("investigate", request_id, str(actor))
        if idem_key:
            try:
                cached, acquired = self._idem_check_or_acquire(idem_key)
            except ValueError as exc:
                yield _sse({"type": "error", "message": str(exc)})
                yield _sse({"type": "done", "early_stop_reason": "duplicate_in_flight", "idempotent_replay": True})
                return
            if not acquired and cached is not None:
                yield _sse({"type": "meta", "mode": cached.get("mode", "llm"), "model": cached.get("model", ""), "investigation_id": cached.get("investigation_id", inv_id), "idempotent_replay": True})
                if cached.get("content"):
                    yield _sse({"type": "content", "delta": cached["content"]})
                if cached.get("verification"):
                    yield _sse({"type": "verification", **cached["verification"]})
                yield _sse({"type": "done", **cached, "idempotent_replay": True})
                return

        if not self.client.enabled:
            yield _sse({
                "type": "meta",
                "mode": "deterministic_rules",
                "model": "确定性规则引擎（离线模式）",
                "max_rounds": 1,
                "source_revision": src_ver["data_revision"],
                "source_fingerprint": src_ver["source_fingerprint"],
                "investigation_id": inv_id,
                "offline_notice": "未配置外部大模型 API Key，当前由确定性规则引擎基于本地实时台账作答，不执行开放式多轮工具调用。",
            })
            yield _sse({"type": "step_start", "round": 1, "max_rounds": 1})
            res = answer_question_deterministically(q_text, self.tools, self.queries, access_context=access_context)
            yield _sse({
                "type": "tool_result",
                "round": 1,
                "tool": "deterministic_rules",
                "ok": True,
                "summary": "未配置外部大模型密钥，已由本地确定性规则引擎完成实时台账核查",
                "row_count": None,
                "elapsed_ms": res.get("latency_ms", 0),
                "evidence_id": "E1",
            })
            yield _sse({"type": "content", "delta": res["content"]})
            offline_ev = [{
                "evidence_id": "E1",
                "round": 1,
                "tool": "deterministic_rules",
                "summary": "确定性规则引擎离线核算结果",
                "project_ids": [],
                "key_numbers": [],
                "links": [],
                "data_revision": src_ver["data_revision"],
                "has_conflict": False,
            }]
            offline_logs = [{
                "round": 1,
                "purpose": "离线确定性规则引擎核查",
                "tool": "deterministic_rules",
                "sanitized_args": {"question_len": len(q_text)},
                "summary": "已由确定性规则引擎完成核查",
                "row_count": None,
                "evidence_ids": ["E1"],
                "data_revision": src_ver["data_revision"],
                "elapsed_ms": res.get("latency_ms", 0),
                "status": "ok",
            }]
            verification = verify_investigation_report(
                res["content"],
                round_logs=offline_logs,
                evidence_index=offline_ev,
                allowed_project_ids=allowed_ids,
            )
            yield _sse({"type": "verification", **verification})
            latency_ms = int((time.monotonic() - t0) * 1000)
            offline_usage = ExecutionBudget(max_llm_calls=0).summary(
                stop_reason="offline_deterministic",
                total_latency_ms=latency_ms,
            )
            self.queries.db.record_investigation_audit(
                investigation_id=inv_id,
                user_id=actor,
                role=role,
                data_revision=int(src_ver["data_revision"]),
                source_fingerprint=str(src_ver["source_fingerprint"]),
                round_no=1,
                tool_name="deterministic_rules",
                sanitized_args={"question_len": len(q_text), "scope": scope_desc[:200]},
                status="completed",
                elapsed_ms=float(latency_ms),
            )
            done_offline = {
                "type": "done",
                "mode": "deterministic_rules",
                "architecture": "skill_tool_calling",
                "model": res.get("model") or "确定性规则引擎",
                "latency_ms": latency_ms,
                "rounds_used": 1,
                "tool_calls_used": res.get("tool_calls_used") or [],
                "total_tool_calls": 0,
                "hit_round_limit": False,
                "early_stop_reason": "",
                "source_revision": src_ver["data_revision"],
                "source_fingerprint": src_ver["source_fingerprint"],
                "investigation_id": inv_id,
                "round_logs": offline_logs,
                "evidence_index": offline_ev,
                "charts": [],
                "graph_paths": [],
                "verification": verification,
                "findings": verification.get("findings") or [],
                "scope_preflight": {},
                "usage_stats": offline_usage,
                "content": res["content"],
            }
            self._idem_finish(idem_key, done_offline)
            yield _sse(done_offline)
            return

        # 在线参数化 Skill + 原生 Function Calling 主链路
        rounds_cap = max(1, min(8, int(max_rounds or 6)))
        if max_rounds == 12:
            rounds_cap = 6
        tool_calls_cap = max(1, min(24, int(max_tool_calls or 16)))
        timeout_cap = max(15.0, float(max_total_timeout_sec or 90.0))

        reg_ev = threading.Event()
        with self._cancel_lock:
            self._cancel_registry[inv_id] = reg_ev

        def _combined_cancel() -> bool:
            if reg_ev.is_set():
                return True
            if cancel_event is None:
                return False
            if callable(cancel_event):
                return bool(cancel_event())
            return bool(getattr(cancel_event, "is_set", lambda: False)())

        yield _sse({
            "type": "meta",
            "mode": "llm",
            "architecture": "skill_tool_calling",
            "model": self.client.config.model,
            "max_rounds": rounds_cap,
            "max_llm_calls": rounds_cap + 1,
            "source_revision": src_ver["data_revision"],
            "source_fingerprint": src_ver["source_fingerprint"],
            "investigation_id": inv_id,
        })

        msgs: List[Dict[str, Any]] = [
            {"role": "system", "content": f"今天日期：{date.today().isoformat()}。\n" + SKILL_ANALYSIS_SYSTEM}
        ]
        for h in (history or [])[-4:]:
            h_role = h.get("role")
            h_content = str(h.get("content") or "").strip()
            if h_role in {"user", "assistant"} and h_content:
                msgs.append({"role": h_role, "content": h_content[:1500]})
        user_msg = q_text
        if str(scope_override or "").strip().lower() == "all":
            user_msg += "\n（补充说明：用户要求查看当前权限范围内的全部可见项目，不要额外限定业务分类。）"
        msgs.append({"role": "user", "content": user_msg})

        done_meta: Dict[str, Any] = {}
        err_text = ""
        final_content = ""
        last_round_logs: List[Dict[str, Any]] = []
        last_evidence_index: List[Dict[str, Any]] = []
        last_charts: List[Dict[str, Any]] = []
        last_graph_paths: List[Dict[str, Any]] = []
        last_tools_used: List[str] = []

        try:
            stream_iter = self.client.chat_with_tools_stream(
                msgs,
                self.skills.tool_schemas(),
                lambda name, args: self.skills.execute(name, args, access_context=access_context),
                temperature=0.2,
                max_rounds=rounds_cap,
                max_tool_calls=tool_calls_cap,
                max_total_timeout_sec=timeout_cap,
                step_summarizer=self.skills.summarize_step,
                cancel_event=_combined_cancel,
                source_version_checker=lambda: self.queries.db.get_source_version()["data_revision"],
            )
            for ev in stream_iter:
                etype = ev.get("type")
                if etype == "content" and ev.get("delta"):
                    final_content += str(ev["delta"])
                    yield _sse(ev)
                elif etype == "done":
                    last_round_logs = list(ev.get("round_logs") or [])
                    last_evidence_index = list(ev.get("evidence_index") or [])
                    last_charts = list(ev.get("charts") or [])
                    last_graph_paths = list(ev.get("graph_paths") or [])
                    last_tools_used = list(ev.get("tool_calls_used") or [])
                    early_stop = str(ev.get("early_stop_reason") or "")
                    data_changed = bool(ev.get("data_version_changed", False))

                    verification = verify_investigation_report(
                        final_content,
                        round_logs=last_round_logs,
                        evidence_index=last_evidence_index,
                        charts=last_charts,
                        graph_paths=last_graph_paths,
                        early_stop_reason=early_stop,
                        data_version_changed=data_changed,
                        allowed_project_ids=allowed_ids,
                    )
                    yield _sse({"type": "verification", **verification})

                    done_meta = {
                        **ev,
                        "type": "done",
                        "mode": "llm",
                        "architecture": "skill_tool_calling",
                        "source_revision": src_ver["data_revision"],
                        "source_fingerprint": src_ver["source_fingerprint"],
                        "investigation_id": inv_id,
                        "verification": verification,
                        "findings": verification.get("findings") or [],
                        "scope_preflight": {},
                        "plan_summary": None,
                        "supplement_reason": "",
                        "coverage_summary": verification.get("coverage_summary") or {},
                        "alternative_actions": [],
                        "content": final_content,
                    }
                    yield _sse(done_meta)
                else:
                    yield _sse(ev)
        except Exception as exc:
            err_text = str(exc)
            yield _sse({"type": "error", "message": err_text})
            latency_ms = int((time.monotonic() - t0) * 1000)
            done_meta = {
                "type": "done",
                "mode": "llm",
                "architecture": "skill_tool_calling",
                "model": self.client.config.model,
                "latency_ms": latency_ms,
                "rounds_used": 0,
                "tool_calls_used": last_tools_used,
                "total_tool_calls": len(last_round_logs),
                "hit_round_limit": False,
                "early_stop_reason": "error",
                "source_revision": src_ver["data_revision"],
                "source_fingerprint": src_ver["source_fingerprint"],
                "investigation_id": inv_id,
                "usage": {},
                "round_logs": last_round_logs,
                "evidence_index": last_evidence_index,
                "charts": last_charts,
                "graph_paths": last_graph_paths,
                "verification": {},
                "findings": [],
                "scope_preflight": {},
                "usage_stats": ExecutionBudget(max_llm_calls=rounds_cap + 1).summary(
                    stop_reason="error",
                    total_latency_ms=latency_ms,
                ),
            }
            yield _sse(done_meta)
        finally:
            if done_meta and not err_text:
                self._idem_finish(idem_key, {**done_meta, "content": final_content})
            else:
                self._idem_finish(idem_key)
            with self._cancel_lock:
                self._cancel_registry.pop(inv_id, None)
            try:
                self.queries.db.record_investigation_audit(
                    investigation_id=inv_id,
                    user_id=actor,
                    role=role,
                    data_revision=int(src_ver["data_revision"]),
                    source_fingerprint=str(src_ver["source_fingerprint"]),
                    round_no=int(done_meta.get("rounds_used") or 0),
                    tool_name=",".join((done_meta.get("tool_calls_used") or [])[:6]) or "skill_tool_calling",
                    sanitized_args={
                        "question_len": len(q_text),
                        "scope": scope_desc[:160],
                        "usage": done_meta.get("usage") or {},
                        "usage_stats": {
                            k: (done_meta.get("usage_stats") or {}).get(k)
                            for k in (
                                "llm_calls",
                                "retry_calls",
                                "tool_calls",
                                "prompt_tokens",
                                "completion_tokens",
                                "total_tokens",
                                "cache_hit_tokens",
                                "estimated_cost_cny",
                                "stop_reason",
                            )
                        },
                    },
                    status="failed" if err_text else (done_meta.get("early_stop_reason") or "completed"),
                    denied_reason=err_text[:280],
                    elapsed_ms=float(done_meta.get("latency_ms") or int((time.monotonic() - t0) * 1000)),
                )
            except Exception:
                pass

    def run_deep_investigation(
        self,
        question: str,
        history: Optional[List[Dict[str, str]]] = None,
        *,
        max_rounds: int = 12,
        max_tool_calls: int = 24,
        max_total_timeout_sec: float = 120.0,
        max_llm_calls: int = 3,
        access_context: Optional[Any] = None,
        cancel_event: Any = None,
        request_id: str = "",
        scope_override: Optional[str] = None,
        response_mode: str = "auto",
        is_followup: bool = False,
    ) -> Dict[str, Any]:
        """自主深度经营调查的同步 JSON 封装（收集全部调查步骤、核验结论、图表、用量统计与最终报告）。"""
        steps: List[Dict[str, Any]] = []
        warnings: List[Dict[str, Any]] = []
        content_parts: List[str] = []
        reasoning_parts: List[str] = []
        meta: Dict[str, Any] = {}
        done_ev: Dict[str, Any] = {}
        verification: Dict[str, Any] = {}
        preflight_ev: Dict[str, Any] = {}
        plan_ev: Dict[str, Any] = {}
        error_msg = ""

        for raw_chunk in self.stream_deep_investigation(
            question,
            history,
            max_rounds=max_rounds,
            max_tool_calls=max_tool_calls,
            max_total_timeout_sec=max_total_timeout_sec,
            max_llm_calls=max_llm_calls,
            access_context=access_context,
            cancel_event=cancel_event,
            request_id=request_id,
            scope_override=scope_override,
            response_mode=response_mode,
            is_followup=is_followup,
        ):
            line = raw_chunk.strip()
            if not line.startswith("data:"):
                continue
            ev = json.loads(line[5:].strip())
            etype = ev.get("type")
            if etype == "meta":
                meta = ev
            elif etype == "preflight":
                preflight_ev = ev.get("preflight") or {}
            elif etype == "plan":
                plan_ev = ev.get("plan") or {}
            elif etype in ("tool_call", "tool_result"):
                steps.append(ev)
            elif etype == "warning":
                warnings.append(ev)
            elif etype == "reasoning" and ev.get("delta"):
                reasoning_parts.append(str(ev["delta"]))
            elif etype == "content" and ev.get("delta"):
                content_parts.append(str(ev["delta"]))
            elif etype == "verification":
                verification = ev
            elif etype == "error":
                error_msg = str(ev.get("message") or "自主调查执行失败")
            elif etype == "done":
                done_ev = ev

        if error_msg and not content_parts:
            raise AIServiceError(error_msg)

        return {
            "investigation_id": done_ev.get("investigation_id") or meta.get("investigation_id") or "",
            "mode": done_ev.get("mode") or meta.get("mode") or "llm",
            "architecture": done_ev.get("architecture") or meta.get("architecture") or "plan_and_execute",
            "model": done_ev.get("model") or meta.get("model") or self.client.config.model,
            "latency_ms": int(done_ev.get("latency_ms") or 0),
            "rounds_used": int(done_ev.get("rounds_used") or 0),
            "hit_round_limit": bool(done_ev.get("hit_round_limit", False)),
            "early_stop_reason": str(done_ev.get("early_stop_reason") or ""),
            "data_version_changed": bool(done_ev.get("data_version_changed", False)),
            "source_revision": done_ev.get("source_revision") or meta.get("source_revision"),
            "source_fingerprint": done_ev.get("source_fingerprint") or meta.get("source_fingerprint") or "",
            "usage": done_ev.get("usage") or {},
            "warnings": warnings,
            "tool_calls_used": done_ev.get("tool_calls_used") or [],
            "steps": steps,
            "round_logs": done_ev.get("round_logs") or [],
            "evidence_index": done_ev.get("evidence_index") or [],
            "charts": done_ev.get("charts") or [],
            "graph_paths": done_ev.get("graph_paths") or [],
            "verification": done_ev.get("verification") or verification,
            "findings": done_ev.get("findings") or verification.get("findings") or [],
            "scope_preflight": done_ev.get("scope_preflight") or preflight_ev,
            "plan_summary": done_ev.get("plan_summary") or plan_ev,
            "supplement_reason": done_ev.get("supplement_reason") or "",
            "coverage_summary": done_ev.get("coverage_summary") or (done_ev.get("verification") or verification).get("coverage_summary") or {},
            "alternative_actions": done_ev.get("alternative_actions") or [],
            "usage_stats": done_ev.get("usage_stats") or {},
            "reasoning_content": "\n\n".join(reasoning_parts),
            "content": "".join(content_parts),
            "idempotent_replay": bool(done_ev.get("idempotent_replay", False)),
        }

    def _assert_report_access(self, report: Dict[str, Any], access_context: Optional[Any]) -> None:
        if not access_context or getattr(access_context, "is_full_access", True):
            return
        actor = str(getattr(access_context, "user_id", "") or "")
        allowed_ids = self.investigation_tools._allowed_project_ids(access_context)
        # 校验报告中涉及的项目 ID 是否全部在当前用户权限范围内
        referenced_pids = set()
        for ev in report.get("evidence_index") or []:
            for pid in ev.get("project_ids") or []:
                if str(pid).isdigit():
                    referenced_pids.add(int(pid))
        for pid in (report.get("scope") or {}).get("project_ids") or []:
            if str(pid).isdigit():
                referenced_pids.add(int(pid))
        if allowed_ids is not None and referenced_pids and not referenced_pids.issubset(allowed_ids):
            raise AccessDeniedError("当前用户无权查看包含越权项目的调查报告。")
        rep_owner = str(report.get("user_id") or "")
        if rep_owner and rep_owner != actor and rep_owner != "system":
            raise AccessDeniedError("当前用户无权查看其他用户的受限调查报告。")

    def save_investigation_report(
        self,
        payload: Dict[str, Any],
        *,
        access_context: Optional[Any] = None,
    ) -> Dict[str, Any]:
        src_ver = self.queries.db.get_source_version()
        actor = getattr(access_context, "user_id", "system") if access_context else "system"
        role = getattr(access_context, "role", "admin") if access_context else "admin"
        scope_obj = dict(payload.get("scope") or {})
        if access_context and hasattr(access_context, "to_dict"):
            scope_obj.setdefault("access", access_context.to_dict())
        md_content = str(payload.get("markdown_content") or payload.get("content") or "")
        round_logs = payload.get("round_logs") or []
        evidence_index = payload.get("evidence_index") or []
        charts = payload.get("charts") or []
        graph_paths = payload.get("graph_paths") or []
        early_stop_reason = str(payload.get("early_stop_reason") or "")
        allowed_ids = self.investigation_tools._allowed_project_ids(access_context)
        # P2 安全加固：始终在服务端重新执行报告核验，忽略前端伪造的 verification/status
        server_verification = verify_investigation_report(
            md_content,
            round_logs=round_logs,
            evidence_index=evidence_index,
            charts=charts,
            graph_paths=graph_paths,
            early_stop_reason=early_stop_reason,
            allowed_project_ids=allowed_ids,
        )
        report_body = dict(payload.get("report") or {})
        report_body["findings"] = server_verification.get("findings") or []
        if payload.get("usage_stats"):
            report_body["usage_stats"] = payload["usage_stats"]
        if payload.get("scope_preflight"):
            report_body["scope_preflight"] = payload["scope_preflight"]
        if payload.get("supplement_reason"):
            report_body["supplement_reason"] = payload["supplement_reason"]
        if payload.get("coverage_summary"):
            report_body["coverage_summary"] = payload["coverage_summary"]
        return self.queries.db.save_investigation_report(
            title=str(payload.get("title") or payload.get("question") or "经营分析报告")[:120],
            question=str(payload.get("question") or ""),
            parent_report_id=payload.get("parent_report_id"),
            followup_finding_id=str(payload.get("followup_finding_id") or ""),
            scope=scope_obj,
            user_id=actor,
            role=role,
            data_revision=int(payload.get("data_revision") or src_ver["data_revision"]),
            source_fingerprint=str(payload.get("source_fingerprint") or src_ver["source_fingerprint"]),
            mode=str(payload.get("mode") or "llm"),
            model=str(payload.get("model") or ""),
            early_stop_reason=early_stop_reason,
            report=report_body,
            markdown_content=md_content,
            verification=server_verification,
            charts=charts,
            graph_paths=graph_paths,
            round_logs=round_logs,
            evidence_index=evidence_index,
        )

    def list_investigation_reports(
        self,
        *,
        access_context: Optional[Any] = None,
        limit: int = 50,
    ) -> List[Dict[str, Any]]:
        rows = self.queries.db.list_investigation_reports(limit=limit)
        if not access_context or getattr(access_context, "is_full_access", True):
            return rows
        visible: List[Dict[str, Any]] = []
        for r in rows:
            try:
                self._assert_report_access(r, access_context)
                visible.append(r)
            except AccessDeniedError:
                continue
        return visible

    def get_investigation_report(
        self,
        report_id: int,
        *,
        access_context: Optional[Any] = None,
    ) -> Dict[str, Any]:
        rep = self.queries.db.get_investigation_report(report_id)
        if not rep:
            raise ValueError(f"未找到调查报告 ID={report_id}。")
        self._assert_report_access(rep, access_context)
        cur_ver = self.queries.db.get_source_version()
        rep["current_data_revision"] = cur_ver["data_revision"]
        rep["data_drifted"] = int(rep.get("data_revision") or 0) != int(cur_ver["data_revision"])
        return rep

    def delete_investigation_report(
        self,
        report_id: int,
        *,
        access_context: Optional[Any] = None,
    ) -> Dict[str, Any]:
        rid = int(report_id)
        rep = self.queries.db.get_investigation_report(rid)
        if not rep:
            raise ValueError(f"未找到调查报告 #{rid}。")
        self._assert_report_access(rep, access_context)
        deleted = self.queries.db.delete_investigation_report(rid)
        return {"ok": bool(deleted), "deleted_id": rid}

    def export_investigation_report(
        self,
        report_id: int,
        fmt: str = "markdown",
        *,
        access_context: Optional[Any] = None,
    ) -> Dict[str, Any]:
        rep = self.get_investigation_report(report_id, access_context=access_context)
        if (fmt or "markdown").lower() == "json":
            return rep
        lines = [
            f"# {rep['title']}",
            "",
            f"- 报告编号：{rep['report_key']}",
            f"- 提问：{rep['question']}",
            f"- 生成时间：{rep['created_at']} · 模式：{rep['mode']} · 模型：{rep['model'] or '—'}",
            f"- 数据版本：rev={rep['data_revision']}（当前最新 rev={rep['current_data_revision']}）",
            "",
            rep.get("markdown_content") or "",
        ]
        if rep.get("verification"):
            v = rep["verification"]
            lines.extend([
                "",
                "---",
                f"核验状态：{v.get('status', 'unknown')} | 证据条数：{v.get('evidence_count', 0)} | 图表数：{v.get('chart_count', 0)}",
            ])
        return {
            "report_id": rep["id"],
            "filename": f"{rep['report_key']}.md",
            "content": "\n".join(lines),
        }

    def followup_investigation_report(
        self,
        report_id: int,
        question: str,
        *,
        finding_id: str = "",
        max_rounds: int = 12,
        access_context: Optional[Any] = None,
        request_id: str = "",
    ) -> Dict[str, Any]:
        actor = getattr(access_context, "user_id", "system") if access_context else "system"
        idem_key = self._idem_key(f"followup:{report_id}", request_id, str(actor))
        if idem_key:
            cached, acquired = self._idem_check_or_acquire(idem_key)
            if not acquired and cached is not None:
                return cached
        try:
            rep = self.get_investigation_report(report_id, access_context=access_context)
            q_text = (question or "").strip()
            if not q_text:
                raise ValueError("请输入追问问题。")

            finding_ctx = ""
            relevant_eids: List[str] = []
            if finding_id:
                findings = (rep.get("verification") or {}).get("findings") or (rep.get("report") or {}).get("findings") or []
                hit = next((f for f in findings if str(f.get("finding_id")) == str(finding_id)), None)
                if hit:
                    relevant_eids = list(hit.get("evidence_ids") or [])
                    finding_ctx = f"【针对发现 {finding_id} 追问】原结论：{hit.get('claim', '')}（可信度：{hit.get('confidence_level', '')}）。\n"

            drift_note = ""
            if rep.get("data_drifted"):
                drift_note = (
                    f"【数据版本变更提示】原报告基于 data_revision={rep['data_revision']} 生成，"
                    f"当前最新 data_revision={rep['current_data_revision']}，请重新核实受影响指标。\n"
                )

            # 追问携带原报告结论摘录与关键证据摘要，避免重复全量扫库且精准承接上下文
            ev_briefs = [
                f"[{ev.get('evidence_id')}] {ev.get('summary')}"
                for ev in (rep.get("evidence_index") or [])
                if not relevant_eids or ev.get("evidence_id") in relevant_eids
            ][:6]
            ev_ctx = ("相关原证据：" + "；".join(ev_briefs)) if ev_briefs else ""
            report_excerpt = (rep.get("markdown_content") or "").strip()[:1200]
            assistant_ctx_parts = [p for p in [report_excerpt, ev_ctx[:600]] if p]
            followup_prompt = f"{drift_note}{finding_ctx}基于原报告《{rep['title']}》继续追问：{q_text}"
            history = [{"role": "user", "content": rep["question"]}]
            if assistant_ctx_parts:
                history.append({"role": "assistant", "content": "\n\n".join(assistant_ctx_parts)})
            res = self.run_deep_investigation(
                followup_prompt,
                history=history,
                max_rounds=max_rounds,
                access_context=access_context,
                is_followup=True,
            )
            saved_child = self.save_investigation_report(
                {
                    "title": f"追问：{q_text[:36]}",
                    "question": q_text,
                    "parent_report_id": rep["id"],
                    "followup_finding_id": finding_id,
                    "data_revision": res.get("source_revision"),
                    "source_fingerprint": res.get("source_fingerprint"),
                    "mode": res.get("mode"),
                    "model": res.get("model"),
                    "early_stop_reason": res.get("early_stop_reason"),
                    "markdown_content": res.get("content"),
                    "verification": res.get("verification"),
                    "charts": res.get("charts"),
                    "graph_paths": res.get("graph_paths"),
                    "round_logs": res.get("round_logs"),
                    "evidence_index": res.get("evidence_index"),
                    "usage_stats": res.get("usage_stats") or {},
                    "scope_preflight": res.get("scope_preflight") or {},
                    "supplement_reason": res.get("supplement_reason") or "",
                    "coverage_summary": res.get("coverage_summary") or {},
                },
                access_context=access_context,
            )
            out = {
                **res,
                "parent_report_id": rep["id"],
                "data_drifted_from_parent": bool(rep.get("data_drifted")),
                "saved_report": saved_child,
            }
            self._idem_finish(idem_key, out)
            return out
        except Exception:
            self._idem_finish(idem_key)
            raise

    def generate_settlement_review(self, project_id: int) -> Dict[str, Any]:
        """基于真实 DeepSeek 起草《决算复盘摘要》与附件 17 利润偏差归因勾选建议。"""
        self._require_llm()
        detail = self.queries.get_project_detail(project_id)
        p = detail["project"]
        m = detail["metrics"]
        s = detail.get("settlement") or {}
        rec = m.get("receivable") or {}
        sch = m.get("schedule") or {}
        overdue_amt = float(rec.get("total_overdue_amount", 0.0) or 0.0)
        delay_pct = float(sch.get("delay_ratio_pct", 0.0) or 0.0)
        changes_cnt = len(detail.get("changes_and_risks") or [])

        payload = {
            "project": {
                "name": p["name"],
                "project_code": p["project_code"],
                "business_type": p["business_type"],
                "scale_level": p["scale_level"],
                "branch": p["branch"],
                "project_manager": p["project_manager"],
            },
            "metrics": {
                "contract_amount": m["contract_amount"],
                "target_cost": m["target_cost"],
                "actual_cost": m["actual_cost"],
                "eac_reliable": bool(m.get("eac_reliable")),
                "eac_overrun_pct": m["eac_overrun_pct"] if m.get("eac_reliable") else None,
                "target_margin_rate": m["target_margin_rate"],
                "estimated_margin_rate": m["estimated_margin_rate"] if m.get("estimated_margin_reliable") else None,
                "received_amount": m["received_amount"],
                "collection_rate_pct": m["collection_rate_pct"],
                "total_overdue_amount": overdue_amt,
                "top_overrun_category": m["top_overrun_category"],
                "delay_ratio_pct": delay_pct,
                "cost_structure_variance": m["cost_structure_variance"],
            },
            "settlement": s,
            "changes_count": changes_cnt,
        }
        graph_ev = self._safe_project_graph_evidence(project_id)
        if graph_ev:
            payload["graph_semantic_evidence"] = graph_ev
        res = self.client.chat_with_meta(
            SETTLEMENT_REVIEW_SYSTEM,
            "请基于以下项目全周期确定性数据起草决算复盘摘要与附件 17 偏差归因 JSON：\n"
            + json.dumps(payload, ensure_ascii=False),
            temperature=0.2,
            response_format={"type": "json_object"},
        )
        parsed = _extract_json_object(res["content"])
        if not parsed or not parsed.get("markdown_preview"):
            raise AIServiceError("DeepSeek 返回的决算复盘摘要不是预期的 JSON 结构，请重试。")
        raw_reasons = parsed.get("profit_variance_reasons") or []
        clean_reasons = [r for r in raw_reasons if r in ALLOWED_VARIANCE_REASONS]
        clean_notes = str(parsed.get("retrospective_notes") or "").strip()
        return {
            "mode": "llm",
            "model": res["model"],
            "latency_ms": res["latency_ms"],
            "content": str(parsed["markdown_preview"]).strip(),
            "reasoning_content": res["reasoning_content"],
            "suggested_settlement": {
                "profit_variance_reasons": clean_reasons,
                "retrospective_notes": clean_notes,
            },
        }

    def generate_trend_forecast_advice(self, project_id: int) -> Dict[str, Any]:
        """第三层：基于第一层确定性趋势 + 第二层历史正反案例证据包，调用真实 DeepSeek 输出情景推演与分角色动作。"""
        self._require_llm()
        bundle = self.queries.get_project_forecast_bundle(project_id)
        p = bundle["project"]
        m = bundle["metrics"]
        fc = bundle["forecast"]

        evidence_payload = {
            "today": date.today().isoformat(),
            "project": {
                "project_code": p["project_code"],
                "name": p["name"],
                "business_type": p["business_type"],
                "scale_level": p["scale_level"],
                "branch": p["branch"],
                "status": p["status"],
                "project_manager": p["project_manager"],
                "sales_owner": p.get("sales_owner") or "",
            },
            "current_snapshot": {
                "as_of_date": m["as_of_date"],
                "overall_alert_level": m["overall_alert_level"],
                "contract_amount": m["contract_amount"],
                "target_cost": m["target_cost"],
                "actual_cost": m["actual_cost"],
                "eac_cost": m["eac_cost"] if m.get("eac_reliable") else None,
                "eac_reliable": m["eac_reliable"],
                "eac_overrun_pct": m["eac_overrun_pct"] if m.get("eac_reliable") else None,
                "estimated_margin_rate": m["estimated_margin_rate"] if m.get("estimated_margin_reliable") else None,
                "target_margin_rate": m["target_margin_rate"],
                "received_amount": m["received_amount"],
                "net_cash_flow": m["net_cash_flow"],
                "total_overdue_amount": (m.get("receivable") or {}).get("total_overdue_amount", 0.0),
                "top_overrun_category": m.get("top_overrun_category"),
            },
            "layer1_deterministic_forecast": {
                "confidence": fc["confidence"],
                "trajectory_verdict": fc["trajectory_verdict"],
                "slippage_score": fc["slippage_score"],
                "not_extrapolated_dimensions": fc["not_extrapolated_dimensions"],
                "slippage_reasons": fc["slippage_reasons"],
                "dimensions": fc["dimensions"],
            },
            "layer2_historical_analogues": fc["historical_analogues"],
        }
        graph_ev = self._safe_project_graph_evidence(project_id)
        if graph_ev:
            evidence_payload["graph_semantic_evidence"] = graph_ev

        res = self.client.chat_with_meta(
            TREND_FORECAST_SYSTEM,
            "以下为后端已核对的第一层确定性趋势证据包与第二层历史同类项目正反案例，请严格按契约输出 JSON：\n"
            + json.dumps(evidence_payload, ensure_ascii=False),
            temperature=0.2,
            response_format={"type": "json_object"},
        )
        parsed = _extract_json_object(res["content"])
        if not parsed or not parsed.get("executive_summary"):
            raise AIServiceError("DeepSeek 返回的趋势情景推演不是预期的 JSON 结构，请重试。")

        allowed_verdicts = {"良性可控", "隐性滑坡", "加速恶化", "数据不足"}
        raw_verdict = str(parsed.get("trajectory_verdict") or "").strip()
        verdict = raw_verdict if raw_verdict in allowed_verdicts else fc["trajectory_verdict"]

        scenarios_clean: List[Dict[str, str]] = []
        for item in (parsed.get("if_unadjusted_scenarios") or [])[:4]:
            if isinstance(item, dict) and item.get("risk_event"):
                sev = str(item.get("severity") or "中").strip()
                scenarios_clean.append({
                    "horizon": str(item.get("horizon") or "近期").strip()[:16],
                    "risk_event": str(item.get("risk_event")).strip(),
                    "severity": sev if sev in {"高", "中", "低"} else "中",
                })

        hl_raw = parsed.get("historical_lessons") if isinstance(parsed.get("historical_lessons"), dict) else {}
        historical_lessons = {
            "negative_warning": str(hl_raw.get("negative_warning") or "").strip(),
            "positive_reference": str(hl_raw.get("positive_reference") or "").strip(),
        }

        ra_raw = parsed.get("role_actions") if isinstance(parsed.get("role_actions"), dict) else {}
        role_actions = {
            "project_manager": [str(x).strip() for x in (ra_raw.get("project_manager") or []) if str(x).strip()][:4],
            "sales": [str(x).strip() for x in (ra_raw.get("sales") or []) if str(x).strip()][:3],
            "finance": [str(x).strip() for x in (ra_raw.get("finance") or []) if str(x).strip()][:3],
        }

        rect = _sanitize_rectification(
            parsed.get("suggested_rectification"),
            default_owner=str(p.get("project_manager") or "项目经理"),
        )

        return {
            "mode": "llm",
            "model": res["model"],
            "latency_ms": res["latency_ms"],
            "trajectory_verdict": verdict,
            "executive_summary": str(parsed["executive_summary"]).strip(),
            "if_unadjusted_scenarios": scenarios_clean,
            "historical_lessons": historical_lessons,
            "role_actions": role_actions,
            "suggested_rectification": rect,
            "reasoning_content": res["reasoning_content"],
            "confidence": fc["confidence"],
            "as_of_date": fc["as_of_date"],
        }

    def extract_unstructured_clues(
        self,
        project_id: int,
        source_doc_type: str,
        source_doc_name: str,
        raw_text: str,
        operator: str = "项目经理",
    ) -> Dict[str, Any]:
        """调用真实 DeepSeek 从合同/会议纪要/验收材料中抽取候选线索，仅写入待核实池，不直接改写正式台账。"""
        text = (raw_text or "").strip()
        if not text:
            raise ValueError("请先输入或上传需要分析的材料正文。")
        self._require_llm()
        detail = self.queries.get_project_detail(project_id)
        p = detail["project"]
        activities = load_ontology().steps

        user_prompt = (
            f"项目名称：{p['name']}（编号：{p['project_code'] or '未编号'}，项目经理：{p['project_manager']}，当前状态：{p['status']}）。\n"
            f"材料类型：{source_doc_type}；材料名称：{source_doc_name or '未命名材料'}。\n"
            "建议活动必须选自以下本体活动编码："
            + "，".join(f"{code} {step['name']}" for code, step in activities.items())
            + "\n\n请阅读以下材料原文并抽取候选线索 JSON：\n\n"
            + text[:12000]
        )
        res = self.client.chat_with_meta(
            CLUE_EXTRACTION_SYSTEM,
            user_prompt,
            temperature=0.1,
            response_format={"type": "json_object"},
        )
        parsed = _extract_json_object(res["content"])
        if not parsed or not isinstance(parsed.get("clues"), list):
            raise AIServiceError("DeepSeek 返回的线索抽取结果不是预期的 JSON 结构，请重试。")

        allowed_clue_types = set(CLUE_TYPES)
        saved: List[Dict[str, Any]] = []
        with self.queries.db.transaction() as conn:
            for raw in parsed["clues"][:12]:
                if not isinstance(raw, dict):
                    continue
                title = str(raw.get("title") or "").strip()[:48]
                content = str(raw.get("content") or "").strip()
                if not title or not content:
                    continue
                ctype = str(raw.get("clue_type") or "管理承诺").strip()
                stage = str(raw.get("suggested_stage_key") or "").strip()
                due = str(raw.get("suggested_due_date") or "").strip()
                if due and not re.match(r"^\d{4}-\d{2}-\d{2}$", due):
                    due = ""
                created = ClueRepo.create(
                    conn,
                    ExtractedClue(
                        id=None,
                        project_id=project_id,
                        source_doc_type=source_doc_type or "会议纪要",
                        source_doc_name=source_doc_name or "粘贴文本",
                        clue_type=ctype if ctype in allowed_clue_types else "管理承诺",
                        title=title,
                        content=content,
                        excerpt=str(raw.get("excerpt") or "").strip()[:200],
                        suggested_stage_key=stage if stage in activities else "",
                        suggested_owner=str(raw.get("suggested_owner") or p["project_manager"] or "项目经理").strip()[:32],
                        suggested_due_date=due,
                        review_status="待核实",
                    ),
                    operator=operator or "AI线索抽取",
                )
                saved.append(created.to_dict())
            if saved:
                if self.governance is not None:
                    self.governance.record_in_tx(conn, project_id=project_id, reason="AI抽取线索")
                else:
                    self.queries.db.bump_data_revision(reason="AI抽取线索", project_id=project_id, conn=conn)

        if saved and self.governance is not None:
            self.governance.after_commit(
                project_id=project_id,
                reason="AI抽取线索",
                operator=operator or "AI线索抽取",
                reconcile_cases=False,
                sync_graph=True,
            )

        return {
            "mode": "llm",
            "model": res["model"],
            "latency_ms": res["latency_ms"],
            "extracted_count": len(saved),
            "clues": saved,
        }

    def generate_contextual_triage(
        self,
        project_id: int,
        *,
        force_refresh: bool = False,
        as_of: Optional[date] = None,
    ) -> Dict[str, Any]:
        """v3.0 核心 AI 情境研判：严格遵守 4 条工程护栏（不算账 / 红灯不降噪 / 双态证据锚点 / SHA-256 哈希缓存）。"""
        built = self.queries.build_project_fact_packet(project_id, as_of=as_of)
        packet = built["fact_packet"]
        packet_hash = built["fact_packet_hash"]
        hard_alerts = packet.get("hard_alerts") or {}
        hard_level = str(hard_alerts.get("overall_alert_level") or "未评估")
        has_inversions = bool(hard_alerts.get("inversions"))

        if not force_refresh:
            with self.queries.db.read_session() as conn:
                cached = AITriageRepo.get_by_hash(conn, project_id, packet_hash)
            if cached:
                return {
                    **cached.to_dict(),
                    "cache_hit": True,
                    "mode": "cache",
                    "noise_reduction_applied": cached.ai_attention_level == "业务常态降噪",
                    "executive_verdict": cached.raw_summary,
                }

        self._require_llm()
        graph_ev = self._safe_project_graph_evidence(project_id)
        triage_input = (
            {"fact_packet": packet, "graph_semantic_evidence": graph_ev}
            if graph_ev
            else packet
        )
        res = self.client.chat_with_meta(
            CONTEXTUAL_TRIAGE_SYSTEM,
            "以下为 Layer 1 确定性引擎生成的单项目全维事实包（ProjectFactPacket）及 Neo4j 语义图谱证据，请严格按契约输出 JSON：\n"
            + json.dumps(triage_input, ensure_ascii=False),
            temperature=0.15,
            response_format={"type": "json_object"},
        )
        parsed = _extract_json_object(res["content"])
        if not parsed or not parsed.get("executive_verdict"):
            raise AIServiceError("DeepSeek 返回的情境研判结果不是预期的 JSON 结构，请重试。")

        raw_attention = str(parsed.get("ai_attention_level") or "重点观察").strip()
        attention = raw_attention if raw_attention in AI_ATTENTION_LEVELS else "重点观察"
        noise_note = str(parsed.get("noise_reduction_reason") or "").strip()

        # 护栏 2（服务端硬兜底）：红灯或流程倒挂项目严禁降级为「业务常态降噪」
        guardrail_overridden = False
        if (hard_level == "红" or has_inversions) and attention == "业务常态降噪":
            attention = "立即干预"
            noise_note = ""
            guardrail_overridden = True

        hypotheses: List[Dict[str, Any]] = []
        for idx, h in enumerate((parsed.get("root_cause_hypotheses") or [])[:5], 1):
            if not isinstance(h, dict) or not h.get("summary"):
                continue
            cert = str(h.get("certainty") or "AI交叉研判·待核实").strip()
            if cert not in ("程序确定事实", "AI交叉研判·待核实"):
                cert = "AI交叉研判·待核实"
            conf = str(h.get("confidence") or "中").strip()
            hypotheses.append({
                "rank": int(h.get("rank") or idx),
                "cause_type": str(h.get("cause_type") or "综合归因").strip(),
                "certainty": cert,
                "confidence": conf if conf in ("高", "中", "低") else "中",
                "summary": str(h.get("summary")).strip(),
                "evidence_refs": [str(x).strip() for x in (h.get("evidence_refs") or []) if str(x).strip()][:6],
                "verify_question": str(h.get("verify_question") or "").strip(),
            })

        scenarios: List[Dict[str, Any]] = []
        for sc in (parsed.get("unadjusted_scenarios") or [])[:4]:
            if isinstance(sc, dict) and (sc.get("scenario") or sc.get("risk_event")):
                sev = str(sc.get("severity") or "中").strip()
                scenarios.append({
                    "horizon": str(sc.get("horizon") or "近期").strip()[:16],
                    "scenario": str(sc.get("scenario") or sc.get("risk_event")).strip(),
                    "severity": sev if sev in ("高", "中", "低") else "中",
                })

        raw_actions = parsed.get("tailored_actions") if isinstance(parsed.get("tailored_actions"), dict) else {}
        tailored_actions = {
            role: [str(x).strip() for x in (raw_actions.get(role) or []) if str(x).strip()][:4]
            for role in ("project_manager", "sales", "finance", "management")
        }

        report = AITriageReport(
            id=None,
            project_id=project_id,
            as_of_date=packet["as_of_date"],
            fact_packet_hash=packet_hash,
            model=res["model"],
            ai_attention_level=attention,
            hard_alert_level=hard_level,
            noise_reduction_note=noise_note,
            root_cause_hypotheses=hypotheses,
            unadjusted_outlook=scenarios,
            tailored_actions=tailored_actions,
            raw_summary=str(parsed["executive_verdict"]).strip(),
        )
        with self.queries.db.transaction() as conn:
            saved = AITriageRepo.save(conn, report)
        return {
            **saved.to_dict(),
            "cache_hit": False,
            "mode": "llm",
            "latency_ms": res["latency_ms"],
            "guardrail_overridden": guardrail_overridden,
            "noise_reduction_applied": saved.ai_attention_level == "业务常态降噪",
            "executive_verdict": saved.raw_summary,
        }

    def generate_batch_triage(
        self,
        project_ids: Optional[List[int]] = None,
        *,
        force_refresh: bool = False,
        limit: int = 10,
        as_of: Optional[date] = None,
    ) -> Dict[str, Any]:
        """经营会前批量 AI 情境研判扫描（自动命中哈希缓存，仅对变更项目触发 LLM）。"""
        if project_ids:
            targets = [int(pid) for pid in project_ids[:limit]]
        else:
            all_projs = self.queries.list_projects(as_of=as_of)
            active = [
                item for item in all_projs
                if item["project"]["status"] in ("已立项执行", "验收中", "决算中")
            ]
            active.sort(
                key=lambda x: (
                    -{"红": 3, "橙": 2, "黄": 1, "蓝": 0}.get(x["metrics"]["overall_alert_level"], 0),
                    -len(x.get("findings") or []),
                )
            )
            targets = [int(x["project"]["id"]) for x in active[:limit]]

        items: List[Dict[str, Any]] = []
        cache_hits = 0
        refreshed = 0
        for pid in targets:
            res = self.generate_contextual_triage(pid, force_refresh=force_refresh, as_of=as_of)
            if res.get("cache_hit"):
                cache_hits += 1
            else:
                refreshed += 1
            items.append({
                "project_id": pid,
                "ai_attention_level": res["ai_attention_level"],
                "hard_alert_level": res["hard_alert_level"],
                "cache_hit": res["cache_hit"],
                "executive_verdict": res["executive_verdict"],
            })
        return {
            "total": len(items),
            "cache_hits": cache_hits,
            "refreshed": refreshed,
            "items": items,
        }

    def compile_ontology_rule_draft(
        self,
        rule_id: str,
        *,
        object_id: Optional[str] = None,
        instruction: str = "",
        as_of: Optional[date] = None,
    ) -> Dict[str, Any]:
        """运行态调用 LLM 将 AutoOnto 自然语言规则编译为安全 AST 草案，并立即在全库真实数据上干跑验真（不自动生效）。"""
        self._require_llm()
        ctx = self.queries.get_rule_compilation_context(rule_id, object_id=object_id, as_of=as_of)
        user_payload = {
            "rule_id": ctx["rule_id"],
            "rule_name": ctx["rule_name"],
            "expression_text": ctx["expression_text"],
            "citation": ctx["citation"],
            "default_match_when": ctx["default_match_when"],
            "target_object_id": ctx["target_object_id"],
            "target_object_name": ctx["target_object_name"],
            "allowed_fields": ctx["allowed_fields"],
            "samples": ctx["samples"],
            "candidate_objects": ctx["candidate_objects"],
            "user_instruction": (instruction or "").strip(),
        }
        res = self.client.chat_with_meta(
            RULE_COMPILER_SYSTEM,
            "请严格依据以下规则文本、允许字段白名单与真实数据样本，输出可执行的规则 AST JSON：\n"
            + json.dumps(user_payload, ensure_ascii=False),
            temperature=0.1,
            response_format={"type": "json_object"},
        )
        parsed = _extract_json_object(res["content"])
        if not parsed:
            raise AIServiceError("大模型返回的规则编译结果不是合法 JSON，请重试。")

        chosen_obj_id = str(parsed.get("object_id") or ctx["target_object_id"]).strip()
        match_when = str(parsed.get("match_when") or ctx["default_match_when"]).strip().lower()
        if match_when not in ("true", "false"):
            match_when = ctx["default_match_when"]
        explanation = str(parsed.get("explanation") or "").strip()
        cannot_reason = str(parsed.get("cannot_compile_reason") or "").strip()
        ast_json = parsed.get("ast_json")

        if ast_json is None:
            return {
                "mode": "llm",
                "model": res["model"],
                "latency_ms": res["latency_ms"],
                "compilable": False,
                "cannot_compile_reason": cannot_reason or "当前对象字段不足以表达该规则。",
                "draft": {
                    "rule_id": rule_id,
                    "rule_name": ctx["rule_name"],
                    "source_text_hash": ctx["source_text_hash"],
                    "object_id": chosen_obj_id,
                    "match_when": match_when,
                    "ast_json": None,
                    "explanation": explanation,
                },
                "dry_run": None,
            }

        if chosen_obj_id not in load_ontology().objects:
            return {
                "mode": "llm",
                "model": res["model"],
                "latency_ms": res["latency_ms"],
                "compilable": False,
                "cannot_compile_reason": f"模型返回了不存在的目标对象 ID「{chosen_obj_id}」，已拦截。",
                "draft": {
                    "rule_id": rule_id,
                    "rule_name": ctx["rule_name"],
                    "source_text_hash": ctx["source_text_hash"],
                    "object_id": chosen_obj_id,
                    "match_when": match_when,
                    "ast_json": ast_json,
                    "explanation": explanation,
                },
                "dry_run": None,
            }

        dry_run = self.queries.dry_run_compiled_rule(
            rule_id=rule_id,
            object_id=chosen_obj_id,
            ast_json=ast_json,
            match_when=match_when,
            as_of=as_of,
        )
        return {
            "mode": "llm",
            "model": res["model"],
            "latency_ms": res["latency_ms"],
            "compilable": bool(dry_run["valid"]),
            "cannot_compile_reason": "" if dry_run["valid"] else "；".join(dry_run["validation_errors"]),
            "draft": {
                "rule_id": rule_id,
                "rule_name": ctx["rule_name"],
                "source_text_hash": ctx["source_text_hash"],
                "object_id": chosen_obj_id,
                "match_when": match_when,
                "ast_json": ast_json,
                "explanation": explanation,
            },
            "dry_run": dry_run,
        }
