"""单项目详情、快照对比、异常面板、生命周期、利润桥、关联图与归因查询。"""

from __future__ import annotations

import hashlib
import json
import sqlite3
from collections import defaultdict
from contextlib import nullcontext
from dataclasses import replace
from datetime import date
from typing import Any, Dict, List, Optional

from pmp.domain.causal_view import build_project_causal_view
from pmp.domain.config import (
    BRANCHES,
    BUSINESS_TYPES,
    DECISION_TYPES,
    DEFAULT_MARGIN_BY_BUSINESS_TYPE,
    INITIATION_BASIS_TYPES,
    LEDGER_CATEGORIES_BY_TYPE,
    PROFIT_VARIANCE_REASONS,
    PROJECT_SOURCES,
    PROJECT_STATUSES,
    RECEIVABLE_OVERDUE_MONTH_TIERS,
    RULE_ENGINE_VERSION,
    RISK_MEASURE_STATUSES,
    SCALE_LEVELS,
    STANDARD_COST_ITEMS,
    normalize_cost_category,
)
from pmp.domain.attribution import (
    build_program_group_consolidation,
    detect_portfolio_labor_allocation_anomalies,
    detect_stagnant_items,
    evaluate_delivery_process_signals,
    evaluate_profit_and_cost_attribution,
    evaluate_receivable_and_invoice_attribution,
)
from pmp.domain.diagnosis import (
    build_cross_risk_correlations,
    build_historical_analogue_correlation,
    build_portfolio_correlations,
    build_structured_findings,
    collect_data_gaps,
    compare_snapshots,
)
from pmp.domain.forecast import build_project_trend_forecast, match_historical_analogues
from pmp.domain.models import (
    BaselinePlan,
    ChangeAndRiskRecord,
    Contract,
    CostAndCashLedger,
    EntityLink,
    EvidenceItem,
    ExtractedClue,
    FieldDefinition,
    InvoiceTracking,
    LaborAllocation,
    Project,
    ProjectSnapshot,
    ProcessSettlement,
    SettlementAndCloseout,
    TimesheetEntry,
)
from pmp.domain.rules import (
    _parse_date,
    compute_overall_alert,
    effective_ledgers_for_type,
    evaluate_closeout_readiness,
    evaluate_commercial_funnel,
    evaluate_cost_and_margin,
    evaluate_labor_crosscheck,
    evaluate_quality_alert,
    evaluate_receivable_overdue,
    evaluate_schedule_alert,
    filter_ledgers_as_of,
    find_missing_custom_fields,
    get_rule_governance_spec,
    monthly_ledger_series,
)
from pmp.infra.database import Database
from pmp.infra.repos import (
    AITriageRepo,
    AuditRepo,
    BaselineRepo,
    ChangeRiskRepo,
    ClueRepo,
    CompiledRuleRepo,
    ContractRepo,
    EntityLinkRepo,
    EvidenceRepo,
    FieldDefRepo,
    ImportRepo,
    InvoiceTrackingRepo,
    LedgerRepo,
    ProjectRepo,
    SettlementRepo,
    SnapshotRepo,
    TimesheetRepo,
)


from pmp.infra.repos.labor_repo import LaborRepo
from pmp.infra.repos.settlement_repo import ProcessSettlementRepo



class ProjectViewsQueryMixin:
    def get_project_detail(
        self, project_id: int, as_of: Optional[date] = None, *, connection: Optional[sqlite3.Connection] = None,
    ) -> Dict[str, Any]:
        with (nullcontext(connection) if connection is not None else self.db.read_session()) as conn:
            project = ProjectRepo.get(conn, project_id)
            if not project:
                raise KeyError(f"项目 ID {project_id} 不存在")
            baselines = BaselineRepo.list_by_project(conn, project_id)
            current_bl = next((b for b in baselines if b.is_current and b.approval_status == "已批准"), None)
            orig_bl = baselines[-1] if baselines else None  # list_by_project 按 version DESC 排序
            ts_objs = TimesheetRepo.list(conn, project_id=project_id)
            timesheets = [t.to_dict() for t in ts_objs]
            ledgers = LedgerRepo.list_by_project(conn, project_id)
            changes_risks = ChangeRiskRepo.list_by_project(conn, project_id)
            settlement = SettlementRepo.get(conn, project_id)
            process_settlements = ProcessSettlementRepo.list_by_project(conn, project_id)
            labor_rows = LaborRepo.list_by_project(conn, project_id)
            contracts = ContractRepo.list_by_project(conn, project_id)
            evidences = EvidenceRepo.list_by_project(conn, project_id)
            entity_links = EntityLinkRepo.list_by_project(conn, project_id)
            clues = ClueRepo.list_by_project(conn, project_id)
            invoices = InvoiceTrackingRepo.list_by_project(conn, project_id)
            field_defs = FieldDefRepo.list_all(conn, active_only=True)
            compiled_rules_map = CompiledRuleRepo.list_active_map(conn)
            all_cases = [
                dict(r) for r in conn.execute(
                    "SELECT id, case_no, title, category, alert_level, impact_amount, risk_status, owner, case_status, recurrence_count FROM risk_cases WHERE project_id = ?",
                    (project_id,),
                ).fetchall()
            ]
            audits = [a.to_dict() for a in AuditRepo.list(conn, project_id=project_id, limit=60)]
            snapshots = SnapshotRepo.list_by_project(conn, project_id, limit=20, as_of=as_of.isoformat() if as_of else "")
            src_summary: Dict[str, Any] = {}
            if project.last_import_batch_id:
                b = ImportRepo.get_batch(conn, project.last_import_batch_id)
                if b:
                    src_summary = {
                        "import_batch_id": b.id,
                        "filename": b.filename,
                        "data_source_trust": b.data_source_trust,
                        "data_as_of": b.data_as_of,
                        "amount_scope": b.amount_scope,
                        "updated_at": b.created_at,
                        "source_label": f"{b.filename}（截止 {b.data_as_of}）",
                    }

            pg_consolidation: Optional[Dict[str, Any]] = None
            pg_name = (project.program_group or "").strip()
            if pg_name:
                group_projs = [
                    gp for gp in ProjectRepo.list_all(conn)
                    if (gp.program_group or "").strip() == pg_name
                ]
                if len(group_projs) >= 2:
                    group_summaries_mini = []
                    for gp in group_projs:
                        gpid = int(gp.id)
                        g_bl = BaselineRepo.get_current(conn, gpid)
                        g_ledgers = LedgerRepo.list_by_project(conn, gpid)
                        g_sett = SettlementRepo.get(conn, gpid)
                        g_contracts = ContractRepo.list_by_project(conn, gpid)
                        g_ref = self._resolve_as_of(gp, as_of)
                        if as_of:
                            g_contracts = [
                                c for c in g_contracts
                                if (_parse_date(c.effective_date or c.signed_date) is None or _parse_date(c.effective_date or c.signed_date) <= g_ref)
                                and (c.signed_date or c.effective_date or _parse_date(c.created_at) is None or _parse_date(c.created_at) <= g_ref)
                            ]
                        g_active_sum = round(
                            sum(float(c.amount or 0.0) for c in g_contracts if c.contract_type in ("主合同", "补充协议") and c.status != "已终止"),
                            2,
                        )
                        g_eff_contract = g_active_sum if g_active_sum > 0 else float(gp.contract_amount or 0.0)
                        g_cost = evaluate_cost_and_margin(
                            gp, g_bl, g_ledgers, as_of=g_ref, settlement=g_sett,
                            contract_amount_override=g_eff_contract,
                        )
                        group_summaries_mini.append({"project": gp.to_dict(), "metrics": g_cost})
                    pg_consolidation = build_program_group_consolidation(pg_name, group_summaries_mini)

        summary = self._assemble_project_summary(
            project, current_bl, ledgers, changes_risks, settlement,
            as_of=as_of, original_baseline=orig_bl, source_summary=src_summary,
            latest_snapshots=snapshots, process_settlements=process_settlements,
            labor_rows=labor_rows, field_defs=field_defs,
            contracts=contracts, evidences=evidences, entity_links=entity_links,
            timesheets=ts_objs, clues=clues, invoices=invoices,
            program_group_consolidation=pg_consolidation,
            compiled_rules=compiled_rules_map,
            all_baselines=baselines,
            risk_cases=all_cases,
        )
        if as_of:
            timesheets = [row for row in timesheets if row["work_date"] <= as_of.isoformat()]
            ledgers, _ = filter_ledgers_as_of(ledgers, as_of)
            changes_risks = [row for row in changes_risks if (row.occurred_date or row.created_at)[:10] <= as_of.isoformat()]
            audits = [row for row in audits if row["created_at"][:10] <= as_of.isoformat()]
            baselines = [b for b in baselines if not b.source_meta.get("data_as_of")
                         or b.source_meta["data_as_of"] <= as_of.isoformat()]
        unsettled = [t for t in timesheets if t["review_status"] == "已审核" and not t["settled_to_ledger"]]
        open_cases = [c for c in all_cases if c.get("case_status") != "已办结"]
        closeout_check = evaluate_closeout_readiness(
            project,
            settlement,
            summary["metrics"].get("received_amount", 0.0),
            contracts=contracts,
            unreconciled_received=(summary["metrics"].get("dual_profit_view", {}).get("receivable_reconciliation", {}).get("business_reported_unreconciled", 0.0)),
            open_cases=open_cases,
            evidences=evidences,
        )

        return {
            **summary,
            **build_project_causal_view(summary),
            "closeout_check": closeout_check,
            "baselines": [b.to_dict() for b in baselines],
            "snapshots": [s.to_dict() for s in snapshots],
            "timesheets": timesheets,
            "pending_labor_allocation": round(sum(t["allocated_cost"] for t in unsettled), 2),
            "pending_labor_count": len(unsettled),
            "ledgers": [l.to_dict() for l in ledgers],
            "changes_and_risks": [c.to_dict() for c in changes_risks],
            "audits": audits,
        }

    def create_project_snapshot(
        self,
        project_id: int,
        *,
        snapshot_date: Optional[str] = None,
        import_batch_id: Optional[int] = None,
        amount_scope: str = "cumulative",
        note: str = "",
        operator: str = "系统快照",
        connection: Optional[sqlite3.Connection] = None,
    ) -> Dict[str, Any]:
        """固化指定截止日的项目经营体检快照，供后续跨期复核对比。"""
        parsed_dt = _parse_date(snapshot_date) if snapshot_date else None
        detail = self.get_project_detail(project_id, as_of=parsed_dt, connection=connection)
        ref_str = detail["metrics"]["as_of_date"]
        cur_bl = detail.get("current_baseline") or {}
        orig_bl = detail.get("original_baseline") or cur_bl

        snap = ProjectSnapshot(
            id=None,
            project_id=project_id,
            import_batch_id=import_batch_id,
            snapshot_date=ref_str,
            rule_version=RULE_ENGINE_VERSION,
            amount_scope=amount_scope,
            original_baseline_version=int(orig_bl.get("version") or 1),
            current_baseline_version=int(cur_bl.get("version") or 1),
            metrics=detail["metrics"],
            findings=detail["findings"],
            data_gaps=detail["data_gaps"],
            source_summary=detail.get("source_summary") or {},
            note=note,
            created_by=operator,
            baseline=cur_bl, project_status=detail["project"]["status"],
        )
        with (nullcontext(connection) if connection is not None else self.db.transaction()) as conn:
            if import_batch_id is not None:
                existing_same_day = [
                    s for s in SnapshotRepo.list_by_project(conn, project_id, limit=5)
                    if s.snapshot_date == ref_str
                ]
                if existing_same_day:
                    latest = existing_same_day[0]
                    lm = latest.metrics or {}
                    nm = detail["metrics"] or {}
                    same_core = (
                        latest.rule_version == RULE_ENGINE_VERSION
                        and int(latest.current_baseline_version) == int(cur_bl.get("version") or 1)
                        and round(float(lm.get("actual_cost") or 0.0), 2) == round(float(nm.get("actual_cost") or 0.0), 2)
                        and round(float(lm.get("contract_amount") or 0.0), 2) == round(float(nm.get("contract_amount") or 0.0), 2)
                        and round(float(lm.get("received_amount") or 0.0), 2) == round(float(nm.get("received_amount") or 0.0), 2)
                        and lm.get("overall_alert_level") == nm.get("overall_alert_level")
                        and len(latest.findings or []) == len(detail["findings"] or [])
                    )
                    if same_core:
                        conn.execute(
                            """UPDATE project_snapshots
                               SET import_batch_id = ?, amount_scope = ?, metrics_json = ?,
                                   findings_json = ?, data_gaps_json = ?, source_summary_json = ?,
                                   note = ?, baseline_json = ?, project_status = ?
                               WHERE id = ?""",
                            (
                                import_batch_id,
                                amount_scope,
                                json.dumps(snap.metrics or {}, ensure_ascii=False),
                                json.dumps(snap.findings or [], ensure_ascii=False),
                                json.dumps(snap.data_gaps or [], ensure_ascii=False),
                                json.dumps(snap.source_summary or {}, ensure_ascii=False),
                                note or latest.note,
                                json.dumps(snap.baseline, ensure_ascii=False),
                                snap.project_status,
                                latest.id,
                            ),
                        )
                        reused = SnapshotRepo.get(conn, int(latest.id))
                        assert reused is not None
                        return reused.to_dict()
            created = SnapshotRepo.create(conn, snap)
        return created.to_dict()

    def get_project_snapshots_and_diff(
        self,
        project_id: int,
        prev_snapshot_id: Optional[int] = None,
        curr_snapshot_id: Optional[int] = None,
    ) -> Dict[str, Any]:
        with self.db.read_session() as conn:
            project = ProjectRepo.get(conn, project_id)
            if not project:
                raise KeyError(f"项目 ID {project_id} 不存在")
            snapshots = SnapshotRepo.list_by_project(conn, project_id, limit=30)

        snap_dicts = [s.to_dict() for s in snapshots]
        comparison: Optional[Dict[str, Any]] = None
        if prev_snapshot_id and curr_snapshot_id:
            pmap = {s["id"]: s for s in snap_dicts}
            if prev_snapshot_id in pmap and curr_snapshot_id in pmap:
                comparison = compare_snapshots(pmap[prev_snapshot_id], pmap[curr_snapshot_id])
        elif len(snap_dicts) >= 2:
            comparison = compare_snapshots(snap_dicts[1], snap_dicts[0])

        return {
            "project_id": project_id,
            "project_name": project.name,
            "project_code": project.project_code,
            "snapshot_count": len(snap_dicts),
            "snapshots": snap_dicts,
            "comparison": comparison,
        }

    def get_project_anomaly_panel(self, project_id: int, as_of: Optional[date] = None) -> Dict[str, Any]:
        detail = self.get_project_detail(project_id, as_of=as_of)
        m = detail["metrics"]
        overrun_categories = sorted(
            [item for item in m["cost_structure_variance"] if item["is_overrun"]],
            key=lambda x: -x["variance"],
        )
        overdue_nodes = [
            item for item in m["receivable"]["items"] if item.get("overdue_calendar_months", 0) >= 1 and item["unpaid_amount"] > 0
        ]
        rectification_items = [r for r in detail["changes_and_risks"] if r["record_type"] == "风险预警"]

        return {
            "project": detail["project"],
            "overall_alert_level": m["overall_alert_level"],
            "alert_reasons": m["alert_reasons"],
            "findings": detail["findings"],
            "data_gaps": detail["data_gaps"],
            "correlations": detail["correlations"],
            "source_summary": detail["source_summary"],
            "latest_change": detail["latest_change"],
            "metrics": m,
            "process_settlements": detail["process_settlements"],
            "diagnosis": {
                "as_of_date": m["as_of_date"],
                "rule_version": m["rule_version"],
                "target_cost": m["target_cost"],
                "original_target_cost": m["original_target_cost"],
                "baseline_adjusted": m["baseline_adjusted"],
                "baseline_cost_adjustment": m["baseline_cost_adjustment"],
                "actual_cost": m["actual_cost"],
                "etc_cost": m["etc_cost"],
                "eac_cost": m["eac_cost"],
                "eac_reliable": m["eac_reliable"],
                "eac_variance": m["eac_variance"],
                "eac_overrun_pct": m["eac_overrun_pct"],
                "cost_overrun_pct": m["cost_overrun_pct"],
                "estimated_gross_profit": m["estimated_gross_profit"],
                "estimated_margin_rate": m["estimated_margin_rate"],
                "estimated_margin_reliable": m["estimated_margin_reliable"],
                "target_margin_rate": m["target_margin_rate"],
                "margin_status": m["margin_status"],
                "delay_ratio_pct": m["schedule"]["delay_ratio_pct"],
                "delay_days": m["schedule"]["delay_days"],
                "max_milestone_delay_days": m["schedule"]["max_milestone_delay_days"],
                "schedule_supervision": m["schedule"]["supervision_owner"],
                "received_amount": m["received_amount"],
                "cash_outflow_amount": m["cash_outflow_amount"],
                "net_cash_flow": m["net_cash_flow"],
                "cash_gap": m["cash_gap"],
                "total_overdue_amount": m["receivable"]["total_overdue_amount"],
                "max_overdue_months": m["receivable"]["max_overdue_months"],
                "supervision_level": m["receivable"]["supervision_level"],
                "top_overrun_category": m["top_overrun_category"],
                "subcontract_loan": m["subcontract_loan"],
                "quality": m["quality"],
            },
            "overrun_categories": overrun_categories,
            "cost_structure_variance": m["cost_structure_variance"],
            "overdue_nodes": overdue_nodes,
            "rectification_items": rectification_items,
        }

    def get_project_lifecycle(self, project_id: int, as_of: Optional[date] = None, *, connection=None) -> Dict[str, Any]:
        """返回单项目的非阻塞制度生命线、流程倒挂、证据三态与制度时限检出。"""
        detail = self.get_project_detail(project_id, as_of=as_of, connection=connection)
        return {
            "project": {
                "id": detail["project"]["id"],
                "project_code": detail["project"]["project_code"],
                "name": detail["project"]["name"],
                "status": detail["project"]["status"],
                "business_type": detail["project"]["business_type"],
                "scale_level": detail["project"]["scale_level"],
                "project_manager": detail["project"]["project_manager"],
            },
            "lifecycle": detail["process_lifecycle"],
            "contracts": detail["contracts"],
            "evidences": detail["evidences"],
            "clues": detail["clues"],
        }

    def get_project_profit_bridge(self, project_id: int, as_of: Optional[date] = None) -> Dict[str, Any]:
        """返回单项目的财务已入账口径 vs 项目经营测算口径双利润视图及差额拆解。"""
        detail = self.get_project_detail(project_id, as_of=as_of)
        m = detail["metrics"]
        return {
            "project_id": project_id,
            "project_code": detail["project"]["project_code"],
            "project_name": detail["project"]["name"],
            "as_of_date": m["as_of_date"],
            "dual_profit_view": m["dual_profit_view"],
            "trust_summary": m["trust_summary"],
            "labor_crosscheck": m.get("labor_crosscheck"),
            "commercial_funnel": m.get("commercial_funnel"),
        }

    def get_project_impact_graph(self, project_id: int, as_of: Optional[date] = None) -> Dict[str, Any]:
        """返回单项目的五维关联结论、制度/合同传导链与轻量实体影响流图（严格区分硬阻塞与待核查关联）。"""
        with self.db.read_session() as conn:
            summaries_map, _, _, settlements_map_obj, _ = self._portfolio(conn, as_of)
        detail = summaries_map.get(int(project_id))
        if not detail:
            raise KeyError(f"项目 ID {project_id} 不存在")
        lc = detail["process_lifecycle"]
        p = detail["project"]
        m = detail["metrics"]
        settlements_map = {pid: s.to_dict() for pid, s in settlements_map_obj.items()}
        analogues = match_historical_analogues(
            detail, list(summaries_map.values()), settlements_map, max_negative=1, max_positive=1,
        )
        observed = list(detail["correlations"])
        analogue_corr = build_historical_analogue_correlation(detail, analogues)
        if analogue_corr:
            observed.append(analogue_corr)
        return {
            "project_id": project_id,
            "project_code": p.get("project_code") or "未编号",
            "project_name": p["name"],
            "project_manager": p.get("project_manager") or "",
            "branch": p.get("branch") or "",
            "customer_name": p.get("customer_name") or "",
            "status": p.get("status") or "",
            "overall_alert_level": m.get("overall_alert_level") or "未评估",
            "as_of_date": m["as_of_date"],
            "impact_chains": lc["impact_chains"],
            "flow_paths": detail["attribution"]["flow_paths"],
            "processes": lc["processes"],
            "handoffs": lc["handoffs"],
            "stage_summary": [
                {key: stage[key] for key in ("key", "name", "process_id", "process_name", "state", "status",
                                            "color", "owner_role", "missing_count", "inversion_count")}
                for stage in lc["stages"]
            ],
            "graph": lc["graph"],
            "observed_correlations": observed,
            **build_project_causal_view(detail),
        }

    def get_portfolio_correlations(self, as_of: Optional[date] = None) -> Dict[str, Any]:
        """返回全公司跨项目五维关联诊断（含跨项目人工分摊一致性校验 !=100%）。"""
        with self.db.read_session() as conn:
            summaries_map, *_ = self._portfolio(conn, as_of)
            projects_by_id = {int(p.id): p for p in ProjectRepo.list_all(conn) if p.id is not None}
            labor_by_project = LaborRepo.group_all_by_project(conn)
            ts_by_project: Dict[int, List[TimesheetEntry]] = defaultdict(list)
            for t in TimesheetRepo.list(conn):
                ts_by_project[t.project_id].append(t)
        labor_anomalies = detect_portfolio_labor_allocation_anomalies(
            projects_by_id, labor_by_project, ts_by_project, as_of=as_of,
        )
        ref_str = (as_of or date.today()).isoformat()
        return build_portfolio_correlations(
            list(summaries_map.values()), ref_str, labor_allocation_anomalies=labor_anomalies,
        )

    def get_program_group_consolidation(self, program_group: str, as_of: Optional[date] = None) -> Dict[str, Any]:
        """返回同一项目群内多合同/多项目合并与单拆盈亏对照。"""
        group = (program_group or "").strip()
        if not group:
            raise KeyError("项目群名称不能为空")
        with self.db.read_session() as conn:
            summaries_map, *_ = self._portfolio(conn, as_of)
        matched = [
            s for s in summaries_map.values()
            if (s["project"].get("program_group") or "").strip() == group
        ]
        return build_program_group_consolidation(group, matched)

    def get_project_attribution(self, project_id: int, as_of: Optional[date] = None) -> Dict[str, Any]:
        """返回单项目 4 条归因定位树（利润/成本、回款/发票、交付过程、跨期停滞项）及关联项目群并表。"""
        detail = self.get_project_detail(project_id, as_of=as_of)
        pg = (detail["project"].get("program_group") or "").strip()
        consolidation = self.get_program_group_consolidation(pg, as_of=as_of) if pg else None
        # 若属于多项目群，重跑 A1 以便利润归因带入并表口径差
        if consolidation and consolidation.get("project_count", 0) >= 2:
            m = detail["metrics"]
            g_margin = consolidation.get("group_margin_rate_pct")
            p_margin = m.get("estimated_margin_rate")
            if g_margin is not None and p_margin is not None and m.get("has_contract"):
                delta = round(abs(float(p_margin) - float(g_margin)), 2)
                detail["attribution"]["profit_and_cost"]["program_group_margin_pct"] = g_margin
                detail["attribution"]["profit_and_cost"]["scope_margin_delta_pct"] = delta
        return {
            "project_id": project_id,
            "project_code": detail["project"].get("project_code") or "未编号",
            "project_name": detail["project"]["name"],
            "program_group": pg,
            "as_of_date": detail["metrics"]["as_of_date"],
            "attribution": detail["attribution"],
            "program_group_consolidation": consolidation,
            "findings": detail["findings"],
        }

    def list_project_invoices(self, project_id: int) -> Dict[str, Any]:
        with self.db.read_session() as conn:
            project = ProjectRepo.get(conn, project_id)
            if not project:
                raise KeyError(f"项目 ID {project_id} 不存在")
            items = [inv.to_dict() for inv in InvoiceTrackingRepo.list_by_project(conn, project_id)]
        return {
            "project_id": project_id,
            "project_name": project.name,
            "items": items,
        }

    def get_project_forecast_bundle(self, project_id: int, as_of: Optional[date] = None) -> Dict[str, Any]:
        """返回单项目第一层确定性趋势预判 + 第二层历史同类项目正反镜鉴证据包。"""
        detail = self.get_project_detail(project_id, as_of=as_of)
        all_summaries = self.list_projects(as_of=as_of)
        with self.db.read_session() as conn:
            settlements_map = {pid: s.to_dict() for pid, s in SettlementRepo.map_all(conn).items()}
        forecast = build_project_trend_forecast(detail, all_summaries, settlements_map, as_of=as_of)
        return {
            "project": detail["project"],
            "metrics": detail["metrics"],
            "findings": detail["findings"],
            "data_gaps": detail["data_gaps"],
            "forecast": forecast,
        }

    def get_project_cost_trace(self, project_id: int, as_of: Optional[date] = None) -> Dict[str, Any]:
        """成本形成与逐层追溯：总成本 -> 科目 -> 当期偏差 -> 逐笔明细 -> 供应商/合同/人员工时 -> 确认状态与数据缺口。"""
        detail = self.get_project_detail(project_id, as_of=as_of)
        p = detail["project"]
        m = detail["metrics"]
        ledgers = detail.get("ledgers") or []
        from types import SimpleNamespace
        ledger_ns = [
            SimpleNamespace(
                raw=l,
                entry_type=l.get("entry_type", ""),
                amount_scope=l.get("amount_scope", "transaction"),
                batch_as_of=l.get("batch_as_of", ""),
                occurred_date=l.get("occurred_date", ""),
                import_batch_id=l.get("import_batch_id") or 0,
            )
            for l in ledgers if not l.get("is_voided")
        ]
        eff_cost_ns, _, _ = effective_ledgers_for_type(ledger_ns, "实际成本")  # type: ignore[arg-type]
        cost_rows = [item.raw for item in eff_cost_ns]
        cash_rows = [l for l in ledgers if not l.get("is_voided") and l.get("entry_type") in ("现金支出", "分包借款", "借款冲抵")]
        contracts = detail.get("contracts") or []
        contract_map = {c["id"]: c for c in contracts if c.get("id") is not None}
        timesheets = detail.get("timesheets") or []
        labor_allocs = detail.get("labor_allocations") or []

        by_cat: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        for row in cost_rows:
            cid = row.get("contract_id")
            cinfo = contract_map.get(cid) if cid else None
            acct_status = row.get("accounting_status") or (
                "财务已入账" if row.get("data_source_trust") == "财资部确认" else "已发生未入账"
            )
            norm_cat, _ = normalize_cost_category(row.get("category") or "")
            cat_key = norm_cat or row.get("category") or "其他未归类成本"
            by_cat[cat_key].append({
                "id": row.get("id"),
                "occurred_date": row.get("occurred_date"),
                "service_period": row.get("service_period") or str(row.get("occurred_date") or "")[:7],
                "amount": float(row.get("amount") or 0.0),
                "accounting_status": acct_status,
                "data_source_trust": row.get("data_source_trust") or "填报数据",
                "counterparty": row.get("counterparty") or (cinfo.get("counterparty") if cinfo else "") or "待补充",
                "contract_no": cinfo.get("contract_no") if cinfo else "",
                "voucher_no": row.get("voucher_no") or row.get("source_ref") or "待补充凭据",
                "description": row.get("description") or "",
            })

        categories_drilldown = []
        for item in m.get("cost_structure_variance") or []:
            cat = item["category"]
            rows = sorted(by_cat.get(cat, []), key=lambda x: x["occurred_date"] or "", reverse=True)
            booked = round(sum(r["amount"] for r in rows if r["accounting_status"] == "财务已入账"), 2)
            unbooked = round(sum(r["amount"] for r in rows if r["accounting_status"] != "财务已入账"), 2)
            categories_drilldown.append({
                **item,
                "financial_booked_amount": booked,
                "incurred_unbooked_amount": unbooked,
                "entry_count": len(rows),
                "entries": rows,
            })

        sub_contracts = [c for c in contracts if c.get("contract_type") == "分包合同"]
        procurement_subcontract_trace = []
        for sc in sub_contracts:
            cid = sc.get("id")
            paid = round(sum(
                float(r.get("amount") or 0.0) for r in cash_rows
                if r.get("entry_type") == "现金支出" and (r.get("contract_id") == cid or (sc.get("counterparty") and sc.get("counterparty") == r.get("counterparty")))
            ), 2)
            booked_cost = round(sum(
                float(r.get("amount") or 0.0) for r in cost_rows
                if r.get("contract_id") == cid
            ), 2)
            amt = float(sc.get("amount") or 0.0)
            procurement_subcontract_trace.append({
                "contract_id": cid,
                "contract_no": sc.get("contract_no"),
                "supplier": sc.get("counterparty") or "待补充供应商",
                "title": sc.get("title"),
                "contract_amount": amt,
                "booked_cost_amount": booked_cost,
                "paid_amount": paid,
                "unpaid_amount": round(max(0.0, amt - paid), 2),
                "payment_terms": sc.get("payment_terms_summary") or "未填写",
                "status": sc.get("status"),
            })

        labor_crosscheck = m.get("labor_crosscheck") or {}
        labor_trace = {
            "timesheet_count": len(timesheets),
            "approved_count": sum(1 for t in timesheets if t.get("review_status") == "已审核"),
            "settled_count": sum(1 for t in timesheets if t.get("settled_to_ledger")),
            "pending_allocation_amount": detail.get("pending_labor_allocation", 0.0),
            "pending_allocation_count": detail.get("pending_labor_count", 0),
            "timesheets": timesheets[:60],
            "labor_allocations": labor_allocs[:60],
            "crosscheck": labor_crosscheck,
        }

        missing_access_needs = []
        if not any(r.get("counterparty") and r.get("counterparty") != "待补充" for cat in categories_drilldown for r in cat["entries"]):
            missing_access_needs.append({"item": "供应商/往来方明细", "template": "附件13成本台账可选列（counterparty）", "note": "当前流水未登记具体供应商，需在数据中心或单笔补录中补充，不模拟数据。"})
        if not any(r.get("voucher_no") and r.get("voucher_no") != "待补充凭据" for cat in categories_drilldown for r in cat["entries"]):
            missing_access_needs.append({"item": "财务凭证号/原始单据号", "template": "附件13成本台账可选列（voucher_no）", "note": "用于核对财务ERP已入账成本凭证。"})
        if not sub_contracts and float((m.get("cost_breakdown") or {}).get("外协服务费", 0.0) or 0.0) > 0:
            missing_access_needs.append({"item": "分包/采购合同台账", "template": "合同台账（分包合同类型）", "note": "已发生外协费用但尚未录入分包合同付款条件与供应商。"})

        return {
            "project_id": project_id,
            "project_code": p.get("project_code") or "待编号",
            "project_name": p.get("name"),
            "as_of_date": m.get("as_of_date"),
            "summary": {
                "actual_cost": m.get("actual_cost", 0.0),
                "target_cost": m.get("target_cost", 0.0),
                "original_target_cost": m.get("original_target_cost", 0.0),
                "financial_booked_cost": (m.get("dual_profit_view") or {}).get("cost_states", {}).get("financial_booked_cost", 0.0),
                "incurred_unbooked_cost": (m.get("dual_profit_view") or {}).get("cost_states", {}).get("incurred_unbooked_cost", 0.0),
                "period_plan": m.get("period_plan") or {},
            },
            "categories": categories_drilldown,
            "labor_trace": labor_trace,
            "procurement_subcontract_trace": procurement_subcontract_trace,
            "subcontract_loan": m.get("subcontract_loan") or {},
            "missing_access_needs": missing_access_needs,
        }

    def get_project_closeout_check(self, project_id: int, as_of: Optional[date] = None) -> Dict[str, Any]:
        detail = self.get_project_detail(project_id, as_of=as_of)
        return {
            "project_id": project_id,
            "project_name": detail["project"]["name"],
            "project_status": detail["project"]["status"],
            "as_of_date": detail["metrics"]["as_of_date"],
            **detail["closeout_check"],
        }

    def get_latest_ai_triage(self, project_id: int) -> Optional[Dict[str, Any]]:
        with self.db.read_session() as conn:
            row = AITriageRepo.get_latest(conn, project_id)
            return row.to_dict() if row else None
