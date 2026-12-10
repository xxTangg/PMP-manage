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


def fetch(mcp, config):
    ids = {item["modelId"]: order for order, item in enumerate(config["models"])}
    ontology_id = config["models"][0]["modelId"]
    discovered = mcp.tool("autoonto_discover", scope="processes", q="项目管理")
    nodes = [p for p in discovered["processes"] if p["domain"] == "项目管理" and p.get("latestVersion")]
    nodes.sort(key=lambda p: (ids.get(p["id"], len(ids)), p["name"]))
    workflows = [
        mcp.tool("autoonto_get_business_spec", modelId=p["id"], version=p["latestVersion"], detailLevel="full")
        for p in nodes
    ]
    if not workflows:
        raise ValueError("AutoOnto 未返回已发布的项目管理流程。")
    pins = {(b["ontologyId"], b["pinnedVersion"], b["pinnedContentHash"])
            for spec in workflows for b in spec["bindings"]}
    if len(pins) != 1 or next(iter(pins))[0] != ontology_id:
        raise ValueError("已发布流程的项目管理本体绑定不一致，保留当前本地版本。")
    _, version, expected_hash = next(iter(pins))
    ontology = mcp.tool("autoonto_get_business_spec", modelId=ontology_id, version=version, detailLevel="full")
    snapshot = mcp.resource(f"autoonto://models/{ontology_id}/versions/{version}")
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
    parser.add_argument("--verify", type=Path, help="将显式指定的单个校验请求交给本机 AutoOnto")
    args = parser.parse_args()
    config = json.loads((ROOT / "autoonto-bindings.json").read_text(encoding="utf-8"))
    mcp = LocalMCP(config["autoontoBaseUrl"], os.environ.get("AUTOONTO_TOKEN"))
    if args.verify:
        payload = json.loads(args.verify.read_text(encoding="utf-8"))
        payload.update(mode="payload")
        print(json.dumps(mcp.tool("autoonto_verify", **payload), ensure_ascii=False, indent=2))
        return 0
    bundle = fetch(mcp, config)
    local = json.loads((ROOT / "ontology_bundle.json").read_text(encoding="utf-8"))
    changed = config["models"] != bundle["models"] or local["handoffs"] != bundle["handoffs"]
    versions = {entry["modelId"]: entry for entry in config["models"]}
    for anchor in bundle["models"]:
        if versions.get(anchor["modelId"]) != anchor:
            print(f'{anchor["name"]} {versions.get(anchor["modelId"], {}).get("version", "未绑定")} → {anchor["version"]}')
    old_fields = {o["id"]: {f["key"]: f for f in o["fields"]} for o in local["objects"]}
    for obj in bundle["objects"]:
        new = {f["key"]: f for f in obj["fields"]}
        old = old_fields.get(obj["id"], {})
        for field in sorted(set(old) | set(new)):
            if old.get(field) != new.get(field):
                print(f'{obj["name"]}.{field}  {old.get(field)} → {new.get(field)}')
    if args.check:
        print("发现已发布规格变化。" if changed else "本地锚定与已发布流程持有的版本一致。")
        return int(changed)
    new_config = {**config, "models": bundle["models"]}
    Ontology(bundle, new_config)
    replace_json(ROOT / "ontology_bundle.json", bundle)
    replace_json(ROOT / "autoonto-bindings.json", new_config)
    print(f'已同步 {len(bundle["processes"])} 条流程、{len(bundle["objects"])} 个本体对象。')
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, ValueError) as exc:
        sys.exit(f"AutoOnto 同步失败：{exc}")
