"""离线确定性经营问答与简报引擎（无大模型密钥时基于规则引擎与实时台账提供 10 段式结构化回答）。"""

from __future__ import annotations

import re
import time
from typing import TYPE_CHECKING, Any, Dict, List, Optional, Tuple

if TYPE_CHECKING:
    from pmp.ai.tools import AIToolRegistry
    from pmp.application.analytics_query import AnalyticsQuery


def _wan(val: Any) -> str:
    if val is None or val == "":
        return "数据不足"
    try:
        num = float(val)
    except (TypeError, ValueError):
        return "数据不足"
    w = num / 10000.0
    if w < 0:
        return f"-¥{abs(w):.2f}万"
    return f"¥{w:.2f}万"


def _wan_pos(val: Any) -> str:
    if val is None or val == "":
        return "数据不足"
    try:
        num = abs(float(val))
    except (TypeError, ValueError):
        return "数据不足"
    return f"¥{num / 10000.0:.2f}万"


def _pct(val: Any) -> str:
    if val is None:
        return "数据不足"
    try:
        return f"{float(val):.1f}%"
    except (TypeError, ValueError):
        return "数据不足"


def _match_project(question: str, rows: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    q = (question or "").strip()
    if not q or not rows:
        return None
    # 1. Exact project_code match
    for item in rows:
        p = item["project"]
        code = str(p.get("project_code") or "").strip()
        if code and code.lower() in q.lower():
            return item
    # 2. Project ID reference like "项目6" or "项目 #6"
    m_id = re.search(r"(?:项目|ID|#)\s*#?\s*(\d+)\b", q, re.IGNORECASE)
    if m_id:
        pid = int(m_id.group(1))
        for item in rows:
            if int(item["project"]["id"]) == pid:
                return item
    # 3. Longest project name match (or quoted fragment)
    best: Optional[Tuple[int, Dict[str, Any]]] = None
    for item in rows:
        name = str(item["project"].get("name") or "").strip()
        if not name:
            continue
        if name in q:
            cand = (len(name), item)
            if best is None or cand[0] > best[0]:
                best = cand
    if best:
        return best[1]
    for qm in re.findall(r"[「\"']([^「」\"']{2,40})[」\"']", q):
        for item in rows:
            name = str(item["project"].get("name") or "")
            if qm in name or name in qm:
                return item
    return None


def _render_10_sections(
    *,
    conclusion: str,
    numbers: List[str],
    calibers: List[str],
    facts: List[str],
    causes: List[str],
    uncertainties: List[str],
    clauses: List[str],
    actions: List[str],
    owners: List[str],
    links: List[str],
) -> str:
    def _bullets(items: List[str], fallback: str = "暂无补充。") -> str:
        clean = [f"- {x}" for x in items if str(x or "").strip()]
        return "\n".join(clean) if clean else f"- {fallback}"

    sections = [
        f"### 1. 核心结论\n{conclusion}",
        f"### 2. 关键经营数字\n{_bullets(numbers)}",
        f"### 3. 计算口径\n{_bullets(calibers)}",
        f"### 4. 事实依据\n{_bullets(facts)}",
        f"### 5. 原因分析\n{_bullets(causes)}",
        f"### 6. 不确定性及证据缺口\n{_bullets(uncertainties, '当前核心核验字段均已具备，无显著证据缺口。')}",
        f"### 7. 制度依据\n{_bullets(clauses, '《销售项目管理办法》第36、37、49、50条及对应附件。')}",
        f"### 8. 建议措施\n{_bullets(actions)}",
        f"### 9. 责任主体\n{_bullets(owners)}",
        f"### 10. 可点击业务明细入口\n{_bullets(links, '[查看全局经营驾驶舱](#/dashboard/focus) · [查看风险与督办中心](#/cases)')}",
    ]
    return "\n\n".join(sections)


def _answer_loss_reason(question: str, rows: List[Dict[str, Any]], tools: "AIToolRegistry", queries: "AnalyticsQuery") -> Tuple[str, List[str]]:
    tool_used = ["list_projects"]
    target = _match_project(question, rows)
    if target is None:
        # Pick worst losing / negative-margin or lowest-margin project
        losing = [
            it for it in rows
            if float((it["metrics"].get("estimated_gross_profit") if it["metrics"].get("eac_reliable") else it["metrics"].get("actual_gross_profit")) or 0.0) < 0
            or it["metrics"].get("margin_alert")
        ]
        losing.sort(key=lambda it: float(it["metrics"].get("estimated_gross_profit") or 0.0))
        target = losing[0] if losing else (rows[0] if rows else None)

    if target is None:
        return _render_10_sections(
            conclusion="当前台账暂无可分析的项目数据。",
            numbers=["在库项目数：0"],
            calibers=["无"],
            facts=["数据库 projects 表为空。"],
            causes=["尚未建档或导入项目数据。"],
            uncertainties=["数据不足，无法判断盈亏情况。"],
            clauses=["《销售项目管理办法》第27、36条"],
            actions=["前往数据中心导入或新建项目台账。"],
            owners=["项目管理部"],
            links=["[进入数据中心](#/imports/overview)"],
        ), tool_used

    pid = int(target["project"]["id"])
    detail = queries.get_project_detail(pid)
    tool_used.extend(["get_project_detail", "get_profit_bridge", "get_data_completeness"])
    p = detail["project"]
    m = detail["metrics"]
    pa = m.get("profit_attribution") or {}
    five = m.get("five_margin_views") or {}
    dual = m.get("dual_profit_view") or {}
    cost_states = dual.get("cost_states") or {}
    eac_reliable = bool(m.get("eac_reliable"))
    est_profit = m.get("estimated_gross_profit_nullable") if hasattr(m, "get") else None
    if est_profit is None:
        est_profit = m.get("estimated_gross_profit") if eac_reliable else None
    act_profit = float(m.get("actual_gross_profit") or 0.0)
    orig_profit = float((five.get("original_target") or {}).get("profit") or m.get("original_target_gross_profit") or 0.0)
    curr_profit = float((five.get("current_target") or {}).get("profit") or m.get("target_gross_profit") or 0.0)
    fin_profit = float((dual.get("financial_basis") or {}).get("profit") or 0.0)
    top_overruns = [c for c in (m.get("cost_structure_variance") or []) if c.get("is_overrun")]
    top_overruns.sort(key=lambda c: -float(c.get("variance") or 0.0))

    if eac_reliable and float(est_profit or 0.0) < 0:
        conc = (
            f"项目「{p['project_code']} · {p['name']}」当前预计完工毛利为 {_wan(est_profit)}（亏损 {_wan_pos(est_profit)}），"
            f"较原始目标利润（{_wan(orig_profit)}）变动 {_wan(pa.get('vs_original_profit_delta'))}。"
        )
    elif not eac_reliable:
        conc = (
            f"项目「{p['project_code']} · {p['name']}」缺少可靠的剩余完工成本（ETC），预计完工毛利处于「数据不足」状态；"
            f"截至统计日累计已发生成本对应毛利为 {_wan(act_profit)}，财务账面毛利为 {_wan(fin_profit)}。"
        )
    else:
        conc = (
            f"项目「{p['project_code']} · {p['name']}」当前预计完工毛利为 {_wan(est_profit)}（毛利率 {_pct(m.get('estimated_margin_rate'))}），"
            f"低于目标毛利线 {_pct(m.get('target_margin_rate'))}（利润差额 {_wan(pa.get('vs_current_profit_delta'))}）。"
        )

    numbers = [
        f"有效合同金额：{_wan(m.get('contract_amount'))}；累计已发生成本：{_wan(m.get('actual_cost'))}（财务已入账 {_wan(cost_states.get('financial_booked_cost'))}，业务已发生未入账 {_wan(cost_states.get('incurred_unbooked_cost'))}）",
        f"原始目标毛利：{_wan(orig_profit)}（{_pct((five.get('original_target') or {}).get('margin_rate'))}） → 当前批准目标毛利：{_wan(curr_profit)}（{_pct((five.get('current_target') or {}).get('margin_rate'))}）",
        f"预计完工毛利(EAC)：{_wan(est_profit) if eac_reliable else '数据不足（缺可靠ETC）'}；财务账面毛利：{_wan(fin_profit)}",
        f"较原始目标利润变化：{_wan(pa.get('vs_original_profit_delta'))}；较当前目标利润变化：{_wan(pa.get('vs_current_profit_delta'))}",
    ]
    calibers = [
        "四算联动口径：原始目标成本基线 vs 当前批准目标成本基线 vs 实际发生成本+ETC(EAC) vs 财务账面入账利润。",
        "利润归因采用可核对加和拆解（成本分项偏差、剩余成本估计ETC调整、合同额变动），不将预算调增视为真实经营改善。",
    ]
    facts = [
        f"{c['category']}：实际/预计 {_wan(c.get('actual'))} vs 预算 {_wan(c.get('budget'))}，"
        f"超支 {_wan_pos(c.get('variance'))}"
        + (f"（{float(c['variance_pct']):+.1f}%）" if c.get("variance_pct") is not None else "（无预算基准）")
        for c in top_overruns[:4]
    ]
    for f in (detail.get("findings") or [])[:4]:
        facts.append(f"[{f.get('alert_level')}] {f.get('title')}：{f.get('fact')}")
    causes = [
        f"{fac.get('label') or fac.get('factor') or '成本因素'}：利润影响 {_wan(fac.get('impact_amount'))}（{fac.get('detail') or ''}）"
        for fac in (pa.get("factors") or [])
        if abs(float(fac.get("impact_amount") or 0.0)) > 1.0
    ]
    for corr in (detail.get("correlations") or [])[:3]:
        causes.append(f"[{corr.get('certainty_level') or corr.get('certainty')}] {corr.get('pattern')}：{corr.get('confirmed_facts')}")

    comp = detail.get("data_completeness") or {}
    uncertainties = [
        f"数据完整度评分：{comp.get('credibility_score', '未知')}分（{comp.get('credibility_grade', '待核实')}）"
    ]
    if not eac_reliable:
        uncertainties.append("缺少或未确认剩余完工成本（ETC），当前无法确定最终预计完工毛利。")
    for g in (detail.get("data_gaps") or [])[:5]:
        uncertainties.append(f"{g.get('title')}：{g.get('detail')}")

    clauses = [
        "《销售项目管理办法》第12条（变更审批）、第29条（人工分摊与双签）、第36条（目标成本控制）、第37条（红橙黄预警线）、第50–53条（决算与亏损复盘）。"
    ]
    actions = [
        "核查超支金额最高成本分项的合同/工时/采购原始凭据，对未双签与已发生未入账成本立即补齐财务暂估。",
        "若因客户需求变化导致范围扩大，须限期补签补充协议或执行范围止损，禁止仅靠调高预算掩盖亏损。",
    ]
    owners = [
        f"项目经理：{p.get('project_manager') or '待指定'}（主责整改与ETC重算）",
        f"所属机构：{p.get('branch') or '未指定'}；协同部门：财资部（入账核对）、经营管理部（利润与变更复核）",
    ]
    links = [
        f"[查看「{p['name']}」6问经营概况](#/projects/{pid}/overview)",
        f"[查看「{p['name']}」四算与成本明细](#/projects/{pid}/ledger)",
        f"[查看「{p['name']}」验收与决算核验](#/projects/{pid}/settlement)",
    ]
    return _render_10_sections(
        conclusion=conc, numbers=numbers, calibers=calibers, facts=facts,
        causes=causes, uncertainties=uncertainties, clauses=clauses,
        actions=actions, owners=owners, links=links,
    ), tool_used


def _answer_today_focus(rows: List[Dict[str, Any]], tools: "AIToolRegistry", queries: "AnalyticsQuery") -> Tuple[str, List[str]]:
    if not rows:
        return _render_10_sections(
            conclusion="当前台账暂无在管项目数据，暂无法生成重点项目聚焦清单。",
            numbers=["在管项目数：0"],
            calibers=["系统基于实际导入或建档的项目与 9 张经营表实时计算，空库不填充模拟指标。"],
            facts=["当前数据库为空（projects 表 0 条记录）。"],
            causes=["尚未在数据中心导入经营台账或新建项目。"],
            uncertainties=["数据不足，无法进行经营指标与风险评估。"],
            clauses=["《销售项目管理办法》第37条（预警分级）、第49条（回款分级督办）。"],
            actions=["请前往数据中心导入 9 张经营表或新建项目后再发起分析。"],
            owners=["项目管理部"],
            links=["[前往数据中心导入数据](#/imports/overview)"],
        ), ["list_projects"]
    dash = queries.get_dashboard()
    kpi = dash.get("kpi") or {}
    ranked = sorted(
        rows,
        key=lambda it: (
            0 if it["metrics"].get("overall_alert_level") == "红" else 1 if it["metrics"].get("overall_alert_level") == "橙" else 2,
            -float((it["metrics"].get("receivable") or {}).get("due_unpaid_amount") or 0.0),
            float(it["metrics"].get("estimated_gross_profit") or 0.0),
        ),
    )
    top = ranked[:5]
    conc = (
        f"当前可见范围内共 {len(rows)} 个项目，其中红灯 {sum(1 for r in rows if r['metrics'].get('overall_alert_level') == '红')} 个、"
        f"橙灯 {sum(1 for r in rows if r['metrics'].get('overall_alert_level') == '橙')} 个；"
        f"全库统计预计亏损 {kpi.get('projected_loss_count', 0)} 个（预计损失 {_wan_pos(kpi.get('projected_loss_amount'))}），"
        f"到期未收总额 {_wan_pos(kpi.get('total_due_unpaid_amount'))}，需领导协调决策 {kpi.get('executive_decision_count', 0)} 项。"
    )
    numbers = [
        f"预计亏损项目：{kpi.get('projected_loss_count', 0)} 个 / 预计亏损额 {_wan_pos(kpi.get('projected_loss_amount'))}",
        f"到期未收资金：{_wan_pos(kpi.get('total_due_unpaid_amount'))}（其中满1个月达督办条件 {_wan_pos(kpi.get('total_overdue_amount'))}，未满1个月逾期 {_wan_pos(kpi.get('total_overdue_under_1m_amount'))}）",
        f"重大交付/验收风险项目：{kpi.get('major_delivery_risk_count', 0)} 个；经营恶化项目：{kpi.get('worsening_count', 0)} 个；长期未解决风险：{kpi.get('long_stagnant_count', 0)} 个",
        f"数据不足无法完整判断项目：{kpi.get('insufficient_data_count', 0)} 个",
    ]
    calibers = [
        "按综合预警红/橙优先级、到期未收金额与预计亏损额排序筛选当日必看 Top 5 项目。",
        "同时区分满1个月进入第49条督办的逾期回款与未满1个月逾期金额，防止漏看近期风险。",
    ]
    facts = []
    cause_items: List[str] = []
    links = ["[查看全局经营驾驶舱](#/dashboard/focus)", "[查看风险与督办中心](#/cases)"]
    for it in top:
        p = it["project"]
        m = it["metrics"]
        rec = m.get("receivable") or {}
        reasons = "、".join((m.get("alert_reasons") or [])[:2]) or "常规监控"
        facts.append(
            f"[{m.get('overall_alert_level')}] {p['project_code']} · {p['name']}（{p.get('branch')} / {p.get('project_manager')}）："
            f"到期未收 {_wan_pos(rec.get('due_unpaid_amount'))}，督办：{rec.get('supervision_level', '正常')}，主要问题：{reasons}"
        )
        for f in (it.get("findings") or [])[:1]:
            if f.get("title") and f.get("fact"):
                cause_items.append(f"{p['name']}：{f['title']}（{f['fact']}）")
        links.append(f"[进入「{p['name']}」工作台](#/projects/{p['id']}/overview)")
    if not cause_items:
        cause_items = ["当前重点关注项目均处于蓝/黄常规受控区间，暂无触发红/橙高风险共振项。"]
    return _render_10_sections(
        conclusion=conc,
        numbers=numbers,
        calibers=calibers,
        facts=facts,
        causes=cause_items[:5],
        uncertainties=[f"可见范围内有 {sum(1 for r in rows if r['metrics'].get('overall_alert_level') == '未评估' or not r['metrics'].get('eac_reliable'))} 个项目因缺少基线、ETC或进度凭据导致部分指标可信度受限。"],
        clauses=["《销售项目管理办法》第37条（预警分级）、第44条（综合评定）、第49条（回款分级督办）。"],
        actions=["对满1个月以上回款立即按第49条升级督办并推送责任人；对数据不足项目限期补齐ETC与验收凭据后再做关闭或利润结论。"],
        owners=["公司经营管理层（领导级督办协调）、项目管理部（督办与基线核查）、各相关项目经理与分支机构负责人"],
        links=links,
    ), ["get_dashboard", "list_projects"]


def _answer_pm_vs_finance(question: str, rows: List[Dict[str, Any]], queries: "AnalyticsQuery") -> Tuple[str, List[str]]:
    target = _match_project(question, rows)
    candidates = [target] if target else []
    if not candidates:
        candidates = sorted(
            [
                it for it in rows
                if abs(float(((it["metrics"].get("dual_profit_view") or {}).get("profit_gap")) or 0.0)) > 1000.0
                or float((((it["metrics"].get("dual_profit_view") or {}).get("cost_states") or {}).get("incurred_unbooked_cost")) or 0.0) > 1000.0
            ],
            key=lambda it: -abs(float(((it["metrics"].get("dual_profit_view") or {}).get("profit_gap")) or 0.0)),
        )
    if not candidates:
        return _render_10_sections(
            conclusion="当前未检测到项目经理经营口径与财务账面口径存在显著正负背离或大额未入账差异。",
            numbers=[f"扫描项目数：{len(rows)}"],
            calibers=["比较财务已入账利润 vs 业务测算(经营)利润，以及已发生未入账成本。"],
            facts=["现有项目未发现大额未入账成本差额（>¥0.10万）。"],
            causes=["业务发生与财务入账周期基本保持一致。"],
            uncertainties=["若存在尚未导入系统的线下合同或临时外包凭据，仍需补录后核对。"],
            clauses=["《销售项目管理办法》第29条 · 附件9双签制度"],
            actions=["定期在月末结账前核对工时双签及在途采购暂估单。"],
            owners=["财资部 / 项目经理"],
            links=["[查看经营分析中心](#/analytics/profit)"],
        ), ["list_projects"]

    it = candidates[0]
    pid = int(it["project"]["id"])
    detail = queries.get_project_detail(pid)
    p = detail["project"]
    m = detail["metrics"]
    dual = m.get("dual_profit_view") or {}
    fin = dual.get("financial_basis") or {}
    mgmt = dual.get("management_basis") or {}
    cs = dual.get("cost_states") or {}
    bridge = dual.get("bridge_items") or []

    fin_p = float(fin.get("profit") or 0.0)
    mgmt_p = float(mgmt.get("profit") or 0.0)
    unbooked = float(cs.get("incurred_unbooked_cost") or 0.0)
    fin_booked = float(cs.get("financial_booked_cost") or 0.0)
    biz_incurred = float(cs.get("business_incurred_cost") or m.get("actual_cost") or 0.0)

    conc = (
        f"项目「{p['project_code']} · {p['name']}」业务测算利润与财务账面利润差额为 {_wan(dual.get('profit_gap'))}："
        f"财务账面已确认收入 {_wan(fin.get('revenue'))}、已入账成本 {_wan(fin_booked)}、账面毛利 {_wan(fin_p)}；"
        f"经营测算口径按业务实际已发生成本 {_wan(biz_incurred)}（含尚未入账 {_wan_pos(unbooked)}）及未完工预估，对应经营利润 {_wan(mgmt_p)}。"
    )
    numbers = [
        f"财务账面利润：{_wan(fin_p)}（已确认收入 {_wan(fin.get('revenue'))} - 财务已入账成本 {_wan(fin_booked)}）",
        f"项目经营测算利润：{_wan(mgmt_p)}（预测收入 {_wan(mgmt.get('revenue'))} - 经营测算总成本 {_wan(mgmt.get('cost'))}）",
        f"业务已发生但财务尚未入账成本：{_wan_pos(unbooked)}（业务发生 {_wan(biz_incurred)} vs 财务入账 {_wan(fin_booked)}）",
        f"口径总差额（经营减财务）：{_wan(dual.get('profit_gap'))}",
    ]
    facts = [
        f"{b.get('item')}：{_wan(b.get('amount'))} — {b.get('detail')}"
        for b in bridge[:6]
    ]
    if len(candidates) > 1:
        facts.append("其他存在账实口径差异项目：" + "；".join(f"{x['project']['name']}(差额 {_wan((x['metrics'].get('dual_profit_view') or {}).get('profit_gap'))})" for x in candidates[1:4]))

    dynamic_causes: List[str] = []
    if unbooked > 1.0:
        dynamic_causes.append(
            f"成本入账滞后/未双签：存在 {_wan_pos(unbooked)} 业务已发生成本尚未进入财务成本账，导致财务账面成本偏低。"
        )
    fin_rev = float(fin.get("revenue") or 0.0)
    mgmt_rev = float(mgmt.get("revenue") or 0.0)
    if abs(mgmt_rev - fin_rev) > 1.0:
        dynamic_causes.append(
            f"收入确认节奏差异：财务已确认收入 {_wan(fin_rev)} vs 经营预测收入 {_wan(mgmt_rev)}（差额 {_wan(mgmt_rev - fin_rev)}）。"
        )
    if m.get("eac_reliable") and float(m.get("etc_cost") or 0.0) > 1.0:
        dynamic_causes.append(
            f"后续剩余成本(ETC)差异：经营测算已计入 {_wan(m.get('etc_cost'))} 预估剩余成本，尚未发生于当期财务利润表。"
        )
    if not dynamic_causes:
        dynamic_causes.append("当前业务发生成本、财务入账与确认收入口径基本一致，未见显著账实差异。")

    return _render_10_sections(
        conclusion=conc,
        numbers=numbers,
        calibers=[
            "财务账面利润 = 财务已确认收入 - 财务已入账成本（严格以会计凭据和财务确认状态为准，不重复计入未入账成本）。",
            "项目经营测算利润 = 合同预期可实现收入 - (业务已发生成本 + 预计尚需发生成本ETC)。",
        ],
        facts=facts or ["当前两套口径未检出超阈值的差异明细项。"],
        causes=dynamic_causes,
        uncertainties=[
            "未入账成本明细若缺乏供应商暂估单或附件9双签确认，暂以业务台账作为「待核实/已填报待确认」披露。"
        ],
        clauses=["《销售项目管理办法》第29条（附件9双签）、第36条（预算与实际核算对齐）、第46条（验收与收入确认）。"],
        actions=[
            "财资部与项目经理逐笔核对未入账成本清单（见经营账成本明细追溯），补齐暂估凭据和附件9双签。",
            "同步核对已交付节点的客户验收签收进度，确保符合收入确认条件节点及时入账。",
        ],
        owners=[f"财资部（入账与核销）、项目经理 {p.get('project_manager') or ''}（双签与验收凭据）"],
        links=[
            f"[查看「{p['name']}」双口径利润桥与成本追溯](#/projects/{pid}/ledger)",
            f"[查看「{p['name']}」验收与决算核对](#/projects/{pid}/settlement)",
        ],
    ), ["list_projects", "get_project_detail", "get_profit_bridge"]


def _answer_monthly_profit_drop(
    question: str, rows: List[Dict[str, Any]], tools: "AIToolRegistry", queries: "AnalyticsQuery"
) -> Tuple[str, List[str]]:
    target = _match_project(question, rows)
    snaps_diffs: List[Tuple[Dict[str, Any], Dict[str, Any]]] = []
    scan = [target] if target else rows
    for it in scan:
        pid = int(it["project"]["id"])
        hist = queries.get_project_snapshots_and_diff(pid)
        comp = hist.get("comparison")
        if comp:
            snaps_diffs.append((it, comp))
    if not snaps_diffs:
        return _answer_loss_reason(question, rows, tools, queries)

    snaps_diffs.sort(key=lambda pair: float(((pair[1].get("change_attribution_buckets") or {}).get("estimated_profit_delta")) or 0.0))
    worst_it, comp = snaps_diffs[0]
    p = worst_it["project"]
    pid = int(p["id"])
    buckets = comp.get("change_attribution_buckets") or {}
    real_changes = buckets.get("real_operational_changes") or []
    base_changes = buckets.get("baseline_adjustments") or []
    backfill_changes = buckets.get("data_backfill_changes") or []
    rule_changes = buckets.get("accounting_or_rule_changes") or []
    conc = (
        f"跨期快照对比显示「{p['project_code']} · {p['name']}」本期预计利润变动 {_wan(buckets.get('estimated_profit_delta'))}（"
        f"{comp.get('prev_date')} → {comp.get('curr_date')}），综合演进定性：{comp.get('overall_trend', '变化待核')}。"
    )
    numbers = [
        f"预计毛利较上期变化：{_wan(buckets.get('estimated_profit_delta'))}",
        f"真实经营变动项：{'；'.join(real_changes) if real_changes else '暂无显著真实变动'}",
        f"基线调整项：{'；'.join(base_changes) if base_changes else '本期无基线调整'}",
        f"数据补录与口径说明：{'；'.join(backfill_changes) if backfill_changes else '无新增/补齐缺口'}；{'；'.join(rule_changes) if rule_changes else '规则口径一致'}",
    ]
    label_map = {
        "actual_cost": "实际成本",
        "target_cost": "目标成本",
        "eac_cost": "预计完工成本(EAC)",
        "estimated_gross_profit": "预计完工毛利",
        "recognized_revenue": "已确认收入",
        "received_amount": "累计回款",
        "overdue_amount": "满月逾期回款",
    }
    facts = [
        f"{label_map.get(k, k)}：{_wan(v.get('prev'))} → {_wan(v.get('curr'))}（变动 {_wan(v.get('delta'))}）"
        for k, v in (comp.get("metric_deltas") or {}).items()
        if v.get("delta") not in (None, 0, 0.0)
    ][:6]
    if len(snaps_diffs) > 1:
        others = [
            f"{it['project']['name']}({_wan((c.get('change_attribution_buckets') or {}).get('estimated_profit_delta'))})"
            for it, c in snaps_diffs[1:4]
            if float((c.get('change_attribution_buckets') or {}).get('estimated_profit_delta') or 0.0) < 0
        ]
        if others:
            facts.append("其余存在跨期利润下降项目：" + "；".join(others))
    return _render_10_sections(
        conclusion=conc,
        numbers=numbers,
        calibers=["基于连续两期固化经营快照（ProjectSnapshot），拆分为真实经营变动、历史数据补录、批准基线调整及核算口径变化四类归因。"],
        facts=facts or ["两期快照核心经营指标已完成对比。"],
        causes=(
            ["；".join(real_changes)]
            if real_changes
            else (
                ["；".join(backfill_changes + base_changes)]
                if (backfill_changes or base_changes)
                else ["两期快照期间未检出明确新增经营变动归因，建议核对明细流水及 ETC 调整说明。"]
            )
        ),
        uncertainties=["历史未留痕的线下口径变化仅可在快照说明与变更审批记录中追溯，不能回溯修改已固化快照。"],
        clauses=["《销售项目管理办法》第37条 · 跨期经营复核与四算联动"],
        actions=["针对真实经营恶化部分下达成本压降措施；若因补充数据导致利润下修，应补充审计说明并更新ETC。"],
        owners=[f"经营管理部、项目经理 {p.get('project_manager') or ''}"],
        links=[
            f"[查看「{p['name']}」四算与利润变化](#/projects/{pid}/ledger)",
            f"[查看「{p['name']}」经营概况](#/projects/{pid}/overview)",
        ],
    ), ["get_project_change_history", "list_projects"]


def _answer_supervision_receivables(rows: List[Dict[str, Any]]) -> Tuple[str, List[str]]:
    supervised = []
    under_1m = []
    for it in rows:
        p = it["project"]
        rec = (it["metrics"].get("receivable") or {})
        due_unpaid = float(rec.get("due_unpaid_amount") or 0.0)
        ge_1m = float(rec.get("overdue_ge_1m_amount", rec.get("total_overdue_amount")) or 0.0)
        lt_1m = float(rec.get("overdue_under_1m_amount") or 0.0)
        if ge_1m > 0.01:
            supervised.append((it, ge_1m))
        elif lt_1m > 0.01 or due_unpaid > 0.01:
            under_1m.append((it, lt_1m or due_unpaid))

    supervised.sort(key=lambda pair: (-float((pair[0]["metrics"]["receivable"]).get("max_overdue_months") or 0.0), -pair[1]))
    under_1m.sort(key=lambda pair: -pair[1])

    total_sup = sum(x[1] for x in supervised)
    total_lt1m = sum(x[1] for x in under_1m)
    conc = (
        f"当前共有 {len(supervised)} 个项目已达到《销售项目管理办法》第49条督办条件（满1个月以上逾期总额 {_wan_pos(total_sup)}）；"
        f"另有 {len(under_1m)} 个项目存在到期未收但尚未满1个月逾期（金额 {_wan_pos(total_lt1m)}），已提示项目经理提前跟进，不纳入第49条升级督办。"
    )
    numbers = [
        f"已达第49条督办条件项目：{len(supervised)} 个，满1个月以上逾期总额 {_wan_pos(total_sup)}",
        f"未满1个月到期未收项目：{len(under_1m)} 个，金额 {_wan_pos(total_lt1m)}（督办状态：未达督办条件）",
    ]
    facts = []
    links = ["[查看资金与逾期分析](#/analytics/cash)", "[查看风险与督办中心](#/cases)"]
    for it, amt in supervised[:8]:
        p = it["project"]
        rec = it["metrics"]["receivable"]
        facts.append(
            f"[已达督办·{rec.get('supervision_level')}] {p['project_code']} · {p['name']}：满1个月逾期 {_wan_pos(amt)}，"
            f"最长逾期 {rec.get('max_overdue_days', 0)} 天（{rec.get('max_overdue_months', 0)} 个自然月），当前责任主体：{rec.get('current_owner_role')}"
        )
        links.append(f"[查看「{p['name']}」回款台账](#/projects/{p['id']}/ledger)")
    for it, amt in under_1m[:4]:
        p = it["project"]
        rec = it["metrics"]["receivable"]
        facts.append(
            f"[未满月到期未收] {p['project_code']} · {p['name']}：{rec.get('advisory_message') or ('到期未收 ' + _wan_pos(amt))}"
        )
        links.append(f"[跟进「{p['name']}」回款](#/projects/{p['id']}/ledger)")

    return _render_10_sections(
        conclusion=conc,
        numbers=numbers,
        calibers=[
            "第49条督办严格区分：1) 到期未收事实（超过约定收款日即揭示，不显示正常）；2) 逾期未满1个自然月（项目经理跟进，未达督办条件）；3) 满1/3/6/12个自然月（逐级触发PMO/机构领导/公司领导督办）。"
        ],
        facts=facts or ["当前无逾期未收回款节点。"],
        causes=(
            ["已达督办/到期未收节点关联的前置验收、结算核定、开票流转或客户付款审批进度滞后（详见各项目台账）。"]
            if (supervised or under_1m)
            else ["当前台账无逾期未收款项，回款状态正常。"]
        ),
        uncertainties=["若部分项目缺少合同收款计划节点，系统标记为「数据不足」而非回款正常。"],
        clauses=["《销售项目管理办法》第46条（收款条件核查）、第49条（四级自然月督办制度）。"],
        actions=["已达督办条件项目按对应督办层级下发督办通知并锁定责任人；未满月项目由项目经理提前对账开票避免滑入满月督办。"],
        owners=["项目管理部（督办调度）、分支机构负责人（满3个月级）、公司分管领导（满6~12个月级）、项目经理（日常跟进）"],
        links=links,
    ), ["get_overdue_and_loans_summary", "list_projects"]


def _answer_missing_initiation(rows: List[Dict[str, Any]]) -> Tuple[str, List[str]]:
    flagged = []
    for it in rows:
        p = it["project"]
        m = it["metrics"]
        actual = float(m.get("actual_cost") or 0.0)
        basis = str(p.get("initiation_basis") or "").strip()
        if actual > 0.01 and not basis:
            flagged.append((it, actual))
    flagged.sort(key=lambda pair: -pair[1])
    total_cost = sum(x[1] for x in flagged)
    conc = (
        f"共发现 {len(flagged)} 个项目已发生实际成本（合计 {_wan_pos(total_cost)}），但缺少正式立项依据字段（`initiation_basis`）。"
        "系统已按「待核实线索」披露，不自动补填“生效合同”，也不在缺乏进一步核查前直接认定违规。"
    )
    facts = []
    links = ["[查看数据缺口项目清单](#/projects/data_gap)"]
    for it, amt in flagged[:8]:
        p = it["project"]
        facts.append(
            f"[待核实] {p['project_code']} · {p['name']}（状态：{p['status']}，项目经理：{p['project_manager']}）：已发生成本 {_wan_pos(amt)}，立项依据缺失。"
        )
        links.append(f"[核查「{p['name']}」立项资料](#/projects/{p['id']}/overview)")
    return _render_10_sections(
        conclusion=conc,
        numbers=[f"缺失立项依据但已发生成本项目：{len(flagged)} 个", f"累计已发生成本敞口：{_wan_pos(total_cost)}"],
        calibers=["筛选条件：actual_cost > 0 且 initiation_basis 为空；系统严禁以「生效合同」兜底掩盖缺口。"],
        facts=facts or ["所有已发生成本的项目均已登记立项依据（待进一步核对签章原件）。"],
        causes=["可能属于：1) 商机阶段提前投入未补签特批；2) 台账导入时漏填立项依据字段；3) 正式立项审批流尚未闭环即发生工时/采购归集。"],
        uncertainties=["缺失立项依据当前属于「待核实」，需上传正式立项批复/合同或特批文件后方能确认合规状态或判定先干后签倒挂。"],
        clauses=["《销售项目管理办法》第7–9条（立项前置依据与无立项投入审批边界）。"],
        actions=["由项目管理部通知相关项目经理于 5 个工作日内补传立项批文、正式合同编号或特批记录。"],
        owners=["项目管理部、相关项目经理、分支机构负责人"],
        links=links,
    ), ["list_projects"]


def _answer_rectified_but_risk_persists(tools: "AIToolRegistry") -> Tuple[str, List[str]]:
    res = tools.execute("list_risk_cases", {})
    items = res.get("items") or []
    persists = [
        c for c in items
        if c.get("case_status") == "风险仍存在"
        or (c.get("case_status") != "已办结" and c.get("task_status") in ("措施已完成", "整改措施已完成") and c.get("risk_status") == "经营风险仍存在")
        or "任务完成但风险仍存在" in str(c.get("review_conclusion") or "")
    ]
    total_amt = sum(float(c.get("residual_impact_amount") or c.get("impact_amount") or 0.0) for c in persists)
    conc = (
        f"当前共有 {len(persists)} 项风险工单已完成整改任务提交但客观经营风险尚未消除（保留在「风险仍存在」状态），"
        f"涉及剩余风险敞口合计 {_wan_pos(total_amt)}，系统已按规则拦截虚假“解除风险”操作。"
    )
    facts = []
    links = ["[进入风险与督办中心查看「风险仍存在」](#/cases)"]
    for c in persists[:8]:
        facts.append(
            f"[{c.get('case_no')}] {c.get('project_code') or ''} · {c.get('project_name') or ''} — {c.get('title')}："
            f"任务状态「{c.get('task_status')}」/ 风险状态「{c.get('risk_status')}」，剩余影响 {_wan_pos(c.get('residual_impact_amount') or c.get('impact_amount'))}（{c.get('residual_summary') or c.get('confirmed_fact') or ''}）"
        )
        if c.get("project_id"):
            links.append(f"[核查项目「{c.get('project_name')}」实时台账](#/projects/{c['project_id']}/ledger)")
    return _render_10_sections(
        conclusion=conc,
        numbers=[
            f"整改措施已完成但风险仍存在工单：{len(persists)} 项",
            f"剩余风险涉及敞口金额：{_wan_pos(total_amt)}",
            f"全库在途风险工单总数：{res.get('counts', {}).get('active', len(items))} 项",
        ],
        calibers=["独立复核实时回查最新合同/回款/成本/里程碑数据，过程沟通或内部动作完成仅标记任务完成，不得直接解除未消除的经营风险。"],
        facts=facts or ["当前暂无「任务已完成但风险仍存在」的滞留工单。"],
        causes=["常见场景包括：回款风险已联系客户催收但资金未到账、成本整改已提出压降方案但EAC仍超支、里程碑未取得客户签收凭据。"],
        uncertainties=["若项目存在特殊商业不可抗力，需由经授权人员走「授权接受风险」审批并留痕，而非强行点解除风险。"],
        clauses=["《销售项目管理办法》第49–50条（督办闭环与客观事实核验）。"],
        actions=["继续跟踪实际到账/成本入账/验收签章结果直至事实消除；确实无法消除的报请授权主体审批接受。"],
        owners=["各工单整改责任人、独立复核人（项目管理部 / 财资部 / 授权领导）"],
        links=links,
    ), ["list_risk_cases"]


def _answer_budget_masking(tools: "AIToolRegistry") -> Tuple[str, List[str]]:
    res = tools.execute("find_budget_masking_projects", {})
    flagged = res.get("projects") or []
    masked = [x for x in flagged if x.get("masked_actual_under_current_target") or x.get("masked_eac_under_current_target")]
    conc = (
        f"共识别 {len(flagged)} 个项目发生过目标成本基线调增，其中 {len(masked)} 个项目存在“相对原始目标预算已超支、但因调高当前批准预算而看似正常/尚有结余”的风险信号。"
    )
    facts = []
    links = ["[查看全局盈利与成本分析](#/analytics/profit)"]
    for x in flagged[:8]:
        facts.append(
            f"{x['project_code']} · {x['name']}：原始预算 {_wan(x['original_target_cost'])} → 当前预算 {_wan(x['current_target_cost'])}（调增 +{_wan_pos(x['baseline_expansion'])}）；"
            f"实际成本 {_wan(x['actual_cost'])}（相对原始超支 {_wan(x['vs_original_overrun'])}，相对当前尚余 {_wan(x['vs_current_remaining'])}）"
        )
        links.append(f"[穿透核查「{x['name']}」四算与变更](#/projects/{x['project_id']}/ledger)")
    return _render_10_sections(
        conclusion=conc,
        numbers=[
            f"发生目标成本调增项目：{len(flagged)} 个",
            f"存在掩盖超支信号（超原始但未超当前）项目：{len(masked)} 个",
        ],
        calibers=["对比原始目标成本基线 vs 当前批准目标成本基线 vs 实际成本与EAC；系统严格禁止将预算增额表述为经营改善。"],
        facts=facts or ["当前在管项目未发现通过调增预算掩盖超支的异常情况。"],
        causes=(
            ["部分项目通过立项后变更审批抬高成本上限，若合同收入未同步等额增加，实质为压缩项目毛利而非改善经营效率。"]
            if flagged
            else ["当前在管项目基线未出现目标成本调增掩盖超支的情况。"]
        ),
        uncertainties=["需结合变更记录核查预算调增是否对应客户签认的增量收入（补充协议），如无对应收入增量则属纯利润侵蚀。"],
        clauses=["《销售项目管理办法》第12条（基线变更管理）、第36条（目标成本基线考核）。"],
        actions=["经营管理部与项目管理部联审预算调增项目的对应客户变更合同及审批依据，坚持原始目标 vs 当前目标双基线考核。"],
        owners=["经营管理部、项目管理部、分支机构负责人"],
        links=links,
    ), ["find_budget_masking_projects"]


def _answer_acceptance_risk(tools: "AIToolRegistry") -> Tuple[str, List[str]]:
    res = tools.execute("find_acceptance_at_risk_projects", {})
    flagged = res.get("projects") or []
    conc = (
        f"共识别 {len(flagged)} 个在途项目存在可能无法按期验收的风险，主要表现为关键里程碑延期、已标记完工但缺少实际完成日期/验收凭据，或交付过程数据缺口。"
    )
    facts = []
    links = ["[查看交付与资源分析](#/analytics/delivery)"]
    for x in flagged[:8]:
        ms_note = "；".join(
            f"{m.get('name')}({'缺完成日期/凭据' if m.get('completion_evidence_missing') else '延期 ' + str(m.get('delay_days') or 0) + ' 天'})"
            for m in (x.get("delayed_milestones") or [])[:3]
        ) or x.get("schedule_label") or "需核查进度凭据"
        facts.append(
            f"[{x.get('schedule_alert_level') or '待核'}] {x['project_code']} · {x['name']}（{x.get('branch')} / {x.get('project_manager')}）：{ms_note}"
        )
        links.append(f"[查看「{x['name']}」进度与验收](#/projects/{x['project_id']}/process)")
    return _render_10_sections(
        conclusion=conc,
        numbers=[
            f"存在按期验收风险项目：{len(flagged)} 个",
            f"其中含无实际完成日期“虚假完工”里程碑项目：{sum(1 for x in flagged if x.get('has_unverified_completions'))} 个",
        ],
        calibers=["综合关键里程碑延期天数、已勾选完成但缺 actual_end 校验、及验收资料完整性评估。"],
        facts=facts or ["当前在途项目关键验收节点均按期且具备完成凭据。"],
        causes=(
            ["在途项目存在关键里程碑延期、或仅标记完工但缺少实际完成日期/验收签章凭据。"]
            if flagged
            else ["当前在途项目关键里程碑均按期推进且具备完成凭据，未检出验收阻塞。"]
        ),
        uncertainties=["缺少客户签认日期的里程碑不得判定为整体进度正常，需待现场验收单据归档后重新评估。"],
        clauses=["《销售项目管理办法》第38条（进度与关键里程碑控制）、第46–48条（初验/终验管理）。"],
        actions=["逐项梳理剩余未交付物清单，提前与客户对齐验收测试标准并补齐缺失完成日期与签章凭据。"],
        owners=["各项目经理、技术交付负责人、客户交付团队"],
        links=links,
    ), ["find_acceptance_at_risk_projects"]


def _answer_leadership_coordination(rows: List[Dict[str, Any]], tools: "AIToolRegistry", queries: "AnalyticsQuery") -> Tuple[str, List[str]]:
    cases_res = tools.execute("list_risk_cases", {})
    all_cases = cases_res.get("items") or []
    lead_projects = []
    for it in rows:
        p = it["project"]
        m = it["metrics"]
        rec = m.get("receivable") or {}
        sup = str(rec.get("supervision_level") or "")
        reasons = []
        if "领导" in sup or "总经理" in sup or "高层" in sup:
            reasons.append(f"第49条升级督办（{sup}，逾期 {_wan_pos(rec.get('total_overdue_amount'))}）")
        if m.get("overall_alert_level") == "红" and float(m.get("estimated_gross_profit") or 0.0) < 0:
            reasons.append(f"红灯预计亏损（{_wan(m.get('estimated_gross_profit'))}）")
        if p.get("status") == "异常关闭":
            reasons.append("涉及异常关闭专项管控")
        if reasons:
            lead_projects.append((it, reasons))
    lead_cases = [c for c in all_cases if c.get("alert_level") == "红" and c.get("case_status") != "已办结"]
    conc = (
        f"当前共有 {len(lead_projects)} 个重点项目及 {len(lead_cases)} 项红色未闭环风险工单需要公司经营管理层协调决策，"
        "主要集中于第49条升级回款督办、重大预计亏损止损及授权例外关闭审批。"
    )
    facts = []
    links = ["[查看全局经营驾驶舱](#/dashboard/focus)", "[查看风险与督办中心](#/cases)"]
    for it, rs in lead_projects[:6]:
        p = it["project"]
        facts.append(f"{p['project_code']} · {p['name']}（{p.get('branch')} / {p.get('project_manager')}）：{'；'.join(rs)}")
        links.append(f"[决策处理「{p['name']}」](#/projects/{p['id']}/overview)")
    return _render_10_sections(
        conclusion=conc,
        numbers=[
            f"需公司领导协调项目：{len(lead_projects)} 个",
            f"在途红色待闭环风险工单：{len(lead_cases)} 项",
        ],
        calibers=["汇总满足第49条满3/6/12个月督办、红灯预计亏损、异常关闭审批及重大跨部门僵局的项目。"],
        facts=facts or ["当前暂无必须提级至公司总经理层协调的红线异常事项。"],
        causes=(
            ["部分项目存在第49条满月升级回款督办、红灯预计亏损或异常关闭专项审批需求，需公司级协调决策。"]
            if (lead_projects or lead_cases)
            else ["当前可见项目均未触发公司高层督办升级条件。"]
        ),
        uncertainties=["异常关闭项目仍保留历史未收款项与残余风险，不得因关闭流程结束而停止追偿监控。"],
        clauses=["《销售项目管理办法》第49条（督办升级机制）、第50条（异常关闭与授权审批）。"],
        actions=["召开经营专题协调会，对满6个月以上回款明确高管拜访与法务函节奏；对亏损项目锁定止损上限并核定授权。"],
        owners=["公司经营管理层（分管领导/总经理）、项目管理部、法务与财资部"],
        links=links,
    ), ["list_projects", "list_risk_cases"]


def _answer_general_portfolio(question: str, rows: List[Dict[str, Any]], tools: "AIToolRegistry", queries: "AnalyticsQuery") -> Tuple[str, List[str]]:
    target = _match_project(question, rows)
    if target:
        return _answer_loss_reason(question, rows, tools, queries)
    return _answer_today_focus(rows, tools, queries)


def answer_question_deterministically(
    question: str,
    tools: "AIToolRegistry",
    queries: "AnalyticsQuery",
    *,
    access_context: Optional[Any] = None,
) -> Dict[str, Any]:
    """根据自然语言经营问题路由至确定性规则分析，输出 10 段式结构化结果。"""
    t0 = time.monotonic()
    q = (question or "").strip()
    rows = queries.list_projects()
    if access_context is not None and not getattr(access_context, "is_full_access", True):
        allowed = set(getattr(access_context, "allowed_project_ids", []) or [])
        rows = [r for r in rows if int(r["project"]["id"]) in allowed]

    if any(k in q for k in ("项目经理说赚钱", "财务却说亏损", "账面", "未入账", "经营与财务", "财务差异", "两套口径")):
        content, used = _answer_pm_vs_finance(q, rows, queries)
    elif any(k in q for k in ("整改已完成", "整改完成", "风险依然存在", "风险仍存在", "未解除风险")):
        content, used = _answer_rectified_but_risk_persists(tools)
    elif any(k in q for k in ("掩盖超支", "调整预算", "调增预算", "基线变更掩盖", "调高预算")):
        content, used = _answer_budget_masking(tools)
    elif any(k in q for k in ("缺少立项", "立项依据", "无立项", "先干后签")):
        content, used = _answer_missing_initiation(rows)
    elif any(k in q for k in ("督办条件", "达到督办", "回款", "催收", "逾期", "未收")):
        content, used = _answer_supervision_receivables(rows)
    elif any(k in q for k in ("按期验收", "无法验收", "验收风险", "交付延期")):
        content, used = _answer_acceptance_risk(tools)
    elif any(k in q for k in ("本月利润下降", "较上期", "上月", "跨期", "利润变化", "恶化还是改善")):
        content, used = _answer_monthly_profit_drop(q, rows, tools, queries)
    elif any(k in q for k in ("领导协调", "领导决策", "需要协调")):
        content, used = _answer_leadership_coordination(rows, tools, queries)
    elif any(k in q for k in ("今天关注", "最值得", "重点关注", "红灯", "关注哪些项目")):
        content, used = _answer_today_focus(rows, tools, queries)
    elif any(k in q for k in ("为什么亏损", "亏损", "赚钱", "毛利", "超支", "赔钱")):
        content, used = _answer_loss_reason(q, rows, tools, queries)
    else:
        content, used = _answer_general_portfolio(q, rows, tools, queries)

    return {
        "mode": "deterministic_rules",
        "model": "确定性规则引擎",
        "latency_ms": int((time.monotonic() - t0) * 1000),
        "content": content,
        "reasoning_content": "未配置外部大模型 API 密钥，已自动切换至《销售项目管理办法》确定性规则与台账实时计算引擎。",
        "tool_calls_used": used,
    }


def build_deterministic_briefing(queries: "AnalyticsQuery", tools: "AIToolRegistry") -> Dict[str, Any]:
    """未配置外部大模型时生成基于实时规则引擎的高管经营风险简报。"""
    t0 = time.monotonic()
    dash = queries.get_dashboard()
    kpi = dash.get("kpi") or {}
    top_risks = (dash.get("high_risk_projects") or [])[:3]
    top_overdue = (dash.get("overdue_projects") or [])[:3]
    persists = tools.execute("list_risk_cases", {"status": "风险仍存在"}).get("items") or []

    risk_lines = [
        f"- [{x.get('overall_alert_level')}] **{x.get('project_code') or ''} {x.get('name')}**（{x.get('branch')} / {x.get('project_manager')}）："
        f"{'、'.join((x.get('alert_reasons') or [])[:2]) or '综合风险预警'}（预计毛利率 "
        f"{_pct(x.get('estimated_margin_rate')) if x.get('eac_reliable', True) else '待补ETC'}）"
        for x in top_risks
    ] or ["- 当前无红/橙高风险项目。"]

    overdue_lines = [
        f"- **{x.get('name')}**（{x.get('project_manager')}）：满月逾期 {_wan_pos(x.get('total_overdue_amount'))}（{x.get('supervision_level')}），到期未收总额 {_wan_pos(x.get('due_unpaid_amount', x.get('total_overdue_amount')))}。"
        for x in top_overdue
    ] or ["- 当前无满月逾期督办项目。"]

    md = "\n\n".join([
        "### 一、全局经营与资金态势\n"
        f"- 在管项目 **{kpi.get('total_projects', 0)}** 个，红灯 **{kpi.get('red_count', 0)}** 个、橙灯 **{kpi.get('orange_count', 0)}** 个；预计亏损 **{kpi.get('projected_loss_count', 0)}** 个（预计损失 **{_wan_pos(kpi.get('projected_loss_amount'))}**）。\n"
        f"- 到期未收总额 **{_wan_pos(kpi.get('total_due_unpaid_amount'))}**（其中已达第49条督办条件 **{_wan_pos(kpi.get('total_overdue_amount'))}**，未满月逾期 **{_wan_pos(kpi.get('total_overdue_under_1m_amount'))}**）。\n"
        f"- 需重点关注：**{kpi.get('insufficient_data_count', 0)}** 个项目因缺少基线/ETC/验收凭据处于数据不足状态；**{len(persists)}** 项风险整改完成但客观风险仍存在。",
        "### 二、头号高风险项目 Top 3\n" + "\n".join(risk_lines),
        "### 三、回款督办重点\n" + "\n".join(overdue_lines),
        "### 四、本周管理动作建议\n"
        "1. **督办红线落责**：对满 1 个月以上逾期回款项目严格按第49条发函督办，对「任务完成但风险仍存在」工单跟踪实际到账核销。\n"
        "2. **消除虚假正常与数据缺口**：限期补齐缺失 ETC、无实际完成日期的里程碑验收凭据及未入账成本暂估，恢复四算可信度。\n"
        "3. **严控预算调增与异常关闭**：对调增目标成本掩盖原始超支的项目实行双基线考核；严禁未结清款项项目违规正常关闭。",
    ])
    return {
        "mode": "deterministic_rules",
        "model": "确定性规则引擎",
        "latency_ms": int((time.monotonic() - t0) * 1000),
        "content": md,
        "reasoning_content": "",
    }
