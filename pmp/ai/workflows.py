"""AI 场景编排：流式经营简报、结构化整改回填、只读 Tool Calling 问数助手与决算复盘起草。"""

from __future__ import annotations

import json
import re
import time
from datetime import date, timedelta
from typing import Any, Dict, Iterator, List, Optional

from pmp.ai.client import OpenAICompatibleClient
from pmp.ai.prompts import (
    ANOMALY_ADVICE_SYSTEM,
    ASSISTANT_QA_SYSTEM,
    EXECUTIVE_BRIEFING_SYSTEM,
    SETTLEMENT_REVIEW_SYSTEM,
)
from pmp.ai.tools import AIToolRegistry
from pmp.application.analytics_query import AnalyticsQuery


ALLOWED_CATEGORIES = {"成本风险", "回款风险", "进度风险", "交付风险"}
ALLOWED_ALERTS = {"红", "橙", "黄"}
ALLOWED_VARIANCE_REASONS = ["成本超支", "收入减少", "资金成本", "分摊调整", "管理因素"]


def _fmt_wan(val: float) -> str:
    num = float(val or 0.0)
    sign = "-" if num < 0 else ""
    return f"{sign}¥{abs(num) / 10000:,.2f}万"


def _extract_json_object(raw: str) -> Optional[Dict[str, Any]]:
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


def _build_rule_rectification(panel: Dict[str, Any]) -> Dict[str, str]:
    p = panel["project"]
    d = panel["diagnosis"]
    due = (date.today() + timedelta(days=10)).isoformat()

    if d["eac_overrun_pct"] > 5:
        category = "成本风险"
        alert = "红" if d["eac_overrun_pct"] > 10 else "橙"
        title = f"严控「{d['top_overrun_category']}」超支并复核完工成本"
        plan = (
            f"冻结「{d['top_overrun_category']}」非必要支出，7日内提交剩余完工预算 ETC（{_fmt_wan(d['etc_cost'])}）"
            f"核减清单；同步评估变更补充协议可行性。"
        )
    elif d["total_overdue_amount"] > 0:
        category = "回款风险"
        alert = "红" if d.get("max_overdue_months", 0) >= 6 else "橙"
        title = f"专项追缴逾期回款 {_fmt_wan(d['total_overdue_amount'])}"
        plan = (
            f"针对「{d['supervision_level']}」涉及的逾期应收 {_fmt_wan(d['total_overdue_amount'])}，"
            f"由 {p['project_manager']} 联合销售与法务发函对账，明确本月分期回款节点。"
        )
    elif d["delay_ratio_pct"] >= 25:
        category = "进度风险"
        alert = "红" if d["delay_ratio_pct"] >= 75 else "橙" if d["delay_ratio_pct"] >= 50 else "黄"
        title = f"纠偏关键路径进度滞后（+{d['delay_ratio_pct']}%）"
        plan = "重排剩余关键里程碑并落实周度双签核查，确保不再扩大工期偏差。"
    else:
        category = "交付风险"
        alert = "黄"
        title = "例行交付与回款节点跟踪"
        plan = "保持常规周度工时双签与回款节点预警复核，确保毛利率维持在控制线以上。"

    return {
        "category": category,
        "alert_level": alert,
        "title": title,
        "owner": str(p.get("project_manager") or "项目经理"),
        "due_date": due,
        "rectification_plan": plan,
    }


def _sanitize_rectification(raw: Any, fallback: Dict[str, str]) -> Dict[str, str]:
    if not isinstance(raw, dict):
        return fallback
    cat = str(raw.get("category") or "").strip()
    alert = str(raw.get("alert_level") or "").strip()
    due = str(raw.get("due_date") or "").strip()
    if not re.match(r"^\d{4}-\d{2}-\d{2}$", due):
        due = fallback["due_date"]
    return {
        "category": cat if cat in ALLOWED_CATEGORIES else fallback["category"],
        "alert_level": alert if alert in ALLOWED_ALERTS else fallback["alert_level"],
        "title": str(raw.get("title") or fallback["title"]).strip()[:48],
        "owner": str(raw.get("owner") or fallback["owner"]).strip()[:32],
        "due_date": due,
        "rectification_plan": str(raw.get("rectification_plan") or fallback["rectification_plan"]).strip(),
    }


class AIWorkflows:
    """AI 业务编排入口（外挂在 AnalyticsQuery 之上，零侵入核心规则）。"""

    def __init__(self, queries: AnalyticsQuery, client: OpenAICompatibleClient | None = None) -> None:
        self.queries = queries
        self.client = client or OpenAICompatibleClient()
        self.tools = AIToolRegistry(queries)

    def get_status(self) -> Dict[str, Any]:
        return {
            "enabled": self.client.enabled,
            "provider": self.client.config.provider if self.client.enabled else "rule_fallback",
            "model": self.client.config.model if self.client.enabled else "deterministic-fallback",
            "mode": "llm" if self.client.enabled else "rule_fallback",
            "tool_count": len(self.tools.tool_schemas()),
            "hint": (
                f"已接入 {self.client.config.model} 大模型引擎"
                if self.client.enabled
                else "当前使用确定性规则引擎汇编简报；在部署环境配置 DeepSeek 密钥后即可启用大模型深度归因。"
            ),
        }

    def test_connection(self) -> Dict[str, Any]:
        return self.client.test_connection()

    def _build_rule_briefing(self, dash: Dict[str, Any], fallback_reason: str = "") -> str:
        k = dash["kpi"]
        top_risks = dash["high_risk_projects"][:3]
        top_overdue = dash["overdue_projects"][:3]

        risk_lines = [
            f"- **{p['name']}**（{p['project_manager']} / {p['branch']}）：{p['overall_alert_level']}灯，EAC 预计超支 **{p['eac_overrun_pct']:+.1f}%**（{_fmt_wan(p['eac_variance'])}），主要失控项为「{p['top_overrun_category']}」，逾期回款 {_fmt_wan(p['overdue_amount'])}。"
            for p in top_risks
        ]
        overdue_lines = [
            f"- **{p['name']}**（{p['project_manager']}）：逾期 **{_fmt_wan(p['overdue_amount'])}**（最长 {p['max_overdue_months']} 个月），触发「{p['supervision_level']}」。"
            for p in top_overdue
        ]
        action_lines = []
        if top_risks:
            r0 = top_risks[0]
            action_lines.append(
                f"1. **头号成本止血**：责成 {r0['project_manager']} 本周复核「{r0['name']}」的「{r0['top_overrun_category']}」剩余预算（ETC），冻结非必要支出。"
            )
        if top_overdue:
            o0 = top_overdue[0]
            action_lines.append(
                f"2. **大额逾期督办**：围绕「{o0['name']}」逾期 {_fmt_wan(o0['overdue_amount'])} 启动「{o0['supervision_level']}」，明确回款时间表。"
            )
        action_lines.append("3. **分包借款与资金统筹**：核查已超期或临近 90 天的分包借款项目，严格执行回款优先冲抵借款机制。")

        note = (
            f"> 说明：大模型调用暂不可用（{fallback_reason}），已自动切换为确定性规则引擎汇编，所有指标均与看板实时一致。"
            if fallback_reason
            else "> 说明：当前由确定性规则引擎直接汇编，所有金额与预警口径与驾驶舱实时一致；配置 DeepSeek API 密钥后可升级为流式深度归因简报。"
        )
        return "\n".join(
            [
                "### 一、全局经营与资金态势",
                f"当前在管项目 **{k['total_projects']}** 个，健康度 **{k['health_rate_pct']}%**（红灯 {k['red_count']} / 橙灯 {k['orange_count']}）。",
                f"在管合同总额 **{_fmt_wan(k['total_contract_amount'])}**，预计完工总成本 (EAC) **{_fmt_wan(k['total_eac_cost'])}**（目标基线 {_fmt_wan(k['total_target_cost'])}）。",
                f"资金口径：累计回款 {_fmt_wan(k['total_received_amount'])}，累计现金支出 {_fmt_wan(k['total_cash_outflow'])}，净现金流 **{_fmt_wan(k['total_net_cash_flow'])}**，回款逾期总额 **{_fmt_wan(k['total_overdue_amount'])}**。",
                "",
                "### 二、头号高风险项目 Top 3",
                *(risk_lines or ["- 当前无红橙预警项目。"]),
                "",
                "### 三、回款督办重点",
                *(overdue_lines or ["- 当前无逾期超过 1 个月的回款项目。"]),
                "",
                "### 四、本周管理动作建议",
                *action_lines,
                "",
                note,
            ]
        )

    def generate_executive_briefing(self) -> Dict[str, Any]:
        dash = self.queries.get_dashboard()
        payload = {
            "kpi": dash["kpi"],
            "top_risks": dash["high_risk_projects"][:3],
            "top_overdue": dash["overdue_projects"][:3],
        }
        if self.client.enabled:
            try:
                res = self.client.chat_with_meta(
                    EXECUTIVE_BRIEFING_SYSTEM,
                    "以下为后端确定性规则引擎实时计算的经营数据，请生成给钱总的经营风险简报：\n"
                    + json.dumps(payload, ensure_ascii=False),
                )
                return {
                    "mode": "llm",
                    "model": res["model"],
                    "latency_ms": res["latency_ms"],
                    "content": res["content"],
                    "reasoning_content": res["reasoning_content"],
                }
            except Exception as exc:
                return {
                    "mode": "rule_fallback",
                    "model": "deterministic-fallback",
                    "latency_ms": 0,
                    "fallback_reason": str(exc),
                    "content": self._build_rule_briefing(dash, fallback_reason=str(exc)),
                    "reasoning_content": "",
                }

        return {
            "mode": "rule_fallback",
            "model": "deterministic-fallback",
            "latency_ms": 0,
            "content": self._build_rule_briefing(dash),
            "reasoning_content": "",
        }

    def stream_executive_briefing(self) -> Iterator[str]:
        """以标准 SSE 格式输出经营简报（支持 DeepSeek 真实流式 + 异常平滑降级）。"""

        def _sse(event: Dict[str, Any]) -> str:
            return f"data: {json.dumps(event, ensure_ascii=False)}\n\n"

        dash = self.queries.get_dashboard()
        payload = {
            "kpi": dash["kpi"],
            "top_risks": dash["high_risk_projects"][:3],
            "top_overdue": dash["overdue_projects"][:3],
        }
        t0 = time.monotonic()

        if self.client.enabled:
            yield _sse({"type": "meta", "mode": "llm", "model": self.client.config.model})
            try:
                has_content = False
                for ev in self.client.chat_stream(
                    EXECUTIVE_BRIEFING_SYSTEM,
                    "以下为后端确定性规则引擎实时计算的经营数据，请生成给钱总的经营风险简报：\n"
                    + json.dumps(payload, ensure_ascii=False),
                ):
                    if ev.get("type") == "content":
                        has_content = True
                    yield _sse(ev)
                if not has_content:
                    fallback = self._build_rule_briefing(dash, fallback_reason="模型返回内容为空")
                    yield _sse({"type": "meta", "mode": "rule_fallback", "model": "deterministic-fallback"})
                    yield _sse({"type": "content", "delta": fallback})
                    yield _sse({"type": "done", "latency_ms": int((time.monotonic() - t0) * 1000)})
                return
            except Exception as exc:
                reason = str(exc)
                fallback = self._build_rule_briefing(dash, fallback_reason=reason)
                yield _sse(
                    {
                        "type": "meta",
                        "mode": "rule_fallback",
                        "model": "deterministic-fallback",
                        "fallback_reason": reason,
                    }
                )
                yield _sse({"type": "content", "delta": fallback})
                yield _sse({"type": "done", "latency_ms": int((time.monotonic() - t0) * 1000)})
                return

        yield _sse({"type": "meta", "mode": "rule_fallback", "model": "deterministic-fallback"})
        yield _sse({"type": "content", "delta": self._build_rule_briefing(dash)})
        yield _sse({"type": "done", "latency_ms": int((time.monotonic() - t0) * 1000)})

    def generate_anomaly_advice(self, project_id: int) -> Dict[str, Any]:
        panel = self.queries.get_project_anomaly_panel(project_id)
        rule_rect = _build_rule_rectification(panel)
        p = panel["project"]
        d = panel["diagnosis"]

        if self.client.enabled:
            try:
                user_prompt = (
                    f"今天日期：{date.today().isoformat()}。\n"
                    "以下为该项目的确定性异常归因数据，请按要求输出 JSON：\n"
                    + json.dumps(panel, ensure_ascii=False)
                )
                res = self.client.chat_with_meta(
                    ANOMALY_ADVICE_SYSTEM,
                    user_prompt,
                    temperature=0.2,
                    response_format={"type": "json_object"},
                )
                parsed = _extract_json_object(res["content"])
                if parsed and parsed.get("markdown_summary"):
                    md = str(parsed["markdown_summary"]).strip()
                    rect = _sanitize_rectification(parsed.get("suggested_rectification"), rule_rect)
                else:
                    md = res["content"]
                    rect = rule_rect
                return {
                    "mode": "llm",
                    "model": res["model"],
                    "latency_ms": res["latency_ms"],
                    "content": md,
                    "reasoning_content": res["reasoning_content"],
                    "suggested_rectification": rect,
                }
            except Exception as exc:
                fallback_reason = str(exc)
        else:
            fallback_reason = ""

        actions = []
        if d["eac_overrun_pct"] > 5:
            actions.append(
                f"- **成本止血**：立即冻结「{d['top_overrun_category']}」非必要支出，复核剩余完工预算 ETC（{_fmt_wan(d['etc_cost'])}）并评估补充协议可行性。"
            )
        if d["total_overdue_amount"] > 0:
            actions.append(
                f"- **回款督办**：针对逾期 **{_fmt_wan(d['total_overdue_amount'])}**（{d['supervision_level']}），由 {p['project_manager']} 联合商务/法务明确本周回款时间表。"
            )
        if d["delay_ratio_pct"] >= 25:
            actions.append(
                f"- **进度纠偏**：当前工期滞后 **+{d['delay_ratio_pct']}%**，建议重排关键路径里程碑并周报跟踪。"
            )
        if not actions:
            actions.append("- **常规管控**：当前各项核心指标受控，建议保持周度工时双签与回款节点跟踪。")

        note = (
            f"> 注：大模型调用异常（{fallback_reason}），已切换为规则版整改草案；下方仍可直接点击一键回填。"
            if fallback_reason
            else "> 注：当前为确定性规则版整改草案，可直接点击「采纳并一键回填」填入下方派发整改表单。"
        )
        content = "\n".join(
            [
                f"#### {p['name']} · 异常归因与整改草案",
                *actions,
                "",
                note,
            ]
        )
        return {
            "mode": "rule_fallback",
            "model": "deterministic-fallback",
            "latency_ms": 0,
            "fallback_reason": fallback_reason,
            "content": content,
            "reasoning_content": "",
            "suggested_rectification": rule_rect,
        }

    def ask_assistant(self, question: str, history: Optional[List[Dict[str, str]]] = None) -> Dict[str, Any]:
        """P1-1：基于只读 Tool Calling 的自然语言经营问数助手（离线可关键词降级）。"""
        q_text = (question or "").strip()
        if not q_text:
            raise ValueError("请输入您想查询的经营问题。")

        if self.client.enabled:
            msgs: List[Dict[str, Any]] = [{"role": "system", "content": ASSISTANT_QA_SYSTEM}]
            for h in (history or [])[-6:]:
                role = h.get("role")
                content = str(h.get("content") or "").strip()
                if role in {"user", "assistant"} and content:
                    msgs.append({"role": role, "content": content[:2000]})
            msgs.append({"role": "user", "content": q_text})
            try:
                res = self.client.chat_with_tools(
                    msgs,
                    self.tools.tool_schemas(),
                    self.tools.execute,
                    temperature=0.2,
                )
                return {
                    "mode": "llm",
                    "model": res["model"],
                    "latency_ms": res["latency_ms"],
                    "content": res["content"],
                    "reasoning_content": res["reasoning_content"],
                    "tool_calls_used": list(dict.fromkeys(res["tool_calls_used"])),
                }
            except Exception as exc:
                fallback_reason = str(exc)
        else:
            fallback_reason = ""

        answer, tools_used = self._rule_qa_fallback(q_text, fallback_reason)
        return {
            "mode": "rule_fallback",
            "model": "deterministic-fallback",
            "latency_ms": 0,
            "fallback_reason": fallback_reason,
            "content": answer,
            "reasoning_content": "",
            "tool_calls_used": tools_used,
        }

    def _rule_qa_fallback(self, q: str, fallback_reason: str = "") -> tuple[str, List[str]]:
        note = (
            f"\n\n> 注：大模型暂不可用（{fallback_reason}），以上数据由后端确定性只读接口直接查询。"
            if fallback_reason
            else "\n\n> 注：当前处于确定性只读查询模式；配置 DeepSeek API 密钥后可支持更复杂的多轮追问与综合分析。"
        )
        if any(k in q for k in ("借款", "分包", "90天", "垫资")):
            data = self.tools.execute("get_overdue_and_loans_summary", {})
            loans = data["active_subcontract_loans"]
            if not loans:
                return "当前无在途未结清的分包借款项目。" + note, ["get_overdue_and_loans_summary"]
            lines = [
                f"- **{x['name']}**（{x['project_manager']} / {x['branch']}）：未还分包借款 **{_fmt_wan(x['unrepaid_loan_amount'])}**，已借 **{x['max_loan_days']} 天**（{x['subcontract_loan_alert']}）。"
                for x in loans
            ]
            return "#### 在途分包借款监控（第 27 条 · 90 天红线）\n" + "\n".join(lines) + note, ["get_overdue_and_loans_summary"]

        if any(k in q for k in ("逾期", "回款", "督办", "应收", "账龄")):
            data = self.tools.execute("get_overdue_and_loans_summary", {})
            items = data["overdue_projects"]
            if "3个月" in q or "3 个月" in q or "三个月" in q:
                items = [x for x in items if x["max_overdue_months"] >= 3]
            if not items:
                return "未检索到符合条件的逾期回款项目。" + note, ["get_overdue_and_loans_summary"]
            lines = [
                f"- **{x['name']}**（{x['project_manager']} / {x['branch']}）：逾期 **{_fmt_wan(x['overdue_amount'])}**，最长 **{x['max_overdue_months']} 个月**，督办级别「{x['supervision_level']}」。"
                for x in items
            ]
            return "#### 逾期回款与督办清单\n" + "\n".join(lines) + note, ["get_overdue_and_loans_summary"]

        if any(k in q for k in ("超支", "成本", "毛利", "亏损", "EAC")):
            rows = self.tools.execute("list_projects", {})
            rows.sort(key=lambda x: -x["eac_overrun_pct"])
            top = rows[:5]
            lines = [
                f"- **{x['name']}**（{x['project_manager']}）：EAC 超支 **{x['eac_overrun_pct']:+.1f}%**，预计毛利率 **{x['estimated_margin_rate']}%**（控制线 {x['target_margin_rate']}%），主要失控项「{x['top_overrun_category']}」。"
                for x in top
            ]
            return "#### 成本超支与毛利风险 Top 5\n" + "\n".join(lines) + note, ["list_projects"]

        if any(k in q for k in ("分公司", "分支", "部门", "健康度", "对比")):
            rows = self.tools.execute("list_projects", {})
            by_branch: Dict[str, Dict[str, Any]] = {}
            for x in rows:
                b = by_branch.setdefault(x["branch"], {"cnt": 0, "red_orange": 0, "contract": 0.0, "overdue": 0.0})
                b["cnt"] += 1
                if x["overall_alert_level"] in {"红", "橙"}:
                    b["red_orange"] += 1
                b["contract"] += x["contract_amount"]
                b["overdue"] += x["overdue_amount"]
            table = [
                "| 分支机构 | 项目数 | 红橙高风险 | 在管合同额 | 逾期回款 |",
                "| --- | --- | --- | --- | --- |",
            ]
            for br, st in sorted(by_branch.items(), key=lambda kv: -kv[1]["overdue"]):
                table.append(
                    f"| {br} | {st['cnt']} | {st['red_orange']} | {_fmt_wan(st['contract'])} | {_fmt_wan(st['overdue'])} |"
                )
            return "#### 各分支机构经营健康度对比\n" + "\n".join(table) + note, ["list_projects"]

        dash = self.tools.execute("get_dashboard", {})
        k = dash["kpi"]
        summary = (
            f"#### 当前全局经营速览\n"
            f"- 在管项目 **{k['total_projects']}** 个，健康度 **{k['health_rate_pct']}%**（红灯 {k['red_count']} / 橙灯 {k['orange_count']}）。\n"
            f"- 合同总额 **{_fmt_wan(k['total_contract_amount'])}**，EAC **{_fmt_wan(k['total_eac_cost'])}**，净现金流 **{_fmt_wan(k['total_net_cash_flow'])}**，逾期总额 **{_fmt_wan(k['total_overdue_amount'])}**。"
        )
        return summary + note, ["get_dashboard"]

    def generate_settlement_review(self, project_id: int) -> Dict[str, Any]:
        """P1-2：基于项目全周期确定性数据起草《决算复盘摘要》与附件 17 利润偏差归因勾选建议。"""
        detail = self.queries.get_project_detail(project_id)
        p = detail["project"]
        m = detail["metrics"]
        s = detail.get("settlement") or {}
        rec = m.get("receivable") or {}
        sch = m.get("schedule") or {}
        loan = m.get("subcontract_loan") or {}
        overdue_amt = float(rec.get("total_overdue_amount", 0.0) or 0.0)
        unrepaid_loan = float(loan.get("outstanding_loan_amount", 0.0) or 0.0)
        delay_pct = float(sch.get("delay_ratio_pct", 0.0) or 0.0)
        changes_cnt = len(detail.get("changes_and_risks") or [])

        rule_reasons: List[str] = []
        if m["eac_overrun_pct"] > 5 or m["actual_cost"] > m["target_cost"]:
            rule_reasons.append("成本超支")
        if m["recognized_revenue"] < m["contract_amount"] * 0.95:
            rule_reasons.append("收入减少")
        if overdue_amt > 0 or unrepaid_loan > 0:
            rule_reasons.append("资金成本")
        if delay_pct >= 25 or changes_cnt >= 2:
            rule_reasons.append("管理因素")
        if not rule_reasons:
            rule_reasons = ["管理因素"]

        final_rev = float(s.get("final_revenue") or m["recognized_revenue"] or m["contract_amount"])
        final_cost = float(s.get("final_cost") or m["actual_cost"])
        final_profit = final_rev - final_cost
        final_margin = round((final_profit / final_rev) * 100, 1) if final_rev > 0 else 0.0

        rule_notes = (
            f"本项目合同额{_fmt_wan(m['contract_amount'])}，决算口径收入{_fmt_wan(final_rev)}、"
            f"成本{_fmt_wan(final_cost)}，实现毛利{_fmt_wan(final_profit)}（毛利率{final_margin}%，"
            f"控制线{m['target_margin_rate']}%）。"
            f"成本偏差主要集中在「{m['top_overrun_category']}」（EAC偏差{m['eac_overrun_pct']:+.1f}%）；"
            f"累计回款{_fmt_wan(m['received_amount'])}（回款率{m['collection_rate_pct']}%），"
            f"逾期未收{_fmt_wan(overdue_amt)}。"
            f"后续同类项目建议强化立项预算核定、外协分包与回款联动控制，以及里程碑变更前置审批。"
        )

        if self.client.enabled:
            payload = {
                "project": {
                    "name": p["name"],
                    "project_code": p["project_code"],
                    "business_type": p["business_type"],
                    "scale_level": p["scale_level"],
                    "branch": p["branch"],
                    "project_manager": p["project_manager"],
                },
                "metrics": {
                    "contract_amount": m["contract_amount"],
                    "target_cost": m["target_cost"],
                    "actual_cost": m["actual_cost"],
                    "eac_overrun_pct": m["eac_overrun_pct"],
                    "target_margin_rate": m["target_margin_rate"],
                    "estimated_margin_rate": m["estimated_margin_rate"],
                    "received_amount": m["received_amount"],
                    "collection_rate_pct": m["collection_rate_pct"],
                    "total_overdue_amount": overdue_amt,
                    "top_overrun_category": m["top_overrun_category"],
                    "delay_ratio_pct": delay_pct,
                    "cost_structure_variance": m["cost_structure_variance"],
                },
                "settlement": s,
                "changes_count": changes_cnt,
            }
            try:
                res = self.client.chat_with_meta(
                    SETTLEMENT_REVIEW_SYSTEM,
                    "请基于以下项目全周期确定性数据起草决算复盘摘要与附件 17 偏差归因 JSON：\n"
                    + json.dumps(payload, ensure_ascii=False),
                    temperature=0.2,
                    response_format={"type": "json_object"},
                )
                parsed = _extract_json_object(res["content"])
                if parsed and parsed.get("markdown_preview"):
                    raw_reasons = parsed.get("profit_variance_reasons") or []
                    clean_reasons = [r for r in raw_reasons if r in ALLOWED_VARIANCE_REASONS] or rule_reasons
                    clean_notes = str(parsed.get("retrospective_notes") or rule_notes).strip()
                    return {
                        "mode": "llm",
                        "model": res["model"],
                        "latency_ms": res["latency_ms"],
                        "content": str(parsed["markdown_preview"]).strip(),
                        "reasoning_content": res["reasoning_content"],
                        "suggested_settlement": {
                            "profit_variance_reasons": clean_reasons,
                            "retrospective_notes": clean_notes,
                        },
                    }
            except Exception as exc:
                fallback_reason = str(exc)
        else:
            fallback_reason = ""

        note = (
            f"> 注：大模型暂不可用（{fallback_reason}），已由确定性规则引擎起草决算复盘初稿。"
            if fallback_reason
            else "> 注：以上复盘初稿由确定性规则引擎基于项目全周期数据汇编，点击「采纳并回填」可直接填入下方决算表单。"
        )
        md_preview = "\n".join(
            [
                f"### {p['name']} · 决算复盘摘要（初稿）",
                f"- **收支与毛利达成**：合同额 **{_fmt_wan(m['contract_amount'])}**，决算收入 **{_fmt_wan(final_rev)}**，决算成本 **{_fmt_wan(final_cost)}**，决算毛利 **{_fmt_wan(final_profit)}**（毛利率 **{final_margin}%** vs 控制线 {m['target_margin_rate']}%）。",
                f"- **主要偏差归因（附件 17）**：建议勾选 **{'、'.join(rule_reasons)}**；重点失控科目为「{m['top_overrun_category']}」，累计回款率 **{m['collection_rate_pct']}%**。",
                "- **流程改进建议**：强化立项基线评审与外协付款同回款联动约束，重大变更须在发生前完成审批留痕。",
                "",
                note,
            ]
        )
        return {
            "mode": "rule_fallback",
            "model": "deterministic-fallback",
            "latency_ms": 0,
            "fallback_reason": fallback_reason,
            "content": md_preview,
            "reasoning_content": "",
            "suggested_settlement": {
                "profit_variance_reasons": rule_reasons,
                "retrospective_notes": rule_notes,
            },
        }
