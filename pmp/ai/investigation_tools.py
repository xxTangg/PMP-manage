"""Phase 1 自主经营调查 Agent 通用原语工具集（6 个基础只读原语）。

设计原则：
1. 语义先导：get_semantic_catalog 提供 SQL 表结构、真实枚举值、Neo4j Schema 与权威指标口径边界；
2. 口径唯一：calculate_project_metrics 统一调用后端确定性规则引擎，严禁 LLM 用裸 SQL 重发明毛利/逾期公式，
   筛选聚合严格按筛选结果计算，并提供跨期对比确定性计算；
3. 受控探索：query_sql_readonly（只读 SQLite + 行级权限 TEMP VIEW + 超时）与
   query_cypher_readonly（只读 Neo4j 账号 + 跳数/LIMIT 护栏 + 权限隔离）协同取数；
4. 证据闭环：get_source_evidence 回查原始单据并生成前端可点击深链，search_policy 区分正式制度原文/梳理摘要/规则摘要/附件说明。
"""

from __future__ import annotations

import os
import re
import time
from datetime import date
from pathlib import Path
from typing import TYPE_CHECKING, Any, Callable, Dict, List, Optional, Set

from pmp.ai.sql_guard import SQLGuardError, execute_readonly_sql
from pmp.application.access_control import (
    DEFAULT_FULL_ACCESS,
    AccessContext,
    AccessDeniedError,
    resolve_project_ids_for_scope,
)
from pmp.application.analytics.dashboard import compute_portfolio_kpi
from pmp.application.analytics_query import AnalyticsQuery
from pmp.application.graph_kg_service import POLICY_ATTACHMENTS
from pmp.domain.config import (
    BRANCHES,
    BUSINESS_TYPES,
    DATA_STATUSES,
    LEDGER_CATEGORIES_BY_TYPE,
    PROJECT_STATUSES,
    RISK_LIFECYCLE_STATUSES,
    SCALE_LEVELS,
)
from pmp.domain.ontology import load_ontology
from pmp.infra.neo4j_client import Neo4jError

if TYPE_CHECKING:
    from pmp.application.graph_kg_service import GraphKGService
    from pmp.application.risk_case_service import RiskCaseService


_PROJECT_ROOT = Path(__file__).resolve().parents[2]
_LEDGER_ENTRY_TYPES_TEXT = "/".join(LEDGER_CATEGORIES_BY_TYPE.keys())

_TABLE_DESCRIPTIONS: Dict[str, str] = {
    "projects": "项目主表（编号、客户、业务类型、规模档位、分支、状态、合同额、投标预算、项目经理、立项依据等）",
    "baseline_plans": "项目基线计划（version=1为原始基线，is_current=1为当前批准基线；含目标成本、ETC、milestones_json、payment_plan_json、cost_items_json、cost_plan_periods_json）",
    "cost_and_cash_ledger": f"成本/收入/回款/分包借款/资金支出逐笔流水（务必过滤 is_voided=0；entry_type 枚举为 {_LEDGER_ENTRY_TYPES_TEXT}；含 category、amount、occurred_date、accounting_status、counterparty、voucher_no）",
    "timesheet_entries": "人员工时填报与审核明细（employee_name、staff_type、work_date、hours、work_content、review_status、allocated_cost）",
    "labor_allocations": "月度人工成本分摊明细（附件9/12，含 employee_name、allocated_amount、dual_signed、is_voided）",
    "contracts": "主合同与分包/采购合同台账（contract_type、counterparty、amount、status、payment_terms_summary）",
    "process_settlements": "过程结算申报与审定台账（stage_name、submitted_amount、approved_amount、deducted_amount、is_voided）",
    "invoice_trackings": "开票与客户内部流转台账（invoice_no、payment_milestone、amount、customer_flow_status、is_voided）",
    "change_and_risk_records": "变更申请与风险跟踪记录（record_type、change_level、category、title、impact_budget_delta、impact_days_delta、approval_status、is_voided）",
    "risk_cases": "经营问题与风险闭环工单（case_status、task_status、risk_status、impact_amount、impact_days、residual_impact_amount、recurrence_count、owner）",
    "case_reviews": "风险整改复核留痕（case_id、action、before_status、after_status、comment、created_at）",
    "settlement_and_closeout": "验收、决算、归档、资金核对与异常关闭台账（pre/final_acceptance_status、settlement_status、reconciliation_diff_amount、abnormal_close_*）",
    "project_snapshots": "历史经营体检快照（snapshot_date、metrics_json、findings_json、data_gaps_json，用于跨期对比）",
    "evidence_items": "阶段凭据核验记录（stage_key、check_key、verification_status、evidence_date）",
    "entity_links": "业务实体关联边（src_type/src_id -> rel_type -> dst_type/dst_id，link_kind 标识关联类型）",
    "extracted_clues": "非结构化材料抽取的待核实线索（clue_type、title、excerpt、review_status）",
    "import_batches": "Excel 导入批次元数据（filename、data_as_of、amount_unit、amount_scope）",
}

_GRAPH_STATIC_SCHEMA: Dict[str, Any] = {
    "node_labels": [
        {"label": "Project", "key_props": ["id", "project_code", "name", "branch", "business_type", "scale_level", "status", "project_manager", "customer_name", "contract_amount", "target_cost", "actual_cost", "eac_cost", "eac_reliable", "estimated_gross_profit", "estimated_margin_rate", "overdue_amount", "overall_alert_level", "is_loss"]},
        {"label": "Customer", "key_props": ["name"]},
        {"label": "Branch", "key_props": ["name"]},
        {"label": "Person", "key_props": ["name"]},
        {"label": "Vendor", "key_props": ["name"]},
        {"label": "Contract", "key_props": ["uid", "project_id", "contract_no", "contract_type", "title", "counterparty", "amount", "signed_date", "status"]},
        {"label": "Invoice", "key_props": ["uid", "project_id", "invoice_no", "payment_milestone", "invoice_date", "amount", "customer_flow_status", "follow_up_owner"]},
        {"label": "RiskCase", "key_props": ["uid", "project_id", "case_no", "category", "alert_level", "priority", "title", "case_status", "risk_status", "impact_amount", "owner", "stage_key", "recurrence_count"]},
        {"label": "ProcessSettlement", "key_props": ["uid", "project_id", "stage_name", "settlement_period", "submitted_amount", "approved_amount", "deducted_amount", "settlement_date"]},
        {"label": "SettlementCloseout", "key_props": ["uid", "project_id", "pre_acceptance_status", "final_acceptance_status", "settlement_status", "final_revenue", "final_cost", "final_profit", "final_margin_rate", "receivable_cleared", "archive_completed"]},
        {"label": "CostVariance", "key_props": ["project_id", "code", "group", "category", "budget", "actual", "variance", "variance_pct", "is_overrun"]},
        {"label": "StageExecution", "key_props": ["project_id", "activity_code", "name", "process_name", "state", "status", "color", "owner_role", "missing_count", "inversion_count"]},
        {"label": "RuleEvaluation", "key_props": ["project_id", "activity_code", "rule_id", "title", "fact", "policy_clause", "risk_kind", "alert_level"]},
        {"label": "ChangeRiskEvent", "key_props": ["project_id", "record_type", "change_level", "category", "title", "impact_budget_delta", "impact_days_delta", "approval_status", "owner"]},
        {"label": "FieldGap", "key_props": ["project_id", "activity_code", "owner_role", "gap_type", "is_overdue", "overdue_days", "title", "table", "column", "entry_hash"]},
        {"label": "Process", "key_props": ["id", "name", "version"]},
        {"label": "Activity", "key_props": ["code", "name", "process_id", "process_name", "primary_role", "trigger", "outcome"]},
        {"label": "PolicyRule", "key_props": ["id", "name", "expression", "citation", "mandatory"]},
        {"label": "ObjectType", "key_props": ["id", "name", "primary_table"]},
        {"label": "Attachment", "key_props": ["no", "code", "name", "summary"]},
        {"label": "DBTable", "key_props": ["name"]},
        {"label": "FieldBinding", "key_props": ["table", "column", "object_name", "semantic_field", "required"]},
        {"label": "Role", "key_props": ["name"]},
    ],
    "relationship_types": [
        "(Project)-[:FOR_CUSTOMER]->(Customer)",
        "(Project)-[:IN_BRANCH]->(Branch)",
        "(Project)-[:MANAGED_BY|SALES_OWNED_BY|TECH_OWNED_BY]->(Person)",
        "(Person)-[:WORKED_ON {total_hours, total_cost, entry_count, staff_type, allocation_amount, allocation_months}]->(Project)",
        "(Project)-[:HAS_CONTRACT]->(Contract)-[:SIGNED_WITH]->(Vendor)",
        "(Contract)-[:SIGNED_WITH_CUSTOMER]->(Customer)",
        "(Project)-[:TRANSACTED_WITH {total_amount, loan_amount, entry_count, categories}]->(Vendor)",
        "(Project)-[:HAS_INVOICE]->(Invoice)",
        "(Project)-[:HAS_RISK_CASE]->(RiskCase)-[:ATTRIBUTED_TO]->(Activity)",
        "(Person)-[:OWNS_CASE]->(RiskCase)",
        "(Project)-[:HAS_SETTLEMENT_STAGE]->(ProcessSettlement)",
        "(Project)-[:HAS_CLOSEOUT]->(SettlementCloseout)",
        "(Project)-[:EXECUTES_STAGE]->(StageExecution)-[:INSTANCE_OF]->(Activity)",
        "(Project)-[:HAS_COST_ITEM]->(CostVariance)-[:ATTRIBUTED_TO]->(Activity)",
        "(Project)-[:HAS_RULE_ALERT]->(RuleEvaluation)-[:VIOLATES_RULE]->(PolicyRule)",
        "(StageExecution)-[:TRIGGERED_ALERT]->(RuleEvaluation)-[:ATTRIBUTED_TO]->(Activity)",
        "(Project)-[:HAS_EVENT]->(ChangeRiskEvent)-[:ATTRIBUTED_TO]->(Activity)",
        "(Project)-[:HAS_FIELD_GAP]->(FieldGap)-[:MISSING_FIELD]->(FieldBinding)",
        "(Process)-[:HAS_ACTIVITY]->(Activity)",
        "(Activity)-[:NEXT_STEP {kind, condition}]->(Activity)",
        "(Activity)-[:HANDOFF_TO]->(Process)",
        "(Activity)-[:CONSUMES|PRODUCES]->(ObjectType)",
        "(Activity|ObjectType)-[:GOVERNED_BY]->(PolicyRule)",
        "(DBTable)-[:HAS_COLUMN]->(FieldBinding)-[:MAPS_TO_OBJECT]->(ObjectType)",
        "(Attachment)-[:IMPLEMENTS_OBJECT]->(ObjectType)",
        "(Role)-[:OWNS|CO_OWNS]->(Activity)",
    ],
}

_EVIDENCE_ROUTES: Dict[str, Callable[[int], Dict[str, str]]] = {
    "contracts": lambda pid: {"hash": f"#/projects/{pid}/ledger", "label": "项目经营账（合同与收支）"},
    "ledger": lambda pid: {"hash": f"#/projects/{pid}/ledger", "label": "项目经营账（成本与回款流水）"},
    "timesheets": lambda pid: {"hash": "#/imports/timesheet", "label": "数据中心 · 工时与分摊"},
    "labor_allocations": lambda pid: {"hash": "#/imports/timesheet", "label": "数据中心 · 工时与分摊"},
    "changes_and_risks": lambda pid: {"hash": f"#/projects/{pid}/issues", "label": "项目问题与整改"},
    "risk_cases": lambda pid: {"hash": "#/cases", "label": "风险与督办中心"},
    "settlement": lambda pid: {"hash": f"#/projects/{pid}/settlement", "label": "项目验收与决算"},
    "invoices": lambda pid: {"hash": f"#/projects/{pid}/ledger", "label": "项目经营账（开票流转）"},
    "evidence_items": lambda pid: {"hash": f"#/projects/{pid}/process", "label": "项目流程与进度"},
    "clues": lambda pid: {"hash": f"#/projects/{pid}/overview", "label": "项目概况与线索"},
    "entity_links": lambda pid: {"hash": f"#/projects/{pid}/overview", "label": "项目概况"},
}


def _parse_as_of(raw: Any) -> Optional[date]:
    text = str(raw or "").strip()
    if not text:
        return None
    try:
        return date.fromisoformat(text[:10])
    except ValueError:
        return None


def _resolve_policy_dir() -> Path:
    env_dir = (os.environ.get("PMP_POLICY_DIR") or "").strip()
    if env_dir:
        return Path(env_dir)
    return _PROJECT_ROOT / "制度文件"


def _search_markdown_with_lines(
    file_path: Path,
    *,
    source_type: str,
    version: str,
    kw: str,
    cl: str,
    max_hits: int = 6,
) -> List[Dict[str, Any]]:
    hits: List[Dict[str, Any]] = []
    if not file_path.is_file():
        return hits
    try:
        lines = file_path.read_text(encoding="utf-8").splitlines()
    except OSError:
        return hits

    current_heading = "总览"
    block_lines: List[str] = []
    block_start = 1

    def _flush(end_line: int) -> None:
        nonlocal block_lines, current_heading
        if not block_lines or len(hits) >= max_hits:
            block_lines = []
            return
        text = "\n".join(block_lines).strip()
        if not text:
            block_lines = []
            return
        if text.startswith("#"):
            current_heading = text.splitlines()[0].lstrip("# ").strip()
        low = text.lower()
        if (kw and kw in low) or (cl and cl in low):
            clause_match = re.search(r"第[一二三四五六七八九十百零\d]+条", text)
            hits.append(
                {
                    "source_type": source_type,
                    "file_name": file_path.name,
                    "version": version,
                    "section": current_heading,
                    "clause": clause_match.group(0) if clause_match else "",
                    "line_start": block_start,
                    "line_end": end_line,
                    "excerpt": text[:420],
                }
            )
        block_lines = []

    for idx, line in enumerate(lines, 1):
        if not line.strip():
            _flush(idx - 1)
            block_start = idx + 1
        else:
            if not block_lines:
                block_start = idx
            block_lines.append(line)
    _flush(len(lines))
    return hits


def _safe_pct_change(current: Optional[float], previous: Optional[float]) -> Optional[float]:
    if current is None or previous is None:
        return None
    if abs(previous) < 1e-9:
        return None
    return round(((current - previous) / abs(previous)) * 100.0, 2)


def _safe_diff(current: Optional[float], previous: Optional[float]) -> Optional[float]:
    if current is None or previous is None:
        return None
    return round(current - previous, 2)


_ALLOWED_CHART_TYPES = {"bar", "line", "scatter", "pie", "sankey", "graph"}
_UNSAFE_PAYLOAD_RE = re.compile(
    r"(<script|</script|javascript:|vbscript:|data:text/html|\bfunction\s*\(|\beval\s*\(|\bnew\s+Function\b|=>|\bonerror\s*=|\bonload\s*=|\bonclick\s*=)",
    re.IGNORECASE,
)


def _scan_unsafe_payload(obj: Any, path: str = "root") -> Optional[str]:
    if isinstance(obj, str):
        m = _UNSAFE_PAYLOAD_RE.search(obj)
        if m:
            return f"在 {path} 中检测到不允许的脚本或表达式片段（{m.group(0)}），已拦截。"
        return None
    if isinstance(obj, list):
        for idx, item in enumerate(obj[:500]):
            err = _scan_unsafe_payload(item, f"{path}[{idx}]")
            if err:
                return err
        return None
    if isinstance(obj, dict):
        for k, v in obj.items():
            err_k = _scan_unsafe_payload(str(k), f"{path}.key({k})")
            if err_k:
                return err_k
            err_v = _scan_unsafe_payload(v, f"{path}.{k}")
            if err_v:
                return err_v
        return None
    return None


def build_declarative_echarts_option(
    *,
    chart_type: str,
    title: str,
    subtitle: str = "",
    data: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """根据白名单图表类型构建纯声明式 ECharts JSON Option（严禁内嵌 JS 函数）。"""
    ctype = (chart_type or "").strip().lower()
    if ctype not in _ALLOWED_CHART_TYPES:
        raise ValueError(f"不支持的图表类型 '{chart_type}'，仅允许：{sorted(_ALLOWED_CHART_TYPES)}")
    payload = data if isinstance(data, dict) else {}
    err = _scan_unsafe_payload({"title": title, "subtitle": subtitle, "data": payload})
    if err:
        raise ValueError(err)

    base_title = {
        "text": str(title or "经营分析图表")[:80],
        "subtext": str(subtitle or "")[:120],
        "left": "left",
        "textStyle": {"fontSize": 14, "fontWeight": 600, "color": "#1f2329"},
        "subtextStyle": {"fontSize": 11, "color": "#64748b"},
    }

    if ctype in ("bar", "line"):
        categories = [str(x)[:40] for x in (payload.get("categories") or payload.get("x") or [])][:60]
        raw_series = payload.get("series") or []
        if not raw_series and isinstance(payload.get("values"), list):
            raw_series = [{"name": payload.get("series_name") or "数值", "data": payload.get("values")}]
        series = []
        for s in raw_series[:8]:
            if not isinstance(s, dict):
                continue
            vals = [v if isinstance(v, (int, float)) or v is None else 0 for v in (s.get("data") or [])][:60]
            item: Dict[str, Any] = {
                "name": str(s.get("name") or "指标")[:40],
                "type": ctype,
                "data": vals,
                "smooth": ctype == "line",
            }
            if ctype == "bar":
                item["barMaxWidth"] = 36
            series.append(item)
        return {
            "title": base_title,
            "tooltip": {"trigger": "axis"},
            "legend": {"top": 36, "left": "left"},
            "grid": {"top": 72, "left": 48, "right": 24, "bottom": 36, "containLabel": True},
            "xAxis": {"type": "category", "data": categories},
            "yAxis": {"type": "value", "name": str(payload.get("y_unit") or "")[:16]},
            "series": series,
        }

    if ctype == "pie":
        raw_items = payload.get("items") or payload.get("data") or []
        pie_data = []
        for it in raw_items[:30]:
            if isinstance(it, dict) and "name" in it:
                val = it.get("value")
                pie_data.append({"name": str(it["name"])[:40], "value": float(val) if isinstance(val, (int, float)) else 0})
        return {
            "title": base_title,
            "tooltip": {"trigger": "item"},
            "legend": {"bottom": 4, "left": "center"},
            "series": [{
                "name": str(title or "占比")[:40],
                "type": "pie",
                "radius": ["38%", "66%"],
                "center": ["50%", "52%"],
                "data": pie_data,
            }],
        }

    if ctype == "scatter":
        raw_points = payload.get("points") or payload.get("data") or []
        pts = []
        for pt in raw_points[:120]:
            if isinstance(pt, (list, tuple)) and len(pt) >= 2:
                pts.append([pt[0], pt[1], str(pt[2])[:40] if len(pt) > 2 else ""])
            elif isinstance(pt, dict):
                pts.append({"value": [pt.get("x", 0), pt.get("y", 0)], "name": str(pt.get("name") or "")[:40]})
        return {
            "title": base_title,
            "tooltip": {"trigger": "item"},
            "grid": {"top": 64, "left": 48, "right": 24, "bottom": 36, "containLabel": True},
            "xAxis": {"type": "value", "name": str(payload.get("x_label") or "")[:24]},
            "yAxis": {"type": "value", "name": str(payload.get("y_label") or "")[:24]},
            "series": [{"type": "scatter", "symbolSize": 12, "data": pts}],
        }

    if ctype == "sankey":
        nodes = [{"name": str(n.get("name") if isinstance(n, dict) else n)[:40]} for n in (payload.get("nodes") or [])[:60]]
        links = []
        for lk in (payload.get("links") or [])[:120]:
            if isinstance(lk, dict) and lk.get("source") and lk.get("target"):
                links.append({
                    "source": str(lk["source"])[:40],
                    "target": str(lk["target"])[:40],
                    "value": float(lk.get("value") or 0),
                })
        return {
            "title": base_title,
            "tooltip": {"trigger": "item"},
            "series": [{"type": "sankey", "top": 56, "data": nodes, "links": links, "emphasis": {"focus": "adjacency"}}],
        }

    g_nodes = []
    for n in (payload.get("nodes") or [])[:80]:
        if isinstance(n, dict):
            g_nodes.append({
                "id": str(n.get("id") or n.get("name") or "")[:40],
                "name": str(n.get("name") or n.get("label") or n.get("id") or "")[:40],
                "symbolSize": int(n.get("symbolSize") or 24),
            })
    g_links = []
    for lk in (payload.get("links") or payload.get("edges") or [])[:160]:
        if isinstance(lk, dict) and lk.get("source") and lk.get("target"):
            g_links.append({
                "source": str(lk["source"])[:40],
                "target": str(lk["target"])[:40],
                "value": str(lk.get("label") or lk.get("value") or "")[:30],
            })
    return {
        "title": base_title,
        "tooltip": {"trigger": "item"},
        "series": [{
            "type": "graph",
            "layout": "force",
            "roam": True,
            "top": 56,
            "data": g_nodes,
            "links": g_links,
            "label": {"show": True, "fontSize": 11},
            "force": {"repulsion": 220, "edgeLength": [60, 110]},
        }],
    }


class InvestigationToolRegistry:
    """自主深度调查 Agent 使用的 7 个通用只读与结构化渲染工具注册表。"""

    def __init__(
        self,
        queries: AnalyticsQuery,
        graph_kg: Optional["GraphKGService"] = None,
        cases: Optional["RiskCaseService"] = None,
    ) -> None:
        self.queries = queries
        self.graph_kg = graph_kg
        self.cases = cases
        self._handlers: Dict[str, Callable[..., Any]] = {
            "get_semantic_catalog": self._get_semantic_catalog,
            "calculate_project_metrics": self._calculate_project_metrics,
            "query_sql_readonly": self._query_sql_readonly,
            "query_cypher_readonly": self._query_cypher_readonly,
            "get_source_evidence": self._get_source_evidence,
            "search_policy": self._search_policy,
            "render_analysis": self._render_analysis,
        }

    def _allowed_project_ids(self, access_context: Optional[AccessContext]) -> Optional[Set[int]]:
        ctx = access_context or DEFAULT_FULL_ACCESS
        if ctx.is_full_access:
            return None
        if ctx.allowed_project_ids is not None:
            return set(ctx.allowed_project_ids)
        with self.queries.db.read_session() as conn:
            resolved = resolve_project_ids_for_scope(
                conn,
                role=ctx.role,
                display_name=ctx.display_name,
                allowed_branches=ctx.allowed_branches,
                explicit_project_ids=ctx.allowed_project_ids,
            )
            return set(resolved) if resolved is not None else None

    def _check_project_access(self, project_id: int, access_context: Optional[AccessContext]) -> None:
        allowed = self._allowed_project_ids(access_context)
        if allowed is not None and int(project_id) not in allowed:
            raise AccessDeniedError(f"当前权限范围无权访问项目 ID={project_id}。")

    @staticmethod
    def _strip_noise_dict(obj: Dict[str, Any], *, max_str_len: int = 240) -> Dict[str, Any]:
        """剔除空值/冗余审计字段并截断超长文本，减少无效 Token 消耗。"""
        out: Dict[str, Any] = {}
        for k, v in obj.items():
            if v is None or v == "" or v == [] or v == {}:
                continue
            if k in ("created_at", "updated_at", "import_batch_id", "is_voided", "raw_payload_json"):
                continue
            if isinstance(v, str) and len(v) > max_str_len:
                out[k] = v[:max_str_len] + "…"
            else:
                out[k] = v
        return out

    @classmethod
    def _slim_project_detail(cls, d: Dict[str, Any], pid: int) -> Dict[str, Any]:
        """精简单项目核算输出：移除 findings 中每条约 13KB 的 flow_attribution 与冗余完整项，保留全部权威指标。"""
        raw_proj = d.get("project") or {}
        slim_proj = cls._strip_noise_dict(dict(raw_proj), max_str_len=200)
        slim_proj["id"] = raw_proj.get("id", pid)

        raw_metrics = dict(d.get("metrics") or {})
        slim_metrics: Dict[str, Any] = {}
        for mk, mv in raw_metrics.items():
            if mv is None or mv == "" or mv == [] or mv == {}:
                continue
            if mk == "cost_structure_variance" and isinstance(mv, list):
                slim_metrics[mk] = [
                    {
                        k: item.get(k)
                        for k in ("code", "category", "budget", "actual", "variance", "variance_pct", "is_overrun")
                        if item.get(k) is not None
                    }
                    for item in mv
                    if isinstance(item, dict)
                ]
            elif mk == "receivable" and isinstance(mv, dict):
                rec_copy = {k: v for k, v in mv.items() if k not in ("nodes", "items") and v is not None and v != ""}
                rec_fields = (
                    "milestone", "name", "planned_date", "due_date", "planned_amount", "amount",
                    "received_amount", "unpaid_amount", "overdue_amount", "overdue_days",
                    "overdue_months", "status", "supervision_level",
                )
                for list_key in ("nodes", "items"):
                    if isinstance(mv.get(list_key), list):
                        rec_copy[list_key] = [
                            {
                                k: n.get(k)
                                for k in rec_fields
                                if n.get(k) is not None and n.get(k) != ""
                            }
                            for n in mv[list_key][:12]
                            if isinstance(n, dict)
                        ]
                slim_metrics[mk] = rec_copy
            elif mk == "schedule" and isinstance(mv, dict):
                sch_copy = {k: v for k, v in mv.items() if k != "milestones" and v is not None and v != ""}
                if isinstance(mv.get("milestones"), list):
                    sch_copy["milestones"] = [
                        {
                            k: ms.get(k)
                            for k in ("name", "planned_date", "actual_date", "status", "delay_days", "verified")
                            if ms.get(k) is not None and ms.get(k) != ""
                        }
                        for ms in mv["milestones"][:12]
                        if isinstance(ms, dict)
                    ]
                slim_metrics[mk] = sch_copy
            else:
                slim_metrics[mk] = mv

        _sev_rank = {"红": 0, "高": 0, "橙": 1, "中": 1, "黄": 2, "低": 2, "蓝": 3}
        raw_findings = [f for f in (d.get("findings") or []) if isinstance(f, dict)]
        raw_findings.sort(
            key=lambda f: _sev_rank.get(str(f.get("alert_level") or f.get("severity") or "").strip(), 4)
        )
        slim_findings: List[Dict[str, Any]] = []
        for f in raw_findings[:16]:
            item: Dict[str, Any] = {}
            for fk in (
                "rule_id", "code", "category", "alert_level", "severity", "title",
                "fact", "summary", "policy_clause", "citation", "impact_amount",
                "owner", "stage_key", "stage_name", "suggestion",
            ):
                val = f.get(fk)
                if val is not None and val != "":
                    item[fk] = val[:160] + "…" if isinstance(val, str) and len(val) > 160 else val
            fa = f.get("flow_attribution")
            if isinstance(fa, dict):
                act = fa.get("activity") if isinstance(fa.get("activity"), dict) else {}
                act_code = act.get("code") or fa.get("activity_code") or ""
                act_name = act.get("name") or fa.get("activity_name") or ""
                if act_code or act_name:
                    item["flow_activity"] = f"{act_code} {act_name}".strip()
            slim_findings.append(item)

        _dc_done_statuses = {"已确认", "不适用", "完整", "已补齐", "通过", "complete", "ok"}
        raw_dc = d.get("data_completeness") or {}
        slim_dc: Dict[str, Any] = {}
        if isinstance(raw_dc, dict):
            for k, v in raw_dc.items():
                if k in ("items", "dimensions", "checks") and isinstance(v, list):
                    incomplete: List[Dict[str, Any]] = []
                    for it in v:
                        if not isinstance(it, dict):
                            continue
                        if str(it.get("status") or "").strip() in _dc_done_statuses:
                            continue
                        proj_it = {
                            dk: (it[dk][:120] + "…" if isinstance(it[dk], str) and len(it[dk]) > 120 else it[dk])
                            for dk in ("key", "name", "status", "responsible_dept", "remediation_hint")
                            if it.get(dk) is not None and it.get(dk) != ""
                        }
                        incomplete.append(proj_it or cls._strip_noise_dict(it, max_str_len=120))
                    slim_dc[k] = incomplete
                    slim_dc["complete_items_count"] = max(0, len(v) - len(incomplete))
                elif v is not None and v != "":
                    slim_dc[k] = v

        raw_gaps = d.get("data_gaps") or []
        slim_gaps = [
            cls._strip_noise_dict(g, max_str_len=160) if isinstance(g, dict) else str(g)[:160]
            for g in raw_gaps[:20]
        ]

        raw_settle = d.get("settlement")
        slim_settle = cls._strip_noise_dict(dict(raw_settle), max_str_len=200) if isinstance(raw_settle, dict) else raw_settle

        return {
            "scope": "project",
            "project": slim_proj,
            "metrics": slim_metrics,
            "settlement": slim_settle,
            "findings": slim_findings,
            "data_gaps": slim_gaps,
            "data_completeness": slim_dc,
            "links": {
                "overview": f"#/projects/{pid}/overview",
                "ledger": f"#/projects/{pid}/ledger",
                "process": f"#/projects/{pid}/process",
                "issues": f"#/projects/{pid}/issues",
                "settlement": f"#/projects/{pid}/settlement",
            },
        }

    def build_compact_project_packet(
        self,
        project_id: int,
        *,
        access_context: Optional[AccessContext] = None,
    ) -> Dict[str, Any]:
        """单项目 0-Token 后端预取数据包：一次性汇总确定性指标、精简原始凭据与 Neo4j 语义摘要。"""
        pid = int(project_id)
        ctx = access_context or DEFAULT_FULL_ACCESS
        self._check_project_access(pid, ctx)
        proj_metrics = self._calculate_project_metrics(scope="project", project_id=pid, access_context=ctx)
        src_ev = self._get_source_evidence(project_id=pid, evidence_kind="all", limit=4, access_context=ctx)
        compact_ev = {
            k: v
            for k, v in (src_ev.get("evidence") or {}).items()
            if k not in ("settlement", "entity_links") and isinstance(v, dict) and int(v.get("count") or 0) > 0
        }
        packet: Dict[str, Any] = {
            "prefetched": True,
            "project": proj_metrics.get("project"),
            "metrics": proj_metrics.get("metrics"),
            "settlement": proj_metrics.get("settlement"),
            "findings": proj_metrics.get("findings") or [],
            "data_gaps": proj_metrics.get("data_gaps") or [],
            "data_completeness": proj_metrics.get("data_completeness") or {},
            "source_evidence": compact_ev,
            "links": proj_metrics.get("links") or {},
        }
        if self.graph_kg and self.graph_kg.client.enabled and ctx.is_full_access:
            try:
                fresh = self.graph_kg.get_sync_freshness()
                if not fresh.get("in_sync"):
                    packet["graph_blocked"] = True
                    packet["graph_sync_state"] = fresh.get("sync_state")
                    packet["graph_diffs"] = fresh.get("diffs") or []
                else:
                    gev = self.graph_kg.build_project_semantic_evidence(pid)
                    if isinstance(gev, dict):
                        packet["graph_summary"] = {
                            k: v
                            for k, v in gev.items()
                            if k in ("project_node", "rule_alerts", "upstream_root_causes", "downstream_impacts", "cross_project_links")
                            and v
                        }
            except Exception as exc:
                packet["graph_blocked"] = True
                packet["graph_sync_state"] = "failed"
                packet["graph_diffs"] = [str(exc)]
        return packet

    def _get_semantic_catalog(
        self,
        section: str = "all",
        keyword: str = "",
        tables: Optional[List[str]] = None,
        compact: bool = False,
        *,
        access_context: Optional[AccessContext] = None,
    ) -> Dict[str, Any]:
        sec = (section or "all").strip().lower()
        kw = (keyword or "").strip().lower()
        requested_tables = {str(t).strip().lower() for t in (tables or []) if str(t).strip()}
        out: Dict[str, Any] = {"section": sec}

        if sec in ("all", "sql"):
            table_items: List[Dict[str, Any]] = []
            skip_tables = {
                "system_meta", "investigation_audit_logs", "proactive_configs",
                "proactive_tasks", "proactive_findings", "investigation_reports",
                "ai_triage_reports", "compiled_ontology_rules",
            }
            with self.queries.db.read_session() as conn:
                t_rows = conn.execute(
                    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
                ).fetchall()
                for tr in t_rows:
                    tname = str(tr["name"])
                    if tname in skip_tables:
                        continue
                    if requested_tables and tname.lower() not in requested_tables:
                        continue
                    desc = _TABLE_DESCRIPTIONS.get(tname, "")
                    if compact and not requested_tables:
                        if kw and kw not in f"{tname} {desc}".lower():
                            continue
                        table_items.append({"table": tname, "description": desc})
                        continue
                    cols = [
                        str(c["name"])
                        for c in conn.execute(f"PRAGMA table_info({tname})").fetchall()
                        if str(c["name"]) not in ("created_at", "updated_at")
                    ]
                    if kw and not requested_tables:
                        hay = f"{tname} {desc} " + " ".join(cols)
                        if kw not in hay.lower():
                            continue
                    table_items.append(
                        {
                            "table": tname,
                            "description": desc,
                            "columns": cols,
                        }
                    )
            out["sql_schema"] = {
                "dialect": "SQLite3 (read-only)",
                "enums": {
                    "cost_and_cash_ledger.entry_type": list(LEDGER_CATEGORIES_BY_TYPE.keys()),
                    "projects.business_type": list(BUSINESS_TYPES),
                    "projects.scale_level": list(SCALE_LEVELS),
                    "projects.branch": list(BRANCHES),
                    "projects.status": list(PROJECT_STATUSES),
                },
                "units_and_null_rules": {
                    "amount_unit_in_db": "元（展示折算万元保留2位小数）",
                    "void_filter_tables": [
                        "cost_and_cash_ledger",
                        "labor_allocations",
                        "process_settlements",
                        "change_and_risk_records",
                        "invoice_trackings",
                    ],
                    "null_semantics": "缺失指标保持 null，严禁用 0 替代。",
                },
                "query_rules": [
                    f"过滤 is_voided=0；entry_type 枚举：{_LEDGER_ENTRY_TYPES_TEXT}",
                    "权威毛利率/EAC/逾期督办等级以 calculate_project_metrics 为准，勿用裸 SQL 重算",
                ],
                "tables": table_items,
                "on_demand_filtered": bool(requested_tables),
            }

        if sec in ("all", "graph"):
            graph_status: Dict[str, Any] = {"enabled": False, "connected": False}
            if self.graph_kg and self.graph_kg.client.enabled:
                try:
                    st = self.graph_kg.get_status()
                    graph_status = {
                        "enabled": bool(st.get("enabled")),
                        "connected": bool(st.get("connected")),
                        "sync_state": st.get("sync_state"),
                        "in_sync": st.get("in_sync"),
                        "node_counts": st.get("node_counts") or {},
                        "total_relationships": st.get("total_relationships") or 0,
                    }
                except Exception as exc:
                    graph_status = {"enabled": True, "connected": False, "error": str(exc)}
            out["graph_schema"] = {
                "status": graph_status,
                **_GRAPH_STATIC_SCHEMA,
                "cypher_rules": [
                    "仅支持只读 MATCH/OPTIONAL MATCH/WHERE/WITH/RETURN，禁止写语句和 CALL 过程调用",
                    "变长路径必须带明确上限且不超过 6 跳（如 [:NEXT_STEP*1..4]）",
                    "当项目 eac_reliable=false 时，Project 节点的 eac_cost/estimated_margin_rate 为 null，请勿视作 0",
                    "明细流水/工时/历史快照在 SQLite 中，请用 query_sql_readonly 查明细，用 query_cypher_readonly 查跨环节/制度/附件/字段血缘关联",
                ],
            }

        if sec in ("all", "metrics"):
            out["authoritative_metrics"] = {
                "data_statuses_7": list(DATA_STATUSES),
                "risk_lifecycle_statuses_9": list(RISK_LIFECYCLE_STATUSES),
                "mandatory_tool": "calculate_project_metrics",
                "rules_summary": [
                    "五口径毛利（原始计划/当前批准目标/预计完工EAC/财务账面/最终决算）及四算十节点必须以 calculate_project_metrics 为准",
                    "筛选项目群时，calculate_project_metrics(scope='portfolio', filters=...) 的 kpi 严格按筛选后且有权限的项目聚合；零匹配返回 0 与 null",
                    "跨期对比（同比/环比/双时点）调用 calculate_project_metrics(scope='period_comparison')，缺上期或分母为 0 时明确返回 null 与原因",
                    "回款三层口径（经营事实：合同应收/到期未收/未满月逾期/满月逾期；逾期风险等级；第49条自然月督办等级）严禁将未满月逾期表述为回款正常",
                    "缺 ETC 时不输出确定 EAC 与预计毛利率（已决算或实际成本已超合同额除外），不得用 0 替代缺失数据",
                    "批准调增目标成本基线属于基线调整而非经营改善，须同时对照原始基线 v1 与当前批准基线 vN",
                ],
                "metric_definitions": [
                    {
                        "name": "estimated_margin_rate_pct (预计完工毛利率 EAC)",
                        "definition": "(合同额 - 预计完工总成本 EAC) / 合同额 × 100%",
                        "unit": "%",
                        "scope": "单项目或筛选后项目群加权汇总",
                        "formula_source": "calculate_project_metrics -> kpi.weighted_estimated_margin_rate_pct / metrics.estimated_margin_rate",
                        "time_dimension": "截止日累计（as_of）",
                        "reliability_condition": "仅当 eac_reliable=true（已填报有效 ETC、已决算或实际成本已超合同额）时有效；否则为 null",
                        "common_misuses": "缺 ETC 时禁止将 null 当作 0% 或用实际成本替代完工总成本",
                    },
                    {
                        "name": "target_margin_rate_pct (目标毛利率)",
                        "definition": "(合同额 - 当前批准目标成本) / 合同额 × 100%",
                        "unit": "%",
                        "scope": "单项目或项目群加权汇总",
                        "formula_source": "calculate_project_metrics -> metrics.target_margin_rate / kpi.weighted_target_margin_rate_pct",
                        "time_dimension": "当前批准基线（须与原始基线 v1 对照防预算掩盖）",
                        "reliability_condition": "合同额 > 0 且存在有效基线",
                        "common_misuses": "不可只看当前目标成本而忽略调增基线掩盖超支（budget_masking）",
                    },
                    {
                        "name": "overall_collection_rate_pct (累计回款率)",
                        "definition": "累计已收款 / 累计合同额 × 100%",
                        "unit": "%",
                        "scope": "单项目或筛选后项目群（同口径分子分母）",
                        "formula_source": "calculate_project_metrics -> kpi.overall_collection_rate_pct / metrics.collection_rate_pct",
                        "time_dimension": "截止日累计（as_of）",
                        "reliability_condition": "合同额 > 0；仅统计 is_voided=0 且 entry_type='回款到账' 的流水",
                        "common_misuses": "未开票或已开票未回款不可计入已回款；近3个月无回款需结合付款节点到期日判断",
                    },
                    {
                        "name": "overdue_amount (逾期未收金额与第49条督办等级)",
                        "definition": "已到期未回款金额，区分未满月逾期与满月及以上逾期（含自然月逾期月数）",
                        "unit": "元（展示折算万元）",
                        "scope": "单项目付款节点及项目群汇总",
                        "formula_source": "calculate_project_metrics -> receivable.total_overdue_amount / overdue_under_1m_amount / supervision_level",
                        "time_dimension": "截止日（as_of）相对计划到期日",
                        "reliability_condition": "依赖 baseline_plans.payment_plan_json 中的计划回款节点",
                        "common_misuses": "严禁将未满月逾期表述为回款正常；缺付款计划节点时不代表无回款约束",
                    },
                    {
                        "name": "actual_cost (累计实际成本)",
                        "definition": "is_voided=0 且 entry_type='实际成本' 的累计发生额（含人工/分包/采购/差旅/税费等）",
                        "unit": "元（展示折算万元）",
                        "scope": "单项目或按期间切片",
                        "formula_source": "calculate_project_metrics / cost_and_cash_ledger(is_voided=0, entry_type='实际成本')",
                        "time_dimension": "累计或按 occurred_date 区间切片（如近3个月增量）",
                        "reliability_condition": "需核对是否包含未核销/待入账流水或重复导入",
                        "common_misuses": "不可误用成本发生枚举；不可遗漏 is_voided=0 过滤",
                    },
                ],
            }

        if sec in ("all", "policy_overview"):
            ontology = load_ontology()
            policy_dir = _resolve_policy_dir()
            out["policy_overview"] = {
                "rule_count": len(ontology.rules),
                "attachment_count": len(POLICY_ATTACHMENTS),
                "policy_dir": str(policy_dir),
                "policy_dir_exists": policy_dir.is_dir(),
                "attachments": [{"no": a["no"], "code": a["code"], "name": a["name"]} for a in POLICY_ATTACHMENTS],
            }

        return out

    def _filter_rows_by_access(self, rows: List[Dict[str, Any]], allowed_ids: Optional[Set[int]]) -> List[Dict[str, Any]]:
        if allowed_ids is None:
            return rows
        return [r for r in rows if int(r["project"]["id"]) in allowed_ids]

    def _calculate_project_metrics(
        self,
        scope: str = "portfolio",
        project_id: Optional[int] = None,
        project_ids: Optional[List[int]] = None,
        include_sections: Optional[List[str]] = None,
        as_of: str = "",
        compare_as_of: str = "",
        filters: Optional[Dict[str, Any]] = None,
        include_company_benchmark: bool = False,
        target_year: Optional[int] = None,
        *,
        access_context: Optional[AccessContext] = None,
    ) -> Dict[str, Any]:
        sc = (scope or "portfolio").strip().lower()
        as_of_date = _parse_as_of(as_of)
        flt = filters if isinstance(filters, dict) else {}
        ctx = access_context or DEFAULT_FULL_ACCESS
        allowed_ids = self._allowed_project_ids(ctx)

        if sc == "portfolio":
            rows = self.queries.list_projects(
                business_type=str(flt.get("business_type") or ""),
                scale_level=str(flt.get("scale_level") or ""),
                branch=str(flt.get("branch") or ""),
                status=str(flt.get("status") or ""),
                alert_level=str(flt.get("alert_level") or ""),
                keyword=str(flt.get("keyword") or ""),
                as_of=as_of_date,
            )
            rows = self._filter_rows_by_access(rows, allowed_ids)
            filtered_kpi = compute_portfolio_kpi(rows, as_of=as_of_date)

            projects = []
            for item in rows:
                p = item["project"]
                m = item["metrics"]
                rec = m.get("receivable") or {}
                sch = m.get("schedule") or {}
                eac_rel = bool(m.get("eac_reliable"))
                projects.append(
                    {
                        "id": p["id"],
                        "project_code": p.get("project_code"),
                        "name": p["name"],
                        "customer_name": p.get("customer_name"),
                        "business_type": p.get("business_type"),
                        "scale_level": p.get("scale_level"),
                        "branch": p.get("branch"),
                        "status": p.get("status"),
                        "project_manager": p.get("project_manager"),
                        "contract_amount": m.get("contract_amount"),
                        "original_target_cost": m.get("original_target_cost"),
                        "target_cost": m.get("target_cost"),
                        "actual_cost": m.get("actual_cost"),
                        "eac_cost": m.get("eac_cost") if eac_rel else None,
                        "eac_reliable": eac_rel,
                        "eac_overrun_pct": m.get("eac_overrun_pct") if eac_rel else None,
                        "target_margin_rate": m.get("target_margin_rate"),
                        "estimated_margin_rate": m.get("estimated_margin_rate_nullable") if not eac_rel else m.get("estimated_margin_rate"),
                        "estimated_margin_rate_nullable": m.get("estimated_margin_rate_nullable"),
                        "received_amount": m.get("received_amount"),
                        "due_unpaid_amount": rec.get("due_unpaid_amount", rec.get("total_overdue_amount", 0.0)),
                        "overdue_amount_1m_plus": rec.get("total_overdue_amount", 0.0),
                        "overdue_under_1m_amount": rec.get("overdue_under_1m_amount", 0.0),
                        "max_overdue_months": rec.get("max_overdue_months", 0.0),
                        "receivable_fact_status": rec.get("receivable_fact_status"),
                        "supervision_level": rec.get("supervision_level"),
                        "net_cash_flow": m.get("net_cash_flow"),
                        "schedule_alert_level": sch.get("alert_level"),
                        "delay_ratio_pct": sch.get("delay_ratio_pct", 0.0),
                        "overall_alert_level": m.get("overall_alert_level"),
                        "top_overrun_category": m.get("top_overrun_category"),
                        "data_gaps_count": len(item.get("data_gaps") or []),
                        "link": f"#/projects/{p['id']}/overview",
                    }
                )

            result: Dict[str, Any] = {
                "scope": "portfolio",
                "as_of_date": filtered_kpi.get("as_of_date"),
                "applied_filters": {k: v for k, v in flt.items() if v},
                "kpi": filtered_kpi,
                "project_count": len(projects),
                "projects": projects,
            }
            # 零样本时不附带全公司基准，避免无效跨范围查数
            if include_company_benchmark and ctx.is_full_access and len(projects) > 0:
                all_rows = self.queries.list_projects(as_of=as_of_date)
                result["company_benchmark_kpi"] = compute_portfolio_kpi(all_rows, as_of=as_of_date)
            return result

        if sc == "batch_projects":
            raw_pids = [int(x) for x in (project_ids or []) if str(x).isdigit()]
            if not raw_pids and project_id is not None:
                raw_pids = [int(project_id)]
            if raw_pids:
                for pid in raw_pids:
                    self._check_project_access(pid, ctx)
                target_pids = list(dict.fromkeys(raw_pids))
            else:
                rows = self._filter_rows_by_access(
                    self.queries.list_projects(
                        business_type=str(flt.get("business_type") or ""),
                        scale_level=str(flt.get("scale_level") or ""),
                        branch=str(flt.get("branch") or ""),
                        status=str(flt.get("status") or ""),
                        alert_level=str(flt.get("alert_level") or ""),
                        keyword=str(flt.get("keyword") or ""),
                        as_of=as_of_date,
                    ),
                    allowed_ids,
                )
                target_pids = [int(r["project"]["id"]) for r in rows]

            secs = {str(s).strip().lower() for s in (include_sections or ["metrics"]) if str(s).strip()}
            items: List[Dict[str, Any]] = []
            for pid in target_pids[:40]:
                try:
                    d = self.queries.get_project_detail(pid, as_of=as_of_date)
                except KeyError:
                    continue
                entry: Dict[str, Any] = {
                    "project_id": pid,
                    "project": {
                        "id": d["project"]["id"],
                        "project_code": d["project"].get("project_code"),
                        "name": d["project"].get("name"),
                        "business_type": d["project"].get("business_type"),
                        "branch": d["project"].get("branch"),
                        "status": d["project"].get("status"),
                        "project_manager": d["project"].get("project_manager"),
                    },
                    "links": {
                        "overview": f"#/projects/{pid}/overview",
                        "ledger": f"#/projects/{pid}/ledger",
                        "issues": f"#/projects/{pid}/issues",
                        "settlement": f"#/projects/{pid}/settlement",
                    },
                }
                if "metrics" in secs:
                    entry["metrics"] = d["metrics"]
                if "snapshots" in secs:
                    entry["snapshots"] = self.queries.get_project_snapshots_and_diff(pid)
                if "cost_trace" in secs:
                    entry["cost_trace"] = self.queries.get_project_cost_trace(pid, as_of=as_of_date)
                if "profit_bridge" in secs:
                    entry["profit_bridge"] = self.queries.get_project_profit_bridge(pid)
                if "completeness" in secs:
                    entry["data_completeness"] = d.get("data_completeness") or {}
                    entry["data_gaps"] = d.get("data_gaps") or []
                items.append(entry)
            return {
                "scope": "batch_projects",
                "as_of_date": (as_of_date or date.today()).isoformat(),
                "applied_filters": {k: v for k, v in flt.items() if v},
                "project_count": len(items),
                "projects": items,
            }

        if sc == "snapshot_trend":
            import json as _json

            ref_date = as_of_date or date.today()
            yr = int(target_year) if target_year else ref_date.year
            raw_pids = [int(x) for x in (project_ids or []) if str(x).isdigit()]
            if raw_pids:
                for pid in raw_pids:
                    self._check_project_access(pid, ctx)
                matched_rows = [
                    r for r in self._filter_rows_by_access(self.queries.list_projects(as_of=as_of_date), allowed_ids)
                    if int(r["project"]["id"]) in set(raw_pids)
                ]
            else:
                matched_rows = self._filter_rows_by_access(
                    self.queries.list_projects(
                        business_type=str(flt.get("business_type") or ""),
                        scale_level=str(flt.get("scale_level") or ""),
                        branch=str(flt.get("branch") or ""),
                        status=str(flt.get("status") or ""),
                        alert_level=str(flt.get("alert_level") or ""),
                        keyword=str(flt.get("keyword") or ""),
                        as_of=as_of_date,
                    ),
                    allowed_ids,
                )

            scoped_pids = [int(r["project"]["id"]) for r in matched_rows]
            proj_meta_by_id = {int(r["project"]["id"]): r for r in matched_rows}
            if not scoped_pids:
                return {
                    "scope": "snapshot_trend",
                    "target_year": yr,
                    "applied_filters": {k: v for k, v in flt.items() if v},
                    "matched_project_count": 0,
                    "comparable_project_count": 0,
                    "missing_snapshot_project_count": 0,
                    "intra_year_available": False,
                    "yoy_available": False,
                    "yoy_unavailable_reason": "当前筛选范围内匹配 0 个项目，无法进行跨期或同比分析。",
                    "projects": [],
                }

            yr_start = f"{yr:04d}-01-01"
            yr_end = min(ref_date.isoformat(), f"{yr:04d}-12-31") if as_of_date else f"{yr:04d}-12-31"
            prev_yr_end = f"{yr - 1:04d}-12-31"
            ph = ",".join("?" for _ in scoped_pids)

            with self.queries.db.read_session() as conn:
                snap_rows = conn.execute(
                    f"""
                    SELECT project_id, snapshot_date, metrics_json
                    FROM project_snapshots
                    WHERE project_id IN ({ph}) AND snapshot_date >= ? AND snapshot_date <= ?
                    ORDER BY project_id ASC, snapshot_date ASC, id ASC
                    """,
                    (*scoped_pids, yr_start, yr_end),
                ).fetchall()
                prior_snap_cnt = int(
                    conn.execute(
                        f"SELECT COUNT(*) AS cnt FROM project_snapshots WHERE project_id IN ({ph}) AND snapshot_date <= ?",
                        (*scoped_pids, prev_yr_end),
                    ).fetchone()["cnt"]
                )
                prior_ledger_cnt = int(
                    conn.execute(
                        f"SELECT COUNT(*) AS cnt FROM cost_and_cash_ledger WHERE project_id IN ({ph}) AND is_voided = 0 AND occurred_date <= ?",
                        (*scoped_pids, prev_yr_end),
                    ).fetchone()["cnt"]
                )

            snaps_by_pid: Dict[int, List[Dict[str, Any]]] = {pid: [] for pid in scoped_pids}
            for sr in snap_rows:
                pid = int(sr["project_id"])
                try:
                    m_obj = _json.loads(sr["metrics_json"] or "{}")
                except Exception:
                    m_obj = {}
                snaps_by_pid.setdefault(pid, []).append(
                    {"snapshot_date": str(sr["snapshot_date"]), "metrics": m_obj}
                )

            def _snap_margin(m_obj: Dict[str, Any]) -> Optional[float]:
                if m_obj.get("eac_reliable") is False:
                    return m_obj.get("estimated_margin_rate_nullable")
                val = m_obj.get("estimated_margin_rate")
                return float(val) if isinstance(val, (int, float)) else None

            project_trends: List[Dict[str, Any]] = []
            declined_cnt = 0
            flat_cnt = 0
            increased_cnt = 0
            missing_cnt = 0
            w_start_num = 0.0
            w_end_num = 0.0
            w_den = 0.0
            start_dates: List[str] = []
            end_dates: List[str] = []

            for pid in scoped_pids:
                p_snaps = snaps_by_pid.get(pid) or []
                p_info = proj_meta_by_id[pid]["project"]
                cur_m = proj_meta_by_id[pid]["metrics"]
                if len(p_snaps) < 2:
                    missing_cnt += 1
                    project_trends.append(
                        {
                            "project_id": pid,
                            "project_code": p_info.get("project_code"),
                            "name": p_info.get("name"),
                            "business_type": p_info.get("business_type"),
                            "comparable": False,
                            "snapshot_count": len(p_snaps),
                            "reason": "年内可比快照不足 2 期",
                            "link": f"#/projects/{pid}/overview",
                        }
                    )
                    continue

                first_s = p_snaps[0]
                last_s = p_snaps[-1]
                fm = first_s["metrics"]
                lm = last_s["metrics"]
                start_dates.append(first_s["snapshot_date"])
                end_dates.append(last_s["snapshot_date"])

                s_margin = _snap_margin(fm)
                e_margin = _snap_margin(lm)
                t_margin = lm.get("target_margin_rate")
                if not isinstance(t_margin, (int, float)):
                    t_margin = cur_m.get("target_margin_rate")

                margin_delta = round(e_margin - s_margin, 2) if (s_margin is not None and e_margin is not None) else None
                vs_target_pp = round(e_margin - float(t_margin), 2) if (e_margin is not None and isinstance(t_margin, (int, float))) else None

                etc_vals = [
                    round(float(s["metrics"]["etc_cost"]), 2)
                    for s in p_snaps
                    if isinstance(s["metrics"].get("etc_cost"), (int, float))
                ]
                etc_changed: Optional[bool] = (len(set(etc_vals)) > 1) if len(etc_vals) >= 2 else None

                s_actual = fm.get("actual_cost")
                e_actual = lm.get("actual_cost")
                s_eac = fm.get("eac_cost")
                e_eac = lm.get("eac_cost")
                s_contract = fm.get("contract_amount")
                e_contract = lm.get("contract_amount")

                direction = "unknown"
                if margin_delta is not None:
                    if margin_delta < -0.01:
                        declined_cnt += 1
                        direction = "declined"
                    elif margin_delta > 0.01:
                        increased_cnt += 1
                        direction = "increased"
                    else:
                        flat_cnt += 1
                        direction = "flat"

                c_amt = float(e_contract or cur_m.get("contract_amount") or 0.0)
                if s_margin is not None and e_margin is not None and c_amt > 0:
                    w_start_num += c_amt * float(s_margin)
                    w_end_num += c_amt * float(e_margin)
                    w_den += c_amt

                project_trends.append(
                    {
                        "project_id": pid,
                        "project_code": p_info.get("project_code"),
                        "name": p_info.get("name"),
                        "business_type": p_info.get("business_type"),
                        "comparable": True,
                        "snapshot_count": len(p_snaps),
                        "start_date": first_s["snapshot_date"],
                        "end_date": last_s["snapshot_date"],
                        "start_margin_rate": s_margin,
                        "end_margin_rate": e_margin,
                        "margin_change_pp": margin_delta,
                        "target_margin_rate": float(t_margin) if isinstance(t_margin, (int, float)) else None,
                        "vs_target_pp": vs_target_pp,
                        "direction": direction,
                        "start_contract_amount": s_contract,
                        "end_contract_amount": e_contract,
                        "contract_amount_delta": _safe_diff(e_contract, s_contract),
                        "start_actual_cost": s_actual,
                        "end_actual_cost": e_actual,
                        "actual_cost_delta": _safe_diff(e_actual, s_actual),
                        "start_etc": fm.get("etc_cost"),
                        "end_etc": lm.get("etc_cost"),
                        "etc_changed": etc_changed,
                        "start_eac": s_eac,
                        "end_eac": e_eac,
                        "eac_delta": _safe_diff(e_eac, s_eac),
                        "link": f"#/projects/{pid}/overview",
                    }
                )

            comparable_cnt = len(scoped_pids) - missing_cnt
            etc_flags = [pt["etc_changed"] for pt in project_trends if pt.get("comparable") and pt.get("etc_changed") is not None]
            all_etc_constant = bool(etc_flags) and all(flag is False for flag in etc_flags)
            w_start = round(w_start_num / w_den, 2) if w_den > 0 else None
            w_end = round(w_end_num / w_den, 2) if w_den > 0 else None
            w_delta = round(w_end - w_start, 2) if (w_start is not None and w_end is not None) else None
            declined_ratio = round((declined_cnt / comparable_cnt) * 100.0, 2) if comparable_cnt > 0 else None

            yoy_available = prior_snap_cnt > 0 or prior_ledger_cnt > 0
            yoy_reason = (
                ""
                if yoy_available
                else f"当前范围项目缺少 {yr - 1} 年历史快照或流水记录，无法进行同比（仅支持年内可观察区间趋势对比）。"
            )
            obs_window = f"{min(start_dates)} ~ {max(end_dates)}" if start_dates and end_dates else ""

            return {
                "scope": "snapshot_trend",
                "target_year": yr,
                "observable_window": obs_window,
                "applied_filters": {k: v for k, v in flt.items() if v},
                "matched_project_count": len(scoped_pids),
                "comparable_project_count": comparable_cnt,
                "missing_snapshot_project_count": missing_cnt,
                "intra_year_available": comparable_cnt > 0,
                "declined_count": declined_cnt,
                "flat_count": flat_cnt,
                "increased_count": increased_cnt,
                "declined_ratio_pct": declined_ratio,
                "weighted_start_margin_pct": w_start,
                "weighted_end_margin_pct": w_end,
                "weighted_margin_change_pp": w_delta,
                "all_etc_constant": all_etc_constant,
                "yoy_available": yoy_available,
                "prior_year_snapshot_count": prior_snap_cnt,
                "prior_year_ledger_count": prior_ledger_cnt,
                "yoy_unavailable_reason": yoy_reason,
                "projects": project_trends,
            }

        if sc == "period_comparison":
            curr_date = as_of_date or date.today()
            prev_date = _parse_as_of(compare_as_of)
            if prev_date is None:
                # 默认同比：去年同日（处理闰年 2/29 -> 2/28）
                try:
                    prev_date = curr_date.replace(year=curr_date.year - 1)
                except ValueError:
                    prev_date = curr_date.replace(year=curr_date.year - 1, day=28)

            if project_id is not None:
                self._check_project_access(int(project_id), ctx)
            curr_rows = self._filter_rows_by_access(
                self.queries.list_projects(
                    business_type=str(flt.get("business_type") or ""),
                    scale_level=str(flt.get("scale_level") or ""),
                    branch=str(flt.get("branch") or ""),
                    status=str(flt.get("status") or ""),
                    alert_level=str(flt.get("alert_level") or ""),
                    keyword=str(flt.get("keyword") or ""),
                    as_of=curr_date,
                ),
                allowed_ids,
            )
            prev_rows = self._filter_rows_by_access(
                self.queries.list_projects(
                    business_type=str(flt.get("business_type") or ""),
                    scale_level=str(flt.get("scale_level") or ""),
                    branch=str(flt.get("branch") or ""),
                    status=str(flt.get("status") or ""),
                    alert_level=str(flt.get("alert_level") or ""),
                    keyword=str(flt.get("keyword") or ""),
                    as_of=prev_date,
                ),
                allowed_ids,
            )
            if project_id is not None:
                pid_int = int(project_id)
                curr_rows = [r for r in curr_rows if int(r["project"]["id"]) == pid_int]
                prev_rows = [r for r in prev_rows if int(r["project"]["id"]) == pid_int]
            curr_kpi = compute_portfolio_kpi(curr_rows, as_of=curr_date)
            prev_kpi = compute_portfolio_kpi(prev_rows, as_of=prev_date)

            # P0.1: 仅检查当前筛选且有权限项目集合内的上期历史快照/流水支撑，严禁全库查数
            scoped_pids = sorted({int(r["project"]["id"]) for r in curr_rows} | {int(r["project"]["id"]) for r in prev_rows})
            snap_cnt = 0
            ledger_cnt = 0
            prior_project_ids: Set[int] = set()
            if scoped_pids:
                ph = ",".join("?" for _ in scoped_pids)
                with self.queries.db.read_session() as conn:
                    snap_rows = conn.execute(
                        f"SELECT project_id, COUNT(*) AS cnt FROM project_snapshots WHERE project_id IN ({ph}) AND snapshot_date <= ? GROUP BY project_id",
                        (*scoped_pids, prev_date.isoformat()),
                    ).fetchall()
                    for sr in snap_rows:
                        snap_cnt += int(sr["cnt"])
                        prior_project_ids.add(int(sr["project_id"]))
                    ledger_rows_prior = conn.execute(
                        f"SELECT project_id, COUNT(*) AS cnt FROM cost_and_cash_ledger WHERE project_id IN ({ph}) AND is_voided = 0 AND occurred_date <= ? GROUP BY project_id",
                        (*scoped_pids, prev_date.isoformat()),
                    ).fetchall()
                    for lr in ledger_rows_prior:
                        ledger_cnt += int(lr["cnt"])
                        prior_project_ids.add(int(lr["project_id"]))
            comparable_sample_count = len(prior_project_ids & {int(r["project"]["id"]) for r in curr_rows})
            missing_prior_count = max(0, len(curr_rows) - comparable_sample_count)
            prior_has_history = (snap_cnt > 0 or ledger_cnt > 0) and prev_kpi["total_projects"] > 0 and comparable_sample_count > 0

            notes: List[str] = []
            if not prior_has_history:
                notes.append(
                    f"当前筛选范围内的项目在对比基准日 {prev_date.isoformat()} 之前缺少历史快照或流水记录，跨期变化率不可靠或无法计算，已标注为 null。"
                )
            elif missing_prior_count > 0:
                notes.append(
                    f"当前范围内共 {len(curr_rows)} 个项目，其中 {comparable_sample_count} 个具备上期历史数据，{missing_prior_count} 个缺少上期基线/流水。"
                )

            def _cmp(metric_key: str) -> Dict[str, Any]:
                cv = curr_kpi.get(metric_key)
                pv = prev_kpi.get(metric_key) if prior_has_history else None
                diff = _safe_diff(cv, pv)
                pct = _safe_pct_change(cv, pv)
                note = ""
                if not prior_has_history:
                    note = "缺少上期历史数据"
                elif pv is not None and abs(pv) < 1e-9:
                    note = "上期分母为0，不计算变化率"
                return {"current": cv, "previous": pv, "diff": diff, "change_pct": pct, "note": note}

            return {
                "scope": "period_comparison",
                "current_as_of": curr_date.isoformat(),
                "compare_as_of": prev_date.isoformat(),
                "time_window": f"{prev_date.isoformat()} -> {curr_date.isoformat()}",
                "margin_basis": "weighted_estimated_margin_rate_pct (EAC口径，仅覆盖eac_reliable=true项目)",
                "applied_filters": {k: v for k, v in flt.items() if v},
                "prior_period_available": prior_has_history,
                "comparable_sample_count": comparable_sample_count,
                "missing_prior_count": missing_prior_count,
                "prior_snapshot_count": snap_cnt,
                "prior_ledger_count": ledger_cnt,
                "notes": notes,
                "current_kpi": curr_kpi,
                "previous_kpi": prev_kpi if prior_has_history else None,
                "comparison": {
                    "total_projects": _cmp("total_projects"),
                    "total_contract_amount": _cmp("total_contract_amount"),
                    "total_actual_cost": _cmp("total_actual_cost"),
                    "total_received_amount": _cmp("total_received_amount"),
                    "total_overdue_amount": _cmp("total_overdue_amount"),
                    "weighted_estimated_margin_rate_pct": _cmp("weighted_estimated_margin_rate_pct"),
                    "weighted_target_margin_rate_pct": _cmp("weighted_target_margin_rate_pct"),
                    "overall_collection_rate_pct": _cmp("overall_collection_rate_pct"),
                },
            }

        if sc == "correlations":
            corr = self.queries.get_portfolio_correlations(as_of=as_of_date)
            if allowed_ids is not None:
                filtered_corr = dict(corr)
                for key in (
                    "shared_customer_risks",
                    "shared_manager_overload",
                    "systemic_cost_overruns",
                    "systemic_lifecycle_gaps",
                    "labor_allocation_anomalies",
                    "high_risk_inventory_projects",
                ):
                    if isinstance(filtered_corr.get(key), list):
                        next_groups = []
                        for g in filtered_corr[key]:
                            if isinstance(g.get("projects"), list):
                                projs = [p for p in g["projects"] if int(p.get("id") or p.get("project_id") or 0) in allowed_ids]
                                if projs:
                                    next_groups.append({**g, "projects": projs, "project_count": len(projs)})
                            else:
                                pid = g.get("project_id") or g.get("id")
                                if pid is not None and int(pid) in allowed_ids:
                                    next_groups.append(g)
                        filtered_corr[key] = next_groups
                return {
                    "scope": "correlations",
                    "restricted_scope": True,
                    **filtered_corr,
                }
            return {"scope": "correlations", **corr}

        if sc == "budget_masking":
            rows = self._filter_rows_by_access(self.queries.list_projects(as_of=as_of_date), allowed_ids)
            flagged = []
            for item in rows:
                p = item["project"]
                m = item["metrics"]
                orig_t = float(m.get("original_target_cost") or 0.0)
                curr_t = float(m.get("target_cost") or 0.0)
                actual = float(m.get("actual_cost") or 0.0)
                eac = float(m.get("eac_cost") or actual)
                exp = round(curr_t - orig_t, 2)
                if orig_t > 0 and exp > 1.0 and (actual > orig_t + 1.0 or eac > orig_t + 1.0 or m.get("baseline_adjusted")):
                    flagged.append(
                        {
                            "project_id": p["id"],
                            "project_code": p.get("project_code"),
                            "name": p["name"],
                            "original_target_cost": round(orig_t, 2),
                            "current_target_cost": round(curr_t, 2),
                            "baseline_expansion": exp,
                            "actual_cost": round(actual, 2),
                            "eac_cost": round(eac, 2) if m.get("eac_reliable") else None,
                            "vs_original_overrun": round(actual - orig_t, 2),
                            "vs_current_remaining": round(curr_t - actual, 2),
                            "link": f"#/projects/{p['id']}/ledger",
                        }
                    )
            return {"scope": "budget_masking", "count": len(flagged), "projects": flagged}

        if sc == "acceptance_risk":
            rows = self._filter_rows_by_access(self.queries.list_projects(as_of=as_of_date), allowed_ids)
            flagged = []
            for item in rows:
                p = item["project"]
                if p.get("status") in ("已关闭", "异常关闭", "商机筹备"):
                    continue
                sch = (item["metrics"].get("schedule") or {})
                delay_days = int(sch.get("max_milestone_delay_days") or 0)
                unverified = bool(sch.get("has_unverified_completions"))
                if delay_days > 0 or unverified or sch.get("alert_level") in ("红", "橙", "黄"):
                    flagged.append(
                        {
                            "project_id": p["id"],
                            "project_code": p.get("project_code"),
                            "name": p["name"],
                            "status": p.get("status"),
                            "schedule_alert_level": sch.get("alert_level"),
                            "max_milestone_delay_days": delay_days,
                            "has_unverified_completions": unverified,
                            "link": f"#/projects/{p['id']}/process",
                        }
                    )
            return {"scope": "acceptance_risk", "count": len(flagged), "projects": flagged}

        # 以下 scope 均需要 project_id，并执行项目级权限校验
        if project_id is None:
            return {"ok": False, "error": f"scope='{sc}' 必须提供有效的 project_id。"}
        pid = int(project_id)
        self._check_project_access(pid, ctx)

        if sc == "project":
            d = self.queries.get_project_detail(pid, as_of=as_of_date)
            return self._slim_project_detail(d, pid)
        if sc == "cost_trace":
            return {"scope": "cost_trace", **self.queries.get_project_cost_trace(pid, as_of=as_of_date)}
        if sc == "closeout":
            return {"scope": "closeout", **self.queries.get_project_closeout_check(pid, as_of=as_of_date)}
        if sc == "completeness":
            d = self.queries.get_project_detail(pid, as_of=as_of_date)
            return {
                "scope": "completeness",
                "project_id": pid,
                "project_name": (d.get("project") or {}).get("name"),
                "data_completeness": d.get("data_completeness") or {},
                "data_gaps": d.get("data_gaps") or [],
            }
        if sc == "profit_bridge":
            return {"scope": "profit_bridge", **self.queries.get_project_profit_bridge(pid)}
        if sc == "change_history":
            return {"scope": "change_history", **self.queries.get_project_snapshots_and_diff(pid)}

        return {"ok": False, "error": f"不支持的 scope：'{sc}'。"}

    def _query_sql_readonly(
        self,
        sql: str,
        reason: str = "",
        max_rows: int = 100,
        *,
        access_context: Optional[AccessContext] = None,
    ) -> Dict[str, Any]:
        ctx = access_context or DEFAULT_FULL_ACCESS
        allowed_ids = self._allowed_project_ids(ctx)
        try:
            res = execute_readonly_sql(
                self.queries.db.db_path,
                sql,
                max_rows=max_rows,
                timeout_sec=3.0,
                allowed_project_ids=sorted(allowed_ids) if allowed_ids is not None else None,
                restricted_fields=ctx.restricted_fields if ctx.restricted_fields else None,
            )
            if reason:
                res["reason"] = reason
            return res
        except SQLGuardError as exc:
            return {"ok": False, "error": str(exc), "reason": reason}

    def _query_cypher_readonly(
        self,
        cypher: str,
        reason: str = "",
        max_rows: int = 100,
        *,
        access_context: Optional[AccessContext] = None,
    ) -> Dict[str, Any]:
        ctx = access_context or DEFAULT_FULL_ACCESS
        if not self.graph_kg or not self.graph_kg.client.enabled:
            return {
                "ok": False,
                "enabled": False,
                "error": "Neo4j 知识图谱未启用或未配置 NEO4J_HTTP_URL。",
                "hint": "请改用 query_sql_readonly 查询 SQLite 业务表或调用 calculate_project_metrics 获取确定性指标。",
            }

        # 受限权限用户禁止执行任意动态 Cypher，防止绕过行级权限隔离
        if not ctx.is_full_access:
            return {
                "ok": False,
                "enabled": True,
                "permission_denied": True,
                "error": "当前用户处于受限权限范围，已禁止执行自由动态 Cypher 以防止跨项目数据越权。",
                "hint": "请改用受行级权限隔离的 query_sql_readonly 或 calculate_project_metrics 继续取证。",
            }

        read_client = getattr(self.graph_kg, "read_client", None) or self.graph_kg.client
        if not getattr(read_client.config, "allow_dynamic_cypher_on_community", True):
            edition_info = read_client.probe_edition() if hasattr(read_client, "probe_edition") else {}
            if edition_info.get("edition") == "community":
                return {
                    "ok": False,
                    "enabled": True,
                    "error": "当前 Neo4j 为社区版且管理员已禁用动态 Cypher（NEO4J_ALLOW_DYNAMIC_CYPHER_ON_COMMUNITY=false）。",
                    "hint": "请改用 query_sql_readonly 或 calculate_project_metrics，或启用 Neo4j 企业版 RBAC 只读账号。",
                }

        t0 = time.monotonic()
        try:
            # 图谱投影门禁：失步或同步失败时严禁参与关系查询及 AI 归因分析
            if hasattr(self.graph_kg, "get_sync_freshness"):
                fresh = self.graph_kg.get_sync_freshness()
                if not fresh.get("in_sync", False):
                    return {
                        "ok": False,
                        "enabled": True,
                        "graph_blocked": True,
                        "sync_state": fresh.get("sync_state"),
                        "diffs": fresh.get("diffs") or [],
                        "error": fresh.get("notice") or "Neo4j 图谱与 SQLite 事实源失步，已禁止参与归因查询。",
                        "hint": "图谱与 SQLite 失步，已禁止参与归因查询，请改用 query_sql_readonly 或 calculate_project_metrics。",
                    }
            cap = max(1, min(200, int(max_rows or 100)))
            rows = read_client.run_guarded_readonly_cypher(
                cypher,
                max_limit=cap,
                max_hops=6,
                timeout_sec=10,
            )
            return {
                "ok": True,
                "enabled": True,
                "row_count": len(rows),
                "max_rows": cap,
                "elapsed_ms": round((time.monotonic() - t0) * 1000, 1),
                "reason": reason,
                "rows": rows,
            }
        except Neo4jError as exc:
            return {
                "ok": False,
                "enabled": True,
                "error": str(exc),
                "hint": "请检查 Cypher 语法或安全护栏限制（禁写、禁 CALL、变长路径不超过6跳）；若图库不可达可改用 query_sql_readonly。",
            }
        except Exception as exc:
            return {
                "ok": False,
                "enabled": True,
                "error": f"图谱查询异常：{exc}",
                "hint": "可改用 query_sql_readonly 继续取证。",
            }

    def _get_source_evidence(
        self,
        project_id: Optional[int] = None,
        evidence_kind: str = "all",
        record_ids: Optional[List[int]] = None,
        limit: int = 30,
        *,
        access_context: Optional[AccessContext] = None,
    ) -> Dict[str, Any]:
        ctx = access_context or DEFAULT_FULL_ACCESS
        allowed_ids = self._allowed_project_ids(ctx)
        pid: Optional[int] = int(project_id) if project_id is not None else None
        if pid is not None:
            self._check_project_access(pid, ctx)

        kind = (evidence_kind or "all").strip().lower()
        lim = max(1, min(100, int(limit or 30)))
        id_filter = [int(x) for x in (record_ids or []) if str(x).isdigit()]

        table_specs: Dict[str, Dict[str, Any]] = {
            "contracts": {"table": "contracts", "void_col": False, "order": "id DESC", "group_cols": ["contract_type", "status"]},
            "ledger": {"table": "cost_and_cash_ledger", "void_col": True, "order": "occurred_date DESC, id DESC", "group_cols": ["entry_type", "accounting_status"]},
            "timesheets": {"table": "timesheet_entries", "void_col": False, "order": "work_date DESC, id DESC", "group_cols": ["review_status", "staff_type"]},
            "labor_allocations": {"table": "labor_allocations", "void_col": True, "order": "allocation_month DESC, id DESC", "group_cols": ["dual_signed"]},
            "changes_and_risks": {"table": "change_and_risk_records", "void_col": True, "order": "id DESC", "group_cols": ["record_type", "approval_status"]},
            "risk_cases": {"table": "risk_cases", "void_col": False, "order": "id DESC", "group_cols": ["case_status", "risk_status", "alert_level"]},
            "settlement": {"table": "settlement_and_closeout", "void_col": False, "order": "id DESC", "group_cols": ["settlement_status"]},
            "invoices": {"table": "invoice_trackings", "void_col": True, "order": "invoice_date DESC, id DESC", "group_cols": ["customer_flow_status"]},
            "evidence_items": {"table": "evidence_items", "void_col": False, "order": "id DESC", "group_cols": ["verification_status"]},
            "clues": {"table": "extracted_clues", "void_col": False, "order": "id DESC", "group_cols": ["clue_type", "review_status"]},
            "entity_links": {"table": "entity_links", "void_col": False, "order": "id DESC", "group_cols": ["rel_type"]},
        }

        target_kinds = list(table_specs.keys()) if kind == "all" else [kind]
        invalid = [k for k in target_kinds if k not in table_specs]
        if invalid:
            return {"ok": False, "error": f"不支持的 evidence_kind：{invalid}，可选值：{list(table_specs.keys()) + ['all']}"}
        if pid is None and kind == "all":
            return {"ok": False, "error": "查询全项目汇总证据时必须指定具体的 evidence_kind（如 risk_cases、ledger）。"}

        per_kind_limit = min(lim, 6) if kind == "all" else lim
        evidence: Dict[str, Any] = {}
        total_rows = 0
        total_available_rows = 0
        restricted = {f.lower() for f in ctx.restricted_fields}

        with self.queries.db.read_session() as conn:
            proj_dict: Optional[Dict[str, Any]] = None
            if pid is not None:
                proj = conn.execute(
                    "SELECT id, project_code, name, branch, project_manager, status FROM projects WHERE id = ?",
                    (pid,),
                ).fetchone()
                if not proj:
                    return {"ok": False, "error": f"未找到项目 ID {pid}。"}
                proj_dict = dict(proj)

            for k in target_kinds:
                spec = table_specs[k]
                tbl = spec["table"]
                clauses: List[str] = []
                params: List[Any] = []
                if pid is not None:
                    clauses.append("project_id = ?")
                    params.append(pid)
                elif allowed_ids is not None:
                    if not allowed_ids:
                        evidence[k] = {
                            "count": 0,
                            "total_count": 0,
                            "shown_count": 0,
                            "unshown_count": 0,
                            "group_summary": {},
                            "entry_link": _EVIDENCE_ROUTES[k](0) if pid else {"hash": "#/cases", "label": "全授权范围"},
                            "records": [],
                        }
                        continue
                    ph = ",".join("?" for _ in allowed_ids)
                    clauses.append(f"project_id IN ({ph})")
                    params.extend(sorted(allowed_ids))
                if spec["void_col"]:
                    clauses.append("is_voided = 0")
                if id_filter and kind != "all":
                    placeholders = ",".join("?" for _ in id_filter)
                    clauses.append(f"id IN ({placeholders})")
                    params.extend(id_filter)

                where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
                total_cnt = int(
                    conn.execute(f"SELECT COUNT(*) AS cnt FROM {tbl} {where_sql}", params).fetchone()["cnt"]
                )
                group_summary: Dict[str, Any] = {}
                for gcol in spec.get("group_cols") or []:
                    if gcol.lower() in restricted:
                        continue
                    g_rows = conn.execute(
                        f"SELECT COALESCE(NULLIF({gcol}, ''), '(空)') AS val, COUNT(*) AS cnt FROM {tbl} {where_sql} GROUP BY val ORDER BY cnt DESC",
                        params,
                    ).fetchall()
                    if g_rows:
                        group_summary[gcol] = {str(gr["val"]): int(gr["cnt"]) for gr in g_rows}

                sql = f"SELECT * FROM {tbl} {where_sql} ORDER BY {spec['order']} LIMIT ?"
                rows = []
                _rc_keep = (
                    "id", "case_no", "category", "alert_level", "priority", "title",
                    "case_status", "risk_status", "impact_amount", "owner", "due_date", "confirmed_fact",
                )
                for r in conn.execute(sql, [*params, per_kind_limit]).fetchall():
                    raw_row = dict(r)
                    if kind == "all" and k == "risk_cases":
                        raw_row = {rk: raw_row.get(rk) for rk in _rc_keep if raw_row.get(rk) is not None}
                        row_dict = self._strip_noise_dict(raw_row, max_str_len=140)
                    else:
                        row_dict = self._strip_noise_dict(raw_row, max_str_len=160 if kind == "all" else 200)
                    if restricted:
                        row_dict = {rk: rv for rk, rv in row_dict.items() if rk.lower() not in restricted}
                    rows.append(row_dict)
                route_info = _EVIDENCE_ROUTES[k](pid) if pid is not None else {"hash": "#/cases", "label": "授权范围明细"}
                if kind == "all" and not rows:
                    continue
                evidence[k] = {
                    "count": len(rows),
                    "total_count": total_cnt,
                    "shown_count": len(rows),
                    "unshown_count": max(0, total_cnt - len(rows)),
                    "group_summary": group_summary,
                    "entry_link": route_info,
                    "records": rows,
                }
                total_rows += len(rows)
                total_available_rows += total_cnt

        links = (
            {
                "overview": f"#/projects/{pid}/overview",
                "ledger": f"#/projects/{pid}/ledger",
                "process": f"#/projects/{pid}/process",
                "issues": f"#/projects/{pid}/issues",
                "settlement": f"#/projects/{pid}/settlement",
            }
            if pid is not None
            else {"cases": "#/cases", "projects": "#/projects"}
        )

        return {
            "ok": True,
            "project": proj_dict,
            "evidence_kind": kind,
            "total_records": total_rows,
            "total_available_records": total_available_rows,
            "unshown_records": max(0, total_available_rows - total_rows),
            "links": links,
            "evidence": evidence,
        }

    def _search_policy(
        self,
        keyword: str = "",
        attachment_no: int = 0,
        clause: str = "",
        *,
        access_context: Optional[AccessContext] = None,
    ) -> Dict[str, Any]:
        kw = (keyword or "").strip().lower()
        cl = (clause or "").strip().lower()
        att_no = int(attachment_no or 0)

        ontology = load_ontology()
        matched_rules: List[Dict[str, Any]] = []
        for rid, r in ontology.rules.items():
            name = str(r[1] or "")
            expr = str(r[2] or "")
            citation = str(r[3] or "")
            hay = f"{rid} {name} {expr} {citation}".lower()
            if cl and cl not in citation.lower() and cl not in expr.lower() and cl not in name.lower():
                continue
            if kw and kw not in hay:
                continue
            matched_rules.append(
                {
                    "source_type": "rule_summary",
                    "rule_id": rid,
                    "name": name,
                    "clause": citation,
                    "citation": citation,
                    "expression": expr,
                    "mandatory": bool(r[5]) if len(r) > 5 else True,
                }
            )

        matched_attachments = [
            {**a, "source_type": "attachment_desc"}
            for a in POLICY_ATTACHMENTS
            if (att_no == 0 or a["no"] == att_no)
            and (not kw or kw in f"{a['code']} {a['name']} {a['summary']}".lower())
        ]

        policy_dir = _resolve_policy_dir()
        digest_path = policy_dir / "项目管理制度梳理.md"
        official_md_path = policy_dir / "销售项目管理办法正式原文.md"
        official_pdf_path = policy_dir / "销售项目管理办法制度参考文件.pdf"

        missing_sources: List[str] = []
        warnings: List[str] = []
        doc_snippets: List[Dict[str, Any]] = []

        if not policy_dir.is_dir():
            missing_sources.append(f"制度文件目录不存在：{policy_dir}")
            warnings.append("未找到制度文件目录，请检查 PMP_POLICY_DIR 配置或镜像挂载。")
        else:
            if official_md_path.is_file():
                if kw or cl:
                    doc_snippets.extend(
                        _search_markdown_with_lines(
                            official_md_path,
                            source_type="official_text",
                            version="正式制度原文",
                            kw=kw,
                            cl=cl,
                            max_hits=6,
                        )
                    )
            elif official_pdf_path.is_file():
                warnings.append(
                    f"检测到正式制度 PDF（{official_pdf_path.name}），当前优先检索结构化梳理稿与规则摘要；如需逐字核对正式条款请查阅原 PDF。"
                )
            else:
                missing_sources.append("未找到正式制度原文文件（销售项目管理办法正式原文.md 或 销售项目管理办法制度参考文件.pdf）")

            if digest_path.is_file():
                if kw or cl:
                    doc_snippets.extend(
                        _search_markdown_with_lines(
                            digest_path,
                            source_type="policy_digest",
                            version="制度梳理稿",
                            kw=kw,
                            cl=cl,
                            max_hits=6,
                        )
                    )
            else:
                missing_sources.append(f"缺少制度梳理文件：{digest_path.name}")
                warnings.append(f"未找到 {digest_path.name}，本次仅返回规则摘要与附件说明。")

        return {
            "ok": True,
            "query": {"keyword": keyword, "attachment_no": att_no, "clause": clause},
            "policy_dir": str(policy_dir),
            "source_types_legend": {
                "official_text": "正式制度原文",
                "policy_digest": "制度梳理稿（辅助索引）",
                "rule_summary": "系统确定性规则摘要",
                "attachment_desc": "20份制度附件说明",
            },
            "missing_sources": missing_sources,
            "warnings": warnings,
            "matched_rules_count": len(matched_rules),
            "rules": matched_rules[:15],
            "attachments": matched_attachments[:20],
            "policy_doc_snippets": doc_snippets,
        }

    def _render_analysis(
        self,
        chart_type: str,
        title: str,
        data: Optional[Dict[str, Any]] = None,
        subtitle: str = "",
        evidence_refs: Optional[List[str]] = None,
        graph_paths: Optional[List[Dict[str, Any]]] = None,
        *,
        access_context: Optional[AccessContext] = None,
    ) -> Dict[str, Any]:
        refs = [str(x).strip() for x in (evidence_refs or []) if str(x).strip()][:20]
        if not refs:
            return {
                "ok": False,
                "error": "render_analysis 必须提供至少一条 evidence_refs（绑定已核实的证据或指标口径），禁止生成无依据图表。",
            }
        try:
            option = build_declarative_echarts_option(
                chart_type=chart_type,
                title=title,
                subtitle=subtitle,
                data=data,
            )
        except ValueError as exc:
            return {"ok": False, "error": str(exc)}

        clean_paths: List[Dict[str, Any]] = []
        for gp in (graph_paths or [])[:20]:
            if isinstance(gp, dict):
                err = _scan_unsafe_payload(gp, "graph_paths")
                if err:
                    return {"ok": False, "error": err}
                clean_paths.append(gp)

        return {
            "ok": True,
            "chart_type": (chart_type or "").strip().lower(),
            "title": str(title or "经营分析图表")[:80],
            "subtitle": str(subtitle or "")[:120],
            "echarts_option": option,
            "evidence_refs": refs,
            "graph_paths": clean_paths,
        }

    @staticmethod
    def summarize_step(tool_name: str, arguments: Dict[str, Any], result: Any, ok: bool) -> Dict[str, Any]:
        """将工具调用结果提炼为面向管理者的简洁进度描述（供 SSE 进度条实时展示）。"""
        reason = str((arguments or {}).get("reason") or "").strip()
        if not ok:
            err = result.get("error") if isinstance(result, dict) else str(result)
            return {
                "summary": f"{tool_name} 调用失败：{str(err)[:80]}",
                "row_count": None,
            }
        if not isinstance(result, dict):
            return {"summary": f"已执行 {tool_name}", "row_count": None}

        if result.get("ok") is False:
            return {
                "summary": f"{tool_name} 未取到数据：{str(result.get('error') or '')[:80]}",
                "row_count": 0,
            }

        if tool_name == "get_semantic_catalog":
            sec = result.get("section") or "all"
            t_cnt = len(((result.get("sql_schema") or {}).get("tables") or []))
            suffix = f"（{t_cnt} 张业务表与图谱口径）" if t_cnt else ""
            return {"summary": f"已查阅业务语义与数据字典 [{sec}]{suffix}", "row_count": t_cnt or None}

        if tool_name == "calculate_project_metrics":
            sc = result.get("scope") or "portfolio"
            if sc == "portfolio":
                cnt = int(result.get("project_count") or 0)
                return {"summary": f"已核算 {cnt} 个项目的权威经营指标与预警状态", "row_count": cnt}
            if sc == "batch_projects":
                cnt = int(result.get("project_count") or 0)
                return {"summary": f"已批量核算 {cnt} 个项目的全维指标与明细断面", "row_count": cnt}
            if sc == "snapshot_trend":
                comp = int(result.get("comparable_project_count") or 0)
                dec = int(result.get("declined_count") or 0)
                yoy = "可同比" if result.get("yoy_available") else "缺上年不可同比"
                return {"summary": f"已核算 {comp} 个项目快照趋势（下降 {dec} 个 · {yoy}）", "row_count": comp}
            if sc == "period_comparison":
                return {
                    "summary": f"已执行跨期对比（{result.get('current_as_of')} vs {result.get('compare_as_of')}）",
                    "row_count": int((result.get("current_kpi") or {}).get("total_projects") or 0),
                }
            if sc == "project":
                pname = ((result.get("project") or {}).get("name") or f"项目#{arguments.get('project_id')}")
                return {"summary": f"已核算「{pname}」全维经营指标与数据完整性", "row_count": 1}
            return {"summary": f"已执行确定性口径核算 [{sc}]", "row_count": result.get("count")}

        if tool_name == "query_sql_readonly":
            rc = int(result.get("row_count") or 0)
            trunc = "（已截断）" if result.get("truncated") else ""
            desc = f"：{reason}" if reason else ""
            return {"summary": f"已查询 SQLite 台账{desc}（返回 {rc} 行{trunc}）", "row_count": rc}

        if tool_name == "query_cypher_readonly":
            rc = int(result.get("row_count") or 0)
            desc = f"：{reason}" if reason else ""
            return {"summary": f"已探索 Neo4j 知识图谱{desc}（返回 {rc} 条结果）", "row_count": rc}

        if tool_name == "get_source_evidence":
            proj_obj = result.get("project") or {}
            pname = proj_obj.get("name") or ("授权范围" if arguments.get("project_id") is None else f"项目#{arguments.get('project_id')}")
            rc = int(result.get("total_records") or 0)
            tot = int(result.get("total_available_records") or rc)
            kind = result.get("evidence_kind") or "all"
            cov = f"{rc}/{tot}" if tot > rc else f"{rc}"
            return {"summary": f"已调取「{pname}」原始凭据 [{kind}]（展示/总计 {cov} 条记录）", "row_count": tot}

        if tool_name == "search_policy":
            rc = int(result.get("matched_rules_count") or 0)
            sn = len(result.get("policy_doc_snippets") or [])
            return {"summary": f"已检索《销售项目管理办法》（命中 {rc} 条规则、{sn} 处正文）", "row_count": rc}

        if tool_name == "render_analysis":
            return {"summary": f"已生成结构化分析图表「{result.get('title') or ''}」（{result.get('chart_type')}）", "row_count": len(result.get("evidence_refs") or [])}

        return {"summary": f"已完成 {tool_name}", "row_count": None}

    @staticmethod
    def tool_schemas() -> List[Dict[str, Any]]:
        return [
            {
                "type": "function",
                "function": {
                    "name": "get_semantic_catalog",
                    "description": "查询系统业务语义字典：包含 SQLite 业务表结构、真实枚举值、Neo4j 知识图谱节点/关系 Schema、权威指标口径约束及 20 份制度附件概览。写 SQL 或 Cypher 前请先调用此工具确认表名、列名与枚举值。",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "section": {
                                "type": "string",
                                "enum": ["all", "sql", "graph", "metrics", "policy_overview"],
                                "description": "要查阅的目录区块，默认 all",
                            },
                            "keyword": {
                                "type": "string",
                                "description": "可选过滤关键词，如 ledger、timesheet、contract",
                            },
                            "tables": {
                                "type": "array",
                                "items": {"type": "string"},
                                "description": "按需指定只查看哪些表结构（避免返回全库 29 张表）",
                            },
                            "compact": {
                                "type": "boolean",
                                "description": "是否仅返回表名与一句话简介，默认 false",
                            },
                        },
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "calculate_project_metrics",
                    "description": "调用后端确定性财务与风控规则引擎，获取权威经营指标（五口径毛利、四算联动、EAC、三层回款逾期口径、7态数据状态、18维完整性、关闭合规校验、预算掩盖排查、跨项目关联、批量项目与快照趋势）。所有财务/预警数字必须以此工具为准，严禁用裸 SQL 自算毛利率或逾期督办等级。",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "scope": {
                                "type": "string",
                                "enum": [
                                    "portfolio",
                                    "period_comparison",
                                    "snapshot_trend",
                                    "batch_projects",
                                    "project",
                                    "cost_trace",
                                    "closeout",
                                    "completeness",
                                    "profit_bridge",
                                    "change_history",
                                    "correlations",
                                    "budget_masking",
                                    "acceptance_risk",
                                ],
                                "description": "核算范围；查全局/筛选项目群用 portfolio，查同项目年内快照趋势及同比可用性用 snapshot_trend，批量多项目核算用 batch_projects，查跨期双时点用 period_comparison，查单项目用 project/cost_trace/closeout/completeness/profit_bridge/change_history",
                            },
                            "project_id": {
                                "type": "integer",
                                "description": "单项目核算时必填的项目 ID",
                            },
                            "project_ids": {
                                "type": "array",
                                "items": {"type": "integer"},
                                "description": "batch_projects 或 snapshot_trend 时的项目 ID 列表",
                            },
                            "include_sections": {
                                "type": "array",
                                "items": {"type": "string"},
                                "description": "batch_projects 时可选附带的明细断面：metrics, snapshots, cost_trace, profit_bridge, completeness",
                            },
                            "as_of": {
                                "type": "string",
                                "description": "可选统计截止日 YYYY-MM-DD（用于历史时点回溯）",
                            },
                            "compare_as_of": {
                                "type": "string",
                                "description": "scope=period_comparison 时的对比基准日 YYYY-MM-DD（默认同比去年同日）",
                            },
                            "filters": {
                                "type": "object",
                                "description": "scope=portfolio/period_comparison/snapshot_trend/batch_projects 时的可选筛选条件：business_type, scale_level, branch, status, alert_level, keyword",
                            },
                            "include_company_benchmark": {
                                "type": "boolean",
                                "description": "scope=portfolio 且有筛选条件时，是否同时附带全公司基准 KPI，默认 false",
                            },
                        },
                        "required": ["scope"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "query_sql_readonly",
                    "description": "执行受控只读 SQLite SQL 查询（仅支持单条 SELECT/WITH，自动行级权限隔离、超时与行数限制）。适合做时间切片对比、近 N 个月新增成本/回款统计、分项明细聚合、人员工时排查、历史快照对比与跨表关联。",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "sql": {
                                "type": "string",
                                "description": "单条只读 SQLite SELECT/WITH 查询语句（注意过滤 is_voided = 0）",
                            },
                            "reason": {
                                "type": "string",
                                "description": "用一句话说明本步 SQL 查询的调查目的（会展示给管理者）",
                            },
                            "max_rows": {
                                "type": "integer",
                                "minimum": 1,
                                "maximum": 200,
                                "description": "最大返回行数，默认 100，上限 200",
                            },
                        },
                        "required": ["sql", "reason"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "query_cypher_readonly",
                    "description": "执行受控只读 Neo4j Cypher 查询（禁写、禁 CALL、变长路径最多 6 跳、自动 LIMIT）。适合探索项目与流程活动节点、制度条款、字段血缘、附件及跨流程上下游的图谱关系。",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "cypher": {
                                "type": "string",
                                "description": "单条只读 Cypher 查询语句（必须含 RETURN）",
                            },
                            "reason": {
                                "type": "string",
                                "description": "用一句话说明本步图谱探索的调查目的",
                            },
                            "max_rows": {
                                "type": "integer",
                                "minimum": 1,
                                "maximum": 200,
                                "description": "最大返回行数，默认 100，上限 200",
                            },
                        },
                        "required": ["cypher", "reason"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "get_source_evidence",
                    "description": "按项目 ID 回查原始业务台账、合同、工时、人工分摊、变更/风险、整改工单、发票、凭据与线索原文，并返回前端可点击深链。",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "project_id": {"type": "integer", "description": "项目 ID"},
                            "evidence_kind": {
                                "type": "string",
                                "enum": [
                                    "all",
                                    "contracts",
                                    "ledger",
                                    "timesheets",
                                    "labor_allocations",
                                    "changes_and_risks",
                                    "risk_cases",
                                    "settlement",
                                    "invoices",
                                    "evidence_items",
                                    "clues",
                                    "entity_links",
                                ],
                                "description": "证据类型，默认 all",
                            },
                            "record_ids": {
                                "type": "array",
                                "items": {"type": "integer"},
                                "description": "可选指定记录 ID 列表",
                            },
                            "limit": {"type": "integer", "minimum": 1, "maximum": 100},
                        },
                        "required": [],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "search_policy",
                    "description": "检索《销售项目管理办法》制度条款、规则原文与 20 份附件定义，明确区分正式制度原文、制度梳理稿、规则摘要与附件说明。",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "keyword": {"type": "string", "description": "检索关键词，如 逾期、变更、分包借款、毛利率、决算"},
                            "attachment_no": {"type": "integer", "minimum": 0, "maximum": 20, "description": "附件编号 1~20"},
                            "clause": {"type": "string", "description": "条款编号关键词，如 第37条、第49条"},
                        },
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "render_analysis",
                    "description": "生成受控声明式 ECharts 图表并绑定已核实的证据来源与图谱路径。仅支持 bar/line/scatter/pie/sankey/graph，严禁包含任何脚本或 JS 函数。",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "chart_type": {
                                "type": "string",
                                "enum": ["bar", "line", "scatter", "pie", "sankey", "graph"],
                                "description": "允许的图表类型",
                            },
                            "title": {"type": "string", "description": "图表标题"},
                            "subtitle": {"type": "string", "description": "可选副标题（如统计范围与口径）"},
                            "data": {"type": "object", "description": "纯结构化图表数据（如 categories/series, items, points, nodes/links）"},
                            "evidence_refs": {
                                "type": "array",
                                "items": {"type": "string"},
                                "description": "必填：绑定的证据来源或指标口径说明",
                            },
                            "graph_paths": {
                                "type": "array",
                                "items": {"type": "object"},
                                "description": "可选：本次调查使用的图谱路径节点/关系，供前端联动高亮",
                            },
                        },
                        "required": ["chart_type", "title", "data", "evidence_refs"],
                    },
                },
            },
        ]

    def execute(
        self,
        name: str,
        arguments: Dict[str, Any],
        *,
        access_context: Optional[AccessContext] = None,
    ) -> Any:
        if name not in self._handlers:
            raise KeyError(f"未注册的深度调查原语工具：{name}")
        return self._handlers[name](**(arguments or {}), access_context=access_context)
