"""Project local records into canonical AutoOnto objects and instance relationships."""

from collections import defaultdict
import re

from pmp.domain.payment_nodes import find_payment_node, milestone_key, payment_node_key
from pmp.domain.rules import _parse_date, effective_ledgers_for_type, filter_ledgers_as_of


def _present(value):
    return value is not None and value != ""


def condition_matches(instance, condition):
    value = instance["fields"].get(condition["field"])
    if "equals" not in condition:
        return _present(value)
    expected = condition["equals"]
    return value in expected if isinstance(expected, list) else value == expected


def same_scope(left, right):
    return all(not left.get(key) or not right.get(key) or left[key] == right[key]
               for key in ("contract", "payment", "milestone", "period", "person"))


def milestone_scope(milestones, contract, name):
    named = [item for item in milestones if item["name"] == name]
    matches = [item for item in named if item.get("contract_no") == contract and contract]
    if not matches:
        matches = [item for item in named if not item.get("contract_no")]
    scope = {"contract": contract} if contract else {}
    if len(matches) == 1:
        scope["milestone"] = milestone_key(matches[0])
    return scope


def _scope(row):
    return {key: row[field] for key, field in (
        ("contract", "contract_no"), ("payment", "payment_node_id"),
        ("milestone", "milestone_id"), ("period", "service_period"), ("person", "employee_name"),
    ) if row.get(field)}


def _field(row, binding):
    return binding["value"] if isinstance(binding, dict) else row.get(binding)


class ProjectObjects:
    def __init__(self, ontology, project_id, rows, links):
        self.rows = rows
        self.instances = {}
        self.by_concept = defaultdict(list)
        self.ontology = ontology
        aliases = defaultdict(list)
        for concept_id, concept in ontology.bindings["conceptBindings"].items():
            if concept_id not in ontology.objects:
                continue
            for source in concept["sources"]:
                table = source["table"]
                for parent in rows.get(table, ()):
                    for row in parent[source["rows"]] if source.get("rows") else (parent,):
                        if not all(row.get(k) in (v if isinstance(v, list) else [v])
                                   for k, v in source.get("where", {}).items()):
                            continue
                        if source.get("any") and not any(_present(row.get(key)) and row[key] is not False
                                                         for key in source["any"]):
                            continue
                        fields = {name: value for name, binding in source["fields"].items()
                                  if _present(value := _field(row, binding))}
                        if not fields:
                            continue
                        source_key = row.get(source.get("key", "id"))
                        if source_key is None:
                            continue
                        row_ref = f'{table}:{source_key}'
                        uid = f'{project_id}/{concept_id}/{row_ref}/{source.get("suffix", "")}'
                        if uid in self.instances:
                            continue
                        record = {
                            "id": uid, "canonical_id": concept_id, "object": concept["conceptName"],
                            "fields": fields, "scope": _scope(row),
                            "date": row.get(source.get("date", ""), "") or "",
                            "source": {"table": table, "id": str(source_key),
                                       "ref": row.get("ref") or row.get("source_ref") or
                                       row.get("oa_ref") or parent.get("source_ref") or row_ref,
                                       "import_batch_id": row.get("import_batch_id") or parent.get("import_batch_id"),
                                       "attachment": table == "evidence_items" and bool(row.get("attachment_name"))},
                            "label": (row.get("name") or row.get("title") or row.get("invoice_no")
                                      or row.get("stage_name") or row.get("category") or concept["conceptName"]),
                        }
                        self.instances[uid] = record
                        self.by_concept[concept_id].append(record)
                        for alias in {str(source_key), str(row.get("name") or ""), str(row.get("contract_no") or "")} - {""}:
                            aliases[(table, alias)].append(uid)
        self.edges = []
        endpoint_types = {
            "project": "projects", "contract": "contracts", "milestone": "baseline_plans",
            "payment_node": "baseline_plans", "evidence": "evidence_items", "ledger": "cost_and_cash_ledger",
            "risk": "change_and_risk_records", "invoice": "invoice_trackings",
            "process_settlement": "process_settlements",
        }
        for link in links:
            endpoints = [
                aliases[(endpoint_types.get(kind, kind), str(ref))]
                for kind, ref in ((link.src_type, link.src_id), (link.dst_type, link.dst_id))
            ]
            for source_id, target_id in zip(*endpoints) if all(len(items) == 1 for items in endpoints) else ():
                self.edges.append({"source": source_id, "target": target_id, "type": link.rel_type,
                                   "kind": link.link_kind, "ref": link.ref_clause or link.note})
        for relation in ontology.relationships:
            targets = self.by_concept[relation["target"]]
            for source in self.by_concept[relation["source"]]:
                candidates = [t for t in targets if same_scope(source["scope"], t["scope"])]
                # A payment or contract link needs an identified node. Project-wide records
                # can only use a unique target when no finer identity was recorded.
                identity = {"contract", "payment", "milestone"} & source["scope"].keys()
                if identity and len(candidates) > 1:
                    candidates = [t for t in candidates if any(t["scope"].get(k) == source["scope"][k] for k in identity)]
                if len(candidates) == 1:
                    self.edges.append({"source": source["id"], "target": candidates[0]["id"],
                                       "type": relation["type"], "kind": "ontology", "ref": relation["id"]})
        milestones = {item["scope"]["milestone"]: item for item in self.instances.values()
                      if item["object"] == "项目里程碑及进度" and item["scope"].get("milestone")}
        for payment in self.instances.values():
            milestone = milestones.get(payment["scope"].get("milestone"))
            if payment["object"] == "项目合同回款节点" and milestone and payment["fields"].get("payment_condition"):
                self.edges.append({"source": payment["id"], "target": milestone["id"], "type": "requires",
                                   "kind": "hard_dependency", "ref": payment["fields"]["payment_condition"]})
        self.edges = list({(e["source"], e["target"], e["type"]): e for e in self.edges}.values())
        self.related = defaultdict(set)
        for edge in self.edges:
            if edge["kind"] != "observed_association":
                self.related[edge["source"]].add(edge["target"])
                self.related[edge["target"]].add(edge["source"])

    def select(self, concept_id, scope=None, conditions=()):
        return [
            obj for obj in self.by_concept.get(concept_id, ())
            if same_scope(obj["scope"], scope or {}) and
            all(condition_matches(obj, item) for item in conditions)
        ]


def project_objects(ontology, project, baseline, ledgers, changes, settlement, *,
                    contracts, evidences, timesheets, labor_rows, process_settlements,
                    invoices, clues, entity_links, schedule, receivable, period_cost_plan, as_of):
    day = as_of.isoformat()
    evidence_rows = [ev.to_dict() for ev in evidences]
    confirmed = defaultdict(list)
    for ev in evidence_rows:
        ev["ref"] = ev["oa_ref"] or ev["file_ref"] or (f'凭据 #{ev["id"]}' if ev["id"] else "")
        ev["contract_no"] = ev["related_contract_no"]
        ev["milestone_name"] = ev["related_milestone"]
        ev["scope"] = milestone_scope(schedule["milestones"], ev["contract_no"], ev["milestone_name"])
        ev["milestone_id"] = ev["scope"].get("milestone")
        if ev["verification_status"] == "已确认完成":
            confirmed[ev["check_key"]].append(ev)

    known_contracts = {contract.contract_no for contract in contracts if contract.contract_no}
    if baseline:
        known_contracts.update(item["contract_no"] for item in baseline.payment_plan if item.get("contract_no"))

    def evidence(key, row=None):
        options = confirmed.get(key, ())
        if row:
            number = row.get("contract_no")
            names = {row.get(field) for field in (
                "name", "payment_milestone", "payment_node_name", "milestone_name", "stage_name",
            )} - {None, ""}
            options = [
                ev for ev in options
                if (ev["related_contract_no"] == (number or "") or
                    not ev["related_contract_no"] and len(known_contracts) <= 1)
                and (ev["related_milestone"] in names or (
                    key.startswith("subcontract") and number and ev["related_contract_no"] == number
                    and not ev["related_milestone"]
                ))
            ]
        return max(options, key=lambda ev: (ev["verified_at"], ev["id"] or 0), default={})

    def ref(key, row=None):
        return evidence(key, row).get("ref")

    project_row = project.to_dict()
    close = settlement.to_dict() if settlement else {}
    spending = [row for row in ledgers if row.entry_type in ("实际成本", "现金支出") and row.amount > 0
                and row.amount_scope == "transaction" and row.date_is_actual]
    implementation_days = [row.occurred_date for row in spending if row.occurred_date <= day]
    implementation_days += [r.work_date for r in timesheets if r.hours > 0 and r.work_date <= day]
    implementation_days += [m["actual_start"] for m in schedule.get("milestones", ())
                            if m.get("actual_start") and m["actual_start"] <= day]
    formal = project.formal_initiation_date or evidence("initiation").get("evidence_date")
    formal = formal if formal and formal <= day else None
    project_row.update(
        formal_initiation_date=formal, initiation_approved=True if formal or ref("initiation") else None,
        implementation_started=True if implementation_days else None,
        implementation_date=min(implementation_days, default=""),
        initiation_basis_ref=ref("contract") or (project.contract_no if project.contract_signed_date else None),
        initiation_approval_ref=ref("initiation"),
        pre_sales_approved=True if ref("opportunity") else None, bid_review_ref=ref("bid_review"),
        final_settlement_completed=True if close.get("settlement_completed_date") else None,
        fully_collected=close.get("receivable_cleared") if close else None,
        normal_close_requested=True if close.get("closed_at") and not close.get("abnormal_close_approved") else None,
        assessment_ref=ref("satisfaction"),
        ontology_source=project.source, ontology_strategy=project.decision_type,
        ontology_scale=project.scale_level.removesuffix("项目"),
        ontology_business=project.business_type.replace("类项目", "").removesuffix("项目"),
        ontology_status={"商机筹备": "待立项", "已立项执行": "执行中", "验收中": "执行中",
                         "决算中": "已终验", "已关闭": "已关闭", "已终止": "已终止"}.get(project.status),
    )
    contract_rows = [item.to_dict() for item in contracts]
    for item in contract_rows:
        item["qualification_ref"] = ref("subcontract", item)
        item["acceptance_ref"] = ref("subcontract_acceptance", item)
        item["payment_approval_ref"] = ref("subcontract_payment", item)
    contract_numbers = {row["id"]: row["contract_no"] for row in contract_rows if row["contract_no"]}
    sales_numbers = {row["contract_no"] for row in contract_rows
                     if row["contract_type"] == "主合同" and row["status"] == "已生效" and row["contract_no"]}
    sale = next(iter(sales_numbers)) if len(sales_numbers) == 1 else ""
    plan_rows = []
    payments = []
    if baseline:
        base = baseline.to_dict()
        reviewed = {milestone_key(row): row for row in schedule.get("milestones", ())}
        base["milestones"] = []
        for plan in baseline.milestones:
            status = reviewed.get(milestone_key(plan), {})
            item = {**plan, **status}
            item.update(id=milestone_key(plan), contract_no=plan.get("contract_no") or sale,
                        elapsed_days=status.get("elapsed_days"), schedule_delay_pct=status.get("delay_pct"))
            item["milestone_id"] = item["id"]
            item["evidence_ref"] = ref("progress", item) or plan.get("source_ref")
            base["milestones"].append(item)
        payment_values = {r.get("id"): r for r in receivable.get("items", ()) if r.get("id")}
        for plan in baseline.payment_plan:
            pay_id = payment_node_key(plan)
            computed = payment_values.get(pay_id, {})
            item = {**plan, "id": pay_id, "payment_node_id": pay_id,
                    "contract_no": computed.get("contract_no") or sale,
                    "precondition": plan.get("payment_condition") or plan.get("precondition_milestone"),
                    "planned_amount": computed.get("planned_amount", plan.get("amount")),
                    "received_amount": computed.get("received_covered")}
            if computed.get("milestone_id"):
                item["milestone_id"] = computed["milestone_id"]
                item["milestone_name"] = computed["precondition_milestone"]
            payments.append(item)
        base.update(payment_plan=payments, version_text=str(baseline.version),
                    business_date=baseline.source_meta.get("version_as_of") or baseline.created_at[:10],
                    source_ref=baseline.source_meta.get("source_ref"), planned_margin_pct=project.target_margin_rate,
                    project_scope=baseline.source_meta.get("scope"), acceptance_criteria=baseline.source_meta.get("acceptance_criteria"))
        plan_rows.append(base)
    def bind_payment(row, name, required=False):
        if row.get("contract_id") is not None:
            row["contract_no"] = contract_numbers.get(row["contract_id"], row.get("contract_no"))
        item = find_payment_node(payments, name, row.get("contract_no") or "")
        if item:
            row["payment_node_name"] = item["name"]
            row["milestone_name"] = item.get("milestone_name")
            for key in ("contract_no", "payment_node_id", "milestone_id"):
                if item.get(key):
                    row[key] = item[key]
        elif (name or required) and payments:
            row["unresolved_payment"] = name or "未登记付款节点"
        return row

    scoped, _ = filter_ledgers_as_of(ledgers, as_of)
    ledger_rows = []
    planned_periods = period_cost_plan["calendar_periods"]
    kinds = dict.fromkeys(line.entry_type for line in scoped)
    for kind in kinds:
        for line in effective_ledgers_for_type(scoped, kind)[0]:
            row = bind_payment(
                line.to_dict(), line.payment_milestone,
                required=kind in ("回款到账", "开票记录") and len(sales_numbers) > 1,
            )
            row["service_period"] = line.service_period or line.occurred_date[:7]
            if kind == "实际成本":
                row["period_actual"] = line.amount if line.amount_scope != "cumulative" else None
                row["actual_to_date"] = line.amount if line.amount_scope == "cumulative" else None
            elif kind == "回款到账":
                row["bank_evidence_ref"] = ref("receipt", row) or (
                    line.source_ref if line.data_source_trust == "财资部确认" else None)
                row["finance_evidence_ref"] = ref("finance_verification", row)
                row["finance_verified"] = True if (line.reconciliation_status == "财务已核销" or
                                                     row["finance_evidence_ref"]) else None
                if line.reconciliation_status == "业务已到账待核销" and not row["finance_evidence_ref"]:
                    row["finance_verified"] = False
            elif kind == "分包借款":
                start, due = _parse_date(line.occurred_date), _parse_date(line.planned_due_date)
                row["loan_term_days"] = (due - start).days if start and due and due >= start else None
                row["loan_approval_ref"] = ref("loan_approval", row)
                row["offset_ref"] = ref("loan", row)
            ledger_rows.append(row)
    cost_by_period = defaultdict(list)
    for row in ledger_rows:
        if row["entry_type"] == "实际成本" and row["period_actual"] is not None:
            cost_by_period[row["service_period"]].append(row)
    period_reports = period_cost_plan["period_cost_reports"]
    for period in sorted(set(cost_by_period) | set(period_reports)):
        actual = cost_by_period[period]
        report = period_reports.get(period, {})
        planned_amount = report.get("planned", planned_periods.get(period, {}).get("total"))
        actual_amount = report.get("actual", sum(row["period_actual"] for row in actual) if actual else None)
        if planned_amount is not None and actual_amount is not None:
            ledger_rows.append({"id": f"period:{period}", "entry_type": "实际成本", "category": "项目月度合计",
                                "period_actual": actual_amount, "period_planned": planned_amount,
                                "service_period": period, "occurred_date": report.get("data_as_of", day),
                                "source_ref": report.get("source_ref") or "；".join(sorted(
                                    {r["source_ref"] or f'台账 #{r["id"]}' for r in actual}
                                ))})

    change_rows = []
    for item in changes:
        row = item.to_dict()
        row.update(ontology_change_level=item.change_level.removesuffix("变更"),
                   ontology_risk_level={"蓝": "一级蓝", "黄": "二级黄", "橙": "三级橙", "红": "四级红"}.get(item.alert_level),
                   ontology_risk_dimension=item.category.removesuffix("风险"),
                   approval_ref=(item.oa_ref or ref("change_approval")) if item.approval_status == "已批准" else None,
                   supplemental_contract_ref=ref("supplemental_contract", row))
        change_rows.append(row)
    inv_rows = []
    for inv in invoices:
        if inv.is_voided or inv.invoice_date > day or inv.status_updated_at > day:
            continue
        row = bind_payment(inv.to_dict(), inv.payment_milestone, required=True)
        row["delivery_evidence_ref"] = ref("invoice_delivery", row)
        inv_rows.append(row)
    settlement_rows = []
    for ps in process_settlements:
        row = bind_payment(ps.to_dict(), ps.stage_name, required=True)
        row["signed_ref"] = ref("process_settlement", row) or (
            ps.source_ref if ps.approved_amount > 0 and ps.settlement_date else None)
        settlement_rows.append(row)
    if close:
        for prefix, key in (("pre", "pre_acceptance"), ("final", "final_acceptance")):
            proof = evidence(key)
            status = close.get(f"{key}_status")
            close[f"{prefix}_acceptance_recorded"] = bool(proof or status in ("已通过", "未通过"))
            close[f"{prefix}_acceptance_passed"] = True if proof or status == "已通过" else False if status == "未通过" else None
            close[f"{prefix}_acceptance_ref"] = proof.get("ref")
            if proof and not close.get(f"{key}_date"):
                close[f"{key}_date"] = proof.get("evidence_date")
        close.update(settlement_recorded=bool(close.get("settlement_completed_date") or ref("final_account")),
                     final_account_ref=ref("final_account"), archive_recorded=bool(close.get("archive_completed")),
                     archive_ref=ref("full_archive"), acceptance_archived_on=evidence("acceptance_archive").get("evidence_date"),
                     exception_close_ref=ref("exception_close"), variance_text="、".join(close.get("profit_variance_reasons", [])))
    ts_rows = [{**r.to_dict(), "review_ref": f"工时审核 #{r.id}" if r.review_status == "已审核" else None,
                "service_period": r.work_date[:7]} for r in timesheets]
    worked_by_employee = defaultdict(list)
    for row in timesheets:
        if row.review_status == "已审核":
            worked_by_employee[(row.employee_name, row.work_date[:7])].append(row)
    labor_data = []
    for row in labor_rows:
        work = worked_by_employee[(row.employee_name, row.allocation_month)]
        posted = row.dual_signed and work and all(t.settled_to_ledger for t in work)
        labor_data.append({
            **row.to_dict(), "service_period": row.allocation_month,
            "posting_ref": "、".join(f"已入账工时 #{t.id}" for t in work) if posted else None,
        })
    rows = {
        "projects": [project_row], "baseline_plans": plan_rows, "contracts": contract_rows,
        "evidence_items": evidence_rows, "cost_and_cash_ledger": ledger_rows, "invoice_trackings": inv_rows,
        "change_and_risk_records": change_rows, "settlement_and_closeout": [close] if close else [],
        "timesheet_entries": ts_rows, "labor_allocations": labor_data, "process_settlements": settlement_rows,
        "extracted_clues": [c.to_dict() for c in clues], "entity_links": [e.to_dict() for e in entity_links],
        "ontology_rules": [{"id": rule[0], "article_no": "、".join(re.findall(r"第[\d—–、]+条", rule[3])),
                            "source_title": "销售项目管理办法", "requirement": rule[2]} for rule in ontology.rules.values()],
    }
    return ProjectObjects(ontology, project.id, rows, entity_links)
