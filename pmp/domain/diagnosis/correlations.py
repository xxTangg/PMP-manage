"""单项目五维跨链风险关联与历史同类项目镜鉴。"""

from __future__ import annotations

from datetime import date
from typing import Any, Dict, List, Optional

from pmp.domain.config import ALERT_SEVERITY, DATA_STALE_DAYS, RULE_ENGINE_VERSION
from pmp.domain.models import BaselinePlan, CostAndCashLedger, Project
from pmp.domain.rules import _parse_date

from pmp.domain.diagnosis.common import _extract_owners, _fmt_wan


def build_cross_risk_correlations(
    findings: List[Dict[str, Any]],
    cost_eval: Dict[str, Any],
    schedule_eval: Dict[str, Any],
    receivable_eval: Dict[str, Any],
    *,
    process_eval: Optional[Dict[str, Any]] = None,
    changes_risks: Optional[List[Any]] = None,
    project: Optional[Any] = None,
    invoices: Optional[List[Any]] = None,
    latest_change: Optional[Dict[str, Any]] = None,
    cases: Optional[List[Dict[str, Any]]] = None,
) -> List[Dict[str, Any]]:
    """识别单项目七大经营关联链，严格区分四档确定性层级（不以时间同时发生直接断定因果）。"""
    keys = {f["finding_key"] for f in findings}
    owners = _extract_owners(project)
    correlations: List[Dict[str, Any]] = []

    has_cost = bool(keys & {"cost:actual_overrun", "cost:eac_forecast", "cost:margin_risk", "cost:period_plan_overrun"})
    has_schedule = "schedule:delay" in keys
    has_overdue = "receivable:overdue" in keys
    loan_info = cost_eval.get("subcontract_loan") or {}
    has_loan = bool(keys & {"loan:subcontract_90d", "loan:unoffset_after_receipt"}) or float(loan_info.get("outstanding_loan_amount", 0) or 0) > 0

    proc = process_eval or {}
    conditions = proc.get("payment_conditions", ())
    blocked_precond = [c for c in conditions if c["state"] == "blocked"]
    pending_precond = [c for c in conditions if c["state"] == "unverified"]

    # 链 1：进度 × 验收 × 回款阻塞链
    if blocked_precond or (has_schedule and has_overdue) or pending_precond:
        overdue_amt = float(receivable_eval.get("total_overdue_amount", 0.0) or 0.0)
        blocked_amt = round(sum(float(c.get("impact_amount", 0.0) or 0.0) for c in blocked_precond), 2)
        pending_amt = round(sum(float(c.get("impact_amount", 0.0) or 0.0) for c in pending_precond), 2)
        if blocked_precond:
            triggers = "、".join(c.get("trigger", "").replace("付款前置", "") for c in blocked_precond[:2])
            fact_a = f"前置交付/验收节点已确认未完成（{triggers}）"
            fact_b = f"直接导致合同回款 {_fmt_wan(blocked_amt)} 无法触发收款" + (f"，另有逾期应收 {_fmt_wan(overdue_amt)}" if overdue_amt > 0 else "")
            impact_amt = max(blocked_amt, overdue_amt)
            correlations.append({
                "id": "chain:schedule_acceptance_receivable",
                "category": "进度×验收×回款",
                "relation_type": "交付延期与验收结算回款",
                "certainty": "已确认阻塞",
                "certainty_level": "已证实的因果关系",
                "severity": "红",
                "pattern": "前置验收未达成，直接阻塞合同回款",
                "fact_a": fact_a,
                "fact_b": fact_b,
                "confirmed_facts": f"已确认阻塞：{fact_a}，{fact_b}。",
                "hypothesis_to_verify": "已形成制度与合同硬阻断：未完成前置验收节点前，客户回款条件不成立。",
                "verify_direction": "优先完成阻塞节点交付与客户签章，再行发起开票及回款催收。",
                "impact_amount": round(impact_amt, 2),
                "impact_label": f"受阻/逾期回款 {_fmt_wan(impact_amt)}" if impact_amt > 0 else "付款条件阻塞",
                "policy_clause": "第46、49条 · 附件15",
                "owner": f"{owners['tech']} / {owners['sales']}",
                "related_projects": [],
            })
        else:
            impact_amt = max(overdue_amt, pending_amt)
            delay_days = int(schedule_eval.get("max_milestone_delay_days", 0) or 0)
            fact_a = (
                f"关键里程碑最长延期 {delay_days} 天（整体偏差 {float(schedule_eval.get('delay_ratio_pct', 0) or 0):+.1f}%）"
                if has_schedule else "存在待核实付款前置验收节点"
            )
            fact_b = (
                f"存在逾期回款 {_fmt_wan(overdue_amt)}" if overdue_amt > 0
                else f"待确认前置条件回款 {_fmt_wan(pending_amt)}"
            )
            correlations.append({
                "id": "chain:schedule_acceptance_receivable",
                "category": "进度×验收×回款",
                "relation_type": "交付延期与验收结算回款",
                "certainty": "待核实关联",
                "certainty_level": "有业务依据的关联关系" if (has_schedule and overdue_amt > 0) else "需要进一步核实的假设",
                "severity": "红" if overdue_amt >= 500_000 else "橙",
                "pattern": "进度滞后与回款逾期并存",
                "fact_a": fact_a,
                "fact_b": fact_b,
                "confirmed_facts": f"已确认事实：{fact_a}；同时{fact_b}。",
                "hypothesis_to_verify": "待核查关联（非既定因果）：交付或验收节点延期可能传导至客户付款条件未达成，也可能同时存在客户自身资金审批滞后。",
                "verify_direction": "核对逾期回款节点是否绑定已延期验收里程碑，区分“未达收款条件”与“已达条件但客户拖欠”。",
                "impact_amount": round(impact_amt, 2),
                "impact_label": f"涉及回款 {_fmt_wan(impact_amt)}" if impact_amt > 0 else "待核实付款条件",
                "policy_clause": "第46、49条 · 附件15",
                "owner": f"{owners['sales']} / {owners['tech']}",
                "related_projects": [],
            })

    # 链 2：进度 × 变更 × 成本失控链
    pending_changes = []
    for row in (changes_risks or []):
        rtype = row.get("record_type") if isinstance(row, dict) else getattr(row, "record_type", "")
        st = row.get("approval_status") if isinstance(row, dict) else getattr(row, "approval_status", "")
        if rtype == "变更申请" and st == "待审批":
            pending_changes.append(row)
    has_unapproved_drift = bool(cost_eval.get("unapproved_drift"))
    if has_cost and (has_schedule or pending_changes or has_unapproved_drift):
        use_eac = bool(cost_eval.get("eac_reliable"))
        cost_pct = float(cost_eval.get("eac_overrun_pct") if use_eac else cost_eval.get("cost_overrun_pct", 0.0) or 0.0)
        cost_var = max(0.0, float(cost_eval.get("eac_variance") if use_eac else cost_eval.get("cost_variance", 0.0) or 0.0))
        overrun_cats = sorted(
            (c for c in (cost_eval.get("cost_structure_variance") or []) if c.get("is_overrun") and float(c.get("variance", 0) or 0) > 0),
            key=lambda c: -float(c.get("variance", 0) or 0),
        )
        if overrun_cats:
            top_c = overrun_cats[0]
            top_cat_str = f"（主因「{top_c.get('category')}」+{_fmt_wan(top_c.get('variance'))}）"
        else:
            raw_top = cost_eval.get("top_overrun_category")
            top_name = raw_top.get("category") if isinstance(raw_top, dict) else str(raw_top or "")
            top_cat_str = f"（主因「{top_name}」）" if top_name and top_name not in ("数据不足", "无超支分项") else ""
        fact_a = f"{'完工预测(EAC)' if use_eac else '实际成本'}超目标 {cost_pct:+.1f}%{top_cat_str}"
        b_parts: List[str] = []
        if has_schedule:
            sched_label = str(schedule_eval.get("label") or "滞后")
            delay_days = int(schedule_eval.get("max_milestone_delay_days", 0) or 0)
            if "最长" in sched_label or "天" in sched_label or delay_days <= 0:
                b_parts.append(f"进度{sched_label}")
            else:
                b_parts.append(f"进度{sched_label}（最长延期 {delay_days} 天）")
        if pending_changes:
            b_parts.append(f"{len(pending_changes)} 项变更申请待审批")
        if has_unapproved_drift:
            b_parts.append("存在未经审批的基线偏离")
        fact_b = "，且".join(b_parts)
        is_red = cost_eval.get("eac_forecast_alert_level") in ("红", "橙") or cost_eval.get("actual_cost_alert_level") in ("红", "橙")
        correlations.append({
            "id": "chain:schedule_change_cost",
            "category": "进度×变更×成本",
            "relation_type": "范围变更与成本工期利润",
            "certainty": "待核实关联",
            "certainty_level": "有业务依据的关联关系" if (pending_changes or has_unapproved_drift) else "可能存在的原因",
            "severity": "红" if is_red else "橙",
            "pattern": "成本超支与进度/未闭环变更并存" if pending_changes else "成本超支与进度滞后并存",
            "fact_a": fact_a,
            "fact_b": fact_b,
            "confirmed_facts": f"已确认事实：{fact_a}；同时{fact_b}。",
            "hypothesis_to_verify": "待核查关联（非既定因果）：工期拉长可能导致驻场人力与外协持续投入，也可能是未签变更协议的需求蔓延同步推高成本和工期。",
            "verify_direction": "核查近两月工时与外协增量是否对应客户变更范围，未签补充协议的增量须立即补办变更审批或止损。",
            "impact_amount": round(cost_var, 2),
            "impact_label": f"预计超支 {_fmt_wan(cost_var)}" if cost_var > 0 else "成本预警",
            "policy_clause": "第12、36、37条 · 附件5、13",
            "owner": owners["pm"],
            "related_projects": [],
        })

    # 链 3：回款 × 分包借款 × 净现金流垫资链
    overdue_amt = float(receivable_eval.get("total_overdue_amount", 0.0) or 0.0)
    net_cash = float(cost_eval.get("net_cash_flow", 0.0) or 0.0)
    cash_gap = float(cost_eval.get("cash_gap", 0.0) or 0.0)
    loan_amt = float(loan_info.get("outstanding_loan_amount", 0.0) or 0.0)
    loan_days = int(loan_info.get("max_outstanding_days", loan_info.get("max_loan_days", 0)) or 0)
    if (has_overdue and (has_loan or cash_gap > 0)) or (has_loan and net_cash < 0):
        fact_a = (
            f"逾期应收 {_fmt_wan(overdue_amt)}，项目净现金流 {_fmt_wan(net_cash)}"
            if has_overdue else f"项目净现金流为负（{_fmt_wan(net_cash)}）"
        )
        fact_b = (
            f"在途分包借款 {_fmt_wan(loan_amt)}（最长已挂账 {loan_days} 天）"
            if loan_amt > 0 else f"当前存在资金垫资缺口 {_fmt_wan(cash_gap)}"
        )
        impact_amt = max(overdue_amt, cash_gap, loan_amt)
        is_red = bool(loan_info.get("overdue_90_days")) or overdue_amt >= 500_000 or loan_info.get("alert_level") in ("红", "橙")
        correlations.append({
            "id": "chain:receivable_loan_cashflow",
            "category": "回款×分包×现金流",
            "relation_type": "采购付款与项目现金流",
            "certainty": "待核实关联",
            "certainty_level": "有业务依据的关联关系",
            "severity": "红" if is_red else "橙",
            "pattern": "回款滞后与分包垫资压力叠加",
            "fact_a": fact_a,
            "fact_b": fact_b,
            "confirmed_facts": f"已确认事实：{fact_a}；同时{fact_b}。",
            "hypothesis_to_verify": "待核查关联（非既定因果）：客户回款滞后叠加刚性分包借款或人工支出，正在持续放大公司资金占用与逾期坏账敞口。",
            "verify_direction": "核查分包付款是否可按“背靠背”条款随客户回款节奏释放，对挂账超 90 天分包借款执行专项催收冲抵。",
            "impact_amount": round(impact_amt, 2),
            "impact_label": f"资金敞口 {_fmt_wan(impact_amt)}",
            "policy_clause": "第27、49条",
            "owner": f"{owners['pm']} / 财资部",
            "related_projects": [],
        })

    # 链 4：流程缺项 / 倒挂 × 财务口径失真链
    dual = cost_eval.get("dual_profit_view") or {}
    cost_states = dual.get("cost_states") or {}
    unbooked_cost = float(cost_states.get("incurred_unbooked_cost", 0.0) or 0.0)
    profit_gap = float(dual.get("profit_gap", 0.0) or 0.0)
    fin_profit = float((dual.get("financial_basis") or {}).get("profit", 0.0) or 0.0)
    mgmt_profit = float((dual.get("management_basis") or {}).get("profit", 0.0) or 0.0)
    all_checks = {c.get("key"): c for st in (proc.get("stages") or []) for c in (st.get("checks") or [])}
    dual_sign_chk = all_checks.get("dual_sign") or {}
    dual_sign_issue = dual_sign_chk.get("color") in ("yellow", "orange", "red")
    real_inversions = [i for i in (proc.get("inversions") or []) if i.get("risk_kind") == "倒挂"]

    if real_inversions or (unbooked_cost > 0 and (abs(profit_gap) > 0.01 or dual_sign_issue)):
        inv_amt = round(sum(float(i.get("impact_amount", 0.0) or 0.0) for i in real_inversions), 2)
        if real_inversions:
            inv_titles = "、".join(i.get("title", "") for i in real_inversions[:2])
            fact_a = f"存在 {len(real_inversions)} 项制度流程倒挂（{inv_titles}）"
            b_bits = []
            if inv_amt > 0:
                b_bits.append(f"倒挂前/后已发生投入 {_fmt_wan(inv_amt)}")
            if unbooked_cost > 0:
                b_bits.append(f"业务已发生未入账成本 {_fmt_wan(unbooked_cost)}（财务/经营利润差 {_fmt_wan(profit_gap)}）")
            if dual_sign_issue:
                b_bits.append("附件9工时分摊双签未闭环")
            fact_b = "，且".join(b_bits) if b_bits else "已形成制度合规硬违规与先行投入风险"
            impact_amt = max(inv_amt, unbooked_cost)
            correlations.append({
                "id": "chain:process_profit_distortion",
                "category": "流程×财务口径",
                "relation_type": "流程缺项与财务口径",
                "certainty": "已确认阻塞",
                "certainty_level": "已证实的因果关系",
                "severity": "红",
                "pattern": "流程倒挂与经营账面口径失真",
                "fact_a": fact_a,
                "fact_b": fact_b,
                "confirmed_facts": f"已确认倒挂：{fact_a}，{fact_b}。",
                "hypothesis_to_verify": "流程倒挂与未双签/未入账成本会同时造成先行投入无依据和账面虚盈。",
                "verify_direction": "立即核对先签后干/决算后成本的审批豁免凭据，并补齐附件9双签与财务暂估入账。",
                "impact_amount": round(impact_amt, 2),
                "impact_label": f"未入账/倒挂 {_fmt_wan(impact_amt)}" if impact_amt > 0 else "制度倒挂",
                "policy_clause": "第7–9、29、50条 · 附件9",
                "owner": f"{owners['pm']} / {owners['sales']}",
                "related_projects": [],
            })
        else:
            fact_a = (
                "附件9人工成本双签滞后/缺失，且存在业务已发生未入账成本"
                if dual_sign_issue else "存在业务已发生但财务尚未入账成本"
            ) + f" {_fmt_wan(unbooked_cost)}"
            fact_b = f"财务已入账利润 {_fmt_wan(fin_profit)} vs 经营测算利润 {_fmt_wan(mgmt_profit)}（差额 {_fmt_wan(profit_gap)}）"
            correlations.append({
                "id": "chain:process_profit_distortion",
                "category": "流程×财务口径",
                "relation_type": "流程缺项与财务口径",
                "certainty": "待核实关联",
                "certainty_level": "有业务依据的关联关系",
                "severity": "橙" if unbooked_cost >= 100_000 or abs(profit_gap) >= 200_000 else "黄",
                "pattern": "未入账成本/未双签导致账面利润口径偏差",
                "fact_a": fact_a,
                "fact_b": fact_b,
                "confirmed_facts": f"已确认口径差：{fact_a}，形成{fact_b}。",
                "hypothesis_to_verify": "待核查关联（非既定因果）：未双签或未及时暂估入账会导致财务账面盈利高于真实经营水平，易掩盖亏损前兆。",
                "verify_direction": "核对附件9双签确认单与在途采购验收单，在月度经营复核前完成账面入账对齐。",
                "impact_amount": round(max(unbooked_cost, abs(profit_gap)), 2),
                "impact_label": f"未入账 {_fmt_wan(unbooked_cost)}",
                "policy_clause": "第29、36条 · 附件9",
                "owner": f"{owners['pm']} / 财资部",
                "related_projects": [],
            })

    # 链 5：进度延期 × 人工成本增加关联
    cost_cats = {c.get("category"): c for c in (cost_eval.get("cost_structure_variance") or [])}
    labor_cat_names = ("自有员工成本", "劳务派遣成本", "人工成本", "人工费用")
    labor_actual = round(sum(float((cost_cats.get(n) or {}).get("actual", 0.0) or 0.0) for n in labor_cat_names), 2)
    labor_budget = round(sum(float((cost_cats.get(n) or {}).get("budget", 0.0) or 0.0) for n in labor_cat_names), 2)
    labor_var = round(sum(float((cost_cats.get(n) or {}).get("variance", 0.0) or 0.0) for n in labor_cat_names), 2)
    labor_check = cost_eval.get("labor_crosscheck") or {}
    if has_schedule and (labor_var > 0 or bool(labor_check.get("has_warning"))):
        delay_days = int(schedule_eval.get("max_milestone_delay_days", 0) or 0)
        delay_pct = float(schedule_eval.get("delay_ratio_pct", 0.0) or 0.0)
        fact_a = f"进度存在延期（总体偏差 {delay_pct:+.1f}%，关键里程碑最长延期 {delay_days} 天）"
        fact_b = (
            f"人工费用超预算 {_fmt_wan(labor_var)}（实际 {_fmt_wan(labor_actual)} / 预算 {_fmt_wan(labor_budget)}）"
            if labor_var > 0
            else f"工时与账面人工成本核对存在差异（{labor_check.get('summary') or '待核对'}）"
        )
        correlations.append({
            "id": "chain:schedule_labor_cost",
            "category": "进度×人工成本",
            "relation_type": "进度延期与人工成本增加",
            "certainty": "待核实关联",
            "certainty_level": "有业务依据的关联关系" if labor_var > 0 else "可能存在的原因",
            "severity": "橙" if labor_var >= 100_000 else "黄",
            "pattern": "进度延期与人工成本增长同期出现",
            "fact_a": fact_a,
            "fact_b": fact_b,
            "confirmed_facts": f"已确认同现事实：{fact_a}，且{fact_b}。",
            "hypothesis_to_verify": (
                "有业务依据的关联分析（禁止仅凭时间同时发生断定因果）：工期拉长通常推高驻场人天消耗，"
                "但也可能是返工、范围扩大或前端工时归集延迟在同月集中体现。"
            ),
            "verify_direction": "按月核对考勤工时、附件9双签台账与里程碑返工记录，区分纯工期拖延导致人天增加还是效率/范围问题。",
            "impact_amount": round(max(labor_var, 0.0), 2),
            "impact_label": f"人工偏差 {_fmt_wan(labor_var)}" if labor_var > 0 else "人工工时待核查",
            "policy_clause": "第29、37、38条 · 附件9",
            "owner": owners["pm"],
            "related_projects": [],
        })

    # 链 6：工时投入 × 实际交付成果偏差
    milestones = schedule_eval.get("milestones") or []
    completed_ms = sum(
        1 for m in milestones
        if (m.get("status") == "已完成" or m.get("completed")) and not m.get("completion_evidence_missing")
    )
    total_ms = len(milestones)
    completed_ratio = (completed_ms / total_ms * 100.0) if total_ms > 0 else 0.0
    labor_burn_pct = (labor_actual / labor_budget * 100.0) if labor_budget > 0 else 0.0
    actual_cost_val = float(cost_eval.get("actual_cost", 0.0) or 0.0)
    target_cost_val = float(cost_eval.get("target_cost", 0.0) or 0.0)
    cost_burn_pct = (actual_cost_val / target_cost_val * 100.0) if target_cost_val > 0 else 0.0
    unverified_ms = bool(schedule_eval.get("has_unverified_completions"))
    if ((labor_burn_pct >= 65.0 or cost_burn_pct >= 65.0) and total_ms > 0 and completed_ratio < 50.0) or unverified_ms:
        fact_a = (
            f"人工预算已消耗 {labor_burn_pct:.1f}%（{_fmt_wan(labor_actual)}）"
            if labor_budget > 0
            else f"总成本预算已消耗 {cost_burn_pct:.1f}%（{_fmt_wan(actual_cost_val)}）"
        )
        fact_b = (
            f"有效完工里程碑仅 {completed_ms}/{total_ms} 项（{completed_ratio:.0f}%）"
            + ("，且存在缺少实际完成日期/验收凭据的已标记节点" if unverified_ms else "")
        )
        correlations.append({
            "id": "chain:labor_delivery_output",
            "category": "工时×交付产出",
            "relation_type": "工时投入与实际交付成果",
            "certainty": "待核实关联",
            "certainty_level": "需要进一步核实的假设",
            "severity": "橙" if unverified_ms else "黄",
            "pattern": "资源/工时高消耗但有效交付成果闭环不足",
            "fact_a": fact_a,
            "fact_b": fact_b,
            "confirmed_facts": f"已确认事实：{fact_a}，而{fact_b}。",
            "hypothesis_to_verify": (
                "需要进一步核实的假设（非既定因果）：可能存在研发/实施返工、交付物未达客户签收标准，"
                "或跨项目人工工时错挂导致投入产出比失真。"
            ),
            "verify_direction": "核对成员工时日报对应的工作包产出、测试/试运行签收单，确认工时是否真实服务于当前里程碑。",
            "impact_amount": round(labor_actual if labor_actual > 0 else actual_cost_val, 2),
            "impact_label": f"投入占比 {max(labor_burn_pct, cost_burn_pct):.0f}% vs 交付 {completed_ratio:.0f}%",
            "policy_clause": "第29、38条 · 附件9",
            "owner": f"{owners['pm']} / {owners['tech']}",
            "related_projects": [],
        })

    # 链 7：发票、收入 × 回款差异链
    funnel = cost_eval.get("commercial_funnel") or {}
    invoiced_amt = float(funnel.get("invoiced_amount", 0.0) or 0.0)
    if invoiced_amt <= 0 and invoices:
        invoiced_amt = sum(float(getattr(inv, "amount", 0.0) or 0.0) for inv in invoices)
    recognized_rev = float(funnel.get("recognized_revenue", 0.0) or 0.0)
    received_amt = float(cost_eval.get("received_amount", 0.0) or 0.0)
    due_unpaid_val = float(receivable_eval.get("due_unpaid_amount", receivable_eval.get("total_overdue_amount", 0.0)) or 0.0)
    inv_cash_gap = round(invoiced_amt - received_amt, 2)
    rev_cash_gap = round(recognized_rev - received_amt, 2)
    unreconciled_val = float(receivable_eval.get("unreconciled_received_amount", 0.0) or 0.0)
    if inv_cash_gap > 10_000 or rev_cash_gap > 10_000 or unreconciled_val > 0:
        fact_a = f"已开票 {_fmt_wan(invoiced_amt)}、已确认收入 {_fmt_wan(recognized_rev)}"
        b_parts = [f"累计实收回款仅 {_fmt_wan(received_amt)}"]
        if inv_cash_gap > 10_000:
            b_parts.append(f"已开票未回款 {_fmt_wan(inv_cash_gap)}")
        if due_unpaid_val > 0:
            b_parts.append(f"到期未收 {_fmt_wan(due_unpaid_val)}")
        if unreconciled_val > 0:
            b_parts.append(f"已到账待核销 {_fmt_wan(unreconciled_val)}")
        fact_b = "，".join(b_parts)
        gap_impact = max(inv_cash_gap, rev_cash_gap, due_unpaid_val, unreconciled_val)
        correlations.append({
            "id": "chain:invoice_revenue_receivable_gap",
            "category": "发票×收入×回款",
            "relation_type": "发票收入与回款差异",
            "certainty": "待核实关联",
            "certainty_level": "有业务依据的关联关系",
            "severity": "橙" if (inv_cash_gap >= 500_000 or due_unpaid_val >= 500_000) else "黄",
            "pattern": "收入/开票确认与实际资金回笼不同步",
            "fact_a": fact_a,
            "fact_b": fact_b,
            "confirmed_facts": f"已确认账实差异：{fact_a}；{fact_b}。",
            "hypothesis_to_verify": (
                "有业务依据的关联关系：开票或确认收入后资金未回流，需区分发票仍在客户内部流转、"
                "信用账期未到、客户拖延付款，还是资金已到账但财务尚未完成项目核销。"
            ),
            "verify_direction": "逐笔核对开票签收流转状态、客户对账函与财资部银行流水认领核销记录。",
            "impact_amount": round(gap_impact, 2),
            "impact_label": f"票/收/款差额 {_fmt_wan(gap_impact)}",
            "policy_clause": "第46、49条 · 财资核销口径",
            "owner": f"{owners['sales']} / 财资部",
            "related_projects": [],
        })

    # 链 8：整改措施 × 经营指标改善校验链
    risk_rows = [
        r for r in (changes_risks or [])
        if (r.get("record_type") if isinstance(r, dict) else getattr(r, "record_type", "")) == "风险预警"
    ]
    still_exists_cases = [
        c for c in (cases or [])
        if c.get("case_status") == "风险仍存在" or int(c.get("recurrence_count") or 0) > 0
    ]
    completed_measures = [
        r for r in risk_rows
        if (r.get("measure_status") if isinstance(r, dict) else getattr(r, "measure_status", "")) in ("已完成", "已整改待复核")
        and (r.get("approval_status") if isinstance(r, dict) else getattr(r, "approval_status", "")) != "已闭环"
    ]
    closed_cases = [c for c in (cases or []) if c.get("case_status") == "已办结"]
    snap_delta = (latest_change or {}).get("change_attribution_buckets") or {}
    real_ops_delta = snap_delta.get("real_operational_delta")
    if still_exists_cases or (completed_measures and (has_overdue or has_cost or has_schedule)) or (closed_cases and latest_change):
        if still_exists_cases or (completed_measures and (has_overdue or has_cost or has_schedule)):
            cnt = len(still_exists_cases) or len(completed_measures)
            fact_a = f"已有 {cnt} 项风险整改措施提交完成或进入复核"
            fact_b = "但客观经营台账事实（逾期回款/成本超支/进度滞后）尚未消除，不能仅因动作完成解除风险"
            correlations.append({
                "id": "chain:rectification_effectiveness",
                "category": "整改×经营结果",
                "relation_type": "整改措施与经营指标改善",
                "certainty": "已确认阻塞",
                "certainty_level": "有业务依据的关联关系",
                "severity": "红" if has_overdue or has_cost else "橙",
                "pattern": "整改动作已完成但客观经营风险依然存在",
                "fact_a": fact_a,
                "fact_b": fact_b,
                "confirmed_facts": f"已确认事实：{fact_a}，{fact_b}。",
                "hypothesis_to_verify": "有业务依据的关联关系：人工沟通或单据补录等过程动作不能替代实际到账、成本压降或签收凭据落地。",
                "verify_direction": "以最新银行到账回单、入账凭据或客户验收签章作为风险解除硬门槛，未满足前保留「经营风险仍存在」状态。",
                "impact_amount": round(max(overdue_amt, float(cost_eval.get("eac_variance", 0.0) or 0.0)), 2),
                "impact_label": f"{cnt} 项整改待结果验证",
                "policy_clause": "第49、50条 · 整改复核闭环",
                "owner": owners["pm"],
                "related_projects": [],
            })
        elif latest_change:
            snap_msg = (
                f"本期真实经营变动 {_fmt_wan(real_ops_delta)}"
                if real_ops_delta is not None
                else f"存在 {len(closed_cases)} 项已办结风险与跨期快照变化"
            )
            correlations.append({
                "id": "chain:rectification_effectiveness",
                "category": "整改×经营结果",
                "relation_type": "整改措施与经营指标改善",
                "certainty": "待核实关联",
                "certainty_level": "需要进一步核实的假设",
                "severity": "蓝",
                "pattern": "已办结整改与跨期指标变化同步出现（待验证因果贡献）",
                "fact_a": f"存在 {len(closed_cases)} 项已办结整改工单",
                "fact_b": f"同期跨期快照显示：{snap_msg}",
                "confirmed_facts": f"已记录工单办结 {len(closed_cases)} 项；同期{snap_msg}。",
                "hypothesis_to_verify": "需要进一步核实的假设（禁止时间共现直接等价于因果）：指标改善可能来自预算调整或数据补录，而非单纯整改见效。",
                "verify_direction": "结合跨期变动归因拆解，区分预算上调、台账补录与真实经营纠偏对指标的具体贡献。",
                "impact_amount": round(abs(float(real_ops_delta or 0.0)), 2),
                "impact_label": "整改效果待归因复核",
                "policy_clause": "第51–53条 · 复盘评估",
                "owner": owners["pm"],
                "related_projects": [],
            })

    correlations.sort(
        key=lambda c: (
            0 if c.get("certainty") == "已确认阻塞" else 1,
            -float(c.get("impact_amount") or 0.0),
        )
    )
    return correlations

def build_historical_analogue_correlation(
    project_detail: Dict[str, Any],
    analogues: Dict[str, Any],
) -> Optional[Dict[str, Any]]:
    """链 5：将历史同类项目正反镜鉴浓缩为单条可执行关联结论。"""
    p = project_detail.get("project") or {}
    m = project_detail.get("metrics") or {}
    lvl = m.get("overall_alert_level", "未评估")
    findings = project_detail.get("findings") or []
    negatives = (analogues or {}).get("negative_lessons") or []
    positives = (analogues or {}).get("positive_benchmarks") or []
    if (lvl not in ("红", "橙", "黄") and not findings) or (not negatives and not positives):
        return None

    symptom_bits: List[str] = []
    if float(m.get("eac_overrun_pct" if m.get("eac_reliable") else "cost_overrun_pct") or 0) > 0:
        raw_top = m.get("top_overrun_category")
        cat = raw_top.get("category") if isinstance(raw_top, dict) else str(raw_top or "")
        if not cat or cat in ("数据不足", "无超支分项"):
            cat = "成本"
        symptom_bits.append(f"{cat}超支")
    if float((m.get("schedule") or {}).get("delay_ratio_pct") or 0) > 0:
        symptom_bits.append("进度滞后")
    if float((m.get("receivable") or {}).get("total_overdue_amount") or 0) > 0:
        symptom_bits.append("回款逾期")
    fact_a = f"本项目（{p.get('business_type', '')} · {p.get('scale_level', '')}）当前呈现「{' + '.join(symptom_bits) or lvl + '灯预警'}」"

    compare_bits: List[str] = []
    related_projects: List[Dict[str, Any]] = []
    for item in negatives[:1]:
        notes = str(item.get("retrospective_notes") or "").strip()
        margin = float(item.get("estimated_margin_rate", 0) or 0.0)
        detail_text = notes if notes else f"最终{item.get('overall_alert_level')}灯，毛利率 {margin:.1f}%"
        compare_bits.append(
            f"反面教训[{item.get('project_code') or '历史'}·{item.get('name')}]（相似度 {item.get('similarity_score')}分）：{detail_text}"
        )
        related_projects.append({
            "id": item.get("project_id"),
            "project_code": item.get("project_code") or "未编号",
            "name": item.get("name", ""),
            "outcome_type": "反面教训",
            "overall_alert_level": item.get("overall_alert_level", "红"),
            "similarity_score": item.get("similarity_score", 0),
            "estimated_margin_rate": round(margin, 1),
            "target_margin_rate": item.get("target_margin_rate"),
            "retrospective_notes": notes,
        })
    for item in positives[:1]:
        notes = str(item.get("retrospective_notes") or "").strip()
        margin = float(item.get("estimated_margin_rate", 0) or 0.0)
        compare_bits.append(
            f"正面标杆[{item.get('project_code') or '历史'}·{item.get('name')}]（相似度 {item.get('similarity_score')}分）："
            f"保持{item.get('overall_alert_level')}灯，毛利率 {margin:.1f}%"
        )
        related_projects.append({
            "id": item.get("project_id"),
            "project_code": item.get("project_code") or "未编号",
            "name": item.get("name", ""),
            "outcome_type": "正面标杆",
            "overall_alert_level": item.get("overall_alert_level", "蓝"),
            "similarity_score": item.get("similarity_score", 0),
            "estimated_margin_rate": round(margin, 1),
            "target_margin_rate": item.get("target_margin_rate"),
            "retrospective_notes": notes,
        })

    fact_b = "；".join(compare_bits)
    return {
        "id": "chain:historical_analogue",
        "category": "历史同类镜鉴",
        "relation_type": "历史同类镜鉴",
        "certainty": "历史参考",
        "certainty_level": "需要进一步核实的假设",
        "severity": "黄" if negatives else "蓝",
        "pattern": f"匹配到 {len(negatives)} 个同类风险样本与 {len(positives)} 个标杆项目",
        "fact_a": fact_a,
        "fact_b": fact_b,
        "confirmed_facts": f"{fact_a}。同类历史对照：{fact_b}",
        "hypothesis_to_verify": "历史相似度基于业务类型、规模与成本/回款症状加权匹配，用于提前对照演进路径，不直接替代本项目实证核查。",
        "verify_direction": "对照同类反面项目的失控节点复核本项目未完结里程碑与外协/变更控制，借鉴标杆项目的压降动作。",
        "impact_amount": 0.0,
        "impact_label": f"对照 {len(related_projects)} 个同类项目",
        "policy_clause": "第51–53条 · 复盘闭环",
        "owner": p.get("project_manager") or "项目经理",
        "related_projects": related_projects,
    }
