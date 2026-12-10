/** 右下角悬浮「AI 经营问数助手」（基于后端只读 Tool Calling，严禁编造数字） */

import { api, esc, toast } from "./api.js?v=3.3.0-ontology";
import { renderMarkdown } from "./markdown.js?v=3.3.0-ontology";

const TOOL_LABELS = {
  get_dashboard: "全局驾驶舱 KPI",
  list_projects: "项目台账筛选",
  get_project_anomaly_panel: "单项目异常归因",
  get_project_detail: "单项目全量详情",
  get_overdue_and_loans_summary: "逾期与分包借款监控",
  list_timesheets: "工时审核记录",
  get_project_change_history: "跨期快照与变化复核",
  get_policy_rules: "制度规则与阈值口径",
};

const QUICK_QUESTIONS = [
  "哪些项目逾期超过 3 个月？",
  "成本超支最严重的前 5 个项目是谁？",
  "有哪些分包借款临近或超过 90 天红线？",
  "对比各分支机构的经营健康度与逾期总额",
];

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

  if (!fab || !panel) return;

  const history = [];

  const renderWelcome = () => {
    msgBox.innerHTML = `
      <div class="ai-msg ai-msg-bot">
        <div class="md-body">
          <p>你好！我是<strong>经营问数助手</strong>（只读查询模式）。你可以直接用自然语言询问项目超支、逾期回款、分包借款 90 天红线或分支机构对比，所有数字均来自后端确定性规则引擎。</p>
        </div>
      </div>
    `;
  };

  quickBox.innerHTML = QUICK_QUESTIONS.map(
    (q) => `<button type="button" class="ai-chip" data-quick-q="${esc(q)}">${esc(q)}</button>`
  ).join("");
  renderWelcome();

  const toggle = (forceOpen) => {
    const shouldOpen = typeof forceOpen === "boolean" ? forceOpen : panel.classList.contains("hidden");
    panel.classList.toggle("hidden", !shouldOpen);
    if (shouldOpen) input.focus();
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

      const modeLabel = `DeepSeek · ${esc(res.model)}`;
      const modeCls = "badge-ok";
      const latencyHtml = res.latency_ms > 0 ? `<span class="muted">${(res.latency_ms / 1000).toFixed(1)}s</span>` : "";
      const tools = (res.tool_calls_used || []).map((t) => TOOL_LABELS[t] || t);
      const toolsHtml = tools.length
        ? `<div class="ai-tool-tags">${tools.map((t) => `<span class="ai-tool-tag">数据源：${esc(t)}</span>`).join("")}</div>`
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

  quickBox.querySelectorAll("[data-quick-q]").forEach((btn) => {
    btn.addEventListener("click", () => ask(btn.dataset.quickQ));
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    ask(input.value);
  });
}
