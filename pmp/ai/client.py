"""DeepSeek 官方 API 客户端（仅允许接入真实 DeepSeek API，严禁模拟或规则降级）。"""

from __future__ import annotations

import json
import os
import time
from dataclasses import dataclass
from typing import Any, Dict, Iterator, List, Optional
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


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
            "latency_ms": int((time.monotonic() - t0) * 1000),
        }

    def chat(self, system_prompt: str, user_prompt: str, temperature: float = 0.2) -> str:
        return self.chat_with_meta(system_prompt, user_prompt, temperature=temperature)["content"]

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
                    parsed_args = json.loads(raw_args) if isinstance(raw_args, str) else dict(raw_args)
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
                        "content": tool_output[:24000],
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

        msg = (data.get("choices") or [{}])[0].get("message") or {}
        content = str(msg.get("content") or "").strip()
        if not content:
            raise AIServiceError("DeepSeek 多轮工具调用后返回为空，请稍后重试。")
        return {
            "content": content,
            "reasoning_content": "\n\n".join(reasoning_parts),
            "tool_calls_used": tools_used,
            "model": str(data.get("model") or last_model),
            "latency_ms": int((time.monotonic() - t0) * 1000),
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
