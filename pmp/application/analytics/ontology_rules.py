"""运行态本体规则编译治理、干跑验真与通用本体骨架只读穿透查询。"""

from __future__ import annotations

from collections import Counter, defaultdict, deque
from datetime import date
from typing import Any, Dict, List, Optional, Set

from pmp.domain.models import CompiledOntologyRule
from pmp.domain.ontology import (
    eval_expression_with_evidence,
    format_evidence_summary,
    is_placeholder_expression,
    load_ontology,
    rule_text_hash,
    validate_rule_ast,
)
from pmp.domain.process_engine import _resolve_rule_execution
from pmp.infra.repos import CompiledRuleRepo


class OntologyRulesQueryMixin:
    """提供本地编译规则状态、干跑、启停，以及面向 AI 的 3 个通用本体骨架只读工具底座。"""

    def _collect_projected_objects(self, as_of: Optional[date] = None) -> Dict[str, List[Dict[str, Any]]]:
        """收集全库所有项目在本体投影层生成的对象实例，按 canonical_id 分组。"""
        with self.db.read_session() as conn:
            summaries, *_ = self._portfolio(conn, as_of)
        by_object: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        for summary in summaries.values():
            proj = summary["project"]
            as_of_str = summary["metrics"]["as_of_date"]
            for obj in summary["process_lifecycle"].get("objects", ()):
                by_object[obj["canonical_id"]].append({
                    "project_id": proj["id"],
                    "project_code": proj.get("project_code") or "",
                    "project_name": proj["name"],
                    "as_of_date": as_of_str,
                    "instance": obj,
                })
        return by_object

    def list_ontology_rule_statuses(self) -> Dict[str, Any]:
        """列出全部 AutoOnto 本体规则的本地可执行/编译状态与漂移检测结果。"""
        ontology = load_ontology()
        warning_ids = set(ontology.bindings.get("warningRules") or [])
        with self.db.read_session() as conn:
            compiled_map = CompiledRuleRepo.list_active_map(conn)

        obj_by_rule: Dict[str, List[Dict[str, str]]] = defaultdict(list)
        for obj_id, obj in ontology.objects.items():
            for rid in obj.get("rules", ()):
                obj_by_rule[rid].append({"object_id": obj_id, "object_name": obj["name"]})

        steps_by_rule: Dict[str, List[Dict[str, str]]] = defaultdict(list)
        for code, step in ontology.steps.items():
            for rid in step.get("ruleIds", ()):
                steps_by_rule[rid].append({"activity": code, "name": step["name"]})

        items: List[Dict[str, Any]] = []
        counts: Counter = Counter()
        for rule_id, rule_entry in ontology.rules.items():
            _, name, expr_text, citation, native_ast, mandatory = rule_entry
            eff_expr, _, compile_status, compiled_obj = _resolve_rule_execution(
                ontology, rule_id, compiled_map, warning_ids
            )
            counts[compile_status] += 1
            items.append({
                "rule_id": rule_id,
                "name": name,
                "expression_text": expr_text or "",
                "citation": citation or "",
                "mandatory": bool(mandatory),
                "source_text_hash": rule_text_hash(rule_entry),
                "compile_status": compile_status,
                "executable": eff_expr is not None,
                "has_native_ast": native_ast is not None,
                "native_is_placeholder": bool(native_ast is not None and is_placeholder_expression(native_ast)),
                "default_match_when": "true" if rule_id in warning_ids else "false",
                "bound_objects": obj_by_rule.get(rule_id, []),
                "bound_activities": steps_by_rule.get(rule_id, []),
                "compiled_rule": compiled_obj.to_dict() if compiled_obj else None,
            })

        return {
            "total": len(items),
            "counts": {
                "compiled_active": counts["compiled_active"],
                "native": counts["native"],
                "placeholder": counts["placeholder"],
                "unformalized": counts["unformalized"],
                "stale": counts["stale"],
            },
            "items": items,
        }

    def get_rule_compilation_context(
        self,
        rule_id: str,
        object_id: Optional[str] = None,
        as_of: Optional[date] = None,
    ) -> Dict[str, Any]:
        """组装供 AI 编译规则使用的严格上下文：规则原文 + 允许字段白名单 + 真实投影样本。"""
        ontology = load_ontology()
        if rule_id not in ontology.rules:
            raise KeyError(f"本体规则 ID 不存在：{rule_id}")
        _, name, expr_text, citation, native_ast, mandatory = ontology.rules[rule_id]
        warning_ids = set(ontology.bindings.get("warningRules") or [])
        by_object = self._collect_projected_objects(as_of=as_of)

        bound_objects = [
            obj_id for obj_id, obj in ontology.objects.items() if rule_id in obj.get("rules", ())
        ]
        bound_steps = [
            {"activity": code, "name": step["name"], "inputs": step["inputs"], "outputs": step["outputs"]}
            for code, step in ontology.steps.items()
            if rule_id in step.get("ruleIds", ())
        ]
        step_objects: List[str] = []
        for st in bound_steps:
            for cid in (*st["outputs"], *st["inputs"]):
                if cid in ontology.objects and cid not in step_objects:
                    step_objects.append(cid)

        candidate_ids = list(dict.fromkeys([
            *bound_objects,
            *step_objects,
            *(oid for oid in by_object if oid in ontology.objects),
        ]))

        if object_id:
            if object_id not in ontology.objects:
                raise KeyError(f"本体对象 ID 不存在：{object_id}")
            target_object_id = object_id
        else:
            target_object_id = next(
                (oid for oid in candidate_ids if by_object.get(oid)),
                candidate_ids[0] if candidate_ids else "",
            )

        if not target_object_id:
            raise ValueError(f"无法为规则「{name}」确定目标本体对象，请显式指定 object_id。")

        rows = by_object.get(target_object_id, [])
        field_set: Set[str] = set()
        for r in rows:
            field_set.update((r["instance"].get("fields") or {}).keys())
        if not field_set:
            for f in ontology.objects[target_object_id].get("fields") or ():
                if isinstance(f, dict) and f.get("key"):
                    field_set.add(str(f["key"]))
        allowed_fields = sorted(field_set)

        samples = []
        for r in rows[:3]:
            inst = r["instance"]
            samples.append({
                "project_id": r["project_id"],
                "project_name": r["project_name"],
                "instance_id": inst["id"],
                "label": inst.get("label") or "",
                "source_ref": (inst.get("source") or {}).get("ref") or "",
                "fields": inst.get("fields") or {},
            })

        candidate_objects = []
        for oid in candidate_ids[:12]:
            o_rows = by_object.get(oid, [])
            o_fields = sorted({k for r in o_rows for k in (r["instance"].get("fields") or {}).keys()})
            candidate_objects.append({
                "object_id": oid,
                "object_name": ontology.objects[oid]["name"],
                "instance_count": len(o_rows),
                "fields": o_fields,
            })

        return {
            "rule_id": rule_id,
            "rule_name": name,
            "expression_text": expr_text or "",
            "citation": citation or "",
            "mandatory": bool(mandatory),
            "source_text_hash": rule_text_hash(ontology.rules[rule_id]),
            "native_ast": native_ast,
            "default_match_when": "true" if rule_id in warning_ids else "false",
            "bound_activities": [{"activity": s["activity"], "name": s["name"]} for s in bound_steps],
            "target_object_id": target_object_id,
            "target_object_name": ontology.objects[target_object_id]["name"],
            "allowed_fields": allowed_fields,
            "instance_count": len(rows),
            "samples": samples,
            "candidate_objects": candidate_objects,
        }

    def dry_run_compiled_rule(
        self,
        rule_id: str,
        object_id: str,
        ast_json: Dict[str, Any],
        match_when: str = "true",
        as_of: Optional[date] = None,
    ) -> Dict[str, Any]:
        """在真实全库 SQLite 投影实例上确定性干跑候选规则 AST，返回命中明细与叶子证据。"""
        ontology = load_ontology()
        if rule_id not in ontology.rules:
            raise KeyError(f"本体规则 ID 不存在：{rule_id}")
        if object_id not in ontology.objects:
            raise KeyError(f"本体对象 ID 不存在：{object_id}")
        if match_when not in ("true", "false"):
            raise ValueError("match_when 必须为 'true' 或 'false'。")

        rule_entry = ontology.rules[rule_id]
        _, rule_name, _, _, _, _ = rule_entry
        by_object = self._collect_projected_objects(as_of=as_of)
        rows = by_object.get(object_id, [])
        field_set = {k for r in rows for k in (r["instance"].get("fields") or {}).keys()}
        if not field_set:
            for f in ontology.objects[object_id].get("fields") or ():
                if isinstance(f, dict) and f.get("key"):
                    field_set.add(str(f["key"]))
        allowed_fields = sorted(field_set)

        ok, errors = validate_rule_ast(
            ast_json,
            allowed_fields=allowed_fields if allowed_fields else None,
        )
        if not ok:
            return {
                "valid": False,
                "validation_errors": errors,
                "rule_id": rule_id,
                "rule_name": rule_name,
                "source_text_hash": rule_text_hash(rule_entry),
                "object_id": object_id,
                "object_name": ontology.objects[object_id]["name"],
                "match_when": match_when,
                "allowed_fields": allowed_fields,
                "summary": {
                    "evaluated_instances": 0,
                    "matched_count": 0,
                    "matched_projects_count": 0,
                    "unmatched_count": 0,
                    "unknown_count": 0,
                },
                "matched_samples": [],
                "unmatched_samples": [],
            }

        target_bool = match_when == "true"
        matched_samples: List[Dict[str, Any]] = []
        unmatched_samples: List[Dict[str, Any]] = []
        matched_projects: Set[int] = set()
        matched_count = 0
        unmatched_count = 0
        unknown_count = 0

        for r in rows:
            inst = r["instance"]
            val, ev = eval_expression_with_evidence(
                ast_json, inst.get("fields") or {}, {}, r["as_of_date"]
            )
            record = {
                "project_id": r["project_id"],
                "project_code": r["project_code"],
                "project_name": r["project_name"],
                "instance_id": inst["id"],
                "label": inst.get("label") or "",
                "source_ref": (inst.get("source") or {}).get("ref") or "",
                "result": val,
                "evidence": ev,
                "evidence_summary": format_evidence_summary(ev),
            }
            if val is target_bool:
                matched_count += 1
                matched_projects.add(int(r["project_id"]))
                if len(matched_samples) < 15:
                    matched_samples.append(record)
            elif val is None:
                unknown_count += 1
                if len(unmatched_samples) < 5:
                    unmatched_samples.append(record)
            else:
                unmatched_count += 1
                if len(unmatched_samples) < 5:
                    unmatched_samples.append(record)

        return {
            "valid": True,
            "validation_errors": [],
            "rule_id": rule_id,
            "rule_name": rule_name,
            "source_text_hash": rule_text_hash(rule_entry),
            "object_id": object_id,
            "object_name": ontology.objects[object_id]["name"],
            "match_when": match_when,
            "allowed_fields": allowed_fields,
            "summary": {
                "evaluated_instances": len(rows),
                "matched_count": matched_count,
                "matched_projects_count": len(matched_projects),
                "unmatched_count": unmatched_count,
                "unknown_count": unknown_count,
            },
            "matched_samples": matched_samples,
            "unmatched_samples": unmatched_samples,
        }

    def activate_compiled_rule(
        self,
        rule_id: str,
        object_id: str,
        ast_json: Dict[str, Any],
        *,
        match_when: str = "true",
        explanation: str = "",
        operator: str = "项目管理部",
        compiled_by: str = "",
        model_name: str = "",
        reason: str = "干跑验证通过并启用",
        as_of: Optional[date] = None,
    ) -> Dict[str, Any]:
        """校验并干跑候选规则，通过后持久化为本地生效规则（写入审计日志）。"""
        dry_run = self.dry_run_compiled_rule(
            rule_id=rule_id,
            object_id=object_id,
            ast_json=ast_json,
            match_when=match_when,
            as_of=as_of,
        )
        if not dry_run["valid"]:
            raise ValueError("规则 AST 校验未通过：" + "；".join(dry_run["validation_errors"]))

        rule = CompiledOntologyRule(
            id=None,
            rule_id=rule_id,
            rule_name=dry_run["rule_name"],
            source_text_hash=dry_run["source_text_hash"],
            object_id=object_id,
            match_when=match_when,
            ast_json=ast_json,
            explanation=explanation,
            status="active",
            compiled_by=compiled_by or operator,
            model_name=model_name,
            dry_run_summary=dry_run["summary"],
        )
        with self.db.transaction() as conn:
            saved = CompiledRuleRepo.activate(conn, rule, operator=operator, reason=reason)
        return {"compiled_rule": saved.to_dict(), "dry_run": dry_run}

    def disable_compiled_rule(
        self,
        rule_id: str,
        *,
        operator: str = "项目管理部",
        reason: str = "停用运行态编译规则",
    ) -> Dict[str, Any]:
        """停用指定规则的本地编译覆盖版本（自动回退到 AutoOnto 原生状态）。"""
        with self.db.transaction() as conn:
            disabled = CompiledRuleRepo.disable(conn, rule_id, operator=operator, reason=reason)
        if not disabled:
            raise KeyError(f"规则 {rule_id} 当前没有已启用的本地编译版本。")
        return {"disabled": True, "compiled_rule": disabled.to_dict()}

    # ------------------------------------------------------------------
    # Module 3: 面向 AI 问数的 3 个通用本体骨架只读穿透工具底座
    # ------------------------------------------------------------------

    def trace_ontology_skeleton(
        self,
        project_id: int,
        *,
        start_activity: str = "",
        direction: str = "both",
        max_hops: int = 4,
        as_of: Optional[date] = None,
    ) -> Dict[str, Any]:
        """沿 AutoOnto 流程活动、分支路由与跨流程交接骨架，向上游/下游追溯因果与缺口。"""
        detail = self.get_project_detail(project_id, as_of=as_of)
        lc = detail["process_lifecycle"]
        stages_by_code = {s["key"]: s for s in lc["stages"]}
        if start_activity and start_activity not in stages_by_code:
            raise KeyError(f"活动编码不存在：{start_activity}")

        hops = max(1, min(int(max_hops or 4), 8))
        dir_mode = direction if direction in ("upstream", "downstream", "both") else "both"

        if start_activity:
            anchors = [start_activity]
        else:
            abnormal = [
                s["key"] for s in lc["stages"]
                if s["state"] in ("inverted", "rule", "blocked", "unverified")
            ]
            anchors = abnormal[:6] if abnormal else [lc["current_stage"]["key"]]

        forward: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        backward: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        all_edges: List[Dict[str, Any]] = []
        for route in lc.get("routes", ()):
            edge = {
                "edge_type": "route",
                "source": route["source"],
                "target": route["target"],
                "kind": route.get("kind") or "advance",
                "state": route.get("state") or "pending",
                "condition": route.get("condition") or "",
                "required": bool(route.get("required")),
            }
            all_edges.append(edge)
            forward[edge["source"]].append(edge)
            backward[edge["target"]].append(edge)
        for h in lc.get("handoffs", ()):
            if not h.get("source") or not h.get("target"):
                continue
            edge = {
                "edge_type": "handoff",
                "source": h["source"],
                "target": h["target"],
                "kind": "handoff",
                "state": h.get("state") or "ready",
                "condition": h.get("payload") or "跨流程交接",
                "required": bool(h.get("required")),
                "missing_objects": [m["object"] for m in h.get("missing", ())],
            }
            all_edges.append(edge)
            forward[edge["source"]].append(edge)
            backward[edge["target"]].append(edge)

        visited: Dict[str, int] = {}
        queue = deque((a, 0) for a in anchors)
        while queue:
            code, dist = queue.popleft()
            if code in visited and visited[code] <= dist:
                continue
            visited[code] = dist
            if dist >= hops:
                continue
            if dir_mode in ("downstream", "both"):
                for e in forward.get(code, ()):
                    nxt = e["target"]
                    if nxt in stages_by_code and (nxt not in visited or visited[nxt] > dist + 1):
                        queue.append((nxt, dist + 1))
            if dir_mode in ("upstream", "both"):
                for e in backward.get(code, ()):
                    prv = e["source"]
                    if prv in stages_by_code and (prv not in visited or visited[prv] > dist + 1):
                        queue.append((prv, dist + 1))

        visited_set = set(visited.keys())
        visited_stages = []
        for code, dist in sorted(visited.items(), key=lambda kv: (kv[1], stages_by_code[kv[0]]["order"])):
            st = stages_by_code[code]
            visited_stages.append({
                "activity": code,
                "name": st["name"],
                "process_name": st["process_name"],
                "hop_distance": dist,
                "state": st["state"],
                "status": st["status"],
                "owner_role": st["owner_role"],
                "proof_date": st.get("proof_date") or "",
                "reason": st.get("reason") or "",
                "missing_count": st.get("missing_count", 0),
                "inversion_count": st.get("inversion_count", 0),
                "triggered_rules": [r["name"] for r in st.get("bound_rules", ()) if r.get("triggered")],
                "output_count": len(st.get("output_ids") or ()),
            })

        subgraph_edges = [
            e for e in all_edges if e["source"] in visited_set and e["target"] in visited_set
        ]

        return {
            "project": {
                "id": detail["project"]["id"],
                "project_code": detail["project"].get("project_code") or "",
                "name": detail["project"]["name"],
                "status": detail["project"]["status"],
                "overall_alert_level": detail["metrics"]["overall_alert_level"],
            },
            "as_of_date": lc["as_of_date"],
            "anchors": anchors,
            "direction": dir_mode,
            "max_hops": hops,
            "visited_stages": visited_stages,
            "edges": subgraph_edges,
            "inversions": [i for i in lc.get("inversions", ()) if i.get("stage_key") in visited_set],
            "rule_alerts": [r for r in lc.get("rule_alerts", ()) if r.get("stage_key") in visited_set],
            "sla_alerts": [s for s in lc.get("sla_alerts", ()) if s.get("stage_key") in visited_set],
        }

    def inspect_rule_evidence(
        self,
        project_id: int,
        *,
        rule_id: str = "",
        activity_code: str = "",
        as_of: Optional[date] = None,
    ) -> Dict[str, Any]:
        """穿透查看单项目上指定本体规则（或某活动下全部规则）的求值结果、编译状态与叶子字段证据。"""
        detail = self.get_project_detail(project_id, as_of=as_of)
        lc = detail["process_lifecycle"]
        ontology = load_ontology()
        warning_ids = set(ontology.bindings.get("warningRules") or [])
        with self.db.read_session() as conn:
            compiled_map = CompiledRuleRepo.list_active_map(conn)

        objects_by_type: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        for obj in lc.get("objects", ()):
            objects_by_type[obj["canonical_id"]].append(obj)

        candidate_rules: List[str] = []
        if rule_id:
            if rule_id not in ontology.rules:
                raise KeyError(f"本体规则 ID 不存在：{rule_id}")
            candidate_rules = [rule_id]
        elif activity_code:
            if activity_code not in ontology.steps:
                raise KeyError(f"活动编码不存在：{activity_code}")
            candidate_rules = [rid for rid in ontology.steps[activity_code]["ruleIds"] if rid in ontology.rules]
        else:
            triggered_ids = [
                a["rule_id"] for a in lc.get("rule_alerts", ()) if a.get("rule_id") in ontology.rules
            ]
            other_exec = [
                rid for rid in ontology.rules
                if rid not in triggered_ids
                and _resolve_rule_execution(ontology, rid, compiled_map, warning_ids)[0] is not None
            ]
            candidate_rules = list(dict.fromkeys([*triggered_ids, *other_exec]))[:25]

        results = []
        for rid in candidate_rules:
            _, name, expr_text, citation, _, mandatory = ontology.rules[rid]
            expr, target_bool, compile_status, compiled_obj = _resolve_rule_execution(
                ontology, rid, compiled_map, warning_ids
            )
            subject_obj_ids = (
                [compiled_obj.object_id]
                if compile_status == "compiled_active" and compiled_obj and compiled_obj.object_id in ontology.objects
                else [oid for oid, o in ontology.objects.items() if rid in o.get("rules", ())]
            )
            evals = []
            triggered = False
            for oid in subject_obj_ids:
                for inst in objects_by_type.get(oid, ()):
                    if expr is None:
                        continue
                    val, ev = eval_expression_with_evidence(
                        expr, inst.get("fields") or {}, {}, lc["as_of_date"]
                    )
                    matched = val is target_bool
                    if matched:
                        triggered = True
                    evals.append({
                        "object_id": oid,
                        "object_name": ontology.objects[oid]["name"],
                        "instance_id": inst["id"],
                        "label": inst.get("label") or "",
                        "source_ref": (inst.get("source") or {}).get("ref") or "",
                        "result": val,
                        "matched_alert": matched,
                        "evidence": ev,
                        "evidence_summary": format_evidence_summary(ev),
                    })
            results.append({
                "rule_id": rid,
                "name": name,
                "expression_text": expr_text or "",
                "citation": citation or "",
                "mandatory": bool(mandatory),
                "compile_status": compile_status,
                "executable": expr is not None,
                "triggered": triggered,
                "subject_objects": [
                    {"object_id": oid, "object_name": ontology.objects[oid]["name"]}
                    for oid in subject_obj_ids if oid in ontology.objects
                ],
                "evaluations": evals[:15],
            })

        return {
            "project_id": project_id,
            "project_name": detail["project"]["name"],
            "as_of_date": lc["as_of_date"],
            "rule_count": len(results),
            "rules": results,
        }

    def list_object_instances(
        self,
        project_id: int,
        *,
        object_type: str = "",
        field_filters: Optional[Dict[str, Any]] = None,
        limit: int = 30,
        as_of: Optional[date] = None,
    ) -> Dict[str, Any]:
        """按本体对象类型（canonical_id 或中文对象名）及字段过滤，通用查询单项目投影实例。"""
        detail = self.get_project_detail(project_id, as_of=as_of)
        lc = detail["process_lifecycle"]
        all_objs = lc.get("objects", ())

        type_counts: Dict[str, Dict[str, Any]] = {}
        for obj in all_objs:
            cid = obj["canonical_id"]
            if cid not in type_counts:
                type_counts[cid] = {"object_id": cid, "object_name": obj["object"], "count": 0}
            type_counts[cid]["count"] += 1

        q_type = (object_type or "").strip().lower()
        filters = field_filters if isinstance(field_filters, dict) else {}
        cap = max(1, min(int(limit or 30), 100))

        matched = []
        for obj in all_objs:
            if q_type:
                if q_type != obj["canonical_id"].lower() and q_type not in (obj.get("object") or "").lower():
                    continue
            fields = obj.get("fields") or {}
            ok = True
            for fk, fv in filters.items():
                actual = fields.get(fk)
                if isinstance(fv, str):
                    if actual is None or fv.lower() not in str(actual).lower():
                        ok = False
                        break
                else:
                    if actual != fv:
                        ok = False
                        break
            if not ok:
                continue
            matched.append({
                "id": obj["id"],
                "object_id": obj["canonical_id"],
                "object_name": obj["object"],
                "label": obj.get("label") or "",
                "date": obj.get("date") or "",
                "scope": obj.get("scope") or {},
                "source_ref": (obj.get("source") or {}).get("ref") or "",
                "fields": fields,
            })

        return {
            "project_id": project_id,
            "project_name": detail["project"]["name"],
            "as_of_date": lc["as_of_date"],
            "total_matched": len(matched),
            "items": matched[:cap],
            "available_object_types": sorted(type_counts.values(), key=lambda x: (-x["count"], x["object_name"])),
        }
