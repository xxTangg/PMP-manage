"""统一风险语义模型、四维正交状态映射、统一证据引用与分类型影响预测适配。"""

from __future__ import annotations

from typing import Any, Dict, List, Optional


# 四维正交枚举（严禁将结论类型、数据质量、核验状态与客观风险状态混为一个确信度枚举）
CONCLUSION_TYPES = ("已确认事实", "规则推导", "趋势预测", "AI 假设")
DATA_QUALITY_LEVELS = ("完整可计算", "部分缺失", "口径冲突", "不可评估")
VERIFICATION_STATUSES = ("未核验", "待补证据", "已核实成立", "已证伪撤回")
OBJECTIVE_RISK_STATUSES = ("风险持续", "风险恶化", "风险缓解", "风险已解除", "经授权接受")
TRACKING_STATUSES = ("未跟进", "跟进中", "已记录措施", "申请豁免")

# 兼容历史 risk_status 文案到标准客观风险状态
_LEGACY_RISK_STATUS_MAP = {
    "经营风险仍存在": "风险持续",
    "整改处理中": "风险持续",
    "待独立复核": "风险持续",
    "经营风险已解除": "风险已解除",
    "经授权接受风险": "经授权接受",
    "经确认属于误判": "风险已解除",
}


def normalize_objective_risk_status(
    raw_status: Optional[str],
    *,
    still_exists: Optional[bool] = None,
    review_conclusion: str = "",
) -> str:
    """将历史或原始风险状态归一化为标准客观风险状态。"""
    raw = str(raw_status or "").strip()
    if raw in OBJECTIVE_RISK_STATUSES:
        return raw
    if raw == "经授权接受风险" or review_conclusion == "授权接受":
        return "经授权接受"
    if still_exists is False:
        return "风险已解除"
    if still_exists is True:
        return "风险持续"
    return _LEGACY_RISK_STATUS_MAP.get(raw, "风险持续")


def infer_tracking_status(case_dict: Dict[str, Any]) -> str:
    """将轻量人工跟进状态与客观风险状态解耦。"""
    ts = str(case_dict.get("tracking_status") or "").strip()
    if ts in TRACKING_STATUSES:
        return ts
    if case_dict.get("review_conclusion") == "授权接受":
        return "申请豁免"
    if case_dict.get("action_plan") or case_dict.get("evidence_note"):
        return "已记录措施"
    if case_dict.get("owner") or case_dict.get("case_status") in ("处理中", "待复核"):
        return "跟进中"
    return "未跟进"


def build_risk_case_semantics(
    case_dict: Dict[str, Any],
    *,
    detail: Optional[Dict[str, Any]] = None,
    verification: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """为正式 RiskCase 生成四维正交语义与统一证据引用。"""
    rule_family = str(case_dict.get("rule_family") or "operating")
    obj_id = str(case_dict.get("object_id") or "")
    category = str(case_dict.get("category") or "")

    # 1) 结论类型
    if rule_family == "promoted_finding":
        conclusion_type = "已确认事实"
    elif "eac" in obj_id or "forecast" in obj_id or "预测" in str(case_dict.get("title") or ""):
        conclusion_type = "趋势预测"
    elif rule_family in ("process_inversion", "operating", "receivable", "cost", "schedule", "inventory"):
        conclusion_type = "规则推导"
    else:
        conclusion_type = "已确认事实"

    # 2) 数据质量
    gaps = (detail or {}).get("data_gaps") or []
    metrics = (detail or {}).get("metrics") or {}
    if metrics.get("overall_alert_level") == "未评估":
        data_quality = "不可评估"
    elif category == "成本风险" and obj_id == "cost:eac_forecast" and not metrics.get("eac_reliable", True):
        data_quality = "部分缺失"
    elif gaps:
        data_quality = "部分缺失"
    else:
        data_quality = "完整可计算"

    # 3) 核验状态
    still_exists = verification.get("still_exists") if isinstance(verification, dict) else None
    rc = str(case_dict.get("review_conclusion") or "")
    if rc == "更正误判":
        verification_status = "已证伪撤回"
    elif still_exists is True or case_dict.get("confirmed_fact"):
        verification_status = "已核实成立"
    elif case_dict.get("missing_evidence"):
        verification_status = "待补证据"
    else:
        verification_status = "未核验"

    # 4) 客观风险状态
    risk_status = normalize_objective_risk_status(
        case_dict.get("risk_status"),
        still_exists=still_exists,
        review_conclusion=rc,
    )

    tracking_status = infer_tracking_status(case_dict)

    evidence_refs: List[Dict[str, Any]] = []
    if case_dict.get("policy_clause"):
        evidence_refs.append({
            "ref_type": "policy_rule",
            "label": "制度依据",
            "value": str(case_dict["policy_clause"]),
        })
    if case_dict.get("stage_key") or case_dict.get("stage_name"):
        evidence_refs.append({
            "ref_type": "process_stage",
            "label": "业务环节",
            "value": f"{case_dict.get('stage_key') or ''} {case_dict.get('stage_name') or ''}".strip(),
        })
    if case_dict.get("business_key"):
        evidence_refs.append({
            "ref_type": "rule_object",
            "label": "规则对象",
            "value": str(case_dict["business_key"]),
            "as_of_date": str(case_dict.get("data_as_of") or case_dict.get("last_seen_date") or ""),
        })
    if isinstance(verification, dict):
        for item in (verification.get("checked_items") or [])[:6]:
            evidence_refs.append({
                "ref_type": "ledger_fact",
                "label": "台账核验项",
                "value": str(item),
            })

    return {
        "is_formal_risk": True,
        "conclusion_type": conclusion_type,
        "data_quality": data_quality,
        "verification_status": verification_status,
        "risk_status": risk_status,
        "tracking_status": tracking_status,
        "evidence_refs": evidence_refs,
    }


def build_proactive_finding_semantics(finding_dict: Dict[str, Any]) -> Dict[str, Any]:
    """为 AI 主动发现（ProactiveFinding）生成四维正交语义，明确区分于正式风险。"""
    status = str(finding_dict.get("status") or "待核实")
    evidence = finding_dict.get("evidence") or []
    conf = str(finding_dict.get("confidence_level") or "中")

    if status == "已撤回" or status == "已忽略":
        verification_status = "已证伪撤回"
    elif status == "已转正式风险":
        verification_status = "已核实成立"
    elif status == "已标注":
        verification_status = "待补证据"
    else:
        verification_status = "未核验"

    data_quality = "完整可计算" if evidence and conf == "高" else ("部分缺失" if evidence else "不可评估")

    return {
        "is_formal_risk": False,
        "conclusion_type": "AI 假设",
        "data_quality": data_quality,
        "verification_status": verification_status,
        "risk_status": None,  # 未晋升为正式风险前不赋予正式风险状态
        "tracking_status": None,
        "graph_role": "cross_object_clue",  # 图谱关联仅作为跨对象线索，不直接作为因果证明
    }


def build_typed_forecast_summary(
    case_dict: Dict[str, Any],
    *,
    detail: Optional[Dict[str, Any]] = None,
    forecast: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """按风险类型路由差异化影响预测机制，严禁强制所有风险采用统一 30/60/90 天外推。"""
    category = str(case_dict.get("category") or "")
    obj_id = str(case_dict.get("object_id") or "")
    bkey = str(case_dict.get("business_key") or "")
    metrics = (detail or {}).get("metrics") or {}
    dims = (forecast or {}).get("dimensions") or {}
    waterline = (forecast or {}).get("waterline") or {}
    domino = (forecast or {}).get("monthly_delay_penalty") or {}
    gaps = (detail or {}).get("data_gaps") or []

    # 1) 数据缺口 / 不可评估：禁止数值外推，输出决策盲区范围
    if metrics.get("overall_alert_level") == "未评估" or "gap:" in obj_id:
        return {
            "mechanism": "blind_spot_scope",
            "mechanism_label": "决策盲区范围评估（非数值外推）",
            "extrapolated": False,
            "headline": f"当前存在 {len(gaps)} 项关键数据缺口，无法进行可靠趋势外推。",
            "indicators": [
                {"label": "合同敞口", "value": f"¥{float(metrics.get('contract_amount') or 0) / 10000:.2f}万"},
                {"label": "缺失项数", "value": f"{len(gaps)} 项"},
            ],
            "unassessable_items": gaps[:5],
        }

    # 2) 流程倒挂与合规风险：非时间序列，输出下游阻断影响面
    if bkey.startswith("inversion:") or category in ("流程倒挂", "流程合规"):
        causal = (detail or {}).get("causal_view") or {}
        chains = causal.get("issue_chains") or []
        stage_key = str(case_dict.get("stage_key") or obj_id)
        matched = next((c for c in chains if c.get("activity") == stage_key), None)
        down_nodes = [
            n for n in ((matched or {}).get("causal_graph") or {}).get("nodes", [])
            if int(n.get("col") or 0) > 0
        ]
        blocked_names = [f"{n.get('activity')} {n.get('name')}" for n in down_nodes[:4]]
        return {
            "mechanism": "downstream_blocker_scope",
            "mechanism_label": "下游流程阻断影响面评估（非时间序列）",
            "extrapolated": False,
            "headline": (
                f"若前置审批/凭据未补齐，将直接阻断下游 {len(down_nodes)} 个业务节点推进。"
                if down_nodes
                else "存在前置流程倒挂，将导致后续验收、决算或审计合规受阻。"
            ),
            "indicators": [
                {"label": "受阻下游节点", "value": "、".join(blocked_names) if blocked_names else "验收/结算/审计合规"},
                {"label": "涉及敞口", "value": case_dict.get("impact_label") or "合规控制项"},
            ],
        }

    # 3) 回款与现金流风险：账龄升档 + 现金缺口推演
    if obj_id.startswith("receivable:") or category == "回款风险":
        dim_cash = dims.get("receivable_cashflow") or {}
        return {
            "mechanism": "aging_and_cash_gap",
            "mechanism_label": "账龄升档与现金流缺口推演",
            "extrapolated": bool(dim_cash.get("extrapolated", True)),
            "headline": dim_cash.get("summary") or "按当前回款节点到期日与逾期账龄推演后续资金占用与升档风险。",
            "indicators": [
                {"label": "30天预计逾期", "value": f"¥{float(dim_cash.get('projected_overdue_30d') or 0) / 10000:.2f}万"},
                {"label": "60天联动资金缺口", "value": f"¥{float(domino.get('linked_cash_gap_60d') or dim_cash.get('projected_cash_gap_60d') or 0) / 10000:.2f}万"},
                {"label": "90天预计逾期", "value": f"¥{float(dim_cash.get('projected_overdue_90d') or 0) / 10000:.2f}万"},
            ],
        }

    # 4) 成本与毛利风险：预算水位 + 盈亏临界月数
    if obj_id.startswith("cost:") or category in ("成本风险", "毛利风险"):
        dim_cost = dims.get("cost_burn") or {}
        extrap = bool(dim_cost.get("extrapolated"))
        m_3 = waterline.get("months_to_3pct_floor")
        m_0 = waterline.get("months_to_loss_0pct")
        return {
            "mechanism": "waterline_and_margin_breach",
            "mechanism_label": "预算水位与盈亏临界测算",
            "extrapolated": extrap,
            "headline": (
                dim_cost.get("summary")
                if extrap
                else "历史成本序列或有效 ETC 不足，暂不做线性燃尽外推，请优先补齐 ETC 与分月台账。"
            ),
            "indicators": [
                {"label": "当前预算水位", "value": f"{waterline.get('budget_waterline_pct') or 0:.1f}%"},
                {"label": "月均燃尽速率", "value": f"¥{float(dim_cost.get('monthly_burn_rate') or 0) / 10000:.2f}万/月" if dim_cost.get("monthly_burn_rate") else "待补数据"},
                {"label": "预计跌破3%底线", "value": f"{m_3:.1f} 个月" if m_3 is not None else "未触及/不可外推"},
                {"label": "预计转亏(0%)", "value": f"{m_0:.1f} 个月" if m_0 is not None else "未触及/不可外推"},
            ],
        }

    # 5) 进度与交付风险：里程碑级联延期与下游回款顺延代价
    if obj_id.startswith("schedule:") or category == "进度风险":
        dim_sched = dims.get("schedule_progress") or {}
        return {
            "mechanism": "milestone_domino_cascade",
            "mechanism_label": "里程碑级联延期与回款顺延代价",
            "extrapolated": bool(dim_sched.get("extrapolated") or domino.get("delayed_receivable_amount")),
            "headline": domino.get("summary") or dim_sched.get("summary") or "关键里程碑延期将联动顺延后续验收与回款节点。",
            "indicators": [
                {"label": "每拖延1月毛利侵蚀", "value": f"{float(domino.get('monthly_margin_erosion_pct') or 0):.2f} pct"},
                {"label": "联动顺延回款额", "value": f"¥{float(domino.get('delayed_receivable_amount') or 0) / 10000:.2f}万"},
            ],
        }

    # 6) 存货与垫资 / 其他专项风险
    actual_cost = float(metrics.get("actual_cost") or 0)
    rec_rev = float(metrics.get("recognized_revenue") or 0)
    unconfirmed = max(0.0, actual_cost - rec_rev)
    return {
        "mechanism": "exposure_snapshot",
        "mechanism_label": "当前风险敞口与持续占用评估",
        "extrapolated": False,
        "headline": "该类风险以当前敞口与业务环节推进为主，不适用统一时间序列外推。",
        "indicators": [
            {"label": "当前风险敞口", "value": case_dict.get("impact_label") or "—"},
            {"label": "未确权存货参考", "value": f"¥{unconfirmed / 10000:.2f}万"},
        ],
    }
