"""全公司跨项目共性风险关联诊断（同客户/同PM/共性超支/制度断层/高危存货）。"""

from __future__ import annotations

from datetime import date
from typing import Any, Dict, List, Optional

from pmp.domain.config import ALERT_SEVERITY, DATA_STALE_DAYS, RULE_ENGINE_VERSION
from pmp.domain.models import BaselinePlan, CostAndCashLedger, Project
from pmp.domain.rules import _parse_date

from pmp.domain.diagnosis.common import _fmt_wan


def build_portfolio_correlations(
    project_summaries: List[Dict[str, Any]],
    as_of_date: str,
    *,
    labor_allocation_anomalies: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """全公司跨项目四维关联诊断：同客户信用、同PM负荷、共性超支科目、共性制度断层共现。"""
    customer_groups: Dict[str, List[Dict[str, Any]]] = {}
    manager_groups: Dict[str, List[Dict[str, Any]]] = {}
    cost_groups: Dict[str, Dict[str, Any]] = {}
    gap_groups: Dict[tuple, Dict[str, Any]] = {}
    high_risk_project_count = 0

    for summary in project_summaries:
        p = summary.get("project") or {}
        m = summary.get("metrics") or {}
        lc = summary.get("process_lifecycle") or {}
        pid = p.get("id")
        code = p.get("project_code") or "未编号"
        name = p.get("name") or ""
        status = p.get("status") or ""
        lvl = m.get("overall_alert_level") or "未评估"
        contract_amt = float(m.get("contract_amount", 0.0) or 0.0)
        overdue_amt = float((m.get("receivable") or {}).get("total_overdue_amount", 0.0) or 0.0)
        delay_days = int((m.get("schedule") or {}).get("max_milestone_delay_days", 0) or 0)
        cost_overrun = float(m.get("cost_overrun_pct", 0.0) or 0.0)
        eac_overrun = float(m.get("eac_overrun_pct", 0.0) or 0.0)
        inversion_count = int((lc.get("summary") or {}).get("inversion_count", 0) or 0)

        is_high_risk = lvl in ("红", "橙")
        if is_high_risk:
            high_risk_project_count += 1
        has_biz_anomaly = is_high_risk or overdue_amt > 0 or cost_overrun > 0 or eac_overrun > 0 or delay_days > 0

        proj_brief = {
            "id": pid,
            "project_code": code,
            "name": name,
            "status": status,
            "branch": p.get("branch") or "",
            "project_manager": p.get("project_manager") or "",
            "overall_alert_level": lvl,
            "contract_amount": round(contract_amt, 2),
            "overdue_amount": round(overdue_amt, 2),
            "inversion_count": inversion_count,
        }

        cust = str(p.get("customer_name") or "").strip()
        if cust and cust not in ("未知", "待定", "无"):
            customer_groups.setdefault(cust, []).append(proj_brief)

        pm = str(p.get("project_manager") or "").strip()
        if pm and status not in ("已关闭", "已终止"):
            manager_groups.setdefault(pm, []).append(proj_brief)

        for item in (m.get("cost_structure_variance") or []):
            if not item.get("is_overrun"):
                continue
            var = float(item.get("variance", 0.0) or 0.0)
            if var <= 0:
                continue
            cat = str(item.get("category") or "").strip()
            if not cat:
                continue
            bucket = cost_groups.setdefault(cat, {
                "category": cat,
                "total_variance": 0.0,
                "total_budget": 0.0,
                "total_actual": 0.0,
                "projects": [],
            })
            bucket["total_variance"] += var
            bucket["total_budget"] += float(item.get("budget", 0.0) or 0.0)
            bucket["total_actual"] += float(item.get("actual", 0.0) or 0.0)
            bucket["projects"].append({
                "id": pid,
                "project_code": code,
                "name": name,
                "overall_alert_level": lvl,
                "budget": round(float(item.get("budget", 0.0) or 0.0), 2),
                "actual": round(float(item.get("actual", 0.0) or 0.0), 2),
                "variance": round(var, 2),
                "overrun_pct": round(float(item.get("overrun_pct", 0.0) or 0.0), 1),
            })

        seen_checks = set()
        for stage in (lc.get("stages") or []):
            stage_order = int(stage.get("order") or 0)
            stage_name = str(stage.get("name") or "")
            for chk in (stage.get("checks") or []):
                if chk.get("color") not in ("yellow", "orange", "red"):
                    continue
                ckey = str(chk.get("key") or "")
                if not ckey or ckey in seen_checks:
                    continue
                seen_checks.add(ckey)
                gbucket = gap_groups.setdefault((stage_order, ckey), {
                    "check_key": ckey,
                    "title": str(chk.get("title") or ckey),
                    "stage_order": stage_order,
                    "stage_name": stage_name,
                    "policy_clause": str(chk.get("policy_clause") or ""),
                    "project_count": 0,
                    "co_occurred_risk_count": 0,
                    "projects": [],
                })
                gbucket["project_count"] += 1
                if has_biz_anomaly:
                    gbucket["co_occurred_risk_count"] += 1
                gbucket["projects"].append({
                    "id": pid,
                    "project_code": code,
                    "name": name,
                    "overall_alert_level": lvl,
                    "has_biz_anomaly": has_biz_anomaly,
                    "check_color": chk.get("color"),
                })

        # 同步将经营硬漏洞（如先开工后签合同/无合同先投入、已终验未确收、范围蔓延等）纳入共性制度断层统计
        _HARD_FINDING_TO_GAP = {
            "process:work_before_contract": ("contract_before_work", "先开工后签合同 / 无合同先投入", 3, "合同或中标委托依据", "第7条"),
            "inventory:uncontracted_cost": ("contract_before_work", "先开工后签合同 / 无合同先投入", 3, "合同或中标委托依据", "第7条"),
            "commercial:accepted_unrecognized_revenue": ("accepted_unrecognized", "已终验超期未足额确收", 10, "结算确收回款", "第46、48条"),
            "delivery:scope_creep_uncontracted": ("scope_creep", "客户范围蔓延未签补充协议", 7, "执行监控", "第11–14条"),
            "delivery:quality_rework_signal": ("quality_rework", "交付质量返工（现场反复修补）", 7, "执行监控", "第18–22条"),
            "cost:etc_understatement": ("etc_understatement", "申报剩余成本(ETC)严重低估", 7, "执行监控", "第37、44条"),
        }
        for f in (summary.get("findings") or []):
            fk = str(f.get("finding_key") or "")
            if fk not in _HARD_FINDING_TO_GAP:
                continue
            gkey, gtitle, gst_order, gst_name, gclause = _HARD_FINDING_TO_GAP[fk]
            if gkey in seen_checks:
                continue
            seen_checks.add(gkey)
            gbucket = gap_groups.setdefault((gst_order, gkey), {
                "check_key": gkey,
                "title": gtitle,
                "stage_order": gst_order,
                "stage_name": gst_name,
                "policy_clause": gclause,
                "project_count": 0,
                "co_occurred_risk_count": 0,
                "projects": [],
                "is_hard_biz_gap": True,
            })
            gbucket["project_count"] += 1
            if has_biz_anomaly:
                gbucket["co_occurred_risk_count"] += 1
            gbucket["projects"].append({
                "id": pid,
                "project_code": code,
                "name": name,
                "overall_alert_level": lvl,
                "has_biz_anomaly": has_biz_anomaly,
                "check_color": "red" if f.get("alert_level") == "红" else "orange",
            })

    # 1. 同客户信用联动
    shared_customer_risks: List[Dict[str, Any]] = []
    for cust, rows in customer_groups.items():
        if len(rows) < 2:
            continue
        risk_rows = [
            r for r in rows
            if r["overall_alert_level"] in ("红", "橙") or r["overdue_amount"] > 0 or r["inversion_count"] > 0
        ]
        if not risk_rows:
            continue
        total_overdue = round(sum(r["overdue_amount"] for r in rows), 2)
        total_contract = round(sum(r["contract_amount"] for r in rows), 2)
        has_new_or_active = any(r["status"] in ("商机筹备", "已立项执行") for r in rows)
        severity = "红" if total_overdue >= 500_000 or (len(risk_rows) >= 2 and has_new_or_active) else "橙"
        shared_customer_risks.append({
            "customer_name": cust,
            "project_count": len(rows),
            "risk_project_count": len(risk_rows),
            "total_contract_amount": total_contract,
            "total_overdue_amount": total_overdue,
            "has_active_or_opportunity": has_new_or_active,
            "severity": severity,
            "conclusion": (
                f"同一甲方共关联 {len(rows)} 个项目（含 {len(risk_rows)} 个高风险/异常项目"
                + (f"，累计逾期应收 {_fmt_wan(total_overdue)}" if total_overdue > 0 else "")
                + ("），且仍有在建或拟立项商机，需审慎评估客户资信与付款履约能力。" if has_new_or_active else "），存在跨项目信用联动风险。")
            ),
            "verify_action": "核查该甲方在建/拟立项项目的商务付款条件，如存在老项目拖欠应同步收紧新项目预付款与里程碑比例。",
            "projects": sorted(rows, key=lambda x: (-x["overdue_amount"], -ALERT_SEVERITY.get(x["overall_alert_level"], 0), -x["contract_amount"])),
        })
    shared_customer_risks.sort(key=lambda x: (-x["total_overdue_amount"], -x["risk_project_count"], -x["total_contract_amount"]))

    # 2. 同项目经理多项目联动 / 过载
    shared_manager_overload: List[Dict[str, Any]] = []
    for pm, rows in manager_groups.items():
        if len(rows) < 2:
            continue
        high_rows = [r for r in rows if r["overall_alert_level"] in ("红", "橙")]
        if not high_rows and len(rows) < 3:
            continue
        total_contract = round(sum(r["contract_amount"] for r in rows), 2)
        total_overdue = round(sum(r["overdue_amount"] for r in rows), 2)
        opp_or_new = [r for r in rows if r["status"] in ("商机筹备", "已立项执行")]
        severity = (
            "红" if len(high_rows) >= 2 or (len(high_rows) >= 1 and total_contract >= 10_000_000)
            else "橙" if len(high_rows) >= 1 else "黄"
        )
        shared_manager_overload.append({
            "project_manager": pm,
            "project_count": len(rows),
            "high_risk_count": len(high_rows),
            "total_contract_amount": total_contract,
            "total_overdue_amount": total_overdue,
            "severity": severity,
            "conclusion": (
                f"{pm} 同时负责 {len(rows)} 个在管项目（合同总额 {_fmt_wan(total_contract)}），"
                f"其中 {len(high_rows)} 个已红/橙灯预警"
                + (f"，且同步承担 {len(opp_or_new)} 个在执行/筹备项目，存在精力分散与交付连环拖期风险。"
                   if opp_or_new and len(high_rows) >= 1 else "，建议关注资源调配负荷。")
            ),
            "verify_action": "复核该经理在手红灯项目整改分工，必要时为新立项或筹备项目增配副经理/技术骨干分担。",
            "projects": sorted(rows, key=lambda x: (-ALERT_SEVERITY.get(x["overall_alert_level"], 0), -x["contract_amount"])),
        })
    shared_manager_overload.sort(key=lambda x: (-x["high_risk_count"], -x["total_contract_amount"], -x["project_count"]))

    # 3. 跨项目共性超支科目
    systemic_cost_overruns: List[Dict[str, Any]] = []
    for cat, bucket in cost_groups.items():
        rows = bucket["projects"]
        if len(rows) < 2:
            continue
        total_var = round(bucket["total_variance"], 2)
        total_bud = round(bucket["total_budget"], 2)
        total_act = round(bucket["total_actual"], 2)
        avg_pct = round((total_var / total_bud) * 100.0, 1) if total_bud > 0 else 0.0
        severity = "红" if total_var >= 500_000 or len(rows) >= 4 else "橙" if total_var >= 150_000 else "黄"
        systemic_cost_overruns.append({
            "category": cat,
            "project_count": len(rows),
            "total_variance": total_var,
            "total_budget": total_bud,
            "total_actual": total_act,
            "avg_overrun_pct": avg_pct,
            "severity": severity,
            "conclusion": (
                f"「{cat}」在 {len(rows)} 个项目中集中超支，累计超预算 {_fmt_wan(total_var)}"
                + (f"（整体偏差 +{avg_pct:.1f}%）" if avg_pct > 0 else "")
                + "，属于跨项目系统性预算/执行偏差。"
            ),
            "verify_action": f"公司层面专项复核「{cat}」的立项估算标准、人天单价/外协采购定额与月度控制线。",
            "projects": sorted(rows, key=lambda x: (-x["variance"], -x["overrun_pct"])),
        })
    systemic_cost_overruns.sort(key=lambda x: (-x["total_variance"], -x["project_count"]))

    # 4. 跨项目制度断层 ↔ 经营异常共现（优先突出实质经营硬漏洞，避免榜单被第7步例行报送项淹没）
    _ROUTINE_REPORT_KEYS = {"progress", "monthly_review", "timesheet"}
    systemic_lifecycle_gaps: List[Dict[str, Any]] = []
    for _, gbucket in gap_groups.items():
        is_hard = bool(gbucket.get("is_hard_biz_gap"))
        if gbucket["project_count"] < (1 if is_hard else 2):
            continue
        pcnt = gbucket["project_count"]
        rcnt = gbucket["co_occurred_risk_count"]
        rate = round((rcnt / pcnt) * 100.0, 1) if pcnt else 0.0
        severity = "红" if (is_hard or rcnt >= 4) else "橙" if rcnt >= 2 else "黄"
        systemic_lifecycle_gaps.append({
            "check_key": gbucket["check_key"],
            "title": gbucket["title"],
            "stage_order": gbucket["stage_order"],
            "stage_name": gbucket["stage_name"],
            "label": f"{gbucket['stage_order']}.{gbucket['title']}",
            "policy_clause": gbucket["policy_clause"],
            "project_count": pcnt,
            "co_occurred_risk_count": rcnt,
            "co_occurrence_rate_pct": rate,
            "severity": severity,
            "is_hard_biz_gap": is_hard,
            "conclusion": (
                f"共 {pcnt} 个项目存在「{gbucket['title']}」（{gbucket['stage_name']}），"
                f"其中 {rcnt} 个同时伴随超支、延期或回款逾期。"
            ),
            "verify_action": f"结合{gbucket['policy_clause'] or '办法要求'}核查这 {pcnt} 个项目的对应制度红线与过程凭证。",
            "projects": sorted(gbucket["projects"], key=lambda x: (-int(x["has_biz_anomaly"]), -ALERT_SEVERITY.get(x["overall_alert_level"], 0))),
        })
    systemic_lifecycle_gaps.sort(key=lambda x: (
        0 if x.get("is_hard_biz_gap") else (2 if x["check_key"] in _ROUTINE_REPORT_KEYS else 1),
        -x["co_occurred_risk_count"],
        -x["project_count"],
        x["stage_order"],
    ))
    top_gaps = systemic_lifecycle_gaps[:8]

    sys_cost_total = round(sum(item["total_variance"] for item in systemic_cost_overruns), 2)
    headline_parts: List[str] = []
    if systemic_cost_overruns:
        top_c = systemic_cost_overruns[0]
        headline_parts.append(f"共性成本超支集中于「{top_c['category']}」（{top_c['project_count']} 个项目共超 {_fmt_wan(top_c['total_variance'])}）")
    if shared_manager_overload:
        top_pm = shared_manager_overload[0]
        headline_parts.append(f"{len(shared_manager_overload)} 位项目经理存在多项目风险联动（{top_pm['project_manager']} 在管 {top_pm['project_count']} 项含 {top_pm['high_risk_count']} 项红橙）")
    if top_gaps:
        top_g = top_gaps[0]
        headline_parts.append(f"最高频制度断层「{top_g['label']}」（{top_g['project_count']} 项缺失、{top_g['co_occurred_risk_count']} 项伴随经营异常）")
    labor_anomalies = list(labor_allocation_anomalies or [])
    if labor_anomalies:
        headline_parts.append(f"跨项目人工分摊异常 {len(labor_anomalies)} 项（同人同月比例和偏离 100% 或工时未覆盖）")

    # 6. 全公司高危无合同死存货 / 长期未确权存货清单
    high_risk_inventory_projects: List[Dict[str, Any]] = []
    for summary in project_summaries:
        p = summary.get("project") or {}
        m = summary.get("metrics") or {}
        pa = ((summary.get("attribution") or {}).get("profit_and_cost")) or {}
        uncontracted = float(pa.get("uncontracted_inventory_amount", 0.0) or 0.0)
        unconfirmed = float(pa.get("unconfirmed_inventory_amount", 0.0) or 0.0)
        aged_flag = bool(pa.get("aged_unconfirmed_flag"))
        aged_days = int(pa.get("inventory_aged_days", 0) or 0)
        if uncontracted <= 0 and not aged_flag:
            continue
        inv_type = "无合同死存货" if uncontracted > 0 else "长期未确权存货"
        exposure = round(uncontracted if uncontracted > 0 else unconfirmed, 2)
        sev = "红" if (uncontracted > 0 or unconfirmed >= 1_000_000.0 or aged_days >= 180) else "橙"
        high_risk_inventory_projects.append({
            "id": p.get("id"),
            "project_code": p.get("project_code") or "未编号",
            "name": p.get("name") or "",
            "branch": p.get("branch") or "",
            "project_manager": p.get("project_manager") or "",
            "status": p.get("status") or "",
            "overall_alert_level": m.get("overall_alert_level") or "未评估",
            "inventory_type": inv_type,
            "exposure_amount": exposure,
            "uncontracted_amount": round(uncontracted, 2),
            "unconfirmed_amount": round(unconfirmed, 2),
            "aged_days": aged_days,
            "severity": sev,
            "conclusion": (
                f"无生效合同依据但已投入 {_fmt_wan(uncontracted)}，存在全额减值风险。"
                if uncontracted > 0
                else f"未确权成本敞口 {_fmt_wan(unconfirmed)}（滞留 {aged_days} 天），需加快验收确收。"
            ),
            "verify_action": "暂停无约新增支出并限期补签合同，或加快阶段验收签章推进收入确认。",
        })
    high_risk_inventory_projects.sort(key=lambda x: (-ALERT_SEVERITY.get(x["severity"], 0), -x["exposure_amount"]))
    high_risk_inventory_total = round(sum(x["exposure_amount"] for x in high_risk_inventory_projects), 2)
    if high_risk_inventory_projects:
        headline_parts.append(f"高危死存货/长期未确权存货 {len(high_risk_inventory_projects)} 项（合计敞口 {_fmt_wan(high_risk_inventory_total)}）")

    if shared_customer_risks:
        headline_parts.append(f"{len(shared_customer_risks)} 家甲方存在跨项目信用联动预警")
    headline = "；".join(headline_parts) + "。" if headline_parts else "当前未发现跨项目共性风险联动或资源冲突。"

    return {
        "as_of_date": as_of_date,
        "summary": {
            "total_projects": len(project_summaries),
            "high_risk_project_count": high_risk_project_count,
            "shared_customer_count": len(shared_customer_risks),
            "shared_manager_count": len(shared_manager_overload),
            "systemic_cost_category_count": len(systemic_cost_overruns),
            "systemic_cost_total_variance": sys_cost_total,
            "systemic_gap_count": len(systemic_lifecycle_gaps),
            "labor_allocation_anomaly_count": len(labor_anomalies),
            "high_risk_inventory_count": len(high_risk_inventory_projects),
            "high_risk_inventory_total_amount": high_risk_inventory_total,
            "headline": headline,
        },
        "shared_customer_risks": shared_customer_risks,
        "shared_manager_overload": shared_manager_overload,
        "systemic_cost_overruns": systemic_cost_overruns,
        "systemic_lifecycle_gaps": top_gaps,
        "labor_allocation_anomalies": labor_anomalies,
        "high_risk_inventory_projects": high_risk_inventory_projects,
        "charts": {
            "cost_overrun_by_category": [
                {
                    "category": item["category"],
                    "total_variance": item["total_variance"],
                    "project_count": item["project_count"],
                }
                for item in systemic_cost_overruns[:8]
            ],
            "lifecycle_gap_cooccurrence": [
                {
                    "label": item["label"],
                    "title": item["title"],
                    "stage_name": item["stage_name"],
                    "check_key": item["check_key"],
                    "project_count": item["project_count"],
                    "co_occurred_risk_count": item["co_occurred_risk_count"],
                    "co_occurrence_rate_pct": item["co_occurrence_rate_pct"],
                }
                for item in top_gaps
            ],
        },
    }
