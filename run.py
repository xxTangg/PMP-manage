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
    parser.add_argument("--reset-demo", action="store_true", help="重置数据库并重新灌入完整版 12 个演示项目")
    parser.add_argument("--reset-pilot", action="store_true", help="重置数据库并灌入云安全 6 个极简盘账演示样板")
    args = parser.parse_args()

    should_seed = bool(args.seed_demo or args.reset_demo)
    if (args.reset_demo or args.reset_pilot) and os.path.exists(args.db):
        os.remove(args.db)
        print(f"[初始化] 已清理旧数据库：{args.db}")

    try:
        import uvicorn
        from pmp.api.app import create_app
    except ImportError as exc:
        print(f"[提示] 当前本地环境缺少依赖 ({exc})，请使用 Docker 启动：docker compose up -d --build")
        sys.exit(1)

    app = create_app(db_path=args.db, seed=should_seed and not args.reset_pilot)
    if args.reset_pilot:
        app.state.container.pilot.reset_demo()
    demo_label = "已灌入云安全 6 项盘账样板" if args.reset_pilot else ("已灌入完整演示" if should_seed else "关闭/干净空库")
    print("=" * 64)
    print("  销售项目管理系统 · 极简盘账版已启动 (FastAPI)")
    print(f"  页面地址：http://{args.host}:{args.port}")
    print(f"  接口文档：http://{args.host}:{args.port}/docs")
    print(f"  数据文件：{args.db}（演示数据：{demo_label}）")
    print("=" * 64)
    uvicorn.run(app, host=args.host, port=args.port)


if __name__ == "__main__":
    main()
