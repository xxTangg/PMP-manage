/** 右下角悬浮「AI 经营问数助手」（上下文感知 + 后端只读 Tool Calling，所有数字可溯源） */

import { state } from "./state.js?v=3.9.0-pmap";
import { api, esc, toast } from "./api.js?v=3.9.0-pmap";
import { renderMarkdown } from "./markdown.js?v=3.9.0-pmap";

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
};

const SKELETON_TOOLS = new Set([
  "trace_ontology_skeleton",
  "inspect_rule_evidence",
  "list_object_instances",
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

let quickBoxEl = null;
let scopeHintEl = null;
let askHandler = null;

export function refreshAIAssistantContext() {
  if (!quickBoxEl) return;
  let questions = GLOBAL_QUICK_QUESTIONS;
  let hint = "全局只读查询 · 所有数字可溯源";

  if (state.currentView === "detail" && state.selectedProjectId) {
    const hit = (state.projectsCache || []).find((x) => x.project.id === Number(state.selectedProjectId));
    if (hit) {
      const name = hit.project.name;
      hint = `当前聚焦「${name}」· 也支持跨项目问数`;
      questions = [
        `沿流程骨架追溯「${name}」当前卡点与上游缺失凭据，并列出具体字段证据`,
        `核查「${name}」触发了哪些制度规则，为什么触发？`,
        `用大白话总结「${name}」目前最紧迫的 2 个经营问题和责任人`,
        `「${name}」较上期有哪些关键变化？`,
      ];
    }
  }

  if (scopeHintEl) scopeHintEl.textContent = hint;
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
  const msgBox = document.getElementById("ai-assistant-messages");
  const quickBox = document.getElementById("ai-assistant-quick");
  const form = document.getElementById("form-ai-assistant");
  const input = document.getElementById("ai-assistant-input");
  const sendBtn = document.getElementById("btn-send-ai-assistant");
  scopeHintEl = document.getElementById("ai-assistant-scope-hint");
  quickBoxEl = quickBox;

  if (!fab || !panel) return;

  const history = [];

  const renderWelcome = () => {
    msgBox.innerHTML = `
      <div class="ai-msg ai-msg-bot">
        <div class="md-body">
          <p>你好！我是<strong>经营问数助手</strong>（只读查询模式）。你可以直接询问项目超支、逾期回款、分包借款红线或分支机构对比，所有数字均来自后端确定性规则引擎。</p>
        </div>
      </div>
    `;
  };

  renderWelcome();

  const toggle = (forceOpen) => {
    const shouldOpen = typeof forceOpen === "boolean" ? forceOpen : panel.classList.contains("hidden");
    panel.classList.toggle("hidden", !shouldOpen);
    if (shouldOpen) {
      refreshAIAssistantContext();
      input.focus();
    }
  };

  fab.addEventListener("click", () => toggle());
  closeBtn.addEventListener("click", () => toggle(false));
  clearBtn.addEventListener("click", () => {
    history.length = 0;
    renderWelcome();
    toast("已清空对话记录", "info");
  });

  const appendUser = (text) => {
    const div = document.createElement("div");
    div.className = "ai-msg ai-msg-user";
    div.textContent = text;
    msgBox.appendChild(div);
    msgBox.scrollTop = msgBox.scrollHeight;
  };

  const ask = async (question) => {
    const q = String(question || "").trim();
    if (!q) return;
    appendUser(q);
    input.value = "";
    sendBtn.disabled = true;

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
      const modeLabel = isRuleMode ? `确定性规则引擎` : `DeepSeek · ${esc(res.model)}`;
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
      `;
      loadingEl.querySelectorAll(".md-internal-link").forEach((a) => {
        a.addEventListener("click", (e) => {
          const href = a.getAttribute("href");
          if (href && href.startsWith("#/")) {
            e.preventDefault();
            window.location.hash = href;
          }
        });
      });
    } catch (err) {
      loadingEl.innerHTML = `
        <div class="banner banner-red" style="margin:0;">
          <div>
            <strong>AI 经营问数暂时不可用</strong>，请稍后重试或前往对应工作台查看确定性数据。
            <details style="margin-top:6px; font-size:12px;"><summary style="cursor:pointer;">查看技术诊断信息</summary><div style="margin-top:4px; word-break:break-all;">${esc(err.message)}</div></details>
          </div>
        </div>`;
    } finally {
      sendBtn.disabled = false;
      msgBox.scrollTop = msgBox.scrollHeight;
      input.focus();
    }
  };

  askHandler = ask;
  refreshAIAssistantContext();

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    ask(input.value);
  });
}
