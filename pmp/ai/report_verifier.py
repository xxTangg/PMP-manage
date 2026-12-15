"""AI 调查报告后端逐条核验器：校验数字正负号、单位换算、证据编号引用、项目归属、因果备选解释与证据冲突。"""

from __future__ import annotations

import re
from typing import Any, Dict, Iterable, List, Optional, Set, Tuple


_MONEY_WAN_RE = re.compile(r"(?<![A-Za-z0-9])([-+]?)\s*¥?\s*(\d+(?:,\d{3})*(?:\.\d+)?)\s*万(?:元)?")
_MONEY_YUAN_RE = re.compile(r"(?<![A-Za-z0-9万])([-+]?)\s*¥?\s*(\d+(?:,\d{3})*(?:\.\d+)?)\s*元")
_PCT_RE = re.compile(r"(?<![A-Za-z0-9])([-+]?)\s*(\d+(?:\.\d+)?)\s*(?:%|个百分点)")
_PROJ_LINK_RE = re.compile(r"#/projects/(\d+)(?:/[a-z_]+)?")
_EV_CITE_RE = re.compile(r"\[E(\d+)\]")
_CAUSAL_RE = re.compile(r"(直接导致|根本原因确定为|唯一原因|必然导致|完全由.+?造成)")
_ALT_EXPLAIN_RE = re.compile(r"(备选解释|其他可能|反证|排除|待核实|尚不能排除|假设)")
_CONFLICT_TEXT_RE = re.compile(r"(证据冲突|口径不一致|互相矛盾|存在冲突|账实不符)")
_YOY_CLAIM_RE = re.compile(r"(同比(?:下降|上升|增长|减少|提高|下滑|降低)[^\n。；]*?\d+(?:\.\d+)?\s*(?:%|个百分点)|较(?:上年|去年同期)(?:下降|上升|增长|减少)[^\n。；]*?\d)")
_YOY_UNAVAILABLE_RE = re.compile(r"(无法(?:做|进行|计算)?同比|缺少上年|无上年|不具备同比|同比不可用)")
_ETC_UP_RE = re.compile(r"(ETC\s*(?:上修|调增|上调|增加|上升)|调高\s*ETC)")
_NEG_EXCLUDE_CTX_RE = re.compile(r"(排除|并非|不是|未(?:发生)?变化|保持恒定|恒定|不变|未上修|无调整|驳回|证伪)")
_ACCRUAL_LAG_RE = re.compile(r"(归集滞后|成本滞后归集|入账滞后)")


def _collect_signed_numbers_from_obj(
    obj: Any,
    out_raw: Set[float],
    out_wan: Set[float],
    depth: int = 0,
) -> None:
    if depth > 6 or len(out_raw) > 2500:
        return
    if isinstance(obj, bool):
        return
    if isinstance(obj, (int, float)):
        v = float(obj)
        out_raw.add(round(v, 4))
        # 元 -> 万元折算（保留符号，禁止 abs() 抹平正负号）
        out_wan.add(round(v / 10000.0, 2))
        out_wan.add(round(v / 10000.0, 4))
        return
    if isinstance(obj, list):
        for item in obj[:150]:
            _collect_signed_numbers_from_obj(item, out_raw, out_wan, depth + 1)
        return
    if isinstance(obj, dict):
        for v in obj.values():
            _collect_signed_numbers_from_obj(v, out_raw, out_wan, depth + 1)


def _match_signed_number(val: float, observed: Set[float], *, allow_zero: bool = True) -> bool:
    if allow_zero and abs(val) < 1e-6:
        return True
    if not observed:
        return False
    if val in observed:
        return True
    for obs in observed:
        # 严格校验正负号一致（+35% 不得匹配 -35%）
        if (val > 0 and obs < 0) or (val < 0 and obs > 0):
            continue
        if abs(obs - val) <= max(0.05, abs(obs) * 0.015):
            return True
    return False


def _extract_numeric_claims(text: str) -> List[Dict[str, Any]]:
    claims: List[Dict[str, Any]] = []
    wan_spans: List[Tuple[int, int]] = []
    for m in _MONEY_WAN_RE.finditer(text):
        sign = -1.0 if m.group(1) == "-" else 1.0
        val = sign * float(m.group(2).replace(",", ""))
        wan_spans.append((m.start(), m.end()))
        claims.append({"raw": m.group(0).strip(), "value": val, "kind": "amount_wan"})
    for m in _MONEY_YUAN_RE.finditer(text):
        if any(s <= m.start() < e for s, e in wan_spans):
            continue
        sign = -1.0 if m.group(1) == "-" else 1.0
        val = sign * float(m.group(2).replace(",", ""))
        claims.append({"raw": m.group(0).strip(), "value": val, "kind": "amount_yuan"})
    for m in _PCT_RE.finditer(text):
        sign = -1.0 if m.group(1) == "-" else 1.0
        val = sign * float(m.group(2))
        if abs(val) in (0.0, 20.0, 100.0):
            continue
        claims.append({"raw": m.group(0).strip(), "value": val, "kind": "percent"})
    return claims


def _verify_numeric_claims(
    claims: List[Dict[str, Any]],
    observed_raw: Set[float],
    observed_wan: Set[float],
) -> List[Dict[str, Any]]:
    mismatches: List[Dict[str, Any]] = []
    for cl in claims:
        val = float(cl["value"])
        kind = cl["kind"]
        if kind == "amount_wan":
            # 万元既可匹配工具返回的万元口径，也可匹配工具返回的元折算万元口径
            ok = _match_signed_number(val, observed_raw, allow_zero=True) or _match_signed_number(
                val, observed_wan, allow_zero=True
            )
        elif kind == "amount_yuan":
            ok = _match_signed_number(val, observed_raw, allow_zero=True) or _match_signed_number(
                round(val / 10000.0, 4), observed_raw, allow_zero=True
            )
        else:
            ok = _match_signed_number(val, observed_raw, allow_zero=True)
        if not ok:
            mismatches.append(cl)
    return mismatches


def _build_evidence_lookup(
    evidence_index: List[Dict[str, Any]],
) -> Tuple[Dict[str, Dict[str, Any]], Set[float], Set[float], Set[int], Set[str], bool]:
    ev_by_id: Dict[str, Dict[str, Any]] = {}
    all_raw: Set[float] = set()
    all_wan: Set[float] = set()
    all_pids: Set[int] = set()
    all_ev_ids: Set[str] = set()
    any_conflict = False

    for ev in evidence_index:
        ev_id = str(ev.get("evidence_id") or "").strip()
        raw_nums: Set[float] = set()
        wan_nums: Set[float] = set()
        pids: Set[int] = set()
        for pid in ev.get("project_ids") or []:
            if str(pid).isdigit():
                pids.add(int(pid))
                all_pids.add(int(pid))
        _collect_signed_numbers_from_obj(ev.get("key_numbers") or [], raw_nums, wan_nums)
        _collect_signed_numbers_from_obj(ev.get("sample_values") or {}, raw_nums, wan_nums)
        _collect_signed_numbers_from_obj(ev.get("structured_facts") or {}, raw_nums, wan_nums)
        all_raw |= raw_nums
        all_wan |= wan_nums
        if ev.get("has_conflict"):
            any_conflict = True
        if ev_id:
            all_ev_ids.add(ev_id)
            ev_by_id[ev_id] = {
                "ev": ev,
                "raw_nums": raw_nums,
                "wan_nums": wan_nums,
                "pids": pids,
                "has_conflict": bool(ev.get("has_conflict")),
                "links": list(ev.get("links") or []),
            }
    return ev_by_id, all_raw, all_wan, all_pids, all_ev_ids, any_conflict


def _extract_and_verify_findings(
    markdown_content: str,
    evidence_index: List[Dict[str, Any]],
    graph_paths: List[Dict[str, Any]],
    *,
    ev_by_id: Dict[str, Dict[str, Any]],
    all_raw: Set[float],
    all_wan: Set[float],
    all_pids: Set[int],
    allowed_set: Optional[Set[int]],
    report_has_conflict: bool,
    report_unverifiable: bool,
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], List[Dict[str, Any]]]:
    """逐条抽取结论并独立核验每条结论的数字、引用、证据绑定与因果边界。"""
    lines = [ln.strip() for ln in (markdown_content or "").splitlines() if ln.strip()]
    all_gp_ids = [str(gp.get("path_id") or f"gp-{i+1}") for i, gp in enumerate(graph_paths)]

    candidates: List[str] = []
    for ln in lines:
        if not (ln.startswith("- ") or ln.startswith("* ") or re.match(r"^\d+\.\s", ln)):
            continue
        clean = re.sub(r"^[-*\d.\s]+", "", ln).strip()
        if len(clean) >= 10:
            candidates.append(clean)
        if len(candidates) >= 12:
            break
    if not candidates and (markdown_content or "").strip():
        candidates.append((markdown_content or "").strip())

    findings: List[Dict[str, Any]] = []
    agg_numeric_mismatches: List[Dict[str, Any]] = []
    agg_invalid_refs: List[Dict[str, Any]] = []

    for idx, clean in enumerate(candidates, 1):
        fid = f"F{idx}"
        cited_eids = [f"E{m.group(1)}" for m in _EV_CITE_RE.finditer(clean)]
        row_links = [m.group(0) for m in _PROJ_LINK_RE.finditer(clean)]
        row_pids = [int(m.group(1)) for m in _PROJ_LINK_RE.finditer(clean)]

        finding_issues: List[str] = []
        valid_eids: List[str] = []
        for eid in cited_eids:
            if eid in ev_by_id:
                if eid not in valid_eids:
                    valid_eids.append(eid)
            else:
                issue = {"ref": f"[{eid}]", "reason": f"结论 {fid} 引用了不存在的证据编号 [{eid}]", "finding_id": fid}
                agg_invalid_refs.append(issue)
                finding_issues.append(issue["reason"])

        for pid in row_pids:
            if allowed_set is not None and pid not in allowed_set:
                issue = {"ref": f"#/projects/{pid}", "reason": f"结论 {fid} 引用项目 ID={pid} 超出当前用户权限范围", "finding_id": fid}
                agg_invalid_refs.append(issue)
                finding_issues.append(issue["reason"])
            elif all_pids and pid not in all_pids:
                issue = {"ref": f"#/projects/{pid}", "reason": f"结论 {fid} 引用项目 ID={pid} 未在本次取证记录中出现", "finding_id": fid}
                agg_invalid_refs.append(issue)
                finding_issues.append(issue["reason"])

        # 确定本条结论专属证据集合（绝不盲目把全局证据挂给每条结论）
        matched_eids: List[str] = list(valid_eids)
        if not matched_eids and row_pids:
            for eid, info in ev_by_id.items():
                if info["pids"] & set(row_pids):
                    matched_eids.append(eid)
        if not matched_eids and not cited_eids and evidence_index:
            # 若正文未显式写 [E#] 且未指定项目链接，仅当该条结论中的数字能在证据库匹配时绑定对应证据
            claims_probe = _extract_numeric_claims(clean)
            if claims_probe:
                for eid, info in ev_by_id.items():
                    if not _verify_numeric_claims(claims_probe, info["raw_nums"], info["wan_nums"]):
                        matched_eids.append(eid)
                        if len(matched_eids) >= 3:
                            break

        # 构造本条结论用于数字校验的观测集合：优先用本条显式引用的证据，其次用匹配到的证据，再次用全报告观测集合
        if valid_eids:
            scope_raw: Set[float] = set()
            scope_wan: Set[float] = set()
            for eid in valid_eids:
                scope_raw |= ev_by_id[eid]["raw_nums"]
                scope_wan |= ev_by_id[eid]["wan_nums"]
        elif matched_eids:
            scope_raw = set()
            scope_wan = set()
            for eid in matched_eids:
                scope_raw |= ev_by_id[eid]["raw_nums"]
                scope_wan |= ev_by_id[eid]["wan_nums"]
        else:
            scope_raw = all_raw
            scope_wan = all_wan

        row_claims = _extract_numeric_claims(clean)
        row_mismatches = _verify_numeric_claims(row_claims, scope_raw, scope_wan)
        for mm in row_mismatches:
            mm_with_fid = {**mm, "finding_id": fid}
            agg_numeric_mismatches.append(mm_with_fid)
            finding_issues.append(f"数字 {mm['raw']} 未能在对应证据中精确匹配（含符号与单位核验）")

        row_causal = bool(_CAUSAL_RE.search(clean))
        row_alt = bool(_ALT_EXPLAIN_RE.search(clean))
        if row_causal and not row_alt:
            finding_issues.append("包含强因果断言但未说明备选解释或反证排查")

        row_conflict = bool(_CONFLICT_TEXT_RE.search(clean)) or any(
            ev_by_id[eid]["has_conflict"] for eid in matched_eids if eid in ev_by_id
        )

        # 计算该条结论的独立核验状态与可信度等级
        if report_unverifiable or (not matched_eids and (row_claims or "已确认事实" in clean)):
            f_status = "unverifiable"
            if not matched_eids:
                finding_issues.append("该条结论缺少对应可追溯证据支撑")
        elif row_conflict or (report_has_conflict and idx == 1 and "已确认事实" in clean):
            f_status = "conflict"
        elif finding_issues:
            f_status = "downgraded"
        else:
            f_status = "verified" if matched_eids else "unverifiable"

        conf = "规则推断"
        if f_status == "conflict" or "证据冲突" in clean or "矛盾" in clean:
            conf = "证据冲突"
        elif "无法判断" in clean or "数据不足" in clean or "缺失" in clean:
            conf = "无法判断"
        elif f_status in ("downgraded", "unverifiable") or "待核实" in clean or "假设" in clean or "疑似" in clean:
            conf = "待核实假设"
        elif "已确认事实" in clean and f_status == "verified":
            conf = "已确认事实"

        # 绑定本条结论专属深链与图谱路径
        bound_links: List[str] = list(row_links)
        for eid in matched_eids:
            for lk in ev_by_id.get(eid, {}).get("links") or []:
                if lk and lk not in bound_links:
                    bound_links.append(lk)

        findings.append(
            {
                "finding_id": fid,
                "title": clean[:60],
                "claim": clean[:240],
                "confidence_level": conf,
                "verification_status": f_status,
                "verification_issues": finding_issues,
                "evidence_ids": matched_eids[:6],
                "graph_path_ids": all_gp_ids[:3] if matched_eids else [],
                "drilldown_links": bound_links[:4],
            }
        )

    return findings, agg_numeric_mismatches, agg_invalid_refs


def _check_structured_semantics(
    text: str,
    ev_list: List[Dict[str, Any]],
) -> Tuple[List[str], List[str], Dict[str, Any]]:
    """检查同比口径、恒定 ETC 归因矛盾、无据归集滞后断言以及全量覆盖数核对。"""
    caliber_issues: List[str] = []
    contradictions: List[str] = []

    yoy_unavailable = False
    all_etc_constant = False
    has_accrual_lag_evidence = False
    coverage_records: List[Dict[str, Any]] = []

    for ev in ev_list:
        sf = ev.get("structured_facts") if isinstance(ev.get("structured_facts"), dict) else {}
        if sf.get("yoy_available") is False or sf.get("prior_period_available") is False:
            yoy_unavailable = True
        if sf.get("all_etc_constant") is True:
            all_etc_constant = True
        for pt in sf.get("project_trends") or []:
            if isinstance(pt, dict) and pt.get("etc_changed") is False:
                all_etc_constant = True
        cov_map = sf.get("coverage_by_kind") if isinstance(sf.get("coverage_by_kind"), dict) else {}
        for kind, blk in cov_map.items():
            if isinstance(blk, dict) and blk.get("total_count") is not None:
                coverage_records.append(
                    {
                        "evidence_id": ev.get("evidence_id"),
                        "kind": kind,
                        "total_count": int(blk.get("total_count") or 0),
                        "shown_count": int(blk.get("shown_count") or 0),
                        "unshown_count": int(blk.get("unshown_count") or 0),
                        "group_summary": blk.get("group_summary") or {},
                    }
                )
        summary_str = str(ev.get("summary") or "")
        if any(tok in summary_str for tok in ("待入账", "未核销", "暂估", "lag")):
            has_accrual_lag_evidence = True

    if yoy_unavailable and _YOY_CLAIM_RE.search(text) and not _YOY_UNAVAILABLE_RE.search(text):
        caliber_issues.append("底层证据表明缺少上年可比数据（yoy_available=false），但报告给出了未说明边界的同比趋势断言。")

    if all_etc_constant:
        for m in _ETC_UP_RE.finditer(text):
            ctx_window = text[max(0, m.start() - 28) : min(len(text), m.end() + 28)]
            if not _NEG_EXCLUDE_CTX_RE.search(ctx_window):
                contradictions.append("底层快照显示各期 ETC 恒定未变（etc_changed=false），报告却将「ETC 上修」当作原因。")
                break

    for m in _ACCRUAL_LAG_RE.finditer(text):
        ctx_window = text[max(0, m.start() - 28) : min(len(text), m.end() + 28)]
        if not _NEG_EXCLUDE_CTX_RE.search(ctx_window) and ("已确认事实" in ctx_window or _CAUSAL_RE.search(ctx_window)) and not has_accrual_lag_evidence:
            contradictions.append("缺少未核销/待入账流水直接证据，却将「归集滞后」断言为已确认事实或直接因果。")
            break

    # 覆盖率校验：如果 total_count > shown_count，检查正文是否将 shown_count 误称作全部
    for cov in coverage_records:
        tot = cov["total_count"]
        shown = cov["shown_count"]
        if tot > shown > 0:
            false_total_pat = re.compile(rf"(?:共|全部|合计)\s*{shown}\s*条")
            if false_total_pat.search(text) and str(tot) not in text:
                caliber_issues.append(
                    f"证据 {cov['evidence_id']}({cov['kind']}) 总计 {tot} 条（仅展示 {shown} 条），报告误将展示数当作全部总数。"
                )

    coverage_summary = {
        "partial_coverage_count": sum(1 for c in coverage_records if c["total_count"] > c["shown_count"]),
        "records": coverage_records,
    }
    return caliber_issues, contradictions, coverage_summary


def verify_investigation_report(
    markdown_content: str,
    *,
    round_logs: Optional[List[Dict[str, Any]]] = None,
    evidence_index: Optional[List[Dict[str, Any]]] = None,
    charts: Optional[List[Dict[str, Any]]] = None,
    graph_paths: Optional[List[Dict[str, Any]]] = None,
    early_stop_reason: str = "",
    data_version_changed: bool = False,
    allowed_project_ids: Optional[Iterable[int]] = None,
) -> Dict[str, Any]:
    """对 AI 自主调查产出的报告执行后端逐条可信度核验，输出校验结果、降级原因与结构化结论列表。"""
    text = (markdown_content or "").strip()
    ev_list = list(evidence_index or [])
    logs = list(round_logs or [])
    gp_list = list(graph_paths or [])
    chart_list = list(charts or [])

    ev_by_id, all_raw, all_wan, all_pids, all_ev_ids, tool_has_conflict = _build_evidence_lookup(ev_list)
    allowed_set = set(int(x) for x in allowed_project_ids) if allowed_project_ids is not None else None

    # 全文级图表与显式链接/引用校验
    invalid_refs: List[Dict[str, Any]] = []
    for ch in chart_list:
        if not (ch.get("evidence_refs") or []):
            invalid_refs.append({"ref": ch.get("title") or "chart", "reason": "图表缺少 evidence_refs 绑定"})

    has_conflicts = tool_has_conflict or bool(_CONFLICT_TEXT_RE.search(text)) or bool(data_version_changed)
    report_unverifiable = not ev_list and len(logs) == 0

    findings, finding_numeric_mismatches, finding_invalid_refs = _extract_and_verify_findings(
        text,
        ev_list,
        gp_list,
        ev_by_id=ev_by_id,
        all_raw=all_raw,
        all_wan=all_wan,
        all_pids=all_pids,
        allowed_set=allowed_set,
        report_has_conflict=has_conflicts,
        report_unverifiable=report_unverifiable,
    )

    # 补充检查非列表段落中的未核验数字/越权链接/不存在的 [E#] 引用
    non_list_lines = [
        ln.strip()
        for ln in text.splitlines()
        if ln.strip() and not (ln.strip().startswith("- ") or ln.strip().startswith("* ") or re.match(r"^\d+\.\s", ln.strip()))
    ]
    non_list_text = "\n".join(non_list_lines)
    extra_mismatches = _verify_numeric_claims(_extract_numeric_claims(non_list_text), all_raw, all_wan)
    numeric_mismatches = finding_numeric_mismatches + extra_mismatches

    for m in _EV_CITE_RE.finditer(non_list_text):
        eid = f"E{m.group(1)}"
        if eid not in all_ev_ids:
            invalid_refs.append({"ref": f"[{eid}]", "reason": f"引用了不存在的证据编号 [{eid}]"})
    for m in _PROJ_LINK_RE.finditer(non_list_text):
        pid = int(m.group(1))
        if allowed_set is not None and pid not in allowed_set:
            invalid_refs.append({"ref": m.group(0), "reason": f"项目 ID={pid} 超出当前用户权限范围"})
        elif all_pids and pid not in all_pids:
            invalid_refs.append({"ref": m.group(0), "reason": f"项目 ID={pid} 未在本次取证记录中出现"})
    invalid_refs.extend(finding_invalid_refs)

    has_causal_claim = bool(_CAUSAL_RE.search(text))
    has_alt_explanation = bool(_ALT_EXPLAIN_RE.search(text))
    missing_alt = has_causal_claim and not has_alt_explanation

    caliber_issues, evidence_contradictions, coverage_summary = _check_structured_semantics(text, ev_list)
    if evidence_contradictions:
        has_conflicts = True

    downgrade_reasons: List[str] = []
    if numeric_mismatches:
        downgrade_reasons.append(f"发现 {len(numeric_mismatches)} 处报告数字未能在工具原始返回中精确匹配（含符号与单位核验），相关结论已降级为待核实。")
    if invalid_refs:
        downgrade_reasons.append(f"发现 {len(invalid_refs)} 处无效或越权证据/项目引用，已标记拦截。")
    if missing_alt:
        downgrade_reasons.append("报告包含强因果断言但未见备选解释或反证排查，因果结论已降级为「待核实假设」。")
    if caliber_issues:
        downgrade_reasons.extend(caliber_issues)
    if evidence_contradictions:
        downgrade_reasons.extend(evidence_contradictions)
    if report_unverifiable:
        downgrade_reasons.append("本次回复缺少底层工具取证记录，无法核验为已确认事实。")
    if early_stop_reason and early_stop_reason != "preflight_zero_sample":
        downgrade_reasons.append(f"调查触发早停条件（{early_stop_reason}），请结合数据缺口复核。")

    any_finding_downgraded = any(f.get("verification_status") in ("downgraded", "unverifiable") for f in findings)
    downgraded = bool(
        numeric_mismatches
        or invalid_refs
        or missing_alt
        or caliber_issues
        or evidence_contradictions
        or report_unverifiable
        or any_finding_downgraded
    )

    if report_unverifiable:
        status = "unverifiable"
    elif has_conflicts:
        status = "conflict"
    elif downgraded:
        status = "downgraded"
    else:
        status = "verified"

    return {
        "status": status,
        "verified": status == "verified",
        "downgraded": downgraded,
        "has_conflicts": has_conflicts,
        "data_version_changed": bool(data_version_changed),
        "numeric_mismatches": numeric_mismatches[:20],
        "invalid_refs": invalid_refs[:20],
        "missing_alt_explanation": missing_alt,
        "missing_alternative_explanations": missing_alt,
        "comparison_caliber_issues": caliber_issues,
        "evidence_contradictions": evidence_contradictions,
        "coverage_summary": coverage_summary,
        "early_stop_reason": early_stop_reason or "natural_finish",
        "downgrade_reasons": downgrade_reasons,
        "findings": findings,
        "verified_finding_count": sum(1 for f in findings if f.get("verification_status") == "verified"),
        "downgraded_finding_count": sum(1 for f in findings if f.get("verification_status") in ("downgraded", "unverifiable")),
        "conflict_finding_count": sum(1 for f in findings if f.get("verification_status") == "conflict"),
        "evidence_count": len(ev_list),
        "graph_path_count": len(gp_list),
        "chart_count": len(chart_list),
    }
