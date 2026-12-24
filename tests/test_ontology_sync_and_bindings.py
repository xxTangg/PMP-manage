"""Regression tests for AutoOnto MCP binding integrity and name-based rebinding."""

from copy import deepcopy
import json
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from pmp.domain.knowledge import BUSINESS_KNOWLEDGE_PATH, DATA_BINDINGS_PATH
from pmp.domain.ontology import Ontology, build_ontology_catalog, load_ontology
from scripts.sync_ontology import _load_token, rebind_config


def _load_raw():
    bundle = json.loads(BUSINESS_KNOWLEDGE_PATH.read_text(encoding="utf-8"))
    bindings = json.loads(DATA_BINDINGS_PATH.read_text(encoding="utf-8"))
    return bundle, bindings


class TestOntologySyncAndBindings(unittest.TestCase):
    def test_current_repo_ontology_loads_cleanly(self):
        ont = load_ontology(ROOT)
        self.assertEqual(len(ont.processes), 10)
        self.assertEqual(len(ont.objects), 25)
        self.assertEqual(len(ont.rules), 35)
        self.assertEqual(len(ont.steps), 110)
        self.assertEqual(len(ont.handoffs), 26)

    def test_build_ontology_catalog_covers_objects_processes_and_handoffs(self):
        ont = load_ontology(ROOT)
        catalog = build_ontology_catalog(ont)
        s = catalog["summary"]
        self.assertEqual(s["domain_name"], "项目管理")
        self.assertEqual(s["object_count"], 25)
        self.assertEqual(s["relationship_count"], 22)
        self.assertEqual(s["rule_count"], 35)
        self.assertEqual(s["process_count"], 10)
        self.assertEqual(s["step_count"], 110)
        self.assertEqual(s["handoff_count"], 26)
        self.assertEqual(s["bound_handoff_count"], 18)
        for proc in catalog["processes"]:
            self.assertGreater(len(proc["lanes"]), 0)
            self.assertGreater(proc["column_count"], 0)
            self.assertEqual(len(proc["nodes"]), proc["step_count"])
            for node in proc["nodes"]:
                self.assertGreaterEqual(node["lane_index"], 0)
                self.assertLess(node["lane_index"], len(proc["lanes"]))
                self.assertGreaterEqual(node["col_index"], 0)
                self.assertLess(node["col_index"], proc["column_count"])

    def test_ontology_rejects_stale_binding_references(self):
        bundle, bindings = _load_raw()
        cases = [
            (lambda b: b["conceptBindings"].__setitem__("stale-obj-id", {"conceptName": "脏对象", "sources": []}), "conceptBindings:stale-obj-id"),
            (lambda b: b["evidenceChecks"][0].__setitem__("objectId", "stale-ev-id"), "evidenceChecks:"),
            (lambda b: b["stepProof"][0].__setitem__("objectId", "stale-sp-id"), "stepProof:"),
            (lambda b: b["metricObjects"].__setitem__("cost", "stale-metric-id"), "metricObjects:cost:stale-metric-id"),
            (lambda b: b["deadlines"][0]["start"].__setitem__("objectId", "stale-dl-id"), "deadlines:"),
            (lambda b: b["handoffBindings"].__setitem__("stale-hoff-id", {"source": "PM.01.15", "target": "PM.03.01", "requires": []}), "handoffBindings:stale-hoff-id"),
            (lambda b: b["warningRules"].append("stale-rule-id"), "warningRules:stale-rule-id"),
        ]
        for mutator, expected_fragment in cases:
            with self.subTest(expected_fragment=expected_fragment):
                mutated = deepcopy(bindings)
                mutator(mutated)
                with self.assertRaises(ValueError) as ctx:
                    Ontology(bundle, mutated)
                self.assertIn(expected_fragment, str(ctx.exception))

    def test_rebind_config_migrates_all_uuid_references_by_name(self):
        local_bundle, bindings = _load_raw()
        remote_bundle = deepcopy(local_bundle)

        model_id_map = {m["modelId"]: f"new-model-{idx}" for idx, m in enumerate(remote_bundle["models"])}
        obj_id_map = {o["id"]: f"new-obj-{idx}" for idx, o in enumerate(remote_bundle["objects"])}
        rule_id_map = {r[0]: f"new-rule-{idx}" for idx, r in enumerate(remote_bundle["rules"])}

        for m in remote_bundle["models"]:
            m["modelId"] = model_id_map[m["modelId"]]
        for o in remote_bundle["objects"]:
            o["id"] = obj_id_map[o["id"]]
            o["rules"] = [rule_id_map[rid] for rid in o["rules"]]
        for r in remote_bundle["rules"]:
            r[0] = rule_id_map[r[0]]
        for p in remote_bundle["processes"]:
            p["modelId"] = model_id_map[p["modelId"]]
            p["binding"]["ontologyId"] = model_id_map[p["binding"]["ontologyId"]]
            for s in p["steps"]:
                s["inputs"] = [obj_id_map.get(i, i) for i in s["inputs"]]
                s["outputs"] = [obj_id_map.get(i, i) for i in s["outputs"]]
                s["ruleIds"] = [rule_id_map.get(rid, rid) for rid in s["ruleIds"]]
        for idx, h in enumerate(remote_bundle["handoffs"]):
            h["id"] = f"new-hoff-{idx}"
            h["sourceModelId"] = model_id_map[h["sourceModelId"]]
            h["targetModelId"] = model_id_map[h["targetModelId"]]
        for rel in remote_bundle["relationships"]:
            rel["source"] = obj_id_map[rel["source"]]
            rel["target"] = obj_id_map[rel["target"]]

        with self.assertRaises(ValueError):
            Ontology(remote_bundle, {**bindings, "models": remote_bundle["models"]})

        rebound = rebind_config(bindings, local_bundle, remote_bundle)
        ont = Ontology(remote_bundle, rebound)
        self.assertEqual(len(ont.steps), 110)
        self.assertEqual(set(rebound["conceptBindings"].keys()), set(obj_id_map.values()))
        self.assertTrue(all(rid.startswith("new-rule-") for rid in rebound["warningRules"]))
        self.assertTrue(all(hid.startswith("new-hoff-") for hid in rebound["handoffBindings"]))

    def test_load_token_prefers_env_and_falls_back_to_dotenv(self):
        prev = os.environ.pop("AUTOONTO_TOKEN", None)
        try:
            with TemporaryDirectory() as tmp:
                tmp_path = Path(tmp)
                (tmp_path / ".env").write_text("OTHER=1\nAUTOONTO_TOKEN='dotenv-secret'\n", encoding="utf-8")
                self.assertEqual(_load_token(tmp_path), "dotenv-secret")
                os.environ["AUTOONTO_TOKEN"] = "env-secret"
                self.assertEqual(_load_token(tmp_path), "env-secret")
        finally:
            if prev is None:
                os.environ.pop("AUTOONTO_TOKEN", None)
            else:
                os.environ["AUTOONTO_TOKEN"] = prev


if __name__ == "__main__":
    unittest.main()
