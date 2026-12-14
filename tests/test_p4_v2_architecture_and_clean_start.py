"""P4 架构级验收测试：解除 AutoOnto 运行依赖、纯净空库启动、CLI 演示数据初始化、前端五入口收敛。"""

from __future__ import annotations

import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from fastapi.testclient import TestClient

from pmp.api.app import create_app
from pmp.domain.ontology import load_ontology
from pmp.infra.database import Database


def test_knowledge_loads_without_autoonto_root_files():
    """在不含 ontology_bundle.json / autoonto-bindings.json 的独立目录中仍能加载内置业务知识。"""
    with tempfile.TemporaryDirectory() as empty_root:
        assert not (Path(empty_root) / "ontology_bundle.json").exists()
        assert not (Path(empty_root) / "autoonto-bindings.json").exists()
        kb = load_ontology(root=empty_root)
        assert kb is not None
        assert len(kb.objects) > 0
        assert len(kb.relationships) > 0


def test_clean_empty_db_startup_and_five_entry_navigation():
    """默认启动（seed=False）必须为空库（0项目），且前端首页收敛为严格 5 个一级导航入口。"""
    with tempfile.TemporaryDirectory() as tmp:
        db_path = Path(tmp) / "clean_start.db"
        app = create_app(db_path=str(db_path), seed=False)
        client = TestClient(app)

        # 1. 空库无自动灌入演示项目
        resp_p = client.get("/api/projects")
        assert resp_p.status_code == 200
        data_p = resp_p.json()
        items = data_p.get("items", data_p) if isinstance(data_p, dict) else data_p
        assert len(items) == 0, f"期望空库 0 项目，实际 {len(items)}"

        # 2. 首页 HTML 严格收敛为 5 个一级入口
        resp_html = client.get("/")
        assert resp_html.status_code == 200
        html = resp_html.text

        nav_views = re.findall(r'<button[^>]*class="nav-item[^"]*"[^>]*data-view="([^"]+)"', html)
        assert nav_views == ["dashboard", "ai_workbench", "projects", "graph", "imports"], (
            f"一级导航入口应为 5 个标准入口，实际为: {nav_views}"
        )
        for label in ("经营驾驶舱", "AI 经营分析", "项目全景", "知识图谱", "数据中心"):
            assert label in html, f"首页缺少一级入口文案: {label}"
        assert 'data-view="cases"' not in html
        assert 'data-view="governance"' not in html

        # 3. 核心视图容器存在
        for view_id in ("view-dashboard", "view-ai_workbench", "view-projects", "view-graph", "view-imports"):
            assert f'id="{view_id}"' in html


def test_cli_check_knowledge_and_explicit_seed_demo():
    """通过独立 CLI 校验内置业务知识并按需灌入演示数据。"""
    repo_root = Path(__file__).resolve().parents[1]
    env = {**os.environ, "PYTHONPATH": str(repo_root)}

    chk = subprocess.run(
        [sys.executable, "-m", "pmp.cli", "check-knowledge"],
        cwd=str(repo_root),
        env=env,
        capture_output=True,
        text=True,
        check=True,
    )
    assert "ok" in chk.stdout.lower() or "objects" in chk.stdout.lower() or "知识" in chk.stdout

    with tempfile.TemporaryDirectory() as tmp:
        db_path = Path(tmp) / "cli_seeded.db"
        res = subprocess.run(
            [sys.executable, "-m", "pmp.cli", "seed-demo", "--db", str(db_path)],
            cwd=str(repo_root),
            env=env,
            capture_output=True,
            text=True,
            check=True,
        )
        assert res.returncode == 0
        db = Database(str(db_path))
        db.init_schema()
        with db.connect() as conn:
            cnt = conn.execute("SELECT COUNT(*) FROM projects").fetchone()[0]
        assert cnt > 0, "显式执行 seed-demo 后应包含演示项目"
