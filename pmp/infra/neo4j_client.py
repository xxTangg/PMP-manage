"""零依赖 Neo4j HTTP Transactional Cypher 客户端。"""

from __future__ import annotations

import base64
import json
import os
import re
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Tuple


_WRITE_CLAUSE_RE = re.compile(
    r"\b(CREATE|MERGE|DELETE|DETACH|SET|REMOVE|DROP|LOAD\s+CSV|CALL\s+dbms)\b",
    re.IGNORECASE,
)


class Neo4jError(RuntimeError):
    """Neo4j 连接或 Cypher 执行异常。"""


@dataclass(frozen=True)
class Neo4jConfig:
    """Neo4j HTTP API 配置。"""

    http_url: str = ""
    user: str = "neo4j"
    password: str = "pmp_neo4j_2026"
    database: str = "neo4j"
    timeout_sec: int = 15

    @property
    def enabled(self) -> bool:
        return bool((self.http_url or "").strip())

    @classmethod
    def from_env(cls) -> "Neo4jConfig":
        return cls(
            http_url=(os.getenv("NEO4J_HTTP_URL") or "").strip(),
            user=(os.getenv("NEO4J_USER") or "neo4j").strip(),
            password=(os.getenv("NEO4J_PASSWORD") or "pmp_neo4j_2026").strip(),
            database=(os.getenv("NEO4J_DATABASE") or "neo4j").strip(),
            timeout_sec=int(os.getenv("NEO4J_TIMEOUT_SEC") or "15"),
        )


class Neo4jClient:
    """基于 Python 标准库的轻量 Neo4j HTTP Cypher 客户端。"""

    def __init__(self, config: Optional[Neo4jConfig] = None) -> None:
        self.config = config or Neo4jConfig.from_env()

    @property
    def enabled(self) -> bool:
        return self.config.enabled

    @property
    def tx_url(self) -> str:
        base = self.config.http_url.rstrip("/")
        return f"{base}/db/{self.config.database}/tx/commit"

    def _auth_header(self) -> str:
        token = f"{self.config.user}:{self.config.password}".encode("utf-8")
        return "Basic " + base64.b64encode(token).decode("ascii")

    def _post(self, statements: List[Dict[str, Any]]) -> List[List[Dict[str, Any]]]:
        if not self.enabled:
            raise Neo4jError("未配置 NEO4J_HTTP_URL，无法连接 Neo4j 图数据库。")
        body = json.dumps({"statements": statements}, ensure_ascii=False).encode("utf-8")
        req = urllib.request.Request(
            self.tx_url,
            data=body,
            headers={
                "Content-Type": "application/json",
                "Accept": "application/json",
                "Authorization": self._auth_header(),
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=self.config.timeout_sec) as resp:
                raw = resp.read().decode("utf-8")
        except urllib.error.HTTPError as exc:
            err_body = exc.read().decode("utf-8", errors="replace")
            raise Neo4jError(f"Neo4j HTTP {exc.code}: {err_body[:300]}") from exc
        except Exception as exc:
            raise Neo4jError(f"连接 Neo4j 失败：{exc}") from exc

        payload = json.loads(raw)
        errors = payload.get("errors") or []
        if errors:
            first = errors[0]
            raise Neo4jError(f"Cypher 执行错误 [{first.get('code', '')}]: {first.get('message', '')}")

        parsed: List[List[Dict[str, Any]]] = []
        for res in payload.get("results") or []:
            cols = res.get("columns") or []
            rows: List[Dict[str, Any]] = []
            for item in res.get("data") or []:
                vals = item.get("row") or []
                rows.append({col: vals[i] if i < len(vals) else None for i, col in enumerate(cols)})
            parsed.append(rows)
        return parsed

    def run_cypher(
        self, statement: str, parameters: Optional[Dict[str, Any]] = None
    ) -> List[Dict[str, Any]]:
        """执行单条 Cypher 语句并返回行字典列表。"""
        results = self._post([{"statement": statement, "parameters": parameters or {}}])
        return results[0] if results else []

    def run_batch(
        self, statements: List[Tuple[str, Dict[str, Any]]]
    ) -> List[List[Dict[str, Any]]]:
        """在同一 HTTP 事务中批量执行多条 Cypher 语句。"""
        if not statements:
            return []
        payload = [{"statement": stmt, "parameters": params or {}} for stmt, params in statements]
        return self._post(payload)

    def run_readonly_cypher(
        self, statement: str, parameters: Optional[Dict[str, Any]] = None
    ) -> List[Dict[str, Any]]:
        """校验为只读 Cypher 后执行查询，禁止写操作与系统过程调用。"""
        if _WRITE_CLAUSE_RE.search(statement or ""):
            raise Neo4jError("安全护栏拒绝执行包含写操作或系统调用的 Cypher 语句。")
        return self.run_cypher(statement, parameters=parameters)

    def ping(self) -> Dict[str, Any]:
        """探测 Neo4j 连通性与版本状态。"""
        if not self.enabled:
            return {
                "enabled": False,
                "connected": False,
                "url": "",
                "database": self.config.database,
                "error": "未配置 NEO4J_HTTP_URL",
            }
        try:
            rows = self.run_readonly_cypher("RETURN 1 AS ok")
            return {
                "enabled": True,
                "connected": bool(rows and rows[0].get("ok") == 1),
                "url": self.config.http_url,
                "database": self.config.database,
            }
        except Exception as exc:
            return {
                "enabled": True,
                "connected": False,
                "url": self.config.http_url,
                "database": self.config.database,
                "error": str(exc),
            }
