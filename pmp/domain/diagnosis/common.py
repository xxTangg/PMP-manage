"""经营体检共享格式化与台账溯源辅助函数。"""

from __future__ import annotations

from datetime import date
from typing import Any, Dict, List, Optional

from pmp.domain.config import ALERT_SEVERITY, DATA_STALE_DAYS, RULE_ENGINE_VERSION
from pmp.domain.models import BaselinePlan, CostAndCashLedger, Project
from pmp.domain.rules import _parse_date


def _fmt_wan(val: Optional[float]) -> str:
    if val is None:
        return "缺失"
    num = float(val)
    sign = "-" if num < 0 else ""
    return f"{sign}¥{abs(num) / 10000:,.2f}万"

def _collect_ledger_sources(ledgers: List[CostAndCashLedger], entry_types: tuple[str, ...]) -> List[str]:
    refs: List[str] = []
    for item in ledgers:
        if item.entry_type in entry_types and item.source_ref:
            if item.source_ref not in refs:
                refs.append(item.source_ref)
    return refs[:6]

def _extract_owners(project: Optional[Any]) -> Dict[str, str]:
    if project is None:
        return {"pm": "项目经理", "sales": "销售负责人", "tech": "技术负责人"}
    get = project.get if isinstance(project, dict) else lambda k, d="": getattr(project, k, d)
    pm = str(get("project_manager") or "").strip() or "项目经理"
    sales = str(get("sales_owner") or "").strip() or "销售负责人"
    tech = str(get("tech_owner") or "").strip() or pm
    return {"pm": pm, "sales": sales, "tech": tech}
