"""SQLite 连接与本地项目经营数据结构。"""

from __future__ import annotations

import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime
from typing import Iterator


DEFAULT_DB_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
    "data", "pmp_lifecycle.db",
)


def now_iso() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


SCHEMA_SQL = """
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_code TEXT NOT NULL DEFAULT '',
    opportunity_code TEXT NOT NULL DEFAULT '',
    contract_no TEXT NOT NULL DEFAULT '',
    initiation_basis TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL,
    customer_name TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL,
    decision_type TEXT NOT NULL,
    scale_level TEXT NOT NULL,
    business_type TEXT NOT NULL,
    contract_amount REAL NOT NULL DEFAULT 0,
    contract_amount_excl_tax REAL NOT NULL DEFAULT 0,
    bid_budget REAL NOT NULL DEFAULT 0,
    contract_signed_date TEXT NOT NULL DEFAULT '',
    formal_initiation_date TEXT NOT NULL DEFAULT '',
    target_margin_rate REAL NOT NULL DEFAULT 20.0,
    project_manager TEXT NOT NULL,
    sales_owner TEXT NOT NULL DEFAULT '',
    tech_owner TEXT NOT NULL DEFAULT '',
    branch TEXT NOT NULL,
    start_date TEXT NOT NULL DEFAULT '',
    end_date TEXT NOT NULL DEFAULT '',
    is_confidential INTEGER NOT NULL DEFAULT 0,
    confidential_approved INTEGER NOT NULL DEFAULT 0,
    low_margin_approved INTEGER NOT NULL DEFAULT 0,
    satisfaction_score REAL,
    custom_fields_json TEXT NOT NULL DEFAULT '{}',
    program_group TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT '商机筹备',
    data_as_of TEXT NOT NULL DEFAULT '',
    last_import_batch_id INTEGER,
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
    planned_duration_days INTEGER NOT NULL DEFAULT 0,
    actual_elapsed_days INTEGER NOT NULL DEFAULT 0,
    etc_cost REAL,
    cost_items_json TEXT NOT NULL DEFAULT '{}',
    milestones_json TEXT NOT NULL DEFAULT '[]',
    payment_plan_json TEXT NOT NULL DEFAULT '[]',
    change_reason TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    source_meta_json TEXT NOT NULL DEFAULT '{}',
    cost_plan_periods_json TEXT NOT NULL DEFAULT '{}',
    approval_status TEXT NOT NULL DEFAULT '已批准',
    linked_change_id INTEGER,
    unapproved_drift_json TEXT NOT NULL DEFAULT '{}',
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS timesheet_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL,
    employee_name TEXT NOT NULL,
    staff_type TEXT NOT NULL DEFAULT '自有人员',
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
    date_is_actual INTEGER NOT NULL DEFAULT 1,
    milestone_id TEXT NOT NULL DEFAULT '',
    contract_id INTEGER,
    accounting_status TEXT NOT NULL DEFAULT '',
    void_reason TEXT NOT NULL DEFAULT '',
    is_voided INTEGER NOT NULL DEFAULT 0,
    source_ref TEXT NOT NULL DEFAULT '',
    amount_scope TEXT NOT NULL DEFAULT 'transaction',
    import_batch_id INTEGER,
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
    data_source_trust TEXT NOT NULL DEFAULT '填报数据',
    batch_as_of TEXT NOT NULL DEFAULT '',
    service_period TEXT NOT NULL DEFAULT '',
    reconciliation_status TEXT NOT NULL DEFAULT '',
    counterparty TEXT NOT NULL DEFAULT '',
    voucher_no TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS labor_allocations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    allocation_month TEXT NOT NULL,
    source_attachment INTEGER NOT NULL CHECK (source_attachment IN (9, 12)),
    submission_date TEXT NOT NULL DEFAULT '',
    employee_name TEXT NOT NULL DEFAULT '',
    role_name TEXT NOT NULL DEFAULT '',
    staff_type TEXT NOT NULL DEFAULT '自有人员',
    hours REAL NOT NULL DEFAULT 0,
    person_days REAL NOT NULL DEFAULT 0,
    monthly_labor_cost REAL NOT NULL DEFAULT 0,
    allocation_ratio_pct REAL NOT NULL DEFAULT 0,
    allocated_amount REAL NOT NULL DEFAULT 0,
    dual_signed INTEGER NOT NULL DEFAULT 0,
    import_batch_id INTEGER NOT NULL REFERENCES import_batches(id),
    data_source_trust TEXT NOT NULL DEFAULT '填报数据',
    source_ref TEXT NOT NULL DEFAULT '',
    is_voided INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS process_settlements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    stage_name TEXT NOT NULL,
    settlement_period TEXT NOT NULL DEFAULT '',
    submitted_amount REAL NOT NULL DEFAULT 0,
    approved_amount REAL NOT NULL DEFAULT 0,
    deducted_amount REAL NOT NULL DEFAULT 0,
    settlement_date TEXT NOT NULL DEFAULT '',
    remark TEXT NOT NULL DEFAULT '',
    import_batch_id INTEGER REFERENCES import_batches(id),
    data_source_trust TEXT NOT NULL DEFAULT '填报数据',
    source_ref TEXT NOT NULL DEFAULT '',
    is_voided INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS change_and_risk_records (
    finding_key TEXT NOT NULL DEFAULT '',
    oa_ref TEXT NOT NULL DEFAULT '',
    co_departments_json TEXT NOT NULL DEFAULT '[]',
    void_reason TEXT NOT NULL DEFAULT '',
    is_voided INTEGER NOT NULL DEFAULT 0,
    occurred_date TEXT NOT NULL DEFAULT '',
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
    measure_status TEXT NOT NULL DEFAULT '推进中',
    control_result TEXT NOT NULL DEFAULT '',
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
    settlement_completed_date TEXT NOT NULL DEFAULT '',
    archive_completed_date TEXT NOT NULL DEFAULT '',
    final_revenue REAL NOT NULL DEFAULT 0,
    final_cost REAL NOT NULL DEFAULT 0,
    final_profit REAL NOT NULL DEFAULT 0,
    final_margin_rate REAL NOT NULL DEFAULT 0,
    receivable_cleared INTEGER NOT NULL DEFAULT 0,
    archive_checklist_json TEXT NOT NULL DEFAULT '[]',
    archive_completed INTEGER NOT NULL DEFAULT 0,
    profit_variance_reasons_json TEXT NOT NULL DEFAULT '[]',
    retrospective_notes TEXT NOT NULL DEFAULT '',
    typical_project INTEGER NOT NULL DEFAULT 0,
    abnormal_close_approved INTEGER NOT NULL DEFAULT 0,
    abnormal_close_reason TEXT NOT NULL DEFAULT '',
    abnormal_close_approver TEXT NOT NULL DEFAULT '',
    abnormal_close_approved_at TEXT NOT NULL DEFAULT '',
    abnormal_close_followup TEXT NOT NULL DEFAULT '',
    abnormal_close_uncollected REAL NOT NULL DEFAULT 0,
    abnormal_close_risk_snapshot_json TEXT NOT NULL DEFAULT '{}',
    finance_confirmed_cleared INTEGER NOT NULL DEFAULT 0,
    finance_confirmed_by TEXT NOT NULL DEFAULT '',
    finance_confirmed_at TEXT NOT NULL DEFAULT '',
    reconciliation_diff_amount REAL NOT NULL DEFAULT 0,
    reconciliation_diff_reason TEXT NOT NULL DEFAULT '',
    reconciliation_diff_evidence TEXT NOT NULL DEFAULT '',
    closed_at TEXT NOT NULL DEFAULT '',
    updated_by TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS field_definitions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    field_key TEXT NOT NULL UNIQUE,
    label TEXT NOT NULL,
    field_type TEXT NOT NULL DEFAULT 'text',
    options_json TEXT NOT NULL DEFAULT '[]',
    applicable_business_types_json TEXT NOT NULL DEFAULT '[]',
    applicable_scale_levels_json TEXT NOT NULL DEFAULT '[]',
    required_stage TEXT NOT NULL DEFAULT '选填',
    show_in_list INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 100,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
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

CREATE TABLE IF NOT EXISTS import_batches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    filename TEXT NOT NULL,
    stored_path TEXT NOT NULL DEFAULT '',
    file_hash TEXT NOT NULL DEFAULT '',
    data_as_of TEXT NOT NULL,
    amount_unit TEXT NOT NULL DEFAULT '元',
    amount_scope TEXT NOT NULL DEFAULT 'cumulative',
    data_source_trust TEXT NOT NULL DEFAULT '填报数据',
    sheet_names_json TEXT NOT NULL DEFAULT '[]',
    mapping_used_json TEXT NOT NULL DEFAULT '{}',
    project_ids_json TEXT NOT NULL DEFAULT '[]',
    summary_json TEXT NOT NULL DEFAULT '{}',
    operator TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mapping_profiles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    profile_key TEXT NOT NULL UNIQUE,
    project_id INTEGER,
    sheet_mappings_json TEXT NOT NULL DEFAULT '{}',
    amount_unit TEXT NOT NULL DEFAULT '元',
    amount_scope TEXT NOT NULL DEFAULT 'cumulative',
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS project_snapshots (
    baseline_json TEXT NOT NULL DEFAULT '{}',
    project_status TEXT NOT NULL DEFAULT '',
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL,
    import_batch_id INTEGER,
    snapshot_date TEXT NOT NULL,
    rule_version TEXT NOT NULL,
    amount_scope TEXT NOT NULL DEFAULT 'cumulative',
    original_baseline_version INTEGER NOT NULL DEFAULT 1,
    current_baseline_version INTEGER NOT NULL DEFAULT 1,
    metrics_json TEXT NOT NULL DEFAULT '{}',
    findings_json TEXT NOT NULL DEFAULT '[]',
    data_gaps_json TEXT NOT NULL DEFAULT '[]',
    source_summary_json TEXT NOT NULL DEFAULT '{}',
    note TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_labor_alloc_project ON labor_allocations(project_id, allocation_month, source_attachment);
CREATE INDEX IF NOT EXISTS idx_proc_settle_project ON process_settlements(project_id, settlement_date);
CREATE INDEX IF NOT EXISTS idx_baseline_project ON baseline_plans(project_id, version);
CREATE INDEX IF NOT EXISTS idx_timesheet_project ON timesheet_entries(project_id, work_date);
CREATE INDEX IF NOT EXISTS idx_ledger_project ON cost_and_cash_ledger(project_id, entry_type);
CREATE INDEX IF NOT EXISTS idx_change_project ON change_and_risk_records(project_id, record_type);
CREATE TABLE IF NOT EXISTS contracts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL,
    contract_no TEXT NOT NULL DEFAULT '',
    contract_type TEXT NOT NULL DEFAULT '主合同',
    title TEXT NOT NULL DEFAULT '',
    counterparty TEXT NOT NULL DEFAULT '',
    amount REAL NOT NULL DEFAULT 0,
    amount_excl_tax REAL NOT NULL DEFAULT 0,
    signed_date TEXT NOT NULL DEFAULT '',
    effective_date TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT '已生效',
    payment_terms_summary TEXT NOT NULL DEFAULT '',
    oa_ref TEXT NOT NULL DEFAULT '',
    source_ref TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS evidence_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL,
    stage_key TEXT NOT NULL,
    evidence_type TEXT NOT NULL,
    check_key TEXT NOT NULL,
    attachment_token TEXT NOT NULL DEFAULT '',
    attachment_name TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL DEFAULT '',
    verification_status TEXT NOT NULL DEFAULT '缺少证据待核实',
    evidence_date TEXT NOT NULL DEFAULT '',
    related_milestone TEXT NOT NULL DEFAULT '',
    related_contract_no TEXT NOT NULL DEFAULT '',
    oa_ref TEXT NOT NULL DEFAULT '',
    file_ref TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    verified_by TEXT NOT NULL DEFAULT '',
    verified_at TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS entity_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL,
    src_type TEXT NOT NULL,
    src_id TEXT NOT NULL,
    rel_type TEXT NOT NULL,
    dst_type TEXT NOT NULL,
    dst_id TEXT NOT NULL,
    link_kind TEXT NOT NULL DEFAULT 'hard_dependency',
    ref_clause TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS extracted_clues (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL,
    source_doc_type TEXT NOT NULL DEFAULT '会议纪要',
    source_doc_name TEXT NOT NULL DEFAULT '',
    clue_type TEXT NOT NULL DEFAULT '管理承诺',
    title TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL DEFAULT '',
    excerpt TEXT NOT NULL DEFAULT '',
    suggested_stage_key TEXT NOT NULL DEFAULT '',
    suggested_owner TEXT NOT NULL DEFAULT '',
    suggested_due_date TEXT NOT NULL DEFAULT '',
    review_status TEXT NOT NULL DEFAULT '待核实',
    reviewed_by TEXT NOT NULL DEFAULT '',
    reviewed_at TEXT NOT NULL DEFAULT '',
    review_note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS invoice_trackings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL,
    invoice_no TEXT NOT NULL DEFAULT '',
    payment_milestone TEXT NOT NULL DEFAULT '',
    invoice_date TEXT NOT NULL DEFAULT '',
    amount REAL NOT NULL DEFAULT 0,
    customer_recipient TEXT NOT NULL DEFAULT '',
    customer_flow_status TEXT NOT NULL DEFAULT '待确认',
    status_updated_at TEXT NOT NULL DEFAULT '',
    follow_up_owner TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    source_ref TEXT NOT NULL DEFAULT '',
    import_batch_id INTEGER,
    is_voided INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS ai_triage_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL,
    as_of_date TEXT NOT NULL,
    fact_packet_hash TEXT NOT NULL,
    model TEXT NOT NULL DEFAULT '',
    ai_attention_level TEXT NOT NULL DEFAULT '重点观察',
    hard_alert_level TEXT NOT NULL DEFAULT '未评估',
    noise_reduction_note TEXT NOT NULL DEFAULT '',
    root_cause_hypotheses_json TEXT NOT NULL DEFAULT '[]',
    unadjusted_outlook_json TEXT NOT NULL DEFAULT '[]',
    tailored_actions_json TEXT NOT NULL DEFAULT '{}',
    raw_summary TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS compiled_ontology_rules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rule_id TEXT NOT NULL,
    rule_name TEXT NOT NULL DEFAULT '',
    source_text_hash TEXT NOT NULL,
    object_id TEXT NOT NULL,
    match_when TEXT NOT NULL DEFAULT 'true' CHECK (match_when IN ('true', 'false')),
    ast_json TEXT NOT NULL,
    explanation TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
    compiled_by TEXT NOT NULL DEFAULT '',
    model_name TEXT NOT NULL DEFAULT '',
    dry_run_summary_json TEXT NOT NULL DEFAULT '{}',
    approved_by TEXT NOT NULL DEFAULT '',
    approved_at TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS risk_cases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    case_no TEXT NOT NULL DEFAULT '',
    project_id INTEGER NOT NULL,
    business_key TEXT NOT NULL,
    rule_family TEXT NOT NULL DEFAULT 'operating',
    object_type TEXT NOT NULL DEFAULT 'project',
    object_id TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT '经营风险',
    alert_level TEXT NOT NULL DEFAULT '橙',
    priority TEXT NOT NULL DEFAULT 'P2',
    title TEXT NOT NULL,
    confirmed_fact TEXT NOT NULL DEFAULT '',
    missing_evidence TEXT NOT NULL DEFAULT '',
    possible_causes TEXT NOT NULL DEFAULT '',
    policy_clause TEXT NOT NULL DEFAULT '',
    stage_key TEXT NOT NULL DEFAULT '',
    stage_name TEXT NOT NULL DEFAULT '',
    impact_amount REAL NOT NULL DEFAULT 0,
    impact_days INTEGER NOT NULL DEFAULT 0,
    impact_label TEXT NOT NULL DEFAULT '',
    case_status TEXT NOT NULL DEFAULT '待核实',
    task_status TEXT NOT NULL DEFAULT '待办理',
    risk_status TEXT NOT NULL DEFAULT '经营风险仍存在',
    residual_impact_amount REAL NOT NULL DEFAULT 0,
    residual_impact_days INTEGER NOT NULL DEFAULT 0,
    residual_summary TEXT NOT NULL DEFAULT '',
    accepted_by TEXT NOT NULL DEFAULT '',
    accepted_basis TEXT NOT NULL DEFAULT '',
    recurrence_count INTEGER NOT NULL DEFAULT 0,
    verification_detail_json TEXT NOT NULL DEFAULT '{}',
    owner TEXT NOT NULL DEFAULT '',
    co_owner TEXT NOT NULL DEFAULT '',
    due_date TEXT NOT NULL DEFAULT '',
    deliverable TEXT NOT NULL DEFAULT '',
    action_plan TEXT NOT NULL DEFAULT '',
    evidence_note TEXT NOT NULL DEFAULT '',
    review_conclusion TEXT NOT NULL DEFAULT '',
    first_seen_date TEXT NOT NULL DEFAULT '',
    last_seen_date TEXT NOT NULL DEFAULT '',
    reopen_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS case_reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    case_id INTEGER NOT NULL,
    action TEXT NOT NULL,
    reviewer TEXT NOT NULL DEFAULT '',
    before_status TEXT NOT NULL DEFAULT '',
    after_status TEXT NOT NULL DEFAULT '',
    metric_snapshot_json TEXT NOT NULL DEFAULT '{}',
    evidence_ref TEXT NOT NULL DEFAULT '',
    comment TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (case_id) REFERENCES risk_cases(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_audit_project ON audit_logs(project_id, created_at);
CREATE INDEX IF NOT EXISTS idx_snapshot_project ON project_snapshots(project_id, snapshot_date, id);
CREATE INDEX IF NOT EXISTS idx_contracts_project ON contracts(project_id, contract_type);
CREATE UNIQUE INDEX IF NOT EXISTS idx_contract_number ON contracts(project_id, contract_no) WHERE contract_no <> '';
CREATE INDEX IF NOT EXISTS idx_projects_program_group ON projects(program_group) WHERE program_group <> '';
CREATE INDEX IF NOT EXISTS idx_evidence_project ON evidence_items(project_id, stage_key);
CREATE INDEX IF NOT EXISTS idx_links_project ON entity_links(project_id, src_type, dst_type);
CREATE INDEX IF NOT EXISTS idx_clues_project ON extracted_clues(project_id, review_status);
CREATE INDEX IF NOT EXISTS idx_invoice_trackings_project ON invoice_trackings(project_id, customer_flow_status, is_voided);
CREATE INDEX IF NOT EXISTS idx_ai_triage_project_hash ON ai_triage_reports(project_id, fact_packet_hash, id DESC);
CREATE INDEX IF NOT EXISTS idx_compiled_rules_rule_status ON compiled_ontology_rules(rule_id, status, id DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_risk_cases_biz_key ON risk_cases(project_id, business_key);
CREATE INDEX IF NOT EXISTS idx_risk_cases_status ON risk_cases(case_status, alert_level, project_id);
CREATE INDEX IF NOT EXISTS idx_case_reviews_case ON case_reviews(case_id, id DESC);
PRAGMA user_version = 300;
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
        conn = self.connect()
        try:
            yield conn
        finally:
            conn.close()

    @contextmanager
    def transaction(self) -> Iterator[sqlite3.Connection]:
        conn = self.connect()
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def init_schema(self) -> None:
        with self.transaction() as conn:
            version = conn.execute("PRAGMA user_version").fetchone()[0]
            has_projects = bool(
                conn.execute("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'projects'").fetchone()
            )
            if has_projects and version != 300:
                raise ValueError("数据库使用旧版结构，请指定项目经营 SQLite 文件。")
            conn.executescript(SCHEMA_SQL)
            self._ensure_columns(conn)

    @staticmethod
    def _ensure_columns(conn: sqlite3.Connection) -> None:
        """兼容升级 v300 增量字段（幂等添加列，保持 PRAGMA user_version = 300 不变）。"""
        migrations = {
            "risk_cases": [
                ("risk_status", "TEXT NOT NULL DEFAULT '经营风险仍存在'"),
                ("residual_impact_amount", "REAL NOT NULL DEFAULT 0"),
                ("residual_impact_days", "INTEGER NOT NULL DEFAULT 0"),
                ("residual_summary", "TEXT NOT NULL DEFAULT ''"),
                ("accepted_by", "TEXT NOT NULL DEFAULT ''"),
                ("accepted_basis", "TEXT NOT NULL DEFAULT ''"),
                ("recurrence_count", "INTEGER NOT NULL DEFAULT 0"),
                ("verification_detail_json", "TEXT NOT NULL DEFAULT '{}'"),
            ],
            "settlement_and_closeout": [
                ("abnormal_close_approver", "TEXT NOT NULL DEFAULT ''"),
                ("abnormal_close_approved_at", "TEXT NOT NULL DEFAULT ''"),
                ("abnormal_close_followup", "TEXT NOT NULL DEFAULT ''"),
                ("abnormal_close_uncollected", "REAL NOT NULL DEFAULT 0"),
                ("abnormal_close_risk_snapshot_json", "TEXT NOT NULL DEFAULT '{}'"),
                ("finance_confirmed_cleared", "INTEGER NOT NULL DEFAULT 0"),
                ("finance_confirmed_by", "TEXT NOT NULL DEFAULT ''"),
                ("finance_confirmed_at", "TEXT NOT NULL DEFAULT ''"),
                ("reconciliation_diff_amount", "REAL NOT NULL DEFAULT 0"),
                ("reconciliation_diff_reason", "TEXT NOT NULL DEFAULT ''"),
                ("reconciliation_diff_evidence", "TEXT NOT NULL DEFAULT ''"),
            ],
            "cost_and_cash_ledger": [
                ("counterparty", "TEXT NOT NULL DEFAULT ''"),
                ("voucher_no", "TEXT NOT NULL DEFAULT ''"),
            ],
        }
        for table, cols in migrations.items():
            existing = {r["name"] for r in conn.execute(f"PRAGMA table_info({table})").fetchall()}
            for col_name, col_def in cols:
                if col_name not in existing:
                    conn.execute(f"ALTER TABLE {table} ADD COLUMN {col_name} {col_def}")
