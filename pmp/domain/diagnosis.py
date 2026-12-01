"""最小可解释经营体检（五问结构化输出 + 关联风险核查）与跨期快照对比引擎（100% 确定性计算）。"""

from __future__ import annotations

from datetime import date
from typing import Any, Dict, List, Optional

from pmp.domain.config import ALERT_SEVERITY, DATA_STALE_DAYS, RULE_ENGINE_VERSION
from pmp.domain.models import BaselinePlan, CostAndCashLedger, Project
from pmp.domain.rules import _parse_date


def _fmt_wan(val: Optional[float]) -> str:
    if val is None:
        return "缺失"
    num = float(val)
    sign = "-" if num < 0 else ""
    return f"{sign}¥{abs(num) / 10000:,.2f}万"


def collect_data_gaps(
    project: Project,
    baseline: Optional[BaselinePlan],
    cost_eval: Dict[str, Any],
    schedule_eval: Dict[str, Any],
    receivable_eval: Dict[str, Any],
    as_of: Optional[date] = None,
    reference_today: Optional[date] = None,
) -> List[Dict[str, Any]]:
    """明确识别数据缺失、未知科目、口径回退和数据过期，避免静默误判。"""
    gaps: List[Dict[str, Any]] = []
    ref_today = reference_today or date.today()

    if not cost_eval.get("has_contract"):
        gaps.append({
            "gap_key": "missing_contract_amount",
            "severity": "高",
            "field": "合同金额",
            "message": "缺少有效合同金额（当前为 0 或未填写），无法可靠评估毛利率、盈亏底线与整体回款率。",
            "impact_dimensions": ["毛利风险", "回款率"],
        })

    if not cost_eval.get("has_budget"):
        gaps.append({
            "gap_key": "missing_budget_baseline",
            "severity": "高",
            "field": "目标成本基线",
            "message": "缺少目标成本预算基线，无法评估实际成本超支比例，未直接认定违规。",
            "impact_dimensions": ["成本风险"],
        })

    if not cost_eval.get("eac_reliable"):
        gaps.append({
            "gap_key": "missing_etc",
            "severity": "中",
            "field": "剩余完工成本预测(ETC)",
            "message": "未提供剩余完工成本预测(ETC)，暂不给出完工成本(EAC)与完工毛利率预测，仅基于已发生成本评估当前事实。",
            "impact_dimensions": ["EAC预测风险", "毛利风险"],
        })

    if schedule_eval.get("assessment_status") == "data_missing":
        gaps.append({
            "gap_key": "missing_schedule_plan",
            "severity": "高",
            "field": "计划工期与里程碑计划",
            "message": "缺少计划工期和关键里程碑计划，无法评估进度滞后风险，未直接认定正常或违规。",
            "impact_dimensions": ["进度风险"],
        })
    elif not schedule_eval.get("milestones"):
        gaps.append({
            "gap_key": "missing_milestones",
            "severity": "中",
            "field": "关键里程碑计划",
            "message": "缺少关键里程碑节点计划，当前仅依据总工期消耗天数评估，可能无法发现阶段性节点延期。",
            "impact_dimensions": ["进度风险"],
        })

    if receivable_eval.get("assessment_status") == "data_missing":
        gaps.append({
            "gap_key": "missing_payment_plan",
            "severity": "高",
            "field": "合同回款计划",
            "message": "缺少合同回款计划节点（计划日期与金额），仅展示已回款总额，无法计算逾期账龄与督办级别。",
            "impact_dimensions": ["回款风险"],
        })
    elif receivable_eval.get("allocation_mode") in ("date_order_fallback", "mixed"):
        gaps.append({
            "gap_key": "receipt_milestone_unlabelled",
            "severity": "低",
            "field": "回款对应节点标识",
            "message": "部分回款流水未标注对应回款节点，已按计划日期先后顺序临时核销，建议核对实际对应期次以防部分回款错配。",
            "impact_dimensions": ["回款风险"],
        })

    unmapped = cost_eval.get("unmapped_cost_categories") or []
    if unmapped:
        names = "、".join(f"{x['raw_category']}({_fmt_wan(x['amount'])})" for x in unmapped[:4])
        gaps.append({
            "gap_key": "unmapped_cost_categories",
            "severity": "中",
            "field": "成本科目归口",
            "message": f"存在未归口到 11 项标准成本科目的费用：{names}。系统已归入「其他未归类成本」，未直接并入软硬件采购，请核对归口。",
            "impact_dimensions": ["成本结构归因"],
        })

    data_as_of_dt = _parse_date(project.data_as_of) if project.data_as_of else None
    if data_as_of_dt is not None:
        stale_days = (ref_today - data_as_of_dt).days
        if stale_days > DATA_STALE_DAYS:
            gaps.append({
                "gap_key": "stale_data",
                "severity": "中",
                "field": "数据时效性",
                "message": f"该项目最近经营数据截止日为 {data_as_of_dt.isoformat()}，距今已 {stale_days} 天（超过 {DATA_STALE_DAYS} 天），结论可能滞后于最新现状。",
                "impact_dimensions": ["全维度"],
            })

    return gaps


def _collect_ledger_sources(ledgers: List[CostAndCashLedger], entry_types: tuple[str, ...]) -> List[str]:
    refs: List[str] = []
    for item in ledgers:
        if item.entry_type in entry_types and item.source_ref:
            if item.source_ref not in refs:
                refs.append(item.source_ref)
    return refs[:6]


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
                f"/ 合同额 {_fmt_wan(cost_eval['contract_amount'])} = {cost_eval['estimated_margin_rate']:.2f}%（底线：3%，行业控制线：{cost_eval['target_margin_rate']:.1f}%）。"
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
    if sch_lvl in ("黄", "橙", "红"):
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
                f"里程碑延期 = 截止日({cost_eval['as_of_date']}) - 计划完成日（阈值：≥30天黄/≥60天橙/≥90天红）；"
                f"总工期滞后率 = ({schedule_eval['actual_elapsed_days']} - {schedule_eval['planned_duration_days']}) / {schedule_eval['planned_duration_days']} = {schedule_eval['delay_ratio_pct']:+.2f}%（阈值：25%/50%/75%）。"
            ),
            "policy_clause": "《销售项目管理办法》第17条、第44条",
            "verify_actions": [
                "核实关键里程碑延期是由客户条件未就绪、外部依赖阻塞还是内部交付资源不足引起。",
                "确认延期是否触发合同违约条款或导致后续回款节点同步后移。",
            ],
            "source_refs": [bl_src],
        })

    # 3. 回款逾期风险（自然月精确计算 + 节点精准匹配）
    rec_lvl = receivable_eval.get("alert_level", "未评估")
    if rec_lvl in ("黄", "橙", "红"):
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
                f"匹配方式：{receivable_eval['allocation_mode']}）；督办分档：≥1月黄/≥3月橙/≥6月红(项目管理部)/≥9月红(公司层面)。"
            ),
            "policy_clause": "《销售项目管理办法》第49条、第44条",
            "verify_actions": [
                "核实逾期节点的验收单/开票手续是否已提交客户，明确卡在验收、开票还是客户付款审批环节。",
                "确认客户最新书面付款计划，评估是否存在坏账或争议风险。",
            ],
            "source_refs": list(dict.fromkeys([bl_src, *rec_refs])),
        })

    # 4. 分包借款超 90 天红线
    loan = cost_eval.get("subcontract_loan") or {}
    if loan.get("alert_level") in ("黄", "橙", "红"):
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

    findings.sort(key=lambda x: (-ALERT_SEVERITY.get(x["alert_level"], 0), -float(x.get("impact_amount", 0.0))))
    return findings


def build_cross_risk_correlations(
    findings: List[Dict[str, Any]],
    cost_eval: Dict[str, Any],
    schedule_eval: Dict[str, Any],
    receivable_eval: Dict[str, Any],
) -> List[Dict[str, Any]]:
    """识别多项风险并存时值得核查的业务关联，严格区分已确认事实与待核查推测（不将相关性认定为因果）。"""
    keys = {f["finding_key"] for f in findings}
    correlations: List[Dict[str, Any]] = []

    has_cost = bool(keys & {"cost:actual_overrun", "cost:eac_forecast", "cost:margin_risk"})
    has_schedule = "schedule:delay" in keys
    has_overdue = "receivable:overdue" in keys
    has_loan = "loan:subcontract_90d" in keys

    if has_schedule and has_overdue:
        correlations.append({
            "pattern": "进度滞后与回款逾期并存",
            "confirmed_facts": (
                f"已确认事实：项目进度滞后（最长里程碑延期 {schedule_eval['max_milestone_delay_days']} 天 / 总工期偏差 {schedule_eval['delay_ratio_pct']:+.1f}%），"
                f"同时存在逾期回款 {_fmt_wan(receivable_eval['total_overdue_amount'])}。"
            ),
            "hypothesis_to_verify": "待核查关联（非既定因果）：交付或验收节点延期可能传导至客户付款条件未达成，也可能同时存在客户自身资金或审批流程滞后。",
            "verify_direction": "核对逾期回款节点是否绑定了已延期的验收里程碑，区分“未达收款条件”与“已达条件但客户拖欠”。",
        })

    if has_cost and has_schedule:
        correlations.append({
            "pattern": "成本超支与进度滞后并存",
            "confirmed_facts": (
                f"已确认事实：成本出现预警（实际成本偏差 {cost_eval['cost_overrun_pct']:+.1f}%），"
                f"同时工期/里程碑出现滞后（{schedule_eval['label']}）。"
            ),
            "hypothesis_to_verify": "待核查关联（非既定因果）：工期拉长可能导致驻场人力与外协持续投入，也可能是需求蔓延同时推高了成本和工期。",
            "verify_direction": "对比近期工时/外协增量与里程碑完成情况，核查是否存在未签变更协议的额外需求消耗。",
        })

    if has_overdue and (has_loan or cost_eval.get("cash_gap", 0) > 0):
        correlations.append({
            "pattern": "回款逾期与项目资金垫资压力并存",
            "confirmed_facts": (
                f"已确认事实：逾期应收 {_fmt_wan(receivable_eval['total_overdue_amount'])}，"
                f"项目净现金流 {_fmt_wan(cost_eval['net_cash_flow'])}"
                + (f"，且在途分包借款 {_fmt_wan(cost_eval['subcontract_loan']['outstanding_loan_amount'])}。" if has_loan else "。")
            ),
            "hypothesis_to_verify": "待核查关联（非既定因果）：客户回款滞后与刚性外协/人工支出叠加，正在放大项目资金占用。",
            "verify_direction": "核查后续供应商付款是否可与客户回款节点联动（背靠背），并落实大额逾期回款时间表。",
        })

    return correlations


def compare_snapshots(prev_snap: Dict[str, Any], curr_snap: Dict[str, Any]) -> Dict[str, Any]:
    """确定性跨期经营快照对比：
    - 校验规则版本、统计口径与数据缺失变化；
    - 严格区分经营事实变化 vs 预算/工期基线调整（绝不把调高预算或拉长工期误判为经营改善）；
    - 识别风险：新增 / 恶化 / 持续 / 部分改善 / 改善 / 已解除 / 基线调整所致变化；
    - 识别成本增加伴随进度/收入同步推进的情形。
    """
    prev_m = prev_snap.get("metrics") or {}
    curr_m = curr_snap.get("metrics") or {}
    prev_sch = prev_m.get("schedule") or {}
    curr_sch = curr_m.get("schedule") or {}
    prev_rec = prev_m.get("receivable") or {}
    curr_rec = curr_m.get("receivable") or {}

    warnings: List[str] = []
    comparable = True

    prev_rv = prev_snap.get("rule_version") or ""
    curr_rv = curr_snap.get("rule_version") or RULE_ENGINE_VERSION
    if prev_rv and curr_rv and prev_rv != curr_rv:
        comparable = False
        warnings.append(f"规则版本不一致（上期 v{prev_rv} vs 本期 v{curr_rv}），跨期对比结果仅供参考，请勿直接等同比较。")

    prev_scope = prev_snap.get("amount_scope") or "cumulative"
    curr_scope = curr_snap.get("amount_scope") or "cumulative"
    if prev_scope != curr_scope:
        warnings.append(f"金额统计口径发生变化（上期「{prev_scope}」 vs 本期「{curr_scope}」），请核对金额差异是否受口径影响。")

    prev_gap_keys = {g.get("gap_key") for g in (prev_snap.get("data_gaps") or [])}
    curr_gap_keys = {g.get("gap_key") for g in (curr_snap.get("data_gaps") or [])}
    if prev_gap_keys != curr_gap_keys:
        added_gaps = curr_gap_keys - prev_gap_keys
        resolved_gaps = prev_gap_keys - curr_gap_keys
        parts = []
        if added_gaps:
            parts.append(f"本期新增数据缺失({', '.join(sorted(added_gaps))})")
        if resolved_gaps:
            parts.append(f"本期补齐了上期缺失项({', '.join(sorted(resolved_gaps))})")
        warnings.append("数据完整性发生变化：" + "；".join(parts) + "，受影响维度的风险变化不可直接判定为经营改善或恶化。")

    def _delta(a: Optional[float], b: Optional[float]) -> Optional[float]:
        if a is None or b is None:
            return None
        return round(float(b) - float(a), 2)

    prev_actual = float(prev_m.get("actual_cost", 0.0) or 0.0)
    curr_actual = float(curr_m.get("actual_cost", 0.0) or 0.0)
    prev_target = float(prev_m.get("target_cost", 0.0) or 0.0)
    curr_target = float(curr_m.get("target_cost", 0.0) or 0.0)
    prev_eac = prev_m.get("eac_cost") if prev_m.get("eac_reliable") else None
    curr_eac = curr_m.get("eac_cost") if curr_m.get("eac_reliable") else None
    prev_rev = float(prev_m.get("recognized_revenue", 0.0) or 0.0)
    curr_rev = float(curr_m.get("recognized_revenue", 0.0) or 0.0)
    prev_recv = float(prev_m.get("received_amount", 0.0) or 0.0)
    curr_recv = float(curr_m.get("received_amount", 0.0) or 0.0)
    prev_overdue = float(prev_rec.get("total_overdue_amount", 0.0) or 0.0)
    curr_overdue = float(curr_rec.get("total_overdue_amount", 0.0) or 0.0)
    prev_planned_days = int(prev_sch.get("planned_duration_days", 0) or 0)
    curr_planned_days = int(curr_sch.get("planned_duration_days", 0) or 0)
    prev_elapsed_days = int(prev_sch.get("actual_elapsed_days", 0) or 0)
    curr_elapsed_days = int(curr_sch.get("actual_elapsed_days", 0) or 0)
    prev_ms_done = sum(1 for m in (prev_sch.get("milestones") or []) if m.get("status") == "已完成")
    curr_ms_done = sum(1 for m in (curr_sch.get("milestones") or []) if m.get("status") == "已完成")
    prev_ms_delay = int(prev_sch.get("max_milestone_delay_days", 0) or 0)
    curr_ms_delay = int(curr_sch.get("max_milestone_delay_days", 0) or 0)

    delta_actual = round(curr_actual - prev_actual, 2)
    delta_target = round(curr_target - prev_target, 2)
    delta_eac = _delta(prev_eac, curr_eac)
    delta_rev = round(curr_rev - prev_rev, 2)
    delta_recv = round(curr_recv - prev_recv, 2)
    delta_overdue = round(curr_overdue - prev_overdue, 2)
    delta_planned_days = curr_planned_days - prev_planned_days
    delta_elapsed_days = curr_elapsed_days - prev_elapsed_days
    delta_ms_done = curr_ms_done - prev_ms_done

    # 基线调整与业务实质识别（反例防御核心）
    baseline_flags: List[str] = []
    budget_only_raised = delta_target > 0.01 and delta_actual >= -0.01 and (delta_eac is None or delta_eac >= -0.01)
    if budget_only_raised:
        baseline_flags.append(
            f"预算基线上调 {_fmt_wan(delta_target)}（从 {_fmt_wan(prev_target)} 调至 {_fmt_wan(curr_target)}），"
            f"但实际成本未下降（变化 {_fmt_wan(delta_actual)}）；指标偏差缩小系基线调整所致，并非实际经营改善。"
        )
    elif abs(delta_target) > 0.01:
        baseline_flags.append(f"目标成本基线变动 {_fmt_wan(delta_target)}（{_fmt_wan(prev_target)} → {_fmt_wan(curr_target)}）。")

    schedule_only_extended = delta_planned_days > 0 and delta_ms_done <= 0 and curr_ms_delay >= prev_ms_delay and delta_elapsed_days >= 0
    if schedule_only_extended:
        baseline_flags.append(
            f"计划工期延长 +{delta_planned_days} 天（{prev_planned_days}天 → {curr_planned_days}天），"
            f"但实际进度与里程碑完成情况未见推进；滞后比例下降系计划放宽所致，并非实际进度改善。"
        )
    elif delta_planned_days != 0:
        baseline_flags.append(f"计划工期调整 {delta_planned_days:+d} 天（{prev_planned_days}天 → {curr_planned_days}天）。")

    cost_with_progress_notes: List[str] = []
    if delta_actual > 0.01 and (delta_ms_done > 0 or delta_rev > 0.01):
        prog_parts = []
        if delta_ms_done > 0:
            prog_parts.append(f"新增完成 {delta_ms_done} 个里程碑")
        if delta_rev > 0.01:
            prog_parts.append(f"确认收入增加 {_fmt_wan(delta_rev)}")
        cost_with_progress_notes.append(
            f"本期实际成本增加 {_fmt_wan(delta_actual)}，同时工作进度同步推进（{'、'.join(prog_parts)}），"
            "需结合产出效率综合判断，不可孤立认定为单纯成本恶化。"
        )

    # 逐项风险演变判定
    prev_fmap = {f["finding_key"]: f for f in (prev_snap.get("findings") or [])}
    curr_fmap = {f["finding_key"]: f for f in (curr_snap.get("findings") or [])}
    all_keys = list(dict.fromkeys(list(curr_fmap.keys()) + list(prev_fmap.keys())))

    risk_changes: List[Dict[str, Any]] = []
    for k in all_keys:
        pf = prev_fmap.get(k)
        cf = curr_fmap.get(k)

        # 检查该维度是否受缺失项变化影响
        if k.startswith("cost:eac") and ("missing_etc" in (prev_gap_keys ^ curr_gap_keys)):
            risk_changes.append({
                "finding_key": k,
                "risk_type": (cf or pf)["risk_type"],
                "title": (cf or pf)["title"],
                "prev_level": pf["alert_level"] if pf else "未评估",
                "curr_level": cf["alert_level"] if cf else "未评估",
                "status": "无法对比（口径/缺失变化）",
                "explanation": "两期 ETC 数据完整性不一致，无法直接判定完工预测风险改善或恶化。",
            })
            continue
        if k == "receivable:overdue" and ("missing_payment_plan" in (prev_gap_keys ^ curr_gap_keys)):
            risk_changes.append({
                "finding_key": k,
                "risk_type": "回款风险",
                "title": (cf or pf)["title"],
                "prev_level": pf["alert_level"] if pf else "未评估",
                "curr_level": cf["alert_level"] if cf else "未评估",
                "status": "无法对比（口径/缺失变化）",
                "explanation": "两期回款计划完整性不一致，无法直接判定逾期风险演变。",
            })
            continue
        if k == "schedule:delay" and ("missing_schedule_plan" in (prev_gap_keys ^ curr_gap_keys)):
            risk_changes.append({
                "finding_key": k,
                "risk_type": "进度风险",
                "title": (cf or pf)["title"],
                "prev_level": pf["alert_level"] if pf else "未评估",
                "curr_level": cf["alert_level"] if cf else "未评估",
                "status": "无法对比（口径/缺失变化）",
                "explanation": "两期进度计划完整性不一致，无法直接判定进度风险演变。",
            })
            continue

        if pf is None and cf is not None:
            risk_changes.append({
                "finding_key": k,
                "risk_type": cf["risk_type"],
                "title": cf["title"],
                "prev_level": "无",
                "curr_level": cf["alert_level"],
                "status": "新增",
                "explanation": f"本期新识别该风险（{cf['alert_level']}灯）：{cf['fact']}",
            })
        elif pf is not None and cf is None:
            # 区分真实解除 vs 仅因提高预算/延长工期而消失
            if k in ("cost:actual_overrun", "cost:eac_forecast") and budget_only_raised:
                status_lbl = "基线调整所致变化（非经营改善）"
                expl = f"预警消失系目标成本上调 {_fmt_wan(delta_target)} 所致，实际成本并未下降，不判定为经营改善。"
            elif k == "schedule:delay" and schedule_only_extended:
                status_lbl = "基线调整所致变化（非经营改善）"
                expl = f"预警消失系计划工期延长 +{delta_planned_days} 天所致，实际进度未推进，不判定为经营改善。"
            else:
                status_lbl = "已解除"
                expl = f"上期为 {pf['alert_level']}灯，本期已低于预警阈值。"
            risk_changes.append({
                "finding_key": k,
                "risk_type": pf["risk_type"],
                "title": pf["title"],
                "prev_level": pf["alert_level"],
                "curr_level": "无",
                "status": status_lbl,
                "explanation": expl,
            })
        elif pf is not None and cf is not None:
            p_sev = ALERT_SEVERITY.get(pf["alert_level"], 0)
            c_sev = ALERT_SEVERITY.get(cf["alert_level"], 0)
            p_val = float(pf.get("impact_metric_value", 0.0) or 0.0)
            c_val = float(cf.get("impact_metric_value", 0.0) or 0.0)

            if k == "receivable:overdue":
                if curr_overdue > prev_overdue + 0.01 or c_sev > p_sev:
                    st, ex = "恶化", f"逾期金额由 {_fmt_wan(prev_overdue)} 增至 {_fmt_wan(curr_overdue)}。"
                elif curr_overdue < prev_overdue - 0.01 and curr_overdue > 0.01:
                    st, ex = "部分改善", f"本期回款增加 {_fmt_wan(delta_recv)}，逾期金额由 {_fmt_wan(prev_overdue)} 降至 {_fmt_wan(curr_overdue)}，但尚未足额收回。"
                else:
                    st, ex = "持续", f"逾期金额维持在 {_fmt_wan(curr_overdue)}，风险持续存在。"
            elif k in ("cost:actual_overrun", "cost:eac_forecast"):
                if budget_only_raised and (c_sev < p_sev or c_val < p_val):
                    st = "基线调整所致变化（非经营改善）"
                    ex = f"相对当前基线的偏差率下降系目标成本上调 {_fmt_wan(delta_target)} 所致，实际成本变化 {_fmt_wan(delta_actual)}，不认定为经营改善。"
                elif c_sev > p_sev or (c_val > p_val + 0.1):
                    st = "恶化"
                    ex = f"偏差由 {p_val:+.1f}% 扩大至 {c_val:+.1f}%。" + (f"（注：{cost_with_progress_notes[0]}）" if cost_with_progress_notes else "")
                elif c_sev < p_sev or (c_val < p_val - 0.1):
                    st = "改善"
                    ex = f"偏差由 {p_val:+.1f}% 收窄至 {c_val:+.1f}%。"
                else:
                    st = "持续"
                    ex = f"成本风险持续处于 {cf['alert_level']}灯（{c_val:+.1f}%）。"
            elif k == "schedule:delay":
                if schedule_only_extended and (c_sev < p_sev or c_val < p_val):
                    st = "基线调整所致变化（非经营改善）"
                    ex = f"系计划工期延长 +{delta_planned_days} 天所致，实际进度未改善。"
                elif c_sev > p_sev or c_val > p_val:
                    st = "恶化"
                    ex = f"进度延期由 {p_val:.0f} 天扩大至 {c_val:.0f} 天。"
                elif c_sev < p_sev or c_val < p_val:
                    st = "改善"
                    ex = f"进度延期由 {p_val:.0f} 天收窄至 {c_val:.0f} 天。"
                else:
                    st = "持续"
                    ex = f"进度风险持续处于 {cf['alert_level']}灯。"
            else:
                if c_sev > p_sev:
                    st, ex = "恶化", f"预警等级由 {pf['alert_level']}灯 升至 {cf['alert_level']}灯。"
                elif c_sev < p_sev:
                    st, ex = "改善", f"预警等级由 {pf['alert_level']}灯 降至 {cf['alert_level']}灯。"
                else:
                    st, ex = "持续", f"风险持续处于 {cf['alert_level']}灯。"

            risk_changes.append({
                "finding_key": k,
                "risk_type": cf["risk_type"],
                "title": cf["title"],
                "prev_level": pf["alert_level"],
                "curr_level": cf["alert_level"],
                "status": st,
                "explanation": ex,
            })

    # 综合演变结论（严禁把相关性表述为某措施已证明有效）
    statuses = {rc["status"] for rc in risk_changes}
    if not comparable:
        overall_trend = "规则口径变化（不可直接对比）"
    elif "恶化" in statuses or "新增" in statuses:
        overall_trend = "风险恶化/新增"
    elif "基线调整所致变化（非经营改善）" in statuses and not (statuses & {"改善", "部分改善", "已解除"}):
        overall_trend = "仅基线调整（经营未实质改善）"
    elif "部分改善" in statuses:
        overall_trend = "部分改善（风险未清零）"
    elif statuses & {"改善", "已解除"}:
        overall_trend = "经营指标改善"
    elif "持续" in statuses:
        overall_trend = "风险持续存在"
    else:
        overall_trend = "保持稳定"

    return {
        "comparable": comparable,
        "prev_snapshot_id": prev_snap.get("id"),
        "curr_snapshot_id": curr_snap.get("id"),
        "prev_date": prev_snap.get("snapshot_date"),
        "curr_date": curr_snap.get("snapshot_date"),
        "prev_rule_version": prev_rv,
        "curr_rule_version": curr_rv,
        "overall_trend": overall_trend,
        "warnings": warnings,
        "baseline_adjustment_flags": baseline_flags,
        "budget_only_raised": budget_only_raised,
        "schedule_only_extended": schedule_only_extended,
        "cost_with_progress_notes": cost_with_progress_notes,
        "metric_deltas": {
            "actual_cost": {"prev": prev_actual, "curr": curr_actual, "delta": delta_actual},
            "target_cost": {"prev": prev_target, "curr": curr_target, "delta": delta_target},
            "eac_cost": {"prev": prev_eac, "curr": curr_eac, "delta": delta_eac},
            "recognized_revenue": {"prev": prev_rev, "curr": curr_rev, "delta": delta_rev},
            "received_amount": {"prev": prev_recv, "curr": curr_recv, "delta": delta_recv},
            "overdue_amount": {"prev": prev_overdue, "curr": curr_overdue, "delta": delta_overdue},
            "planned_duration_days": {"prev": prev_planned_days, "curr": curr_planned_days, "delta": delta_planned_days},
            "actual_elapsed_days": {"prev": prev_elapsed_days, "curr": curr_elapsed_days, "delta": delta_elapsed_days},
            "completed_milestones": {"prev": prev_ms_done, "curr": curr_ms_done, "delta": delta_ms_done},
            "max_milestone_delay_days": {"prev": prev_ms_delay, "curr": curr_ms_delay, "delta": curr_ms_delay - prev_ms_delay},
        },
        "risk_changes": risk_changes,
    }
