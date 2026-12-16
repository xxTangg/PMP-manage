"""DeepSeek 官方 API 客户端（仅允许接入真实 DeepSeek API，严禁模拟或规则降级）。"""

from __future__ import annotations

import json
import os
import time
from dataclasses import dataclass
from typing import Any, Dict, Iterator, List, Optional
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from pmp.ai.usage_budget import ExecutionBudget, extract_usage_metrics


DEFAULT_DEEPSEEK_BASE_URL = "https://api.deepseek.com"
DEFAULT_DEEPSEEK_MODEL = "deepseek-flash"
_PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
_DOTENV_PATH = os.path.join(_PROJECT_ROOT, ".env")


class AIServiceError(RuntimeError):
    """真实 DeepSeek 大模型未配置或调用失败时抛出的业务异常。"""


def _load_dotenv_if_needed(dotenv_path: str = _DOTENV_PATH) -> None:
    """零依赖读取项目根目录 .env，补齐尚未注入进程环境的 DeepSeek 配置。"""
    if not os.path.isfile(dotenv_path):
        return
    try:
        with open(dotenv_path, "r", encoding="utf-8") as fh:
            for raw_line in fh:
                line = raw_line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, val = line.split("=", 1)
                key = key.strip()
                val = val.strip().strip('"').strip("'")
                if key and key not in os.environ:
                    os.environ[key] = val
    except OSError:
        return


@dataclass
class AIConfig:
    base_url: str
    api_key: str
    model: str
    provider: str = "deepseek"
    reasoning_effort: str = ""
    timeout_sec: int = 90

    @classmethod
    def from_env(cls) -> "AIConfig":
        _load_dotenv_if_needed()
        api_key = os.environ.get("DEEPSEEK_API_KEY", "").strip()
        base_url = (
            os.environ.get("DEEPSEEK_BASE_URL", "").strip()
            or DEFAULT_DEEPSEEK_BASE_URL
        ).rstrip("/")
        model = (
            os.environ.get("DEEPSEEK_MODEL", "").strip()
            or DEFAULT_DEEPSEEK_MODEL
        )
        reasoning_effort = os.environ.get("AI_REASONING_EFFORT", "").strip().lower()
        timeout_sec = int(os.environ.get("AI_TIMEOUT_SEC", "90"))
        return cls(
            base_url=base_url,
            api_key=api_key,
            model=model,
            provider="deepseek",
            reasoning_effort=reasoning_effort,
            timeout_sec=timeout_sec,
        )

    @property
    def enabled(self) -> bool:
        return bool(
            self.api_key
            and self.api_key != "sk-your-deepseek-api-key"
            and "api.deepseek.com" in self.base_url
        )


def _format_http_error(exc: HTTPError) -> str:
    raw = ""
    try:
        raw = exc.read().decode("utf-8", errors="ignore")
        parsed = json.loads(raw)
        detail = (parsed.get("error") or {}).get("message") or parsed.get("message") or raw
    except Exception:
        detail = raw or str(exc)

    if exc.code == 401:
        return f"DeepSeek API Key 鉴权失败（401），请检查 DEEPSEEK_API_KEY：{detail}"
    if exc.code == 402:
        return f"DeepSeek 账户余额不足（402），请先在 DeepSeek 开放平台充值：{detail}"
    if exc.code == 429:
        return f"DeepSeek 接口触发限流（429），请稍后重试：{detail}"
    return f"DeepSeek 接口返回异常（HTTP {exc.code}）：{detail}"


class OpenAICompatibleClient:
    """零额外 SDK 依赖的 DeepSeek Chat Completions 客户端（普通调用、JSON 输出、Tool Calling 与 SSE 流式）。"""

    def __init__(self, config: Optional[AIConfig] = None) -> None:
        self.config = config or AIConfig.from_env()

    @property
    def enabled(self) -> bool:
        return self.config.enabled

    def _ensure_enabled(self) -> None:
        if not self.enabled:
            raise AIServiceError(
                "未配置真实 DeepSeek API Key（或地址非官方 api.deepseek.com），系统已禁止模拟 LLM，请在 .env 中配置 DEEPSEEK_API_KEY。"
            )

    def _build_endpoint(self) -> str:
        base = self.config.base_url.rstrip("/")
        if base.endswith("/chat/completions"):
            return base
        return f"{base}/chat/completions"

    def _build_payload(
        self,
        system_prompt: str,
        user_prompt: str,
        *,
        temperature: float = 0.2,
        stream: bool = False,
        max_tokens: Optional[int] = None,
        response_format: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        payload: Dict[str, Any] = {
            "model": self.config.model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "stream": stream,
        }
        if self.config.reasoning_effort in {"low", "high", "max"}:
            payload["reasoning_effort"] = self.config.reasoning_effort
        if temperature is not None:
            payload["temperature"] = temperature
        if max_tokens is not None:
            payload["max_tokens"] = max_tokens
        if response_format:
            payload["response_format"] = response_format
        return payload

    def _build_request(self, payload: Dict[str, Any]) -> Request:
        return Request(
            self._build_endpoint(),
            data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
            method="POST",
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {self.config.api_key}",
            },
        )

    def chat_with_meta(
        self,
        system_prompt: str,
        user_prompt: str,
        *,
        temperature: float = 0.2,
        max_tokens: Optional[int] = None,
        response_format: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        self._ensure_enabled()

        t0 = time.monotonic()
        payload = self._build_payload(
            system_prompt,
            user_prompt,
            temperature=temperature,
            stream=False,
            max_tokens=max_tokens,
            response_format=response_format,
        )
        req = self._build_request(payload)
        try:
            with urlopen(req, timeout=self.config.timeout_sec) as resp:
                data = json.loads(resp.read().decode("utf-8"))
        except HTTPError as exc:
            raise AIServiceError(_format_http_error(exc)) from exc
        except (URLError, TimeoutError) as exc:
            reason = getattr(exc, "reason", str(exc))
            raise AIServiceError(f"无法连接 DeepSeek 接口（网络或超时错误）：{reason}") from exc

        choices: List[Dict[str, Any]] = data.get("choices") or []
        if not choices:
            raise AIServiceError("DeepSeek 返回为空，请稍后重试。")
        msg = choices[0].get("message") or {}
        content = str(msg.get("content") or "").strip()
        if not content:
            raise AIServiceError("DeepSeek 返回正文为空，请稍后重试。")
        return {
            "content": content,
            "reasoning_content": str(msg.get("reasoning_content") or "").strip(),
            "model": str(data.get("model") or self.config.model),
            "usage": data.get("usage") or {},
            "usage_metrics": extract_usage_metrics(data.get("usage")),
            "finish_reason": str(choices[0].get("finish_reason") or ""),
            "latency_ms": int((time.monotonic() - t0) * 1000),
        }

    def chat_messages_with_meta(
        self,
        messages: List[Dict[str, Any]],
        *,
        temperature: float = 0.2,
        max_tokens: Optional[int] = None,
        response_format: Optional[Dict[str, Any]] = None,
        timeout_sec: Optional[float] = None,
    ) -> Dict[str, Any]:
        """执行单轮无工具消息对话，返回正文、推理内容、模型、原始/标准化用量及结束原因。"""
        self._ensure_enabled()

        t0 = time.monotonic()
        payload: Dict[str, Any] = {
            "model": self.config.model,
            "messages": [dict(m) for m in messages],
            "stream": False,
        }
        if self.config.reasoning_effort in {"low", "high", "max"}:
            payload["reasoning_effort"] = self.config.reasoning_effort
        if temperature is not None:
            payload["temperature"] = temperature
        if max_tokens is not None:
            payload["max_tokens"] = max_tokens
        if response_format:
            payload["response_format"] = response_format

        req = self._build_request(payload)
        req_timeout = max(1.0, float(timeout_sec)) if timeout_sec is not None else self.config.timeout_sec
        try:
            with urlopen(req, timeout=req_timeout) as resp:
                data = json.loads(resp.read().decode("utf-8"))
        except HTTPError as exc:
            raise AIServiceError(_format_http_error(exc)) from exc
        except (URLError, TimeoutError) as exc:
            reason = getattr(exc, "reason", str(exc))
            raise AIServiceError(f"无法连接 DeepSeek 接口（网络或超时错误）：{reason}") from exc

        choices: List[Dict[str, Any]] = data.get("choices") or []
        if not choices:
            raise AIServiceError("DeepSeek 返回为空，请稍后重试。")
        msg = choices[0].get("message") or {}
        content = str(msg.get("content") or "").strip()
        if not content:
            raise AIServiceError("DeepSeek 返回正文为空，请稍后重试。")
        raw_usage = data.get("usage") or {}
        return {
            "content": content,
            "reasoning_content": str(msg.get("reasoning_content") or "").strip(),
            "model": str(data.get("model") or self.config.model),
            "usage": raw_usage,
            "usage_metrics": extract_usage_metrics(raw_usage),
            "finish_reason": str(choices[0].get("finish_reason") or ""),
            "latency_ms": int((time.monotonic() - t0) * 1000),
        }

    def chat(self, system_prompt: str, user_prompt: str, temperature: float = 0.2) -> str:
        return self.chat_with_meta(system_prompt, user_prompt, temperature=temperature)["content"]

    @staticmethod
    def _new_usage_acc() -> Dict[str, int]:
        return {
            "prompt_tokens": 0,
            "completion_tokens": 0,
            "total_tokens": 0,
            "prompt_cache_hit_tokens": 0,
            "prompt_cache_miss_tokens": 0,
            "llm_calls": 0,
        }

    @staticmethod
    def _accumulate_usage(acc: Dict[str, int], raw_usage: Any) -> None:
        acc["llm_calls"] = int(acc.get("llm_calls") or 0) + 1
        if not isinstance(raw_usage, dict):
            return
        pt = int(raw_usage.get("prompt_tokens") or 0)
        ct = int(raw_usage.get("completion_tokens") or 0)
        tt = int(raw_usage.get("total_tokens") or (pt + ct))
        details = raw_usage.get("prompt_tokens_details") if isinstance(raw_usage.get("prompt_tokens_details"), dict) else {}
        hit = int(raw_usage.get("prompt_cache_hit_tokens") or details.get("cached_tokens") or 0)
        miss = int(raw_usage.get("prompt_cache_miss_tokens") or max(0, pt - hit))
        acc["prompt_tokens"] += pt
        acc["completion_tokens"] += ct
        acc["total_tokens"] += tt
        acc["prompt_cache_hit_tokens"] += hit
        acc["prompt_cache_miss_tokens"] += miss

    def chat_with_tools(
        self,
        messages: List[Dict[str, Any]],
        tools: List[Dict[str, Any]],
        tool_executor: Any,
        *,
        temperature: float = 0.2,
        max_rounds: int = 4,
    ) -> Dict[str, Any]:
        """多轮只读 Function Calling（兼容 DeepSeek 思考模式 reasoning_content 回传）。"""
        self._ensure_enabled()

        t0 = time.monotonic()
        convo: List[Dict[str, Any]] = [dict(m) for m in messages]
        tools_used: List[str] = []
        last_model = self.config.model
        reasoning_parts: List[str] = []
        usage_acc = self._new_usage_acc()

        for _ in range(max_rounds):
            payload: Dict[str, Any] = {
                "model": self.config.model,
                "messages": convo,
                "tools": tools,
                "tool_choice": "auto",
                "temperature": temperature,
            }
            if self.config.reasoning_effort in {"low", "high", "max"}:
                payload["reasoning_effort"] = self.config.reasoning_effort

            req = self._build_request(payload)
            try:
                with urlopen(req, timeout=self.config.timeout_sec) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
            except HTTPError as exc:
                raise AIServiceError(_format_http_error(exc)) from exc
            except (URLError, TimeoutError) as exc:
                reason = getattr(exc, "reason", str(exc))
                raise AIServiceError(f"无法连接 DeepSeek 接口（网络或超时错误）：{reason}") from exc

            self._accumulate_usage(usage_acc, data.get("usage"))
            last_model = str(data.get("model") or self.config.model)
            choices = data.get("choices") or []
            if not choices:
                raise AIServiceError("DeepSeek 返回为空，请稍后重试。")
            msg = choices[0].get("message") or {}
            reasoning = str(msg.get("reasoning_content") or "").strip()
            if reasoning:
                reasoning_parts.append(reasoning)

            tool_calls = msg.get("tool_calls") or []
            if not tool_calls:
                content = str(msg.get("content") or "").strip()
                if not content:
                    raise AIServiceError("DeepSeek 返回正文为空，请稍后重试。")
                return {
                    "content": content,
                    "reasoning_content": "\n\n".join(reasoning_parts),
                    "tool_calls_used": tools_used,
                    "model": last_model,
                    "usage": usage_acc,
                    "latency_ms": int((time.monotonic() - t0) * 1000),
                }

            assistant_msg: Dict[str, Any] = {
                "role": "assistant",
                "content": msg.get("content") or "",
                "tool_calls": tool_calls,
            }
            if "reasoning_content" in msg and msg["reasoning_content"] is not None:
                assistant_msg["reasoning_content"] = msg["reasoning_content"]
            convo.append(assistant_msg)

            for tc in tool_calls:
                fn = tc.get("function") or {}
                fn_name = str(fn.get("name") or "")
                raw_args = fn.get("arguments") or "{}"
                try:
                    loaded_args = json.loads(raw_args) if isinstance(raw_args, str) else raw_args
                    parsed_args = loaded_args if isinstance(loaded_args, dict) else {}
                except Exception:
                    parsed_args = {}
                try:
                    result = tool_executor(fn_name, parsed_args)
                    tool_output = json.dumps(result, ensure_ascii=False)
                except Exception as exc:
                    tool_output = json.dumps({"error": str(exc)}, ensure_ascii=False)
                tools_used.append(fn_name)
                convo.append(
                    {
                        "role": "tool",
                        "tool_call_id": tc.get("id") or fn_name,
                        "content": self._compact_tool_payload(tool_output, max_chars=12000),
                    }
                )

        final_payload: Dict[str, Any] = {
            "model": self.config.model,
            "messages": convo,
            "temperature": temperature,
        }
        req = self._build_request(final_payload)
        try:
            with urlopen(req, timeout=self.config.timeout_sec) as resp:
                data = json.loads(resp.read().decode("utf-8"))
        except HTTPError as exc:
            raise AIServiceError(_format_http_error(exc)) from exc
        except (URLError, TimeoutError) as exc:
            reason = getattr(exc, "reason", str(exc))
            raise AIServiceError(f"无法连接 DeepSeek 接口（网络或超时错误）：{reason}") from exc

        self._accumulate_usage(usage_acc, data.get("usage"))
        msg = (data.get("choices") or [{}])[0].get("message") or {}
        content = str(msg.get("content") or "").strip()
        if not content:
            raise AIServiceError("DeepSeek 多轮工具调用后返回为空，请稍后重试。")
        return {
            "content": content,
            "reasoning_content": "\n\n".join(reasoning_parts),
            "tool_calls_used": tools_used,
            "model": str(data.get("model") or last_model),
            "usage": usage_acc,
            "latency_ms": int((time.monotonic() - t0) * 1000),
        }

    @staticmethod
    def _compact_tool_payload(raw_json: str, max_chars: int = 16000) -> str:
        """安全裁剪超长工具输出，确保传回模型的始终是合法 JSON，避免截断破坏结构。"""
        if len(raw_json) <= max_chars:
            return raw_json
        try:
            parsed = json.loads(raw_json)
            if isinstance(parsed, dict) and isinstance(parsed.get("rows"), list):
                rows = parsed["rows"]
                kept = list(rows)
                while kept and len(json.dumps({**parsed, "rows": kept, "context_trimmed": True}, ensure_ascii=False)) > max_chars:
                    kept = kept[: max(1, len(kept) // 2)]
                    if len(kept) == 1:
                        break
                trimmed = {
                    **parsed,
                    "rows": kept,
                    "context_trimmed": True,
                    "original_rows_returned": len(rows),
                    "shown_rows_in_context": len(kept),
                }
                encoded = json.dumps(trimmed, ensure_ascii=False)
                if len(encoded) <= max_chars:
                    return encoded
        except Exception:
            pass
        return json.dumps(
            {
                "context_trimmed": True,
                "original_chars": len(raw_json),
                "preview": raw_json[: max(1000, max_chars - 200)],
            },
            ensure_ascii=False,
        )

    @staticmethod
    def _sanitize_args(args: Dict[str, Any]) -> Dict[str, Any]:
        clean: Dict[str, Any] = {}
        for k, v in (args or {}).items():
            if k in ("sql", "cypher") and isinstance(v, str):
                clean[k] = v[:240]
            elif isinstance(v, str):
                clean[k] = v[:160]
            elif isinstance(v, (int, float, bool)) or v is None:
                clean[k] = v
            elif isinstance(v, (list, dict)):
                clean[k] = json.loads(json.dumps(v, ensure_ascii=False)[:400]) if len(str(v)) <= 400 else f"<{type(v).__name__}:{len(v)}>"
        return clean

    @staticmethod
    def _extract_evidence_entry(
        *,
        ev_id: str,
        round_no: int,
        tool_name: str,
        parsed_args: Dict[str, Any],
        result: Any,
        summary: str,
        data_revision: Optional[int],
    ) -> Dict[str, Any]:
        pids: List[int] = []
        links: List[str] = []
        nums: List[float] = []
        has_conflict = False

        def _walk(obj: Any, depth: int = 0) -> None:
            nonlocal has_conflict
            if depth > 4:
                return
            if isinstance(obj, bool):
                return
            if isinstance(obj, (int, float)):
                if len(nums) < 80:
                    nums.append(float(obj))
                return
            if isinstance(obj, str):
                if obj.startswith("#/projects/") and obj not in links and len(links) < 15:
                    links.append(obj)
                return
            if isinstance(obj, list):
                for item in obj[:60]:
                    _walk(item, depth + 1)
                return
            if isinstance(obj, dict):
                for k, v in obj.items():
                    if k in ("project_id", "id") and isinstance(v, int) and v > 0 and v not in pids and len(pids) < 30:
                        if k == "project_id" or ("project_code" in obj or "name" in obj):
                            pids.append(v)
                    elif k == "link" and isinstance(v, str) and v.startswith("#/") and v not in links:
                        links.append(v)
                    elif k == "has_conflict" and bool(v):
                        has_conflict = True
                    else:
                        _walk(v, depth + 1)

        if isinstance(parsed_args.get("project_id"), int):
            pids.append(int(parsed_args["project_id"]))
        _walk(result)

        structured_facts: Dict[str, Any] = {}
        if isinstance(result, dict):
            for key in ("matched_count", "authorized_total", "yoy_available", "all_etc_constant"):
                if key in result:
                    structured_facts[key] = result[key]
            snap_trend = result.get("snapshot_trend")
            if isinstance(snap_trend, dict):
                for key in ("yoy_available", "all_etc_constant", "comparable_project_count"):
                    if key in snap_trend:
                        structured_facts[key] = snap_trend[key]
                if isinstance(snap_trend.get("projects"), list):
                    structured_facts["project_trends"] = [
                        {"project_id": p.get("project_id"), "etc_changed": p.get("etc_changed")}
                        for p in snap_trend["projects"][:20]
                        if isinstance(p, dict)
                    ]

        return {
            "evidence_id": ev_id,
            "round": round_no,
            "tool": tool_name,
            "summary": summary[:160],
            "project_ids": pids,
            "key_numbers": nums,
            "links": links,
            "data_revision": data_revision,
            "has_conflict": has_conflict,
            "structured_facts": structured_facts,
        }

    @staticmethod
    def _compact_older_tool_messages(
        convo: List[Dict[str, Any]],
        keep_recent_tools: int = 6,
        budget_chars: int = 80000,
        evidence_by_call_id: Optional[Dict[str, Dict[str, Any]]] = None,
    ) -> None:
        """当多轮深度调查累积的工具 JSON 超过上下文预算时，压缩较早轮次的工具正文并保留结构化证据索引，以防丢失关键凭据。"""
        tool_indices = [idx for idx, m in enumerate(convo) if m.get("role") == "tool"]
        total_chars = sum(len(str(convo[idx].get("content") or "")) for idx in tool_indices)
        if total_chars <= budget_chars or len(tool_indices) <= keep_recent_tools:
            return
        ev_map = evidence_by_call_id or {}
        for idx in tool_indices[:-keep_recent_tools]:
            raw = str(convo[idx].get("content") or "")
            if len(raw) <= 1200:
                continue
            call_id = str(convo[idx].get("tool_call_id") or "")
            ev_meta = ev_map.get(call_id)
            summary_stub: Dict[str, Any] = {
                "compacted_earlier_result": True,
                "original_chars": len(raw),
                "excerpt": raw[:700],
            }
            if ev_meta:
                summary_stub["preserved_evidence_index"] = {
                    "evidence_id": ev_meta.get("evidence_id"),
                    "tool": ev_meta.get("tool"),
                    "summary": ev_meta.get("summary"),
                    "project_ids": ev_meta.get("project_ids"),
                    "key_numbers": (ev_meta.get("key_numbers") or [])[:20],
                    "links": ev_meta.get("links"),
                }
            convo[idx]["content"] = json.dumps(summary_stub, ensure_ascii=False)

    def chat_with_tools_stream(
        self,
        messages: List[Dict[str, Any]],
        tools: List[Dict[str, Any]],
        tool_executor: Any,
        *,
        temperature: float = 0.2,
        max_rounds: int = 12,
        max_tool_calls: int = 24,
        max_total_timeout_sec: float = 120.0,
        step_summarizer: Any = None,
        max_tool_chars: int = 12000,
        cancel_event: Any = None,
        source_version_checker: Any = None,
        initial_evidence_index: Optional[List[Dict[str, Any]]] = None,
        initial_round_logs: Optional[List[Dict[str, Any]]] = None,
    ) -> Iterator[Dict[str, Any]]:
        """流式多轮自主调查循环：实时产出每轮步骤、工具调用与摘要、预算控制、重复查询熔断、数据版本漂移检测与结构化证据索引。"""
        self._ensure_enabled()

        t0 = time.monotonic()
        rounds_cap = max(1, min(20, int(max_rounds or 12)))
        tool_calls_cap = max(1, min(60, int(max_tool_calls or 24)))
        timeout_cap = max(10.0, float(max_total_timeout_sec or 120.0))
        convo: List[Dict[str, Any]] = [dict(m) for m in messages]
        tools_used: List[str] = []
        last_model = self.config.model
        total_tool_calls = 0
        seen_signatures: Dict[str, int] = {}
        duplicate_streak = 0
        early_stop_reason = ""
        initial_source_rev = source_version_checker() if callable(source_version_checker) else None
        current_source_rev = initial_source_rev
        data_version_changed = False
        usage_acc = self._new_usage_acc()

        round_logs: List[Dict[str, Any]] = list(initial_round_logs or [])
        evidence_index: List[Dict[str, Any]] = list(initial_evidence_index or [])
        evidence_by_call_id: Dict[str, Dict[str, Any]] = {}
        charts: List[Dict[str, Any]] = []
        graph_paths: List[Dict[str, Any]] = []
        budget = ExecutionBudget(
            max_llm_calls=rounds_cap + 1,
            max_tool_calls=tool_calls_cap,
            max_total_timeout_sec=timeout_cap,
        )
        rounds_executed = 0

        def _is_cancelled() -> bool:
            if cancel_event is None:
                return False
            if callable(cancel_event):
                return bool(cancel_event())
            return bool(getattr(cancel_event, "is_set", lambda: False)())

        for round_no in range(1, rounds_cap + 1):
            if _is_cancelled():
                early_stop_reason = "user_cancelled"
                wall_ms = int((time.monotonic() - t0) * 1000)
                yield {
                    "type": "done",
                    "model": last_model,
                    "latency_ms": wall_ms,
                    "rounds_used": rounds_executed,
                    "tool_calls_used": list(dict.fromkeys(tools_used)),
                    "total_tool_calls": total_tool_calls,
                    "hit_round_limit": False,
                    "early_stop_reason": early_stop_reason,
                    "data_version_changed": data_version_changed,
                    "usage": usage_acc,
                    "round_logs": round_logs,
                    "evidence_index": evidence_index,
                    "charts": charts,
                    "graph_paths": graph_paths,
                    "usage_stats": budget.summary(stop_reason=early_stop_reason, total_latency_ms=wall_ms),
                }
                return

            if (time.monotonic() - t0) >= timeout_cap:
                early_stop_reason = "hit_timeout_limit"
                break

            if callable(source_version_checker) and initial_source_rev is not None:
                cur_rev = source_version_checker()
                current_source_rev = cur_rev
                if cur_rev != initial_source_rev and not data_version_changed:
                    data_version_changed = True
                    yield {
                        "type": "warning",
                        "code": "DATA_VERSION_CHANGED",
                        "message": f"调查期间业务数据已更新（版本 {initial_source_rev} → {cur_rev}），结论将标注数据口径变化。",
                    }

            yield {"type": "step_start", "round": round_no, "max_rounds": rounds_cap}
            # 保护 DeepSeek Prefix Prompt Cache：提高运行态压缩阈值至 180000 字符，避免中途改写历史 tool 消息导致前缀缓存失效
            self._compact_older_tool_messages(convo, budget_chars=180000, evidence_by_call_id=evidence_by_call_id)

            payload: Dict[str, Any] = {
                "model": self.config.model,
                "messages": convo,
                "tools": tools,
                "tool_choice": "auto",
                "temperature": temperature,
            }
            if self.config.reasoning_effort in {"low", "high", "max"}:
                payload["reasoning_effort"] = self.config.reasoning_effort

            req = self._build_request(payload)
            t_req = time.monotonic()
            try:
                with urlopen(req, timeout=self.config.timeout_sec) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
            except HTTPError as exc:
                raise AIServiceError(_format_http_error(exc)) from exc
            except (URLError, TimeoutError) as exc:
                reason = getattr(exc, "reason", str(exc))
                raise AIServiceError(f"无法连接 DeepSeek 接口（网络或超时错误）：{reason}") from exc

            rounds_executed = round_no
            req_ms = int((time.monotonic() - t_req) * 1000)
            self._accumulate_usage(usage_acc, data.get("usage"))
            last_model = str(data.get("model") or self.config.model)
            choices = data.get("choices") or []
            if not choices:
                raise AIServiceError("DeepSeek 返回为空，请稍后重试。")
            budget.record_call(
                stage=f"react_round_{round_no}",
                model=last_model,
                raw_usage=data.get("usage"),
                latency_ms=req_ms,
                finish_reason=str(choices[0].get("finish_reason") or ""),
            )
            msg = choices[0].get("message") or {}
            reasoning = str(msg.get("reasoning_content") or "").strip()
            if reasoning:
                yield {"type": "reasoning", "round": round_no, "delta": reasoning}

            tool_calls = msg.get("tool_calls") or []
            if not tool_calls:
                content = str(msg.get("content") or "").strip()
                if not content:
                    raise AIServiceError("DeepSeek 返回正文为空，请稍后重试。")
                wall_ms = int((time.monotonic() - t0) * 1000)
                yield {"type": "content", "delta": content}
                yield {
                    "type": "done",
                    "model": last_model,
                    "latency_ms": wall_ms,
                    "rounds_used": rounds_executed,
                    "tool_calls_used": list(dict.fromkeys(tools_used)),
                    "total_tool_calls": total_tool_calls,
                    "hit_round_limit": False,
                    "early_stop_reason": "",
                    "data_version_changed": data_version_changed,
                    "usage": usage_acc,
                    "round_logs": round_logs,
                    "evidence_index": evidence_index,
                    "charts": charts,
                    "graph_paths": graph_paths,
                    "usage_stats": budget.summary(stop_reason="natural_finish", total_latency_ms=wall_ms),
                }
                return

            assistant_msg: Dict[str, Any] = {
                "role": "assistant",
                "content": msg.get("content") or "",
                "tool_calls": tool_calls,
            }
            if "reasoning_content" in msg and msg["reasoning_content"] is not None:
                assistant_msg["reasoning_content"] = msg["reasoning_content"]
            convo.append(assistant_msg)

            budget_exhausted = False
            for tc in tool_calls:
                fn = tc.get("function") or {}
                fn_name = str(fn.get("name") or "")
                raw_args = fn.get("arguments") or "{}"
                try:
                    loaded_args = json.loads(raw_args) if isinstance(raw_args, str) else raw_args
                    parsed_args = loaded_args if isinstance(loaded_args, dict) else {}
                except Exception:
                    parsed_args = {}

                if total_tool_calls >= tool_calls_cap:
                    early_stop_reason = "hit_tool_call_limit"
                    budget_exhausted = True
                    convo.append(
                        {
                            "role": "tool",
                            "tool_call_id": tc.get("id") or fn_name,
                            "content": json.dumps(
                                {"ok": False, "error": f"已达到单次调查最大工具调用次数上限（{tool_calls_cap} 次），请基于已有证据收敛结论。"},
                                ensure_ascii=False,
                            ),
                        }
                    )
                    continue

                sig = f"{fn_name}:{json.dumps(parsed_args, ensure_ascii=False, sort_keys=True)}"
                seen_signatures[sig] = seen_signatures.get(sig, 0) + 1
                if seen_signatures[sig] >= 2:
                    duplicate_streak += 1
                    convo.append(
                        {
                            "role": "tool",
                            "tool_call_id": tc.get("id") or fn_name,
                            "content": json.dumps(
                                {
                                    "ok": False,
                                    "duplicate_query_blocked": True,
                                    "error": "检测到重复提交完全相同的工具查询，已跳过重复执行；请切换其他核查维度或基于已有证据输出结论。",
                                },
                                ensure_ascii=False,
                            ),
                        }
                    )
                    if duplicate_streak >= 2:
                        early_stop_reason = "duplicate_query_guard"
                        budget_exhausted = True
                    continue
                else:
                    duplicate_streak = 0

                reason_text = str(parsed_args.get("reason") or "").strip()
                yield {
                    "type": "tool_call",
                    "round": round_no,
                    "tool": fn_name,
                    "reason": reason_text,
                    "arguments": parsed_args,
                }

                t_tool = time.monotonic()
                ok = True
                try:
                    result = tool_executor(fn_name, parsed_args)
                    tool_output = json.dumps(result, ensure_ascii=False)
                except Exception as exc:
                    ok = False
                    result = {"ok": False, "error": str(exc)}
                    tool_output = json.dumps(result, ensure_ascii=False)
                tool_ms = int((time.monotonic() - t_tool) * 1000)
                total_tool_calls += 1
                budget.record_tool_execution(tool_ms, len(tool_output))

                if callable(step_summarizer):
                    step_meta = step_summarizer(fn_name, parsed_args, result, ok)
                else:
                    step_meta = {"summary": f"已执行 {fn_name}", "row_count": None}

                step_ok = ok and (not isinstance(result, dict) or result.get("ok") is not False)
                step_summary = str(step_meta.get("summary") or f"已执行 {fn_name}")
                ev_id = f"E{len(evidence_index) + 1}"
                call_id = str(tc.get("id") or f"{fn_name}-{total_tool_calls}")

                ev_entry = self._extract_evidence_entry(
                    ev_id=ev_id,
                    round_no=round_no,
                    tool_name=fn_name,
                    parsed_args=parsed_args,
                    result=result,
                    summary=step_summary,
                    data_revision=current_source_rev,
                )
                evidence_index.append(ev_entry)
                evidence_by_call_id[call_id] = ev_entry

                round_logs.append(
                    {
                        "round": round_no,
                        "purpose": reason_text or step_summary,
                        "tool": fn_name,
                        "sanitized_args": self._sanitize_args(parsed_args),
                        "summary": step_summary,
                        "row_count": step_meta.get("row_count"),
                        "evidence_ids": [ev_id],
                        "data_revision": current_source_rev,
                        "elapsed_ms": tool_ms,
                        "status": "ok" if step_ok else "warn",
                    }
                )

                if fn_name == "render_analysis" and step_ok and isinstance(result, dict) and result.get("echarts_option"):
                    charts.append(
                        {
                            "chart_id": f"chart-{len(charts) + 1}",
                            "title": result.get("title") or "经营分析图表",
                            "subtitle": result.get("subtitle") or "",
                            "chart_type": result.get("chart_type") or "bar",
                            "echarts_option": result.get("echarts_option"),
                            "evidence_refs": result.get("evidence_refs") or [],
                        }
                    )
                    for gp in result.get("graph_paths") or []:
                        if isinstance(gp, dict):
                            graph_paths.append({"path_id": f"gp-{len(graph_paths) + 1}", "source": "render_analysis", **gp})
                elif fn_name == "query_cypher_readonly" and step_ok and isinstance(result, dict):
                    rows = result.get("rows") or []
                    if rows:
                        graph_paths.append(
                            {
                                "path_id": f"gp-{len(graph_paths) + 1}",
                                "source": "query_cypher_readonly",
                                "reason": reason_text or step_summary,
                                "project_ids": ev_entry["project_ids"],
                                "sample_rows": rows[:5],
                            }
                        )

                tools_used.append(fn_name)
                yield {
                    "type": "tool_result",
                    "round": round_no,
                    "tool": fn_name,
                    "ok": step_ok,
                    "summary": step_summary,
                    "row_count": step_meta.get("row_count"),
                    "elapsed_ms": tool_ms,
                    "evidence_id": ev_id,
                }

                convo.append(
                    {
                        "role": "tool",
                        "tool_call_id": call_id,
                        "content": self._compact_tool_payload(tool_output, max_chars=max_tool_chars),
                    }
                )

            if budget_exhausted:
                break

        if not early_stop_reason:
            early_stop_reason = "hit_round_limit"

        stop_reason_cn = {
            "hit_round_limit": "已达到本次自主调查的最大轮次上限",
            "hit_tool_call_limit": f"已达到单次调查最大工具调用次数上限（{tool_calls_cap} 次）",
            "hit_timeout_limit": f"已达到单次调查总超时上限（{int(timeout_cap)} 秒）",
            "duplicate_query_guard": "检测到连续重复查询，已触发早停收敛",
        }.get(early_stop_reason, "已触发收敛条件")

        convo.append(
            {
                "role": "user",
                "content": (
                    f"{stop_reason_cn}。请不再调用任何工具，立即基于目前已经查实的工具证据"
                    "输出完整的经营分析结论，明确区分「已确认事实」「规则推断」「待核实假设」和「尚未补齐的数据缺口」，并说明本次早停原因。"
                ),
            }
        )
        final_payload: Dict[str, Any] = {
            "model": self.config.model,
            "messages": convo,
            "temperature": temperature,
        }
        if self.config.reasoning_effort in {"low", "high", "max"}:
            final_payload["reasoning_effort"] = self.config.reasoning_effort
        req = self._build_request(final_payload)
        t_final = time.monotonic()
        try:
            with urlopen(req, timeout=self.config.timeout_sec) as resp:
                data = json.loads(resp.read().decode("utf-8"))
        except HTTPError as exc:
            raise AIServiceError(_format_http_error(exc)) from exc
        except (URLError, TimeoutError) as exc:
            reason = getattr(exc, "reason", str(exc))
            raise AIServiceError(f"无法连接 DeepSeek 接口（网络或超时错误）：{reason}") from exc

        final_ms = int((time.monotonic() - t_final) * 1000)
        final_model = str(data.get("model") or last_model)
        final_choices = data.get("choices") or [{}]
        budget.record_call(
            stage="react_final",
            model=final_model,
            raw_usage=data.get("usage"),
            latency_ms=final_ms,
            finish_reason=str((final_choices[0] or {}).get("finish_reason") or ""),
        )
        self._accumulate_usage(usage_acc, data.get("usage"))
        msg = (final_choices[0] or {}).get("message") or {}
        reasoning = str(msg.get("reasoning_content") or "").strip()
        if reasoning:
            yield {"type": "reasoning", "round": rounds_executed + 1, "delta": reasoning}
        content = str(msg.get("content") or "").strip()
        if not content:
            raise AIServiceError("DeepSeek 多轮自主调查收敛后返回为空，请稍后重试。")
        wall_ms = int((time.monotonic() - t0) * 1000)
        yield {"type": "content", "delta": content}
        yield {
            "type": "done",
            "model": final_model,
            "latency_ms": wall_ms,
            "rounds_used": rounds_executed,
            "tool_calls_used": list(dict.fromkeys(tools_used)),
            "total_tool_calls": total_tool_calls,
            "hit_round_limit": early_stop_reason == "hit_round_limit",
            "early_stop_reason": early_stop_reason,
            "data_version_changed": data_version_changed,
            "usage": usage_acc,
            "round_logs": round_logs,
            "evidence_index": evidence_index,
            "charts": charts,
            "graph_paths": graph_paths,
            "usage_stats": budget.summary(stop_reason=early_stop_reason, total_latency_ms=wall_ms),
        }

    def chat_stream(
        self,
        system_prompt: str,
        user_prompt: str,
        *,
        temperature: float = 0.2,
        max_tokens: Optional[int] = None,
    ) -> Iterator[Dict[str, Any]]:
        self._ensure_enabled()

        t0 = time.monotonic()
        payload = self._build_payload(
            system_prompt,
            user_prompt,
            temperature=temperature,
            stream=True,
            max_tokens=max_tokens,
        )
        req = self._build_request(payload)
        try:
            resp = urlopen(req, timeout=self.config.timeout_sec)
        except HTTPError as exc:
            raise AIServiceError(_format_http_error(exc)) from exc
        except (URLError, TimeoutError) as exc:
            reason = getattr(exc, "reason", str(exc))
            raise AIServiceError(f"无法连接 DeepSeek 接口（网络或超时错误）：{reason}") from exc

        with resp:
            for raw_line in resp:
                line = raw_line.decode("utf-8", errors="ignore").strip()
                if not line or not line.startswith("data:"):
                    continue
                data_str = line[5:].strip()
                if data_str == "[DONE]":
                    break
                try:
                    chunk = json.loads(data_str)
                except json.JSONDecodeError:
                    continue
                choices = chunk.get("choices") or []
                if not choices:
                    continue
                delta = choices[0].get("delta") or {}
                reasoning_piece = delta.get("reasoning_content")
                content_piece = delta.get("content")
                if reasoning_piece:
                    yield {"type": "reasoning", "delta": str(reasoning_piece)}
                if content_piece:
                    yield {"type": "content", "delta": str(content_piece)}

        yield {
            "type": "done",
            "model": self.config.model,
            "latency_ms": int((time.monotonic() - t0) * 1000),
        }

    def test_connection(self) -> Dict[str, Any]:
        if not self.enabled:
            return {
                "ok": False,
                "provider": self.config.provider,
                "model": self.config.model,
                "message": "未配置真实 DEEPSEEK_API_KEY（已禁止模拟 LLM 降级）。",
            }
        try:
            res = self.chat_with_meta(
                "你是连通性检测助手。",
                "请仅回复“连接正常”四个字。",
                temperature=0.0,
                max_tokens=32,
            )
            return {
                "ok": True,
                "provider": self.config.provider,
                "model": res["model"],
                "latency_ms": res["latency_ms"],
                "message": f"DeepSeek 模型 {res['model']} 连接正常（耗时 {res['latency_ms']} ms）。",
            }
        except Exception as exc:
            return {
                "ok": False,
                "provider": self.config.provider,
                "model": self.config.model,
                "message": str(exc),
            }
