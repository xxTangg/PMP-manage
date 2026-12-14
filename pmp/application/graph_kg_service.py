"""语义对齐知识图谱服务：将制度本体与项目运行态数据同步至 Neo4j，并提供确定性 Cypher 归因查询。"""

from __future__ import annotations

import json
import threading
import time
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from pmp.application.analytics_query import AnalyticsQuery
from pmp.domain.ontology import build_ontology_catalog, load_ontology
from pmp.infra.neo4j_client import Neo4jClient, Neo4jError


POLICY_ATTACHMENTS: List[Dict[str, Any]] = [
    {"no": 1, "code": "附件1", "name": "关键风险控制表", "summary": "控制点、风险点、控制主体"},
    {"no": 2, "code": "附件2", "name": "销售项目管理流程图", "summary": "跨部门项目管理泳道流程"},
    {"no": 3, "code": "附件3", "name": "商机立项审批单", "summary": "商机基本信息与前期评估"},
    {"no": 4, "code": "附件4", "name": "项目立项申请单", "summary": "项目基本信息、预计收入成本、审批"},
    {"no": 5, "code": "附件5", "name": "项目预算编制清单", "summary": "成本科目与总预算"},
    {"no": 6, "code": "附件6", "name": "项目里程碑", "summary": "计划阶段、日期、计划人天"},
    {"no": 7, "code": "附件7", "name": "项目整体实施策划方案", "summary": "范围、资源、采购、收支、进度、质量和风险计划"},
    {"no": 8, "code": "附件8", "name": "项目成本计划表", "summary": "目标成本与分期成本安排"},
    {"no": 9, "code": "附件9", "name": "自有/劳务外包人工成本分摊明细表", "summary": "人工成本、分摊比例和金额"},
    {"no": 10, "code": "附件10", "name": "项目变更申请单", "summary": "变更原因、金额/工期调整、签批"},
    {"no": 11, "code": "附件11", "name": "项目进度台账", "summary": "任务、实际进展、偏差及责任人"},
    {"no": 12, "code": "附件12", "name": "项目工时台账", "summary": "人员、工作内容、工时和审核"},
    {"no": 13, "code": "附件13", "name": "项目成本台账", "summary": "本期计划、本期实际、累计实际"},
    {"no": 14, "code": "附件14", "name": "项目收入台账", "summary": "里程碑、收入确认及累计确认"},
    {"no": 15, "code": "附件15", "name": "项目资金收支台账", "summary": "回款节点、计划时间、实际到账、账龄"},
    {"no": 16, "code": "附件16", "name": "过程结算台账", "summary": "结算申报、审核金额和审减"},
    {"no": 17, "code": "附件17", "name": "项目成本决算报告", "summary": "最终成本、利润、偏差原因及审批"},
    {"no": 18, "code": "附件18", "name": "项目风险控制跟踪管控记录表", "summary": "风险等级、责任、措施、完成时间、管控结果"},
    {"no": 19, "code": "附件19", "name": "项目满意度反馈表", "summary": "客户评价与得分"},
    {"no": 20, "code": "附件20", "name": "项目突发事件情况记录表", "summary": "突发事件和处置情况"},
]


def _cost_category_activity(category: str) -> str:
    text = category or ""
    if "自有" in text or "人工" in text:
        return "PM.05.05"
    if "外协" in text or "分包" in text:
        return "PM.04.06"
    return "PM.06.04"


def _event_activity(ev: Dict[str, Any]) -> str:
    record_type = str(ev.get("record_type") or "")
    category = str(ev.get("category") or "")
    alert = str(ev.get("alert_level") or "")
    status = str(ev.get("approval_status") or "")
    if "变更" in record_type:
        if status in ("已批准", "已生效", "已升版"):
            return "PM.02.06"
        return "PM.02.02"
    if category == "回款风险":
        return "PM.08.08"
    if category == "进度风险":
        return "PM.03.08"
    if alert == "红":
        return "PM.07.06"
    if alert == "橙":
        return "PM.07.05"
    return "PM.07.02"


def _table_to_entry_route(project_id: int, table: str) -> Tuple[str, str]:
    tbl = (table or "").strip()
    if tbl in ("timesheet_entries", "labor_allocations"):
        return ("#/imports/timesheet", "数据中心 · 工时与分摊")
    if tbl in ("cost_and_cash_ledger", "process_settlements", "invoice_trackings"):
        return (f"#/projects/{project_id}/ledger", "项目详情 · 经营账")
    if tbl == "evidence_items":
        return (f"#/projects/{project_id}/process", "项目详情 · 流程与进度")
    if tbl == "change_and_risk_records":
        return (f"#/projects/{project_id}/issues", "项目详情 · 问题与整改")
    if tbl == "settlement_and_closeout":
        return (f"#/projects/{project_id}/settlement", "项目详情 · 验收与决算")
    return (f"#/projects/{project_id}/overview", "项目详情 · 项目概况")


class GraphKGService:
    """管理 Neo4j 知识图谱全量同步与参数化只读 Cypher 归因查询。"""

    def __init__(self, queries: AnalyticsQuery, client: Optional[Neo4jClient] = None) -> None:
        self.queries = queries
        self.client = client or Neo4jClient()
        self._sync_lock = threading.Lock()
        self._last_sync_at: str = ""
        self._last_sync_mode: str = ""
        self._last_sync_error: str = ""
        self._pending_sync: bool = False

    def get_status(self) -> Dict[str, Any]:
        """返回 Neo4j 连通状态、同步元数据及各标签节点/关系数量统计。"""
        sync_meta = {
            "last_sync_at": self._last_sync_at,
            "last_sync_mode": self._last_sync_mode,
            "last_sync_error": self._last_sync_error,
            "pending_sync": self._pending_sync,
        }
        info = self.client.ping()
        if not info.get("connected"):
            return {
                **info,
                "sync_meta": sync_meta,
                "node_counts": {},
                "total_nodes": 0,
                "total_relationships": 0,
            }
        label_rows = self.client.run_readonly_cypher(
            "MATCH (n) UNWIND labels(n) AS label RETURN label, count(*) AS cnt ORDER BY cnt DESC"
        )
        rel_rows = self.client.run_readonly_cypher(
            "MATCH ()-[r]->() RETURN count(r) AS cnt"
        )
        node_counts = {str(r["label"]): int(r["cnt"] or 0) for r in label_rows}
        total_rels = int(rel_rows[0]["cnt"] or 0) if rel_rows else 0
        return {
            **info,
            "sync_meta": sync_meta,
            "node_counts": node_counts,
            "total_nodes": sum(node_counts.values()),
            "total_relationships": total_rels,
        }

    def build_sync_payload(self) -> Dict[str, Any]:
        """构造设计态本体 + 20 附件/字段映射 + 运行态项目数据的全量语义对齐图谱载荷。"""
        ontology = load_ontology()
        catalog = build_ontology_catalog(ontology)
        concept_bindings = ontology.bindings.get("conceptBindings", {})
        evidence_checks = ontology.bindings.get("evidenceChecks", [])

        processes: List[Dict[str, Any]] = []
        activities: List[Dict[str, Any]] = []
        roles_set = set()
        role_owns: List[Dict[str, str]] = []
        role_co_owns: List[Dict[str, str]] = []
        activity_inputs: List[Dict[str, str]] = []
        activity_outputs: List[Dict[str, str]] = []
        activity_rules: List[Dict[str, str]] = []
        routes: List[Dict[str, str]] = []
        activity_handoffs: List[Dict[str, str]] = []

        for proc in catalog.get("processes", []):
            pid = proc["id"]
            pname = proc["name"]
            processes.append(
                {
                    "id": pid,
                    "name": pname,
                    "version": proc.get("version", "v1"),
                    "step_count": int(proc.get("step_count") or 0),
                    "route_count": int(proc.get("route_count") or 0),
                }
            )
            for step in proc.get("nodes", []):
                code = step["code"]
                primary_role = step.get("primary_role") or "未指定角色"
                co_roles = list(step.get("co_roles") or [])
                activities.append(
                    {
                        "code": code,
                        "name": step["name"],
                        "process_id": pid,
                        "process_name": pname,
                        "primary_role": primary_role,
                        "co_roles": co_roles,
                        "trigger": step.get("trigger") or "",
                        "outcome": step.get("outcome") or "",
                    }
                )
                roles_set.add(primary_role)
                role_owns.append({"role": primary_role, "activity": code})
                for cr in co_roles:
                    roles_set.add(cr)
                    role_co_owns.append({"role": cr, "activity": code})
                for inp in step.get("inputs", []):
                    activity_inputs.append({"activity": code, "object_id": inp["id"]})
                for out in step.get("outputs", []):
                    activity_outputs.append({"activity": code, "object_id": out["id"]})
                for rid in step.get("rule_ids", []):
                    activity_rules.append({"activity": code, "rule_id": rid})
            for rt in proc.get("routes", []):
                routes.append(
                    {
                        "source": rt["source"],
                        "target": rt["target"],
                        "kind": rt.get("kind") or "advance",
                        "condition": rt.get("condition") or "",
                    }
                )
            for eh in proc.get("external_handoffs", []):
                if eh.get("activity") and eh.get("target_model_id"):
                    activity_handoffs.append(
                        {
                            "source_activity": eh["activity"],
                            "target_process_id": eh["target_model_id"],
                            "condition": eh.get("condition") or "",
                        }
                    )

        object_types: List[Dict[str, Any]] = []
        object_rules: List[Dict[str, str]] = []
        for obj in catalog.get("objects", []):
            object_types.append(
                {
                    "id": obj["id"],
                    "name": obj["name"],
                    "primary_table": obj.get("primary_table") or "",
                    "field_count": len(obj.get("fields") or []),
                    "degree": int(obj.get("degree") or 0),
                }
            )
            for rid in obj.get("rule_ids", []):
                object_rules.append({"object_id": obj["id"], "rule_id": rid})

        object_rels = [
            {
                "source": r["source"],
                "target": r["target"],
                "type": r.get("type") or "RELATED_TO",
            }
            for r in catalog.get("relationships", [])
        ]

        rules = [
            {
                "id": r["id"],
                "name": r["name"],
                "expression": r.get("expression") or "",
                "citation": r.get("citation") or "",
                "mandatory": bool(r.get("mandatory", True)),
                "executable": bool(r.get("executable", False)),
                "is_warning": bool(r.get("is_warning", False)),
            }
            for r in catalog.get("rules", [])
        ]

        process_handoffs = [
            {
                "source_process_id": h["source_model_id"],
                "target_process_id": h["target_model_id"],
                "kind": h.get("kind") or "DATA_FLOW",
                "condition": h.get("condition") or "",
                "bound": bool(h.get("bound", False)),
                "required": bool(h.get("required", False)),
                "payload": "、".join(h.get("payload") or []),
            }
            for h in catalog.get("handoffs", [])
        ]

        # 20 附件 + 数据库表/字段映射
        attachments = list(POLICY_ATTACHMENTS)
        att_obj_pairs = set()
        act_att_pairs = set()
        activity_attachments: List[Dict[str, Any]] = []
        for ck in evidence_checks:
            att_no = ck.get("attachment")
            if not att_no:
                continue
            att_no_int = int(att_no)
            oid = str(ck.get("objectId") or "")
            act_code = str(ck.get("activity") or "")
            title = str(ck.get("title") or "")
            if oid and oid in ontology.objects:
                att_obj_pairs.add((att_no_int, oid))
            if act_code and (act_code, att_no_int) not in act_att_pairs:
                act_att_pairs.add((act_code, att_no_int))
                activity_attachments.append(
                    {
                        "activity": act_code,
                        "attachment_no": att_no_int,
                        "check_title": title,
                    }
                )
        for obj_id, obj_meta in ontology.objects.items():
            if "制度" in obj_meta.get("name", ""):
                att_obj_pairs.add((1, obj_id))
                att_obj_pairs.add((2, obj_id))
        attachment_objects = [
            {"attachment_no": no, "object_id": oid} for no, oid in sorted(att_obj_pairs)
        ]

        db_tables_set = set()
        field_bindings: List[Dict[str, Any]] = []
        for oid, obj_meta in ontology.objects.items():
            obj_name = obj_meta.get("name") or oid
            field_defs = {
                f["key"]: f for f in (obj_meta.get("fields") or []) if isinstance(f, dict) and f.get("key")
            }
            entry = concept_bindings.get(oid) or {}
            for src in entry.get("sources", ()):
                table = str(src.get("table") or "").strip()
                if not table:
                    continue
                db_tables_set.add(table)
                where_filter = (
                    json.dumps(src["where"], ensure_ascii=False) if src.get("where") else ""
                )
                for sem_field, raw_col in (src.get("fields") or {}).items():
                    if isinstance(raw_col, dict) and "value" in raw_col:
                        col_str = f"const:{raw_col['value']}"
                        is_const = True
                    else:
                        col_str = str(raw_col)
                        is_const = False
                    fdef = field_defs.get(sem_field, {})
                    field_bindings.append(
                        {
                            "uid": f"{table}:{col_str}:{oid}:{sem_field}",
                            "table": table,
                            "column": col_str,
                            "is_constant": is_const,
                            "object_id": oid,
                            "object_name": obj_name,
                            "semantic_field": str(sem_field),
                            "field_type": str(fdef.get("type") or "string"),
                            "required": bool(fdef.get("required", False)),
                            "where_filter": where_filter,
                        }
                    )
        db_tables = [{"name": t} for t in sorted(db_tables_set)]

        # 运行态：遍历所有项目并映射到本体节点与规则
        projects: List[Dict[str, Any]] = []
        stages: List[Dict[str, Any]] = []
        rule_alerts: List[Dict[str, Any]] = []
        cost_items: List[Dict[str, Any]] = []
        events: List[Dict[str, Any]] = []
        field_gaps: List[Dict[str, Any]] = []

        for item in self.queries.list_projects():
            pid = int(item["project"]["id"])
            part = self._build_project_runtime_rows(pid, ontology=ontology)
            projects.extend(part["projects"])
            stages.extend(part["stages"])
            rule_alerts.extend(part["rule_alerts"])
            cost_items.extend(part["cost_items"])
            events.extend(part["events"])
            field_gaps.extend(part.get("field_gaps", []))

        return {
            "processes": processes,
            "activities": activities,
            "roles": [{"name": r} for r in sorted(roles_set)],
            "object_types": object_types,
            "rules": rules,
            "routes": routes,
            "activity_handoffs": activity_handoffs,
            "process_handoffs": process_handoffs,
            "role_owns": role_owns,
            "role_co_owns": role_co_owns,
            "activity_inputs": activity_inputs,
            "activity_outputs": activity_outputs,
            "activity_rules": activity_rules,
            "object_rules": object_rules,
            "object_rels": object_rels,
            "attachments": attachments,
            "attachment_objects": attachment_objects,
            "activity_attachments": activity_attachments,
            "db_tables": db_tables,
            "field_bindings": field_bindings,
            "projects": projects,
            "stages": stages,
            "rule_alerts": rule_alerts,
            "cost_items": cost_items,
            "events": events,
            "field_gaps": field_gaps,
        }

    def _compute_project_field_gaps(
        self, pid: int, detail: Dict[str, Any], ontology: Any = None
    ) -> List[Dict[str, Any]]:
        """基于 FieldBinding、SLA 时限与证据缺口扫描单项目未填/超时字段缺口。"""
        if ontology is None:
            ontology = load_ontology()
        concept_bindings = ontology.bindings.get("conceptBindings", {})
        evidence_checks = ontology.bindings.get("evidenceChecks", [])
        lc = detail.get("process_lifecycle") or {}

        raw_as_of = str(lc.get("as_of_date") or "")
        try:
            as_of = date.fromisoformat(raw_as_of[:10]) if raw_as_of else date.today()
        except ValueError:
            as_of = date.today()

        stage_by_code: Dict[str, Dict[str, Any]] = {
            str(s.get("key") or ""): s for s in (lc.get("stages") or []) if s.get("key")
        }

        att_by_obj: Dict[str, set] = {}
        att_by_act: Dict[str, set] = {}
        for ck in evidence_checks:
            att_no = ck.get("attachment")
            if not att_no:
                continue
            no_int = int(att_no)
            oid = str(ck.get("objectId") or "")
            act = str(ck.get("activity") or "")
            if oid:
                att_by_obj.setdefault(oid, set()).add(no_int)
            if act:
                att_by_act.setdefault(act, set()).add(no_int)

        fields_by_obj: Dict[str, List[Dict[str, Any]]] = {}
        field_by_obj_sem: Dict[Tuple[str, str], Dict[str, Any]] = {}
        obj_by_name: Dict[str, str] = {}
        for oid, obj_meta in ontology.objects.items():
            oname = str(obj_meta.get("name") or oid)
            obj_by_name[oname] = oid
            fdefs = {
                f["key"]: f for f in (obj_meta.get("fields") or []) if isinstance(f, dict) and f.get("key")
            }
            entry = concept_bindings.get(oid) or {}
            for src in entry.get("sources", ()):
                table = str(src.get("table") or "").strip()
                if not table:
                    continue
                for sem_field, raw_col in (src.get("fields") or {}).items():
                    if isinstance(raw_col, dict) and "value" in raw_col:
                        col_str = f"const:{raw_col['value']}"
                        is_const = True
                    else:
                        col_str = str(raw_col)
                        is_const = False
                    fdef = fdefs.get(sem_field, {})
                    finfo = {
                        "uid": f"{table}:{col_str}:{oid}:{sem_field}",
                        "table": table,
                        "column": col_str,
                        "semantic_field": str(sem_field),
                        "required": bool(fdef.get("required", False)),
                        "is_constant": is_const,
                    }
                    fields_by_obj.setdefault(oid, []).append(finfo)
                    field_by_obj_sem.setdefault((oid, str(sem_field)), finfo)

        producer_by_obj: Dict[str, str] = {}
        for st in lc.get("stages") or []:
            scode = str(st.get("key") or "")
            if not scode:
                continue
            for out_oid in st.get("output_concepts") or []:
                producer_by_obj.setdefault(str(out_oid), scode)

        def pick_primary_field(oid: str) -> Optional[Dict[str, Any]]:
            cands = [f for f in fields_by_obj.get(oid, []) if not f["is_constant"]]
            if not cands:
                cands = fields_by_obj.get(oid, [])
            req_cands = [f for f in cands if f["required"]]
            return req_cands[0] if req_cands else (cands[0] if cands else None)

        gaps: List[Dict[str, Any]] = []
        seen_uids: set = set()

        def append_gap(row: Dict[str, Any]) -> None:
            uid = row["uid"]
            if uid in seen_uids:
                return
            seen_uids.add(uid)
            gaps.append(row)

        # (A) overdue_sla：时限告警节点（支持计算超期天数）
        for idx, a in enumerate(lc.get("sla_alerts") or []):
            act_code = str(a.get("stage_key") or "")
            stage = stage_by_code.get(act_code, {})
            owner_role = str(stage.get("owner_role") or "项目经理")
            due_str = str(a.get("due_date") or "")
            overdue_days = 0
            if due_str:
                try:
                    overdue_days = max(0, (as_of - date.fromisoformat(due_str[:10])).days)
                except ValueError:
                    overdue_days = 0

            oid = ""
            for cand_oid in list(stage.get("output_concepts") or []) + list(stage.get("input_concepts") or []):
                if cand_oid in fields_by_obj:
                    oid = str(cand_oid)
                    break
            oname = str((ontology.objects.get(oid) or {}).get("name") or "") if oid else ""
            pf = pick_primary_field(oid) if oid else None
            table = pf["table"] if pf else ("timesheet_entries" if act_code == "PM.05.02" else ("labor_allocations" if act_code == "PM.05.05" else ""))
            column = pf["column"] if pf else ""
            sem_field = pf["semantic_field"] if pf else ""
            field_uid = pf["uid"] if pf else ""
            atts = sorted(att_by_act.get(act_code, set()) | att_by_obj.get(oid, set()))
            entry_hash, entry_label = _table_to_entry_route(pid, table)
            raw_key = str(a.get("sla_key") or a.get("check_key") or idx)
            append_gap(
                {
                    "uid": f"{pid}:gap:sla:{act_code}:{raw_key}",
                    "project_id": pid,
                    "activity_code": act_code,
                    "stage_uid": f"{pid}:{act_code}" if act_code else "",
                    "owner_role": owner_role,
                    "gap_type": "overdue_sla",
                    "severity": "高" if (overdue_days >= 15 or a.get("alert_level") in ("红", "橙")) else "中",
                    "is_overdue": True,
                    "overdue_days": overdue_days,
                    "due_date": due_str,
                    "title": str(a.get("title") or "超期未填报项"),
                    "fact": str(a.get("fact") or ""),
                    "policy_clause": str(a.get("policy_clause") or ""),
                    "object_id": oid,
                    "object_name": oname,
                    "table": table,
                    "column": column,
                    "semantic_field": sem_field,
                    "field_uid": field_uid,
                    "attachment_nos": atts,
                    "entry_hash": entry_hash,
                    "entry_label": entry_label,
                }
            )

        # (B) missing_record：已进入/相关环节缺少必要表单记录
        for idx, g in enumerate(lc.get("evidence_gaps") or []):
            act_code = str(g.get("stage_key") or "")
            stage = stage_by_code.get(act_code, {})
            owner_role = str(stage.get("owner_role") or "项目经理")
            ck = str(g.get("check_key") or "")
            oid = ck.split(":", 1)[1] if ck.startswith("input:") and ":" in ck else ""
            if oid and oid not in ontology.objects:
                oid = ""
            if not oid:
                oid = obj_by_name.get(str(g.get("title") or ""), "")
            oname = str((ontology.objects.get(oid) or {}).get("name") or g.get("title") or "")
            pf = pick_primary_field(oid) if oid else None
            table = pf["table"] if pf else ""
            column = pf["column"] if pf else ""
            sem_field = pf["semantic_field"] if pf else ""
            field_uid = pf["uid"] if pf else ""
            atts = sorted(att_by_act.get(act_code, set()) | att_by_obj.get(oid, set()))
            entry_hash, entry_label = _table_to_entry_route(pid, table)
            raw_key = str(g.get("gap_key") or ck or idx)
            append_gap(
                {
                    "uid": f"{pid}:gap:rec:{act_code}:{raw_key}",
                    "project_id": pid,
                    "activity_code": act_code,
                    "stage_uid": f"{pid}:{act_code}" if act_code else "",
                    "owner_role": owner_role,
                    "gap_type": "missing_record",
                    "severity": "中",
                    "is_overdue": False,
                    "overdue_days": 0,
                    "due_date": "",
                    "title": f"缺少「{oname or g.get('title') or '记录'}」",
                    "fact": str(g.get("fact") or ""),
                    "policy_clause": str(g.get("policy_clause") or ""),
                    "object_id": oid,
                    "object_name": oname,
                    "table": table,
                    "column": column,
                    "semantic_field": sem_field,
                    "field_uid": field_uid,
                    "attachment_nos": atts,
                    "entry_hash": entry_hash,
                    "entry_label": entry_label,
                }
            )

        # (C) empty_required_field：已开展环节对应的已实例化对象中必填字段为空
        for obj_inst in lc.get("objects") or []:
            oid = str(obj_inst.get("canonical_id") or "")
            if not oid or oid not in ontology.objects:
                continue
            obj_meta = ontology.objects[oid]
            oname = str(obj_meta.get("name") or obj_inst.get("object") or oid)
            act_code = producer_by_obj.get(oid, "")
            stage = stage_by_code.get(act_code, {})
            if not act_code or not stage or stage.get("color") == "gray":
                continue
            owner_role = str(stage.get("owner_role") or "项目经理")
            values = obj_inst.get("fields") or {}
            src_info = obj_inst.get("source") or {}
            for fdef in obj_meta.get("fields") or []:
                if not isinstance(fdef, dict) or not fdef.get("required"):
                    continue
                fkey = str(fdef.get("key") or "")
                if not fkey:
                    continue
                val = values.get(fkey)
                is_empty = val is None or (isinstance(val, str) and val.strip() == "")
                if not is_empty:
                    continue
                finfo = field_by_obj_sem.get((oid, fkey))
                table = finfo["table"] if finfo else str(src_info.get("table") or "")
                column = finfo["column"] if finfo else ""
                field_uid = finfo["uid"] if finfo else ""
                atts = sorted(att_by_act.get(act_code, set()) | att_by_obj.get(oid, set()))
                entry_hash, entry_label = _table_to_entry_route(pid, table)
                append_gap(
                    {
                        "uid": f"{pid}:gap:fld:{act_code}:{oid}:{fkey}",
                        "project_id": pid,
                        "activity_code": act_code,
                        "stage_uid": f"{pid}:{act_code}",
                        "owner_role": owner_role,
                        "gap_type": "empty_required_field",
                        "severity": "中",
                        "is_overdue": False,
                        "overdue_days": 0,
                        "due_date": "",
                        "title": f"{oname} 必填字段「{fkey}」为空",
                        "fact": f"活动 {act_code}（{stage.get('name') or ''}）已开展，但 {oname}.{fkey}（{table}.{column or fkey}）未填值。",
                        "policy_clause": "对象必填字段校验",
                        "object_id": oid,
                        "object_name": oname,
                        "table": table,
                        "column": column,
                        "semantic_field": fkey,
                        "field_uid": field_uid,
                        "attachment_nos": atts,
                        "entry_hash": entry_hash,
                        "entry_label": entry_label,
                    }
                )

        return gaps

    def _build_project_runtime_rows(
        self, project_id: int, ontology: Any = None
    ) -> Dict[str, List[Dict[str, Any]]]:
        """提取单个项目的运行态节点与语义对齐关系载荷。"""
        pid = int(project_id)
        detail = self.queries.get_project_detail(pid)
        p = detail["project"]
        m = detail["metrics"]
        lc = detail["process_lifecycle"]
        rec = m.get("receivable") or {}

        est_profit = float(m.get("estimated_gross_profit") or 0.0)
        eac_var = float(m.get("eac_variance") or 0.0)
        projects = [
            {
                "id": pid,
                "project_code": p.get("project_code") or "未编号",
                "name": p["name"],
                "branch": p.get("branch") or "",
                "business_type": p.get("business_type") or "",
                "scale_level": p.get("scale_level") or "",
                "status": p.get("status") or "",
                "project_manager": p.get("project_manager") or "",
                "customer_name": p.get("customer_name") or "",
                "contract_amount": float(m.get("contract_amount") or 0.0),
                "target_cost": float(m.get("target_cost") or 0.0),
                "actual_cost": float(m.get("actual_cost") or 0.0),
                "eac_cost": float(m.get("eac_cost") or 0.0),
                "eac_overrun_amount": round(eac_var, 2),
                "eac_overrun_pct": float(m.get("eac_overrun_pct") or 0.0),
                "estimated_gross_profit": round(est_profit, 2),
                "estimated_margin_rate": float(m.get("estimated_margin_rate") or 0.0),
                "target_margin_rate": float(m.get("target_margin_rate") or 0.0),
                "received_amount": float(m.get("received_amount") or 0.0),
                "overdue_amount": float(rec.get("total_overdue_amount") or 0.0),
                "max_overdue_months": float(rec.get("max_overdue_months") or 0.0),
                "net_cash_flow": float(m.get("net_cash_flow") or 0.0),
                "overall_alert_level": m.get("overall_alert_level") or "未知",
                "top_overrun_category": m.get("top_overrun_category") or "",
                "is_loss": est_profit < 0 or eac_var > 0,
            }
        ]

        stages = [
            {
                "uid": f"{pid}:{s['key']}",
                "project_id": pid,
                "activity_code": s["key"],
                "name": s["name"],
                "process_name": s.get("process_name") or "",
                "state": s.get("state") or "",
                "status": s.get("status") or "",
                "color": s.get("color") or "",
                "owner_role": s.get("owner_role") or "",
                "missing_count": int(s.get("missing_count") or 0),
                "inversion_count": int(s.get("inversion_count") or 0),
            }
            for s in lc.get("stages", [])
        ]

        combined_alerts: List[Dict[str, Any]] = []
        for a in lc.get("rule_alerts", []):
            combined_alerts.append(a)
        for a in lc.get("sla_alerts", []):
            combined_alerts.append(a)
        for a in lc.get("inversions", []):
            combined_alerts.append(a)

        rule_alerts: List[Dict[str, Any]] = []
        for idx, a in enumerate(combined_alerts):
            stage_key = str(a.get("stage_key") or "")
            rule_id = str(a.get("rule_id") or "")
            raw_key = str(a.get("rule_key") or a.get("sla_key") or a.get("inversion_key") or idx)
            rule_alerts.append(
                {
                    "uid": f"{pid}:{idx}:{raw_key}",
                    "project_id": pid,
                    "activity_code": stage_key,
                    "stage_uid": f"{pid}:{stage_key}" if stage_key else "",
                    "rule_id": rule_id,
                    "title": a.get("title") or "",
                    "fact": a.get("fact") or "",
                    "policy_clause": a.get("policy_clause") or "",
                    "risk_kind": a.get("risk_kind") or "规则预警",
                    "alert_level": a.get("alert_level") or "黄",
                    "compile_status": a.get("compile_status") or "",
                }
            )

        cost_items: List[Dict[str, Any]] = []
        for idx, cv in enumerate(m.get("cost_structure_variance") or []):
            cat = str(cv.get("category") or "")
            cost_items.append(
                {
                    "uid": f"{pid}:cost:{cv.get('code') or idx}",
                    "project_id": pid,
                    "code": str(cv.get("code") or ""),
                    "group": str(cv.get("group") or ""),
                    "category": cat,
                    "budget": float(cv.get("budget") or 0.0),
                    "actual": float(cv.get("actual") or 0.0),
                    "variance": float(cv.get("variance") or 0.0),
                    "variance_pct": float(cv.get("variance_pct") or 0.0),
                    "is_overrun": bool(cv.get("is_overrun", False)),
                    "budget_missing": bool(cv.get("budget_missing", False)),
                    "activity_code": _cost_category_activity(cat),
                }
            )

        events: List[Dict[str, Any]] = []
        for idx, ev in enumerate(detail.get("changes_and_risks") or []):
            events.append(
                {
                    "uid": f"{pid}:ev:{ev.get('id') or idx}",
                    "project_id": pid,
                    "record_type": str(ev.get("record_type") or ""),
                    "change_level": str(ev.get("change_level") or ""),
                    "category": str(ev.get("category") or ""),
                    "title": str(ev.get("title") or ""),
                    "description": str(ev.get("description") or ""),
                    "impact_budget_delta": float(ev.get("impact_budget_delta") or 0.0),
                    "impact_days_delta": int(ev.get("impact_days_delta") or 0),
                    "alert_level": str(ev.get("alert_level") or ""),
                    "approval_status": str(ev.get("approval_status") or ""),
                    "rectification_plan": str(ev.get("rectification_plan") or ""),
                    "owner": str(ev.get("owner") or ""),
                    "due_date": str(ev.get("due_date") or ""),
                    "activity_code": _event_activity(ev),
                }
            )

        field_gaps = self._compute_project_field_gaps(pid, detail, ontology=ontology)

        return {
            "projects": projects,
            "stages": stages,
            "rule_alerts": rule_alerts,
            "cost_items": cost_items,
            "events": events,
            "field_gaps": field_gaps,
        }

    @staticmethod
    def _build_runtime_stmts(runtime_rows: Dict[str, List[Dict[str, Any]]]) -> List[Tuple[str, Dict[str, Any]]]:
        """构造写入运行态项目子图的批量 Cypher 语句列表。"""
        stmts: List[Tuple[str, Dict[str, Any]]] = []
        if runtime_rows["projects"]:
            stmts.append(
                (
                    """
                    UNWIND $rows AS r
                    CREATE (:Project {
                        id: r.id, project_code: r.project_code, name: r.name, branch: r.branch,
                        business_type: r.business_type, scale_level: r.scale_level, status: r.status,
                        project_manager: r.project_manager, customer_name: r.customer_name,
                        contract_amount: r.contract_amount, target_cost: r.target_cost, actual_cost: r.actual_cost,
                        eac_cost: r.eac_cost, eac_overrun_amount: r.eac_overrun_amount, eac_overrun_pct: r.eac_overrun_pct,
                        estimated_gross_profit: r.estimated_gross_profit, estimated_margin_rate: r.estimated_margin_rate,
                        target_margin_rate: r.target_margin_rate, received_amount: r.received_amount,
                        overdue_amount: r.overdue_amount, max_overdue_months: r.max_overdue_months,
                        net_cash_flow: r.net_cash_flow, overall_alert_level: r.overall_alert_level,
                        top_overrun_category: r.top_overrun_category, is_loss: r.is_loss
                    })
                    """,
                    {"rows": runtime_rows["projects"]},
                )
            )
        if runtime_rows["stages"]:
            stmts.append(
                (
                    """
                    UNWIND $rows AS r
                    CREATE (:StageExecution {
                        uid: r.uid, project_id: r.project_id, activity_code: r.activity_code,
                        name: r.name, process_name: r.process_name, state: r.state, status: r.status,
                        color: r.color, owner_role: r.owner_role,
                        missing_count: r.missing_count, inversion_count: r.inversion_count
                    })
                    """,
                    {"rows": runtime_rows["stages"]},
                )
            )
            stmts.append(
                (
                    """
                    UNWIND $rows AS r
                    MATCH (p:Project {id: r.project_id}), (s:StageExecution {uid: r.uid}), (a:Activity {code: r.activity_code})
                    CREATE (p)-[:EXECUTES_STAGE]->(s)-[:INSTANCE_OF]->(a)
                    """,
                    {"rows": runtime_rows["stages"]},
                )
            )
        if runtime_rows["rule_alerts"]:
            stmts.append(
                (
                    """
                    UNWIND $rows AS r
                    CREATE (:RuleEvaluation {
                        uid: r.uid, project_id: r.project_id, activity_code: r.activity_code,
                        rule_id: r.rule_id, title: r.title, fact: r.fact, policy_clause: r.policy_clause,
                        risk_kind: r.risk_kind, alert_level: r.alert_level, compile_status: r.compile_status
                    })
                    """,
                    {"rows": runtime_rows["rule_alerts"]},
                )
            )
            stmts.append(
                (
                    """
                    UNWIND $rows AS r
                    MATCH (p:Project {id: r.project_id}), (al:RuleEvaluation {uid: r.uid})
                    CREATE (p)-[:HAS_RULE_ALERT]->(al)
                    """,
                    {"rows": runtime_rows["rule_alerts"]},
                )
            )
            with_stage = [r for r in runtime_rows["rule_alerts"] if r.get("stage_uid")]
            if with_stage:
                stmts.append(
                    (
                        """
                        UNWIND $rows AS r
                        MATCH (s:StageExecution {uid: r.stage_uid}), (al:RuleEvaluation {uid: r.uid}), (a:Activity {code: r.activity_code})
                        CREATE (s)-[:TRIGGERED_ALERT]->(al)-[:ATTRIBUTED_TO]->(a)
                        """,
                        {"rows": with_stage},
                    )
                )
            with_rule = [r for r in runtime_rows["rule_alerts"] if r.get("rule_id")]
            if with_rule:
                stmts.append(
                    (
                        """
                        UNWIND $rows AS r
                        MATCH (al:RuleEvaluation {uid: r.uid}), (pr:PolicyRule {id: r.rule_id})
                        CREATE (al)-[:VIOLATES_RULE]->(pr)
                        """,
                        {"rows": with_rule},
                    )
                )
        if runtime_rows["cost_items"]:
            stmts.append(
                (
                    """
                    UNWIND $rows AS r
                    CREATE (:CostVariance {
                        uid: r.uid, project_id: r.project_id, code: r.code, group: r.group,
                        category: r.category, budget: r.budget, actual: r.actual,
                        variance: r.variance, variance_pct: r.variance_pct,
                        is_overrun: r.is_overrun, budget_missing: r.budget_missing
                    })
                    """,
                    {"rows": runtime_rows["cost_items"]},
                )
            )
            stmts.append(
                (
                    """
                    UNWIND $rows AS r
                    MATCH (p:Project {id: r.project_id}), (c:CostVariance {uid: r.uid}), (a:Activity {code: r.activity_code})
                    CREATE (p)-[:HAS_COST_ITEM]->(c)-[:ATTRIBUTED_TO]->(a)
                    """,
                    {"rows": runtime_rows["cost_items"]},
                )
            )
        if runtime_rows["events"]:
            stmts.append(
                (
                    """
                    UNWIND $rows AS r
                    CREATE (:ChangeRiskEvent {
                        uid: r.uid, project_id: r.project_id, record_type: r.record_type,
                        change_level: r.change_level, category: r.category, title: r.title,
                        description: r.description, impact_budget_delta: r.impact_budget_delta,
                        impact_days_delta: r.impact_days_delta, alert_level: r.alert_level,
                        approval_status: r.approval_status, rectification_plan: r.rectification_plan,
                        owner: r.owner, due_date: r.due_date
                    })
                    """,
                    {"rows": runtime_rows["events"]},
                )
            )
            stmts.append(
                (
                    """
                    UNWIND $rows AS r
                    MATCH (p:Project {id: r.project_id}), (e:ChangeRiskEvent {uid: r.uid}), (a:Activity {code: r.activity_code})
                    CREATE (p)-[:HAS_EVENT]->(e)-[:ATTRIBUTED_TO]->(a)
                    """,
                    {"rows": runtime_rows["events"]},
                )
            )
        fgaps = runtime_rows.get("field_gaps") or []
        if fgaps:
            stmts.append(
                (
                    """
                    UNWIND $rows AS r
                    CREATE (:FieldGap {
                        uid: r.uid, project_id: r.project_id, activity_code: r.activity_code,
                        owner_role: r.owner_role, gap_type: r.gap_type, severity: r.severity,
                        is_overdue: r.is_overdue, overdue_days: r.overdue_days, due_date: r.due_date,
                        title: r.title, fact: r.fact, policy_clause: r.policy_clause,
                        object_id: r.object_id, object_name: r.object_name,
                        table: r.table, column: r.column, semantic_field: r.semantic_field,
                        field_uid: r.field_uid, entry_hash: r.entry_hash, entry_label: r.entry_label
                    })
                    """,
                    {"rows": fgaps},
                )
            )
            stmts.append(
                (
                    """
                    UNWIND $rows AS r
                    MATCH (p:Project {id: r.project_id}), (g:FieldGap {uid: r.uid})
                    CREATE (p)-[:HAS_FIELD_GAP]->(g)
                    """,
                    {"rows": fgaps},
                )
            )
            fg_with_act = [r for r in fgaps if r.get("activity_code")]
            if fg_with_act:
                stmts.append(
                    (
                        """
                        UNWIND $rows AS r
                        MATCH (g:FieldGap {uid: r.uid}), (a:Activity {code: r.activity_code})
                        CREATE (g)-[:ATTRIBUTED_TO]->(a)
                        """,
                        {"rows": fg_with_act},
                    )
                )
            fg_with_field = [r for r in fgaps if r.get("field_uid")]
            if fg_with_field:
                stmts.append(
                    (
                        """
                        UNWIND $rows AS r
                        MATCH (g:FieldGap {uid: r.uid}), (f:FieldBinding {uid: r.field_uid})
                        CREATE (g)-[:MISSING_FIELD]->(f)
                        """,
                        {"rows": fg_with_field},
                    )
                )
            fg_att_pairs = [
                {"uid": r["uid"], "attachment_no": no}
                for r in fgaps
                for no in (r.get("attachment_nos") or [])
            ]
            if fg_att_pairs:
                stmts.append(
                    (
                        """
                        UNWIND $rows AS r
                        MATCH (g:FieldGap {uid: r.uid}), (att:Attachment {no: r.attachment_no})
                        CREATE (g)-[:REQUIRES_ATTACHMENT]->(att)
                        """,
                        {"rows": fg_att_pairs},
                    )
                )
        return stmts

    def sync_all(self) -> Dict[str, Any]:
        """将设计态本体与全量项目运行态快照幂等写入 Neo4j。"""
        if not self.client.enabled:
            raise Neo4jError("未配置 NEO4J_HTTP_URL，无法执行知识图谱同步。")
        with self._sync_lock:
            return self._sync_all_locked()

    def _sync_all_locked(self) -> Dict[str, Any]:
        t0 = time.perf_counter()
        payload = self.build_sync_payload()

        # 1. 清空旧图保证幂等一致
        self.client.run_cypher("MATCH (n) DETACH DELETE n")

        # 2. 写入设计态本体节点与关系
        design_stmts: List[Tuple[str, Dict[str, Any]]] = []
        if payload["processes"]:
            design_stmts.append(
                (
                    "UNWIND $rows AS r CREATE (:Process {id: r.id, name: r.name, version: r.version, step_count: r.step_count, route_count: r.route_count})",
                    {"rows": payload["processes"]},
                )
            )
        if payload["activities"]:
            design_stmts.append(
                (
                    "UNWIND $rows AS r CREATE (:Activity {code: r.code, name: r.name, process_id: r.process_id, process_name: r.process_name, primary_role: r.primary_role, co_roles: r.co_roles, trigger: r.trigger, outcome: r.outcome})",
                    {"rows": payload["activities"]},
                )
            )
            design_stmts.append(
                (
                    "UNWIND $rows AS r MATCH (p:Process {id: r.process_id}), (a:Activity {code: r.code}) CREATE (p)-[:HAS_ACTIVITY]->(a)",
                    {"rows": payload["activities"]},
                )
            )
        if payload["roles"]:
            design_stmts.append(
                ("UNWIND $rows AS r CREATE (:Role {name: r.name})", {"rows": payload["roles"]})
            )
        if payload["object_types"]:
            design_stmts.append(
                (
                    "UNWIND $rows AS r CREATE (:ObjectType {id: r.id, name: r.name, primary_table: r.primary_table, field_count: r.field_count, degree: r.degree})",
                    {"rows": payload["object_types"]},
                )
            )
        if payload["rules"]:
            design_stmts.append(
                (
                    "UNWIND $rows AS r CREATE (:PolicyRule {id: r.id, name: r.name, expression: r.expression, citation: r.citation, mandatory: r.mandatory, executable: r.executable, is_warning: r.is_warning})",
                    {"rows": payload["rules"]},
                )
            )
        if payload["routes"]:
            design_stmts.append(
                (
                    "UNWIND $rows AS r MATCH (s:Activity {code: r.source}), (t:Activity {code: r.target}) CREATE (s)-[:NEXT_STEP {kind: r.kind, condition: r.condition}]->(t)",
                    {"rows": payload["routes"]},
                )
            )
        if payload["activity_handoffs"]:
            design_stmts.append(
                (
                    "UNWIND $rows AS r MATCH (s:Activity {code: r.source_activity}), (p:Process {id: r.target_process_id}) CREATE (s)-[:HANDOFF_TO {condition: r.condition}]->(p)",
                    {"rows": payload["activity_handoffs"]},
                )
            )
        if payload["process_handoffs"]:
            design_stmts.append(
                (
                    "UNWIND $rows AS r MATCH (s:Process {id: r.source_process_id}), (t:Process {id: r.target_process_id}) CREATE (s)-[:PROCESS_HANDOFF {kind: r.kind, condition: r.condition, bound: r.bound, required: r.required, payload: r.payload}]->(t)",
                    {"rows": payload["process_handoffs"]},
                )
            )
        if payload["role_owns"]:
            design_stmts.append(
                (
                    "UNWIND $rows AS r MATCH (rl:Role {name: r.role}), (a:Activity {code: r.activity}) CREATE (rl)-[:OWNS]->(a)",
                    {"rows": payload["role_owns"]},
                )
            )
        if payload["role_co_owns"]:
            design_stmts.append(
                (
                    "UNWIND $rows AS r MATCH (rl:Role {name: r.role}), (a:Activity {code: r.activity}) CREATE (rl)-[:CO_OWNS]->(a)",
                    {"rows": payload["role_co_owns"]},
                )
            )
        if payload["activity_inputs"]:
            design_stmts.append(
                (
                    "UNWIND $rows AS r MATCH (a:Activity {code: r.activity}), (o:ObjectType {id: r.object_id}) CREATE (a)-[:CONSUMES]->(o)",
                    {"rows": payload["activity_inputs"]},
                )
            )
        if payload["activity_outputs"]:
            design_stmts.append(
                (
                    "UNWIND $rows AS r MATCH (a:Activity {code: r.activity}), (o:ObjectType {id: r.object_id}) CREATE (a)-[:PRODUCES]->(o)",
                    {"rows": payload["activity_outputs"]},
                )
            )
        if payload["activity_rules"]:
            design_stmts.append(
                (
                    "UNWIND $rows AS r MATCH (a:Activity {code: r.activity}), (pr:PolicyRule {id: r.rule_id}) CREATE (a)-[:GOVERNED_BY]->(pr)",
                    {"rows": payload["activity_rules"]},
                )
            )
        if payload["object_rules"]:
            design_stmts.append(
                (
                    "UNWIND $rows AS r MATCH (o:ObjectType {id: r.object_id}), (pr:PolicyRule {id: r.rule_id}) CREATE (o)-[:GOVERNED_BY]->(pr)",
                    {"rows": payload["object_rules"]},
                )
            )
        if payload["object_rels"]:
            design_stmts.append(
                (
                    "UNWIND $rows AS r MATCH (s:ObjectType {id: r.source}), (t:ObjectType {id: r.target}) CREATE (s)-[:RELATES_TO {type: r.type}]->(t)",
                    {"rows": payload["object_rels"]},
                )
            )
        if payload["attachments"]:
            design_stmts.append(
                (
                    "UNWIND $rows AS r CREATE (:Attachment {no: r.no, code: r.code, name: r.name, summary: r.summary})",
                    {"rows": payload["attachments"]},
                )
            )
        if payload["attachment_objects"]:
            design_stmts.append(
                (
                    "UNWIND $rows AS r MATCH (att:Attachment {no: r.attachment_no}), (o:ObjectType {id: r.object_id}) CREATE (att)-[:IMPLEMENTS_OBJECT]->(o)",
                    {"rows": payload["attachment_objects"]},
                )
            )
        if payload["activity_attachments"]:
            design_stmts.append(
                (
                    "UNWIND $rows AS r MATCH (a:Activity {code: r.activity}), (att:Attachment {no: r.attachment_no}) CREATE (a)-[:REQUIRES_ATTACHMENT {check_title: r.check_title}]->(att)",
                    {"rows": payload["activity_attachments"]},
                )
            )
        if payload["db_tables"]:
            design_stmts.append(
                (
                    "UNWIND $rows AS r CREATE (:DBTable {name: r.name})",
                    {"rows": payload["db_tables"]},
                )
            )
        if payload["field_bindings"]:
            design_stmts.append(
                (
                    """
                    UNWIND $rows AS r
                    CREATE (:FieldBinding {
                        uid: r.uid, table: r.table, column: r.column, is_constant: r.is_constant,
                        object_id: r.object_id, object_name: r.object_name,
                        semantic_field: r.semantic_field, field_type: r.field_type,
                        required: r.required, where_filter: r.where_filter
                    })
                    """,
                    {"rows": payload["field_bindings"]},
                )
            )
            design_stmts.append(
                (
                    """
                    UNWIND $rows AS r
                    MATCH (t:DBTable {name: r.table}), (f:FieldBinding {uid: r.uid}), (o:ObjectType {id: r.object_id})
                    CREATE (t)-[:HAS_COLUMN]->(f)-[:MAPS_TO_OBJECT]->(o)
                    """,
                    {"rows": payload["field_bindings"]},
                )
            )
        self.client.run_batch(design_stmts)

        # 3. 写入运行态项目节点与语义对齐关系
        runtime_stmts = self._build_runtime_stmts(
            {
                "projects": payload["projects"],
                "stages": payload["stages"],
                "rule_alerts": payload["rule_alerts"],
                "cost_items": payload["cost_items"],
                "events": payload["events"],
                "field_gaps": payload["field_gaps"],
            }
        )
        self.client.run_batch(runtime_stmts)

        elapsed_ms = round((time.perf_counter() - t0) * 1000, 1)
        self._last_sync_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
        self._last_sync_mode = "full"
        self._last_sync_error = ""
        return {
            "ok": True,
            "mode": "full",
            "elapsed_ms": elapsed_ms,
            "counts": {
                "processes": len(payload["processes"]),
                "activities": len(payload["activities"]),
                "roles": len(payload["roles"]),
                "object_types": len(payload["object_types"]),
                "rules": len(payload["rules"]),
                "attachments": len(payload["attachments"]),
                "db_tables": len(payload["db_tables"]),
                "field_bindings": len(payload["field_bindings"]),
                "projects": len(payload["projects"]),
                "stages": len(payload["stages"]),
                "rule_alerts": len(payload["rule_alerts"]),
                "cost_items": len(payload["cost_items"]),
                "events": len(payload["events"]),
                "field_gaps": len(payload["field_gaps"]),
            },
        }

    def sync_project(self, project_id: int) -> Dict[str, Any]:
        """增量刷新单个项目在 Neo4j 中的运行态子图（保留设计态本体与其他项目）。"""
        if not self.client.enabled:
            raise Neo4jError("未配置 NEO4J_HTTP_URL，无法执行知识图谱增量同步。")
        pid = int(project_id)
        t0 = time.perf_counter()
        with self._sync_lock:
            rows = self.client.run_readonly_cypher(
                "OPTIONAL MATCH (f:FieldBinding) RETURN count(f) AS f_cnt"
            )
            f_cnt = int(rows[0].get("f_cnt") or 0) if rows else 0
            if f_cnt == 0:
                return self._sync_all_locked()

            runtime_rows = self._build_project_runtime_rows(pid)
            delete_stmt = (
                "MATCH (p:Project {id: $project_id}) "
                "OPTIONAL MATCH (p)-[:EXECUTES_STAGE|HAS_RULE_ALERT|HAS_COST_ITEM|HAS_EVENT|HAS_FIELD_GAP]->(child) "
                "DETACH DELETE child, p",
                {"project_id": pid},
            )
            stmts = [delete_stmt] + self._build_runtime_stmts(runtime_rows)
            self.client.run_batch(stmts)

            elapsed_ms = round((time.perf_counter() - t0) * 1000, 1)
            self._last_sync_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
            self._last_sync_mode = f"project:{pid}"
            self._last_sync_error = ""
            return {
                "ok": True,
                "mode": "incremental",
                "project_id": pid,
                "elapsed_ms": elapsed_ms,
                "counts": {k: len(v) for k, v in runtime_rows.items()},
            }

    def schedule_sync(self, project_id: Optional[int] = None) -> None:
        """异步触发全量或单项目图谱同步，避免阻塞业务写入响应。"""
        if not self.client.enabled:
            return
        self._pending_sync = True

        def _worker() -> None:
            try:
                if project_id is not None:
                    self.sync_project(project_id)
                else:
                    self.sync_all()
            except Exception as exc:
                self._last_sync_error = str(exc)
            finally:
                self._pending_sync = False

        threading.Thread(target=_worker, daemon=True, name="pmp-neo4j-sync").start()

    def _ensure_synced(self) -> None:
        if not self.client.enabled:
            raise Neo4jError("未配置 NEO4J_HTTP_URL，无法执行 Cypher 知识图谱查询。")
        rows = self.client.run_readonly_cypher(
            "OPTIONAL MATCH (p:Project) WITH count(p) AS p_cnt "
            "OPTIONAL MATCH (f:FieldBinding) RETURN p_cnt, count(f) AS f_cnt"
        )
        p_cnt = int(rows[0].get("p_cnt") or 0) if rows else 0
        f_cnt = int(rows[0].get("f_cnt") or 0) if rows else 0
        if p_cnt == 0 or f_cnt == 0:
            self.sync_all()

    def query_project_loss_attribution(self, project_id: int) -> Dict[str, Any]:
        """Cypher 归因查询 1：单项目亏损/超支金额、分项成本节点归属、触发制度告警与变更风险事件。"""
        self._ensure_synced()
        pid = int(project_id)

        proj_rows = self.client.run_readonly_cypher(
            """
            MATCH (p:Project {id: $project_id})
            RETURN p.id AS id, p.project_code AS project_code, p.name AS name, p.branch AS branch,
                   p.project_manager AS project_manager, p.status AS status,
                   p.contract_amount AS contract_amount, p.target_cost AS target_cost,
                   p.actual_cost AS actual_cost, p.eac_cost AS eac_cost,
                   p.eac_overrun_amount AS eac_overrun_amount, p.eac_overrun_pct AS eac_overrun_pct,
                   p.estimated_gross_profit AS estimated_gross_profit,
                   p.estimated_margin_rate AS estimated_margin_rate,
                   p.target_margin_rate AS target_margin_rate,
                   p.overdue_amount AS overdue_amount, p.net_cash_flow AS net_cash_flow,
                   p.overall_alert_level AS overall_alert_level,
                   p.top_overrun_category AS top_overrun_category, p.is_loss AS is_loss
            """,
            {"project_id": pid},
        )
        if not proj_rows:
            raise KeyError(f"图谱中未找到项目 ID {pid}")

        cost_rows = self.client.run_readonly_cypher(
            """
            MATCH (p:Project {id: $project_id})-[:HAS_COST_ITEM]->(c:CostVariance)-[:ATTRIBUTED_TO]->(a:Activity)<-[:HAS_ACTIVITY]-(proc:Process)
            OPTIONAL MATCH (a)-[:GOVERNED_BY]->(r:PolicyRule)
            RETURN c.code AS code, c.group AS group, c.category AS category,
                   c.budget AS budget, c.actual AS actual, c.variance AS variance,
                   c.variance_pct AS variance_pct, c.is_overrun AS is_overrun,
                   c.budget_missing AS budget_missing,
                   a.code AS activity_code, a.name AS activity_name,
                   a.trigger AS activity_trigger, a.outcome AS activity_outcome,
                   a.primary_role AS owner_role, proc.name AS process_name,
                   collect(DISTINCT {id: r.id, name: r.name, citation: r.citation, expression: r.expression}) AS governed_rules
            ORDER BY c.variance DESC
            """,
            {"project_id": pid},
        )

        alert_rows = self.client.run_readonly_cypher(
            """
            MATCH (p:Project {id: $project_id})-[:HAS_RULE_ALERT]->(al:RuleEvaluation)
            OPTIONAL MATCH (al)-[:ATTRIBUTED_TO]->(a:Activity)
            OPTIONAL MATCH (al)-[:VIOLATES_RULE]->(r:PolicyRule)
            RETURN al.title AS title, al.risk_kind AS risk_kind, al.alert_level AS alert_level,
                   al.fact AS fact, al.policy_clause AS policy_clause,
                   a.code AS activity_code, a.name AS activity_name,
                   a.trigger AS activity_trigger, a.outcome AS activity_outcome,
                   r.id AS rule_id, r.name AS rule_name, r.citation AS rule_citation,
                   r.expression AS rule_expression
            """,
            {"project_id": pid},
        )

        event_rows = self.client.run_readonly_cypher(
            """
            MATCH (p:Project {id: $project_id})-[:HAS_EVENT]->(e:ChangeRiskEvent)-[:ATTRIBUTED_TO]->(a:Activity)<-[:HAS_ACTIVITY]-(proc:Process)
            RETURN e.record_type AS record_type, e.category AS category, e.alert_level AS alert_level,
                   e.title AS title, e.description AS description,
                   e.impact_budget_delta AS impact_budget_delta, e.impact_days_delta AS impact_days_delta,
                   e.approval_status AS approval_status, e.rectification_plan AS rectification_plan,
                   e.owner AS owner, e.due_date AS due_date,
                   a.code AS activity_code, a.name AS activity_name,
                   a.trigger AS activity_trigger, a.outcome AS activity_outcome,
                   proc.name AS process_name
            """,
            {"project_id": pid},
        )

        for row in cost_rows:
            row["governed_rules"] = [g for g in (row.get("governed_rules") or []) if g and g.get("id")]

        return {
            "source": "neo4j_cypher",
            "project": proj_rows[0],
            "cost_attributions": cost_rows,
            "rule_alerts": alert_rows,
            "change_risk_events": event_rows,
        }

    def query_node_policy_compliance(
        self, project_id: int, activity_code: str = ""
    ) -> Dict[str, Any]:
        """Cypher 归因查询 2：项目在各流程活动节点（或指定节点）上的制度执行情况、责任角色与规则证据。"""
        self._ensure_synced()
        pid = int(project_id)
        code = (activity_code or "").strip()

        rows = self.client.run_readonly_cypher(
            """
            MATCH (p:Project {id: $project_id})-[:EXECUTES_STAGE]->(s:StageExecution)-[:INSTANCE_OF]->(a:Activity)<-[:HAS_ACTIVITY]-(proc:Process)
            WHERE $activity_code = '' OR a.code = $activity_code
            OPTIONAL MATCH (rl:Role)-[:OWNS]->(a)
            OPTIONAL MATCH (a)-[:GOVERNED_BY]->(r:PolicyRule)
            OPTIONAL MATCH (a)-[:CONSUMES]->(inObj:ObjectType)
            OPTIONAL MATCH (a)-[:PRODUCES]->(outObj:ObjectType)
            OPTIONAL MATCH (s)-[:TRIGGERED_ALERT]->(al:RuleEvaluation)
            RETURN a.code AS activity_code, a.name AS activity_name,
                   a.trigger AS trigger, a.outcome AS outcome,
                   proc.name AS process_name, s.state AS state, s.status AS status,
                   s.color AS color, s.missing_count AS missing_count, s.inversion_count AS inversion_count,
                   collect(DISTINCT rl.name) AS owner_roles,
                   collect(DISTINCT {id: r.id, name: r.name, citation: r.citation, expression: r.expression, mandatory: r.mandatory, executable: r.executable}) AS rules,
                   collect(DISTINCT inObj.name) AS input_objects,
                   collect(DISTINCT outObj.name) AS output_objects,
                   collect(DISTINCT {title: al.title, alert_level: al.alert_level, risk_kind: al.risk_kind, fact: al.fact, policy_clause: al.policy_clause}) AS triggered_alerts
            ORDER BY
              CASE s.color WHEN 'red' THEN 0 WHEN 'orange' THEN 1 WHEN 'yellow' THEN 2 WHEN 'green' THEN 3 ELSE 4 END,
              a.code
            """,
            {"project_id": pid, "activity_code": code},
        )

        cleaned: List[Dict[str, Any]] = []
        for row in rows:
            row["rules"] = [r for r in (row.get("rules") or []) if r and r.get("id")]
            row["triggered_alerts"] = [a for a in (row.get("triggered_alerts") or []) if a and a.get("title")]
            if code or row.get("color") in ("red", "orange", "yellow", "green") or row.get("triggered_alerts") or row.get("missing_count") or row.get("inversion_count"):
                cleaned.append(row)

        return {
            "source": "neo4j_cypher",
            "project_id": pid,
            "activity_code": code or "ALL",
            "total_stages_evaluated": len(rows),
            "stages": cleaned if code else cleaned[:40],
        }

    def query_downstream_impact_chain(
        self, project_id: int, activity_code: str = "", max_hops: int = 4
    ) -> Dict[str, Any]:
        """Cypher 归因查询 3：从异常节点或指定节点出发，沿路由与跨流程交接追踪下游受影响环节。"""
        self._ensure_synced()
        pid = int(project_id)
        code = (activity_code or "").strip()
        hops = max(1, min(6, int(max_hops or 4)))

        if code:
            seed_codes = [code]
        else:
            seed_rows = self.client.run_readonly_cypher(
                """
                MATCH (p:Project {id: $project_id})-[:EXECUTES_STAGE]->(s:StageExecution)
                WHERE s.color IN ['red', 'orange', 'yellow'] OR s.inversion_count > 0 OR s.missing_count > 0
                RETURN DISTINCT s.activity_code AS code
                LIMIT 8
                """,
                {"project_id": pid},
            )
            seed_codes = [str(r["code"]) for r in seed_rows if r.get("code")]

        if not seed_codes:
            return {
                "source": "neo4j_cypher",
                "project_id": pid,
                "seed_activities": [],
                "intra_process_impacts": [],
                "cross_process_handoffs": [],
            }

        intra_rows = self.client.run_readonly_cypher(
            f"""
            MATCH path = (start:Activity)-[rels:NEXT_STEP*1..{hops}]->(down:Activity)
            WHERE start.code IN $seed_codes
              AND all(rel IN rels WHERE coalesce(rel.kind, 'advance') <> 'return')
            OPTIONAL MATCH (p:Project {{id: $project_id}})-[:EXECUTES_STAGE]->(ds:StageExecution {{activity_code: down.code}})
            RETURN start.code AS from_code, start.name AS from_name,
                   start.trigger AS from_trigger, start.outcome AS from_outcome,
                   down.code AS to_code, down.name AS to_name, down.process_name AS to_process,
                   down.trigger AS to_trigger, down.outcome AS to_outcome,
                   length(path) AS hops,
                   [rel IN rels | coalesce(rel.condition, rel.kind)] AS route_conditions,
                   ds.status AS downstream_status, ds.color AS downstream_color
            ORDER BY hops ASC, to_code ASC
            LIMIT 40
            """,
            {"project_id": pid, "seed_codes": seed_codes},
        )

        handoff_rows = self.client.run_readonly_cypher(
            """
            MATCH (start:Activity)-[h:HANDOFF_TO]->(tp:Process)
            WHERE start.code IN $seed_codes
            OPTIONAL MATCH (sp:Process)-[:HAS_ACTIVITY]->(start)
            OPTIONAL MATCH (sp)-[ph:PROCESS_HANDOFF]->(tp)
            RETURN start.code AS from_code, start.name AS from_name, sp.name AS from_process,
                   start.trigger AS from_trigger, start.outcome AS from_outcome,
                   tp.id AS target_process_id, tp.name AS target_process_name,
                   coalesce(ph.required, false) AS is_mandatory_gate,
                   coalesce(ph.payload, '') AS payload,
                   coalesce(h.condition, ph.condition, '') AS condition
            """,
            {"project_id": pid, "seed_codes": seed_codes},
        )

        return {
            "source": "neo4j_cypher",
            "project_id": pid,
            "seed_activities": seed_codes,
            "intra_process_impacts": intra_rows,
            "cross_process_handoffs": handoff_rows,
        }

    def query_upstream_root_cause_chain(
        self, project_id: int, activity_code: str = "", max_hops: int = 4
    ) -> Dict[str, Any]:
        """Cypher 归因查询 3b：从异常节点或指定节点出发，沿同流程前置路由、跨流程交接与对象生产消费依赖向上游追因。"""
        self._ensure_synced()
        pid = int(project_id)
        code = (activity_code or "").strip()
        hops = max(1, min(6, int(max_hops or 4)))

        if code:
            seed_codes = [code]
        else:
            seed_rows = self.client.run_readonly_cypher(
                """
                MATCH (p:Project {id: $project_id})-[:EXECUTES_STAGE]->(s:StageExecution)
                WHERE s.color IN ['red', 'orange', 'yellow'] OR s.inversion_count > 0 OR s.missing_count > 0
                RETURN DISTINCT s.activity_code AS code
                LIMIT 8
                """,
                {"project_id": pid},
            )
            seed_codes = list(
                dict.fromkeys(
                    str(r.get("code") or r.get("activity_code") or "").strip()
                    for r in seed_rows
                    if (r.get("code") or r.get("activity_code"))
                )
            )

        if not seed_codes:
            return {
                "source": "neo4j_cypher",
                "project_id": pid,
                "seed_activities": [],
                "intra_process_upstreams": [],
                "cross_process_upstreams": [],
                "object_dependencies": [],
            }

        intra_rows = self.client.run_readonly_cypher(
            f"""
            MATCH path = (up:Activity)-[rels:NEXT_STEP*1..{hops}]->(target:Activity)
            WHERE target.code IN $seed_codes
              AND all(rel IN rels WHERE coalesce(rel.kind, 'advance') <> 'return')
            OPTIONAL MATCH (p:Project {{id: $project_id}})-[:EXECUTES_STAGE]->(us:StageExecution {{activity_code: up.code}})
            OPTIONAL MATCH (us)-[:TRIGGERED_ALERT]->(al:RuleEvaluation)
            OPTIONAL MATCH (p)-[:HAS_FIELD_GAP]->(g:FieldGap {{activity_code: up.code}})
            RETURN up.code AS from_code, up.name AS from_name, up.process_name AS from_process,
                   up.primary_role AS from_role, up.trigger AS from_trigger, up.outcome AS from_outcome,
                   target.code AS to_code, target.name AS to_name,
                   length(path) AS hops,
                   [rel IN rels | coalesce(rel.condition, rel.kind)] AS route_conditions,
                   us.state AS upstream_state, us.status AS upstream_status, us.color AS upstream_color,
                   us.missing_count AS upstream_missing_count, us.inversion_count AS upstream_inversion_count,
                   collect(DISTINCT al.title) AS upstream_alerts,
                   collect(DISTINCT g.title) AS upstream_field_gaps
            ORDER BY
              CASE us.color WHEN 'red' THEN 0 WHEN 'orange' THEN 1 WHEN 'yellow' THEN 2 WHEN 'green' THEN 3 ELSE 4 END,
              hops ASC,
              from_code ASC
            LIMIT 40
            """,
            {"project_id": pid, "seed_codes": seed_codes},
        )
        for row in intra_rows:
            row["upstream_alerts"] = [x for x in (row.get("upstream_alerts") or []) if x]
            row["upstream_field_gaps"] = [x for x in (row.get("upstream_field_gaps") or []) if x]

        cross_rows = self.client.run_readonly_cypher(
            """
            MATCH (up:Activity)-[h:HANDOFF_TO]->(tp:Process)-[:HAS_ACTIVITY]->(target:Activity)
            WHERE target.code IN $seed_codes
            OPTIONAL MATCH (sp:Process)-[:HAS_ACTIVITY]->(up)
            OPTIONAL MATCH (sp)-[ph:PROCESS_HANDOFF]->(tp)
            OPTIONAL MATCH (p:Project {id: $project_id})-[:EXECUTES_STAGE]->(us:StageExecution {activity_code: up.code})
            RETURN up.code AS from_code, up.name AS from_name,
                   coalesce(sp.name, up.process_name) AS from_process,
                   up.primary_role AS from_role, up.trigger AS from_trigger, up.outcome AS from_outcome,
                   target.code AS to_code, target.name AS to_name, tp.name AS to_process,
                   coalesce(ph.required, false) AS is_mandatory_gate,
                   coalesce(ph.payload, '') AS payload,
                   coalesce(h.condition, ph.condition, '') AS condition,
                   us.status AS upstream_status, us.color AS upstream_color,
                   us.missing_count AS upstream_missing_count, us.inversion_count AS upstream_inversion_count
            ORDER BY is_mandatory_gate DESC, from_code ASC
            LIMIT 30
            """,
            {"project_id": pid, "seed_codes": seed_codes},
        )

        obj_rows = self.client.run_readonly_cypher(
            """
            MATCH (up:Activity)-[:PRODUCES]->(o:ObjectType)<-[:CONSUMES]-(target:Activity)
            WHERE target.code IN $seed_codes AND up.code <> target.code
            OPTIONAL MATCH (p:Project {id: $project_id})-[:EXECUTES_STAGE]->(us:StageExecution {activity_code: up.code})
            OPTIONAL MATCH (o)-[:GOVERNED_BY]->(r:PolicyRule)
            RETURN up.code AS producer_code, up.name AS producer_name,
                   up.primary_role AS producer_role, up.outcome AS producer_outcome,
                   o.id AS object_id, o.name AS object_name,
                   target.code AS consumer_code, target.name AS consumer_name,
                   us.status AS producer_status, us.color AS producer_color,
                   us.missing_count AS producer_missing_count, us.inversion_count AS producer_inversion_count,
                   collect(DISTINCT {id: r.id, name: r.name, citation: r.citation, expression: r.expression}) AS object_rules
            ORDER BY
              CASE us.color WHEN 'red' THEN 0 WHEN 'orange' THEN 1 WHEN 'yellow' THEN 2 WHEN 'green' THEN 3 ELSE 4 END,
              producer_code ASC
            LIMIT 30
            """,
            {"project_id": pid, "seed_codes": seed_codes},
        )
        for row in obj_rows:
            row["object_rules"] = [r for r in (row.get("object_rules") or []) if r and r.get("id")]

        return {
            "source": "neo4j_cypher",
            "project_id": pid,
            "seed_activities": seed_codes,
            "intra_process_upstreams": intra_rows,
            "cross_process_upstreams": cross_rows,
            "object_dependencies": obj_rows,
        }

    def query_portfolio_loss_and_violations(self, limit: int = 10) -> Dict[str, Any]:
        """Cypher 归因查询 4：跨项目汇总亏损/超支排行、高频违规制度条款与高风险环节分布。"""
        self._ensure_synced()
        lim = max(1, min(50, int(limit or 10)))

        loss_projects = self.client.run_readonly_cypher(
            """
            MATCH (p:Project)
            RETURN p.id AS id, p.project_code AS project_code, p.name AS name, p.branch AS branch,
                   p.project_manager AS project_manager, p.overall_alert_level AS overall_alert_level,
                   p.contract_amount AS contract_amount, p.target_cost AS target_cost,
                   p.eac_cost AS eac_cost, p.eac_overrun_amount AS eac_overrun_amount,
                   p.eac_overrun_pct AS eac_overrun_pct, p.estimated_gross_profit AS estimated_gross_profit,
                   p.estimated_margin_rate AS estimated_margin_rate, p.overdue_amount AS overdue_amount,
                   p.top_overrun_category AS top_overrun_category, p.is_loss AS is_loss
            ORDER BY p.estimated_gross_profit ASC, p.eac_overrun_amount DESC
            LIMIT $limit
            """,
            {"limit": lim},
        )

        rule_hotspots = self.client.run_readonly_cypher(
            """
            MATCH (p:Project)-[:HAS_RULE_ALERT]->(al:RuleEvaluation)
            OPTIONAL MATCH (al)-[:VIOLATES_RULE]->(r:PolicyRule)
            OPTIONAL MATCH (al)-[:ATTRIBUTED_TO]->(a:Activity)
            RETURN coalesce(r.name, al.title) AS rule_or_alert,
                   coalesce(r.citation, al.policy_clause) AS citation,
                   al.risk_kind AS risk_kind,
                   count(DISTINCT p) AS affected_project_count,
                   collect(DISTINCT p.name)[0..5] AS sample_projects,
                   collect(DISTINCT a.code)[0..5] AS activity_codes
            ORDER BY affected_project_count DESC
            LIMIT $limit
            """,
            {"limit": lim},
        )

        stage_hotspots = self.client.run_readonly_cypher(
            """
            MATCH (p:Project)-[:EXECUTES_STAGE]->(s:StageExecution)-[:INSTANCE_OF]->(a:Activity)
            WHERE s.inversion_count > 0 OR s.missing_count > 0 OR s.color IN ['red', 'orange']
            RETURN a.code AS activity_code, a.name AS activity_name, a.process_name AS process_name,
                   a.primary_role AS owner_role,
                   count(DISTINCT p) AS affected_projects,
                   sum(s.inversion_count) AS total_inversions,
                   sum(s.missing_count) AS total_missing
            ORDER BY affected_projects DESC, total_inversions DESC
            LIMIT $limit
            """,
            {"limit": lim},
        )

        return {
            "source": "neo4j_cypher",
            "loss_and_overrun_projects": loss_projects,
            "policy_violation_hotspots": rule_hotspots,
            "problematic_activities": stage_hotspots,
        }

    def query_field_lineage(
        self, table: str = "", column: str = "", keyword: str = "", limit: int = 30
    ) -> Dict[str, Any]:
        """Cypher 血缘查询 5：按数据库表/字段或关键词反查所属业务对象、制度附件、流程活动节点与约束条款。"""
        self._ensure_synced()
        tbl = (table or "").strip()
        col = (column or "").strip()
        kw = (keyword or "").strip().lower()
        lim = max(1, min(100, int(limit or 30)))

        rows = self.client.run_readonly_cypher(
            """
            MATCH (t:DBTable)-[:HAS_COLUMN]->(f:FieldBinding)-[:MAPS_TO_OBJECT]->(o:ObjectType)
            WHERE ($table = '' OR f.table = $table)
              AND ($column = '' OR f.column = $column OR f.semantic_field = $column)
            OPTIONAL MATCH (att:Attachment)-[:IMPLEMENTS_OBJECT]->(o)
            WITH f, o, collect(DISTINCT {no: att.no, code: att.code, name: att.name}) AS attachments
            WHERE $keyword = ''
               OR toLower(f.table) CONTAINS $keyword
               OR toLower(f.column) CONTAINS $keyword
               OR toLower(f.semantic_field) CONTAINS $keyword
               OR toLower(f.object_name) CONTAINS $keyword
               OR any(a IN attachments WHERE toLower(coalesce(a.code, '')) CONTAINS $keyword OR toLower(coalesce(a.name, '')) CONTAINS $keyword)
            OPTIONAL MATCH (prod:Activity)-[:PRODUCES]->(o)
            OPTIONAL MATCH (cons:Activity)-[:CONSUMES]->(o)
            OPTIONAL MATCH (o)-[:GOVERNED_BY]->(r1:PolicyRule)
            OPTIONAL MATCH (prod)-[:GOVERNED_BY]->(r2:PolicyRule)
            RETURN f.table AS table, f.column AS column, f.is_constant AS is_constant,
                   f.semantic_field AS semantic_field, f.field_type AS field_type,
                   f.required AS required, f.where_filter AS where_filter,
                   o.id AS object_id, o.name AS object_name,
                   attachments,
                   collect(DISTINCT {code: prod.code, name: prod.name, role: prod.primary_role, process: prod.process_name, trigger: prod.trigger, outcome: prod.outcome}) AS producer_activities,
                   collect(DISTINCT {code: cons.code, name: cons.name, role: cons.primary_role, process: cons.process_name, trigger: cons.trigger, outcome: cons.outcome}) AS consumer_activities,
                   collect(DISTINCT {id: r1.id, name: r1.name, citation: r1.citation, expression: r1.expression}) AS object_rules,
                   collect(DISTINCT {id: r2.id, name: r2.name, citation: r2.citation, expression: r2.expression}) AS activity_rules
            ORDER BY table, object_name, column
            LIMIT $limit
            """,
            {"table": tbl, "column": col, "keyword": kw, "limit": lim},
        )

        cleaned: List[Dict[str, Any]] = []
        for r in rows:
            atts = sorted(
                [a for a in (r.get("attachments") or []) if a and a.get("no") is not None],
                key=lambda x: int(x["no"]),
            )
            prods = sorted(
                [a for a in (r.get("producer_activities") or []) if a and a.get("code")],
                key=lambda x: str(x["code"]),
            )
            cons = sorted(
                [a for a in (r.get("consumer_activities") or []) if a and a.get("code")],
                key=lambda x: str(x["code"]),
            )
            seen_r = set()
            merged_rules: List[Dict[str, Any]] = []
            for rr in (r.get("object_rules") or []) + (r.get("activity_rules") or []):
                if rr and rr.get("id") and rr["id"] not in seen_r:
                    seen_r.add(rr["id"])
                    merged_rules.append(rr)
            cleaned.append(
                {
                    "table": r.get("table"),
                    "column": r.get("column"),
                    "is_constant": bool(r.get("is_constant", False)),
                    "semantic_field": r.get("semantic_field"),
                    "field_type": r.get("field_type"),
                    "required": bool(r.get("required", False)),
                    "where_filter": r.get("where_filter") or "",
                    "object_id": r.get("object_id"),
                    "object_name": r.get("object_name"),
                    "attachments": atts,
                    "producer_activities": prods,
                    "consumer_activities": cons,
                    "governed_rules": merged_rules,
                }
            )

        return {
            "source": "neo4j_cypher",
            "filters": {"table": tbl, "column": col, "keyword": kw},
            "count": len(cleaned),
            "fields": cleaned,
        }

    def query_attachment_mapping(self, attachment_no: int = 0) -> Dict[str, Any]:
        """Cypher 血缘查询 6：查询制度 20 个附件对应的业务对象、数据库表字段、流程节点与制度条款。"""
        self._ensure_synced()
        no_val = int(attachment_no or 0)

        rows = self.client.run_readonly_cypher(
            """
            MATCH (att:Attachment)
            WHERE $attachment_no = 0 OR att.no = $attachment_no
            OPTIONAL MATCH (att)-[:IMPLEMENTS_OBJECT]->(o:ObjectType)
            OPTIONAL MATCH (f:FieldBinding)-[:MAPS_TO_OBJECT]->(o)
            OPTIONAL MATCH (a:Activity)-[ra:REQUIRES_ATTACHMENT]->(att)
            OPTIONAL MATCH (o)-[:GOVERNED_BY]->(r:PolicyRule)
            RETURN att.no AS no, att.code AS code, att.name AS name, att.summary AS summary,
                   collect(DISTINCT o.name) AS object_names,
                   collect(DISTINCT f.table) AS db_tables,
                   collect(DISTINCT {table: f.table, column: f.column, semantic_field: f.semantic_field}) AS sample_fields,
                   collect(DISTINCT {code: a.code, name: a.name, role: a.primary_role, process: a.process_name, check_title: ra.check_title}) AS required_by_activities,
                   collect(DISTINCT {name: r.name, citation: r.citation, expression: r.expression}) AS governed_rules
            ORDER BY att.no ASC
            """,
            {"attachment_no": no_val},
        )

        cleaned: List[Dict[str, Any]] = []
        for r in rows:
            sfields = [f for f in (r.get("sample_fields") or []) if f and f.get("table")]
            acts = sorted(
                [a for a in (r.get("required_by_activities") or []) if a and a.get("code")],
                key=lambda x: str(x["code"]),
            )
            grules = [g for g in (r.get("governed_rules") or []) if g and g.get("name")]
            cleaned.append(
                {
                    "no": r.get("no"),
                    "code": r.get("code"),
                    "name": r.get("name"),
                    "summary": r.get("summary"),
                    "object_names": sorted([x for x in (r.get("object_names") or []) if x]),
                    "db_tables": sorted([x for x in (r.get("db_tables") or []) if x]),
                    "field_count": len(sfields),
                    "fields": sfields if no_val > 0 else sfields[:8],
                    "required_by_activities": acts,
                    "governed_rules": grules,
                }
            )

        return {
            "source": "neo4j_cypher",
            "attachment_no": no_val,
            "count": len(cleaned),
            "attachments": cleaned,
        }

    def build_project_semantic_evidence(self, project_id: int) -> Dict[str, Any]:
        """聚合单项目亏损归因、节点合规、下游传导与关联字段/附件血缘，作为统一分析底座证据包。"""
        pid = int(project_id)
        loss = self.query_project_loss_attribution(pid)
        compliance = self.query_node_policy_compliance(pid)
        impact = self.query_downstream_impact_chain(pid, max_hops=3)
        upstream = self.query_upstream_root_cause_chain(pid, max_hops=3)

        focus_codes: List[str] = []
        abnormal_stages: List[Dict[str, Any]] = []
        for s in compliance.get("stages", []):
            is_abn = bool(
                s.get("color") in ("red", "orange", "yellow")
                or s.get("triggered_alerts")
                or s.get("missing_count")
                or s.get("inversion_count")
            )
            if is_abn:
                abnormal_stages.append(s)
                code = str(s.get("activity_code") or "")
                if code and code not in focus_codes:
                    focus_codes.append(code)
        for c in loss.get("cost_attributions", []):
            code = str(c.get("activity_code") or "")
            if code and code not in focus_codes and c.get("is_overrun"):
                focus_codes.append(code)
        focus_codes = focus_codes[:6]

        field_lineage: List[Dict[str, Any]] = []
        if focus_codes:
            rows = self.client.run_readonly_cypher(
                """
                MATCH (a:Activity)-[:PRODUCES|CONSUMES]->(o:ObjectType)<-[:MAPS_TO_OBJECT]-(f:FieldBinding)
                WHERE a.code IN $codes
                OPTIONAL MATCH (att:Attachment)-[:IMPLEMENTS_OBJECT]->(o)
                RETURN a.code AS activity_code, a.name AS activity_name,
                       o.name AS object_name, f.table AS table, f.column AS column,
                       f.semantic_field AS semantic_field, f.required AS required,
                       collect(DISTINCT att.code) AS attachment_codes
                ORDER BY activity_code, table, column
                LIMIT 24
                """,
                {"codes": focus_codes},
            )
            field_lineage = [
                {
                    "activity_code": r.get("activity_code"),
                    "activity_name": r.get("activity_name"),
                    "object_name": r.get("object_name"),
                    "table": r.get("table"),
                    "column": r.get("column"),
                    "semantic_field": r.get("semantic_field"),
                    "required": bool(r.get("required", False)),
                    "attachments": sorted([x for x in (r.get("attachment_codes") or []) if x]),
                }
                for r in rows
            ]

        stage_state_rows = self.client.run_readonly_cypher(
            """
            MATCH (p:Project {id: $project_id})-[:EXECUTES_STAGE]->(s:StageExecution)-[:INSTANCE_OF]->(a:Activity)
            OPTIONAL MATCH (s)-[:TRIGGERED_ALERT]->(al:RuleEvaluation)
            RETURN a.code AS activity_code, s.state AS state, s.status AS status,
                   s.color AS color, s.missing_count AS missing_count,
                   s.inversion_count AS inversion_count, count(DISTINCT al) AS alert_count
            ORDER BY activity_code
            """,
            {"project_id": pid},
        )

        gaps_res = self.query_overdue_field_gaps(project_id=pid, limit=40)

        return {
            "source": "neo4j_cypher",
            "project": loss.get("project"),
            "cost_attributions": loss.get("cost_attributions", []),
            "rule_alerts": loss.get("rule_alerts", []),
            "change_risk_events": loss.get("change_risk_events", []),
            "abnormal_stages": abnormal_stages[:15],
            "field_gaps": gaps_res.get("gaps", []),
            "field_gap_summary": gaps_res.get("summary", {}),
            "stage_states": [
                {
                    "activity_code": str(r.get("activity_code") or ""),
                    "state": str(r.get("state") or ""),
                    "status": str(r.get("status") or ""),
                    "color": str(r.get("color") or "gray"),
                    "missing_count": int(r.get("missing_count") or 0),
                    "inversion_count": int(r.get("inversion_count") or 0),
                    "alert_count": int(r.get("alert_count") or 0),
                }
                for r in stage_state_rows
                if r.get("activity_code")
            ],
            "upstream_root_causes": {
                "seed_activities": upstream.get("seed_activities", []),
                "intra_process_upstreams": upstream.get("intra_process_upstreams", [])[:15],
                "cross_process_upstreams": upstream.get("cross_process_upstreams", [])[:10],
                "object_dependencies": upstream.get("object_dependencies", [])[:12],
            },
            "downstream_impacts": {
                "seed_activities": impact.get("seed_activities", []),
                "intra_process_impacts": impact.get("intra_process_impacts", [])[:15],
                "cross_process_handoffs": impact.get("cross_process_handoffs", []),
            },
            "related_field_lineage": field_lineage,
        }

    def query_overdue_field_gaps(
        self,
        project_id: int = 0,
        owner_role: str = "",
        overdue_only: bool = False,
        limit: int = 50,
    ) -> Dict[str, Any]:
        """Cypher 督办查询 7：按项目/责任角色查询超时未填、缺失记录与必填空值字段缺口。"""
        self._ensure_synced()
        pid = int(project_id or 0)
        role = (owner_role or "").strip()
        lim = max(1, min(200, int(limit or 50)))

        rows = self.client.run_readonly_cypher(
            """
            MATCH (p:Project)-[:HAS_FIELD_GAP]->(g:FieldGap)
            WHERE ($project_id = 0 OR p.id = $project_id)
              AND ($owner_role = '' OR g.owner_role CONTAINS $owner_role)
              AND (NOT $overdue_only OR g.is_overdue = true)
            OPTIONAL MATCH (g)-[:ATTRIBUTED_TO]->(a:Activity)
            OPTIONAL MATCH (g)-[:REQUIRES_ATTACHMENT]->(att:Attachment)
            RETURN g.uid AS uid, p.id AS project_id, p.project_code AS project_code, p.name AS project_name,
                   g.activity_code AS activity_code, a.name AS activity_name,
                   g.owner_role AS owner_role, g.gap_type AS gap_type, g.severity AS severity,
                   g.is_overdue AS is_overdue, g.overdue_days AS overdue_days, g.due_date AS due_date,
                   g.title AS title, g.fact AS fact, g.policy_clause AS policy_clause,
                   g.object_name AS object_name, g.table AS table, g.column AS column,
                   g.semantic_field AS semantic_field, g.entry_hash AS entry_hash, g.entry_label AS entry_label,
                   collect(DISTINCT {no: att.no, code: att.code, name: att.name}) AS attachments
            ORDER BY is_overdue DESC, overdue_days DESC, project_id, activity_code
            LIMIT $limit
            """,
            {
                "project_id": pid,
                "owner_role": role,
                "overdue_only": bool(overdue_only),
                "limit": lim,
            },
        )

        cleaned: List[Dict[str, Any]] = []
        overdue_cnt = 0
        missing_rec_cnt = 0
        empty_fld_cnt = 0
        for r in rows:
            atts = sorted(
                [a for a in (r.get("attachments") or []) if a and a.get("no") is not None],
                key=lambda x: int(x["no"]),
            )
            gtype = str(r.get("gap_type") or "")
            is_ov = bool(r.get("is_overdue", False))
            if is_ov:
                overdue_cnt += 1
            if gtype == "missing_record":
                missing_rec_cnt += 1
            elif gtype == "empty_required_field":
                empty_fld_cnt += 1
            cleaned.append(
                {
                    "uid": r.get("uid") or "",
                    "project_id": int(r.get("project_id") or 0),
                    "project_code": r.get("project_code") or "",
                    "project_name": r.get("project_name") or "",
                    "activity_code": r.get("activity_code") or "",
                    "activity_name": r.get("activity_name") or "",
                    "owner_role": r.get("owner_role") or "",
                    "gap_type": gtype,
                    "severity": r.get("severity") or "中",
                    "is_overdue": is_ov,
                    "overdue_days": int(r.get("overdue_days") or 0),
                    "due_date": r.get("due_date") or "",
                    "title": r.get("title") or "",
                    "fact": r.get("fact") or "",
                    "policy_clause": r.get("policy_clause") or "",
                    "object_name": r.get("object_name") or "",
                    "table": r.get("table") or "",
                    "column": r.get("column") or "",
                    "semantic_field": r.get("semantic_field") or "",
                    "attachments": atts,
                    "entry_hash": r.get("entry_hash") or "",
                    "entry_label": r.get("entry_label") or "",
                }
            )

        return {
            "source": "neo4j_cypher",
            "project_id": pid,
            "summary": {
                "total_gaps": len(cleaned),
                "overdue_count": overdue_cnt,
                "missing_record_count": missing_rec_cnt,
                "empty_field_count": empty_fld_cnt,
            },
            "gaps": cleaned,
        }

    def build_portfolio_semantic_evidence(self, limit: int = 8) -> Dict[str, Any]:
        """聚合全公司图谱亏损与制度违规热点，作为全局简报与经营决策的统一证据包。"""
        return self.query_portfolio_loss_and_violations(limit=limit)
