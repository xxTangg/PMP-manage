"""只读查询与经营分析聚合用例（1:1 对齐制度元数据、11项成本偏差、质量满意度、90天分包借款与可配置字段）。"""

from __future__ import annotations

from collections import defaultdict
from datetime import date
from typing import Any, Dict, List, Optional

from pmp.domain.config import (
    ALERT_SEVERITY,
    BRANCHES,
    BUSINESS_TYPES,
    DECISION_TYPES,
    DEFAULT_MARGIN_BY_BUSINESS_TYPE,
    INITIATION_BASIS_TYPES,
    PROFIT_VARIANCE_REASONS,
    PROJECT_SOURCES,
    PROJECT_STATUSES,
    SCALE_LEVELS,
    STANDARD_COST_ITEMS,
)
from pmp.domain.models import BaselinePlan, ChangeAndRiskRecord, CostAndCashLedger, Project, SettlementAndCloseout
from pmp.domain.rules import (
    compute_overall_alert,
    evaluate_cost_and_margin,
    evaluate_quality_alert,
    evaluate_receivable_overdue,
    evaluate_schedule_alert,
    get_rule_governance_spec,
)
from pmp.infra.database import Database
from pmp.infra.repos import (
    AuditRepo,
    BaselineRepo,
    ChangeRiskRepo,
    FieldDefRepo,
    LedgerRepo,
    ProjectRepo,
    SettlementRepo,
    TimesheetRepo,
)


class AnalyticsQuery:
    """只读查询服务（同时作为 Web API 读端与 AI Text-to-Tool 确定性底座）。"""

    def __init__(self, db: Database) -> None:
        self.db = db

    def get_metadata(self) -> Dict[str, Any]:
        with self.db.read_session() as conn:
            fields = [f.to_dict() for f in FieldDefRepo.list_all(conn, active_only=False)]
        return {
            "business_types": BUSINESS_TYPES,
            "default_margin_by_business_type": DEFAULT_MARGIN_BY_BUSINESS_TYPE,
            "project_sources": PROJECT_SOURCES,
            "decision_types": DECISION_TYPES,
            "scale_levels": SCALE_LEVELS,
            "initiation_basis_types": INITIATION_BASIS_TYPES,
            "project_statuses": PROJECT_STATUSES,
            "branches": BRANCHES,
            "alert_levels": ["蓝", "黄", "橙", "红"],
            "standard_cost_items": STANDARD_COST_ITEMS,
            "profit_variance_reasons": PROFIT_VARIANCE_REASONS,
            "management_fields": fields,
            "rule_governance": get_rule_governance_spec(),
        }

    def list_field_definitions(self, active_only: bool = False) -> List[Dict[str, Any]]:
        with self.db.read_session() as conn:
            return [f.to_dict() for f in FieldDefRepo.list_all(conn, active_only=active_only)]

    @staticmethod
    def _assemble_project_summary(
        project: Project,
        baseline: Optional[BaselinePlan],
        ledgers: List[CostAndCashLedger],
        changes_risks: List[ChangeAndRiskRecord],
        settlement: Optional[SettlementAndCloseout],
        as_of: Optional[date] = None,
    ) -> Dict[str, Any]:
        schedule_eval = evaluate_schedule_alert(
            baseline.planned_duration_days if baseline else 0,
            baseline.actual_elapsed_days if baseline else 0,
        )
        cost_eval = evaluate_cost_and_margin(project, baseline, ledgers, as_of=as_of)
        receivable_eval = evaluate_receivable_overdue(baseline, cost_eval["received_amount"], as_of=as_of)
        quality_eval = evaluate_quality_alert(project.satisfaction_score)

        open_risks = [
            r for r in changes_risks if r.record_type == "风险预警" and r.approval_status != "已闭环"
        ]
        overall = compute_overall_alert(
            schedule_eval, cost_eval, receivable_eval, quality_eval, [r.alert_level for r in open_risks]
        )

        return {
            "project": project.to_dict(),
            "current_baseline": baseline.to_dict() if baseline else None,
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
            ledgers_map = LedgerRepo.group_all_by_project(conn)
            changes_map = ChangeRiskRepo.group_all_by_project(conn)
            settlements_map = SettlementRepo.map_all(conn)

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

            summary = self._assemble_project_summary(
                proj, baselines_map.get(pid), ledgers_map.get(pid, []),
                changes_map.get(pid, []), settlements_map.get(pid), as_of=as_of,
            )
            if alert_level and summary["metrics"]["overall_alert_level"] != alert_level:
                continue
            results.append(summary)
        return results

    def get_project_detail(self, project_id: int, as_of: Optional[date] = None) -> Dict[str, Any]:
        with self.db.read_session() as conn:
            project = ProjectRepo.get(conn, project_id)
            if not project:
                raise KeyError(f"项目 ID {project_id} 不存在")
            baselines = BaselineRepo.list_by_project(conn, project_id)
            current_bl = next((b for b in baselines if b.is_current), None)
            timesheets = [t.to_dict() for t in TimesheetRepo.list(conn, project_id=project_id)]
            ledgers = LedgerRepo.list_by_project(conn, project_id)
            changes_risks = ChangeRiskRepo.list_by_project(conn, project_id)
            settlement = SettlementRepo.get(conn, project_id)
            audits = [a.to_dict() for a in AuditRepo.list(conn, project_id=project_id, limit=60)]

        summary = self._assemble_project_summary(project, current_bl, ledgers, changes_risks, settlement, as_of=as_of)
        unsettled = [t for t in timesheets if t["review_status"] == "已审核" and not t["settled_to_ledger"]]

        return {
            **summary,
            "baselines": [b.to_dict() for b in baselines],
            "timesheets": timesheets,
            "pending_labor_allocation": round(sum(t["allocated_cost"] for t in unsettled), 2),
            "pending_labor_count": len(unsettled),
            "ledgers": [l.to_dict() for l in ledgers],
            "changes_and_risks": [c.to_dict() for c in changes_risks],
            "settlement": settlement.to_dict() if settlement else None,
            "audits": audits,
        }

    def get_project_anomaly_panel(self, project_id: int, as_of: Optional[date] = None) -> Dict[str, Any]:
        detail = self.get_project_detail(project_id, as_of=as_of)
        m = detail["metrics"]
        overrun_categories = sorted(
            [item for item in m["cost_structure_variance"] if item["is_overrun"]],
            key=lambda x: -x["variance"],
        )
        overdue_nodes = [
            item for item in m["receivable"]["items"] if item["overdue_days"] >= 30 and item["unpaid_amount"] > 0
        ]
        rectification_items = [r for r in detail["changes_and_risks"] if r["record_type"] == "风险预警"]

        return {
            "project": detail["project"],
            "overall_alert_level": m["overall_alert_level"],
            "alert_reasons": m["alert_reasons"],
            "diagnosis": {
                "target_cost": m["target_cost"],
                "actual_cost": m["actual_cost"],
                "etc_cost": m["etc_cost"],
                "eac_cost": m["eac_cost"],
                "eac_variance": m["eac_variance"],
                "eac_overrun_pct": m["eac_overrun_pct"],
                "estimated_gross_profit": m["estimated_gross_profit"],
                "estimated_margin_rate": m["estimated_margin_rate"],
                "target_margin_rate": m["target_margin_rate"],
                "margin_status": m["margin_status"],
                "delay_ratio_pct": m["schedule"]["delay_ratio_pct"],
                "delay_days": m["schedule"]["delay_days"],
                "schedule_supervision": m["schedule"]["supervision_owner"],
                "received_amount": m["received_amount"],
                "cash_outflow_amount": m["cash_outflow_amount"],
                "net_cash_flow": m["net_cash_flow"],
                "cash_gap": m["cash_gap"],
                "total_overdue_amount": m["receivable"]["total_overdue_amount"],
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
        with self.db.read_session() as conn:
            projects = ProjectRepo.list_all(conn)
            baselines_map = BaselineRepo.map_all_current(conn)
            all_ledgers = LedgerRepo.list_all(conn)
            changes_map = ChangeRiskRepo.group_all_by_project(conn)
            settlements_map = SettlementRepo.map_all(conn)

        ledgers_by_proj: Dict[int, List[CostAndCashLedger]] = defaultdict(list)
        monthly_buckets: Dict[str, Dict[str, float]] = defaultdict(
            lambda: {"recognized_revenue": 0.0, "actual_cost": 0.0, "received_amount": 0.0, "cash_outflow": 0.0}
        )
        for item in all_ledgers:
            ledgers_by_proj[item.project_id].append(item)
            ym = (item.occurred_date or "")[:7]
            if len(ym) == 7:
                if item.entry_type == "收入确认":
                    monthly_buckets[ym]["recognized_revenue"] += item.amount
                elif item.entry_type == "实际成本":
                    monthly_buckets[ym]["actual_cost"] += item.amount
                elif item.entry_type == "回款到账":
                    monthly_buckets[ym]["received_amount"] += item.amount
                elif item.entry_type in ("现金支出", "分包借款"):
                    monthly_buckets[ym]["cash_outflow"] += item.amount

        alert_counts = {"蓝": 0, "黄": 0, "橙": 0, "红": 0}
        status_counts = {s: 0 for s in PROJECT_STATUSES}
        by_business_type: Dict[str, Dict[str, Any]] = {}
        by_branch: Dict[str, Dict[str, Any]] = {}
        totals = {k: 0.0 for k in ("contract", "target_cost", "actual_cost", "eac_cost", "received", "cash_outflow", "overdue", "loan")}

        high_risk_projects, margin_abnormal_projects, overdue_projects = [], [], []
        risk_matrix, cost_profit_forecast = [], []

        aging_defs = [
            ("1个月提示", "1~3个月 · 提示", "黄"),
            ("重点督办", "3~6个月 · 重点督办", "橙"),
            ("项目管理部督办", "6~9个月 · 项目管理部督办", "红"),
            ("公司层面督办", "≥9个月 · 公司层面督办", "红"),
        ]
        aging_map = {
            k: {"tier": k, "label": lbl, "alert_level": lvl, "amount": 0.0, "project_count": 0, "projects": []}
            for k, lbl, lvl in aging_defs
        }

        for proj in projects:
            pid = int(proj.id)  # type: ignore[arg-type]
            summary = self._assemble_project_summary(
                proj, baselines_map.get(pid), ledgers_by_proj.get(pid, []),
                changes_map.get(pid, []), settlements_map.get(pid), as_of=as_of,
            )
            p = summary["project"]
            m = summary["metrics"]
            lvl = m["overall_alert_level"]
            alert_counts[lvl] = alert_counts.get(lvl, 0) + 1
            status_counts[p["status"]] = status_counts.get(p["status"], 0) + 1

            totals["contract"] += m["contract_amount"]
            totals["target_cost"] += m["target_cost"]
            totals["actual_cost"] += m["actual_cost"]
            totals["eac_cost"] += m["eac_cost"]
            totals["received"] += m["received_amount"]
            totals["cash_outflow"] += m["cash_outflow_amount"]
            totals["overdue"] += m["receivable"]["total_overdue_amount"]
            totals["loan"] += m["subcontract_loan"]["outstanding_loan_amount"]

            for bucket, key_name, key_val in ((by_business_type, "business_type", p["business_type"]), (by_branch, "branch", p["branch"])):
                if key_val not in bucket:
                    bucket[key_val] = {key_name: key_val, "count": 0, "contract_amount": 0.0, "high_risk_count": 0}
                bucket[key_val]["count"] += 1
                bucket[key_val]["contract_amount"] = round(bucket[key_val]["contract_amount"] + m["contract_amount"], 2)
                if lvl in ("红", "橙"):
                    bucket[key_val]["high_risk_count"] += 1

            if p["status"] not in ("商机筹备", "已终止"):
                risk_matrix.append({
                    "id": p["id"], "project_code": p["project_code"], "name": p["name"],
                    "branch": p["branch"], "project_manager": p["project_manager"], "status": p["status"],
                    "contract_amount": m["contract_amount"], "delay_ratio_pct": m["schedule"]["delay_ratio_pct"],
                    "eac_overrun_pct": m["eac_overrun_pct"], "cost_overrun_pct": m["cost_overrun_pct"],
                    "eac_variance": m["eac_variance"], "overall_alert_level": lvl,
                    "top_overrun_category": m["top_overrun_category"],
                    "overdue_amount": m["receivable"]["total_overdue_amount"],
                    "supervision_level": m["receivable"]["supervision_level"],
                    "open_risk_count": m["open_risk_count"],
                })
                cost_profit_forecast.append({
                    "id": p["id"], "project_code": p["project_code"], "name": p["name"],
                    "contract_amount": m["contract_amount"], "recognized_revenue": m["recognized_revenue"],
                    "target_cost": m["target_cost"], "actual_cost": m["actual_cost"], "eac_cost": m["eac_cost"],
                    "estimated_gross_profit": m["estimated_gross_profit"], "target_gross_profit": m["target_gross_profit"],
                    "estimated_margin_rate": m["estimated_margin_rate"], "target_margin_rate": m["target_margin_rate"],
                    "eac_overrun_pct": m["eac_overrun_pct"],
                })

            seen_tiers = set()
            for node in m["receivable"]["items"]:
                tier = node["supervision_level"]
                if tier in aging_map and node["unpaid_amount"] > 0 and node["overdue_days"] >= 30:
                    aging_map[tier]["amount"] = round(aging_map[tier]["amount"] + node["unpaid_amount"], 2)
                    if p["id"] not in seen_tiers:
                        seen_tiers.add(p["id"])
                        aging_map[tier]["project_count"] += 1
                        aging_map[tier]["projects"].append({
                            "id": p["id"], "name": p["name"], "project_manager": p["project_manager"],
                            "unpaid_amount": node["unpaid_amount"], "overdue_months": node["overdue_months"],
                        })

            if lvl in ("红", "橙"):
                high_risk_projects.append({
                    "id": p["id"], "project_code": p["project_code"] or "未编号", "name": p["name"],
                    "branch": p["branch"], "business_type": p["business_type"],
                    "project_manager": p["project_manager"], "status": p["status"],
                    "overall_alert_level": lvl, "alert_reasons": m["alert_reasons"],
                    "cost_overrun_pct": m["cost_overrun_pct"], "eac_overrun_pct": m["eac_overrun_pct"],
                    "eac_variance": m["eac_variance"], "top_overrun_category": m["top_overrun_category"],
                    "delay_ratio_pct": m["schedule"]["delay_ratio_pct"],
                    "overdue_amount": m["receivable"]["total_overdue_amount"],
                    "cash_gap": m["cash_gap"], "open_risk_count": m["open_risk_count"],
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
                    "supervision_level": m["receivable"]["supervision_level"],
                    "alert_level": m["receivable"]["alert_level"],
                })

        high_risk_projects.sort(key=lambda x: (-ALERT_SEVERITY[x["overall_alert_level"]], -x["eac_overrun_pct"]))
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

        total_projects = len(projects)
        health_rate = round(((alert_counts["蓝"] + alert_counts["黄"]) / total_projects) * 100.0, 1) if total_projects else 100.0

        return {
            "kpi": {
                "total_projects": total_projects,
                "health_rate_pct": health_rate,
                "red_count": alert_counts["红"],
                "orange_count": alert_counts["橙"],
                "yellow_count": alert_counts["黄"],
                "blue_count": alert_counts["蓝"],
                "total_contract_amount": round(totals["contract"], 2),
                "total_target_cost": round(totals["target_cost"], 2),
                "total_actual_cost": round(totals["actual_cost"], 2),
                "total_eac_cost": round(totals["eac_cost"], 2),
                "total_received_amount": round(totals["received"], 2),
                "total_cash_outflow": round(totals["cash_outflow"], 2),
                "total_net_cash_flow": round(totals["received"] - totals["cash_outflow"], 2),
                "total_overdue_amount": round(totals["overdue"], 2),
                "total_outstanding_loan": round(totals["loan"], 2),
                "overall_collection_rate_pct": round((totals["received"] / totals["contract"]) * 100.0, 1) if totals["contract"] > 0 else 0.0,
            },
            "rule_governance": get_rule_governance_spec(),
            "charts": {
                "risk_matrix": risk_matrix,
                "overdue_aging_buckets": [aging_map[k] for k, _, _ in aging_defs],
                "cost_profit_forecast": cost_profit_forecast[:6],
                "monthly_trend": monthly_trend,
            },
            "alert_distribution": alert_counts,
            "status_distribution": status_counts,
            "by_business_type": sorted(by_business_type.values(), key=lambda x: -x["contract_amount"]),
            "by_branch": sorted(by_branch.values(), key=lambda x: -x["contract_amount"]),
            "high_risk_projects": high_risk_projects,
            "margin_abnormal_projects": margin_abnormal_projects[:8],
            "overdue_projects": overdue_projects[:8],
        }
