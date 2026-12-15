"""经营驾驶舱全量指标、月度趋势与 30/60/90 天沙盘聚合。"""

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
from pmp.domain.ontology import load_ontology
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



def compute_portfolio_kpi(
    summaries: list[dict],
    as_of: Optional[date] = None,
) -> Dict[str, Any]:
    """按传入的项目摘要列表确定性聚合组合 KPI（严格限于传入集合，空集返回 0 与 None 口径）。"""
    ref_global = as_of or date.today()
    alert_counts = {"蓝": 0, "黄": 0, "橙": 0, "红": 0, "未评估": 0}
    totals = {
        k: 0.0
        for k in (
            "contract",
            "target_cost",
            "actual_cost",
            "eac_cost",
            "received",
            "cash_outflow",
            "overdue",
            "due_unpaid",
            "overdue_under_1m",
            "priority_collection",
            "loan",
            "projected_loss",
            "target_gross_profit",
            "covered_contract",
            "covered_eac_cost",
        )
    }
    eac_unreliable_count = 0
    margin_coverage_count = 0
    data_gap_project_count = 0
    insufficient_data_count = 0
    projected_loss_count = 0
    major_delivery_risk_count = 0
    executive_decision_count = 0
    worsening_count = 0
    long_stagnant_count = 0
    change_stats = {"worsened": 0, "improved": 0, "baseline_only": 0, "tracked_projects": 0}

    for summary in summaries:
        m = summary["metrics"]
        lvl = m["overall_alert_level"]
        alert_counts[lvl] = alert_counts.get(lvl, 0) + 1

        if summary.get("data_gaps"):
            data_gap_project_count += 1
        eac_reliable = bool(m.get("eac_reliable"))
        if not eac_reliable:
            eac_unreliable_count += 1
        dc = summary.get("data_completeness") or {}
        if dc.get("credibility_grade") == "低可信" or lvl == "未评估" or not m.get("has_budget") or not eac_reliable:
            insufficient_data_count += 1

        if m.get("has_contract") and eac_reliable and m.get("eac_cost") is not None:
            margin_coverage_count += 1
            totals["covered_contract"] += float(m.get("contract_amount") or 0.0)
            totals["covered_eac_cost"] += float(m.get("eac_cost") or 0.0)

        if m.get("estimated_gross_profit_reliable") and float(m.get("estimated_gross_profit") or 0.0) < 0:
            projected_loss_count += 1
            totals["projected_loss"] += abs(float(m.get("estimated_gross_profit") or 0.0))

        sch = m.get("schedule") or {}
        if sch.get("alert_level") in ("红", "橙") or sch.get("has_unverified_completions"):
            major_delivery_risk_count += 1

        rec = m.get("receivable") or {}
        overdue_months = int(rec.get("max_overdue_calendar_months") or 0)
        if overdue_months >= 3:
            totals["priority_collection"] += float(rec.get("total_overdue_amount") or 0.0)
        stagnant = (summary.get("attribution") or {}).get("stagnant_items") or []
        if stagnant:
            long_stagnant_count += 1

        needs_exec_decision = bool(
            lvl == "红"
            or overdue_months >= 9
            or bool(summary.get("process_lifecycle", {}).get("inversions"))
            or (m.get("estimated_gross_profit_reliable") and float(m.get("estimated_gross_profit") or 0.0) < 0)
        )
        if needs_exec_decision:
            executive_decision_count += 1

        lc = summary.get("latest_change")
        if lc:
            change_stats["tracked_projects"] += 1
            tr = lc.get("overall_trend", "")
            if "恶化" in tr or "新增" in tr:
                change_stats["worsened"] += 1
                worsening_count += 1
            elif "仅基线调整" in tr:
                change_stats["baseline_only"] += 1
            elif "改善" in tr:
                change_stats["improved"] += 1

        totals["contract"] += float(m.get("contract_amount") or 0.0)
        totals["target_cost"] += float(m.get("target_cost") or 0.0)
        totals["target_gross_profit"] += float(m.get("target_gross_profit") or 0.0)
        totals["actual_cost"] += float(m.get("actual_cost") or 0.0)
        if eac_reliable and m.get("eac_cost") is not None:
            totals["eac_cost"] += float(m.get("eac_cost") or 0.0)
        totals["received"] += float(m.get("received_amount") or 0.0)
        totals["cash_outflow"] += float(m.get("cash_outflow_amount") or 0.0)
        totals["overdue"] += float(rec.get("total_overdue_amount") or 0.0)
        totals["due_unpaid"] += float(rec.get("due_unpaid_amount", rec.get("total_overdue_amount", 0.0)) or 0.0)
        totals["overdue_under_1m"] += float(rec.get("overdue_under_1m_amount", 0.0) or 0.0)
        totals["loan"] += float((m.get("subcontract_loan") or {}).get("outstanding_loan_amount") or 0.0)

    evaluated_total = sum(v for k, v in alert_counts.items() if k != "未评估")
    health_rate = (
        round(((alert_counts["蓝"] + alert_counts["黄"]) / evaluated_total) * 100.0, 1)
        if evaluated_total
        else None
    )
    weighted_est_margin = (
        round((totals["covered_contract"] - totals["covered_eac_cost"]) / totals["covered_contract"] * 100.0, 2)
        if totals["covered_contract"] > 0
        else None
    )
    weighted_target_margin = (
        round((totals["target_gross_profit"] / totals["contract"]) * 100.0, 2)
        if totals["contract"] > 0
        else None
    )
    overall_collection_rate = (
        round((totals["received"] / totals["contract"]) * 100.0, 1)
        if totals["contract"] > 0
        else None
    )

    return {
        "as_of_date": ref_global.isoformat(),
        "rule_version": RULE_ENGINE_VERSION,
        "total_projects": len(summaries),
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
        "eac_missing_count": eac_unreliable_count,
        "margin_coverage_count": margin_coverage_count,
        "weighted_estimated_margin_rate_pct": weighted_est_margin,
        "weighted_target_margin_rate_pct": weighted_target_margin,
        "data_gap_project_count": data_gap_project_count,
        "total_received_amount": round(totals["received"], 2),
        "total_cash_outflow": round(totals["cash_outflow"], 2),
        "total_net_cash_flow": round(totals["received"] - totals["cash_outflow"], 2),
        "total_overdue_amount": round(totals["overdue"], 2),
        "total_due_unpaid_amount": round(totals["due_unpaid"], 2),
        "total_overdue_under_1m_amount": round(totals["overdue_under_1m"], 2),
        "total_priority_collection_amount": round(totals["priority_collection"], 2),
        "projected_loss_count": projected_loss_count,
        "projected_loss_amount": round(totals["projected_loss"], 2),
        "major_delivery_risk_count": major_delivery_risk_count,
        "executive_decision_count": executive_decision_count,
        "worsening_count": worsening_count,
        "long_stagnant_count": long_stagnant_count,
        "insufficient_data_count": insufficient_data_count,
        "total_outstanding_loan": round(totals["loan"], 2),
        "overall_collection_rate_pct": overall_collection_rate,
        "change_stats": change_stats,
    }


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


class DashboardQueryMixin:
    def get_dashboard(
        self,
        as_of: Optional[date] = None,
        *,
        business_type: str = "",
        branch: str = "",
        allowed_project_ids: Optional[set[int]] = None,
    ) -> Dict[str, Any]:
        ref_global = as_of or date.today()
        with self.db.read_session() as conn:
            summary_by_pid, ledgers_by_proj, changes_map, settlements_map, snaps_map = self._portfolio(conn, as_of)
            monthly_snapshots = SnapshotRepo.group_month_end(conn, ref_global.isoformat())
            latest_triage_map = AITriageRepo.map_latest_by_project(conn)

        # P0.1 / P0.3: 严格按权限范围与筛选条件过滤后再做任何聚合
        if allowed_project_ids is not None or business_type or branch:
            filtered_pids = [
                pid for pid, s in summary_by_pid.items()
                if (allowed_project_ids is None or int(pid) in allowed_project_ids)
                and (not business_type or s["project"].get("business_type") == business_type)
                and (not branch or s["project"].get("branch") == branch)
            ]
            allowed_set = set(filtered_pids)
            summary_by_pid = {pid: summary_by_pid[pid] for pid in filtered_pids}
            ledgers_by_proj = {pid: ledgers_by_proj.get(pid, []) for pid in filtered_pids}
            changes_map = {pid: changes_map.get(pid, []) for pid in filtered_pids}
            settlements_map = {pid: s for pid, s in settlements_map.items() if pid in allowed_set}
            snaps_map = {pid: snaps_map.get(pid, []) for pid in filtered_pids}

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
        totals = {k: 0.0 for k in ("contract", "target_cost", "actual_cost", "eac_cost", "received", "cash_outflow", "overdue", "due_unpaid", "overdue_under_1m", "priority_collection", "loan", "projected_loss")}
        eac_unreliable_count = 0
        data_gap_project_count = 0
        insufficient_data_count = 0
        projected_loss_count = 0
        major_delivery_risk_count = 0
        executive_decision_count = 0
        worsening_count = 0
        long_stagnant_count = 0
        change_stats = {"worsened": 0, "improved": 0, "baseline_only": 0, "tracked_projects": 0}

        high_risk_projects, margin_abnormal_projects, overdue_projects = [], [], []
        risk_matrix, cost_profit_forecast = [], []
        all_summaries_for_forecast = list(summary_by_pid.values())
        ontology = load_ontology()
        activity_counts = ("current_count", "missing_count", "inversion_count", "blocked_count",
                           "rule_alert_count", "signal_count")
        distribution = {
            stage["key"]: {key: stage[key] for key in ("key", "name", "order", "process_id", "process_name")}
            | dict.fromkeys(activity_counts, 0)
            for stage in ontology.activities()
        }
        process_distribution = {
            process["modelId"]: {"id": process["modelId"], "name": ontology.models[process["modelId"]]["name"],
                                 "version": ontology.models[process["modelId"]]["version"],
                                 "current_project_count": 0, "affected_project_count": 0,
                                 "inversion_count": 0, "blocked_count": 0, "rule_alert_count": 0,
                                 "missing_count": 0, "hotspot_stages": []}
            for process in ontology.processes
        }
        signal_colors = {"黄": "yellow", "橙": "orange", "红": "red"}
        lifecycle_attention = []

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

        for summary in all_summaries_for_forecast:
            lifecycle = summary["process_lifecycle"]
            current = lifecycle["current_stage"]
            distribution[current["key"]]["current_count"] += 1
            process_distribution[current["process_id"]]["current_project_count"] += 1
            affected_process_ids = {current["process_id"]}
            attention = []
            rule_counts = defaultdict(int)
            for issue in lifecycle["rule_alerts"]:
                rule_counts[issue["stage_key"]] += 1
            for stage in lifecycle["stages"]:
                item = distribution[stage["key"]]
                signals = [signal for signal in stage["stage_signals"]
                           if signal["alert_level"] in ("黄", "橙", "红") and not signal["finding_key"].startswith("gap:")]
                counts = {
                    "missing_count": stage["missing_count"], "inversion_count": stage["inversion_count"],
                    "blocked_count": stage["state"] == "blocked" or any(c["state"] == "blocked" for c in stage["checks"]),
                    "rule_alert_count": rule_counts[stage["key"]], "signal_count": len(signals),
                }
                for key, count in counts.items():
                    item[key] += count
                checks = [check for check in stage["checks"] if check["color"] in ("yellow", "orange", "red")]
                if any(counts.values()) or checks:
                    affected_process_ids.add(stage["process_id"])
                entries = {c["title"]: (c["key"], c["color"]) for c in checks}
                for signal in signals:
                    entries.setdefault(signal["title"], (signal["finding_key"], signal_colors[signal["alert_level"]]))
                if counts["blocked_count"] and not entries:
                    entries[stage["reason"]] = ("", "orange")
                attention.extend(
                    {"stage_key": stage["key"], "process_id": stage["process_id"], "order": stage["order"],
                     "title": title, "color": color, "check_key": key}
                    for title, (key, color) in entries.items()
                )
            for process_id in affected_process_ids:
                process_distribution[process_id]["affected_project_count"] += 1
            lifecycle_attention.append({
                "project_id": summary["project"]["id"], "project_name": summary["project"]["name"],
                "project_manager": summary["project"]["project_manager"],
                "current_stage": {key: current[key] for key in ("key", "name", "order", "process_id")},
                "process_ids": sorted(affected_process_ids),
                "prerequisite_missing_count": lifecycle["prerequisite_missing_count"],
                "alert_level": summary["metrics"]["overall_alert_level"], "attention": attention,
                "core_warning": next((f["title"] for f in summary["findings"]
                                      if f["alert_level"] in ("红", "橙")), ""),
            })
            p = summary["project"]
            m = summary["metrics"]
            lvl = m["overall_alert_level"]
            alert_counts[lvl] = alert_counts.get(lvl, 0) + 1
            status_counts[p["status"]] = status_counts.get(p["status"], 0) + 1

            if summary["data_gaps"]:
                data_gap_project_count += 1
            if not m["eac_reliable"]:
                eac_unreliable_count += 1
            dc = summary.get("data_completeness") or {}
            if dc.get("credibility_grade") == "低可信" or lvl == "未评估" or not m["has_budget"] or not m["eac_reliable"]:
                insufficient_data_count += 1
            if m.get("estimated_gross_profit_reliable") and float(m.get("estimated_gross_profit") or 0.0) < 0:
                projected_loss_count += 1
                totals["projected_loss"] += abs(float(m.get("estimated_gross_profit") or 0.0))
            sch = m.get("schedule") or {}
            if sch.get("alert_level") in ("红", "橙") or sch.get("has_unverified_completions"):
                major_delivery_risk_count += 1
            rec = m.get("receivable") or {}
            overdue_months = int(rec.get("max_overdue_calendar_months") or 0)
            if overdue_months >= 3:
                totals["priority_collection"] += float(rec.get("total_overdue_amount") or 0.0)
            stagnant = (summary.get("attribution") or {}).get("stagnant_items") or []
            if stagnant:
                long_stagnant_count += 1
            needs_exec_decision = bool(
                lvl == "红"
                or overdue_months >= 9
                or bool(summary.get("process_lifecycle", {}).get("inversions"))
                or (m.get("estimated_gross_profit_reliable") and float(m.get("estimated_gross_profit") or 0.0) < 0)
            )
            if needs_exec_decision:
                executive_decision_count += 1

            lc = summary.get("latest_change")
            if lc:
                change_stats["tracked_projects"] += 1
                tr = lc.get("overall_trend", "")
                if "恶化" in tr or "新增" in tr:
                    change_stats["worsened"] += 1
                    worsening_count += 1
                elif "仅基线调整" in tr:
                    change_stats["baseline_only"] += 1
                elif "改善" in tr:
                    change_stats["improved"] += 1

            totals["contract"] += m["contract_amount"]
            totals["target_cost"] += m["target_cost"]
            totals["actual_cost"] += m["actual_cost"]
            if m.get("eac_reliable") and m.get("eac_cost") is not None:
                totals["eac_cost"] += m["eac_cost"]
            totals["received"] += m["received_amount"]
            totals["cash_outflow"] += m["cash_outflow_amount"]
            totals["overdue"] += rec["total_overdue_amount"]
            totals["due_unpaid"] += float(rec.get("due_unpaid_amount", rec["total_overdue_amount"]) or 0.0)
            totals["overdue_under_1m"] += float(rec.get("overdue_under_1m_amount", 0.0) or 0.0)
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
                    "eac_cost": m["eac_cost"] if m.get("eac_reliable") else None,
                    "eac_reliable": m["eac_reliable"],
                    "estimated_gross_profit": m["estimated_gross_profit"] if m.get("estimated_gross_profit_reliable") else None,
                    "target_gross_profit": m["target_gross_profit"],
                    "estimated_margin_rate": m["estimated_margin_rate"] if m.get("estimated_margin_reliable") else None,
                    "target_margin_rate": m["target_margin_rate"],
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

        # 第二阶段确定性初筛 + v3.0 公司级 30/60/90 天不作为恶化沙盘（零大模型调用，全量快速筛查）
        settlements_dict_map = {pid: s.to_dict() for pid, s in settlements_map.items()}
        potential_slippage_projects: List[Dict[str, Any]] = []
        proj_new_red = {30: 0, 60: 0, 90: 0}
        proj_new_loss_60d = 0
        proj_overdue = {30: 0.0, 60: 0.0, 90: 0.0}
        proj_cash_gap_60d = 0.0
        worsening_candidates: List[Dict[str, Any]] = []

        for pid, summary in summary_by_pid.items():
            p = summary["project"]
            m = summary["metrics"]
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
            dim_cash = fc["dimensions"]["receivable_cashflow"]
            dim_cost = fc["dimensions"]["cost_burn"]
            domino = fc.get("monthly_delay_penalty") or {}
            timeline = fc.get("breach_timeline") or []

            proj_overdue[30] = round(proj_overdue[30] + float(dim_cash.get("projected_overdue_30d") or 0.0), 2)
            proj_overdue[60] = round(proj_overdue[60] + float(dim_cash.get("projected_overdue_60d") or 0.0), 2)
            proj_overdue[90] = round(proj_overdue[90] + float(dim_cash.get("projected_overdue_90d") or 0.0), 2)
            proj_cash_gap_60d = round(proj_cash_gap_60d + float(domino.get("linked_cash_gap_60d") or dim_cash.get("projected_cash_gap_60d") or 0.0), 2)

            curr_lvl = fc["current_alert_level"]
            if curr_lvl != "红":
                red_days = [int(ev["days_from_now"]) for ev in timeline if ev.get("projected_alert_level") == "红"]
                if red_days:
                    earliest_red = min(red_days)
                    if earliest_red <= 30:
                        proj_new_red[30] += 1
                    if earliest_red <= 60:
                        proj_new_red[60] += 1
                    if earliest_red <= 90:
                        proj_new_red[90] += 1

            est_margin = m.get("estimated_margin_rate")
            m_0pct = dim_cost.get("months_to_loss_0pct")
            if m.get("estimated_margin_reliable") and est_margin is not None and float(est_margin) >= 0.0 and m_0pct is not None and 0 < float(m_0pct) <= 2.0:
                proj_new_loss_60d += 1

            primary_lesion = (
                summary["findings"][0]["title"]
                if summary["findings"]
                else (fc["slippage_reasons"][0] if fc["slippage_reasons"] else "多维趋势转弱")
            )
            exposure_60d = round(
                float(dim_cash.get("projected_overdue_60d") or 0.0)
                + float(domino.get("linked_cash_gap_60d") or 0.0),
                2,
            )
            if fc["slippage_score"] > 0 or timeline:
                worsening_candidates.append({
                    "id": p["id"],
                    "project_code": p["project_code"] or "未编号",
                    "name": p["name"],
                    "branch": p["branch"],
                    "project_manager": p["project_manager"],
                    "overall_alert_level": curr_lvl,
                    "trajectory_verdict": fc["trajectory_verdict"],
                    "slippage_score": fc["slippage_score"],
                    "budget_waterline_pct": dim_cost.get("budget_waterline_pct"),
                    "waterline_tier": dim_cost.get("waterline_tier"),
                    "etc_understatement_flag": bool(dim_cost.get("etc_understatement_flag")),
                    "projected_overdue_60d": dim_cash.get("projected_overdue_60d", 0.0),
                    "linked_cash_gap_60d": domino.get("linked_cash_gap_60d", 0.0),
                    "exposure_60d": exposure_60d,
                    "primary_lesion": primary_lesion,
                    "next_breach": timeline[0] if timeline else None,
                })

            if fc["is_early_slippage_candidate"]:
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
                    "projected_overdue_60d": dim_cash["projected_overdue_60d"],
                    "months_to_budget_breach": dim_cost["months_to_budget_breach"],
                })
        potential_slippage_projects.sort(
            key=lambda x: (-x["slippage_score"], -(1 if x["is_hidden_warning"] else 0), -ALERT_SEVERITY.get(x["overall_alert_level"], 0))
        )
        worsening_candidates.sort(key=lambda x: (-x["slippage_score"], -x["exposure_60d"]))

        portfolio_forecast = {
            "projected_new_red_30d": proj_new_red[30],
            "projected_new_red_60d": proj_new_red[60],
            "projected_new_red_90d": proj_new_red[90],
            "projected_new_loss_60d": proj_new_loss_60d,
            "current_overdue": round(totals["overdue"], 2),
            "projected_overdue_30d": proj_overdue[30],
            "projected_overdue_60d": proj_overdue[60],
            "projected_overdue_90d": proj_overdue[90],
            "projected_cash_gap_60d": proj_cash_gap_60d,
            "top_worsening_projects": worsening_candidates[:5],
        }

        supervision_summary = {
            "executive_red": alert_counts["红"],
            "pmo_orange": alert_counts["橙"],
            "branch_yellow": alert_counts["黄"],
            "stagnant_projects": sum(1 for s in all_summaries_for_forecast if (s.get("attribution") or {}).get("stagnant_items")),
            "false_green_or_reconciliation": sum(
                1 for s in all_summaries_for_forecast
                if any(
                    f["finding_key"] in ("commercial:false_green_cash_ratio", "receivable:reconciliation_gap")
                    for f in s["findings"]
                )
            ),
            "ai_immediate_intervention": sum(
                1 for s in all_summaries_for_forecast
                if (latest_triage_map.get(int(s["project"]["id"])) and latest_triage_map[int(s["project"]["id"])].ai_attention_level == "立即干预")
            ),
        }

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

        for stage in distribution.values():
            process = process_distribution[stage["process_id"]]
            for key in ("missing_count", "inversion_count", "blocked_count", "rule_alert_count"):
                process[key] += stage[key]
            if any(stage[key] for key in activity_counts):
                process["hotspot_stages"].append(stage)

        unified_kpi = compute_portfolio_kpi(all_summaries_for_forecast, as_of=ref_global)

        return {
            "kpi": unified_kpi,
            "rule_governance": get_rule_governance_spec(),
            "portfolio_forecast": portfolio_forecast,
            "supervision_summary": supervision_summary,
            "charts": {
                "risk_matrix": risk_matrix,
                "overdue_aging_buckets": [aging_map[k] for k, _, _ in aging_defs],
                "cost_profit_forecast": cost_profit_forecast[:6],
                "monthly_trend": monthly_trend,
                "monthly_trend_note": monthly_trend_note,
            },
            "lifecycle_distribution": list(distribution.values()),
            "process_distribution": list(process_distribution.values()),
            "focus_projects": [
                {**{key: summary[key] for key in ("project", "metrics", "findings", "data_gaps", "data_completeness", "latest_change", "attribution")},
                 "ai_attention_level": (latest_triage_map[int(summary["project"]["id"])].ai_attention_level if int(summary["project"]["id"]) in latest_triage_map else ""),
                 "process_lifecycle": {key: summary["process_lifecycle"][key]
                                       for key in ("inversions", "evidence_gaps", "sla_alerts", "impact_chains", "current_stage")},
                 "lifecycle_attention": attention}
                for summary, attention in zip(all_summaries_for_forecast, lifecycle_attention)
            ],
            "alert_distribution": alert_counts,
            "status_distribution": status_counts,
            "by_business_type": sorted(by_business_type.values(), key=lambda x: -x["contract_amount"]),
            "by_branch": sorted((_branch_performance(name, rows) for name, rows in branch_projects.items()),
                                key=lambda row: (-row["contract_amount"], row["branch"])),
            "high_risk_projects": high_risk_projects,
            "potential_slippage_projects": potential_slippage_projects,
            "margin_abnormal_projects": margin_abnormal_projects[:8],
            "overdue_projects": overdue_projects[:8],
        }

    def get_available_as_of_dates(self) -> Dict[str, Any]:
        """返回全库可用的历史统计截止日（快照日期 + 导入批次截止日 + 今日）。"""
        with self.db.read_session() as conn:
            snap_dates = [
                r[0] for r in conn.execute("SELECT DISTINCT snapshot_date FROM project_snapshots WHERE snapshot_date != '' ORDER BY snapshot_date DESC").fetchall()
            ]
            batch_dates = [
                r[0] for r in conn.execute("SELECT DISTINCT data_as_of FROM import_batches WHERE data_as_of != '' ORDER BY data_as_of DESC").fetchall()
            ]
            proj_dates = [
                r[0] for r in conn.execute("SELECT DISTINCT data_as_of FROM projects WHERE data_as_of != '' ORDER BY data_as_of DESC").fetchall()
            ]
        today = date.today().isoformat()
        all_dates = sorted({today, *snap_dates, *batch_dates, *proj_dates}, reverse=True)
        return {"today": today, "dates": all_dates, "snapshot_dates": snap_dates}
