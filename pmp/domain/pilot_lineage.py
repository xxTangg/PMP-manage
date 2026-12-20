"""4 层字段血缘元模型与纯内存影响推演引擎（纯确定性，零 LLM 依赖）。

一套血缘底座，双端复用：
- 驱动前端盘账总览的「部门 KPI 点击溯源」与「项目抽屉 3 步证据链 + 假设试算（What-If）」；
- 为下一阶段（阶段 B）AI 经营分析师提供唯一只读事实源 `LineageFactPacket` 与确定性推演工具。

4 层显式 DAG 结构：
- L0 原始字段层：14 列核心字段（含值、万元口径、状态 ok/zero/missing/unassigned、年度与来源批次）
- L1 衍生指标层：10 项计算指标（含 depends_on、中文大白话 formula、degraded_by 降级断点）
- L2 规则与异常层：命中规则（含触发条件、实际值 vs 阈值、依赖 L0/L1 节点）
- L3 经营结论层：单项目盈亏/出血点/管理动作 + 部门级 10 项核心指标
"""

from __future__ import annotations

import copy
from datetime import date
from typing import Any, Dict, List, Optional, Tuple

from pmp.domain.pilot_diagnosis import (
    HEAVY_ADVANCE_MIN_RATIO,
    HEAVY_ADVANCE_MIN_YUAN,
    THIN_MARGIN_THRESHOLD_PCT,
    diagnose_pilot_project,
    summarize_pilot_portfolio,
)

FISCAL_YEAR_ALL = "ALL"

# L0 原始 14 字段元数据定义
L0_FIELD_SPECS: Tuple[Tuple[str, str, str, bool], ...] = (
    # (field_key, label, partition, is_money)
    ("name", "项目名称", "项目底盘区", False),
    ("customer_name", "客户/甲方", "项目底盘区", False),
    ("owner", "负责人", "项目底盘区", False),
    ("contract_amount", "合同金额", "项目底盘区", True),
    ("target_cost", "目标成本/预算", "项目底盘区", True),
    ("fiscal_year", "统计年度", "本年发生区", False),
    ("labor_cost", "人工成本", "本年发生区", True),
    ("subcontract_cost", "外协/分包成本", "本年发生区", True),
    ("procurement_cost", "采购及其他费", "本年发生区", True),
    ("received_amount", "回款金额", "本年发生区", True),
    ("pilot_status", "当前状态", "当前收口区", False),
    ("etc_cost", "预计还要花(ETC)", "当前收口区", True),
    ("planned_end_date", "计划完工/验收日", "当前收口区", False),
    ("note", "卡点/备注", "当前收口区", False),
)

# 部门级 L3 核心指标目录（含兼容别名）
PORTFOLIO_TARGET_ALIASES: Dict[str, str] = {
    "loss_or_risk": "risk_exposure",
    "cost_and_received": "total_cost",
    "active_projects": "total_contract",
    "net_advance": "total_net_advance",
}

PORTFOLIO_METRIC_SPECS: Dict[str, Dict[str, Any]] = {
    "total_contract": {
        "label": "在盘合同盘子",
        "formula": "各在盘项目合同金额去重求和（跨年同名项目仅计 1 次）",
        "definition": "按项目最新年度非空合同额去重汇总，防止跨年多行导致合同额翻倍。",
        "summary_key": "total_contract",
        "summary_wan_key": "total_contract_wan",
        "is_money": True,
        "depends_on_fields": ["contract_amount"],
    },
    "total_cost": {
        "label": "累计已投入",
        "formula": "各项目（人工成本 + 外协/分包成本 + 采购及其他费）全周期汇总",
        "definition": "汇总当前视角下所有项目的全周期累计成本支出。",
        "summary_key": "total_cost",
        "summary_wan_key": "total_cost_wan",
        "is_money": True,
        "depends_on_fields": ["labor_cost", "subcontract_cost", "procurement_cost"],
    },
    "total_received": {
        "label": "累计已回款",
        "formula": "各项目全周期累计到账回款之和",
        "definition": "汇总当前视角下所有项目的全周期累计实收回款。",
        "summary_key": "total_received",
        "summary_wan_key": "total_received_wan",
        "is_money": True,
        "depends_on_fields": ["received_amount"],
    },
    "total_net_advance": {
        "label": "部门净垫资",
        "formula": "累计已投入 − 累计已回款（正值表示部门垫资，负值表示资金结余）",
        "definition": "反映部门当前在项目上的净资金占用，按全周期累计投入减去累计回款计算。",
        "summary_key": "total_net_advance",
        "summary_wan_key": "total_net_advance_wan",
        "is_money": True,
        "depends_on_fields": ["labor_cost", "subcontract_cost", "procurement_cost", "received_amount"],
    },
    "accepted_uncollected": {
        "label": "已验收未回款",
        "formula": "所有「已验收未结清 / 已结项」项目的 max(0, 合同金额 − 累计已回款) 之和",
        "definition": "已达到验收或结项条件、可优先催收落袋的应收尾款总额。",
        "summary_key": "accepted_uncollected",
        "summary_wan_key": "accepted_uncollected_wan",
        "is_money": True,
        "depends_on_fields": ["pilot_status", "contract_amount", "received_amount"],
    },
    "overall_margin_pct": {
        "label": "整体预测毛利率",
        "formula": "可预测项目总预计盈亏 ÷ 可预测项目合同总额 × 100%",
        "definition": "仅纳入已具备完整成本预测（含 ETC 或已结项/已铁定亏损）且有合同的项目，防缺数失真。",
        "summary_key": "overall_margin_pct",
        "summary_wan_key": None,
        "is_money": False,
        "depends_on_fields": ["contract_amount", "labor_cost", "subcontract_cost", "procurement_cost", "etc_cost"],
    },
    "risk_exposure": {
        "label": "亏损高危与风险敞口",
        "formula": "无合同项目按已贴入计 + 亏损项目按预计亏损额计 + 超目标成本高危按超预算额计",
        "definition": "量化部门当前需要优先止血与锁底的风险敞口总额，并统计亏损/高危及缺数项目数。",
        "summary_key": "risk_exposure",
        "summary_wan_key": "risk_exposure_wan",
        "is_money": True,
        "depends_on_fields": ["contract_amount", "target_cost", "labor_cost", "subcontract_cost", "procurement_cost", "etc_cost"],
    },
    "year_total_cost": {
        "label": "当年总投入",
        "formula": "选定年度内各活跃项目（本年人工 + 本年外协 + 本年采购及其他）之和",
        "definition": "按单年发生额切片汇总，不包含未分年（ALL）历史遗留账。",
        "summary_key": "year_total_cost",
        "summary_wan_key": "year_total_cost_wan",
        "is_money": True,
        "depends_on_fields": ["fiscal_year", "labor_cost", "subcontract_cost", "procurement_cost"],
    },
    "year_received": {
        "label": "当年总回款",
        "formula": "选定年度内各活跃项目本年到账回款之和",
        "definition": "按单年实际回款发生额切片汇总。",
        "summary_key": "year_received",
        "summary_wan_key": "year_received_wan",
        "is_money": True,
        "depends_on_fields": ["fiscal_year", "received_amount"],
    },
    "year_net_cashflow": {
        "label": "当年净现金流",
        "formula": "当年总回款 − 当年总投入（负值表示当年净垫资）",
        "definition": "衡量选定年度内项目现金收支净额。",
        "summary_key": "year_net_cashflow",
        "summary_wan_key": "year_net_cashflow_wan",
        "is_money": True,
        "depends_on_fields": ["fiscal_year", "labor_cost", "subcontract_cost", "procurement_cost", "received_amount"],
    },
}


def _to_wan(yuan: Optional[float]) -> Optional[float]:
    if yuan is None:
        return None
    return round(float(yuan) / 10000.0, 2)


def _fmt_wan(yuan: Optional[float], empty: str = "未填") -> str:
    if yuan is None:
        return empty
    val = round(float(yuan) / 10000.0, 2)
    if abs(val - round(val)) < 1e-6:
        return f"{int(round(val))} 万"
    return f"{val:.2f}".rstrip("0").rstrip(".") + " 万"


def _fmt_signed_wan(yuan: Optional[float], empty: str = "未填") -> str:
    if yuan is None:
        return empty
    val = round(float(yuan) / 10000.0, 2)
    s = f"{int(round(val))}" if abs(val - round(val)) < 1e-6 else f"{val:.2f}".rstrip("0").rstrip(".")
    return f"+{s} 万" if val > 0 else f"{s} 万"


def _normalize_source_meta(source_meta: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    sm = source_meta if isinstance(source_meta, dict) else {}
    return {
        "import_batch_id": sm.get("import_batch_id"),
        "filename": str(sm.get("filename") or "在线盘账台账"),
        "data_as_of": str(sm.get("data_as_of") or ""),
    }


def _node_id(project_id: int, layer: str, key: str) -> str:
    return f"p{project_id}:{layer}:{key}"


# ---------------------------------------------------------------------------
# 接口 1：单项目 4 层血缘图构建
# ---------------------------------------------------------------------------
def build_project_lineage(
    project_fields: Dict[str, Any],
    yearly_breakdown: List[Dict[str, Any]],
    diagnosis: Dict[str, Any],
    source_meta: Optional[Dict[str, Any]] = None,
    year: str = "all",
) -> Dict[str, Any]:
    """生成单项目 L0→L1→L2→L3 4 层血缘节点、边、缺失断点清单与 3 步证据链。"""
    pid = int(project_fields.get("project_id") or diagnosis.get("project_id") or 0)
    src = _normalize_source_meta(source_meta)
    selected_year = (year or "all").strip() or "all"
    cost_unsplit = bool(project_fields.get("cost_unsplit") or diagnosis.get("cost_unsplit"))

    active_years = [b["fiscal_year"] for b in yearly_breakdown if b.get("fiscal_year") != FISCAL_YEAR_ALL]
    has_unassigned = any(b.get("fiscal_year") == FISCAL_YEAR_ALL for b in yearly_breakdown)
    fy_map = {b["fiscal_year"]: b for b in yearly_breakdown}
    selected_yb = fy_map.get(selected_year) if selected_year != "all" else None

    # ---------------- L0 原始字段层 ----------------
    l0_nodes: List[Dict[str, Any]] = []
    l0_by_field: Dict[str, Dict[str, Any]] = {}

    for field_key, label, partition, is_money in L0_FIELD_SPECS:
        if field_key == "fiscal_year":
            raw_val: Any = active_years if active_years else [FISCAL_YEAR_ALL]
            if not active_years:
                status = "unassigned"
                display_val = "未分年累计"
            elif has_unassigned:
                status = "unassigned"
                display_val = "、".join(active_years) + "（含未分年）"
            else:
                status = "ok"
                display_val = "、".join(active_years) + " 年"
            val_wan = None
        elif is_money:
            raw_val = project_fields.get(field_key)
            val_wan = _to_wan(raw_val)
            if raw_val is None:
                status = "missing"
                display_val = "未拆分" if (cost_unsplit and field_key in ("labor_cost", "subcontract_cost", "procurement_cost")) else "未填"
            elif float(raw_val) == 0.0:
                status = "zero"
                display_val = "0 万"
            else:
                status = "ok"
                display_val = _fmt_wan(raw_val)
        else:
            raw_val = str(project_fields.get(field_key) or "").strip()
            val_wan = None
            if not raw_val or (field_key == "owner" and raw_val == "待指定"):
                status = "missing"
                display_val = "未填"
            else:
                status = "ok"
                display_val = raw_val

        node = {
            "id": _node_id(pid, "L0", field_key),
            "layer": "L0",
            "field": field_key,
            "label": label,
            "partition": partition,
            "value": raw_val,
            "value_wan": val_wan,
            "display_value": display_val,
            "status": status,
            "fiscal_years": active_years if active_years else [FISCAL_YEAR_ALL],
            "source": src,
        }
        l0_nodes.append(node)
        l0_by_field[field_key] = node

    # ---------------- 缺失断点清单 ----------------
    missing_breakpoints: List[Dict[str, Any]] = []
    contract_amt = project_fields.get("contract_amount")
    has_contract = contract_amt is not None and float(contract_amt) > 0
    total_cost = diagnosis.get("total_cost")
    has_cost = total_cost is not None and float(total_cost) > 0
    pilot_status = str(diagnosis.get("pilot_status") or "执行中")

    if not has_contract or pilot_status == "无合同先实施":
        missing_breakpoints.append({
            "field": "contract_amount",
            "label": "合同金额",
            "status": l0_by_field["contract_amount"]["status"],
            "impact": "缺少有效合同边界，已发生成本全部按无合同纯失血/风险敞口核算",
            "severity": "danger",
        })
    if not has_cost:
        missing_breakpoints.append({
            "field": "total_cost",
            "label": "三项成本投入",
            "status": "missing",
            "impact": "人工/外协/采购全空，无法核算真实盈亏，归入黑盒未报账项目",
            "severity": "danger",
        })
    elif cost_unsplit:
        missing_breakpoints.append({
            "field": "labor_cost",
            "label": "成本三项拆分",
            "status": "missing",
            "impact": "仅填报总投入未拆人工/外协/采购，无法识别具体出血点（人工拖垮/外协超支）",
            "severity": "warning",
        })
    elif has_contract and (project_fields.get("labor_cost") is None or float(project_fields.get("labor_cost") or 0.0) <= 0):
        missing_breakpoints.append({
            "field": "labor_cost",
            "label": "人工成本",
            "status": l0_by_field["labor_cost"]["status"],
            "impact": "自有人工未填报或为 0，利润易虚高（触发疑似漏报人工/防假盈利）",
            "severity": "danger",
        })

    if project_fields.get("etc_cost") is None and pilot_status != "已结项" and has_contract and has_cost:
        missing_breakpoints.append({
            "field": "etc_cost",
            "label": "预计还要花(ETC)",
            "status": "missing",
            "impact": "缺少后续完工成本，无法测算最终毛利率，盈亏判断降级为剩余空间/隐性高危",
            "severity": "warning",
        })

    if project_fields.get("target_cost") is None:
        missing_breakpoints.append({
            "field": "target_cost",
            "label": "目标成本/预算",
            "status": "missing",
            "impact": "缺少目标预算红线，无法判断是否超目标成本",
            "severity": "warning",
        })

    if not str(project_fields.get("customer_name") or "").strip():
        missing_breakpoints.append({
            "field": "customer_name",
            "label": "客户/甲方",
            "status": "missing",
            "impact": "缺少甲方单位信息，催收与高层对齐时需补全客户名称",
            "severity": "warning",
        })

    if has_unassigned:
        missing_breakpoints.append({
            "field": "fiscal_year",
            "label": "统计年度",
            "status": "unassigned",
            "impact": "存在未分年历史台账，按单年切片时不会计入具体年度发生额",
            "severity": "warning",
        })

    # ---------------- L1 衍生指标层 ----------------
    edges: List[Dict[str, str]] = []

    def _add_edges(to_id: str, from_ids: List[str], relation: str = "derives") -> None:
        for fid in from_ids:
            edges.append({"from": fid, "to": to_id, "relation": relation})

    l1_nodes: List[Dict[str, Any]] = []

    def _add_l1(
        metric_key: str,
        label: str,
        value: Any,
        value_wan: Optional[float],
        display_value: str,
        depends_on: List[str],
        formula: str,
        degraded_by: Optional[List[str]] = None,
    ) -> None:
        nid = _node_id(pid, "L1", metric_key)
        l1_nodes.append({
            "id": nid,
            "layer": "L1",
            "metric": metric_key,
            "label": label,
            "value": value,
            "value_wan": value_wan,
            "display_value": display_value,
            "depends_on": depends_on,
            "formula": formula,
            "degraded_by": degraded_by or [],
        })
        _add_edges(nid, depends_on, "computes")

    # total_cost
    tc_degraded: List[str] = []
    if not has_cost:
        tc_degraded.append("三项成本投入")
    elif cost_unsplit:
        tc_degraded.append("成本三项拆分")
    elif project_fields.get("labor_cost") is None:
        tc_degraded.append("人工成本")
    _add_l1(
        "total_cost",
        "累计已投入",
        total_cost,
        _to_wan(total_cost),
        _fmt_wan(total_cost, "未报"),
        [_node_id(pid, "L0", "labor_cost"), _node_id(pid, "L0", "subcontract_cost"), _node_id(pid, "L0", "procurement_cost")],
        "直接填报累计总投入（未拆三项）" if cost_unsplit else "人工成本 + 外协/分包成本 + 采购及其他费",
        tc_degraded,
    )

    # year_total_cost / year_received / year_net_cashflow
    y_tc = float(selected_yb["total_cost"] or 0.0) if selected_yb is not None else float(total_cost or 0.0)
    y_rc = float(selected_yb["received_amount"] or 0.0) if selected_yb is not None else float(diagnosis.get("received_amount") or 0.0)
    y_cf = round(y_rc - y_tc, 2)
    yr_prefix = f"{selected_year}年" if selected_year != "all" else "全周期"
    _add_l1(
        "year_total_cost",
        f"{yr_prefix}总投入",
        round(y_tc, 2),
        _to_wan(y_tc),
        _fmt_wan(y_tc, "0 万"),
        [
            _node_id(pid, "L0", "fiscal_year"),
            _node_id(pid, "L0", "labor_cost"),
            _node_id(pid, "L0", "subcontract_cost"),
            _node_id(pid, "L0", "procurement_cost"),
        ],
        f"{yr_prefix}人工 + {yr_prefix}外协 + {yr_prefix}采购及其他",
        ["统计年度"] if (selected_year != "all" and selected_yb is None) else [],
    )
    _add_l1(
        "year_received",
        f"{yr_prefix}回款",
        round(y_rc, 2),
        _to_wan(y_rc),
        _fmt_wan(y_rc, "0 万"),
        [_node_id(pid, "L0", "fiscal_year"), _node_id(pid, "L0", "received_amount")],
        f"{yr_prefix}到账回款汇总",
        ["统计年度"] if (selected_year != "all" and selected_yb is None) else [],
    )
    _add_l1(
        "year_net_cashflow",
        f"{yr_prefix}净现金流",
        y_cf,
        _to_wan(y_cf),
        _fmt_signed_wan(y_cf),
        [_node_id(pid, "L1", "year_received"), _node_id(pid, "L1", "year_total_cost")],
        f"{yr_prefix}回款 − {yr_prefix}总投入",
        [],
    )

    # eac_cost
    eac = diagnosis.get("eac_cost")
    eac_degraded: List[str] = []
    if project_fields.get("etc_cost") is None and pilot_status != "已结项":
        eac_degraded.append("预计还要花(ETC)")
    if "人工成本" in tc_degraded:
        eac_degraded.append("人工成本")
    eac_formula = (
        "已结项直接按累计已投入结算"
        if (pilot_status == "已结项" and project_fields.get("etc_cost") is None)
        else "累计已投入 + 预计还要花(ETC)"
    )
    _add_l1(
        "eac_cost",
        "完工总成本(EAC)",
        eac,
        _to_wan(eac),
        _fmt_wan(eac, "暂缺（缺 ETC）"),
        [_node_id(pid, "L1", "total_cost"), _node_id(pid, "L0", "etc_cost"), _node_id(pid, "L0", "pilot_status")],
        eac_formula,
        eac_degraded,
    )

    # projected_profit
    proj_profit = diagnosis.get("projected_profit")
    pp_degraded = list(eac_degraded)
    if not has_contract:
        pp_degraded.insert(0, "合同金额")
    _add_l1(
        "projected_profit",
        "预计盈亏",
        proj_profit,
        _to_wan(proj_profit),
        _fmt_signed_wan(proj_profit, "暂无法测算"),
        [_node_id(pid, "L0", "contract_amount"), _node_id(pid, "L1", "eac_cost")],
        "合同金额 − 完工总成本(EAC)",
        pp_degraded,
    )

    # projected_margin_pct
    proj_margin = diagnosis.get("projected_margin_pct")
    _add_l1(
        "projected_margin_pct",
        "预计毛利率",
        proj_margin,
        None,
        f"{proj_margin:.1f}%" if proj_margin is not None else "暂无法测算",
        [_node_id(pid, "L1", "projected_profit"), _node_id(pid, "L0", "contract_amount")],
        "(合同金额 − 完工总成本) ÷ 合同金额 × 100%",
        pp_degraded,
    )

    # net_advance
    net_adv = float(diagnosis.get("net_advance") or 0.0)
    _add_l1(
        "net_advance",
        "净垫资",
        net_adv,
        _to_wan(net_adv),
        _fmt_wan(net_adv, "0 万"),
        [_node_id(pid, "L1", "total_cost"), _node_id(pid, "L0", "received_amount")],
        "累计已投入 − 累计已回款",
        [],
    )

    # accepted_uncollected
    acc_uncol = float(diagnosis.get("accepted_uncollected") or 0.0)
    _add_l1(
        "accepted_uncollected",
        "已验收未回款",
        acc_uncol,
        _to_wan(acc_uncol),
        _fmt_wan(acc_uncol, "0 万"),
        [_node_id(pid, "L0", "pilot_status"), _node_id(pid, "L0", "contract_amount"), _node_id(pid, "L0", "received_amount")],
        "已验收未结清 / 已结项项目的 max(0, 合同金额 − 累计已回款)",
        [],
    )

    # overdue_days
    overdue_days = int(diagnosis.get("overdue_days") or 0)
    _add_l1(
        "overdue_days",
        "超期未验收天数",
        overdue_days,
        None,
        f"{overdue_days} 天" if overdue_days > 0 else "未超期",
        [_node_id(pid, "L0", "planned_end_date"), _node_id(pid, "L0", "pilot_status")],
        "核算日期 − 计划完工/验收日（已验收/已结项记 0 天）",
        ["计划完工/验收日"] if not str(project_fields.get("planned_end_date") or "").strip() else [],
    )

    # ---------------- L2 规则与异常层 ----------------
    l2_nodes: List[Dict[str, Any]] = []
    profit_code = str(diagnosis.get("profit_code") or "")
    driver_codes = list(diagnosis.get("driver_codes") or [])
    total_cost_val = float(total_cost or 0.0)
    contract_val = float(contract_amt or 0.0)
    labor_val = float(project_fields.get("labor_cost") or 0.0)
    sub_val = float(project_fields.get("subcontract_cost") or 0.0)
    proc_val = float(project_fields.get("procurement_cost") or 0.0)
    target_val = float(project_fields.get("target_cost") or 0.0) if project_fields.get("target_cost") is not None else None

    def _add_l2(
        rule_code: str,
        label: str,
        severity: str,
        condition: str,
        actual: str,
        threshold: str,
        depends_on: List[str],
    ) -> None:
        nid = _node_id(pid, "L2", rule_code)
        if any(n["id"] == nid for n in l2_nodes):
            return
        l2_nodes.append({
            "id": nid,
            "layer": "L2",
            "rule_code": rule_code,
            "label": label,
            "severity": severity,
            "condition": condition,
            "actual": actual,
            "threshold": threshold,
            "depends_on": depends_on,
        })
        _add_edges(nid, depends_on, "triggers")

    if profit_code == "no_contract_bleed":
        _add_l2(
            "no_contract_bleed",
            "无合同纯失血",
            "danger",
            "合同金额为空/为0 或状态为「无合同先实施」，且累计已投入 > 0",
            f"合同 {_fmt_wan(contract_amt, '未填')}，状态「{pilot_status}」，已投入 {_fmt_wan(total_cost_val)}",
            "合同金额 > 0 且正式签约后投入",
            [_node_id(pid, "L0", "contract_amount"), _node_id(pid, "L0", "pilot_status"), _node_id(pid, "L1", "total_cost")],
        )
    elif profit_code == "black_box":
        _add_l2(
            "black_box",
            "黑盒未报账",
            "missing",
            "人工、外协、采购三项成本全空或合计 ≤ 0",
            f"累计已投入 {_fmt_wan(total_cost, '未报')}",
            "至少填报一项实际投入成本",
            [_node_id(pid, "L0", "labor_cost"), _node_id(pid, "L0", "subcontract_cost"), _node_id(pid, "L0", "procurement_cost"), _node_id(pid, "L1", "total_cost")],
        )
    elif profit_code == "confirmed_loss":
        _add_l2(
            "confirmed_loss",
            "铁定亏损",
            "danger",
            "累计已投入 > 合同金额（亏损优先级高于漏报人工）",
            f"已投入 {_fmt_wan(total_cost_val)} > 合同 {_fmt_wan(contract_val)}",
            f"累计投入 ≤ 合同额 {_fmt_wan(contract_val)}",
            [_node_id(pid, "L1", "total_cost"), _node_id(pid, "L0", "contract_amount")],
        )
    elif profit_code == "projected_loss":
        _add_l2(
            "projected_loss",
            "预计亏损",
            "danger",
            "完工总成本(EAC) > 合同金额",
            f"EAC {_fmt_wan(eac)} > 合同 {_fmt_wan(contract_val)}（预计亏 {_fmt_wan(abs(proj_profit or 0.0))}）",
            f"EAC ≤ 合同额 {_fmt_wan(contract_val)}",
            [_node_id(pid, "L1", "eac_cost"), _node_id(pid, "L0", "contract_amount"), _node_id(pid, "L1", "projected_profit")],
        )
    elif profit_code == "high_risk_loss":
        cmp_cost = eac if eac is not None else total_cost_val
        actual_parts = []
        if proj_margin is not None:
            actual_parts.append(f"预计毛利率 {proj_margin:.1f}%")
        if target_val is not None and target_val > 0:
            actual_parts.append(f"预测/已投成本 {_fmt_wan(cmp_cost)} vs 目标成本 {_fmt_wan(target_val)}")
        else:
            actual_parts.append(f"已投入 {_fmt_wan(total_cost_val)} / 合同 {_fmt_wan(contract_val)}")
        _add_l2(
            "high_risk_loss",
            "薄利/超目标成本高危",
            "danger",
            f"预计毛利率 < {THIN_MARGIN_THRESHOLD_PCT:.0f}% 或 完工成本 > 目标成本（缺 ETC 时已投入 ≥ 合同 80%）",
            "；".join(actual_parts),
            f"毛利率 ≥ {THIN_MARGIN_THRESHOLD_PCT:.0f}% 且 成本 ≤ 目标预算",
            [_node_id(pid, "L1", "projected_margin_pct"), _node_id(pid, "L1", "eac_cost"), _node_id(pid, "L0", "target_cost"), _node_id(pid, "L1", "total_cost")],
        )

    if profit_code == "missing_labor" or "missing_labor" in driver_codes:
        _add_l2(
            "missing_labor",
            "疑似漏报人工",
            "missing",
            "有合同且有其他费用投入，但人工成本未填或为 0（防假盈利）",
            f"人工 {_fmt_wan(project_fields.get('labor_cost'), '未填')}，其他投入 {_fmt_wan(total_cost_val)}",
            "自有人工成本 > 0（或确认无自有人工）",
            [_node_id(pid, "L0", "contract_amount"), _node_id(pid, "L1", "total_cost"), _node_id(pid, "L0", "labor_cost")],
        )

    if diagnosis.get("is_heavy_advance"):
        adv_ratio_pct = round((net_adv / total_cost_val) * 100.0, 1) if total_cost_val > 0 else 0.0
        _add_l2(
            "heavy_advance",
            "严重垫资",
            "warning",
            f"净垫资 > {int(HEAVY_ADVANCE_MIN_YUAN / 10000)} 万 且 净垫资占已投入 > {int(HEAVY_ADVANCE_MIN_RATIO * 100)}%",
            f"净垫资 {_fmt_wan(net_adv)}（占已投入 {adv_ratio_pct:.1f}%）",
            f"净垫资 ≤ {int(HEAVY_ADVANCE_MIN_YUAN / 10000)} 万 或 占比 ≤ {int(HEAVY_ADVANCE_MIN_RATIO * 100)}%",
            [_node_id(pid, "L1", "net_advance"), _node_id(pid, "L1", "total_cost")],
        )

    if "labor_drag" in driver_codes:
        labor_ratio_pct = round((labor_val / total_cost_val) * 100.0, 1) if total_cost_val > 0 else 0.0
        _add_l2(
            "labor_drag",
            "人工拖垮",
            "danger",
            "人工占总投入 > 60%（或占比最高）且已超计划完工日未验收",
            f"人工 {_fmt_wan(labor_val)}（占 {labor_ratio_pct:.0f}%），超期 {overdue_days} 天",
            "人工占比 ≤ 60% 且按期验收",
            [_node_id(pid, "L0", "labor_cost"), _node_id(pid, "L1", "total_cost"), _node_id(pid, "L1", "overdue_days")],
        )

    if "subcontract_high" in driver_codes:
        sub_pct = round((sub_val / contract_val) * 100.0, 1) if contract_val > 0 else 0.0
        _add_l2(
            "subcontract_high",
            "外协超支",
            "danger",
            "外协/分包为最大成本项且毛利偏低/亏损（或占合同 ≥ 40%）",
            f"外协 {_fmt_wan(sub_val)}（占合同 {sub_pct:.0f}%）",
            "外协占合同 < 40% 且不拉低毛利",
            [_node_id(pid, "L0", "subcontract_cost"), _node_id(pid, "L0", "contract_amount"), _node_id(pid, "L1", "projected_margin_pct")],
        )

    if "procurement_high" in driver_codes:
        proc_pct = round((proc_val / contract_val) * 100.0, 1) if contract_val > 0 else 0.0
        _add_l2(
            "procurement_high",
            "采购超支",
            "warning",
            "采购及其他为最大成本项且毛利偏低/亏损（或占合同 ≥ 45%）",
            f"采购 {_fmt_wan(proc_val)}（占合同 {proc_pct:.0f}%）",
            "采购占合同 < 45% 且不拉低毛利",
            [_node_id(pid, "L0", "procurement_cost"), _node_id(pid, "L0", "contract_amount"), _node_id(pid, "L1", "projected_margin_pct")],
        )

    if "overdue_unaccepted" in driver_codes:
        _add_l2(
            "overdue_unaccepted",
            "超期未验收",
            "warning",
            "当前日期超过计划完工/验收日且状态未进入已验收/已结项",
            f"已超期 {overdue_days} 天（计划 {project_fields.get('planned_end_date') or '未填'}）",
            "超期天数 = 0",
            [_node_id(pid, "L1", "overdue_days"), _node_id(pid, "L0", "planned_end_date"), _node_id(pid, "L0", "pilot_status")],
        )

    # ---------------- L3 经营结论层 ----------------
    l2_ids = [n["id"] for n in l2_nodes]
    profit_deps = [n["id"] for n in l2_nodes if n["rule_code"] in (profit_code, "missing_labor")] or [_node_id(pid, "L1", "projected_profit")]
    bleed_deps = [n["id"] for n in l2_nodes if n["rule_code"] in driver_codes] or [_node_id(pid, "L1", "total_cost")]
    l3_nodes: List[Dict[str, Any]] = [
        {
            "id": _node_id(pid, "L3", "profit_conclusion"),
            "layer": "L3",
            "conclusion_key": "profit_conclusion",
            "label": "盈亏结论",
            "value": diagnosis.get("profit_label") or "",
            "level": diagnosis.get("profit_level") or "ok",
            "depends_on": profit_deps,
        },
        {
            "id": _node_id(pid, "L3", "bleed_conclusion"),
            "layer": "L3",
            "conclusion_key": "bleed_conclusion",
            "label": "出血点定位",
            "value": diagnosis.get("where_lost_label") or "",
            "level": diagnosis.get("profit_level") or "ok",
            "depends_on": bleed_deps,
        },
        {
            "id": _node_id(pid, "L3", "action_conclusion"),
            "layer": "L3",
            "conclusion_key": "action_conclusion",
            "label": "建议管理动作",
            "value": diagnosis.get("management_action") or "",
            "level": diagnosis.get("profit_level") or "ok",
            "depends_on": [_node_id(pid, "L3", "profit_conclusion"), _node_id(pid, "L3", "bleed_conclusion")],
        },
    ]
    for n in l3_nodes:
        _add_edges(n["id"], n["depends_on"], "concludes")

    # ---------------- 紧凑 3 步证据链（前端直接渲染） ----------------
    key_l0_keys = ("contract_amount", "target_cost", "labor_cost", "subcontract_cost", "procurement_cost", "received_amount", "etc_cost", "pilot_status")
    step1_items = [
        {
            "label": l0_by_field[k]["label"],
            "value": l0_by_field[k]["display_value"],
            "status": l0_by_field[k]["status"],
        }
        for k in key_l0_keys
    ]
    key_l1_metrics = ("total_cost", "eac_cost", "projected_profit", "projected_margin_pct", "net_advance", "accepted_uncollected")
    l1_by_metric = {n["metric"]: n for n in l1_nodes}
    step2_items = [
        {
            "label": l1_by_metric[m]["label"],
            "value": l1_by_metric[m]["display_value"],
            "formula": l1_by_metric[m]["formula"],
            "degraded_by": l1_by_metric[m]["degraded_by"],
        }
        for m in key_l1_metrics
    ]
    step3_items = [
        {
            "label": r["label"],
            "severity": r["severity"],
            "actual": r["actual"],
            "threshold": r["threshold"],
        }
        for r in l2_nodes
    ] or [
        {
            "label": "未触发异常规则",
            "severity": "ok",
            "actual": diagnosis.get("profit_label") or "结构正常",
            "threshold": "成本与回款结构在正常区间",
        }
    ]

    evidence_chain = [
        {
            "step": 1,
            "layer": "L0",
            "title": "L0 原始字段与来源",
            "summary": f"来源：{src['filename']}" + (f"（核算日 {src['data_as_of']}）" if src["data_as_of"] else ""),
            "items": step1_items,
        },
        {
            "step": 2,
            "layer": "L1",
            "title": "L1 计算公式与断点",
            "summary": f"共 {len(missing_breakpoints)} 处数据断点" if missing_breakpoints else "关键字段齐全，公式未降级",
            "items": step2_items,
        },
        {
            "step": 3,
            "layer": "L2",
            "title": "L2 命中规则与结论",
            "summary": diagnosis.get("profit_label") or "",
            "items": step3_items,
        },
    ]

    return {
        "project_id": pid,
        "project_code": str(project_fields.get("project_code") or diagnosis.get("project_code") or ""),
        "project_name": str(project_fields.get("name") or diagnosis.get("name") or ""),
        "customer_name": str(project_fields.get("customer_name") or diagnosis.get("customer_name") or ""),
        "owner": str(project_fields.get("owner") or diagnosis.get("owner") or ""),
        "selected_year": selected_year,
        "source_meta": src,
        "nodes": {
            "L0": l0_nodes,
            "L1": l1_nodes,
            "L2": l2_nodes,
            "L3": l3_nodes,
        },
        "edges": edges,
        "missing_breakpoints": missing_breakpoints,
        "evidence_chain": evidence_chain,
        "l2_rule_codes": [n["rule_code"] for n in l2_nodes],
        "l2_count": len(l2_ids),
    }


# ---------------------------------------------------------------------------
# 接口 2：向上溯源（部门级指标 / 单项目指标与异常）
# ---------------------------------------------------------------------------
def _item_contribution_for_target(target: str, item: Dict[str, Any]) -> Tuple[float, str]:
    """返回单个项目对某部门级指标的贡献额（元或百分比权重）及补充口径文案。"""
    if target == "total_contract":
        val = float(item.get("contract_amount") or 0.0)
        return val, f"状态：{item.get('pilot_status') or '执行中'}"
    if target == "total_cost":
        val = float(item.get("total_cost") or 0.0)
        return val, f"人工 {_fmt_wan(item.get('labor_cost'), '未填')} / 外协 {_fmt_wan(item.get('subcontract_cost'), '未填')}"
    if target == "total_received":
        val = float(item.get("received_amount") or 0.0)
        return val, f"合同 {_fmt_wan(item.get('contract_amount'), '无')}"
    if target == "total_net_advance":
        val = float(item.get("net_advance") or 0.0)
        return val, f"投入 {_fmt_wan(item.get('total_cost'), '0')} − 回款 {_fmt_wan(item.get('received_amount'), '0')}"
    if target == "accepted_uncollected":
        val = float(item.get("accepted_uncollected") or 0.0)
        return val, f"状态：{item.get('pilot_status')}（合同 {_fmt_wan(item.get('contract_amount'), '0')} − 回款 {_fmt_wan(item.get('received_amount'), '0')}）"
    if target == "overall_margin_pct":
        pp = item.get("projected_profit")
        if pp is None:
            return 0.0, "未纳入毛利率测算（缺 ETC 或无合同）"
        mp = item.get("projected_margin_pct")
        return float(pp), f"单项目毛利率 {mp:.1f}%" if mp is not None else "可预测"
    if target == "risk_exposure":
        exp = float(item.get("risk_exposure") or 0.0)
        return exp, str(item.get("profit_label") or "")
    if target == "year_total_cost":
        val = float(item.get("year_total_cost") if item.get("year_total_cost") is not None else (item.get("total_cost") or 0.0))
        return val, f"本年人工 {_fmt_wan(item.get('year_labor'), '—')} / 外协 {_fmt_wan(item.get('year_subcontract'), '—')}"
    if target == "year_received":
        val = float(item.get("year_received") if item.get("year_received") is not None else (item.get("received_amount") or 0.0))
        return val, f"全周期累计回款 {_fmt_wan(item.get('received_amount'), '0')}"
    if target == "year_net_cashflow":
        val = float(item.get("year_net_cashflow") if item.get("year_net_cashflow") is not None else -float(item.get("net_advance") or 0.0))
        return val, f"本年回款 {_fmt_wan(item.get('year_received'), '0')} − 本年投入 {_fmt_wan(item.get('year_total_cost'), '0')}"
    return 0.0, ""


def trace_upstream(
    target: str,
    overview_data: Dict[str, Any],
    project_lineages: Dict[int, Dict[str, Any]],
    project_id: Optional[int] = None,
) -> Dict[str, Any]:
    """向上溯源：project_id 为空时溯源部门级指标；指定 project_id 时溯源单项目 L0→L1→L2→L3 链路。"""
    raw_target = (target or "").strip()
    if project_id is not None:
        lineage = project_lineages.get(int(project_id))
        if not lineage:
            raise KeyError(f"未找到项目 ID {project_id} 的血缘记录")

        # 构建节点索引并沿 depends_on 递归收集上游节点
        all_nodes: Dict[str, Dict[str, Any]] = {}
        for layer_key in ("L0", "L1", "L2", "L3"):
            for node in lineage["nodes"][layer_key]:
                all_nodes[node["id"]] = node

        target_ids: List[str] = []
        if not raw_target or raw_target in ("all", "diagnosis", "profit", "profit_conclusion"):
            target_ids = [n["id"] for n in lineage["nodes"]["L3"]]
        else:
            for layer_key, field_attr in (("L3", "conclusion_key"), ("L2", "rule_code"), ("L1", "metric"), ("L0", "field")):
                for node in lineage["nodes"][layer_key]:
                    if node.get(field_attr) == raw_target or node.get("id") == raw_target:
                        target_ids.append(node["id"])
            if not target_ids:
                raise ValueError(f"项目血缘中未找到目标指标或规则：「{raw_target}」")

        visited: set[str] = set()
        stack = list(target_ids)
        while stack:
            cur = stack.pop()
            if cur in visited or cur not in all_nodes:
                continue
            visited.add(cur)
            for dep in all_nodes[cur].get("depends_on") or []:
                if dep not in visited:
                    stack.append(dep)

        # 若仅定位 L1/L0，也返回对应的上游集合；同时保留完整 3 步证据链
        sub_layers = {
            layer_key: [n for n in lineage["nodes"][layer_key] if n["id"] in visited]
            for layer_key in ("L0", "L1", "L2", "L3")
        }
        sub_edges = [e for e in lineage["edges"] if e["from"] in visited and e["to"] in visited]

        return {
            "scope": "project",
            "target": raw_target or "diagnosis",
            "project_id": lineage["project_id"],
            "project_code": lineage["project_code"],
            "project_name": lineage["project_name"],
            "customer_name": lineage["customer_name"],
            "owner": lineage["owner"],
            "selected_year": lineage["selected_year"],
            "as_of": overview_data.get("as_of") or "",
            "source_meta": lineage["source_meta"],
            "layers": sub_layers,
            "edges": sub_edges,
            "missing_breakpoints": lineage["missing_breakpoints"],
            "evidence_chain": lineage["evidence_chain"],
        }

    # ---------------- 部门级指标向上溯源 ----------------
    canonical = PORTFOLIO_TARGET_ALIASES.get(raw_target, raw_target)
    spec = PORTFOLIO_METRIC_SPECS.get(canonical)
    if not spec:
        valid = ", ".join(sorted(PORTFOLIO_METRIC_SPECS.keys()))
        raise ValueError(f"不支持的部门级血缘指标：「{raw_target}」（可选：{valid}）")

    summary = overview_data.get("summary") or {}
    items = overview_data.get("items") or []
    val = summary.get(spec["summary_key"])
    val_wan = summary.get(spec["summary_wan_key"]) if spec["summary_wan_key"] else None

    if spec["is_money"]:
        display_val = _fmt_signed_wan(val) if canonical == "year_net_cashflow" else _fmt_wan(val, "0 万")
    else:
        display_val = f"{val:.1f}%" if val is not None else "暂无法测算"

    # 收集来源批次去重清单
    source_batches_map: Dict[Tuple[Any, str, str], Dict[str, Any]] = {}
    for it in items:
        lin = project_lineages.get(int(it["project_id"]))
        if lin:
            sm = lin["source_meta"]
            key = (sm.get("import_batch_id"), sm.get("filename") or "", sm.get("data_as_of") or "")
            source_batches_map[key] = sm
    source_batches = list(source_batches_map.values())

    # 逐项目构成明细（按贡献额降序排列）
    denom_val = float(val) if (spec["is_money"] and val is not None and abs(float(val)) > 1e-6) else 0.0
    contributions: List[Dict[str, Any]] = []
    for it in items:
        c_yuan, detail = _item_contribution_for_target(canonical, it)
        share_pct = round((c_yuan / denom_val) * 100.0, 1) if denom_val != 0.0 else None
        contributions.append({
            "project_id": it["project_id"],
            "project_code": it.get("project_code") or "",
            "project_name": it["name"],
            "customer_name": it.get("customer_name") or "",
            "owner": it.get("owner") or "",
            "pilot_status": it.get("pilot_status") or "",
            "contribution_yuan": round(c_yuan, 2),
            "contribution_wan": _to_wan(c_yuan),
            "share_pct": share_pct,
            "profit_level": it.get("profit_level") or "ok",
            "profit_label": it.get("profit_label") or "",
            "note_detail": detail,
        })

    # 按贡献额降序排列（净现金流按净垫资/绝对影响度优先展示负流最大的或按数值降序？统一按贡献额降序，同时风险敞口/已验收未回款自然把大额项排最前）
    if canonical == "year_net_cashflow":
        contributions.sort(key=lambda r: (r["contribution_yuan"], r["project_name"]))
    else:
        contributions.sort(key=lambda r: (-r["contribution_yuan"], r["project_name"]))

    # 全盘缺失断点汇总（优先列出影响本指标依赖字段的断点）
    dep_fields = set(spec["depends_on_fields"])
    portfolio_breakpoints: List[Dict[str, Any]] = []
    for it in items:
        lin = project_lineages.get(int(it["project_id"]))
        if not lin:
            continue
        for bp in lin.get("missing_breakpoints") or []:
            if bp["field"] in dep_fields or bp["field"] in ("total_cost", "labor_cost", "etc_cost", "contract_amount"):
                portfolio_breakpoints.append({
                    "project_id": it["project_id"],
                    "project_name": it["name"],
                    "customer_name": it.get("customer_name") or "",
                    "owner": it.get("owner") or "",
                    "field": bp["field"],
                    "label": bp["label"],
                    "status": bp["status"],
                    "impact": bp["impact"],
                    "severity": bp["severity"],
                })

    selected_year = str(overview_data.get("selected_year") or "all")
    scope_txt = f"{selected_year} 年度视角" if selected_year != "all" else "全周期视角"
    batch_txt = "、".join(b["filename"] for b in source_batches[:2]) if source_batches else "在线盘账台账"

    evidence_chain = [
        {
            "step": 1,
            "layer": "L0",
            "title": "L0 数据来源与覆盖范围",
            "summary": f"{scope_txt} · 共 {len(items)} 个项目 · 来源：{batch_txt}",
        },
        {
            "step": 2,
            "layer": "L1",
            "title": "L1 指标公式与口径",
            "summary": spec["formula"],
        },
        {
            "step": 3,
            "layer": "L3",
            "title": "L3 部门指标结果与断点",
            "summary": f"{spec['label']} = {display_val}" + (f"（含 {len(portfolio_breakpoints)} 处数据断点提醒）" if portfolio_breakpoints else "（核心字段完整）"),
        },
    ]

    return {
        "scope": "portfolio",
        "target": canonical,
        "label": spec["label"],
        "selected_year": selected_year,
        "as_of": overview_data.get("as_of") or "",
        "value": val,
        "value_wan": val_wan,
        "display_value": display_val,
        "formula": spec["formula"],
        "definition": spec["definition"],
        "source_batches": source_batches,
        "contributions": contributions,
        "missing_breakpoints": portfolio_breakpoints,
        "evidence_chain": evidence_chain,
    }


# ---------------------------------------------------------------------------
# 接口 3：纯内存向下影响推演（What-If 假设试算，绝不写库）
# ---------------------------------------------------------------------------
_WAN_OVERRIDE_MAP: Dict[str, str] = {
    "labor_wan": "labor_cost",
    "subcontract_wan": "subcontract_cost",
    "procurement_wan": "procurement_cost",
    "etc_wan": "etc_cost",
    "received_wan": "received_amount",
    "contract_wan": "contract_amount",
    "target_cost_wan": "target_cost",
}

_ALLOWED_OVERRIDE_FIELDS: set[str] = {
    "labor_cost",
    "subcontract_cost",
    "procurement_cost",
    "etc_cost",
    "received_amount",
    "contract_amount",
    "target_cost",
    "pilot_status",
    "planned_end_date",
}

_FLOW_FIELDS: set[str] = {"labor_cost", "subcontract_cost", "procurement_cost", "received_amount"}


def _normalize_overrides(overrides: Dict[str, Any]) -> Dict[str, Any]:
    """统一将 *_wan（万元）与元口径覆盖字段规范化为内部元口径。"""
    normalized: Dict[str, Any] = {}
    for raw_k, raw_v in (overrides or {}).items():
        if raw_k in _WAN_OVERRIDE_MAP:
            target_k = _WAN_OVERRIDE_MAP[raw_k]
            if raw_v is None or (isinstance(raw_v, str) and not raw_v.strip()):
                normalized[target_k] = None
            else:
                normalized[target_k] = round(float(raw_v) * 10000.0, 2)
        elif raw_k in _ALLOWED_OVERRIDE_FIELDS:
            if raw_k in ("pilot_status", "planned_end_date"):
                normalized[raw_k] = str(raw_v or "").strip()
            elif raw_v is None or (isinstance(raw_v, str) and not raw_v.strip()):
                normalized[raw_k] = None
            else:
                normalized[raw_k] = round(float(raw_v), 2)
    return normalized


def _evaluate_portfolio_snapshot(
    project_inputs: List[Dict[str, Any]],
    *,
    ref_date: date,
    selected_year: str,
) -> Tuple[Dict[int, Dict[str, Any]], Dict[str, Any]]:
    """纯内存重算所有项目诊断与部门汇总（与 pilot_service.get_overview 口径 100% 一致）。"""
    prev_year_str = str(int(selected_year) - 1) if selected_year != "all" else ""
    prev_year_total_cost = 0.0
    has_prev_year_data = False

    items: List[Dict[str, Any]] = []
    diag_by_pid: Dict[int, Dict[str, Any]] = {}

    for pin in project_inputs:
        f = pin["fields"]
        breakdown = pin["yearly_breakdown"]
        by_fy = {b["fiscal_year"]: b for b in breakdown}

        if prev_year_str and prev_year_str in by_fy:
            pb = by_fy[prev_year_str]
            ptc = float(pb["total_cost"] or 0.0)
            if ptc > 0 or float(pb["received_amount"] or 0.0) > 0:
                prev_year_total_cost += ptc
                has_prev_year_data = True

        diag = diagnose_pilot_project(**f, as_of=ref_date)
        diag["yearly_breakdown"] = breakdown
        diag_by_pid[int(f["project_id"])] = diag

        if selected_year != "all":
            yb = by_fy.get(selected_year)
            if not yb:
                continue
            y_tc = float(yb["total_cost"] or 0.0)
            y_rc = float(yb["received_amount"] or 0.0)
            y_cf = round(y_rc - y_tc, 2)
            diag.update({
                "year_labor": yb["labor_cost"],
                "year_subcontract": yb["subcontract_cost"],
                "year_procurement": yb["procurement_cost"],
                "year_total_cost": round(y_tc, 2),
                "year_received": round(y_rc, 2),
                "year_net_cashflow": y_cf,
                "year_labor_wan": yb["labor_wan"],
                "year_subcontract_wan": yb["subcontract_wan"],
                "year_procurement_wan": yb["procurement_wan"],
                "year_total_cost_wan": round(y_tc / 10000.0, 2),
                "year_received_wan": round(y_rc / 10000.0, 2),
                "year_net_cashflow_wan": round(y_cf / 10000.0, 2),
            })

        items.append(diag)

    summary = summarize_pilot_portfolio(
        items,
        selected_year=selected_year,
        prev_year_total_cost=round(prev_year_total_cost, 2) if has_prev_year_data else None,
    )
    return diag_by_pid, summary


def _diff_opt(after_v: Optional[float], before_v: Optional[float]) -> Optional[float]:
    if after_v is None or before_v is None:
        return None
    return round(float(after_v) - float(before_v), 2)


def simulate_field_impact(
    target_project_id: int,
    overrides: Dict[str, Any],
    all_project_inputs: List[Dict[str, Any]],
    as_of: Optional[date] = None,
    year: str = "all",
    fiscal_year: Optional[str] = None,
) -> Dict[str, Any]:
    """纯内存向下影响推演（绝不写库）：修改目标项目 L0 字段并重算单项目与部门级联影响。"""
    ref_date = as_of or date.today()
    selected_year = (year or "all").strip() or "all"
    norm_overrides = _normalize_overrides(overrides)
    if not norm_overrides:
        raise ValueError("请至少提供一个可试算的假设字段（如 labor_wan / etc_wan / received_wan / contract_wan 等）。")

    before_inputs = copy.deepcopy(all_project_inputs)
    after_inputs = copy.deepcopy(all_project_inputs)

    target_entry = next((p for p in after_inputs if int(p["fields"]["project_id"]) == int(target_project_id)), None)
    if target_entry is None:
        raise KeyError(f"项目 ID {target_project_id} 不存在，无法执行假设试算")

    # 1) 计算修改前基准
    before_diags, before_summary = _evaluate_portfolio_snapshot(
        before_inputs, ref_date=ref_date, selected_year=selected_year
    )
    p_before = before_diags[int(target_project_id)]

    # 2) 纯内存应用覆盖值
    fields = target_entry["fields"]
    breakdown = target_entry["yearly_breakdown"]
    target_fy = (fiscal_year or "").strip() or (selected_year if selected_year != "all" else "")

    for k, v in norm_overrides.items():
        if k in _FLOW_FIELDS and target_fy:
            matched_yb = next((b for b in breakdown if b["fiscal_year"] == target_fy), None)
            if matched_yb is None:
                matched_yb = {
                    "fiscal_year": target_fy,
                    "label": "未分年累计" if target_fy == FISCAL_YEAR_ALL else f"{target_fy} 年",
                    "labor_cost": None,
                    "subcontract_cost": None,
                    "procurement_cost": None,
                    "total_cost": None,
                    "received_amount": 0.0,
                    "net_cashflow": 0.0,
                    "labor_wan": None,
                    "subcontract_wan": None,
                    "procurement_wan": None,
                    "total_cost_wan": None,
                    "received_wan": 0.0,
                    "net_cashflow_wan": 0.0,
                    "cost_unsplit": False,
                }
                breakdown.append(matched_yb)
            matched_yb[k] = v
            if k != "received_amount":
                matched_yb["cost_unsplit"] = False
            parts = [matched_yb.get("labor_cost"), matched_yb.get("subcontract_cost"), matched_yb.get("procurement_cost")]
            non_null = [float(x) for x in parts if x is not None]
            matched_yb["total_cost"] = round(sum(non_null), 2) if non_null else None
            rc_val = float(matched_yb.get("received_amount") or 0.0)
            tc_val = float(matched_yb.get("total_cost") or 0.0)
            matched_yb["net_cashflow"] = round(rc_val - tc_val, 2)
            matched_yb["labor_wan"] = _to_wan(matched_yb.get("labor_cost"))
            matched_yb["subcontract_wan"] = _to_wan(matched_yb.get("subcontract_cost"))
            matched_yb["procurement_wan"] = _to_wan(matched_yb.get("procurement_cost"))
            matched_yb["total_cost_wan"] = _to_wan(matched_yb.get("total_cost"))
            matched_yb["received_wan"] = _to_wan(matched_yb.get("received_amount"))
            matched_yb["net_cashflow_wan"] = _to_wan(matched_yb["net_cashflow"])

            # 重新汇总全周期 flow 字段
            for fk in _FLOW_FIELDS:
                vals = [b.get(fk) for b in breakdown if b.get(fk) is not None]
                fields[fk] = round(sum(float(x) for x in vals), 2) if vals else None
            if k != "received_amount":
                fields["cost_unsplit"] = False
                fields["unsplit_total_cost"] = None
        else:
            fields[k] = v
            if k in ("labor_cost", "subcontract_cost", "procurement_cost"):
                fields["cost_unsplit"] = False
                fields["unsplit_total_cost"] = None

    # 3) 计算修改后快照
    after_diags, after_summary = _evaluate_portfolio_snapshot(
        after_inputs, ref_date=ref_date, selected_year=selected_year
    )
    p_after = after_diags[int(target_project_id)]

    def _pack_project(d: Dict[str, Any]) -> Dict[str, Any]:
        return {
            "total_cost_wan": d.get("total_cost_wan"),
            "eac_cost_wan": _to_wan(d.get("eac_cost")),
            "projected_profit_wan": d.get("projected_profit_wan"),
            "projected_margin_pct": d.get("projected_margin_pct"),
            "net_advance_wan": d.get("net_advance_wan"),
            "accepted_uncollected_wan": d.get("accepted_uncollected_wan"),
            "risk_exposure_wan": d.get("risk_exposure_wan"),
            "profit_code": d.get("profit_code"),
            "profit_label": d.get("profit_label"),
            "profit_level": d.get("profit_level"),
            "where_lost_label": d.get("where_lost_label"),
            "management_action": d.get("management_action"),
        }

    def _pack_portfolio(s: Dict[str, Any]) -> Dict[str, Any]:
        return {
            "total_net_advance_wan": s.get("total_net_advance_wan"),
            "accepted_uncollected_wan": s.get("accepted_uncollected_wan"),
            "loss_or_risk_count": s.get("loss_or_risk_count"),
            "missing_or_fake_count": s.get("missing_or_fake_count"),
            "overall_margin_pct": s.get("overall_margin_pct"),
            "risk_exposure_wan": s.get("risk_exposure_wan"),
            "year_total_cost_wan": s.get("year_total_cost_wan"),
            "year_received_wan": s.get("year_received_wan"),
            "year_net_cashflow_wan": s.get("year_net_cashflow_wan"),
        }

    pb_pack = _pack_project(p_before)
    pa_pack = _pack_project(p_after)
    port_b = _pack_portfolio(before_summary)
    port_a = _pack_portfolio(after_summary)

    rating_flipped = pb_pack["profit_code"] != pa_pack["profit_code"]

    project_delta = {
        "total_cost_wan": _diff_opt(pa_pack["total_cost_wan"], pb_pack["total_cost_wan"]),
        "eac_cost_wan": _diff_opt(pa_pack["eac_cost_wan"], pb_pack["eac_cost_wan"]),
        "projected_profit_wan": _diff_opt(pa_pack["projected_profit_wan"], pb_pack["projected_profit_wan"]),
        "projected_margin_pct": _diff_opt(pa_pack["projected_margin_pct"], pb_pack["projected_margin_pct"]),
        "net_advance_wan": _diff_opt(pa_pack["net_advance_wan"], pb_pack["net_advance_wan"]),
        "accepted_uncollected_wan": _diff_opt(pa_pack["accepted_uncollected_wan"], pb_pack["accepted_uncollected_wan"]),
        "risk_exposure_wan": _diff_opt(pa_pack["risk_exposure_wan"], pb_pack["risk_exposure_wan"]),
        "rating_flipped": rating_flipped,
    }

    portfolio_delta = {
        "total_net_advance_wan": _diff_opt(port_a["total_net_advance_wan"], port_b["total_net_advance_wan"]),
        "accepted_uncollected_wan": _diff_opt(port_a["accepted_uncollected_wan"], port_b["accepted_uncollected_wan"]),
        "loss_or_risk_count": int(port_a["loss_or_risk_count"] or 0) - int(port_b["loss_or_risk_count"] or 0),
        "missing_or_fake_count": int(port_a["missing_or_fake_count"] or 0) - int(port_b["missing_or_fake_count"] or 0),
        "overall_margin_pct": _diff_opt(port_a["overall_margin_pct"], port_b["overall_margin_pct"]),
        "risk_exposure_wan": _diff_opt(port_a["risk_exposure_wan"], port_b["risk_exposure_wan"]),
        "year_total_cost_wan": _diff_opt(port_a["year_total_cost_wan"], port_b["year_total_cost_wan"]),
        "year_received_wan": _diff_opt(port_a["year_received_wan"], port_b["year_received_wan"]),
        "year_net_cashflow_wan": _diff_opt(port_a["year_net_cashflow_wan"], port_b["year_net_cashflow_wan"]),
    }

    # 生成 1 句可读的推演影响结论
    summary_bits: List[str] = []
    if rating_flipped:
        summary_bits.append(f"项目评级由「{pb_pack['profit_label']}」翻转为「{pa_pack['profit_label']}」")
    else:
        summary_bits.append(f"项目评级保持「{pa_pack['profit_label']}」")
    if portfolio_delta["total_net_advance_wan"]:
        sign = "+" if portfolio_delta["total_net_advance_wan"] > 0 else ""
        summary_bits.append(f"部门净垫资 {sign}{portfolio_delta['total_net_advance_wan']} 万")
    if portfolio_delta["accepted_uncollected_wan"]:
        sign = "+" if portfolio_delta["accepted_uncollected_wan"] > 0 else ""
        summary_bits.append(f"已验收未回款 {sign}{portfolio_delta['accepted_uncollected_wan']} 万")
    if portfolio_delta["loss_or_risk_count"]:
        sign = "+" if portfolio_delta["loss_or_risk_count"] > 0 else ""
        summary_bits.append(f"高危项数 {sign}{portfolio_delta['loss_or_risk_count']} 项")

    return {
        "project_id": int(target_project_id),
        "project_name": p_before["name"],
        "customer_name": p_before.get("customer_name") or "",
        "selected_year": selected_year,
        "fiscal_year": target_fy or None,
        "as_of": ref_date.isoformat(),
        "applied_overrides": {
            k: (_to_wan(v) if (k not in ("pilot_status", "planned_end_date") and v is not None) else v)
            for k, v in norm_overrides.items()
        },
        "before": {"project": pb_pack, "portfolio": port_b},
        "after": {"project": pa_pack, "portfolio": port_a},
        "delta": {"project": project_delta, "portfolio": portfolio_delta},
        "impact_summary": "；".join(summary_bits) + "。",
    }


# ---------------------------------------------------------------------------
# 接口 4：为阶段 B AI 经营分析师预留的标准只读血缘数据包 (LineageFactPacket)
# ---------------------------------------------------------------------------
def build_lineage_fact_packet(
    overview_data: Dict[str, Any],
    project_lineages: Dict[int, Dict[str, Any]],
) -> Dict[str, Any]:
    """构建紧凑、标准化的只读血缘事实包，供阶段 B AI 经营分析师消费（零冗余）。"""
    summary = overview_data.get("summary") or {}
    items = overview_data.get("items") or []

    portfolio_metrics = {
        "project_count": summary.get("project_count", 0),
        "total_contract_wan": summary.get("total_contract_wan"),
        "total_cost_wan": summary.get("total_cost_wan"),
        "total_received_wan": summary.get("total_received_wan"),
        "total_net_advance_wan": summary.get("total_net_advance_wan"),
        "accepted_uncollected_wan": summary.get("accepted_uncollected_wan"),
        "overall_margin_pct": summary.get("overall_margin_pct"),
        "risk_exposure_wan": summary.get("risk_exposure_wan"),
        "loss_or_risk_count": summary.get("loss_or_risk_count", 0),
        "heavy_advance_count": summary.get("heavy_advance_count", 0),
        "missing_or_fake_count": summary.get("missing_or_fake_count", 0),
        "overdue_count": summary.get("overdue_count", 0),
        "year_total_cost_wan": summary.get("year_total_cost_wan"),
        "year_received_wan": summary.get("year_received_wan"),
        "year_net_cashflow_wan": summary.get("year_net_cashflow_wan"),
        "cost_structure": summary.get("cost_structure"),
        "headline": (overview_data.get("executive_diagnosis") or {}).get("headline") or "",
    }

    project_packets: List[Dict[str, Any]] = []
    bp_by_field: Dict[str, Dict[str, Any]] = {}
    total_bp_count = 0

    for it in items:
        pid = int(it["project_id"])
        lin = project_lineages.get(pid) or {}
        l0_nodes = (lin.get("nodes") or {}).get("L0") or []
        l1_nodes = (lin.get("nodes") or {}).get("L1") or []
        l2_nodes = (lin.get("nodes") or {}).get("L2") or []
        bps = lin.get("missing_breakpoints") or []

        for bp in bps:
            total_bp_count += 1
            slot = bp_by_field.setdefault(
                bp["field"],
                {"field": bp["field"], "label": bp["label"], "count": 0, "projects": []},
            )
            slot["count"] += 1
            slot["projects"].append(it["name"])

        project_packets.append({
            "project_id": pid,
            "project_code": it.get("project_code") or "",
            "name": it["name"],
            "customer_name": it.get("customer_name") or "",
            "owner": it.get("owner") or "",
            "pilot_status": it.get("pilot_status") or "",
            "l0_fields": {
                n["field"]: {"value": n["display_value"], "status": n["status"]}
                for n in l0_nodes
            },
            "l1_metrics": {
                n["metric"]: {
                    "value": n["display_value"],
                    "degraded_by": n["degraded_by"],
                }
                for n in l1_nodes
            },
            "l2_rules": [
                {"rule_code": r["rule_code"], "label": r["label"], "severity": r["severity"], "actual": r["actual"]}
                for r in l2_nodes
            ],
            "l3_conclusion": {
                "profit_code": it.get("profit_code"),
                "profit_label": it.get("profit_label"),
                "where_lost_label": it.get("where_lost_label"),
                "management_action": it.get("management_action"),
            },
            "missing_breakpoints": [
                {"field": bp["field"], "label": bp["label"], "severity": bp["severity"], "impact": bp["impact"]}
                for bp in bps
            ],
            "source_meta": lin.get("source_meta") or {},
        })

    return {
        "schema_version": "1.0",
        "as_of": overview_data.get("as_of") or "",
        "selected_year": overview_data.get("selected_year") or "all",
        "available_years": overview_data.get("available_years") or [],
        "unassigned_year_count": overview_data.get("unassigned_year_count", 0),
        "portfolio_metrics": portfolio_metrics,
        "projects": project_packets,
        "missing_breakpoints_summary": {
            "total_count": total_bp_count,
            "by_field": sorted(bp_by_field.values(), key=lambda x: (-x["count"], x["field"])),
        },
    }
