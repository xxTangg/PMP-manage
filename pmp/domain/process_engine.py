"""Evaluate published AutoOnto activities against local, scoped business facts."""

from collections import defaultdict
from datetime import date, timedelta
from calendar import monthrange

from pmp.domain.ontology import (
    eval_expression,
    eval_expression_with_evidence,
    format_evidence_summary,
    is_placeholder_expression,
    load_ontology,
    rule_text_hash,
    validate_rule_ast,
)
from pmp.domain.ontology_projection import condition_matches, milestone_scope, project_objects, same_scope
from pmp.domain.process_lineage import evaluate_process_progression, should_guard_false_completion
from pmp.domain.rules import _parse_date


LABELS = {
    "completed": ("已确认完成", "green"),
    "ready": ("待办理", "gray"),
    "waiting": ("待前置", "gray"),
    "unverified": ("缺少证据待核实", "yellow"),
    "blocked": ("被阻塞", "orange"),
    "inverted": ("流程倒挂", "red"),
    "rule": ("规则预警", "orange"),
}


def _row_proof(graph, condition, scope):
    return [row for row in graph.select(condition["objectId"], scope)
            if condition_matches(row, condition)]


def _matched(graph, conditions, scope):
    groups = defaultdict(list)
    for check in conditions:
        groups[check["objectId"]].append(check)
    return {key: graph.select(key, scope, subset) for key, subset in groups.items()}


def _bounds(records):
    return min((r["date"] for r in records if r["date"]), default="")


def _check(key, title, state, fact="", **details):
    status, color = LABELS[state]
    return {"key": key, "title": title, "status": status, "color": color,
            "state": state, "fact": fact or status, "missing": state in ("unverified", "blocked"),
            **details}


def _issue(stage, check, prefix, risk_kind, level, refs=()):
    key = check["key"]
    return {
        f"{prefix}_key": key if key.startswith(f"{prefix}:") else f"{prefix}:{key}",
        "stage_key": stage["key"], "check_key": check["key"], "title": check["title"],
        "fact": check["fact"], "policy_clause": check.get("policy_clause") or stage["policy_clause"],
        "risk_kind": risk_kind, "alert_level": level, "impact": stage["name"],
        "verify_actions": [f'核对「{check["title"]}」对应的原始记录。'],
        "source_refs": list(refs),
        **{field: check[field] for field in ("instance_ids", "payment_node_id", "periods", "due_date") if field in check},
    }


def _due(start, unit, amount):
    if unit == "workdays":
        for _ in range(amount):
            start += timedelta(days=1)
            while start.weekday() >= 5:
                start += timedelta(days=1)
        return start
    offset = start.month - 1 + amount
    year, month = start.year + offset // 12, offset % 12 + 1
    return start.replace(year=year, month=month, day=min(start.day, monthrange(year, month)[1]))


def _deadline_issues(ontology, graph, stages, as_of):
    result = []
    for rule in ontology.bindings.get("deadlines", ()):
        target = stages.get(rule["activity"])
        if not target:
            continue
        for record in graph.select(rule["start"]["objectId"], conditions=[rule["start"]]):
            started = _parse_date(record["fields"][rule["start"]["field"]])
            if not started:
                continue
            deadline = _due(started, rule["unit"], rule["amount"])
            completed = _row_proof(graph, rule["finish"], record["scope"])
            completed_on = min((r["fields"][rule["finish"]["field"]] for r in completed), default="")
            if (completed_on and completed_on > deadline.isoformat()) or (not completed_on and as_of > deadline):
                check = _check(f'{target["key"]}/{record["id"]}', rule["title"], "blocked",
                               f'应于 {deadline} 完成，{"实际完成 " + completed_on if completed_on else "缺完成凭据"}。',
                               due_date=deadline.isoformat(), policy_clause=rule["clause"],
                               instance_ids=[record["id"], *(item["id"] for item in completed)])
                target["checks"].append(check)
                result.append(_issue(target, check, "sla", "时限", "橙", [record["source"]["ref"]]))
    return result


def _period_issues(ontology, graph, stages, as_of):
    project = graph.rows["projects"][0]
    opened = _parse_date(project.get("start_date") or project.get("formal_initiation_date") or project["implementation_date"])
    if not opened or project["status"] == "商机筹备":
        return []
    close = (graph.rows["settlement_and_closeout"] or [{}])[0]
    through = min(as_of.isoformat(), close.get("closed_at") or as_of.isoformat())
    period = opened.replace(day=1)
    issues = []
    for control in ontology.bindings.get("periodReporting", ()):
        stage = stages.get(control["activity"])
        if not stage:
            continue
        reports = defaultdict(list)
        for source in control["sources"]:
            for row in graph.rows[source["table"]]:
                if all(row.get(k) == v for k, v in source.get("where", {}).items()):
                    submitted = row.get(source["date"])
                    month = row.get(source["period"], "")[:7]
                    if submitted and month:
                        reports[month].append(submitted[:10])
        missed = []
        month = period
        while (next_month := _due(month, "months", 1)).isoformat() <= through:
            deadline = next_month.replace(day=control["nextMonthDay"])
            month_label = month.isoformat()[:7]
            submitted = min(reports[month_label], default="")
            month = next_month
            if (submitted and submitted <= deadline.isoformat()) or as_of <= deadline:
                continue
            missed.append({"month": month_label, "deadline": deadline.isoformat(), "submitted": submitted})
        if not missed:
            continue
        first = missed[0]
        title = control["title"]
        if len(missed) == 1:
            suffix = first["month"]
            submitted = first["submitted"]
            fact = (f'{suffix} 归属期应于 {first["deadline"]} 前报送，'
                    + (f"实际报送日 {submitted}。" if submitted else "缺少已核验的报送记录。"))
        else:
            suffix = "periods"
            count = len(missed)
            absent = sum(not item["submitted"] for item in missed)
            title += f"（累计 {count} 期逾期/缺报）"
            fact = (f'{first["month"]} 至 {missed[-1]["month"]} 共 {count} 个归属期未按次月 '
                    f'{control["nextMonthDay"]} 日报送（缺报 {absent} 期、逾期补报 {count - absent} 期），'
                    f'最早应报 {first["deadline"]}。')
        check = _check(f'{control["activity"]}/{suffix}', title, "blocked", fact,
                       due_date=first["deadline"], policy_clause=control["clause"], periods=missed)
        stage["checks"].append(check)
        stage["eligible"] = True
        issues.append(_issue(stage, check, "sla", "时限", "橙"))
    return issues


def _handoffs(ontology, graph, stages):
    result = []
    for edge in ontology.handoffs:
        binding = ontology.bindings["handoffBindings"].get(edge["id"], {})
        process = next(p for p in ontology.processes if p["modelId"] == edge["sourceModelId"])
        from_steps = [ontology.by_id[h["source"]] for h in process["handoffs"]
                      if h["targetModelId"] == edge["targetModelId"] and h["source"] in ontology.by_id]
        source = stages.get(binding.get("source"))
        if not source and from_steps:
            source = stages[from_steps[0]["code"]]
        # New topology is visible immediately. A published textual payload requires
        # an explicit local object mapping before it can block business execution.
        target = stages.get(binding.get("target"))
        if not target:
            target = next(s for s in stages.values() if s["process_id"] == edge["targetModelId"])
        required = bool(binding.get("required"))
        if binding.get("when") == "labor_cost":
            required = required and any(
                row.get("category", "").startswith(("人工", "自有", "劳务"))
                for row in graph.rows["cost_and_cash_ledger"] if row.get("entry_type") == "实际成本"
            )
        conditions = binding.get("requires", [])
        missing = []
        target_facts = [graph.instances[key] for key in target["output_ids"]]
        if binding.get("when") == "labor_cost":
            target_facts = [
                item for item in target_facts
                if item["fields"].get("category", "").startswith(("人工", "自有", "劳务", "项目月度合计"))
            ]
        source_facts = [graph.instances[key] for key in (source or {}).get("output_ids", ())]
        contexts = target_facts or source_facts or [{"scope": {}, "id": None}]
        for fact in contexts:
            needs = _matched(graph, conditions, fact["scope"])
            for key, values in needs.items():
                if binding.get("scopeFields"):
                    values = [item for item in values if all(
                        fact["scope"].get(field) and item["scope"].get(field) == fact["scope"][field]
                        for field in binding["scopeFields"]
                    )]
                if not values:
                    missing.append({"object_id": key, "object": ontology.objects[key]["name"],
                                    "instance": fact["id"], "scope": fact["scope"]})
        if required and conditions and (target_facts or (source and source["eligible"])) and missing:
            for name in dict.fromkeys(item["object"] for item in missing):
                target["checks"].append(_check(f'handoff:{edge["id"]}:{name}', name, "blocked",
                                               f'跨流程交接缺少「{name}」经营记录或核验凭据。',
                                               scopes=[item["scope"] for item in missing if item["object"] == name]))
        result.append({**edge, "source": source["key"] if source else None, "target": target["key"],
                       "state": "unmapped" if not conditions else "missing" if missing else "ready",
                       "required": required, "missing": missing})
    return result


def _graph(stages, routes, handoffs, objects, links, ontology, process_ids):
    nodes, edges = [], []
    for s in stages.values():
        nodes.append({"id": s["key"], "entity_type": "activity", "column": process_ids.index(s["process_id"]) + 1,
                      "label": s["name"], "status": s["status"], "tone": s["color"], "owner": s["owner_role"],
                      "policy_clause": s["policy_clause"], "fact": s["reason"], "meta": {"activity": s["key"],
                      "process": s["process_name"], "version": s["process_version"]}})
    for item in objects:
        concepts = ontology.producers.get(item["canonical_id"], ())
        layer = process_ids.index(concepts[0]["modelId"]) + 1 if concepts else 1
        nodes.append({"id": item["id"], "entity_type": "object", "column": layer,
                      "label": item["label"], "status": item["object"], "tone": "gray",
                      "meta": {"source": item["source"]["ref"], "date": item["date"]},
                      "amount": item["fields"].get("amount")})
    node_ids = {item["id"] for item in nodes}
    edges.extend({**e, "label": e["type"], "link_kind": e["kind"], "active": False} for e in links)
    for stage in stages.values():
        for object_id in stage["output_ids"]:
            if object_id in node_ids:
                edges.append({"source": stage["key"], "target": object_id, "label": "佐证对象",
                              "link_kind": "evidence", "active": False})
    for element in (*routes, *handoffs):
        if element["source"] and element["target"]:
            edges.append({"source": element["source"], "target": element["target"],
                          "label": element.get("condition") or "交接", "active": element["state"] == "active",
                          "link_kind": "hard_dependency" if element.get("required") else element["kind"]})
    return {"nodes": nodes, "edges": edges}


def _object_specs(ontology, concepts, instances):
    by_type = defaultdict(list)
    for item in instances:
        by_type[item["canonical_id"]].append(item["id"])
    return [
        {"canonical_id": cid, "name": ontology.objects[cid]["name"],
         "instance_ids": by_type[cid], "present": bool(by_type[cid])}
        for cid in concepts
        if cid in ontology.objects and ontology.objects[cid]["name"] != "项目管理制度依据"
    ]


def _resolve_rule_execution(ontology, rule_id, compiled_rules, warning_ids):
    """Resolve effective AST, target boolean, and compile_status for an ontology rule."""
    rule_entry = ontology.rules.get(rule_id)
    if not rule_entry:
        return None, None, "unformalized", None
    _, _, _, _, native_expr, _ = rule_entry
    current_hash = rule_text_hash(rule_entry)
    compiled = (compiled_rules or {}).get(rule_id)
    if compiled is not None and getattr(compiled, "status", "") == "active":
        if compiled.source_text_hash != current_hash:
            if native_expr and not is_placeholder_expression(native_expr):
                return native_expr, (rule_id in warning_ids), "stale", compiled
            return None, None, "stale", compiled
        ok, _ = validate_rule_ast(compiled.ast_json)
        if ok:
            return compiled.ast_json, (compiled.match_when == "true"), "compiled_active", compiled
    if native_expr is None:
        return None, None, "unformalized", compiled
    if is_placeholder_expression(native_expr):
        return None, None, "placeholder", compiled
    return native_expr, (rule_id in warning_ids), "native", compiled


def evaluate_project_process(project, baseline, ledgers, changes, settlement, schedule, receivable, *,
                             contracts, evidences, timesheets, labor_rows, process_settlements,
                             invoices, clues, entity_links, period_cost_plan, as_of,
                             compiled_rules=None):
    ontology = load_ontology()
    graph = project_objects(
        ontology, project, baseline, ledgers, changes, settlement, contracts=contracts, evidences=evidences,
        timesheets=timesheets, labor_rows=labor_rows, process_settlements=process_settlements,
        invoices=invoices, clues=clues, entity_links=entity_links, schedule=schedule, receivable=receivable,
        period_cost_plan=period_cost_plan, as_of=as_of,
    )
    evidence_rows = defaultdict(list)
    for evidence in graph.rows["evidence_items"]:
        evidence_rows[(evidence["stage_key"], evidence["check_key"])].append(evidence)
    stages, decisions = {}, {}
    rule_alerts, inversions, gaps, routes = [], [], [], []
    for code, step in ontology.steps.items():
        checks, scoped_decisions = [], defaultdict(dict)
        verified = []
        forbidden = False
        for check in ontology.evidence[code]:
            raw = evidence_rows[(code, check["key"])]
            latest = {}
            for row in sorted(raw, key=lambda ev: (ev["verified_at"], ev["id"] or 0)):
                latest[(row["related_contract_no"], row["related_milestone"])] = row
            flags = {row["verification_status"] for row in latest.values()}
            for scope, row in latest.items():
                if row["verification_status"] == "已确认完成":
                    if check.get("options"):
                        if row["note"] in check["options"]:
                            scoped_decisions[scope][check["key"].split(":", 1)[1]] = row["note"]
                    else:
                        verified.append(row)
            if flags == {"确认未完成"}:
                forbidden = True
            checks.append({
                **check, **_check(check["key"], check["title"], "completed" if "已确认完成" in flags else "waiting"),
                "evidences": raw, "latest_evidences": list(latest.values()),
            })
        decisions[code] = scoped_decisions
        outputs = [item for obj in step["outputs"] for item in graph.select(obj)]
        special_proof = ontology.proof[code]
        proof_ids = [
            item for records in _matched(graph, special_proof, {}).values() for item in records
        ] if special_proof else [
            obj for obj in outputs if obj["canonical_id"] not in step["inputs"] and obj["date"]
        ]
        if special_proof and not all(_row_proof(graph, cond, {}) for cond in special_proof):
            proof_ids = []
        complete_by_decision = any(len(values) == len(step["decisions"]) for values in scoped_decisions.values())
        has_proof = bool(proof_ids or verified or complete_by_decision) and (not forbidden or bool(verified))
        inputs_observed = [obj for cid in step["inputs"] for obj in graph.select(cid)]
        raw_rules = [ontology.rules[key] for key in step["ruleIds"] if key in ontology.rules]
        model = ontology.models[step["modelId"]]
        stages[code] = {
            **ontology.metadata(step), "input_concepts": step["inputs"], "output_concepts": step["outputs"],
            "input_ids": list(dict.fromkeys(o["id"] for o in inputs_observed)),
            "output_ids": list(dict.fromkeys(o["id"] for o in proof_ids)),
            "observed_ids": list(dict.fromkeys(o["id"] for o in outputs)),
            "actor_roles": step["roles"],
            "input_specs": _object_specs(ontology, step["inputs"], inputs_observed),
            "output_specs": _object_specs(ontology, step["outputs"], proof_ids),
            "policy_clause": ("；".join(dict.fromkeys(r[3].split("。", 1)[0] for r in raw_rules))
                              or f'AutoOnto · {model["name"]} {model["version"]}'),
            "trigger": step["trigger"], "outcome": step["outcome"], "checks": checks,
            "proof": has_proof, "eligible": has_proof, "forbidden": forbidden,
            "proof_date": _bounds(proof_ids) or min((ev["evidence_date"] for ev in verified if ev["evidence_date"]), default=""),
            "has_output": bool(outputs),
            "decision_values": [{"contract_no": c, "milestone": m, "values": values}
                                for (c, m), values in scoped_decisions.items()],
            "stage_signals": [],
        }
    incoming = defaultdict(list)
    for process in ontology.processes:
        for route in process["routes"]:
            src, dst = (ontology.by_id[route[k]]["code"] for k in ("source", "target"))
            stage = stages[src]
            subject = graph.instances[stage["output_ids"][0]]["fields"] if stage["output_ids"] else {}
            decisions_in_scope = decisions[src] or {("", ""): {}}
            evaluations = [(c, m, eval_expression(route["expression"], subject, values, as_of.isoformat()))
                           for (c, m), values in decisions_in_scope.items()]
            passed = True if any(value is True for _, _, value in evaluations) else (
                False if all(value is False for _, _, value in evaluations) else None)
            if not route["expression"] and route["kind"] == "advance" and not decisions[src]:
                passed = True if stage["proof"] else None
            item = {**route, "source": src, "target": dst,
                    "state": "active" if passed is True and stage["proof"] else "inactive" if passed is False else "pending",
                    "active_scopes": [{"contract_no": c, "milestone": m}
                                      for c, m, value in evaluations if value is True],
                    "required": route["kind"] == "advance" and not route["expression"]}
            routes.append(item)
            if route["kind"] not in ("return", "withdraw"):
                incoming[dst].append(item)
    for code, stage in stages.items():
        entries = incoming[code]
        active = any(edge["state"] == "active" for edge in entries)
        # Inputs alone show context. They cannot select a conditional branch.
        stage["eligible"] = stage["proof"] or active or not entries and bool(stage["input_ids"])
        stage["eligible_scopes"] = [
            milestone_scope(schedule["milestones"], scope["contract_no"], scope["milestone"])
            for edge in entries if edge["state"] == "active" for scope in edge["active_scopes"]
        ]
        observed = [graph.instances[key] for key in stage["output_ids"]] or [{"scope": {}}]
        if stage["eligible"]:
            for concept_id in stage["input_concepts"]:
                if concept_id in stage["output_concepts"]:
                    continue
                # Risk identification accepts evidence from independent risk domains.
                if not stage["proof"] and not active:
                    continue
                missing_scopes = [item["scope"] for item in observed if not graph.select(concept_id, item["scope"])]
                if missing_scopes:
                    concept = ontology.objects[concept_id]
                    stage["checks"].append(_check(f'input:{concept_id}', concept["name"], "unverified",
                                                  "当前活动缺少同一业务范围内的输入记录。", scopes=missing_scopes))
        if stage["proof"] and len(entries) == 1 and entries[0]["required"]:
            earlier = stages[entries[0]["source"]]
            after = earlier["proof_date"] and stage["proof_date"] and earlier["proof_date"] > stage["proof_date"]
            if after or earlier["forbidden"]:
                check = _check(f'route:{entries[0]["id"]}', earlier["name"], "inverted",
                               f'已观察到「{stage["name"]}」，其必需前置活动更晚完成或已确认未完成。')
                stage["checks"].append(check)
                inversions.append(_issue(stage, check, "inversion", "倒挂", "红"))
    handoffs = _handoffs(ontology, graph, stages)
    collection_stage = stages[ontology.bindings["paymentPreconditionActivity"]]
    payment_conditions = []
    for item in receivable.get("items", ()):
        status = item["precondition_status"]
        state = {"确认未完成": "blocked", "缺少证据待核实": "unverified", "匹配待核对": "unverified",
                 "已确认完成": "completed"}.get(status, "waiting")
        scope = {key: value for key, value in (("contract", item["contract_no"]), ("payment", item["id"]),
                                               ("milestone", item["milestone_id"])) if value}
        check = _check(f'payment:{item["id"]}', f'{item["name"]} · 合同付款前置条件', state,
                       item["overdue_root_cause"] or item["precondition_message"] or status,
                       policy_clause="合同付款条款、第49条", scopes=[scope],
                       payment_node_id=item["id"], contract_no=item["contract_no"],
                       impact_amount=item["unpaid_amount"] if state == "blocked" else 0)
        payment_conditions.append({
            "activity": collection_stage["key"], "payment_node_id": item["id"], "contract_no": item["contract_no"],
            "trigger": check["title"], "state": state, "fact": check["fact"], "scope": scope,
            "precondition_status": status, "evidence_id": item["precondition_evidence_id"],
            "precondition_activity": item["precondition_activity"],
            "precondition_milestone": item["precondition_milestone"],
            "impact_amount": item["unpaid_amount"], "overdue": item["overdue_days"] > 0,
        })
        if item["overdue_days"] <= 0 or not check["missing"]:
            continue
        collection_stage["checks"].append(check)
        collection_stage["eligible"] = True
        if state == "blocked":
            issue = _issue(collection_stage, check, "rule", "合同前置阻塞", "橙")
            issue["impact_amount"] = item["unpaid_amount"]
            rule_alerts.append(issue)
    # Evaluate each rule against instances of its declared subject, prioritizing
    # locally compiled active ASTs and skipping placeholder/stale definitions.
    warning_ids = set(ontology.bindings["warningRules"])
    rule_compile_states = {}
    rule_executable_states = {}
    rule_compiled_objs = {}
    for rid in ontology.rules:
        eff_expr, _, c_status, c_obj = _resolve_rule_execution(ontology, rid, compiled_rules, warning_ids)
        rule_compile_states[rid] = c_status
        rule_executable_states[rid] = eff_expr is not None
        if c_obj is not None:
            rule_compiled_objs[rid] = c_obj

    triggered_rule_ids = set()
    evaluated_pairs = set()
    rule_targets = []
    for obj_id, obj in ontology.objects.items():
        for rule_id in obj["rules"]:
            if rule_id in ontology.rules:
                rule_targets.append((obj_id, rule_id))
    for rule_id, c_obj in (compiled_rules or {}).items():
        if rule_id in ontology.rules and getattr(c_obj, "status", "") == "active":
            if c_obj.object_id in ontology.objects:
                rule_targets.append((c_obj.object_id, rule_id))

    for obj_id, rule_id in rule_targets:
        if (obj_id, rule_id) in evaluated_pairs:
            continue
        evaluated_pairs.add((obj_id, rule_id))
        _, title, _, citation, _, mandatory = ontology.rules[rule_id]
        expr, target_bool, compile_status, compiled_obj = _resolve_rule_execution(
            ontology, rule_id, compiled_rules, warning_ids
        )
        if not expr:
            continue
        if compile_status == "compiled_active" and compiled_obj and compiled_obj.object_id != obj_id:
            continue
        matched_rows = []
        for item in graph.select(obj_id):
            val, ev = eval_expression_with_evidence(expr, item["fields"], {}, as_of.isoformat())
            if val is target_bool:
                matched_rows.append((item, ev))
        if not matched_rows:
            continue
        attached = next((s for s in ontology.steps.values() if rule_id in s["ruleIds"]), None)
        producers = ontology.producers[obj_id]
        if not attached and not producers:
            continue
        stage = stages[(attached or producers[0])["code"]]
        triggered_rule_ids.add(rule_id)
        refs = list(dict.fromkeys(m["source"]["ref"] for m, _ in matched_rows))
        evidence_items = []
        seen_ev = set()
        for _, ev_list in matched_rows:
            for ev in ev_list:
                sig = (ev["field"], repr(ev["value"]))
                if sig not in seen_ev:
                    seen_ev.add(sig)
                    evidence_items.append(ev)
        ev_text = format_evidence_summary(evidence_items)
        fact_parts = ["；".join(refs)] if refs else []
        if ev_text:
            fact_parts.append(f"字段证据：{ev_text}")
        fact_str = " | ".join(fact_parts) or "规则触发"
        check = _check(
            f"rule:{rule_id}", title, "rule", fact_str, policy_clause=citation,
            instance_ids=[item["id"] for item, _ in matched_rows],
            evidence=evidence_items,
            compile_status=compile_status,
        )
        stage["checks"].append(check)
        red = "红色" in title
        issue = _issue(stage, check, "rule", "本体规则", "红" if red else "橙" if mandatory else "黄", refs)
        issue["rule_id"] = rule_id
        issue["evidence"] = evidence_items
        issue["compile_status"] = compile_status
        rule_alerts.append(issue)
    for rule in ontology.bindings.get("ordering", ()):
        stage = stages.get(rule["activity"])
        amount_rows = [row for row in graph.rows["cost_and_cash_ledger"]
                       if row["entry_type"] in ("实际成本", "现金支出") and row.get("date_is_actual")
                       and row.get("amount_scope") == "transaction" and row.get("amount", 0) > 0]
        project_row = graph.rows["projects"][0]
        after = project_row.get(rule.get("after"))
        before = project_row.get(rule.get("before"))
        if rule["key"] == "work_before_contract":
            before = before or min((r["effective_date"] or r["signed_date"] for r in graph.rows["contracts"]
                                    if r["contract_type"] == "主合同" and
                                    (r["effective_date"] or r["signed_date"])), default="")
            if project.initiation_basis in ("委托函", "中标通知书"):
                before = before or project_row.get("formal_initiation_date")
        if rule["key"] == "post_settlement_spend":
            before = (graph.rows["settlement_and_closeout"] or [{}])[0].get("settlement_completed_date")
            events = [row["occurred_date"] for row in amount_rows] + [
                r["occurred_date"] for r in graph.rows["change_and_risk_records"]
                if r["record_type"] == "变更申请" and r["occurred_date"]
            ]
            after = max(events, default="")
        inverted = (after and before and after > before) if rule.get("forbid_after") else (
            after and before and after < before)
        if not stage or not after:
            continue
        if not before and not rule.get("forbid_after"):
            checks = {check["key"]: check for check in stage["checks"]}
            check = checks.get(rule["evidence"])
            if check and check["state"] != "completed":
                check.update(_check(check["key"], check["title"], "unverified",
                                    f'经营活动已于 {after} 发生，缺少前置日期或已核验的批准凭据。'))
                stage["eligible"] = True
            continue
        if not inverted:
            continue
        exemption = next((ev for ev in evidence_rows[(stage["key"], rule.get("evidence"))]
                          if ev["verification_status"] == "特批豁免" and ev["oa_ref"] and ev["note"]), None)
        if exemption:
            for check in stage["checks"]:
                if check["key"] == rule.get("evidence"):
                    check.update(_check(check["key"], check["title"], "completed", f'审核豁免 {exemption["oa_ref"]}'),
                                 status="已报备", exception=exemption)
            continue
        check = _check(rule["key"], rule["title"], "inverted", f'经营事实日期 {after}，制度节点日期 {before}。',
                       policy_clause=rule["clause"])
        stage["checks"].append(check)
        issue = _issue(stage, check, "inversion", "倒挂", "红")
        issue["inversion_key"] = f'process:{rule["key"]}'
        inversions.append(issue)
    sla_alerts = _deadline_issues(ontology, graph, stages, as_of) + _period_issues(ontology, graph, stages, as_of)
    for code, s in stages.items():
        s["bound_rules"] = [
            {
                "id": rule_id,
                "name": name,
                "expression": expression,
                "mandatory": bool(mandatory),
                "compile_status": rule_compile_states.get(rule_id, "unformalized"),
                "executable": rule_executable_states.get(rule_id, False),
                "triggered": rule_id in triggered_rule_ids,
                "compiled_rule_id": (rule_compiled_objs[rule_id].id if rule_id in rule_compiled_objs else None),
            }
            for key in ontology.steps[code]["ruleIds"] if key in ontology.rules
            for rule_id, name, expression, _, _, mandatory in (ontology.rules[key],)
        ]
        if s["eligible"]:
            for check in s["checks"]:
                if check["state"] in ("blocked", "unverified") and "periods" not in check:
                    gaps.append(_issue(s, check, "gap", "证据缺口", "黄"))
        failed = {c["state"] for c in s["checks"]}
        if "inverted" in failed:
            state = "inverted"
        elif "rule" in failed:
            state = "rule"
        elif "blocked" in failed or s["forbidden"]:
            state = "blocked"
        elif "unverified" in failed:
            state = "unverified"
        elif should_guard_false_completion(code, graph.rows):
            state = "waiting"
        elif s["proof"]:
            state = "completed"
        elif s["eligible"] and s["has_output"]:
            state = "unverified"
        else:
            state = "ready" if s["eligible"] else "waiting"
        s["status"], s["color"] = LABELS[state]
        s.update(state=state, missing_count=sum(c["missing"] for c in s["checks"]),
                 inversion_count=sum(c["state"] == "inverted" for c in s["checks"]),
                 reason="；".join(c["fact"] for c in s["checks"]
                                  if c["missing"] or c["state"] in ("inverted", "rule")) or s["status"])
    collection = list(stages.values())
    attention = next((s for s in collection if s["state"] == "inverted"), None) or next(
        (s for s in collection if s["state"] in ("blocked", "rule")), None
    ) or next((s for s in collection if s["state"] in ("unverified", "ready")), collection[0])
    progression = evaluate_process_progression(graph.rows, schedule, receivable, inversions)
    latest_activity = (progression.get("latest_stage") or {}).get("primary_activity")
    current_stage = stages.get(latest_activity) or attention
    process_ids = [p["modelId"] for p in ontology.processes]
    business_objects = [item for item in graph.instances.values() if item["source"]["table"] != "ontology_rules"]
    business_ids = {item["id"] for item in business_objects}
    business_links = [edge for edge in graph.edges if edge["source"] in business_ids and edge["target"] in business_ids]
    for stage in collection:
        for key in ("input_ids", "output_ids", "observed_ids"):
            stage[key] = [item_id for item_id in stage[key] if item_id in business_ids]
    chains = [{"chain_id": item["inversion_key"], "trigger": item["title"], "link_kind": "hard_dependency",
               "blocked": True, "policy_clause": item["policy_clause"], "steps": [item["fact"], *item["verify_actions"]],
               "impact_amount": item.get("impact_amount", 0)} for item in inversions]
    return {
        "ontology": list(ontology.models.values()), "as_of_date": as_of.isoformat(),
        "processes": [{"id": key, "name": ontology.models[key]["name"], "version": ontology.models[key]["version"]}
                      for key in process_ids], "stages": collection, "current_stage": current_stage,
        "progression": progression,
        "prerequisite_missing_count": sum(s["missing_count"] for s in collection),
        "inversions": inversions, "evidence_gaps": gaps, "sla_alerts": sla_alerts, "rule_alerts": rule_alerts,
        "routes": routes, "handoffs": handoffs, "impact_chains": chains,
        "payment_conditions": payment_conditions,
        "objects": business_objects, "entity_links": business_links,
        "unresolved_bindings": [
            {"table": table, "id": row["id"], "reference": row["unresolved_payment"],
             "source": row.get("source_ref") or f'{table}:{row["id"]}'}
            for table in ("cost_and_cash_ledger", "invoice_trackings", "process_settlements")
            for row in graph.rows[table] if row.get("unresolved_payment")
        ],
        "graph": _graph(stages, routes, handoffs, business_objects, business_links, ontology, process_ids),
        "policy_signals": {},
        "summary": {
            "total_applicable_stages": sum(s["eligible"] for s in collection),
            "completed_stages": sum(s["state"] == "completed" for s in collection),
            "inversion_count": len(inversions), "evidence_gap_count": len(gaps), "sla_alert_count": len(sla_alerts),
        },
    }
