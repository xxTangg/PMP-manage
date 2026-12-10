"""Trace metric findings through local evidence and published AutoOnto activities."""

from __future__ import annotations

from collections import defaultdict
from datetime import date
from typing import Any, Dict, List, Optional

from pmp.domain.config import ALERT_SEVERITY
from pmp.domain.forecast.common import _estimate_remaining_months
from pmp.domain.ontology import load_ontology
from pmp.domain.models import BaselinePlan, CostAndCashLedger, Project
from pmp.domain.rules import _parse_date, monthly_ledger_series


def evaluate_etc_understatement_finding(
    project: Project,
    baseline: Optional[BaselinePlan],
    ledgers: List[CostAndCashLedger],
    snapshots: List[Dict[str, Any]],
    cost_eval: Dict[str, Any],
    as_of: date,
) -> Optional[Dict[str, Any]]:
    """缺陷 I（防刷信用卡）：当趋势完工成本(Trend-EAC)显著高于申报 EAC 超目标成本 10% 时，直接产出可升灯的预测风险异常。"""
    if project.status in ("商机筹备", "已关闭", "已终止"):
        return None
    target_cost = float(cost_eval.get("target_cost") or 0.0)
    actual_cost = float(cost_eval.get("actual_cost") or 0.0)
    eac_cost = float(cost_eval.get("projected_total_cost") or 0.0)
    contract_amount = float(cost_eval.get("contract_amount") or 0.0)
    if not cost_eval.get("eac_reliable") or target_cost <= 0:
        return None

    ordered_snaps = sorted(
        snapshots or [],
        key=lambda s: (str(s.get("snapshot_date") or ""), int(s.get("id") or 0)),
    )
    monthly_burn_rate: Optional[float] = None
    burn_source = ""
    if len(ordered_snaps) >= 2:
        d0 = _parse_date(ordered_snaps[0].get("snapshot_date"))
        d1 = _parse_date(ordered_snaps[-1].get("snapshot_date"))
        if d0 and d1 and (d1 - d0).days >= 7:
            c0 = float((ordered_snaps[0].get("metrics") or {}).get("actual_cost") or 0.0)
            c1 = float((ordered_snaps[-1].get("metrics") or {}).get("actual_cost") or 0.0)
            if c1 - c0 > 0:
                monthly_burn_rate = round((c1 - c0) / ((d1 - d0).days / 30.0), 2)
                burn_source = f"近 {len(ordered_snaps)} 期快照"

    if monthly_burn_rate is None:
        ledger_dicts = [r.to_dict() if hasattr(r, "to_dict") else r for r in ledgers]
        series, _ = monthly_ledger_series(ledger_dicts, ordered_snaps, as_of)
        cost_months = [(ym, v["actual_cost"]) for ym, v in series.items() if v["actual_cost"] > 0]
        if len(cost_months) >= 2:
            recent = cost_months[-4:]
            monthly_burn_rate = round(sum(x[1] for x in recent) / len(recent), 2)
            burn_source = f"近 {len(recent)} 个月成本台账"
        elif len(cost_months) == 1 and cost_months[0][1] > 0:
            elapsed_days = int(getattr(baseline, "actual_elapsed_days", 0) or 0)
            months_elapsed = max(1.0, elapsed_days / 30.0) if elapsed_days > 0 else 1.0
            monthly_burn_rate = round(cost_months[0][1] / months_elapsed, 2)
            burn_source = "单月成本流水折算"

    if monthly_burn_rate is None or monthly_burn_rate <= 0:
        return None

    rem_months = _estimate_remaining_months(baseline.to_dict() if baseline else None, cost_eval, as_of)
    if rem_months <= 0:
        return None
    trend_eac = round(actual_cost + monthly_burn_rate * rem_months, 2)
    gap = round(trend_eac - eac_cost, 2)
    if gap <= target_cost * 0.10:
        return None

    projected_loss = contract_amount > 0 and trend_eac > contract_amount
    level = "红" if projected_loss or gap > target_cost * 0.25 else "橙"
    return {
        "finding_key": "cost:etc_understatement",
        "risk_type": "成本与利润真实性",
        "risk_nature": "预测风险",
        "alert_level": level,
        "supervision_level": "项目管理部专项督办" if level == "红" else "分支机构与项目管理部复核",
        "title": f"申报剩余成本(ETC)疑似低估 ¥{gap / 10000:,.2f}万（防刷信用卡）",
        "fact": (
            f"按{burn_source}测算月均燃尽 ¥{monthly_burn_rate / 10000:,.2f}万、剩余 {rem_months:.1f} 个月，"
            f"趋势完工成本(Trend-EAC)达 ¥{trend_eac / 10000:,.2f}万，高于当前申报 EAC（¥{eac_cost / 10000:,.2f}万）"
            f"约 ¥{gap / 10000:,.2f}万（超目标成本 {gap / target_cost * 100:.1f}%）。"
        ),
        "impact": "当前账面看似未超支或毛利尚可，但若按现状花钱速度推进，后期亏损将在验收/决算阶段集中爆发。",
        "impact_amount": gap,
        "impact_metric_value": round(gap / target_cost * 100.0, 1),
        "calculation_basis": "Trend-EAC = 实际成本 + 月均燃尽速率 × 剩余预计月数；与申报 EAC 差额超过目标成本 10% 即触发预警。",
        "policy_clause": "《销售项目管理办法》第37条、第44条",
        "verify_actions": [
            "要求项目经理按剩余任务量、在途外协与采购合同逐项重估真实 ETC，禁止通过压低剩余成本掩盖当期亏损。",
        ],
        "source_refs": [burn_source],
    }


def _reachable(start, edges, max_depth=4, *, endpoint="target"):
    """Keep the shortest route to each activity within the hop limit."""
    found = {start: []}
    queue = [start]
    for node in queue:
        if len(found[node]) >= max_depth:
            continue
        for edge in edges.get(node, ()):
            target = edge[endpoint]
            if target not in found:
                found[target] = [*found[node], edge]
                queue.append(target)
    return found


_CAUSE_PRIORITY = {"inverted": 0, "blocked": 1, "rule": 2, "unverified": 3}


def _prioritize_roots(roots):
    return sorted(roots, key=lambda item: (
        item["hop"], _CAUSE_PRIORITY.get(item["state"], len(_CAUSE_PRIORITY)), item["activity"],
    ))[:5]


def _root(stage, payload, missing, required, hop, kind):
    return {
        "activity": stage["key"], "name": stage["name"], "process": stage["process_name"],
        "state": stage["state"], "status": stage["status"], "reason": stage["reason"],
        "payload": payload, "missing": missing, "required": required, "hop": hop, "kind": kind,
    }


def _upstream(code, stages, reverse):
    roots = {}

    def record(source, edge, hop):
        stage = stages[source]
        roots[source] = _root(stage, edge.get("payload") or [edge.get("condition") or stage["name"]],
                              edge.get("missing") or [], bool(edge.get("required")), hop, edge["edge_kind"])

    direct = sorted((edge for edge in reverse[code] if edge["edge_kind"] == "handoff"
                     and edge["state"] == "missing"), key=lambda edge: not edge["required"])
    for edge in direct:
        source = edge["source"]
        if source != code and source not in roots:
            record(source, edge, 1)
    for source, route in _reachable(code, reverse, max_depth=3, endpoint="source").items():
        if route and source not in roots and stages[source]["state"] in _CAUSE_PRIORITY:
            record(source, route[-1], len(route))
    return roots


def _downstream(code, stages, edges):
    processes = {stages[code]["process_id"]}
    affected = []
    for target, route in _reachable(code, edges).items():
        stage = stages[target]
        if stage["process_id"] in processes:
            continue
        processes.add(stage["process_id"])
        hop = len(route)
        direct = hop <= 2 or any(edge.get("required") for edge in route)
        observed = all(edge["state"] in ("active", "ready") for edge in route)
        affected.append({
            "activity": target, "name": stage["name"], "process": stage["process_name"],
            "path": [code, *(edge["target"] for edge in route)], "hop": hop,
            "impact_tier": "直接阻塞" if direct else "间接波及",
            "state": "已观察交接" if observed else "可能影响",
        })
    return sorted(affected, key=lambda item: (
        item["impact_tier"] != "直接阻塞", item["state"] != "已观察交接", item["hop"],
    ))[:5]


def attach_lifecycle_linkage(project, process_eval, findings, attribution):
    ontology = load_ontology()
    stages = {item["key"]: item for item in process_eval["stages"]}
    objects = {item["id"]: item for item in process_eval["objects"]}
    by_type = defaultdict(list)
    payment_ids = {}
    for item in objects.values():
        by_type[item["canonical_id"]].append(item)
        if item["object"] == "项目合同回款节点":
            payment_ids[item["scope"]["payment"]] = item["id"]
    edges, reverse = defaultdict(list), defaultdict(list)
    for kind, records in (("route", process_eval["routes"]), ("handoff", process_eval["handoffs"])):
        for edge in records:
            if edge["source"] and edge["state"] != "inactive" and edge["kind"] not in ("return", "withdraw"):
                edges[edge["source"]].append(edge)
                reverse[edge["target"]].append({**edge, "edge_kind": kind})
    by_finding = {
        issue[field]: issue for group, field in (
            ("inversions", "inversion_key"), ("evidence_gaps", "gap_key"), ("sla_alerts", "sla_key"),
            ("rule_alerts", "rule_key"),
        ) for issue in process_eval[group]
    }
    links = defaultdict(set)
    for edge in process_eval["entity_links"]:
        if edge["kind"] != "observed_association":
            links[edge["source"]].add(edge["target"])
            links[edge["target"]].add(edge["source"])
    buckets = defaultdict(list)
    cause_paths = []
    topology = {}
    finding_impacts = {}
    metric_objects = {
        **ontology.bindings["metricObjects"],
        "quality:satisfaction": next(check["objectId"] for check in ontology.evidence["PM.10.02"]
                                     if check["key"] == "satisfaction"),
    }
    payment_blockers = {entry["payment_node_id"]: entry for entry in process_eval["payment_conditions"]
                        if entry["state"] == "blocked" and entry["overdue"]}
    for finding in findings:
        key = finding["finding_key"]
        issue = by_finding.get(key, {})
        concept = metric_objects.get(key) or metric_objects.get(key.split(":", 1)[0])
        samples = by_type[concept]
        source_refs = set(finding.get("source_refs", ()))
        source_refs.update(issue.get("source_refs", ()))
        exact = [item for item in samples if item["source"]["ref"] in source_refs]
        choices = ontology.producers[concept] or ontology.consumers[concept]
        if issue:
            stage = stages[issue["stage_key"]]
        elif choices:
            options = [stages[s["code"]] for s in choices]
            exact_ids = {item["id"] for item in exact}
            stage = max(options, key=lambda s: (
                len(exact_ids.intersection(s["output_ids"])), bool(s["output_ids"]), bool(s["missing_count"]),
                bool(s["input_ids"]), -s["order"],
            ))
        else:
            continue
        code = stage["key"]
        payment_nodes = [*finding.get("payment_node_ids", ()), issue.get("payment_node_id")]
        evidence_ids = set(issue.get("instance_ids", ())) & objects.keys()
        evidence_ids.update(payment_ids[node] for node in payment_nodes if node in payment_ids)
        evidence_ids.update(item["id"] for item in exact)
        evidence_ids.update(key for key in stage["output_ids"] if not concept or objects[key]["canonical_id"] == concept)
        if not evidence_ids and concept:
            evidence_ids.update(key for key in stage["input_ids"] if objects[key]["canonical_id"] == concept)
            if not evidence_ids:
                evidence_ids.update(item["id"] for item in samples)
        # Expand confirmed instance links one hop. A possible association is never evidence.
        for item_id in tuple(evidence_ids):
            evidence_ids.update(links[item_id])
        relevant = sorted((objects[item_id] for item_id in evidence_ids),
                          key=lambda v: (v["date"], v["id"]), reverse=True)[:12]
        evidence_refs = [
            {"instance_id": item["id"], "object": item["object"], "source": item["source"],
             "scope": item["scope"], "date": item["date"]} for item in relevant
        ]
        owner_roles = ontology.steps[code]["roles"]
        owner = "、".join(
            f"项目经理（{project.project_manager}）" if r == "项目经理" and project.project_manager else
            f"销售经理（{project.sales_owner}）" if r == "销售经理" and project.sales_owner else
            f"分支机构（{project.branch}）" if r == "分支机构" and project.branch else r for r in owner_roles
        )
        finding.update(stage_key=code, stage_name=stage["name"], stage_order=stage["order"],
                       owner_role=stage["owner_role"], owner_name=owner, process_name=stage["process_name"])
        if code not in topology:
            topology[code] = _upstream(code, stages, reverse), _downstream(code, stages, edges)
        roots, downstream = topology[code]
        roots = roots.copy()
        # A contract can explicitly require acceptance even across disconnected published branches.
        for payment_id in payment_nodes:
            blocker = payment_blockers.get(payment_id)
            source = stages.get(blocker["precondition_activity"]) if blocker else None
            if source and source["key"] != code and source["state"] in _CAUSE_PRIORITY:
                roots[source["key"]] = _root(source, [blocker["precondition_milestone"]], [], True, 1, "contract")
        upstream = _prioritize_roots(roots.values())
        missing = [{"key": c["key"], "title": c["title"], "detail": c["fact"]}
                   for c in stage["checks"] if c["missing"]]
        path = {
            "finding_key": key, "title": finding["title"], "alert_level": finding["alert_level"],
            "canonical_id": concept, "activity": code, "activity_name": stage["name"], "process": stage["process_name"],
            "process_id": stage["process_id"],
            "version": stage["process_version"], "owner": owner, "missing": missing,
            "upstream": upstream, "downstream": downstream, "evidence": evidence_refs,
            "source_refs": sorted(source_refs),
            "assessment": "有本地记录" if issue or evidence_refs else "待核实",
            **({"periods": issue["periods"]} if "periods" in issue else {}),
        }
        finding["flow_attribution"] = path
        if not key.startswith("gap:"):
            cause_paths.append(path)
            finding_impacts[key] = finding.get("impact_amount", 0)
        signal = {**finding, "verify_action": (finding.get("verify_actions") or [""])[0]}
        stages[code]["stage_signals"].append(signal)
        buckets[stage["process_id"]].append(signal)
    cause_paths.sort(key=lambda path: (
        path["finding_key"].startswith("sla:"), -ALERT_SEVERITY.get(path["alert_level"], 0),
        -float(finding_impacts[path["finding_key"]] or 0), path["activity"],
    ))
    attribution["flow_paths"] = cause_paths
    attribution["lifecycle_pillars"] = []
    for model_id, found in buckets.items():
        found.sort(key=lambda i: (-ALERT_SEVERITY.get(i["alert_level"], 0), -i.get("impact_amount", 0)))
        top = found[0]
        level = top["alert_level"]
        attribution["lifecycle_pillars"].append({
            "key": model_id, "title": top["process_name"], "subtitle": stages[top["stage_key"]]["process_version"],
            "tone": "tone-red" if level == "红" else "tone-orange" if level in ("橙", "黄") else "tone-green",
            "alert_level": level, "count": len(found),
            "total_impact_amount": round(max(i.get("impact_amount", 0) for i in found), 2),
            "primary_stage_key": top["stage_key"], "primary_stage_order": top["stage_order"],
            "primary_stage_name": top["stage_name"], "top_owner": top["owner_name"],
            "headline": top["title"], "items": found,
        })
