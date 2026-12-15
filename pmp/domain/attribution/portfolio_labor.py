"""归因链 A（组合侧）：项目群并表对照与全公司跨项目人工分摊一致性校验。"""

from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta
from typing import Any, Dict, List, Optional, Tuple

from pmp.domain.config import (
    ALERT_SEVERITY,
    CHURN_ALERT_PCT,
    STAGNANT_SNAPSHOT_THRESHOLD,
)
from pmp.domain.models import (
    BaselinePlan,
    ChangeAndRiskRecord,
    Contract,
    CostAndCashLedger,
    EvidenceItem,
    InvoiceTracking,
    LaborAllocation,
    Project,
    SettlementAndCloseout,
    TimesheetEntry,
)
from pmp.domain.rules import _parse_date, effective_ledgers_for_type, filter_ledgers_as_of


def build_program_group_consolidation(
    program_group: str,
    group_summaries: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """A1：同一 program_group 下的多项目/多合同合并口径 vs 单项目口径盈亏对照。"""
    group_contract = round(sum(float(s["metrics"].get("contract_amount", 0.0) or 0.0) for s in group_summaries), 2)
    group_actual = round(sum(float(s["metrics"].get("actual_cost", 0.0) or 0.0) for s in group_summaries), 2)
    reliable_summaries = [s for s in group_summaries if s["metrics"].get("eac_reliable") and s["metrics"].get("eac_cost") is not None]
    all_eac_reliable = bool(group_summaries) and len(reliable_summaries) == len(group_summaries)
    group_projected: Optional[float] = (
        round(sum(float(s["metrics"].get("eac_cost", 0.0) or 0.0) for s in reliable_summaries), 2)
        if all_eac_reliable
        else None
    )
    group_rev = round(sum(float(s["metrics"].get("recognized_revenue", 0.0) or 0.0) for s in group_summaries), 2)
    group_recv = round(sum(float(s["metrics"].get("received_amount", 0.0) or 0.0) for s in group_summaries), 2)
    group_profit = round(group_contract - group_projected, 2) if group_projected is not None else None
    group_margin_pct = round((group_profit / group_contract) * 100.0, 2) if (group_contract > 0 and group_profit is not None) else None

    items = []
    for s in group_summaries:
        p = s["project"]
        m = s["metrics"]
        single_margin = m.get("estimated_margin_rate")
        delta = (
            round(float(single_margin) - float(group_margin_pct), 2)
            if (single_margin is not None and group_margin_pct is not None and m.get("has_contract"))
            else None
        )
        items.append({
            "project_id": p["id"],
            "project_code": p.get("project_code") or "未编号",
            "name": p["name"],
            "status": p["status"],
            "overall_alert_level": m.get("overall_alert_level"),
            "contract_amount": m.get("contract_amount", 0.0),
            "actual_cost": m.get("actual_cost", 0.0),
            "projected_total_cost": m.get("projected_total_cost", 0.0),
            "estimated_gross_profit": m.get("estimated_gross_profit", 0.0),
            "estimated_margin_rate": single_margin,
            "margin_delta_vs_group_pct": delta,
        })

    return {
        "program_group": program_group,
        "project_count": len(group_summaries),
        "group_contract_amount": group_contract,
        "group_actual_cost": group_actual,
        "group_projected_total_cost": group_projected,
        "group_recognized_revenue": group_rev,
        "group_received_amount": group_recv,
        "group_estimated_profit": group_profit,
        "group_margin_rate_pct": group_margin_pct,
        "projects": items,
    }

def detect_portfolio_labor_allocation_anomalies(
    projects_by_id: Dict[int, Project],
    labor_by_project: Dict[int, List[LaborAllocation]],
    timesheets_by_project: Dict[int, List[TimesheetEntry]],
    as_of: Optional[date] = None,
) -> List[Dict[str, Any]]:
    """A3：全公司跨项目人工分摊一致性校验（同人同月分摊比例和 != 100% 或工时未覆盖分摊）。"""
    cutoff_ym = (as_of or date.today()).isoformat()[:7]
    # 1. 按 (employee_name, allocation_month) 汇总附件 9 分摊比例
    alloc_groups: Dict[Tuple[str, str], List[Tuple[int, float, float]]] = defaultdict(list)
    alloc_projects_by_emp_month: Dict[Tuple[str, str], set] = defaultdict(set)

    for pid, rows in labor_by_project.items():
        # 按 (allocation_month, source_attachment) 取最新批次
        by_period: Dict[Tuple[str, int], List[LaborAllocation]] = defaultdict(list)
        for r in rows:
            if r.source_attachment == 9 and r.allocation_month <= cutoff_ym:
                by_period[(r.allocation_month, r.source_attachment)].append(r)
        for (_, _), p_rows in by_period.items():
            latest_batch = max((r.import_batch_id or 0) for r in p_rows)
            for r in p_rows:
                if (r.import_batch_id or 0) != latest_batch:
                    continue
                emp = (r.employee_name or "").strip()
                if not emp:
                    continue
                key = (emp, r.allocation_month)
                alloc_groups[key].append((pid, float(r.allocation_ratio_pct or 0.0), float(r.allocated_amount or 0.0)))
                alloc_projects_by_emp_month[key].add(pid)

    # 2. 按 (employee_name, month) 汇总已审核工时
    ts_hours_by_emp_month_proj: Dict[Tuple[str, str, int], float] = defaultdict(float)
    for pid, rows in timesheets_by_project.items():
        for t in rows:
            if t.review_status != "已审核":
                continue
            ym = (t.work_date or "")[:7]
            emp = (t.employee_name or "").strip()
            if emp and ym and ym <= cutoff_ym:
                ts_hours_by_emp_month_proj[(emp, ym, pid)] += float(t.hours or 0.0)

    anomalies: List[Dict[str, Any]] = []
    # 检查比例和异常（>105% 重复分摊，或 <95% 漏归集）
    for (emp, ym), entries in alloc_groups.items():
        total_ratio = round(sum(x[1] for x in entries), 2)
        if total_ratio <= 0:
            continue
        if total_ratio > 105.0 or total_ratio < 95.0:
            kind = "重复分摊虚增成本" if total_ratio > 105.0 else "人工成本漏归集"
            sev = "红" if (total_ratio > 120.0 or total_ratio < 70.0) else "橙"
            proj_details = []
            for pid, ratio, amt in entries:
                p = projects_by_id.get(pid)
                proj_details.append({
                    "project_id": pid,
                    "project_code": (p.project_code if p else "") or "未编号",
                    "project_name": p.name if p else f"项目#{pid}",
                    "allocation_ratio_pct": ratio,
                    "allocated_amount": round(amt, 2),
                })
            anomalies.append({
                "anomaly_key": "portfolio:labor_allocation_anomaly",
                "anomaly_type": kind,
                "employee_name": emp,
                "allocation_month": ym,
                "total_ratio_pct": total_ratio,
                "severity": sev,
                "projects": proj_details,
                "conclusion": f"{emp} 在 {ym} 跨 {len(entries)} 个项目合计分摊比例为 {total_ratio:.1f}%（{kind}）。",
                "verify_action": "核对附件 9 人工分摊双签表与当月工时记录，确保单人单月跨项目分摊比例合计为 100%。",
            })

    # 检查已审核工时 > 8 小时但当月分摊表未覆盖该项目
    for (emp, ym, pid), hrs in ts_hours_by_emp_month_proj.items():
        if hrs <= 8.0:
            continue
        if (emp, ym) in alloc_projects_by_emp_month and pid not in alloc_projects_by_emp_month[(emp, ym)]:
            p = projects_by_id.get(pid)
            anomalies.append({
                "anomaly_key": "portfolio:labor_allocation_anomaly",
                "anomaly_type": "工时未覆盖分摊",
                "employee_name": emp,
                "allocation_month": ym,
                "total_ratio_pct": round(sum(x[1] for x in alloc_groups[(emp, ym)]), 2),
                "severity": "橙",
                "projects": [{
                    "project_id": pid,
                    "project_code": (p.project_code if p else "") or "未编号",
                    "project_name": p.name if p else f"项目#{pid}",
                    "approved_hours": round(hrs, 1),
                }],
                "conclusion": f"{emp} 在 {ym} 对「{p.name if p else pid}」有已审核工时 {hrs:.1f} 小时，但当月附件 9 分摊表未覆盖该项目。",
                "verify_action": "补录该员工在对应项目的人工成本分摊，避免项目人工成本漏计。",
            })

    anomalies.sort(key=lambda x: (-ALERT_SEVERITY.get(x["severity"], 0), x["allocation_month"], x["employee_name"]))
    return anomalies
