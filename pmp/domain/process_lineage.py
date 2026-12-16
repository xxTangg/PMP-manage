"""基于 9 表数据血缘字典的流程节点锚定、前置缺失倒推与后续步骤推演引擎。"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, List, Optional


LINEAGE_PATH = Path(__file__).resolve().parent / "knowledge" / "process_data_lineage.json"


@lru_cache(maxsize=1)
def load_process_lineage() -> Dict[str, Any]:
    """加载并缓存 9 表 ↔ 流程节点数据血缘字典。"""
    return json.loads(LINEAGE_PATH.read_text(encoding="utf-8"))


def _active_rows(rows_by_table: Dict[str, List[Dict[str, Any]]], table: str) -> List[Dict[str, Any]]:
    return [row for row in (rows_by_table.get(table) or ()) if not row.get("is_voided")]


def _match_where(row: Dict[str, Any], where: Optional[Dict[str, Any]]) -> bool:
    if not where:
        return True
    for key, expected in where.items():
        val = row.get(key)
        if isinstance(expected, list):
            if val not in expected:
                return False
        elif val != expected:
            return False
    return True


def _value_matches_op(val: Any, op: str, expected: Any = None) -> bool:
    if op == "non_empty":
        if val is None:
            return False
        if isinstance(val, str):
            return bool(val.strip())
        if isinstance(val, (list, dict)):
            return len(val) > 0
        return bool(val)
    if op == "gt_zero":
        try:
            return float(val or 0) > 0.0
        except (TypeError, ValueError):
            return False
    if op == "gt_one":
        try:
            return float(val or 0) > 1.0
        except (TypeError, ValueError):
            return False
    if op == "eq":
        return val == expected
    if op == "neq":
        return val is not None and str(val).strip() != "" and val != expected
    if op == "in":
        return val in (expected or ())
    if op == "not_in":
        return val is not None and str(val).strip() != "" and val not in (expected or ())
    if op == "json_non_empty":
        if isinstance(val, (list, dict)):
            return len(val) > 0
        if isinstance(val, str) and val.strip():
            try:
                parsed = json.loads(val)
                return bool(parsed)
            except (TypeError, ValueError):
                return False
        return False
    if op == "row_exists":
        return True
    if op == "all_true":
        return bool(val)
    return False


def _eval_leaf(rule: Dict[str, Any], rows_by_table: Dict[str, List[Dict[str, Any]]]) -> Dict[str, Any]:
    table = rule["table"]
    rows = [r for r in _active_rows(rows_by_table, table) if _match_where(r, rule.get("where"))]
    op = rule.get("op", "non_empty")
    fields = rule.get("any_fields") or ([rule["field"]] if rule.get("field") else [])
    expected = rule.get("value")
    date_field = rule.get("date_field")

    if rule.get("when_table_non_empty"):
        cond_rows = _active_rows(rows_by_table, rule["when_table_non_empty"])
        if not cond_rows:
            return {
                "matched": True,
                "count": 0,
                "latest_date": "",
                "sheet_name": rule.get("sheet_name", ""),
                "table": table,
                "field": ", ".join(fields),
                "label": rule.get("label", ""),
                "skipped": True,
            }

    if op == "all_true":
        if not rows:
            matched_rows = []
            matched = False
        else:
            matched_rows = [r for r in rows if all(_value_matches_op(r.get(f), "all_true") for f in fields)]
            matched = len(matched_rows) == len(rows)
    elif op == "row_exists":
        matched_rows = rows
        matched = len(matched_rows) > 0
    else:
        matched_rows = [
            r for r in rows
            if any(_value_matches_op(r.get(f), op, expected) for f in fields)
        ]
        matched = len(matched_rows) > 0

    dates = [
        str(r.get(date_field) or "")[:10]
        for r in matched_rows
        if date_field and r.get(date_field)
    ]
    latest_date = max(dates, default="")

    return {
        "matched": matched,
        "count": len(matched_rows),
        "latest_date": latest_date,
        "sheet_name": rule.get("sheet_name", ""),
        "table": table,
        "field": ", ".join(fields),
        "label": rule.get("label", ""),
        "skipped": False,
    }


def _eval_rule(rule: Dict[str, Any], rows_by_table: Dict[str, List[Dict[str, Any]]]) -> Dict[str, Any]:
    """递归求值 any_of / all_of 或单条血缘规则，返回汇总结果与命中证据列表。"""
    if "any_of" in rule:
        sub_results = [_eval_rule(sub, rows_by_table) for sub in rule["any_of"]]
        hits = [item for res in sub_results if res["matched"] for item in res.get("evidences", [res])]
        matched = any(res["matched"] for res in sub_results)
        dates = [item["latest_date"] for item in hits if item.get("latest_date")]
        return {
            "matched": matched,
            "count": sum(item["count"] for item in hits),
            "latest_date": max(dates, default=""),
            "evidences": hits,
        }
    if "all_of" in rule:
        sub_results = [_eval_rule(sub, rows_by_table) for sub in rule["all_of"]]
        matched = all(res["matched"] for res in sub_results)
        hits = [item for res in sub_results if res["matched"] for item in res.get("evidences", [res])]
        dates = [item["latest_date"] for item in hits if item.get("latest_date")]
        return {
            "matched": matched,
            "count": max((item["count"] for item in hits), default=0) if matched else 0,
            "latest_date": max(dates, default="") if matched else "",
            "evidences": hits if matched else [],
        }
    res = _eval_leaf(rule, rows_by_table)
    return {
        **res,
        "evidences": [res] if res["matched"] and not res.get("skipped") else [],
    }


def should_guard_false_completion(activity_code: str, rows_by_table: Dict[str, List[Dict[str, Any]]]) -> bool:
    """判断指定节点是否受假完成保护拦截（True 表示尚未满足终态条件，不可判 completed）。"""
    lineage = load_process_lineage()
    guard = (lineage.get("false_completion_guards") or {}).get(activity_code)
    if not guard:
        return False
    res = _eval_rule(guard["rule"], rows_by_table)
    return not bool(res["matched"])


def _extract_upcoming_context(schedule: Dict[str, Any], receivable: Dict[str, Any]) -> Dict[str, Any]:
    milestones = [
        m for m in (schedule or {}).get("milestones", ())
        if m.get("status") != "已完成"
    ]
    milestones.sort(key=lambda m: m.get("planned_date") or "9999-12-31")
    next_milestone = milestones[0] if milestones else None

    unpaid_nodes = [
        n for n in (receivable or {}).get("items", ())
        if float(n.get("unpaid_amount") or 0) > 0
    ]
    unpaid_nodes.sort(key=lambda n: n.get("planned_date") or "9999-12-31")
    next_payment = unpaid_nodes[0] if unpaid_nodes else None

    return {
        "next_milestone": {
            "name": next_milestone.get("name", ""),
            "planned_date": next_milestone.get("planned_date", ""),
            "status": next_milestone.get("status", ""),
        } if next_milestone else None,
        "next_payment": {
            "name": next_payment.get("name", ""),
            "planned_date": next_payment.get("planned_date", ""),
            "unpaid_amount": float(next_payment.get("unpaid_amount") or 0),
        } if next_payment else None,
    }


def evaluate_process_progression(
    rows_by_table: Dict[str, List[Dict[str, Any]]],
    schedule: Dict[str, Any],
    receivable: Dict[str, Any],
    inversions: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """根据 9 表数据血缘字典执行正向锚定、向前倒推与向后推演。"""
    lineage = load_process_lineage()
    mainline_defs = lineage.get("mainline_stages") or []
    inv_list = list(inversions or ())

    evaluated: List[Dict[str, Any]] = []
    for st in mainline_defs:
        ev_res = _eval_rule(st["evidence_rules"], rows_by_table)
        activities = {st["primary_activity"], *(st.get("related_activities") or ())}
        stage_inversions = [inv for inv in inv_list if inv.get("stage_key") in activities]
        evaluated.append({
            "order": st["order"],
            "stage_id": st["stage_id"],
            "name": st["name"],
            "primary_activity": st["primary_activity"],
            "owner_role": st.get("owner_role", ""),
            "sheet_name": st.get("sheet_name", ""),
            "matched": bool(ev_res["matched"]),
            "evidence_count": int(ev_res.get("count") or 0),
            "latest_date": ev_res.get("latest_date") or "",
            "evidences": [
                {
                    "sheet_name": e.get("sheet_name", ""),
                    "table": e.get("table", ""),
                    "field": e.get("field", ""),
                    "label": e.get("label", ""),
                    "count": e.get("count", 0),
                    "latest_date": e.get("latest_date", ""),
                }
                for e in ev_res.get("evidences", ())
            ],
            "required_checks_defs": st.get("required_checks") or [],
            "next_deliverables": st.get("next_deliverables") or [],
            "inversions": stage_inversions,
        })

    matched_stages = [s for s in evaluated if s["matched"]]
    latest = matched_stages[-1] if matched_stages else evaluated[0]
    frontier_order = latest["order"]

    backward_gaps: List[Dict[str, Any]] = []
    mainline_nodes: List[Dict[str, Any]] = []

    for s in evaluated:
        missing_checks: List[Dict[str, Any]] = []
        if s["order"] <= frontier_order:
            for chk in s["required_checks_defs"]:
                chk_res = _eval_leaf(chk, rows_by_table)
                if not chk_res["matched"]:
                    missing_checks.append({
                        "id": chk["id"],
                        "label": chk["label"],
                        "sheet_name": chk.get("sheet_name") or s["sheet_name"],
                        "table": chk["table"],
                        "field": chk_res.get("field", ""),
                        "reason": chk.get("missing_reason") or f"缺少{chk['label']}",
                    })

        if s["order"] < frontier_order:
            has_inv = bool(s["inversions"])
            if not s["matched"] and not missing_checks:
                backward_gaps.append({
                    "stage_id": s["stage_id"],
                    "stage_name": s["name"],
                    "primary_activity": s["primary_activity"],
                    "gap_type": "missing_data",
                    "sheet_name": s["sheet_name"],
                    "table": "",
                    "field_label": s["name"],
                    "reason": f"项目已推进至「{latest['name']}」，但前置阶段「{s['name']}」缺少核心业务数据。",
                })
            for mc in missing_checks:
                backward_gaps.append({
                    "stage_id": s["stage_id"],
                    "stage_name": s["name"],
                    "primary_activity": s["primary_activity"],
                    "gap_type": "missing_data",
                    "sheet_name": mc["sheet_name"],
                    "table": mc["table"],
                    "field_label": mc["label"],
                    "reason": mc["reason"],
                })
            for inv in s["inversions"]:
                backward_gaps.append({
                    "stage_id": s["stage_id"],
                    "stage_name": s["name"],
                    "primary_activity": inv.get("stage_key") or s["primary_activity"],
                    "gap_type": "date_inversion",
                    "sheet_name": s["sheet_name"],
                    "table": "",
                    "field_label": inv.get("title") or "流程顺序倒挂",
                    "reason": inv.get("fact") or "前置日期晚于后续经营事实日期。",
                })

            if has_inv:
                phase_status = "before_inverted"
            elif not s["matched"] or missing_checks:
                phase_status = "before_missing"
            else:
                phase_status = "before_ok"
        elif s["order"] == frontier_order:
            phase_status = "frontier"
            # 当前最新节点自身的必备子项缺失也作为前置待补提醒记录
            for mc in missing_checks:
                backward_gaps.append({
                    "stage_id": s["stage_id"],
                    "stage_name": s["name"],
                    "primary_activity": s["primary_activity"],
                    "gap_type": "missing_data",
                    "sheet_name": mc["sheet_name"],
                    "table": mc["table"],
                    "field_label": mc["label"],
                    "reason": mc["reason"],
                })
        else:
            phase_status = "upcoming"

        mainline_nodes.append({
            "order": s["order"],
            "stage_id": s["stage_id"],
            "name": s["name"],
            "primary_activity": s["primary_activity"],
            "owner_role": s["owner_role"],
            "sheet_name": s["sheet_name"],
            "status": phase_status,
            "matched": s["matched"],
            "latest_date": s["latest_date"],
            "evidences": s["evidences"],
            "missing_checks": missing_checks,
            "inversions": [
                {"title": inv.get("title", ""), "fact": inv.get("fact", ""), "stage_key": inv.get("stage_key", "")}
                for inv in s["inversions"]
            ],
            "next_deliverables": s["next_deliverables"],
        })

    next_steps = [
        {
            "order": node["order"],
            "stage_id": node["stage_id"],
            "name": node["name"],
            "primary_activity": node["primary_activity"],
            "owner_role": node["owner_role"],
            "sheet_name": node["sheet_name"],
            "deliverables": node["next_deliverables"],
        }
        for node in mainline_nodes
        if node["status"] == "upcoming"
    ]

    bypass_tracks = []
    for bt in lineage.get("bypass_tracks") or []:
        bt_res = _eval_rule(bt["evidence_rules"], rows_by_table)
        bypass_tracks.append({
            "track_id": bt["track_id"],
            "name": bt["name"],
            "primary_activity": bt["primary_activity"],
            "sheet_name": bt.get("sheet_name", ""),
            "active": bool(bt_res["matched"]),
            "latest_date": bt_res.get("latest_date") or "",
            "evidences": [
                {
                    "sheet_name": e.get("sheet_name", ""),
                    "table": e.get("table", ""),
                    "field": e.get("field", ""),
                    "label": e.get("label", ""),
                    "count": e.get("count", 0),
                    "latest_date": e.get("latest_date", ""),
                }
                for e in bt_res.get("evidences", ())
            ],
        })

    latest_node = next((n for n in mainline_nodes if n["status"] == "frontier"), mainline_nodes[0])
    return {
        "lineage_version": lineage.get("version", "1.0.0"),
        "latest_stage": {
            "order": latest_node["order"],
            "stage_id": latest_node["stage_id"],
            "name": latest_node["name"],
            "primary_activity": latest_node["primary_activity"],
            "owner_role": latest_node["owner_role"],
            "sheet_name": latest_node["sheet_name"],
            "latest_date": latest_node["latest_date"],
            "evidences": latest_node["evidences"],
            "missing_checks": latest_node["missing_checks"],
            "inversions": latest_node["inversions"],
        },
        "mainline_nodes": mainline_nodes,
        "backward_gaps": backward_gaps,
        "next_steps": next_steps,
        "bypass_tracks": bypass_tracks,
        "upcoming_context": _extract_upcoming_context(schedule, receivable),
    }
