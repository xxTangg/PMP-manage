"""Phase 2 业务实体关系图谱扩展：实体提取、Neo4j 写入语句构建、Cypher 查询与 SQLite 降级查询。"""

from __future__ import annotations

import json
from collections import defaultdict
from typing import Any, Dict, List, Optional, Set, Tuple

from pmp.application.analytics_query import AnalyticsQuery
from pmp.infra.neo4j_client import Neo4jClient


_PLACEHOLDER_NAMES = {"", "-", "—", "--", "待补充", "待定", "无", "暂无", "未指定", "未知", "N/A", "n/a"}
_INFLOW_ENTRY_TYPES = {"收入确认", "回款到账", "实际回款"}
_VALID_ENTITY_TYPES = {"Customer", "Vendor", "Person", "Branch"}
_HIGH_RISK_LEVELS = {"红", "橙"}

ENTITY_CHILD_RELS = (
    "HAS_CONTRACT|HAS_INVOICE|HAS_RISK_CASE|HAS_SETTLEMENT_STAGE|HAS_CLOSEOUT"
    "|HAS_PAYMENT_NODE|HAS_MILESTONE|HAS_ACCEPTANCE|HAS_CHANGE_APPROVAL"
    "|HAS_LEDGER_EVENT|HAS_SNAPSHOT|HAS_CLUE"
)
ORPHAN_SHARED_PRUNE_CYPHER = (
    "MATCH (n) "
    "WHERE (n:Customer OR n:Branch OR n:Person OR n:Vendor) AND NOT (n)--() "
    "DELETE n"
)


def _clean_name(raw: Any) -> str:
    text = str(raw or "").strip()
    if text in _PLACEHOLDER_NAMES:
        return ""
    return text


def _safe_float(val: Any) -> float:
    try:
        return round(float(val or 0.0), 2)
    except (TypeError, ValueError):
        return 0.0


def _load_canonical_alias_map(queries: AnalyticsQuery) -> Dict[Tuple[str, str], List[Dict[str, str]]]:
    """从 canonical_entities / entity_aliases 读取已确认实体别名映射。"""
    mapping: Dict[Tuple[str, str], List[Dict[str, str]]] = defaultdict(list)
    try:
        with queries.db.read_session() as conn:
            rows = conn.execute(
                """
                SELECT ea.entity_type, ea.alias_name, ea.context_branch, ea.context_staff_type,
                       ce.canonical_name, ce.branch, ce.staff_type
                FROM entity_aliases ea
                JOIN canonical_entities ce ON ce.id = ea.canonical_entity_id
                WHERE ea.match_status = '已明确关联' AND ce.status = 'active'
                """
            ).fetchall()
        for r in rows:
            mapping[(str(r["entity_type"]), str(r["alias_name"]).strip())].append({
                "canonical_name": str(r["canonical_name"]).strip(),
                "branch": str(r["branch"] or r["context_branch"] or "").strip(),
                "staff_type": str(r["staff_type"] or r["context_staff_type"] or "").strip(),
            })
    except Exception:
        pass
    return mapping


def _resolve_canonical_name(
    alias_map: Dict[Tuple[str, str], List[Dict[str, str]]],
    entity_type: str,
    raw_name: Any,
    *,
    branch: str = "",
    staff_type: str = "",
) -> str:
    cleaned = _clean_name(raw_name)
    if not cleaned:
        return ""
    cands = alias_map.get((entity_type, cleaned)) or []
    for c in cands:
        if entity_type == "Person":
            if branch and c["branch"] and branch != c["branch"]:
                continue
            if staff_type and c["staff_type"] and staff_type != c["staff_type"]:
                continue
        return c["canonical_name"] or cleaned
    return cleaned


def extract_project_business_entities(
    queries: AnalyticsQuery, pid: int, detail: Dict[str, Any]
) -> Dict[str, List[Dict[str, Any]]]:
    """从单项目详情与 SQLite 表中提取 Phase 2 业务实体节点及关联边载荷。"""
    p = detail["project"]
    alias_map = _load_canonical_alias_map(queries)
    raw_branch = _clean_name(p.get("branch"))
    branch_name = _resolve_canonical_name(alias_map, "Branch", raw_branch)
    customer_name = _resolve_canonical_name(alias_map, "Customer", p.get("customer_name"))
    pm_name = _resolve_canonical_name(alias_map, "Person", p.get("project_manager"), branch=branch_name)
    sales_name = _resolve_canonical_name(alias_map, "Person", p.get("sales_owner"), branch=branch_name)
    tech_name = _resolve_canonical_name(alias_map, "Person", p.get("tech_owner"), branch=branch_name)

    customers_set: Set[str] = set()
    branches_set: Set[str] = set()
    persons_set: Set[str] = set()
    vendors_set: Set[str] = set()

    if customer_name:
        customers_set.add(customer_name)
    if branch_name:
        branches_set.add(branch_name)

    project_person_roles: List[Dict[str, Any]] = []
    for rel_type, pname in (
        ("MANAGED_BY", pm_name),
        ("SALES_OWNED_BY", sales_name),
        ("TECH_OWNED_BY", tech_name),
    ):
        if pname:
            persons_set.add(pname)
            project_person_roles.append(
                {"project_id": pid, "person_name": pname, "rel_type": rel_type}
            )

    # 合同节点（主合同连 Customer，分包/采购合同连 Vendor）
    contracts: List[Dict[str, Any]] = []
    for idx, c in enumerate(detail.get("contracts") or []):
        cid = int(c.get("id") or (idx + 1))
        ctype = str(c.get("contract_type") or "主合同").strip()
        is_main = ctype == "主合同"
        cp = _resolve_canonical_name(alias_map, "Customer" if is_main else "Vendor", c.get("counterparty"))
        if cp:
            if is_main:
                customers_set.add(cp)
            else:
                vendors_set.add(cp)
        contracts.append(
            {
                "uid": f"{pid}:ct:{cid}",
                "project_id": pid,
                "contract_id": cid,
                "contract_no": str(c.get("contract_no") or ""),
                "contract_type": ctype,
                "title": str(c.get("title") or c.get("contract_no") or ctype),
                "counterparty": cp,
                "is_main": is_main,
                "amount": _safe_float(c.get("amount")),
                "amount_excl_tax": _safe_float(c.get("amount_excl_tax")),
                "signed_date": str(c.get("signed_date") or ""),
                "status": str(c.get("status") or ""),
            }
        )

    # 往来/供应商流水聚合（排除已作废与收入/回款类、排除与甲方同名记录）
    vendor_agg: Dict[str, Dict[str, Any]] = {}
    for row in detail.get("ledgers") or []:
        if row.get("is_voided"):
            continue
        etype = str(row.get("entry_type") or "").strip()
        if etype in _INFLOW_ENTRY_TYPES:
            continue
        cp = _resolve_canonical_name(alias_map, "Vendor", row.get("counterparty"))
        if not cp or (customer_name and cp == customer_name):
            continue
        vendors_set.add(cp)
        slot = vendor_agg.setdefault(
            cp,
            {
                "project_id": pid,
                "vendor_name": cp,
                "total_amount": 0.0,
                "loan_amount": 0.0,
                "entry_count": 0,
                "_cats": set(),
            },
        )
        amt = float(row.get("amount") or 0.0)
        slot["total_amount"] += amt
        if etype == "分包借款":
            slot["loan_amount"] += amt
        slot["entry_count"] += 1
        cat = str(row.get("category") or "").strip()
        if cat:
            slot["_cats"].add(cat)

    vendor_transactions: List[Dict[str, Any]] = []
    for vname, slot in sorted(vendor_agg.items()):
        vendor_transactions.append(
            {
                "project_id": pid,
                "vendor_name": vname,
                "total_amount": round(slot["total_amount"], 2),
                "loan_amount": round(slot["loan_amount"], 2),
                "entry_count": int(slot["entry_count"]),
                "categories": "、".join(sorted(slot["_cats"]))[:120],
            }
        )

    # 人员工时 + 人工分摊聚合
    person_agg: Dict[str, Dict[str, Any]] = {}
    for ts in detail.get("timesheets") or []:
        st = str(ts.get("staff_type") or "自有人员")
        emp = _resolve_canonical_name(alias_map, "Person", ts.get("employee_name"), branch=branch_name, staff_type=st)
        if not emp:
            continue
        persons_set.add(emp)
        slot = person_agg.setdefault(
            emp,
            {
                "project_id": pid,
                "person_name": emp,
                "total_hours": 0.0,
                "total_cost": 0.0,
                "entry_count": 0,
                "staff_type": str(ts.get("staff_type") or "自有人员"),
                "allocation_amount": 0.0,
                "_months": set(),
            },
        )
        slot["total_hours"] += float(ts.get("hours") or 0.0)
        slot["total_cost"] += float(ts.get("allocated_cost") or 0.0)
        slot["entry_count"] += 1
        if ts.get("staff_type"):
            slot["staff_type"] = str(ts["staff_type"])

    for la in detail.get("labor_allocations") or []:
        if la.get("is_voided"):
            continue
        st = str(la.get("staff_type") or "自有人员")
        emp = _resolve_canonical_name(alias_map, "Person", la.get("employee_name"), branch=branch_name, staff_type=st)
        if not emp:
            continue
        persons_set.add(emp)
        slot = person_agg.setdefault(
            emp,
            {
                "project_id": pid,
                "person_name": emp,
                "total_hours": 0.0,
                "total_cost": 0.0,
                "entry_count": 0,
                "staff_type": str(la.get("staff_type") or "自有人员"),
                "allocation_amount": 0.0,
                "_months": set(),
            },
        )
        slot["allocation_amount"] += float(la.get("allocated_amount") or 0.0)
        if la.get("allocation_month"):
            slot["_months"].add(str(la["allocation_month"]))
        if la.get("staff_type"):
            slot["staff_type"] = str(la["staff_type"])

    person_works: List[Dict[str, Any]] = []
    for pname, slot in sorted(person_agg.items()):
        person_works.append(
            {
                "project_id": pid,
                "person_name": pname,
                "total_hours": round(slot["total_hours"], 2),
                "total_cost": round(slot["total_cost"], 2),
                "entry_count": int(slot["entry_count"]),
                "staff_type": slot["staff_type"],
                "allocation_amount": round(slot["allocation_amount"], 2),
                "allocation_months": len(slot["_months"]),
            }
        )

    # 发票节点（过滤作废）
    invoices: List[Dict[str, Any]] = []
    for idx, inv in enumerate(detail.get("invoices") or []):
        if inv.get("is_voided"):
            continue
        iid = int(inv.get("id") or (idx + 1))
        invoices.append(
            {
                "uid": f"{pid}:inv:{iid}",
                "project_id": pid,
                "invoice_id": iid,
                "invoice_no": str(inv.get("invoice_no") or f"INV-{iid}"),
                "payment_milestone": str(inv.get("payment_milestone") or ""),
                "invoice_date": str(inv.get("invoice_date") or ""),
                "amount": _safe_float(inv.get("amount")),
                "customer_recipient": str(inv.get("customer_recipient") or ""),
                "customer_flow_status": str(inv.get("customer_flow_status") or ""),
                "follow_up_owner": _clean_name(inv.get("follow_up_owner")),
            }
        )

    # 过程结算节点（过滤作废）
    process_settlements: List[Dict[str, Any]] = []
    for idx, ps in enumerate(detail.get("process_settlements") or []):
        if ps.get("is_voided"):
            continue
        psid = int(ps.get("id") or (idx + 1))
        process_settlements.append(
            {
                "uid": f"{pid}:ps:{psid}",
                "project_id": pid,
                "settlement_id": psid,
                "stage_name": str(ps.get("stage_name") or f"阶段结算-{psid}"),
                "settlement_period": str(ps.get("settlement_period") or ""),
                "submitted_amount": _safe_float(ps.get("submitted_amount")),
                "approved_amount": _safe_float(ps.get("approved_amount")),
                "deducted_amount": _safe_float(ps.get("deducted_amount")),
                "settlement_date": str(ps.get("settlement_date") or ""),
            }
        )

    # 验收与决算节点
    closeouts: List[Dict[str, Any]] = []
    sett = detail.get("settlement")
    if isinstance(sett, dict) and sett:
        closeouts.append(
            {
                "uid": f"{pid}:closeout",
                "project_id": pid,
                "pre_acceptance_status": str(sett.get("pre_acceptance_status") or "未开始"),
                "final_acceptance_status": str(sett.get("final_acceptance_status") or "未开始"),
                "settlement_status": str(sett.get("settlement_status") or "未开始"),
                "final_revenue": _safe_float(sett.get("final_revenue")),
                "final_cost": _safe_float(sett.get("final_cost")),
                "final_profit": _safe_float(sett.get("final_profit")),
                "final_margin_rate": _safe_float(sett.get("final_margin_rate")),
                "receivable_cleared": bool(sett.get("receivable_cleared", False)),
                "archive_completed": bool(sett.get("archive_completed", False)),
                "abnormal_close_approved": bool(sett.get("abnormal_close_approved", False)),
            }
        )

    # 风险整改工单节点（直查 SQLite risk_cases）
    risk_cases: List[Dict[str, Any]] = []
    with queries.db.read_session() as conn:
        rc_rows = conn.execute(
            """
            SELECT id, case_no, business_key, category, alert_level, priority, title,
                   case_status, task_status, risk_status, impact_amount, impact_days,
                   owner, stage_key, recurrence_count
            FROM risk_cases
            WHERE project_id = ?
            ORDER BY id ASC
            """,
            (pid,),
        ).fetchall()
    for r in rc_rows:
        rcid = int(r["id"])
        owner = _clean_name(r["owner"])
        if owner:
            persons_set.add(owner)
        risk_cases.append(
            {
                "uid": f"{pid}:rc:{rcid}",
                "project_id": pid,
                "case_id": rcid,
                "case_no": str(r["case_no"] or f"RC-{rcid}"),
                "business_key": str(r["business_key"] or ""),
                "category": str(r["category"] or ""),
                "alert_level": str(r["alert_level"] or ""),
                "priority": str(r["priority"] or ""),
                "title": str(r["title"] or ""),
                "case_status": str(r["case_status"] or ""),
                "task_status": str(r["task_status"] or ""),
                "risk_status": str(r["risk_status"] or ""),
                "impact_amount": _safe_float(r["impact_amount"]),
                "impact_days": int(r["impact_days"] or 0),
                "owner": owner,
                "stage_key": str(r["stage_key"] or ""),
                "recurrence_count": int(r["recurrence_count"] or 0),
            }
        )

    # P1.1 补齐可查询业务实例：合同付款节点、里程碑/交付成果、验收、变更审批、台账关键事件、历史快照、会议纪要线索
    from pmp.domain.payment_nodes import find_payment_node, payment_node_key
    from pmp.domain.config import LINK_KIND_TO_TRUST_STATE

    baseline = detail.get("current_baseline") or detail.get("baseline") or {}
    baseline_id = int(baseline.get("id") or 0)
    payment_nodes: List[Dict[str, Any]] = []
    raw_pay_nodes = list(baseline.get("payment_plan") or [])
    for idx, pn in enumerate(raw_pay_nodes):
        if not isinstance(pn, dict):
            continue
        pkey = payment_node_key(pn)
        payment_nodes.append(
            {
                "uid": f"{pid}:pn:{pkey}",
                "project_id": pid,
                "node_key": pkey,
                "name": str(pn.get("name") or f"付款节点-{idx + 1}"),
                "contract_no": str(pn.get("contract_no") or p.get("contract_no") or ""),
                "amount": _safe_float(pn.get("amount")),
                "planned_date": str(pn.get("planned_date") or pn.get("due_date") or ""),
                "trigger_condition": str(pn.get("trigger_condition") or pn.get("condition") or ""),
                "source_table": "baseline_plans",
                "source_id": f"{baseline_id}:payment_plan:{idx}",
                "event_date": str(pn.get("planned_date") or pn.get("due_date") or ""),
                "status": str(pn.get("status") or "计划中"),
                "import_batch_id": int(p.get("last_import_batch_id") or 0),
                "evidence_locator": f"baseline_plans#{baseline_id}:payment_plan[{idx}]",
            }
        )

    milestones: List[Dict[str, Any]] = []
    raw_milestones = list(baseline.get("milestones") or [])
    for idx, ms in enumerate(raw_milestones):
        if not isinstance(ms, dict):
            continue
        mkey = str(ms.get("id") or f"ms-{idx + 1}")
        milestones.append(
            {
                "uid": f"{pid}:ms:{mkey}",
                "project_id": pid,
                "milestone_key": mkey,
                "name": str(ms.get("name") or f"里程碑-{idx + 1}"),
                "deliverable": str(ms.get("deliverable") or ms.get("output") or ""),
                "planned_date": str(ms.get("planned_date") or ""),
                "actual_date": str(ms.get("actual_date") or ""),
                "source_table": "baseline_plans",
                "source_id": f"{baseline_id}:milestones:{idx}",
                "event_date": str(ms.get("actual_date") or ms.get("planned_date") or ""),
                "status": str(ms.get("status") or ("已完成" if ms.get("actual_date") else "进行中")),
                "import_batch_id": int(p.get("last_import_batch_id") or 0),
                "evidence_locator": f"baseline_plans#{baseline_id}:milestones[{idx}]",
            }
        )

    change_approvals: List[Dict[str, Any]] = []
    for idx, ev in enumerate(detail.get("changes_and_risks") or []):
        if ev.get("is_voided") or str(ev.get("record_type") or "") not in ("变更", "变更申请"):
            continue
        cid = int(ev.get("id") or (idx + 1))
        change_approvals.append(
            {
                "uid": f"{pid}:chg:{cid}",
                "project_id": pid,
                "change_id": cid,
                "title": str(ev.get("title") or f"变更-{cid}"),
                "change_level": str(ev.get("change_level") or ""),
                "impact_budget_delta": _safe_float(ev.get("impact_budget_delta")),
                "impact_days_delta": int(ev.get("impact_days_delta") or 0),
                "approval_status": str(ev.get("approval_status") or "待审批"),
                "approver": _clean_name(ev.get("approver")),
                "oa_ref": str(ev.get("oa_ref") or ""),
                "source_table": "change_and_risk_records",
                "source_id": str(cid),
                "event_date": str(ev.get("occurred_date") or ev.get("created_at") or "")[:10],
                "status": str(ev.get("approval_status") or "待审批"),
                "import_batch_id": 0,
                "evidence_locator": str(ev.get("oa_ref") or f"change_and_risk_records#{cid}"),
            }
        )

    acceptance_events: List[Dict[str, Any]] = []
    with queries.db.read_session() as conn:
        ev_rows = conn.execute(
            "SELECT id, stage_key, evidence_type, title, verification_status, evidence_date, related_milestone, oa_ref, file_ref "
            "FROM evidence_items WHERE project_id = ? ORDER BY id ASC",
            (pid,),
        ).fetchall()
        for er in ev_rows:
            etype_e = str(er["evidence_type"] or "")
            title_e = str(er["title"] or "")
            if "验收" in etype_e or "验收" in title_e or str(er["stage_key"] or "").startswith("PM.09"):
                eid = int(er["id"])
                acceptance_events.append(
                    {
                        "uid": f"{pid}:acc:ev:{eid}",
                        "project_id": pid,
                        "title": title_e or etype_e or f"验收证据-{eid}",
                        "acceptance_type": etype_e or "验收证据",
                        "related_milestone": str(er["related_milestone"] or ""),
                        "source_table": "evidence_items",
                        "source_id": str(eid),
                        "event_date": str(er["evidence_date"] or ""),
                        "status": str(er["verification_status"] or "缺少证据待核实"),
                        "import_batch_id": 0,
                        "evidence_locator": str(er["file_ref"] or er["oa_ref"] or f"evidence_items#{eid}"),
                    }
                )
        snap_rows = conn.execute(
            "SELECT id, snapshot_date, import_batch_id, project_status, rule_version, note "
            "FROM project_snapshots WHERE project_id = ? ORDER BY snapshot_date ASC, id ASC",
            (pid,),
        ).fetchall()
        clue_rows = conn.execute(
            "SELECT id, source_doc_type, source_doc_name, clue_type, title, review_status, suggested_owner, suggested_due_date, created_at "
            "FROM extracted_clues WHERE project_id = ? ORDER BY id ASC",
            (pid,),
        ).fetchall()
        link_rows = conn.execute(
            "SELECT id, src_type, src_id, rel_type, dst_type, dst_id, link_kind, "
            "coalesce(trust_state, '') AS trust_state, coalesce(relation_semantics, 'verified_dependency') AS relation_semantics, "
            "coalesce(link_source, 'manual') AS link_source, coalesce(confirmed_by, '') AS confirmed_by "
            "FROM entity_links WHERE project_id = ? ORDER BY id ASC",
            (pid,),
        ).fetchall()

    if isinstance(sett, dict) and sett:
        if sett.get("pre_acceptance_status") and sett.get("pre_acceptance_status") != "未开始":
            acceptance_events.append(
                {
                    "uid": f"{pid}:acc:pre",
                    "project_id": pid,
                    "title": "内部预验收",
                    "acceptance_type": "预验收",
                    "related_milestone": "预验收",
                    "source_table": "settlement_and_closeout",
                    "source_id": f"{pid}:pre",
                    "event_date": str(sett.get("pre_acceptance_date") or ""),
                    "status": str(sett.get("pre_acceptance_status") or ""),
                    "import_batch_id": 0,
                    "evidence_locator": f"settlement_and_closeout#{pid}:pre",
                }
            )
        if sett.get("final_acceptance_status") and sett.get("final_acceptance_status") != "未开始":
            acceptance_events.append(
                {
                    "uid": f"{pid}:acc:final",
                    "project_id": pid,
                    "title": "客户正式终验",
                    "acceptance_type": "正式终验",
                    "related_milestone": "终验",
                    "source_table": "settlement_and_closeout",
                    "source_id": f"{pid}:final",
                    "event_date": str(sett.get("final_acceptance_date") or ""),
                    "status": str(sett.get("final_acceptance_status") or ""),
                    "import_batch_id": 0,
                    "evidence_locator": f"settlement_and_closeout#{pid}:final",
                }
            )

    snapshots: List[Dict[str, Any]] = [
        {
            "uid": f"{pid}:snap:{int(sr['id'])}",
            "project_id": pid,
            "snapshot_id": int(sr["id"]),
            "snapshot_date": str(sr["snapshot_date"] or ""),
            "project_status": str(sr["project_status"] or ""),
            "rule_version": str(sr["rule_version"] or ""),
            "source_table": "project_snapshots",
            "source_id": str(sr["id"]),
            "event_date": str(sr["snapshot_date"] or ""),
            "status": "有效",
            "import_batch_id": int(sr["import_batch_id"] or 0),
            "evidence_locator": f"project_snapshots#{sr['id']}",
        }
        for sr in snap_rows
    ]

    clues: List[Dict[str, Any]] = [
        {
            "uid": f"{pid}:clue:{int(cr['id'])}",
            "project_id": pid,
            "clue_id": int(cr["id"]),
            "source_doc_type": str(cr["source_doc_type"] or ""),
            "source_doc_name": str(cr["source_doc_name"] or ""),
            "clue_type": str(cr["clue_type"] or ""),
            "title": str(cr["title"] or f"线索-{cr['id']}"),
            "source_table": "extracted_clues",
            "source_id": str(cr["id"]),
            "event_date": str(cr["suggested_due_date"] or cr["created_at"] or "")[:10],
            "status": str(cr["review_status"] or "待核实"),
            "import_batch_id": 0,
            "evidence_locator": str(cr["source_doc_name"] or f"extracted_clues#{cr['id']}"),
        }
        for cr in clue_rows
    ]

    confirmed_ledger_to_pn: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for lr in link_rows:
        tstate = str(lr["trust_state"] or LINK_KIND_TO_TRUST_STATE.get(str(lr["link_kind"] or ""), "已明确关联"))
        if lr["src_type"] == "ledger" and lr["dst_type"] == "payment_node" and tstate in ("已明确关联", "规则匹配"):
            confirmed_ledger_to_pn[str(lr["src_id"])].append(
                {
                    "payment_node_key": str(lr["dst_id"]),
                    "trust_state": tstate,
                    "relation_semantics": str(lr["relation_semantics"] or "verified_dependency"),
                    "link_source": str(lr["link_source"] or "manual"),
                    "confirmed_by": str(lr["confirmed_by"] or ""),
                }
            )

    ledger_events: List[Dict[str, Any]] = []
    verified_payment_links: List[Dict[str, Any]] = []
    for idx, row in enumerate(detail.get("ledgers") or []):
        if row.get("is_voided"):
            continue
        lid = int(row.get("id") or (idx + 1))
        etype = str(row.get("entry_type") or "").strip()
        luid = f"{pid}:lg:{lid}"
        ledger_events.append(
            {
                "uid": luid,
                "project_id": pid,
                "ledger_id": lid,
                "entry_type": etype,
                "category": str(row.get("category") or ""),
                "amount": _safe_float(row.get("amount")),
                "counterparty": _clean_name(row.get("counterparty")),
                "source_table": "cost_and_cash_ledger",
                "source_id": str(lid),
                "event_date": str(row.get("occurred_date") or ""),
                "status": str(row.get("reconciliation_status") or row.get("accounting_status") or "有效"),
                "import_batch_id": int(row.get("import_batch_id") or 0),
                "evidence_locator": str(row.get("source_ref") or row.get("voucher_no") or f"cost_and_cash_ledger#{lid}"),
            }
        )
        if etype in ("回款到账", "实际回款"):
            explicit = confirmed_ledger_to_pn.get(str(lid), [])
            if explicit:
                for ex in explicit:
                    verified_payment_links.append(
                        {
                            "ledger_uid": luid,
                            "payment_node_uid": f"{pid}:pn:{ex['payment_node_key']}",
                            "trust_state": ex["trust_state"],
                            "relation_semantics": ex["relation_semantics"],
                            "link_source": ex["link_source"],
                            "confirmed_by": ex["confirmed_by"],
                        }
                    )
            else:
                ms_ref = str(row.get("milestone_id") or row.get("payment_milestone") or "").strip()
                matched = find_payment_node(raw_pay_nodes, ms_ref) if ms_ref else None
                if matched is not None:
                    verified_payment_links.append(
                        {
                            "ledger_uid": luid,
                            "payment_node_uid": f"{pid}:pn:{payment_node_key(matched)}",
                            "trust_state": "规则匹配",
                            "relation_semantics": "verified_dependency",
                            "link_source": "milestone_ref_exact",
                            "confirmed_by": "",
                        }
                    )

    return {
        "customers": [{"name": n} for n in sorted(customers_set)],
        "branches": [{"name": n} for n in sorted(branches_set)],
        "persons": [{"name": n} for n in sorted(persons_set)],
        "vendors": [{"name": n} for n in sorted(vendors_set)],
        "project_person_roles": project_person_roles,
        "person_works": person_works,
        "vendor_transactions": vendor_transactions,
        "contracts": contracts,
        "invoices": invoices,
        "risk_cases": risk_cases,
        "process_settlements": process_settlements,
        "closeouts": closeouts,
        "payment_nodes": payment_nodes,
        "milestones": milestones,
        "acceptance_events": acceptance_events,
        "change_approvals": change_approvals,
        "ledger_events": ledger_events,
        "snapshots": snapshots,
        "clues": clues,
        "verified_payment_links": verified_payment_links,
    }


def build_entity_runtime_stmts(
    runtime_rows: Dict[str, List[Dict[str, Any]]]
) -> List[Tuple[str, Dict[str, Any]]]:
    """构造 Phase 2 共享业务实体（MERGE）与项目私有业务实体（CREATE）的 Cypher 批量写入语句。"""
    stmts: List[Tuple[str, Dict[str, Any]]] = []

    # 1. 共享跨项目实体节点：必须用 MERGE 保证全量/增量同步幂等且不破坏其他项目边
    for key, label in (
        ("customers", "Customer"),
        ("branches", "Branch"),
        ("persons", "Person"),
        ("vendors", "Vendor"),
    ):
        rows = runtime_rows.get(key) or []
        if rows:
            stmts.append(
                (f"UNWIND $rows AS r MERGE (:{label} {{name: r.name}})", {"rows": rows})
            )

    # 2. Project -> Customer / Branch
    proj_customers = [
        {"project_id": p["id"], "customer_name": _clean_name(p.get("customer_name"))}
        for p in (runtime_rows.get("projects") or [])
        if _clean_name(p.get("customer_name"))
    ]
    if proj_customers:
        stmts.append(
            (
                """
                UNWIND $rows AS r
                MATCH (p:Project {id: r.project_id})
                MERGE (c:Customer {name: r.customer_name})
                CREATE (p)-[:FOR_CUSTOMER]->(c)
                """,
                {"rows": proj_customers},
            )
        )

    proj_branches = [
        {"project_id": p["id"], "branch_name": _clean_name(p.get("branch"))}
        for p in (runtime_rows.get("projects") or [])
        if _clean_name(p.get("branch"))
    ]
    if proj_branches:
        stmts.append(
            (
                """
                UNWIND $rows AS r
                MATCH (p:Project {id: r.project_id})
                MERGE (b:Branch {name: r.branch_name})
                CREATE (p)-[:IN_BRANCH]->(b)
                """,
                {"rows": proj_branches},
            )
        )

    # 3. Project -> Person (MANAGED_BY / SALES_OWNED_BY / TECH_OWNED_BY)
    ppr = runtime_rows.get("project_person_roles") or []
    for rel_type in ("MANAGED_BY", "SALES_OWNED_BY", "TECH_OWNED_BY"):
        subset = [r for r in ppr if r.get("rel_type") == rel_type]
        if subset:
            stmts.append(
                (
                    f"""
                    UNWIND $rows AS r
                    MATCH (p:Project {{id: r.project_id}})
                    MERGE (pe:Person {{name: r.person_name}})
                    CREATE (p)-[:{rel_type}]->(pe)
                    """,
                    {"rows": subset},
                )
            )

    # 4. Person -[:WORKED_ON]-> Project
    pworks = runtime_rows.get("person_works") or []
    if pworks:
        stmts.append(
            (
                """
                UNWIND $rows AS r
                MATCH (p:Project {id: r.project_id})
                MERGE (pe:Person {name: r.person_name})
                CREATE (pe)-[:WORKED_ON {
                    total_hours: r.total_hours,
                    total_cost: r.total_cost,
                    entry_count: r.entry_count,
                    staff_type: r.staff_type,
                    allocation_amount: r.allocation_amount,
                    allocation_months: r.allocation_months
                }]->(p)
                """,
                {"rows": pworks},
            )
        )

    # 5. Project -[:TRANSACTED_WITH]-> Vendor
    vtx = runtime_rows.get("vendor_transactions") or []
    if vtx:
        stmts.append(
            (
                """
                UNWIND $rows AS r
                MATCH (p:Project {id: r.project_id})
                MERGE (v:Vendor {name: r.vendor_name})
                CREATE (p)-[:TRANSACTED_WITH {
                    total_amount: r.total_amount,
                    loan_amount: r.loan_amount,
                    entry_count: r.entry_count,
                    categories: r.categories
                }]->(v)
                """,
                {"rows": vtx},
            )
        )

    # 6. Contract + HAS_CONTRACT + SIGNED_WITH(Vendor) / SIGNED_WITH_CUSTOMER(Customer)
    contracts = runtime_rows.get("contracts") or []
    if contracts:
        stmts.append(
            (
                """
                UNWIND $rows AS r
                CREATE (:Contract {
                    uid: r.uid, project_id: r.project_id, contract_id: r.contract_id,
                    contract_no: r.contract_no, contract_type: r.contract_type,
                    title: r.title, counterparty: r.counterparty, is_main: r.is_main,
                    amount: r.amount, amount_excl_tax: r.amount_excl_tax,
                    signed_date: r.signed_date, status: r.status
                })
                """,
                {"rows": contracts},
            )
        )
        stmts.append(
            (
                """
                UNWIND $rows AS r
                MATCH (p:Project {id: r.project_id}), (ct:Contract {uid: r.uid})
                CREATE (p)-[:HAS_CONTRACT]->(ct)
                """,
                {"rows": contracts},
            )
        )
        vendor_contracts = [r for r in contracts if not r.get("is_main") and r.get("counterparty")]
        if vendor_contracts:
            stmts.append(
                (
                    """
                    UNWIND $rows AS r
                    MATCH (ct:Contract {uid: r.uid})
                    MERGE (v:Vendor {name: r.counterparty})
                    CREATE (ct)-[:SIGNED_WITH]->(v)
                    """,
                    {"rows": vendor_contracts},
                )
            )
        customer_contracts = [r for r in contracts if r.get("is_main") and r.get("counterparty")]
        if customer_contracts:
            stmts.append(
                (
                    """
                    UNWIND $rows AS r
                    MATCH (ct:Contract {uid: r.uid})
                    MERGE (c:Customer {name: r.counterparty})
                    CREATE (ct)-[:SIGNED_WITH_CUSTOMER]->(c)
                    """,
                    {"rows": customer_contracts},
                )
            )

    # 7. Invoice + HAS_INVOICE
    invoices = runtime_rows.get("invoices") or []
    if invoices:
        stmts.append(
            (
                """
                UNWIND $rows AS r
                CREATE (:Invoice {
                    uid: r.uid, project_id: r.project_id, invoice_id: r.invoice_id,
                    invoice_no: r.invoice_no, payment_milestone: r.payment_milestone,
                    invoice_date: r.invoice_date, amount: r.amount,
                    customer_recipient: r.customer_recipient,
                    customer_flow_status: r.customer_flow_status,
                    follow_up_owner: r.follow_up_owner
                })
                """,
                {"rows": invoices},
            )
        )
        stmts.append(
            (
                """
                UNWIND $rows AS r
                MATCH (p:Project {id: r.project_id}), (inv:Invoice {uid: r.uid})
                CREATE (p)-[:HAS_INVOICE]->(inv)
                """,
                {"rows": invoices},
            )
        )

    # 8. RiskCase + HAS_RISK_CASE + ATTRIBUTED_TO(Activity) + OWNS_CASE(Person)
    risk_cases = runtime_rows.get("risk_cases") or []
    if risk_cases:
        stmts.append(
            (
                """
                UNWIND $rows AS r
                CREATE (:RiskCase {
                    uid: r.uid, project_id: r.project_id, case_id: r.case_id,
                    case_no: r.case_no, business_key: r.business_key,
                    category: r.category, alert_level: r.alert_level,
                    priority: r.priority, title: r.title,
                    case_status: r.case_status, task_status: r.task_status,
                    risk_status: r.risk_status, impact_amount: r.impact_amount,
                    impact_days: r.impact_days, owner: r.owner,
                    stage_key: r.stage_key, recurrence_count: r.recurrence_count
                })
                """,
                {"rows": risk_cases},
            )
        )
        stmts.append(
            (
                """
                UNWIND $rows AS r
                MATCH (p:Project {id: r.project_id}), (rc:RiskCase {uid: r.uid})
                CREATE (p)-[:HAS_RISK_CASE]->(rc)
                """,
                {"rows": risk_cases},
            )
        )
        rc_with_stage = [r for r in risk_cases if r.get("stage_key")]
        if rc_with_stage:
            stmts.append(
                (
                    """
                    UNWIND $rows AS r
                    MATCH (rc:RiskCase {uid: r.uid}), (a:Activity {code: r.stage_key})
                    CREATE (rc)-[:ATTRIBUTED_TO]->(a)
                    """,
                    {"rows": rc_with_stage},
                )
            )
        rc_with_owner = [r for r in risk_cases if r.get("owner")]
        if rc_with_owner:
            stmts.append(
                (
                    """
                    UNWIND $rows AS r
                    MATCH (rc:RiskCase {uid: r.uid})
                    MERGE (pe:Person {name: r.owner})
                    CREATE (pe)-[:OWNS_CASE]->(rc)
                    """,
                    {"rows": rc_with_owner},
                )
            )

    # 9. ProcessSettlement + HAS_SETTLEMENT_STAGE
    ps_rows = runtime_rows.get("process_settlements") or []
    if ps_rows:
        stmts.append(
            (
                """
                UNWIND $rows AS r
                CREATE (:ProcessSettlement {
                    uid: r.uid, project_id: r.project_id, settlement_id: r.settlement_id,
                    stage_name: r.stage_name, settlement_period: r.settlement_period,
                    submitted_amount: r.submitted_amount, approved_amount: r.approved_amount,
                    deducted_amount: r.deducted_amount, settlement_date: r.settlement_date
                })
                """,
                {"rows": ps_rows},
            )
        )
        stmts.append(
            (
                """
                UNWIND $rows AS r
                MATCH (p:Project {id: r.project_id}), (ps:ProcessSettlement {uid: r.uid})
                CREATE (p)-[:HAS_SETTLEMENT_STAGE]->(ps)
                """,
                {"rows": ps_rows},
            )
        )

    # 10. SettlementCloseout + HAS_CLOSEOUT
    closeouts = runtime_rows.get("closeouts") or []
    if closeouts:
        stmts.append(
            (
                """
                UNWIND $rows AS r
                CREATE (:SettlementCloseout {
                    uid: r.uid, project_id: r.project_id,
                    pre_acceptance_status: r.pre_acceptance_status,
                    final_acceptance_status: r.final_acceptance_status,
                    settlement_status: r.settlement_status,
                    final_revenue: r.final_revenue, final_cost: r.final_cost,
                    final_profit: r.final_profit, final_margin_rate: r.final_margin_rate,
                    receivable_cleared: r.receivable_cleared,
                    archive_completed: r.archive_completed,
                    abnormal_close_approved: r.abnormal_close_approved
                })
                """,
                {"rows": closeouts},
            )
        )
        stmts.append(
            (
                """
                UNWIND $rows AS r
                MATCH (p:Project {id: r.project_id}), (sc:SettlementCloseout {uid: r.uid})
                CREATE (p)-[:HAS_CLOSEOUT]->(sc)
                """,
                {"rows": closeouts},
            )
        )

    # 11. P1.1 新增业务实例节点与语义关系（带溯源元数据与 relation_semantics）
    pnodes = runtime_rows.get("payment_nodes") or []
    if pnodes:
        stmts.append(
            (
                """
                UNWIND $rows AS r
                CREATE (:PaymentNode {
                    uid: r.uid, project_id: r.project_id, node_key: r.node_key,
                    name: r.name, contract_no: r.contract_no, amount: r.amount,
                    planned_date: r.planned_date, trigger_condition: r.trigger_condition,
                    source_table: r.source_table, source_id: r.source_id,
                    event_date: r.event_date, status: r.status,
                    import_batch_id: r.import_batch_id, evidence_locator: r.evidence_locator
                })
                """,
                {"rows": pnodes},
            )
        )
        stmts.append(
            (
                """
                UNWIND $rows AS r
                MATCH (p:Project {id: r.project_id}), (pn:PaymentNode {uid: r.uid})
                CREATE (p)-[:HAS_PAYMENT_NODE {relation_semantics: 'verified_dependency'}]->(pn)
                """,
                {"rows": pnodes},
            )
        )

    ms_rows = runtime_rows.get("milestones") or []
    if ms_rows:
        stmts.append(
            (
                """
                UNWIND $rows AS r
                CREATE (:Milestone {
                    uid: r.uid, project_id: r.project_id, milestone_key: r.milestone_key,
                    name: r.name, deliverable: r.deliverable,
                    planned_date: r.planned_date, actual_date: r.actual_date,
                    source_table: r.source_table, source_id: r.source_id,
                    event_date: r.event_date, status: r.status,
                    import_batch_id: r.import_batch_id, evidence_locator: r.evidence_locator
                })
                """,
                {"rows": ms_rows},
            )
        )
        stmts.append(
            (
                """
                UNWIND $rows AS r
                MATCH (p:Project {id: r.project_id}), (m:Milestone {uid: r.uid})
                CREATE (p)-[:HAS_MILESTONE {relation_semantics: 'temporal_sequence'}]->(m)
                """,
                {"rows": ms_rows},
            )
        )

    acc_rows = runtime_rows.get("acceptance_events") or []
    if acc_rows:
        stmts.append(
            (
                """
                UNWIND $rows AS r
                CREATE (:AcceptanceEvent {
                    uid: r.uid, project_id: r.project_id, title: r.title,
                    acceptance_type: r.acceptance_type, related_milestone: r.related_milestone,
                    source_table: r.source_table, source_id: r.source_id,
                    event_date: r.event_date, status: r.status,
                    import_batch_id: r.import_batch_id, evidence_locator: r.evidence_locator
                })
                """,
                {"rows": acc_rows},
            )
        )
        stmts.append(
            (
                """
                UNWIND $rows AS r
                MATCH (p:Project {id: r.project_id}), (ac:AcceptanceEvent {uid: r.uid})
                CREATE (p)-[:HAS_ACCEPTANCE {relation_semantics: 'temporal_sequence'}]->(ac)
                """,
                {"rows": acc_rows},
            )
        )

    chg_rows = runtime_rows.get("change_approvals") or []
    if chg_rows:
        stmts.append(
            (
                """
                UNWIND $rows AS r
                CREATE (:ChangeApproval {
                    uid: r.uid, project_id: r.project_id, change_id: r.change_id,
                    title: r.title, change_level: r.change_level,
                    impact_budget_delta: r.impact_budget_delta, impact_days_delta: r.impact_days_delta,
                    approval_status: r.approval_status, approver: r.approver, oa_ref: r.oa_ref,
                    source_table: r.source_table, source_id: r.source_id,
                    event_date: r.event_date, status: r.status,
                    import_batch_id: r.import_batch_id, evidence_locator: r.evidence_locator
                })
                """,
                {"rows": chg_rows},
            )
        )
        stmts.append(
            (
                """
                UNWIND $rows AS r
                MATCH (p:Project {id: r.project_id}), (ca:ChangeApproval {uid: r.uid})
                CREATE (p)-[:HAS_CHANGE_APPROVAL {relation_semantics: 'co_occurrence'}]->(ca)
                """,
                {"rows": chg_rows},
            )
        )

    lg_rows = runtime_rows.get("ledger_events") or []
    if lg_rows:
        stmts.append(
            (
                """
                UNWIND $rows AS r
                CREATE (:LedgerEvent {
                    uid: r.uid, project_id: r.project_id, ledger_id: r.ledger_id,
                    entry_type: r.entry_type, category: r.category, amount: r.amount,
                    counterparty: r.counterparty,
                    source_table: r.source_table, source_id: r.source_id,
                    event_date: r.event_date, status: r.status,
                    import_batch_id: r.import_batch_id, evidence_locator: r.evidence_locator
                })
                """,
                {"rows": lg_rows},
            )
        )
        stmts.append(
            (
                """
                UNWIND $rows AS r
                MATCH (p:Project {id: r.project_id}), (lg:LedgerEvent {uid: r.uid})
                CREATE (p)-[:HAS_LEDGER_EVENT {relation_semantics: 'co_occurrence'}]->(lg)
                """,
                {"rows": lg_rows},
            )
        )

    vlinks = runtime_rows.get("verified_payment_links") or []
    if vlinks:
        stmts.append(
            (
                """
                UNWIND $rows AS r
                MATCH (lg:LedgerEvent {uid: r.ledger_uid}), (pn:PaymentNode {uid: r.payment_node_uid})
                CREATE (lg)-[:MAPS_TO_PAYMENT_NODE {
                    trust_state: r.trust_state,
                    relation_semantics: r.relation_semantics,
                    link_source: r.link_source,
                    confirmed_by: r.confirmed_by
                }]->(pn)
                """,
                {"rows": vlinks},
            )
        )

    snap_rows = runtime_rows.get("snapshots") or []
    if snap_rows:
        stmts.append(
            (
                """
                UNWIND $rows AS r
                CREATE (:SnapshotNode {
                    uid: r.uid, project_id: r.project_id, snapshot_id: r.snapshot_id,
                    snapshot_date: r.snapshot_date, project_status: r.project_status,
                    rule_version: r.rule_version,
                    source_table: r.source_table, source_id: r.source_id,
                    event_date: r.event_date, status: r.status,
                    import_batch_id: r.import_batch_id, evidence_locator: r.evidence_locator
                })
                """,
                {"rows": snap_rows},
            )
        )
        stmts.append(
            (
                """
                UNWIND $rows AS r
                MATCH (p:Project {id: r.project_id}), (sn:SnapshotNode {uid: r.uid})
                CREATE (p)-[:HAS_SNAPSHOT {relation_semantics: 'temporal_sequence'}]->(sn)
                """,
                {"rows": snap_rows},
            )
        )

    clue_rows = runtime_rows.get("clues") or []
    if clue_rows:
        stmts.append(
            (
                """
                UNWIND $rows AS r
                CREATE (:ClueNode {
                    uid: r.uid, project_id: r.project_id, clue_id: r.clue_id,
                    source_doc_type: r.source_doc_type, source_doc_name: r.source_doc_name,
                    clue_type: r.clue_type, title: r.title,
                    source_table: r.source_table, source_id: r.source_id,
                    event_date: r.event_date, status: r.status,
                    import_batch_id: r.import_batch_id, evidence_locator: r.evidence_locator
                })
                """,
                {"rows": clue_rows},
            )
        )
        stmts.append(
            (
                """
                UNWIND $rows AS r
                MATCH (p:Project {id: r.project_id}), (cl:ClueNode {uid: r.uid})
                CREATE (p)-[:HAS_CLUE {relation_semantics: 'co_occurrence'}]->(cl)
                """,
                {"rows": clue_rows},
            )
        )

    return stmts


def _assemble_network_response(
    source: str,
    project_info: Dict[str, Any],
    nodes: List[Dict[str, Any]],
    edges: List[Dict[str, Any]],
    related_projects: List[Dict[str, Any]],
    fallback_reason: str = "",
) -> Dict[str, Any]:
    counts: Dict[str, int] = defaultdict(int)
    for n in nodes:
        counts[str(n.get("entity_type") or "Other")] += 1
    out: Dict[str, Any] = {
        "source": source,
        "project": project_info,
        "summary": {
            "node_count": len(nodes),
            "edge_count": len(edges),
            "related_project_count": len(related_projects),
            "entity_counts": dict(counts),
        },
        "nodes": nodes,
        "edges": edges,
        "related_projects": related_projects,
    }
    if fallback_reason:
        out["fallback_reason"] = fallback_reason
    return out


def query_project_entity_network_sqlite(
    queries: AnalyticsQuery, project_id: int, fallback_reason: str = ""
) -> Dict[str, Any]:
    """SQLite 降级/直出：构造单项目业务实体关系网络与二跳跨项目关联。"""
    pid = int(project_id)
    detail = queries.get_project_detail(pid)
    p = detail["project"]
    m = detail["metrics"]
    ent = extract_project_business_entities(queries, pid, detail)

    project_info = {
        "id": pid,
        "project_code": p.get("project_code") or "未编号",
        "name": p["name"],
        "branch": p.get("branch") or "",
        "customer_name": p.get("customer_name") or "",
        "project_manager": p.get("project_manager") or "",
        "status": p.get("status") or "",
        "overall_alert_level": m.get("overall_alert_level") or "未知",
        "contract_amount": _safe_float(m.get("contract_amount")),
        "estimated_margin_rate": _safe_float(m.get("estimated_margin_rate")) if m.get("estimated_margin_reliable") else None,
        "overdue_amount": _safe_float((m.get("receivable") or {}).get("total_overdue_amount")),
    }

    nodes: List[Dict[str, Any]] = []
    node_ids: Set[str] = set()
    edges: List[Dict[str, Any]] = []

    def add_node(node: Dict[str, Any]) -> None:
        if node["id"] not in node_ids:
            node_ids.add(node["id"])
            nodes.append(node)

    proj_node_id = f"project:{pid}"
    add_node(
        {
            "id": proj_node_id,
            "entity_type": "Project",
            "label": p["name"],
            "subtitle": f"{project_info['project_code']} · {project_info['status']}",
            "alert_level": project_info["overall_alert_level"],
            "route_hash": f"#/projects/{pid}/overview",
            "meta": project_info,
        }
    )

    cust = _clean_name(p.get("customer_name"))
    if cust:
        cid = f"customer:{cust}"
        add_node(
            {
                "id": cid,
                "entity_type": "Customer",
                "label": cust,
                "subtitle": "甲方客户",
                "meta": {"name": cust},
            }
        )
        edges.append({"source": proj_node_id, "target": cid, "rel_type": "FOR_CUSTOMER", "label": "甲方客户"})

    branch = _clean_name(p.get("branch"))
    if branch:
        bid = f"branch:{branch}"
        add_node(
            {
                "id": bid,
                "entity_type": "Branch",
                "label": branch,
                "subtitle": "所属分支机构",
                "meta": {"name": branch},
            }
        )
        edges.append({"source": proj_node_id, "target": bid, "rel_type": "IN_BRANCH", "label": "所属分支"})

    role_labels = {
        "MANAGED_BY": "项目经理",
        "SALES_OWNED_BY": "销售负责人",
        "TECH_OWNED_BY": "技术负责人",
    }
    for pr in ent["project_person_roles"]:
        pname = pr["person_name"]
        peid = f"person:{pname}"
        add_node(
            {
                "id": peid,
                "entity_type": "Person",
                "label": pname,
                "subtitle": role_labels.get(pr["rel_type"], "项目干系人"),
                "meta": {"name": pname},
            }
        )
        edges.append(
            {
                "source": proj_node_id,
                "target": peid,
                "rel_type": pr["rel_type"],
                "label": role_labels.get(pr["rel_type"], pr["rel_type"]),
            }
        )

    for pw in ent["person_works"]:
        pname = pw["person_name"]
        peid = f"person:{pname}"
        add_node(
            {
                "id": peid,
                "entity_type": "Person",
                "label": pname,
                "subtitle": f"{pw['staff_type']} · {pw['total_hours']}h",
                "meta": pw,
            }
        )
        edges.append(
            {
                "source": peid,
                "target": proj_node_id,
                "rel_type": "WORKED_ON",
                "label": f"参建 ({pw['total_hours']}h)",
                "meta": pw,
            }
        )

    for ct in ent["contracts"]:
        ctid = f"contract:{ct['uid']}"
        add_node(
            {
                "id": ctid,
                "entity_type": "Contract",
                "label": ct["contract_no"] or ct["title"],
                "subtitle": f"{ct['contract_type']} · ¥{round(ct['amount'] / 10000, 2)}万",
                "route_hash": f"#/projects/{pid}/ledger",
                "meta": ct,
            }
        )
        edges.append({"source": proj_node_id, "target": ctid, "rel_type": "HAS_CONTRACT", "label": ct["contract_type"]})
        if ct["counterparty"]:
            if ct["is_main"]:
                cuid = f"customer:{ct['counterparty']}"
                add_node(
                    {
                        "id": cuid,
                        "entity_type": "Customer",
                        "label": ct["counterparty"],
                        "subtitle": "主合同签约方",
                        "meta": {"name": ct["counterparty"]},
                    }
                )
                edges.append({"source": ctid, "target": cuid, "rel_type": "SIGNED_WITH_CUSTOMER", "label": "签约甲方"})
            else:
                vid = f"vendor:{ct['counterparty']}"
                add_node(
                    {
                        "id": vid,
                        "entity_type": "Vendor",
                        "label": ct["counterparty"],
                        "subtitle": "分包/采购供应商",
                        "meta": {"name": ct["counterparty"]},
                    }
                )
                edges.append({"source": ctid, "target": vid, "rel_type": "SIGNED_WITH", "label": "签约分包方"})

    for vt in ent["vendor_transactions"]:
        vid = f"vendor:{vt['vendor_name']}"
        add_node(
            {
                "id": vid,
                "entity_type": "Vendor",
                "label": vt["vendor_name"],
                "subtitle": f"往来 ¥{round(vt['total_amount'] / 10000, 2)}万",
                "meta": vt,
            }
        )
        edges.append(
            {
                "source": proj_node_id,
                "target": vid,
                "rel_type": "TRANSACTED_WITH",
                "label": f"往来支出 ({vt['entry_count']}笔)",
                "meta": vt,
            }
        )

    for inv in ent["invoices"]:
        iid = f"invoice:{inv['uid']}"
        add_node(
            {
                "id": iid,
                "entity_type": "Invoice",
                "label": inv["invoice_no"],
                "subtitle": f"¥{round(inv['amount'] / 10000, 2)}万 · {inv['customer_flow_status']}",
                "route_hash": f"#/projects/{pid}/ledger",
                "meta": inv,
            }
        )
        edges.append({"source": proj_node_id, "target": iid, "rel_type": "HAS_INVOICE", "label": "开票流转"})

    for rc in ent["risk_cases"]:
        rcid = f"risk_case:{rc['uid']}"
        add_node(
            {
                "id": rcid,
                "entity_type": "RiskCase",
                "label": rc["title"],
                "subtitle": f"{rc['alert_level']}灯 · {rc['case_status']}",
                "alert_level": rc["alert_level"],
                "route_hash": f"#/projects/{pid}/issues",
                "meta": rc,
            }
        )
        edges.append({"source": proj_node_id, "target": rcid, "rel_type": "HAS_RISK_CASE", "label": "风险工单"})
        if rc["owner"]:
            peid = f"person:{rc['owner']}"
            add_node(
                {
                    "id": peid,
                    "entity_type": "Person",
                    "label": rc["owner"],
                    "subtitle": "整改责任人",
                    "meta": {"name": rc["owner"]},
                }
            )
            edges.append({"source": peid, "target": rcid, "rel_type": "OWNS_CASE", "label": "负责整改"})

    for ps in ent["process_settlements"]:
        psid = f"settlement:{ps['uid']}"
        add_node(
            {
                "id": psid,
                "entity_type": "ProcessSettlement",
                "label": ps["stage_name"],
                "subtitle": f"审定 ¥{round(ps['approved_amount'] / 10000, 2)}万",
                "route_hash": f"#/projects/{pid}/ledger",
                "meta": ps,
            }
        )
        edges.append({"source": proj_node_id, "target": psid, "rel_type": "HAS_SETTLEMENT_STAGE", "label": "过程结算"})

    for co in ent["closeouts"]:
        coid = f"closeout:{co['uid']}"
        add_node(
            {
                "id": coid,
                "entity_type": "SettlementCloseout",
                "label": "验收与决算",
                "subtitle": f"终验:{co['final_acceptance_status']} · 决算:{co['settlement_status']}",
                "route_hash": f"#/projects/{pid}/settlement",
                "meta": co,
            }
        )
        edges.append({"source": proj_node_id, "target": coid, "rel_type": "HAS_CLOSEOUT", "label": "验收决算"})

    # 计算 2 跳共享实体关联项目（同客户、同供应商、同核心人员）
    target_customers = {c["name"] for c in ent["customers"]}
    target_vendors = {v["name"] for v in ent["vendors"]}
    target_persons = {p_row["name"] for p_row in ent["persons"]}
    related_projects: List[Dict[str, Any]] = []

    if target_customers or target_vendors or target_persons:
        all_projs = {int(item["project"]["id"]): item for item in queries.list_projects()}
        shared_map: Dict[int, List[str]] = defaultdict(list)
        with queries.db.read_session() as conn:
            for opid, oitem in all_projs.items():
                if opid == pid:
                    continue
                op = oitem["project"]
                ocust = _clean_name(op.get("customer_name"))
                if ocust and ocust in target_customers:
                    shared_map[opid].append(f"同客户:{ocust}")
                for role_lbl, col in (("同项目经理", "project_manager"), ("同销售", "sales_owner"), ("同技术负责人", "tech_owner")):
                    oname = _clean_name(op.get(col))
                    if oname and oname in target_persons:
                        shared_map[opid].append(f"{role_lbl}:{oname}")

            if target_vendors:
                placeholders = ",".join("?" for _ in target_vendors)
                for r in conn.execute(
                    f"SELECT DISTINCT project_id, counterparty FROM contracts WHERE project_id <> ? AND contract_type <> '主合同' AND counterparty IN ({placeholders})",
                    [pid, *sorted(target_vendors)],
                ).fetchall():
                    shared_map[int(r["project_id"])].append(f"同分包方:{r['counterparty']}")
                for r in conn.execute(
                    f"SELECT DISTINCT project_id, counterparty FROM cost_and_cash_ledger WHERE project_id <> ? AND is_voided = 0 AND entry_type NOT IN ('收入确认','回款到账','实际回款') AND counterparty IN ({placeholders})",
                    [pid, *sorted(target_vendors)],
                ).fetchall():
                    tag = f"同往来方:{r['counterparty']}"
                    if tag not in shared_map[int(r["project_id"])]:
                        shared_map[int(r["project_id"])].append(tag)

            if target_persons:
                placeholders = ",".join("?" for _ in target_persons)
                for r in conn.execute(
                    f"SELECT DISTINCT project_id, employee_name FROM timesheet_entries WHERE project_id <> ? AND employee_name IN ({placeholders})",
                    [pid, *sorted(target_persons)],
                ).fetchall():
                    tag = f"同参建人员:{r['employee_name']}"
                    if tag not in shared_map[int(r["project_id"])]:
                        shared_map[int(r["project_id"])].append(tag)
                for r in conn.execute(
                    f"SELECT DISTINCT project_id, employee_name FROM labor_allocations WHERE project_id <> ? AND is_voided = 0 AND employee_name IN ({placeholders})",
                    [pid, *sorted(target_persons)],
                ).fetchall():
                    tag = f"同分摊人员:{r['employee_name']}"
                    if tag not in shared_map[int(r["project_id"])]:
                        shared_map[int(r["project_id"])].append(tag)

        for opid, vias in shared_map.items():
            oitem = all_projs.get(opid)
            if not oitem:
                continue
            op = oitem["project"]
            om = oitem["metrics"]
            rel_info = {
                "id": opid,
                "project_code": op.get("project_code") or "未编号",
                "name": op["name"],
                "status": op.get("status") or "",
                "overall_alert_level": om.get("overall_alert_level") or "未知",
                "contract_amount": _safe_float(om.get("contract_amount")),
                "overdue_amount": _safe_float((om.get("receivable") or {}).get("total_overdue_amount")),
                "shared_via": sorted(set(vias)),
            }
            related_projects.append(rel_info)
            rp_node_id = f"related_project:{opid}"
            add_node(
                {
                    "id": rp_node_id,
                    "entity_type": "RelatedProject",
                    "label": op["name"],
                    "subtitle": f"{rel_info['project_code']} · {rel_info['overall_alert_level']}灯",
                    "alert_level": rel_info["overall_alert_level"],
                    "route_hash": f"#/projects/{opid}/overview",
                    "meta": rel_info,
                }
            )
            # 将关联项目挂到对应共享实体节点上，形成真正的二跳网络
            for via in rel_info["shared_via"][:3]:
                prefix, ename = via.split(":", 1)
                if "客户" in prefix and f"customer:{ename}" in node_ids:
                    edges.append({"source": f"customer:{ename}", "target": rp_node_id, "rel_type": "SHARED_PROJECT", "label": "关联项目"})
                elif ("分包" in prefix or "往来" in prefix) and f"vendor:{ename}" in node_ids:
                    edges.append({"source": f"vendor:{ename}", "target": rp_node_id, "rel_type": "SHARED_PROJECT", "label": "关联项目"})
                elif f"person:{ename}" in node_ids:
                    edges.append({"source": f"person:{ename}", "target": rp_node_id, "rel_type": "SHARED_PROJECT", "label": "关联项目"})

        related_projects.sort(key=lambda x: (-len(x["shared_via"]), x["id"]))

    return _assemble_network_response(
        "sqlite_fallback",
        project_info,
        nodes,
        edges,
        related_projects,
        fallback_reason=fallback_reason,
    )


def query_project_entity_network_neo4j(
    client: Neo4jClient, project_id: int
) -> Dict[str, Any]:
    """Neo4j Cypher 查询单项目业务实体关系网络与二跳共享实体关联项目。"""
    pid = int(project_id)
    proj_rows = client.run_readonly_cypher(
        """
        MATCH (p:Project {id: $project_id})
        RETURN p.id AS id, p.project_code AS project_code, p.name AS name, p.branch AS branch,
               p.customer_name AS customer_name, p.project_manager AS project_manager,
               p.status AS status, p.overall_alert_level AS overall_alert_level,
               p.contract_amount AS contract_amount, p.estimated_margin_rate AS estimated_margin_rate,
               p.overdue_amount AS overdue_amount
        """,
        {"project_id": pid},
    )
    if not proj_rows:
        raise KeyError(f"图谱中未找到项目 ID {pid}")

    pinfo = proj_rows[0]
    project_info = {
        "id": int(pinfo["id"]),
        "project_code": pinfo.get("project_code") or "未编号",
        "name": pinfo.get("name") or f"项目#{pid}",
        "branch": pinfo.get("branch") or "",
        "customer_name": pinfo.get("customer_name") or "",
        "project_manager": pinfo.get("project_manager") or "",
        "status": pinfo.get("status") or "",
        "overall_alert_level": pinfo.get("overall_alert_level") or "未知",
        "contract_amount": _safe_float(pinfo.get("contract_amount")),
        "estimated_margin_rate": _safe_float(pinfo.get("estimated_margin_rate")),
        "overdue_amount": _safe_float(pinfo.get("overdue_amount")),
    }

    nodes: List[Dict[str, Any]] = []
    node_ids: Set[str] = set()
    edges: List[Dict[str, Any]] = []

    def add_node(node: Dict[str, Any]) -> None:
        if node["id"] not in node_ids:
            node_ids.add(node["id"])
            nodes.append(node)

    proj_node_id = f"project:{pid}"
    add_node(
        {
            "id": proj_node_id,
            "entity_type": "Project",
            "label": project_info["name"],
            "subtitle": f"{project_info['project_code']} · {project_info['status']}",
            "alert_level": project_info["overall_alert_level"],
            "route_hash": f"#/projects/{pid}/overview",
            "meta": project_info,
        }
    )

    rel_rows = client.run_readonly_cypher(
        """
        MATCH (p:Project {id: $project_id})-[r:FOR_CUSTOMER|IN_BRANCH|MANAGED_BY|SALES_OWNED_BY|TECH_OWNED_BY|TRANSACTED_WITH|HAS_CONTRACT|HAS_INVOICE|HAS_RISK_CASE|HAS_SETTLEMENT_STAGE|HAS_CLOSEOUT]-(e)
        RETURN type(r) AS rel_type, properties(r) AS rel_props, labels(e)[0] AS label, properties(e) AS props
        """,
        {"project_id": pid},
    )
    work_rows = client.run_readonly_cypher(
        """
        MATCH (pe:Person)-[r:WORKED_ON]->(p:Project {id: $project_id})
        RETURN 'WORKED_ON' AS rel_type, properties(r) AS rel_props, 'Person' AS label, properties(pe) AS props
        """,
        {"project_id": pid},
    )
    ct_party_rows = client.run_readonly_cypher(
        """
        MATCH (p:Project {id: $project_id})-[:HAS_CONTRACT]->(ct:Contract)-[r:SIGNED_WITH|SIGNED_WITH_CUSTOMER]->(party)
        RETURN ct.uid AS contract_uid, type(r) AS rel_type, labels(party)[0] AS label, properties(party) AS props
        """,
        {"project_id": pid},
    )
    rc_owner_rows = client.run_readonly_cypher(
        """
        MATCH (p:Project {id: $project_id})-[:HAS_RISK_CASE]->(rc:RiskCase)<-[:OWNS_CASE]-(pe:Person)
        RETURN rc.uid AS case_uid, pe.name AS person_name
        """,
        {"project_id": pid},
    )
    sibling_rows = client.run_readonly_cypher(
        """
        MATCH (p:Project {id: $project_id})-[:FOR_CUSTOMER|MANAGED_BY|SALES_OWNED_BY|TECH_OWNED_BY|WORKED_ON|TRANSACTED_WITH]-(shared)-[:FOR_CUSTOMER|MANAGED_BY|SALES_OWNED_BY|TECH_OWNED_BY|WORKED_ON|TRANSACTED_WITH]-(other:Project)
        WHERE other.id <> $project_id AND (shared:Customer OR shared:Person OR shared:Vendor)
        RETURN other.id AS id, other.project_code AS project_code, other.name AS name,
               other.status AS status, other.overall_alert_level AS overall_alert_level,
               other.contract_amount AS contract_amount, other.overdue_amount AS overdue_amount,
               collect(DISTINCT labels(shared)[0] + ':' + shared.name) AS shared_via
        LIMIT 20
        """,
        {"project_id": pid},
    )
    contract_vendor_siblings = client.run_readonly_cypher(
        """
        MATCH (p:Project {id: $project_id})-[:HAS_CONTRACT]->(:Contract)-[:SIGNED_WITH]->(v:Vendor)<-[:SIGNED_WITH]-(:Contract)<-[:HAS_CONTRACT]-(other:Project)
        WHERE other.id <> $project_id
        RETURN other.id AS id, other.project_code AS project_code, other.name AS name,
               other.status AS status, other.overall_alert_level AS overall_alert_level,
               other.contract_amount AS contract_amount, other.overdue_amount AS overdue_amount,
               collect(DISTINCT 'Vendor:' + v.name) AS shared_via
        LIMIT 20
        """,
        {"project_id": pid},
    )
    merged_siblings: Dict[int, Dict[str, Any]] = {}
    for srow in list(sibling_rows) + list(contract_vendor_siblings):
        if srow.get("id") is None:
            continue
        oid = int(srow["id"])
        if oid not in merged_siblings:
            merged_siblings[oid] = dict(srow)
            merged_siblings[oid]["shared_via"] = list(srow.get("shared_via") or [])
        else:
            merged_siblings[oid]["shared_via"] = sorted(
                set(merged_siblings[oid]["shared_via"]) | set(srow.get("shared_via") or [])
            )
    sibling_rows = list(merged_siblings.values())

    rel_label_map = {
        "FOR_CUSTOMER": "甲方客户",
        "IN_BRANCH": "所属分支",
        "MANAGED_BY": "项目经理",
        "SALES_OWNED_BY": "销售负责人",
        "TECH_OWNED_BY": "技术负责人",
        "TRANSACTED_WITH": "往来支出",
        "WORKED_ON": "参建人员",
        "HAS_CONTRACT": "项目合同",
        "HAS_INVOICE": "开票流转",
        "HAS_RISK_CASE": "风险工单",
        "HAS_SETTLEMENT_STAGE": "过程结算",
        "HAS_CLOSEOUT": "验收决算",
    }

    for row in list(rel_rows) + list(work_rows):
        etype = str(row.get("label") or "")
        props = dict(row.get("props") or {})
        rtype = str(row.get("rel_type") or "")
        rprops = dict(row.get("rel_props") or {})

        if etype in ("Customer", "Branch", "Person", "Vendor"):
            name = str(props.get("name") or "")
            if not name:
                continue
            nid = f"{etype.lower()}:{name}"
            sub = rel_label_map.get(rtype, etype)
            if rtype == "WORKED_ON":
                sub = f"{rprops.get('staff_type') or '参建'} · {rprops.get('total_hours', 0)}h"
            elif rtype == "TRANSACTED_WITH":
                sub = f"往来 ¥{round(_safe_float(rprops.get('total_amount')) / 10000, 2)}万"
            add_node({"id": nid, "entity_type": etype, "label": name, "subtitle": sub, "meta": {**props, **rprops}})
            if rtype == "WORKED_ON":
                edges.append({"source": nid, "target": proj_node_id, "rel_type": rtype, "label": sub, "meta": rprops})
            else:
                edges.append({"source": proj_node_id, "target": nid, "rel_type": rtype, "label": rel_label_map.get(rtype, rtype), "meta": rprops})
        elif etype == "Contract":
            nid = f"contract:{props.get('uid')}"
            add_node(
                {
                    "id": nid,
                    "entity_type": "Contract",
                    "label": str(props.get("contract_no") or props.get("title") or "合同"),
                    "subtitle": f"{props.get('contract_type', '')} · ¥{round(_safe_float(props.get('amount')) / 10000, 2)}万",
                    "route_hash": f"#/projects/{pid}/ledger",
                    "meta": props,
                }
            )
            edges.append({"source": proj_node_id, "target": nid, "rel_type": rtype, "label": str(props.get("contract_type") or "合同")})
        elif etype == "Invoice":
            nid = f"invoice:{props.get('uid')}"
            add_node(
                {
                    "id": nid,
                    "entity_type": "Invoice",
                    "label": str(props.get("invoice_no") or "发票"),
                    "subtitle": f"¥{round(_safe_float(props.get('amount')) / 10000, 2)}万 · {props.get('customer_flow_status', '')}",
                    "route_hash": f"#/projects/{pid}/ledger",
                    "meta": props,
                }
            )
            edges.append({"source": proj_node_id, "target": nid, "rel_type": rtype, "label": "开票流转"})
        elif etype == "RiskCase":
            nid = f"risk_case:{props.get('uid')}"
            add_node(
                {
                    "id": nid,
                    "entity_type": "RiskCase",
                    "label": str(props.get("title") or props.get("case_no") or "风险工单"),
                    "subtitle": f"{props.get('alert_level', '')}灯 · {props.get('case_status', '')}",
                    "alert_level": str(props.get("alert_level") or ""),
                    "route_hash": f"#/projects/{pid}/issues",
                    "meta": props,
                }
            )
            edges.append({"source": proj_node_id, "target": nid, "rel_type": rtype, "label": "风险工单"})
        elif etype == "ProcessSettlement":
            nid = f"settlement:{props.get('uid')}"
            add_node(
                {
                    "id": nid,
                    "entity_type": "ProcessSettlement",
                    "label": str(props.get("stage_name") or "过程结算"),
                    "subtitle": f"审定 ¥{round(_safe_float(props.get('approved_amount')) / 10000, 2)}万",
                    "route_hash": f"#/projects/{pid}/ledger",
                    "meta": props,
                }
            )
            edges.append({"source": proj_node_id, "target": nid, "rel_type": rtype, "label": "过程结算"})
        elif etype == "SettlementCloseout":
            nid = f"closeout:{props.get('uid')}"
            add_node(
                {
                    "id": nid,
                    "entity_type": "SettlementCloseout",
                    "label": "验收与决算",
                    "subtitle": f"终验:{props.get('final_acceptance_status', '')} · 决算:{props.get('settlement_status', '')}",
                    "route_hash": f"#/projects/{pid}/settlement",
                    "meta": props,
                }
            )
            edges.append({"source": proj_node_id, "target": nid, "rel_type": rtype, "label": "验收决算"})

    for row in ct_party_rows:
        ctid = f"contract:{row.get('contract_uid')}"
        etype = str(row.get("label") or "")
        pname = str((row.get("props") or {}).get("name") or "")
        if not pname or not etype:
            continue
        tid = f"{etype.lower()}:{pname}"
        add_node({"id": tid, "entity_type": etype, "label": pname, "subtitle": "合同签约方", "meta": dict(row.get("props") or {})})
        edges.append(
            {
                "source": ctid,
                "target": tid,
                "rel_type": str(row.get("rel_type") or "SIGNED_WITH"),
                "label": "签约甲方" if etype == "Customer" else "签约分包方",
            }
        )

    for row in rc_owner_rows:
        rcid = f"risk_case:{row.get('case_uid')}"
        pname = str(row.get("person_name") or "")
        if not pname:
            continue
        peid = f"person:{pname}"
        add_node({"id": peid, "entity_type": "Person", "label": pname, "subtitle": "整改责任人", "meta": {"name": pname}})
        edges.append({"source": peid, "target": rcid, "rel_type": "OWNS_CASE", "label": "负责整改"})

    related_projects: List[Dict[str, Any]] = []
    for row in sibling_rows:
        opid = int(row["id"])
        vias = [str(v) for v in (row.get("shared_via") or []) if v]
        rel_info = {
            "id": opid,
            "project_code": row.get("project_code") or "未编号",
            "name": row.get("name") or f"项目#{opid}",
            "status": row.get("status") or "",
            "overall_alert_level": row.get("overall_alert_level") or "未知",
            "contract_amount": _safe_float(row.get("contract_amount")),
            "overdue_amount": _safe_float(row.get("overdue_amount")),
            "shared_via": vias,
        }
        related_projects.append(rel_info)
        rp_node_id = f"related_project:{opid}"
        add_node(
            {
                "id": rp_node_id,
                "entity_type": "RelatedProject",
                "label": rel_info["name"],
                "subtitle": f"{rel_info['project_code']} · {rel_info['overall_alert_level']}灯",
                "alert_level": rel_info["overall_alert_level"],
                "route_hash": f"#/projects/{opid}/overview",
                "meta": rel_info,
            }
        )
        for via in vias[:3]:
            if ":" in via:
                et, nm = via.split(":", 1)
                sid = f"{et.lower()}:{nm}"
                if sid in node_ids:
                    edges.append({"source": sid, "target": rp_node_id, "rel_type": "SHARED_PROJECT", "label": "关联项目"})

    return _assemble_network_response("neo4j_cypher", project_info, nodes, edges, related_projects)


def _finalize_cross_project_entities(
    source: str,
    entity_type: str,
    keyword: str,
    limit: int,
    raw_entries: List[Dict[str, Any]],
    fallback_reason: str = "",
) -> Dict[str, Any]:
    kw = (keyword or "").strip().lower()
    et = (entity_type or "").strip()
    filtered = []
    by_type: Dict[str, int] = defaultdict(int)
    high_risk_entities = 0

    for item in raw_entries:
        if int(item.get("project_count") or 0) < 2:
            continue
        if et and item.get("entity_type") != et:
            continue
        if kw and kw not in str(item.get("name") or "").lower():
            continue
        filtered.append(item)

    filtered.sort(
        key=lambda x: (
            -int(x.get("high_risk_count") or 0),
            -int(x.get("project_count") or 0),
            -float(x.get("total_overdue_amount") or 0.0),
            -float(x.get("total_contract_amount") or 0.0),
            str(x.get("name") or ""),
        )
    )
    for item in filtered:
        by_type[str(item["entity_type"])] += 1
        if int(item.get("high_risk_count") or 0) > 0:
            high_risk_entities += 1

    out: Dict[str, Any] = {
        "source": source,
        "filters": {"entity_type": et, "keyword": keyword or ""},
        "summary": {
            "total_shared_entities": len(filtered),
            "by_type": dict(by_type),
            "high_risk_entities": high_risk_entities,
        },
        "entities": filtered[:limit],
    }
    if fallback_reason:
        out["fallback_reason"] = fallback_reason
    return out


def query_cross_project_entity_links_sqlite(
    queries: AnalyticsQuery,
    entity_type: str = "",
    keyword: str = "",
    limit: int = 30,
    fallback_reason: str = "",
) -> Dict[str, Any]:
    """SQLite 降级/直出：发现跨 >=2 个项目的共享客户、分包/往来方、人员与分支机构。"""
    lim = max(1, min(100, int(limit or 30)))
    all_items = queries.list_projects()
    proj_meta: Dict[int, Dict[str, Any]] = {}
    for item in all_items:
        p = item["project"]
        m = item["metrics"]
        pid = int(p["id"])
        eac_reliable = bool(m.get("eac_reliable"))
        est_margin_reliable = bool(m.get("estimated_margin_reliable"))
        est_profit = _safe_float(m.get("estimated_gross_profit"))
        eac_var = _safe_float(m.get("eac_variance"))
        has_contract = bool(m.get("has_contract"))
        actual_cost = _safe_float(m.get("actual_cost"))
        contract_amt = _safe_float(m.get("contract_amount"))
        is_loss = (est_profit < 0 or eac_var > 0) if eac_reliable else (has_contract and actual_cost > contract_amt)
        proj_meta[pid] = {
            "id": pid,
            "project_code": p.get("project_code") or "未编号",
            "name": p["name"],
            "status": p.get("status") or "",
            "overall_alert_level": m.get("overall_alert_level") or "未知",
            "contract_amount": contract_amt,
            "overdue_amount": _safe_float((m.get("receivable") or {}).get("total_overdue_amount")),
            "estimated_margin_rate": _safe_float(m.get("estimated_margin_rate")) if est_margin_reliable else None,
            "is_loss": is_loss,
            "customer_name": _clean_name(p.get("customer_name")),
            "branch": _clean_name(p.get("branch")),
            "project_manager": _clean_name(p.get("project_manager")),
            "sales_owner": _clean_name(p.get("sales_owner")),
            "tech_owner": _clean_name(p.get("tech_owner")),
        }

    # (entity_type, name) -> {pid: set(roles)}
    bucket: Dict[Tuple[str, str], Dict[int, Set[str]]] = defaultdict(lambda: defaultdict(set))

    for pid, pm in proj_meta.items():
        if pm["customer_name"]:
            bucket[("Customer", pm["customer_name"])][pid].add("甲方客户")
        if pm["branch"]:
            bucket[("Branch", pm["branch"])][pid].add("所属分支")
        if pm["project_manager"]:
            bucket[("Person", pm["project_manager"])][pid].add("项目经理")
        if pm["sales_owner"]:
            bucket[("Person", pm["sales_owner"])][pid].add("销售负责人")
        if pm["tech_owner"]:
            bucket[("Person", pm["tech_owner"])][pid].add("技术负责人")

    with queries.db.read_session() as conn:
        for r in conn.execute("SELECT project_id, contract_type, counterparty FROM contracts").fetchall():
            pid = int(r["project_id"])
            if pid not in proj_meta:
                continue
            cp = _clean_name(r["counterparty"])
            if not cp:
                continue
            if str(r["contract_type"] or "") == "主合同":
                bucket[("Customer", cp)][pid].add("主合同甲方")
            else:
                bucket[("Vendor", cp)][pid].add("分包/采购合同方")

        for r in conn.execute(
            "SELECT DISTINCT project_id, counterparty FROM cost_and_cash_ledger "
            "WHERE is_voided = 0 AND entry_type NOT IN ('收入确认','回款到账','实际回款')"
        ).fetchall():
            pid = int(r["project_id"])
            if pid not in proj_meta:
                continue
            cp = _clean_name(r["counterparty"])
            if not cp or cp == proj_meta[pid]["customer_name"]:
                continue
            bucket[("Vendor", cp)][pid].add("往来支出方")

        for r in conn.execute("SELECT DISTINCT project_id, employee_name FROM timesheet_entries").fetchall():
            pid = int(r["project_id"])
            if pid not in proj_meta:
                continue
            emp = _clean_name(r["employee_name"])
            if emp:
                bucket[("Person", emp)][pid].add("参建人员")

        for r in conn.execute("SELECT DISTINCT project_id, employee_name FROM labor_allocations WHERE is_voided = 0").fetchall():
            pid = int(r["project_id"])
            if pid not in proj_meta:
                continue
            emp = _clean_name(r["employee_name"])
            if emp:
                bucket[("Person", emp)][pid].add("人工分摊人员")

        for r in conn.execute("SELECT DISTINCT project_id, owner FROM risk_cases").fetchall():
            pid = int(r["project_id"])
            if pid not in proj_meta:
                continue
            own = _clean_name(r["owner"])
            if own:
                bucket[("Person", own)][pid].add("风险整改责任人")

    raw_entries: List[Dict[str, Any]] = []
    for (etype, ename), pid_roles in bucket.items():
        if len(pid_roles) < 2:
            continue
        projects_list = []
        all_roles: Set[str] = set()
        high_risk = 0
        loss_cnt = 0
        total_contract = 0.0
        total_overdue = 0.0
        for pid, roles in sorted(pid_roles.items()):
            pm = proj_meta[pid]
            all_roles.update(roles)
            if pm["overall_alert_level"] in _HIGH_RISK_LEVELS:
                high_risk += 1
            if pm["is_loss"]:
                loss_cnt += 1
            total_contract += pm["contract_amount"]
            total_overdue += pm["overdue_amount"]
            projects_list.append(
                {
                    "id": pid,
                    "project_code": pm["project_code"],
                    "name": pm["name"],
                    "status": pm["status"],
                    "overall_alert_level": pm["overall_alert_level"],
                    "contract_amount": pm["contract_amount"],
                    "overdue_amount": pm["overdue_amount"],
                    "estimated_margin_rate": pm["estimated_margin_rate"],
                    "relation": " / ".join(sorted(roles)),
                }
            )
        raw_entries.append(
            {
                "entity_type": etype,
                "name": ename,
                "project_count": len(projects_list),
                "high_risk_count": high_risk,
                "loss_project_count": loss_cnt,
                "total_contract_amount": round(total_contract, 2),
                "total_overdue_amount": round(total_overdue, 2),
                "relation_roles": sorted(all_roles),
                "projects": projects_list,
            }
        )

    return _finalize_cross_project_entities(
        "sqlite_fallback",
        entity_type,
        keyword,
        lim,
        raw_entries,
        fallback_reason=fallback_reason,
    )


def query_cross_project_entity_links_neo4j(
    client: Neo4jClient,
    entity_type: str = "",
    keyword: str = "",
    limit: int = 30,
) -> Dict[str, Any]:
    """Neo4j Cypher 查询跨项目共享业务实体（Customer / Vendor / Person / Branch）。"""
    lim = max(1, min(100, int(limit or 30)))
    et = (entity_type or "").strip()
    if et and et not in _VALID_ENTITY_TYPES:
        et = ""

    rows = client.run_readonly_cypher(
        """
        MATCH (e)
        WHERE (e:Customer OR e:Vendor OR e:Person OR e:Branch)
          AND ($entity_type = '' OR $entity_type IN labels(e))
        OPTIONAL MATCH (p1:Project)-[r1:FOR_CUSTOMER|IN_BRANCH|MANAGED_BY|SALES_OWNED_BY|TECH_OWNED_BY|WORKED_ON|TRANSACTED_WITH]-(e)
        OPTIONAL MATCH (p2:Project)-[:HAS_CONTRACT]->(:Contract)-[r2:SIGNED_WITH|SIGNED_WITH_CUSTOMER]->(e)
        OPTIONAL MATCH (p3:Project)-[:HAS_RISK_CASE]->(:RiskCase)<-[r3:OWNS_CASE]-(e)
        WITH e,
             collect(DISTINCT CASE WHEN p1 IS NOT NULL THEN {id: p1.id, project_code: p1.project_code, name: p1.name, status: p1.status, overall_alert_level: p1.overall_alert_level, contract_amount: p1.contract_amount, overdue_amount: p1.overdue_amount, estimated_margin_rate: p1.estimated_margin_rate, is_loss: p1.is_loss, relation: type(r1)} END) +
             collect(DISTINCT CASE WHEN p2 IS NOT NULL THEN {id: p2.id, project_code: p2.project_code, name: p2.name, status: p2.status, overall_alert_level: p2.overall_alert_level, contract_amount: p2.contract_amount, overdue_amount: p2.overdue_amount, estimated_margin_rate: p2.estimated_margin_rate, is_loss: p2.is_loss, relation: type(r2)} END) +
             collect(DISTINCT CASE WHEN p3 IS NOT NULL THEN {id: p3.id, project_code: p3.project_code, name: p3.name, status: p3.status, overall_alert_level: p3.overall_alert_level, contract_amount: p3.contract_amount, overdue_amount: p3.overdue_amount, estimated_margin_rate: p3.estimated_margin_rate, is_loss: p3.is_loss, relation: type(r3)} END) AS raw_projs
        RETURN labels(e)[0] AS entity_type, e.name AS name, [x IN raw_projs WHERE x IS NOT NULL] AS raw_projs
        """,
        {"entity_type": et},
    )

    rel_cn = {
        "FOR_CUSTOMER": "甲方客户",
        "SIGNED_WITH_CUSTOMER": "主合同甲方",
        "IN_BRANCH": "所属分支",
        "MANAGED_BY": "项目经理",
        "SALES_OWNED_BY": "销售负责人",
        "TECH_OWNED_BY": "技术负责人",
        "WORKED_ON": "参建人员",
        "OWNS_CASE": "风险整改责任人",
        "SIGNED_WITH": "分包/采购合同方",
        "TRANSACTED_WITH": "往来支出方",
    }

    raw_entries: List[Dict[str, Any]] = []
    for row in rows:
        etype_r = str(row.get("entity_type") or "")
        ename = str(row.get("name") or "")
        by_pid: Dict[int, Dict[str, Any]] = {}
        roles_by_pid: Dict[int, Set[str]] = defaultdict(set)
        for rp in row.get("raw_projs") or []:
            if not rp or rp.get("id") is None:
                continue
            pid = int(rp["id"])
            by_pid[pid] = rp
            roles_by_pid[pid].add(rel_cn.get(str(rp.get("relation") or ""), str(rp.get("relation") or "")))
        if len(by_pid) < 2:
            continue
        projects_list = []
        all_roles: Set[str] = set()
        high_risk = 0
        loss_cnt = 0
        total_contract = 0.0
        total_overdue = 0.0
        for pid, rp in sorted(by_pid.items()):
            rset = roles_by_pid[pid]
            all_roles.update(rset)
            lvl = str(rp.get("overall_alert_level") or "未知")
            if lvl in _HIGH_RISK_LEVELS:
                high_risk += 1
            if rp.get("is_loss"):
                loss_cnt += 1
            camt = _safe_float(rp.get("contract_amount"))
            oamt = _safe_float(rp.get("overdue_amount"))
            total_contract += camt
            total_overdue += oamt
            projects_list.append(
                {
                    "id": pid,
                    "project_code": rp.get("project_code") or "未编号",
                    "name": rp.get("name") or f"项目#{pid}",
                    "status": rp.get("status") or "",
                    "overall_alert_level": lvl,
                    "contract_amount": camt,
                    "overdue_amount": oamt,
                    "estimated_margin_rate": _safe_float(rp.get("estimated_margin_rate")),
                    "relation": " / ".join(sorted(rset)),
                }
            )
        raw_entries.append(
            {
                "entity_type": etype_r,
                "name": ename,
                "project_count": len(projects_list),
                "high_risk_count": high_risk,
                "loss_project_count": loss_cnt,
                "total_contract_amount": round(total_contract, 2),
                "total_overdue_amount": round(total_overdue, 2),
                "relation_roles": sorted(all_roles),
                "projects": projects_list,
            }
        )

    return _finalize_cross_project_entities("neo4j_cypher", et, keyword, lim, raw_entries)


def query_project_evidence_chain_trace(
    db: Any,
    project_id: int,
    *,
    direction: str = "both",
) -> Dict[str, Any]:
    """P1.3/P1.4 正向（合同->交付/里程碑->验收/结算->开票->回款->变更->凭据/工时/纪要）与反向（异常->明细->原始凭据）穿透链路。"""
    pid = int(project_id)
    with db.read_session() as conn:
        proj = conn.execute(
            "SELECT id, project_code, name, customer_name, branch, business_type, project_manager, contract_amount, status "
            "FROM projects WHERE id = ?",
            (pid,),
        ).fetchone()
        if not proj:
            raise KeyError(f"项目 {pid} 不存在")
        proj_d = dict(proj)

        contracts = [
            dict(r)
            for r in conn.execute(
                "SELECT id, contract_no, contract_type, title, counterparty, amount, signed_date, status "
                "FROM contracts WHERE project_id = ? ORDER BY id ASC",
                (pid,),
            ).fetchall()
        ]
        bl = conn.execute(
            "SELECT milestones_json, payment_plan_json, total_target_cost FROM baseline_plans "
            "WHERE project_id = ? AND is_current = 1 ORDER BY version DESC LIMIT 1",
            (pid,),
        ).fetchone()
        milestones = json.loads(bl["milestones_json"]) if bl and bl["milestones_json"] else []
        payment_nodes = json.loads(bl["payment_plan_json"]) if bl and bl["payment_plan_json"] else []

        invoices = [
            dict(r)
            for r in conn.execute(
                "SELECT id, invoice_no, payment_milestone, invoice_date, amount, customer_flow_status "
                "FROM invoice_trackings WHERE project_id = ? AND is_voided = 0 ORDER BY invoice_date ASC, id ASC",
                (pid,),
            ).fetchall()
        ]
        ledgers = [
            dict(r)
            for r in conn.execute(
                "SELECT id, entry_type, category, amount, occurred_date, counterparty, voucher_no, payment_milestone, description "
                "FROM cost_and_cash_ledger WHERE project_id = ? AND is_voided = 0 ORDER BY occurred_date ASC, id ASC LIMIT 200",
                (pid,),
            ).fetchall()
        ]
        timesheets = [
            dict(r)
            for r in conn.execute(
                "SELECT id, employee_name, staff_type, work_date, hours, work_content, review_status, allocated_cost "
                "FROM timesheet_entries WHERE project_id = ? ORDER BY work_date DESC, id DESC LIMIT 100",
                (pid,),
            ).fetchall()
        ]
        evidences = [
            dict(r)
            for r in conn.execute(
                "SELECT id, stage_key, check_key, title, verification_status, evidence_date, note "
                "FROM evidence_items WHERE project_id = ? ORDER BY id DESC LIMIT 100",
                (pid,),
            ).fetchall()
        ]
        clues = [
            dict(r)
            for r in conn.execute(
                "SELECT id, clue_type, title, excerpt, review_status, created_at "
                "FROM extracted_clues WHERE project_id = ? ORDER BY id DESC LIMIT 100",
                (pid,),
            ).fetchall()
        ]
        changes = [
            dict(r)
            for r in conn.execute(
                "SELECT id, record_type, change_level, category, title, impact_budget_delta, impact_days_delta, approval_status, occurred_date "
                "FROM change_and_risk_records WHERE project_id = ? AND is_voided = 0 ORDER BY id DESC LIMIT 100",
                (pid,),
            ).fetchall()
        ]
        settlements = [
            dict(r)
            for r in conn.execute(
                "SELECT id, stage_name, settlement_period, submitted_amount, approved_amount, deducted_amount, settlement_date "
                "FROM process_settlements WHERE project_id = ? AND is_voided = 0 ORDER BY id ASC",
                (pid,),
            ).fetchall()
        ]
        all_links = [
            dict(r)
            for r in conn.execute(
                "SELECT id, src_type, src_id, rel_type, dst_type, dst_id, trust_state, relation_semantics, link_source, evidence_ref, note "
                "FROM entity_links WHERE project_id = ? ORDER BY id ASC",
                (pid,),
            ).fetchall()
        ]

    active_links = [lk for lk in all_links if str(lk.get("trust_state") or "") != "已明确驳回"]
    rejected_links = [lk for lk in all_links if str(lk.get("trust_state") or "") == "已明确驳回"]

    forward_chain = [
        {"stage": "合同签约", "count": len(contracts), "items": contracts[:20]},
        {"stage": "里程碑与交付", "count": len(milestones), "items": milestones[:20]},
        {"stage": "过程结算与验收", "count": len(settlements), "items": settlements[:20]},
        {"stage": "开票流转", "count": len(invoices), "items": invoices[:20]},
        {
            "stage": "回款到账",
            "count": sum(1 for lg in ledgers if lg.get("entry_type") in ("回款到账", "实际回款")),
            "items": [lg for lg in ledgers if lg.get("entry_type") in ("回款到账", "实际回款")][:20],
        },
        {"stage": "变更与风险", "count": len(changes), "items": changes[:20]},
        {"stage": "签认凭据与交付物", "count": len(evidences), "items": evidences[:20]},
        {"stage": "会议纪要与非结构化线索", "count": len(clues), "items": clues[:20]},
    ]
    backward_chain = [
        {
            "stage": "实际成本与资金支出明细",
            "count": sum(1 for lg in ledgers if lg.get("entry_type") in ("实际成本", "现金支出", "资金支出", "分包借款")),
            "items": [lg for lg in ledgers if lg.get("entry_type") in ("实际成本", "现金支出", "资金支出", "分包借款")][:30],
        },
        {"stage": "逐笔工时明细", "count": len(timesheets), "items": timesheets[:30]},
        {"stage": "合同与供应商依据", "count": len(contracts), "items": contracts[:20]},
        {"stage": "变更审批与签认凭据", "count": len(changes) + len(evidences), "items": (changes[:10] + evidences[:10])},
    ]

    out: Dict[str, Any] = {
        "project": proj_d,
        "direction": direction,
        "summary": {
            "contract_count": len(contracts),
            "milestone_count": len(milestones),
            "payment_node_count": len(payment_nodes),
            "invoice_count": len(invoices),
            "ledger_count": len(ledgers),
            "timesheet_count": len(timesheets),
            "evidence_item_count": len(evidences),
            "clue_count": len(clues),
            "change_count": len(changes),
            "active_link_count": len(active_links),
            "rejected_link_count": len(rejected_links),
        },
        "active_links": active_links,
        "rejected_links": rejected_links,
    }
    if direction in ("both", "forward"):
        out["forward_chain"] = forward_chain
    if direction in ("both", "backward"):
        out["backward_chain"] = backward_chain
    return out
