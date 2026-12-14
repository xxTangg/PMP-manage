#!/usr/bin/env python3
"""AI 自主经营分析系统启动入口（FastAPI + Uvicorn，默认干净空库启动）。"""

from __future__ import annotations

import argparse
import os
import sys

from pmp.infra.database import DEFAULT_DB_PATH


def main() -> None:
    parser = argparse.ArgumentParser(description="AI 自主经营分析系统 Web 服务 (FastAPI)")
    parser.add_argument("--host", default=os.environ.get("PMP_HOST", "127.0.0.1"), help="监听地址")
    parser.add_argument("--port", type=int, default=int(os.environ.get("PMP_PORT", "8080")), help="监听端口")
    parser.add_argument("--db", default=os.environ.get("PMP_DB_PATH", DEFAULT_DB_PATH), help="SQLite 数据库文件路径")
    parser.add_argument(
        "--seed-demo",
        action="store_true",
        default=os.environ.get("PMP_SEED_DEMO", "0").strip().lower() in ("1", "true", "yes"),
        help="显式灌入演示数据（默认关闭，保持干净空库启动）",
    )
    parser.add_argument("--reset-demo", action="store_true", help="重置数据库并重新灌入演示数据")
    args = parser.parse_args()

    should_seed = bool(args.seed_demo or args.reset_demo)
    if args.reset_demo and os.path.exists(args.db):
        os.remove(args.db)
        print(f"[初始化] 已清理旧数据库：{args.db}")

    try:
        import uvicorn
        from pmp.api.app import create_app
    except ImportError as exc:
        print(f"[提示] 当前本地环境缺少依赖 ({exc})，请使用 Docker 启动：docker compose up -d --build")
        sys.exit(1)

    app = create_app(db_path=args.db, seed=should_seed)
    print("=" * 64)
    print("  AI 自主经营分析系统已启动（FastAPI + 离线 ECharts + 独立业务知识库）")
    print(f"  页面地址：http://{args.host}:{args.port}")
    print(f"  接口文档：http://{args.host}:{args.port}/docs")
    print(f"  数据文件：{args.db}（演示数据：{'已灌入' if should_seed else '关闭/干净空库'}）")
    print("=" * 64)
    uvicorn.run(app, host=args.host, port=args.port)


if __name__ == "__main__":
    main()
