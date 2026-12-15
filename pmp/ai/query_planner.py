"""AI 经营分析 Plan-and-Execute 规划器、数据预检、批量执行与上下文预算管理。"""

from __future__ import annotations

import json
import re
import time
import unicodedata
from collections import deque
from datetime import date
from typing import Any, Callable, Dict, Iterator, List, Optional, Set, Tuple

from pmp.ai.investigation_tools import _TABLE_DESCRIPTIONS
from pmp.ai.usage_budget import ExecutionBudget
from pmp.domain.config import BRANCHES, BUSINESS_TYPES, BUSINESS_TYPE_SYNONYMS, SCALE_LEVELS

_NEGATION_OR_EXCLUDE_RE = re.compile(r"(除了|除.+外|不含|不包含|不包括|排除|非[^\u4e00-\u9fa5]*|不是|并非)")
_MULTI_CATEGORY_HINT_RE = re.compile(r"(跨分类|各类|所有分类|全部类型|所有项目|全公司|各业务类型|对比.*和|以及|还是)")


def _normalize_text(raw: str) -> str:
    return "".join(unicodedata.normalize("NFKC", raw or "").split())


def extract_explicit_scope_filters(question: str) -> Dict[str, Any]:
    """仅识别明确业务分类、已知别名、分支机构与规模，未知分类绝不回退默认映射。"""
    norm_q = _normalize_text(question)

    matched_btypes: List[str] = []
    for bt in BUSINESS_TYPES:
        short_bt = bt.replace("项目", "")
        if bt in norm_q or (len(short_bt) >= 4 and short_bt in norm_q):
            if bt not in matched_btypes:
                matched_btypes.append(bt)

    for alias, canonical in BUSINESS_TYPE_SYNONYMS.items():
        if alias in norm_q and canonical not in matched_btypes:
            matched_btypes.append(canonical)

    matched_branches = [br for br in BRANCHES if br in norm_q or br.replace("分公司", "") in norm_q]
    matched_scales = [sc for sc in SCALE_LEVELS if f"{sc}项目" in norm_q or f"{sc}级" in norm_q]

    has_negation = bool(_NEGATION_OR_EXCLUDE_RE.search(question or ""))
    multi_hint = bool(_MULTI_CATEGORY_HINT_RE.search(question or ""))
    ambiguous_or_complex = (
        has_negation
        or multi_hint
        or len(matched_btypes) > 1
        or len(matched_branches) > 1
    )

    locked_filters: Dict[str, str] = {}
    if not ambiguous_or_complex:
        if len(matched_btypes) == 1:
            locked_filters["business_type"] = matched_btypes[0]
        if len(matched_branches) == 1:
            locked_filters["branch"] = matched_branches[0]
        if len(matched_scales) == 1:
            locked_filters["scale_level"] = matched_scales[0]

    return {
        "locked_filters": locked_filters,
        "matched_business_types": matched_btypes,
        "matched_branches": matched_branches,
        "matched_scales": matched_scales,
        "has_negation": has_negation,
        "ambiguous_or_complex": ambiguous_or_complex,
    }


def run_scope_preflight(
    question: str,
    queries: Any,
    investigation_tools: Any,
    *,
    access_context: Optional[Any] = None,
    scope_override: Optional[str] = None,
    is_followup: bool = False,
) -> Dict[str, Any]:
    """数据预检：在调用任何外部大模型前锁定授权范围、样本数、快照区间与分析能力边界。"""
    allowed_ids = investigation_tools._allowed_project_ids(access_context)
    override_all = str(scope_override or "").strip().lower() == "all"
    parsed = extract_explicit_scope_filters(question)

    locked_filters: Dict[str, str] = {} if override_all else dict(parsed["locked_filters"])
    ambiguous_or_complex = bool(parsed["ambiguous_or_complex"] or is_followup or override_all)

    # 权限范围内全量可见项目检查（绝不暴露越权数据）
    all_rows = investigation_tools._filter_rows_by_access(
        queries.list_projects(),
        allowed_ids,
    )
    authorized_total = len(all_rows)
    authorized_pids = [int(r["project"]["id"]) for r in all_rows]

    if locked_filters:
        matched_rows = [
            r
            for r in all_rows
            if (not locked_filters.get("business_type") or r["project"].get("business_type") == locked_filters["business_type"])
            and (not locked_filters.get("branch") or r["project"].get("branch") == locked_filters["branch"])
            and (not locked_filters.get("scale_level") or r["project"].get("scale_level") == locked_filters["scale_level"])
        ]
    else:
        matched_rows = list(all_rows)

    matched_pids = [int(r["project"]["id"]) for r in matched_rows]
    matched_brief = [
        {
            "id": int(r["project"]["id"]),
            "project_code": r["project"].get("project_code"),
            "name": r["project"].get("name"),
            "business_type": r["project"].get("business_type"),
            "branch": r["project"].get("branch"),
            "status": r["project"].get("status"),
        }
        for r in matched_rows[:20]
    ]

    today_yr = date.today().year
    yr_start = f"{today_yr:04d}-01-01"
    yr_end = f"{today_yr:04d}-12-31"
    prev_yr_end = f"{today_yr - 1:04d}-12-31"

    snap_min_date = ""
    snap_max_date = ""
    intra_year_dates: List[str] = []
    comparable_intra_year_projects = 0
    prior_year_snap_count = 0
    prior_year_ledger_count = 0

    if matched_pids:
        ph = ",".join("?" for _ in matched_pids)
        with queries.db.read_session() as conn:
            mm = conn.execute(
                f"SELECT MIN(snapshot_date) AS mn, MAX(snapshot_date) AS mx FROM project_snapshots WHERE project_id IN ({ph})",
                matched_pids,
            ).fetchone()
            snap_min_date = str(mm["mn"] or "") if mm else ""
            snap_max_date = str(mm["mx"] or "") if mm else ""

            intra_dates_rows = conn.execute(
                f"""
                SELECT DISTINCT snapshot_date
                FROM project_snapshots
                WHERE project_id IN ({ph}) AND snapshot_date >= ? AND snapshot_date <= ?
                ORDER BY snapshot_date ASC
                """,
                (*matched_pids, yr_start, yr_end),
            ).fetchall()
            intra_year_dates = [str(r["snapshot_date"]) for r in intra_dates_rows if r["snapshot_date"]]

            comp_rows = conn.execute(
                f"""
                SELECT project_id, COUNT(*) AS cnt
                FROM project_snapshots
                WHERE project_id IN ({ph}) AND snapshot_date >= ? AND snapshot_date <= ?
                GROUP BY project_id
                HAVING cnt >= 2
                """,
                (*matched_pids, yr_start, yr_end),
            ).fetchall()
            comparable_intra_year_projects = len(comp_rows)

            prior_year_snap_count = int(
                conn.execute(
                    f"SELECT COUNT(*) AS cnt FROM project_snapshots WHERE project_id IN ({ph}) AND snapshot_date <= ?",
                    (*matched_pids, prev_yr_end),
                ).fetchone()["cnt"]
            )
            prior_year_ledger_count = int(
                conn.execute(
                    f"SELECT COUNT(*) AS cnt FROM cost_and_cash_ledger WHERE project_id IN ({ph}) AND is_voided = 0 AND occurred_date <= ?",
                    (*matched_pids, prev_yr_end),
                ).fetchone()["cnt"]
            )

    explicit_single_filter = bool(locked_filters) and not ambiguous_or_complex
    should_short_circuit = (
        (len(matched_pids) == 0 and explicit_single_filter)
        or authorized_total == 0
    )

    scope_parts: List[str] = []
    if locked_filters.get("branch"):
        scope_parts.append(locked_filters["branch"])
    if locked_filters.get("business_type"):
        scope_parts.append(locked_filters["business_type"])
    if locked_filters.get("scale_level"):
        scope_parts.append(f"{locked_filters['scale_level']}规模")
    if not scope_parts:
        scope_parts.append("全部可见项目" if not parsed["ambiguous_or_complex"] else "多维/复合筛选项目")
    scope_label = " · ".join(scope_parts)

    short_circuit_answer = ""
    alternative_actions: List[Dict[str, Any]] = []
    if should_short_circuit:
        if authorized_total == 0:
            short_circuit_answer = (
                "当前权限范围内有 0 个可见项目，无法执行该项经营分析。"
                "请检查数据导入情况或联系管理员确认项目可见范围。"
            )
        else:
            filter_name = locked_filters.get("business_type") or locked_filters.get("branch") or scope_label
            short_circuit_answer = (
                f"当前可见范围内有 0 个{filter_name}，无法基于该范围回答当前问题。"
                f"可检查项目分类设置或补充{filter_name}数据；如需查看当前权限内的全部 {authorized_total} 个项目，可点击「改看全部项目」。"
            )
            alternative_actions.append(
                {
                    "action": "expand_to_all_projects",
                    "label": f"改看全部项目（{authorized_total} 个）",
                    "scope_override": "all",
                }
            )

    return {
        "question": question,
        "scope_label": scope_label,
        "scope_override": "all" if override_all else "",
        "is_restricted_access": allowed_ids is not None,
        "authorized_total_projects": authorized_total,
        "authorized_project_ids": authorized_pids if allowed_ids is not None else None,
        "locked_filters": locked_filters,
        "ambiguous_or_complex": ambiguous_or_complex,
        "has_negation": parsed["has_negation"],
        "matched_business_types": parsed["matched_business_types"],
        "matched_project_count": len(matched_pids),
        "matched_project_ids": matched_pids,
        "matched_projects_brief": matched_brief,
        "snapshot_coverage": {
            "target_year": today_yr,
            "min_date": snap_min_date,
            "max_date": snap_max_date,
            "intra_year_dates": intra_year_dates,
            "comparable_intra_year_projects": comparable_intra_year_projects,
            "prior_year_snapshot_count": prior_year_snap_count,
            "prior_year_ledger_count": prior_year_ledger_count,
        },
        "capabilities": {
            "can_do_intra_year_trend": comparable_intra_year_projects > 0,
            "can_do_yoy": (prior_year_snap_count > 0 or prior_year_ledger_count > 0),
            "can_do_target_comparison": len(matched_pids) > 0,
        },
        "should_short_circuit": should_short_circuit,
        "short_circuit_answer": short_circuit_answer,
        "alternative_actions": alternative_actions,
    }


def build_compact_planning_context(
    question: str,
    preflight: Dict[str, Any],
    investigation_tools: Any,
    *,
    history: Optional[List[Dict[str, str]]] = None,
    graph_enabled: bool = False,
) -> str:
    """构造规划阶段输入（按需精简，不包含 29 张表全量字段和全量业务明细）。"""
    compact_tables = [
        {"table": name, "desc": desc[:48]}
        for name, desc in _TABLE_DESCRIPTIONS.items()
    ]
    tool_summaries = [
        {
            "name": "calculate_project_metrics",
            "scopes": [
                "portfolio",
                "snapshot_trend",
                "batch_projects",
                "period_comparison",
                "project",
                "cost_trace",
                "closeout",
                "completeness",
                "profit_bridge",
                "change_history",
                "correlations",
                "budget_masking",
                "acceptance_risk",
            ],
            "note": "权威指标引擎；filters/project_ids 须继承预检范围；查年内趋势用 snapshot_trend，批量项目用 batch_projects",
        },
        {
            "name": "get_semantic_catalog",
            "note": "仅在确实需要写 SQL/Cypher 且不明确字段时按 tables=['表1','表2'] 按需读取",
        },
        {
            "name": "query_sql_readonly",
            "note": "单条只读 SELECT/WITH（优先 GROUP BY 聚合与异常下钻，流水表必带 is_voided=0，金额单位元）",
        },
        {
            "name": "query_cypher_readonly",
            "note": "只读图谱探索（最多6跳）" if graph_enabled else "当前图谱未连接，请优先用 query_sql_readonly 交叉取证",
        },
        {
            "name": "get_source_evidence",
            "note": "按 project_id 或全授权范围(仅指定 evidence_kind)回查原始单据并自动返回 total_count 与 group_summary",
        },
        {
            "name": "search_policy",
            "note": "仅在需要制度条文或附件依据时按 keyword/clause 检索",
        },
        {
            "name": "render_analysis",
            "note": "可选生成声明式图表（需提供明确数据或后续在汇总阶段按需使用）",
        },
    ]

    recent_hist: List[Dict[str, str]] = []
    for h in (history or [])[-2:]:
        role = h.get("role")
        content = str(h.get("content") or "").strip()
        if role in ("user", "assistant") and content:
            recent_hist.append({"role": role, "content": content[:500]})

    payload: Dict[str, Any] = {
        "today": date.today().isoformat(),
        "question": question,
        "scope_preflight": {
            "scope_label": preflight.get("scope_label"),
            "locked_filters": preflight.get("locked_filters"),
            "matched_project_count": preflight.get("matched_project_count"),
            "matched_project_ids": (preflight.get("matched_project_ids") or [])[:30],
            "matched_projects_brief": (preflight.get("matched_projects_brief") or [])[:15],
            "snapshot_coverage": preflight.get("snapshot_coverage"),
            "capabilities": preflight.get("capabilities"),
        },
        "available_tools": tool_summaries,
        "core_tables": compact_tables,
    }
    if recent_hist:
        payload["recent_context"] = recent_hist
    return json.dumps(payload, ensure_ascii=False)


def _extract_json_block(raw: str) -> Optional[Dict[str, Any]]:
    text = (raw or "").strip()
    if not text:
        return None
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    try:
        obj = json.loads(text)
        return obj if isinstance(obj, dict) else None
    except json.JSONDecodeError:
        match = re.search(r"\{[\s\S]*\}", text)
        if not match:
            return None
        try:
            obj = json.loads(match.group(0))
            return obj if isinstance(obj, dict) else None
        except json.JSONDecodeError:
            return None


def _build_default_fallback_plan(preflight: Dict[str, Any]) -> Dict[str, Any]:
    locked = dict(preflight.get("locked_filters") or {})
    pids = list(preflight.get("matched_project_ids") or [])
    steps: List[Dict[str, Any]] = [
        {
            "step_id": "A1",
            "batch": "A",
            "tool": "calculate_project_metrics",
            "purpose": "核对范围项目口径与核心指标汇总",
            "depends_on": [],
            "condition": "always",
            "arguments": {"scope": "portfolio", "filters": locked} if locked else {"scope": "portfolio"},
            "stop_if_empty": True,
        }
    ]
    if (preflight.get("capabilities") or {}).get("can_do_intra_year_trend"):
        args_trend: Dict[str, Any] = {"scope": "snapshot_trend"}
        if locked:
            args_trend["filters"] = locked
        elif pids and len(pids) <= 20:
            args_trend["project_ids"] = pids
        steps.append(
            {
                "step_id": "B1",
                "batch": "B",
                "tool": "calculate_project_metrics",
                "purpose": "按项目对齐年内快照趋势并检查同比可用性与ETC变化",
                "depends_on": ["A1"],
                "condition": "if_prev_has_rows",
                "arguments": args_trend,
                "stop_if_empty": False,
            }
        )
    return {
        "intent_summary": "通用范围指标与趋势核查（兜底计划）",
        "answer_style": "report",
        "steps": steps,
        "stop_conditions": ["零匹配样本时停止后续下钻", "取得充分证据后停止"],
        "fallback_plan": True,
    }


def validate_query_plan(
    raw_content: str,
    preflight: Dict[str, Any],
    *,
    allowed_tools: Set[str],
    max_steps: int = 12,
    response_mode: str = "auto",
) -> Tuple[Dict[str, Any], List[str]]:
    """校验 LLM 生成的查询计划：检查工具白名单、循环依赖、预算上限与范围继承。"""
    warnings: List[str] = []
    parsed = _extract_json_block(raw_content)
    if not parsed or not isinstance(parsed.get("steps"), list) or not parsed["steps"]:
        warnings.append("模型未返回有效结构化查询计划，已自动启用范围安全兜底计划。")
        fb = _build_default_fallback_plan(preflight)
        if response_mode in ("short", "report"):
            fb["answer_style"] = response_mode
        return fb, warnings

    locked_filters = dict(preflight.get("locked_filters") or {})
    matched_pids = set(int(x) for x in (preflight.get("matched_project_ids") or []))
    auth_pids = (
        set(int(x) for x in preflight["authorized_project_ids"])
        if preflight.get("authorized_project_ids") is not None
        else None
    )

    raw_steps = [s for s in parsed.get("steps") or [] if isinstance(s, dict)][:max_steps]
    cleaned_steps: List[Dict[str, Any]] = []
    seen_ids: Set[str] = set()

    for idx, st in enumerate(raw_steps, 1):
        sid = str(st.get("step_id") or f"S{idx}").strip()[:16]
        if sid in seen_ids:
            sid = f"{sid}_{idx}"
        seen_ids.add(sid)

        tool = str(st.get("tool") or "").strip()
        if tool not in allowed_tools:
            warnings.append(f"计划步骤 {sid} 引用了未授权工具 '{tool}'，已跳过。")
            continue

        args = dict(st.get("arguments") or {}) if isinstance(st.get("arguments"), dict) else {}

        # 强制继承范围锁定与权限隔离
        if tool == "calculate_project_metrics":
            sc = str(args.get("scope") or "portfolio").strip().lower()
            if sc in ("portfolio", "period_comparison", "snapshot_trend", "batch_projects") and locked_filters:
                existing_flt = dict(args.get("filters") or {}) if isinstance(args.get("filters"), dict) else {}
                for fk, fv in locked_filters.items():
                    existing_flt[fk] = fv
                args["filters"] = existing_flt
            if sc == "portfolio" and preflight.get("matched_project_count", 0) == 0:
                args["include_company_benchmark"] = False
            if "project_id" in args and args["project_id"] is not None:
                try:
                    pid = int(args["project_id"])
                    if (auth_pids is not None and pid not in auth_pids) or (locked_filters and matched_pids and pid not in matched_pids):
                        warnings.append(f"计划步骤 {sid} 请求越界项目 ID={pid}，已拦截。")
                        continue
                except (TypeError, ValueError):
                    warnings.append(f"计划步骤 {sid} 的 project_id 无效，已拦截。")
                    continue
            if isinstance(args.get("project_ids"), list):
                valid_pids = []
                for x in args["project_ids"]:
                    if str(x).isdigit():
                        pid = int(x)
                        if (auth_pids is None or pid in auth_pids) and (not locked_filters or not matched_pids or pid in matched_pids):
                            valid_pids.append(pid)
                args["project_ids"] = valid_pids
        elif tool == "get_source_evidence":
            if args.get("project_id") is not None:
                try:
                    pid = int(args["project_id"])
                    if (auth_pids is not None and pid not in auth_pids) or (locked_filters and matched_pids and pid not in matched_pids):
                        warnings.append(f"计划步骤 {sid} 回查越界项目 ID={pid}，已拦截。")
                        continue
                except (TypeError, ValueError):
                    warnings.append(f"计划步骤 {sid} 的 project_id 无效，已拦截。")
                    continue
        elif tool == "get_semantic_catalog":
            # 若未显式传 tables 且未设 compact，默认开启 compact=True 防全库 29 表膨胀
            if not args.get("tables") and args.get("section", "all") in ("all", "sql") and "compact" not in args:
                args["compact"] = True

        deps = [str(d).strip() for d in (st.get("depends_on") or []) if str(d).strip()]
        cleaned_steps.append(
            {
                "step_id": sid,
                "batch": str(st.get("batch") or "A").strip()[:12],
                "tool": tool,
                "purpose": str(st.get("purpose") or st.get("reason") or f"执行 {tool}").strip()[:120],
                "depends_on": deps,
                "condition": str(st.get("condition") or "always").strip().lower(),
                "arguments": args,
                "stop_if_empty": bool(st.get("stop_if_empty", False)),
            }
        )

    if not cleaned_steps:
        warnings.append("计划校验后无可执行步骤，已启用安全兜底计划。")
        return _build_default_fallback_plan(preflight), warnings

    # 拓扑排序校验：拒绝循环依赖
    valid_ids = {s["step_id"] for s in cleaned_steps}
    step_by_id = {s["step_id"]: s for s in cleaned_steps}
    in_deg: Dict[str, int] = {sid: 0 for sid in valid_ids}
    adj: Dict[str, List[str]] = {sid: [] for sid in valid_ids}
    for s in cleaned_steps:
        filtered_deps = [d for d in s["depends_on"] if d in valid_ids and d != s["step_id"]]
        s["depends_on"] = filtered_deps
        for d in filtered_deps:
            adj[d].append(s["step_id"])
            in_deg[s["step_id"]] += 1

    queue = deque([s["step_id"] for s in cleaned_steps if in_deg[s["step_id"]] == 0])
    ordered_steps: List[Dict[str, Any]] = []
    while queue:
        cur = queue.popleft()
        ordered_steps.append(step_by_id[cur])
        for nxt in adj[cur]:
            in_deg[nxt] -= 1
            if in_deg[nxt] == 0:
                queue.append(nxt)

    if len(ordered_steps) != len(cleaned_steps):
        warnings.append("检测到查询计划存在循环依赖，已拒绝并回退为无环兜底计划。")
        fb = _build_default_fallback_plan(preflight)
        if response_mode in ("short", "report"):
            fb["answer_style"] = response_mode
        return fb, warnings

    style = str(parsed.get("answer_style") or "report").strip().lower()
    if response_mode in ("short", "report"):
        style = response_mode
    elif style not in ("short", "report"):
        style = "report"

    return {
        "intent_summary": str(parsed.get("intent_summary") or preflight.get("scope_label") or "")[:160],
        "answer_style": style,
        "steps": ordered_steps,
        "stop_conditions": [str(x)[:120] for x in (parsed.get("stop_conditions") or [])[:6]],
        "fallback_plan": False,
    }, warnings


def _extract_structured_facts(tool_name: str, result: Any) -> Dict[str, Any]:
    """提取不随上下文压缩丢失的关键结构化事实（同比可用性、ETC是否恒定、覆盖率等）。"""
    if not isinstance(result, dict):
        return {}
    facts: Dict[str, Any] = {}
    sc = str(result.get("scope") or "").lower()

    if tool_name == "calculate_project_metrics":
        if sc == "portfolio":
            facts["project_count"] = result.get("project_count")
            facts["kpi"] = result.get("kpi")
        elif sc == "snapshot_trend":
            for k in (
                "target_year",
                "observable_window",
                "matched_project_count",
                "comparable_project_count",
                "missing_snapshot_project_count",
                "intra_year_available",
                "declined_count",
                "flat_count",
                "increased_count",
                "declined_ratio_pct",
                "weighted_start_margin_pct",
                "weighted_end_margin_pct",
                "weighted_margin_change_pp",
                "all_etc_constant",
                "yoy_available",
                "yoy_unavailable_reason",
            ):
                if k in result:
                    facts[k] = result[k]
            proj_facts = []
            for p in (result.get("projects") or [])[:20]:
                proj_facts.append(
                    {
                        "project_id": p.get("project_id"),
                        "name": p.get("name"),
                        "comparable": p.get("comparable"),
                        "start_margin_rate": p.get("start_margin_rate"),
                        "end_margin_rate": p.get("end_margin_rate"),
                        "margin_change_pp": p.get("margin_change_pp"),
                        "target_margin_rate": p.get("target_margin_rate"),
                        "vs_target_pp": p.get("vs_target_pp"),
                        "etc_changed": p.get("etc_changed"),
                        "start_etc": p.get("start_etc"),
                        "end_etc": p.get("end_etc"),
                    }
                )
            facts["project_trends"] = proj_facts
        elif sc == "period_comparison":
            facts["prior_period_available"] = result.get("prior_period_available")
            facts["yoy_available"] = result.get("prior_period_available")
            facts["comparable_sample_count"] = result.get("comparable_sample_count")
            facts["missing_prior_count"] = result.get("missing_prior_count")
            facts["time_window"] = result.get("time_window")
            facts["notes"] = result.get("notes") or []
    elif tool_name == "get_source_evidence":
        facts["total_available_records"] = result.get("total_available_records")
        facts["shown_records"] = result.get("total_records")
        facts["unshown_records"] = result.get("unshown_records")
        ev_map = result.get("evidence") if isinstance(result.get("evidence"), dict) else {}
        cov = {}
        for k, block in ev_map.items():
            if isinstance(block, dict):
                cov[k] = {
                    "total_count": block.get("total_count"),
                    "shown_count": block.get("shown_count"),
                    "unshown_count": block.get("unshown_count"),
                    "group_summary": block.get("group_summary"),
                }
        facts["coverage_by_kind"] = cov
    elif tool_name == "query_sql_readonly":
        facts["row_count"] = result.get("row_count")
        facts["truncated"] = bool(result.get("truncated", False))

    return facts


class QueryPlanExecutor:
    """按批执行经过校验的查询计划，保留完整后端证据并遵循统一预算。"""

    def __init__(
        self,
        investigation_tools: Any,
        *,
        access_context: Optional[Any] = None,
        budget: Optional[ExecutionBudget] = None,
        cancel_event: Any = None,
        source_version_checker: Optional[Callable[[], int]] = None,
    ) -> None:
        self.tools = investigation_tools
        self.access_context = access_context
        self.budget = budget or ExecutionBudget()
        self.cancel_event = cancel_event
        self.source_version_checker = source_version_checker

        self.evidence_store: Dict[str, Any] = {}
        self.evidence_index: List[Dict[str, Any]] = []
        self.round_logs: List[Dict[str, Any]] = []
        self.charts: List[Dict[str, Any]] = []
        self.graph_paths: List[Dict[str, Any]] = []
        self.tools_used: List[str] = []
        self.step_results: Dict[str, Dict[str, Any]] = {}
        self.seen_signatures: Set[str] = set()
        self.early_stop_reason: str = ""
        self.data_version_changed: bool = False
        self.initial_source_rev = source_version_checker() if callable(source_version_checker) else None
        self.current_source_rev = self.initial_source_rev

    def _is_cancelled(self) -> bool:
        if self.cancel_event is None:
            return False
        if callable(self.cancel_event):
            return bool(self.cancel_event())
        return bool(getattr(self.cancel_event, "is_set", lambda: False)())

    @staticmethod
    def _step_has_rows(res: Any) -> bool:
        if not isinstance(res, dict) or res.get("ok") is False:
            return False
        for key in ("project_count", "matched_project_count", "comparable_project_count", "row_count", "total_records", "count"):
            val = res.get(key)
            if isinstance(val, int):
                return val > 0
        if isinstance(res.get("rows"), list):
            return len(res["rows"]) > 0
        if isinstance(res.get("projects"), list):
            return len(res["projects"]) > 0
        return True

    def _evaluate_condition(self, step: Dict[str, Any], preflight: Dict[str, Any]) -> Tuple[bool, str]:
        cond = str(step.get("condition") or "always").strip().lower()
        deps = step.get("depends_on") or []
        dep_results = [self.step_results.get(d) for d in deps if d in self.step_results]

        if any(d is not None and d.get("_skipped") for d in dep_results):
            return False, "前置依赖步骤未执行"

        if cond in ("", "always"):
            return True, ""
        if cond == "if_prev_has_rows":
            if not dep_results:
                return preflight.get("matched_project_count", 0) > 0, "无前序数据样本"
            ok = any(self._step_has_rows(d.get("_raw")) for d in dep_results if d)
            return ok, "前序步骤返回空结果"
        if cond == "if_empty_prev":
            if not dep_results:
                return True, ""
            ok = all(not self._step_has_rows(d.get("_raw")) for d in dep_results if d)
            return ok, "前序步骤已有结果，无需备用查询"
        if cond == "if_comparable_samples":
            for d in dep_results:
                raw = (d or {}).get("_raw") or {}
                if isinstance(raw, dict) and raw.get("scope") == "snapshot_trend":
                    return int(raw.get("comparable_project_count") or 0) > 0, "缺少可比快照样本"
            return bool((preflight.get("capabilities") or {}).get("can_do_intra_year_trend")), "缺少年内可比快照样本"
        if cond == "if_margin_declined":
            for d in dep_results:
                raw = (d or {}).get("_raw") or {}
                if isinstance(raw, dict) and raw.get("scope") == "snapshot_trend":
                    return int(raw.get("declined_count") or 0) > 0, "可比项目中无毛利率下降项目"
            return True, ""
        if cond == "if_anomaly_found":
            for d in dep_results:
                raw = (d or {}).get("_raw") or {}
                if isinstance(raw, dict):
                    if int(raw.get("declined_count") or 0) > 0 or int(raw.get("row_count") or 0) > 0:
                        return True, ""
            return True, ""
        return True, ""

    def _resolve_dynamic_args(self, args: Dict[str, Any], preflight: Dict[str, Any]) -> Dict[str, Any]:
        resolved = dict(args)
        if resolved.get("project_ids") == "$matched_project_ids":
            resolved["project_ids"] = list(preflight.get("matched_project_ids") or [])
        elif resolved.get("project_ids") == "$declined_project_ids":
            declined: List[int] = []
            for st in self.step_results.values():
                raw = st.get("_raw")
                if isinstance(raw, dict) and raw.get("scope") == "snapshot_trend":
                    for p in raw.get("projects") or []:
                        if p.get("direction") == "declined" and p.get("project_id"):
                            declined.append(int(p["project_id"]))
            resolved["project_ids"] = declined or list(preflight.get("matched_project_ids") or [])
        return resolved

    def execute_plan(
        self,
        plan: Dict[str, Any],
        preflight: Dict[str, Any],
        *,
        round_offset: int = 1,
        max_rounds_display: int = 3,
    ) -> Iterator[Dict[str, Any]]:
        """执行计划中的所有步骤（同批独立步骤连续执行，产出实时 SSE 事件）。"""
        from pmp.ai.client import OpenAICompatibleClient

        steps = list(plan.get("steps") or [])
        current_batch = None
        round_no = round_offset

        for step in steps:
            if self._is_cancelled():
                self.early_stop_reason = "user_cancelled"
                return

            can_tool, stop_reason = self.budget.can_run_tool()
            if not can_tool:
                self.early_stop_reason = stop_reason
                yield {
                    "type": "warning",
                    "code": stop_reason.upper(),
                    "message": f"触发执行预算上限（{stop_reason}），已停止后续查询并基于已有证据收敛。",
                }
                return

            if callable(self.source_version_checker) and self.initial_source_rev is not None:
                cur_rev = self.source_version_checker()
                self.current_source_rev = cur_rev
                if cur_rev != self.initial_source_rev and not self.data_version_changed:
                    self.data_version_changed = True
                    yield {
                        "type": "warning",
                        "code": "DATA_VERSION_CHANGED",
                        "message": f"调查期间业务数据已更新（版本 {self.initial_source_rev} → {cur_rev}），结论将标注数据口径变化。",
                    }

            batch_label = str(step.get("batch") or "A")
            if batch_label != current_batch:
                current_batch = batch_label
                yield {"type": "step_start", "round": round_no, "max_rounds": max_rounds_display, "batch": batch_label}

            cond_ok, skip_reason = self._evaluate_condition(step, preflight)
            sid = str(step["step_id"])
            if not cond_ok:
                self.step_results[sid] = {"_skipped": True, "reason": skip_reason}
                continue

            fn_name = str(step["tool"])
            parsed_args = self._resolve_dynamic_args(dict(step.get("arguments") or {}), preflight)
            purpose = str(step.get("purpose") or f"执行 {fn_name}")
            if fn_name in ("query_sql_readonly", "query_cypher_readonly") and not parsed_args.get("reason"):
                parsed_args["reason"] = purpose

            sig = f"{fn_name}:{json.dumps(parsed_args, ensure_ascii=False, sort_keys=True)}"
            if sig in self.seen_signatures:
                self.step_results[sid] = {"_skipped": True, "reason": "重复查询已去重"}
                continue
            self.seen_signatures.add(sig)

            yield {
                "type": "tool_call",
                "round": round_no,
                "step_id": sid,
                "batch": batch_label,
                "tool": fn_name,
                "reason": purpose,
                "arguments": parsed_args,
            }

            t_tool = time.monotonic()
            ok = True
            try:
                result = self.tools.execute(fn_name, parsed_args, access_context=self.access_context)
                tool_output = json.dumps(result, ensure_ascii=False)
            except Exception as exc:
                ok = False
                result = {"ok": False, "error": str(exc)}
                tool_output = json.dumps(result, ensure_ascii=False)

            tool_ms = int((time.monotonic() - t_tool) * 1000)
            self.budget.record_tool_execution(tool_ms, len(tool_output))
            step_meta = self.tools.summarize_step(fn_name, parsed_args, result, ok)
            step_ok = ok and (not isinstance(result, dict) or result.get("ok") is not False)
            step_summary = str(step_meta.get("summary") or f"已执行 {fn_name}")
            ev_id = f"E{len(self.evidence_index) + 1}"

            ev_entry = OpenAICompatibleClient._extract_evidence_entry(
                ev_id=ev_id,
                round_no=round_no,
                tool_name=fn_name,
                parsed_args=parsed_args,
                result=result,
                summary=step_summary,
                data_revision=self.current_source_rev,
            )
            ev_entry["step_id"] = sid
            ev_entry["batch"] = batch_label
            ev_entry["structured_facts"] = _extract_structured_facts(fn_name, result)

            # 完整证据始终保留在后端 evidence_store，不丢失明细
            self.evidence_store[ev_id] = {
                "evidence_id": ev_id,
                "step_id": sid,
                "batch": batch_label,
                "tool": fn_name,
                "purpose": purpose,
                "arguments": parsed_args,
                "summary": step_summary,
                "result": result,
                "structured_facts": ev_entry["structured_facts"],
            }
            self.evidence_index.append(ev_entry)
            self.step_results[sid] = {"_skipped": False, "_raw": result, "evidence_id": ev_id}
            self.tools_used.append(fn_name)

            self.round_logs.append(
                {
                    "round": round_no,
                    "step_id": sid,
                    "batch": batch_label,
                    "purpose": purpose,
                    "tool": fn_name,
                    "sanitized_args": OpenAICompatibleClient._sanitize_args(parsed_args),
                    "summary": step_summary,
                    "row_count": step_meta.get("row_count"),
                    "evidence_ids": [ev_id],
                    "data_revision": self.current_source_rev,
                    "elapsed_ms": tool_ms,
                    "status": "ok" if step_ok else "warn",
                }
            )

            if fn_name == "render_analysis" and step_ok and isinstance(result, dict) and result.get("echarts_option"):
                self.charts.append(
                    {
                        "chart_id": f"chart-{len(self.charts) + 1}",
                        "title": result.get("title") or "经营分析图表",
                        "subtitle": result.get("subtitle") or "",
                        "chart_type": result.get("chart_type") or "bar",
                        "echarts_option": result.get("echarts_option"),
                        "evidence_refs": result.get("evidence_refs") or [ev_id],
                    }
                )
                for gp in result.get("graph_paths") or []:
                    if isinstance(gp, dict):
                        self.graph_paths.append({"path_id": f"gp-{len(self.graph_paths) + 1}", "source": "render_analysis", **gp})
            elif fn_name == "query_cypher_readonly" and step_ok and isinstance(result, dict):
                rows = result.get("rows") or []
                if rows:
                    self.graph_paths.append(
                        {
                            "path_id": f"gp-{len(self.graph_paths) + 1}",
                            "source": "query_cypher_readonly",
                            "reason": purpose,
                            "project_ids": ev_entry["project_ids"],
                            "sample_rows": rows[:5],
                        }
                    )

            yield {
                "type": "tool_result",
                "round": round_no,
                "step_id": sid,
                "batch": batch_label,
                "tool": fn_name,
                "ok": step_ok,
                "summary": step_summary,
                "row_count": step_meta.get("row_count"),
                "elapsed_ms": tool_ms,
                "evidence_id": ev_id,
            }

            if step.get("stop_if_empty") and not self._step_has_rows(result):
                self.early_stop_reason = "empty_scope_stop"
                return


def _compact_evidence_item(
    ev_record: Dict[str, Any],
    *,
    per_item_budget: int,
) -> Dict[str, Any]:
    """按预算对单条工具结果做结构化摘要（保留聚合、反例、冲突与覆盖率，不简单切尾）。"""
    ev_id = ev_record["evidence_id"]
    tool = ev_record["tool"]
    res = ev_record["result"]
    facts = ev_record.get("structured_facts") or {}

    base: Dict[str, Any] = {
        "evidence_id": ev_id,
        "step_id": ev_record.get("step_id"),
        "tool": tool,
        "purpose": ev_record.get("purpose"),
        "summary": ev_record.get("summary"),
        "structured_facts": facts,
    }
    if not isinstance(res, dict):
        base["preview"] = str(res)[: max(200, per_item_budget // 2)]
        return base

    if res.get("ok") is False:
        base["error"] = res.get("error")
        base["hint"] = res.get("hint")
        return base

    sc = str(res.get("scope") or "").lower()
    if tool == "calculate_project_metrics":
        if sc == "portfolio":
            projs = res.get("projects") or []
            # 保留关键贡献项 + 反例（高风险/负向 vs 健康/低风险）
            sorted_projs = sorted(
                projs,
                key=lambda x: abs(float(x.get("contract_amount") or 0.0)),
                reverse=True,
            )
            base["data"] = {
                "as_of_date": res.get("as_of_date"),
                "applied_filters": res.get("applied_filters"),
                "kpi": res.get("kpi"),
                "project_count": res.get("project_count"),
                "projects": sorted_projs[:15],
                "omitted_projects": max(0, len(projs) - 15),
            }
        elif sc == "snapshot_trend":
            base["data"] = {
                k: v for k, v in res.items() if k != "projects"
            }
            base["data"]["projects"] = (res.get("projects") or [])[:20]
        elif sc == "batch_projects":
            compact_projs = []
            for p in (res.get("projects") or [])[:15]:
                entry = {"project_id": p.get("project_id"), "project": p.get("project"), "links": p.get("links")}
                if p.get("metrics"):
                    m = p["metrics"]
                    entry["metrics_summary"] = {
                        "contract_amount": m.get("contract_amount"),
                        "target_cost": m.get("target_cost"),
                        "original_target_cost": m.get("original_target_cost"),
                        "actual_cost": m.get("actual_cost"),
                        "etc_cost": m.get("etc_cost"),
                        "eac_cost": m.get("eac_cost"),
                        "eac_reliable": m.get("eac_reliable"),
                        "target_margin_rate": m.get("target_margin_rate"),
                        "estimated_margin_rate": m.get("estimated_margin_rate"),
                        "received_amount": m.get("received_amount"),
                        "overall_alert_level": m.get("overall_alert_level"),
                        "top_overrun_category": m.get("top_overrun_category"),
                    }
                if p.get("cost_trace"):
                    entry["cost_trace_summary"] = {
                        k: v for k, v in p["cost_trace"].items() if k != "entries"
                    }
                if p.get("profit_bridge"):
                    entry["profit_bridge"] = p["profit_bridge"]
                if p.get("snapshots"):
                    entry["snapshots_comparison"] = p["snapshots"].get("comparison")
                compact_projs.append(entry)
            base["data"] = {"project_count": res.get("project_count"), "projects": compact_projs}
        else:
            base["data"] = res
    elif tool == "get_source_evidence":
        ev_map = res.get("evidence") if isinstance(res.get("evidence"), dict) else {}
        compact_ev: Dict[str, Any] = {}
        for k, block in ev_map.items():
            if not isinstance(block, dict):
                continue
            recs = block.get("records") or []
            compact_ev[k] = {
                "total_count": block.get("total_count"),
                "shown_count": block.get("shown_count"),
                "unshown_count": block.get("unshown_count"),
                "group_summary": block.get("group_summary"),
                "entry_link": block.get("entry_link"),
                "sample_records": recs[:8],
            }
        base["data"] = {
            "project": res.get("project"),
            "total_available_records": res.get("total_available_records"),
            "total_records": res.get("total_records"),
            "unshown_records": res.get("unshown_records"),
            "evidence": compact_ev,
        }
    elif tool == "query_sql_readonly":
        rows = res.get("rows") or []
        kept_rows = list(rows[:25])
        base["data"] = {
            "row_count": res.get("row_count"),
            "truncated": res.get("truncated"),
            "shown_in_context": len(kept_rows),
            "rows": kept_rows,
        }
    elif tool == "get_semantic_catalog":
        # 总结阶段无需回传大段表结构
        base["data"] = {
            "section": res.get("section"),
            "tables_count": len(((res.get("sql_schema") or {}).get("tables") or [])),
        }
    else:
        base["data"] = res

    encoded = json.dumps(base, ensure_ascii=False)
    if len(encoded) <= per_item_budget:
        return base

    # 逐步压缩明细数组，保留 structured_facts 与覆盖汇总
    data = base.get("data")
    if isinstance(data, dict):
        for list_key in ("rows", "projects", "rules", "policy_doc_snippets"):
            if isinstance(data.get(list_key), list) and len(data[list_key]) > 3:
                data[list_key] = data[list_key][:5]
                data["context_compacted"] = True
        encoded = json.dumps(base, ensure_ascii=False)
        if len(encoded) <= per_item_budget:
            return base
        for list_key in ("rows", "projects", "rules", "policy_doc_snippets"):
            if isinstance(data.get(list_key), list):
                data[list_key] = data[list_key][:2]
                data["context_compacted"] = True

    if len(json.dumps(base, ensure_ascii=False)) > per_item_budget:
        return {
            "evidence_id": ev_id,
            "step_id": ev_record.get("step_id"),
            "tool": tool,
            "purpose": ev_record.get("purpose"),
            "summary": ev_record.get("summary"),
            "structured_facts": facts,
            "context_compacted": True,
        }
    return base


def build_evidence_context_packet(
    question: str,
    preflight: Dict[str, Any],
    evidence_store: Dict[str, Any],
    evidence_index: List[Dict[str, Any]],
    *,
    max_chars: int = 14000,
    supplement_focus: Optional[Dict[str, Any]] = None,
    early_stop_reason: str = "",
) -> str:
    """构造总结/补查阶段的预算化上下文包（保留统计口径、样本覆盖、反例、冲突与完整证据编号）。"""
    ev_ids = [ev["evidence_id"] for ev in evidence_index if ev.get("evidence_id") in evidence_store]
    n_items = max(1, len(ev_ids))
    per_budget = max(1000, (max_chars - 1800) // n_items)

    evidence_digest: List[Dict[str, Any]] = []
    for eid in ev_ids:
        rec = evidence_store[eid]
        # 补查终局阶段仅需保留相关证据或结构化事实，进一步节省上下文
        if supplement_focus and rec.get("batch") != "SUPPLEMENT":
            evidence_digest.append(_compact_evidence_item(rec, per_item_budget=min(per_budget, 1200)))
        else:
            evidence_digest.append(_compact_evidence_item(rec, per_item_budget=per_budget))

    packet: Dict[str, Any] = {
        "today": date.today().isoformat(),
        "question": question,
        "scope_and_units": {
            "scope_label": preflight.get("scope_label"),
            "locked_filters": preflight.get("locked_filters"),
            "matched_project_count": preflight.get("matched_project_count"),
            "snapshot_coverage": preflight.get("snapshot_coverage"),
            "capabilities": preflight.get("capabilities"),
            "amount_display_unit": "万元（数据库原值为元，1万元=10000元）",
            "early_stop_reason": early_stop_reason or "",
        },
        "evidence_items": evidence_digest,
    }
    if supplement_focus:
        packet["supplement_context"] = supplement_focus

    encoded = json.dumps(packet, ensure_ascii=False)
    while len(encoded) > max_chars and len(evidence_digest) > 1:
        # 优先压缩最早的非补查条目的明细，绝不移除 structured_facts
        changed = False
        for item in evidence_digest:
            if "data" in item:
                item.pop("data", None)
                item["context_compacted"] = True
                changed = True
                break
        if not changed:
            break
        encoded = json.dumps(packet, ensure_ascii=False)
    return encoded
