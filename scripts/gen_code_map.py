#!/usr/bin/env python3
"""Generate or verify the deterministic code map at docs/code-map.generated.md.

Usage:
    python3 scripts/gen_code_map.py          # Generate / update docs/code-map.generated.md
    python3 scripts/gen_code_map.py --check  # Exit 0 if up to date, exit 1 if drift detected
"""

from __future__ import annotations

import argparse
import ast
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUTPUT_FILE = ROOT / "docs" / "code-map.generated.md"

HTTP_METHODS = ("get", "post", "put", "patch", "delete")

LAYER_ORDER = [
    ("api", "API 入口与路由 (`pmp/api`)"),
    ("application", "应用服务与编排 (`pmp/application`)"),
    ("ai", "AI 分析、工具与核验 (`pmp/ai`)"),
    ("domain", "领域模型、规则与知识库 (`pmp/domain`)"),
    ("infra", "基础设施与仓储 (`pmp/infra`)"),
    ("root", "顶层入口 (`pmp/` 与 `run.py`)"),
]

JS_EXPORT_RE = re.compile(
    r"^\s*export\s+(?:async\s+)?(?:function|class|const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)",
    re.MULTILINE,
)
CREATE_TABLE_RE = re.compile(r"CREATE TABLE IF NOT EXISTS\s+(\w+)")
TOOL_NAME_RE = re.compile(r'"name"\s*:\s*"([a-zA-Z0-9_]+)"')


def _rel(path: Path) -> str:
    return path.relative_to(ROOT).as_posix()


def _read_text(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def _line_count(text: str) -> int:
    if not text:
        return 0
    return text.count("\n") + (0 if text.endswith("\n") else 1)


def _first_docstring_line(tree: ast.AST) -> str:
    doc = ast.get_docstring(tree)
    if not doc:
        return "-"
    first = doc.strip().splitlines()[0].strip()
    return first.replace("|", "\\|")


def _extract_python_symbols(path: Path) -> tuple[int, str, list[str]]:
    src = _read_text(path)
    lines = _line_count(src)
    try:
        tree = ast.parse(src, filename=str(path))
    except SyntaxError:
        return lines, "(syntax error)", []
    doc = _first_docstring_line(tree)
    symbols: list[str] = []
    for node in tree.body:
        if isinstance(node, ast.ClassDef):
            if not node.name.startswith("_"):
                symbols.append(f"`{node.name}`")
        elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            if not node.name.startswith("_"):
                symbols.append(f"`{node.name}()`")
    if len(symbols) > 8:
        shown = symbols[:8]
        shown.append(f"…(+{len(symbols) - 8})")
        symbols = shown
    return lines, doc, symbols


def _extract_router_prefix(tree: ast.AST) -> str:
    for node in tree.body:
        if isinstance(node, ast.Assign):
            for target in node.targets:
                if isinstance(target, ast.Name) and target.id == "router":
                    if isinstance(node.value, ast.Call):
                        for kw in node.value.keywords:
                            if kw.arg == "prefix" and isinstance(kw.value, ast.Constant) and isinstance(kw.value.value, str):
                                return kw.value.value
    return ""


def _extract_routes() -> list[tuple[str, str, str, str]]:
    routes_dir = ROOT / "pmp" / "api" / "routes"
    results: list[tuple[str, str, str, str]] = []
    if not routes_dir.is_dir():
        return results
    for path in sorted(routes_dir.glob("*.py"), key=_rel):
        if path.name == "__init__.py":
            continue
        src = _read_text(path)
        tree = ast.parse(src, filename=str(path))
        prefix = _extract_router_prefix(tree)
        rel = _rel(path)
        for node in tree.body:
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                for dec in node.decorator_list:
                    if (
                        isinstance(dec, ast.Call)
                        and isinstance(dec.func, ast.Attribute)
                        and dec.func.attr in HTTP_METHODS
                        and isinstance(dec.func.value, ast.Name)
                        and dec.func.value.id == "router"
                    ):
                        sub = ""
                        if dec.args and isinstance(dec.args[0], ast.Constant) and isinstance(dec.args[0].value, str):
                            sub = dec.args[0].value
                        full_path = f"{prefix}{sub}" or "/"
                        results.append((dec.func.attr.upper(), full_path, node.name, rel))
    results.sort(key=lambda item: (item[3], item[1], item[0], item[2]))
    return results


def _collect_backend_files() -> dict[str, list[Path]]:
    groups: dict[str, list[Path]] = {key: [] for key, _ in LAYER_ORDER}
    run_py = ROOT / "run.py"
    if run_py.is_file():
        groups["root"].append(run_py)
    pmp_dir = ROOT / "pmp"
    for path in sorted(pmp_dir.rglob("*.py"), key=_rel):
        if "__pycache__" in path.parts or path.name == "__init__.py":
            continue
        rel_parts = path.relative_to(pmp_dir).parts
        layer = rel_parts[0] if len(rel_parts) > 1 and rel_parts[0] in groups else "root"
        groups[layer].append(path)
    return groups


def _collect_js_files() -> list[tuple[str, int, list[str]]]:
    js_dir = ROOT / "static" / "js"
    rows: list[tuple[str, int, list[str]]] = []
    if not js_dir.is_dir():
        return rows
    for path in sorted(js_dir.rglob("*.js"), key=_rel):
        src = _read_text(path)
        exports = [f"`{m}`" for m in JS_EXPORT_RE.findall(src)]
        if len(exports) > 8:
            exports = exports[:8] + [f"…(+{len(exports) - 8})"]
        rows.append((_rel(path), _line_count(src), exports))
    return rows


def _collect_css_files() -> list[tuple[str, int]]:
    rows: list[tuple[str, int]] = []
    root_css = ROOT / "static" / "styles.css"
    if root_css.is_file():
        rows.append((_rel(root_css), _line_count(_read_text(root_css))))
    css_dir = ROOT / "static" / "css"
    if css_dir.is_dir():
        for path in sorted(css_dir.rglob("*.css"), key=_rel):
            rows.append((_rel(path), _line_count(_read_text(path))))
    return rows


def _collect_process_map_src() -> list[tuple[str, int]]:
    src_dir = ROOT / "frontend-process-map" / "src"
    rows: list[tuple[str, int]] = []
    if not src_dir.is_dir():
        return rows
    for path in sorted(src_dir.rglob("*"), key=_rel):
        if path.is_file() and path.suffix in (".ts", ".tsx", ".css", ".js", ".jsx"):
            rows.append((_rel(path), _line_count(_read_text(path))))
    return rows


def _collect_tests() -> list[tuple[str, int, int, str]]:
    tests_dir = ROOT / "tests"
    rows: list[tuple[str, int, int, str]] = []
    if not tests_dir.is_dir():
        return rows
    for path in sorted(tests_dir.glob("test_*.py"), key=_rel):
        src = _read_text(path)
        lines = _line_count(src)
        tree = ast.parse(src, filename=str(path))
        doc = _first_docstring_line(tree)
        test_count = sum(
            1
            for node in ast.walk(tree)
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name.startswith("test_")
        )
        rows.append((_rel(path), lines, test_count, doc))
    return rows


def _collect_scripts() -> list[tuple[str, int, str]]:
    scripts_dir = ROOT / "scripts"
    rows: list[tuple[str, int, str]] = []
    if not scripts_dir.is_dir():
        return rows
    for path in sorted(scripts_dir.iterdir(), key=_rel):
        if not path.is_file() or path.name.startswith("."):
            continue
        src = _read_text(path)
        lines = _line_count(src)
        if path.suffix == ".py":
            doc = _first_docstring_line(ast.parse(src, filename=str(path)))
        else:
            doc = "-"
            for line in src.splitlines():
                stripped = line.strip()
                if stripped and not stripped.startswith("#!"):
                    doc = stripped.lstrip("# ").strip()
                    break
        rows.append((_rel(path), lines, doc.replace("|", "\\|")))
    return rows


def _extract_sqlite_tables() -> list[str]:
    db_file = ROOT / "pmp" / "infra" / "database.py"
    if not db_file.is_file():
        return []
    seen: list[str] = []
    for name in CREATE_TABLE_RE.findall(_read_text(db_file)):
        if name not in seen:
            seen.append(name)
    return seen


def _extract_ai_tools(rel_path: str) -> list[str]:
    path = ROOT / rel_path
    if not path.is_file():
        return []
    seen: list[str] = []
    for name in TOOL_NAME_RE.findall(_read_text(path)):
        if name not in seen:
            seen.append(name)
    return seen


def generate_markdown() -> str:
    backend_groups = _collect_backend_files()
    routes = _extract_routes()
    js_files = _collect_js_files()
    css_files = _collect_css_files()
    pmap_files = _collect_process_map_src()
    tests = _collect_tests()
    scripts = _collect_scripts()
    tables = _extract_sqlite_tables()
    inv_tools = _extract_ai_tools("pmp/ai/investigation_tools.py")
    std_tools = _extract_ai_tools("pmp/ai/tools.py")

    py_total_files = sum(len(v) for v in backend_groups.values())
    py_total_lines = sum(_line_count(_read_text(p)) for v in backend_groups.values() for p in v)
    js_total_lines = sum(item[1] for item in js_files)
    css_total_lines = sum(item[1] for item in css_files)
    test_total_cases = sum(item[2] for item in tests)

    out: list[str] = [
        "# PMPSystem 代码索引（自动生成）",
        "",
        "> 本文件由 `python3 scripts/gen_code_map.py` 自动生成，请勿手工编辑。",
        "> 校验命令：`python3 scripts/gen_code_map.py --check`（已接入 `scripts/verify.sh`）。",
        "> 默认排除：`static/vendor/`、`data/`、`node_modules/`、`__pycache__/`。",
        "",
        "## 规模概览",
        "",
        "| 维度 | 统计 |",
        "| --- | --- |",
        f"| 后端业务模块 (`pmp/` + `run.py`) | {py_total_files} 个文件 / {py_total_lines} 行 |",
        f"| FastAPI HTTP 端点 | {len(routes)} 个 |",
        f"| SQLite 核心数据表 | {len(tables)} 张 |",
        f"| 前端原生 JS (`static/js/`) | {len(js_files)} 个文件 / {js_total_lines} 行 |",
        f"| 前端样式 (`static/styles.css` + `static/css/`) | {len(css_files)} 个文件 / {css_total_lines} 行 |",
        f"| 流程图插件源码 (`frontend-process-map/src/`) | {len(pmap_files)} 个文件 |",
        f"| 自动化测试 (`tests/test_*.py`) | {len(tests)} 个文件 / {test_total_cases} 个用例 |",
        "",
        "## 1. 后端模块与关键符号",
        "",
    ]

    for key, title in LAYER_ORDER:
        files = backend_groups[key]
        if not files:
            continue
        out.append(f"### {title}")
        out.append("")
        out.append("| 文件 | 行数 | 职责摘要 | 关键符号 |")
        out.append("| --- | ---: | --- | --- |")
        for path in files:
            lines, doc, symbols = _extract_python_symbols(path)
            sym_str = ", ".join(symbols) if symbols else "-"
            out.append(f"| `{_rel(path)}` | {lines} | {doc} | {sym_str} |")
        out.append("")

    out.extend([
        "## 2. FastAPI 路由索引",
        "",
        "| 路由文件 | 方法 | 路径 | 处理函数 |",
        "| --- | --- | --- | --- |",
    ])
    for method, full_path, handler, rel in routes:
        out.append(f"| `{rel}` | `{method}` | `{full_path}` | `{handler}` |")
    out.append("")

    out.extend([
        "## 3. SQLite 数据表与 AI 工具索引",
        "",
        f"- **SQLite 数据表（{len(tables)} 张，定义于 `pmp/infra/database.py`）**："
        + ", ".join(f"`{t}`" for t in tables),
        f"- **深度调查工具集（{len(inv_tools)} 个，定义于 `pmp/ai/investigation_tools.py`）**："
        + ", ".join(f"`{t}`" for t in inv_tools),
        f"- **标准问数工具集（{len(std_tools)} 个，定义于 `pmp/ai/tools.py`）**："
        + ", ".join(f"`{t}`" for t in std_tools),
        "",
        "## 4. 前端模块索引",
        "",
        "### 原生 ES Modules (`static/js/`)",
        "",
        "| 文件 | 行数 | 导出符号 |",
        "| --- | ---: | --- |",
    ])
    for rel, lines, exports in js_files:
        exp_str = ", ".join(exports) if exports else "-"
        out.append(f"| `{rel}` | {lines} | {exp_str} |")
    out.append("")

    out.extend([
        "### 样式表 (`static/styles.css` + `static/css/`)",
        "",
        "| 文件 | 行数 |",
        "| --- | ---: |",
    ])
    for rel, lines in css_files:
        out.append(f"| `{rel}` | {lines} |")
    out.append("")

    if pmap_files:
        out.extend([
            "### 流程图插件源码 (`frontend-process-map/src/`)",
            "",
            "| 文件 | 行数 |",
            "| --- | ---: |",
        ])
        for rel, lines in pmap_files:
            out.append(f"| `{rel}` | {lines} |")
        out.append("")

    out.extend([
        "## 5. 脚本与测试索引",
        "",
        "### 工具脚本 (`scripts/`)",
        "",
        "| 文件 | 行数 | 说明 |",
        "| --- | ---: | --- |",
    ])
    for rel, lines, doc in scripts:
        out.append(f"| `{rel}` | {lines} | {doc} |")
    out.append("")

    out.extend([
        "### 回归测试 (`tests/test_*.py`)",
        "",
        "| 文件 | 行数 | 用例数 | 说明 |",
        "| --- | ---: | ---: | --- |",
    ])
    for rel, lines, count, doc in tests:
        out.append(f"| `{rel}` | {lines} | {count} | {doc} |")
    out.append("")

    return "\n".join(out)


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate or verify docs/code-map.generated.md")
    parser.add_argument(
        "--check",
        action="store_true",
        help="Verify docs/code-map.generated.md matches current codebase without writing",
    )
    args = parser.parse_args()

    content = generate_markdown()

    if args.check:
        if not OUTPUT_FILE.is_file():
            print(f"ERROR: {_rel(OUTPUT_FILE)} is missing. Run: python3 scripts/gen_code_map.py", file=sys.stderr)
            return 1
        existing = _read_text(OUTPUT_FILE)
        if existing != content:
            print(
                f"ERROR: {_rel(OUTPUT_FILE)} is out of date. Run: python3 scripts/gen_code_map.py",
                file=sys.stderr,
            )
            return 1
        print(f"OK: {_rel(OUTPUT_FILE)} is up to date.")
        return 0

    OUTPUT_FILE.parent.mkdir(parents=True, exist_ok=True)
    if OUTPUT_FILE.is_file() and _read_text(OUTPUT_FILE) == content:
        print(f"UNCHANGED: {_rel(OUTPUT_FILE)}")
        return 0
    OUTPUT_FILE.write_text(content, encoding="utf-8")
    print(f"GENERATED: {_rel(OUTPUT_FILE)} ({_line_count(content)} lines)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
