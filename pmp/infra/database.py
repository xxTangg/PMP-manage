"""SQLite 连接与本地项目经营数据结构。"""

from __future__ import annotations

import hashlib
import json
import os
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime
from typing import Any, Dict, Iterator, Optional


GRAPH_SCHEMA_VERSION = "2026.12.14.v3"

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
    tracking_status TEXT NOT NULL DEFAULT '未跟进',
    risk_status TEXT NOT NULL DEFAULT '风险持续',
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
CREATE TABLE IF NOT EXISTS system_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS investigation_audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    investigation_id TEXT NOT NULL DEFAULT '',
    user_id TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT '',
    data_revision INTEGER NOT NULL DEFAULT 0,
    source_fingerprint TEXT NOT NULL DEFAULT '',
    round_no INTEGER NOT NULL DEFAULT 0,
    tool_name TEXT NOT NULL DEFAULT '',
    sanitized_args_json TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'ok',
    denied_reason TEXT NOT NULL DEFAULT '',
    elapsed_ms REAL NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_inv_audit_id ON investigation_audit_logs(investigation_id, id);

CREATE TABLE IF NOT EXISTS canonical_entities (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entity_type TEXT NOT NULL,
    canonical_key TEXT NOT NULL UNIQUE,
    canonical_name TEXT NOT NULL,
    external_code TEXT NOT NULL DEFAULT '',
    branch TEXT NOT NULL DEFAULT '',
    staff_type TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active',
    meta_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS entity_aliases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    canonical_entity_id INTEGER NOT NULL,
    entity_type TEXT NOT NULL,
    alias_name TEXT NOT NULL,
    context_branch TEXT NOT NULL DEFAULT '',
    context_staff_type TEXT NOT NULL DEFAULT '',
    match_status TEXT NOT NULL DEFAULT '已明确关联',
    confidence REAL NOT NULL DEFAULT 1.0,
    source TEXT NOT NULL DEFAULT 'manual',
    created_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (canonical_entity_id) REFERENCES canonical_entities(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS entity_resolution_audits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    source_entity_id INTEGER,
    target_entity_id INTEGER,
    alias_name TEXT NOT NULL DEFAULT '',
    operator TEXT NOT NULL DEFAULT '',
    reason TEXT NOT NULL DEFAULT '',
    before_json TEXT NOT NULL DEFAULT '{}',
    after_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_canonical_ent_type_name ON canonical_entities(entity_type, canonical_name);
CREATE INDEX IF NOT EXISTS idx_entity_alias_lookup ON entity_aliases(entity_type, alias_name);
CREATE INDEX IF NOT EXISTS idx_entity_res_audit ON entity_resolution_audits(entity_type, id DESC);

CREATE TABLE IF NOT EXISTS investigation_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    report_key TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    question TEXT NOT NULL,
    parent_report_id INTEGER,
    followup_finding_id TEXT NOT NULL DEFAULT '',
    scope_json TEXT NOT NULL DEFAULT '{}',
    user_id TEXT NOT NULL DEFAULT 'system',
    role TEXT NOT NULL DEFAULT 'admin',
    data_revision INTEGER NOT NULL DEFAULT 0,
    source_fingerprint TEXT NOT NULL DEFAULT '',
    mode TEXT NOT NULL DEFAULT 'llm',
    model TEXT NOT NULL DEFAULT '',
    early_stop_reason TEXT NOT NULL DEFAULT '',
    report_json TEXT NOT NULL DEFAULT '{}',
    markdown_content TEXT NOT NULL DEFAULT '',
    verification_json TEXT NOT NULL DEFAULT '{}',
    charts_json TEXT NOT NULL DEFAULT '[]',
    graph_paths_json TEXT NOT NULL DEFAULT '[]',
    round_logs_json TEXT NOT NULL DEFAULT '[]',
    evidence_index_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_inv_reports_user ON investigation_reports(user_id, id DESC);

CREATE TABLE IF NOT EXISTS proactive_configs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    config_key TEXT NOT NULL UNIQUE,
    periodic_llm_enabled INTEGER NOT NULL DEFAULT 0,
    enabled_triggers_json TEXT NOT NULL DEFAULT '["import_complete","period_close","scheduled","manual"]',
    max_llm_calls_per_run INTEGER NOT NULL DEFAULT 12,
    max_concurrent_runs INTEGER NOT NULL DEFAULT 1,
    updated_by TEXT NOT NULL DEFAULT 'system',
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS proactive_tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_key TEXT NOT NULL UNIQUE,
    trigger_type TEXT NOT NULL,
    trigger_source TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'queued',
    data_revision INTEGER NOT NULL DEFAULT 0,
    source_fingerprint TEXT NOT NULL DEFAULT '',
    user_id TEXT NOT NULL DEFAULT 'system',
    role TEXT NOT NULL DEFAULT 'admin',
    scope_json TEXT NOT NULL DEFAULT '{}',
    hypotheses_count INTEGER NOT NULL DEFAULT 0,
    findings_created INTEGER NOT NULL DEFAULT 0,
    findings_updated INTEGER NOT NULL DEFAULT 0,
    findings_retracted INTEGER NOT NULL DEFAULT 0,
    llm_used INTEGER NOT NULL DEFAULT 0,
    llm_calls_used INTEGER NOT NULL DEFAULT 0,
    retry_count INTEGER NOT NULL DEFAULT 0,
    error_message TEXT NOT NULL DEFAULT '',
    started_at TEXT NOT NULL DEFAULT '',
    finished_at TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS proactive_findings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    finding_key TEXT NOT NULL UNIQUE,
    task_id INTEGER,
    hypothesis_type TEXT NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    severity TEXT NOT NULL DEFAULT '中',
    confidence_level TEXT NOT NULL DEFAULT '中',
    status TEXT NOT NULL DEFAULT '待核实',
    analysis_mode TEXT NOT NULL DEFAULT 'deterministic_rules',
    evidence_fingerprint TEXT NOT NULL DEFAULT '',
    evidence_json TEXT NOT NULL DEFAULT '[]',
    project_ids_json TEXT NOT NULL DEFAULT '[]',
    graph_paths_json TEXT NOT NULL DEFAULT '[]',
    charts_json TEXT NOT NULL DEFAULT '[]',
    report_id INTEGER,
    promoted_case_id INTEGER,
    revision_count INTEGER NOT NULL DEFAULT 0,
    revision_note TEXT NOT NULL DEFAULT '',
    user_note TEXT NOT NULL DEFAULT '',
    reviewed_by TEXT NOT NULL DEFAULT '',
    reviewed_at TEXT NOT NULL DEFAULT '',
    data_revision INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (task_id) REFERENCES proactive_tasks(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_proactive_tasks_created ON proactive_tasks(id DESC);
CREATE INDEX IF NOT EXISTS idx_proactive_findings_status ON proactive_findings(status, id DESC);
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
            self._ensure_system_meta(conn)

    @staticmethod
    def _ensure_system_meta(conn: sqlite3.Connection) -> None:
        """确保每个 SQLite 数据集拥有持久化唯一 dataset_id 与单调递增 data_revision。"""
        ts = now_iso()
        row = conn.execute("SELECT value FROM system_meta WHERE key = 'dataset_id'").fetchone()
        if not row or not str(row["value"] or "").strip():
            conn.execute(
                "INSERT OR REPLACE INTO system_meta(key, value, updated_at) VALUES ('dataset_id', ?, ?)",
                (f"pmp-ds-{uuid.uuid4().hex[:16]}", ts),
            )
        rev = conn.execute("SELECT value FROM system_meta WHERE key = 'data_revision'").fetchone()
        if not rev or not str(rev["value"] or "").strip().isdigit():
            conn.execute(
                "INSERT OR REPLACE INTO system_meta(key, value, updated_at) VALUES ('data_revision', '1', ?)",
                (ts,),
            )

    def bump_data_revision(
        self,
        reason: str = "",
        conn: Optional[sqlite3.Connection] = None,
        project_id: Optional[int] = None,
        project_ids: Optional[list[int]] = None,
    ) -> int:
        """业务变更时在同事务内递增持久化 data_revision 并记录待同步脏项目集合。"""
        ts = now_iso()

        def _do(c: sqlite3.Connection) -> int:
            self._ensure_system_meta(c)
            row = c.execute("SELECT value FROM system_meta WHERE key = 'data_revision'").fetchone()
            curr = int(row["value"]) if row and str(row["value"]).isdigit() else 1
            nxt = curr + 1
            c.execute(
                "INSERT OR REPLACE INTO system_meta(key, value, updated_at) VALUES ('data_revision', ?, ?)",
                (str(nxt), ts),
            )
            if reason:
                c.execute(
                    "INSERT OR REPLACE INTO system_meta(key, value, updated_at) VALUES ('last_mutation_reason', ?, ?)",
                    (reason[:160], ts),
                )
            full_row = c.execute("SELECT value FROM system_meta WHERE key = 'pending_full_sync'").fetchone()
            is_full = bool(full_row and str(full_row["value"]) == "1")
            scoped_ids = sorted({int(x) for x in (project_ids or []) if x is not None})
            if project_id is not None:
                scoped_ids = sorted(set(scoped_ids) | {int(project_id)})
            if not scoped_ids and project_ids is None:
                c.execute(
                    "INSERT OR REPLACE INTO system_meta(key, value, updated_at) VALUES ('pending_full_sync', '1', ?)",
                    (ts,),
                )
                c.execute(
                    "INSERT OR REPLACE INTO system_meta(key, value, updated_at) VALUES ('pending_sync_project_ids', '[]', ?)",
                    (ts,),
                )
            elif scoped_ids and not is_full:
                p_row = c.execute("SELECT value FROM system_meta WHERE key = 'pending_sync_project_ids'").fetchone()
                try:
                    pids = set(int(x) for x in json.loads(p_row["value"]) if str(x).isdigit()) if p_row else set()
                except Exception:
                    pids = set()
                pids.update(scoped_ids)
                c.execute(
                    "INSERT OR REPLACE INTO system_meta(key, value, updated_at) VALUES ('pending_sync_project_ids', ?, ?)",
                    (json.dumps(sorted(pids)), ts),
                )
            return nxt

        if conn is not None:
            return _do(conn)
        with self.transaction() as c:
            return _do(c)

    def get_pending_sync_state(self, conn: Optional[sqlite3.Connection] = None) -> Dict[str, Any]:
        def _read(c: sqlite3.Connection) -> Dict[str, Any]:
            full_row = c.execute("SELECT value FROM system_meta WHERE key = 'pending_full_sync'").fetchone()
            p_row = c.execute("SELECT value FROM system_meta WHERE key = 'pending_sync_project_ids'").fetchone()
            pending_full = bool(full_row and str(full_row["value"]) == "1")
            try:
                pending_pids = sorted(int(x) for x in json.loads(p_row["value"]) if str(x).isdigit()) if p_row else []
            except Exception:
                pending_pids = []
            return {"pending_full_sync": pending_full, "pending_project_ids": pending_pids}

        if conn is not None:
            return _read(conn)
        with self.read_session() as c:
            return _read(c)

    def clear_pending_sync_state(self, project_id: Optional[int] = None, conn: Optional[sqlite3.Connection] = None) -> None:
        ts = now_iso()

        def _clear(c: sqlite3.Connection) -> None:
            if project_id is None:
                c.execute(
                    "INSERT OR REPLACE INTO system_meta(key, value, updated_at) VALUES ('pending_full_sync', '0', ?)",
                    (ts,),
                )
                c.execute(
                    "INSERT OR REPLACE INTO system_meta(key, value, updated_at) VALUES ('pending_sync_project_ids', '[]', ?)",
                    (ts,),
                )
            else:
                p_row = c.execute("SELECT value FROM system_meta WHERE key = 'pending_sync_project_ids'").fetchone()
                try:
                    pids = [int(x) for x in json.loads(p_row["value"]) if str(x).isdigit() and int(x) != int(project_id)] if p_row else []
                except Exception:
                    pids = []
                c.execute(
                    "INSERT OR REPLACE INTO system_meta(key, value, updated_at) VALUES ('pending_sync_project_ids', ?, ?)",
                    (json.dumps(sorted(set(pids))), ts),
                )

        if conn is not None:
            _clear(conn)
            return
        with self.transaction() as c:
            _clear(c)

    def get_source_version(self, conn: Optional[sqlite3.Connection] = None) -> Dict[str, Any]:
        """计算 SQLite 数据集的持久化版本标识与内容指纹（可识别换库、同数异项、改名、删除与漏同步）。"""
        def _compute(c: sqlite3.Connection) -> Dict[str, Any]:
            meta_rows = {
                str(r["key"]): str(r["value"] or "")
                for r in c.execute("SELECT key, value FROM system_meta").fetchall()
            }
            dataset_id = meta_rows.get("dataset_id") or ""
            data_revision = int(meta_rows["data_revision"]) if (meta_rows.get("data_revision") or "").isdigit() else 1

            proj_rows = c.execute(
                "SELECT id, project_code, name, status, branch, customer_name, contract_amount, updated_at "
                "FROM projects ORDER BY id ASC"
            ).fetchall()
            proj_identities = [
                f"{r['id']}|{r['project_code']}|{r['name']}|{r['status']}|{r['branch']}|{r['customer_name']}|{r['contract_amount']}|{r['updated_at']}"
                for r in proj_rows
            ]
            project_identity_hash = hashlib.sha256("\n".join(proj_identities).encode("utf-8")).hexdigest()[:24]

            def _table_digest(sql: str) -> tuple[int, str]:
                r = c.execute(sql).fetchone()
                cnt = int(r[0] or 0) if r else 0
                sig = str(r[1] or "") if r and len(r) > 1 else ""
                return cnt, sig

            contract_cnt, contract_sig = _table_digest(
                "SELECT count(*), coalesce(max(id),0) || ':' || coalesce(max(updated_at),'') || ':' || coalesce(round(sum(amount),2),0) FROM contracts"
            )
            ledger_cnt, ledger_sig = _table_digest(
                "SELECT count(*), coalesce(max(id),0) || ':' || coalesce(round(sum(CASE WHEN is_voided=0 THEN amount ELSE 0 END),2),0) || ':' || coalesce(sum(is_voided),0) FROM cost_and_cash_ledger"
            )
            risk_case_cnt, risk_case_sig = _table_digest(
                "SELECT count(*), coalesce(max(id),0) || ':' || coalesce(max(updated_at),'') FROM risk_cases"
            )
            ts_cnt, ts_sig = _table_digest(
                "SELECT count(*), coalesce(max(id),0) || ':' || coalesce(round(sum(hours),2),0) FROM timesheet_entries"
            )
            inv_cnt, inv_sig = _table_digest(
                "SELECT count(*), coalesce(max(id),0) || ':' || coalesce(max(updated_at),'') FROM invoice_trackings WHERE is_voided = 0"
            )
            chg_cnt, chg_sig = _table_digest(
                "SELECT count(*), coalesce(max(id),0) || ':' || coalesce(max(updated_at),'') FROM change_and_risk_records"
            )
            bl_cnt, bl_sig = _table_digest(
                "SELECT count(*), coalesce(max(id),0) || ':' || coalesce(max(created_at),'') FROM baseline_plans"
            )
            sett_cnt, sett_sig = _table_digest(
                "SELECT count(*), coalesce(max(id),0) || ':' || coalesce(max(updated_at),'') FROM settlement_and_closeout"
            )
            link_cnt, link_sig = _table_digest(
                "SELECT count(*), coalesce(max(id),0) || ':' || coalesce(max(created_at),'') FROM entity_links"
            )

            entity_payload = "|".join([
                f"ct:{contract_cnt}:{contract_sig}",
                f"lg:{ledger_cnt}:{ledger_sig}",
                f"rc:{risk_case_cnt}:{risk_case_sig}",
                f"ts:{ts_cnt}:{ts_sig}",
                f"iv:{inv_cnt}:{inv_sig}",
                f"ch:{chg_cnt}:{chg_sig}",
                f"bl:{bl_cnt}:{bl_sig}",
                f"st:{sett_cnt}:{sett_sig}",
                f"lk:{link_cnt}:{link_sig}",
            ])
            entity_digest_hash = hashlib.sha256(entity_payload.encode("utf-8")).hexdigest()[:24]

            fp_raw = "|".join([
                dataset_id,
                str(data_revision),
                GRAPH_SCHEMA_VERSION,
                project_identity_hash,
                entity_digest_hash,
            ])
            source_fingerprint = hashlib.sha256(fp_raw.encode("utf-8")).hexdigest()[:32]
            pending_full = str(meta_rows.get("pending_full_sync") or "0") == "1"
            try:
                pending_pids = sorted(
                    int(x) for x in json.loads(meta_rows.get("pending_sync_project_ids") or "[]") if str(x).isdigit()
                )
            except Exception:
                pending_pids = []
            return {
                "dataset_id": dataset_id,
                "data_revision": data_revision,
                "schema_version": GRAPH_SCHEMA_VERSION,
                "graph_schema_version": GRAPH_SCHEMA_VERSION,
                "project_count": len(proj_rows),
                "project_ids": [int(r["id"]) for r in proj_rows],
                "contract_count": contract_cnt,
                "invoice_count": inv_cnt,
                "risk_case_count": risk_case_cnt,
                "pending_full_sync": pending_full,
                "pending_project_ids": pending_pids,
                "ledger_count": ledger_cnt,
                "timesheet_count": ts_cnt,
                "project_identity_hash": project_identity_hash,
                "entity_digest_hash": entity_digest_hash,
                "source_fingerprint": source_fingerprint,
                "last_mutation_reason": meta_rows.get("last_mutation_reason") or "",
            }

        if conn is not None:
            return _compute(conn)
        with self.read_session() as c:
            return _compute(c)

    def record_investigation_audit(
        self,
        *,
        investigation_id: str,
        user_id: str,
        role: str,
        data_revision: int,
        source_fingerprint: str,
        round_no: int,
        tool_name: str,
        sanitized_args: Dict[str, Any],
        status: str = "ok",
        denied_reason: str = "",
        elapsed_ms: float = 0.0,
    ) -> None:
        """持久化脱敏后的调查步骤审计日志（不记录密钥或敏感明细）。"""
        try:
            with self.transaction() as conn:
                conn.execute(
                    """
                    INSERT INTO investigation_audit_logs(
                        investigation_id, user_id, role, data_revision, source_fingerprint,
                        round_no, tool_name, sanitized_args_json, status, denied_reason, elapsed_ms, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        str(investigation_id or "")[:64],
                        str(user_id or "")[:64],
                        str(role or "")[:32],
                        int(data_revision or 0),
                        str(source_fingerprint or "")[:64],
                        int(round_no or 0),
                        str(tool_name or "")[:64],
                        json.dumps(sanitized_args or {}, ensure_ascii=False)[:1000],
                        str(status or "ok")[:32],
                        str(denied_reason or "")[:300],
                        round(float(elapsed_ms or 0.0), 1),
                        now_iso(),
                    ),
                )
        except Exception:
            pass

    @staticmethod
    def _ensure_columns(conn: sqlite3.Connection) -> None:
        """兼容升级 v300 增量字段（幂等添加列，保持 PRAGMA user_version = 300 不变）。"""
        migrations = {
            "risk_cases": [
                ("tracking_status", "TEXT NOT NULL DEFAULT '未跟进'"),
                ("risk_status", "TEXT NOT NULL DEFAULT '风险持续'"),
                ("residual_impact_amount", "REAL NOT NULL DEFAULT 0"),
                ("residual_impact_days", "INTEGER NOT NULL DEFAULT 0"),
                ("residual_summary", "TEXT NOT NULL DEFAULT ''"),
                ("accepted_by", "TEXT NOT NULL DEFAULT ''"),
                ("accepted_basis", "TEXT NOT NULL DEFAULT ''"),
                ("recurrence_count", "INTEGER NOT NULL DEFAULT 0"),
                ("verification_detail_json", "TEXT NOT NULL DEFAULT '{}'"),
            ],
            "proactive_findings": [
                ("promoted_case_id", "INTEGER"),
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
            "entity_links": [
                ("trust_state", "TEXT NOT NULL DEFAULT '已明确关联'"),
                ("link_source", "TEXT NOT NULL DEFAULT 'manual'"),
                ("rule_version", "TEXT NOT NULL DEFAULT ''"),
                ("evidence_ref", "TEXT NOT NULL DEFAULT ''"),
                ("confirmed_by", "TEXT NOT NULL DEFAULT ''"),
                ("updated_at", "TEXT NOT NULL DEFAULT ''"),
                ("relation_semantics", "TEXT NOT NULL DEFAULT 'verified_dependency'"),
            ],
        }
        for table, cols in migrations.items():
            existing = {r["name"] for r in conn.execute(f"PRAGMA table_info({table})").fetchall()}
            for col_name, col_def in cols:
                if col_name not in existing:
                    conn.execute(f"ALTER TABLE {table} ADD COLUMN {col_name} {col_def}")

    def save_investigation_report(
        self,
        *,
        title: str,
        question: str,
        parent_report_id: Optional[int] = None,
        followup_finding_id: str = "",
        scope: Optional[Dict[str, Any]] = None,
        user_id: str = "system",
        role: str = "admin",
        data_revision: int = 0,
        source_fingerprint: str = "",
        mode: str = "llm",
        model: str = "",
        early_stop_reason: str = "",
        report: Optional[Dict[str, Any]] = None,
        markdown_content: str = "",
        verification: Optional[Dict[str, Any]] = None,
        charts: Optional[list[Dict[str, Any]]] = None,
        graph_paths: Optional[list[Dict[str, Any]]] = None,
        round_logs: Optional[list[Dict[str, Any]]] = None,
        evidence_index: Optional[list[Dict[str, Any]]] = None,
    ) -> Dict[str, Any]:
        ts = now_iso()
        report_key = f"rep-{uuid.uuid4().hex[:12]}"
        with self.transaction() as conn:
            cur = conn.execute(
                """
                INSERT INTO investigation_reports(
                    report_key, title, question, parent_report_id, followup_finding_id,
                    scope_json, user_id, role, data_revision, source_fingerprint,
                    mode, model, early_stop_reason, report_json, markdown_content,
                    verification_json, charts_json, graph_paths_json, round_logs_json,
                    evidence_index_json, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    report_key,
                    str(title or "经营分析报告")[:120],
                    str(question or "")[:2000],
                    int(parent_report_id) if parent_report_id else None,
                    str(followup_finding_id or "")[:64],
                    json.dumps(scope or {}, ensure_ascii=False),
                    str(user_id or "system")[:64],
                    str(role or "admin")[:32],
                    int(data_revision or 0),
                    str(source_fingerprint or "")[:64],
                    str(mode or "llm")[:32],
                    str(model or "")[:64],
                    str(early_stop_reason or "")[:64],
                    json.dumps(report or {}, ensure_ascii=False),
                    str(markdown_content or ""),
                    json.dumps(verification or {}, ensure_ascii=False),
                    json.dumps(charts or [], ensure_ascii=False),
                    json.dumps(graph_paths or [], ensure_ascii=False),
                    json.dumps(round_logs or [], ensure_ascii=False),
                    json.dumps(evidence_index or [], ensure_ascii=False),
                    ts,
                    ts,
                ),
            )
            rid = int(cur.lastrowid)
        return self.get_investigation_report(rid) or {"id": rid, "report_key": report_key}

    @staticmethod
    def _decode_report_row(row: sqlite3.Row) -> Dict[str, Any]:
        return {
            "id": int(row["id"]),
            "report_key": row["report_key"],
            "title": row["title"],
            "question": row["question"],
            "parent_report_id": row["parent_report_id"],
            "followup_finding_id": row["followup_finding_id"],
            "scope": json.loads(row["scope_json"] or "{}"),
            "user_id": row["user_id"],
            "role": row["role"],
            "data_revision": int(row["data_revision"] or 0),
            "source_fingerprint": row["source_fingerprint"],
            "mode": row["mode"],
            "model": row["model"],
            "early_stop_reason": row["early_stop_reason"],
            "report": json.loads(row["report_json"] or "{}"),
            "markdown_content": row["markdown_content"],
            "verification": json.loads(row["verification_json"] or "{}"),
            "charts": json.loads(row["charts_json"] or "[]"),
            "graph_paths": json.loads(row["graph_paths_json"] or "[]"),
            "round_logs": json.loads(row["round_logs_json"] or "[]"),
            "evidence_index": json.loads(row["evidence_index_json"] or "[]"),
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
        }

    def list_investigation_reports(self, *, user_id: Optional[str] = None, limit: int = 50) -> list[Dict[str, Any]]:
        lim = max(1, min(200, int(limit or 50)))
        with self.read_session() as conn:
            if user_id:
                rows = conn.execute(
                    "SELECT * FROM investigation_reports WHERE user_id = ? ORDER BY id DESC LIMIT ?",
                    (user_id, lim),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM investigation_reports ORDER BY id DESC LIMIT ?",
                    (lim,),
                ).fetchall()
            return [self._decode_report_row(r) for r in rows]

    def get_investigation_report(self, report_id: int) -> Optional[Dict[str, Any]]:
        with self.read_session() as conn:
            row = conn.execute(
                "SELECT * FROM investigation_reports WHERE id = ?",
                (int(report_id),),
            ).fetchone()
            return self._decode_report_row(row) if row else None

    def delete_investigation_report(self, report_id: int) -> bool:
        rid = int(report_id)
        with self.transaction() as conn:
            conn.execute(
                "UPDATE investigation_reports SET parent_report_id = NULL WHERE parent_report_id = ?",
                (rid,),
            )
            cur = conn.execute(
                "DELETE FROM investigation_reports WHERE id = ?",
                (rid,),
            )
            return int(cur.rowcount or 0) > 0
