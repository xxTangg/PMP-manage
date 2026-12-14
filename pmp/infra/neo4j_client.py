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
    r"\b(CREATE|MERGE|DELETE|DETACH|SET|REMOVE|DROP|LOAD\s+CSV|FOREACH|CALL|ALTER|GRANT|REVOKE|DENY|SHOW|TERMINATE|USING\s+PERIODIC\s+COMMIT)\b",
    re.IGNORECASE,
)

_VARLEN_REL_RE = re.compile(r"\*\s*(\d*)\s*(\.\.)?\s*(\d*)")
_REL_BRACKET_RE = re.compile(r"-\s*\[([^\]]*\*[^\]]*)\]\s*(?:->|-)")
_TAIL_LIMIT_ANY_RE = re.compile(r"\bLIMIT\s+(.+?)\s*$", re.IGNORECASE)
_TAIL_LIMIT_INT_RE = re.compile(r"\bLIMIT\s+(\d+)\s*$", re.IGNORECASE)
_HAS_RETURN_RE = re.compile(r"\bRETURN\b", re.IGNORECASE)


def _scan_cypher(statement: str, *, mask_strings: bool) -> str:
    """扫描 Cypher 语句：剥离 // 与 /* */ 注释；可选将字符串字面量替换为占位符。"""
    out: List[str] = []
    i = 0
    n = len(statement)
    while i < n:
        ch = statement[i]
        nxt = statement[i + 1] if i + 1 < n else ""
        if ch == "/" and nxt == "/":
            i += 2
            while i < n and statement[i] != "\n":
                i += 1
            out.append(" ")
            continue
        if ch == "/" and nxt == "*":
            i += 2
            while i + 1 < n and not (statement[i] == "*" and statement[i + 1] == "/"):
                i += 1
            i = i + 2 if i + 1 < n else n
            out.append(" ")
            continue
        if ch in ("'", '"'):
            quote_ch = ch
            if not mask_strings:
                out.append(ch)
            i += 1
            while i < n:
                if statement[i] == "\\" and i + 1 < n:
                    if not mask_strings:
                        out.append(statement[i])
                        out.append(statement[i + 1])
                    i += 2
                    continue
                if statement[i] == quote_ch:
                    if not mask_strings:
                        out.append(statement[i])
                    i += 1
                    break
                if not mask_strings:
                    out.append(statement[i])
                i += 1
            if mask_strings:
                out.append("''")
            continue
        out.append(ch)
        i += 1
    return "".join(out)


def _strip_cypher_comments_and_strings(statement: str) -> str:
    """去除 Cypher 注释并屏蔽字符串字面量，防止注释隐藏写操作或字符串内容触发误判。"""
    return _scan_cypher(statement, mask_strings=True)


def validate_guarded_readonly_cypher(
    statement: str,
    *,
    max_limit: int = 200,
    max_hops: int = 6,
) -> str:
    """针对 AI 动态生成的 Cypher 执行严格只读校验：禁写/禁过程调用/限跳数/强制 LIMIT。"""
    raw = (statement or "").strip()
    if not raw:
        raise Neo4jError("Cypher 语句不能为空。")
    if len(raw) > 8000:
        raise Neo4jError("Cypher 语句过长（上限 8000 字符），请精简查询。")

    cleaned = _strip_cypher_comments_and_strings(raw).strip()
    if cleaned.endswith(";"):
        cleaned = cleaned[:-1].strip()
    if ";" in cleaned:
        raise Neo4jError("安全护栏仅允许执行单条只读 Cypher 查询，禁止分号拼接多条语句。")

    match = _WRITE_CLAUSE_RE.search(cleaned)
    if match:
        raise Neo4jError(f"安全护栏拒绝包含写操作或系统调用「{match.group(1).upper()}」的 Cypher 语句。")

    if not _HAS_RETURN_RE.search(cleaned):
        raise Neo4jError("只读 Cypher 查询必须包含 RETURN 子句。")

    for bracket in _REL_BRACKET_RE.findall(cleaned):
        for m in _VARLEN_REL_RE.finditer(bracket):
            low_s, dots, high_s = m.group(1), m.group(2), m.group(3)
            if not low_s and not high_s:
                raise Neo4jError(f"安全护栏禁止无上界变长路径「[{bracket}]」，请显式指定上限（不超过 {max_hops} 跳）。")
            if dots and not high_s:
                raise Neo4jError(f"安全护栏禁止开放上界变长路径「[{bracket}]」，请显式指定上限（不超过 {max_hops} 跳）。")
            upper = int(high_s) if high_s else int(low_s)
            if upper > max_hops:
                raise Neo4jError(f"变长路径上限 {upper} 超过安全限制（最多 {max_hops} 跳）。")

    # 去除注释与末尾分号，确保 LIMIT 裁剪不受尾注释影响
    final_stmt = _scan_cypher(raw, mask_strings=False).strip()
    if final_stmt.endswith(";"):
        final_stmt = final_stmt[:-1].strip()

    cap = max(1, min(200, int(max_limit or 200)))
    lim_int_match = _TAIL_LIMIT_INT_RE.search(cleaned)
    if lim_int_match:
        req_lim = int(lim_int_match.group(1))
        if req_lim <= 0:
            raise Neo4jError("LIMIT 必须为正整数。")
        if req_lim > cap:
            final_stmt = _TAIL_LIMIT_INT_RE.sub(f"LIMIT {cap}", final_stmt)
    elif _TAIL_LIMIT_ANY_RE.search(cleaned):
        raise Neo4jError(f"安全护栏要求 LIMIT 必须为不超过 {cap} 的正整数字面量，禁止表达式或参数绕过。")
    else:
        final_stmt = f"{final_stmt}\nLIMIT {cap}"
    return final_stmt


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
    read_only: bool = False
    dedicated_read_credentials: bool = False
    allow_dynamic_cypher_on_community: bool = True

    @property
    def enabled(self) -> bool:
        return bool((self.http_url or "").strip())

    @classmethod
    def from_env(cls) -> "Neo4jConfig":
        allow_dyn = (os.getenv("NEO4J_ALLOW_DYNAMIC_CYPHER_ON_COMMUNITY", "true") or "true").strip().lower() not in (
            "0", "false", "no", "off"
        )
        return cls(
            http_url=(os.getenv("NEO4J_HTTP_URL") or "").strip(),
            user=(os.getenv("NEO4J_USER") or "neo4j").strip(),
            password=(os.getenv("NEO4J_PASSWORD") or "pmp_neo4j_2026").strip(),
            database=(os.getenv("NEO4J_DATABASE") or "neo4j").strip(),
            timeout_sec=int(os.getenv("NEO4J_TIMEOUT_SEC") or "15"),
            read_only=False,
            dedicated_read_credentials=False,
            allow_dynamic_cypher_on_community=allow_dyn,
        )

    @classmethod
    def from_env_readonly(cls) -> "Neo4jConfig":
        """构建独立只读查询配置（优先使用 NEO4J_READ_* 凭据，未配置时标记未启用独立凭据）。"""
        write_cfg = cls.from_env()
        read_url = (os.getenv("NEO4J_READ_HTTP_URL") or "").strip() or write_cfg.http_url
        read_user = (os.getenv("NEO4J_READ_USER") or "").strip()
        read_pwd = (os.getenv("NEO4J_READ_PASSWORD") or "").strip()
        dedicated = bool(read_user and read_pwd and read_user != write_cfg.user)
        return cls(
            http_url=read_url,
            user=read_user or write_cfg.user,
            password=read_pwd or write_cfg.password,
            database=(os.getenv("NEO4J_READ_DATABASE") or write_cfg.database).strip(),
            timeout_sec=int(os.getenv("NEO4J_READ_TIMEOUT_SEC") or str(write_cfg.timeout_sec)),
            read_only=True,
            dedicated_read_credentials=dedicated,
            allow_dynamic_cypher_on_community=write_cfg.allow_dynamic_cypher_on_community,
        )


class Neo4jClient:
    """基于 Python 标准库的轻量 Neo4j HTTP Cypher 客户端（支持读写客户端隔离与版本探测）。"""

    def __init__(self, config: Optional[Neo4jConfig] = None) -> None:
        self.config = config or Neo4jConfig.from_env()
        self._edition_cache: Optional[Dict[str, Any]] = None

    @classmethod
    def from_env_readonly(cls) -> "Neo4jClient":
        return cls(Neo4jConfig.from_env_readonly())

    @property
    def enabled(self) -> bool:
        return self.config.enabled

    @property
    def read_only(self) -> bool:
        return bool(self.config.read_only)

    @property
    def tx_url(self) -> str:
        base = self.config.http_url.rstrip("/")
        return f"{base}/db/{self.config.database}/tx/commit"

    def _auth_header(self) -> str:
        token = f"{self.config.user}:{self.config.password}".encode("utf-8")
        return "Basic " + base64.b64encode(token).decode("ascii")

    def _post(
        self,
        statements: List[Dict[str, Any]],
        *,
        timeout_sec: Optional[int] = None,
    ) -> List[List[Dict[str, Any]]]:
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
        eff_timeout = timeout_sec if timeout_sec is not None else self.config.timeout_sec
        try:
            with urllib.request.urlopen(req, timeout=eff_timeout) as resp:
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
        self,
        statement: str,
        parameters: Optional[Dict[str, Any]] = None,
        *,
        timeout_sec: Optional[int] = None,
    ) -> List[Dict[str, Any]]:
        """执行单条 Cypher 语句并返回行字典列表（只读客户端实例禁止直接调用写入口）。"""
        if self.read_only:
            raise Neo4jError("当前 Neo4j 客户端处于只读隔离模式，禁止调用写入接口 run_cypher。")
        results = self._post(
            [{"statement": statement, "parameters": parameters or {}}],
            timeout_sec=timeout_sec,
        )
        return results[0] if results else []

    def run_batch(
        self, statements: List[Tuple[str, Dict[str, Any]]]
    ) -> List[List[Dict[str, Any]]]:
        """在同一 HTTP 事务中批量执行多条 Cypher 语句（只读客户端实例禁止调用）。"""
        if self.read_only:
            raise Neo4jError("当前 Neo4j 客户端处于只读隔离模式，禁止调用批量写入接口 run_batch。")
        if not statements:
            return []
        payload = [{"statement": stmt, "parameters": params or {}} for stmt, params in statements]
        return self._post(payload)

    def run_readonly_cypher(
        self,
        statement: str,
        parameters: Optional[Dict[str, Any]] = None,
        *,
        timeout_sec: Optional[int] = None,
    ) -> List[Dict[str, Any]]:
        """校验为只读 Cypher 后执行查询，禁止写操作与系统过程调用。"""
        cleaned = _strip_cypher_comments_and_strings(statement or "")
        if _WRITE_CLAUSE_RE.search(cleaned):
            raise Neo4jError("安全护栏拒绝执行包含写操作或系统调用的 Cypher 语句。")
        results = self._post(
            [{"statement": statement, "parameters": parameters or {}}],
            timeout_sec=timeout_sec,
        )
        return results[0] if results else []

    def run_guarded_readonly_cypher(
        self,
        statement: str,
        parameters: Optional[Dict[str, Any]] = None,
        *,
        max_limit: int = 200,
        max_hops: int = 6,
        timeout_sec: int = 10,
    ) -> List[Dict[str, Any]]:
        """供 AI 动态 Cypher 调用的严格只读入口（校验禁写/禁过程/限跳数/强制 LIMIT/超时）。"""
        cap = max(1, min(200, int(max_limit or 200)))
        safe_stmt = validate_guarded_readonly_cypher(
            statement, max_limit=cap, max_hops=max_hops
        )
        rows = self.run_readonly_cypher(safe_stmt, parameters=parameters, timeout_sec=timeout_sec)
        return rows[:cap]

    def probe_edition(self) -> Dict[str, Any]:
        """探测 Neo4j 版本与发行版（Community 不支持数据库级只读 RBAC 角色）。"""
        if self._edition_cache is not None:
            return dict(self._edition_cache)
        if not self.enabled:
            return {"edition": "unknown", "version": "", "supports_db_rbac": False}
        info = {"edition": "unknown", "version": "", "supports_db_rbac": False}
        try:
            req = urllib.request.Request(
                self.config.http_url.rstrip("/") + "/",
                headers={"Accept": "application/json", "Authorization": self._auth_header()},
                method="GET",
            )
            with urllib.request.urlopen(req, timeout=min(5, self.config.timeout_sec)) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                info["version"] = str(data.get("neo4j_version") or "")
                ed = str(data.get("neo4j_edition") or "").strip().lower()
                if ed:
                    info["edition"] = ed
                    info["supports_db_rbac"] = ed == "enterprise"
        except Exception:
            pass
        if info["edition"] == "unknown" and not self.read_only:
            try:
                rows = self._post(
                    [{"statement": "CALL dbms.components() YIELD versions, edition RETURN versions[0] AS version, edition", "parameters": {}}],
                    timeout_sec=5,
                )
                if rows and rows[0]:
                    ed = str(rows[0][0].get("edition") or "").strip().lower()
                    info["version"] = str(rows[0][0].get("version") or info["version"])
                    if ed:
                        info["edition"] = ed
                        info["supports_db_rbac"] = ed == "enterprise"
            except Exception:
                pass
        self._edition_cache = dict(info)
        return info

    def ping(self) -> Dict[str, Any]:
        """探测 Neo4j 连通性与版本/权限隔离能力。"""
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
            connected = bool(rows and rows[0].get("ok") == 1)
            ed = self.probe_edition() if connected else {"edition": "unknown", "version": "", "supports_db_rbac": False}
            return {
                "enabled": True,
                "connected": connected,
                "url": self.config.http_url,
                "database": self.config.database,
                "neo4j_version": ed.get("version") or "",
                "neo4j_edition": ed.get("edition") or "unknown",
                "supports_db_rbac": bool(ed.get("supports_db_rbac", False)),
            }
        except Exception as exc:
            return {
                "enabled": True,
                "connected": False,
                "url": self.config.http_url,
                "database": self.config.database,
                "error": str(exc),
            }
