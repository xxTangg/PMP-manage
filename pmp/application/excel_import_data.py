"""将制度工作表映射为项目导入数据，并拟定基线候选值。"""

from __future__ import annotations

from pmp.domain.payment_nodes import find_payment_node, payment_node_key

import re
import unicodedata
from collections import defaultdict
from dataclasses import dataclass, field, replace
from datetime import date, timedelta
from typing import Any

from pmp.application.excel_tables import (
    _parse_number, _parse_raw_float, _stat_date, cost_ledger_attachment, labor_attachment,
)
from pmp.domain.config import (
    COST_LEDGER_EVIDENCE, DATED_CUMULATIVE_RECEIPT, HOURS_PER_PERSON_DAY,
    LEDGER_CATEGORIES_BY_TYPE, STANDARD_COST_ITEM_NAMES, UNDATED_RECEIPT, normalize_cost_category,
)
from pmp.domain.models import BaselinePlan, LaborAllocation, Project
from pmp.domain.rules import _parse_date, classify_baseline_change, resize_cost_items


MISSING_PAYMENT_AMOUNT = "附件 15 缺少计划回款金额，请补齐计划应收金额以启用逾期账龄计算。"
SUMMARY_MONEY = (
    "contract_amount", "contract_amount_excl_tax", "bid_budget", "target_cost", "actual_cost",
    "etc_cost", "recognized_revenue", "received_amount", "cash_outflow",
)
SUMMARY_NUMBERS = ("target_margin_rate", "planned_duration_days", "planned_months", "actual_elapsed_days", "satisfaction_score")
SUMMARY_TEXT = ("customer_name", "business_type", "branch", "project_manager", "status", "program_group")


def _text(value: Any) -> str:
    return str(value).strip() if value is not None else ""


def _is_total(name: str) -> bool:
    return any(word in name for word in ("合计", "小计", "总计", "汇总"))


@dataclass
class ProjectImport:
    code: str
    name: str
    summary: dict = field(default_factory=dict)
    budget: dict = field(default_factory=dict)
    plan_budget: dict = field(default_factory=dict)
    cost_periods: dict = field(default_factory=dict)
    period_reports: dict = field(default_factory=dict)
    milestones: dict = field(default_factory=dict)
    progress_tasks: list[dict] = field(default_factory=list)
    labor_rows: list[LaborAllocation] = field(default_factory=list)
    payments: dict = field(default_factory=dict)
    settlements: list = field(default_factory=list)
    ledgers: list = field(default_factory=list)
    contracts: list[dict] = field(default_factory=list)
    invoices: list[dict] = field(default_factory=list)

    def collect_ledgers(self, default_date: str, default_scope: str) -> tuple[list[dict], list[str]]:
        ledgers = [row.copy() for row in self.ledgers]
        messages = []
        # 1) 制度台账（附件 13 成本台账 / 收入确认台账）优先级高于同簿中的重复流水
        authoritative_institutional_kinds = set()
        for row in ledgers:
            if row["role"] == "budget_cost" and (row.get("is_cost_ledger") or COST_LEDGER_EVIDENCE in str(row.get("description") or "")):
                authoritative_institutional_kinds.add(row["entry_type"])
            elif row["role"] == "revenue_ledger":
                authoritative_institutional_kinds.add(row["entry_type"])
        for kind, label in (("实际成本", "成本"), ("收入确认", "确收")):
            if kind in authoritative_institutional_kinds and any(
                row["entry_type"] == kind and row["role"] == "ledger" for row in ledgers
            ):
                messages.append(f"项目「{self.name or self.code}」已忽略重复的{label}流水，采用制度台账口径。")
                ledgers = [row for row in ledgers if not (row["entry_type"] == kind and row["role"] == "ledger")]

        # 2) 当工作簿同时包含截至统计日有效的权威明细流水(role='ledger')与派生汇总表(非附件13的budget_cost / payment_plan)时，
        # 跳过派生汇总表生成的重复台账行；若明细流水仅含晚于统计日的未来记录，则不覆盖历史实收/记录。
        effective_ledger_kinds = {
            row["entry_type"]
            for row in ledgers
            if row["role"] == "ledger"
            and row["entry_type"] not in authoritative_institutional_kinds
            and (
                not str(row.get("occurred_date") or "")
                or not default_date
                or str(row.get("occurred_date") or "") <= default_date
            )
        }
        if effective_ledger_kinds:
            dropped_summary_kinds = sorted({
                row["entry_type"]
                for row in ledgers
                if row["role"] != "ledger" and row["entry_type"] in effective_ledger_kinds
            })
            if dropped_summary_kinds:
                ledgers = [
                    row for row in ledgers
                    if row["role"] == "ledger" or row["entry_type"] not in effective_ledger_kinds
                ]
                messages.append(
                    f"项目「{self.name or self.code}」已优先采用「收支明细流水」作为 {', '.join(dropped_summary_kinds)} 权威事实，跳过派生汇总表重复生成。"
                )
        for name, kind, category in (
            ("actual_cost", "实际成本", "总表汇总成本"),
            ("recognized_revenue", "收入确认", "阶段结算"),
            ("received_amount", "回款到账", "合同回款"),
            ("cash_outflow", "现金支出", "累计现金支出"),
        ):
            if name not in self.summary or any(row["entry_type"] == kind for row in ledgers):
                continue
            if float(self.summary[name] or 0.0) <= 0.0:
                continue
            cutoff = self.summary.get("data_as_of") or default_date
            ledgers.append(_ledger(
                "project_summary", kind, category, self.summary[name], cutoff, cutoff,
                self.summary.get("_source_ref", ""), default_scope,
            ))
        preferred = {
            row["entry_type"] for row in ledgers
            if row["amount_scope"] == "cumulative" and row["role"] == "payment_plan"
        }
        for row in ledgers:
            row.pop("is_cost_ledger", None)
            if row.pop("role", None) == "ledger" and row["entry_type"] in preferred:
                row["amount_scope"] = "transaction"
                row["batch_as_of"] = ""
        return ledgers, messages


def _ledger(role: str, kind: str, category: str, amount: float, day: str, cutoff: str,
            source: str, scope: str, node: str = "", description: str = "", date_is_actual: bool = False,
            service_period: str = "", reconciliation_status: str = "",
            counterparty: str = "", voucher_no: str = "") -> dict:
    return {
        "role": role, "entry_type": kind, "category": category, "amount": amount,
        "occurred_date": day, "batch_as_of": cutoff if scope == "cumulative" else "",
        "amount_scope": scope, "source_ref": source, "payment_milestone": node,
        "description": description, "date_is_actual": date_is_actual,
        "service_period": service_period, "reconciliation_status": reconciliation_status,
        "counterparty": counterparty, "voucher_no": voucher_no,
    }


def _add_amount(totals: dict, key: str, amount: float) -> None:
    totals[key] = round(totals.get(key, 0.0) + amount, 2)


def collect_projects(tables: list[dict], filename: str, data_as_of: str, default_unit: str, scope: str,
                     replaced_cutoff: str = "") -> list[ProjectImport]:
    projects: list[ProjectImport] = []

    def bucket_for(code: str, name: str) -> ProjectImport:
        project = next((item for item in projects if code and item.code == code), None)
        if project is None:
            matches = [item for item in projects if name and item.name == name and not (code and item.code)]
            if len(matches) > 1:
                raise ValueError(f"同批次存在多个项目名称「{name}」，请填写对应的项目编号。")
            project = matches[0] if matches else None
        if project is None and not code and not name:
            if len(projects) > 1:
                raise ValueError("工作表缺少项目编号或名称，无法归属到同簿中的多个项目。")
            project = projects[0] if projects else None
        if project is None:
            project = ProjectImport(code, name)
            projects.append(project)
        project.code = code or project.code
        project.name = name or project.name
        return project

    for table in sorted(tables, key=lambda item: item["role"] != "project_summary"):
        seen_milestones = defaultdict(int)
        role, mapping, meta = table["role"], table["mapping"], table["sheet_meta"]
        if role == "ignore":
            continue
        mul = 10000 if (table["amount_unit"] or default_unit) == "万元" else 1
        records = table["records"]
        if role == "project_summary" and not table["header_row"]:
            records = [(1, {})]
        for row_num, row in records:
            fields = {key: row.get(column) for key, column in mapping.items()}
            if not any(value not in (None, "") for value in fields.values()) and table["header_row"]:
                continue
            code = _text(fields.get("project_code") or meta.get("project_code"))
            name = _text(fields.get("name" if role == "project_summary" else "project_name") or meta.get("project_name"))
            if role == "project_summary" and not (code or name):
                continue
            source = f"{filename} / {table['sheet_name']}!Row {row_num}"
            cutoff = _stat_date(fields.get("data_as_of")) or meta.get("data_as_of") or data_as_of
            if cutoff == replaced_cutoff:
                cutoff = data_as_of
            # 表头级业务信息适用于明细表，明细金额仍按本 Sheet 的单位解释。
            summary_fields = dict(meta)
            if role == "labor_allocation":
                attachment = labor_attachment(mapping)
                month = _stat_date(fields.get("allocation_month") or fields.get("fill_date") or meta.get("allocation_month"))
                if any(_text(fields.get(key)) for key in ("hours", "person_days", "monthly_labor_cost", "allocated_amount")):
                    employee = _text(fields.get("employee_name"))
                    if employee not in ("合计", "总计", "小计"):
                        bucket_for(code, name).labor_rows.append(_labor_row(fields, month or cutoff, attachment, source, mul))
                continue
            if role == "project_summary":
                summary_fields.update({k: v for k, v in fields.items() if v not in ("", None)})
            else:
                identifier = {"budget_cost": "category", "cost_plan": "category", "revenue_ledger": "stage",
                              "process_settlement": "stage_name", "payment_plan": "name", "contracts": "contract_no",
                              "invoice_tracking": "invoice_no"}.get(role)
                if identifier:
                    label = _text(fields.get(identifier))
                    if not label or _is_total(label):
                        continue
                if role == "milestones" and not any(fields.get(key) for key in ("task_name", "name", "stage")):
                    continue
                if role == "ledger" and _parse_number(fields.get("amount"), mul) is None:
                    continue
            project = bucket_for(code, name)
            profile = {} if role != "project_summary" else project.summary
            for key in SUMMARY_TEXT:
                if _text(summary_fields.get(key)):
                    profile[key] = _text(summary_fields[key])
            for key in ("contract_signed_date", "formal_initiation_date", "start_date", "end_date"):
                if day := _stat_date(summary_fields.get(key)):
                    profile[key] = day
            for key in SUMMARY_MONEY:
                if (value := _parse_number(summary_fields.get(key), mul)) is not None:
                    profile[key] = value
            for key in SUMMARY_NUMBERS:
                if (value := _parse_raw_float(summary_fields.get(key))) is not None:
                    profile[key] = value
            if role == "project_summary":
                project.summary.update({"_source_ref": source, "data_as_of": cutoff})
                continue
            for key, value in profile.items():
                project.summary.setdefault(key, value)
            if role == "contracts" and not fields.get("contract_type") and "补充协议" in table["sheet_name"]:
                fields["contract_type"] = "补充协议"
            is_cost_ledger = role == "budget_cost" and cost_ledger_attachment(mapping, table["sheet_name"])
            if role == "milestones" and "task_name" not in fields:
                milestone = (id(project), _text(fields.get("name") or fields.get("stage")))
                seen_milestones[milestone] += 1
                fields["occurrence"] = seen_milestones[milestone]
            _collect_detail(project, role, fields, source, cutoff, scope, mul, is_cost_ledger)
    for project in projects:
        if not (project.code or project.name):
            raise ValueError("表格缺少项目编号或名称，请补充归属后重试。")
    return projects


def _labor_row(fields: dict, day: str, attachment: int, source: str, multiplier: int) -> LaborAllocation:
    usage = _text(fields.get("staff_type"))
    staff_type = "劳务外包" if any(tag in usage for tag in ("外包", "派遣", "外聘")) else "自有人员"
    hours = _parse_raw_float(fields.get("hours")) or 0.0
    person_days = _parse_raw_float(fields.get("person_days"))
    ratio = _parse_raw_float(fields.get("allocation_ratio_pct"))
    monthly_labor_cost = _parse_number(fields.get("monthly_labor_cost"), multiplier)
    allocated = _parse_number(fields.get("allocated_amount"), multiplier)
    if attachment == 9 and allocated is None and monthly_labor_cost is not None and ratio is not None:
        allocated = round(monthly_labor_cost * ratio / 100, 2)
    return LaborAllocation(
        allocation_month=day[:7], source_attachment=attachment,
        employee_name=_text(fields.get("employee_name")) or "汇总", role_name=_text(fields.get("role_name")),
        staff_type=staff_type, hours=hours, person_days=person_days if person_days is not None else hours / HOURS_PER_PERSON_DAY,
        monthly_labor_cost=monthly_labor_cost or 0.0, allocation_ratio_pct=ratio or 0.0,
        allocated_amount=allocated or 0.0,
        dual_signed=_text(fields.get("dual_signed")).lower() in ("是", "1", "true", "双签", "已双签", "已完成", "已完成双签"),
        source_ref=source, submission_date=_stat_date(fields.get("submission_date")),
    )


def _collect_detail(project: ProjectImport, role: str, fields: dict, source: str, cutoff: str,
                    scope: str, multiplier: int, is_cost_ledger: bool) -> None:
    def text(key: str) -> str:
        return _text(fields.get(key))

    def money(key: str) -> float | None:
        return _parse_number(fields.get(key), multiplier)

    def day(key: str) -> str:
        return _stat_date(fields.get(key))

    accounting_status = {
        "已入账": "财务已入账", "财务已入账": "财务已入账",
        "已发生未入账": "已发生未入账", "已结算未入账": "已结算未入账", "暂估": "暂估",
    }.get(text("accounting_status"), "")
    if text("accounting_status") and not accounting_status:
        raise ValueError(f"{source} 无法识别入账状态「{text('accounting_status')}」。")

    raw_sp = text("service_period")
    sp_day = _stat_date(raw_sp)
    service_period = sp_day[:7] if (sp_day and not re.match(r"^\d{4}-Q[1-4]$", raw_sp, re.I)) else raw_sp
    reconciliation_status = text("reconciliation_status")

    def add_ledger(*args, is_cost_ledger_flag: bool = False, **kwargs):
        kwargs.setdefault("service_period", service_period)
        kwargs.setdefault("reconciliation_status", reconciliation_status)
        entry = {
            **_ledger(*args, **kwargs),
            "accounting_status": accounting_status,
            "contract_no": text("contract_no"),
        }
        if is_cost_ledger_flag:
            entry["is_cost_ledger"] = True
        project.ledgers.append(entry)

    if role == "invoice_tracking":
        raw_flow = text("customer_flow_status")
        flow_status = {
            "客户财务排款中": "待付款", "排款中": "待付款", "待排款": "待付款",
            "已寄送未确认": "待确认", "已寄出未确认": "待确认",
            "客户财务待入账": "客户待入账", "待入账": "客户待入账",
            "审批中": "客户审批中", "已收款": "已核销", "已回款": "已核销",
        }.get(raw_flow, raw_flow or "待确认")
        project.invoices.append({
            "invoice_no": text("invoice_no"),
            "payment_milestone": text("payment_milestone"),
            "invoice_date": day("invoice_date") or cutoff,
            "amount": money("amount") or 0.0,
            "customer_recipient": text("customer_recipient"),
            "customer_flow_status": flow_status,
            "follow_up_owner": text("follow_up_owner"),
            "status_updated_at": day("status_updated_at") or cutoff,
            "note": text("note"),
            "source_ref": source,
        })
        return

    if role == "contracts":
        contract_type = text("contract_type") or "主合同"
        if contract_type not in ("主合同", "补充协议", "分包合同"):
            raise ValueError(f"{source} 无法识别合同类型「{contract_type}」。")
        project.contracts.append({
            "contract_no": text("contract_no"), "contract_type": contract_type, "title": text("title"),
            "counterparty": text("counterparty"), "amount": money("amount") or 0.0,
            "amount_excl_tax": money("amount_excl_tax") or 0.0, "signed_date": day("signed_date"),
            "effective_date": day("effective_date"), "status": text("status") or "已生效",
            "payment_terms_summary": text("payment_terms_summary"), "oa_ref": text("oa_ref"), "source_ref": source,
        })
        return

    if role in ("budget_cost", "cost_plan"):
        category, summary = normalize_cost_category(text("category"))
        if summary or category in ("直接成本", "间接成本", "其他费用") or not category:
            return
        if role == "cost_plan":
            if category not in STANDARD_COST_ITEM_NAMES:
                return
            if (target := money("target_cost")) is not None:
                _add_amount(project.plan_budget, category, target)
            for key in fields:
                if key in ("category", "project_code", "project_name", "target_cost") or (amount := money(key)) is None:
                    continue
                plan = project.cost_periods.setdefault(key, {"total": 0.0, "items": {}})
                _add_amount(plan["items"], category, amount)
                _add_amount(plan, "total", amount)
            return
        if category in STANDARD_COST_ITEM_NAMES and (budget := money("budget_amount")) is not None:
            _add_amount(project.budget, category, budget)
        for key, entry_scope in (("cumulative_actual_amount", "cumulative"), ("period_actual_amount", "period"),
                                 ("actual_amount", "cumulative" if scope == "transaction" else scope)):
            if (amount := money(key)) is not None:
                add_ledger(
                    role, "实际成本", category, amount, day("occurred_date") or cutoff, cutoff, source, entry_scope,
                    description=COST_LEDGER_EVIDENCE if is_cost_ledger else "", date_is_actual=bool(day("occurred_date")),
                    is_cost_ledger_flag=is_cost_ledger,
                )
                break
        for key, label in (("period_plan_amount", "planned"), ("period_actual_amount", "actual")):
            if (amount := money(key)) is not None:
                report = project.period_reports.setdefault(cutoff, {"data_as_of": cutoff})
                _add_amount(report, label, amount)
        return

    if role == "ledger":
        kind = text("entry_type") or "实际成本"
        if kind not in LEDGER_CATEGORIES_BY_TYPE:
            raise ValueError(f"{source} 的台账类型「{kind}」无法识别。")
        category = text("category") or "其他"
        if kind == "实际成本":
            category, summary = normalize_cost_category(category)
            if summary:
                return
        raw_scope = text("amount_scope").lower()
        explicit_scope = {
            "cumulative": "cumulative", "累计": "cumulative", "累计发生额": "cumulative",
            "period": "period", "本期": "period", "当期": "period",
            "transaction": "transaction", "逐笔": "transaction", "流水": "transaction", "逐笔流水": "transaction",
        }.get(raw_scope, "")
        entry_scope = "transaction" if kind in ("分包借款", "借款冲抵") else (explicit_scope or scope)
        description = text("description")
        occurred_date = day("occurred_date")
        if kind == "回款到账" and not description:
            marker = UNDATED_RECEIPT if not occurred_date else DATED_CUMULATIVE_RECEIPT if entry_scope == "cumulative" else ""
            description = marker
        elif kind == "回款到账" and description:
            if not occurred_date and UNDATED_RECEIPT not in description:
                description = f"{UNDATED_RECEIPT} {description}"
            elif occurred_date and entry_scope == "cumulative" and DATED_CUMULATIVE_RECEIPT not in description:
                description = f"{DATED_CUMULATIVE_RECEIPT} {description}"
        add_ledger(role, kind, category, money("amount"), occurred_date or cutoff,
                   cutoff, source, entry_scope, text("payment_milestone"), description, bool(occurred_date),
                   counterparty=text("counterparty"), voucher_no=text("voucher_no"))
        return

    if role == "milestones":
        if "task_name" in fields:
            if not text("task_name"):
                return
            node = {"task_name": text("task_name")}
            project.progress_tasks.append(node)
        else:
            name = text("name") or text("stage")
            node = project.milestones.setdefault((name, fields["occurrence"]), {"name": name})
        for key in ("stage", "owner", "status"):
            if text(key):
                node[key] = text(key)
        for key in ("planned_start", "planned_end", "actual_start", "actual_end"):
            if day(key):
                node[key] = day(key)
        for key in ("planned_days", "progress_pct", "planned_person_days"):
            if (number := _parse_raw_float(fields.get(key))) is not None:
                node[key] = number
        for key in ("is_key", "is_final_acceptance"):
            if text(key):
                node[key] = text(key).lower() not in ("否", "0", "false", "n")
        if node.get("actual_end") and not text("status"):
            node["status"] = "已完成"
        node["source_ref"] = source
        return

    if role == "payment_plan":
        name = text("name")
        contract_no = text("contract_no")
        explicit_id = text("payment_node_id")
        key = payment_node_key({"name": name, "contract_no": contract_no, "id": explicit_id})
        node = project.payments.setdefault(key, {"name": name, "contract_no": contract_no})
        if explicit_id:
            node["id"] = explicit_id
        for key in ("overdue_reason", "collection_measures", "payment_status", "payment_condition", "precondition_milestone", "contract_no"):
            if key in fields:
                node[key] = text(key)
        for key in ("planned_date", "invoice_date", "received_date"):
            if day(key):
                node[key] = day(key)
        for key, output in (("amount", "amount"), ("invoiced_amount", "invoiced_amount"),
                            ("received_amount", "actual_received")):
            if (amount := money(key)) is not None:
                node[output] = amount
        if "invoiced_amount" in fields and "amount" not in node:
            node["attachment_15"] = True
        node_key = key
        for key, kind, category, date_key in (
            ("received_amount", "回款到账", "合同回款", "received_date"),
            ("invoiced_amount", "开票记录", "合同开票", "invoice_date"),
        ):
            if (amount := money(key)) is not None:
                add_ledger(role, kind, category, amount, day(date_key) or cutoff,
                                               cutoff, source, "cumulative", node_key if (contract_no or explicit_id) else name,
                                               DATED_CUMULATIVE_RECEIPT if kind == "回款到账" and day(date_key) else "",
                                               bool(day(date_key)))
        node["source_ref"] = source
        return

    if role == "revenue_ledger":
        stage = text("stage")
        if (amount := money("contract_item_amount")) is not None:
            contract_no = text("contract_no")
            node = find_payment_node(project.payments.values(), stage, contract_no)
            if node is None:
                key = payment_node_key({"name": stage, "contract_no": contract_no})
                node = project.payments.setdefault(key, {"name": stage, "contract_no": contract_no})
            node["contract_node_amount"] = amount
        cumulative = money("cumulative_recognized")
        amount = cumulative if cumulative is not None else money("period_recognized")
        if amount is not None:
            details = [text("recognition_method"), text("recognition_pct"), text("remark")]
            add_ledger(role, "收入确认", "阶段结算", amount, cutoff, cutoff, source,
                                           "cumulative" if cumulative is not None else "period", stage,
                                           " / ".join(item for item in details if item))
        return

    if role == "process_settlement":
        submitted = money("submitted_amount")
        approved = money("approved_amount")
        deducted = money("deducted_amount")
        if submitted is None and approved is None and deducted is None:
            return
        project.settlements.append({
            "stage_name": text("stage_name"), "settlement_period": text("settlement_period"),
            "submitted_amount": submitted or 0.0, "approved_amount": approved or 0.0,
            "deducted_amount": deducted if deducted is not None else round(max(0, (submitted or 0) - (approved or 0)), 2),
            "settlement_date": day("settlement_date") or cutoff, "remark": text("remark"), "source_ref": source,
        })


def proposed_baseline(
    data: ProjectImport, current: BaselinePlan | None, project_id: int, source_meta: dict,
) -> BaselinePlan:
    initial = current or BaselinePlan(None, project_id, 0, True, 0, 0, 0, 0, 0, 0, 0, 0)
    summary = data.summary
    budget = data.budget or data.plan_budget
    target = round(sum(budget.values()), 2) if budget else summary.get("target_cost", initial.total_target_cost)
    if not budget:
        budget = resize_cost_items(initial.cost_items, target) if target != initial.total_target_cost else initial.cost_items
    days = initial.planned_duration_days
    if "planned_duration_days" in summary:
        days = int(summary["planned_duration_days"])
    else:
        start, end = (_parse_date(summary.get(key)) for key in ("start_date", "end_date"))
        if start and end and end >= start:
            days = (end - start).days + 1
        elif "planned_months" in summary:
            days = round(summary["planned_months"] * 30)

    def merge(old: list[dict], new: dict, count_names: bool = False) -> list[dict]:
        counts = defaultdict(int)
        nodes = {}
        for node in old:
            name = node["name"]
            counts[name] += 1
            nodes[(name, counts[name]) if count_names else name] = node
        for name, updates in new.items():
            previous = nodes.get(name, {})
            if updates.get("attachment_15") and previous.get("amount") is not None:
                updates = {key: value for key, value in updates.items() if key != "planned_date"}
            nodes[name] = {**previous, **updates}
        return list(nodes.values())

    payment_nodes = {payment_node_key(node): node for node in initial.payment_plan}
    for updates in data.payments.values():
        prior = find_payment_node(payment_nodes.values(), updates.get("id") or updates["name"],
                                  updates.get("contract_no", ""))
        key = payment_node_key(prior or updates)
        if prior and updates.get("attachment_15") and prior.get("amount") is not None:
            updates = {field: value for field, value in updates.items() if field != "planned_date"}
        payment_nodes[key] = {**(prior or {}), **updates, "id": key}

    reports = dict(initial.source_meta.get("period_cost_reports", {}))
    for day, report in sorted(data.period_reports.items()):
        month = day[:7]
        if day >= reports.get(month, {}).get("data_as_of", ""):
            reports[month] = report
    return replace(
        initial, total_target_cost=target, cost_items=budget, planned_duration_days=days,
        actual_elapsed_days=int(summary.get("actual_elapsed_days", initial.actual_elapsed_days)),
        etc_cost=summary.get("etc_cost", initial.etc_cost),
        cost_plan_periods=data.cost_periods or initial.cost_plan_periods,
        milestones=merge(initial.milestones, data.milestones, count_names=True),
        payment_plan=list(payment_nodes.values()),
        source_meta={**initial.source_meta, **source_meta, "period_cost_reports": reports},
    )


def _stage_key(value: str) -> str:
    name = re.sub(r"\s+", "", unicodedata.normalize("NFKC", value))
    name = re.sub(r"^(?:阶段)?[一二三四五六七八九十\d]+[.、:\-]+", "", name)
    return re.sub(r"(?:阶段|里程碑)+$", "", name).casefold()


def task_assignment_key(task: dict) -> str:
    return f"{task['source_ref']} / {task.get('stage', '')} / {task['task_name']}"


def align_progress_tasks_to_milestones(milestones: list[dict], tasks: list[dict], as_of: date,
                                       choices: dict[str, str]) -> tuple[list[dict], list[dict], list[dict]]:
    """同用一份对齐结果生成预览、父节点执行态和未归属清单。"""
    names = {node["name"]: node for node in milestones}
    keys = {
        name: {_stage_key(value) for value in (name, node.get("stage", "")) if _stage_key(value)}
        for name, node in names.items()
    }
    window_tolerance = timedelta(days=3)
    windows = {
        name: (_parse_date(node.get("planned_start")), _parse_date(node.get("planned_end")))
        for name, node in names.items()
    }
    assigned = defaultdict(list)
    previews = []
    unaligned = []
    for original in tasks:
        task = dict(original)
        assignment_key = task_assignment_key(task)
        if assignment_key in choices:
            task["manual_milestone"] = choices[assignment_key]
        if "manual_milestone" in task:
            target = task["manual_milestone"]
            if target and target not in names and assignment_key in choices:
                raise ValueError(f"任务「{task['task_name']}」指定的里程碑不属于该项目。")
            target = target if target in names else ""
            method = "人工确认"
        else:
            stage = _stage_key(task.get("stage", ""))
            exact = [name for name, aliases in keys.items() if stage in aliases]
            includes = [
                name for name, aliases in keys.items() if len(stage) >= 2
                and any(len(alias) >= 2 and (alias in stage or stage in alias) for alias in aliases)
            ]
            candidates = exact or includes
            method = "阶段名称"
            if not candidates:
                start, end = (_parse_date(task.get(key)) for key in ("planned_start", "planned_end"))
                if start and end and start <= end:
                    candidates = [name for name, (left, right) in windows.items()
                                  if left and right and left - window_tolerance <= start <= end <= right + window_tolerance]
                method = "时间窗口推荐"
            target = candidates[0] if len(candidates) == 1 else ""
        task["alignment"] = method if target else "待归属"
        if target:
            assigned[target].append(task)
        else:
            unaligned.append(task)
        previews.append({
            "key": assignment_key, "task_name": task["task_name"], "stage": task.get("stage", ""),
            "planned_start": task.get("planned_start", ""), "planned_end": task.get("planned_end", ""),
            "source_ref": task["source_ref"], "suggested_milestone": target, "alignment": task["alignment"],
            "milestones": list(names),
        })

    def duration(task: dict) -> float:
        if task.get("planned_days", 0) > 0:
            return task["planned_days"]
        start, end = (_parse_date(task.get(key)) for key in ("planned_start", "planned_end"))
        return (end - start).days + 1 if start and end and start <= end else 0

    merged = []
    for name, node in names.items():
        related = assigned[name]
        if not related:
            if node.get("tasks"):
                node = {**node, "tasks": [], "progress_pct": 0, "actual_start": "", "actual_end": "", "status": "未开始"}
            merged.append(node)
            continue
        complete = [task.get("status") == "已完成" or task.get("progress_pct", 0) >= 100 for task in related]
        progress = [100 if done else task.get("progress_pct", 0) for task, done in zip(related, complete)]
        weights = [duration(task) for task in related]
        average = (sum(pct * days for pct, days in zip(progress, weights)) / sum(weights)
                   if all(weights) else sum(progress) / len(progress))
        actual_start = min((task["actual_start"] for task in related if task.get("actual_start")), default="")
        actual_end = max((task["actual_end"] for task in related if task.get("actual_end")), default="") if all(complete) else ""
        started = actual_start or any(progress) or any(task.get("status") == "进行中" for task in related)
        late = (node.get("planned_end") or "") < as_of.isoformat() if node.get("planned_end") else False
        status = "已完成" if all(complete) else "已滞后" if late else "进行中" if started else "未开始"
        merged.append({
            **node, "tasks": related, "progress_pct": round(average, 1),
            "actual_start": actual_start, "actual_end": actual_end, "status": status,
        })
    return merged, unaligned, previews


def consolidate_progress_tasks(candidate: BaselinePlan, imported_tasks: list[dict], as_of: date,
                               choices: dict[str, str] | None = None) -> tuple[BaselinePlan, list[dict]]:
    def key(task: dict) -> tuple[str, str, str]:
        return (_stage_key(task.get("stage", "")), _text(task["task_name"]).casefold(), _text(task.get("owner")))

    prior_tasks = {
        key(task): task
        for task in [*candidate.source_meta.get("unaligned_tasks", []),
                     *(task for node in candidate.milestones for task in node.get("tasks", []))]
    }
    for task in imported_tasks:
        previous = prior_tasks.get(key(task), {})
        # 用户明确确认的归属随同一个任务保留，最新填报值替换执行态。
        prior_tasks[key(task)] = ({**task, "manual_milestone": previous["manual_milestone"]}
                                  if "manual_milestone" in previous else task)
    if not prior_tasks:
        return candidate, []
    milestones, unaligned, previews = align_progress_tasks_to_milestones(
        candidate.milestones, list(prior_tasks.values()), as_of, choices or {},
    )
    result = replace(candidate, milestones=milestones, source_meta={**candidate.source_meta, "unaligned_tasks": unaligned})
    incoming = {task_assignment_key(task) for task in imported_tasks}
    return result, [preview for preview in previews if preview["key"] in incoming]


MILESTONE_PLAN_FIELDS = ("planned_start", "planned_end", "planned_days", "planned_person_days", "is_key", "is_final_acceptance")


def baseline_drift(project: Project, current: BaselinePlan, original: BaselinePlan, candidate: BaselinePlan) -> dict:
    changes = []
    for key, label, limit in (("total_target_cost", "目标成本", 1), ("planned_duration_days", "计划工期", 0)):
        before, after = getattr(current, key), getattr(candidate, key)
        if abs(after - before) > limit:
            changes.append({
                "field": key, "label": label, "approved": before, "proposed": after,
                "change_pct": round((after - before) / before * 100, 2) if before else None,
            })
    if current.cost_items and candidate.cost_items and any(
        abs(candidate.cost_items.get(key, 0) - current.cost_items.get(key, 0)) > 1 for key in STANDARD_COST_ITEM_NAMES
    ) and not any(change["field"] == "total_target_cost" for change in changes):
        changes.append({"field": "cost_items", "label": "成本科目预算",
                        "approved": current.cost_items, "proposed": candidate.cost_items})
    if current.cost_plan_periods and candidate.cost_plan_periods != current.cost_plan_periods:
        changes.append({"field": "cost_plan_periods", "label": "分期成本计划",
                        "approved": current.cost_plan_periods, "proposed": candidate.cost_plan_periods})

    labels = dict(zip(MILESTONE_PLAN_FIELDS, ("计划开始日", "计划完成日", "计划工期", "计划人天", "关键节点标记", "终验标记")))
    old_nodes = {node["name"]: node for node in current.milestones}
    for node in candidate.milestones:
        old = old_nodes.get(node["name"], {})
        for key in MILESTONE_PLAN_FIELDS:
            if old.get(key) not in ("", None) and node.get(key) != old[key]:
                changes.append({"field": key, "label": f"里程碑「{node['name']}」{labels[key]}",
                                "approved": old[key], "proposed": node.get(key)})
    if not changes:
        return {}
    return {
        "project_id": project.id, "project_name": project.name, "baseline_version": current.version,
        "changes": changes,
        **classify_baseline_change(project, original, candidate.total_target_cost, candidate.planned_duration_days),
    }
