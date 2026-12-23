"""基于 4 层字段血缘底座的「AI 经营分析师」（真实 DeepSeek Function Calling，纯只读）。

设计原则：
1. 单一事实源：仅消费阶段 A 的 `get_lineage_fact_packet`、`get_lineage`、`simulate_impact`，
   严禁另起数据库查询或让模型自行编造口径。
2. 严禁伪造 LLM 回复：未配置真实 DEEPSEEK_API_KEY 时直接抛出 AIServiceError（HTTP 503）。
3. 只读安全：所有工具均只读，What-If 推演纯内存执行，绝不写库。
"""

from __future__ import annotations

from datetime import date
from typing import Any, Dict, List, Optional

from pmp.ai.client import AIServiceError, OpenAICompatibleClient
from pmp.application.pilot_service import PilotReconcileService


PILOT_ANALYST_TOOLS: List[Dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "get_lineage_fact_packet",
            "description": "获取指定视角（全周期 'all' 或具体 4 位年份如 '2026'）的标准化只读血缘事实包，包含部门核心指标、各项目 L0-L3 血缘摘要与缺失断点汇总。",
            "parameters": {
                "type": "object",
                "properties": {
                    "year": {
                        "type": "string",
                        "description": "统计视角：'all' 表示全周期，或 4 位年份如 '2026'、'2025'。",
                    },
                },
                "required": [],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "trace_lineage",
            "description": "向上溯源血缘证据链：project_id 为空时溯源部门级 KPI（如 total_contract/total_cost/total_received/total_net_advance/accepted_uncollected/overall_margin_pct/risk_exposure/year_total_cost/year_received/year_net_cashflow）的公式、口径与逐项目贡献；指定 project_id 时溯源单项目 L0→L1→L2→L3 链路。",
            "parameters": {
                "type": "object",
                "properties": {
                    "target": {
                        "type": "string",
                        "description": "部门指标名或单项目目标（如 'accepted_uncollected'、'total_net_advance'、'risk_exposure'、'diagnosis'）。",
                    },
                    "project_id": {
                        "type": "integer",
                        "description": "可选。指定时溯源该项目的 L0→L1→L2→L3 血缘链路；省略时溯源部门级指标。",
                    },
                    "year": {
                        "type": "string",
                        "description": "可选。统计视角（'all' 或 4 位年份），默认沿用当前分析视角。",
                    },
                },
                "required": ["target"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "simulate_what_if",
            "description": "纯内存假设试算（What-If，绝不写库）：假设修改某项目的一个或多个 L0 字段（万元口径），沿血缘重算单项目盈亏/评级翻转以及对部门净垫资、已验收未回款、高危项数与整体预测毛利率的级联影响。",
            "parameters": {
                "type": "object",
                "properties": {
                    "project_id": {
                        "type": "integer",
                        "description": "必填，目标项目 ID。",
                    },
                    "overrides": {
                        "type": "object",
                        "description": "假设修改的字段，支持 labor_wan / subcontract_wan / procurement_wan / etc_wan / received_wan / contract_wan / target_cost_wan（万元）以及 pilot_status。",
                    },
                    "year": {
                        "type": "string",
                        "description": "可选，统计视角（'all' 或 4 位年份）。",
                    },
                    "fiscal_year": {
                        "type": "string",
                        "description": "可选，指定覆写哪一年度的发生额（如 '2026'）。",
                    },
                },
                "required": ["project_id", "overrides"],
            },
        },
    },
]

_SYSTEM_PROMPT = """你是云安全部的「AI 经营分析师」，直接向部门负责人汇报。

【硬性纪律】
1. 单一事实源：你只能使用已提供的血缘事实包（LineageFactPacket）以及 3 个只读确定性工具（get_lineage_fact_packet / trace_lineage / simulate_what_if）返回的精确数据。严禁编造项目、甲方、负责人或金额，严禁自己心算替代工具计算。
2. 必须标注可点击血缘锚点：凡提及具体项目或部门核心指标时，务必使用以下 Markdown 链接格式，前端会将其渲染为可点击的血缘穿透按钮：
   - 穿透到单项目血缘抽屉：`[项目名称](lineage://project/<project_id>)`（例如 `[能源集团云原生安全防护体系](lineage://project/4)`）
   - 穿透到部门指标血缘抽屉：`[指标名称](lineage://kpi/<target>)`（target 取自 `total_contract`、`total_cost`、`total_received`、`total_net_advance`、`accepted_uncollected`、`overall_margin_pct`、`risk_exposure`、`year_total_cost`、`year_received`、`year_net_cashflow`）
3. 严守数据诚实：若项目存在缺失断点（如漏报人工、缺后续投入、未分年），必须明确指出断点对结论的影响，防止假盈利误导决策。
4. 量化推演：当用户提问假设场景，或你在经营归因报告中提出最关键的 1–2 个拍板动作（如催收大额已验收未回款、给漏报人工项目补齐人工）时，主动调用 `simulate_what_if` 获取精确的部门级联改善幅度。
5. 彻底去专业术语：面向业务领导，严禁使用 SPI、CPI、TCPI、BAC、PV、EV、EMV、ETC 等英文缩写，统一用业务大白话（预计亏损、已验收未回款、预计还要花、超期天数、卡点），结论先行、直接尖锐、带具体甲方/负责人/金额。"""


class PilotAIAnalyst:
    """基于阶段 A 血缘底座的真实 DeepSeek 经营分析师。"""

    def __init__(
        self,
        pilot: PilotReconcileService,
        client: Optional[OpenAICompatibleClient] = None,
    ) -> None:
        self.pilot = pilot
        self.client = client if client is not None else OpenAICompatibleClient()

    def status(self) -> Dict[str, Any]:
        cfg = self.client.config
        return {
            "enabled": bool(self.client.enabled),
            "provider": cfg.provider,
            "model": cfg.model,
            "message": (
                f"已就绪（{cfg.model}）"
                if self.client.enabled
                else "未配置真实 DEEPSEEK_API_KEY，请在项目根目录 .env 中配置后重启服务。"
            ),
        }

    def analyze(
        self,
        *,
        mode: str = "diagnosis",
        question: Optional[str] = None,
        year: Optional[str] = "all",
        as_of: Optional[date] = None,
    ) -> Dict[str, Any]:
        """执行深度经营归因报告（mode='diagnosis'）、四宫格过会汇报（mode='quadrant'）或自由追问（mode='qa'）。"""
        clean_mode = (mode or "diagnosis").strip().lower()
        if clean_mode not in ("diagnosis", "quadrant", "qa"):
            raise ValueError(f"不支持的分析模式：「{mode}」（仅支持 'diagnosis'、'quadrant' 或 'qa'）。")

        clean_question = (question or "").strip()
        if clean_mode == "qa" and not clean_question:
            raise ValueError("自由追问模式下请输入具体问题。")

        if not self.client.enabled:
            raise AIServiceError(
                "未配置真实 DeepSeek API Key（或地址非官方 api.deepseek.com），系统已禁止模拟 LLM，请在 .env 中配置 DEEPSEEK_API_KEY。"
            )

        ref_date = as_of or date.today()
        selected_year = self.pilot._normalize_query_year(year)

        # 预加载当前视角标准血缘事实包，作为唯一事实源基线
        fact_packet = self.pilot.get_lineage_fact_packet(year=selected_year, as_of=ref_date)

        simulations: List[Dict[str, Any]] = []
        tool_traces: List[Dict[str, Any]] = []

        def _tool_executor(fn_name: str, args: Dict[str, Any]) -> Any:
            if fn_name == "get_lineage_fact_packet":
                q_year = str(args.get("year") or selected_year)
                res = self.pilot.get_lineage_fact_packet(year=q_year, as_of=ref_date)
                tool_traces.append({
                    "tool": fn_name,
                    "args": {"year": q_year},
                    "summary": f"读取 {q_year} 视角血缘事实包（{res['portfolio_metrics']['project_count']} 项，{res['missing_breakpoints_summary']['total_count']} 处断点）",
                })
                return res

            if fn_name == "trace_lineage":
                target = str(args.get("target") or "").strip()
                pid = args.get("project_id")
                pid_int = int(pid) if pid is not None else None
                q_year = str(args.get("year") or selected_year)
                res = self.pilot.get_lineage(
                    target=target,
                    project_id=pid_int,
                    year=q_year,
                    as_of=ref_date,
                )
                if pid_int is not None:
                    summary = f"溯源项目「{res.get('project_name', pid_int)}」({target}) 血缘链路"
                else:
                    summary = f"溯源部门指标「{res.get('label', target)}」= {res.get('display_value', '')}"
                tool_traces.append({
                    "tool": fn_name,
                    "args": {"target": target, "project_id": pid_int, "year": q_year},
                    "summary": summary,
                })
                return res

            if fn_name == "simulate_what_if":
                pid_raw = args.get("project_id")
                if pid_raw is None:
                    raise ValueError("simulate_what_if 缺少必填参数 project_id")
                pid_int = int(pid_raw)
                overrides = args.get("overrides") if isinstance(args.get("overrides"), dict) else {}
                q_year = str(args.get("year") or selected_year)
                fy = args.get("fiscal_year")
                res = self.pilot.simulate_impact(
                    project_id=pid_int,
                    overrides=overrides,
                    year=q_year,
                    fiscal_year=str(fy) if fy else None,
                    as_of=ref_date,
                )
                simulations.append(res)
                tool_traces.append({
                    "tool": fn_name,
                    "args": {"project_id": pid_int, "overrides": overrides, "year": q_year},
                    "summary": f"假设试算「{res.get('project_name', pid_int)}」：{res.get('impact_summary', '')}",
                })
                return res

            raise ValueError(f"未知只读工具：{fn_name}")

        scope_label = f"{selected_year} 年度" if selected_year != "all" else "全周期"
        import json

        packet_json = json.dumps(fact_packet, ensure_ascii=False)
        if clean_mode == "diagnosis":
            user_prompt = (
                f"请基于以下云安全部【{scope_label}】标准血缘事实包（核算日 {ref_date.isoformat()}），"
                "生成一份可直接用于部门经营例会拍板的深度经营归因报告。\n\n"
                "要求结构紧凑、重点突出：\n"
                "1. **一页纸经营定性与核心矛盾**（结合跨项目、跨年度、甲方与负责人维度指出最痛的 2–3 个问题）；\n"
                "2. **Top 3 优先拍板动作**（每条带具体项目血缘链接、甲方、负责人、金额；并至少对最关键的 1–2 个动作调用 `simulate_what_if` 量化执行后的部门净垫资/高危项数改善）；\n"
                "3. **数据缺失断点与防假盈利核查清单**（点出缺人工/缺后续投入/未分年项目及核查底线）。\n\n"
                f"当前视角血缘事实包（JSON）：\n{packet_json}"
            )
        elif clean_mode == "quadrant":
            user_prompt = (
                f"请基于以下云安全部【{scope_label}】标准血缘事实包（核算日 {ref_date.isoformat()}），"
                "生成一份可直接投屏开周会/月会的【四宫格过会汇报】，严格按以下 4 个一级标题输出，每项 3–4 条精炼要点，全程禁用专业缩写，每条附可点击血缘链接：\n\n"
                "## ① 本期核心进展\n"
                "（整体盘子、回款与交付推进亮点，附 KPI 与项目血缘链接）\n\n"
                "## ② 偏差与卡点（附血缘证据）\n"
                "（红灯亏损/超期/垫资/缺数防假盈利核查清单，点名项目、甲方与负责人）\n\n"
                "## ③ 下期动作\n"
                "（具体到责任人和时间节点的收口与催收动作，对最关键 1–2 项调用 `simulate_what_if` 给出量化改善幅度）\n\n"
                "## ④ 需领导拍板/支持事项\n"
                "（直接聚焦需要管理层当场拍板的止血、补签协议、大额催收或跨部门协调事项）\n\n"
                f"当前视角血缘事实包（JSON）：\n{packet_json}"
            )
        else:
            user_prompt = (
                f"当前视角：【{scope_label}】（核算日 {ref_date.isoformat()}）。\n"
                f"部门负责人提问：{clean_question}\n\n"
                "请先结合下方血缘事实包，按需调用 `trace_lineage`、`get_lineage_fact_packet`（若需跨年对比）或 `simulate_what_if`（若涉及假设推演）核查精确口径后作答，"
                "并在正文中附带可点击的 `lineage://project/<id>` 与 `lineage://kpi/<target>` 血缘锚点。\n\n"
                f"当前视角血缘事实包（JSON）：\n{packet_json}"
            )

        messages = [
            {"role": "system", "content": _SYSTEM_PROMPT},
            {"role": "user", "content": user_prompt},
        ]

        llm_res = self.client.chat_with_tools(
            messages=messages,
            tools=PILOT_ANALYST_TOOLS,
            tool_executor=_tool_executor,
            temperature=0.2,
            max_rounds=5,
        )

        return {
            "mode": clean_mode,
            "question": clean_question,
            "selected_year": selected_year,
            "as_of": ref_date.isoformat(),
            "content": llm_res["content"],
            "reasoning_content": llm_res.get("reasoning_content") or "",
            "model": llm_res.get("model") or self.client.config.model,
            "latency_ms": llm_res.get("latency_ms") or 0,
            "usage": llm_res.get("usage") or {},
            "tool_calls_used": llm_res.get("tool_calls_used") or [],
            "tool_traces": tool_traces,
            "simulations": simulations,
            "fact_packet_summary": {
                "project_count": fact_packet["portfolio_metrics"]["project_count"],
                "missing_breakpoint_count": fact_packet["missing_breakpoints_summary"]["total_count"],
                "projects": [
                    {
                        "project_id": p["project_id"],
                        "name": p["name"],
                        "customer_name": p["customer_name"],
                        "owner": p["owner"],
                    }
                    for p in fact_packet["projects"]
                ],
            },
        }
