"""台账日期过滤、自然月计算与规模/成本汇总基础规则。"""

from __future__ import annotations

from calendar import monthrange
from collections import defaultdict, deque
from datetime import date, datetime
from decimal import Decimal, ROUND_HALF_UP
import re
from typing import Any, Dict, List, Optional, Tuple, Union


def to_cents(amount: Any) -> int:
    """将金额精确换算为分（整数），消除二进制浮点累计误差。"""
    if amount is None or amount == "":
        return 0
    try:
        dec = Decimal(str(amount).strip().replace(",", ""))
    except Exception:
        return 0
    return int((dec * Decimal("100")).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def from_cents(cents: int) -> float:
    """将分（整数）精确换算为元（两位小数）。"""
    return float((Decimal(int(cents)) / Decimal("100")).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def sum_money(values: Any) -> float:
    """按分精确汇总金额列表并返回元（两位小数）。"""
    return from_cents(sum(to_cents(v) for v in values))

from pmp.domain.config import (
    ALERT_SEVERITY,
    ALLOWED_STATUS_TRANSITIONS,
    CHANGE_IMPORTANT_PCT,
    CHANGE_MAJOR_PCT,
    DATA_SOURCE_TRUST_LEVELS,
    TERMINAL_MILESTONE_MONTH_TIERS,
    normalize_cost_category,
    COST_OVERRUN_ORANGE_PCT,
    COST_OVERRUN_RED_PCT,
    COST_LEDGER_EVIDENCE,
    DATED_CUMULATIVE_RECEIPT,
    DATA_STALE_DAYS,
    HOURS_PER_PERSON_DAY,
    MARGIN_CRITICAL_FLOOR_PCT,
    MILESTONE_DELAY_ORANGE_DAYS,
    MILESTONE_DELAY_RED_DAYS,
    MILESTONE_DELAY_YELLOW_DAYS,
    RECEIVABLE_OVERDUE_MONTH_TIERS,
    RULE_ENGINE_VERSION,
    SCALE_THRESHOLDS,
    SCHEDULE_DELAY_ORANGE_PCT,
    SCHEDULE_DELAY_RED_PCT,
    SCHEDULE_DELAY_YELLOW_PCT,
    STANDARD_COST_ITEMS,
    SUBCONTRACT_LOAN_MAX_DAYS,
    UNDATED_RECEIPT,
    UNMAPPED_COST_CATEGORY,
)
from pmp.domain.models import BaselinePlan, CostAndCashLedger, EvidenceItem, FieldDefinition, LaborAllocation, ProcessSettlement, Project, SettlementAndCloseout


class RuleViolationError(ValueError):
    """制度硬规则校验不通过时抛出的确定性异常。"""

    def __init__(self, rule_code: str, message: str) -> None:
        self.rule_code = rule_code
        self.message = message
        super().__init__(message)

def _parse_date(date_str: Optional[str]) -> Optional[date]:
    if not date_str:
        return None
    s = str(date_str).strip()[:10]
    for fmt in ("%Y-%m-%d", "%Y/%m/%d", "%Y.%m.%d"):
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            continue
    return None

def calendar_months_between(start_dt: date, end_dt: date) -> Tuple[int, int]:
    """精确计算两个日期之间跨越的完整自然月数与剩余天数（不使用固定 30 天折算）。"""
    if end_dt <= start_dt:
        return 0, 0
    months = (end_dt.year - start_dt.year) * 12 + (end_dt.month - start_dt.month)
    # 构造 start_dt + months 个自然月后的锚点日期（月末自动截断，如 1月31日 + 1月 = 2月28/29日）
    anchor_year = start_dt.year + (start_dt.month - 1 + months) // 12
    anchor_month = (start_dt.month - 1 + months) % 12 + 1
    anchor_day = min(start_dt.day, monthrange(anchor_year, anchor_month)[1])
    anchor = date(anchor_year, anchor_month, anchor_day)
    if anchor > end_dt:
        months -= 1
        anchor_year = start_dt.year + (start_dt.month - 1 + months) // 12
        anchor_month = (start_dt.month - 1 + months) % 12 + 1
        anchor_day = min(start_dt.day, monthrange(anchor_year, anchor_month)[1])
        anchor = date(anchor_year, anchor_month, anchor_day)
    rem_days = (end_dt - anchor).days
    return max(0, months), max(0, rem_days)

def filter_ledgers_as_of(
    ledgers: List[CostAndCashLedger],
    as_of: Optional[date] = None,
) -> Tuple[List[CostAndCashLedger], int]:
    """严格按数据截止日过滤台账，严禁未来发生/到账记录污染历史时点结果。"""
    if as_of is None:
        return list(ledgers), 0
    filtered: List[CostAndCashLedger] = []
    excluded_future = 0
    for item in ledgers:
        dt = _parse_date(item.occurred_date)
        cutoff = _parse_date(item.batch_as_of) if item.amount_scope == "cumulative" else None
        if (dt is not None and dt > as_of) or (cutoff is not None and cutoff > as_of):
            excluded_future += 1
            continue
        filtered.append(item)
    return filtered, excluded_future

def effective_ledgers_for_type(
    scoped_ledgers: List[CostAndCashLedger], entry_type: str,
) -> tuple[List[CostAndCashLedger], str, int]:
    """选取当前累计快照及截止日之后的增量流水。"""
    def cumulative_key(row: CostAndCashLedger) -> tuple[str, int]:
        return row.batch_as_of or row.occurred_date, row.import_batch_id or 0

    rows = [row for row in scoped_ledgers if row.entry_type == entry_type]
    cumulative = [row for row in rows if row.amount_scope == "cumulative"]
    if not cumulative:
        return rows, "", 0
    latest = max(map(cumulative_key, cumulative))
    flows = [row for row in rows if row.amount_scope != "cumulative"]
    after = [row for row in flows if row.occurred_date > latest[0]]
    return [row for row in cumulative if cumulative_key(row) == latest] + after, latest[0], len(flows) - len(after)

def monthly_ledger_series(ledgers: list[dict], snapshots: list[dict], as_of: date) -> tuple[dict, bool]:
    """用跨月快照增量折算累计口径，同区间逐笔流水仅计一次。"""
    metrics = {
        "收入确认": "recognized_revenue", "实际成本": "actual_cost",
        "回款到账": "received_amount", "现金支出": "cash_outflow", "分包借款": "cash_outflow",
    }
    buckets = defaultdict(lambda: dict.fromkeys(metrics.values(), 0.0))
    ref = as_of.isoformat()
    monthly = {}
    for snap in sorted(snapshots, key=lambda row: (row["snapshot_date"], row.get("id") or 0)):
        if snap["snapshot_date"] <= ref:
            monthly[snap["snapshot_date"][:7]] = snap
    ordered = list(monthly.values())
    scoped = [
        row for row in ledgers if not row.get("is_voided") and (day := _parse_date(row.get("occurred_date"))) and day <= as_of
    ]
    cumulative_types = {
        row["entry_type"] for row in scoped
        if row.get("amount_scope") == "cumulative" and (row.get("batch_as_of") or row["occurred_date"]) <= ref
    }
    covered = defaultdict(list)
    for kind in cumulative_types & metrics.keys():
        metric = metrics[kind]
        for previous, current in zip(ordered, ordered[1:]):
            prev_metrics, curr_metrics = previous["metrics"], current["metrics"]
            if (current.get("rule_version") == previous.get("rule_version")
                and curr_metrics.get("ledger_coverage", {}).get(kind)
                and metric in prev_metrics and metric in curr_metrics):
                prev_day, curr_day = previous["snapshot_date"], current["snapshot_date"]
                covered[kind].append((prev_day, curr_day))
                buckets[curr_day[:7]][metric] += max(0.0, curr_metrics[metric] - prev_metrics[metric])

    for row in scoped:
        kind, day = row.get("entry_type"), row["occurred_date"]
        if kind not in metrics or row.get("amount_scope") == "cumulative":
            continue
        coverage_kind = "现金支出" if kind == "分包借款" else kind
        if not any(start < day <= end for start, end in covered.get(coverage_kind, [])):
            buckets[day[:7]][metrics[kind]] += float(row["amount"])

    return dict(sorted(buckets.items())), bool((cumulative_types & metrics.keys()) - covered.keys())

def resize_cost_items(items: Dict[str, float], target: float) -> Dict[str, float]:
    if not items or sum(items.values()) <= 0:
        return {}
    ratio = target / sum(items.values())
    adjusted = {key: round(value * ratio, 2) for key, value in items.items()}
    largest = max(items, key=items.get)
    adjusted[largest] = round(adjusted[largest] + target - sum(adjusted.values()), 2)
    return adjusted

def determine_scale_level(contract_amount: float) -> str:
    """第三条(三)：按合同金额自动判定规模分级（1000万/300万/30万）。"""
    amt = float(contract_amount or 0.0)
    for threshold, level in SCALE_THRESHOLDS:
        if amt >= threshold:
            return level
    return "零星"

def summarize_cost_items(cost_items: Dict[str, float]) -> Dict[str, float]:
    """将 11 项标准成本科目汇总到 5 大汇总列并计算总目标成本。"""
    sums = {
        "labor_budget": 0.0,
        "subcontract_budget": 0.0,
        "procurement_budget": 0.0,
        "travel_special_budget": 0.0,
        "indirect_tax_budget": 0.0,
    }
    for spec in STANDARD_COST_ITEMS:
        amt = float(cost_items.get(spec["name"], 0.0) or 0.0)
        sums[spec["summary_field"]] = round(sums[spec["summary_field"]] + amt, 2)
    sums["total_target_cost"] = round(sum(sums.values()), 2)
    return sums
