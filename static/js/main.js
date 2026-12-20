/**
 * 极简 3 页前端入口：「盘账总览」、「AI 经营分析」与「在线盘账 / 导表」。
 */

import { toast } from "./api.js?v=5.3.0";
import { renderPilotAI } from "./views/pilot_ai.js?v=5.6.0";
import { initPilotDetailDrawer, renderPilotOverview } from "./views/pilot_overview.js?v=5.6.0";
import { renderPilotSheet } from "./views/pilot_sheet.js?v=5.5.0";

const PAGE_TITLES = {
  pilot_overview: "盘账总览",
  pilot_ai: "AI 经营分析",
  pilot_sheet: "在线盘账 / 导表",
};

let currentView = "pilot_overview";
let suppressHash = false;

function viewFromHash(rawHash) {
  const clean = String(rawHash || "").replace(/^#\/?/, "").trim().toLowerCase();
  if (clean.startsWith("sheet") || clean.startsWith("pilot_sheet") || clean.startsWith("import")) {
    return "pilot_sheet";
  }
  if (clean.startsWith("ai") || clean.startsWith("pilot_ai") || clean.startsWith("analyst")) {
    return "pilot_ai";
  }
  return "pilot_overview";
}

function hashForView(view) {
  if (view === "pilot_sheet") return "#/sheet";
  if (view === "pilot_ai") return "#/ai";
  return "#/overview";
}

export function switchView(viewName, { skipHash = false } = {}) {
  const target =
    viewName === "pilot_sheet"
      ? "pilot_sheet"
      : viewName === "pilot_ai"
        ? "pilot_ai"
        : "pilot_overview";
  currentView = target;

  document.querySelectorAll(".view-section").forEach((sec) => {
    sec.classList.toggle("active", sec.id === `view-${target}`);
  });
  document.querySelectorAll(".nav-item[data-view]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === target);
  });

  const titleEl = document.getElementById("page-title");
  if (titleEl) titleEl.textContent = PAGE_TITLES[target] || "盘账总览";

  if (!skipHash) {
    const nextHash = hashForView(target);
    if (window.location.hash !== nextHash) {
      suppressHash = true;
      window.location.hash = nextHash;
      setTimeout(() => {
        suppressHash = false;
      }, 0);
    }
  }

  renderCurrentView();
}

export async function renderCurrentView() {
  try {
    if (currentView === "pilot_sheet") {
      await renderPilotSheet(switchView);
    } else if (currentView === "pilot_ai") {
      await renderPilotAI(switchView);
    } else {
      await renderPilotOverview(switchView);
    }
  } catch (err) {
    toast(err.message || "页面加载失败", "err");
  }
}

function boot() {
  initPilotDetailDrawer();

  document.querySelectorAll(".nav-item[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => {
      switchView(btn.dataset.view);
    });
  });

  document.getElementById("btn-refresh")?.addEventListener("click", () => {
    renderCurrentView();
    toast("数据已刷新", "info");
  });

  window.addEventListener("hashchange", () => {
    if (suppressHash) return;
    switchView(viewFromHash(window.location.hash), { skipHash: true });
  });

  switchView(viewFromHash(window.location.hash));
}

boot();
