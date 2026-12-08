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

    if any(node.get("attachment_15") and node.get("amount") is None for node in (baseline.payment_plan if baseline else [])):
        gaps.append({
            "gap_key": "attachment_15_missing_planned_receivable", "severity": "高",
            "field": "计划回款金额", "message": "附件 15 缺少计划回款金额，请补齐计划应收金额以启用逾期账龄计算。",
            "impact_dimensions": ["回款风险"],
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

    for kind, coverage in cost_eval.get("ledger_coverage", {}).items():
        count = coverage["superseded_flow_count"]
        if count:
            gaps.append({
                "gap_key": f"covered_ledger_flows:{kind}", "severity": "低", "field": kind,
                "message": f"已以截止 {coverage['cutoff']} 的累计台账为准，自动忽略此前 {count} 条流水防重复计入。",
                "impact_dimensions": [kind], "informational": True,
            })
    for label, key in (("成本", "cost_trust"), ("收入", "revenue_trust")):
        if key in cost_eval.get("reported_only_dimensions", []):
            gaps.append({
                "gap_key": f"reported_{key}", "severity": "低", "field": label,
                "message": f"当前{label}为项目填报口径，尚未经财资部月度核算确认。",
                "impact_dimensions": [label], "informational": True,
            })
    labor = cost_eval.get("labor_crosscheck") or {}
    if labor.get("has_allocations") and not labor.get("has_cost_ledger"):
        allocated = sum(row["allocated_amount"] for row in labor["staff_amounts"])
        gaps.append({
            "gap_key": "labor:missing_cost_ledger", "severity": "中", "field": "人工成本核查",
            "message": f"已收到附件 9 人工分摊 {_fmt_wan(allocated)}，请补传附件 13 全成本台账。",
            "impact_dimensions": ["人工成本核查"],
        })
    if labor.get("overhead_overlap_amount"):
        gaps.append({
            "gap_key": "labor:overhead_double_count", "severity": "低", "field": "人工与公摊口径",
            "message": (
                f"台账同时记录自有员工成本与公摊成本 {_fmt_wan(labor['overhead_overlap_amount'])}。"
                "请按第 30 条核对内部人天单价包含的公共成本与公摊范围。"
            ),
            "impact_dimensions": ["成本结构归因"], "informational": True,
        })
    if baseline and (tasks := baseline.source_meta.get("unaligned_tasks")):
        gaps.append({
            "gap_key": "progress:unaligned_tasks", "severity": "低", "field": "进度任务归属",
            "message": f"存在 {len(tasks)} 条未对齐基线里程碑的进度任务，可在数据依据查看原表行。",
            "impact_dimensions": ["进度风险"],
        })
    if missing := cost_eval.get("missing_custom_fields"):
        gaps.append({
            "gap_key": "missing_custom_fields", "severity": "低", "field": "自定义管理字段",
            "message": f"当前阶段「{project.status}」待补充：{'、'.join(missing)}。",
            "missing_fields": missing, "impact_dimensions": ["数据完整性"], "informational": True,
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
        add_finding(
            "cost:period_plan_overrun", "成本风险", level, f"{label}成本超同期计划 {ratio:.2f}%",
            f"{label}计划成本 {_fmt_wan(plan)}，实际成本 {_fmt_wan(actual)}。",
            f"同期成本超支 {_fmt_wan(difference)}，请核查支出是否超出当期交付节奏。",
            "以同期计划为分母，按（实际成本 − 同期计划成本）/ 同期计划成本计算。",
            "《销售项目管理办法》第37条，附件8、13",
            ["核对分月成本计划、附件 13 本期实际及付款或入账提前事项。"],
            difference, ratio, list(dict.fromkeys([bl_src, *_collect_ledger_sources(ledgers, ("实际成本",))])),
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
                "流程节点已触发或到期但未检测到已确认证据记录（三态判定：缺少证据待核实）。",
                eg["policy_clause"], eg.get("verify_actions") or [],
                nature="待核实线索",
            )
        for sla in process_eval.get("sla_alerts") or []:
            add_finding(
                sla["sla_key"], "制度时限", sla["alert_level"], sla["title"],
                sla["fact"], sla["impact"],
                "依据《销售项目管理办法》时限规则自动比对截止日期。",
                sla["policy_clause"], sla.get("verify_actions") or [],
                nature="制度时限预警",
            )

    findings.sort(key=lambda x: (-ALERT_SEVERITY.get(x["alert_level"], 0), -float(x.get("impact_amount", 0.0))))
    return findings


def _extract_owners(project: Optional[Any]) -> Dict[str, str]:
    if project is None:
        return {"pm": "项目经理", "sales": "销售负责人", "tech": "技术负责人"}
    get = project.get if isinstance(project, dict) else lambda k, d="": getattr(project, k, d)
    pm = str(get("project_manager") or "").strip() or "项目经理"
    sales = str(get("sales_owner") or "").strip() or "销售负责人"
    tech = str(get("tech_owner") or "").strip() or pm
    return {"pm": pm, "sales": sales, "tech": tech}


def build_cross_risk_correlations(
    findings: List[Dict[str, Any]],
    cost_eval: Dict[str, Any],
    schedule_eval: Dict[str, Any],
    receivable_eval: Dict[str, Any],
    *,
    process_eval: Optional[Dict[str, Any]] = None,
    changes_risks: Optional[List[Any]] = None,
    project: Optional[Any] = None,
) -> List[Dict[str, Any]]:
    """识别单项目五维跨链风险关联，严格区分「已确认阻塞」「待核实关联」与「历史参考」。"""
    keys = {f["finding_key"] for f in findings}
    owners = _extract_owners(project)
    correlations: List[Dict[str, Any]] = []

    has_cost = bool(keys & {"cost:actual_overrun", "cost:eac_forecast", "cost:margin_risk", "cost:period_plan_overrun"})
    has_schedule = "schedule:delay" in keys
    has_overdue = "receivable:overdue" in keys
    loan_info = cost_eval.get("subcontract_loan") or {}
    has_loan = bool(keys & {"loan:subcontract_90d", "loan:unoffset_after_receipt"}) or float(loan_info.get("outstanding_loan_amount", 0) or 0) > 0

    proc = process_eval or {}
    precond_chains = [
        c for c in (proc.get("impact_chains") or [])
        if str(c.get("chain_id") or "").startswith("chain:precondition:")
    ]
    blocked_precond = [c for c in precond_chains if c.get("blocked")]
    pending_precond = [c for c in precond_chains if not c.get("blocked")]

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
                "certainty": "已确认阻塞",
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
                "certainty": "待核实关联",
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
            "certainty": "待核实关联",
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
            "certainty": "待核实关联",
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
                "certainty": "已确认阻塞",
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
                "certainty": "待核实关联",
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
        "certainty": "历史参考",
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


def build_portfolio_correlations(
    project_summaries: List[Dict[str, Any]],
    as_of_date: str,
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

    # 4. 跨项目制度断层 ↔ 经营异常共现
    systemic_lifecycle_gaps: List[Dict[str, Any]] = []
    for _, gbucket in gap_groups.items():
        if gbucket["project_count"] < 2:
            continue
        pcnt = gbucket["project_count"]
        rcnt = gbucket["co_occurred_risk_count"]
        rate = round((rcnt / pcnt) * 100.0, 1) if pcnt else 0.0
        severity = "红" if rcnt >= 4 else "橙" if rcnt >= 2 else "黄"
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
            "conclusion": (
                f"共 {pcnt} 个项目缺失或预警「{gbucket['title']}」（{gbucket['stage_name']}），"
                f"其中 {rcnt} 个同时伴随超支、延期或回款逾期。"
            ),
            "verify_action": f"结合{gbucket['policy_clause'] or '办法要求'}批量核查这 {pcnt} 个项目的对应过程凭证或系统台账报送口径。",
            "projects": sorted(gbucket["projects"], key=lambda x: (-int(x["has_biz_anomaly"]), -ALERT_SEVERITY.get(x["overall_alert_level"], 0))),
        })
    systemic_lifecycle_gaps.sort(key=lambda x: (-x["co_occurred_risk_count"], -x["project_count"], x["stage_order"]))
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
            "headline": headline,
        },
        "shared_customer_risks": shared_customer_risks,
        "shared_manager_overload": shared_manager_overload,
        "systemic_cost_overruns": systemic_cost_overruns,
        "systemic_lifecycle_gaps": top_gaps,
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

    prev_gap_keys = {g.get("gap_key") for g in (prev_snap.get("data_gaps") or []) if not g.get("informational")}
    curr_gap_keys = {g.get("gap_key") for g in (curr_snap.get("data_gaps") or []) if not g.get("informational")}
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
    if curr_m.get("unapproved_drift"):
        baseline_flags.append("存在未经审批的计划调整（已拦截未生效，仍按原基线考核）。")
    approved_version_changed = int(curr_snap.get("current_baseline_version", 1)) > int(prev_snap.get("current_baseline_version", 1))
    budget_only_raised = approved_version_changed and delta_target > 0.01 and delta_actual >= -0.01 and (delta_eac is None or delta_eac >= -0.01)
    if budget_only_raised:
        baseline_flags.append(
            f"预算基线上调 {_fmt_wan(delta_target)}（从 {_fmt_wan(prev_target)} 调至 {_fmt_wan(curr_target)}），"
            f"但实际成本未下降（变化 {_fmt_wan(delta_actual)}）；指标偏差缩小系基线调整所致，并非实际经营改善。"
        )
    elif abs(delta_target) > 0.01:
        baseline_flags.append(f"目标成本基线变动 {_fmt_wan(delta_target)}（{_fmt_wan(prev_target)} → {_fmt_wan(curr_target)}）。")

    prev_milestones = {node["name"]: node for node in prev_sch.get("milestones", [])}
    comparable_milestones = [
        (prev_milestones[node["name"]], node) for node in curr_sch.get("milestones", []) if node["name"] in prev_milestones
    ]
    milestones_extended = any(
        (latest.get("planned_end") or "") > (previous.get("planned_end") or "") > ""
        for previous, latest in comparable_milestones
    )
    progress_advanced = delta_ms_done > 0 or any(
        (latest.get("progress_pct") or 0) > (previous.get("progress_pct") or 0)
        for previous, latest in comparable_milestones
    )
    schedule_only_extended = (
        approved_version_changed and (delta_planned_days > 0 or milestones_extended)
        and not progress_advanced and delta_elapsed_days >= 0
    )
    schedule_change = (
        f"计划工期延长 +{delta_planned_days} 天（{prev_planned_days}天 → {curr_planned_days}天）"
        if delta_planned_days > 0 else "里程碑计划完成日推后"
    )
    if schedule_only_extended:
        baseline_flags.append(
            f"{schedule_change}，"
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
    prev_fmap = {f["finding_key"]: f for f in (prev_snap.get("findings") or [])
                 if f.get("risk_nature") != "待核实线索"}
    curr_fmap = {f["finding_key"]: f for f in (curr_snap.get("findings") or [])
                 if f.get("risk_nature") != "待核实线索"}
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
                status_lbl = "合法基线变更所致变化（非经营改善）"
                expl = f"预警消失系目标成本上调 {_fmt_wan(delta_target)} 所致，实际成本并未下降，不判定为经营改善。"
            elif k == "schedule:delay" and schedule_only_extended:
                status_lbl = "合法基线变更所致变化（非经营改善）"
                expl = f"预警消失系{schedule_change}所致，未观察到实际进度推进。"
            elif k == "baseline:unapproved_drift" and approved_version_changed:
                status_lbl = "合法基线变更所致变化（非经营改善）"
                expl = "本期已记录合法基线升版并清除未批差异。"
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
                if curr_overdue > prev_overdue + 0.01:
                    st, ex = "恶化", f"逾期金额由 {_fmt_wan(prev_overdue)} 增至 {_fmt_wan(curr_overdue)}。"
                elif curr_overdue < prev_overdue - 0.01 and curr_overdue > 0.01:
                    st, ex = "部分改善", f"本期回款增加 {_fmt_wan(delta_recv)}，逾期金额由 {_fmt_wan(prev_overdue)} 降至 {_fmt_wan(curr_overdue)}，但尚未足额收回。"
                elif c_sev > p_sev:
                    st, ex = "恶化", f"逾期账龄升至 {cf['alert_level']}灯。"
                else:
                    st, ex = "持续", f"逾期金额维持在 {_fmt_wan(curr_overdue)}，风险持续存在。"
            elif k in ("cost:actual_overrun", "cost:eac_forecast"):
                if budget_only_raised and (c_sev < p_sev or c_val < p_val):
                    st = "合法基线变更所致变化（非经营改善）"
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
                    st = "合法基线变更所致变化（非经营改善）"
                    ex = f"预警缓解系{schedule_change}所致，未观察到实际进度推进。"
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
    elif "合法基线变更所致变化（非经营改善）" in statuses and not (statuses & {"改善", "部分改善", "已解除"}):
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
