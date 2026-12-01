"""统一 OpenAI-Compatible 模型协议客户端（原生支持 DeepSeek V4 / Flash / Pro 及内网私有模型）。"""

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


@dataclass
class AIConfig:
    base_url: str
    api_key: str
    model: str
    provider: str = "deepseek"
    reasoning_effort: str = ""
    timeout_sec: int = 60

    @classmethod
    def from_env(cls) -> "AIConfig":
        deepseek_key = os.environ.get("DEEPSEEK_API_KEY", "").strip()
        generic_key = os.environ.get("AI_API_KEY", "").strip()
        api_key = deepseek_key or generic_key

        base_url = (
            os.environ.get("AI_BASE_URL", "").strip()
            or os.environ.get("DEEPSEEK_BASE_URL", "").strip()
        ).rstrip("/")
        if not base_url and api_key:
            base_url = DEFAULT_DEEPSEEK_BASE_URL

        model = (
            os.environ.get("AI_MODEL", "").strip()
            or os.environ.get("DEEPSEEK_MODEL", "").strip()
            or DEFAULT_DEEPSEEK_MODEL
        )
        provider = "deepseek" if "deepseek.com" in base_url else "openai_compatible"
        reasoning_effort = os.environ.get("AI_REASONING_EFFORT", "").strip().lower()
        timeout_sec = int(os.environ.get("AI_TIMEOUT_SEC", "60"))
        return cls(
            base_url=base_url,
            api_key=api_key,
            model=model,
            provider=provider,
            reasoning_effort=reasoning_effort,
            timeout_sec=timeout_sec,
        )

    @property
    def enabled(self) -> bool:
        return bool(self.base_url and self.api_key)


def _format_http_error(exc: HTTPError) -> str:
    raw = ""
    try:
        raw = exc.read().decode("utf-8", errors="ignore")
        parsed = json.loads(raw)
        detail = (parsed.get("error") or {}).get("message") or parsed.get("message") or raw
    except Exception:
        detail = raw or str(exc)

    if exc.code == 401:
        return f"API Key 鉴权失败（401），请检查 DEEPSEEK_API_KEY 是否填写正确：{detail}"
    if exc.code == 402:
        return f"模型账户余额不足（402），请先在 DeepSeek 开放平台充值：{detail}"
    if exc.code == 429:
        return f"请求触发限流（429），请稍后重试：{detail}"
    return f"模型接口返回异常（HTTP {exc.code}）：{detail}"


class OpenAICompatibleClient:
    """零额外 SDK 依赖的 OpenAI/DeepSeek Chat Completions 适配器（支持普通调用、JSON 输出与 SSE 流式）。"""

    def __init__(self, config: Optional[AIConfig] = None) -> None:
        self.config = config or AIConfig.from_env()

    @property
    def enabled(self) -> bool:
        return self.config.enabled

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
        if self.config.reasoning_effort in {"none", "low", "high", "max"}:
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
        if not self.enabled:
            raise RuntimeError("尚未配置大模型密钥，请先在项目根目录 .env 中设置 DEEPSEEK_API_KEY。")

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
            raise RuntimeError(_format_http_error(exc)) from exc
        except URLError as exc:
            raise RuntimeError(f"无法连接模型接口（网络或超时错误）：{exc.reason}") from exc

        choices: List[Dict[str, Any]] = data.get("choices") or []
        if not choices:
            raise RuntimeError("模型返回为空，请稍后重试。")
        msg = choices[0].get("message") or {}
        return {
            "content": str(msg.get("content") or "").strip(),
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
        if not self.enabled:
            raise RuntimeError("尚未配置大模型密钥，请先在项目根目录 .env 中设置 DEEPSEEK_API_KEY。")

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
            if self.config.reasoning_effort in {"none", "low", "high", "max"}:
                payload["reasoning_effort"] = self.config.reasoning_effort

            req = self._build_request(payload)
            try:
                with urlopen(req, timeout=self.config.timeout_sec) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
            except HTTPError as exc:
                raise RuntimeError(_format_http_error(exc)) from exc
            except URLError as exc:
                raise RuntimeError(f"无法连接模型接口（网络或超时错误）：{exc.reason}") from exc

            last_model = str(data.get("model") or self.config.model)
            choices = data.get("choices") or []
            if not choices:
                raise RuntimeError("模型返回为空，请稍后重试。")
            msg = choices[0].get("message") or {}
            reasoning = str(msg.get("reasoning_content") or "").strip()
            if reasoning:
                reasoning_parts.append(reasoning)

            tool_calls = msg.get("tool_calls") or []
            if not tool_calls:
                return {
                    "content": str(msg.get("content") or "").strip(),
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
        with urlopen(req, timeout=self.config.timeout_sec) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        msg = (data.get("choices") or [{}])[0].get("message") or {}
        return {
            "content": str(msg.get("content") or "").strip(),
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
        if not self.enabled:
            raise RuntimeError("尚未配置大模型密钥，请先在项目根目录 .env 中设置 DEEPSEEK_API_KEY。")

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
            raise RuntimeError(_format_http_error(exc)) from exc
        except URLError as exc:
            raise RuntimeError(f"无法连接模型接口（网络或超时错误）：{exc.reason}") from exc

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
                "message": "尚未配置 DEEPSEEK_API_KEY（当前处于确定性规则降级模式）。",
            }
        try:
            res = self.chat_with_meta(
                "你是连通性检测助手。",
                "请仅回复“连接正常”四个字。",
                temperature=0.0,
                max_tokens=16,
            )
            return {
                "ok": True,
                "provider": self.config.provider,
                "model": res["model"],
                "latency_ms": res["latency_ms"],
                "message": f"模型 {res['model']} 连接正常（耗时 {res['latency_ms']} ms）。",
            }
        except Exception as exc:
            return {
                "ok": False,
                "provider": self.config.provider,
                "model": self.config.model,
                "message": str(exc),
            }
