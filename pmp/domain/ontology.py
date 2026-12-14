"""Local, version-pinned AutoOnto definitions and mapping contract."""

import hashlib
import json
from collections import defaultdict
from datetime import date, timedelta
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Set, Tuple

ROOT = Path(__file__).resolve().parents[2]

_CMP_OPS = {"eq", "ne", "gt", "gte", "lt", "lte"}
_ARITH_OPS = {"add", "sub", "mul", "div"}
_BOOL_ROOT_KEYS = {"cmp", "all", "any", "not", "isPresent", "in"}


class Ontology:
    def __init__(self, definitions, bindings):
        if definitions["models"] != bindings["models"]:
            raise ValueError("本地本体规格与映射锚定的版本或哈希不一致，请重新同步。")
        self.models = {item["modelId"]: item for item in definitions["models"]}
        self.objects = {item["id"]: item for item in definitions["objects"]}
        self.rules = {item[0]: item for item in definitions["rules"]}
        self.processes = definitions["processes"]
        self.handoffs = definitions["handoffs"]
        self.relationships = definitions["relationships"]
        self.bindings = bindings
        self.steps = {}
        self.by_id = {}
        self.producers = defaultdict(list)
        self.consumers = defaultdict(list)
        for process in self.processes:
            anchor = self.models[process["binding"]["ontologyId"]]
            if (process["binding"]["pinnedVersion"], process["binding"]["pinnedContentHash"]) != (
                anchor["version"], anchor["contentHash"]
            ):
                raise ValueError(f'{self.models[process["modelId"]]["name"]}绑定的本体版本与本地规格不一致。')
            for node in process["steps"]:
                step = {**node, "modelId": process["modelId"], "order": len(self.steps) + 1}
                if not step["code"] or step["code"] in self.steps:
                    raise ValueError(f'流程活动编码缺失或重复：{step["code"]}')
                self.steps[step["code"]] = step
                self.by_id[step["id"]] = step
                for concept_id in step["outputs"]:
                    self.producers[concept_id].append(step)
                for concept_id in step["inputs"]:
                    self.consumers[concept_id].append(step)
        self.evidence = defaultdict(list)
        for entry in bindings["evidenceChecks"]:
            if entry["activity"] in self.steps:
                self.evidence[entry["activity"]].append(entry)
        for code, step in self.steps.items():
            for decision in step["decisions"]:
                self.evidence[code].append({
                    "activity": code, "key": f'decision:{decision["key"]}',
                    "title": decision["label"], "options": decision["options"],
                })
            if not self.evidence[code]:
                self.evidence[code].append({"activity": code, "key": "activity", "title": step["name"] + "凭据"})
        self.proof = defaultdict(list)
        for item in bindings["stepProof"]:
            self.proof[item["activity"]].append(item)
        self._validate_bindings()

    def _validate_bindings(self):
        missing = []
        handoff_ids = {h["id"] for h in self.handoffs}
        for oid in self.bindings.get("conceptBindings", {}):
            if oid not in self.objects:
                missing.append(f"conceptBindings:{oid}")
        for entry in self.bindings.get("evidenceChecks", ()):
            oid = entry.get("objectId")
            if oid and oid not in self.objects:
                missing.append(f"evidenceChecks:{entry.get('key')}:{oid}")
        for item in self.bindings.get("stepProof", ()):
            oid = item.get("objectId")
            if oid and oid not in self.objects:
                missing.append(f"stepProof:{item.get('activity')}:{oid}")
        for metric, oid in self.bindings.get("metricObjects", {}).items():
            if oid not in self.objects:
                missing.append(f"metricObjects:{metric}:{oid}")
        for deadline in self.bindings.get("deadlines", ()):
            for endpoint in ("start", "finish"):
                oid = (deadline.get(endpoint) or {}).get("objectId")
                if oid and oid not in self.objects:
                    missing.append(f"deadlines:{deadline.get('activity')}.{endpoint}:{oid}")
        for hid, spec in self.bindings.get("handoffBindings", {}).items():
            if hid not in handoff_ids:
                missing.append(f"handoffBindings:{hid}")
            for req in spec.get("requires", ()):
                oid = req.get("objectId")
                if oid and oid not in self.objects:
                    missing.append(f"handoffBindings:{hid}.requires:{oid}")
        for rid in self.bindings.get("warningRules", ()):
            if rid not in self.rules:
                missing.append(f"warningRules:{rid}")
        if missing:
            preview = "、".join(missing[:6])
            suffix = f" 等 {len(missing)} 处" if len(missing) > 6 else ""
            raise ValueError(f"autoonto-bindings.json 存在与当前本体规格不匹配的引用：{preview}{suffix}，请执行 sync_ontology.py --rebind 重新对齐。")

    def activities(self):
        return [
            {**self.metadata(step), "checks": self.evidence[step["code"]]}
            for step in self.steps.values()
        ]

    def metadata(self, step):
        model = self.models[step["modelId"]]
        return {
            "key": step["code"], "name": step["name"], "order": step["order"],
            "process_id": step["modelId"], "process_name": model["name"],
            "process_version": model["version"], "owner_role": "、".join(step["roles"]),
        }


from pmp.domain.knowledge import BUSINESS_KNOWLEDGE_PATH, DATA_BINDINGS_PATH


@lru_cache(maxsize=4)
def _load(bundle_path, bindings_path, bundle_timestamp, bindings_timestamp):
    return Ontology(
        json.loads(bundle_path.read_text(encoding="utf-8")),
        json.loads(bindings_path.read_text(encoding="utf-8")),
    )


def load_ontology(root=ROOT):
    """优先加载内置独立业务知识库（pmp/domain/knowledge），解除对根目录 AutoOnto 文件的运行依赖。"""
    root_path = Path(root)
    if root_path != ROOT:
        custom_bundle = root_path / "ontology_bundle.json"
        custom_bindings = root_path / "autoonto-bindings.json"
        if custom_bundle.exists() and custom_bindings.exists():
            return _load(
                custom_bundle,
                custom_bindings,
                custom_bundle.stat().st_mtime_ns,
                custom_bindings.stat().st_mtime_ns,
            )
    return _load(
        BUSINESS_KNOWLEDGE_PATH,
        DATA_BINDINGS_PATH,
        BUSINESS_KNOWLEDGE_PATH.stat().st_mtime_ns,
        DATA_BINDINGS_PATH.stat().st_mtime_ns,
    )


def evidence_definition(activity, key):
    return next((item for item in load_ontology().evidence.get(activity, ()) if item["key"] == key), None)


def rule_text_hash(rule_entry: Any) -> str:
    """Compute a stable SHA-256 fingerprint for an AutoOnto rule's textual definition."""
    if isinstance(rule_entry, (list, tuple)) and len(rule_entry) >= 4:
        payload = {
            "name": str(rule_entry[1] or ""),
            "expression": str(rule_entry[2] or ""),
            "citation": str(rule_entry[3] or ""),
        }
    elif isinstance(rule_entry, dict):
        payload = {
            "name": str(rule_entry.get("name") or ""),
            "expression": str(rule_entry.get("expression") or ""),
            "citation": str(rule_entry.get("citation") or ""),
        }
    else:
        payload = {"raw": str(rule_entry or "")}
    canonical = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _parse_iso_date(val: Any) -> Optional[date]:
    if isinstance(val, date):
        return val
    if not isinstance(val, str):
        return None
    text = val.strip()
    if len(text) < 10:
        return None
    try:
        return date.fromisoformat(text[:10])
    except ValueError:
        return None


def _is_number(val: Any) -> bool:
    return isinstance(val, (int, float)) and not isinstance(val, bool)


def _has_dynamic_ref(node: Any) -> bool:
    if not isinstance(node, dict):
        return False
    if "prop" in node or "decision" in node or "today" in node:
        return True
    for key in ("isPresent", "not", "abs"):
        if key in node:
            return _has_dynamic_ref(node[key])
    for key in ("all", "any"):
        if key in node and isinstance(node[key], list):
            return any(_has_dynamic_ref(item) for item in node[key])
    if "in" in node and isinstance(node["in"], dict):
        return _has_dynamic_ref(node["in"].get("value"))
    if "cmp" in node:
        return _has_dynamic_ref(node.get("left")) or _has_dynamic_ref(node.get("right"))
    if "arith" in node and isinstance(node["arith"], dict):
        return _has_dynamic_ref(node["arith"].get("left")) or _has_dynamic_ref(node["arith"].get("right"))
    if "dateDiffDays" in node and isinstance(node["dateDiffDays"], dict):
        return _has_dynamic_ref(node["dateDiffDays"].get("start")) or _has_dynamic_ref(node["dateDiffDays"].get("end"))
    if "addDays" in node and isinstance(node["addDays"], dict):
        return _has_dynamic_ref(node["addDays"].get("date")) or _has_dynamic_ref(node["addDays"].get("days"))
    return False


def is_placeholder_expression(expression: Any) -> bool:
    """Detect non-executable placeholder ASTs (e.g. `true == true`, constant tautologies, or `x == x`)."""
    if not isinstance(expression, dict) or not expression:
        return True
    if not _has_dynamic_ref(expression):
        return True
    if "cmp" in expression and expression.get("cmp") in ("eq", "ne", "gte", "lte"):
        if expression.get("left") == expression.get("right"):
            return True
    return False


def validate_rule_ast(
    expression: Any,
    allowed_fields: Optional[Iterable[str]] = None,
    *,
    max_depth: int = 12,
    max_nodes: int = 64,
    require_boolean_root: bool = True,
) -> Tuple[bool, List[str]]:
    """Validate an AI-compiled or imported JSON AST against the safe deterministic dialect."""
    errors: List[str] = []
    allowed_set: Optional[Set[str]] = set(allowed_fields) if allowed_fields is not None else None
    node_count = 0

    if not isinstance(expression, dict) or not expression:
        return False, ["表达式 AST 必须为非空 JSON 对象。"]

    if require_boolean_root and not any(k in expression for k in _BOOL_ROOT_KEYS):
        errors.append("顶层规则表达式必须返回布尔值（cmp / all / any / not / isPresent / in）。")

    def _walk(node: Any, depth: int, path: str) -> None:
        nonlocal node_count
        node_count += 1
        if node_count > max_nodes:
            errors.append(f"{path}: 表达式节点数超过上限 ({max_nodes})。")
            return
        if depth > max_depth:
            errors.append(f"{path}: 表达式嵌套深度超过上限 ({max_depth})。")
            return
        if not isinstance(node, dict) or not node:
            errors.append(f"{path}: AST 节点必须为非空对象。")
            return

        keys = set(node.keys())
        if keys == {"value"}:
            val = node["value"]
            if val is not None and not isinstance(val, (bool, int, float, str)):
                errors.append(f"{path}.value: 常量值仅允许 bool/int/float/str/null。")
            return
        if keys == {"prop"}:
            prop = node["prop"]
            if not isinstance(prop, str) or not prop.strip():
                errors.append(f"{path}.prop: 字段名必须为非空字符串。")
            elif allowed_set is not None and prop not in allowed_set:
                errors.append(f"{path}.prop: 字段 '{prop}' 不在目标对象允许字段集合中。")
            return
        if keys == {"decision"}:
            if not isinstance(node["decision"], str) or not node["decision"].strip():
                errors.append(f"{path}.decision: 决策键必须为非空字符串。")
            return
        if keys == {"today"}:
            if node["today"] is not True:
                errors.append(f"{path}.today: 必须为 true。")
            return
        if keys == {"isPresent"}:
            _walk(node["isPresent"], depth + 1, f"{path}.isPresent")
            return
        if keys == {"not"}:
            _walk(node["not"], depth + 1, f"{path}.not")
            return
        if keys == {"abs"}:
            _walk(node["abs"], depth + 1, f"{path}.abs")
            return
        if keys in ({"all"}, {"any"}):
            op = next(iter(keys))
            items = node[op]
            if not isinstance(items, list) or not items:
                errors.append(f"{path}.{op}: 必须为非空子节点列表。")
                return
            for idx, child in enumerate(items):
                _walk(child, depth + 1, f"{path}.{op}[{idx}]")
            return
        if keys == {"in"}:
            spec = node["in"]
            if not isinstance(spec, dict) or set(spec.keys()) != {"value", "set"}:
                errors.append(f"{path}.in: 必须精确包含 value 与 set 字段。")
                return
            _walk(spec["value"], depth + 1, f"{path}.in.value")
            if not isinstance(spec["set"], list) or not spec["set"] or not all(
                x is None or isinstance(x, (bool, int, float, str)) for x in spec["set"]
            ):
                errors.append(f"{path}.in.set: 必须为非空标量常量列表。")
            return
        if keys == {"cmp", "left", "right"}:
            if node["cmp"] not in _CMP_OPS:
                errors.append(f"{path}.cmp: 不支持的比较运算符 '{node['cmp']}'。")
            elif node["cmp"] in ("eq", "ne", "gte", "lte") and node["left"] == node["right"]:
                errors.append(f"{path}.cmp: 禁止左右两侧完全相同的占位/自比较表达式（恒真或恒假）。")
            _walk(node["left"], depth + 1, f"{path}.left")
            _walk(node["right"], depth + 1, f"{path}.right")
            return
        if keys == {"arith"}:
            spec = node["arith"]
            if not isinstance(spec, dict) or set(spec.keys()) != {"op", "left", "right"}:
                errors.append(f"{path}.arith: 必须精确包含 op、left、right。")
                return
            if spec["op"] not in _ARITH_OPS:
                errors.append(f"{path}.arith.op: 不支持的算术运算符 '{spec['op']}'。")
            _walk(spec["left"], depth + 1, f"{path}.arith.left")
            _walk(spec["right"], depth + 1, f"{path}.arith.right")
            return
        if keys == {"dateDiffDays"}:
            spec = node["dateDiffDays"]
            if not isinstance(spec, dict) or set(spec.keys()) != {"start", "end"}:
                errors.append(f"{path}.dateDiffDays: 必须精确包含 start 与 end。")
                return
            _walk(spec["start"], depth + 1, f"{path}.dateDiffDays.start")
            _walk(spec["end"], depth + 1, f"{path}.dateDiffDays.end")
            return
        if keys == {"addDays"}:
            spec = node["addDays"]
            if not isinstance(spec, dict) or set(spec.keys()) != {"date", "days"}:
                errors.append(f"{path}.addDays: 必须精确包含 date 与 days。")
                return
            _walk(spec["date"], depth + 1, f"{path}.addDays.date")
            _walk(spec["days"], depth + 1, f"{path}.addDays.days")
            return
        errors.append(f"{path}: 包含不支持的 AST 节点键 {sorted(keys)}。")

    _walk(expression, 0, "$")
    if not errors and is_placeholder_expression(expression):
        errors.append("表达式属于无动态字段引用的占位/恒真恒假表达式（如 是==是），禁止启用。")
    return (len(errors) == 0), errors


def _eval_with_trace(expression, props, decisions, as_of, trace):
    if not expression or not isinstance(expression, dict):
        return None
    evaluate = lambda node: _eval_with_trace(node, props, decisions, as_of, trace)
    if "value" in expression:
        return expression["value"]
    if "prop" in expression:
        if expression.get("path"):
            return None
        key = expression["prop"]
        val = props.get(key)
        if trace is not None and key not in trace:
            trace[key] = val
        return val
    if "decision" in expression:
        key = expression["decision"]
        val = decisions.get(key)
        if trace is not None and f"decision:{key}" not in trace:
            trace[f"decision:{key}"] = val
        return val
    if "today" in expression:
        return as_of
    if "isPresent" in expression:
        return evaluate(expression["isPresent"]) not in (None, "")
    if "not" in expression:
        value = evaluate(expression["not"])
        return None if value is None else not value
    if "abs" in expression:
        value = evaluate(expression["abs"])
        return abs(value) if _is_number(value) else None
    if "dateDiffDays" in expression:
        spec = expression["dateDiffDays"]
        if not isinstance(spec, dict):
            return None
        start_d = _parse_iso_date(evaluate(spec.get("start")))
        end_d = _parse_iso_date(evaluate(spec.get("end")))
        if start_d is None or end_d is None:
            return None
        return (end_d - start_d).days
    if "addDays" in expression:
        spec = expression["addDays"]
        if not isinstance(spec, dict):
            return None
        base_d = _parse_iso_date(evaluate(spec.get("date")))
        days = evaluate(spec.get("days"))
        if base_d is None or not _is_number(days):
            return None
        return (base_d + timedelta(days=int(round(days)))).isoformat()
    for key, decisive in (("all", False), ("any", True)):
        if key in expression:
            values = [evaluate(node) for node in expression[key]]
            return decisive if decisive in values else None if None in values else not decisive
    if "in" in expression:
        value = evaluate(expression["in"]["value"])
        if value is None:
            return None
        return any(
            isinstance(value, bool) == isinstance(item, bool) and value == item
            for item in expression["in"]["set"]
        )
    if "cmp" in expression or "arith" in expression:
        parts = expression.get("arith", expression)
        left, right = evaluate(parts["left"]), evaluate(parts["right"])
        if left is None or right is None:
            return None
        operator = parts.get("op", parts.get("cmp"))
        if operator in _ARITH_OPS and (isinstance(left, bool) or isinstance(right, bool)):
            return None
        if operator in _CMP_OPS and isinstance(left, bool) != isinstance(right, bool):
            return None
        operations = {
            "eq": lambda: left == right, "ne": lambda: left != right,
            "gt": lambda: left > right, "gte": lambda: left >= right,
            "lt": lambda: left < right, "lte": lambda: left <= right,
            "add": lambda: left + right, "sub": lambda: left - right,
            "mul": lambda: left * right, "div": lambda: left / right,
        }
        try:
            return operations[operator]()
        except (KeyError, TypeError, ZeroDivisionError):
            return None
    return None


def eval_expression(expression, props, decisions, as_of=None):
    """Evaluate published or locally compiled expression ASTs using three-valued logic."""
    return _eval_with_trace(expression, props, decisions, as_of, trace=None)


def eval_expression_with_evidence(
    expression, props, decisions, as_of=None
) -> Tuple[Any, List[Dict[str, Any]]]:
    """Evaluate AST and return both result and leaf-level field values touched during evaluation."""
    trace: Dict[str, Any] = {}
    result = _eval_with_trace(expression, props, decisions, as_of, trace=trace)
    evidence = [{"field": k, "value": v} for k, v in trace.items()]
    return result, evidence


def format_evidence_summary(evidence: List[Dict[str, Any]], max_items: int = 6) -> str:
    """Format leaf-level field evidence into a concise human-readable string."""
    parts = []
    for item in evidence[:max_items]:
        val = item.get("value")
        if isinstance(val, float):
            val_str = f"{val:.2f}".rstrip("0").rstrip(".")
        elif val is None or val == "":
            val_str = "空"
        else:
            val_str = str(val)
        parts.append(f"{item['field']}={val_str}")
    return "，".join(parts)


def _compute_process_layout(steps: List[Dict[str, Any]], routes: List[Dict[str, Any]]) -> Tuple[List[str], Dict[str, int], Dict[str, int], int]:
    """Compute role swimlanes and topological column indices for a static process skeleton."""
    lanes: List[str] = []
    lane_index: Dict[str, int] = {}
    for step in steps:
        primary_role = (step.get("roles") or ["未指定角色"])[0]
        if primary_role not in lane_index:
            lane_index[primary_role] = len(lanes)
            lanes.append(primary_role)

    by_id = {s["id"]: s for s in steps}
    order_idx = {s["code"]: idx for idx, s in enumerate(steps)}
    forward_adj: Dict[str, List[str]] = defaultdict(list)
    indegree: Dict[str, int] = {s["code"]: 0 for s in steps}
    for route in routes:
        if route.get("kind") in ("return", "withdraw"):
            continue
        src = by_id.get(route.get("source"))
        dst = by_id.get(route.get("target"))
        if not src or not dst or src["code"] == dst["code"]:
            continue
        if dst["code"] not in forward_adj[src["code"]]:
            forward_adj[src["code"]].append(dst["code"])
            indegree[dst["code"]] += 1

    col_map: Dict[str, int] = {}
    queue = sorted([c for c, deg in indegree.items() if deg == 0], key=lambda c: order_idx[c])
    for c in queue:
        col_map[c] = 0
    visited = 0
    while queue:
        cur = queue.pop(0)
        visited += 1
        cur_col = col_map[cur]
        for nxt in sorted(forward_adj.get(cur, ()), key=lambda c: order_idx[c]):
            col_map[nxt] = max(col_map.get(nxt, 0), cur_col + 1)
            indegree[nxt] -= 1
            if indegree[nxt] == 0:
                queue.append(nxt)
        queue.sort(key=lambda c: order_idx[c])

    if visited < len(steps):
        next_col = (max(col_map.values()) + 1) if col_map else 0
        for s in steps:
            if s["code"] not in col_map:
                col_map[s["code"]] = next_col
                next_col += 1

    step_lane = {s["code"]: lane_index[(s.get("roles") or ["未指定角色"])[0]] for s in steps}
    column_count = (max(col_map.values()) + 1) if col_map else 1
    return lanes, step_lane, col_map, column_count


def build_ontology_catalog(ontology: Ontology) -> Dict[str, Any]:
    """Build a self-contained read-only ontology & process catalog for visualization."""
    concept_bindings = ontology.bindings.get("conceptBindings", {})
    handoff_bindings = ontology.bindings.get("handoffBindings", {})
    warning_rules = set(ontology.bindings.get("warningRules", ()))

    ontology_anchor = next(
        (ontology.models[p["binding"]["ontologyId"]] for p in ontology.processes if p["binding"]["ontologyId"] in ontology.models),
        next(iter(ontology.models.values())),
    )

    degree = defaultdict(int)
    relationships = []
    for rel in ontology.relationships:
        src_obj = ontology.objects.get(rel["source"])
        dst_obj = ontology.objects.get(rel["target"])
        if not src_obj or not dst_obj:
            continue
        degree[rel["source"]] += 1
        degree[rel["target"]] += 1
        relationships.append({
            "id": rel["id"],
            "source": rel["source"],
            "source_name": src_obj["name"],
            "target": rel["target"],
            "target_name": dst_obj["name"],
            "type": rel["type"],
        })

    rules_list = []
    for rid, r in ontology.rules.items():
        expr_ast = r[4] if len(r) > 4 else None
        executable = bool(expr_ast) and not is_placeholder_expression(expr_ast)
        rules_list.append({
            "id": rid,
            "name": r[1],
            "expression": r[2],
            "citation": r[3],
            "mandatory": bool(r[5]) if len(r) > 5 else True,
            "executable": executable,
            "is_warning": rid in warning_rules,
        })

    objects_list = []
    for oid, obj in ontology.objects.items():
        cb = concept_bindings.get(oid, {})
        tables = []
        for src in cb.get("sources", ()):
            tables.append({
                "table": src.get("table", ""),
                "field_count": len(src.get("fields", {})),
                "fields": src.get("fields", {}),
            })
        producers = [
            {
                "code": s["code"],
                "name": s["name"],
                "process_id": s["modelId"],
                "process_name": ontology.models[s["modelId"]]["name"],
            }
            for s in ontology.producers.get(oid, ())
        ]
        consumers = [
            {
                "code": s["code"],
                "name": s["name"],
                "process_id": s["modelId"],
                "process_name": ontology.models[s["modelId"]]["name"],
            }
            for s in ontology.consumers.get(oid, ())
        ]
        objects_list.append({
            "id": oid,
            "name": obj["name"],
            "fields": obj.get("fields", []),
            "rule_ids": obj.get("rules", []),
            "tables": tables,
            "primary_table": tables[0]["table"] if tables else "unmapped",
            "producers": producers,
            "consumers": consumers,
            "degree": degree.get(oid, 0),
        })

    handoffs_list = []
    handoffs_by_source = defaultdict(list)
    handoffs_by_target = defaultdict(list)
    for h in ontology.handoffs:
        hb = handoff_bindings.get(h["id"])
        src_model = ontology.models.get(h["sourceModelId"], {})
        dst_model = ontology.models.get(h["targetModelId"], {})
        item = {
            "id": h["id"],
            "source_model_id": h["sourceModelId"],
            "source_name": src_model.get("name", h["sourceModelId"]),
            "target_model_id": h["targetModelId"],
            "target_name": dst_model.get("name", h["targetModelId"]),
            "kind": h.get("kind", "DATA_FLOW"),
            "payload": h.get("payload", []),
            "condition": h.get("condition", ""),
            "bound": bool(hb),
            "binding_source": hb.get("source") if hb else "",
            "binding_target": hb.get("target") if hb else "",
            "required": bool(hb.get("required")) if hb else False,
        }
        handoffs_list.append(item)
        handoffs_by_source[h["sourceModelId"]].append(item)
        handoffs_by_target[h["targetModelId"]].append(item)

    processes_list = []
    for proc in ontology.processes:
        mid = proc["modelId"]
        model_meta = ontology.models[mid]
        steps = proc["steps"]
        routes_raw = proc.get("routes", [])
        lanes, step_lane, step_col, col_count = _compute_process_layout(steps, routes_raw)
        by_id = {s["id"]: s for s in steps}

        nodes = []
        for s in steps:
            roles = s.get("roles") or ["未指定角色"]
            nodes.append({
                "id": s["id"],
                "code": s["code"],
                "name": s["name"],
                "trigger": s.get("trigger", ""),
                "outcome": s.get("outcome", ""),
                "roles": roles,
                "primary_role": roles[0],
                "co_roles": roles[1:],
                "lane_index": step_lane[s["code"]],
                "col_index": step_col[s["code"]],
                "inputs": [
                    {"id": cid, "name": ontology.objects[cid]["name"]}
                    for cid in s.get("inputs", ()) if cid in ontology.objects
                ],
                "outputs": [
                    {"id": cid, "name": ontology.objects[cid]["name"]}
                    for cid in s.get("outputs", ()) if cid in ontology.objects
                ],
                "rule_ids": s.get("ruleIds", []),
                "decisions": s.get("decisions", []),
            })

        routes = []
        for r in routes_raw:
            src = by_id.get(r.get("source"))
            dst = by_id.get(r.get("target"))
            if not src or not dst:
                continue
            routes.append({
                "id": r["id"],
                "source": src["code"],
                "target": dst["code"],
                "kind": r.get("kind", "advance"),
                "condition": r.get("condition", ""),
            })

        ext_handoffs = []
        for h in proc.get("handoffs", ()):
            src_step = by_id.get(h.get("source"))
            tgt_model = ontology.models.get(h.get("targetModelId"), {})
            ext_handoffs.append({
                "activity": src_step["code"] if src_step else "",
                "target_model_id": h.get("targetModelId", ""),
                "target_name": tgt_model.get("name", ""),
                "artifact": h.get("artifact", ""),
                "condition": h.get("condition", ""),
            })

        processes_list.append({
            "id": mid,
            "name": model_meta["name"],
            "version": model_meta["version"],
            "step_count": len(nodes),
            "route_count": len(routes),
            "lanes": lanes,
            "column_count": col_count,
            "nodes": nodes,
            "routes": routes,
            "external_handoffs": ext_handoffs,
            "outgoing_count": len(handoffs_by_source.get(mid, ())),
            "incoming_count": len(handoffs_by_target.get(mid, ())),
        })

    return {
        "summary": {
            "domain_name": ontology_anchor["name"],
            "version": ontology_anchor["version"],
            "object_count": len(objects_list),
            "relationship_count": len(relationships),
            "rule_count": len(rules_list),
            "process_count": len(processes_list),
            "step_count": len(ontology.steps),
            "handoff_count": len(handoffs_list),
            "bound_handoff_count": sum(1 for h in handoffs_list if h["bound"]),
        },
        "objects": objects_list,
        "relationships": relationships,
        "rules": rules_list,
        "processes": processes_list,
        "handoffs": handoffs_list,
    }

