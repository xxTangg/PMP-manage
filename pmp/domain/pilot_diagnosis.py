"""极简盘账 3 层自动诊断引擎与部门级经营汇总（纯确定性规则，严格区分真实 0 与未填 None）。

针对云安全等业务部门数据粗略、不全（甚至存在无合同、漏报人工、缺 ETC、严重垫资等“烂账”）场景，
为每个项目自动输出 3 层大白话经营结论：
  - 第 1 层：算清【赚了还是亏了】（按数据完整度自动降级，修复薄利高危、亏损优先于漏报人工、已结项结算口径）
  - 第 2 层：算清【亏在哪】（自动抓最大出血点与风险标签）
  - 第 3 层：给出【经营管理动作】（可直接用于开会拍板的执行建议）
并支持全周期 / 具体年度双视角下的 5 类核心经营指标与确定性经营总诊断（executive_diagnosis）。
"""

from __future__ import annotations

from datetime import date
from typing import Any, Dict, List, Optional

from pmp.domain.rules import _parse_date

PILOT_STATUSES: tuple[str, ...] = (
    "执行中",
    "待验收",
    "已验收未结清",
    "已结项",
    "无合同先实施",
)

# 净垫资严重门槛：净垫资 > 30 万元 且 占已投入 > 40%
HEAVY_ADVANCE_MIN_YUAN = 300_000.0
HEAVY_ADVANCE_MIN_RATIO = 0.40
# 薄利高危毛利率门槛（%）
THIN_MARGIN_THRESHOLD_PCT = 5.0


def _to_wan(yuan: Optional[float]) -> Optional[float]:
    if yuan is None:
        return None
    return round(float(yuan) / 10000.0, 2)


def _fmt_wan(yuan: float) -> str:
    val = round(float(yuan) / 10000.0, 2)
    if abs(val - round(val)) < 1e-6:
        return f"{int(round(val))}"
    return f"{val:.2f}".rstrip("0").rstrip(".")


def _calc_overdue_days(planned_end_date: str, pilot_status: str, as_of: date) -> int:
    # 已结项或已验收未结清均已完成验收，不再算“超期未验收”
    if pilot_status in ("已结项", "已验收未结清"):
        return 0
    end_dt = _parse_date(planned_end_date)
    if end_dt is None:
        return 0
    delta = (as_of - end_dt).days
    return delta if delta > 0 else 0


def diagnose_pilot_project(
    *,
    project_id: int,
    project_code: str,
    name: str,
    customer_name: str = "",
    owner: str,
    pilot_status: str,
    contract_amount: Optional[float],
    target_cost: Optional[float],
    labor_cost: Optional[float],
    subcontract_cost: Optional[float],
    procurement_cost: Optional[float],
    etc_cost: Optional[float],
    received_amount: Optional[float],
    planned_end_date: str,
    note: str = "",
    cost_unsplit: bool = False,
    unsplit_total_cost: Optional[float] = None,
    as_of: Optional[date] = None,
) -> Dict[str, Any]:
    """对单个项目执行 3 层确定性烂账诊断（所有入参金额单位为元，严格区分 None 与 0.0）。"""
    ref_date = as_of or date.today()
    status = (pilot_status or "执行中").strip() or "执行中"

    # 1) 汇总累计已投入（兼容“仅提供总投入未拆三项”）
    if cost_unsplit:
        total_cost: Optional[float] = (
            round(float(unsplit_total_cost), 2) if unsplit_total_cost is not None else None
        )
    else:
        cost_parts = [v for v in (labor_cost, subcontract_cost, procurement_cost) if v is not None]
        total_cost = round(sum(float(v) for v in cost_parts), 2) if cost_parts else None

    total_cost_val = float(total_cost) if total_cost is not None else 0.0
    contract_val = float(contract_amount) if contract_amount is not None else 0.0
    received_val = float(received_amount) if received_amount is not None else 0.0
    labor_val = float(labor_cost) if labor_cost is not None else 0.0
    subcontract_val = float(subcontract_cost) if subcontract_cost is not None else 0.0
    procurement_val = float(procurement_cost) if procurement_cost is not None else 0.0

    has_contract = contract_amount is not None and contract_val > 0
    has_cost_input = total_cost is not None and total_cost_val > 0
    net_advance = round(total_cost_val - received_val, 2)
    overdue_days = _calc_overdue_days(planned_end_date, status, ref_date)

    # 已验收未回款（已验收未结清 / 已结项 项目的 max(0, 合同额 - 累计回款)）
    accepted_uncollected = (
        round(max(0.0, contract_val - received_val), 2)
        if (has_contract and status in ("已验收未结清", "已结项"))
        else 0.0
    )

    # 严重垫资判定（净垫资 > 30 万 且 占已投入 > 40%）
    advance_ratio = (net_advance / total_cost_val) if total_cost_val > 0 else 0.0
    is_heavy_advance = (
        has_cost_input
        and net_advance > HEAVY_ADVANCE_MIN_YUAN
        and advance_ratio > HEAVY_ADVANCE_MIN_RATIO
    )

    missing_labor_flag = has_contract and has_cost_input and (not cost_unsplit) and (labor_cost is None or labor_val <= 0)

    # ------------------------------------------------------------------
    # 第 1 层：算清【赚了还是亏了】（按数据完整度自动降级，修复 3 处判定硬伤）
    # ------------------------------------------------------------------
    projected_profit: Optional[float] = None
    projected_margin_pct: Optional[float] = None
    eac_cost: Optional[float] = None
    also_missing_labor = False

    if (not has_contract or status == "无合同先实施") and has_cost_input:
        profit_code = "no_contract_bleed"
        profit_label = f"无边界纯失血（已贴入 {_fmt_wan(total_cost_val)} 万）"
        profit_level = "danger"
    elif not has_cost_input:
        profit_code = "black_box"
        profit_label = "黑盒项目（未报账）"
        profit_level = "missing"
    elif has_contract and total_cost_val > contract_val:
        # 亏损优先级高于漏报人工：即使未报人工，已投入超合同额仍直接判为已铁定亏损
        loss_so_far = round(total_cost_val - contract_val, 2)
        if etc_cost is not None:
            eac_cost = round(total_cost_val + float(etc_cost), 2)
            projected_profit = round(contract_val - eac_cost, 2)
        else:
            eac_cost = total_cost_val
            projected_profit = round(contract_val - total_cost_val, 2)
        projected_margin_pct = round((projected_profit / contract_val) * 100.0, 1) if contract_val > 0 else None
        profit_code = "confirmed_loss"
        profit_level = "danger"
        if missing_labor_flag:
            also_missing_labor = True
            profit_label = f"已铁定亏损（至少亏 {_fmt_wan(loss_so_far)} 万，且未含人工）"
        else:
            profit_label = f"已铁定亏损（至少亏 {_fmt_wan(loss_so_far)} 万）"
    elif missing_labor_flag:
        profit_code = "missing_labor"
        profit_label = "疑似漏报人工（防假盈利）"
        profit_level = "missing"
    elif etc_cost is not None:
        eac_cost = round(total_cost_val + float(etc_cost), 2)
        projected_profit = round(contract_val - eac_cost, 2)
        projected_margin_pct = round((projected_profit / contract_val) * 100.0, 1) if contract_val > 0 else None
        if projected_profit < 0:
            profit_code = "projected_loss"
            profit_label = f"预计亏损 {_fmt_wan(abs(projected_profit))} 万"
            profit_level = "danger"
        else:
            over_target = target_cost is not None and float(target_cost) > 0 and eac_cost > float(target_cost)
            thin_margin = projected_margin_pct is not None and projected_margin_pct < THIN_MARGIN_THRESHOLD_PCT
            if over_target or thin_margin:
                profit_code = "high_risk_loss"
                margin_str = f"{projected_margin_pct:.1f}%" if projected_margin_pct is not None else "—"
                profit_label = f"薄利/超目标成本高危（毛利率 {margin_str}）"
                profit_level = "danger"
            else:
                profit_code = "projected_profit"
                margin_str = f"{projected_margin_pct:.1f}%" if projected_margin_pct is not None else "—"
                profit_label = f"预计盈利 {_fmt_wan(projected_profit)} 万 (毛利率 {margin_str})"
                profit_level = "ok"
    elif status == "已结项":
        # 已结项且缺 ETC：不再判“未报后续投入”，直接按合同额 - 累计投入结算最终盈亏
        eac_cost = total_cost_val
        projected_profit = round(contract_val - total_cost_val, 2)
        projected_margin_pct = round((projected_profit / contract_val) * 100.0, 1) if contract_val > 0 else None
        if projected_profit < 0:
            profit_code = "confirmed_loss"
            profit_label = f"已铁定亏损（至少亏 {_fmt_wan(abs(projected_profit))} 万）"
            profit_level = "danger"
        else:
            profit_code = "settled_profit"
            margin_str = f"{projected_margin_pct:.1f}%" if projected_margin_pct is not None else "—"
            profit_label = f"已结项盈利 {_fmt_wan(projected_profit)} 万 (毛利率 {margin_str})"
            profit_level = "ok"
    else:
        # 有合同 + 有投入、缺预计还要花（ETC 为 None）
        if (
            (status in ("执行中", "待验收") and total_cost_val >= contract_val * 0.80)
            or (target_cost is not None and float(target_cost) > 0 and total_cost_val > float(target_cost))
        ):
            remaining = max(0.0, round(contract_val - total_cost_val, 2))
            profit_code = "high_risk_loss"
            profit_label = f"高危隐性亏损（剩余空间仅 {_fmt_wan(remaining)} 万）"
            profit_level = "danger"
        else:
            remaining = max(0.0, round(contract_val - total_cost_val, 2))
            profit_code = "temp_headroom"
            profit_label = f"暂有空间 {_fmt_wan(remaining)} 万（未报后续投入）"
            profit_level = "warning"

    # ------------------------------------------------------------------
    # 第 2 层：算清【亏在哪】（最大出血点与风险标签）
    # ------------------------------------------------------------------
    driver_codes: List[str] = []
    driver_labels: List[str] = []
    risk_tags: List[str] = []

    if cost_unsplit and has_cost_input:
        risk_tags.append("成本结构未拆")

    if also_missing_labor:
        risk_tags.append("疑似漏报人工")

    if profit_code == "no_contract_bleed":
        driver_codes.append("no_contract_bleed")
        driver_labels.append(f"无合同先实施，已贴入 {_fmt_wan(total_cost_val)} 万")
        risk_tags.append("无边界纯失血")
    elif profit_code == "black_box":
        driver_codes.append("black_box")
        driver_labels.append("投入全空，尚未报账")
        risk_tags.append("黑盒项目")
    elif profit_code == "missing_labor":
        driver_codes.append("missing_labor")
        driver_labels.append(f"人工成本未报/为0（仅报其他费用 {_fmt_wan(total_cost_val)} 万）")
        risk_tags.append("疑似漏报人工")
    else:
        labor_ratio = (labor_val / total_cost_val) if total_cost_val > 0 else 0.0
        labor_is_top = (not cost_unsplit) and labor_val > 0 and labor_val >= subcontract_val and labor_val >= procurement_val
        sub_is_top = (not cost_unsplit) and subcontract_val > 0 and subcontract_val >= labor_val and subcontract_val >= procurement_val
        proc_is_top = (not cost_unsplit) and procurement_val > 0 and procurement_val >= labor_val and procurement_val >= subcontract_val

        # 1) 人工拖垮：人工占总投入 > 60%（或占比最高）且已超计划完工日
        if (not cost_unsplit) and overdue_days > 0 and (labor_ratio > 0.60 or labor_is_top):
            driver_codes.append("labor_drag")
            driver_labels.append(
                f"人工拖垮（人工 {_fmt_wan(labor_val)} 万占 {labor_ratio * 100:.0f}%，超期 {overdue_days} 天未验收）"
            )
            risk_tags.append("人工拖垮")

        # 2) 外协/分包过高：外协为最大成本项且拉低毛利（或亏损/高危）
        is_loss_or_tight = profit_code in ("confirmed_loss", "projected_loss", "high_risk_loss") or (
            projected_margin_pct is not None and projected_margin_pct < 15.0
        )
        if sub_is_top and (is_loss_or_tight or (has_contract and subcontract_val / contract_val >= 0.40)):
            sub_contract_pct = (subcontract_val / contract_val * 100.0) if has_contract else (subcontract_val / total_cost_val * 100.0)
            driver_codes.append("subcontract_high")
            driver_labels.append(f"外协分包过高（{_fmt_wan(subcontract_val)} 万，占合同 {sub_contract_pct:.0f}%）")
            risk_tags.append("外协超支")

        # 3) 采购及其他费占比过高
        if proc_is_top and (is_loss_or_tight or (has_contract and procurement_val / contract_val >= 0.45)):
            driver_codes.append("procurement_high")
            driver_labels.append(f"采购成本过高/报价偏低（采购 {_fmt_wan(procurement_val)} 万）")
            risk_tags.append("采购过高")

        # 4) 账面未亏但严重垫资
        if is_heavy_advance and profit_code not in ("confirmed_loss", "projected_loss"):
            driver_codes.append("heavy_advance")
            driver_labels.append(f"纸面盈利、严重垫资（净垫资 {_fmt_wan(net_advance)} 万）")
            risk_tags.append("严重垫资")

        # 5) 仅超计划完工日未结项
        if overdue_days > 0 and "labor_drag" not in driver_codes:
            driver_codes.append("overdue_unaccepted")
            driver_labels.append(f"超期未验收（已超 {overdue_days} 天）")
            risk_tags.append("超期未验收")

        # 6) 铁定亏损且漏报人工补充说明
        if also_missing_labor and "missing_labor" not in driver_codes:
            driver_codes.append("missing_labor")
            driver_labels.append("且人工成本未填报，实际亏损更大")

    if not driver_labels:
        where_lost_label = "成本与回款结构正常"
    else:
        where_lost_label = "；".join(driver_labels[:2])

    # ------------------------------------------------------------------
    # 第 3 层：给出【经营管理动作】（可直接开会拍板）
    # ------------------------------------------------------------------
    if profit_code == "no_contract_bleed":
        action_code = "stop_bleeding"
        management_action = "立即止血：核查无合同先干活/免费服务，一周内补签协议或停止派人"
    elif "labor_drag" in driver_codes:
        action_code = "close_deadline"
        management_action = "限期收口：冻结新增需求、设定终验死线，严控继续派人空转"
    elif (
        profit_code in ("confirmed_loss", "projected_loss", "high_risk_loss")
        or "subcontract_high" in driver_codes
        or "procurement_high" in driver_codes
    ):
        action_code = "lock_floor"
        management_action = "止损锁底：要求负责人列出剩余必要开支底线，超额须审批"
    elif "heavy_advance" in driver_codes:
        action_code = "collect_cash"
        management_action = "催收优先：盯紧客户验收单与回款节点，回款前严控新增垫资"
    elif profit_code in ("missing_labor", "black_box"):
        action_code = "force_disclosure"
        management_action = "限期交底：点名负责人 3 天内补齐人工或实际投入，否则挂牌督办"
    elif "overdue_unaccepted" in driver_codes:
        action_code = "close_deadline"
        management_action = "限期收口：冻结新增需求、设定终验死线，严控继续派人空转"
    else:
        action_code = "normal_track"
        management_action = "正常推进：按计划盯紧验收与回款节点"

    # 筛选胶囊归属
    is_loss_or_risk = profit_code in ("no_contract_bleed", "confirmed_loss", "projected_loss", "high_risk_loss")
    is_missing_or_fake = profit_code in ("missing_labor", "black_box") or also_missing_labor
    filter_buckets: List[str] = ["all"]
    if is_loss_or_risk:
        filter_buckets.append("loss_or_risk")
    if is_heavy_advance:
        filter_buckets.append("heavy_advance")
    if is_missing_or_fake:
        filter_buckets.append("missing_or_fake")

    # 风险敞口额（元）：无合同按已贴入计，铁定/预计亏损按亏损额计，超目标成本高危按超预算额计
    if profit_code == "no_contract_bleed":
        risk_exposure = total_cost_val
    elif profit_code in ("confirmed_loss", "projected_loss"):
        risk_exposure = abs(projected_profit) if (projected_profit is not None and projected_profit < 0) else max(0.0, total_cost_val - contract_val)
    elif profit_code == "high_risk_loss":
        cmp_cost = eac_cost if eac_cost is not None else total_cost_val
        risk_exposure = max(0.0, round(cmp_cost - float(target_cost), 2)) if (target_cost is not None and float(target_cost) > 0) else 0.0
    else:
        risk_exposure = 0.0

    # 排序优先级：无合同/铁定亏损/预计亏损 > 高危隐性亏损 > 漏报/黑盒 > 严重垫资 > 超期 > 正常
    severity_rank_map = {
        "no_contract_bleed": 0,
        "confirmed_loss": 1,
        "projected_loss": 2,
        "high_risk_loss": 3,
        "missing_labor": 4,
        "black_box": 5,
        "temp_headroom": 7,
        "projected_profit": 8,
        "settled_profit": 8,
    }
    sort_rank = severity_rank_map.get(profit_code, 9)
    if is_heavy_advance and sort_rank > 6:
        sort_rank = 6

    return {
        "project_id": project_id,
        "project_code": project_code,
        "name": name,
        "customer_name": (customer_name or "").strip(),
        "owner": owner,
        "pilot_status": status,
        "planned_end_date": planned_end_date or "",
        "overdue_days": overdue_days,
        "note": note or "",
        "cost_unsplit": bool(cost_unsplit),
        # 元口径（精确存储/计算口径）
        "contract_amount": contract_amount,
        "target_cost": target_cost,
        "labor_cost": labor_cost,
        "subcontract_cost": subcontract_cost,
        "procurement_cost": procurement_cost,
        "total_cost": total_cost,
        "etc_cost": etc_cost,
        "eac_cost": eac_cost,
        "received_amount": received_amount,
        "net_advance": net_advance,
        "accepted_uncollected": accepted_uncollected,
        "projected_profit": projected_profit,
        "projected_margin_pct": projected_margin_pct,
        "risk_exposure": round(risk_exposure, 2),
        # 万元口径（前端展示直接消费）
        "contract_wan": _to_wan(contract_amount),
        "target_cost_wan": _to_wan(target_cost),
        "labor_wan": _to_wan(labor_cost),
        "subcontract_wan": _to_wan(subcontract_cost),
        "procurement_wan": _to_wan(procurement_cost),
        "total_cost_wan": _to_wan(total_cost),
        "etc_wan": _to_wan(etc_cost),
        "received_wan": _to_wan(received_amount),
        "net_advance_wan": _to_wan(net_advance),
        "accepted_uncollected_wan": _to_wan(accepted_uncollected),
        "projected_profit_wan": _to_wan(projected_profit),
        "risk_exposure_wan": _to_wan(risk_exposure),
        # 3 层诊断结论
        "profit_code": profit_code,
        "profit_label": profit_label,
        "profit_level": profit_level,  # danger | warning | missing | ok
        "driver_codes": driver_codes,
        "where_lost_label": where_lost_label,
        "risk_tags": risk_tags,
        "action_code": action_code,
        "management_action": management_action,
        # 筛选与排序
        "is_loss_or_risk": is_loss_or_risk,
        "is_heavy_advance": is_heavy_advance,
        "is_missing_or_fake": is_missing_or_fake,
        "filter_buckets": filter_buckets,
        "sort_rank": sort_rank,
    }


DRIVER_LABELS: Dict[str, str] = {
    "no_contract_bleed": "无合同纯失血",
    "labor_drag": "人工拖垮超期",
    "subcontract_high": "外协分包过高",
    "procurement_high": "采购成本过高",
    "heavy_advance": "纸面盈利严重垫资",
    "overdue_unaccepted": "超期未验收",
    "missing_labor": "疑似漏报人工",
    "black_box": "黑盒未报账",
}


def _build_executive_diagnosis(
    items: List[Dict[str, Any]],
    summary: Dict[str, Any],
    selected_year: str,
) -> Dict[str, Any]:
    """生成 1 句部门经营总定性 + 最多 3 条带项目/负责人/金额的优先拍板动作。"""
    cnt = summary["project_count"]
    if cnt == 0:
        return {
            "headline": "当前视角下暂无在盘项目数据，请先在「在线盘账 / 导表」录入或切换年度查看。",
            "top_actions": [],
        }

    is_year = selected_year != "all"
    loss_cnt = summary["loss_or_risk_count"]
    missing_cnt = summary["missing_or_fake_count"]
    accepted_uncol_wan = summary["accepted_uncollected_wan"] or 0.0

    if is_year:
        y_cost = summary["year_total_cost_wan"] or 0.0
        y_recv = summary["year_received_wan"] or 0.0
        y_cf = summary["year_net_cashflow_wan"] or 0.0
        cf_desc = f"净流入 {_fmt_wan(y_cf * 10000)} 万" if y_cf >= 0 else f"净垫资 {_fmt_wan(abs(y_cf) * 10000)} 万"
        parts = [f"{selected_year} 年活跃项目 {cnt} 个，当年投入 {y_cost} 万、回款 {y_recv} 万（{cf_desc}）"]
        if loss_cnt > 0:
            parts.append(f"全周期视角下 {loss_cnt} 个项目处于亏损或高危状态")
        if missing_cnt > 0:
            parts.append(f"{missing_cnt} 个项目存在漏报人工或未报账")
        headline = "；".join(parts) + "。"
    else:
        c_wan = summary["total_contract_wan"] or 0.0
        adv_wan = summary["total_net_advance_wan"] or 0.0
        margin = summary.get("overall_margin_pct")
        margin_txt = f"可预测项目整体毛利率 {margin:.1f}%" if margin is not None else "多项缺后续投入暂无法测算整体毛利率"
        parts = [f"在盘 {cnt} 个项目（合同盘子 {c_wan} 万），{margin_txt}"]
        if loss_cnt > 0:
            parts.append(f"{loss_cnt} 项亏损/高危（风险敞口 {summary['risk_exposure_wan']} 万）")
        if accepted_uncol_wan > 0:
            parts.append(f"已验收未回款 {accepted_uncol_wan} 万、部门净垫资 {adv_wan} 万")
        elif adv_wan > 0:
            parts.append(f"部门净垫资 {adv_wan} 万")
        if missing_cnt > 0:
            parts.append(f"{missing_cnt} 项缺数/疑似漏报人工待交底")
        headline = "；".join(parts) + "。"

    # 3 类优先动作候选：催收已验收未回款 / 亏损与无合同止血 / 补齐缺数
    candidates: List[Dict[str, Any]] = []

    # 1) 催收已验收未回款（按未回款金额降序）
    collect_items = sorted(
        [x for x in items if float(x.get("accepted_uncollected") or 0.0) > 0],
        key=lambda x: -float(x.get("accepted_uncollected") or 0.0),
    )
    if collect_items:
        top = collect_items[0]
        amt_wan = top["accepted_uncollected_wan"]
        cust = (top.get("customer_name") or "").strip()
        who_desc = f"甲方：{cust}，{top['owner']}" if cust else top["owner"]
        candidates.append({
            "category": "催收已验收未回款",
            "category_code": "collect",
            "score": float(top["accepted_uncollected"]) * 1.2,
            "project_id": top["project_id"],
            "project_name": top["name"],
            "customer_name": cust,
            "owner": top["owner"],
            "amount_wan": amt_wan,
            "amount_label": f"已验收未回款 {amt_wan} 万",
            "title": f"优先催收「{top['name']}」（{who_desc}）已验收未回款 {amt_wan} 万",
            "action": top["management_action"],
        })

    # 2) 亏损/无合同止血（按风险敞口与严重度排序）
    bleed_items = sorted(
        [x for x in items if x["is_loss_or_risk"]],
        key=lambda x: (x["sort_rank"], -float(x.get("risk_exposure") or 0.0), -float(x.get("total_cost") or 0.0)),
    )
    for b in bleed_items[:2]:
        exp_wan = b["risk_exposure_wan"] if float(b.get("risk_exposure") or 0.0) > 0 else (b["total_cost_wan"] or 0.0)
        lbl = f"已贴入 {b['total_cost_wan']} 万" if b["profit_code"] == "no_contract_bleed" else (
            f"风险敞口 {exp_wan} 万" if float(b.get("risk_exposure") or 0.0) > 0 else b["profit_label"]
        )
        cust = (b.get("customer_name") or "").strip()
        who_desc = f"甲方：{cust}，{b['owner']}" if cust else b["owner"]
        candidates.append({
            "category": "亏损止血",
            "category_code": "bleed",
            "score": max(float(b.get("risk_exposure") or 0.0), float(b.get("total_cost") or 0.0) * 0.5) * (1.5 if b["profit_code"] == "no_contract_bleed" else 1.1),
            "project_id": b["project_id"],
            "project_name": b["name"],
            "customer_name": cust,
            "owner": b["owner"],
            "amount_wan": exp_wan,
            "amount_label": lbl,
            "title": f"止血管控「{b['name']}」（{who_desc}）：{b['profit_label']}",
            "action": b["management_action"],
        })

    # 3) 补齐缺数/漏报人工（按合同额降序）
    miss_items = sorted(
        [x for x in items if x["is_missing_or_fake"]],
        key=lambda x: -float(x.get("contract_amount") or 0.0),
    )
    if miss_items:
        m = miss_items[0]
        c_wan = m["contract_wan"] or 0.0
        cust = (m.get("customer_name") or "").strip()
        who_desc = f"甲方：{cust}，{m['owner']}" if cust else m["owner"]
        candidates.append({
            "category": "补齐缺数",
            "category_code": "missing",
            "score": float(m.get("contract_amount") or 0.0) * 0.6 + 100_000.0,
            "project_id": m["project_id"],
            "project_name": m["name"],
            "customer_name": cust,
            "owner": m["owner"],
            "amount_wan": c_wan,
            "amount_label": f"涉及合同 {c_wan} 万",
            "title": f"限期交底「{m['name']}」（{who_desc}）：补齐人工/实际投入（合同 {c_wan} 万）",
            "action": "限期交底：点名负责人 3 天内补齐人工或实际投入，否则挂牌督办",
        })

    # 去重同一项目并按紧迫度/金额取 Top 3（尽量覆盖 3 类不同动作）
    top_actions: List[Dict[str, Any]] = []
    seen_pids: set[int] = set()
    # 先每类选 1 个最高分
    for cat in ("collect", "bleed", "missing"):
        cat_cands = [c for c in candidates if c["category_code"] == cat and c["project_id"] not in seen_pids]
        if cat_cands:
            best = max(cat_cands, key=lambda x: x["score"])
            seen_pids.add(best["project_id"])
            top_actions.append(best)
    # 若不足 3 条，用剩余最高分候补
    if len(top_actions) < 3:
        rest = sorted(
            [c for c in candidates if c["project_id"] not in seen_pids],
            key=lambda x: -x["score"],
        )
        for r in rest:
            if len(top_actions) >= 3:
                break
            seen_pids.add(r["project_id"])
            top_actions.append(r)

    top_actions.sort(key=lambda x: -x["score"])
    for idx, act in enumerate(top_actions, start=1):
        act["priority"] = idx
        act.pop("score", None)

    return {
        "headline": headline,
        "top_actions": top_actions[:3],
    }


def summarize_pilot_portfolio(
    items: List[Dict[str, Any]],
    *,
    selected_year: str = "all",
    prev_year_total_cost: Optional[float] = None,
) -> Dict[str, Any]:
    """汇总部门级 5 类核心经营指标（支持全周期 year='all' 与具体年度双视角）。"""
    is_year = selected_year != "all"

    total_contract = round(sum(float(x["contract_amount"] or 0.0) for x in items), 2)
    total_cost = round(sum(float(x["total_cost"] or 0.0) for x in items), 2)
    total_received = round(sum(float(x["received_amount"] or 0.0) for x in items), 2)
    total_net_advance = round(total_cost - total_received, 2)

    loss_or_risk_count = sum(1 for x in items if x["is_loss_or_risk"])
    heavy_advance_count = sum(1 for x in items if x["is_heavy_advance"])
    missing_or_fake_count = sum(1 for x in items if x["is_missing_or_fake"])
    owners = sorted({x["owner"] for x in items if x.get("owner")})

    # 1) 盈亏底盘（全周期可预测项目汇总）
    predictable_items = [x for x in items if x.get("projected_profit") is not None and float(x.get("contract_amount") or 0.0) > 0]
    predictable_profit = round(sum(float(x["projected_profit"]) for x in predictable_items), 2) if predictable_items else None
    predictable_contract = round(sum(float(x["contract_amount"] or 0.0) for x in predictable_items), 2)
    overall_margin_pct = (
        round((predictable_profit / predictable_contract) * 100.0, 1)
        if (predictable_profit is not None and predictable_contract > 0)
        else None
    )
    risk_exposure = round(sum(float(x.get("risk_exposure") or 0.0) for x in items), 2)

    # 2) 现金流与回款
    collection_rate_pct = round((total_received / total_contract) * 100.0, 1) if total_contract > 0 else None
    accepted_uncollected = round(sum(float(x.get("accepted_uncollected") or 0.0) for x in items), 2)
    accepted_uncollected_count = sum(1 for x in items if float(x.get("accepted_uncollected") or 0.0) > 0)

    # 年度视角金额
    year_total_cost = round(sum(float(x.get("year_total_cost") or 0.0) for x in items), 2) if is_year else total_cost
    year_received = round(sum(float(x.get("year_received") or 0.0) for x in items), 2) if is_year else total_received
    year_net_cashflow = round(year_received - year_total_cost, 2)
    yoy_cost_pct: Optional[float] = None
    if is_year and prev_year_total_cost is not None and prev_year_total_cost > 0:
        yoy_cost_pct = round(((year_total_cost - prev_year_total_cost) / prev_year_total_cost) * 100.0, 1)

    # 3) 成本结构与失血点（年度视角按当年三类成本汇总，全周期按累计三类成本汇总）
    if is_year:
        labor_sum = round(sum(float(x.get("year_labor") or 0.0) for x in items), 2)
        sub_sum = round(sum(float(x.get("year_subcontract") or 0.0) for x in items), 2)
        proc_sum = round(sum(float(x.get("year_procurement") or 0.0) for x in items), 2)
        unsplit_sum = round(max(0.0, year_total_cost - (labor_sum + sub_sum + proc_sum)), 2)
        cost_denom = year_total_cost
    else:
        labor_sum = round(sum(float(x.get("labor_cost") or 0.0) for x in items if not x.get("cost_unsplit")), 2)
        sub_sum = round(sum(float(x.get("subcontract_cost") or 0.0) for x in items if not x.get("cost_unsplit")), 2)
        proc_sum = round(sum(float(x.get("procurement_cost") or 0.0) for x in items if not x.get("cost_unsplit")), 2)
        unsplit_sum = round(sum(float(x.get("total_cost") or 0.0) for x in items if x.get("cost_unsplit")), 2)
        cost_denom = total_cost

    def _pct(part: float, denom: float) -> float:
        return round((part / denom) * 100.0, 1) if denom > 0 else 0.0

    cost_structure = {
        "labor_wan": _to_wan(labor_sum),
        "subcontract_wan": _to_wan(sub_sum),
        "procurement_wan": _to_wan(proc_sum),
        "unsplit_wan": _to_wan(unsplit_sum),
        "labor_pct": _pct(labor_sum, cost_denom),
        "subcontract_pct": _pct(sub_sum, cost_denom),
        "procurement_pct": _pct(proc_sum, cost_denom),
        "unsplit_pct": _pct(unsplit_sum, cost_denom),
    }

    driver_counts: Dict[str, Dict[str, Any]] = {}
    for x in items:
        for dc in x.get("driver_codes") or []:
            slot = driver_counts.setdefault(dc, {"code": dc, "label": DRIVER_LABELS.get(dc, dc), "count": 0, "amount": 0.0})
            slot["count"] += 1
            slot["amount"] += float(x.get("total_cost") or 0.0)
    driver_distribution = sorted(
        [
            {"code": v["code"], "label": v["label"], "count": v["count"], "amount_wan": _to_wan(v["amount"])}
            for v in driver_counts.values()
        ],
        key=lambda r: (-r["count"], -(r["amount_wan"] or 0.0)),
    )

    # 4) 阶段压资 / 投入分布与超期
    stage_distribution: List[Dict[str, Any]] = []
    for st in PILOT_STATUSES:
        st_items = [x for x in items if x.get("pilot_status") == st]
        st_contract = round(sum(float(x.get("contract_amount") or 0.0) for x in st_items), 2)
        if is_year:
            st_cost = round(sum(float(x.get("year_total_cost") or 0.0) for x in st_items), 2)
            st_recv = round(sum(float(x.get("year_received") or 0.0) for x in st_items), 2)
            st_adv = round(st_cost - st_recv, 2)
        else:
            st_cost = round(sum(float(x.get("total_cost") or 0.0) for x in st_items), 2)
            st_adv = round(sum(float(x.get("net_advance") or 0.0) for x in st_items), 2)
        stage_distribution.append({
            "status": st,
            "count": len(st_items),
            "contract_wan": _to_wan(st_contract),
            "cost_wan": _to_wan(st_cost),
            "net_advance_wan": _to_wan(st_adv),
        })

    overdue_items = [x for x in items if int(x.get("overdue_days") or 0) > 0]
    overdue_count = len(overdue_items)
    max_overdue_days = max((int(x["overdue_days"]) for x in overdue_items), default=0)

    # 5) 按负责人汇总 by_owner
    by_owner: List[Dict[str, Any]] = []
    for owner in owners:
        o_items = [x for x in items if x.get("owner") == owner]
        o_contract = round(sum(float(x.get("contract_amount") or 0.0) for x in o_items), 2)
        if is_year:
            o_cost = round(sum(float(x.get("year_total_cost") or 0.0) for x in o_items), 2)
            o_recv = round(sum(float(x.get("year_received") or 0.0) for x in o_items), 2)
            o_adv = round(o_cost - o_recv, 2)
            o_cf = round(o_recv - o_cost, 2)
        else:
            o_cost = round(sum(float(x.get("total_cost") or 0.0) for x in o_items), 2)
            o_recv = round(sum(float(x.get("received_amount") or 0.0) for x in o_items), 2)
            o_adv = round(o_cost - o_recv, 2)
            o_cf = round(o_recv - o_cost, 2)
        o_uncol = round(sum(float(x.get("accepted_uncollected") or 0.0) for x in o_items), 2)
        by_owner.append({
            "owner": owner,
            "project_count": len(o_items),
            "contract_wan": _to_wan(o_contract),
            "total_cost_wan": _to_wan(o_cost),
            "received_wan": _to_wan(o_recv),
            "net_advance_wan": _to_wan(o_adv),
            "net_cashflow_wan": _to_wan(o_cf),
            "accepted_uncollected_wan": _to_wan(o_uncol),
            "loss_or_risk_count": sum(1 for x in o_items if x["is_loss_or_risk"]),
            "missing_or_fake_count": sum(1 for x in o_items if x["is_missing_or_fake"]),
        })
    by_owner.sort(key=lambda r: (-(r["loss_or_risk_count"]), -(r["net_advance_wan"] or 0.0), r["owner"]))

    summary: Dict[str, Any] = {
        "selected_year": selected_year,
        "project_count": len(items),
        "total_contract": total_contract,
        "total_cost": total_cost,
        "total_received": total_received,
        "total_net_advance": total_net_advance,
        "total_contract_wan": _to_wan(total_contract),
        "total_cost_wan": _to_wan(total_cost),
        "total_received_wan": _to_wan(total_received),
        "total_net_advance_wan": _to_wan(total_net_advance),
        # 指标 1：盈亏底盘
        "predictable_count": len(predictable_items),
        "predictable_profit": predictable_profit,
        "predictable_profit_wan": _to_wan(predictable_profit),
        "overall_margin_pct": overall_margin_pct,
        "loss_or_risk_count": loss_or_risk_count,
        "risk_exposure": risk_exposure,
        "risk_exposure_wan": _to_wan(risk_exposure),
        # 指标 2：现金流与回款
        "collection_rate_pct": collection_rate_pct,
        "accepted_uncollected": accepted_uncollected,
        "accepted_uncollected_wan": _to_wan(accepted_uncollected),
        "accepted_uncollected_count": accepted_uncollected_count,
        "heavy_advance_count": heavy_advance_count,
        "missing_or_fake_count": missing_or_fake_count,
        # 年度视角指标
        "year_total_cost": year_total_cost,
        "year_total_cost_wan": _to_wan(year_total_cost),
        "prev_year_total_cost_wan": _to_wan(prev_year_total_cost),
        "yoy_cost_pct": yoy_cost_pct,
        "year_received": year_received,
        "year_received_wan": _to_wan(year_received),
        "year_net_cashflow": year_net_cashflow,
        "year_net_cashflow_wan": _to_wan(year_net_cashflow),
        # 指标 3：成本结构与失血点
        "cost_structure": cost_structure,
        "driver_distribution": driver_distribution,
        # 指标 4：阶段压资与超期
        "stage_distribution": stage_distribution,
        "overdue_count": overdue_count,
        "max_overdue_days": max_overdue_days,
        # 指标 5：按负责人汇总
        "owners": owners,
        "by_owner": by_owner,
    }
    summary["executive_diagnosis"] = _build_executive_diagnosis(items, summary, selected_year)
    return summary
