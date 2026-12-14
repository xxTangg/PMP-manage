"""五问结构化经营异常构建引擎。"""

from __future__ import annotations

from datetime import date
from typing import Any, Dict, List, Optional

from pmp.domain.config import ALERT_SEVERITY, DATA_STALE_DAYS, RULE_ENGINE_VERSION
from pmp.domain.models import BaselinePlan, CostAndCashLedger, Project
from pmp.domain.rules import _parse_date

from pmp.domain.diagnosis.common import _collect_ledger_sources, _fmt_wan


def build_structured_findings(
    project: Project,
    baseline: Optional[BaselinePlan],
    original_baseline: Optional[BaselinePlan],
    ledgers: List[CostAndCashLedger],
    cost_eval: Dict[str, Any],
    schedule_eval: Dict[str, Any],
    receivable_eval: Dict[str, Any],
    quality_eval: Dict[str, Any],
    source_summary: Optional[Dict[str, Any]] = None,
    process_eval: Optional[Dict[str, Any]] = None,
) -> List[Dict[str, Any]]:
    """为成本、进度、回款、借款、质量输出统一的五问结构化异常（事实/影响/计算依据/制度依据/核查方向）。"""
    findings: List[Dict[str, Any]] = []
    src_info = source_summary or {}
    default_src = src_info.get("source_label") or (f"数据截止日 {cost_eval['as_of_date']}（系统台账）")
    bl_src = (baseline.source_meta.get("source_ref") if baseline and baseline.source_meta else "") or default_src

    # 1a. 实际已发生成本超支（已发生事实）
    act_lvl = cost_eval.get("actual_cost_alert_level", "未评估")
    if act_lvl in ("黄", "橙", "红"):
        cost_refs = _collect_ledger_sources(ledgers, ("实际成本",)) or [default_src]
        orig_note = ""
        if cost_eval.get("baseline_adjusted"):
            orig_note = (
                f"；注意：当前目标成本较原始基线(v1:{_fmt_wan(cost_eval['original_target_cost'])})"
                f"已调整 {_fmt_wan(cost_eval['baseline_cost_adjustment'])}，相对原始基线偏差为 {cost_eval['vs_original_cost_overrun_pct']:+.1f}%"
            )
        findings.append({
            "finding_key": "cost:actual_overrun",
            "risk_type": "成本风险",
            "risk_nature": "已发生事实",
            "alert_level": act_lvl,
            "supervision_level": "总经理办公会/项目管理部督办" if act_lvl == "红" else ("项目管理部关注" if act_lvl == "橙" else "项目经理核查"),
            "title": cost_eval["actual_cost_alert_label"],
            "fact": f"截至 {cost_eval['as_of_date']}，项目累计已发生成本 {_fmt_wan(cost_eval['actual_cost'])}，目标成本基线 {_fmt_wan(cost_eval['target_cost'])}，主要超支分项为「{cost_eval['top_overrun_category']}」。",
            "impact": f"已发生预算偏差 {_fmt_wan(cost_eval['cost_variance'])}（{cost_eval['cost_overrun_pct']:+.1f}%）{orig_note}。",
            "impact_amount": round(max(0.0, float(cost_eval["cost_variance"])), 2),
            "impact_metric_value": float(cost_eval["cost_overrun_pct"]),
            "calculation_basis": (
                f"实际成本偏差率 = (累计实际成本 {_fmt_wan(cost_eval['actual_cost'])} - 目标成本 {_fmt_wan(cost_eval['target_cost'])}) "
                f"/ 目标成本 {_fmt_wan(cost_eval['target_cost'])} = {cost_eval['cost_overrun_pct']:+.2f}%（阈值：单项超预算黄 / >5%橙 / >10%红）。"
            ),
            "policy_clause": "《销售项目管理办法》第37条、第44条、附件5/13",
            "verify_actions": [
                f"核实「{cost_eval['top_overrun_category']}」超支是否源于客户需求变更但未签署补充协议。",
                "核对已归集成本是否包含跨项目分摊误差或重复入账。",
                "确认剩余工作量是否仍有未入账的在途采购/外协合同成本。",
            ],
            "source_refs": list(dict.fromkeys([bl_src, *cost_refs])),
        })

    # 1b. EAC 完工预测超支（预测口径，独立于已发生成本）
    eac_lvl = cost_eval.get("eac_forecast_alert_level", "未评估")
    if eac_lvl in ("黄", "橙", "红") and cost_eval.get("eac_reliable"):
        cost_refs = _collect_ledger_sources(ledgers, ("实际成本",)) or [default_src]
        findings.append({
            "finding_key": "cost:eac_forecast",
            "risk_type": "成本风险",
            "risk_nature": "完工预测风险",
            "alert_level": eac_lvl,
            "supervision_level": "专项成本止血督办" if eac_lvl == "红" else "分管领导预警",
            "title": cost_eval["eac_forecast_alert_label"],
            "fact": f"当前累计实际成本 {_fmt_wan(cost_eval['actual_cost'])}，叠加预计剩余完工成本(ETC) {_fmt_wan(cost_eval['etc_cost'])}，预计完工总成本(EAC)将达 {_fmt_wan(cost_eval['eac_cost'])}。",
            "impact": f"预计完工将超目标基线 {_fmt_wan(cost_eval['eac_variance'])}（{cost_eval['eac_overrun_pct']:+.1f}%）。",
            "impact_amount": round(max(0.0, float(cost_eval["eac_variance"])), 2),
            "impact_metric_value": float(cost_eval["eac_overrun_pct"]),
            "calculation_basis": (
                f"EAC = 累计实际成本 {_fmt_wan(cost_eval['actual_cost'])} + ETC {_fmt_wan(cost_eval['etc_cost'])} = {_fmt_wan(cost_eval['eac_cost'])}；"
                f"预计超支率 = ({_fmt_wan(cost_eval['eac_cost'])} - {_fmt_wan(cost_eval['target_cost'])}) / {_fmt_wan(cost_eval['target_cost'])} = {cost_eval['eac_overrun_pct']:+.2f}%。"
            ),
            "policy_clause": "《销售项目管理办法》第37条、第44条",
            "verify_actions": [
                "核实 ETC 估算是否已覆盖全部剩余人工、外协与验收整改成本。",
                "评估是否可通过压缩驻场投入或锁定交付范围压降剩余 ETC。",
            ],
            "source_refs": list(dict.fromkeys([bl_src, *cost_refs])),
        })

    # 1c. 毛利底线/控制线风险（独立口径）
    m_lvl = cost_eval.get("margin_alert_level", "未评估")
    if m_lvl in ("黄", "橙", "红"):
        basis_cost = cost_eval["eac_cost"] if cost_eval.get("eac_reliable") else cost_eval["actual_cost"]
        basis_name = "预计完工成本(EAC)" if cost_eval.get("eac_reliable") else "累计已发生成本(未含ETC)"
        findings.append({
            "finding_key": "cost:margin_risk",
            "risk_type": "成本风险",
            "risk_nature": "完工预测风险" if cost_eval.get("eac_reliable") else "已发生事实",
            "alert_level": m_lvl,
            "supervision_level": "公司级亏损预警" if cost_eval["estimated_gross_profit"] < 0 else "经营管理部关注",
            "title": f"毛利风险：{cost_eval['margin_status']}",
            "fact": f"合同额 {_fmt_wan(cost_eval['contract_amount'])}，按{basis_name} {_fmt_wan(basis_cost)} 测算，预计毛利 {_fmt_wan(cost_eval['estimated_gross_profit'])}，毛利率 {cost_eval['estimated_margin_rate']:.2f}%。",
            "impact": f"低于行业毛利控制线 {cost_eval['target_margin_rate']:.1f}%（目标毛利 {_fmt_wan(cost_eval['target_gross_profit'])}），毛利缺口 {_fmt_wan(cost_eval['target_gross_profit'] - cost_eval['estimated_gross_profit'])}。",
            "impact_amount": round(max(0.0, float(cost_eval["target_gross_profit"] - cost_eval["estimated_gross_profit"])), 2),
            "impact_metric_value": float(cost_eval["estimated_margin_rate"]),
            "calculation_basis": (
                f"预计毛利率 = (合同额 {_fmt_wan(cost_eval['contract_amount'])} - {basis_name} {_fmt_wan(basis_cost)}) "
                f"/ 合同额 {_fmt_wan(cost_eval['contract_amount'])} = {cost_eval['estimated_margin_rate']:.2f}%（三级橙灯阈值：3%，行业控制线：{cost_eval['target_margin_rate']:.1f}%）。"
                f"{cost_eval.get('margin_calculation_basis', '按含税合同额与全成本测算')}。"
            ),
            "policy_clause": "《销售项目管理办法》第5条、第44条",
            "verify_actions": [
                "确认是否存在未计入合同额的补充协议或增项报价。",
                "核查低毛利是否已履行立项/变更专项审批手续。",
            ],
            "source_refs": [bl_src],
        })

    # 2. 进度风险（优先关键里程碑延期，再结合总工期消耗）
    sch_lvl = schedule_eval.get("alert_level", "未评估")
    if sch_lvl in ("黄", "橙", "红") or any(
        m.get("is_final_acceptance") and m.get("delay_calendar_months", 0) >= 1
        for m in schedule_eval.get("milestones", [])
    ):
        delayed_ms = [m for m in schedule_eval.get("milestones", []) if m.get("is_delayed")]
        ms_desc = "、".join(f"「{m['name']}」(延期{m['delay_days']}天)" for m in delayed_ms[:3])
        dur_adj_note = ""
        if schedule_eval.get("baseline_duration_adjustment_days", 0) != 0:
            dur_adj_note = (
                f"；注意：计划工期较原始基线({schedule_eval['original_planned_duration_days']}天)"
                f"已调整 {schedule_eval['baseline_duration_adjustment_days']:+d} 天"
            )
        findings.append({
            "finding_key": "schedule:delay",
            "risk_type": "进度风险",
            "risk_nature": "已发生事实",
            "alert_level": sch_lvl,
            "supervision_level": schedule_eval["supervision_owner"],
            "title": f"进度滞后：{schedule_eval['label']}",
            "fact": (
                f"截至 {cost_eval['as_of_date']}，项目已耗工期 {schedule_eval['actual_elapsed_days']} 天 / 计划 {schedule_eval['planned_duration_days']} 天"
                + (f"；存在 {len(delayed_ms)} 个延期里程碑：{ms_desc}。" if delayed_ms else "。")
            ),
            "impact": (
                f"关键里程碑最长延期 {schedule_eval['max_milestone_delay_days']} 天，"
                f"总工期偏差 {schedule_eval['delay_days']:+d} 天（{schedule_eval['delay_ratio_pct']:+.1f}%）{dur_adj_note}。"
            ),
            "impact_amount": 0.0,
            "impact_metric_value": float(max(schedule_eval["max_milestone_delay_days"], max(0, schedule_eval["delay_days"]))),
            "calculation_basis": (
                ("；".join(dict.fromkeys(m.get("calculation_basis", "") for m in delayed_ms)) + "。 " if delayed_ms else "")
                + "终验满 1/2/3/6 个自然月对应蓝/黄/橙/红。"
                + (
                f"总工期滞后率 = ({schedule_eval['actual_elapsed_days']} - {schedule_eval['planned_duration_days']}) / {schedule_eval['planned_duration_days']} = {schedule_eval['delay_ratio_pct']:+.2f}%（阈值：25%/50%/75%）。"
                if schedule_eval.get("delay_ratio_reliable") else "缺少可评估的总工期计划。")
            ),
            "policy_clause": "《销售项目管理办法》第17条、第44条",
            "verify_actions": [
                "核实关键里程碑延期是由客户条件未就绪、外部依赖阻塞还是内部交付资源不足引起。",
                "确认延期是否触发合同违约条款或导致后续回款节点同步后移。",
            ],
            "source_refs": [bl_src],
        })
    if schedule_eval.get("has_unverified_completions"):
        unv_ms = [m for m in schedule_eval.get("milestones", []) if m.get("completion_evidence_missing")]
        unv_names = "、".join(f"「{m['name']}」" for m in unv_ms[:3])
        findings.append({
            "finding_key": "schedule:missing_completion_evidence",
            "risk_type": "进度风险",
            "risk_nature": "待核实线索",
            "alert_level": "黄",
            "supervision_level": "项目经理核实凭据",
            "title": f"里程碑完成证据缺失（{len(unv_ms)} 个节点待核实）",
            "fact": f"里程碑 {unv_names} 已标记为「已完成」，但缺少实际完成日期或确认凭据。",
            "impact": "缺少实际完成日期及交付/验收凭据时，不得认定整体进度正常。",
            "impact_amount": 0.0,
            "impact_metric_value": float(len(unv_ms)),
            "calculation_basis": "检查里程碑 status=='已完成' 且 actual_end 为空的节点。",
            "policy_clause": "《销售项目管理办法》第15–18条、第46条",
            "verify_actions": ["补充实际完成日期并上传客户签收/交付确认凭据。"],
            "source_refs": [bl_src],
        })

    # 3. 回款逾期风险（自然月精确计算 + 节点精准匹配）
    rec_lvl = receivable_eval.get("alert_level", "未评估")
    if receivable_eval.get("total_overdue_amount", 0) > 0:
        overdue_nodes = [n for n in receivable_eval.get("items", []) if n.get("overdue_calendar_months", 0) >= 1 and n.get("unpaid_amount", 0) > 0]
        rec_refs = _collect_ledger_sources(ledgers, ("回款到账",)) or [default_src]
        node_desc = "、".join(
            f"「{n['name']}」未收{_fmt_wan(n['unpaid_amount'])}(逾期{n['overdue_calendar_months']}个月{n['overdue_remainder_days']}天)"
            for n in overdue_nodes[:3]
        )
        alloc_note = (
            "（部分回款未标注对应期次，已按计划日期先后核销，请核对期次）"
            if receivable_eval.get("allocation_mode") in ("date_order_fallback", "mixed")
            else ""
        )
        findings.append({
            "finding_key": "receivable:overdue",
            "risk_type": "回款风险",
            "risk_nature": "已发生事实",
            "alert_level": rec_lvl,
            "supervision_level": receivable_eval["supervision_level"],
            "title": f"回款逾期 {_fmt_wan(receivable_eval['total_overdue_amount'])}（{receivable_eval['supervision_level']}）",
            "fact": f"截至 {receivable_eval['as_of_date']}，共有 {len(overdue_nodes)} 个回款节点逾期满 1 个自然月：{node_desc}{alloc_note}。",
            "impact": f"逾期应收总额 {_fmt_wan(receivable_eval['total_overdue_amount'])}，最长逾期 {receivable_eval['max_overdue_calendar_months']} 个自然月（{receivable_eval['max_overdue_days']} 天），当前项目净现金流 {_fmt_wan(cost_eval['net_cash_flow'])}。",
            "impact_amount": float(receivable_eval["total_overdue_amount"]),
            "impact_metric_value": float(receivable_eval["total_overdue_amount"]),
            "calculation_basis": (
                f"按自然月计算各未结清节点逾期时长（仅计入截止日 {receivable_eval['as_of_date']} 及以前到账的回款，"
                f"匹配方式：{receivable_eval['allocation_mode']}）；督办分档：满1月蓝/满3月黄/满6月橙/满9月红。"
            ),
            "policy_clause": "《销售项目管理办法》第49条、第44条",
            "verify_actions": [
                "核实逾期节点的验收单/开票手续是否已提交客户，明确卡在验收、开票还是客户付款审批环节。",
                "确认客户最新书面付款计划，评估是否存在坏账或争议风险。",
            ],
            "source_refs": list(dict.fromkeys([bl_src, *rec_refs])),
            "payment_node_ids": [node["id"] for node in overdue_nodes],
        })
    elif receivable_eval.get("overdue_under_1m_amount", 0) > 0:
        under_nodes = [n for n in receivable_eval.get("items", []) if n.get("overdue_days", 0) > 0 and n.get("unpaid_amount", 0) > 0]
        rec_refs = _collect_ledger_sources(ledgers, ("回款到账",)) or [default_src]
        findings.append({
            "finding_key": "receivable:due_under_1m",
            "risk_type": "回款风险",
            "risk_nature": "已发生事实",
            "alert_level": "蓝",
            "supervision_level": receivable_eval.get("supervision_level", "未达督办条件"),
            "title": f"到期未收 {_fmt_wan(receivable_eval['overdue_under_1m_amount'])}（逾期 {receivable_eval['max_overdue_days']} 天 · 未满1个月）",
            "fact": receivable_eval.get("advisory_message") or f"截至 {receivable_eval['as_of_date']}，有 {len(under_nodes)} 个节点已过计划收款日但尚未满 1 个自然月。",
            "impact": f"已发生到期未收 {_fmt_wan(receivable_eval['overdue_under_1m_amount'])}，虽尚未触发第 49 条 1 个月督办门槛，但不可视为回款正常。",
            "impact_amount": float(receivable_eval["overdue_under_1m_amount"]),
            "impact_metric_value": float(receivable_eval["max_overdue_days"]),
            "calculation_basis": "依据计划收款日与统计截止日比较，逾期天数 > 0 且不足 1 个自然月。",
            "policy_clause": "《销售项目管理办法》第49条",
            "verify_actions": ["由项目经理跟进客户开票与付款审批进度，避免跨入 1 个月督办期。"],
            "source_refs": list(dict.fromkeys([bl_src, *rec_refs])),
            "payment_node_ids": [node["id"] for node in under_nodes],
        })

    # 4. 分包借款超 90 天红线
    loan = cost_eval.get("subcontract_loan") or {}
    if loan.get("max_loan_days", 0) >= 60 and loan.get("outstanding_loan_amount", 0) > 0:
        loan_refs = _collect_ledger_sources(ledgers, ("分包借款", "借款冲抵")) or [default_src]
        findings.append({
            "finding_key": "loan:subcontract_90d",
            "risk_type": "资金风险",
            "risk_nature": "已发生事实",
            "alert_level": loan["alert_level"],
            "supervision_level": "财资部/公司层面督办" if loan["alert_level"] == "红" else "项目经理预警",
            "title": f"分包项目借款在途 {_fmt_wan(loan['outstanding_loan_amount'])}（已借 {loan['max_loan_days']} 天）",
            "fact": f"截至 {cost_eval['as_of_date']}，尚有未冲抵分包借款 {_fmt_wan(loan['outstanding_loan_amount'])}，最长账龄 {loan['max_loan_days']} 天。",
            "impact": f"已{'超过' if loan['overdue_90_days'] else '临近'} 90 天期限红线，形成公司垫资与资金占用风险。",
            "impact_amount": float(loan["outstanding_loan_amount"]),
            "impact_metric_value": float(loan["max_loan_days"]),
            "calculation_basis": f"按截止日 {cost_eval['as_of_date']} 前的「分包借款 - 借款冲抵」先进先出计算未还余额与最长天数（红线：>90天）。",
            "policy_clause": "《销售项目管理办法》第27条",
            "verify_actions": [
                "核查近期客户回款是否已优先冲抵该笔分包借款。",
                "确认未冲抵余额对应的客户回款预计到账日期。",
            ],
            "source_refs": loan_refs,
        })

    # 5. 客户满意度质量风险
    q_lvl = quality_eval.get("alert_level", "未评估")
    if q_lvl in ("黄", "橙", "红"):
        findings.append({
            "finding_key": "quality:satisfaction",
            "risk_type": "质量风险",
            "risk_nature": "已发生事实",
            "alert_level": q_lvl,
            "supervision_level": "项目管理部/分支机构回访",
            "title": f"客户满意度偏低：{quality_eval['label']}",
            "fact": f"当前客户满意度评分为 {quality_eval['satisfaction_score']} 分。",
            "impact": "满意度低于 85/80 分警戒线，可能影响后续终验签收与尾款回款。",
            "impact_amount": 0.0,
            "impact_metric_value": float(quality_eval["satisfaction_score"]),
            "calculation_basis": f"满意度评分 {quality_eval['satisfaction_score']} 分（阈值：<85分黄 / <80分橙）。",
            "policy_clause": "《销售项目管理办法》第44条、附件19",
            "verify_actions": [
                "核实客户主要不满点是交付质量、响应速度还是需求偏差。",
            ],
            "source_refs": [default_src],
        })

    def add_finding(key, risk, level, title, fact, impact, basis, clause, actions,
                    amount=0.0, value=0.0, sources=None, nature="已发生事实"):
        findings.append({
            "finding_key": key, "risk_type": risk, "risk_nature": nature,
            "alert_level": level, "supervision_level": "项目管理部核查",
            "title": title, "fact": fact, "impact": impact, "calculation_basis": basis,
            "policy_clause": clause, "verify_actions": actions, "source_refs": sources or [bl_src],
            "impact_amount": amount, "impact_metric_value": value,
        })

    period = cost_eval.get("period_plan") or {}
    period_checks = (
        ("截至本期累计", period.get("period_plan_variance_pct"), period.get("cum_planned_cost_to_date"),
         cost_eval["actual_cost"], period.get("cumulative_alert_level")),
        ("本期", period.get("current_period_variance_pct"), period.get("period_planned_cost"),
         period.get("period_actual_cost"), period.get("current_alert_level")),
    )
    breaches = [check for check in period_checks if check[4] in ("橙", "红")]
    if breaches:
        label, ratio, plan, actual, level = max(breaches, key=lambda check: check[1])
        difference = round(actual - plan, 2)
        cum_budget_note = ""
        if cost_eval.get("has_budget") and cost_eval.get("actual_cost", 0) <= cost_eval.get("target_cost", 0):
            cum_budget_note = (
                f"；同时累计实际成本（{_fmt_wan(cost_eval['actual_cost'])}）尚未超过全项目总目标预算（{_fmt_wan(cost_eval['target_cost'])}）"
            )
        add_finding(
            "cost:period_plan_overrun", "成本风险", level, f"{label}成本超同期计划 {ratio:.2f}%",
            f"{label}计划成本 {_fmt_wan(plan)}，实际成本 {_fmt_wan(actual)}{cum_budget_note}。",
            f"同期成本超支 {_fmt_wan(difference)}（+{ratio:.2f}%），请核查支出是否超出当期交付节奏。",
            "以同期计划为分母，按（实际成本 − 同期计划成本）/ 同期计划成本计算（>5%橙灯，>10%红灯）。",
            "《销售项目管理办法》第37条，附件8、13",
            ["核对分月成本计划、附件 13 本期实际及付款或入账提前事项。"],
            difference, ratio, list(dict.fromkeys([bl_src, *_collect_ledger_sources(ledgers, ("实际成本",))])),
        )

    if cost_eval.get("actual_cost", 0) > 0 and not (project.initiation_basis or "").strip() and not (project.contract_no or "").strip():
        add_finding(
            "initiation:basis_missing", "立项依据", "黄", "已发生实际成本但缺少正式立项依据（待核实）",
            f"项目已发生实际成本 {_fmt_wan(cost_eval['actual_cost'])}，但主档尚未登记正式立项依据（生效合同/中标通知书/委托函）或合同编号。",
            "依据第7条需核实是否已完成正式立项审批，系统暂标为待核实，不直接认定违规或自动补为生效合同。",
            "检查 actual_cost > 0 且 initiation_basis 与 contract_no 均为空。",
            "《销售项目管理办法》第7条、第8条",
            ["核实是否已取得生效合同、中标通知书或委托函并补录立项依据。"],
            cost_eval["actual_cost"], cost_eval["actual_cost"], [default_src], nature="待核实线索",
        )

    bid = cost_eval.get("bid_budget", 0)
    target = cost_eval["target_cost"]
    if bid > 0 and round(target - bid * 1.05, 2) > 0:
        add_finding(
            "cost:bid_to_target_drift", "成本风险", "黄", "立项目标成本超投标预算",
            f"投标预算 {_fmt_wan(bid)}，立项目标成本 {_fmt_wan(target)}。",
            f"两者相差 {_fmt_wan(target - bid)}，盈利空间可能收窄。",
            "立项目标成本高于投标预算 5% 时提示核查。", "《销售项目管理办法》第36条",
            ["核对投标概算、立项范围及成本编制假设。"], target - bid, round((target / bid - 1) * 100, 2),
        )

    funnel = cost_eval.get("commercial_funnel") or {}
    if funnel:
        submitted, approved, deducted = (funnel[key] for key in (
            "submitted_settlement_amount", "approved_settlement_amount", "deducted_settlement_amount",
        ))
        rate = funnel["deduction_rate_pct"]
        settlement_refs = funnel["settlement_sources"]
        if rate is not None and rate >= 10:
            add_finding(
                "settlement:high_deduction", "结算风险", "红" if rate >= 20 else "橙", f"过程结算审减 {rate:.2f}%",
                f"累计申报 {_fmt_wan(submitted)}，审定 {_fmt_wan(approved)}，审减 {_fmt_wan(deducted)}。",
                f"需核对审减对可确认收入和项目利润的影响，涉及 {_fmt_wan(deducted)}。",
                "审减率 = 累计审减金额 / 累计申报金额。满 10% 橙，满 20% 红。",
                "《销售项目管理办法》第36条，附件16",
                ["逐项核对结算申报、甲方审定单和扣减理由。"], deducted, rate, settlement_refs,
            )
        issues, checks = [], []
        if funnel["settlement_count"] and funnel["recognized_revenue"] > approved * 1.05:
            issues.append(f"已确收 {_fmt_wan(funnel['recognized_revenue'])}，超过审定结算金额的 105%")
            checks.append("核查确收是否超前于甲方结算确认。")
        invoiced = funnel["invoiced_amount"]
        if approved - invoiced > 100000 or (funnel["contract_amount"] > 0 and approved - invoiced > funnel["contract_amount"] * .10):
            issues.append(f"审定未开票差额 {_fmt_wan(approved - invoiced)}")
            checks.append("核查已审定结算尚未开票的原因和预计开票日期。")
        for node in receivable_eval.get("items", []):
            if node.get("overdue_days", 0) <= 0 or node["unpaid_amount"] <= 0 or node["invoiced_amount"] is None:
                continue
            if node["invoiced_amount"] < node["planned_amount"]:
                label = "未开票逾期" if node["invoiced_amount"] <= 0 else "未足额开票逾期"
                issues.append(f"「{node['name']}」{label}，未收 {_fmt_wan(node['unpaid_amount'])}")
                if "核查对应节点验收手续与开票进度。" not in checks:
                    checks.append("核查对应节点验收手续与开票进度。")
            else:
                issues.append(f"「{node['name']}」已开票逾期，未收 {_fmt_wan(node['unpaid_amount'])}")
                if "核查客户付款审批与付款计划。" not in checks:
                    checks.append("核查客户付款审批与付款计划。")
        if issues:
            add_finding(
                "commercial:funnel_gap", "商业漏斗", "黄", "结算、确收、开票与回款衔接核查",
                "；".join(issues) + "。", "核对合同节点的结算、开票和付款条件及预计到账时间。",
                "比较确收与审定金额、审定未开票差额，并按逾期节点检查已开票金额。",
                "《销售项目管理办法》第36条、第49条，附件14–16", checks,
                sources=list(dict.fromkeys([bl_src, *settlement_refs, *_collect_ledger_sources(ledgers, ("收入确认", "开票记录", "回款到账"))])),
                nature="已确认金额与待核查事项",
            )

    drift = cost_eval.get("unapproved_drift") or {}
    if drift:
        changes = "、".join(change["label"] for change in drift["changes"])
        add_finding(
            "baseline:unapproved_drift", "基线变更", "橙", "检测到未经审批的基线调整",
            f"本次导入拟调整{changes}，系统保留已批准基线 v{drift['baseline_version']}。",
            "经营考核继续使用已批准的预算、工期和里程碑计划。",
            "将本次导入计划与当前已批准基线比较，并以原始基线 v1 判定建议变更等级。",
            "《销售项目管理办法》第11条、第14条，附件10",
            ["核对差异并履行附件 10 变更审批后，再确认基线升版。"],
            sources=[drift.get("source_ref") or bl_src],
        )
    if cost_eval.get("abnormal_close_cost_risk"):
        add_finding(
            "cost:abnormal_close", "成本风险", "红", "异常关闭项目存在未回收成本",
            f"项目已终止或获批异常关闭，累计发生成本 {_fmt_wan(cost_eval['actual_cost'])}，实收为零。",
            "已发生成本面临回收风险。", "异常关闭且累计实际成本大于零、实收小于或等于零。",
            "《销售项目管理办法》第10条、第44条", ["核对已发生成本及剩余追偿、结算安排。"],
            amount=cost_eval["actual_cost"],
        )

    labor = cost_eval.get("labor_crosscheck") or {}
    mismatches = [row for row in labor.get("staff_amounts", []) if row["alert_level"]]
    if mismatches:
        gap_amount = sum(abs(row["difference_amount"]) for row in mismatches)
        details = "，".join(
            f"{row['staff_type']}分摊 {_fmt_wan(row['allocated_amount'])}、成本台账 {_fmt_wan(row['cost_ledger_amount'])}"
            for row in mismatches
        )
        add_finding(
            "labor:allocation_mismatch", "人工成本核查",
            max((row["alert_level"] for row in mismatches), key=ALERT_SEVERITY.get),
            "人工分摊与成本台账金额不一致", details + "。",
            f"分科目差额绝对值合计 {_fmt_wan(gap_amount)}。",
            "按用工类型区分附件 9 与附件 13。差额大于 5,000 元与台账金额 5% 的较大值判黄，超过 15% 判橙。",
            "《销售项目管理办法》第30、32、36条，附件9、13",
            ["逐项核对分摊签批、入账月份和人工成本科目。"], gap_amount, gap_amount, labor["source_refs"],
        )
    if labor.get("unconfirmed_months"):
        add_finding(
            "labor:unconfirmed_dual_sign", "人工成本核查", "黄", "人工分摊超期未双签",
            f"{'、'.join(labor['unconfirmed_months'])} 的分摊 {_fmt_wan(labor['unconfirmed_amount'])} 超过报送日，尚无双签或财资部确认。",
            "分摊金额需在月度成本核算前复核。", "以分摊月次月 12 日为截止日期。",
            "《销售项目管理办法》第31、32条，附件9",
            ["核对项目管理部及企管或经营管理部签审记录。"],
            labor["unconfirmed_amount"], labor["unconfirmed_amount"], labor["source_refs"],
        )
    if level := labor.get("overburn_alert_level"):
        avg = labor["average_progress_pct"]
        progress = f"，平均进度 {avg:g}%" if avg is not None else ""
        add_finding(
            "labor:person_day_overburn", "人工成本核查", level, "投入人天超出交付计划或进度",
            f"累计投入 {labor['used_person_days']:g} 人天，计划 {labor['planned_person_days']:g} 人天"
            f"，消耗率 {labor['burn_rate_pct']:g}%{progress}。",
            "剩余交付工作可能面临人工投入不足。",
            "同一月份优先使用附件 12 工时人天，缺失时采用附件 9。消耗率超过 100% 或领先进度至少 25 个百分点为黄，超过 120% 为橙。",
            "《销售项目管理办法》第28、29条，附件6、9、12",
            ["核对延期任务和剩余工时，复核人员投入计划。"], value=labor["burn_rate_pct"], sources=labor["source_refs"],
        )
    if loan.get("priority_offset_violated"):
        add_finding(
            "loan:unoffset_after_receipt", "资金风险", loan["alert_level"], "回款后未优先冲抵分包借款",
            f"{loan['oldest_unpaid_loan_date']} 借款后收到客户回款 {_fmt_wan(loan['receipts_after_loan'])}，"
            f"尚有 {_fmt_wan(loan['outstanding_loan_amount'])} 分包借款未冲抵。",
            f"可用于冲抵的未冲抵回款为 {_fmt_wan(loan['unoffset_receipt_after_loan'])}。",
            "按实际到账日期汇总最早未清借款日之后的回款，并扣除同期借款冲抵。",
            "《销售项目管理办法》第27条",
            ["核对回款与冲抵凭证，落实优先清偿分包借款。"],
            loan["unoffset_receipt_after_loan"], loan["unoffset_receipt_after_loan"],
            _collect_ledger_sources(ledgers, ("分包借款", "借款冲抵", "回款到账")),
        )

    # 6. 非阻塞流程合规引擎检出（流程倒挂 / 证据缺口待核实 / 制度时限 SLA）
    if process_eval:
        for inv in process_eval.get("inversions") or []:
            add_finding(
                inv["inversion_key"], "流程合规", inv["alert_level"], inv["title"],
                inv["fact"], inv["impact"],
                "依据制度流程图有向依赖关系检出前置缺失与下游传导链：" + " → ".join(inv.get("impact_chain") or []),
                inv["policy_clause"], inv.get("verify_actions") or [],
                amount=float(inv.get("impact_amount", 0.0) or 0.0),
                nature=inv.get("risk_kind") or "流程倒挂",
            )
        for eg in process_eval.get("evidence_gaps") or []:
            add_finding(
                eg["gap_key"], "证据核验", "黄", eg["title"],
                eg["fact"], "缺少证据不代表一定未完成，请核实后补充凭证或确认实际进展。",
                "检查流程活动的本地输入对象、跨流程交接和核验凭据。",
                eg["policy_clause"], eg.get("verify_actions") or [],
                nature="待核实线索",
            )
        for rule in process_eval.get("rule_alerts") or []:
            add_finding(
                rule["rule_key"], "本体规则", rule["alert_level"], rule["title"],
                rule["fact"], rule["impact"], "按已发布本体条件对同范围业务对象校验。",
                rule["policy_clause"], rule.get("verify_actions") or [],
                sources=rule.get("source_refs") or [], amount=float(rule.get("impact_amount") or 0),
                nature=rule["risk_kind"],
            )
        for sla in process_eval.get("sla_alerts") or []:
            add_finding(
                sla["sla_key"], "制度时限", sla["alert_level"], sla["title"],
                sla["fact"], sla["impact"],
                "依据《销售项目管理办法》时限规则自动比对截止日期。",
                sla["policy_clause"], sla.get("verify_actions") or [],
                sources=sla.get("source_refs") or [], nature="制度时限预警",
            )

    findings.sort(key=lambda x: (-ALERT_SEVERITY.get(x["alert_level"], 0), -float(x.get("impact_amount", 0.0))))
    return findings
