"""参数化经营分析技能集（9 个确定性业务 Skill + 1 个内联 9 表 Schema 的只读 SQL 兜底）。"""

from __future__ import annotations

from collections import defaultdict
from datetime import date
from typing import TYPE_CHECKING, Any, Callable, Dict, List, Optional, Set, Tuple

from pmp.ai.sql_guard import SQLGuardError, execute_readonly_sql
from pmp.application.access_control import AccessContext, AccessDeniedError, DEFAULT_FULL_ACCESS
from pmp.application.analytics.dashboard import compute_portfolio_kpi
from pmp.application.analytics_query import AnalyticsQuery
from pmp.domain.config import BUSINESS_TYPES, BUSINESS_TYPE_SYNONYMS, RECEIVABLE_OVERDUE_MONTH_TIERS
from pmp.domain.rules import _parse_date

if TYPE_CHECKING:
    from pmp.ai.investigation_tools import InvestigationToolRegistry
    from pmp.application.risk_case_service import RiskCaseService


_CORE_SCHEMA_HINT = (
    "仅当上面 9 个业务工具无法覆盖的特殊交叉统计时使用。只允许单条只读 SELECT/WITH；"
    "流水表必带 is_voided = 0；金额单位均为【元】。核心表及关键列：\n"
    "1) projects(id, project_code, name, customer_name, branch, business_type, scale_level, status, "
    "project_manager, contract_amount, bid_budget, target_margin_rate, formal_initiation_date, contract_signed_date, data_as_of)\n"
    "2) baseline_plans(id, project_id, version, is_current, total_target_cost, etc_cost, milestones_json, payment_plan_json)\n"
    "3) contracts(id, project_id, contract_no, contract_type['主合同'|'补充协议'|'分包合同'], title, counterparty, amount, signed_date, status)\n"
    "4) cost_and_cash_ledger(id, project_id, entry_type['实际成本'|'现金支出'|'收入确认'|'开票记录'|'回款到账'|'分包借款'|'借款冲抵'], "
    "category, amount, occurred_date, payment_milestone, counterparty, voucher_no, amount_scope['transaction'|'cumulative'], accounting_status, is_voided)\n"
    "5) labor_allocations(id, project_id, allocation_month, employee_name, role_name, staff_type, hours, person_days, allocated_amount, dual_signed, is_voided)\n"
    "6) timesheet_entries(id, project_id, employee_name, staff_type, work_date, hours, review_status, allocated_cost, settled_to_ledger)\n"
    "7) invoice_trackings(id, project_id, invoice_no, payment_milestone, invoice_date, amount, customer_flow_status, follow_up_owner, is_voided)\n"
    "8) process_settlements(id, project_id, stage_name, settlement_period, submitted_amount, approved_amount, deducted_amount, settlement_date, is_voided)\n"
    "9) settlement_and_closeout(project_id, pre_acceptance_status, pre_acceptance_date, final_acceptance_status, final_acceptance_date, settlement_status, settlement_completed_date, final_cost, closed_at)\n"
    "10) project_snapshots(project_id, snapshot_date, metrics_json) / risk_cases(id, case_no, project_id, category, alert_level, title, case_status, owner, due_date, impact_amount)"
)


def _parse_as_of_date(as_of: str) -> Optional[date]:
    raw = str(as_of or "").strip()
    if not raw:
        return None
    parsed = _parse_date(raw)
    if parsed is None:
        raise ValueError(f"统计截止日格式无效：{raw}，应为 YYYY-MM-DD。")
    return parsed


def _canonical_btype(raw: str) -> str:
    txt = str(raw or "").strip()
    if not txt:
        return ""
    if txt in BUSINESS_TYPES:
        return txt
    return BUSINESS_TYPE_SYNONYMS.get(txt, txt)


class AnalysisSkillRegistry:
    """参数化经营分析技能注册与统一分发器。"""

    def __init__(
        self,
        queries: AnalyticsQuery,
        *,
        cases: Optional["RiskCaseService"] = None,
        investigation_tools: Optional["InvestigationToolRegistry"] = None,
    ) -> None:
        self.queries = queries
        self.cases = cases
        self.investigation_tools = investigation_tools
        self._handlers: Dict[str, Callable[..., Dict[str, Any]]] = {
            "query_projects": self._query_projects,
            "get_project_diagnosis": self._get_project_diagnosis,
            "query_cost_and_overrun": self._query_cost_and_overrun,
            "query_receivables_and_invoices": self._query_receivables_and_invoices,
            "query_commercial_funnel": self._query_commercial_funnel,
            "query_labor_and_schedule": self._query_labor_and_schedule,
            "query_trends_and_cashflow": self._query_trends_and_cashflow,
            "query_cross_project_risks": self._query_cross_project_risks,
            "search_policy": self._search_policy,
            "query_sql_readonly": self._query_sql_readonly,
        }

    # ------------------------------------------------------------------
    # 权限与范围辅助
    # ------------------------------------------------------------------

    def _allowed_ids(self, access_context: Optional[AccessContext]) -> Optional[Set[int]]:
        if self.investigation_tools is not None:
            return self.investigation_tools._allowed_project_ids(access_context)
        ctx = access_context or DEFAULT_FULL_ACCESS
        if ctx.is_full_access:
            return None
        return set(int(x) for x in (ctx.allowed_project_ids or ()))

    def _check_pid_access(self, project_id: int, access_context: Optional[AccessContext]) -> None:
        allowed = self._allowed_ids(access_context)
        if allowed is not None and int(project_id) not in allowed:
            raise AccessDeniedError(f"当前权限范围无权访问项目 ID={project_id}。")

    def _authorized_summaries(
        self,
        access_context: Optional[AccessContext],
        *,
        as_of: Optional[date] = None,
    ) -> Tuple[List[Dict[str, Any]], Optional[Set[int]]]:
        allowed = self._allowed_ids(access_context)
        rows = self.queries.list_projects(as_of=as_of)
        if allowed is not None:
            rows = [r for r in rows if int(r["project"]["id"]) in allowed]
        return rows, allowed

    @staticmethod
    def _filter_summaries(
        rows: List[Dict[str, Any]],
        *,
        project_id: Optional[int] = None,
        branch: str = "",
        business_type: str = "",
        project_manager: str = "",
        customer: str = "",
        scale_level: str = "",
        status: str = "",
        alert_level: str = "",
        keyword: str = "",
    ) -> List[Dict[str, Any]]:
        btype = _canonical_btype(business_type)
        br = str(branch or "").strip()
        pm = str(project_manager or "").strip().lower()
        cust = str(customer or "").strip().lower()
        sc = str(scale_level or "").strip()
        st = str(status or "").strip()
        al = str(alert_level or "").strip().replace("灯", "")
        kw = str(keyword or "").strip().lower()

        out: List[Dict[str, Any]] = []
        for r in rows:
            p = r["project"]
            m = r["metrics"]
            if project_id is not None and int(p["id"]) != int(project_id):
                continue
            if br and br not in str(p.get("branch") or ""):
                continue
            if btype and str(p.get("business_type") or "") != btype:
                continue
            if pm and pm not in str(p.get("project_manager") or "").lower():
                continue
            if cust and cust not in str(p.get("customer_name") or "").lower():
                continue
            if sc and str(p.get("scale_level") or "") != sc:
                continue
            if st and str(p.get("status") or "") != st:
                continue
            if al and str(m.get("overall_alert_level") or "") != al:
                continue
            if kw:
                hay = " ".join(
                    str(p.get(k) or "")
                    for k in ("project_code", "name", "customer_name", "project_manager", "branch", "business_type")
                ).lower()
                if kw not in hay:
                    continue
            out.append(r)
        return out

    def _scoped_project_ids(
        self,
        access_context: Optional[AccessContext],
        *,
        project_id: Optional[int] = None,
    ) -> Tuple[List[int], Dict[int, Dict[str, Any]]]:
        if project_id is not None:
            self._check_pid_access(int(project_id), access_context)
        rows, _ = self._authorized_summaries(access_context)
        if project_id is not None:
            rows = [r for r in rows if int(r["project"]["id"]) == int(project_id)]
        by_id = {int(r["project"]["id"]): r for r in rows}
        return list(by_id.keys()), by_id

    # ------------------------------------------------------------------
    # 10 个参数化 Skill 实现
    # ------------------------------------------------------------------

    def _query_projects(
        self,
        branch: str = "",
        business_type: str = "",
        project_manager: str = "",
        customer: str = "",
        scale_level: str = "",
        status: str = "",
        alert_level: str = "",
        keyword: str = "",
        as_of: str = "",
        *,
        access_context: Optional[AccessContext] = None,
    ) -> Dict[str, Any]:
        as_of_date = _parse_as_of_date(as_of)
        all_auth, _ = self._authorized_summaries(access_context, as_of=as_of_date)
        matched = self._filter_summaries(
            all_auth,
            branch=branch,
            business_type=business_type,
            project_manager=project_manager,
            customer=customer,
            scale_level=scale_level,
            status=status,
            alert_level=alert_level,
            keyword=keyword,
        )
        kpi = compute_portfolio_kpi(matched, as_of=as_of_date)
        compact = []
        for r in matched:
            p = r["project"]
            m = r["metrics"]
            lc = r.get("process_lifecycle") or {}
            prog_latest = (lc.get("progression") or {}).get("latest_stage") or {}
            cur_stage = lc.get("current_stage") or {}
            rec = m.get("receivable") or {}
            compact.append(
                {
                    "project_id": p["id"],
                    "project_code": p.get("project_code") or "待编号",
                    "name": p["name"],
                    "link": f"#/projects/{p['id']}/overview",
                    "customer_name": p.get("customer_name") or "",
                    "project_manager": p.get("project_manager") or "",
                    "branch": p.get("branch") or "",
                    "business_type": p.get("business_type") or "",
                    "scale_level": p.get("scale_level") or "",
                    "status": p.get("status") or "",
                    "alert_level": m.get("overall_alert_level") or "未评估",
                    "contract_amount": m.get("contract_amount") or 0.0,
                    "target_cost": m.get("target_cost") or 0.0,
                    "actual_cost": m.get("actual_cost") or 0.0,
                    "eac_cost": m.get("eac_cost") if m.get("eac_reliable") else None,
                    "target_margin_rate": m.get("target_margin_rate"),
                    "estimated_margin_rate": m.get("estimated_margin_rate") if m.get("estimated_margin_reliable") else None,
                    "received_amount": m.get("received_amount") or 0.0,
                    "overdue_amount": rec.get("total_overdue_amount") or 0.0,
                    "due_unpaid_amount": rec.get("due_unpaid_amount", rec.get("total_overdue_amount", 0.0)),
                    "current_stage": f"{prog_latest['stage_id']} {prog_latest['name']}" if prog_latest else f"{cur_stage.get('key', '')} {cur_stage.get('name', '')}".strip(),
                }
            )
        return {
            "ok": True,
            "matched_count": len(compact),
            "authorized_total": len(all_auth),
            "as_of_date": kpi.get("as_of_date"),
            "kpi": kpi,
            "projects": compact[:40],
            "omitted_count": max(0, len(compact) - 40),
        }

    def _get_project_diagnosis(
        self,
        project_id: Optional[int] = None,
        project_code_or_name: str = "",
        as_of: str = "",
        *,
        access_context: Optional[AccessContext] = None,
    ) -> Dict[str, Any]:
        as_of_date = _parse_as_of_date(as_of)
        pid: Optional[int] = int(project_id) if project_id is not None else None
        if pid is not None:
            self._check_pid_access(pid, access_context)
        else:
            needle = str(project_code_or_name or "").strip().lower()
            if not needle:
                return {"ok": False, "error": "请提供 project_id 或 project_code_or_name。"}
            all_auth, _ = self._authorized_summaries(access_context, as_of=as_of_date)
            hit = next(
                (
                    r for r in all_auth
                    if needle in str(r["project"].get("project_code") or "").lower()
                    or needle in str(r["project"].get("name") or "").lower()
                ),
                None,
            )
            if not hit:
                return {"ok": False, "error": f"授权范围内未找到匹配「{project_code_or_name}」的项目。"}
            pid = int(hit["project"]["id"])

        detail = self.queries.get_project_detail(pid, as_of=as_of_date)
        bridge = self.queries.get_project_profit_bridge(pid, as_of=as_of_date)
        p = detail["project"]
        m = detail["metrics"]
        lc = detail.get("process_lifecycle") or {}
        prog = lc.get("progression") or {}
        findings = [
            {
                "title": f.get("title"),
                "alert_level": f.get("alert_level"),
                "risk_type": f.get("risk_type"),
                "impact_amount": f.get("impact_amount"),
                "fact": f.get("fact"),
                "policy_clause": f.get("policy_clause"),
            }
            for f in (detail.get("findings") or [])[:10]
        ]
        open_cases: List[Dict[str, Any]] = []
        if self.cases is not None:
            try:
                case_res = self.cases.list_cases(project_id=pid, as_of=as_of_date)
                open_cases = [
                    {
                        "case_no": c.get("case_no"),
                        "title": c.get("title"),
                        "alert_level": c.get("alert_level"),
                        "case_status": c.get("case_status"),
                        "owner": c.get("owner") or "待认领",
                        "due_date": c.get("due_date") or "",
                        "impact_label": c.get("impact_label") or "",
                    }
                    for c in (case_res.get("items") or [])
                    if c.get("case_status") != "已办结"
                ][:12]
            except Exception:
                open_cases = []

        return {
            "ok": True,
            "project": {
                "id": p["id"],
                "project_code": p.get("project_code"),
                "name": p["name"],
                "link": f"#/projects/{p['id']}/overview",
                "customer_name": p.get("customer_name"),
                "branch": p.get("branch"),
                "business_type": p.get("business_type"),
                "scale_level": p.get("scale_level"),
                "project_manager": p.get("project_manager"),
                "status": p.get("status"),
            },
            "metrics": {
                "as_of_date": m.get("as_of_date"),
                "overall_alert_level": m.get("overall_alert_level"),
                "contract_amount": m.get("contract_amount"),
                "target_cost": m.get("target_cost"),
                "actual_cost": m.get("actual_cost"),
                "etc_cost": m.get("etc_cost"),
                "eac_cost": m.get("eac_cost"),
                "eac_reliable": m.get("eac_reliable"),
                "eac_variance": m.get("eac_variance"),
                "recognized_revenue": m.get("recognized_revenue"),
                "invoiced_amount": m.get("invoiced_amount"),
                "received_amount": m.get("received_amount"),
                "cash_outflow_amount": m.get("cash_outflow_amount"),
                "net_cash_flow": m.get("net_cash_flow"),
                "target_margin_rate": m.get("target_margin_rate"),
                "estimated_margin_rate": m.get("estimated_margin_rate"),
                "estimated_gross_profit": m.get("estimated_gross_profit"),
                "top_overrun_category": m.get("top_overrun_category"),
                "overdue_amount": (m.get("receivable") or {}).get("total_overdue_amount"),
                "due_unpaid_amount": (m.get("receivable") or {}).get("due_unpaid_amount"),
            },
            "profit_bridge": bridge,
            "process_progression": {
                "latest_stage": prog.get("latest_stage"),
                "backward_gaps": prog.get("backward_gaps") or [],
                "next_steps": (prog.get("next_steps") or [])[:3],
                "bypass_tracks": [bt for bt in (prog.get("bypass_tracks") or []) if bt.get("active")],
            },
            "top_findings": findings,
            "open_cases": open_cases,
            "data_completeness": {
                "credibility_grade": (detail.get("data_completeness") or {}).get("credibility_grade"),
                "credibility_score": (detail.get("data_completeness") or {}).get("credibility_score"),
                "data_gaps_count": len(detail.get("data_gaps") or []),
            },
        }

    def _query_cost_and_overrun(
        self,
        project_id: Optional[int] = None,
        category: str = "",
        counterparty: str = "",
        only_overrun: bool = False,
        limit: int = 30,
        *,
        access_context: Optional[AccessContext] = None,
    ) -> Dict[str, Any]:
        pids, by_id = self._scoped_project_ids(access_context, project_id=project_id)
        cat_flt = str(category or "").strip()
        cp_flt = str(counterparty or "").strip()
        cap = max(1, min(50, int(limit or 30)))

        cat_agg: Dict[str, Dict[str, Any]] = {}
        project_overruns: List[Dict[str, Any]] = []
        for pid in pids:
            r = by_id[pid]
            p = r["project"]
            for row in (r["metrics"].get("cost_structure_variance") or []):
                cname = str(row.get("category") or "")
                if cat_flt and cat_flt not in cname:
                    continue
                budget = float(row.get("budget") or 0.0)
                actual = float(row.get("actual") or 0.0)
                diff = actual - budget
                if only_overrun and diff <= 0:
                    continue
                bucket = cat_agg.setdefault(cname, {"category": cname, "budget": 0.0, "actual": 0.0, "variance": 0.0, "projects": 0})
                bucket["budget"] = round(bucket["budget"] + budget, 2)
                bucket["actual"] = round(bucket["actual"] + actual, 2)
                bucket["variance"] = round(bucket["variance"] + diff, 2)
                if actual > 0 or budget > 0:
                    bucket["projects"] += 1
                if diff > 0:
                    project_overruns.append(
                        {
                            "project_id": pid,
                            "project_code": p.get("project_code"),
                            "project_name": p["name"],
                            "category": cname,
                            "budget": round(budget, 2),
                            "actual": round(actual, 2),
                            "overrun_amount": round(diff, 2),
                        }
                    )

        project_overruns.sort(key=lambda x: -x["overrun_amount"])
        by_category = sorted(cat_agg.values(), key=lambda x: -x["variance"])

        by_counterparty: List[Dict[str, Any]] = []
        ledger_rows: List[Dict[str, Any]] = []
        if pids:
            ph = ",".join("?" for _ in pids)
            where = [f"l.project_id IN ({ph})", "l.is_voided = 0", "l.entry_type IN ('实际成本', '现金支出')"]
            params: List[Any] = list(pids)
            if cat_flt:
                where.append("l.category LIKE ?")
                params.append(f"%{cat_flt}%")
            if cp_flt:
                where.append("l.counterparty LIKE ?")
                params.append(f"%{cp_flt}%")
            where_sql = " AND ".join(where)
            with self.queries.db.read_session() as conn:
                cp_q = conn.execute(
                    f"""
                    SELECT COALESCE(NULLIF(TRIM(l.counterparty), ''), '未填往来方') AS counterparty,
                           COUNT(*) AS record_count,
                           ROUND(SUM(l.amount), 2) AS total_amount
                    FROM cost_and_cash_ledger l
                    WHERE {where_sql}
                    GROUP BY COALESCE(NULLIF(TRIM(l.counterparty), ''), '未填往来方')
                    ORDER BY total_amount DESC
                    LIMIT 20
                    """,
                    params,
                ).fetchall()
                by_counterparty = [dict(x) for x in cp_q]
                det_q = conn.execute(
                    f"""
                    SELECT l.id, l.project_id, p.project_code, p.name AS project_name,
                           l.entry_type, l.category, l.amount, l.occurred_date,
                           l.counterparty, l.voucher_no, l.accounting_status, l.amount_scope
                    FROM cost_and_cash_ledger l
                    JOIN projects p ON p.id = l.project_id
                    WHERE {where_sql}
                    ORDER BY l.occurred_date DESC, l.id DESC
                    LIMIT ?
                    """,
                    [*params, cap],
                ).fetchall()
                ledger_rows = [dict(x) for x in det_q]

        return {
            "ok": True,
            "project_count": len(pids),
            "by_category": by_category,
            "top_overrun_items": project_overruns[:20],
            "by_counterparty": by_counterparty,
            "ledger_entries": ledger_rows,
        }

    def _query_receivables_and_invoices(
        self,
        project_id: Optional[int] = None,
        customer: str = "",
        min_overdue_months: float = 0.0,
        flow_status: str = "",
        *,
        access_context: Optional[AccessContext] = None,
    ) -> Dict[str, Any]:
        pids, by_id = self._scoped_project_ids(access_context, project_id=project_id)
        cust_flt = str(customer or "").strip().lower()
        min_m = float(min_overdue_months or 0.0)
        fs_flt = str(flow_status or "").strip()

        scoped_pids: List[int] = []
        for pid in pids:
            p = by_id[pid]["project"]
            if cust_flt and cust_flt not in str(p.get("customer_name") or "").lower():
                continue
            scoped_pids.append(pid)

        aging_tiers = list(reversed(RECEIVABLE_OVERDUE_MONTH_TIERS))
        aging_buckets = {
            lbl: {"tier": lbl, "amount": 0.0, "project_ids": set()}
            for _, lbl, _ in aging_tiers
        }
        due_nodes: List[Dict[str, Any]] = []
        total_due_unpaid = 0.0
        total_overdue_ge1m = 0.0

        for pid in scoped_pids:
            r = by_id[pid]
            p = r["project"]
            rec = r["metrics"].get("receivable") or {}
            for node in (rec.get("items") or []):
                unpaid = float(node.get("unpaid_amount") or 0.0)
                om = float(node.get("overdue_months") or 0.0)
                cm = int(node.get("overdue_calendar_months") or 0)
                if unpaid <= 0:
                    continue
                if min_m > 0 and om < min_m and cm < min_m:
                    continue
                if node.get("is_due") or cm >= 1 or om > 0:
                    total_due_unpaid = round(total_due_unpaid + unpaid, 2)
                if cm >= 1:
                    total_overdue_ge1m = round(total_overdue_ge1m + unpaid, 2)
                    tier = str(node.get("supervision_level") or "")
                    if tier in aging_buckets:
                        aging_buckets[tier]["amount"] = round(aging_buckets[tier]["amount"] + unpaid, 2)
                        aging_buckets[tier]["project_ids"].add(pid)
                due_nodes.append(
                    {
                        "project_id": pid,
                        "project_code": p.get("project_code"),
                        "project_name": p["name"],
                        "customer_name": p.get("customer_name") or "",
                        "milestone_name": node.get("name") or node.get("milestone_name") or "",
                        "planned_date": node.get("planned_date") or "",
                        "planned_amount": node.get("planned_amount") or 0.0,
                        "unpaid_amount": unpaid,
                        "overdue_months": om,
                        "overdue_calendar_months": cm,
                        "supervision_level": node.get("supervision_level") or "正常",
                    }
                )

        due_nodes.sort(key=lambda x: (-x["overdue_months"], -x["unpaid_amount"]))
        aging_summary = [
            {"tier": v["tier"], "amount": v["amount"], "project_count": len(v["project_ids"])}
            for v in aging_buckets.values()
        ]

        invoices: List[Dict[str, Any]] = []
        by_flow_status: List[Dict[str, Any]] = []
        invoiced_total = 0.0
        if scoped_pids:
            ph = ",".join("?" for _ in scoped_pids)
            where = [f"i.project_id IN ({ph})", "i.is_voided = 0"]
            params: List[Any] = list(scoped_pids)
            if fs_flt:
                where.append("i.customer_flow_status = ?")
                params.append(fs_flt)
            where_sql = " AND ".join(where)
            with self.queries.db.read_session() as conn:
                inv_rows = conn.execute(
                    f"""
                    SELECT i.id, i.project_id, p.project_code, p.name AS project_name, p.customer_name,
                           i.invoice_no, i.payment_milestone, i.invoice_date, i.amount,
                           i.customer_flow_status, i.follow_up_owner, i.note
                    FROM invoice_trackings i
                    JOIN projects p ON p.id = i.project_id
                    WHERE {where_sql}
                    ORDER BY i.invoice_date DESC, i.id DESC
                    LIMIT 40
                    """,
                    params,
                ).fetchall()
                invoices = [dict(x) for x in inv_rows]
                agg_rows = conn.execute(
                    f"""
                    SELECT COALESCE(NULLIF(TRIM(i.customer_flow_status), ''), '待确认') AS flow_status,
                           COUNT(*) AS count,
                           ROUND(SUM(i.amount), 2) AS total_amount
                    FROM invoice_trackings i
                    WHERE {where_sql}
                    GROUP BY COALESCE(NULLIF(TRIM(i.customer_flow_status), ''), '待确认')
                    ORDER BY total_amount DESC
                    """,
                    params,
                ).fetchall()
                by_flow_status = [dict(x) for x in agg_rows]
                invoiced_total = round(sum(float(x.get("total_amount") or 0.0) for x in by_flow_status), 2)

        return {
            "ok": True,
            "project_count": len(scoped_pids),
            "total_due_unpaid_amount": total_due_unpaid,
            "total_overdue_ge1m_amount": total_overdue_ge1m,
            "aging_summary": aging_summary,
            "due_unpaid_nodes": due_nodes[:30],
            "invoiced_total": invoiced_total,
            "invoice_by_flow_status": by_flow_status,
            "invoices": invoices,
        }

    def _query_commercial_funnel(
        self,
        project_id: Optional[int] = None,
        branch: str = "",
        business_type: str = "",
        as_of: str = "",
        *,
        access_context: Optional[AccessContext] = None,
    ) -> Dict[str, Any]:
        as_of_date = _parse_as_of_date(as_of)
        if project_id is not None:
            self._check_pid_access(int(project_id), access_context)
        all_auth, _ = self._authorized_summaries(access_context, as_of=as_of_date)
        matched = self._filter_summaries(
            all_auth,
            project_id=project_id,
            branch=branch,
            business_type=business_type,
        )
        totals = {
            k: 0.0
            for k in (
                "contract_amount",
                "actual_cost",
                "submitted_settlement_amount",
                "approved_settlement_amount",
                "deducted_settlement_amount",
                "recognized_revenue",
                "invoiced_amount",
                "received_amount",
                "due_unpaid_amount",
                "overdue_ge1m_amount",
            )
        }
        per_project: List[Dict[str, Any]] = []
        pids: List[int] = []
        for r in matched:
            p = r["project"]
            m = r["metrics"]
            cf = m.get("commercial_funnel") or {}
            rec = m.get("receivable") or {}
            pids.append(int(p["id"]))
            item = {
                "project_id": p["id"],
                "project_code": p.get("project_code"),
                "project_name": p["name"],
                "contract_amount": float(m.get("contract_amount") or 0.0),
                "actual_cost": float(m.get("actual_cost") or 0.0),
                "submitted_settlement_amount": float(cf.get("submitted_settlement_amount") or 0.0),
                "approved_settlement_amount": float(cf.get("approved_settlement_amount") or 0.0),
                "deducted_settlement_amount": float(cf.get("deducted_settlement_amount") or 0.0),
                "recognized_revenue": float(m.get("recognized_revenue") or 0.0),
                "invoiced_amount": float(m.get("invoiced_amount") or 0.0),
                "received_amount": float(m.get("received_amount") or 0.0),
                "due_unpaid_amount": float(rec.get("due_unpaid_amount", rec.get("total_overdue_amount", 0.0)) or 0.0),
                "overdue_ge1m_amount": float(rec.get("total_overdue_amount") or 0.0),
            }
            for k in totals:
                totals[k] = round(totals[k] + item[k], 2)
            per_project.append(item)

        settlements: List[Dict[str, Any]] = []
        if pids:
            ph = ",".join("?" for _ in pids)
            with self.queries.db.read_session() as conn:
                rows = conn.execute(
                    f"""
                    SELECT ps.id, ps.project_id, p.project_code, p.name AS project_name,
                           ps.stage_name, ps.settlement_period, ps.submitted_amount,
                           ps.approved_amount, ps.deducted_amount, ps.settlement_date, ps.remark
                    FROM process_settlements ps
                    JOIN projects p ON p.id = ps.project_id
                    WHERE ps.project_id IN ({ph}) AND ps.is_voided = 0
                    ORDER BY ps.settlement_date DESC, ps.id DESC
                    LIMIT 30
                    """,
                    pids,
                ).fetchall()
                settlements = [dict(x) for x in rows]

        return {
            "ok": True,
            "project_count": len(matched),
            "totals": totals,
            "projects": per_project[:30],
            "process_settlements": settlements,
        }

    def _query_labor_and_schedule(
        self,
        project_id: Optional[int] = None,
        employee_name: str = "",
        month: str = "",
        only_abnormal: bool = False,
        *,
        access_context: Optional[AccessContext] = None,
    ) -> Dict[str, Any]:
        pids, by_id = self._scoped_project_ids(access_context, project_id=project_id)
        emp_flt = str(employee_name or "").strip()
        mon_flt = str(month or "").strip()

        labor_rows: List[Dict[str, Any]] = []
        timesheet_rows: List[Dict[str, Any]] = []
        unconfirmed_dual_sign = 0
        total_allocated = 0.0
        total_hours = 0.0

        if pids:
            ph = ",".join("?" for _ in pids)
            l_where = [f"la.project_id IN ({ph})", "la.is_voided = 0"]
            l_params: List[Any] = list(pids)
            if emp_flt:
                l_where.append("la.employee_name LIKE ?")
                l_params.append(f"%{emp_flt}%")
            if mon_flt:
                l_where.append("la.allocation_month = ?")
                l_params.append(mon_flt)
            if only_abnormal:
                l_where.append("la.dual_signed = 0")

            t_where = [f"ts.project_id IN ({ph})"]
            t_params: List[Any] = list(pids)
            if emp_flt:
                t_where.append("ts.employee_name LIKE ?")
                t_params.append(f"%{emp_flt}%")
            if mon_flt:
                t_where.append("substr(ts.work_date, 1, 7) = ?")
                t_params.append(mon_flt)
            if only_abnormal:
                t_where.append("ts.review_status != '已审核'")

            with self.queries.db.read_session() as conn:
                l_res = conn.execute(
                    f"""
                    SELECT la.id, la.project_id, p.project_code, p.name AS project_name,
                           la.allocation_month, la.employee_name, la.role_name, la.staff_type,
                           la.hours, la.person_days, la.allocated_amount, la.dual_signed
                    FROM labor_allocations la
                    JOIN projects p ON p.id = la.project_id
                    WHERE {' AND '.join(l_where)}
                    ORDER BY la.allocation_month DESC, la.id DESC
                    LIMIT 40
                    """,
                    l_params,
                ).fetchall()
                labor_rows = [dict(x) for x in l_res]
                unconfirmed_dual_sign = sum(1 for r in labor_rows if not r.get("dual_signed"))
                total_allocated = round(sum(float(r.get("allocated_amount") or 0.0) for r in labor_rows), 2)
                total_hours = round(sum(float(r.get("hours") or 0.0) for r in labor_rows), 2)

                t_res = conn.execute(
                    f"""
                    SELECT ts.id, ts.project_id, p.project_code, p.name AS project_name,
                           ts.employee_name, ts.staff_type, ts.work_date, ts.hours,
                           ts.review_status, ts.allocated_cost, ts.settled_to_ledger
                    FROM timesheet_entries ts
                    JOIN projects p ON p.id = ts.project_id
                    WHERE {' AND '.join(t_where)}
                    ORDER BY ts.work_date DESC, ts.id DESC
                    LIMIT 30
                    """,
                    t_params,
                ).fetchall()
                timesheet_rows = [dict(x) for x in t_res]

        schedule_summary = []
        for pid in pids:
            r = by_id[pid]
            p = r["project"]
            sch = r["metrics"].get("schedule") or {}
            if only_abnormal and sch.get("alert_level") in ("蓝", "未评估") and not sch.get("has_unverified_completions"):
                continue
            schedule_summary.append(
                {
                    "project_id": pid,
                    "project_code": p.get("project_code"),
                    "project_name": p["name"],
                    "alert_level": sch.get("alert_level"),
                    "delay_ratio_pct": sch.get("delay_ratio_pct"),
                    "max_milestone_delay_days": sch.get("max_milestone_delay_days"),
                    "has_unverified_completions": sch.get("has_unverified_completions"),
                }
            )

        return {
            "ok": True,
            "project_count": len(pids),
            "labor_summary": {
                "record_count": len(labor_rows),
                "unconfirmed_dual_sign_count": unconfirmed_dual_sign,
                "total_allocated_amount": total_allocated,
                "total_hours": total_hours,
            },
            "labor_allocations": labor_rows,
            "timesheet_entries": timesheet_rows,
            "schedule_summary": schedule_summary,
        }

    def _query_trends_and_cashflow(
        self,
        project_id: Optional[int] = None,
        branch: str = "",
        business_type: str = "",
        year: Optional[int] = None,
        *,
        access_context: Optional[AccessContext] = None,
    ) -> Dict[str, Any]:
        allowed = self._allowed_ids(access_context)
        if project_id is not None:
            self._check_pid_access(int(project_id), access_context)
            allowed = {int(project_id)}

        btype = _canonical_btype(business_type)
        dash = self.queries.get_dashboard(
            branch=str(branch or "").strip(),
            business_type=btype,
            allowed_project_ids=allowed,
        )
        charts = dash.get("charts") or {}

        trend_res: Dict[str, Any] = {}
        if self.investigation_tools is not None:
            trend_res = self.investigation_tools._calculate_project_metrics(
                scope="snapshot_trend",
                project_id=int(project_id) if project_id is not None else None,
                project_ids=[int(project_id)] if project_id is not None else None,
                filters={
                    k: v
                    for k, v in (("branch", branch), ("business_type", btype))
                    if v
                },
                target_year=year,
                access_context=access_context,
            )

        return {
            "ok": True,
            "monthly_trend": charts.get("monthly_trend") or [],
            "monthly_trend_note": charts.get("monthly_trend_note") or "",
            "portfolio_forecast": dash.get("portfolio_forecast") or {},
            "snapshot_trend": {
                k: trend_res.get(k)
                for k in (
                    "target_year",
                    "observable_window",
                    "matched_project_count",
                    "comparable_project_count",
                    "missing_snapshot_project_count",
                    "intra_year_available",
                    "declined_count",
                    "flat_count",
                    "increased_count",
                    "declined_ratio_pct",
                    "weighted_start_margin_pct",
                    "weighted_end_margin_pct",
                    "weighted_margin_change_pp",
                    "all_etc_constant",
                    "yoy_available",
                    "yoy_unavailable_reason",
                    "projects",
                )
                if k in trend_res
            },
        }

    def _query_cross_project_risks(
        self,
        dimension: str = "all",
        name: str = "",
        *,
        access_context: Optional[AccessContext] = None,
    ) -> Dict[str, Any]:
        dim = str(dimension or "all").strip().lower()
        name_flt = str(name or "").strip().lower()
        rows, _ = self._authorized_summaries(access_context)
        pids = [int(r["project"]["id"]) for r in rows]

        out: Dict[str, Any] = {"ok": True, "dimension": dim, "authorized_project_count": len(pids)}

        if dim in ("customer", "all"):
            cust_map: Dict[str, Dict[str, Any]] = {}
            for r in rows:
                p = r["project"]
                m = r["metrics"]
                rec = m.get("receivable") or {}
                cname = str(p.get("customer_name") or "未登记客户")
                if name_flt and name_flt not in cname.lower():
                    continue
                b = cust_map.setdefault(
                    cname,
                    {"customer_name": cname, "project_count": 0, "contract_amount": 0.0, "due_unpaid_amount": 0.0, "overdue_amount": 0.0, "projects": []},
                )
                b["project_count"] += 1
                b["contract_amount"] = round(b["contract_amount"] + float(m.get("contract_amount") or 0.0), 2)
                b["due_unpaid_amount"] = round(b["due_unpaid_amount"] + float(rec.get("due_unpaid_amount", rec.get("total_overdue_amount", 0.0)) or 0.0), 2)
                b["overdue_amount"] = round(b["overdue_amount"] + float(rec.get("total_overdue_amount") or 0.0), 2)
                b["projects"].append(p["name"])
            out["by_customer"] = sorted(cust_map.values(), key=lambda x: (-x["due_unpaid_amount"], -x["contract_amount"]))[:20]

        if dim in ("manager", "all"):
            mgr_map: Dict[str, Dict[str, Any]] = {}
            for r in rows:
                p = r["project"]
                m = r["metrics"]
                rec = m.get("receivable") or {}
                mname = str(p.get("project_manager") or "未指派")
                if name_flt and name_flt not in mname.lower():
                    continue
                b = mgr_map.setdefault(
                    mname,
                    {"project_manager": mname, "project_count": 0, "red_orange_count": 0, "contract_amount": 0.0, "due_unpaid_amount": 0.0, "projects": []},
                )
                b["project_count"] += 1
                if m.get("overall_alert_level") in ("红", "橙"):
                    b["red_orange_count"] += 1
                b["contract_amount"] = round(b["contract_amount"] + float(m.get("contract_amount") or 0.0), 2)
                b["due_unpaid_amount"] = round(b["due_unpaid_amount"] + float(rec.get("due_unpaid_amount", rec.get("total_overdue_amount", 0.0)) or 0.0), 2)
                b["projects"].append(f"{p['name']}({m.get('overall_alert_level')})")
            out["by_manager"] = sorted(mgr_map.values(), key=lambda x: (-x["red_orange_count"], -x["project_count"]))[:20]

        if dim in ("supplier", "all") and pids:
            sup_map: Dict[str, Dict[str, Any]] = defaultdict(
                lambda: {"supplier_name": "", "contract_amount": 0.0, "ledger_spend": 0.0, "projects": set()}
            )
            ph = ",".join("?" for _ in pids)
            with self.queries.db.read_session() as conn:
                c_rows = conn.execute(
                    f"""
                    SELECT c.counterparty, c.amount, p.name AS project_name
                    FROM contracts c
                    JOIN projects p ON p.id = c.project_id
                    WHERE c.project_id IN ({ph}) AND c.contract_type IN ('分包合同', '采购合同')
                    """,
                    pids,
                ).fetchall()
                for cr in c_rows:
                    sname = str(cr["counterparty"] or "未登记供应商").strip()
                    if name_flt and name_flt not in sname.lower():
                        continue
                    sup_map[sname]["supplier_name"] = sname
                    sup_map[sname]["contract_amount"] = round(sup_map[sname]["contract_amount"] + float(cr["amount"] or 0.0), 2)
                    sup_map[sname]["projects"].add(cr["project_name"])

                l_rows = conn.execute(
                    f"""
                    SELECT l.counterparty, l.amount, p.name AS project_name
                    FROM cost_and_cash_ledger l
                    JOIN projects p ON p.id = l.project_id
                    WHERE l.project_id IN ({ph}) AND l.is_voided = 0
                      AND l.entry_type IN ('实际成本', '现金支出', '分包借款')
                      AND TRIM(COALESCE(l.counterparty, '')) != ''
                    """,
                    pids,
                ).fetchall()
                for lr in l_rows:
                    sname = str(lr["counterparty"] or "").strip()
                    if name_flt and name_flt not in sname.lower():
                        continue
                    sup_map[sname]["supplier_name"] = sname
                    sup_map[sname]["ledger_spend"] = round(sup_map[sname]["ledger_spend"] + float(lr["amount"] or 0.0), 2)
                    sup_map[sname]["projects"].add(lr["project_name"])

            suppliers = [
                {
                    "supplier_name": v["supplier_name"],
                    "project_count": len(v["projects"]),
                    "projects": sorted(v["projects"]),
                    "contract_amount": v["contract_amount"],
                    "ledger_spend": v["ledger_spend"],
                }
                for v in sup_map.values()
                if v["supplier_name"]
            ]
            suppliers.sort(key=lambda x: (-x["project_count"], -(x["ledger_spend"] + x["contract_amount"])))
            out["by_supplier"] = suppliers[:20]

        return out

    def _search_policy(
        self,
        keyword: str = "",
        clause: str = "",
        *,
        access_context: Optional[AccessContext] = None,
    ) -> Dict[str, Any]:
        if self.investigation_tools is not None:
            return self.investigation_tools._search_policy(
                keyword=keyword,
                clause=clause,
                access_context=access_context,
            )
        return {"ok": True, "rules": [], "policy_doc_snippets": []}

    def _query_sql_readonly(
        self,
        sql: str,
        *,
        access_context: Optional[AccessContext] = None,
    ) -> Dict[str, Any]:
        ctx = access_context or DEFAULT_FULL_ACCESS
        allowed = self._allowed_ids(ctx)
        try:
            return execute_readonly_sql(
                self.queries.db.db_path,
                sql,
                max_rows=100,
                timeout_sec=3.0,
                allowed_project_ids=sorted(allowed) if allowed is not None else None,
                restricted_fields=ctx.restricted_fields if ctx.restricted_fields else None,
            )
        except SQLGuardError as exc:
            return {"ok": False, "error": str(exc)}

    # ------------------------------------------------------------------
    # OpenAI Function Calling Schema & 执行分发
    # ------------------------------------------------------------------

    def tool_schemas(self) -> List[Dict[str, Any]]:
        return [
            {
                "type": "function",
                "function": {
                    "name": "query_projects",
                    "description": "按分支、业务类型、经理、客户、规模、状态、预警等级或关键词筛选项目并汇总 KPI（与经营驾驶舱 100% 同口径）。",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "branch": {"type": "string", "description": "分支机构，如 华东分公司"},
                            "business_type": {"type": "string", "description": "业务类型，如 网络安全类项目、算力服务类项目"},
                            "project_manager": {"type": "string", "description": "项目经理姓名"},
                            "customer": {"type": "string", "description": "甲方客户名称关键词"},
                            "scale_level": {"type": "string", "enum": ["重大", "中型", "小型", "零星"]},
                            "status": {"type": "string", "enum": ["商机筹备", "已立项执行", "验收中", "决算中", "已关闭", "已终止"]},
                            "alert_level": {"type": "string", "enum": ["红", "橙", "黄", "蓝"]},
                            "keyword": {"type": "string", "description": "项目编号/名称/客户等关键词"},
                            "as_of": {"type": "string", "description": "可选统计截止日 YYYY-MM-DD"},
                        },
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "get_project_diagnosis",
                    "description": "获取单个项目的完整经营诊断：四算指标、毛利桥、9表血缘当前流程节点与前置缺失、Top预警及未办结问题单。",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "project_id": {"type": "integer", "description": "项目 ID"},
                            "project_code_or_name": {"type": "string", "description": "项目编号或名称关键词（未传 project_id 时使用）"},
                            "as_of": {"type": "string", "description": "可选统计截止日 YYYY-MM-DD"},
                        },
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "query_cost_and_overrun",
                    "description": "查询成本科目预算 vs 实际偏差、超支项目排行、往来方汇总及实际成本/现金支出明细流水。",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "project_id": {"type": "integer", "description": "可选限定项目 ID"},
                            "category": {"type": "string", "description": "可选成本科目名称，如 外协服务费、自有员工成本"},
                            "counterparty": {"type": "string", "description": "可选往来方/供应商名称关键词"},
                            "only_overrun": {"type": "boolean", "description": "是否仅返回超支科目"},
                            "limit": {"type": "integer", "description": "明细条数上限，默认 30"},
                        },
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "query_receivables_and_invoices",
                    "description": "查询到期未收、自然月 4 档逾期账龄分布、回款督办等级，以及发票流转追踪台账与客户流转状态。",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "project_id": {"type": "integer"},
                            "customer": {"type": "string", "description": "客户名称关键词"},
                            "min_overdue_months": {"type": "number", "description": "最小逾期月数，如 1 或 3"},
                            "flow_status": {"type": "string", "description": "发票客户流转状态"},
                        },
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "query_commercial_funnel",
                    "description": "查询 9 表商业转化漏斗（合同总额→实际成本→过程结算申报/审定→确认收入→已开票→实收→到期未收）及过程结算台账。",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "project_id": {"type": "integer"},
                            "branch": {"type": "string"},
                            "business_type": {"type": "string"},
                            "as_of": {"type": "string"},
                        },
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "query_labor_and_schedule",
                    "description": "查询月度人工成本分摊、双签确认情况、工时填报记录及各项目里程碑进度滞后状态。",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "project_id": {"type": "integer"},
                            "employee_name": {"type": "string"},
                            "month": {"type": "string", "description": "月份 YYYY-MM"},
                            "only_abnormal": {"type": "boolean", "description": "是否仅看未双签/未审核/滞后异常"},
                        },
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "query_trends_and_cashflow",
                    "description": "查询月度权责与现金流趋势、30/60/90天逾期爬坡预测、年内快照毛利/ETC变化趋势及上年同比可用性（yoy_available）。",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "project_id": {"type": "integer"},
                            "branch": {"type": "string"},
                            "business_type": {"type": "string"},
                            "year": {"type": "integer"},
                        },
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "query_cross_project_risks",
                    "description": "跨项目关联风险汇总：按同客户（逾期敞口）、同供应商（集中采购与支出）、同项目经理（在管负荷与红橙数）聚合。",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "dimension": {"type": "string", "enum": ["customer", "supplier", "manager", "all"], "description": "聚合维度"},
                            "name": {"type": "string", "description": "可选按客户/供应商/经理名称过滤"},
                        },
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "search_policy",
                    "description": "检索《销售项目管理办法》制度条款、阈值定义与管理规定。",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "keyword": {"type": "string"},
                            "clause": {"type": "string", "description": "条款编号，如 第37条、第49条"},
                        },
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "query_sql_readonly",
                    "description": _CORE_SCHEMA_HINT,
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "sql": {"type": "string", "description": "单条只读 SELECT 或 WITH 查询语句"},
                        },
                        "required": ["sql"],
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
    ) -> Dict[str, Any]:
        fn = self._handlers.get(name)
        if fn is None:
            return {"ok": False, "error": f"未知技能工具：{name}"}
        args = dict(arguments or {})
        args.pop("reason", None)
        try:
            return fn(**args, access_context=access_context)
        except AccessDeniedError as exc:
            return {"ok": False, "error": str(exc), "access_denied": True}
        except Exception as exc:
            return {"ok": False, "error": f"执行 {name} 失败：{exc}"}

    @staticmethod
    def summarize_step(
        tool_name: str,
        arguments: Dict[str, Any],
        result: Any,
        ok: bool,
    ) -> Dict[str, Any]:
        if not ok or not isinstance(result, dict) or result.get("ok") is False:
            err = result.get("error") if isinstance(result, dict) else "执行异常"
            return {"summary": f"{tool_name} 返回异常：{str(err)[:80]}", "row_count": 0}

        if tool_name == "query_projects":
            cnt = int(result.get("matched_count") or 0)
            tot = int(result.get("authorized_total") or cnt)
            return {"summary": f"筛选项目并汇总 KPI（匹配 {cnt}/{tot} 个项目）", "row_count": cnt}
        if tool_name == "get_project_diagnosis":
            pname = (result.get("project") or {}).get("name") or f"项目#{arguments.get('project_id')}"
            return {"summary": f"已生成「{pname}」全维经营诊断与流程血缘锚点", "row_count": 1}
        if tool_name == "query_cost_and_overrun":
            rc = len(result.get("ledger_entries") or [])
            return {"summary": f"已核查成本科目偏差与往来支出（{rc} 笔明细）", "row_count": rc}
        if tool_name == "query_receivables_and_invoices":
            rc = len(result.get("due_unpaid_nodes") or [])
            return {"summary": f"已核查回款逾期账龄与发票流转（{rc} 条未收节点）", "row_count": rc}
        if tool_name == "query_commercial_funnel":
            cnt = int(result.get("project_count") or 0)
            return {"summary": f"已汇总 {cnt} 个项目的 9 表商业转化漏斗", "row_count": cnt}
        if tool_name == "query_labor_and_schedule":
            cnt = int((result.get("labor_summary") or {}).get("record_count") or 0)
            return {"summary": f"已核查人工成本分摊与里程碑进度（{cnt} 条分摊）", "row_count": cnt}
        if tool_name == "query_trends_and_cashflow":
            st = result.get("snapshot_trend") or {}
            comp = int(st.get("comparable_project_count") or 0)
            yoy = "可同比" if st.get("yoy_available") else "缺上年不可同比"
            return {"summary": f"已分析月度现金流与 {comp} 个项目快照趋势（{yoy}）", "row_count": comp}
        if tool_name == "query_cross_project_risks":
            dim = result.get("dimension") or "all"
            return {"summary": f"已聚合跨项目关联风险（维度：{dim}）", "row_count": result.get("authorized_project_count")}
        if tool_name == "search_policy":
            rc = len(result.get("rules") or [])
            return {"summary": f"已检索制度条款与管理规定（{rc} 条）", "row_count": rc}
        if tool_name == "query_sql_readonly":
            rc = int(result.get("row_count") or 0)
            return {"summary": f"已执行兜底只读 SQL 查询（返回 {rc} 行）", "row_count": rc}
        return {"summary": f"已执行 {tool_name}", "row_count": None}
