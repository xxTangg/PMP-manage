/** API 请求封装、金额/文本格式化与通用 UI 辅助 */

import { state } from "./state.js?v=3.9.0-pmap";

export function getOperator() {
  const el = document.getElementById("global-operator");
  const mob = document.getElementById("mobile-operator");
  const saved = typeof localStorage !== "undefined" ? localStorage.getItem("pmp_operator") : "";
  return (el && el.value.trim()) || (mob && mob.value.trim()) || (saved && saved.trim()) || "钱总 / 项目管理部";
}

export function toWan(val) {
  if (val === null || val === undefined || val === "") return null;
  const num = Number(val);
  if (Number.isNaN(num)) return null;
  return Number((num / 10000).toFixed(2));
}

export function fmtMoney(val) {
  if (val === null || val === undefined || val === "") return "—";
  const num = Number(val);
  if (Number.isNaN(num)) return "—";
  const sign = num < 0 ? "-" : "";
  const abs = Math.abs(num);
  if (abs >= 10000) {
    return `${sign}¥${(abs / 10000).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}万`;
  }
  return `${sign}¥${abs.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function fmtFullMoney(val) {
  if (val === null || val === undefined || val === "") return "—";
  const num = Number(val);
  if (Number.isNaN(num)) return "—";
  const sign = num < 0 ? "-" : "";
  const abs = Math.abs(num);
  return `${sign}¥${abs.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function esc(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function shortName(name, maxLen) {
  const s = String(name || "");
  return s.length > maxLen ? s.slice(0, maxLen) + "…" : s;
}

export function alertBadge(level, extraText) {
  const base = level === "未评估" ? "未评估" : `${level}灯`;
  const txt = extraText ? `${base} · ${extraText}` : base;
  return `<span class="badge badge-${esc(level)}">${esc(txt)}</span>`;
}

export function toast(msg, type = "ok") {
  const box = document.getElementById("toast-container");
  const el = document.createElement("div");
  el.className = "toast " + (type === "err" ? "toast-err" : type === "info" ? "toast-info" : "toast-ok");
  el.style.display = "flex";
  el.style.alignItems = "center";
  el.style.gap = "10px";
  const span = document.createElement("span");
  span.textContent = msg;
  span.style.flex = "1";
  el.appendChild(span);
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.textContent = "✕";
  closeBtn.style.cssText = "background:none;border:none;color:inherit;cursor:pointer;font-size:14px;padding:0 2px;opacity:0.85;";
  closeBtn.onclick = () => el.remove();
  el.appendChild(closeBtn);
  box.appendChild(el);
  if (type !== "err") {
    setTimeout(() => el.remove(), 4600);
  }
}

/** 统一高危/不可逆操作二次确认弹窗 */
export function confirmAction({
  title = "请确认操作",
  message = "",
  details = [],
  confirmText = "确认执行",
  cancelText = "取消",
  danger = false,
} = {}) {
  return new Promise((resolve) => {
    let modal = document.getElementById("modal-global-confirm");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "modal-global-confirm";
      modal.className = "modal hidden";
      modal.innerHTML = `
        <div class="modal-backdrop"></div>
        <div class="modal-card" style="max-width:480px;">
          <div class="modal-header">
            <h3 id="confirm-modal-title" style="margin:0;"></h3>
            <button type="button" class="icon-btn" id="confirm-modal-x">✕</button>
          </div>
          <div class="modal-body" style="padding:16px 20px;">
            <p id="confirm-modal-msg" style="margin:0 0 10px; line-height:1.6;"></p>
            <ul id="confirm-modal-details" style="margin:0; padding-left:18px; color:var(--text-secondary); font-size:13px; line-height:1.6;"></ul>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" id="confirm-modal-cancel"></button>
            <button type="button" class="btn" id="confirm-modal-ok"></button>
          </div>
        </div>
      `;
      document.body.appendChild(modal);
    }

    document.getElementById("confirm-modal-title").textContent = title;
    document.getElementById("confirm-modal-msg").textContent = message;
    const ul = document.getElementById("confirm-modal-details");
    ul.innerHTML = (details || []).map((d) => `<li>${esc(d)}</li>`).join("");
    ul.style.display = details && details.length ? "block" : "none";

    const okBtn = document.getElementById("confirm-modal-ok");
    const cancelBtn = document.getElementById("confirm-modal-cancel");
    const xBtn = document.getElementById("confirm-modal-x");
    const backdrop = modal.querySelector(".modal-backdrop");
    okBtn.textContent = confirmText;
    okBtn.className = danger ? "btn btn-danger" : "btn btn-primary";
    cancelBtn.textContent = cancelText;

    const cleanup = (val) => {
      modal.classList.add("hidden");
      document.removeEventListener("keydown", onKey);
      okBtn.onclick = null;
      cancelBtn.onclick = null;
      xBtn.onclick = null;
      backdrop.onclick = null;
      resolve(val);
    };
    const onKey = (e) => {
      if (e.key === "Escape") cleanup(false);
    };

    okBtn.onclick = () => cleanup(true);
    cancelBtn.onclick = () => cleanup(false);
    xBtn.onclick = () => cleanup(false);
    backdrop.onclick = () => cleanup(false);
    document.addEventListener("keydown", onKey);
    modal.classList.remove("hidden");
    okBtn.focus();
  });
}

export async function api(path, options = {}) {
  const headers = Object.assign({ "Content-Type": "application/json" }, options.headers || {});
  const resp = await fetch(path, Object.assign({}, options, { headers }));
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.error || data.detail || `请求失败 (${resp.status})`);
  }
  return data;
}

export async function refreshProjectsCache() {
  const qs = state.asOfDate ? `?as_of=${encodeURIComponent(state.asOfDate)}` : "";
  const res = await api(`/api/projects${qs}`);
  state.projectsCache = res.items;
  return res.items;
}

/** 运行态本体规则编译治理 API 封装 */
export const ontologyRulesApi = {
  getCatalog: () => api("/api/ontology-rules/catalog"),
  listStatuses: () => api("/api/ontology-rules/status"),
  getContext: (ruleId, objectId = "") =>
    api(`/api/ontology-rules/${encodeURIComponent(ruleId)}/context${objectId ? `?object_id=${encodeURIComponent(objectId)}` : ""}`),
  compileDraft: (ruleId, payload = {}) =>
    api(`/api/ontology-rules/${encodeURIComponent(ruleId)}/compile-draft`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  dryRun: (ruleId, payload) =>
    api(`/api/ontology-rules/${encodeURIComponent(ruleId)}/dry-run`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  activate: (ruleId, payload) =>
    api(`/api/ontology-rules/${encodeURIComponent(ruleId)}/activate`, {
      method: "POST",
      body: JSON.stringify({ operator: getOperator(), ...payload }),
    }),
  disable: (ruleId, payload = {}) =>
    api(`/api/ontology-rules/${encodeURIComponent(ruleId)}/disable`, {
      method: "POST",
      body: JSON.stringify({ operator: getOperator(), ...payload }),
    }),
};

/** 统一渲染 AI 回复底部的 Token 耗费统计栏 */
export function renderTokenUsageHtml(usage, { mode = "", latencyMs = 0, rounds = 0 } = {}) {
  const u = usage && typeof usage === "object" ? usage : {};
  const total = Number(u.total_tokens || 0);
  const prompt = Number(u.prompt_tokens || 0);
  const completion = Number(u.completion_tokens || 0);
  const cacheHit = Number(u.prompt_cache_hit_tokens || 0);
  const llmCalls = Number(u.llm_calls || 0);

  if (total <= 0) {
    if (mode === "deterministic_rules") {
      const sec = latencyMs > 0 ? ` · 耗时 ${(latencyMs / 1000).toFixed(1)}s` : "";
      return `
        <div class="ai-token-footer" style="margin-top:10px;padding-top:7px;border-top:1px solid #eef2f6;display:flex;flex-wrap:wrap;gap:10px;align-items:center;font-size:11.5px;color:#64748b;">
          <span>数据来源：规则口径核算${sec}</span>
        </div>
      `;
    }
    return "";
  }

  const parts = [];
  if (prompt > 0 || completion > 0) {
    parts.push(`输入 ${prompt.toLocaleString()} / 输出 ${completion.toLocaleString()}`);
  }
  if (cacheHit > 0) {
    const pct = prompt > 0 ? Math.round((cacheHit / prompt) * 100) : 0;
    parts.push(`<span style="color:#059669;">缓存命中 ${cacheHit.toLocaleString()}${pct > 0 ? ` (${pct}%)` : ""}</span>`);
  }
  if (llmCalls > 0) {
    parts.push(`模型调用 ${llmCalls} 次`);
  }
  if (rounds > 0) {
    parts.push(`${rounds} 轮`);
  }
  if (latencyMs > 0) {
    parts.push(`耗时 ${(latencyMs / 1000).toFixed(1)}s`);
  }

  return `
    <div class="ai-token-footer" style="margin-top:10px;padding-top:7px;border-top:1px solid #eef2f6;display:flex;flex-wrap:wrap;gap:10px;align-items:center;font-size:11.5px;color:#64748b;">
      <span class="muted">计算资源：${total.toLocaleString()} tokens</span>
      ${parts.map((p) => `<span>${p}</span>`).join(`<span style="color:#cbd5e1;">·</span>`)}
    </div>
  `;
}
