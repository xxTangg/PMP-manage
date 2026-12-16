"""P1 实体稳定标识、同名异人防误并、别名维护与关联可信度五态管理服务。"""

from __future__ import annotations

import hashlib
import json
import sqlite3
from typing import Any, Callable, Dict, List, Optional, Tuple

from pmp.domain.config import (
    LINK_KIND_TO_TRUST_STATE,
    LINK_TRUST_STATES,
    RELATION_SEMANTICS,
    TRUST_STATE_TO_LINK_KIND,
)
from pmp.domain.payment_nodes import find_payment_node, payment_node_key
from pmp.infra.database import Database, now_iso


_VALID_CANONICAL_TYPES = {"Customer", "Vendor", "Person"}


def _norm_text(val: Any) -> str:
    return " ".join(str(val or "").strip().split())


def make_stable_entity_key(
    entity_type: str,
    name: str,
    external_code: str = "",
    branch: str = "",
    staff_type: str = "",
) -> str:
    """为客户/供应商/人员生成稳定业务标识。同名不同分支或不同用工性质的人员保持独立标识。"""
    et = _norm_text(entity_type)
    nm = _norm_text(name)
    code = _norm_text(external_code)
    br = _norm_text(branch)
    st = _norm_text(staff_type)
    if code:
        return f"{et.lower()}:code:{code}"
    if et == "Person":
        # 同名人员必须结合分支/用工性质区分，禁止仅按姓名自动合并
        if br or st:
            sig = hashlib.sha256(f"{nm}|{br}|{st}".encode("utf-8")).hexdigest()[:12]
            return f"person:{nm}:{sig}"
        return f"person:{nm}"
    sig = hashlib.sha256(f"{et}|{nm}".encode("utf-8")).hexdigest()[:12]
    return f"{et.lower()}:{sig}"


class EntityResolutionService:
    """实体归一、别名管理、同名候选检测、拆分/撤销审计与关联可信度五态管理。"""

    def __init__(
        self,
        db: Database,
        on_mutation: Optional[Callable[[str], None]] = None,
    ) -> None:
        self.db = db
        self._on_mutation = on_mutation

    def _notify_mutation(self, reason: str, conn: Optional[sqlite3.Connection] = None) -> None:
        self.db.bump_data_revision(reason=reason, conn=conn)
        if self._on_mutation and conn is None:
            try:
                self._on_mutation(reason)
            except Exception:
                pass

    # ------------------------------------------------------------------
    # 实体稳定标识与别名解析
    # ------------------------------------------------------------------

    def resolve_or_create_entity(
        self,
        entity_type: str,
        name: str,
        *,
        external_code: str = "",
        branch: str = "",
        staff_type: str = "",
        operator: str = "system",
    ) -> Dict[str, Any]:
        """解析实体稳定标识；若不存在则创建。对同名异分支/异性质人员不自动合并，仅记录候选冲突。"""
        et = _norm_text(entity_type)
        if et not in _VALID_CANONICAL_TYPES:
            raise ValueError(f"不支持的实体类型：{entity_type}")
        nm = _norm_text(name)
        if not nm:
            raise ValueError("实体名称不能为空")
        code = _norm_text(external_code)
        br = _norm_text(branch)
        st = _norm_text(staff_type)
        ts = now_iso()

        with self.db.transaction() as conn:
            # 1. 优先匹配 external_code
            if code:
                row = conn.execute(
                    "SELECT * FROM canonical_entities WHERE entity_type = ? AND external_code = ? AND status = 'active' LIMIT 1",
                    (et, code),
                ).fetchone()
                if row:
                    return dict(row)

            # 2. 匹配已确认别名
            alias_rows = conn.execute(
                """
                SELECT ce.*, ea.context_branch, ea.context_staff_type, ea.match_status
                FROM entity_aliases ea
                JOIN canonical_entities ce ON ce.id = ea.canonical_entity_id
                WHERE ea.entity_type = ? AND ea.alias_name = ? AND ea.match_status = '已明确关联' AND ce.status = 'active'
                """,
                (et, nm),
            ).fetchall()
            for r in alias_rows:
                if et == "Person":
                    r_br = _norm_text(r["branch"] or r["context_branch"])
                    r_st = _norm_text(r["staff_type"] or r["context_staff_type"])
                    # 同名人员若分支或用工性质冲突，禁止自动合并
                    if (br and r_br and br != r_br) or (st and r_st and st != r_st):
                        continue
                return {k: r[k] for k in r.keys() if k not in ("context_branch", "context_staff_type", "match_status")}

            # 3. 匹配同 canonical_key
            key = make_stable_entity_key(et, nm, external_code=code, branch=br, staff_type=st)
            existing = conn.execute(
                "SELECT * FROM canonical_entities WHERE canonical_key = ?",
                (key,),
            ).fetchone()
            if existing:
                return dict(existing)

            # 4. 检查同名但不同上下文的实体（仅生成候选提示，不自动合并）
            homonyms = conn.execute(
                "SELECT id, canonical_key, canonical_name, branch, staff_type FROM canonical_entities "
                "WHERE entity_type = ? AND canonical_name = ? AND status = 'active'",
                (et, nm),
            ).fetchall()

            cur = conn.execute(
                """
                INSERT INTO canonical_entities(
                    entity_type, canonical_key, canonical_name, external_code,
                    branch, staff_type, status, meta_json, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)
                """,
                (
                    et,
                    key,
                    nm,
                    code,
                    br,
                    st,
                    json.dumps(
                        {
                            "homonym_candidates": [int(h["id"]) for h in homonyms],
                            "auto_merged": False,
                        },
                        ensure_ascii=False,
                    ),
                    ts,
                    ts,
                ),
            )
            new_id = int(cur.lastrowid)
            conn.execute(
                """
                INSERT INTO entity_aliases(
                    canonical_entity_id, entity_type, alias_name, context_branch, context_staff_type,
                    match_status, confidence, source, created_by, created_at
                ) VALUES (?, ?, ?, ?, ?, '已明确关联', 1.0, 'primary', ?, ?)
                """,
                (new_id, et, nm, br, st, operator, ts),
            )
            created = dict(conn.execute("SELECT * FROM canonical_entities WHERE id = ?", (new_id,)).fetchone())
            created["homonym_warning"] = len(homonyms) > 0
            created["homonym_candidate_ids"] = [int(h["id"]) for h in homonyms]
            self._notify_mutation(f"entity_create:{et}:{nm}", conn=conn)
        if self._on_mutation:
            self._on_mutation("entity_create")
        return created

    def list_entities(self, entity_type: str = "", keyword: str = "", include_merged: bool = False) -> Dict[str, Any]:
        et = _norm_text(entity_type)
        kw = _norm_text(keyword).lower()
        with self.db.read_session() as conn:
            sql = "SELECT * FROM canonical_entities WHERE 1=1"
            params: List[Any] = []
            if et:
                sql += " AND entity_type = ?"
                params.append(et)
            if not include_merged:
                sql += " AND status = 'active'"
            sql += " ORDER BY entity_type, canonical_name, id"
            rows = [dict(r) for r in conn.execute(sql, params).fetchall()]
            aliases = conn.execute("SELECT * FROM entity_aliases ORDER BY id ASC").fetchall()
            alias_map: Dict[int, List[Dict[str, Any]]] = {}
            for a in aliases:
                alias_map.setdefault(int(a["canonical_entity_id"]), []).append(dict(a))

        items = []
        for r in rows:
            eid = int(r["id"])
            r["aliases"] = alias_map.get(eid, [])
            if kw:
                hay = " ".join([r["canonical_name"], r["external_code"], r["branch"]] + [a["alias_name"] for a in r["aliases"]]).lower()
                if kw not in hay:
                    continue
            items.append(r)

        # 检测同名异人候选组
        by_type_name: Dict[Tuple[str, str], List[Dict[str, Any]]] = {}
        for item in items:
            if item.get("status") == "active":
                by_type_name.setdefault((item["entity_type"], item["canonical_name"]), []).append(item)
        homonym_groups = [
            {"entity_type": et_k, "name": nm_k, "entities": grp}
            for (et_k, nm_k), grp in by_type_name.items()
            if len(grp) > 1
        ]
        return {"items": items, "homonym_groups": homonym_groups}

    def register_alias(
        self,
        canonical_entity_id: int,
        alias_name: str,
        *,
        context_branch: str = "",
        context_staff_type: str = "",
        match_status: str = "已明确关联",
        operator: str = "管理员",
        reason: str = "",
    ) -> Dict[str, Any]:
        nm = _norm_text(alias_name)
        if not nm:
            raise ValueError("别名不能为空")
        if match_status not in LINK_TRUST_STATES:
            raise ValueError(f"不支持的关联可信状态：{match_status}")
        ts = now_iso()
        with self.db.transaction() as conn:
            ent = conn.execute(
                "SELECT * FROM canonical_entities WHERE id = ? AND status = 'active'",
                (int(canonical_entity_id),),
            ).fetchone()
            if not ent:
                raise KeyError(f"未找到有效实体 ID={canonical_entity_id}")
            cur = conn.execute(
                """
                INSERT INTO entity_aliases(
                    canonical_entity_id, entity_type, alias_name, context_branch, context_staff_type,
                    match_status, confidence, source, created_by, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, 1.0, 'manual_alias', ?, ?)
                """,
                (
                    int(canonical_entity_id),
                    ent["entity_type"],
                    nm,
                    _norm_text(context_branch),
                    _norm_text(context_staff_type),
                    match_status,
                    operator,
                    ts,
                ),
            )
            alias_id = int(cur.lastrowid)
            conn.execute(
                """
                INSERT INTO entity_resolution_audits(
                    action, entity_type, source_entity_id, target_entity_id, alias_name,
                    operator, reason, before_json, after_json, created_at
                ) VALUES ('register_alias', ?, NULL, ?, ?, ?, ?, '{}', ?, ?)
                """,
                (
                    ent["entity_type"],
                    int(canonical_entity_id),
                    nm,
                    operator,
                    reason,
                    json.dumps({"alias_id": alias_id, "match_status": match_status}, ensure_ascii=False),
                    ts,
                ),
            )
            self._notify_mutation(f"entity_alias:{ent['entity_type']}:{nm}", conn=conn)
        if self._on_mutation:
            self._on_mutation("entity_alias")
        return {"alias_id": alias_id, "canonical_entity_id": int(canonical_entity_id), "alias_name": nm, "match_status": match_status}

    def confirm_merge(
        self,
        source_entity_id: int,
        target_entity_id: int,
        *,
        operator: str = "管理员",
        reason: str = "",
    ) -> Dict[str, Any]:
        """人工确认合并两个同类型实体，保留完整可撤销审计快照。"""
        src_id = int(source_entity_id)
        dst_id = int(target_entity_id)
        if src_id == dst_id:
            raise ValueError("源实体与目标实体不能相同")
        ts = now_iso()
        with self.db.transaction() as conn:
            src = conn.execute("SELECT * FROM canonical_entities WHERE id = ?", (src_id,)).fetchone()
            dst = conn.execute("SELECT * FROM canonical_entities WHERE id = ?", (dst_id,)).fetchone()
            if not src or not dst:
                raise KeyError("待合并的实体不存在")
            if src["entity_type"] != dst["entity_type"]:
                raise ValueError("不能跨实体类型合并")
            if src["status"] != "active" or dst["status"] != "active":
                raise ValueError("仅支持合并处于 active 状态的实体")

            src_aliases = [dict(r) for r in conn.execute("SELECT * FROM entity_aliases WHERE canonical_entity_id = ?", (src_id,)).fetchall()]
            before_snapshot = {"source": dict(src), "target": dict(dst), "moved_alias_ids": [int(a["id"]) for a in src_aliases]}

            conn.execute(
                "UPDATE entity_aliases SET canonical_entity_id = ?, match_status = '已明确关联' WHERE canonical_entity_id = ?",
                (dst_id, src_id),
            )
            conn.execute(
                "UPDATE canonical_entities SET status = 'merged', updated_at = ? WHERE id = ?",
                (ts, src_id),
            )
            cur = conn.execute(
                """
                INSERT INTO entity_resolution_audits(
                    action, entity_type, source_entity_id, target_entity_id, alias_name,
                    operator, reason, before_json, after_json, created_at
                ) VALUES ('confirm_merge', ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    src["entity_type"],
                    src_id,
                    dst_id,
                    src["canonical_name"],
                    operator,
                    reason or "人工确认实体合并",
                    json.dumps(before_snapshot, ensure_ascii=False),
                    json.dumps({"merged_into": dst_id, "source_status": "merged"}, ensure_ascii=False),
                    ts,
                ),
            )
            audit_id = int(cur.lastrowid)
            self._notify_mutation(f"entity_merge:{src_id}->{dst_id}", conn=conn)
        if self._on_mutation:
            self._on_mutation("entity_merge")
        return {"audit_id": audit_id, "source_entity_id": src_id, "target_entity_id": dst_id, "status": "merged"}

    def split_entity(
        self,
        canonical_entity_id: int,
        alias_name: str,
        *,
        new_branch: str = "",
        new_staff_type: str = "",
        operator: str = "管理员",
        reason: str = "",
    ) -> Dict[str, Any]:
        """将一个别名从当前实体中拆分出来，形成独立实体。"""
        eid = int(canonical_entity_id)
        nm = _norm_text(alias_name)
        if not nm:
            raise ValueError("拆分别名不能为空")
        ts = now_iso()
        with self.db.transaction() as conn:
            ent = conn.execute("SELECT * FROM canonical_entities WHERE id = ? AND status = 'active'", (eid,)).fetchone()
            if not ent:
                raise KeyError(f"未找到有效实体 ID={eid}")
            alias_row = conn.execute(
                "SELECT * FROM entity_aliases WHERE canonical_entity_id = ? AND alias_name = ? LIMIT 1",
                (eid, nm),
            ).fetchone()
            if not alias_row:
                raise KeyError(f"实体 {eid} 下未找到别名「{nm}」")

            new_key = make_stable_entity_key(
                ent["entity_type"],
                nm,
                branch=new_branch or alias_row["context_branch"],
                staff_type=new_staff_type or alias_row["context_staff_type"],
            )
            # 防止与原 key 冲突
            if new_key == ent["canonical_key"]:
                new_key = f"{new_key}:split:{alias_row['id']}"

            cur = conn.execute(
                """
                INSERT INTO canonical_entities(
                    entity_type, canonical_key, canonical_name, external_code,
                    branch, staff_type, status, meta_json, created_at, updated_at
                ) VALUES (?, ?, ?, '', ?, ?, 'active', '{}', ?, ?)
                """,
                (
                    ent["entity_type"],
                    new_key,
                    nm,
                    _norm_text(new_branch or alias_row["context_branch"]),
                    _norm_text(new_staff_type or alias_row["context_staff_type"]),
                    ts,
                    ts,
                ),
            )
            new_eid = int(cur.lastrowid)
            conn.execute(
                "UPDATE entity_aliases SET canonical_entity_id = ? WHERE id = ?",
                (new_eid, int(alias_row["id"])),
            )
            cur_a = conn.execute(
                """
                INSERT INTO entity_resolution_audits(
                    action, entity_type, source_entity_id, target_entity_id, alias_name,
                    operator, reason, before_json, after_json, created_at
                ) VALUES ('split_entity', ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    ent["entity_type"],
                    eid,
                    new_eid,
                    nm,
                    operator,
                    reason or "人工拆分实体",
                    json.dumps({"alias_id": int(alias_row["id"]), "original_entity_id": eid}, ensure_ascii=False),
                    json.dumps({"new_entity_id": new_eid, "new_key": new_key}, ensure_ascii=False),
                    ts,
                ),
            )
            audit_id = int(cur_a.lastrowid)
            self._notify_mutation(f"entity_split:{eid}->{new_eid}", conn=conn)
        if self._on_mutation:
            self._on_mutation("entity_split")
        return {"audit_id": audit_id, "original_entity_id": eid, "new_entity_id": new_eid, "alias_name": nm}

    def undo_resolution(self, audit_id: int, *, operator: str = "管理员", reason: str = "") -> Dict[str, Any]:
        """撤销指定的合并或拆分操作。"""
        aid = int(audit_id)
        ts = now_iso()
        with self.db.transaction() as conn:
            row = conn.execute("SELECT * FROM entity_resolution_audits WHERE id = ?", (aid,)).fetchone()
            if not row:
                raise KeyError(f"未找到审计记录 ID={aid}")
            action = str(row["action"])
            before = json.loads(row["before_json"] or "{}")
            after = json.loads(row["after_json"] or "{}")

            if action == "confirm_merge":
                src_id = int(row["source_entity_id"])
                moved_ids = [int(x) for x in (before.get("moved_alias_ids") or [])]
                conn.execute(
                    "UPDATE canonical_entities SET status = 'active', updated_at = ? WHERE id = ?",
                    (ts, src_id),
                )
                if moved_ids:
                    ph = ",".join("?" for _ in moved_ids)
                    conn.execute(
                        f"UPDATE entity_aliases SET canonical_entity_id = ? WHERE id IN ({ph})",
                        [src_id, *moved_ids],
                    )
            elif action == "split_entity":
                orig_id = int(before.get("original_entity_id") or row["source_entity_id"])
                new_id = int(after.get("new_entity_id") or row["target_entity_id"])
                alias_id = int(before.get("alias_id") or 0)
                if alias_id:
                    conn.execute(
                        "UPDATE entity_aliases SET canonical_entity_id = ? WHERE id = ?",
                        (orig_id, alias_id),
                    )
                conn.execute(
                    "UPDATE canonical_entities SET status = 'reverted', updated_at = ? WHERE id = ?",
                    (ts, new_id),
                )
            else:
                raise ValueError(f"操作类型 {action} 不支持自动撤销")

            conn.execute(
                """
                INSERT INTO entity_resolution_audits(
                    action, entity_type, source_entity_id, target_entity_id, alias_name,
                    operator, reason, before_json, after_json, created_at
                ) VALUES ('undo', ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    row["entity_type"],
                    row["source_entity_id"],
                    row["target_entity_id"],
                    row["alias_name"],
                    operator,
                    reason or f"撤销审计#{aid}({action})",
                    json.dumps({"reverted_audit_id": aid, "original_action": action}, ensure_ascii=False),
                    json.dumps({"reverted": True}, ensure_ascii=False),
                    ts,
                ),
            )
            self._notify_mutation(f"entity_undo:{aid}", conn=conn)
        if self._on_mutation:
            self._on_mutation("entity_undo")
        return {"reverted_audit_id": aid, "original_action": action, "status": "reverted"}

    def list_audits(self, entity_type: str = "", limit: int = 50) -> List[Dict[str, Any]]:
        with self.db.read_session() as conn:
            sql = "SELECT * FROM entity_resolution_audits"
            params: List[Any] = []
            if entity_type:
                sql += " WHERE entity_type = ?"
                params.append(entity_type)
            sql += " ORDER BY id DESC LIMIT ?"
            params.append(max(1, min(200, int(limit or 50))))
            return [dict(r) for r in conn.execute(sql, params).fetchall()]

    # ------------------------------------------------------------------
    # 关联可信度五态管理与待匹配项（回款/付款节点/验收节点）
    # ------------------------------------------------------------------

    def list_project_links(self, project_id: int) -> Dict[str, Any]:
        """返回项目全部关联记录（带五态可信度）及尚未关联的待匹配事项。"""
        pid = int(project_id)
        with self.db.read_session() as conn:
            rows = [
                dict(r)
                for r in conn.execute(
                    "SELECT * FROM entity_links WHERE project_id = ? ORDER BY id ASC",
                    (pid,),
                ).fetchall()
            ]
            # 兼容旧记录补齐 trust_state
            for r in rows:
                if not r.get("trust_state"):
                    r["trust_state"] = LINK_KIND_TO_TRUST_STATE.get(str(r.get("link_kind") or ""), "已明确关联")

            # 检测尚未关联的回款流水（多笔回款、多付款节点归属不明时不自动建立硬关联，而是列出待匹配事项）
            bl_row = conn.execute(
                "SELECT payment_plan_json, milestones_json FROM baseline_plans "
                "WHERE project_id = ? AND is_current = 1 ORDER BY version DESC LIMIT 1",
                (pid,),
            ).fetchone()
            payment_nodes = json.loads(bl_row["payment_plan_json"] or "[]") if bl_row else []
            milestones = json.loads(bl_row["milestones_json"] or "[]") if bl_row else []

            linked_receipt_ids = {
                str(r["src_id"])
                for r in rows
                if r.get("src_type") == "ledger"
                and r.get("dst_type") == "payment_node"
                and r.get("trust_state") == "已明确关联"
            }

            receipt_rows = conn.execute(
                "SELECT id, amount, occurred_date, payment_milestone, milestone_id, description "
                "FROM cost_and_cash_ledger "
                "WHERE project_id = ? AND is_voided = 0 AND entry_type IN ('回款到账', '实际回款') "
                "ORDER BY occurred_date ASC, id ASC",
                (pid,),
            ).fetchall()

            unlinked_items: List[Dict[str, Any]] = []
            for rec in receipt_rows:
                rid = str(rec["id"])
                if rid in linked_receipt_ids:
                    continue
                # 检查是否唯一匹配某个付款节点
                ms_ref = str(rec["milestone_id"] or rec["payment_milestone"] or "").strip()
                matched_node = find_payment_node(payment_nodes, ms_ref) if ms_ref else None
                if matched_node is None:
                    unlinked_items.append(
                        {
                            "item_type": "ledger_receipt",
                            "source_table": "cost_and_cash_ledger",
                            "source_id": int(rec["id"]),
                            "amount": float(rec["amount"] or 0.0),
                            "occurred_date": str(rec["occurred_date"] or ""),
                            "payment_milestone": str(rec["payment_milestone"] or ""),
                            "trust_state": "尚未关联",
                            "reason": "未指定唯一付款节点或归属不明，系统未擅自建立确定关联",
                            "candidate_payment_nodes": [
                                {"node_key": payment_node_key(n), "name": n.get("name", ""), "amount": n.get("amount", 0)}
                                for n in payment_nodes
                            ],
                        }
                    )

        return {
            "project_id": pid,
            "links": rows,
            "unlinked_items": unlinked_items,
            "payment_node_count": len(payment_nodes),
            "milestone_count": len(milestones),
        }

    def confirm_or_upsert_link(
        self,
        *,
        project_id: int,
        src_type: str,
        src_id: str,
        rel_type: str,
        dst_type: str,
        dst_id: str,
        trust_state: str = "已明确关联",
        relation_semantics: str = "verified_dependency",
        link_source: str = "manual_confirm",
        rule_version: str = "",
        evidence_ref: str = "",
        confirmed_by: str = "管理员",
        note: str = "",
    ) -> Dict[str, Any]:
        """创建或确认关联边，统一同步 trust_state 与兼容字段 link_kind。"""
        if trust_state not in LINK_TRUST_STATES:
            raise ValueError(f"不支持的关联状态：{trust_state}")
        if relation_semantics not in RELATION_SEMANTICS:
            raise ValueError(f"不支持的关系语义：{relation_semantics}")
        link_kind = TRUST_STATE_TO_LINK_KIND[trust_state]
        ts = now_iso()

        with self.db.transaction() as conn:
            existing = conn.execute(
                """
                SELECT * FROM entity_links
                WHERE project_id = ? AND src_type = ? AND src_id = ? AND rel_type = ? AND dst_type = ? AND dst_id = ?
                LIMIT 1
                """,
                (int(project_id), src_type, str(src_id), rel_type, dst_type, str(dst_id)),
            ).fetchone()
            if existing:
                # P1.3: 人工明确驳回的关系不得在后续自动同步或自动推断中被静默覆盖
                if (
                    str(existing["trust_state"] or "") == "已明确驳回"
                    and link_source not in ("manual_confirm", "manual_override")
                    and trust_state != "已明确驳回"
                ):
                    out = dict(existing)
                    out["protected_rejection"] = True
                    return out
                lid = int(existing["id"])
                conn.execute(
                    """
                    UPDATE entity_links
                    SET link_kind = ?, trust_state = ?, relation_semantics = ?,
                        link_source = ?, rule_version = ?, evidence_ref = ?,
                        confirmed_by = ?, note = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        link_kind,
                        trust_state,
                        relation_semantics,
                        link_source,
                        rule_version,
                        evidence_ref,
                        confirmed_by,
                        note,
                        ts,
                        lid,
                    ),
                )
            else:
                cur = conn.execute(
                    """
                    INSERT INTO entity_links(
                        project_id, src_type, src_id, rel_type, dst_type, dst_id,
                        link_kind, trust_state, relation_semantics, link_source,
                        rule_version, evidence_ref, confirmed_by, ref_clause, note, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?)
                    """,
                    (
                        int(project_id),
                        src_type,
                        str(src_id),
                        rel_type,
                        dst_type,
                        str(dst_id),
                        link_kind,
                        trust_state,
                        relation_semantics,
                        link_source,
                        rule_version,
                        evidence_ref,
                        confirmed_by,
                        note,
                        ts,
                        ts,
                    ),
                )
                lid = int(cur.lastrowid)
            row = dict(conn.execute("SELECT * FROM entity_links WHERE id = ?", (lid,)).fetchone())
            self._notify_mutation(f"link_confirm:{project_id}:{lid}", conn=conn)
        if self._on_mutation:
            self._on_mutation("link_confirm")
        return row

    def update_link_state(
        self,
        link_id: int,
        *,
        trust_state: str,
        operator: str = "管理员",
        note: str = "",
    ) -> Dict[str, Any]:
        """更新已有链接的五态状态（如标记存在冲突或撤销为尚未关联）。"""
        if trust_state not in LINK_TRUST_STATES:
            raise ValueError(f"不支持的关联状态：{trust_state}")
        link_kind = TRUST_STATE_TO_LINK_KIND[trust_state]
        ts = now_iso()
        with self.db.transaction() as conn:
            existing = conn.execute("SELECT * FROM entity_links WHERE id = ?", (int(link_id),)).fetchone()
            if not existing:
                raise KeyError(f"未找到关联记录 ID={link_id}")
            conn.execute(
                """
                UPDATE entity_links
                SET trust_state = ?, link_kind = ?, confirmed_by = ?, note = ?, updated_at = ?
                WHERE id = ?
                """,
                (trust_state, link_kind, operator, note or existing["note"], ts, int(link_id)),
            )
            row = dict(conn.execute("SELECT * FROM entity_links WHERE id = ?", (int(link_id),)).fetchone())
            self._notify_mutation(f"link_state:{link_id}:{trust_state}", conn=conn)
        if self._on_mutation:
            self._on_mutation("link_state")
        return row
