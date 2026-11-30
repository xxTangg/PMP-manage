"""统一 OpenAI-Compatible 模型协议客户端（支持内网私有模型与云端模型无缝切换）。"""

from __future__ import annotations

import json
import os
from dataclasses import dataclass
from typing import Any, Dict, List, Optional
from urllib.error import URLError
from urllib.request import Request, urlopen


@dataclass
class AIConfig:
    base_url: str
    api_key: str
    model: str
    timeout_sec: int = 30

    @classmethod
    def from_env(cls) -> "AIConfig":
        return cls(
            base_url=os.environ.get("AI_BASE_URL", "").rstrip("/"),
            api_key=os.environ.get("AI_API_KEY", "").strip(),
            model=os.environ.get("AI_MODEL", "gpt-4o-mini").strip(),
            timeout_sec=int(os.environ.get("AI_TIMEOUT_SEC", "30")),
        )

    @property
    def enabled(self) -> bool:
        return bool(self.base_url and self.api_key)


class OpenAICompatibleClient:
    """零额外 SDK 依赖的 OpenAI 兼容 Chat Completions 适配器。"""

    def __init__(self, config: Optional[AIConfig] = None) -> None:
        self.config = config or AIConfig.from_env()

    @property
    def enabled(self) -> bool:
        return self.config.enabled

    def chat(self, system_prompt: str, user_prompt: str, temperature: float = 0.2) -> str:
        if not self.enabled:
            raise RuntimeError("AI 模型尚未配置（请设置 AI_BASE_URL 与 AI_API_KEY 环境变量）。")

        endpoint = f"{self.config.base_url}/chat/completions"
        payload: Dict[str, Any] = {
            "model": self.config.model,
            "temperature": temperature,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
        req = Request(
            endpoint,
            data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
            method="POST",
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {self.config.api_key}",
            },
        )
        try:
            with urlopen(req, timeout=self.config.timeout_sec) as resp:
                data = json.loads(resp.read().decode("utf-8"))
        except URLError as exc:
            raise RuntimeError(f"调用模型接口失败：{exc}") from exc

        choices: List[Dict[str, Any]] = data.get("choices") or []
        if not choices:
            raise RuntimeError("模型返回为空。")
        return str((choices[0].get("message") or {}).get("content") or "").strip()
