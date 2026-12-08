"""基于项目事实和核实凭据的销售项目生命周期体检。"""

from calendar import monthrange
from collections import Counter
from datetime import date, timedelta
import re

from pmp.domain.config import ACCEPTANCE_ARCHIVE_WORKDAYS, POLICY_PROCESS_VERSION
from pmp.domain.rules import _parse_date, effective_ledgers_for_type, filter_ledgers_as_of, is_final_acceptance

PRE_ACCEPTANCE_TYPES = {"软件技术类项目", "网络安全类项目", "系统集成类项目", "算力服务类项目", "定向任务项目"}
LABOR_INTENSIVE_TYPES = {"软件技术类项目", "网络安全类项目", "咨询服务类项目", "系统集成类项目", "系统运维项目", "定向任务项目"}
TRACKS = {"delivery": "进度与质量", "labor": "工时与四算成本", "subcontract": "分包与借款", "change": "变更"}

_CATALOG = [
    ("opportunity_initiation", "商机立项", "第5条", "销售负责人", "市场部 → 分支机构", [
        ("opportunity", "商机立项审批单", 3),
    ]),
    ("bidding_review", "投标评审", "第5–7条", "销售负责人", "市场部 → 项目管理部、财资部", [
        ("bid_review", "投标评审结论", 0), ("low_margin", "低毛利专项审批", 0),
    ]),
    ("contract_basis", "合同或中标委托依据", "第7条", "销售负责人", "市场部、企管法务部 → 项目管理部", [
        ("contract", "生效合同、中标通知书或委托函", 0),
    ]),
    ("confidential_clearance", "涉密审批", "第8条、第61条", "保密负责人", "分支机构 → 办公室（保密办）", [
        ("classification", "定密审批", 0), ("security_plan", "专项保密方案", 0),
    ]),
    ("formal_initiation", "正式立项", "第7–9条", "项目经理", "分支机构 → 项目管理部、财资部", [
        ("initiation", "项目立项申请单", 4),
    ]),
    ("baseline_freeze", "基线固化", "第9条", "项目经理", "项目管理部 → 分支机构、财资部", [
        ("budget", "项目预算表", 5), ("milestones", "里程碑计划", 6),
        ("execution_plan", "整体实施策划", 7), ("payment_plan", "回款计划", 15),
    ]),
    ("execution_and_monitoring", "执行监控", "第11–45条", "项目经理", "分支机构 → 项目管理部、财资部", [
        ("progress", "周度进度更新", 11, "delivery"), ("monthly_review", "月度经营复核", 0, "delivery"),
        ("quality", "质量检查与缺陷整改", 0, "delivery"),
        ("risk_register", "风险及整改台账", 18, "delivery"), ("incident", "重大事件报告", 20, "delivery"),
        ("cost_plan", "分期成本计划", 8, "labor"), ("timesheet", "工时月报（次月3日）", 12, "labor"),
        ("dual_sign", "项目管理部与经营管理部双签（次月12日）", 9, "labor"), ("actual_cost", "实际成本台账", 13, "labor"),
        ("subcontract", "分包计划及合同", 0, "subcontract"), ("loan", "分包借款冲抵（90天）", 0, "subcontract"),
        ("change_approval", "变更分级审批及基线更新", 10, "change"),
    ]),
    ("pre_acceptance", "内部预验收", "第46条", "技术负责人", "项目组 → 分支机构、项目管理部", [
        ("pre_acceptance", "内部预验收确认单", 0),
    ]),
    ("final_acceptance", "客户正式验收", "第46–47条", "项目经理", "客户 → 分支机构、项目管理部", [
        ("final_acceptance", "客户正式验收单", 0), ("acceptance_archive", "验收资料归档（10个工作日）", 0),
        ("satisfaction", "客户满意度反馈", 19),
    ]),
    ("settlement_revenue_collection", "结算确收回款", "第36、48–49条", "项目经理、财务经办", "分支机构 → 财资部", [
        ("process_settlement", "过程结算单", 16), ("revenue", "确收台账", 14),
        ("receipt", "实际回款台账", 15), ("payment_precondition", "合同付款前置里程碑", 15),
    ]),
    ("final_settlement", "项目决算", "第50条", "项目经理、财务经办", "财资部 → 项目管理部", [
        ("final_account", "项目成本决算报告及完成日", 17), ("settlement_seal", "决算封口", 0),
    ]),
    ("archive_closeout", "复盘归档关闭", "第51–53条", "项目经理", "项目管理部、财资部 → 档案管理", [
        ("full_archive", "全套资料归档（决算后一个月）", 0), ("retrospective", "重大或典型项目复盘", 0),
        ("closeout", "全部回款或异常关闭专项审批", 0),
    ]),
]
POLICY_LIFECYCLE_STAGES = [
    {"key": key, "name": name, "order": number, "policy_clause": clause, "owner_role": owner,
     "handoff_department": handoff, "required_evidence": [item[1] for item in items],
     "checks": [{"key": item[0], "title": item[1], "attachment": item[2] or None,
                 "track": item[3] if len(item) == 4 else ""} for item in items]}
    for number, (key, name, clause, owner, handoff, items) in enumerate(_CATALOG, 1)
]
POLICY_PROCESS_EDGES = [
    (before["key"], after["key"], after["policy_clause"])
    for before, after in zip(POLICY_LIFECYCLE_STAGES, POLICY_LIFECYCLE_STAGES[1:])
]


def _add_workdays(start, days):
    while days:
        start += timedelta(days=1)
        days -= start.weekday() < 5
    return start


def _next_month(day):
    year, month = (day.year + 1, 1) if day.month == 12 else (day.year, day.month + 1)
    return date(year, month, min(day.day, monthrange(year, month)[1]))


def _visible_date(value, cutoff):
    day = _parse_date(value)
    return day if day and day <= cutoff else None


def _earliest(*dates):
    return min((value for value in dates if value), default=None)


def evaluate_project_process(project, baseline, ledgers, changes_risks, settlement, cost_eval, schedule_eval,
                             receivable_eval, *, contracts=None, evidences=None, entity_links=None,
                             timesheets=None, labor_rows=None, process_settlements=None, invoices=None,
                             delivery_signals=None, as_of=None):
    cutoff = as_of or _parse_date(project.data_as_of) or date.today()
    def visible(value):
        return _visible_date(value, cutoff)

    evidence_list = evidences or []
    contract_list = contracts or []
    ts_list = timesheets or []
    labor_list = labor_rows or []
    scoped, _ = filter_ledgers_as_of(ledgers, cutoff)
    effective = {kind: effective_ledgers_for_type(scoped, kind)[0] for kind in {row.entry_type for row in scoped}}
    spending = [row for kind in ("实际成本", "现金支出") for row in effective.get(kind, []) if row.amount > 0]
    verified = {
        ev.check_key: ev for ev in evidence_list
        if ev.check_key and ev.verification_status in ("已确认完成", "确认未完成")
    }

    def confirmed(key):
        return key in verified and verified[key].verification_status == "已确认完成"

    def confirmed_date(key):
        return visible(verified[key].evidence_date) if confirmed(key) else None

    main = [c for c in contract_list if c.contract_type == "主合同" and c.status == "已生效"]
    contract_day = _earliest(confirmed_date("contract"),
                             *(visible(row.effective_date or row.signed_date) for row in main))
    if contract_day is None:
        contract_day = visible(project.contract_signed_date)
    initiation_day = _earliest(visible(project.formal_initiation_date), confirmed_date("initiation"))
    recorded_work = [(row, day) for row in ts_list if row.hours > 0 and (day := visible(row.work_date))]
    start = _earliest(
                      *(_parse_date(row.occurred_date) for row in spending if row.amount_scope == "transaction" and row.date_is_actual),
                      *(day for _, day in recorded_work),
                      *(visible(m.get("actual_start")) for m in schedule_eval.get("milestones", [])))
    accepted = _earliest(visible(settlement.final_acceptance_date) if settlement and settlement.final_acceptance_status == "已通过" else None,
                         confirmed_date("final_acceptance"),
                         *(visible(m.get("actual_end")) for m in schedule_eval.get("milestones", [])
                           if m.get("status") == "已完成" and
                           (m.get("explicit_final_acceptance") or is_final_acceptance(m.get("name", "")))))
    pre_accepted = _earliest(visible(settlement.pre_acceptance_date) if settlement else None,
                             confirmed_date("pre_acceptance"))
    settlement_day = _earliest(visible(settlement.settlement_completed_date) if settlement else None,
                                confirmed_date("final_account"))
    archive_day = _earliest(visible(settlement.archive_completed_date)
                            if settlement and settlement.archive_completed else None, confirmed_date("full_archive"))
    closed = visible(settlement.closed_at) if settlement else None
    has_contract_basis = bool(main or confirmed("contract") or (project.contract_no or "").strip()
                              or project.initiation_basis in ("生效合同", "中标通知书", "委托函"))
    initiated = project.status != "商机筹备" and bool((project.project_code or "").strip())
    current = {"已立项执行": 5, "验收中": 9, "决算中": 11, "已关闭": 12, "已终止": 12}.get(project.status, 1)
    current = max(current, 2 if project.opportunity_code or confirmed("opportunity") else 1,
                  3 if has_contract_basis or confirmed("bid_review") else 1,
                  4 if project.is_confidential and has_contract_basis else 1,
                  5 if initiation_day else 1, 6 if baseline else 1, 7 if start else 1,
                  8 if pre_accepted else 1, 10 if accepted else 1, 12 if settlement_day or closed else 1)
    last_active = _earliest(accepted, settlement_day, closed) or cutoff
    first_active = _earliest(start, initiation_day)
    if first_active is None and baseline and baseline.actual_elapsed_days > 0:
        report_day = visible(baseline.source_meta.get("data_as_of")) or cutoff
        first_active = report_day - timedelta(days=baseline.actual_elapsed_days)
    reports = {}

    def record(key, present=False, *, applicable=True, due=None, violation="", level="橙",
               kind="时限", fact="", clause="", amount=0, pending=False):
        reports[key] = dict(present=present, applicable=applicable, due=due, violation=violation,
                            level=level, kind=kind, fact=fact, clause=clause, amount=amount, pending=pending)

    def sequence(key, present, event, prerequisite, title, clause, *, fact=""):
        violation = ""
        if event and prerequisite and event < prerequisite:
            violation = f"实际投入日 {event} 早于{title}日期 {prerequisite}。"
        elif event and key in verified and not confirmed(key):
            violation = f"实际投入日 {event}，已核实缺少{title}。"
        incurred = max(
            (sum(row.amount for row in spending if row.entry_type == kind) for kind in ("实际成本", "现金支出")),
            default=0,
        )
        record(key, present, violation=violation, level="红", kind="倒挂", clause=clause, amount=incurred, fact=fact)

    record("opportunity", bool(project.opportunity_code))
    record("bid_review", applicable=project.source not in ("内部任务", "内部项目", "定向任务"))
    changes = [row for row in changes_risks if row.record_type == "变更申请"]
    estimated = cost_eval.get("estimated_margin_rate")
    low_margin = project.contract_amount > 0 and (
        (project.bid_budget > 0 and (1 - project.bid_budget / project.contract_amount) * 100 < project.target_margin_rate)
        or (any(row.change_level == "重大变更" for row in changes)
            and estimated is not None and estimated < project.target_margin_rate)
    )
    record("low_margin", bool(project.low_margin_approved), applicable=low_margin)
    sequence("contract", has_contract_basis, start, contract_day, "合同或委托依据", "第7条",
             fact="已登记合同编号/依据，补充签订日后可核查先干后签顺序。" if has_contract_basis and not contract_day else "")
    record("classification", bool(project.confidential_approved), applicable=project.is_confidential)
    record("security_plan", applicable=project.is_confidential)
    sequence("initiation", initiated, start, initiation_day, "正式立项", "第7–8条",
             fact="已登记项目编号，补充正式立项日期后可核查投入顺序。"
             if (initiated or confirmed("initiation")) and not initiation_day else "")
    record("budget", bool(baseline and (baseline.total_target_cost or baseline.cost_items)))
    record("milestones", bool(baseline and baseline.milestones))
    record("execution_plan")
    record("payment_plan", bool(baseline and baseline.payment_plan))

    active = bool(first_active and current >= 7)
    progress_days = [day for m in schedule_eval.get("milestones", []) for name in ("actual_end", "actual_start")
                     if (day := visible(m.get(name)))]
    if baseline:
        progress_days.extend(day for task in baseline.source_meta.get("progress_tasks", [])
                             if (day := visible(task.get("actual_end") or task.get("actual_start"))))
    checked_progress = confirmed_date("progress")
    progress_day = max([day for day in progress_days + [checked_progress] if day and day <= last_active], default=None)
    weekly_due = (progress_day or first_active) + timedelta(days=7) if first_active else None
    record("progress", bool(progress_day), due=weekly_due, pending=not active,
           violation=f"执行期间截至 {last_active}，距最近更新或开工超过 7 天。"
           if weekly_due and last_active > weekly_due else "", clause="第15–17条")

    month_start = cutoff.replace(day=1)
    if last_active < month_start:
        month_start = _next_month(last_active.replace(day=1))
    month_end = month_start - timedelta(days=1)
    period_start = month_end.replace(day=1)
    period = month_end.isoformat()[:7]
    month_active = bool(first_active and first_active <= month_end and first_active <= last_active)
    review_day = confirmed_date("monthly_review")
    reviewed = bool(review_day and review_day >= period_start)
    record("monthly_review", reviewed, due=month_end, pending=not month_active,
           violation=f"{period} 月度复核记录未找到。" if month_active and cutoff > month_end and not reviewed else "")
    risks = [row for row in changes_risks if row.record_type == "风险预警"]
    record("quality", applicable=project.business_type in PRE_ACCEPTANCE_TYPES)
    record("risk_register", bool(risks), applicable=bool(risks or confirmed("risk_register") or
           any(cost_eval.get(key) in ("橙", "红") for key in ("cost_alert_level", "margin_alert_level"))))
    record("incident", applicable=bool(confirmed("incident") or project.custom_fields.get("major_incident")))
    record("cost_plan", bool(baseline and baseline.cost_plan_periods))

    labor_required = project.business_type in LABOR_INTENSIVE_TYPES or bool(ts_list or labor_list)
    period_labor = [row for row in labor_list if row.allocation_month == period]
    timesheet_day = max(
        (min(_parse_date(row.reviewed_at) or _parse_date(row.created_at) or work_day, cutoff)
         for row, work_day in recorded_work if period_start <= work_day <= month_end),
        default=None,
    )
    allocation_rows = [row for row in period_labor if row.source_attachment == 9]
    signed_rows = allocation_rows if all(row.dual_signed for row in allocation_rows) else []
    for key, day, rows in (
        ("timesheet", 3, [row for row in period_labor if row.source_attachment == 12]),
        ("dual_sign", 12, signed_rows),
    ):
        deadline = month_start.replace(day=day)
        submitted = confirmed_date(key)
        if submitted and submitted < period_start:
            submitted = None
        if not submitted and key == "timesheet":
            submitted = timesheet_day
        if not submitted:
            submitted = max((when for row in rows if (when := visible(row.submission_date))), default=None)
        complete = bool(rows or submitted)
        record(key, complete, applicable=labor_required, due=deadline, pending=not month_active, violation=(
            f"{period} 报送时限为 {deadline}，" + (f"实际报送日 {submitted}。" if submitted else "未见报送凭据。")
            if month_active and cutoff > deadline and (not complete or (submitted and submitted > deadline)) else ""
        ))
    record("actual_cost", bool(effective.get("实际成本")))
    subcontract = [row for row in contract_list if row.contract_type == "分包合同"]
    record("subcontract", any(row.status == "已生效" for row in subcontract),
           applicable=bool(subcontract or effective.get("分包借款")
                           or any("外协" in row.category or "分包" in row.category for row in spending)))
    loan = cost_eval.get("subcontract_loan", {})
    record("loan", not loan.get("overdue_90_days"), applicable=bool(effective.get("分包借款")),
           violation="未冲抵分包借款挂账超过 90 天。" if loan.get("overdue_90_days") else "",
           amount=loan.get("outstanding_loan_amount", 0), clause="第27条")
    pending_changes = [row for row in changes if not (row.approval_status in ("已批准", "已驳回") and row.oa_ref)]
    record("change_approval", bool(changes and not pending_changes), applicable=bool(changes),
           fact="；".join(f"{r.title}（{r.change_level or '待定级'}）" for r in pending_changes), clause="第12条")
    pre_required = project.business_type in PRE_ACCEPTANCE_TYPES
    record("pre_acceptance", bool(pre_accepted and settlement and settlement.pre_acceptance_status == "已通过"),
           applicable=pre_required, violation=(
               f"客户正式验收日 {accepted} 早于内部预验收日 {pre_accepted}。"
               if accepted and pre_accepted and accepted < pre_accepted else
               f"客户已于 {accepted} 正式验收，内部预验收已核实未完成。"
               if accepted and "pre_acceptance" in verified and not confirmed("pre_acceptance") else ""
           ), kind="倒挂")
    final_due = _earliest(*(_parse_date(m.get("planned_end")) for m in schedule_eval.get("milestones", [])
                            if m.get("explicit_final_acceptance") or is_final_acceptance(m.get("name", ""))))
    record("final_acceptance", bool(settlement and visible(settlement.final_acceptance_date)
                                   and settlement.final_acceptance_status == "已通过"), due=final_due)

    def archive_check(key, deadline, completed):
        record(key, bool(completed), applicable=bool(deadline), due=deadline, violation=(
            f"归档时限为 {deadline}，" + (f"实际归档日 {completed}。" if completed else "未见归档凭据。")
            if deadline and cutoff > deadline and (not completed or completed > deadline) else ""
        ))

    archive_check("acceptance_archive", _add_workdays(accepted, ACCEPTANCE_ARCHIVE_WORKDAYS) if accepted else None,
                  confirmed_date("acceptance_archive"))
    record("satisfaction", project.satisfaction_score is not None, applicable=bool(accepted))
    payment_plan = baseline.payment_plan if baseline else []
    record("process_settlement", bool(process_settlements), applicable=bool(process_settlements or
           any("结算" in (node.get("payment_condition") or "") for node in payment_plan)))
    record("revenue", bool(effective.get("收入确认")))
    record("receipt", bool(effective.get("回款到账")))
    requirements = [p for p in receivable_eval.get("items", []) if p.get("precondition_milestone") or p.get("payment_condition")]
    blocked = [p for p in requirements if p.get("precondition_status") == "确认未完成"
               and p.get("unpaid_amount", 0) > 0 and (visible(p.get("planned_date")) or current >= 11)]
    missing = [p for p in requirements if p.get("precondition_status") in ("缺少证据待核实", "匹配待核对")]
    record("payment_precondition", bool(requirements and all(p.get("precondition_status") == "已确认完成" for p in requirements)),
           applicable=bool(requirements), fact="；".join(f"{p['name']}：{p.get('precondition_message') or p['precondition_status']}" for p in missing),
           violation="付款前置节点确认未完成：" + "、".join(p["name"] for p in blocked) if blocked else "",
           kind="依赖风险", amount=sum(p["unpaid_amount"] for p in blocked))

    record("final_account", bool(settlement_day), fact="须登记实际决算完成日。" if current >= 11 else "")
    post_spending = [row for row in spending if settlement_day and row.amount_scope == "transaction"
                     and row.date_is_actual and _parse_date(row.occurred_date) > settlement_day]
    post_changes = [row for row in changes if settlement_day and (day := visible(row.occurred_date or row.created_at)) and day > settlement_day]
    post_change_amt = sum(abs(float(r.impact_budget_delta or 0.0)) for r in post_changes)
    record("settlement_seal", not (post_spending or post_changes), applicable=bool(settlement_day),
           violation=f"实际决算日 {settlement_day} 后发生 {len(post_spending)} 笔成本/支出、{len(post_changes)} 项变更。"
           if post_spending or post_changes else "", level="红", kind="倒挂",
           amount=round(sum(row.amount for row in post_spending) + post_change_amt, 2))
    archive_check("full_archive", _next_month(settlement_day) if settlement_day else None, archive_day)
    record("retrospective", bool(settlement and settlement.retrospective_notes), applicable=(
        project.scale_level == "重大" or bool(settlement and settlement.typical_project)
    ))
    collected = bool(settlement and settlement.receivable_cleared) or (
        cost_eval.get("contract_amount", 0) > 0 and cost_eval.get("received_amount", 0) >= cost_eval["contract_amount"]
    )
    record("closeout", bool(settlement_day and collected),
           violation=f"项目于 {closed} 关闭，已有未清应收款依据。"
           if closed and not collected and (any(item["unpaid_amount"] > 0 and item["planned_amount"] is not None
                                               for item in receivable_eval.get("items", []))
                                            or ("closeout" in verified and not confirmed("closeout"))) else "",
           kind="倒挂", level="红")

    policy_signals = _special_warnings(schedule_eval, cost_eval, changes)
    return _result(project, cutoff, current, reports, verified, schedule_eval, receivable_eval,
                   cost_eval, contract_list, evidence_list, entity_links or [], policy_signals,
                   invoices or [], delivery_signals=delivery_signals)


def _special_warnings(schedule, cost, changes):
    ratios = [m["delay_ratio_pct"] for m in schedule.get("milestones", []) if m.get("delay_ratio_pct") is not None]
    if schedule.get("delay_ratio_reliable"):
        ratios.append(schedule["delay_ratio_pct"])
    delay = max(ratios) if ratios else None
    period = cost.get("period_plan", {})
    ratios = [value for key in ("period_plan_variance_pct", "current_period_variance_pct")
              if (value := period.get(key)) is not None]
    overrun = max(ratios) if ratios else None
    return {
        "article12": [{"title": r.title, "level": r.change_level, "approval_status": r.approval_status, "oa_ref": r.oa_ref}
                      for r in changes],
        "article17": {"ratio": delay, "alert_level": next((level for threshold, level in
                      ((75, "红"), (50, "橙"), (25, "黄")) if delay is not None and delay >= threshold), "蓝" if delay is not None else "未评估")},
        "article37": {"ratio": overrun, "alert_level": period.get("alert_level", "未评估")},
    }


def _result(project, cutoff, current, reports, verified, schedule_eval, receivable_eval, cost_eval,
            contract_list, evidence_list, custom_links, policy_signals, invoices=None, delivery_signals=None):
    stages_output, inversions, evidence_gaps, sla_alerts, impact_chains = [], [], [], [], []
    labels = {"green": "已确认完成", "yellow": "缺少证据待核实", "red": "确认未完成", "orange": "规则预警", "gray": "未到期"}
    severity = {"gray": 0, "green": 1, "yellow": 2, "orange": 3, "red": 4}
    dated = {"progress", "timesheet", "dual_sign", "monthly_review", "final_account", "acceptance_archive", "full_archive"}
    for stage in POLICY_LIFECYCLE_STAGES:
        checks = []
        for definition in stage["checks"]:
            key = definition["key"]
            item = reports[key]
            evidence = [ev for ev in evidence_list if ev.stage_key == stage["key"] and ev.check_key == key]
            exceptional = item["violation"] or (key == "pre_acceptance" and stage["order"] <= current
                                                and not item["present"] and key not in verified)
            exception = next((ev for ev in reversed(evidence) if ev.verification_status == "特批豁免" and ev.oa_ref and ev.note), None)
            approved = key in verified and verified[key].verification_status == "已确认完成"
            complete = (item["present"] or (approved and key not in dated)) and (key not in verified or approved)
            due = item["due"]
            if not item["applicable"]:
                color, status = "gray", "不适用"
            elif exceptional and exception:
                color, status = "green", "已报备"
            elif item["violation"]:
                color = "red" if item["level"] == "红" else "orange"
                status = labels[color]
            elif complete:
                color, status = "green", labels["green"]
            elif item["pending"] or (due and cutoff <= due) or (stage["order"] > current and not item["fact"] and due is None):
                color, status = "gray", labels["gray"]
            else:
                color, status = "yellow", labels["yellow"]
            fact = item["violation"] or item["fact"] or (labels["yellow"] if status == "已报备" else status)
            missing = color == "yellow" or (
                color in ("orange", "red") and item["kind"] == "时限"
                and not item["present"] and key != "loan"
            )
            check = {
                **definition, "missing": missing, "stage_key": stage["key"], "color": color, "status": status,
                "applicable": item["applicable"], "due_date": due.isoformat() if due else "",
                "fact": fact, "policy_clause": item["clause"] or stage["policy_clause"],
                "evidences": [ev.to_dict() for ev in evidence], "risk_kind": item["kind"] if item["violation"] else "",
                "exception": exception.to_dict() if status == "已报备" else None,
            }
            checks.append(check)
            if color not in ("yellow", "orange", "red"):
                continue
            issue_title = "决算封口后新增违规支出/变更" if key == "settlement_seal" else definition["title"]
            issue_impact = ("突破第50条决算封口红线，破坏成本决算与绩效考核严肃性" if key == "settlement_seal" else definition["title"])
            issue_actions = (["核查封口后新增支出与变更的审批依据，退回或转入维保/新项目单独核算。"] if key == "settlement_seal" else [f"核实或补充{definition['title']}。"])
            issue = {"stage_key": stage["key"], "check_key": key, "title": issue_title,
                     "policy_clause": check["policy_clause"], "fact": fact,
                     "verify_actions": issue_actions}
            if missing:
                evidence_gaps.append({**issue, "gap_key": f"evidence:{key}"})
            if color == "yellow":
                continue
            issue.update(alert_level=item["level"], impact_amount=item["amount"], impact=issue_impact,
                         impact_chain=[fact], risk_kind=item["kind"])
            if item["kind"] == "时限":
                sla_alerts.append({**issue, "sla_key": f"sla:{key}"})
            else:
                keys = {"contract": "work_before_contract", "initiation": "work_before_initiation",
                        "settlement_seal": "post_settlement_spend"}
                code = keys.get(key, key)
                inversions.append({**issue, "inversion_key": f"process:{code}"})
                if item["kind"] == "倒挂":
                    impact_chains.append({
                        "chain_id": f"chain:{code}", "trigger": definition["title"],
                        "link_kind": "hard_dependency", "blocked": True, "policy_clause": check["policy_clause"],
                        "steps": [fact, *issue["verify_actions"]], "impact_amount": item["amount"],
                    })
        color = max((item["color"] for item in checks), key=severity.get)
        applicable = any(item["applicable"] for item in checks)
        stages_output.append({
            **stage, "checks": checks, "applicable": applicable, "color": color,
            "status": labels[color] if applicable else "不适用",
            "reason": "；".join(c["title"] for c in checks if c["color"] in ("yellow", "orange", "red")),
            "evidences": [ev.to_dict() for ev in evidence_list if ev.stage_key == stage["key"]],
            "missing_count": sum(c["missing"] for c in checks),
            "inversion_count": sum(c["risk_kind"] == "倒挂" and c["color"] in ("orange", "red") for c in checks),
            "tracks": [{"key": track, "name": name, "check_keys": [c["key"] for c in checks if c["track"] == track]}
                       for track, name in TRACKS.items()] if stage["order"] == 7 else [],
        })
    graph = _build_impact_graph(
        project, cutoff, current, schedule_eval, receivable_eval, cost_eval, contract_list, evidence_list,
        {check["key"]: check for stage in stages_output for check in stage["checks"]},
        inversions, custom_links, impact_chains, invoices=invoices or [], delivery_signals=delivery_signals,
    )

    return {
        "policy_process_version": POLICY_PROCESS_VERSION,
        "as_of_date": cutoff.isoformat(),
        "stages": stages_output,
        "current_stage": stages_output[current - 1],
        "prerequisite_missing_count": sum(s["missing_count"] for s in stages_output[:current - 1]),
        "working_days_note": "工作日按周一至周五估算，未采用法定节假日及调休表。",
        "policy_signals": policy_signals,
        "process_edges": [
            {"source": s, "target": t, "clause": c} for s, t, c in POLICY_PROCESS_EDGES
        ],
        "inversions": inversions,
        "evidence_gaps": evidence_gaps,
        "sla_alerts": sla_alerts,
        "impact_chains": impact_chains,
        "graph": graph,
        "summary": {
            "total_applicable_stages": sum(1 for s in stages_output if s["applicable"]),
            "completed_stages": sum(1 for s in stages_output if s["status"] == "已确认完成"),
            "inversion_count": sum(item["risk_kind"] == "倒挂" for item in inversions),
            "evidence_gap_count": len(evidence_gaps),
            "sla_alert_count": len(sla_alerts),
        },
    }


def _infer_payment_milestone(payment, milestones):
    name = re.split(r"[（(]", payment["name"], maxsplit=1)[0].strip()
    condition = payment["payment_condition"]
    candidates = [key for key in milestones if key and (key in name or key in condition)]
    if not candidates and (is_final_acceptance(name + condition) or "正式验收" in name + condition):
        candidates = [key for key, item in milestones.items() if item["is_final_acceptance"]]
    if not candidates and "里程碑款" in name:
        candidates = [key for key, item in milestones.items()
                      if item["is_key"] and not item["is_final_acceptance"] and item["is_delayed"]]
    return candidates[0] if len(candidates) == 1 else None


def _build_impact_graph(project, cutoff, current, schedule, receivable, cost, contracts, evidence,
                        checks, inversions, custom_links, chains, invoices=None, delivery_signals=None):
    nodes, edges = {}, {}
    manager = project.project_manager or "项目经理"
    sales = project.sales_owner or "销售负责人"
    tech = project.tech_owner or manager
    finance = "财资部"
    hard, observed = "hard_dependency", "observed_association"

    def node(key, column, kind, label, status, tone="gray", *, amount=None, clause="", owner=manager,
             action="", fact="", **meta):
        nodes[key] = {
            "id": key, "column": column, "entity_type": kind, "label": label, "status": status, "tone": tone,
            "amount": amount, "policy_clause": clause, "owner": owner, "verify_action": action,
            "fact": fact, "meta": meta,
        }
        return key

    def edge(source, target, relation, label, clause="", *, kind=hard, active=False, note=""):
        if source not in nodes or target not in nodes or nodes[source]["column"] >= nodes[target]["column"]:
            return
        key = (source, target)
        existing = edges.get(key)
        if existing and (existing["link_kind"] == hard or kind == observed):
            return
        edges[key] = {"source": source, "target": target, "rel_type": relation, "label": label,
                      "link_kind": kind, "ref_clause": clause, "active": active, "note": note}

    main = None
    for item in contracts:
        if item.contract_type not in ("主合同", "补充协议"):
            continue
        cid = node(f"contract:{item.id}", 1, "contract", f"{item.contract_type} · {item.contract_no or item.title}",
                   item.status, "green" if item.status == "已生效" else "gray", amount=item.amount,
                   clause="第7条", owner=sales, action="核对合同及补充协议中的交付范围和付款条件。",
                   signed_date=item.signed_date, contract_no=item.contract_no)
        if item.contract_type == "主合同" and item.status == "已生效" and main is None:
            main = cid
    if main is None and not contracts and project.contract_no and (
        not project.contract_signed_date or _visible_date(project.contract_signed_date, cutoff)
    ):
        main = node(f"contract:{project.contract_no}", 1, "contract", f"合同 · {project.contract_no}",
                    "主档已登记", clause="第7条", owner=sales, amount=project.contract_amount,
                    action="核对主合同及付款条件原件。", signed_date=project.contract_signed_date,
                    contract_no=project.contract_no)

    milestones = schedule.get("milestones", [])
    payments = receivable.get("items", [])
    milestone_names = Counter(item["name"].strip() for item in milestones)
    milestone_refs = {item["precondition_milestone"] for item in payments} | {ev.related_milestone for ev in evidence}
    milestone_refs |= {link.src_id for link in custom_links if link.src_type == "milestone"}
    milestone_refs |= {link.dst_id for link in custom_links if link.dst_type == "milestone"}
    by_name = {}
    for index, item in sorted(enumerate(milestones), key=lambda pair: pair[1].get("planned_end") or "9999"):
        name = item["name"].strip()
        if not (item["is_key"] or item["is_final_acceptance"] or item["is_delayed"] or name in milestone_refs):
            continue
        unique = milestone_names[name] == 1
        mid = f"milestone:{name}" if unique else f"milestone:{name}#{index}"
        if unique:
            by_name[name] = item
        delay = item["delay_days"]
        tone = "red" if item["is_delayed"] else "green" if item["status"] == "已完成" else "gray"
        status = f"延期 {delay} 天" if delay > 0 else "进度滞后" if item["is_delayed"] else item["status"]
        clause = "第46条 · 附件6" if item["is_final_acceptance"] else "第17条 · 附件6"
        node(mid, 2, "milestone", name, status, tone, clause=clause, owner=tech,
             action="核对实际交付日期、验收凭证与剩余工作。", planned_end=item["planned_end"],
             actual_end=item["actual_end"], delay_days=delay or None,
             supervision_level=schedule["supervision_owner"] if tone == "red" else "")
        edge(main, mid, "contract_terms", "合同约定", clause)

    terminal = [name for name, item in by_name.items() if item["is_final_acceptance"]]
    acceptance_check = checks["final_acceptance"]
    evidence_tones = {"已确认完成": "green", "确认未完成": "red", "缺少证据待核实": "amber", "特批豁免": "green"}
    latest_evidence = {}
    for ev in evidence:
        related = ev.related_milestone.strip()
        if not related and ev.check_key == "final_acceptance" and len(terminal) == 1:
            related = terminal[0]
        key = (ev.check_key, related)
        prior = latest_evidence.get(key)
        if prior is None or ev.verification_status != "缺少证据待核实" or prior.verification_status == "缺少证据待核实":
            latest_evidence[key] = ev
    for (check_key, related), ev in latest_evidence.items():
        if ev.verification_status == "已确认完成" and ev.check_key not in ("pre_acceptance", "final_acceptance", "acceptance_archive"):
            continue
        if not related and ev.check_key not in ("pre_acceptance", "final_acceptance"):
            continue
        tone = evidence_tones[ev.verification_status]
        clause = checks.get(check_key, {}).get("policy_clause", "第46条")
        eid = node(f"evidence:{ev.id}", 1, "evidence", ev.title or ev.evidence_type, ev.verification_status,
                   tone, clause=clause, owner=tech,
                   action="与责任人复核证据原件及验收结论。", fact=ev.note, oa_ref=ev.oa_ref,
                   evidence_id=ev.id, attachment_name=ev.attachment_name)
        edge(eid, f"milestone:{related}", "acceptance_evidence",
             {"green": "已核验", "amber": "缺证据待核实", "red": "已核验未通过"}[tone],
             clause, kind=observed if tone == "amber" else hard, active=tone == "red")
    if len(terminal) == 1 and acceptance_check["missing"] and not any(
        link["target"] == f"milestone:{terminal[0]}" and link["rel_type"] == "acceptance_evidence" for link in edges.values()
    ):
        eid = node("evidence:final_acceptance", 1, "evidence", "客户正式验收单", "缺证据待核实", "amber",
                   clause=acceptance_check["policy_clause"], owner=tech, fact=acceptance_check["fact"],
                   action="核实客户是否已签章并补充验收凭证。")
        edge(eid, f"milestone:{terminal[0]}", "acceptance_evidence", "缺证据待核实", "第46条", kind=observed)

    payment_names = Counter(item["name"] for item in payments)
    affected_amount = 0
    for index, payment in sorted(enumerate(payments), key=lambda pair: pair[1]["planned_date"] or "9999"):
        name = payment["name"]
        suffix = name if payment_names[name] == 1 else f"{name}#{index}"
        pid = f"payment:{suffix}"
        amount = payment["unpaid_amount"]
        due = _visible_date(payment["planned_date"], cutoff)
        overdue = amount > 0 and payment["overdue_days"] > 0
        explicit = payment["precondition_milestone"]
        status = payment["precondition_status"]
        confirmed_block = (amount > 0 and explicit in by_name and status == "确认未完成"
                           and (due is not None or current >= 11))
        pending = status in ("缺少证据待核实", "匹配待核对")
        inferred = _infer_payment_milestone(payment, by_name) if not explicit else None
        if payment["planned_amount"] is None:
            tone, label = "amber", "金额待核实"
        elif amount <= 0:
            tone, label = "green", "已回款"
        elif confirmed_block:
            tone, label = "red", "前置未完成"
        elif overdue:
            tone, label = "red", f"逾期 {payment['overdue_days']} 天"
        elif pending or inferred:
            tone, label = "amber", "前置待核实"
        else:
            tone, label = "gray", "待回款" if due is not None else "未到期"
        condition = payment["payment_condition"] or "合同付款条件"
        node(pid, 3, "payment_node", name, label, tone, amount=amount if payment["planned_amount"] is not None else None,
             clause="第49条 · 附件15", owner=f"{sales} / {finance}",
             fact=payment["overdue_root_cause"] or payment["precondition_message"],
             action="核对付款条件、开票及到账记录，落实预计回款日期。",
             planned_date=payment["planned_date"], planned_amount=payment["planned_amount"],
             precondition_status=status, payment_condition=payment["payment_condition"],
             supervision_level=payment["supervision_level"] if overdue else "")
        if explicit in by_name:
            edge(f"milestone:{explicit}", pid, "precondition_for_payment", "前置验收条件",
                 "第46、49条 · 附件15", active=confirmed_block, note=condition)
            if amount > 0 and (confirmed_block or pending):
                chains.append({
                    "chain_id": f"chain:precondition:{suffix}", "trigger": f"「{name}」付款前置", "blocked": confirmed_block,
                    "link_kind": hard, "policy_clause": "第46、49条 · 附件15", "impact_amount": amount,
                    "steps": [f"前置节点「{explicit}」{status}", condition,
                              f"待确认回款条件，未收 ¥{amount / 10000:,.2f}万" if not confirmed_block
                              else f"付款前置未达成，未收 ¥{amount / 10000:,.2f}万"],
                })
        elif inferred:
            edge(f"milestone:{inferred}", pid, "possible_payment_precondition", "待核实关联", "附件15",
                 kind=observed, note="根据节点名称和交付状态推测，请以合同付款条件为准。")
        else:
            edge(main, pid, "contract_terms", "合同约定", "第49条 · 附件15")
        if overdue or confirmed_block:
            affected_amount += amount
            oid = node(f"impact:payment:{suffix}", 4, "impact", f"{name} · {'逾期敞口' if overdue else '回款受阻'}",
                       payment["supervision_level"] if overdue else "核实付款条件", "red", amount=amount,
                       clause="第46、49条 · 附件15", owner=f"{sales} / {finance}",
                       action="核对合同付款凭据，明确下一次催收节点。",
                       fact=payment["overdue_root_cause"] or ("前置节点确认未完成。" if confirmed_block else "已到计划回款日，款项未结清。"))
            edge(pid, oid, "payment_exposure", "形成逾期敞口" if overdue else "影响回款", "第49条", active=True)

    # 发票流转卡点节点接入影响图（payment -> invoice_stall -> impact）
    for inv in (invoices or []):
        if getattr(inv, "is_voided", False) or inv.customer_flow_status == "已核销":
            continue
        upd_dt = _visible_date(inv.status_updated_at or inv.invoice_date, cutoff)
        stalled_days = (cutoff - upd_dt).days if upd_dt and cutoff >= upd_dt else 0
        is_stalled = inv.customer_flow_status in ("客户待入账", "客户审批中", "待付款") and stalled_days > 30
        is_blackbox = stalled_days > 15 and (not (inv.customer_recipient or "").strip() or inv.customer_flow_status in ("待确认", "未寄出"))
        if not (is_stalled or is_blackbox):
            continue
        inv_key = f"invoice:{inv.invoice_no or inv.id}"
        tone = "red" if stalled_days >= 60 else "amber"
        lbl = f"发票 {inv.invoice_no or inv.id} · {inv.customer_flow_status}"
        st_text = f"停滞 {stalled_days} 天" if is_stalled else "去向待确认"
        node(inv_key, 3.5, "invoice_stall", lbl, st_text, tone, amount=inv.amount,
             clause="第49条", owner=inv.follow_up_owner or sales,
             action=f"联系客户接收人（{inv.customer_recipient or '待核实'}）疏通审批或入账卡点。",
             fact=f"发票 {inv.invoice_no or inv.id} 处于「{inv.customer_flow_status}」已 {stalled_days} 天。",
             customer_recipient=inv.customer_recipient, customer_flow_status=inv.customer_flow_status,
             stalled_days=stalled_days)
        pm_name = (inv.payment_milestone or "").strip()
        if pm_name and f"payment:{pm_name}" in nodes:
            edge(f"payment:{pm_name}", inv_key, "invoice_tracking", "发票卡点", "第49条", active=is_stalled)
            if f"impact:payment:{pm_name}" in nodes:
                edge(inv_key, f"impact:payment:{pm_name}", "invoice_stall_exposure", "导致回款滞留", "第49条", active=is_stalled)
        elif main:
            edge(main, inv_key, "invoice_tracking", "发票流转", "第49条", active=is_stalled)

    for item in inversions:
        if item["risk_kind"] != "倒挂":
            continue
        code = item["inversion_key"]
        label = {"contract": "先干后签", "initiation": "立项前投入"}.get(item["check_key"], item["title"])
        rid = node(f"risk:{code}", 1, "risk", label, "流程倒挂", "red", clause=item["policy_clause"],
                   action=" ".join(item["verify_actions"]), fact=item["fact"])
        advance = item["check_key"] in ("contract", "initiation")
        oid = node(f"impact:{code}", 4, "impact", "先行投入敞口" if advance else "流程合规风险",
                   "需专项复核", "red", amount=item["impact_amount"] or None, clause=item["policy_clause"],
                   action="核对投入凭据与审批时间，确认责任和处置措施。", fact=item["fact"])
        edge(rid, oid, "process_exposure", "形成垫资风险" if advance else "形成合规风险",
             item["policy_clause"], active=True)

    forecast = cost.get("eac_reliable") and cost.get("has_budget")
    cost_variance = (cost["eac_variance"] if forecast else cost.get("cost_variance", 0)) if cost.get("has_budget") else None
    margin_gap = (round(cost["target_gross_profit"] - cost["estimated_gross_profit"], 2)
                  if cost.get("estimated_gross_profit_reliable") else 0)
    overruns = sorted((item for item in cost.get("cost_structure_variance", []) if item["is_overrun"]),
                      key=lambda item: -item["variance"])
    if overruns or (cost_variance or 0) > 0 or margin_gap > 0:
        level = cost.get("eac_forecast_alert_level") if forecast else cost.get("actual_cost_alert_level")
        tone = "red" if level in ("红", "橙") or cost.get("margin_alert_level") in ("红", "橙") else "amber"
        estimated_profit = cost["estimated_gross_profit"] if cost.get("estimated_gross_profit_reliable") else None
        if estimated_profit is not None and estimated_profit < 0:
            name, amount = ("预计亏损" if cost.get("eac_reliable") else "已发生亏损"), -estimated_profit
        elif margin_gap > 0:
            name, amount = ("预计毛利缺口" if cost.get("eac_reliable") else "毛利缺口"), margin_gap
        elif (cost_variance or 0) > 0:
            name, amount = ("预计成本超支" if forecast else "实际成本超支"), cost_variance
        else:
            name, amount = "分项超支", sum(item["variance"] for item in overruns)
        oid = node("impact:margin", 4, "impact", name, "需专项复核" if tone == "red" else "需复核", tone,
                   amount=amount, clause="第36、37、44条 · 附件5、13", owner=f"{manager} / {finance}",
                   action="核对分项预算、实际成本与剩余完工成本。", cost_variance=cost_variance,
                   estimated_gross_profit=estimated_profit, supervision_level="项目管理部复核")
        for index, item in enumerate(overruns[:2]):
            rid = node(f"risk:cost:{index}", 1, "risk", item["category"], "分项超预算", tone,
                       amount=item["variance"], clause="第37条 · 附件5、13", owner=f"{manager} / {finance}",
                       action="核对该科目预算和已发生费用。", budget=item["budget"], actual=item["actual"])
            edge(rid, oid, "margin_erosion", "侵蚀项目毛利", "第36、37条", active=tone == "red")
        if not overruns and (cost_variance or 0) > 0:
            rid = node("risk:cost", 1, "risk", "完工成本预测" if forecast else "实际成本",
                       "超出预算", tone, amount=cost_variance, clause="第37条", owner=f"{manager} / {finance}",
                       action="核对累计成本和剩余成本预测。")
            edge(rid, oid, "margin_erosion", "侵蚀项目毛利", "第36、37条", active=tone == "red")

    # 交付返工 / 人员高频折损信号节点接入影响图（delivery_signal -> milestone/impact）
    ds = delivery_signals or {}
    if ds.get("resource_churn_or_surge") or ds.get("suspected_rework_or_creep"):
        if "impact:margin" not in nodes:
            node("impact:margin", 4, "impact", "交付成本与毛利侵蚀", "需专项复核", "amber",
                 amount=cost.get("actual_cost") or None, clause="第28–30、37条", owner=f"{manager} / {finance}",
                 action="核查人员流转折损、返工工时与成本水位变化。")
        if ds.get("resource_churn_or_surge"):
            churn_pct = float(ds.get("monthly_churn_rate_pct") or 0.0)
            delta_pct = float(ds.get("monthly_headcount_delta_pct") or 0.0)
            ds_id = node(
                "delivery:churn_surge", 1.5, "delivery_signal",
                f"人员流转折损/突增（流动{churn_pct:.0f}%）",
                "交付异常信号", "amber",
                clause="第28–30、57条", owner=f"{manager} / {tech}",
                action="核查核心骨干流失与应急加人效率，未锁边界前暂停盲目增派人手。",
                fact=f"月度离出率 {churn_pct:.1f}%，人头环比变动 {delta_pct:+.1f}%。",
            )
            edge(ds_id, "impact:margin", "delivery_cost_erosion", "推高人力返工成本", "第28–30条", kind=observed, active=True)
        if ds.get("suspected_rework_or_creep"):
            rw_id = node(
                "delivery:rework_creep", 1.5, "delivery_signal",
                "疑似质量返工 / 范围蔓延",
                "线下循环信号", "red",
                clause="第11–14、18–22条", owner=f"{manager} / {tech}",
                action="对照缺陷单与会议纪要，区分内部质量返工与客户私下增项并及时补签变更。",
                fact="无正式变更而人工/外协连月激增或验收后持续大额修补投入。",
            )
            edge(rw_id, "impact:margin", "rework_cost_erosion", "拉高成本水位侵蚀毛利", "第12、37条", kind=observed, active=True)

    for link in custom_links:
        source = f"{link.src_type}:{link.src_id}"
        target = f"{link.dst_type}:{link.dst_id}"
        relation = {"requires": "要求前置核查", "blocks": "阻塞下游", "triggers": "触发后续核查",
                    "backed_by": "提供核查依据", "impacts": "影响下游"}.get(link.rel_type, "业务依赖")
        if link.dst_type == "payment_node":
            target = f"payment:{link.dst_id}"
        edge(source, target, link.rel_type, relation if link.link_kind == hard else "待核实关联",
             link.ref_clause, kind=link.link_kind, note=link.note)

    return {"nodes": list(nodes.values()), "edges": list(edges.values()), "summary": {
        "blocked_chain_count": sum(chain["blocked"] for chain in chains),
        "pending_link_count": sum(item["link_kind"] == observed for item in edges.values()),
        "affected_receivable": round(affected_amount, 2), "cost_variance": cost_variance,
        "cost_variance_basis": "预计完工" if forecast else "实际发生",
    }}
