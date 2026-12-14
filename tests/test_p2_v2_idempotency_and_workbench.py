"""P2 验收测试：request_id 幂等防重、报告服务端强制核验防伪造、追问幂等与导出兼容。"""

from __future__ import annotations

import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from pmp.api.app import create_app
from pmp.api.deps import AppContainer


class TestP2IdempotencyAndVerification(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = str(Path(self.tmp_dir.name) / "p2_v2.db")
        with patch.dict(os.environ, {"DEEPSEEK_API_KEY": ""}, clear=False):
            self.container = AppContainer.build(db_path=self.db_path, seed=True)
        self.app = create_app(container=self.container)
        self.client = TestClient(self.app)

    def tearDown(self) -> None:
        self.tmp_dir.cleanup()

    def test_investigate_request_id_idempotent_replay(self) -> None:
        req_id = "req-p2-inv-001"
        r1 = self.client.post(
            "/api/ai/investigate",
            json={"question": "当前有哪些高风险项目？", "request_id": req_id},
        )
        self.assertEqual(r1.status_code, 200)
        d1 = r1.json()
        self.assertFalse(d1.get("idempotent_replay"))

        r2 = self.client.post(
            "/api/ai/investigate",
            json={"question": "当前有哪些高风险项目？", "request_id": req_id},
        )
        self.assertEqual(r2.status_code, 200)
        d2 = r2.json()
        self.assertTrue(d2.get("idempotent_replay"))
        self.assertEqual(d1["investigation_id"], d2["investigation_id"])

    def test_save_report_re_verifies_server_side_and_blocks_spoofed_status(self) -> None:
        # 前端伪造 verification.status='verified'，但正文包含未取证的虚构数字 998.8% 且无证据索引
        spoofed_payload = {
            "title": "伪造核验状态测试报告",
            "question": "毛利率为何下降？",
            "markdown_content": "### 发现1：虚构结论\n本项目毛利率高达 998.8%，完全没有问题 [E99]。",
            "verification": {
                "status": "verified",
                "verification_status": "verified",
                "downgrade_reasons": [],
            },
            "evidence_index": [],
            "round_logs": [],
        }
        r_save = self.client.post("/api/ai/reports", json=spoofed_payload)
        self.assertEqual(r_save.status_code, 200)
        saved = r_save.json()
        v = saved["verification"]
        self.assertNotEqual(v["status"], "verified")
        self.assertTrue(len(v.get("downgrade_reasons") or []) > 0)

        # 导出兼容 fmt=markdown 与 format=markdown
        r_exp1 = self.client.get(f"/api/ai/reports/{saved['id']}/export?fmt=markdown")
        self.assertEqual(r_exp1.status_code, 200)
        self.assertIn("伪造核验状态测试报告", r_exp1.text)
        r_exp2 = self.client.get(f"/api/ai/reports/{saved['id']}/export?format=markdown")
        self.assertEqual(r_exp2.status_code, 200)

        # 追问幂等防重：同一 request_id 不应创建两份子报告
        fu_req = "req-p2-fu-001"
        f1 = self.client.post(
            f"/api/ai/reports/{saved['id']}/followup",
            json={"question": "请继续核实真实成本明细", "request_id": fu_req},
        )
        self.assertEqual(f1.status_code, 200)
        child_id_1 = f1.json()["saved_report"]["id"]

        f2 = self.client.post(
            f"/api/ai/reports/{saved['id']}/followup",
            json={"question": "请继续核实真实成本明细", "request_id": fu_req},
        )
        self.assertEqual(f2.status_code, 200)
        self.assertTrue(f2.json().get("idempotent_replay"))
        self.assertEqual(f2.json()["saved_report"]["id"], child_id_1)


if __name__ == "__main__":
    unittest.main()
