/** API 请求封装、金额/文本格式化与通用 UI 辅助 */

import { state } from "./state.js?v=2.3.0";

export function getOperator() {
  const el = document.getElementById("global-operator");
  return (el && el.value.trim()) || "钱总 / 项目管理部";
}

export function toWan(val) {
  return Number((Number(val || 0) / 10000).toFixed(2));
}

export function fmtMoney(val) {
  const num = Number(val || 0);
  const sign = num < 0 ? "-" : "";
  const abs = Math.abs(num);
  if (abs >= 10000) {
    return `${sign}¥${(abs / 10000).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}万`;
  }
  return `${sign}¥${abs.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function fmtFullMoney(val) {
  const num = Number(val || 0);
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
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.remove(), 4600);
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
  const res = await api("/api/projects");
  state.projectsCache = res.items;
  return res.items;
}
