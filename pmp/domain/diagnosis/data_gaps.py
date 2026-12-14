"""数据完整性、未知科目、口径回退与时效性缺口识别。"""

from __future__ import annotations

from datetime import date
from typing import Any, Dict, List, Optional

from pmp.domain.config import ALERT_SEVERITY, DATA_STALE_DAYS, RULE_ENGINE_VERSION
from pmp.domain.models import BaselinePlan, CostAndCashLedger, Project
from pmp.domain.rules import _parse_date

from pmp.domain.diagnosis.common import _fmt_wan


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

    if (cost_eval.get("period_plan") or {}).get("assessment_status") == "data_missing":
        gaps.append({
            "gap_key": "missing_period_cost_plan",
            "severity": "中",
            "field": "分期成本计划",
            "message": "缺少分期/分月成本计划，无法判定同期成本是否受控。",
            "impact_dimensions": ["同期成本风险"],
        })

    if cost_eval.get("actual_cost", 0) > 0 and not (project.initiation_basis or "").strip() and not (project.contract_no or "").strip():
        gaps.append({
            "gap_key": "missing_initiation_basis",
            "severity": "高",
            "field": "正式立项依据",
            "message": "项目已有实际成本发生，但缺少正式立项依据（生效合同/中标通知书/委托函），状态为待核实。",
            "impact_dimensions": ["立项合规", "流程前置"],
        })

    if schedule_eval.get("has_unverified_completions"):
        gaps.append({
            "gap_key": "unverified_milestone_completions",
            "severity": "中",
            "field": "里程碑完成日期与凭据",
            "message": f"存在 {schedule_eval.get('missing_evidence_milestones_count', 0)} 个已标记完成但缺少实际完成日期/凭据的里程碑，不可直接判定进度正常。",
            "impact_dimensions": ["进度风险", "验收凭据"],
        })

    if not cost_eval.get("has_invoice_records") and cost_eval.get("received_amount", 0) == 0 and cost_eval.get("has_contract"):
        gaps.append({
            "gap_key": "missing_invoice_records",
            "severity": "低",
            "field": "开票记录",
            "message": "系统尚无开票记录数据，标记为数据不足（不直接认定未开票）。",
            "impact_dimensions": ["开票流转", "回款归因"],
            "informational": True,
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
