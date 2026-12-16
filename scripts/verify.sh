#!/usr/bin/env bash
# Full verification script: code map freshness, JS syntax, Python compile, and pytest.
set -euo pipefail

export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "==> [1/4] Code map freshness check"
python3 scripts/gen_code_map.py --check

echo "==> [2/4] Frontend ES Module syntax check"
if ! command -v node >/dev/null 2>&1; then
  echo "ERROR: node not found in PATH" >&2
  exit 1
fi
JS_COUNT=0
while IFS= read -r js_file; do
  node --input-type=module --check < "$js_file"
  JS_COUNT=$((JS_COUNT + 1))
done < <(find static/js -type f -name '*.js' | sort)
echo "OK: $JS_COUNT JS files passed ES module syntax check."

echo "==> [3/4] Backend Python compile check"
PY_FILES=()
while IFS= read -r py_file; do
  PY_FILES+=("$py_file")
done < <(find pmp tests scripts -type f -name '*.py' | sort)
python3 -m py_compile "${PY_FILES[@]}"
echo "OK: ${#PY_FILES[@]} Python files compiled cleanly."

echo "==> [4/4] Backend pytest check"
PYTEST_BIN=""
for candidate in .venv/bin/python venv/bin/python /opt/homebrew/bin/python3 python3; do
  if [ -x "$candidate" ] || command -v "$candidate" >/dev/null 2>&1; then
    if "$candidate" -m pytest --version >/dev/null 2>&1; then
      PYTEST_BIN="$candidate"
      break
    fi
  fi
done

if [ -n "$PYTEST_BIN" ]; then
  "$PYTEST_BIN" -m pytest -q
else
  echo "SKIP: pytest not available in current shell environment (run pytest in your project venv)."
fi
