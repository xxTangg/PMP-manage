"""独立命令行工具：显式灌入演示数据或检查环境状态（默认不自动污染生产库）。"""

from __future__ import annotations

import argparse
import os
import sys

from pmp.api.deps import AppContainer
from pmp.infra.database import DEFAULT_DB_PATH


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m pmp.cli", description="PMPSystem 运维与演示数据 CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    p_seed = sub.add_parser("seed-demo", help="向指定 SQLite 数据库显式灌入演示数据集")
    p_seed.add_argument("--db", default=os.environ.get("PMP_DB_PATH", DEFAULT_DB_PATH), help="SQLite 数据库路径")
    p_seed.add_argument("--reset", action="store_true", help="先删除旧库再灌入")

    p_check = sub.add_parser("check-knowledge", help="校验内置独立业务知识库可无 AutoOnto 依赖正常加载")

    args = parser.parse_args(argv)
    if args.command == "seed-demo":
        if args.reset and os.path.exists(args.db):
            os.remove(args.db)
        container = AppContainer.build(db_path=args.db, seed=True)
        cnt = len(container.queries.list_projects())
        print(f"[seed-demo] 已成功灌入演示数据：{args.db}（当前项目数：{cnt}）")
        return 0

    if args.command == "check-knowledge":
        from pmp.domain.ontology import load_ontology
        ont = load_ontology()
        print(
            f"[check-knowledge] OK: objects={len(ont.objects)}, rules={len(ont.rules)}, "
            f"processes={len(ont.processes)}, steps={len(ont.steps)}"
        )
        return 0

    return 1


if __name__ == "__main__":
    sys.exit(main())
