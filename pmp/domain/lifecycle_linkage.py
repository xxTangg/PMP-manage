"""12 步项目生命周期 × 经营归因 × 制度传导链打通引擎。

将分散在规则引擎、归因引擎与流程引擎中的异常和信号，按《销售项目管理办法》严格归位至 12 步生命周期，
建立「起因阶段 -> 本阶段证据与责任人 -> 下游受影响阶段」的活传导链，并输出 4 栏单项目生命周期归因树。
"""

from __future__ import annotations

from datetime import date
from typing import Any, Dict, List, Optional, Tuple

from pmp.domain.config import ALERT_SEVERITY
from pmp.domain.forecast.common import _estimate_remaining_months
from pmp.domain.models import BaselinePlan, CostAndCashLedger, Project
from pmp.domain.rules import _parse_date, monthly_ledger_series


def evaluate_etc_understatement_finding(
    project: Project,
    baseline: Optional[BaselinePlan],
    ledgers: List[CostAndCashLedger],
    snapshots: List[Dict[str, Any]],
    cost_eval: Dict[str, Any],
    as_of: date,
) -> Optional[Dict[str, Any]]:
    """缺陷 I（防刷信用卡）：当趋势完工成本(Trend-EAC)显著高于申报 EAC 超目标成本 10% 时，直接产出可升灯的预测风险异常。"""
    if project.status in ("商机筹备", "已关闭", "已终止"):
        return None
    target_cost = float(cost_eval.get("target_cost") or 0.0)
    actual_cost = float(cost_eval.get("actual_cost") or 0.0)
    eac_cost = float(cost_eval.get("projected_total_cost") or 0.0)
    contract_amount = float(cost_eval.get("contract_amount") or 0.0)
    if not cost_eval.get("eac_reliable") or target_cost <= 0:
        return None

    ordered_snaps = sorted(
        snapshots or [],
        key=lambda s: (str(s.get("snapshot_date") or ""), int(s.get("id") or 0)),
    )
    monthly_burn_rate: Optional[float] = None
    burn_source = ""
    if len(ordered_snaps) >= 2:
        d0 = _parse_date(ordered_snaps[0].get("snapshot_date"))
        d1 = _parse_date(ordered_snaps[-1].get("snapshot_date"))
        if d0 and d1 and (d1 - d0).days >= 7:
            c0 = float((ordered_snaps[0].get("metrics") or {}).get("actual_cost") or 0.0)
            c1 = float((ordered_snaps[-1].get("metrics") or {}).get("actual_cost") or 0.0)
            if c1 - c0 > 0:
                monthly_burn_rate = round((c1 - c0) / ((d1 - d0).days / 30.0), 2)
                burn_source = f"近 {len(ordered_snaps)} 期快照"

    if monthly_burn_rate is None:
        ledger_dicts = [r.to_dict() if hasattr(r, "to_dict") else r for r in ledgers]
        series, _ = monthly_ledger_series(ledger_dicts, ordered_snaps, as_of)
        cost_months = [(ym, v["actual_cost"]) for ym, v in series.items() if v["actual_cost"] > 0]
        if len(cost_months) >= 2:
            recent = cost_months[-4:]
            monthly_burn_rate = round(sum(x[1] for x in recent) / len(recent), 2)
            burn_source = f"近 {len(recent)} 个月成本台账"
        elif len(cost_months) == 1 and cost_months[0][1] > 0:
            elapsed_days = int(getattr(baseline, "actual_elapsed_days", 0) or 0)
            months_elapsed = max(1.0, elapsed_days / 30.0) if elapsed_days > 0 else 1.0
            monthly_burn_rate = round(cost_months[0][1] / months_elapsed, 2)
            burn_source = "单月成本流水折算"

    if monthly_burn_rate is None or monthly_burn_rate <= 0:
        return None

    rem_months = _estimate_remaining_months(baseline.to_dict() if baseline else None, cost_eval, as_of)
    if rem_months <= 0:
        return None
    trend_eac = round(actual_cost + monthly_burn_rate * rem_months, 2)
    gap = round(trend_eac - eac_cost, 2)
    if gap <= target_cost * 0.10:
        return None

    projected_loss = contract_amount > 0 and trend_eac > contract_amount
    level = "红" if projected_loss or gap > target_cost * 0.25 else "橙"
    return {
        "finding_key": "cost:etc_understatement",
        "risk_type": "成本与利润真实性",
        "risk_nature": "预测风险",
        "alert_level": level,
        "supervision_level": "项目管理部专项督办" if level == "红" else "分支机构与项目管理部复核",
        "title": f"申报剩余成本(ETC)疑似低估 ¥{gap / 10000:,.2f}万（防刷信用卡）",
        "fact": (
            f"按{burn_source}测算月均燃尽 ¥{monthly_burn_rate / 10000:,.2f}万、剩余 {rem_months:.1f} 个月，"
            f"趋势完工成本(Trend-EAC)达 ¥{trend_eac / 10000:,.2f}万，高于当前申报 EAC（¥{eac_cost / 10000:,.2f}万）"
            f"约 ¥{gap / 10000:,.2f}万（超目标成本 {gap / target_cost * 100:.1f}%）。"
        ),
        "impact": "当前账面看似未超支或毛利尚可，但若按现状花钱速度推进，后期亏损将在验收/决算阶段集中爆发。",
        "impact_amount": gap,
        "impact_metric_value": round(gap / target_cost * 100.0, 1),
        "calculation_basis": "Trend-EAC = 实际成本 + 月均燃尽速率 × 剩余预计月数；与申报 EAC 差额超过目标成本 10% 即触发预警。",
        "policy_clause": "《销售项目管理办法》第37条、第44条",
        "verify_actions": [
            "要求项目经理按剩余任务量、在途外协与采购合同逐项重估真实 ETC，禁止通过压低剩余成本掩盖当期亏损。",
        ],
        "source_refs": [burn_source],
    }

# (stage_key, pillar_key, article4_owner_role, downstream_links[(target_stage_key, effect_desc, clause)])
_FINDING_RULES: Dict[str, Tuple[str, str, str, List[Tuple[str, str, str]]]] = {
    "inventory:uncontracted_cost": (
        "contract_basis", "business_scope", "销售负责人",
        [
            ("execution_and_monitoring", "无合同依据先投入，形成死存货敞口", "第7条"),
            ("settlement_revenue_collection", "无生效合同无法确收与合法催收", "第36、48条"),
        ],
    ),
    "process:work_before_contract": (
        "contract_basis", "business_scope", "销售负责人",
        [
            ("execution_and_monitoring", "先干后签形成垫资与范围扯皮风险", "第7条"),
            ("settlement_revenue_collection", "缺乏付款条款支撑，后续回款受阻", "第49条"),
        ],
    ),
    "cost:bid_to_target_drift": (
        "bidding_review", "business_scope", "销售负责人",
        [("baseline_freeze", "立项目标成本高于投标预算，先天压缩毛利空间", "第36条")],
    ),
    "process:work_before_initiation": (
        "formal_initiation", "business_scope", "项目经理",
        [("baseline_freeze", "未立项即投入，缺乏批准预算与工期基线约束", "第7–9条")],
    ),
    "baseline:unapproved_drift": (
        "baseline_freeze", "profit_truth", "项目经理",
        [("execution_and_monitoring", "未经审批调整计划，导致考核与预警基准失真", "第11–14条")],
    ),
    "profit:multi_contract_scope_gap": (
        "baseline_freeze", "business_scope", "项目经理",
        [("final_settlement", "单合同与项目群合并毛利口径偏差大，易引发复盘争议", "第36、50条")],
    ),
    "delivery:scope_creep_uncontracted": (
        "execution_and_monitoring", "business_scope", "销售负责人",
        [
            ("contract_basis", "未签补充协议承接增项，形成无约白干投入", "第11–14条"),
            ("final_settlement", "增项成本无法向客户结算，直接拉低完工毛利", "第50条"),
        ],
    ),
    "change:missing_supplement_contract": (
        "execution_and_monitoring", "business_scope", "销售负责人",
        [
            ("contract_basis", "已批重要/重大变更超 30 天未签补充协议", "第12条"),
            ("settlement_revenue_collection", "缺少签章补协将阻塞增项结算与回款", "第36、49条"),
        ],
    ),
    "delivery:quality_rework_signal": (
        "execution_and_monitoring", "delivery_quality", "技术负责人",
        [
            ("final_acceptance", "质量缺陷反复修补拖累客户验收与口碑", "第18–22、46条"),
            ("final_settlement", "无效返工工时无法追偿，持续吞噬项目利润", "第37、50条"),
        ],
    ),
    "delivery:resource_churn_or_surge": (
        "execution_and_monitoring", "delivery_quality", "分支机构",
        [
            ("final_acceptance", "人员高频折损与盲目加人拉低交付效率", "第28–30、57条"),
            ("final_settlement", "新人熟悉成本与沟通返工抬高人工实际支出", "第37条"),
        ],
    ),
    "schedule:delay": (
        "execution_and_monitoring", "delivery_quality", "项目经理",
        [
            ("final_acceptance", "关键里程碑延期顺延客户正式验收", "第17、46条"),
            ("settlement_revenue_collection", "前置交付延期直接阻塞合同回款节点", "第49条"),
        ],
    ),
    "schedule:unverified_progress": (
        "execution_and_monitoring", "delivery_quality", "项目经理",
        [("final_acceptance", "口头高进度缺客观交付物佐证，临近验收易集中爆雷", "第15–17、46条")],
    ),
    "quality:satisfaction": (
        "final_acceptance", "delivery_quality", "项目经理",
        [("settlement_revenue_collection", "客户满意度偏低影响终验签收与尾款回款", "第44、49条")],
    ),
    "cost:actual_overrun": (
        "execution_and_monitoring", "profit_truth", "项目经理",
        [("final_settlement", "实际成本突破目标基线，直接侵蚀完工利润", "第37、44条")],
    ),
    "cost:eac_forecast": (
        "execution_and_monitoring", "profit_truth", "项目经理",
        [("final_settlement", "预计完工总成本超支，完工毛利面临跌破控制线风险", "第37、44条")],
    ),
    "cost:eac": (
        "execution_and_monitoring", "profit_truth", "项目经理",
        [("final_settlement", "预计完工总成本超支，完工毛利面临跌破控制线风险", "第37、44条")],
    ),
    "cost:etc_understatement": (
        "execution_and_monitoring", "profit_truth", "项目经理",
        [("final_settlement", "申报剩余成本(ETC)严重低于当前燃尽趋势，存在“刷信用卡”式亏损后移风险", "第37、44条")],
    ),
    "cost:margin_risk": (
        "execution_and_monitoring", "profit_truth", "项目经理",
        [("final_settlement", "项目预计毛利率低于控制线或转亏", "第5、44条")],
    ),
    "cost:period_plan_overrun": (
        "execution_and_monitoring", "profit_truth", "项目经理",
        [("final_settlement", "当期支出超出分期成本计划，需防后期失控", "第37条")],
    ),
    "cost:cross_period_distortion": (
        "execution_and_monitoring", "profit_truth", "财资部",
        [("final_settlement", "跨期补录导致当期利润与成本燃尽斜率失真", "第31–32、36条")],
    ),
    "cost:suspected_unsettled_liability": (
        "execution_and_monitoring", "profit_truth", "财资部",
        [("final_settlement", "在途外协/采购未暂估入账，账面虚盈掩盖隐性负债", "第36–37条")],
    ),
    "subcontract:ahead_of_collection": (
        "execution_and_monitoring", "cash_collection", "项目经理",
        [("settlement_revenue_collection", "分包付款超前客户回款，放大公司垫资风险", "第27条")],
    ),
    "loan:subcontract_90d": (
        "execution_and_monitoring", "cash_collection", "财资部",
        [("settlement_revenue_collection", "分包借款超 90 天红线，占用公司流动资金", "第27条")],
    ),
    "loan:unoffset_after_receipt": (
        "settlement_revenue_collection", "cash_collection", "财资部",
        [("final_settlement", "客户回款后未优先冲抵分包借款", "第27条")],
    ),
    "process:pre_acceptance": (
        "pre_acceptance", "delivery_quality", "技术负责人",
        [("final_acceptance", "跳过内部预验收直接外验，易引发交付质量事故", "第46条")],
    ),
    "inventory:aged_unconfirmed_cost": (
        "settlement_revenue_collection", "profit_truth", "项目经理",
        [("final_settlement", "大量已发生成本长期未确权，年底面临存货减值风险", "第36、46–48条")],
    ),
    "commercial:false_green_cash_ratio": (
        "settlement_revenue_collection", "cash_collection", "财资部",
        [("final_settlement", "确收滞后拉高表面收现率，掩盖真实回款与投入压力", "第36、48条")],
    ),
    "commercial:accepted_unrecognized_revenue": (
        "settlement_revenue_collection", "cash_collection", "财资部",
        [("final_settlement", "已终验超 30 天未足额确收，拖慢开票回款与业绩核算", "第46、48条")],
    ),
    "commercial:funnel_gap": (
        "settlement_revenue_collection", "cash_collection", "项目经理",
        [("archive_closeout", "结算、确收、开票与回款衔接断层，影响资金回笼", "第36、49条")],
    ),
    "settlement:high_deduction": (
        "settlement_revenue_collection", "business_scope", "销售负责人",
        [("final_settlement", "过程结算审减偏高，直接压缩可确认收入与利润", "第36条")],
    ),
    "invoice:tracking_blackbox": (
        "settlement_revenue_collection", "cash_collection", "销售负责人",
        [("archive_closeout", "已开票去向不明，错过客户付款审批窗口", "第49条")],
    ),
    "invoice:customer_stalled": (
        "settlement_revenue_collection", "cash_collection", "销售负责人",
        [("archive_closeout", "发票卡在客户内部超 30 天，直接拖延回款与关闭", "第49条")],
    ),
    "receivable:reconciliation_gap": (
        "settlement_revenue_collection", "cash_collection", "财资部",
        [("archive_closeout", "业务已到账但财务未核销，导致账面虚挂逾期", "第4、49条")],
    ),
    "receivable:overdue": (
        "settlement_revenue_collection", "cash_collection", "销售负责人",
        [("archive_closeout", "回款逾期触发分级督办并阻塞项目正常关闭", "第49、51条")],
    ),
    "process:post_settlement_spend": (
        "final_settlement", "profit_truth", "项目经理",
        [("archive_closeout", "决算封口后仍发生支出或变更，破坏决算严肃性", "第50条")],
    ),
    "cost:abnormal_close": (
        "final_settlement", "profit_truth", "分支机构",
        [("archive_closeout", "异常关闭项目存在未回收投入，需总办会追偿决策", "第10、44条")],
    ),
    "process:closeout": (
        "archive_closeout", "cash_collection", "项目经理",
        [],
    ),
}

_PILLAR_META = [
    ("business_scope", "源头与商务账", "第 1–3、12 步 · 合同 / 范围 / 补协", "contract_basis"),
    ("delivery_quality", "交付与人力账", "第 7–9 步 · 返工 / 折损 / 进度打假", "execution_and_monitoring"),
    ("profit_truth", "利润真实性（防刷信用卡）", "第 6–7、11 步 · 隐性负债 / 跨期 / 存货", "execution_and_monitoring"),
    ("cash_collection", "回款与资金卡点", "第 7、10 步 · 5 级卡点 / 核销 / 超付", "settlement_revenue_collection"),
]


def _resolve_owner_name(project: Project, role: str) -> str:
    if role == "销售负责人":
        return f"销售（{project.sales_owner or '待指定'}）"
    if role == "技术负责人":
        return f"交付/技术（{project.tech_owner or project.project_manager or '待指定'}）"
    if role == "项目经理":
        return f"项目经理（{project.project_manager or '待指定'}）"
    if role == "分支机构":
        return f"分支机构（{project.branch or '所属部门'}）"
    return role


def _classify_finding(fkey: str) -> Tuple[str, str, str, List[Tuple[str, str, str]]]:
    if fkey in _FINDING_RULES:
        return _FINDING_RULES[fkey]
    if fkey.startswith("labor:"):
        return ("execution_and_monitoring", "profit_truth", "项目经理", [("final_settlement", "人工分摊或工时偏差导致成本失真", "第28–32条")])
    if fkey.startswith("evidence:") or fkey.startswith("sla:"):
        return ("execution_and_monitoring", "delivery_quality", "项目经理", [("final_settlement", "过程凭据或报送时限缺失影响合规闭环", "第38–40条")])
    return ("execution_and_monitoring", "profit_truth", "项目经理", [])


def attach_lifecycle_linkage(
    project: Project,
    process_eval: Dict[str, Any],
    findings: List[Dict[str, Any]],
    attribution: Dict[str, Any],
    cost_eval: Dict[str, Any],
) -> None:
    """将全量经营归因按制度锚定至 12 步生命周期阶段、生成上下游传导并补全因果图。"""
    stages = process_eval.get("stages") or []
    stage_by_key = {s["key"]: s for s in stages}

    stage_signals_map: Dict[str, List[Dict[str, Any]]] = {s["key"]: [] for s in stages}
    stage_downstream_map: Dict[str, List[Dict[str, Any]]] = {s["key"]: [] for s in stages}
    pillar_items: Dict[str, List[Dict[str, Any]]] = {key: [] for key, *_ in _PILLAR_META}

    for f in findings:
        fkey = str(f.get("finding_key") or "")
        stage_key, pillar, owner_role, downstream = _classify_finding(fkey)
        # 缺陷 F：低毛利商务/审批类问题归「源头与商务账 / 销售负责人」，不扣给执行 PM
        if fkey == "cost:margin_risk":
            text_blob = f"{f.get('title') or ''} {f.get('fact') or ''} {f.get('policy_clause') or ''}"
            bid_low = bool(
                project.bid_budget > 0 and project.contract_amount > 0
                and (1.0 - project.bid_budget / project.contract_amount) * 100.0 < project.target_margin_rate
            )
            if bid_low or any(kw in text_blob for kw in ("低毛利", "专项审批", "投标", "第5条")):
                stage_key, pillar, owner_role = "bidding_review", "business_scope", "销售负责人"
                downstream = [("final_settlement", "先天低毛利未履行专项审批，完工盈利空间受压", "第5、50条")]
        # 若本身是流程/证据/时限异常，优先对齐其真实所属 stage_key
        if fkey.startswith(("evidence:", "sla:", "process:")):
            check_key = fkey.split(":", 1)[1]
            for st in stages:
                if any(c.get("key") == check_key for c in (st.get("checks") or [])):
                    stage_key = st["key"]
                    break
        st_obj = stage_by_key.get(stage_key)
        st_order = st_obj["order"] if st_obj else 7
        st_name = st_obj["name"] if st_obj else "执行监控"
        owner_name = _resolve_owner_name(project, owner_role)

        # 回填每条 finding 的生命周期坐标与第 4 条责任人
        f["stage_key"] = stage_key
        f["stage_order"] = st_order
        f["stage_name"] = st_name
        f["owner_role"] = owner_role
        f["owner_name"] = owner_name
        f["pillar"] = pillar

        sig = {
            "finding_key": fkey,
            "title": f.get("title") or fkey,
            "fact": f.get("fact") or "",
            "alert_level": f.get("alert_level") or "黄",
            "risk_nature": f.get("risk_nature") or "",
            "impact_amount": float(f.get("impact_amount") or 0.0),
            "policy_clause": f.get("policy_clause") or "",
            "owner_role": owner_role,
            "owner_name": owner_name,
            "pillar": pillar,
            "stage_key": stage_key,
            "stage_order": st_order,
            "stage_name": st_name,
            "verify_action": (f.get("verify_actions") or [""])[0],
        }
        # 仅把经营归因/倒挂/时限信号挂入 stage_signals（避免重复把纯缺附件提示塞爆阶段卡）
        if not fkey.startswith("evidence:"):
            stage_signals_map.setdefault(stage_key, []).append(sig)
            pillar_items.setdefault(pillar, []).append(sig)

        for target_key, effect, clause in downstream:
            t_stage = stage_by_key.get(target_key)
            if not t_stage or target_key == stage_key:
                continue
            dup = any(
                d["target_stage_key"] == target_key and d["effect"] == effect
                for d in stage_downstream_map[stage_key]
            )
            if not dup:
                stage_downstream_map[stage_key].append({
                    "target_stage_key": target_key,
                    "target_stage_order": t_stage["order"],
                    "target_stage_name": t_stage["name"],
                    "effect": effect,
                    "policy_clause": clause,
                    "source_title": sig["title"],
                    "alert_level": sig["alert_level"],
                })

    stage_upstream_map: Dict[str, List[Dict[str, Any]]] = {s["key"]: [] for s in stages}
    for src_key, dlist in stage_downstream_map.items():
        src_st = stage_by_key.get(src_key)
        if not src_st:
            continue
        for d in dlist:
            tkey = d["target_stage_key"]
            if tkey in stage_upstream_map:
                stage_upstream_map[tkey].append({
                    "source_stage_key": src_key,
                    "source_stage_order": src_st["order"],
                    "source_stage_name": src_st["name"],
                    "effect": d["effect"],
                    "policy_clause": d["policy_clause"],
                    "source_title": d["source_title"],
                    "alert_level": d["alert_level"],
                })

    for st in stages:
        skey = st["key"]
        sigs = sorted(
            stage_signals_map.get(skey, []),
            key=lambda x: (-ALERT_SEVERITY.get(x["alert_level"], 0), -x["impact_amount"]),
        )
        st["stage_signals"] = sigs
        st["signal_count"] = len(sigs)
        st["downstream_impacts"] = stage_downstream_map.get(skey, [])
        st["upstream_impacts"] = stage_upstream_map.get(skey, [])

    # 生成 4 栏单项目生命周期归因树（供前端「归因红绿灯」直接渲染）
    pillars_out: List[Dict[str, Any]] = []
    for pkey, title, subtitle, default_stage in _PILLAR_META:
        # 缺陷 G & H：实质业务异常优先于 sla:* 报送提醒；同级下硬制度违规优先于预测性 ETC 低估
        items = sorted(
            pillar_items.get(pkey, []),
            key=lambda x: (
                1 if x["finding_key"].startswith("sla:") else 0,
                -ALERT_SEVERITY.get(x["alert_level"], 0),
                1 if x["finding_key"] == "cost:etc_understatement" else 0,
                -x["impact_amount"],
            ),
        )
        top_lvl = items[0]["alert_level"] if items else "蓝"
        tone = "tone-red" if top_lvl == "红" else "tone-orange" if top_lvl in ("橙", "黄") else "tone-green"
        total_amt = round(sum(x["impact_amount"] for x in items), 2)
        primary_stage_key = items[0]["stage_key"] if items else default_stage
        primary_st = stage_by_key.get(primary_stage_key)
        pillars_out.append({
            "key": pkey,
            "title": title,
            "subtitle": subtitle,
            "tone": tone,
            "alert_level": top_lvl,
            "count": len(items),
            "total_impact_amount": total_amt,
            "primary_stage_key": primary_stage_key,
            "primary_stage_order": primary_st["order"] if primary_st else 7,
            "primary_stage_name": primary_st["name"] if primary_st else "执行监控",
            "top_owner": items[0]["owner_name"] if items else "暂无异常",
            "headline": items[0]["title"] if items else "当前该环节未检出明显归因异常",
            "items": items,
        })
    attribution["lifecycle_pillars"] = pillars_out

    # 补全单项目因果线路图节点（接入独立拆分的返工/范围蔓延、分包超付、财务待核销）
    _enrich_impact_graph(project, process_eval, attribution, cost_eval)


def _enrich_impact_graph(
    project: Project,
    process_eval: Dict[str, Any],
    attribution: Dict[str, Any],
    cost_eval: Dict[str, Any],
) -> None:
    graph = process_eval.get("graph") or {}
    nodes = graph.get("nodes")
    edges = graph.get("edges")
    if not isinstance(nodes, list) or not isinstance(edges, list):
        return
    node_ids = {n["id"] for n in nodes}
    edge_keys = {(e["source"], e["target"]) for e in edges}

    manager = project.project_manager or "项目经理"
    sales = project.sales_owner or "销售负责人"
    tech = project.tech_owner or manager

    def add_node(nid: str, col: float, kind: str, label: str, status: str, tone: str, **kwargs: Any) -> None:
        if nid in node_ids:
            return
        nodes.append({
            "id": nid, "column": col, "entity_type": kind, "label": label, "status": status, "tone": tone,
            "amount": kwargs.get("amount"), "policy_clause": kwargs.get("clause", ""),
            "owner": kwargs.get("owner", manager), "verify_action": kwargs.get("action", ""),
            "fact": kwargs.get("fact", ""), "meta": kwargs.get("meta", {}),
        })
        node_ids.add(nid)

    def add_edge(src: str, dst: str, rel: str, label: str, clause: str, *, kind: str = "observed_association", active: bool = True) -> None:
        if src not in node_ids or dst not in node_ids or (src, dst) in edge_keys:
            return
        edges.append({
            "source": src, "target": dst, "rel_type": rel, "label": label,
            "link_kind": kind, "ref_clause": clause, "active": active, "note": "",
        })
        edge_keys.add((src, dst))

    da = attribution.get("delivery_and_bypass") or {}
    pa = attribution.get("profit_and_cost") or {}
    ra = attribution.get("receivable_and_invoice") or {}

    # 若新拆分的返工/范围蔓延命中，替换笼统节点为精准节点
    if da.get("quality_rework_signal") or da.get("scope_creep_uncontracted"):
        nodes[:] = [n for n in nodes if n["id"] != "delivery:rework_creep"]
        edges[:] = [e for e in edges if e["source"] != "delivery:rework_creep" and e["target"] != "delivery:rework_creep"]
        node_ids.discard("delivery:rework_creep")
        if "impact:margin" not in node_ids:
            add_node("impact:margin", 4, "impact", "交付成本与毛利侵蚀", "需专项复核", "amber",
                     amount=cost_eval.get("actual_cost") or None, clause="第37、44条")
        if da.get("quality_rework_signal"):
            add_node("delivery:quality_rework", 1.5, "delivery_signal", "交付质量返工（现场修补）", "交付根因", "red",
                     clause="第18–22条", owner=tech, fact="验收后持续发生修补工时或线索提及质量返工。",
                     action="技术负责人复核缺陷与返工工时，先锁质量止血。")
            add_edge("delivery:quality_rework", "impact:margin", "quality_rework_erosion", "返工侵蚀毛利", "第22、37条")
        if da.get("scope_creep_uncontracted"):
            add_node("delivery:scope_creep", 1.5, "delivery_signal", "客户范围蔓延未签补协", "商务根因", "red",
                     clause="第11–14条", owner=sales, fact="无变更审批而成本连月激增或线索提及客户新增定制。",
                     action="销售与项目经理立即补办附件 10 变更及补充协议。")
            add_edge("delivery:scope_creep", "impact:margin", "scope_creep_erosion", "无约白干拉低毛利", "第12、37条")

    # 业务已到账待财务核销挂账
    unrec = float(ra.get("business_reported_unreconciled") or 0.0)
    if unrec > 0:
        add_node("finance:reconciliation_gap", 3.5, "invoice_stall", "业务已到账待财务核销", "核销挂账", "amber",
                 amount=unrec, clause="第4、49条", owner="财资部",
                 fact=f"业务端已报到账 ¥{unrec / 10000:,.2f}万，财务 ERP 尚未完成核销。",
                 action="核对银行水单与认款单，尽快完成财务核销消除账面虚挂逾期。")
        add_node("impact:reconciliation", 4, "impact", "账面虚挂逾期风险", "财务核销堵点", "amber",
                 amount=unrec, clause="第4、49条", owner="财资部")
        add_edge("finance:reconciliation_gap", "impact:reconciliation", "reconciliation_delay", "导致账面未回款", "第49条", kind="hard_dependency", active=True)

    # 无合同死存货
    dead_inv = float(pa.get("uncontracted_inventory_amount") or 0.0)
    if dead_inv > 0:
        add_node("risk:dead_inventory", 1, "risk", "无合同先投入（死存货）", "红线违规", "red",
                 amount=dead_inv, clause="第7条", owner=sales,
                 fact=f"无生效合同依据已投入 ¥{dead_inv / 10000:,.2f}万。",
                 action="暂停无约新增支出，限期补签正式合同或评估复用止损。")
        add_node("impact:dead_inventory", 4, "impact", "死存货减值敞口", "总办会督办", "red",
                 amount=dead_inv, clause="第7条", owner=f"{sales} / {manager}")
        add_edge("risk:dead_inventory", "impact:dead_inventory", "dead_inventory_exposure", "沉淀死存货减值风险", "第7条", kind="hard_dependency", active=True)
