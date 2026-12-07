"""只读查询与经营分析聚合用例（统一截止日口径 · 双基线对照 · 五问异常解释 · 快照跨期复核）。"""

from __future__ import annotations

import sqlite3
from collections import defaultdict
from contextlib import nullcontext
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
from pmp.domain.diagnosis import (
    build_cross_risk_correlations,
    build_structured_findings,
    collect_data_gaps,
    compare_snapshots,
)
from pmp.domain.forecast import build_project_trend_forecast
from pmp.domain.models import (
    BaselinePlan,
    ChangeAndRiskRecord,
    Contract,
    CostAndCashLedger,
    EntityLink,
    EvidenceItem,
    ExtractedClue,
    FieldDefinition,
    LaborAllocation,
    Project,
    ProjectSnapshot,
    ProcessSettlement,
    SettlementAndCloseout,
    TimesheetEntry,
)
from pmp.domain.process_engine import evaluate_project_process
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
    AuditRepo,
    BaselineRepo,
    ChangeRiskRepo,
    ClueRepo,
    ContractRepo,
    EntityLinkRepo,
    EvidenceRepo,
    FieldDefRepo,
    ImportRepo,
    LedgerRepo,
    ProjectRepo,
    SettlementRepo,
    SnapshotRepo,
    TimesheetRepo,
)


from pmp.infra.repos.labor_repo import LaborRepo
from pmp.infra.repos.settlement_repo import ProcessSettlementRepo


def _branch_performance(branch: str, projects: list[dict]) -> dict:
    metrics = [row["metrics"] for row in projects]
    covered = [row for row in metrics if row["has_contract"] and row["eac_reliable"]]
    forecast = [row for row in metrics if row["eac_reliable"]]
    contracts = sum(row["contract_amount"] for row in metrics)
    covered_contracts = sum(row["contract_amount"] for row in covered)
    covered_cost = sum(row["eac_cost"] for row in covered)
    received = sum(row["received_amount"] for row in metrics)
    red = sum(row["overall_alert_level"] == "红" for row in metrics)
    orange = sum(row["overall_alert_level"] == "橙" for row in metrics)
    return {
        "branch": branch, "count": len(projects),
        "active_count": sum(row["project"]["status"] in ("已立项执行", "验收中", "决算中") for row in projects),
        "red_count": red, "orange_count": orange, "high_risk_count": red + orange,
        "contract_amount": round(contracts, 2), "target_cost": round(sum(row["target_cost"] for row in metrics), 2),
        "actual_cost": round(sum(row["actual_cost"] for row in metrics), 2),
        "eac_cost": round(sum(row["eac_cost"] for row in forecast), 2),
        "cost_overrun_amount": round(sum(
            max(0.0, row["actual_cost"] - row["target_cost"], (row["eac_cost"] or 0.0) - row["target_cost"])
            for row in metrics if row["has_budget"]
        ), 2),
        "weighted_margin_rate_pct": round((covered_contracts - covered_cost) / covered_contracts * 100, 2)
            if covered_contracts else None,
        "margin_coverage_count": len(covered), "eac_missing_count": len(metrics) - len(forecast),
        "weighted_target_margin_rate_pct": round(sum(row["target_gross_profit"] for row in metrics) / contracts * 100, 2)
            if contracts > 0 else None,
        "overdue_amount": round(sum(row["receivable"]["total_overdue_amount"] for row in metrics), 2),
        "received_amount": round(received, 2), "collection_rate_pct": round(received / contracts * 100, 2) if contracts > 0 else None,
        "net_cash_flow": round(sum(row["net_cash_flow"] for row in metrics), 2),
    }


class AnalyticsQuery:
    """只读查询服务（同时作为 Web API 读端与 AI Text-to-Tool 确定性底座）。"""

    def __init__(self, db: Database) -> None:
        self.db = db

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
    ) -> Dict[str, Any]:
        ref_date = AnalyticsQuery._resolve_as_of(project, as_of)
        orig_bl = original_baseline or baseline

        schedule_eval = evaluate_schedule_alert(
            baseline.planned_duration_days if baseline else 0,
            baseline.actual_elapsed_days if baseline else 0,
            milestones=baseline.milestones if baseline else [],
            as_of=ref_date,
            original_planned_duration_days=orig_bl.planned_duration_days if orig_bl else None,
        )
        cost_eval = evaluate_cost_and_margin(
            project,
            baseline,
            ledgers,
            as_of=ref_date,
            original_baseline=orig_bl, settlement=settlement,
        )
        receivable_eval = evaluate_receivable_overdue(
            baseline, ledgers, as_of=ref_date,
            milestones=schedule_eval.get("milestones"), evidences=evidences,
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

        process_eval = evaluate_project_process(
            project, baseline, ledgers, changes_risks, settlement,
            cost_eval, schedule_eval, receivable_eval,
            contracts=contracts, evidences=evidences, entity_links=entity_links,
            timesheets=timesheets, labor_rows=labor_rows, as_of=ref_date,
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
        findings = build_structured_findings(
            project, baseline, orig_bl, scoped_ledgers, cost_eval, schedule_eval, receivable_eval, quality_eval,
            source_summary=source_summary, process_eval=process_eval,
        )
        # 仅将已确认事实/流程倒挂/预测风险计入综合红橙黄等级；纯“待核实线索”不静默拉高综合红灯
        confirmed_finding_alerts = [
            f["alert_level"] for f in findings if f.get("risk_nature") != "待核实线索"
        ]
        overall = compute_overall_alert(
            schedule_eval, cost_eval, receivable_eval, quality_eval,
            [risk.alert_level for risk in open_risks] + confirmed_finding_alerts,
        )
        correlations = build_cross_risk_correlations(findings, cost_eval, schedule_eval, receivable_eval)

        latest_change: Optional[Dict[str, Any]] = None
        if latest_snapshots and len(latest_snapshots) >= 2:
            latest_change = compare_snapshots(latest_snapshots[1].to_dict(), latest_snapshots[0].to_dict())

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
            "contracts": [c.to_dict() for c in (contracts or [])],
            "evidences": [e.to_dict() for e in (evidences or [])],
            "clues": [c.to_dict() for c in (clues or [])],
            "findings": findings,
            "process_settlements": [row.to_dict() for row in settlements],
            "data_gaps": data_gaps,
            "correlations": correlations,
            "source_summary": source_summary or {},
            "latest_change": latest_change,
            "settlement_summary": {
                "pre_acceptance_status": settlement.pre_acceptance_status if settlement else "未开始",
                "final_acceptance_status": settlement.final_acceptance_status if settlement else "未开始",
                "settlement_status": settlement.settlement_status if settlement else "未开始",
                "archive_completed": settlement.archive_completed if settlement else False,
            },
        }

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
            ts_all = TimesheetRepo.list(conn)
            ts_map: Dict[int, List[TimesheetEntry]] = defaultdict(list)
            for t in ts_all:
                ts_map[t.project_id].append(t)
            field_defs = FieldDefRepo.list_all(conn, active_only=True)
            snaps_map = SnapshotRepo.map_latest_two_by_project(conn)
            batches = {b.id: b for b in ImportRepo.list_batches(conn, limit=100)}

        kw = keyword.strip().lower()
        results: List[Dict[str, Any]] = []
        for proj in projects:
            pid = int(proj.id)  # type: ignore[arg-type]
            if business_type and proj.business_type != business_type:
                continue
            if scale_level and proj.scale_level != scale_level:
                continue
            if status and proj.status != status:
                continue
            if branch and proj.branch != branch:
                continue
            if (
                kw
                and kw not in proj.name.lower()
                and kw not in proj.project_code.lower()
                and kw not in proj.project_manager.lower()
                and kw not in proj.customer_name.lower()
            ):
                continue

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
            )
            if alert_level and summary["metrics"]["overall_alert_level"] != alert_level:
                continue
            results.append(summary)
        return results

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
            field_defs = FieldDefRepo.list_all(conn, active_only=True)
            audits = [a.to_dict() for a in AuditRepo.list(conn, project_id=project_id, limit=60)]
            snapshots = SnapshotRepo.list_by_project(conn, project_id, limit=20)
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

        summary = self._assemble_project_summary(
            project, current_bl, ledgers, changes_risks, settlement,
            as_of=as_of, original_baseline=orig_bl, source_summary=src_summary,
            latest_snapshots=snapshots[:2], process_settlements=process_settlements,
            labor_rows=labor_rows, field_defs=field_defs,
            contracts=contracts, evidences=evidences, entity_links=entity_links,
            timesheets=ts_objs, clues=clues,
        )
        unsettled = [t for t in timesheets if t["review_status"] == "已审核" and not t["settled_to_ledger"]]

        return {
            **summary,
            "baselines": [b.to_dict() for b in baselines],
            "snapshots": [s.to_dict() for s in snapshots],
            "timesheets": timesheets,
            "labor_allocations": [row.to_dict() for row in labor_rows
                                  if row.data_as_of <= summary["metrics"]["as_of_date"]
                                  and row.allocation_month <= summary["metrics"]["as_of_date"][:7]],
            "pending_labor_allocation": round(sum(t["allocated_cost"] for t in unsettled), 2),
            "pending_labor_count": len(unsettled),
            "ledgers": [l.to_dict() for l in ledgers],
            "changes_and_risks": [c.to_dict() for c in changes_risks],
            "settlement": settlement.to_dict() if settlement else None,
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
        )
        with (nullcontext(connection) if connection is not None else self.db.transaction()) as conn:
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

    def get_project_lifecycle(self, project_id: int, as_of: Optional[date] = None) -> Dict[str, Any]:
        """返回单项目的非阻塞制度生命线、流程倒挂、证据三态与制度时限检出。"""
        detail = self.get_project_detail(project_id, as_of=as_of)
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
        """返回单项目的轻量实体关系图与硬依赖传导链（区分硬依赖与待核查关联）。"""
        detail = self.get_project_detail(project_id, as_of=as_of)
        lc = detail["process_lifecycle"]
        return {
            "project_id": project_id,
            "project_name": detail["project"]["name"],
            "as_of_date": detail["metrics"]["as_of_date"],
            "impact_chains": lc["impact_chains"],
            "graph": lc["graph"],
            "observed_correlations": detail["correlations"],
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

    def get_dashboard(self, as_of: Optional[date] = None) -> Dict[str, Any]:
        ref_global = as_of or date.today()
        with self.db.read_session() as conn:
            projects = ProjectRepo.list_all(conn)
            baselines_map = BaselineRepo.map_all_current(conn)
            orig_baselines_map = BaselineRepo.map_all_original(conn)
            ledgers_by_proj = LedgerRepo.group_all_by_project(conn)
            changes_map = ChangeRiskRepo.group_all_by_project(conn)
            settlements_map = SettlementRepo.map_all(conn)
            process_settlements_map = ProcessSettlementRepo.group_all_by_project(conn)
            labor_map = LaborRepo.group_all_by_project(conn)
            field_defs = FieldDefRepo.list_all(conn, active_only=True)
            snaps_map = SnapshotRepo.map_latest_two_by_project(conn)
            monthly_snapshots = SnapshotRepo.group_month_end(conn, ref_global.isoformat())
            batches = {b.id: b for b in ImportRepo.list_batches(conn, limit=100)}

        monthly_buckets = defaultdict(lambda: dict.fromkeys(
            ("actual_cost", "recognized_revenue", "received_amount", "cash_outflow"), 0.0,
        ))
        monthly_has_missing_delta = False
        for pid, ledgers in ledgers_by_proj.items():
            series, missing_delta = monthly_ledger_series(
                [row.to_dict() for row in ledgers],
                [snap.to_dict() for snap in monthly_snapshots.get(pid, [])],
                ref_global,
            )
            monthly_has_missing_delta |= missing_delta
            for month, values in series.items():
                for key, amount in values.items():
                    monthly_buckets[month][key] += amount
        monthly_trend_note = (
            "部分仅含单期累计口径的项目未折算进月度发生额趋势。" if monthly_has_missing_delta else ""
        )

        alert_counts = {"蓝": 0, "黄": 0, "橙": 0, "红": 0, "未评估": 0}
        status_counts = {s: 0 for s in PROJECT_STATUSES}
        by_business_type: Dict[str, Dict[str, Any]] = {}
        branch_projects: Dict[str, list[dict]] = defaultdict(list)
        totals = {k: 0.0 for k in ("contract", "target_cost", "actual_cost", "eac_cost", "received", "cash_outflow", "overdue", "loan")}
        eac_unreliable_count = 0
        data_gap_project_count = 0
        change_stats = {"worsened": 0, "improved": 0, "baseline_only": 0, "tracked_projects": 0}

        high_risk_projects, margin_abnormal_projects, overdue_projects = [], [], []
        risk_matrix, cost_profit_forecast = [], []
        all_summaries_for_forecast: List[Dict[str, Any]] = []
        summary_by_pid: Dict[int, Dict[str, Any]] = {}

        aging_tiers = list(reversed(RECEIVABLE_OVERDUE_MONTH_TIERS))
        aging_defs = [
            (label, f"{months}~{aging_tiers[index + 1][0]}个月 · {label}" if index + 1 < len(aging_tiers)
             else f"≥{months}个月 · {label}", level)
            for index, (months, label, level) in enumerate(aging_tiers)
        ]
        aging_map = {
            k: {"tier": k, "label": lbl, "alert_level": lvl, "amount": 0.0, "project_count": 0, "projects": []}
            for k, lbl, lvl in aging_defs
        }

        for proj in projects:
            pid = int(proj.id)  # type: ignore[arg-type]
            src_summary: Dict[str, Any] = {}
            if proj.last_import_batch_id and proj.last_import_batch_id in batches:
                b = batches[proj.last_import_batch_id]
                src_summary = {
                    "import_batch_id": b.id,
                    "filename": b.filename,
                    "data_source_trust": b.data_source_trust,
                    "data_as_of": b.data_as_of,
                    "updated_at": b.created_at,
                    "source_label": f"{b.filename}（截止 {b.data_as_of}）",
                }
            summary = self._assemble_project_summary(
                proj,
                baselines_map.get(pid),
                ledgers_by_proj.get(pid, []),
                changes_map.get(pid, []),
                settlements_map.get(pid),
                as_of=as_of,
                original_baseline=orig_baselines_map.get(pid),
                source_summary=src_summary,
                latest_snapshots=snaps_map.get(pid),
                process_settlements=process_settlements_map.get(pid),
                labor_rows=labor_map.get(pid), field_defs=field_defs,
            )
            all_summaries_for_forecast.append(summary)
            summary_by_pid[pid] = summary
            p = summary["project"]
            m = summary["metrics"]
            lvl = m["overall_alert_level"]
            alert_counts[lvl] = alert_counts.get(lvl, 0) + 1
            status_counts[p["status"]] = status_counts.get(p["status"], 0) + 1

            if summary["data_gaps"]:
                data_gap_project_count += 1
            if not m["eac_reliable"]:
                eac_unreliable_count += 1

            lc = summary.get("latest_change")
            if lc:
                change_stats["tracked_projects"] += 1
                tr = lc.get("overall_trend", "")
                if "恶化" in tr or "新增" in tr:
                    change_stats["worsened"] += 1
                elif "仅基线调整" in tr:
                    change_stats["baseline_only"] += 1
                elif "改善" in tr:
                    change_stats["improved"] += 1

            totals["contract"] += m["contract_amount"]
            totals["target_cost"] += m["target_cost"]
            totals["actual_cost"] += m["actual_cost"]
            totals["eac_cost"] += m["projected_total_cost"]
            totals["received"] += m["received_amount"]
            totals["cash_outflow"] += m["cash_outflow_amount"]
            totals["overdue"] += m["receivable"]["total_overdue_amount"]
            totals["loan"] += m["subcontract_loan"]["outstanding_loan_amount"]

            business = by_business_type.setdefault(p["business_type"], {
                "business_type": p["business_type"], "count": 0, "contract_amount": 0.0, "high_risk_count": 0,
            })
            business["count"] += 1
            business["contract_amount"] = round(business["contract_amount"] + m["contract_amount"], 2)
            business["high_risk_count"] += lvl in ("红", "橙")
            branch_projects[p["branch"]].append(summary)

            if p["status"] not in ("商机筹备", "已终止"):
                risk_matrix.append({
                    "id": p["id"], "project_code": p["project_code"], "name": p["name"],
                    "branch": p["branch"], "project_manager": p["project_manager"], "status": p["status"],
                    "contract_amount": m["contract_amount"], "delay_ratio_pct": m["schedule"]["delay_ratio_pct"],
                    "eac_overrun_pct": m["eac_overrun_pct"] if m["eac_reliable"] else m["cost_overrun_pct"],
                    "cost_overrun_pct": m["cost_overrun_pct"], "eac_reliable": m["eac_reliable"],
                    "eac_variance": m["eac_variance"] if m["eac_reliable"] else m["cost_variance"],
                    "overall_alert_level": lvl, "top_overrun_category": m["top_overrun_category"],
                    "overdue_amount": m["receivable"]["total_overdue_amount"],
                    "supervision_level": m["receivable"]["supervision_level"],
                    "open_risk_count": m["open_risk_count"],
                })
                cost_profit_forecast.append({
                    "id": p["id"], "project_code": p["project_code"], "name": p["name"],
                    "contract_amount": m["contract_amount"], "recognized_revenue": m["recognized_revenue"],
                    "target_cost": m["target_cost"], "actual_cost": m["actual_cost"],
                    "eac_cost": m["projected_total_cost"], "eac_reliable": m["eac_reliable"],
                    "estimated_gross_profit": m["estimated_gross_profit"], "target_gross_profit": m["target_gross_profit"],
                    "estimated_margin_rate": m["estimated_margin_rate"], "target_margin_rate": m["target_margin_rate"],
                    "eac_overrun_pct": m["eac_overrun_pct"] if m["eac_reliable"] else m["cost_overrun_pct"],
                })

            seen_tiers = set()
            for node in m["receivable"]["items"]:
                tier = node["supervision_level"]
                if tier in aging_map and node["unpaid_amount"] > 0 and node.get("overdue_calendar_months", 0) >= 1:
                    aging_map[tier]["amount"] = round(aging_map[tier]["amount"] + node["unpaid_amount"], 2)
                    if p["id"] not in seen_tiers:
                        seen_tiers.add(p["id"])
                        aging_map[tier]["project_count"] += 1
                        aging_map[tier]["projects"].append({
                            "id": p["id"], "name": p["name"], "project_manager": p["project_manager"],
                            "unpaid_amount": node["unpaid_amount"], "overdue_months": node["overdue_months"],
                        })

            if lvl in ("红", "橙") or (lc and ("恶化" in lc.get("overall_trend", "") or "新增" in lc.get("overall_trend", ""))):
                high_risk_projects.append({
                    "id": p["id"], "project_code": p["project_code"] or "未编号", "name": p["name"],
                    "branch": p["branch"], "business_type": p["business_type"],
                    "project_manager": p["project_manager"], "status": p["status"],
                    "overall_alert_level": lvl, "alert_reasons": m["alert_reasons"],
                    "cost_overrun_pct": m["cost_overrun_pct"], "eac_overrun_pct": m["eac_overrun_pct"],
                    "eac_reliable": m["eac_reliable"], "eac_variance": m["eac_variance"],
                    "top_overrun_category": m["top_overrun_category"],
                    "delay_ratio_pct": m["schedule"]["delay_ratio_pct"],
                    "max_milestone_delay_days": m["schedule"]["max_milestone_delay_days"],
                    "overdue_amount": m["receivable"]["total_overdue_amount"],
                    "cash_gap": m["cash_gap"], "open_risk_count": m["open_risk_count"],
                    "data_as_of": m["as_of_date"],
                    "data_gaps_count": len(summary["data_gaps"]),
                    "findings_count": len(summary["findings"]),
                    "change_trend": lc["overall_trend"] if lc else "单期数据",
                })

            if m["margin_alert"]:
                margin_abnormal_projects.append({
                    "id": p["id"], "project_code": p["project_code"] or "未编号", "name": p["name"],
                    "project_manager": p["project_manager"], "contract_amount": m["contract_amount"],
                    "estimated_margin_rate": m["estimated_margin_rate"], "target_margin_rate": m["target_margin_rate"],
                    "estimated_gross_profit": m["estimated_gross_profit"], "margin_status": m["margin_status"],
                })

            if m["receivable"]["total_overdue_amount"] > 0:
                overdue_projects.append({
                    "id": p["id"], "project_code": p["project_code"] or "未编号", "name": p["name"],
                    "project_manager": p["project_manager"], "branch": p["branch"],
                    "overdue_amount": m["receivable"]["total_overdue_amount"],
                    "max_overdue_months": m["receivable"]["max_overdue_months"],
                    "max_overdue_calendar_months": m["receivable"]["max_overdue_calendar_months"],
                    "supervision_level": m["receivable"]["supervision_level"],
                    "alert_level": m["receivable"]["alert_level"],
                })

        # 第二阶段确定性初筛：未来 30~60 天潜在滑坡候选池（零大模型调用，全量快速筛查）
        settlements_dict_map = {pid: s.to_dict() for pid, s in settlements_map.items()}
        potential_slippage_projects: List[Dict[str, Any]] = []
        for pid, summary in summary_by_pid.items():
            p = summary["project"]
            if p["status"] not in ("已立项执行", "验收中", "决算中"):
                continue
            pseudo_detail = {
                **summary,
                "ledgers": [l.to_dict() for l in ledgers_by_proj.get(pid, [])],
                "changes_and_risks": [c.to_dict() for c in changes_map.get(pid, [])],
                "snapshots": [s.to_dict() for s in (snaps_map.get(pid) or [])],
            }
            fc = build_project_trend_forecast(
                pseudo_detail, all_summaries_for_forecast, settlements_dict_map, as_of=as_of
            )
            if fc["is_early_slippage_candidate"]:
                curr_lvl = fc["current_alert_level"]
                is_hidden_warning = curr_lvl in ("蓝", "黄")
                potential_slippage_projects.append({
                    "id": p["id"],
                    "project_code": p["project_code"] or "未编号",
                    "name": p["name"],
                    "branch": p["branch"],
                    "business_type": p["business_type"],
                    "project_manager": p["project_manager"],
                    "status": p["status"],
                    "overall_alert_level": curr_lvl,
                    "trajectory_verdict": fc["trajectory_verdict"],
                    "slippage_score": fc["slippage_score"],
                    "confidence_level": fc["confidence"]["level"],
                    "confidence_code": fc["confidence"]["code"],
                    "is_hidden_warning": is_hidden_warning,
                    "primary_reason": fc["slippage_reasons"][0] if fc["slippage_reasons"] else "多维趋势转弱",
                    "slippage_reasons": fc["slippage_reasons"][:2],
                    "projected_overdue_60d": fc["dimensions"]["receivable_cashflow"]["projected_overdue_60d"],
                    "months_to_budget_breach": fc["dimensions"]["cost_burn"]["months_to_budget_breach"],
                })
        potential_slippage_projects.sort(
            key=lambda x: (-x["slippage_score"], -(1 if x["is_hidden_warning"] else 0), -ALERT_SEVERITY.get(x["overall_alert_level"], 0))
        )

        high_risk_projects.sort(key=lambda x: (-ALERT_SEVERITY.get(x["overall_alert_level"], -1), -x["eac_overrun_pct"]))
        margin_abnormal_projects.sort(key=lambda x: x["estimated_margin_rate"])
        overdue_projects.sort(key=lambda x: (-x["overdue_amount"], -x["max_overdue_months"]))
        cost_profit_forecast.sort(key=lambda x: (-x["eac_overrun_pct"], x["estimated_margin_rate"]))

        monthly_trend = [
            {
                "month": ym,
                "recognized_revenue": round(monthly_buckets[ym]["recognized_revenue"], 2),
                "actual_cost": round(monthly_buckets[ym]["actual_cost"], 2),
                "received_amount": round(monthly_buckets[ym]["received_amount"], 2),
                "cash_outflow": round(monthly_buckets[ym]["cash_outflow"], 2),
                "net_cash_flow": round(monthly_buckets[ym]["received_amount"] - monthly_buckets[ym]["cash_outflow"], 2),
            }
            for ym in sorted(monthly_buckets.keys())[-8:]
        ]

        evaluated_total = sum(v for k, v in alert_counts.items() if k != "未评估")
        health_rate = round(((alert_counts["蓝"] + alert_counts["黄"]) / evaluated_total) * 100.0, 1) if evaluated_total else 0.0

        return {
            "kpi": {
                "as_of_date": ref_global.isoformat(),
                "rule_version": RULE_ENGINE_VERSION,
                "total_projects": len(projects),
                "evaluated_projects": evaluated_total,
                "unassessed_count": alert_counts["未评估"],
                "health_rate_pct": health_rate,
                "red_count": alert_counts["红"],
                "orange_count": alert_counts["橙"],
                "yellow_count": alert_counts["黄"],
                "blue_count": alert_counts["蓝"],
                "total_contract_amount": round(totals["contract"], 2),
                "total_target_cost": round(totals["target_cost"], 2),
                "total_actual_cost": round(totals["actual_cost"], 2),
                "total_eac_cost": round(totals["eac_cost"], 2),
                "eac_unreliable_count": eac_unreliable_count,
                "data_gap_project_count": data_gap_project_count,
                "total_received_amount": round(totals["received"], 2),
                "total_cash_outflow": round(totals["cash_outflow"], 2),
                "total_net_cash_flow": round(totals["received"] - totals["cash_outflow"], 2),
                "total_overdue_amount": round(totals["overdue"], 2),
                "total_outstanding_loan": round(totals["loan"], 2),
                "overall_collection_rate_pct": round((totals["received"] / totals["contract"]) * 100.0, 1) if totals["contract"] > 0 else 0.0,
                "change_stats": change_stats,
            },
            "rule_governance": get_rule_governance_spec(),
            "charts": {
                "risk_matrix": risk_matrix,
                "overdue_aging_buckets": [aging_map[k] for k, _, _ in aging_defs],
                "cost_profit_forecast": cost_profit_forecast[:6],
                "monthly_trend": monthly_trend,
                "monthly_trend_note": monthly_trend_note,
            },
            "alert_distribution": alert_counts,
            "status_distribution": status_counts,
            "by_business_type": sorted(by_business_type.values(), key=lambda x: -x["contract_amount"]),
            "by_branch": sorted((_branch_performance(name, rows) for name, rows in branch_projects.items()),
                                key=lambda row: (-row["contract_amount"], row["branch"])),
            "high_risk_projects": high_risk_projects,
            "potential_slippage_projects": potential_slippage_projects[:8],
            "margin_abnormal_projects": margin_abnormal_projects[:8],
            "overdue_projects": overdue_projects[:8],
        }
