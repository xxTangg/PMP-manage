"""合同回款节点匹配与自然月逾期应收评估。"""

from __future__ import annotations

from calendar import monthrange
from collections import defaultdict, deque
from datetime import date, datetime
import re
from typing import Any, Dict, List, Optional, Tuple, Union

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
from pmp.domain.payment_nodes import find_payment_node, milestone_key, payment_node_key

from pmp.domain.rules.ledger import _parse_date, calendar_months_between, effective_ledgers_for_type, filter_ledgers_as_of


def match_payment_milestone(name: str, milestones: list[dict]) -> tuple[Optional[dict], str]:
    if not name:
        return None, "未填写前置里程碑名称"
    matches = [row for row in milestones if str(row.get("name") or "").strip() == name]
    if len(matches) == 1:
        return matches[0], ""
    return None, "存在多个同名里程碑，请核对" if matches else "未找到同名里程碑，请核对"

def evaluate_receivable_overdue(
    baseline: Optional[BaselinePlan],
    received_or_ledgers: Union[float, List[CostAndCashLedger]],
    as_of: Optional[date] = None,
    milestones: Optional[List[Dict[str, Any]]] = None,
    evidences: Optional[List[EvidenceItem]] = None,
    contract_numbers: Optional[Dict[int, str]] = None,
) -> Dict[str, Any]:
    """第四十九条 & 第四十四条：
    - 严禁未来到账记录冲抵历史截止日 as_of 的逾期；
    - 按付款节点 ID 或合同内唯一名称匹配，合同归属不明的多合同回款保持未分配；
    - 采用自然月精确计算逾期月数（1/3/6/9 个自然月四档督办），不用固定 30 天折算；
    - 无回款计划时明确标注 data_missing，不误判正常。
    """
    ref_date = as_of or date.today()
    payment_plan = list(baseline.payment_plan) if (baseline and baseline.payment_plan) else []

    if not payment_plan:
        return {
            "assessment_status": "data_missing",
            "as_of_date": ref_date.isoformat(),
            "allocation_mode": "none",
            "total_overdue_amount": 0.0,
            "max_overdue_days": 0,
            "max_overdue_calendar_months": 0,
            "max_overdue_months": 0.0,
            "supervision_level": "数据不足",
            "alert_level": "未评估",
            "unallocated_receipts": 0.0,
            "items": [],
            "policy_clause": "第49条、第44条",
        }

    # 准备节点结构（保留原索引，按计划日期升序作为未指定节点回款的兜底冲抵顺序）
    nodes: List[Dict[str, Any]] = []
    contract_numbers = contract_numbers or {}
    plan_contracts = {v for v in contract_numbers.values() if v}
    only_contract = next(iter(plan_contracts)) if len(plan_contracts) == 1 else ""
    payment_contracts = plan_contracts | {node["contract_no"] for node in payment_plan if node.get("contract_no")}
    for idx, node in enumerate(payment_plan):
        nodes.append(
            {
                "orig_idx": idx,
                "id": payment_node_key(node),
                "name": str(node.get("name", f"第{idx + 1}期回款")).strip(),
                "contract_no": str(node.get("contract_no") or only_contract),
                "planned_date": str(node.get("planned_date", "")).strip(),
                "planned_dt": _parse_date(str(node.get("planned_date", ""))),
                "planned_amount": round(float(node.get("amount") or 0.0), 2),
                "has_planned_amount": node.get("amount") is not None,
                "invoiced_amount": None,
                "explicit_received": 0.0,
                "fallback_received": 0.0,
                "precondition_milestone": str(node.get("precondition_milestone", "")).strip(),
                "payment_condition": str(node.get("payment_condition", "")).strip(),
            }
        )

    explicit_used = False
    fallback_used = False
    pools: Dict[str, float] = defaultdict(float)
    unallocated_receipts = 0.0

    if isinstance(received_or_ledgers, list):
        scoped, _ = filter_ledgers_as_of(received_or_ledgers, ref_date)
        receipts, _, _ = effective_ledgers_for_type(scoped, "回款到账")
        invoices, _, _ = effective_ledgers_for_type(scoped, "开票记录")
        for invoice in invoices:
            node = find_payment_node(nodes, invoice.payment_milestone.strip(),
                                     contract_numbers.get(invoice.contract_id, ""))
            if node:
                node["invoiced_amount"] = round((node["invoiced_amount"] or 0) + invoice.amount, 2)
        for r in receipts:
            amt = round(float(r.amount or 0.0), 2)
            if amt <= 0:
                continue
            target_key = (r.payment_milestone or "").strip()
            contract_no = contract_numbers.get(r.contract_id, "")
            matched_node = find_payment_node(nodes, target_key, contract_no)
            if matched_node is not None:
                explicit_used = True
                remaining_cap = max(0.0, round(matched_node["planned_amount"] - matched_node["explicit_received"], 2))
                applied = min(amt, remaining_cap)
                matched_node["explicit_received"] = round(matched_node["explicit_received"] + applied, 2)
                overflow = round(amt - applied, 2)
                if overflow > 0.01:
                    unallocated_receipts = round(unallocated_receipts + overflow, 2)
            elif target_key or (r.contract_id is not None and not contract_no):
                unallocated_receipts = round(unallocated_receipts + amt, 2)
            else:
                pools[contract_no] = round(pools[contract_no] + amt, 2)
    else:
        pools[""] = max(0.0, round(float(received_or_ledgers or 0.0), 2))

    for contract_no, amount in pools.items():
        if amount <= 0.01:
            continue
        if not contract_no and len({node["contract_no"] for node in nodes} | plan_contracts) > 1:
            unallocated_receipts = round(unallocated_receipts + amount, 2)
            continue
        fallback_used = True
        date_sorted = sorted(
            (n for n in nodes if not contract_no or n["contract_no"] == contract_no),
            key=lambda x: (x["planned_dt"] is None, x["planned_dt"] or date.max, x["orig_idx"]),
        )
        rem = amount
        for nd in date_sorted:
            if rem <= 0.01:
                break
            already = nd["explicit_received"] + nd["fallback_received"]
            need = max(0.0, round(nd["planned_amount"] - already, 2))
            if need <= 0.01:
                continue
            applied = min(rem, need)
            nd["fallback_received"] = round(nd["fallback_received"] + applied, 2)
            rem = round(rem - applied, 2)
        unallocated_receipts = round(unallocated_receipts + rem, 2)

    if explicit_used and fallback_used:
        allocation_mode = "mixed"
    elif explicit_used:
        allocation_mode = "explicit"
    elif fallback_used:
        allocation_mode = "date_order_fallback"
    else:
        allocation_mode = "none"

    overdue_items: List[Dict[str, Any]] = []
    max_overdue_days = 0
    max_cal_months = 0
    total_overdue_amount = 0.0
    highest_supervision = "正常"
    highest_alert = "蓝"

    for nd in nodes:
        covered = round(nd["explicit_received"] + nd["fallback_received"], 2)
        unpaid = round(max(0.0, nd["planned_amount"] - covered), 2)
        due_dt = nd["planned_dt"]

        overdue_days = 0
        cal_months = 0
        rem_days = 0
        supervision = "正常"
        alert = "蓝"

        if unpaid > 0.01 and due_dt is not None and ref_date > due_dt:
            overdue_days = (ref_date - due_dt).days
            cal_months, rem_days = calendar_months_between(due_dt, ref_date)
            for min_months, tier_label, tier_alert in RECEIVABLE_OVERDUE_MONTH_TIERS:
                if cal_months >= min_months:
                    supervision = tier_label
                    alert = tier_alert
                    break
            if cal_months >= 1:
                total_overdue_amount = round(total_overdue_amount + unpaid, 2)
                if cal_months > max_cal_months or (cal_months == max_cal_months and overdue_days > max_overdue_days):
                    max_cal_months = cal_months
                    max_overdue_days = overdue_days
                    highest_supervision = supervision
                if ALERT_SEVERITY[alert] > ALERT_SEVERITY[highest_alert]:
                    highest_alert = alert
            else:
                # 逾期不足 1 个自然月：不触发督办，但记录轻微逾期提醒
                supervision = f"逾期未满1个月({overdue_days}天)"
                if overdue_days > max_overdue_days and max_cal_months == 0:
                    max_overdue_days = overdue_days

        pre_ms_name = nd["precondition_milestone"]
        precondition_status = "无前置绑定"
        precondition_message = ""
        precondition_activity = ""
        overdue_root_cause = ""
        matched_ms = ev = None
        if pre_ms_name or nd["payment_condition"]:
            scoped_milestones = [
                row for row in milestones or []
                if nd["contract_no"] and row.get("contract_no") == nd["contract_no"]
            ]
            matched_ms, precondition_message = match_payment_milestone(pre_ms_name, scoped_milestones)
            if not matched_ms and not any(row["name"] == pre_ms_name for row in scoped_milestones):
                linked_contracts = {node["contract_no"] for node in nodes
                                    if node["precondition_milestone"] == pre_ms_name and node["contract_no"]}
                if len(linked_contracts) <= 1 and (nd["contract_no"] or not linked_contracts):
                    scoped_milestones = [row for row in milestones or [] if not row.get("contract_no")]
                    matched_ms, precondition_message = match_payment_milestone(pre_ms_name, scoped_milestones)
            if not matched_ms:
                precondition_status = "匹配待核对"
            else:
                if matched_ms.get("is_final_acceptance"):
                    precondition_activity = "PM.08.02"
                ev = next((e for e in reversed(evidences or [])
                           if e.verification_status in ("已确认完成", "确认未完成") and
                           (e.related_contract_no == nd["contract_no"]
                            or (not e.related_contract_no and len(payment_contracts) <= 1)) and
                           ((e.related_milestone or "").strip() == pre_ms_name or
                            (not e.related_milestone and e.check_key == "final_acceptance"
                             and matched_ms.get("is_final_acceptance")
                             and sum(bool(m.get("is_final_acceptance")) for m in scoped_milestones) == 1))), None)
                if ev:
                    precondition_status = ev.verification_status
                    precondition_activity = ev.stage_key
                elif matched_ms.get("status") == "已完成" and not matched_ms.get("is_final_acceptance"):
                    precondition_status = "已确认完成"
                elif matched_ms.get("actual_start") and not matched_ms.get("is_final_acceptance"):
                    precondition_status = "进行中"
                else:
                    precondition_status = "缺少证据待核实"

        if unpaid > 0.01 and overdue_days > 0:
            if precondition_status == "确认未完成":
                overdue_root_cause = "前置里程碑/验收未完成（未达合同收款条件）"
            elif precondition_status in ("缺少证据待核实", "匹配待核对"):
                overdue_root_cause = "缺少验收/前置完成证据（待核实是否已达收款条件）"
            elif nd["invoiced_amount"] is not None and nd["invoiced_amount"] < nd["planned_amount"]:
                overdue_root_cause = "已达条件但未足额开票"
            elif nd["invoiced_amount"] is not None and nd["invoiced_amount"] >= nd["planned_amount"]:
                overdue_root_cause = "已开票，待核查客户签收及付款状态"
            else:
                overdue_root_cause = "待核查验收与开票进度"

        overdue_items.append(
            {
                "id": nd["id"],
                "contract_no": nd["contract_no"],
                "name": nd["name"],
                "planned_date": nd["planned_date"],
                "planned_amount": nd["planned_amount"] if nd["has_planned_amount"] else None,
                "invoiced_amount": nd["invoiced_amount"],
                "received_covered": covered,
                "explicit_received": nd["explicit_received"],
                "fallback_received": nd["fallback_received"],
                "unpaid_amount": unpaid,
                "overdue_days": overdue_days,
                "overdue_calendar_months": cal_months,
                "overdue_remainder_days": rem_days,
                "overdue_months": round(cal_months + rem_days / 30.0, 1) if overdue_days > 0 else 0.0,
                "supervision_level": supervision,
                "alert_level": alert,
                "precondition_milestone": pre_ms_name,
                "milestone_id": milestone_key(matched_ms) if matched_ms else "",
                "precondition_evidence_id": ev.id if ev else None,
                "payment_condition": nd["payment_condition"],
                "precondition_status": precondition_status,
                "precondition_activity": precondition_activity,
                "precondition_message": precondition_message,
                "overdue_root_cause": overdue_root_cause,
            }
        )

    has_plan = any(nd["has_planned_amount"] and nd["planned_dt"] for nd in nodes)
    return {
        "assessment_status": "evaluated" if has_plan else "data_missing",
        "as_of_date": ref_date.isoformat(),
        "allocation_mode": allocation_mode,
        "planned_receivable_to_date": round(sum(
            nd["planned_amount"] for nd in nodes if nd["planned_dt"] and nd["planned_dt"] <= ref_date
        ), 2),
        "missing_planned_amount": any(not nd["has_planned_amount"] for nd in nodes),
        "total_overdue_amount": round(total_overdue_amount, 2),
        "max_overdue_days": max_overdue_days,
        "max_overdue_calendar_months": max_cal_months,
        "max_overdue_months": round(max_cal_months + (max_overdue_days % 30) / 30.0, 1) if max_cal_months > 0 else round(max_overdue_days / 30.0, 1),
        "supervision_level": highest_supervision,
        "alert_level": highest_alert if has_plan else "未评估",
        "unallocated_receipts": unallocated_receipts,
        "items": overdue_items,
        "policy_clause": "第49条、第44条",
    }
