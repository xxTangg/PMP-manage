from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List

import pytest
from fastapi.testclient import TestClient

import pmp.ai.client as ai_client_mod
from pmp.ai.client import OpenAICompatibleClient
from pmp.ai.investigation_tools import InvestigationToolRegistry, build_declarative_echarts_option
from pmp.ai.report_verifier import verify_investigation_report
from pmp.api.app import create_app
from pmp.api.deps import AppContainer
from pmp.application.analytics_query import AnalyticsQuery
from pmp.infra.database import Database


def _seed_p2_db(tmp_path: Path) -> Database:
    container = AppContainer.build(db_path=str(tmp_path / "p2_test.db"), seed=True)
    return container.db


def test_semantic_catalog_metric_definitions(tmp_path: Path) -> None:
    db = _seed_p2_db(tmp_path)
    reg = InvestigationToolRegistry(AnalyticsQuery(db))
    cat = reg.execute("get_semantic_catalog", {"section": "metrics"})
    defs = (cat.get("authoritative_metrics") or {}).get("metric_definitions") or []
    names = {d.get("name") for d in defs}
    assert len(defs) >= 5
    assert any("estimated_margin_rate_pct" in n for n in names)
    for d in defs:
        assert d.get("formula_source")
        assert d.get("reliability_condition")
        assert d.get("common_misuses")


def test_render_analysis_declarative_and_xss_guard(tmp_path: Path) -> None:
    db = _seed_p2_db(tmp_path)
    reg = InvestigationToolRegistry(AnalyticsQuery(db))

    no_ref = reg.execute(
        "render_analysis",
        {"chart_type": "bar", "title": "测试", "data": {"categories": ["A"], "values": [10]}},
    )
    assert no_ref["ok"] is False

    for ctype, payload in [
        ("bar", {"categories": ["人工", "外协"], "values": [24, 10]}),
        ("line", {"categories": ["1月", "2月"], "values": [10, 20]}),
        ("pie", {"items": [{"name": "人工", "value": 24}, {"name": "外协", "value": 10}]}),
        ("scatter", {"points": [[10, 20, "P1"]]}),
        ("sankey", {"nodes": [{"name": "A"}, {"name": "B"}], "links": [{"source": "A", "target": "B", "value": 5}]}),
        ("graph", {"nodes": [{"id": "P1", "name": "项目1"}], "links": []}),
    ]:
        res = reg.execute(
            "render_analysis",
            {
                "chart_type": ctype,
                "title": f"图表-{ctype}",
                "data": payload,
                "evidence_refs": ["E1: calculate_project_metrics"],
                "graph_paths": [{"nodes": ["P2-001"], "summary": "测试路径"}],
            },
        )
        assert res["ok"] is True
        assert res["chart_type"] == ctype
        assert isinstance(res["echarts_option"], dict)

    for bad in [
        "<script>alert(1)</script>",
        "javascript:alert(1)",
        "function(x){return x;}",
        "eval('1+1')",
        "(x) => x",
        "onerror=alert(1)",
    ]:
        with pytest.raises(ValueError):
            build_declarative_echarts_option(
                chart_type="bar",
                title="恶意图表",
                data={"categories": [bad], "values": [1]},
            )


def test_report_verifier_downgrades_and_conflicts() -> None:
    evidence_index = [
        {
            "evidence_id": "E1",
            "tool": "calculate_project_metrics",
            "summary": "已核算项目指标",
            "project_ids": [1],
            "key_numbers": [1000000.0, 240000.0, 24.0],
        }
    ]
    res = verify_investigation_report(
        markdown_content=(
            "## 核心结论\n"
            "- 人工工时暴增直接导致项目毛利率大幅下降至 65.4%，详见 [越权项目](#/projects/999/ledger)。"
        ),
        evidence_index=evidence_index,
        charts=[{"title": "无证据图", "evidence_refs": []}],
        graph_paths=[{"path_id": "gp-1", "nodes": ["P2-001"]}],
        allowed_project_ids={1},
        early_stop_reason="natural_finish",
    )
    assert res["status"] == "downgraded"
    assert res["downgraded"] is True
    assert len(res["numeric_mismatches"]) >= 1
    assert len(res["invalid_refs"]) >= 2
    assert res["missing_alternative_explanations"] is True
    assert res["early_stop_reason"] == "natural_finish"
    assert isinstance(res["findings"], list) and res["findings"][0]["confidence_level"] == "待核实假设"

    conflict_res = verify_investigation_report(
        markdown_content="## 核验\n- 台账记录 24 万元，但财务报表存在冲突。备选解释：可能存在跨期入账。",
        evidence_index=evidence_index,
        charts=[{"title": "合规图", "evidence_refs": ["E1"]}],
        graph_paths=[],
        allowed_project_ids={1},
    )
    assert conflict_res["status"] == "conflict"


def test_compaction_preserves_evidence_index() -> None:
    msgs: List[Dict[str, Any]] = [
        {"role": "system", "content": "sys"},
        {"role": "user", "content": "q"},
    ]
    ev_map = {}
    for i in range(6):
        cid = f"call_{i}"
        ev_map[cid] = {
            "evidence_id": f"E{i+1}",
            "tool": "query_sql_readonly",
            "summary": f"查询{i+1}",
            "project_ids": [1],
            "key_numbers": [float(i * 10)],
            "links": ["#/projects/1/ledger"],
        }
        msgs.append({"role": "assistant", "content": "", "tool_calls": [{"id": cid, "function": {"name": "query_sql_readonly"}}]})
        msgs.append({"role": "tool", "tool_call_id": cid, "content": json.dumps({"ok": True, "val": i * 10, "pad": "x" * 1500})})

    OpenAICompatibleClient._compact_older_tool_messages(msgs, keep_recent_tools=2, budget_chars=1000, evidence_by_call_id=ev_map)
    first_tool = json.loads(msgs[3]["content"])
    assert first_tool["compacted_earlier_result"] is True
    assert first_tool["preserved_evidence_index"]["evidence_id"] == "E1"


def test_deep_investigation_mocked_llm_loop_and_reports_api(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    db = _seed_p2_db(tmp_path)
    call_seq = {"n": 0}

    class _FakeResp:
        def __init__(self, body: Dict[str, Any]) -> None:
            self._raw = json.dumps(body, ensure_ascii=False).encode("utf-8")

        def read(self) -> bytes:
            return self._raw

        def __enter__(self) -> "_FakeResp":
            return self

        def __exit__(self, *args: Any) -> None:
            return None

    def fake_urlopen(req: Any, timeout: float = 90) -> _FakeResp:
        call_seq["n"] += 1
        if call_seq["n"] == 1:
            return _FakeResp(
                {
                    "model": "deepseek-chat",
                    "choices": [
                        {
                            "message": {
                                "role": "assistant",
                                "content": "",
                                "tool_calls": [
                                    {
                                        "id": "tc_1",
                                        "type": "function",
                                        "function": {
                                            "name": "calculate_project_metrics",
                                            "arguments": json.dumps({"scope": "project", "project_id": 1}),
                                        },
                                    },
                                    {
                                        "id": "tc_2",
                                        "type": "function",
                                        "function": {
                                            "name": "render_analysis",
                                            "arguments": json.dumps(
                                                {
                                                    "chart_type": "bar",
                                                    "title": "项目成本对比",
                                                    "data": {"categories": ["目标成本", "实际成本"], "values": [70, 24]},
                                                    "evidence_refs": ["E1: calculate_project_metrics"],
                                                    "graph_paths": [{"nodes": ["1", "华东数科"], "summary": "项目-客户路径"}],
                                                }
                                            ),
                                        },
                                    },
                                ],
                            }
                        }
                    ],
                }
            )
        return _FakeResp(
            {
                "model": "deepseek-chat",
                "choices": [
                    {
                        "message": {
                            "role": "assistant",
                            "content": (
                                "## 核心结论\n"
                                "- 项目 1 当前累计实际成本 24 万元 [E1]。\n"
                                "- 备选解释：目前尚在执行期，未达最终决算阶段，后续投入仍可能变化。\n"
                                "- 查看 [项目台账](#/projects/1/ledger)。"
                            ),
                        }
                    }
                ],
            }
        )

    monkeypatch.setattr(ai_client_mod, "urlopen", fake_urlopen)
    monkeypatch.setenv("DEEPSEEK_API_KEY", "sk-test-mock-key")

    app = create_app(db_path=str(db.db_path), seed=False)
    client = TestClient(app)

    with client.stream(
        "POST",
        "/api/ai/investigate/stream",
        json={"question": "分析项目 1 成本情况", "max_rounds": 4},
    ) as resp:
        assert resp.status_code == 200
        events: List[Dict[str, Any]] = []
        for line in resp.iter_lines():
            if line.startswith("data:"):
                payload = line[5:].strip()
                if payload and payload != "[DONE]":
                    events.append(json.loads(payload))

    types = [e["type"] for e in events]
    assert "meta" in types
    assert "verification" in types
    assert "done" in types
    done_ev = [e for e in events if e["type"] == "done"][-1]
    assert len(done_ev["charts"]) == 1
    assert len(done_ev["graph_paths"]) == 1
    assert len(done_ev["evidence_index"]) >= 1
    assert len(done_ev["round_logs"]) >= 1

    save_resp = client.post(
        "/api/ai/reports",
        json={
            "title": "项目 1 成本分析报告",
            "question": "分析项目 1 成本情况",
            "project_id": 1,
            "data_revision": done_ev["source_revision"],
            "source_fingerprint": done_ev["source_fingerprint"],
            "mode": done_ev["mode"],
            "model": done_ev["model"],
            "markdown_content": "项目 1 实际成本 24 万元。",
            "verification": done_ev["verification"],
            "charts": done_ev["charts"],
            "graph_paths": done_ev["graph_paths"],
            "round_logs": done_ev["round_logs"],
            "evidence_index": done_ev["evidence_index"],
        },
    )
    assert save_resp.status_code == 200
    saved = save_resp.json()
    rid = saved["id"]

    list_resp = client.get("/api/ai/reports")
    assert list_resp.status_code == 200
    assert any(r["id"] == rid for r in list_resp.json()["reports"])

    export_resp = client.get(f"/api/ai/reports/{rid}/export?format=markdown")
    assert export_resp.status_code == 200
    assert "项目 1 成本分析报告" in export_resp.text

    denied_headers = {"X-PMP-Role": "pm", "X-PMP-User": "pm_user_2", "X-PMP-Project-Ids": "2"}
    assert client.get(f"/api/ai/reports/{rid}", headers=denied_headers).status_code == 403
    assert (
        client.post(
            f"/api/ai/reports/{rid}/followup",
            json={"question": "继续追问"},
            headers=denied_headers,
        ).status_code
        == 403
    )

    with db.transaction() as conn:
        conn.execute(
            """
            INSERT INTO cost_and_cash_ledger (
                project_id, entry_type, category, amount, occurred_date,
                accounting_status, counterparty, voucher_no, is_voided, created_at
            ) VALUES (1, '实际成本', '外协分包', 50000.0, '2026-05-20', '已入账', '供应商A', 'PZ-002', 0, '2026-05-20T00:00:00Z')
            """
        )
    db.bump_data_revision(reason="test_drift")
    detail_after = client.get(f"/api/ai/reports/{rid}").json()
    assert detail_after["data_drifted"] is True
    followup_resp = client.post(
        f"/api/ai/reports/{rid}/followup",
        json={"question": "为什么新增了外协成本？", "finding_id": "F1"},
    ).json()
    assert followup_resp["data_drifted_from_parent"] is True
    assert followup_resp["parent_report_id"] == rid
    assert followup_resp["saved_report"]["parent_report_id"] == rid

    stop_resp = client.post("/api/ai/investigate/nonexistent-inv-id/stop")
    assert stop_resp.status_code == 200
    assert stop_resp.json()["ok"] is True
