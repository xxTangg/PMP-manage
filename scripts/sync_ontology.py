"""Refresh or check locally pinned AutoOnto definitions over the local MCP endpoint."""

import argparse
import json
import os
from pathlib import Path
import sys
from tempfile import NamedTemporaryFile
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
BUNDLE_PATH = ROOT / "pmp" / "domain" / "knowledge" / "business_knowledge.json"
BINDINGS_PATH = ROOT / "pmp" / "domain" / "knowledge" / "data_bindings.json"
sys.path.insert(0, str(ROOT))
from pmp.domain.ontology import Ontology  # noqa: E402


class LocalMCP:
    def __init__(self, base_url, token=None):
        if urlsplit(base_url).hostname not in {"localhost", "127.0.0.1", "::1"}:
            raise ValueError("AutoOnto 地址须为本机回环地址。")
        self.url = base_url.rstrip("/") + "/mcp"
        self.headers = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream"}
        if token:
            self.headers["Authorization"] = f"Bearer {token}"
        self.sequence = 0
        info = self.call("initialize", {"protocolVersion": "2025-03-26", "capabilities": {},
                                        "clientInfo": {"name": "PmpMange", "version": "1"}})
        self.headers["MCP-Protocol-Version"] = info["protocolVersion"]
        self.call("notifications/initialized", {}, notify=True)

    def call(self, method, params, *, notify=False):
        self.sequence += 1
        message = {"jsonrpc": "2.0", "method": method, "params": params}
        if not notify:
            message["id"] = self.sequence
        request = Request(self.url, data=json.dumps(message).encode(), headers=self.headers)
        with urlopen(request, timeout=20) as response:
            session_id = response.headers.get("Mcp-Session-Id")
            if session_id:
                self.headers["Mcp-Session-Id"] = session_id
            if notify:
                return None
            if response.headers.get_content_type() == "text/event-stream":
                for line in response:
                    if not line.startswith(b"data:"):
                        continue
                    message = json.loads(line[5:])
                    if message.get("id") == self.sequence:
                        break
                else:
                    raise ValueError(f"MCP {method} 没有返回对应响应。")
            else:
                message = json.load(response)
        if "error" in message:
            raise ValueError(message["error"]["message"])
        return message["result"]

    def tool(self, name, **arguments):
        result = self.call("tools/call", {"name": name, "arguments": arguments})
        content = result["content"][0]["text"]
        if result.get("isError"):
            raise ValueError(content)
        return json.loads(content)

    def resource(self, uri):
        return json.loads(self.call("resources/read", {"uri": uri})["contents"][0]["text"])


def _anchor(spec):
    model, version = spec["model"], spec["versionInfo"]
    return {"modelId": model["id"], "name": model["name"], "version": version["version"],
            "contentHash": version["contentHash"]}


def _ast(value):
    return json.loads(value) if isinstance(value, str) and value else value


def bundle_from_specs(ontology, processes, snapshot, topology):
    models = [_anchor(ontology), *[_anchor(flow) for flow in processes]]
    by_name = {model["name"]: model["modelId"] for model in models}
    process_ids = {flow["model"]["id"] for flow in processes}
    objects = [
        {"id": o["canonicalId"], "name": o["name"],
         "fields": [{key: f[key] for key in ("key", "type", "required", "options") if key in f}
                    for f in o["fields"]],
         "links": [], "rules": [r["id"] for r in o["rules"]]}
        for o in ontology["objects"]
    ]
    canon_ids = {o["id"] for o in objects}
    snapshot_links = snapshot["snapshot"].get("relationships", snapshot["snapshot"].get("edges", []))
    relationships = [
        {"id": r["id"], "source": r["source"], "target": r["target"], "type": r["typeKey"]}
        for r in snapshot_links if r.get("source") in canon_ids and r.get("target") in canon_ids
    ]
    if not relationships and len(objects) > 1:
        # Published versions expose links under relationships. An incomplete
        # transport response must not replace a working local graph.
        if not snapshot_links:
            raise ValueError("发布快照缺少关系数据，保留当前本地版本。")
    compact = []
    for flow in processes:
        steps = []
        for step in sorted(flow["workflow"]["steps"], key=lambda s: s["activityCode"]):
            steps.append({
                "id": step["id"], "code": step["activityCode"], "name": step["name"],
                "trigger": step["trigger"], "outcome": step["outcome"],
                "roles": [role["name"] for role in step["actorRoles"]],
                "inputs": [obj.get("canonicalId") or obj["id"] for obj in step["inputs"]],
                "outputs": [obj.get("canonicalId") or obj["id"] for obj in step["outputs"]],
                "ruleIds": step["ruleIds"], "decisions": step["decisionSchema"],
            })
        compact.append({
            "modelId": flow["model"]["id"], "binding": flow["bindings"][0], "steps": steps,
            "routes": [{"id": r["id"], "source": r["sourceId"], "target": r["targetId"], "kind": r["flowKind"],
                        "condition": r["condition"], "expression": _ast(r.get("conditionExpr"))}
                       for r in flow["workflow"]["routes"]],
            "handoffs": [{"source": h["fromBehaviorId"], "targetModelId": h.get("targetModelId") or by_name.get(h["targetName"]),
                          "artifact": h["artifactName"], "condition": h["condition"]}
                         for h in flow["externalHandoffs"]],
        })
    published_pairs = {(p["modelId"], h["targetModelId"]) for p in compact for h in p["handoffs"]}
    network = [
        {"id": edge["id"], "sourceModelId": edge["sourceModelId"], "targetModelId": edge["targetModelId"],
         "kind": edge["kind"], "payload": edge["payloadNames"], "condition": edge["condition"]}
        for edge in topology["flows"]
        if edge["sourceModelId"] in process_ids and edge["targetModelId"] in process_ids
        and (edge["sourceModelId"], edge["targetModelId"]) in published_pairs
    ]
    return {"models": models, "objects": objects, "rules": [
        [r["id"], r["name"], r["expression"], r["description"], _ast(r["conditionExpr"]), r["mandatory"]]
        for r in ontology["rules"]
    ], "processes": compact, "handoffs": network, "relationships": relationships}


def _load_token(root: Path) -> str | None:
    token = os.environ.get("AUTOONTO_TOKEN", "").strip()
    if token:
        return token
    env_file = root / ".env"
    if not env_file.is_file():
        return None
    for raw in env_file.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        if key.strip() == "AUTOONTO_TOKEN":
            cleaned = value.strip().strip('"').strip("'")
            return cleaned or None
    return None


def _remap_id(mapping: dict[str, str], old_id: str, label: str) -> str:
    if old_id not in mapping:
        raise ValueError(f"无法按名称迁移 {label} 引用（{old_id}），请检查 AutoOnto 模型定义。")
    return mapping[old_id]


def rebind_config(config: dict, local_bundle: dict, remote_bundle: dict) -> dict:
    """Remap all pinned AutoOnto UUID references in config by business names when models are recreated."""
    remote_obj_by_name = {o["name"]: o["id"] for o in remote_bundle["objects"]}
    old_obj_name = {o["id"]: o["name"] for o in local_bundle["objects"]}
    for oid, spec in config.get("conceptBindings", {}).items():
        if oid not in old_obj_name and spec.get("conceptName"):
            old_obj_name[oid] = spec["conceptName"]
    obj_map: dict[str, str] = {}
    for old_id, name in old_obj_name.items():
        if name in remote_obj_by_name:
            obj_map[old_id] = remote_obj_by_name[name]

    remote_rule_by_name = {r[1]: r[0] for r in remote_bundle["rules"]}
    rule_map = {
        r[0]: remote_rule_by_name[r[1]]
        for r in local_bundle["rules"]
        if r[1] in remote_rule_by_name
    }

    local_model_names = {m["modelId"]: m["name"] for m in local_bundle["models"]}
    remote_model_names = {m["modelId"]: m["name"] for m in remote_bundle["models"]}
    remote_handoff_by_sig: dict[tuple[str | None, str | None, str | None], str] = {}
    for h in remote_bundle["handoffs"]:
        sig = (remote_model_names.get(h["sourceModelId"]), remote_model_names.get(h["targetModelId"]), h.get("kind"))
        remote_handoff_by_sig[sig] = h["id"]
    handoff_map: dict[str, str] = {}
    for h in local_bundle["handoffs"]:
        sig = (local_model_names.get(h["sourceModelId"]), local_model_names.get(h["targetModelId"]), h.get("kind"))
        if sig in remote_handoff_by_sig:
            handoff_map[h["id"]] = remote_handoff_by_sig[sig]

    new_concept_bindings = {
        _remap_id(obj_map, oid, "conceptBindings"): spec
        for oid, spec in config.get("conceptBindings", {}).items()
    }
    new_evidence_checks = [
        {**entry, "objectId": _remap_id(obj_map, entry["objectId"], f"evidenceChecks[{entry.get('key')}]")}
        if entry.get("objectId") else dict(entry)
        for entry in config.get("evidenceChecks", ())
    ]
    new_step_proof = [
        {**item, "objectId": _remap_id(obj_map, item["objectId"], f"stepProof[{item.get('activity')}]")}
        if item.get("objectId") else dict(item)
        for item in config.get("stepProof", ())
    ]
    new_handoff_bindings = {}
    for hid, spec in config.get("handoffBindings", {}).items():
        new_hid = _remap_id(handoff_map, hid, "handoffBindings")
        new_requires = [
            {**req, "objectId": _remap_id(obj_map, req["objectId"], f"handoffBindings[{hid}].requires")}
            if req.get("objectId") else dict(req)
            for req in spec.get("requires", ())
        ]
        new_handoff_bindings[new_hid] = {**spec, "requires": new_requires}
    new_metric_objects = {
        metric: _remap_id(obj_map, oid, f"metricObjects[{metric}]")
        for metric, oid in config.get("metricObjects", {}).items()
    }
    new_deadlines = []
    for deadline in config.get("deadlines", ()):
        updated = dict(deadline)
        for endpoint in ("start", "finish"):
            if isinstance(updated.get(endpoint), dict) and updated[endpoint].get("objectId"):
                updated[endpoint] = {
                    **updated[endpoint],
                    "objectId": _remap_id(obj_map, updated[endpoint]["objectId"], f"deadlines[{deadline.get('activity')}].{endpoint}"),
                }
        new_deadlines.append(updated)
    new_warning_rules = [
        _remap_id(rule_map, rid, "warningRules")
        for rid in config.get("warningRules", ())
    ]
    return {
        **config,
        "models": remote_bundle["models"],
        "conceptBindings": new_concept_bindings,
        "evidenceChecks": new_evidence_checks,
        "stepProof": new_step_proof,
        "handoffBindings": new_handoff_bindings,
        "metricObjects": new_metric_objects,
        "deadlines": new_deadlines,
        "warningRules": new_warning_rules,
    }


def fetch(mcp, config, *, allow_rebind=False):
    ids = {item["modelId"]: order for order, item in enumerate(config["models"])}
    names = {item["name"]: order for order, item in enumerate(config["models"])}
    ontology_id = config["models"][0]["modelId"]
    discovered = mcp.tool("autoonto_discover", scope="processes", q="项目管理")
    nodes = [p for p in discovered["processes"] if p["domain"] == "项目管理" and p.get("latestVersion")]
    nodes.sort(key=lambda p: (ids.get(p["id"], names.get(p["name"], len(ids))), p["name"]))
    workflows = [
        mcp.tool("autoonto_get_business_spec", modelId=p["id"], version=p["latestVersion"], detailLevel="full")
        for p in nodes
    ]
    if not workflows:
        raise ValueError("AutoOnto 未返回已发布的项目管理流程。")
    pins = {(b["ontologyId"], b["pinnedVersion"], b["pinnedContentHash"])
            for spec in workflows for b in spec["bindings"]}
    if len(pins) != 1:
        raise ValueError("已发布流程的项目管理本体绑定不一致，保留当前本地版本。")
    remote_ontology_id, version, expected_hash = next(iter(pins))
    if remote_ontology_id != ontology_id and not allow_rebind:
        raise ValueError(
            "AutoOnto 项目管理领域本体已重新创建（本地锚定与远端本体标识不一致），"
            "请使用 --rebind 按业务名称迁移本地映射后同步。"
        )
    ontology = mcp.tool("autoonto_get_business_spec", modelId=remote_ontology_id, version=version, detailLevel="full")
    snapshot = mcp.resource(f"autoonto://models/{remote_ontology_id}/versions/{version}")
    if any(value != expected_hash for value in (snapshot["contentHash"], _anchor(ontology)["contentHash"])):
        raise ValueError("AutoOnto 本体哈希与流程锁定值不符。")
    network = mcp.resource("autoonto://flows/network")
    return bundle_from_specs(ontology, workflows, snapshot, network)


def replace_json(path, payload):
    with NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as out:
        json.dump(payload, out, ensure_ascii=False, indent=2)
        out.write("\n")
    tmp = Path(out.name)
    try:
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="检查发布版本和字段漂移，不更新本地文件")
    parser.add_argument("--rebind", action="store_true", help="当 AutoOnto 重建模型导致 ID 变更时，按业务名称迁移本地映射")
    parser.add_argument("--verify", type=Path, help="将显式指定的单个校验请求交给本机 AutoOnto")
    args = parser.parse_args()
    config = json.loads(BINDINGS_PATH.read_text(encoding="utf-8"))
    mcp = LocalMCP(config["autoontoBaseUrl"], _load_token(ROOT))
    if args.verify:
        payload = json.loads(args.verify.read_text(encoding="utf-8"))
        payload.update(mode="payload")
        print(json.dumps(mcp.tool("autoonto_verify", **payload), ensure_ascii=False, indent=2))
        return 0
    bundle = fetch(mcp, config, allow_rebind=args.rebind)
    local = json.loads(BUNDLE_PATH.read_text(encoding="utf-8"))
    changed = config["models"] != bundle["models"] or local["handoffs"] != bundle["handoffs"]
    versions = {entry["modelId"]: entry for entry in config["models"]}
    for anchor in bundle["models"]:
        if versions.get(anchor["modelId"]) != anchor:
            print(f'{anchor["name"]} {versions.get(anchor["modelId"], {}).get("version", "未绑定")} → {anchor["version"]}')
    old_fields = {o["name"]: {f["key"]: f for f in o["fields"]} for o in local["objects"]}
    for obj in bundle["objects"]:
        new = {f["key"]: f for f in obj["fields"]}
        old = old_fields.get(obj["name"], {})
        for field in sorted(set(old) | set(new)):
            if old.get(field) != new.get(field):
                print(f'{obj["name"]}.{field}  {old.get(field)} → {new.get(field)}')
    new_config = rebind_config(config, local, bundle) if args.rebind else {**config, "models": bundle["models"]}
    Ontology(bundle, new_config)
    if args.check:
        print("发现已发布规格变化。" if changed else "本地锚定与已发布流程持有的版本一致。")
        return int(changed)
    replace_json(BUNDLE_PATH, bundle)
    replace_json(BINDINGS_PATH, new_config)
    print(f'已同步 {len(bundle["processes"])} 条流程、{len(bundle["objects"])} 个本体对象。')
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, ValueError) as exc:
        sys.exit(f"AutoOnto 同步失败：{exc}")
