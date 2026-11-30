"""AI 场景编排：经营简报与单项目异常整改建议（未配置模型 Key 时自动降级为确定性规则版摘要）。"""

from __future__ import annotations

import json
from typing import Any, Dict

from pmp.ai.client import OpenAICompatibleClient
from pmp.ai.prompts import ANOMALY_ADVICE_SYSTEM, EXECUTIVE_BRIEFING_SYSTEM
from pmp.ai.tools import AIToolRegistry
from pmp.application.analytics_query import AnalyticsQuery


def _fmt_wan(val: float) -> str:
    return f"¥{val / 10000:,.2f}万"


class AIWorkflows:
    """AI 业务编排入口（外挂在 AnalyticsQuery 之上，零侵入核心规则）。"""

    def __init__(self, queries: AnalyticsQuery, client: OpenAICompatibleClient | None = None) -> None:
        self.queries = queries
        self.client = client or OpenAICompatibleClient()
        self.tools = AIToolRegistry(queries)

    def get_status(self) -> Dict[str, Any]:
        return {
            "enabled": self.client.enabled,
            "model": self.client.config.model if self.client.enabled else "deterministic-fallback",
            "mode": "llm" if self.client.enabled else "rule_fallback",
            "tool_count": len(self.tools.tool_schemas()),
            "hint": "已连接外部/内网大模型" if self.client.enabled else "未配置 AI_BASE_URL / AI_API_KEY，当前使用确定性规则模板生成简报预览。",
        }

    def generate_executive_briefing(self) -> Dict[str, Any]:
        dash = self.queries.get_dashboard()
        k = dash["kpi"]
        top_risks = dash["high_risk_projects"][:3]
        top_overdue = dash["overdue_projects"][:3]

        if self.client.enabled:
            payload = {"kpi": k, "top_risks": top_risks, "top_overdue": top_overdue}
            text = self.client.chat(
                EXECUTIVE_BRIEFING_SYSTEM,
                "以下为后端确定性规则引擎实时计算的经营数据，请生成给钱总的经营风险简报：\n"
                + json.dumps(payload, ensure_ascii=False),
            )
            return {"mode": "llm", "model": self.client.config.model, "content": text}

        # 未配置大模型时的确定性降级简报（确保离线零依赖场景同样可用）
        risk_lines = [
            f"- **{p['name']}**（{p['project_manager']} / {p['branch']}）：{p['overall_alert_level']}灯，EAC 预计超支 {p['eac_overrun_pct']:+.1f}%（{_fmt_wan(p['eac_variance'])}），主要失控项为「{p['top_overrun_category']}」，逾期回款 {_fmt_wan(p['overdue_amount'])}。"
            for p in top_risks
        ]
        overdue_lines = [
            f"- **{p['name']}**（{p['project_manager']}）：逾期 {_fmt_wan(p['overdue_amount'])}（最长 {p['max_overdue_months']} 个月），触发「{p['supervision_level']}」。"
            for p in top_overdue
        ]
        content = "\n".join(
            [
                "### 一、全局经营与资金态势",
                f"当前在管项目 **{k['total_projects']}** 个，健康度 **{k['health_rate_pct']}%**（红灯 {k['red_count']} / 橙灯 {k['orange_count']}）。",
                f"在管合同总额 {_fmt_wan(k['total_contract_amount'])}，预计完工总成本 (EAC) {_fmt_wan(k['total_eac_cost'])}（目标基线 {_fmt_wan(k['total_target_cost'])}）。",
                f"资金口径：累计回款 {_fmt_wan(k['total_received_amount'])}，累计现金支出 {_fmt_wan(k['total_cash_outflow'])}，净现金流 **{_fmt_wan(k['total_net_cash_flow'])}**，回款逾期总额 **{_fmt_wan(k['total_overdue_amount'])}**。",
                "",
                "### 二、头号高风险项目 Top 3",
                *(risk_lines or ["- 当前无红橙预警项目。"]),
                "",
                "### 三、回款督办重点",
                *(overdue_lines or ["- 当前无逾期超过 1 个月的回款项目。"]),
                "",
                "> 注：当前未配置 `AI_BASE_URL` / `AI_API_KEY`，以上内容由确定性规则引擎直接汇编；配置模型环境变量后将自动切换为大模型深度归因简报。",
            ]
        )
        return {"mode": "rule_fallback", "model": "deterministic-fallback", "content": content}

    def generate_anomaly_advice(self, project_id: int) -> Dict[str, Any]:
        panel = self.queries.get_project_anomaly_panel(project_id)
        if self.client.enabled:
            text = self.client.chat(
                ANOMALY_ADVICE_SYSTEM,
                "以下为该项目的确定性异常归因数据，请输出整改建议草案：\n" + json.dumps(panel, ensure_ascii=False),
            )
            return {"mode": "llm", "model": self.client.config.model, "content": text}

        p = panel["project"]
        d = panel["diagnosis"]
        actions = []
        if d["eac_overrun_pct"] > 5:
            actions.append(f"1）成本止血：立即冻结「{d['top_overrun_category']}」非必要支出，复核剩余完工预算 ETC（{_fmt_wan(d['etc_cost'])}）并评估补充协议可行性。")
        if d["total_overdue_amount"] > 0:
            actions.append(f"2）回款督办：针对逾期 {_fmt_wan(d['total_overdue_amount'])}（{d['supervision_level']}），由 {p['project_manager']} 联合商务/法务明确本周回款时间表。")
        if d["delay_ratio_pct"] >= 25:
            actions.append(f"3）进度纠偏：当前工期滞后 +{d['delay_ratio_pct']}%，建议重排关键路径里程碑并周报跟踪。")
        if not actions:
            actions.append("当前各项核心指标受控，建议保持常规周度工时审核与回款跟踪。")

        content = (
            f"【{p['name']} · 规则版整改建议草案】\n"
            + "\n".join(actions)
            + "\n（如需大模型深度生成个性化督办函与根因分析，请在 Docker 环境变量中配置 AI_BASE_URL 与 AI_API_KEY。）"
        )
        return {"mode": "rule_fallback", "model": "deterministic-fallback", "content": content}
