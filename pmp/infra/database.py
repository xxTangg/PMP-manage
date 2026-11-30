"""SQLite 数据库连接、Schema 初始化与 UnitOfWork 统一事务管理。"""

from __future__ import annotations

import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime
from typing import Iterator


DEFAULT_DB_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
    "pmp_mvp.db",
)


def now_iso() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


SCHEMA_SQL = """
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_code TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL,
    source TEXT NOT NULL,
    decision_type TEXT NOT NULL,
    scale_level TEXT NOT NULL,
    business_type TEXT NOT NULL,
    contract_amount REAL NOT NULL DEFAULT 0,
    target_margin_rate REAL NOT NULL DEFAULT 20.0,
    project_manager TEXT NOT NULL,
    branch TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT '商机筹备',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS baseline_plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL,
    version INTEGER NOT NULL,
    is_current INTEGER NOT NULL DEFAULT 1,
    labor_budget REAL NOT NULL DEFAULT 0,
    subcontract_budget REAL NOT NULL DEFAULT 0,
    procurement_budget REAL NOT NULL DEFAULT 0,
    travel_special_budget REAL NOT NULL DEFAULT 0,
    indirect_tax_budget REAL NOT NULL DEFAULT 0,
    total_target_cost REAL NOT NULL DEFAULT 0,
    planned_duration_days INTEGER NOT NULL DEFAULT 90,
    actual_elapsed_days INTEGER NOT NULL DEFAULT 0,
    etc_cost REAL NOT NULL DEFAULT 0,
    milestones_json TEXT NOT NULL DEFAULT '[]',
    payment_plan_json TEXT NOT NULL DEFAULT '[]',
    change_reason TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS timesheet_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL,
    employee_name TEXT NOT NULL,
    work_date TEXT NOT NULL,
    hours REAL NOT NULL,
    work_content TEXT NOT NULL,
    review_status TEXT NOT NULL DEFAULT '草稿',
    daily_rate REAL NOT NULL DEFAULT 1200.0,
    allocated_cost REAL NOT NULL DEFAULT 0,
    reviewer TEXT NOT NULL DEFAULT '',
    reviewed_at TEXT NOT NULL DEFAULT '',
    settled_to_ledger INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS cost_and_cash_ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL,
    entry_type TEXT NOT NULL,
    category TEXT NOT NULL,
    amount REAL NOT NULL,
    occurred_date TEXT NOT NULL,
    planned_due_date TEXT NOT NULL DEFAULT '',
    payment_milestone TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    operator TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS change_and_risk_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL,
    record_type TEXT NOT NULL,
    change_level TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    impact_budget_delta REAL NOT NULL DEFAULT 0,
    impact_days_delta INTEGER NOT NULL DEFAULT 0,
    alert_level TEXT NOT NULL DEFAULT '蓝',
    approval_status TEXT NOT NULL DEFAULT '待审批',
    rectification_plan TEXT NOT NULL DEFAULT '',
    owner TEXT NOT NULL DEFAULT '',
    due_date TEXT NOT NULL DEFAULT '',
    progress_pct INTEGER NOT NULL DEFAULT 0,
    operator TEXT NOT NULL DEFAULT '',
    approver TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS settlement_and_closeout (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL UNIQUE,
    pre_acceptance_status TEXT NOT NULL DEFAULT '未开始',
    pre_acceptance_date TEXT NOT NULL DEFAULT '',
    final_acceptance_status TEXT NOT NULL DEFAULT '未开始',
    final_acceptance_date TEXT NOT NULL DEFAULT '',
    settlement_status TEXT NOT NULL DEFAULT '未开始',
    final_revenue REAL NOT NULL DEFAULT 0,
    final_cost REAL NOT NULL DEFAULT 0,
    final_profit REAL NOT NULL DEFAULT 0,
    final_margin_rate REAL NOT NULL DEFAULT 0,
    receivable_cleared INTEGER NOT NULL DEFAULT 0,
    archive_checklist_json TEXT NOT NULL DEFAULT '[]',
    archive_completed INTEGER NOT NULL DEFAULT 0,
    retrospective_notes TEXT NOT NULL DEFAULT '',
    abnormal_close_approved INTEGER NOT NULL DEFAULT 0,
    abnormal_close_reason TEXT NOT NULL DEFAULT '',
    closed_at TEXT NOT NULL DEFAULT '',
    updated_by TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER,
    entity_type TEXT NOT NULL,
    entity_id INTEGER,
    action TEXT NOT NULL,
    operator TEXT NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    before_json TEXT NOT NULL DEFAULT '{}',
    after_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_baseline_project ON baseline_plans(project_id, version);
CREATE INDEX IF NOT EXISTS idx_timesheet_project ON timesheet_entries(project_id, work_date);
CREATE INDEX IF NOT EXISTS idx_ledger_project ON cost_and_cash_ledger(project_id, entry_type);
CREATE INDEX IF NOT EXISTS idx_change_project ON change_and_risk_records(project_id, record_type);
CREATE INDEX IF NOT EXISTS idx_audit_project ON audit_logs(project_id, created_at);
"""


class Database:
    """SQLite 连接工厂与 UnitOfWork 事务上下文。"""

    def __init__(self, db_path: str = DEFAULT_DB_PATH) -> None:
        self.db_path = db_path
        parent = os.path.dirname(os.path.abspath(db_path))
        if parent and not os.path.exists(parent):
            os.makedirs(parent, exist_ok=True)
        self.init_schema()

    def connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        return conn

    @contextmanager
    def read_session(self) -> Iterator[sqlite3.Connection]:
        """单连接只读会话，配合批量查询彻底消除 N+1 连接开销。"""
        conn = self.connect()
        try:
            yield conn
        finally:
            conn.close()

    @contextmanager
    def transaction(self) -> Iterator[sqlite3.Connection]:
        """UnitOfWork 单一原子事务上下文：跨多表写入要么全部提交、要么全部回滚。"""
        conn = self.connect()
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def _ensure_column(self, conn: sqlite3.Connection, table: str, column: str, col_def: str) -> None:
        cols = {row["name"] for row in conn.execute(f"PRAGMA table_info({table})").fetchall()}
        if column not in cols:
            conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {col_def}")

    def init_schema(self) -> None:
        with self.transaction() as conn:
            conn.executescript(SCHEMA_SQL)
            self._ensure_column(conn, "baseline_plans", "etc_cost", "REAL NOT NULL DEFAULT 0")
            self._ensure_column(conn, "change_and_risk_records", "owner", "TEXT NOT NULL DEFAULT ''")
            self._ensure_column(conn, "change_and_risk_records", "due_date", "TEXT NOT NULL DEFAULT ''")
            self._ensure_column(conn, "change_and_risk_records", "progress_pct", "INTEGER NOT NULL DEFAULT 0")
