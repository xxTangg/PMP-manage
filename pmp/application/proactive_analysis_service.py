"""主动经营分析服务：可配置触发、多维假设生成、去重、反证修订/撤回与人工复核（严禁自动整改或审批）。"""

from __future__ import annotations

import hashlib
import json
import threading
import uuid
from datetime import date, timedelta
from typing import Any, Dict, List, Optional, Set

from pmp.application.access_control import AccessContext, AccessDeniedError
from pmp.application.analytics_query import AnalyticsQuery
from pmp.application.graph_kg_service import GraphKGService
from pmp.domain.risk_semantics import build_proactive_finding_semantics
from pmp.infra.database import Database, now_iso


ALLOWED_TRIGGERS = ("import_complete", "period_close", "scheduled", "manual")
ACTIVE_FINDING_STATUSES = ("待核实", "已标注", "已修订")


class ProactiveAnalysisService:
    """主动经营分析编排器：复用确定性指标与自主调查循环，支持去重、反证与权限隔离。"""

    def __init__(
        self,
        db: Database,
        queries: AnalyticsQuery,
        ai: Any,
        graph_kg: Optional[GraphKGService] = None,
    ) -> None:
        self.db = db
        self.queries = queries
        self.ai = ai
        self.graph_kg = graph_kg
        self._run_lock = threading.Lock()

    # ------------------------------------------------------------------
    # 配置管理
    # ------------------------------------------------------------------
    def get_config(self) -> Dict[str, Any]:
        with self.db.read_session() as conn:
            row = conn.execute(
                "SELECT * FROM proactive_configs WHERE config_key = 'default'"
            ).fetchone()
        if not row:
            return {
                "config_key": "default",
                "periodic_llm_enabled": False,
                "enabled_triggers": list(ALLOWED_TRIGGERS),
                "max_llm_calls_per_run": 12,
                "max_concurrent_runs": 1,
                "updated_by": "system",
                "updated_at": "",
            }
        return {
            "config_key": row["config_key"],
            "periodic_llm_enabled": bool(row["periodic_llm_enabled"]),
            "enabled_triggers": json.loads(row["enabled_triggers_json"] or "[]"),
            "max_llm_calls_per_run": int(row["max_llm_calls_per_run"] or 12),
            "max_concurrent_runs": int(row["max_concurrent_runs"] or 1),
            "updated_by": row["updated_by"],
            "updated_at": row["updated_at"],
        }

    def update_config(
        self,
        payload: Dict[str, Any],
        *,
        access_context: Optional[AccessContext] = None,
    ) -> Dict[str, Any]:
        role = getattr(access_context, "role", "admin") if access_context else "admin"
        operator = getattr(access_context, "user_id", "admin") if access_context else "admin"
        if "periodic_llm_enabled" in payload and bool(payload["periodic_llm_enabled"]) and role != "admin":
            raise AccessDeniedError("仅管理员（admin）可显式开启定时/自动触发的外部大模型调用。")

        curr = self.get_config()
        periodic_llm = bool(
            payload["periodic_llm_enabled"]
            if "periodic_llm_enabled" in payload
            else curr["periodic_llm_enabled"]
        )
        triggers_raw = payload.get("enabled_triggers", curr["enabled_triggers"])
        triggers = [t for t in triggers_raw if t in ALLOWED_TRIGGERS] or list(ALLOWED_TRIGGERS)
        max_calls = max(1, min(30, int(payload.get("max_llm_calls_per_run", curr["max_llm_calls_per_run"]))))
        max_conc = max(1, min(3, int(payload.get("max_concurrent_runs", curr["max_concurrent_runs"]))))
        ts = now_iso()

        with self.db.transaction() as conn:
            conn.execute(
                """
                INSERT INTO proactive_configs(
                    config_key, periodic_llm_enabled, enabled_triggers_json,
                    max_llm_calls_per_run, max_concurrent_runs, updated_by, updated_at
                ) VALUES ('default', ?, ?, ?, ?, ?, ?)
                ON CONFLICT(config_key) DO UPDATE SET
                    periodic_llm_enabled = excluded.periodic_llm_enabled,
                    enabled_triggers_json = excluded.enabled_triggers_json,
                    max_llm_calls_per_run = excluded.max_llm_calls_per_run,
                    max_concurrent_runs = excluded.max_concurrent_runs,
                    updated_by = excluded.updated_by,
                    updated_at = excluded.updated_at
                """,
                (
                    1 if periodic_llm else 0,
                    json.dumps(triggers, ensure_ascii=False),
                    max_calls,
                    max_conc,
                    str(operator)[:64],
                    ts,
                ),
            )
        return self.get_config()

    # ------------------------------------------------------------------
    # 权限与数据就绪检查
    # ------------------------------------------------------------------
    def _allowed_project_ids(self, access_context: Optional[AccessContext]) -> Optional[Set[int]]:
        if not access_context or access_context.is_full_access:
            return None
        with self.db.read_session() as conn:
            rows = conn.execute("SELECT id, branch, project_manager, is_confidential FROM projects").fetchall()
        return {int(r["id"]) for r in rows if access_context.can_access_project(dict(r))}

    def _check_data_readiness(self, allowed_ids: Optional[Set[int]]) -> Dict[str, Any]:
        with self.db.read_session() as conn:
            rows = conn.execute("SELECT id FROM projects").fetchall()
        all_ids = [int(r["id"]) for r in rows]
        visible_ids = [pid for pid in all_ids if allowed_ids is None or pid in allowed_ids]
        if not visible_ids:
            return {"ready": False, "reason": "当前权限范围内暂无可用项目台账数据，跳过主动扫描。", "project_count": 0}
        return {"ready": True, "reason": "", "project_count": len(visible_ids)}

    # ------------------------------------------------------------------
    # 多维假设发现（真实台账信号，不硬编码特定项目名）
    # ------------------------------------------------------------------
    def _discover_hypotheses(
        self,
        *,
        allowed_ids: Optional[Set[int]],
        as_of: Optional[date] = None,
    ) -> Dict[str, Any]:
        all_items = self.queries.list_projects(as_of=as_of)
        scoped_items = [
            it for it in all_items
            if allowed_ids is None or int(it["project"]["id"]) in allowed_ids
        ]
        proj_map = {int(it["project"]["id"]): it for it in scoped_items}
        scoped_pids = sorted(proj_map.keys())
        hypotheses: List[Dict[str, Any]] = []
        rule_alerts_count = sum(
            1 for it in scoped_items if (it.get("metrics") or {}).get("overall_alert_level") in ("红", "橙")
        )

        if not scoped_pids:
            return {"hypotheses": [], "rule_alerts_count": 0, "scoped_project_ids": []}

        placeholders = ",".join("?" for _ in scoped_pids)
        with self.db.read_session() as conn:
            # 1) 同一供应商/往来单位在多项目成本异常或集中超支
            vendor_rows = conn.execute(
                f"""
                SELECT trim(counterparty) AS vendor,
                       project_id,
                       count(*) AS entry_cnt,
                       round(sum(amount), 2) AS total_cost
                FROM cost_and_cash_ledger
                WHERE is_voided = 0
                  AND entry_type IN ('实际成本', '成本')
                  AND trim(coalesce(counterparty, '')) <> ''
                  AND project_id IN ({placeholders})
                GROUP BY trim(counterparty), project_id
                """,
                tuple(scoped_pids),
            ).fetchall()

            by_vendor: Dict[str, List[Dict[str, Any]]] = {}
            for r in vendor_rows:
                v = str(r["vendor"] or "").strip()
                if not v:
                    continue
                by_vendor.setdefault(v, []).append({
                    "project_id": int(r["project_id"]),
                    "entry_cnt": int(r["entry_cnt"]),
                    "total_cost": float(r["total_cost"] or 0.0),
                })

            for vendor, entries in sorted(by_vendor.items()):
                if len(entries) < 2:
                    continue
                overrun_projs = []
                total_vendor_spend = 0.0
                for ent in entries:
                    pid = ent["project_id"]
                    total_vendor_spend += ent["total_cost"]
                    it = proj_map.get(pid)
                    m = (it or {}).get("metrics") or {}
                    if float(m.get("cost_variance") or 0.0) > 0 or float(m.get("eac_variance") or 0.0) > 0 or ent["total_cost"] >= 100000:
                        overrun_projs.append({
                            "project_id": pid,
                            "project_name": it["project"]["name"] if it else f"项目#{pid}",
                            "vendor_cost": ent["total_cost"],
                            "cost_variance": round(float(m.get("cost_variance") or 0.0), 2),
                        })
                if len(overrun_projs) >= 2:
                    pids = sorted(x["project_id"] for x in overrun_projs)
                    fp_payload = {"vendor": vendor, "projects": overrun_projs}
                    hypotheses.append({
                        "finding_key": f"proactive:vendor_cross_cost:{hashlib.sha1(vendor.encode('utf-8')).hexdigest()[:12]}",
                        "hypothesis_type": "vendor_cross_project_cost",
                        "title": f"供应商「{vendor}」在 {len(overrun_projs)} 个项目同步出现成本异常",
                        "summary": f"台账显示供应商「{vendor}」在 {len(overrun_projs)} 个项目累计发生成本 {total_vendor_spend:,.0f} 元，且相关项目均出现成本超支或大额集中支出，需排查是否存在分包单价抬升、重复结算或串项归集。",
                        "severity": "高" if len(overrun_projs) >= 3 or total_vendor_spend >= 500000 else "中",
                        "confidence_level": "高",
                        "project_ids": pids,
                        "evidence": overrun_projs,
                        "evidence_fingerprint": hashlib.sha256(json.dumps(fp_payload, sort_keys=True, ensure_ascii=False).encode("utf-8")).hexdigest()[:24],
                        "question": f"请跨项目核查供应商「{vendor}」在项目 {', '.join(x['project_name'] for x in overrun_projs)} 中的合同、成本台账与超支原因。",
                    })

            # 2) 收入/合同规模增长或推进中，但毛利率明显下滑
            sql_cost_rows = conn.execute(
                f"""
                SELECT project_id, round(sum(amount), 2) AS total_cost
                FROM cost_and_cash_ledger
                WHERE is_voided = 0
                  AND entry_type IN ('实际成本', '成本')
                  AND project_id IN ({placeholders})
                GROUP BY project_id
                """,
                tuple(scoped_pids),
            ).fetchall()
            sql_cost_by_pid = {int(r["project_id"]): float(r["total_cost"] or 0.0) for r in sql_cost_rows}

            for pid, it in proj_map.items():
                p = it["project"]
                m = it.get("metrics") or {}
                contract_amt = float(m.get("contract_amount") or 0.0)
                if contract_amt <= 0:
                    continue
                actual_cost = max(float(m.get("actual_cost") or 0.0), sql_cost_by_pid.get(pid, 0.0))
                target_mr = float(p.get("target_margin_rate") or 0.0)
                if m.get("estimated_gross_profit_reliable") and sql_cost_by_pid.get(pid, 0.0) <= float(m.get("actual_cost") or 0.0) + 1e-6:
                    est_mr = float(m.get("estimated_margin_rate") or 0.0)
                    basis_label = "可靠预计毛利率"
                elif actual_cost > 0:
                    est_mr = round((contract_amt - actual_cost) / contract_amt * 100.0, 2)
                    basis_label = "已发生成本折算毛利率"
                else:
                    continue
                drop_pp = round(target_mr - est_mr, 2)
                if drop_pp >= 3.0:
                    fp_payload = {
                        "pid": pid,
                        "target_mr": target_mr,
                        "est_mr": est_mr,
                        "actual_cost": round(actual_cost, 2),
                    }
                    hypotheses.append({
                        "finding_key": f"proactive:margin_drop:{pid}",
                        "hypothesis_type": "revenue_margin_divergence",
                        "title": f"项目「{p['name']}」预计毛利率较目标下滑 {drop_pp:.1f} 个百分点",
                        "summary": f"项目合同额 {contract_amt:,.0f} 元，目标毛利率 {target_mr:.1f}%，当前{basis_label}降至 {est_mr:.1f}%（主要超支科目：{m.get('top_overrun_category') or '待核实'}），呈现规模推进但盈利能力下滑背离。",
                        "severity": "高" if est_mr < 0 or drop_pp >= 8.0 else "中",
                        "confidence_level": "高" if m.get("estimated_gross_profit_reliable") else "中",
                        "project_ids": [pid],
                        "evidence": [fp_payload],
                        "evidence_fingerprint": hashlib.sha256(json.dumps(fp_payload, sort_keys=True).encode("utf-8")).hexdigest()[:24],
                        "question": f"请调查项目「{p['name']}」（ID={pid}）目标毛利率 {target_mr:.1f}% 下滑至 {est_mr:.1f}% 的成本与变更根因。",
                    })

            # 3) 同一客户出现普遍验收拖延或开票后流转停滞
            by_customer: Dict[str, List[Dict[str, Any]]] = {}
            inv_rows = conn.execute(
                f"""
                SELECT project_id, count(*) AS cnt, round(sum(amount), 2) AS amt
                FROM invoice_trackings
                WHERE is_voided = 0
                  AND customer_flow_status IN ('待确认', '停滞', '已退回', '审核卡点')
                  AND project_id IN ({placeholders})
                GROUP BY project_id
                """,
                tuple(scoped_pids),
            ).fetchall()
            inv_map = {int(r["project_id"]): {"cnt": int(r["cnt"]), "amt": float(r["amt"] or 0.0)} for r in inv_rows}

            for pid, it in proj_map.items():
                p = it["project"]
                cust = str(p.get("customer_name") or "").strip()
                if not cust:
                    continue
                m = it.get("metrics") or {}
                sch = m.get("schedule") or {}
                delay_pct = float(sch.get("delay_ratio_pct") or 0.0)
                unverified = bool(sch.get("has_unverified_completions"))
                inv_stagnant = inv_map.get(pid)
                if delay_pct >= 15.0 or unverified or inv_stagnant:
                    by_customer.setdefault(cust, []).append({
                        "project_id": pid,
                        "project_name": p["name"],
                        "delay_ratio_pct": round(delay_pct, 1),
                        "has_unverified_completions": unverified,
                        "stagnant_invoices": inv_stagnant,
                    })

            for cust, items in sorted(by_customer.items()):
                if len(items) < 2:
                    continue
                pids = sorted(x["project_id"] for x in items)
                fp_payload = {"customer": cust, "items": items}
                hypotheses.append({
                    "finding_key": f"proactive:cust_accept_delay:{hashlib.sha1(cust.encode('utf-8')).hexdigest()[:12]}",
                    "hypothesis_type": "customer_acceptance_delay",
                    "title": f"客户「{cust}」名下 {len(items)} 个项目出现普遍验收/流转拖延",
                    "summary": f"客户「{cust}」关联的 {len(items)} 个项目均出现交付延期、完工缺证明或开票流转停滞现象，提示可能存在客户侧集中卡点或系统性验收阻塞。",
                    "severity": "高" if len(items) >= 3 else "中",
                    "confidence_level": "高",
                    "project_ids": pids,
                    "evidence": items,
                    "evidence_fingerprint": hashlib.sha256(json.dumps(fp_payload, sort_keys=True, ensure_ascii=False).encode("utf-8")).hexdigest()[:24],
                    "question": f"请分析客户「{cust}」相关项目（{', '.join(x['project_name'] for x in items)}）普遍验收拖延与开票停滞的共性原因。",
                })

            # 4) 预算调整/未批漂移掩盖实际成本超支
            bl_rows = conn.execute(
                f"""
                SELECT project_id,
                       count(*) AS ver_cnt,
                       min(CASE WHEN version = 1 THEN total_target_cost END) AS v1_cost,
                       max(CASE WHEN is_current = 1 THEN total_target_cost END) AS curr_cost,
                       max(CASE WHEN is_current = 1 THEN unapproved_drift_json END) AS drift_json
                FROM baseline_plans
                WHERE project_id IN ({placeholders})
                GROUP BY project_id
                """,
                tuple(scoped_pids),
            ).fetchall()
            for r in bl_rows:
                pid = int(r["project_id"])
                it = proj_map.get(pid)
                if not it:
                    continue
                p = it["project"]
                m = it.get("metrics") or {}
                v1_cost = float(r["v1_cost"] or 0.0)
                curr_cost = float(r["curr_cost"] or 0.0)
                actual_cost = float(m.get("actual_cost") or 0.0)
                drift = json.loads(r["drift_json"] or "{}")
                has_drift = bool(drift)
                budget_inflated = int(r["ver_cnt"] or 0) >= 2 and v1_cost > 0 and curr_cost > v1_cost * 1.08
                if has_drift or (budget_inflated and actual_cost > v1_cost):
                    fp_payload = {
                        "pid": pid,
                        "ver_cnt": int(r["ver_cnt"] or 0),
                        "v1_cost": round(v1_cost, 2),
                        "curr_cost": round(curr_cost, 2),
                        "actual_cost": round(actual_cost, 2),
                        "has_drift": has_drift,
                    }
                    hypotheses.append({
                        "finding_key": f"proactive:budget_masking:{pid}",
                        "hypothesis_type": "budget_adjustment_masking",
                        "title": f"项目「{p['name']}」存在预算调增或未批漂移，可能掩盖实际成本超支",
                        "summary": f"项目基线共 {int(r['ver_cnt'])} 个版本（初版目标成本 {v1_cost:,.0f} 元，当前 {curr_cost:,.0f} 元），当前实际发生成本 {actual_cost:,.0f} 元{'，且存在未批基线漂移' if has_drift else ''}，需核查是否通过调高预算掩盖真实超支。",
                        "severity": "高" if has_drift or actual_cost > curr_cost else "中",
                        "confidence_level": "高",
                        "project_ids": [pid],
                        "evidence": [fp_payload],
                        "evidence_fingerprint": hashlib.sha256(json.dumps(fp_payload, sort_keys=True).encode("utf-8")).hexdigest()[:24],
                        "question": f"请对比项目「{p['name']}」（ID={pid}）历次基线变更与实际成本台账，核查是否存在预算调整掩盖超支问题。",
                    })

            # 5) 持续成本/工时投入但回款未同步改善
            as_of_date = as_of or date.today()
            cutoff = (as_of_date - timedelta(days=90)).isoformat()
            as_of_iso = as_of_date.isoformat()
            recent_cost_rows = conn.execute(
                f"""
                SELECT project_id,
                       count(*) AS cost_cnt,
                       round(sum(amount), 2) AS recent_cost
                FROM cost_and_cash_ledger
                WHERE is_voided = 0
                  AND entry_type IN ('实际成本', '成本')
                  AND occurred_date >= ?
                  AND occurred_date <= ?
                  AND project_id IN ({placeholders})
                GROUP BY project_id
                """,
                (cutoff, as_of_iso, *scoped_pids),
            ).fetchall()
            recent_cash_rows = conn.execute(
                f"""
                SELECT project_id, round(sum(amount), 2) AS recent_cash
                FROM cost_and_cash_ledger
                WHERE is_voided = 0
                  AND entry_type IN ('回款到账', '回款')
                  AND occurred_date >= ?
                  AND occurred_date <= ?
                  AND project_id IN ({placeholders})
                GROUP BY project_id
                """,
                (cutoff, as_of_iso, *scoped_pids),
            ).fetchall()
            recent_cash_map = {int(r["project_id"]): float(r["recent_cash"] or 0.0) for r in recent_cash_rows}
            for r in recent_cost_rows:
                pid = int(r["project_id"])
                recent_cost = float(r["recent_cost"] or 0.0)
                recent_cash = recent_cash_map.get(pid, 0.0)
                it = proj_map.get(pid)
                if not it:
                    continue
                p = it["project"]
                m = it.get("metrics") or {}
                overdue_amt = float((m.get("receivable") or {}).get("total_overdue_amount") or 0.0)
                if recent_cost >= 50000 and recent_cash <= 0 and (overdue_amt > 0 or float(m.get("collection_rate_pct") or 0.0) < 40.0):
                    fp_payload = {
                        "pid": pid,
                        "recent_cost": recent_cost,
                        "recent_cash": recent_cash,
                        "overdue_amt": round(overdue_amt, 2),
                    }
                    hypotheses.append({
                        "finding_key": f"proactive:cost_no_cash:{pid}",
                        "hypothesis_type": "ongoing_cost_no_collection",
                        "title": f"项目「{p['name']}」近90天持续投入 {recent_cost:,.0f} 元但回款无改善",
                        "summary": f"近90天该项目发生成本 {recent_cost:,.0f} 元，期间回款 {recent_cash:,.0f} 元，当前逾期应收 {overdue_amt:,.0f} 元，需核查验收卡点或资金垫付风险。",
                        "severity": "高" if overdue_amt > 0 else "中",
                        "confidence_level": "高",
                        "project_ids": [pid],
                        "evidence": [fp_payload],
                        "evidence_fingerprint": hashlib.sha256(json.dumps(fp_payload, sort_keys=True).encode("utf-8")).hexdigest()[:24],
                        "question": f"请调查项目「{p['name']}」（ID={pid}）近三个月持续投入但回款未改善的根因及阻塞环节。",
                    })

        return {
            "hypotheses": hypotheses,
            "rule_alerts_count": rule_alerts_count,
            "scoped_project_ids": scoped_pids,
        }

    # ------------------------------------------------------------------
    # 执行主动分析任务（支持去重、反证修订/撤回、预算与离线降级）
    # ------------------------------------------------------------------
    def run_proactive_scan(
        self,
        *,
        trigger_type: str = "manual",
        trigger_source: str = "",
        use_llm: Optional[bool] = None,
        access_context: Optional[AccessContext] = None,
        as_of: Optional[date] = None,
    ) -> Dict[str, Any]:
        t_type = trigger_type if trigger_type in ALLOWED_TRIGGERS else "manual"
        cfg = self.get_config()
        if t_type not in (cfg.get("enabled_triggers") or ALLOWED_TRIGGERS):
            return {"status": "skipped", "reason": f"触发器 {t_type} 已在配置中禁用。"}

        actor = getattr(access_context, "user_id", "system") if access_context else "system"
        role = getattr(access_context, "role", "admin") if access_context else "admin"
        allowed_ids = self._allowed_project_ids(access_context)
        src_ver = self.db.get_source_version()
        task_key = f"pt-{uuid.uuid4().hex[:12]}"
        ts_start = now_iso()

        if not self._run_lock.acquire(blocking=False):
            return {"status": "skipped", "reason": "已有主动经营分析任务正在执行，请稍后再试（并发保护）。"}

        try:
            readiness = self._check_data_readiness(allowed_ids)
            with self.db.transaction() as conn:
                cur = conn.execute(
                    """
                    INSERT INTO proactive_tasks(
                        task_key, trigger_type, trigger_source, status, data_revision, source_fingerprint,
                        user_id, role, scope_json, started_at, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        task_key,
                        t_type,
                        str(trigger_source or t_type)[:120],
                        "running" if readiness["ready"] else "skipped",
                        int(src_ver["data_revision"]),
                        str(src_ver["source_fingerprint"]),
                        str(actor)[:64],
                        str(role)[:32],
                        json.dumps({"allowed_project_ids": sorted(allowed_ids) if allowed_ids is not None else "all"}, ensure_ascii=False),
                        ts_start,
                        ts_start,
                    ),
                )
                task_id = int(cur.lastrowid)

            if not readiness["ready"]:
                with self.db.transaction() as conn:
                    conn.execute(
                        "UPDATE proactive_tasks SET finished_at = ?, error_message = ? WHERE id = ?",
                        (now_iso(), readiness["reason"], task_id),
                    )
                return {
                    "task_id": task_id,
                    "task_key": task_key,
                    "status": "skipped",
                    "reason": readiness["reason"],
                    "findings_created": 0,
                    "findings_updated": 0,
                    "findings_retracted": 0,
                }

            # 确定本次是否允许调用外部大模型
            if t_type == "manual":
                allow_llm = bool(self.ai.client.enabled and (use_llm if use_llm is not None else True))
            else:
                allow_llm = bool(
                    self.ai.client.enabled
                    and cfg.get("periodic_llm_enabled", False)
                    and (use_llm if use_llm is not None else True)
                )

            disc = self._discover_hypotheses(allowed_ids=allowed_ids, as_of=as_of)
            hypotheses = disc["hypotheses"]
            discovered_keys = {h["finding_key"] for h in hypotheses}

            created_cnt = 0
            updated_cnt = 0
            retracted_cnt = 0
            dedup_skipped_cnt = 0
            llm_calls_used = 0
            retry_cnt = 0
            max_budget = int(cfg.get("max_llm_calls_per_run") or 12)
            now_str = now_iso()

            with self.db.read_session() as conn:
                existing_rows = conn.execute("SELECT * FROM proactive_findings").fetchall()
            existing_by_key = {str(r["finding_key"]): dict(r) for r in existing_rows}

            for h in hypotheses:
                fkey = h["finding_key"]
                efp = h["evidence_fingerprint"]
                prev = existing_by_key.get(fkey)

                # 去重：无新证据且非已撤回状态时，不重复生成
                if prev and prev["status"] != "已撤回" and prev["evidence_fingerprint"] == efp:
                    dedup_skipped_cnt += 1
                    continue

                analysis_mode = "deterministic_rules"
                summary_text = h["summary"]
                charts: List[Dict[str, Any]] = []
                graph_paths: List[Dict[str, Any]] = []
                report_id: Optional[int] = None

                # 若允许调用外部大模型且在预算内，基于后端已核实的确定性证据单轮精炼分析（1 条假设 = 1 次 LLM 调用，避免多轮 Agent 循环放大 Token）
                if allow_llm and llm_calls_used < max_budget:
                    for attempt in range(2):
                        try:
                            llm_calls_used += 1
                            proactive_sys = (
                                "你是资深项目经营风险分析师。请严格基于后端确定性引擎已经提取的异常事实与证据，"
                                "输出简明、可落地的中文 Markdown 研判（不超过 350 字，含：核心异常与影响、可能根因与待核查点、建议核实动作与责任岗位）。"
                                "严禁编造输入以外的金额或事实。"
                            )
                            proactive_user = json.dumps(
                                {
                                    "title": h["title"],
                                    "hypothesis_type": h["hypothesis_type"],
                                    "severity": h["severity"],
                                    "deterministic_summary": h["summary"],
                                    "project_ids": h["project_ids"],
                                    "evidence": h["evidence"],
                                },
                                ensure_ascii=False,
                            )
                            chat_res = self.ai.client.chat_with_meta(
                                proactive_sys,
                                proactive_user,
                                temperature=0.2,
                                max_tokens=600,
                            )
                            llm_text = str(chat_res.get("content") or "").strip()
                            if llm_text:
                                analysis_mode = "llm"
                                summary_text = llm_text[:1200]
                                saved_rep = self.ai.save_investigation_report(
                                    {
                                        "title": f"主动发现：{h['title'][:40]}",
                                        "question": h["question"],
                                        "scope": {"project_ids": h["project_ids"], "proactive_task_id": task_id},
                                        "data_revision": int(src_ver["data_revision"]),
                                        "source_fingerprint": str(src_ver["source_fingerprint"]),
                                        "mode": "llm",
                                        "model": str(chat_res.get("model") or ""),
                                        "markdown_content": llm_text,
                                        "round_logs": [
                                            {
                                                "round": 1,
                                                "purpose": "主动扫描单轮证据研判",
                                                "tool": "deterministic_evidence",
                                                "summary": h["summary"][:160],
                                                "evidence_ids": ["E1"],
                                                "status": "ok",
                                            }
                                        ],
                                        "evidence_index": [
                                            {
                                                "evidence_id": "E1",
                                                "round": 1,
                                                "tool": "deterministic_evidence",
                                                "summary": h["summary"][:160],
                                                "project_ids": h["project_ids"],
                                                "key_numbers": [],
                                                "links": [f"#/projects/{pid}/overview" for pid in h["project_ids"]],
                                                "data_revision": int(src_ver["data_revision"]),
                                                "has_conflict": False,
                                            }
                                        ],
                                    },
                                    access_context=access_context,
                                )
                                report_id = saved_rep.get("id")
                            break
                        except Exception:
                            if attempt == 0:
                                retry_cnt += 1
                            else:
                                analysis_mode = "deterministic_rules"

                with self.db.transaction() as conn:
                    if prev:
                        new_rev = int(prev.get("revision_count") or 0) + 1
                        rev_note = f"依据 data_revision={src_ver['data_revision']} 新证据自动修订（原状态：{prev['status']}）"
                        conn.execute(
                            """
                            UPDATE proactive_findings
                            SET task_id = ?, title = ?, summary = ?, severity = ?, confidence_level = ?,
                                status = '已修订', analysis_mode = ?, evidence_fingerprint = ?,
                                evidence_json = ?, project_ids_json = ?, graph_paths_json = ?,
                                charts_json = ?, report_id = COALESCE(?, report_id),
                                revision_count = ?, revision_note = ?, data_revision = ?, updated_at = ?
                            WHERE finding_key = ?
                            """,
                            (
                                task_id,
                                h["title"],
                                summary_text,
                                h["severity"],
                                h["confidence_level"],
                                analysis_mode,
                                efp,
                                json.dumps(h["evidence"], ensure_ascii=False),
                                json.dumps(h["project_ids"], ensure_ascii=False),
                                json.dumps(graph_paths, ensure_ascii=False),
                                json.dumps(charts, ensure_ascii=False),
                                report_id,
                                new_rev,
                                rev_note,
                                int(src_ver["data_revision"]),
                                now_str,
                                fkey,
                            ),
                        )
                        updated_cnt += 1
                    else:
                        conn.execute(
                            """
                            INSERT INTO proactive_findings(
                                finding_key, task_id, hypothesis_type, title, summary, severity, confidence_level,
                                status, analysis_mode, evidence_fingerprint, evidence_json, project_ids_json,
                                graph_paths_json, charts_json, report_id, revision_count, revision_note,
                                data_revision, created_at, updated_at
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, '待核实', ?, ?, ?, ?, ?, ?, ?, 0, '', ?, ?, ?)
                            """,
                            (
                                fkey,
                                task_id,
                                h["hypothesis_type"],
                                h["title"],
                                summary_text,
                                h["severity"],
                                h["confidence_level"],
                                analysis_mode,
                                efp,
                                json.dumps(h["evidence"], ensure_ascii=False),
                                json.dumps(h["project_ids"], ensure_ascii=False),
                                json.dumps(graph_paths, ensure_ascii=False),
                                json.dumps(charts, ensure_ascii=False),
                                report_id,
                                int(src_ver["data_revision"]),
                                now_str,
                                now_str,
                            ),
                        )
                        created_cnt += 1

            # 反证撤回：历史活跃发现在本次全量扫描中不再成立（且所属项目都在本次权限范围内）
            for fkey, prev in existing_by_key.items():
                if prev["status"] not in ACTIVE_FINDING_STATUSES:
                    continue
                if fkey in discovered_keys:
                    continue
                prev_pids = set(json.loads(prev.get("project_ids_json") or "[]"))
                if allowed_ids is not None and prev_pids and not prev_pids.issubset(allowed_ids):
                    continue
                with self.db.transaction() as conn:
                    conn.execute(
                        """
                        UPDATE proactive_findings
                        SET status = '已撤回',
                            revision_count = revision_count + 1,
                            revision_note = ?,
                            data_revision = ?,
                            updated_at = ?
                        WHERE finding_key = ?
                        """,
                        (
                            f"最新台账（rev={src_ver['data_revision']}）反证显示原异常前提已消除，系统自动撤回该发现。",
                            int(src_ver["data_revision"]),
                            now_str,
                            fkey,
                        ),
                    )
                retracted_cnt += 1

            with self.db.transaction() as conn:
                conn.execute(
                    """
                    UPDATE proactive_tasks
                    SET status = 'completed',
                        hypotheses_count = ?,
                        findings_created = ?,
                        findings_updated = ?,
                        findings_retracted = ?,
                        llm_used = ?,
                        llm_calls_used = ?,
                        retry_count = ?,
                        finished_at = ?
                    WHERE id = ?
                    """,
                    (
                        len(hypotheses),
                        created_cnt,
                        updated_cnt,
                        retracted_cnt,
                        1 if (allow_llm and llm_calls_used > 0) else 0,
                        llm_calls_used,
                        retry_cnt,
                        now_iso(),
                        task_id,
                    ),
                )

            offline_notice = ""
            if not allow_llm:
                if not self.ai.client.enabled:
                    offline_notice = "外部大模型未配置密钥，本次主动扫描使用确定性规则生成发现并保留全部常规预警。"
                elif t_type != "manual" and not cfg.get("periodic_llm_enabled", False):
                    offline_notice = "定时/自动触发外部大模型开关默认关闭，本次自动扫描仅运行确定性规则发现。"

            return {
                "task_id": task_id,
                "task_key": task_key,
                "status": "completed",
                "trigger_type": t_type,
                "llm_used": bool(allow_llm and llm_calls_used > 0),
                "llm_calls_used": llm_calls_used,
                "hypotheses_count": len(hypotheses),
                "findings_created": created_cnt,
                "findings_updated": updated_cnt,
                "findings_retracted": retracted_cnt,
                "dedup_skipped": dedup_skipped_cnt,
                "rule_alerts_count": disc["rule_alerts_count"],
                "offline_notice": offline_notice,
            }
        finally:
            self._run_lock.release()

    def on_import_complete(
        self,
        *,
        batch_id: Optional[int] = None,
        operator: str = "system",
    ) -> Dict[str, Any]:
        """导入完成后的轻量主动扫描钩子（默认不调用外部 LLM，除非管理员显式开启）。"""
        return self.run_proactive_scan(
            trigger_type="import_complete",
            trigger_source=f"batch_id={batch_id}" if batch_id else f"import:{operator}",
        )

    # ------------------------------------------------------------------
    # 查询与人工复核（仅标注/忽略/继续调查，严禁自动整改或审批）
    # ------------------------------------------------------------------
    @staticmethod
    def _decode_finding(row: Any) -> Dict[str, Any]:
        keys = row.keys() if hasattr(row, "keys") else []
        item = {
            "id": int(row["id"]),
            "finding_key": row["finding_key"],
            "task_id": row["task_id"],
            "hypothesis_type": row["hypothesis_type"],
            "title": row["title"],
            "summary": row["summary"],
            "severity": row["severity"],
            "confidence_level": row["confidence_level"],
            "status": row["status"],
            "analysis_mode": row["analysis_mode"],
            "evidence_fingerprint": row["evidence_fingerprint"],
            "evidence": json.loads(row["evidence_json"] or "[]"),
            "project_ids": json.loads(row["project_ids_json"] or "[]"),
            "graph_paths": json.loads(row["graph_paths_json"] or "[]"),
            "charts": json.loads(row["charts_json"] or "[]"),
            "report_id": row["report_id"],
            "promoted_case_id": row["promoted_case_id"] if "promoted_case_id" in keys else None,
            "revision_count": int(row["revision_count"] or 0),
            "revision_note": row["revision_note"],
            "user_note": row["user_note"],
            "reviewed_by": row["reviewed_by"],
            "reviewed_at": row["reviewed_at"],
            "data_revision": int(row["data_revision"] or 0),
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
        }
        item["semantics"] = build_proactive_finding_semantics(item)
        return item

    def list_tasks(self, *, limit: int = 20) -> List[Dict[str, Any]]:
        lim = max(1, min(100, int(limit or 20)))
        with self.db.read_session() as conn:
            rows = conn.execute("SELECT * FROM proactive_tasks ORDER BY id DESC LIMIT ?", (lim,)).fetchall()
        return [dict(r) for r in rows]

    def list_findings(
        self,
        *,
        status: Optional[str] = None,
        include_retracted: bool = True,
        access_context: Optional[AccessContext] = None,
        limit: int = 50,
    ) -> List[Dict[str, Any]]:
        lim = max(1, min(200, int(limit or 50)))
        allowed_ids = self._allowed_project_ids(access_context)
        with self.db.read_session() as conn:
            rows = conn.execute("SELECT * FROM proactive_findings ORDER BY id DESC LIMIT ?", (lim,)).fetchall()
        items = [self._decode_finding(r) for r in rows]
        result: List[Dict[str, Any]] = []
        for it in items:
            if not include_retracted and it["status"] == "已撤回":
                continue
            if status and it["status"] != status:
                continue
            pids = {int(x) for x in (it.get("project_ids") or []) if str(x).isdigit()}
            if allowed_ids is not None and pids and not pids.issubset(allowed_ids):
                continue
            result.append(it)
        return result

    def get_finding(
        self,
        finding_id: int,
        *,
        access_context: Optional[AccessContext] = None,
    ) -> Dict[str, Any]:
        with self.db.read_session() as conn:
            row = conn.execute("SELECT * FROM proactive_findings WHERE id = ?", (int(finding_id),)).fetchone()
        if not row:
            raise ValueError(f"未找到主动经营发现 ID={finding_id}。")
        item = self._decode_finding(row)
        allowed_ids = self._allowed_project_ids(access_context)
        pids = {int(x) for x in (item.get("project_ids") or []) if str(x).isdigit()}
        if allowed_ids is not None and pids and not pids.issubset(allowed_ids):
            raise AccessDeniedError("当前用户无权查看包含越权项目的主动发现。")
        return item

    def review_finding(
        self,
        finding_id: int,
        *,
        action: str,
        note: str = "",
        access_context: Optional[AccessContext] = None,
    ) -> Dict[str, Any]:
        item = self.get_finding(finding_id, access_context=access_context)
        actor = getattr(access_context, "user_id", "operator") if access_context else "operator"
        act = (action or "").strip().lower()
        status_map = {
            "annotate": "已标注",
            "dismiss": "已忽略",
            "reopen": "待核实",
        }
        if act not in status_map:
            raise ValueError("仅支持 annotate（标注）、dismiss（忽略）或 reopen（重新打开）操作。")
        ts = now_iso()
        with self.db.transaction() as conn:
            conn.execute(
                """
                UPDATE proactive_findings
                SET status = ?,
                    user_note = CASE WHEN ? <> '' THEN ? ELSE user_note END,
                    reviewed_by = ?,
                    reviewed_at = ?,
                    updated_at = ?
                WHERE id = ?
                """,
                (status_map[act], note.strip(), note.strip()[:500], str(actor)[:64], ts, ts, int(finding_id)),
            )
        return self.get_finding(finding_id, access_context=access_context)

    def followup_finding(
        self,
        finding_id: int,
        *,
        question: str = "",
        max_rounds: int = 10,
        access_context: Optional[AccessContext] = None,
    ) -> Dict[str, Any]:
        item = self.get_finding(finding_id, access_context=access_context)
        q_text = (question or "").strip() or (
            f"请基于最新台账与图谱证据继续深入调查主动发现「{item['title']}」：{item['summary']}"
        )
        res = self.ai.run_deep_investigation(
            q_text,
            max_rounds=max_rounds,
            access_context=access_context,
        )
        saved_rep = self.ai.save_investigation_report(
            {
                "title": f"主动发现深挖：{item['title'][:36]}",
                "question": q_text,
                "followup_finding_id": item["finding_key"],
                "scope": {"project_ids": item["project_ids"], "proactive_finding_id": item["id"]},
                "data_revision": res.get("source_revision"),
                "source_fingerprint": res.get("source_fingerprint"),
                "mode": res.get("mode"),
                "model": res.get("model"),
                "early_stop_reason": res.get("early_stop_reason"),
                "markdown_content": res.get("content"),
                "verification": res.get("verification"),
                "charts": res.get("charts"),
                "graph_paths": res.get("graph_paths"),
                "round_logs": res.get("round_logs"),
                "evidence_index": res.get("evidence_index"),
            },
            access_context=access_context,
        )
        with self.db.transaction() as conn:
            conn.execute(
                "UPDATE proactive_findings SET report_id = ?, updated_at = ? WHERE id = ?",
                (saved_rep.get("id"), now_iso(), int(finding_id)),
            )
        return {
            **res,
            "finding": self.get_finding(finding_id, access_context=access_context),
            "saved_report": saved_rep,
        }

    def promote_to_risk_case(
        self,
        finding_id: int,
        *,
        project_id: int,
        evidence_note: str,
        operator: str = "系统用户",
        risk_case_service: Any = None,
        access_context: Optional[AccessContext] = None,
    ) -> Dict[str, Any]:
        """将已核实的 AI 主动发现晋升为正式 RiskCase（双模型分治，严禁无证据直接转正式风险）。"""
        item = self.get_finding(finding_id, access_context=access_context)
        if item["status"] == "已撤回":
            raise ValueError("该主动发现已被最新台账反证撤回，不可转为正式风险。")
        if item["status"] == "已转正式风险" and item.get("promoted_case_id"):
            if risk_case_service is not None:
                existing_case = risk_case_service.get_case(int(item["promoted_case_id"]))
                return {"finding": item, "risk_case": existing_case, "already_promoted": True}
            return {"finding": item, "risk_case": None, "already_promoted": True}

        note = str(evidence_note or "").strip()
        if len(note) < 4:
            raise ValueError("将 AI 假设转为正式风险前，必须填写核实事实依据或证据说明（至少 4 个字符）。")

        pid = int(project_id)
        item_pids = [int(x) for x in (item.get("project_ids") or []) if str(x).isdigit()]
        if item_pids and pid not in item_pids:
            raise ValueError(f"目标项目 ID={pid} 不在该主动发现涉及的项目范围 {item_pids} 内。")

        ts = now_iso()
        today = date.today().isoformat()
        biz_key = f"promoted:{item['finding_key']}:{pid}"
        sev_map = {"高": "红", "中": "橙", "低": "黄"}
        alert_level = sev_map.get(str(item.get("severity") or "中"), "橙")
        priority = "P1" if alert_level == "红" else "P2"
        cat_map = {
            "vendor_cross_project_cost": "成本风险",
            "revenue_margin_divergence": "毛利风险",
            "customer_acceptance_delay": "进度风险",
            "budget_adjustment_masking": "成本风险",
            "ongoing_cost_no_collection": "回款风险",
        }
        category = cat_map.get(str(item.get("hypothesis_type") or ""), "经营风险")

        with self.db.transaction() as conn:
            existing = conn.execute(
                "SELECT id FROM risk_cases WHERE project_id = ? AND business_key = ?",
                (pid, biz_key),
            ).fetchone()
            if existing:
                case_id = int(existing["id"])
            else:
                cur = conn.execute(
                    """
                    INSERT INTO risk_cases (
                        case_no, project_id, business_key, rule_family, object_type, object_id,
                        category, alert_level, priority, title, confirmed_fact, missing_evidence,
                        possible_causes, policy_clause, stage_key, stage_name,
                        impact_amount, impact_days, impact_label,
                        case_status, task_status, tracking_status, risk_status,
                        residual_impact_amount, residual_impact_days,
                        owner, co_owner, due_date, deliverable, action_plan, evidence_note, review_conclusion,
                        first_seen_date, last_seen_date, reopen_count, recurrence_count, created_at, updated_at
                    ) VALUES (
                        '', ?, ?, 'promoted_finding', 'proactive_finding', ?,
                        ?, ?, ?, ?, ?, '',
                        ?, 'AI 主动线索核实转正', '', '',
                        0, 0, ?,
                        '待核实', '待办理', '未跟进', '风险持续',
                        0, 0,
                        '', '', '', '', '', ?, '',
                        ?, ?, 0, 0, ?, ?
                    )
                    """,
                    (
                        pid,
                        biz_key,
                        item["finding_key"],
                        category,
                        alert_level,
                        priority,
                        item["title"],
                        f"【经人工核实成立】{note}；原线索摘要：{item['summary']}",
                        item["summary"],
                        category,
                        note,
                        today,
                        today,
                        ts,
                        ts,
                    ),
                )
                case_id = int(cur.lastrowid)
                case_no = f"RC-{today[:4]}-{case_id:04d}"
                conn.execute("UPDATE risk_cases SET case_no = ? WHERE id = ?", (case_no, case_id))
                conn.execute(
                    """
                    INSERT INTO case_reviews (case_id, action, reviewer, before_status, after_status, metric_snapshot_json, evidence_ref, comment, created_at)
                    VALUES (?, '线索转正式风险', ?, '', '待核实', ?, ?, ?, ?)
                    """,
                    (
                        case_id,
                        str(operator or "系统用户")[:64],
                        json.dumps({"finding_id": item["id"], "finding_key": item["finding_key"]}, ensure_ascii=False),
                        f"proactive_finding:{item['id']}",
                        f"由 AI 主动发现 #{item['id']} 核实晋升：{note}",
                        ts,
                    ),
                )

            conn.execute(
                """
                UPDATE proactive_findings
                SET status = '已转正式风险',
                    promoted_case_id = ?,
                    user_note = ?,
                    reviewed_by = ?,
                    reviewed_at = ?,
                    updated_at = ?
                WHERE id = ?
                """,
                (case_id, note[:500], str(operator or "系统用户")[:64], ts, ts, int(finding_id)),
            )

        updated_finding = self.get_finding(finding_id, access_context=access_context)
        risk_case = risk_case_service.get_case(case_id) if risk_case_service is not None else {"case": {"id": case_id}}
        return {"finding": updated_finding, "risk_case": risk_case, "already_promoted": False}
