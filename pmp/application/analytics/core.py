"""核心元数据、单项目体检装配与组合批量聚合底座。"""

from __future__ import annotations

import hashlib
import json
import sqlite3
from collections import defaultdict
from contextlib import nullcontext
from dataclasses import replace
from datetime import date
from typing import Any, Dict, List, Optional

from pmp.domain.config import (
    ALERT_SEVERITY,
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
    evaluate_data_completeness,
)
from pmp.domain.forecast import build_project_trend_forecast, match_historical_analogues
from pmp.domain.models import (
    BaselinePlan,
    ChangeAndRiskRecord,
    CompiledOntologyRule,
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
from pmp.domain.lifecycle_linkage import attach_lifecycle_linkage, evaluate_etc_understatement_finding
from pmp.domain.process_engine import evaluate_project_process
from pmp.domain.payment_nodes import payment_node_links
from pmp.domain.rules import (
    _parse_date,
    compute_overall_alert,
    effective_ledgers_for_type,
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



class CoreAnalyticsMixin:
    def get_metadata(self) -> Dict[str, Any]:
        with self.db.read_session() as conn:
            fields = [f.to_dict() for f in FieldDefRepo.list_all(conn, active_only=False)]
        return {
            "rule_version": RULE_ENGINE_VERSION,
            "business_types": BUSINESS_TYPES,
            "default_margin_by_business_type": DEFAULT_MARGIN_BY_BUSINESS_TYPE,
            "project_sources": PROJECT_SOURCES,
            "decision_types": DECISION_TYPES,
            "scale_levels": SCALE_LEVELS,
            "initiation_basis_types": INITIATION_BASIS_TYPES,
            "project_statuses": PROJECT_STATUSES,
            "branches": BRANCHES,
            "alert_levels": ["蓝", "黄", "橙", "红", "未评估"],
            "risk_measure_statuses": RISK_MEASURE_STATUSES,
            "standard_cost_items": STANDARD_COST_ITEMS,
            "ledger_categories_by_type": LEDGER_CATEGORIES_BY_TYPE,
            "profit_variance_reasons": PROFIT_VARIANCE_REASONS,
            "management_fields": fields,
            "rule_governance": get_rule_governance_spec(),
        }

    def list_field_definitions(self, active_only: bool = False) -> List[Dict[str, Any]]:
        with self.db.read_session() as conn:
            return [f.to_dict() for f in FieldDefRepo.list_all(conn, active_only=active_only)]

    @staticmethod
    def _resolve_as_of(project: Project, explicit_as_of: Optional[date]) -> date:
        if explicit_as_of is not None:
            return explicit_as_of
        parsed = _parse_date(project.data_as_of) if project.data_as_of else None
        return parsed or date.today()

    @staticmethod
    def _assemble_project_summary(
        project: Project,
        baseline: Optional[BaselinePlan],
        ledgers: List[CostAndCashLedger],
        changes_risks: List[ChangeAndRiskRecord],
        settlement: Optional[SettlementAndCloseout],
        as_of: Optional[date] = None,
        original_baseline: Optional[BaselinePlan] = None,
        source_summary: Optional[Dict[str, Any]] = None,
        latest_snapshots: Optional[List[ProjectSnapshot]] = None,
        process_settlements: Optional[List[ProcessSettlement]] = None,
        labor_rows: Optional[List[LaborAllocation]] = None,
        field_defs: Optional[List[FieldDefinition]] = None,
        contracts: Optional[List[Contract]] = None,
        evidences: Optional[List[EvidenceItem]] = None,
        entity_links: Optional[List[EntityLink]] = None,
        timesheets: Optional[List[TimesheetEntry]] = None,
        clues: Optional[List[ExtractedClue]] = None,
        invoices: Optional[List[InvoiceTracking]] = None,
        program_group_consolidation: Optional[Dict[str, Any]] = None,
        compiled_rules: Optional[Dict[str, CompiledOntologyRule]] = None,
        all_baselines: Optional[List[BaselinePlan]] = None,
        risk_cases: Optional[List[Dict[str, Any]]] = None,
    ) -> Dict[str, Any]:
        ref_date = CoreAnalyticsMixin._resolve_as_of(project, as_of)
        def visible(value):
            day = _parse_date(value)
            return day is None or day <= ref_date

        all_changes_by_id = {c.id: c for c in changes_risks if c.id is not None}
        contracts = [row for row in contracts or [] if visible(row.effective_date or row.signed_date)
                     and (not as_of or row.signed_date or row.effective_date or visible(row.created_at))]
        evidences = [row for row in evidences or [] if visible(row.evidence_date)
                     and (not as_of or visible(row.created_at)) and (not as_of or visible(row.verified_at))]
        timesheets = [row for row in timesheets or [] if visible(row.work_date)]
        labor_by_period = defaultdict(list)
        for row in labor_rows or []:
            if visible(row.data_as_of) and row.allocation_month <= ref_date.isoformat()[:7] and visible(row.submission_date):
                labor_by_period[(row.allocation_month, row.source_attachment)].append(row)
        labor_rows = []
        for rows in labor_by_period.values():
            latest = max(rows, key=lambda row: (row.data_as_of, row.import_batch_id or 0))
            labor_rows.extend(row for row in rows if row.import_batch_id == latest.import_batch_id)
        entity_links = [row for row in entity_links or [] if not as_of or visible(row.created_at)]
        clues = [row for row in clues or [] if not as_of or visible(row.created_at)]
        changes_risks = [row for row in changes_risks if not as_of or visible(row.occurred_date or row.created_at)]
        if settlement and as_of:
            # 独立裁剪决算、验收和归档事实，保留已知日期早于截止日的业务记录。
            data = {}
            for field, expected in (
                ("pre_acceptance_date", {"pre_acceptance_status": "未开始"}),
                ("final_acceptance_date", {"final_acceptance_status": "未开始"}),
                ("settlement_completed_date", {"settlement_status": "未开始", "receivable_cleared": False,
                                               "final_cost": 0, "final_revenue": 0, "final_profit": 0, "final_margin_rate": 0}),
                ("archive_completed_date", {"archive_completed": False, "archive_checklist": []}),
                ("closed_at", {}),
            ):
                stamp = getattr(settlement, field)
                if not visible(stamp or settlement.updated_at):
                    data.update({field: "", **expected})
            if not visible(settlement.updated_at):
                data.update(retrospective_notes="", abnormal_close_approved=False, abnormal_close_reason="")
            settlement = replace(settlement, **data)
        visible_snapshots = [
            row for row in latest_snapshots or [] if not as_of or visible(row.snapshot_date)
        ]
        historical = visible_snapshots[0] if visible_snapshots else None
        if as_of and project.data_as_of and not visible(project.data_as_of):
            start_date = _parse_date(project.start_date)
            historical_status = historical.project_status if historical else ""
            project = replace(project, status=historical_status or
                              ("已立项执行" if start_date and start_date <= ref_date else "商机筹备"),
                              satisfaction_score=None)
        if as_of and baseline:
            # 防止未来批准的变更基线覆盖历史时点基线
            linked_ch = all_changes_by_id.get(baseline.linked_change_id) if baseline.linked_change_id else None
            ch_future = bool(linked_ch and not visible(linked_ch.occurred_date or linked_ch.created_at))
            ver_future = not visible(baseline.source_meta.get("version_as_of"))
            data_future = not visible(baseline.source_meta.get("data_as_of"))
            if ch_future or ver_future or data_future:
                if historical and historical.baseline:
                    baseline = BaselinePlan(**historical.baseline)
                elif all_baselines:
                    cand = [
                        b for b in sorted(all_baselines, key=lambda x: x.version, reverse=True)
                        if visible(b.source_meta.get("version_as_of"))
                        and visible(b.source_meta.get("data_as_of"))
                        and not (b.linked_change_id and b.linked_change_id in all_changes_by_id
                                 and not visible(all_changes_by_id[b.linked_change_id].occurred_date or all_changes_by_id[b.linked_change_id].created_at))
                    ]
                    baseline = cand[0] if cand else None
                elif not ch_future and visible(baseline.source_meta.get("version_as_of")):
                    baseline = replace(baseline, actual_elapsed_days=0, etc_cost=None)
                else:
                    baseline = original_baseline if original_baseline and visible(
                        original_baseline.source_meta.get("version_as_of")) else None
        if as_of and original_baseline and not visible(original_baseline.source_meta.get("version_as_of")):
            original_baseline = None
        orig_bl = original_baseline or baseline
        refs = payment_node_links(entity_links, baseline.payment_plan if baseline else [])
        ledgers = [replace(row, payment_milestone=refs["ledger", str(row.id)])
                   if ("ledger", str(row.id)) in refs else row for row in ledgers]
        invoices = [replace(row, payment_milestone=refs["invoice", str(row.id)])
                    if ("invoice", str(row.id)) in refs else row for row in invoices or []]
        process_settlements = [
            replace(row, stage_name=refs["process_settlement", str(row.id)])
            if ("process_settlement", str(row.id)) in refs else row for row in process_settlements or []
        ]

        contract_numbers = {c.id: c.contract_no for c in contracts if c.contract_type in ("主合同", "补充协议")}
        active_income_sum = round(
            sum(float(c.amount or 0.0) for c in contracts if c.contract_type in ("主合同", "补充协议") and c.status != "已终止"),
            2,
        )
        eff_contract_amt = active_income_sum if active_income_sum > 0 else float(project.contract_amount or 0.0)
        schedule_eval = evaluate_schedule_alert(
            baseline.planned_duration_days if baseline else 0,
            baseline.actual_elapsed_days if baseline else 0,
            milestones=baseline.milestones if baseline else [],
            as_of=ref_date,
            original_planned_duration_days=orig_bl.planned_duration_days if orig_bl else None,
        )
        contract_amount_conflict: Optional[Dict[str, Any]] = None
        if active_income_sum > 0 and float(project.contract_amount or 0.0) > 0 and abs(float(project.contract_amount) - active_income_sum) > 0.01:
            contract_amount_conflict = {
                "project_table_amount": round(float(project.contract_amount), 2),
                "active_contracts_sum": active_income_sum,
                "effective_amount": eff_contract_amt,
                "message": f"项目主表合同额(¥{float(project.contract_amount):,.2f})与生效主合同及补充协议之和(¥{active_income_sum:,.2f})不一致，已统一按合同台账之和计算。",
            }
        cost_eval = evaluate_cost_and_margin(
            project,
            baseline,
            ledgers,
            as_of=ref_date,
            original_baseline=orig_bl, settlement=settlement,
            contract_amount_override=eff_contract_amt,
            contract_amount_conflict=contract_amount_conflict,
        )
        receivable_eval = evaluate_receivable_overdue(
            baseline, ledgers, as_of=ref_date,
            milestones=schedule_eval.get("milestones"), evidences=evidences, contract_numbers=contract_numbers,
            contract_amount=eff_contract_amt,
        )
        quality_eval = evaluate_quality_alert(project.satisfaction_score)
        cutoff = ref_date.isoformat()
        by_stage = {}
        for row in sorted(process_settlements or [], key=lambda item: (item.data_as_of, item.import_batch_id or 0, item.id)):
            if row.settlement_date <= cutoff and row.data_as_of <= cutoff:
                by_stage[(row.stage_name, row.settlement_period)] = row
        settlements = list(by_stage.values())
        cost_eval["commercial_funnel"] = evaluate_commercial_funnel(cost_eval, receivable_eval, settlements)
        cost_eval["labor_crosscheck"] = evaluate_labor_crosscheck(baseline, ledgers, labor_rows or [], ref_date)
        cost_eval["missing_custom_fields"] = find_missing_custom_fields(project, project.status, field_defs or [])
        cost_eval["unapproved_drift"] = (
            baseline.unapproved_drift if baseline and baseline.unapproved_drift.get("data_as_of", "") <= cutoff else {}
        )

        invoice_list = [inv for inv in (invoices or []) if not inv.is_voided]
        # v3.0 Phase 1：归因链 A / B / C 确定性评估（先算交付信号以便接入影响图节点）
        delivery_attr = evaluate_delivery_process_signals(
            project, baseline, ledgers, timesheets or [], labor_rows or [],
            changes_risks, evidences or [], settlement, cost_eval, schedule_eval, ref_date,
            clues=clues,
        )
        process_eval = evaluate_project_process(
            project, baseline, ledgers, changes_risks, settlement,
            schedule_eval, receivable_eval,
            contracts=contracts, evidences=evidences, entity_links=entity_links,
            timesheets=timesheets, labor_rows=labor_rows, process_settlements=settlements,
            invoices=invoice_list, clues=clues, period_cost_plan=cost_eval["period_plan"], as_of=ref_date,
            compiled_rules=compiled_rules,
        )
        profit_attr = evaluate_profit_and_cost_attribution(
            project, baseline, ledgers, contracts or [], changes_risks, settlement,
            cost_eval, schedule_eval, ref_date,
            program_group_consolidation=program_group_consolidation,
        )
        receivable_attr = evaluate_receivable_and_invoice_attribution(
            project, ledgers, invoice_list, settlement, cost_eval, receivable_eval, ref_date,
            schedule_eval=schedule_eval, contract_numbers=contract_numbers,
        )

        open_risks = [
            r for r in changes_risks if r.record_type == "风险预警" and r.approval_status != "已闭环"
        ]
        scoped_ledgers, _ = filter_ledgers_as_of(ledgers, ref_date)
        scoped_ledgers = [
            item for kind in dict.fromkeys(row.entry_type for row in scoped_ledgers)
            for item in effective_ledgers_for_type(scoped_ledgers, kind)[0]
        ]
        data_gaps = collect_data_gaps(
            project, baseline, cost_eval, schedule_eval, receivable_eval, as_of=ref_date
        )
        if contract_amount_conflict:
            data_gaps.append({
                "gap_key": "contract_amount_conflict",
                "title": "项目主表合同额与合同台账合计不一致",
                "impact": contract_amount_conflict["message"],
                "severity": "高",
            })
        findings = build_structured_findings(
            project, baseline, orig_bl, scoped_ledgers, cost_eval, schedule_eval, receivable_eval, quality_eval,
            source_summary=source_summary, process_eval=process_eval,
        )
        existing_fkeys = {f["finding_key"] for f in findings}
        default_src = (
            (source_summary or {}).get("source_label")
            or (baseline.source_meta.get("source_ref") if baseline and baseline.source_meta else "")
            or ""
        )
        etc_finding = evaluate_etc_understatement_finding(
            project, baseline, ledgers, [s.to_dict() for s in visible_snapshots], cost_eval, ref_date,
        )
        extra_attr_findings = (*profit_attr["findings"], *receivable_attr["findings"], *delivery_attr["findings"])
        if etc_finding:
            extra_attr_findings = (*extra_attr_findings, etc_finding)
        for attr_f in extra_attr_findings:
            if attr_f["finding_key"] not in existing_fkeys:
                if not attr_f.get("source_refs") and default_src:
                    attr_f = {**attr_f, "source_refs": [default_src]}
                findings.append(attr_f)
                existing_fkeys.add(attr_f["finding_key"])
        findings.sort(key=lambda x: (-ALERT_SEVERITY.get(x["alert_level"], 0), -float(x.get("impact_amount", 0.0))))

        # 仅将已确认事实/流程倒挂/预测风险计入综合红橙黄等级；纯“待核实线索/口径归因提示”不静默拉高综合红灯
        confirmed_finding_alerts = [
            f["alert_level"] for f in findings
            if f.get("risk_nature") not in ("待核实线索", "口径归因提示")
        ]
        overall = compute_overall_alert(
            schedule_eval, cost_eval, receivable_eval, quality_eval,
            [risk.alert_level for risk in open_risks] + confirmed_finding_alerts,
        )
        matrix = compute_overall_alert(schedule_eval, cost_eval, receivable_eval, quality_eval,
                                       [risk.alert_level for risk in open_risks] +
                                       [change.alert_level for change in changes_risks if change.record_type == "变更申请"],
                                       matrix_only=True)
        process_eval["policy_signals"]["article44"] = {
            "alert_level": matrix["overall_alert_level"], "reasons": matrix["alert_reasons"],
        }
        if as_of:
            latest_snapshots = visible_snapshots
            if source_summary and not visible(source_summary.get("data_as_of")):
                source_summary = {}

        latest_change: Optional[Dict[str, Any]] = None
        stagnant_items: List[Dict[str, Any]] = []
        if latest_snapshots and len(latest_snapshots) >= 2:
            snap_dicts = [s.to_dict() for s in latest_snapshots]
            latest_change = compare_snapshots(
                snap_dicts[1], snap_dicts[0], ordered_snapshots=snap_dicts, changes_risks=changes_risks,
            )
            stagnant_items = latest_change.get("stagnant_items") or []
            prev_delta = (latest_change.get("change_attribution_buckets") or {}).get("estimated_profit_delta")
            if prev_delta is not None and cost_eval.get("profit_attribution"):
                cost_eval["profit_attribution"]["vs_prev_snapshot_profit_delta"] = prev_delta

        correlations = build_cross_risk_correlations(
            findings,
            cost_eval,
            schedule_eval,
            receivable_eval,
            process_eval=process_eval,
            changes_risks=changes_risks,
            project=project,
            invoices=invoice_list,
            latest_change=latest_change,
            cases=risk_cases,
        )

        data_completeness = evaluate_data_completeness(
            project,
            baseline,
            scoped_ledgers,
            timesheets or [],
            labor_rows or [],
            settlements,
            contracts or [],
            evidences or [],
            invoice_list,
            changes_risks,
            settlement,
            cost_eval,
            schedule_eval,
            receivable_eval,
            as_of=ref_date,
            open_cases_count=len(open_risks),
        )
        historical_restoration = {
            "as_of_date": ref_date.isoformat(),
            "is_historical_query": as_of is not None,
            "excluded_future_ledger_count": cost_eval.get("excluded_future_ledger_count", 0),
            "has_snapshot_at_or_before": bool(visible_snapshots),
            "restorable_scope": (
                "支持台账流水、变更基线版本、验收/决算日期及复核记录按截止日回溯还原"
                + ("（已命中历史快照）" if visible_snapshots else "（无对应历史快照，工期耗用天数/ETC等非台账字段受历史版本完整度限制）")
            ),
        }

        attribution = {
            "profit_and_cost": {k: v for k, v in profit_attr.items() if k != "findings"},
            "receivable_and_invoice": {k: v for k, v in receivable_attr.items() if k != "findings"},
            "delivery_and_bypass": {k: v for k, v in delivery_attr.items() if k != "findings"},
            "stagnant_items": stagnant_items,
        }
        attach_lifecycle_linkage(project, process_eval, findings, attribution)

        return {
            "project": project.to_dict(),
            "current_baseline": baseline.to_dict() if baseline else None,
            "original_baseline": orig_bl.to_dict() if orig_bl else None,
            "metrics": {
                **cost_eval,
                "schedule": schedule_eval,
                "receivable": receivable_eval,
                "quality": quality_eval,
                "overall_alert_level": overall["overall_alert_level"],
                "alert_reasons": overall["alert_reasons"],
                "open_risk_count": len(open_risks),
                "pending_change_count": sum(
                    1 for r in changes_risks if r.record_type == "变更申请" and r.approval_status == "待审批"
                ),
            },
            "process_lifecycle": process_eval,
            "attribution": attribution,
            "contracts": [c.to_dict() for c in (contracts or [])],
            "evidences": [e.to_dict() for e in (evidences or [])],
            "invoices": [inv.to_dict() for inv in invoice_list],
            "clues": [c.to_dict() for c in (clues or [])],
            "findings": findings,
            "process_settlements": [row.to_dict() for row in settlements],
            "data_gaps": data_gaps,
            "data_completeness": data_completeness,
            "historical_restoration": historical_restoration,
            "correlations": correlations,
            "source_summary": source_summary or {},
            "latest_change": latest_change,
            "settlement": settlement.to_dict() if settlement else None,
            "labor_allocations": [row.to_dict() for row in labor_rows],
            "settlement_summary": {
                "pre_acceptance_status": settlement.pre_acceptance_status if settlement else "未开始",
                "final_acceptance_status": settlement.final_acceptance_status if settlement else "未开始",
                "settlement_status": settlement.settlement_status if settlement else "未开始",
                "archive_completed": settlement.archive_completed if settlement else False,
            },
        }

    def _portfolio(self, conn: sqlite3.Connection, as_of: Optional[date]):
        projects = ProjectRepo.list_all(conn)
        baselines_map = BaselineRepo.map_all_current(conn)
        orig_baselines_map = BaselineRepo.map_all_original(conn)
        ledgers_map = LedgerRepo.group_all_by_project(conn)
        changes_map = ChangeRiskRepo.group_all_by_project(conn)
        settlements_map = SettlementRepo.map_all(conn)
        process_settlements_map = ProcessSettlementRepo.group_all_by_project(conn)
        labor_map = LaborRepo.group_all_by_project(conn)
        contracts_map = ContractRepo.group_all_by_project(conn)
        evidences_map = EvidenceRepo.group_all_by_project(conn)
        links_map = EntityLinkRepo.group_all_by_project(conn)
        clues_map = ClueRepo.group_all_by_project(conn)
        invoices_map = InvoiceTrackingRepo.group_all_by_project(conn)
        ts_all = TimesheetRepo.list(conn)
        ts_map: Dict[int, List[TimesheetEntry]] = defaultdict(list)
        for t in ts_all:
            ts_map[t.project_id].append(t)
        field_defs = FieldDefRepo.list_all(conn, active_only=True)
        compiled_rules_map = CompiledRuleRepo.list_active_map(conn)
        snaps_map = SnapshotRepo.map_latest_two_by_project(conn, as_of.isoformat() if as_of else "")
        batches = {b.id: b for b in ImportRepo.list_batches(conn, limit=-1)}
        summaries = {}
        for proj in projects:
            pid = int(proj.id)
            src_summary: Dict[str, Any] = {}
            if proj.last_import_batch_id and proj.last_import_batch_id in batches:
                b = batches[proj.last_import_batch_id]
                src_summary = {
                    "import_batch_id": b.id,
                    "filename": b.filename,
                    "data_source_trust": b.data_source_trust,
                    "data_as_of": b.data_as_of,
                    "amount_scope": b.amount_scope,
                    "updated_at": b.created_at,
                    "source_label": f"{b.filename}（截止 {b.data_as_of}）",
                }

            summary = self._assemble_project_summary(
                proj,
                baselines_map.get(pid),
                ledgers_map.get(pid, []),
                changes_map.get(pid, []),
                settlements_map.get(pid),
                as_of=as_of,
                original_baseline=orig_baselines_map.get(pid),
                source_summary=src_summary,
                latest_snapshots=snaps_map.get(pid),
                process_settlements=process_settlements_map.get(pid),
                labor_rows=labor_map.get(pid), field_defs=field_defs,
                contracts=contracts_map.get(pid, []),
                evidences=evidences_map.get(pid, []),
                entity_links=links_map.get(pid, []),
                timesheets=ts_map.get(pid, []),
                clues=clues_map.get(pid, []),
                invoices=invoices_map.get(pid, []),
                compiled_rules=compiled_rules_map,
            )
            summaries[pid] = summary
        # 二次汇总：为同一 program_group (>=2项目) 注入并表毛利差与 profit:multi_contract_scope_gap 异常
        pg_groups: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        for s in summaries.values():
            pg = (s["project"].get("program_group") or "").strip()
            if pg:
                pg_groups[pg].append(s)
        for pg, group_rows in pg_groups.items():
            if len(group_rows) < 2:
                continue
            cons = build_program_group_consolidation(pg, group_rows)
            g_margin = cons.get("group_margin_rate_pct")
            if g_margin is None:
                continue
            for s in group_rows:
                m = s["metrics"]
                p_margin = m.get("estimated_margin_rate")
                if p_margin is None or not m.get("estimated_margin_reliable") or not m.get("has_contract"):
                    continue
                delta = round(abs(float(p_margin) - float(g_margin)), 2)
                pa = s["attribution"]["profit_and_cost"]
                pa["program_group_margin_pct"] = g_margin
                pa["scope_margin_delta_pct"] = delta
                if delta >= 10.0 and not any(f["finding_key"] == "profit:multi_contract_scope_gap" for f in s["findings"]):
                    s["findings"].append({
                        "finding_key": "profit:multi_contract_scope_gap",
                        "risk_type": "利润归因",
                        "risk_nature": "口径归因提示",
                        "alert_level": "橙" if delta >= 20.0 else "黄",
                        "supervision_level": "项目管理部核查",
                        "title": "多合同 / 项目群核算口径差异显著",
                        "fact": f"单项目预计毛利率 {float(p_margin):.2f}% vs 项目群「{pg}」合并毛利率 {float(g_margin):.2f}%（差额 {delta:.2f} 个百分点）。",
                        "impact": "单合同盈亏可能因共享成本分摊或关联增补合同未并表而出现极端波动，易引发跨部门利润争议。",
                        "impact_amount": float(pa.get("unassigned_contract_cost", 0.0) or 0.0),
                        "impact_metric_value": delta,
                        "calculation_basis": "比较单项目毛利率与同 program_group 合并毛利率，差额 >= 10 个百分点触发口径归因提示。",
                        "policy_clause": "《销售项目管理办法》第36条、第50条",
                        "verify_actions": ["核对同项目群各关联合同的成本分摊边界，明确单项目考核与项目群并表复盘口径。"],
                        "source_refs": [s.get("source_summary", {}).get("source_label") or f"项目群:{pg}"],
                    })
                    s["findings"].sort(key=lambda x: (-ALERT_SEVERITY.get(x["alert_level"], 0), -float(x.get("impact_amount", 0.0))))
        return summaries, ledgers_map, changes_map, settlements_map, snaps_map

    def list_projects(
        self,
        business_type: str = "",
        scale_level: str = "",
        status: str = "",
        alert_level: str = "",
        branch: str = "",
        keyword: str = "",
        as_of: Optional[date] = None,
    ) -> List[Dict[str, Any]]:
        with self.db.read_session() as conn:
            summaries, *_ = self._portfolio(conn, as_of)
        kw = keyword.strip().lower()
        return [
            summary for summary in summaries.values()
            if (not business_type or summary["project"]["business_type"] == business_type)
            and (not scale_level or summary["project"]["scale_level"] == scale_level)
            and (not status or summary["project"]["status"] == status)
            and (not alert_level or summary["metrics"]["overall_alert_level"] == alert_level)
            and (not branch or summary["project"]["branch"] == branch)
            and (not kw or any(kw in summary["project"][key].lower()
                               for key in ("name", "project_code", "project_manager", "customer_name")))
        ]

    def list_timesheets(self, project_id: Optional[int] = None, review_status: Optional[str] = None) -> List[Dict[str, Any]]:
        with self.db.read_session() as conn:
            projects_map = {p.id: p for p in ProjectRepo.list_all(conn)}
            entries = TimesheetRepo.list(conn, project_id=project_id, review_status=review_status)
        out = []
        for t in entries:
            d = t.to_dict()
            p = projects_map.get(t.project_id)
            d["project_name"] = p.name if p else ""
            d["project_code"] = p.project_code if p else ""
            out.append(d)
        return out

    def list_audits(self, project_id: Optional[int] = None, limit: int = 80) -> List[Dict[str, Any]]:
        with self.db.read_session() as conn:
            return [a.to_dict() for a in AuditRepo.list(conn, project_id=project_id, limit=limit)]
