"""受控只读 SQLite 查询护栏：供 AI 深度调查 Agent 执行只读 SQL 分析，严防写操作、注入与慢查询拖死服务。"""

from __future__ import annotations

import os
import re
import sqlite3
import time
from typing import Any, Dict, List
from urllib.parse import quote


class SQLGuardError(ValueError):
    """只读 SQL 安全校验或执行超限时抛出的异常。"""


_FORBIDDEN_SQL_RE = re.compile(
    r"\b("
    r"INSERT|UPDATE|DELETE|REPLACE|DROP|ALTER|CREATE|ATTACH|DETACH|"
    r"PRAGMA|VACUUM|REINDEX|BEGIN|COMMIT|ROLLBACK|SAVEPOINT|RELEASE|"
    r"LOAD_EXTENSION|TRIGGER|EXPLAIN"
    r")\b",
    re.IGNORECASE,
)

_LEADING_READ_RE = re.compile(r"^\s*(SELECT|WITH)\b", re.IGNORECASE)


def _strip_comments_and_mask_strings(sql: str) -> str:
    """移除 SQL 注释并将单引号字符串字面量替换为空占位符，避免注释藏毒或字面量误报。"""
    out: List[str] = []
    i = 0
    n = len(sql)
    while i < n:
        ch = sql[i]
        nxt = sql[i + 1] if i + 1 < n else ""
        # 单行注释 -- ...
        if ch == "-" and nxt == "-":
            i += 2
            while i < n and sql[i] != "\n":
                i += 1
            out.append(" ")
            continue
        # 块注释 /* ... */
        if ch == "/" and nxt == "*":
            i += 2
            while i + 1 < n and not (sql[i] == "*" and sql[i + 1] == "/"):
                i += 1
            i = i + 2 if i + 1 < n else n
            out.append(" ")
            continue
        # 单引号字符串 '...'（支持 '' 转义）
        if ch == "'":
            i += 1
            while i < n:
                if sql[i] == "'":
                    if i + 1 < n and sql[i + 1] == "'":
                        i += 2
                        continue
                    i += 1
                    break
                i += 1
            out.append("''")
            continue
        # 双引号标识符 "..."（支持 "" 转义）
        if ch == '"':
            out.append(ch)
            i += 1
            while i < n:
                out.append(sql[i])
                if sql[i] == '"':
                    if i + 1 < n and sql[i + 1] == '"':
                        out.append(sql[i + 1])
                        i += 2
                        continue
                    i += 1
                    break
                i += 1
            continue
        out.append(ch)
        i += 1
    return "".join(out)


def validate_readonly_sql(sql: str) -> str:
    """校验 SQL 语句为单条只读 SELECT / WITH 查询，返回去除首尾空白与末尾分号后的可执行语句。"""
    raw = (sql or "").strip()
    if not raw:
        raise SQLGuardError("SQL 语句不能为空。")
    if len(raw) > 8000:
        raise SQLGuardError("SQL 语句过长（上限 8000 字符），请拆分为更精简的查询。")

    cleaned = _strip_comments_and_mask_strings(raw).strip()
    # 允许末尾有一个分号，禁止多语句分号拼接
    if cleaned.endswith(";"):
        cleaned = cleaned[:-1].strip()
    if ";" in cleaned:
        raise SQLGuardError("安全护栏仅允许执行单条只读 SELECT/WITH 查询，禁止多语句分号拼接。")

    if not _LEADING_READ_RE.match(cleaned):
        raise SQLGuardError("安全护栏仅允许以 SELECT 或 WITH 开头的只读查询语句。")

    match = _FORBIDDEN_SQL_RE.search(cleaned)
    if match:
        raise SQLGuardError(f"安全护栏拒绝包含禁止关键字「{match.group(1).upper()}」的 SQL 语句。")

    # 原句若以分号结尾则剥离末尾分号，便于统一执行
    final_sql = raw
    if final_sql.endswith(";"):
        final_sql = final_sql[:-1].strip()
    return final_sql


def _normalize_cell(val: Any) -> Any:
    if isinstance(val, bytes):
        try:
            return val.decode("utf-8", errors="replace")
        except Exception:
            return repr(val)
    return val


_SCHEMA_BYPASS_RE = re.compile(
    r"\b(main|temp|sqlite_master|sqlite_schema|sqlite_temp_master)\b",
    re.IGNORECASE,
)

_PROJECT_SCOPED_TABLES = (
    "baseline_plans",
    "cost_and_cash_ledger",
    "timesheet_entries",
    "labor_allocations",
    "contracts",
    "process_settlements",
    "invoice_trackings",
    "change_and_risk_records",
    "risk_cases",
    "settlement_and_closeout",
    "project_snapshots",
    "evidence_items",
    "entity_links",
    "extracted_clues",
    "ai_triage_reports",
    "audit_logs",
)


def _install_scoped_temp_views(conn: sqlite3.Connection, allowed_project_ids: List[int]) -> None:
    """在只读连接上创建 TEMP VIEW 遮蔽主表，实现数据库级项目行级访问隔离。"""
    existing_tables = {
        str(r[0])
        for r in conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
        ).fetchall()
    }
    if allowed_project_ids:
        in_clause = ",".join(str(int(pid)) for pid in sorted(set(allowed_project_ids)))
        proj_cond = f"id IN ({in_clause})"
        fk_cond = f"project_id IN ({in_clause})"
    else:
        proj_cond = "1 = 0"
        fk_cond = "1 = 0"

    if "projects" in existing_tables:
        conn.execute(f"CREATE TEMP VIEW projects AS SELECT * FROM main.projects WHERE {proj_cond}")
    for tbl in _PROJECT_SCOPED_TABLES:
        if tbl in existing_tables:
            conn.execute(f"CREATE TEMP VIEW {tbl} AS SELECT * FROM main.{tbl} WHERE {fk_cond}")
    if "case_reviews" in existing_tables and "risk_cases" in existing_tables:
        conn.execute(
            f"CREATE TEMP VIEW case_reviews AS SELECT * FROM main.case_reviews "
            f"WHERE case_id IN (SELECT id FROM main.risk_cases WHERE {fk_cond})"
        )


def execute_readonly_sql(
    db_path: str,
    sql: str,
    *,
    max_rows: int = 100,
    timeout_sec: float = 3.0,
    allowed_project_ids: Any = None,
    restricted_fields: Any = None,
) -> Dict[str, Any]:
    """以严格只读连接 + 超时中断 + 可选行级/字段级隔离执行 SQLite 查询并返回结构化行数据。"""
    clean_sql = validate_readonly_sql(sql)
    is_scoped = allowed_project_ids is not None
    if is_scoped:
        cleaned_check = _strip_comments_and_mask_strings(clean_sql)
        bypass = _SCHEMA_BYPASS_RE.search(cleaned_check)
        if bypass:
            raise SQLGuardError(
                f"受限访问模式下禁止引用系统或模式前缀「{bypass.group(1)}」，请直接查询业务表名。"
            )

    cap = max(1, min(200, int(max_rows or 100)))
    timeout = max(0.5, min(10.0, float(timeout_sec or 3.0)))
    masked_cols = {str(c).strip().lower() for c in (restricted_fields or ()) if str(c).strip()}

    t0 = time.monotonic()
    deadline = t0 + timeout

    if db_path == ":memory:" or db_path.startswith("file::memory:"):
        conn = sqlite3.connect(db_path, timeout=timeout, check_same_thread=False)
    else:
        abs_path = os.path.abspath(db_path)
        if not os.path.exists(abs_path):
            raise SQLGuardError(f"数据库文件不存在：{abs_path}")
        uri = f"file:{quote(abs_path)}?mode=ro"
        conn = sqlite3.connect(uri, uri=True, timeout=timeout, check_same_thread=False)

    def _progress_handler() -> int:
        return 1 if time.monotonic() > deadline else 0

    try:
        conn.row_factory = sqlite3.Row
        if is_scoped:
            _install_scoped_temp_views(conn, [int(x) for x in allowed_project_ids])
        conn.execute("PRAGMA query_only = ON;")
        conn.set_progress_handler(_progress_handler, 1000)

        cur = conn.execute(clean_sql)
        columns = [desc[0] for desc in (cur.description or [])]
        fetched = cur.fetchmany(cap + 1)
        truncated = len(fetched) > cap
        rows_slice = fetched[:cap]
        rows = [
            {
                col: ("[受限字段]" if col.lower() in masked_cols else _normalize_cell(row[idx]))
                for idx, col in enumerate(columns)
            }
            for row in rows_slice
        ]
        elapsed_ms = round((time.monotonic() - t0) * 1000, 1)
        return {
            "ok": True,
            "columns": columns,
            "row_count": len(rows),
            "truncated": truncated,
            "max_rows": cap,
            "scoped_access": is_scoped,
            "elapsed_ms": elapsed_ms,
            "rows": rows,
        }
    except sqlite3.OperationalError as exc:
        msg = str(exc)
        if "interrupted" in msg.lower():
            raise SQLGuardError(f"只读 SQL 执行超过 {timeout:.1f} 秒上限已被中断，请补充过滤条件或缩小扫描范围。") from exc
        raise SQLGuardError(f"SQL 执行失败：{msg}") from exc
    except sqlite3.DatabaseError as exc:
        raise SQLGuardError(f"SQL 执行异常：{exc}") from exc
    finally:
        try:
            conn.set_progress_handler(None, 0)
        except Exception:
            pass
        conn.close()
