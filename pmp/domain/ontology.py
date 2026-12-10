"""Local, version-pinned AutoOnto definitions and mapping contract."""

import json
from collections import defaultdict
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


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


@lru_cache(maxsize=1)
def _load(bundle_path, bindings_path, bundle_timestamp, bindings_timestamp):
    return Ontology(
        json.loads(bundle_path.read_text(encoding="utf-8")),
        json.loads(bindings_path.read_text(encoding="utf-8")),
    )


def load_ontology(root=ROOT):
    bundle = root / "ontology_bundle.json"
    bindings = root / "autoonto-bindings.json"
    return _load(bundle, bindings, bundle.stat().st_mtime_ns, bindings.stat().st_mtime_ns)


def evidence_definition(activity, key):
    return next((item for item in load_ontology().evidence.get(activity, ()) if item["key"] == key), None)


def eval_expression(expression, props, decisions, as_of=None):
    """Evaluate published expression ASTs using three-valued logic."""
    if not expression:
        return None
    evaluate = lambda node: eval_expression(node, props, decisions, as_of)
    if "value" in expression:
        return expression["value"]
    if "prop" in expression:
        return props.get(expression["prop"]) if not expression.get("path") else None
    if "decision" in expression:
        return decisions.get(expression["decision"])
    if "today" in expression:
        return as_of
    if "isPresent" in expression:
        return evaluate(expression["isPresent"]) not in (None, "")
    if "not" in expression:
        value = evaluate(expression["not"])
        return None if value is None else not value
    for key, decisive in (("all", False), ("any", True)):
        if key in expression:
            values = [evaluate(node) for node in expression[key]]
            return decisive if decisive in values else None if None in values else not decisive
    if "in" in expression:
        value = evaluate(expression["in"]["value"])
        return None if value is None else value in expression["in"]["set"]
    if "cmp" in expression or "arith" in expression:
        parts = expression.get("arith", expression)
        left, right = evaluate(parts["left"]), evaluate(parts["right"])
        if left is None or right is None:
            return None
        operator = parts.get("op", parts.get("cmp"))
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
