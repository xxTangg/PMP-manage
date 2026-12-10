"""Read models for scoped project diagnosis and published process swimlanes."""

from collections import defaultdict, deque

from pmp.domain.config import ALERT_SEVERITY
from pmp.domain.ontology_projection import same_scope


IDENTITY = ("contract", "payment", "milestone")
PROJECT_PREREQUISITES = {"PM.01.03", "PM.01.09", "PM.01.13", "PM.01.15", "PM.02.06"}
ROLE_ORDER = (
    "项目组成员", "市场部", "项目经理", "技术负责人", "分支机构", "项目管理部", "企管法务部", "人力资源部",
    "财资部", "办公室（保密办）", "分管领导", "总经理办公会", "客户方",
)
ABNORMAL = {"inverted", "blocked", "rule", "unverified"}
RETURN_KINDS = {"return", "withdraw"}
CERTAINTY_ORDER = {"confirmed_blocker": 0, "confirmed_block": 1, "rule": 2,
                   "unverified": 3, "conditional_impact": 4}
CONFIRMED = {"confirmed_blocker", "confirmed_block"}


def instance_in_scope(candidate, anchor, *, allow_project_level=False):
    if not same_scope(candidate, anchor):
        return False
    if anchor.get("period_list"):
        if candidate.get("period_list"):
            if not set(candidate["period_list"]).intersection(anchor["period_list"]):
                return False
        elif candidate.get("period") not in anchor["period_list"]:
            return allow_project_level and not candidate
    fine = [key for key in IDENTITY if anchor.get(key)]
    if not fine:
        return True
    if any(candidate.get(key) for key in IDENTITY):
        return any(candidate.get(key) and candidate[key] == anchor[key] for key in fine)
    return allow_project_level


def _money(amount):
    return f"¥{amount / 10_000:,.2f}万"


def _scope_label(scope):
    return " · ".join(filter(None, (scope.get("contract"), scope.get("period"),
                                  scope.get("payment") if not scope.get("contract") else ""))) or "项目级"


def _period_metric(periods):
    span = periods[0] if len(periods) == 1 else f"{periods[0]} 至 {periods[-1]}"
    return f"缺 {len(periods)} 期（{span}）"


def _scope_key(scope):
    return tuple(sorted((key, tuple(value) if isinstance(value, list) else value) for key, value in scope.items()))


def _record_status(record, completed):
    fields = record["fields"]
    if "project_department_signed" in fields:
        return "已双签" if fields["project_department_signed"] and fields.get("operations_signed") else "待双签"
    return next((str(fields[key]) for key in ("status", "reconciliation_status", "review_status") if fields.get(key)),
                "已核验" if completed else "已有记录")


class _ProjectFacts:
    def __init__(self, detail):
        lifecycle = detail["process_lifecycle"]
        self.stages = {stage["key"]: stage for stage in lifecycle["stages"]}
        self.objects = {item["id"]: item for item in lifecycle["objects"]}
        self.payment_conditions = {row["payment_node_id"]: row for row in lifecycle["payment_conditions"]}
        self.payments = {row["id"]: row for row in detail["metrics"]["receivable"]["items"]}
        self.related = defaultdict(list)
        for link in lifecycle["entity_links"]:
            if link["kind"] == "observed_association":
                continue
            if link["type"] == "requires":
                self.related[link["source"]].append(link["target"])
            if link["type"] == "maps_to":
                self.related[link["source"]].append(link["target"])
                self.related[link["target"]].append(link["source"])
        self.incoming = defaultdict(list)
        self.handoffs_to, self.handoffs_from = defaultdict(list), defaultdict(list)
        for route in lifecycle["routes"]:
            if route["kind"] not in RETURN_KINDS and route["state"] != "inactive":
                self.incoming[route["target"]].append(route)
        for edge in lifecycle["handoffs"]:
            if edge["source"]:
                self.handoffs_to[edge["target"]].append(edge)
                self.handoffs_from[edge["source"]].append(edge)
        self.observed = {code: [self.objects[key] for key in stage["observed_ids"]]
                         for code, stage in self.stages.items()}
        self.producers = defaultdict(list)
        for code, records in self.observed.items():
            for item in records:
                self.producers[item["id"]].append(code)
        self.payment_records = {item["scope"]["payment"]: item for item in self.objects.values()
                                if item["object"] == "项目合同回款节点" and item["scope"].get("payment")}
        loan_info = detail["metrics"]["subcontract_loan"]
        balances = {str(row["ledger_id"]): row["amount"] for row in loan_info["outstanding_loans"]}
        self.available_offset = loan_info["unoffset_receipt_after_loan"]
        self.loans = [(item, balances[item["source"]["id"]]) for item in self.objects.values()
                      if item["object"] == "项目分包借款" and item["source"]["id"] in balances]
        self.evidences = {row["id"]: row for stage in self.stages.values() for check in stage["checks"]
                          for row in check.get("evidences", ())}

    def check_in_scope(self, check, anchor, allow_project_level):
        scopes = [*check.get("scopes", ()),
                  *(self.objects[key]["scope"] for key in check.get("instance_ids", ()) if key in self.objects)]
        if "periods" in check:
            scopes.append({"period_list": [row["month"] for row in check["periods"]]})
        return any(instance_in_scope(scope, anchor, allow_project_level=allow_project_level)
                   for scope in scopes or [{}])

    def problems(self, code, anchor):
        allow_project = code in PROJECT_PREREQUISITES
        for check in self.stages[code]["checks"]:
            for evidence in check.get("latest_evidences", ()):
                if not instance_in_scope(evidence["scope"], anchor, allow_project_level=allow_project):
                    continue
                status = evidence["verification_status"]
                if status in ("确认未完成", "缺少证据待核实"):
                    yield ("blocked" if status == "确认未完成" else "unverified",
                           evidence["note"] or check["title"], [], evidence["id"])
            if check["state"] in ABNORMAL and self.check_in_scope(check, anchor, allow_project):
                # 缺交接记录只是证据缺口，不能作为活动已确认未完成的证明。
                state = "unverified" if check["key"].startswith("handoff:") else check["state"]
                refs = [key for key in check.get("instance_ids", ()) if key in self.objects and instance_in_scope(
                    self.objects[key]["scope"], anchor, allow_project_level=allow_project)]
                fact = check["fact"]
                if refs and check["key"].startswith("rule:"):
                    fact = "；".join(dict.fromkeys(self.objects[key]["source"]["ref"] for key in refs))
                yield state, fact, refs, None

    def instances(self, code):
        stage = self.stages[code]
        completed = set(stage["output_ids"])
        records = dict.fromkeys((*stage["observed_ids"], *stage["input_ids"]))
        rows, seen = [], set()
        payments_here = {self.objects[key]["scope"].get("payment") for key in records
                         if self.objects[key]["object"] == "项目合同回款节点"}
        if code == "PM.08.07":
            payments_here.update(self.payments)
        for payment_id, payment in self.payments.items():
            if payment_id not in payments_here:
                continue
            item = self.payment_records.get(payment_id)
            rows.append({
                "id": item["id"] if item else payment_id,
                "label": payment["name"], "scope": self.payment_conditions[payment_id]["scope"],
                "scope_label": " · ".join(filter(None, (payment["contract_no"], payment["name"]))),
                "status": _payment_status(payment), "amount": payment["planned_amount"],
                "received_amount": payment["received_covered"], "outstanding_amount": payment["unpaid_amount"],
                "date": payment["planned_date"], "source": item["source"] if item else None,
            })
        for key in records:
            item = self.objects[key]
            source, scope, fields = item["source"], item["scope"], item["fields"]
            if item["object"] == "项目合同回款节点" or source["table"] == "projects" or not scope and key not in completed:
                continue
            origin = (source["table"], source["id"])
            if origin in seen:
                continue
            seen.add(origin)
            rows.append({"id": key, "label": item["label"], "scope_label": _scope_label(scope), "scope": scope,
                         "status": _record_status(item, key in completed), "date": item["date"], "source": source,
                         "amount": next((fields[name] for name in ("amount", "actual_amount", "allocated_amount",
                                                                  "planned_amount") if name in fields), None)})
        for check in stage["checks"]:
            for period in check.get("periods", ()):
                month = period["month"]
                rows.append({"id": f'{check["key"]}:{month}', "label": check["title"], "scope_label": month,
                             "scope": {"period": month}, "status": "逾期补报" if period["submitted"] else "缺报",
                             "date": period["submitted"] or period["deadline"], "amount": None, "source": None})
        if code == "PM.04.10":
            by_id = {item["id"]: balance for item, balance in self.loans}
            for row in rows:
                if row["id"] in by_id:
                    row.update(status="待冲抵", outstanding_amount=by_id[row["id"]])
        return rows


def _payment_status(payment):
    if payment["planned_amount"] is not None and payment["unpaid_amount"] <= .01:
        return "已回款"
    status = payment["precondition_status"]
    if payment["overdue_days"]:
        prefix = {"确认未完成": "前置未完成 · ", "缺少证据待核实": "前置待核实 · ",
                  "匹配待核对": "前置待核实 · "}.get(status, "")
        return prefix + "逾期"
    return "部分到账" if payment["received_covered"] else "待回款"


def _upstream(facts, code, anchor, issue, *, center):
    if center and (payment := facts.payment_conditions.get(anchor.get("payment"))):
        source = payment["precondition_activity"]
        if source in facts.stages and payment["state"] in ("blocked", "unverified"):
            refs = [item["id"] for item in facts.objects.values() if item["scope"].get("milestone")
                    and item["scope"]["milestone"] == anchor.get("milestone")
                    and instance_in_scope(item["scope"], anchor)]
            yield source, ("confirmed_blocker" if payment["state"] == "blocked" else "unverified"), (
                payment["precondition_milestone"] or "合同付款前置"), issue["blocker_text"], refs, payment["evidence_id"]
    if center:
        for key in issue["anchor_refs"]:
            for peer in facts.related[key]:
                record = facts.objects[peer]
                for source in facts.producers[peer]:
                    if source == code or not instance_in_scope(
                        record["scope"], anchor, allow_project_level=source in PROJECT_PREREQUISITES
                    ):
                        continue
                    problem = _strongest_problem(facts, source, {**record["scope"], **anchor})
                    if problem:
                        state, fact, refs, evidence = problem
                        yield source, _root_kind(state), record["object"], fact, [peer, *refs], evidence
    for edge in facts.handoffs_to[code]:
        missing = [row for row in edge["missing"] if instance_in_scope(
            row["scope"], anchor, allow_project_level=edge["required"])]
        if not missing:
            continue
        source = edge["source"]
        problem = _strongest_problem(facts, source, anchor)
        confirmed = edge["required"] and problem and problem[0] != "unverified"
        label = "、".join(dict.fromkeys(row["object"] for row in missing))
        yield source, ("confirmed_blocker" if confirmed else "unverified"), label, (
            problem[1] if confirmed else f"缺少交接凭据 · {label}"), problem[2] if confirmed else [], (
            problem[3] if confirmed else None)
    for route in facts.incoming[code]:
        source = route["source"]
        problem = _strongest_problem(facts, source, anchor)
        if problem:
            state, fact, refs, evidence = problem
            yield source, _root_kind(state), route["condition"] or "流程前置", fact, refs, evidence


def _strongest_problem(facts, source, anchor):
    problem = min(facts.problems(source, anchor), key=lambda problem: problem[0] == "unverified", default=None)
    stage = facts.stages[source]
    if problem or stage["state"] != "unverified":
        return problem
    proved = set(stage["output_ids"])
    refs = [item["id"] for item in facts.observed[source] if item["id"] not in proved and instance_in_scope(
        item["scope"], anchor, allow_project_level=source in PROJECT_PREREQUISITES)]
    return ("unverified", "已有业务记录，完成凭据待核实", refs, None) if refs else None


def _root_kind(state):
    return "unverified" if state == "unverified" else "confirmed_blocker"


def _downstream(facts, code, anchor, issue, *, center):
    loans = [(item, amount) for item, amount in facts.loans
             if instance_in_scope(item["scope"], anchor, allow_project_level=True)]
    balance = sum(amount for _, amount in loans)
    if center and issue.get("payment") and facts.payments[anchor["payment"]]["overdue_days"]:
        if balance - facts.available_offset > .01:
            yield "PM.04.10", "confirmed_block", "客户回款到账后方可冲抵", (
                f"待冲抵借款 {_money(balance)}"), [item["id"] for item, _ in loans], None
    for edge in facts.handoffs_from[code]:
        if not edge["required"]:
            continue
        target = edge["target"]
        stage = facts.stages[target]
        if target == "PM.04.10" and balance - facts.available_offset <= .01:
            continue
        completed = set(stage["output_ids"]) if stage["state"] == "completed" else set()
        relevant = [item for item in facts.observed[target]
                    if item["id"] not in completed and instance_in_scope(item["scope"], anchor)]
        eligible = stage["eligible"] and stage["state"] != "completed" and (
            not anchor or any(instance_in_scope(scope, anchor) for scope in stage["eligible_scopes"]))
        if not relevant and not eligible:
            continue
        missing = [row for row in edge["missing"] if instance_in_scope(row["scope"], anchor)]
        refs = [item["id"] for item in relevant]
        names = "、".join(dict.fromkeys(row["object"] for row in missing))
        if edge["state"] == "missing" and missing:
            yield target, "confirmed_block", names, f"同范围缺少交接输入 · {names}", refs, None
        else:
            yield target, "conditional_impact", "跨流程交接", "交接需满足流程条件", refs, None


def _node(stage, col, certainty, fact, refs):
    code = stage["key"]
    state = {"confirmed_blocker": "blocked", "confirmed_block": "blocked", "unverified": "unverified"}.get(
        certainty, stage["state"])
    if certainty == "confirmed_blocker" and stage["state"] == "inverted":
        state = "inverted"
    return {"id": code, "activity": code, "col": col, "hop": abs(col), "name": stage["name"],
            "process_name": stage["process_name"], "process_id": stage["process_id"], "role": stage["owner_role"],
            "state": state, "certainty": certainty, "key_fact": fact, "instance_refs": list(dict.fromkeys(refs))}


def _record_evidence(item):
    return {"instance_id": item["id"], "object": item["object"], "source": item["source"],
            "scope": item["scope"], "date": item["date"]}


def _reaches(outgoing, start, target):
    queue, seen = [start], {start}
    while queue:
        current = queue.pop()
        if current == target:
            return True
        for peer in outgoing[current] - seen:
            seen.add(peer)
            queue.append(peer)
    return False


def build_scoped_causal_graph(facts, issue):
    code, anchor = issue["activity"], issue["scope"]
    nodes = {code: _node(facts.stages[code], 0, issue["certainty"], issue["blocker_text"], issue["anchor_refs"])}
    edges, outgoing = {}, defaultdict(set)
    checked = defaultdict(set)
    for direction, neighbours in ((-1, _upstream), (1, _downstream)):
        queue = deque([code])
        while queue:
            current = queue.popleft()
            col = nodes[current]["col"] + direction
            for peer, kind, label, fact, refs, evidence in neighbours(facts, current, anchor, issue, center=current == code):
                source, target = (peer, current) if direction < 0 else (current, peer)
                pair = source, target
                existing = edges.get(pair)
                if not existing and _reaches(outgoing, target, source):
                    continue
                if not existing or CERTAINTY_ORDER[kind] < CERTAINTY_ORDER[existing["kind"]]:
                    outgoing[source].add(target)
                    edges[pair] = {"source": source, "target": target, "kind": kind, "label": label}
                node = nodes.get(peer)
                if node is None:
                    nodes[peer] = _node(facts.stages[peer], col, kind, fact, refs)
                    queue.append(peer)
                elif CERTAINTY_ORDER[kind] < CERTAINTY_ORDER[node["certainty"]]:
                    nodes[peer] = _node(facts.stages[peer], node["col"], kind, fact, [*node["instance_refs"], *refs])
                else:
                    node["instance_refs"] = list(dict.fromkeys([*node["instance_refs"], *refs]))
                if evidence is not None:
                    checked[peer].add(evidence)
    for node in nodes.values():
        sources = {("evidence_items", str(key)) for key in checked.get(node["id"], ())}
        for key in node["instance_refs"]:
            source = facts.objects[key]["source"]
            sources.add((source["table"], str(source["id"])))
        node["evidence_count"] = len(sources)
    center = {**nodes[code], "subject": issue["subject_label"], "metric": issue["metric_text"],
              "owner": issue["owner"], "scope": anchor}
    nodes[code] = center
    ordered_nodes = sorted(nodes.values(), key=lambda node: (
        node["col"], -1 if node["state"] == "inverted" else CERTAINTY_ORDER.get(node["certainty"], 5), node["id"],
    ))
    evidence = [_record_evidence(facts.objects[key]) for key in dict.fromkeys(
        key for node in nodes.values() for key in node["instance_refs"])]
    for key in sorted(set().union(*checked.values())):
        row = facts.evidences[key]
        evidence.append({"instance_id": f"evidence:{key}", "object": "核验凭据", "date": row["evidence_date"],
                         "scope": row["scope"], "source": {"id": key, "ref": row["ref"],
                         "attachment": bool(row["attachment_name"]), "import_batch_id": None}})
    pending = []
    for node in nodes.values():
        activity = node["activity"]
        for check in facts.stages[activity]["checks"]:
            if check["state"] == "unverified" and facts.check_in_scope(check, anchor, activity in PROJECT_PREREQUISITES):
                pending.append({"activity": activity, "key": check["key"], "title": check["title"], "detail": check["fact"]})
    if issue["certainty"] == "unverified" and not pending:
        pending.append({"activity": code, "title": issue["title"], "detail": issue["blocker_text"]})
    meta = {
        "total_nodes": len(nodes),
        "confirmed_count": sum(node["certainty"] in CONFIRMED for node in nodes.values()),
        "unverified_count": sum(node["certainty"] == "unverified" for node in nodes.values()),
        "max_up_hops": -ordered_nodes[0]["col"],
        "max_down_hops": ordered_nodes[-1]["col"],
    }
    return {"center": center, "nodes": ordered_nodes, "edges": list(edges.values()), "meta": meta,
            "unverified_items": pending, "evidence": evidence}


def _issue(facts, finding, code, scope, subject, metric, rank, certainty, amount, refs, **overrides):
    stage = facts.stages[code]
    result = {
        "id": "issue:" + finding["finding_key"],
        "title": finding["title"], "blocker_text": finding["fact"], "alert_level": finding["alert_level"],
        "owner": finding.get("owner_name") or stage["owner_role"], "activity": code, "process_id": stage["process_id"],
        "scope": scope, "subject_label": subject, "metric_text": metric, "certainty": certainty,
        "anchor_refs": refs, "priority": (rank, -ALERT_SEVERITY.get(finding["alert_level"], 0), -amount),
        **overrides,
    }
    if rank == 1:
        result["priority"] = (rank, -amount, -ALERT_SEVERITY.get(result["alert_level"], 0))
    return result


def _payment_issue(facts, payment, finding):
    payment_id = payment["id"]
    condition = facts.payment_conditions[payment_id]
    blocked = condition["state"] == "blocked"
    amount = payment["unpaid_amount"]
    level = payment["alert_level"]
    if blocked and ALERT_SEVERITY.get(level, 0) < ALERT_SEVERITY["橙"]:
        level = "橙"
    if level not in ("红", "橙", "黄"):
        return None
    metric = f"逾期 {_money(amount)}"
    subject = " · ".join(filter(None, (payment["contract_no"], payment["name"])))
    row = facts.payment_records.get(payment_id)
    proof = facts.evidences.get(condition["evidence_id"], {})
    return _issue(
        facts, {**finding, "alert_level": level}, condition["activity"], condition["scope"],
        f'{subject}（计划 {_money(payment["planned_amount"] or 0)}）', metric,
        1 if blocked else 3, "confirmed_blocker" if blocked else "unverified", amount,
        [row["id"]] if row else [], id=f"issue:receivable:overdue:{payment_id}", title=f"{subject} · {metric}",
        blocker_text=proof.get("note") or condition["fact"], payment=True,
    )


def _other_issues(facts, detail, finding, issue):
    key = finding["finding_key"]
    code = finding["stage_key"]
    refs = set(issue.get("instance_ids", ()))
    source_refs = set(finding.get("source_refs", ()))
    stage = facts.stages[code]
    concept = finding["flow_attribution"]["canonical_id"]
    refs.update(item_id for item_id in (*stage["input_ids"], *stage["observed_ids"])
                if facts.objects[item_id]["canonical_id"] == concept and facts.objects[item_id]["source"]["ref"] in source_refs)
    records = [item for item in facts.objects.values() if item["id"] in refs]
    periods = sorted({row["month"] for row in issue.get("periods", ())})
    if key == "labor:unconfirmed_dual_sign":
        code = "PM.05.05"
        periods = sorted(detail["metrics"]["labor_crosscheck"]["unconfirmed_months"])
    elif (key.startswith("labor:") or key.startswith("rule:") and code.startswith("PM.05.")) and not periods:
        periods = sorted({item["scope"]["period"] for item in records if item["scope"].get("period")})
    if periods:
        scopes = [{"period_list": periods}]
    else:
        contracts = sorted({item["scope"]["contract"] for item in records if item["scope"].get("contract")})
        scopes = [{"contract": contract} for contract in contracts] or [{}]
    amount = finding.get("impact_amount") or 0
    inverted = issue.get("risk_kind") == "倒挂" or finding["risk_nature"] == "倒挂"
    if inverted:
        rank, certainty = 0, "confirmed_blocker"
    elif key.startswith(("sla:", "rule:")) or key == "labor:unconfirmed_dual_sign":
        rank, certainty = 2, "rule"
    elif finding["risk_nature"] == "已发生事实":
        rank, certainty = 2, "observed"
    else:
        rank, certainty = 3, "forecast" if "预测" in finding["risk_nature"] else "unverified"
    for scope in scopes:
        scoped = [item for item in records if instance_in_scope(item["scope"], scope)]
        scoped_amount = amount if len(scopes) == 1 else 0
        metric = _period_metric(periods) if periods and (issue.get("periods") or key == "labor:unconfirmed_dual_sign") else (
            _money(scoped_amount) if scoped_amount else "")
        if inverted and not metric:
            metric = "流程倒挂"
        primary = finding["title"] if len(scopes) == 1 else f'{finding["title"]} · {scope["contract"]}'
        # Aggregate findings often include amounts or facts from other contracts.
        if len(scopes) > 1:
            primary = f'{stage["name"]} · {scope["contract"]}'
        result = _issue(facts, finding, code, scope, scope.get("contract") or (
            "、".join(periods) if periods else "项目级"), metric, rank, certainty, scoped_amount,
            [item["id"] for item in scoped], title=primary)
        if len(scopes) > 1:
            result.update(id=f'{result["id"]}:{scope["contract"]}',
                          blocker_text="；".join(dict.fromkeys(item["label"] for item in scoped)))
        yield result


def _headline(stage, checks, payments, instances):
    if stage["inversion_count"]:
        return f'倒挂 {stage["inversion_count"]} 项'
    if payments:
        return f'逾期 {_money(sum(item["unpaid_amount"] for item in payments))}（{len(payments)} 笔）'
    periods = {row["month"] for check in checks for row in check.get("periods", ())}
    if periods:
        return f"缺 {len(periods)} 期"
    rules = sum(check["state"] == "rule" or check["key"].startswith("payment:") and check["state"] == "blocked"
                for check in checks)
    if rules:
        return f"规则预警 {rules} 项"
    if stage["missing_count"]:
        return f'缺 {stage["missing_count"]} 项凭据'
    return f"已有 {len(instances)} 条记录" if instances else ""


def build_process_swimlane(process, stages, routes, handoffs, facts):
    codes = {stage["key"] for stage in stages}
    routes = [edge for edge in routes if edge["source"] in codes and edge["target"] in codes]
    edges = defaultdict(list)
    degree = dict.fromkeys((stage["key"] for stage in stages), 0)
    depth = dict.fromkeys(degree, 0)
    for edge in routes:
        if edge["kind"] not in RETURN_KINDS:
            edges[edge["source"]].append(edge["target"])
            degree[edge["target"]] += 1
    queue = deque(code for code, count in degree.items() if count == 0)
    while queue:
        source = queue.popleft()
        for target in edges[source]:
            depth[target] = max(depth[target], depth[source] + 1)
            degree[target] -= 1
            if degree[target] == 0:
                queue.append(target)
    roles = {stage["actor_roles"][0] if stage["actor_roles"] else "责任角色待核定" for stage in stages}
    lanes = sorted(roles, key=lambda role: (ROLE_ORDER.index(role) if role in ROLE_ORDER else len(ROLE_ORDER), role))
    nodes = []
    for stage in stages:
        code = stage["key"]
        role, *co_roles = stage["actor_roles"] or ["责任角色待核定"]
        instances = facts.instances(code)
        payments = [facts.payments[row["scope"]["payment"]] for row in instances
                    if "received_amount" in row and facts.payments[row["scope"]["payment"]]["overdue_days"]]
        nodes.append({
            "code": code, "name": stage["name"], "role": role, "co_roles": co_roles,
            "lane_index": lanes.index(role), "col_index": depth[code],
            "state": stage["state"], "status": stage["status"], "color": stage["color"],
            "headline_metric": _headline(stage, stage["checks"], payments, instances), "instances": instances,
        })
    anchors = []
    for edge in handoffs:
        if not edge["source"] or (edge["source"] in codes) == (edge["target"] in codes):
            continue
        incoming = edge["target"] in codes
        local, peer = (edge["target"], edge["source"]) if incoming else (edge["source"], edge["target"])
        target = facts.stages[peer]
        anchors.append({"activity": local, "peer_activity": peer, "peer_name": target["name"],
                        "process_id": target["process_id"], "incoming": incoming})
    return {**process, "lanes": lanes, "nodes": nodes, "column_count": max(depth.values(), default=0) + 1,
            "routes": [{key: edge[key] for key in ("source", "target", "kind", "state", "condition")} for edge in routes],
            "handoffs": anchors}


def build_project_causal_view(detail):
    lifecycle = detail["process_lifecycle"]
    facts = _ProjectFacts(detail)
    findings = {item["finding_key"]: item for item in detail["findings"]}
    raw_issues = {
        item[field]: item for group, field in (
            ("inversions", "inversion_key"), ("rule_alerts", "rule_key"), ("sla_alerts", "sla_key"),
        ) for item in lifecycle[group]
    }
    candidates = []
    for payment in facts.payments.values():
        if not payment["overdue_days"]:
            continue
        finding = findings.get(f'rule:payment:{payment["id"]}') or findings.get("receivable:overdue")
        if finding and (issue := _payment_issue(facts, payment, finding)):
            candidates.append(issue)
    for key, finding in findings.items():
        if (key.startswith(("gap:", "evidence:", "rule:payment:")) or key == "receivable:overdue"
            or finding["alert_level"] not in ("红", "橙", "黄") or not finding.get("stage_key")):
            continue
        candidates.extend(_other_issues(facts, detail, finding, raw_issues.get(key, {})))
    candidates.sort(key=lambda item: (*item["priority"], item["id"]))
    grouped = {}
    for issue in candidates:
        identity = issue["activity"], _scope_key(issue["scope"])
        if identity in grouped:
            grouped[identity]["anchor_refs"].extend(issue["anchor_refs"])
        else:
            grouped[identity] = issue
    chains, graphs = [], {}
    for issue in grouped.values():
        graph = build_scoped_causal_graph(facts, issue)
        issue_id = issue["id"]
        graphs[issue_id] = graph
        chain = {key: value for key, value in issue.items() if key not in ("priority", "anchor_refs", "payment")}
        chain["summary_line"] = " · ".join(filter(None, (chain["title"], chain["blocker_text"], chain["owner"])))
        chains.append({**chain, "causal_graph": graph})
    by_process = defaultdict(list)
    for stage in lifecycle["stages"]:
        by_process[stage["process_id"]].append(stage)
    swimlanes = [build_process_swimlane(process, by_process[process["id"]], lifecycle["routes"],
                                       lifecycle["handoffs"], facts) for process in lifecycle["processes"]]
    todos = [{"activity": stage["key"], "process_id": stage["process_id"], "title": stage["name"],
              "owner": stage["owner_role"], "inputs": [item["name"] for item in stage["input_specs"]]}
             for stage in lifecycle["stages"] if stage["state"] == "ready"][:3] if not chains else []
    return {"issue_chains": chains, "causal_graphs": graphs, "swimlanes": swimlanes, "next_todos": todos}
