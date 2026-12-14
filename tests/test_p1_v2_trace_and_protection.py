"""P1 实体人工驳回保护与正反向证据穿透链路验收测试。"""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

from pmp.api.app import create_app
from pmp.api.deps import AppContainer


class TestP1TraceAndProtection(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.db_path = str(Path(self._tmp.name) / "p1_trace.db")
        self.container = AppContainer.build(db_path=self.db_path, seed=True)
        self.app = create_app(container=self.container)
        self.client = TestClient(self.app)

    def tearDown(self):
        self._tmp.cleanup()

    def test_manual_rejection_protected_from_auto_overwrite_and_trace_works(self):
        projs = self.client.get("/api/projects").json()["items"]
        self.assertTrue(len(projs) > 0)
        pid = int(projs[0]["project"]["id"])

        # 1) 人工驳回一条关系
        rejected = self.container.entity_resolution.confirm_or_upsert_link(
            project_id=pid,
            src_type="PaymentNode",
            src_id="PN-1",
            rel_type="DEPENDS_ON",
            dst_type="Milestone",
            dst_id="MS-1",
            trust_state="已明确驳回",
            relation_semantics="verified_dependency",
            link_source="manual_confirm",
            confirmed_by="运营审计员",
            note="经核实付款节点与该里程碑无绑定关系",
        )
        self.assertEqual(rejected["trust_state"], "已明确驳回")

        # 2) 后续自动推断尝试覆盖该关系 -> 必须保留人工驳回
        retry_auto = self.container.entity_resolution.confirm_or_upsert_link(
            project_id=pid,
            src_type="PaymentNode",
            src_id="PN-1",
            rel_type="DEPENDS_ON",
            dst_type="Milestone",
            dst_id="MS-1",
            trust_state="疑似关联",
            relation_semantics="co_occurrence",
            link_source="auto_sync",
            confirmed_by="system",
        )
        self.assertTrue(retry_auto.get("protected_rejection"))
        self.assertEqual(retry_auto["trust_state"], "已明确驳回")

        # 3) 正反向穿透接口返回完整链路，并将人工驳回边与生效边严格隔离
        resp = self.client.get(f"/api/graph/projects/{pid}/trace?direction=both")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertIn("forward_chain", data)
        self.assertIn("backward_chain", data)
        self.assertEqual(data["summary"]["rejected_link_count"], 1)
        self.assertTrue(all(lk["trust_state"] != "已明确驳回" for lk in data["active_links"]))
        self.assertEqual(len(data["rejected_links"]), 1)


if __name__ == "__main__":
    unittest.main()
