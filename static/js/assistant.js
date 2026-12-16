/** 右下角悬浮「AI 经营问数助手」（支持标准问数 + 自主多步深度调查流式进度） */

import { state } from "./state.js?v=5.3.0";
import { api, esc, renderTokenUsageHtml, toast } from "./api.js?v=5.3.0";
import { renderMarkdown } from "./markdown.js?v=5.3.0";
import { initChart } from "./charts/base.js?v=5.3.0";

const TOOL_LABELS = {
  get_dashboard: "全局驾驶舱 KPI",
  list_projects: "项目台账筛选",
  get_project_anomaly_panel: "单项目异常归因",
  get_project_detail: "单项目全量详情",
  get_overdue_and_loans_summary: "逾期与分包借款监控",
  list_timesheets: "工时审核记录",
  get_project_change_history: "跨期快照与变化复核",
  get_project_lifecycle: "全生命周期流程与凭据",
  get_profit_bridge: "双口径利润桥拆解",
  get_risk_impact_graph: "实体影响图与传导链",
  get_portfolio_correlations: "跨项目共性风险雷达",
  get_policy_rules: "制度规则与阈值口径",
  get_project_attribution_tree: "四维归因定位树",
  get_portfolio_forecast_sandbox: "30/60/90天恶化沙盘",
  get_program_group_consolidation: "项目群并表口径对照",
  get_project_ai_triage: "AI情境研判缓存",
  trace_ontology_skeleton: "沿流程骨架上下游追溯",
  inspect_rule_evidence: "穿透制度规则与字段证据",
  list_object_instances: "检索业务单据对象实例",
  list_risk_cases: "风险整改与复核台账",
  get_data_completeness: "18维经营数据完整性评分",
  find_budget_masking_projects: "预算调整掩盖超支排查",
  find_acceptance_at_risk_projects: "延期及缺失凭据验收风险排查",
  get_semantic_catalog: "业务语义与数据字典",
  calculate_project_metrics: "确定性口径核算引擎",
  query_sql_readonly: "台账明细下钻",
  query_cypher_readonly: "跨项目关联追溯",
  get_source_evidence: "原始单据与凭据溯源",
  search_policy: "管理制度条款检索",
  render_analysis: "结构化图表与路径渲染",
  deterministic_rules: "规则口径核算",
};

const SKELETON_TOOLS = new Set([
  "trace_ontology_skeleton",
  "inspect_rule_evidence",
  "list_object_instances",
  "query_cypher_readonly",
]);

const GLOBAL_QUICK_QUESTIONS = [
  "哪些项目最值得我今天关注？",
  "有哪些回款已经达到督办条件？",
  "哪些整改已完成但经营风险依然存在？",
  "哪些项目存在通过调整预算掩盖超支的可能？",
  "哪些项目发生了成本，但缺少立项依据？",
  "为什么项目经理说赚钱，财务却说亏损？",
  "哪些项目可能无法按期验收？",
  "哪些问题需要公司领导协调？",
];

const INVESTIGATE_QUICK_QUESTIONS = [
  "为什么软件技术类项目利润率偏低或出现超支？请顺着成本明细、人工工时、变更与回款逐层深挖",
  "找出持续新增成本投入但回款一直没有改善的项目，排查成本结构、交付卡点与付款节点",
  "对比各分支机构的毛利与逾期回款情况，排查是否存在共性超支科目或同客户集中风险",
  "排查全公司通过调高目标成本基线掩盖超支的项目，核对原始基线与变更审批依据",
];

let quickBoxEl = null;
let scopeHintEl = null;
let askHandler = null;
let currentMode = "standard";

function bindInternalLinks(container) {
  container.querySelectorAll(".md-internal-link").forEach((a) => {
    a.addEventListener("click", (e) => {
      const href = a.getAttribute("href");
      if (href && href.startsWith("#/")) {
        e.preventDefault();
        window.location.hash = href;
      }
    });
  });
}

export function refreshAIAssistantContext() {
  if (!quickBoxEl) return;
  let questions = currentMode === "investigate" ? INVESTIGATE_QUICK_QUESTIONS : GLOBAL_QUICK_QUESTIONS;
  let hint =
    currentMode === "investigate"
      ? "深度调查模式 · 自动组合核算口径、台账下钻与关联追溯"
      : "全局只读查询 · 所有数字可溯源";

  if (state.currentView === "detail" && state.selectedProjectId) {
    const hit = (state.projectsCache || []).find((x) => x.project.id === Number(state.selectedProjectId));
    if (hit) {
      const name = hit.project.name;
      if (currentMode === "investigate") {
        hint = `深度调查聚焦「${name}」· 支持跨表与关联溯源`;
        questions = [
          `深度调查「${name}」为何成本变化或回款滞后？逐层核查流水、工时、变更与验收凭据`,
          `核查「${name}」近三个月成本构成与回款进度是否匹配，排查未入账或待核销差异`,
          `沿流程与制度条款排查「${name}」当前卡点的上游根因与下游影响`,
        ];
      } else {
        hint = `当前聚焦「${name}」· 也支持跨项目问数`;
        questions = [
          `沿流程骨架追溯「${name}」当前卡点与上游缺失凭据，并列出具体字段证据`,
          `核查「${name}」触发了哪些制度规则，为什么触发？`,
          `用大白话总结「${name}」目前最紧迫的 2 个经营问题和责任人`,
          `「${name}」较上期有哪些关键变化？`,
        ];
      }
    }
  }

  if (scopeHintEl) scopeHintEl.textContent = hint;
  const openWbBtn = document.getElementById("btn-ai-open-workbench");
  if (openWbBtn) {
    const inProject = state.currentView === "detail" && Boolean(state.selectedProjectId);
    openWbBtn.textContent = inProject ? "单项目宽屏分析" : "深度工作台";
  }
  quickBoxEl.innerHTML = questions
    .map((q) => `<button type="button" class="ai-chip" data-quick-q="${esc(q)}">${esc(q)}</button>`)
    .join("");
  quickBoxEl.querySelectorAll("[data-quick-q]").forEach((btn) => {
    btn.addEventListener("click", () => askHandler && askHandler(btn.dataset.quickQ));
  });
}

export function initAIAssistant() {
  const fab = document.getElementById("btn-ai-assistant-fab");
  const panel = document.getElementById("panel-ai-assistant");
  const closeBtn = document.getElementById("btn-close-ai-assistant");
  const clearBtn = document.getElementById("btn-clear-ai-assistant");
  const stopBtn = document.getElementById("btn-stop-ai-assistant");
  const msgBox = document.getElementById("ai-assistant-messages");
  const quickBox = document.getElementById("ai-assistant-quick");
  const form = document.getElementById("form-ai-assistant");
  const input = document.getElementById("ai-assistant-input");
  const sendBtn = document.getElementById("btn-send-ai-assistant");
  const modeBtns = panel ? Array.from(panel.querySelectorAll("[data-ai-mode]")) : [];
  scopeHintEl = document.getElementById("ai-assistant-scope-hint");
  quickBoxEl = quickBox;

  if (!panel) return;

  const history = [];
  let activeAbort = null;
  let currentInvestigationId = "";

  const setBusy = (busy, cancellable = false) => {
    sendBtn.disabled = busy;
    if (stopBtn) stopBtn.classList.toggle("hidden", !(busy && cancellable));
  };

  const renderWelcome = () => {
    const desc =
      currentMode === "investigate"
        ? "已切换至<strong>深度调查模式</strong>。系统将结合核验口径与跨表台账自动排查异常原因，并附带可核验的证据链。"
        : "你好！我是<strong>经营问数助手</strong>。你可以直接询问项目超支、逾期回款、分包借款或分支机构对比，所有结论均基于已核验台账数据。";
    msgBox.innerHTML = `
      <div class="ai-msg ai-msg-bot">
        <div class="md-body"><p>${desc}</p></div>
      </div>
    `;
  };

  renderWelcome();

  modeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.dataset.aiMode || "standard";
      if (next === currentMode) return;
      if (activeAbort) {
        activeAbort.abort();
        activeAbort = null;
      }
      currentMode = next;
      modeBtns.forEach((b) => {
        const active = b.dataset.aiMode === currentMode;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-selected", active ? "true" : "false");
      });
      input.placeholder =
        currentMode === "investigate"
          ? "输入开放式经营问题，例如：为什么软件类项目利润偏低？"
          : "例如：哪些项目逾期超过 3 个月？";
      refreshAIAssistantContext();
      if (!history.length) renderWelcome();
    });
  });

  const toggle = (forceOpen) => {
    const shouldOpen = typeof forceOpen === "boolean" ? forceOpen : panel.classList.contains("hidden");
    panel.classList.toggle("hidden", !shouldOpen);
    if (shouldOpen) {
      refreshAIAssistantContext();
      input.focus();
    }
  };

  const topbarOpenBtn = document.getElementById("btn-open-ai-assistant");
  const openWbBtn = document.getElementById("btn-ai-open-workbench");
  const briefingBtn = document.getElementById("btn-open-ai-briefing");
  fab?.addEventListener("click", () => toggle());
  topbarOpenBtn?.addEventListener("click", () => toggle());
  briefingBtn?.addEventListener("click", () => toggle(false));
  openWbBtn?.addEventListener("click", () => {
    toggle(false);
    if (state.currentView === "detail" && state.selectedProjectId) {
      window.location.hash = `#/projects/${state.selectedProjectId}/ai_analysis`;
    } else {
      window.location.hash = "#/ai_workbench/investigate";
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.altKey && !e.metaKey && !e.ctrlKey && e.key.toLowerCase() === "a") {
      e.preventDefault();
      toggle();
    }
  });
  closeBtn.addEventListener("click", () => toggle(false));
  if (stopBtn) {
    stopBtn.addEventListener("click", () => {
      if (currentInvestigationId) {
        fetch(`/api/ai/investigate/${encodeURIComponent(currentInvestigationId)}/stop`, { method: "POST" }).catch(() => {});
      }
      if (activeAbort) {
        activeAbort.abort();
        activeAbort = null;
      }
    });
  }
  clearBtn.addEventListener("click", () => {
    if (activeAbort) {
      activeAbort.abort();
      activeAbort = null;
    }
    history.length = 0;
    if (quickBox) quickBox.classList.remove("hidden");
    renderWelcome();
    toast("已清空对话记录", "info");
  });

  const appendUser = (text) => {
    if (quickBox) quickBox.classList.add("hidden");
    const div = document.createElement("div");
    div.className = "ai-msg ai-msg-user";
    div.textContent = text;
    msgBox.appendChild(div);
    msgBox.scrollTop = msgBox.scrollHeight;
  };

  const askStandard = async (q) => {
    setBusy(true);
    const loadingEl = document.createElement("div");
    loadingEl.className = "ai-msg ai-msg-bot";
    loadingEl.innerHTML = `<span class="muted">正在调用后端只读确定性接口查询并分析...</span>`;
    msgBox.appendChild(loadingEl);
    msgBox.scrollTop = msgBox.scrollHeight;

    try {
      const res = await api("/api/ai/ask", {
        method: "POST",
        body: JSON.stringify({ question: q, history }),
      });

      history.push({ role: "user", content: q });
      history.push({ role: "assistant", content: res.content });
      if (history.length > 10) history.splice(0, history.length - 10);

      const isRuleMode = res.mode === "deterministic_rules";
      const modeLabel = isRuleMode ? `规则口径核算` : `AI 经营分析`;
      const modeCls = isRuleMode ? "badge-蓝" : "badge-ok";
      const latencyHtml = res.latency_ms > 0 ? `<span class="muted">${(res.latency_ms / 1000).toFixed(1)}s</span>` : "";
      const rawTools = res.tool_calls_used || [];
      const toolsHtml = rawTools.length
        ? `<div class="ai-tool-tags">${rawTools
            .map((t) => {
              const label = TOOL_LABELS[t] || t;
              const prefix = SKELETON_TOOLS.has(t) ? "骨架核查：" : "数据源：";
              const style = SKELETON_TOOLS.has(t)
                ? ' style="border-color:var(--primary, #155eef); color:var(--primary, #155eef); font-weight:600;"'
                : "";
              return `<span class="ai-tool-tag"${style}>${prefix}${esc(label)}</span>`;
            })
            .join("")}</div>`
        : "";
      const reasoningHtml = res.reasoning_content
        ? `<details class="ai-reasoning" style="margin:6px 0;"><summary>查看推理过程</summary><div class="ai-reasoning-text">${esc(res.reasoning_content)}</div></details>`
        : "";

      loadingEl.innerHTML = `
        <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap; margin-bottom:6px;">
          <span class="badge ${modeCls}">${modeLabel}</span>
          ${latencyHtml}
        </div>
        ${toolsHtml}
        ${reasoningHtml}
        <div class="md-body">${renderMarkdown(res.content)}</div>
        ${renderTokenUsageHtml(res.usage, { mode: res.mode || "", latencyMs: res.latency_ms || 0 })}
      `;
      bindInternalLinks(loadingEl);
    } catch (err) {
      loadingEl.innerHTML = `
        <div class="banner banner-red" style="margin:0;">
          <div>
            <strong>AI 经营问数暂时不可用</strong>，请稍后重试或前往对应页面查看台账数据。
            <details style="margin-top:6px; font-size:12px;"><summary style="cursor:pointer;">查看技术诊断信息</summary><div style="margin-top:4px; word-break:break-all;">${esc(err.message)}</div></details>
          </div>
        </div>`;
    } finally {
      setBusy(false);
      msgBox.scrollTop = msgBox.scrollHeight;
      input.focus();
    }
  };

  const askInvestigate = async (q, opts = {}) => {
    const scopeOverride = opts.scopeOverride || null;
    setBusy(true, true);
    const controller = new AbortController();
    activeAbort = controller;

    const botEl = document.createElement("div");
    botEl.className = "ai-msg ai-msg-bot";
    botEl.innerHTML = `
      <div class="ai-inv-head">
        <span class="badge badge-蓝" data-inv-badge>深度调查启动中...</span>
        <span class="muted" data-inv-meta></span>
      </div>
      <div class="hidden" data-inv-notice></div>
      <div class="ai-inv-timeline" data-inv-steps></div>
      <details class="ai-reasoning hidden" data-inv-reasoning style="margin:6px 0;">
        <summary>查看模型思考过程</summary>
        <div class="ai-reasoning-text" data-inv-reasoning-text></div>
      </details>
      <div class="md-body" data-inv-body></div>
      <div class="hidden" data-inv-charts style="margin-top:8px;"></div>
      <div class="hidden" data-inv-verify style="margin-top:8px;"></div>
      <div class="hidden" data-inv-actions style="margin-top:8px; display:flex; gap:6px; flex-wrap:wrap;"></div>
      <div class="hidden muted" data-inv-tokens style="margin-top:8px;padding-top:6px;border-top:1px solid #e2e8f0;font-size:11.5px;"></div>
      <div data-inv-token-footer></div>
    `;
    msgBox.appendChild(botEl);
    msgBox.scrollTop = msgBox.scrollHeight;

    const badgeEl = botEl.querySelector("[data-inv-badge]");
    const metaEl = botEl.querySelector("[data-inv-meta]");
    const noticeEl = botEl.querySelector("[data-inv-notice]");
    const stepsEl = botEl.querySelector("[data-inv-steps]");
    const reasoningBox = botEl.querySelector("[data-inv-reasoning]");
    const reasoningTextEl = botEl.querySelector("[data-inv-reasoning-text]");
    const bodyEl = botEl.querySelector("[data-inv-body]");
    const chartsEl = botEl.querySelector("[data-inv-charts]");
    const verifyEl = botEl.querySelector("[data-inv-verify]");
    const actionsEl = botEl.querySelector("[data-inv-actions]");
    const tokensEl = botEl.querySelector("[data-inv-tokens]");
    const tokenFooterEl = botEl.querySelector("[data-inv-token-footer]");

    let fullContent = "";
    let fullReasoning = "";
    let verifyPayload = null;
    const pendingCallEls = [];

    const appendStepRow = (icon, text, cls, auditHtml = "") => {
      const row = document.createElement("div");
      row.className = `ai-inv-step ${cls || ""}`;
      row.innerHTML = `
        <div class="ai-inv-step-line">
          <span class="ai-inv-icon">${icon}</span>
          <span class="ai-inv-text">${esc(text)}</span>
        </div>
        ${auditHtml}
      `;
      stepsEl.appendChild(row);
      msgBox.scrollTop = msgBox.scrollHeight;
      return row;
    };

    try {
      const resp = await fetch("/api/ai/investigate/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, history, max_rounds: 12, scope_override: scopeOverride }),
        signal: controller.signal,
      });
      if (!resp.ok || !resp.body) {
        const errText = await resp.text();
        let msg = errText || `HTTP ${resp.status}`;
        try {
          const parsed = JSON.parse(errText);
          if (parsed && (parsed.detail || parsed.message)) msg = String(parsed.detail || parsed.message);
        } catch {
          // keep raw text
        }
        throw new Error(msg);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";

      const handleEvent = (ev) => {
        if (!ev || !ev.type) return;
        if (ev.type === "meta") {
          currentInvestigationId = ev.investigation_id || "";
          const isRule = ev.mode === "deterministic_rules" || ev.mode === "preflight";
          badgeEl.className = `badge ${isRule ? "badge-蓝" : "badge-ok"}`;
          badgeEl.textContent =
            ev.mode === "preflight"
              ? "数据预检（0 次模型调用）"
              : isRule
                ? "规则口径核算（离线）"
                : `深度调查 · ${ev.model || "DeepSeek"}`;
          metaEl.textContent = ev.max_llm_calls != null ? `上限 ${ev.max_llm_calls} 次模型调用` : `上限 ${ev.max_rounds || 12} 轮`;
          if (ev.offline_notice) {
            noticeEl.className = "banner banner-orange";
            noticeEl.style.margin = "6px 0";
            noticeEl.textContent = ev.offline_notice;
          }
        } else if (ev.type === "preflight" && ev.preflight) {
          const pf = ev.preflight;
          appendStepRow("◎", `范围预检：${pf.scope_label || "全部项目"} · 匹配 ${pf.matched_project_count ?? 0}/${pf.authorized_total_projects ?? 0} 个项目`, "is-ok");
        } else if (ev.type === "plan" && ev.plan) {
          appendStepRow("☰", `查询计划：${ev.plan.step_count || 0} 步（${ev.plan.answer_style || "report"}）`, "is-ok");
        } else if (ev.type === "supplement") {
          appendStepRow("↻", `针对性补查：${ev.reason || ev.conflict_or_gap || "补充关键证据"}`, "is-warn");
        } else if (ev.type === "step_start") {
          const batchTxt = ev.batch ? `批次 ${ev.batch} · ` : "";
          metaEl.textContent = `${batchTxt}第 ${ev.round}/${ev.max_rounds} 阶段执行中...`;
        } else if (ev.type === "warning" && ev.message) {
          appendStepRow("!", ev.message, "is-warn");
        } else if (ev.type === "tool_call") {
          const label = TOOL_LABELS[ev.tool] || ev.tool;
          const desc = ev.reason ? `${label}：${ev.reason}` : `正在调用 ${label}...`;
          const queryCode = ev.arguments?.sql || ev.arguments?.cypher || "";
          const auditHtml = queryCode
            ? `<details class="ai-inv-audit"><summary>查看只读查询语句</summary><pre>${esc(queryCode)}</pre></details>`
            : "";
          const row = appendStepRow("…", desc, "is-running", auditHtml);
          pendingCallEls.push(row);
        } else if (ev.type === "tool_result") {
          const ok = ev.ok !== false;
          const ms = typeof ev.elapsed_ms === "number" ? ` (${ev.elapsed_ms}ms)` : "";
          const evTag = ev.evidence_id ? `[${ev.evidence_id}] ` : "";
          const text = `${evTag}${ev.summary || TOOL_LABELS[ev.tool] || ev.tool}${ms}`;
          const prev = pendingCallEls.shift();
          if (prev) {
            prev.classList.remove("is-running");
            prev.classList.add(ok ? "is-ok" : "is-warn");
            const ic = prev.querySelector(".ai-inv-icon");
            const tx = prev.querySelector(".ai-inv-text");
            if (ic) ic.textContent = ok ? "✓" : "!";
            if (tx) tx.textContent = text;
          } else {
            appendStepRow(ok ? "✓" : "!", text, ok ? "is-ok" : "is-warn");
          }
        } else if (ev.type === "reasoning" && ev.delta) {
          fullReasoning += (fullReasoning ? "\n\n" : "") + ev.delta;
          reasoningBox.classList.remove("hidden");
          reasoningTextEl.textContent = fullReasoning;
        } else if (ev.type === "content" && ev.delta) {
          fullContent += ev.delta;
          bodyEl.innerHTML = renderMarkdown(fullContent);
          bindInternalLinks(bodyEl);
          msgBox.scrollTop = msgBox.scrollHeight;
        } else if (ev.type === "verification") {
          verifyPayload = ev;
          const stLabel = ev.status === "verified" ? "后端已核验" : ev.status === "conflict" ? "存在证据冲突" : "部分结论已降级为待核实";
          const stCls = ev.status === "verified" ? "badge-ok" : ev.status === "conflict" ? "badge-红" : "badge-橙";
          const reasons = (ev.downgrade_reasons || []).map((r) => `<li>${esc(r)}</li>`).join("");
          verifyEl.className = "";
          verifyEl.innerHTML = `
            <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
              <span class="badge ${stCls}">${stLabel}</span>
              <span class="muted" style="font-size:11.5px;">证据 ${ev.evidence_count || 0} 条 · 图谱路径 ${ev.graph_path_count || 0} 条</span>
            </div>
            ${reasons ? `<ul style="margin:4px 0 0 16px;font-size:11.5px;color:#b45309;">${reasons}</ul>` : ""}
          `;
        } else if (ev.type === "error") {
          appendStepRow("✕", `调查异常：${ev.message || "未知错误"}`, "is-err");
        } else if (ev.type === "done") {
          currentInvestigationId = "";
          const usage = ev.usage_stats || {};
          const sec = ev.latency_ms ? `${(ev.latency_ms / 1000).toFixed(1)}s` : "";
          const callTxt = usage.llm_calls != null ? `${usage.llm_calls} 次调用` : (ev.rounds_used ? `${ev.rounds_used} 轮` : "");
          const tokTxt = usage.total_tokens != null ? `${usage.total_tokens} tok` : (usage.llm_calls ? "用量未知" : "");
          const costTxt = usage.estimated_cost_cny != null ? `¥${Number(usage.estimated_cost_cny).toFixed(4)}` : (usage.llm_calls ? "费用未知" : "");
          const lim = ev.early_stop_reason ? ` · 收敛(${ev.early_stop_reason})` : (ev.hit_round_limit ? " · 达轮次上限收敛" : "");
          metaEl.textContent = [callTxt, tokTxt, costTxt, sec].filter(Boolean).join(" · ") + lim;

          if (tokensEl && usage.llm_calls !== undefined) {
            const totalTok = usage.total_tokens != null
              ? usage.total_tokens
              : (usage.known_total_tokens != null ? `${usage.known_total_tokens}（部分）` : "未知");
            const inTok = usage.prompt_tokens != null ? usage.prompt_tokens : "未知";
            const outTok = usage.completion_tokens != null ? usage.completion_tokens : "未知";
            tokensEl.className = "muted";
            tokensEl.textContent = `已用 Token 数量：${totalTok}（输入 ${inTok} / 输出 ${outTok}） · 模型调用 ${usage.llm_calls} 次`;
          } else if (tokenFooterEl) {
            tokenFooterEl.innerHTML = renderTokenUsageHtml(ev.usage, {
              mode: ev.mode || "",
              latencyMs: ev.latency_ms || 0,
              rounds: ev.rounds_used || 0,
            });
          }

          const charts = ev.charts || [];
          if (charts.length) {
            chartsEl.className = "";
            chartsEl.innerHTML = charts
              .map((ch, idx) => `<div id="inv-chart-${Date.now()}-${idx}" style="width:100%;height:240px;margin-top:8px;"></div>`)
              .join("");
            chartsEl.querySelectorAll("div[id^='inv-chart-']").forEach((div, idx) => {
              if (charts[idx]?.echarts_option) initChart(div.id, charts[idx].echarts_option);
            });
          }

          if (fullContent) {
            const altExpand = (ev.alternative_actions || []).find((a) => a.action === "expand_to_all_projects");
            actionsEl.className = "";
            actionsEl.innerHTML = `
              ${altExpand ? `<button type="button" class="btn btn-primary btn-xs" data-expand-all>${esc(altExpand.label || "改看全部项目")}</button>` : ""}
              <button type="button" class="btn btn-secondary btn-xs" data-save-rep>保存为报告</button>
              ${(ev.graph_paths || []).length ? `<button type="button" class="btn btn-ghost btn-xs" data-view-gp>在图谱中查看路径</button>` : ""}
            `;
            actionsEl.querySelector("[data-expand-all]")?.addEventListener("click", () => {
              askInvestigate(q, { scopeOverride: "all" });
            });
            actionsEl.querySelector("[data-save-rep]")?.addEventListener("click", async (e) => {
              const btn = e.currentTarget;
              btn.disabled = true;
              try {
                const saved = await api("/api/ai/reports", {
                  method: "POST",
                  body: JSON.stringify({
                    title: q.slice(0, 60),
                    question: q,
                    data_revision: ev.source_revision || 0,
                    source_fingerprint: ev.source_fingerprint || "",
                    mode: ev.mode || "llm",
                    model: ev.model || "",
                    early_stop_reason: ev.early_stop_reason || "",
                    markdown_content: fullContent,
                    verification: verifyPayload || ev.verification || {},
                    charts: ev.charts || [],
                    graph_paths: ev.graph_paths || [],
                    round_logs: ev.round_logs || [],
                    evidence_index: ev.evidence_index || [],
                    usage_stats: ev.usage_stats || {},
                    scope_preflight: ev.scope_preflight || {},
                    supplement_reason: ev.supplement_reason || "",
                    coverage_summary: ev.coverage_summary || {},
                  }),
                });
                toast(`报告已保存（${saved.report_key}）`);
                btn.textContent = "已保存";
              } catch (err) {
                toast(`保存失败：${err.message}`, "err");
                btn.disabled = false;
              }
            });
            actionsEl.querySelector("[data-view-gp]")?.addEventListener("click", () => {
              state.highlightedGraphPath = (ev.graph_paths || [])[0] || null;
              const pid = (ev.evidence_index || []).flatMap((x) => x.project_ids || [])[0];
              if (pid) state.entityGraphProjectId = pid;
              window.location.hash = "#/graph";
            });
          }
        }
      };

      const processChunks = (chunks) => {
        for (const chunk of chunks) {
          for (const line of chunk.split("\n")) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;
            const jsonStr = trimmed.slice(5).trim();
            if (!jsonStr || jsonStr === "[DONE]") continue;
            try {
              handleEvent(JSON.parse(jsonStr));
            } catch {
              // ignore malformed SSE chunk
            }
          }
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop() || "";
        processChunks(parts);
      }
      buffer += decoder.decode();
      if (buffer.trim()) {
        processChunks(buffer.split("\n\n"));
      }

      if (fullContent) {
        history.push({ role: "user", content: q });
        history.push({ role: "assistant", content: fullContent });
        if (history.length > 10) history.splice(0, history.length - 10);
      }
    } catch (err) {
      if (err.name === "AbortError") {
        appendStepRow("■", "已手动停止本次深度调查", "is-warn");
      } else {
        bodyEl.innerHTML = `
          <div class="banner banner-red" style="margin:6px 0 0;">
            <div>
              <strong>深度调查执行失败</strong>：${esc(err.message)}
            </div>
          </div>`;
      }
    } finally {
      if (activeAbort === controller) activeAbort = null;
      setBusy(false);
      msgBox.scrollTop = msgBox.scrollHeight;
      input.focus();
    }
  };

  const ask = async (question) => {
    if (sendBtn.disabled) return;
    const q = String(question || "").trim();
    if (!q) return;
    appendUser(q);
    input.value = "";
    if (currentMode === "investigate") {
      await askInvestigate(q);
    } else {
      await askStandard(q);
    }
  };

  askHandler = ask;
  refreshAIAssistantContext();

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    ask(input.value);
  });
}
