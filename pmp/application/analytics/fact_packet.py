"""v3.0 Layer 2 单项目全维确定性事实证据包（ProjectFactPacket）组装。"""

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



class FactPacketQueryMixin:
    def build_project_fact_packet(self, project_id: int, as_of: Optional[date] = None) -> Dict[str, Any]:
        """v3.0 Layer 2：组装紧凑的单项目全维确定性事实证据包（ProjectFactPacket）并计算 SHA-256 哈希。"""
        detail = self.get_project_detail(project_id, as_of=as_of)
        all_summaries = self.list_projects(as_of=as_of)
        with self.db.read_session() as conn:
            settlements_map = {pid: s.to_dict() for pid, s in SettlementRepo.map_all(conn).items()}
        fc = build_project_trend_forecast(detail, all_summaries, settlements_map, as_of=as_of)

        p = detail["project"]
        m = detail["metrics"]
        lc = detail["process_lifecycle"]
        attr = detail.get("attribution") or {}
        pa = attr.get("profit_and_cost") or {}
        ra = attr.get("receivable_and_invoice") or {}
        da = attr.get("delivery_and_bypass") or {}
        dp = m.get("dual_profit_view") or {}
        wl = fc.get("waterline") or {}
        dim_cost = (fc.get("dimensions") or {}).get("cost_burn") or {}

        pg = (p.get("program_group") or "").strip()
        group_margin = pa.get("program_group_margin_pct")
        if pg and group_margin is None:
            cons = self.get_program_group_consolidation(pg, as_of=as_of)
            if cons.get("project_count", 0) >= 2:
                group_margin = cons.get("group_margin_rate_pct")

        def to_wan(v: Any) -> Optional[float]:
            return round(float(v) / 10000.0, 2) if v is not None else None

        top_overruns = [
            {
                "category": item["category"],
                "budget_wan": to_wan(item["budget"]),
                "actual_wan": to_wan(item["actual"]),
                "variance_wan": to_wan(item["variance"]),
            }
            for item in sorted(
                [c for c in (m.get("cost_structure_variance") or []) if c.get("is_overrun")],
                key=lambda x: -float(x.get("variance") or 0.0),
            )[:3]
        ]

        packet: Dict[str, Any] = {
            "as_of_date": m["as_of_date"],
            "project_profile": {
                "id": p["id"],
                "project_code": p.get("project_code") or "未编号",
                "name": p["name"],
                "program_group": pg,
                "business_type": p["business_type"],
                "scale_level": p["scale_level"],
                "decision_type": p.get("decision_type") or "非战略性项目",
                "status": p["status"],
                "project_manager": p.get("project_manager") or "",
                "contract_amount_wan": to_wan(m.get("contract_amount", 0.0)),
                "target_margin_rate": m.get("target_margin_rate"),
            },
            "hard_alerts": {
                "overall_alert_level": m.get("overall_alert_level", "未评估"),
                "alert_reasons": (m.get("alert_reasons") or [])[:6],
                "inversions": [inv.get("title") or inv.get("fact") for inv in (lc.get("inversions") or []) if inv.get("risk_kind") == "倒挂"][:5],
                "sla_alerts": [s.get("title") for s in (lc.get("sla_alerts") or [])][:5],
                "stagnant_items": [
                    {"title": st.get("title"), "stagnant_periods": st.get("stagnant_periods")}
                    for st in (attr.get("stagnant_items") or [])[:5]
                ],
            },
            "profit_and_cost_attribution": {
                "financial_profit_wan": to_wan((dp.get("financial_basis") or {}).get("profit")),
                "mgmt_profit_wan": to_wan((dp.get("management_basis") or {}).get("profit")),
                "incurred_unbooked_cost_wan": to_wan((dp.get("cost_states") or {}).get("incurred_unbooked_cost")),
                "cross_period_cost_ratio_pct": pa.get("cross_period_ratio_pct", 0.0),
                "uncontracted_inventory_wan": to_wan(pa.get("uncontracted_inventory_amount", 0.0)),
                "unconfirmed_inventory_wan": to_wan(pa.get("unconfirmed_inventory_amount", 0.0)),
                "program_group_margin_pct": group_margin,
                "single_project_margin_pct": m.get("estimated_margin_rate"),
                "top_overrun_items": top_overruns,
            },
            "receivable_and_invoice_attribution": {
                "overdue_wan": to_wan((m.get("receivable") or {}).get("total_overdue_amount", 0.0)),
                "reconciliation_gap_wan": to_wan(ra.get("business_reported_unreconciled", 0.0)),
                "operating_cash_ratio_pct": ra.get("operating_cash_ratio_pct"),
                "revenue_recognition_pct": ra.get("revenue_recognition_pct"),
                "false_green_cash_flag": bool(ra.get("false_green_cash_flag")),
                "stalled_invoices": [
                    {
                        "invoice_no": x.get("invoice_no"),
                        "amount_wan": to_wan(x.get("amount", 0.0)),
                        "flow_status": x.get("customer_flow_status"),
                        "stalled_days": x.get("stalled_days"),
                        "recipient": x.get("customer_recipient"),
                    }
                    for x in (ra.get("stalled_invoices") or [])[:4]
                ],
            },
            "delivery_and_bypass_signals": {
                "budget_waterline_pct": wl.get("budget_waterline_pct"),
                "waterline_tier": wl.get("waterline_tier"),
                "monthly_headcount_delta_pct": da.get("monthly_headcount_delta_pct", 0.0),
                "monthly_churn_rate_pct": da.get("monthly_churn_rate_pct", 0.0),
                "unverified_progress_flag": bool(da.get("unverified_progress_flag")),
                "quality_rework_signal": bool(da.get("quality_rework_signal")),
                "scope_creep_uncontracted": bool(da.get("scope_creep_uncontracted")),
                "suspected_rework_or_creep": bool(da.get("suspected_rework_or_creep")),
                "suspected_unsettled_liability": bool(pa.get("suspected_unsettled_liability")),
            },
            "lifecycle_attribution_summary": [
                {
                    "pillar": pil.get("title"),
                    "alert_level": pil.get("alert_level"),
                    "count": pil.get("count", 0),
                    "activity": f"{pil['primary_stage_key']} · {pil['primary_stage_name']}",
                    "top_owner": pil.get("top_owner"),
                    "headline": pil.get("headline"),
                }
                for pil in (attr.get("lifecycle_pillars") or [])
                if pil.get("count", 0) > 0
            ],
            "ontology_versions": lc["ontology"],
            "ontology_flow_paths": [
                {**path, "upstream": path["upstream"][:3], "downstream": path["downstream"][:3],
                 "evidence": path["evidence"][:4]}
                for path in attr.get("flow_paths", [])[:10]
            ],
            "deterministic_forecast": {
                "confidence": (fc.get("confidence") or {}).get("level"),
                "trajectory_verdict": fc.get("trajectory_verdict"),
                "slippage_score": fc.get("slippage_score"),
                "monthly_burn_rate_wan": to_wan(dim_cost.get("monthly_burn_rate")),
                "trend_eac_wan": to_wan(wl.get("trend_eac")),
                "etc_understatement_flag": bool(wl.get("etc_understatement_flag")),
                "etc_understatement_gap_wan": to_wan(wl.get("etc_understatement_gap", 0.0)),
                "months_to_3pct_floor": wl.get("months_to_3pct_floor"),
                "months_to_loss_0pct": wl.get("months_to_loss_0pct"),
                "monthly_delay_penalty_summary": (fc.get("monthly_delay_penalty") or {}).get("summary", ""),
                "breach_timeline": [
                    {
                        "days_from_now": ev["days_from_now"],
                        "horizon": ev["horizon"],
                        "event_title": ev["event_title"],
                        "rule_clause": ev["rule_clause"],
                    }
                    for ev in (fc.get("breach_timeline") or [])[:6]
                ],
            },
            "recent_clues": [
                {
                    "id": c["id"],
                    "clue_type": c["clue_type"],
                    "title": c["title"],
                    "excerpt": (c.get("excerpt") or c.get("content") or "")[:140],
                    "review_status": c["review_status"],
                }
                for c in (detail.get("clues") or [])[:8]
            ],
            "historical_analogues": {
                "negative_lessons": [
                    {
                        "project_code": x["project_code"],
                        "name": x["name"],
                        "estimated_margin_rate": x["estimated_margin_rate"],
                        "retrospective_notes": x["retrospective_notes"][:160],
                    }
                    for x in ((fc.get("historical_analogues") or {}).get("negative_lessons") or [])[:2]
                ],
                "positive_benchmarks": [
                    {
                        "project_code": x["project_code"],
                        "name": x["name"],
                        "estimated_margin_rate": x["estimated_margin_rate"],
                        "retrospective_notes": x["retrospective_notes"][:160],
                    }
                    for x in ((fc.get("historical_analogues") or {}).get("positive_benchmarks") or [])[:2]
                ],
            },
        }
        canonical = json.dumps(packet, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
        packet_hash = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
        return {"fact_packet": packet, "fact_packet_hash": packet_hash}
