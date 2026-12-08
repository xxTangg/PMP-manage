"""归因引擎共享金额格式化、月份差与标准异常构造器。"""

from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta
from typing import Any, Dict, List, Optional, Tuple

from pmp.domain.config import (
    ALERT_SEVERITY,
    CHURN_ALERT_PCT,
    STAGNANT_SNAPSHOT_THRESHOLD,
)
from pmp.domain.models import (
    BaselinePlan,
    ChangeAndRiskRecord,
    Contract,
    CostAndCashLedger,
    EvidenceItem,
    InvoiceTracking,
    LaborAllocation,
    Project,
    SettlementAndCloseout,
    TimesheetEntry,
)
from pmp.domain.rules import _parse_date, effective_ledgers_for_type, filter_ledgers_as_of


def _fmt_wan(val: Optional[float]) -> str:
    if val is None:
        return "缺失"
    num = float(val)
    sign = "-" if num < 0 else ""
    return f"{sign}¥{abs(num) / 10000:,.2f}万"

def _ym_diff(ym_a: str, ym_b: str) -> int:
    """计算两个 YYYY-MM 月份之间的绝对月份差。"""
    try:
        ya, ma = int(ym_a[:4]), int(ym_a[5:7])
        yb, mb = int(ym_b[:4]), int(ym_b[5:7])
        return abs((yb - ya) * 12 + (mb - ma))
    except (ValueError, IndexError):
        return 0

def _make_finding(
    finding_key: str,
    risk_type: str,
    alert_level: str,
    title: str,
    fact: str,
    impact: str,
    calculation_basis: str,
    policy_clause: str,
    verify_actions: List[str],
    *,
    impact_amount: float = 0.0,
    impact_metric_value: float = 0.0,
    source_refs: Optional[List[str]] = None,
    risk_nature: str = "已发生事实",
    supervision_level: str = "项目管理部核查",
) -> Dict[str, Any]:
    return {
        "finding_key": finding_key,
        "risk_type": risk_type,
        "risk_nature": risk_nature,
        "alert_level": alert_level,
        "supervision_level": supervision_level,
        "title": title,
        "fact": fact,
        "impact": impact,
        "impact_amount": round(float(impact_amount), 2),
        "impact_metric_value": round(float(impact_metric_value), 2),
        "calculation_basis": calculation_basis,
        "policy_clause": policy_clause,
        "verify_actions": verify_actions,
        "source_refs": source_refs or [],
    }
