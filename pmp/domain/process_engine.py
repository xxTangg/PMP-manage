"""非阻塞《销售项目管理办法》流程合规与依赖图引擎（Policy Process Engine v1.0）。

核心定位：
- 不替代 OA 审批流，不强阻塞真实业务事实入库；
- 将《销售项目管理办法》（版次1）全生命周期流程图声明式编码为有向依赖图；
- 围绕项目真实事实自动检出：
  1. 流程倒挂（如先干后签、未批先变、决算后新增支出）；
  2. 证据三态（已确认完成 / 确认未完成 / 缺少证据待核实，避免将缺材料误报为未完成）；
  3. 制度时限 SLA（次月 3 日工时、验收后 10 工作日归档、决算后 1 个月归档）；
  4. 确定性硬依赖传导链（区分制度/合同硬依赖 vs 经营现象待核查关联）。
"""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any, Dict, List, Optional, Tuple

from pmp.domain.config import (
    ACCEPTANCE_ARCHIVE_WORKDAYS,
    CHANGE_IMPORTANT_PCT,
    CLOSEOUT_ARCHIVE_MONTHS,
    POLICY_PROCESS_VERSION,
    SEALED_STATUSES,
    TIMESHEET_MONTHLY_DEADLINE_DAY,
)
from pmp.domain.models import (
    BaselinePlan,
    ChangeAndRiskRecord,
    Contract,
    CostAndCashLedger,
    EntityLink,
    EvidenceItem,
    LaborAllocation,
    Project,
    SettlementAndCloseout,
    TimesheetEntry,
)
from pmp.domain.rules import _parse_date, calendar_months_between


# 1. 声明式制度主干生命线节点（1:1 对应《项目管理制度梳理.md》第 1 / 4 / 10 节）
POLICY_LIFECYCLE_STAGES: List[Dict[str, Any]] = [
    {
        "key": "opportunity_initiation",
        "name": "商机识别与立项",
        "order": 1,
        "policy_clause": "第5条、附件3",
        "owner_role": "市场部 / 销售负责人",
        "required_evidence": ["商机立项审批单"],
        "description": "仅授权售前评估与投标准备，不得替代正式立项。",
    },
    {
        "key": "bidding_and_contract",
        "name": "投标评审与合同生效",
        "order": 2,
        "policy_clause": "第5–7条",
        "owner_role": "市场部 / 企管法务部",
        "required_evidence": ["生效合同/中标通知书/委托函"],
        "description": "取得生效合同、中标通知书或委托函；低毛利项目须有专项审批。",
    },
    {
        "key": "confidential_clearance",
        "name": "涉密定密审批与保密方案",
        "order": 3,
        "policy_clause": "第8条、第61条",
        "owner_role": "办公室（保密办）",
        "required_evidence": ["定密审批单", "专项保密方案"],
        "conditional": "confidential_only",
        "description": "涉密项目立项前须通过定密审核并制定保密方案。",
    },
    {
        "key": "formal_initiation",
        "name": "正式立项与基线固化",
        "order": 4,
        "policy_clause": "第7–9条、附件4–7",
        "owner_role": "项目经理 / 项目管理部",
        "required_evidence": ["项目立项申请单", "项目整体实施策划与预算基线"],
        "description": "生成正式项目编号并固化范围、目标成本、里程碑与回款计划基线；先立项后实施。",
    },
    {
        "key": "execution_and_monitoring",
        "name": "执行监控与变更/风险处置",
        "order": 5,
        "policy_clause": "第11–45条、附件8–13/18",
        "owner_role": "项目经理 / 分支机构",
        "required_evidence": ["进度台账", "工时与人工分摊双签表"],
        "description": "持续监控进度、成本、工时、分包借款；变更须先审批后升版基线。",
    },
    {
        "key": "pre_acceptance",
        "name": "内部预验收",
        "order": 6,
        "policy_clause": "第46条",
        "owner_role": "项目经理 / 技术负责人",
        "required_evidence": ["内部预验收确认单"],
        "conditional": "delivery_project",
        "description": "完成交付自检与缺陷整改后履行内部预验收。",
    },
    {
        "key": "final_acceptance",
        "name": "客户正式验收",
        "order": 7,
        "policy_clause": "第46–47条、附件19",
        "owner_role": "项目经理 / 客户方",
        "required_evidence": ["客户正式验收单", "客户满意度反馈表"],
        "description": "取得客户正式验收确认，并在验收后 10 个工作日内归档验收资料。",
    },
    {
        "key": "settlement_revenue_collection",
        "name": "结算、确收与回款跟踪",
        "order": 8,
        "policy_clause": "第36条、第48–49条、附件14–16",
        "owner_role": "项目经理 / 财资部",
        "required_evidence": ["过程结算单/开票与回款凭证"],
        "description": "按合同付款条件办理结算、收入确认、开票与回款催收（1/3/6/9月四档督办）。",
    },
    {
        "key": "final_settlement_and_closeout",
        "name": "项目决算、复盘归档与关闭",
        "order": 9,
        "policy_clause": "第50–53条、附件17",
        "owner_role": "项目经理 / 项目管理部 / 财资部",
        "required_evidence": ["项目成本决算报告", "全套归档清单", "经营复盘报告"],
        "description": "决算后封口不得新增采购/变更；决算后 1 个月内完成归档；全部回款后正常关闭（异常关闭须专项审批）。",
    },
]

# 2. 声明式有向硬依赖边（制度规定的前置门禁关系）
POLICY_PROCESS_EDGES: List[Tuple[str, str, str]] = [
    ("opportunity_initiation", "bidding_and_contract", "第5条：商机立项后开展投标与签约"),
    ("bidding_and_contract", "formal_initiation", "第7条：取得合同/中标/委托依据后方可正式立项"),
    ("confidential_clearance", "formal_initiation", "第8/61条：涉密项目须先定密审核再正式立项"),
    ("formal_initiation", "execution_and_monitoring", "第7条：先立项、后实施（禁止无立项实质性实施或采购）"),
    ("execution_and_monitoring", "pre_acceptance", "第46条：交付完成后进入内部预验收"),
    ("pre_acceptance", "final_acceptance", "第46条：内部预验收通过后提交客户正式验收"),
    ("final_acceptance", "settlement_revenue_collection", "第46/48条：客户验收是确收与验收款回款的前置条件"),
    ("settlement_revenue_collection", "final_settlement_and_closeout", "第50–51条：决算完成后封口，全部回款且归档齐全方可关闭"),
]

# 需要常规工时月报的交付/技术类业务类型
LABOR_INTENSIVE_TYPES = {
    "软件技术类项目",
    "网络安全类项目",
    "咨询服务类项目",
    "系统集成类项目",
    "系统运维项目",
    "定向任务项目",
}

# 需要内部预验收的交付类业务类型
PRE_ACCEPTANCE_TYPES = {
    "软件技术类项目",
    "网络安全类项目",
    "系统集成类项目",
    "算力服务类项目",
    "定向任务项目",
}


def _add_workdays(start_dt: date, workdays: int) -> date:
    """计算自然工作日偏移（跳过周六日）。"""
    cur = start_dt
    added = 0
    while added < workdays:
        cur += timedelta(days=1)
        if cur.weekday() < 5:
            added += 1
    return cur


def _prev_month_str(ref_dt: date) -> str:
    if ref_dt.month == 1:
        return f"{ref_dt.year - 1:04d}-12"
    return f"{ref_dt.year:04d}-{ref_dt.month - 1:02d}"


def _stage_evidences(evidences: List[EvidenceItem], stage_key: str) -> List[EvidenceItem]:
    return [ev for ev in evidences if ev.stage_key == stage_key]


def _resolve_evidence_three_state(
    evidences: List[EvidenceItem],
    fallback_confirmed: bool,
    should_have_occurred: bool,
) -> Tuple[str, str]:
    """返回三态判定：(status, note)
    status ∈ {已确认完成, 确认未完成, 缺少证据待核实, 进行中, 未到期}
    """
    if evidences:
        statuses = {ev.verification_status for ev in evidences}
        if "已确认完成" in statuses:
            return "已确认完成", f"已核验证据 {len(evidences)} 项"
        if "确认未完成" in statuses:
            return "确认未完成", "业务已确认该环节尚未完成"
        return "缺少证据待核实", "已登记待核实记录，尚未补充有效证据"
    if fallback_confirmed:
        return "已确认完成", "依据系统台账/状态记录确认"
    if should_have_occurred:
        return "缺少证据待核实", "已到计划或触发条件，但尚未找到对应证据材料（不直接认定未完成，请核实）"
    return "未到期", "尚未进入该阶段或未到计划节点"


def evaluate_project_process(
    project: Project,
    baseline: Optional[BaselinePlan],
    ledgers: List[CostAndCashLedger],
    changes_risks: List[ChangeAndRiskRecord],
    settlement: Optional[SettlementAndCloseout],
    cost_eval: Dict[str, Any],
    schedule_eval: Dict[str, Any],
    receivable_eval: Dict[str, Any],
    *,
    contracts: Optional[List[Contract]] = None,
    evidences: Optional[List[EvidenceItem]] = None,
    entity_links: Optional[List[EntityLink]] = None,
    timesheets: Optional[List[TimesheetEntry]] = None,
    labor_rows: Optional[List[LaborAllocation]] = None,
    as_of: Optional[date] = None,
) -> Dict[str, Any]:
    """执行非阻塞制度流程合规评估，输出生命线节点、流程倒挂、SLA 遗漏与确定性影响图。"""
    ref_date = as_of or _parse_date(project.data_as_of) or date.today()
    contract_list = list(contracts or [])
    evidence_list = list(evidences or [])
    custom_links = list(entity_links or [])
    ts_list = list(timesheets or [])
    labor_list = list(labor_rows or [])

    # 判断是否存在有效主合同 / 立项依据
    effective_main_contracts = [
        c for c in contract_list if c.contract_type == "主合同" and c.status == "已生效"
    ]
    has_effective_contract = bool(
        effective_main_contracts
        or (project.contract_no or "").strip()
        or project.initiation_basis in ("生效合同", "中标通知书", "委托函")
    )
    has_formal_initiation = bool(
        project.status != "商机筹备" and (project.project_code or "").strip()
    )
    has_substantive_spend = bool(
        float(cost_eval.get("actual_cost", 0.0) or 0.0) > 0.01
        or float(cost_eval.get("cash_outflow_amount", 0.0) or 0.0) > 0.01
        or len(ts_list) > 0
        or len(labor_list) > 0
    )

    inversions: List[Dict[str, Any]] = []
    evidence_gaps: List[Dict[str, Any]] = []
    sla_alerts: List[Dict[str, Any]] = []
    impact_chains: List[Dict[str, Any]] = []

    # ---------------------------------------------------------
    # A. 流程倒挂检出（非阻塞：事实已入库，用制度有向边照出违背）
    # ---------------------------------------------------------
    # A1. 先干后签 / 未正式立项先实施（第 7 条）
    if has_substantive_spend and (not has_effective_contract or not has_formal_initiation):
        incurred = round(
            max(
                float(cost_eval.get("actual_cost", 0.0) or 0.0),
                float(cost_eval.get("cash_outflow_amount", 0.0) or 0.0),
            ),
            2,
        )
        missing_pre = []
        if not has_effective_contract:
            missing_pre.append("未见生效合同/中标通知书/委托函")
        if not has_formal_initiation:
            missing_pre.append(f"尚未正式立项（当前状态「{project.status}」、编号「{project.project_code or '空'}」）")
        chain_steps = [
            "前置缺失：" + "且".join(missing_pre),
            "已发生实质性投入" + (f"（¥{incurred / 10000:,.2f}万）" if incurred > 0 else "（已发生工时投入）"),
            "无法固化正式预算/回款基线，且无法按合同节点申报过程结算与确认收入",
            "形成无合同保障的垫资与亏损敞口风险",
        ]
        inversions.append({
            "inversion_key": "process:work_before_contract",
            "title": "流程倒挂：先干后签 / 未正式立项已发生实质性投入",
            "alert_level": "红",
            "stage_key": "formal_initiation" if has_effective_contract else "bidding_and_contract",
            "policy_clause": "《销售项目管理办法》第7条、第8条",
            "fact": f"项目在{'、'.join(missing_pre)}的情况下，已产生实质性成本/支出 ¥{incurred / 10000:,.2f}万（工时记录 {len(ts_list)} 条）。",
            "impact": "前置法律与立项依据缺失，已投入成本无法按合同结算确收，若最终未签约或压价将直接形成亏损。",
            "impact_amount": incurred,
            "impact_chain": chain_steps,
            "verify_actions": [
                "核实合同签约或委托函审批进展，补录生效合同或立项依据。",
                "评估当前已投入成本的回收敞口，必要时暂停新增外协/采购支出。",
            ],
        })
        impact_chains.append({
            "chain_id": "chain:work_before_contract",
            "trigger": "先干后签 / 未立项先实施",
            "link_kind": "hard_dependency",
            "policy_clause": "第7条",
            "steps": chain_steps,
            "impact_amount": incurred,
        })

    # A2. 变更超 10% 但未完成 OA 会签审批且缺少审批依据（第 11–12 条）
    unapproved_changes = [
        r for r in changes_risks
        if r.record_type == "变更申请"
        and r.change_level in ("重要变更", "重大变更")
        and r.approval_status not in ("已批准", "已驳回")
        and not (r.oa_ref or "").strip()
        and "审批依据：" not in (r.description or "")
    ]
    if unapproved_changes:
        titles = "、".join(r.title for r in unapproved_changes[:2])
        inversions.append({
            "inversion_key": "process:change_missing_oa",
            "title": "流程倒挂：重要/重大变更缺少 OA 会签审批依据",
            "alert_level": "橙",
            "stage_key": "execution_and_monitoring",
            "policy_clause": "《销售项目管理办法》第11条、第12条",
            "fact": f"存在 {len(unapproved_changes)} 项重要/重大变更（{titles}）未关联 OA 审批单号。",
            "impact": "未经会签审批的变更无法作为正式基线升版与补充协议依据，易导致项目范围蔓延与成本失控。",
            "impact_amount": round(sum(abs(r.impact_budget_delta) for r in unapproved_changes), 2),
            "impact_chain": [
                f"重要/重大变更（{titles}）缺少 OA 审批单号",
                "预算与工期基线不得升版",
                "新增投入缺乏合同补充协议支撑，面临结算审减风险",
            ],
            "verify_actions": [
                "核实对应变更是否已在 OA 完成会签并补录 OA 单号。",
                "涉及合同范围或金额调整的，同步跟进签署补充协议。",
            ],
        })

    # A3. 决算封口后新增成本支出或变更（第 50 条）
    if settlement and settlement.settlement_status == "已完成":
        settle_dt = _parse_date(settlement.updated_at) or _parse_date(settlement.closed_at)
        post_spend = [
            l for l in ledgers
            if l.entry_type in ("实际成本", "现金支出")
            and settle_dt is not None
            and (_parse_date(l.occurred_date) or date.min) > settle_dt
        ]
        if post_spend:
            post_amt = round(sum(l.amount for l in post_spend), 2)
            inversions.append({
                "inversion_key": "process:post_settlement_spend",
                "title": "流程倒挂：项目决算后仍出现新增成本或支出",
                "alert_level": "红",
                "stage_key": "final_settlement_and_closeout",
                "policy_clause": "《销售项目管理办法》第50条",
                "fact": f"项目决算已完成，但在决算日后仍记录 {len(post_spend)} 笔成本/支出，合计 ¥{post_amt / 10000:,.2f}万。",
                "impact": "违反决算封口原则，导致决算利润失真或存在跨期挂账。",
                "impact_amount": post_amt,
                "impact_chain": [
                    "项目决算已封口",
                    f"决算后新增支出 ¥{post_amt / 10000:,.2f}万",
                    "需核查是否属跨期补录或违规新增采购",
                ],
                "verify_actions": [
                    "核对上述支出发生时间是否属于决算前遗漏入账，若是则修订决算说明。",
                ],
            })

    # ---------------------------------------------------------
    # B. 计算 9 个主干生命线节点状态（含条件裁剪 + 三态证据）
    # ---------------------------------------------------------
    final_ms_list = [m for m in (schedule_eval.get("milestones") or []) if m.get("is_final_acceptance")]
    final_ms_past_due = any(
        (_parse_date(m.get("planned_end")) or date.max) < ref_date and m.get("status") != "已完成"
        for m in final_ms_list
    )
    final_ms_done = any(m.get("status") == "已完成" for m in final_ms_list)

    stages_output: List[Dict[str, Any]] = []
    for spec in POLICY_LIFECYCLE_STAGES:
        key = spec["key"]
        stage_evs = _stage_evidences(evidence_list, key)

        # 条件适用性裁剪
        applicable = True
        not_applicable_reason = ""
        if spec.get("conditional") == "confidential_only" and not project.is_confidential:
            applicable = False
            not_applicable_reason = "非涉密项目，不适用定密审批环节"
        elif spec.get("conditional") == "delivery_project" and project.business_type not in PRE_ACCEPTANCE_TYPES:
            applicable = False
            not_applicable_reason = f"「{project.business_type}」无强制内部预验收要求"

        if not applicable:
            stages_output.append({
                "key": key,
                "name": spec["name"],
                "order": spec["order"],
                "policy_clause": spec["policy_clause"],
                "owner_role": spec["owner_role"],
                "applicable": False,
                "status": "不适用",
                "status_note": not_applicable_reason,
                "evidences": [],
                "blocking_issues": [],
            })
            continue

        blocking_issues: List[str] = []
        status = "未到期"
        note = ""

        if key == "opportunity_initiation":
            status, note = _resolve_evidence_three_state(
                stage_evs,
                fallback_confirmed=bool(project.opportunity_code or project.status != "商机筹备"),
                should_have_occurred=True,
            )
        elif key == "bidding_and_contract":
            status, note = _resolve_evidence_three_state(
                stage_evs,
                fallback_confirmed=has_effective_contract,
                should_have_occurred=has_substantive_spend or project.status != "商机筹备",
            )
            if has_substantive_spend and not has_effective_contract:
                status = "流程倒挂"
                blocking_issues.append("未见生效合同但已发生实质性成本/工时支出（第7条）")
        elif key == "confidential_clearance":
            status, note = _resolve_evidence_three_state(
                stage_evs,
                fallback_confirmed=bool(project.confidential_approved),
                should_have_occurred=project.status != "商机筹备",
            )
            if project.status != "商机筹备" and not project.confidential_approved and status != "已确认完成":
                blocking_issues.append("涉密项目缺少保密办定密审核确认（第8/61条）")
        elif key == "formal_initiation":
            status, note = _resolve_evidence_three_state(
                stage_evs,
                fallback_confirmed=bool(has_formal_initiation and baseline is not None),
                should_have_occurred=has_substantive_spend or project.status != "商机筹备",
            )
            if has_substantive_spend and not has_formal_initiation:
                status = "流程倒挂"
                blocking_issues.append("未完成正式立项即已发生实施/采购投入（第7条）")
        elif key == "execution_and_monitoring":
            if project.status in ("验收中", "决算中", "已关闭"):
                status, note = "已确认完成", "项目已进入验收/决算阶段"
            elif project.status == "已立项执行":
                status, note = "进行中", "项目处于执行监控阶段"
                if schedule_eval.get("alert_level") in ("橙", "红"):
                    blocking_issues.append(f"进度预警：{schedule_eval.get('label')}")
                if cost_eval.get("actual_cost_alert_level") in ("橙", "红"):
                    blocking_issues.append(f"成本预警：{cost_eval.get('actual_cost_alert_label')}")
            elif project.status == "已终止":
                status, note = "确认未完成", "项目已终止"
            else:
                status, note = ("流程倒挂", "尚在商机筹备却已发生实质性执行投入") if has_substantive_spend else ("未到期", "待正式立项后启动")
        elif key == "pre_acceptance":
            pre_done = bool(settlement and settlement.pre_acceptance_status == "已通过")
            should_pre = project.status in ("验收中", "决算中", "已关闭") or final_ms_past_due
            status, note = _resolve_evidence_three_state(stage_evs, fallback_confirmed=pre_done, should_have_occurred=should_pre)
        elif key == "final_acceptance":
            fin_done = bool(settlement and settlement.final_acceptance_status == "已通过")
            should_fin = project.status in ("决算中", "已关闭") or final_ms_past_due or final_ms_done
            status, note = _resolve_evidence_three_state(stage_evs, fallback_confirmed=fin_done, should_have_occurred=should_fin)
            if status == "缺少证据待核实":
                blocking_issues.append("已过计划终验时间或进入后续阶段，尚未找到客户正式验收材料（请核实是否已完成验收）")
                evidence_gaps.append({
                    "gap_key": "evidence:final_acceptance_missing",
                    "stage_key": key,
                    "title": "客户正式验收缺少核验证据（待核实）",
                    "policy_clause": "《销售项目管理办法》第46条",
                    "fact": "项目已到达终验计划日期或后续阶段，但系统尚未收到经核实的客户验收材料。",
                    "verify_actions": [
                        "向项目经理核实客户正式验收是否已完成；若已完成请补充验收日期与凭证。",
                        "若尚未完成验收，请确认延期原因并评估对尾款回款的影响。",
                    ],
                })
        elif key == "settlement_revenue_collection":
            rec_cleared = bool(
                (settlement and settlement.receivable_cleared)
                or (project.contract_amount > 0 and float(cost_eval.get("received_amount", 0.0) or 0.0) >= project.contract_amount - 0.01)
            )
            if rec_cleared:
                status, note = "已确认完成", "合同回款已全部结清"
            elif float(cost_eval.get("received_amount", 0.0) or 0.0) > 0 or float(cost_eval.get("recognized_revenue", 0.0) or 0.0) > 0 or project.status in ("验收中", "决算中"):
                status, note = "进行中", f"累计确收 ¥{float(cost_eval.get('recognized_revenue', 0.0)) / 10000:,.2f}万 / 实收 ¥{float(cost_eval.get('received_amount', 0.0)) / 10000:,.2f}万"
                if float(receivable_eval.get("total_overdue_amount", 0.0) or 0.0) > 0:
                    blocking_issues.append(f"存在逾期回款 ¥{float(receivable_eval['total_overdue_amount']) / 10000:,.2f}万（{receivable_eval.get('supervision_level')}）")
            else:
                status, note = "未到期", "尚未发生结算或回款"
        elif key == "final_settlement_and_closeout":
            if project.status == "已关闭":
                status, note = "已确认完成", "项目已完成决算并关闭"
            elif settlement and settlement.settlement_status == "已完成":
                status, note = "进行中", "决算已完成，待全部回款与归档后关闭"
                if not settlement.archive_completed:
                    blocking_issues.append("全套项目资料尚未完成归档（第53条）")
            elif project.status == "决算中":
                status, note = "进行中", "项目处于决算审查阶段"
            else:
                status, note = "未到期", "待客户验收完成后启动决算"

        stages_output.append({
            "key": key,
            "name": spec["name"],
            "order": spec["order"],
            "policy_clause": spec["policy_clause"],
            "owner_role": spec["owner_role"],
            "applicable": True,
            "status": status,
            "status_note": note,
            "required_evidence": spec["required_evidence"],
            "evidences": [ev.to_dict() for ev in stage_evs],
            "blocking_issues": blocking_issues,
        })

    # ---------------------------------------------------------
    # C. 制度时限 SLA 主动检出（第 28 / 46 / 53 条）
    # ---------------------------------------------------------
    # C1. 每月 3 日未报上月工时（第 28 条）
    if (
        project.status == "已立项执行"
        and ref_date.day > TIMESHEET_MONTHLY_DEADLINE_DAY
        and (project.business_type in LABOR_INTENSIVE_TYPES or (baseline and baseline.labor_budget > 0))
    ):
        prev_ym = _prev_month_str(ref_date)
        has_prev_ts = any((t.work_date or "").startswith(prev_ym) for t in ts_list)
        has_prev_labor = any(row.allocation_month == prev_ym for row in labor_list)
        start_dt = _parse_date(project.start_date) or _parse_date(project.contract_signed_date)
        started_before_prev = start_dt is None or start_dt.strftime("%Y-%m") <= prev_ym
        if started_before_prev and not has_prev_ts and not has_prev_labor:
            sla_alerts.append({
                "sla_key": "sla:monthly_timesheet_3rd",
                "title": f"制度时限提醒：{prev_ym} 上月工时超每月 3 日未见报送记录",
                "alert_level": "黄",
                "stage_key": "execution_and_monitoring",
                "policy_clause": "《销售项目管理办法》第28条、第31条",
                "fact": f"截至 {ref_date.isoformat()}（已过每月 {TIMESHEET_MONTHLY_DEADLINE_DAY} 日截止日），系统未收到该项目 {prev_ym} 的工时或人工分摊记录。",
                "impact": "若未及时归集上月工时，将影响次月 12 日前人工成本分摊双签与财资部入账，导致项目成本偏低失真。",
                "verify_actions": [
                    f"核实项目成员 {prev_ym} 工时是否已在工时系统填报并经项目经理审核。",
                    "如当月确无人工投入，请注明零投入说明。",
                ],
            })

    # C2. 客户验收通过后 10 个工作日内未归档验收资料（第 46 / 53 条）
    if settlement and settlement.final_acceptance_status == "已通过":
        acc_dt = _parse_date(settlement.final_acceptance_date)
        if acc_dt is not None:
            archive_deadline = _add_workdays(acc_dt, ACCEPTANCE_ARCHIVE_WORKDAYS)
            acc_archived = any(
                item.get("key") == "acceptance_report" and item.get("checked")
                for item in (settlement.archive_checklist or [])
            ) or any(
                ev.stage_key == "final_acceptance" and ev.verification_status == "已确认完成" and (ev.file_ref or "").strip()
                for ev in evidence_list
            )
            if ref_date > archive_deadline and not acc_archived:
                sla_alerts.append({
                    "sla_key": "sla:acceptance_archive_10d",
                    "title": f"制度时限提醒：验收资料超 {ACCEPTANCE_ARCHIVE_WORKDAYS} 个工作日未归档",
                    "alert_level": "黄",
                    "stage_key": "final_acceptance",
                    "policy_clause": "《销售项目管理办法》第46条、第53条",
                    "fact": f"项目于 {acc_dt.isoformat()} 通过客户正式验收，按制度应于 {archive_deadline.isoformat()} 前归档验收资料，当前尚未见归档确认。",
                    "impact": "验收资料归档滞后可能影响财资部收入确认审计底稿与后续回款依据。",
                    "verify_actions": [
                        "核对客户签章版验收单及满意度反馈表是否已归档，并在系统补充归档凭证。",
                    ],
                })

    # C3. 决算完成后 1 个月内未完成全套资料归档（第 53 条）
    if settlement and settlement.settlement_status == "已完成" and not settlement.archive_completed:
        settle_dt = _parse_date(settlement.updated_at) or _parse_date(settlement.final_acceptance_date)
        if settle_dt is not None:
            months_passed, _ = calendar_months_between(settle_dt, ref_date)
            if months_passed >= CLOSEOUT_ARCHIVE_MONTHS:
                sla_alerts.append({
                    "sla_key": "sla:closeout_archive_1m",
                    "title": "制度时限提醒：决算后超 1 个月未完成全套资料归档",
                    "alert_level": "黄",
                    "stage_key": "final_settlement_and_closeout",
                    "policy_clause": "《销售项目管理办法》第53条",
                    "fact": f"项目决算完成后已满 {months_passed} 个自然月，但全套归档清单尚未全部完成。",
                    "impact": "归档未完成将阻断第 51 条项目正常关闭，并影响项目经理资料完整性考核。",
                    "verify_actions": [
                        "按附件归档清单逐项核齐立项、合同、验收、决算与复盘资料。",
                    ],
                })

    # ---------------------------------------------------------
    # D. 确定性影响链与轻量关系图（供 API、AI 与前端 ECharts Graph 复用）
    # ---------------------------------------------------------
    graph_nodes: List[Dict[str, Any]] = [
        {
            "id": f"project:{project.id}",
            "entity_type": "project",
            "label": project.name,
            "status": project.status,
            "meta": {"project_code": project.project_code, "manager": project.project_manager, "branch": project.branch},
        }
    ]
    graph_edges: List[Dict[str, Any]] = []

    # 合同节点
    if contract_list:
        for c in contract_list:
            cid = f"contract:{c.id}"
            graph_nodes.append({
                "id": cid,
                "entity_type": "contract",
                "label": f"{c.contract_type}:{c.contract_no or c.title}",
                "status": c.status,
                "meta": {"amount": c.amount, "signed_date": c.signed_date},
            })
            graph_edges.append({
                "source": f"project:{project.id}",
                "target": cid,
                "rel_type": "governed_by",
                "link_kind": "hard_dependency",
                "ref_clause": "第7条",
            })
    elif (project.contract_no or "").strip():
        cid = f"contract:{project.contract_no}"
        graph_nodes.append({
            "id": cid,
            "entity_type": "contract",
            "label": f"主合同:{project.contract_no}",
            "status": "已生效",
            "meta": {"amount": project.contract_amount, "signed_date": project.contract_signed_date},
        })
        graph_edges.append({
            "source": f"project:{project.id}",
            "target": cid,
            "rel_type": "governed_by",
            "link_kind": "hard_dependency",
            "ref_clause": "第7条",
        })

    # 里程碑与回款前置硬依赖链路
    ms_by_name = {m["name"]: m for m in (schedule_eval.get("milestones") or [])}
    for m in schedule_eval.get("milestones") or []:
        mid = f"milestone:{m['name']}"
        graph_nodes.append({
            "id": mid,
            "entity_type": "milestone",
            "label": m["name"],
            "status": m["status"],
            "alert_level": m.get("alert_level", "蓝"),
            "meta": {"planned_end": m.get("planned_end"), "delay_days": m.get("delay_days", 0)},
        })
        graph_edges.append({
            "source": f"project:{project.id}",
            "target": mid,
            "rel_type": "contains_milestone",
            "link_kind": "hard_dependency",
            "ref_clause": "附件6",
        })

    for pnode in receivable_eval.get("items") or []:
        pid_key = f"payment:{pnode['name']}"
        graph_nodes.append({
            "id": pid_key,
            "entity_type": "payment_node",
            "label": pnode["name"],
            "status": pnode.get("overdue_root_cause") or pnode.get("supervision_level", "正常"),
            "alert_level": pnode.get("alert_level", "蓝"),
            "meta": {
                "planned_date": pnode.get("planned_date"),
                "unpaid_amount": pnode.get("unpaid_amount", 0.0),
                "precondition_milestone": pnode.get("precondition_milestone", ""),
            },
        })
        pre_ms = (pnode.get("precondition_milestone") or "").strip()
        if pre_ms and pre_ms in ms_by_name:
            graph_edges.append({
                "source": f"milestone:{pre_ms}",
                "target": pid_key,
                "rel_type": "precondition_for_payment",
                "link_kind": "hard_dependency",
                "ref_clause": pnode.get("payment_condition") or "合同付款条件",
            })
            if pnode.get("unpaid_amount", 0) > 0 and pnode.get("precondition_status") in ("确认未完成", "缺少证据待核实"):
                impact_chains.append({
                    "chain_id": f"chain:precondition:{pnode['name']}",
                    "trigger": f"里程碑「{pre_ms}」{pnode['precondition_status']}",
                    "link_kind": "hard_dependency",
                    "policy_clause": pnode.get("payment_condition") or "第46/49条",
                    "steps": [
                        f"前置节点「{pre_ms}」状态：{pnode['precondition_status']}",
                        f"合同付款条件未确认（{pnode.get('payment_condition') or '需先完成对应里程碑验收'}）",
                        f"直接影响「{pnode['name']}」预计回款 ¥{float(pnode['unpaid_amount']) / 10000:,.2f}万",
                    ],
                    "impact_amount": float(pnode["unpaid_amount"]),
                })
        else:
            graph_edges.append({
                "source": f"project:{project.id}",
                "target": pid_key,
                "rel_type": "has_payment_plan",
                "link_kind": "hard_dependency",
                "ref_clause": "附件15",
            })

    # 证据节点
    for ev in evidence_list:
        ev_id = f"evidence:{ev.id}"
        graph_nodes.append({
            "id": ev_id,
            "entity_type": "evidence",
            "label": f"{ev.evidence_type}({ev.verification_status})",
            "status": ev.verification_status,
            "meta": {"stage_key": ev.stage_key, "related_milestone": ev.related_milestone, "oa_ref": ev.oa_ref},
        })
        target_node = f"milestone:{ev.related_milestone}" if ev.related_milestone and ev.related_milestone in ms_by_name else f"project:{project.id}"
        graph_edges.append({
            "source": ev_id,
            "target": target_node,
            "rel_type": "verifies",
            "link_kind": "hard_dependency",
            "ref_clause": "过程留痕",
        })

    # 合并手工/AI 确认的自定义关系边
    for link in custom_links:
        graph_edges.append({
            "source": f"{link.src_type}:{link.src_id}",
            "target": f"{link.dst_type}:{link.dst_id}",
            "rel_type": link.rel_type,
            "link_kind": link.link_kind,
            "ref_clause": link.ref_clause,
        })

    return {
        "policy_process_version": POLICY_PROCESS_VERSION,
        "as_of_date": ref_date.isoformat(),
        "stages": stages_output,
        "process_edges": [
            {"source": s, "target": t, "clause": c} for s, t, c in POLICY_PROCESS_EDGES
        ],
        "inversions": inversions,
        "evidence_gaps": evidence_gaps,
        "sla_alerts": sla_alerts,
        "impact_chains": impact_chains,
        "graph": {
            "nodes": graph_nodes,
            "edges": graph_edges,
        },
        "summary": {
            "total_applicable_stages": sum(1 for s in stages_output if s["applicable"]),
            "completed_stages": sum(1 for s in stages_output if s["status"] == "已确认完成"),
            "inversion_count": len(inversions),
            "evidence_gap_count": len(evidence_gaps),
            "sla_alert_count": len(sla_alerts),
        },
    }
