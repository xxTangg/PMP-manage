"""极简盘账 3 层自动诊断引擎（纯确定性规则，严格区分真实 0 与未填 None）。

针对云安全等业务部门数据粗略、不全（甚至存在无合同、漏报人工、缺 ETC、严重垫资等“烂账”）场景，
为每个项目自动输出 3 层大白话经营结论：
  - 第 1 层：算清【赚了还是亏了】（按数据完整度自动降级，绝不直接“未评估”罢工）
  - 第 2 层：算清【亏在哪】（自动抓最大出血点与风险标签）
  - 第 3 层：给出【经营管理动作】（可直接用于开会拍板的执行建议）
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

    # 严重垫资判定（净垫资 > 30 万 且 占已投入 > 40%）
    advance_ratio = (net_advance / total_cost_val) if total_cost_val > 0 else 0.0
    is_heavy_advance = (
        has_cost_input
        and net_advance > HEAVY_ADVANCE_MIN_YUAN
        and advance_ratio > HEAVY_ADVANCE_MIN_RATIO
    )

    # ------------------------------------------------------------------
    # 第 1 层：算清【赚了还是亏了】（按数据完整度自动降级）
    # ------------------------------------------------------------------
    projected_profit: Optional[float] = None
    projected_margin_pct: Optional[float] = None
    eac_cost: Optional[float] = None

    if (not has_contract or status == "无合同先实施") and has_cost_input:
        profit_code = "no_contract_bleed"
        profit_label = f"无边界纯失血（已贴入 {_fmt_wan(total_cost_val)} 万）"
        profit_level = "danger"
    elif not has_cost_input:
        profit_code = "black_box"
        profit_label = "黑盒项目（未报账）"
        profit_level = "missing"
    elif has_contract and (not cost_unsplit) and (labor_cost is None or labor_val <= 0):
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
            profit_code = "projected_profit"
            margin_str = f"{projected_margin_pct:.1f}%" if projected_margin_pct is not None else "—"
            profit_label = f"预计盈利 {_fmt_wan(projected_profit)} 万 (毛利率 {margin_str})"
            profit_level = "ok"
    else:
        # 有合同 + 有投入、缺预计还要花（ETC 为 None）
        if total_cost_val > contract_val:
            profit_code = "confirmed_loss"
            profit_label = f"已铁定亏损（至少亏 {_fmt_wan(total_cost_val - contract_val)} 万）"
            profit_level = "danger"
        elif (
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
    is_missing_or_fake = profit_code in ("missing_labor", "black_box")
    filter_buckets: List[str] = ["all"]
    if is_loss_or_risk:
        filter_buckets.append("loss_or_risk")
    if is_heavy_advance:
        filter_buckets.append("heavy_advance")
    if is_missing_or_fake:
        filter_buckets.append("missing_or_fake")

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
    }
    sort_rank = severity_rank_map.get(profit_code, 9)
    if is_heavy_advance and sort_rank > 6:
        sort_rank = 6

    return {
        "project_id": project_id,
        "project_code": project_code,
        "name": name,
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
        "projected_profit": projected_profit,
        "projected_margin_pct": projected_margin_pct,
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


def summarize_pilot_portfolio(items: List[Dict[str, Any]]) -> Dict[str, Any]:
    """汇总部门级顶部硬账指标栏。"""
    total_contract = round(sum(float(x["contract_amount"] or 0.0) for x in items), 2)
    total_cost = round(sum(float(x["total_cost"] or 0.0) for x in items), 2)
    total_received = round(sum(float(x["received_amount"] or 0.0) for x in items), 2)
    total_net_advance = round(total_cost - total_received, 2)
    loss_or_risk_count = sum(1 for x in items if x["is_loss_or_risk"])
    heavy_advance_count = sum(1 for x in items if x["is_heavy_advance"])
    missing_or_fake_count = sum(1 for x in items if x["is_missing_or_fake"])
    owners = sorted({x["owner"] for x in items if x.get("owner")})

    return {
        "project_count": len(items),
        "total_contract": total_contract,
        "total_cost": total_cost,
        "total_received": total_received,
        "total_net_advance": total_net_advance,
        "total_contract_wan": _to_wan(total_contract),
        "total_cost_wan": _to_wan(total_cost),
        "total_received_wan": _to_wan(total_received),
        "total_net_advance_wan": _to_wan(total_net_advance),
        "loss_or_risk_count": loss_or_risk_count,
        "heavy_advance_count": heavy_advance_count,
        "missing_or_fake_count": missing_or_fake_count,
        "owners": owners,
    }
