/**
 * 敏捷 5 入口前端主路由（00 管理层驾驶舱 / 01 立项与合同盘 / 02 进度与卡点打卡 / 03 成本与回款台账 / 04 AI 四宫格与追问）
 */

import { toast } from "./api.js?v=5.3.0";
import { renderPilotAI } from "./views/pilot_ai.js?v=6.0.0";
import { initPilotDetailDrawer, renderPilotOverview } from "./views/pilot_overview.js?v=6.0.0";
import { renderPilotSheet } from "./views/pilot_sheet.js?v=6.0.0";

const PAGE_TITLES = {
  pilot_overview: "管理层驾驶舱",
  sheet_base: "01 · 立项与合同盘",
  sheet_progress: "02 · 进度与卡点打卡",
  sheet_finance: "03 · 成本与回款台账",
  pilot_ai: "04 · AI 四宫格与追问",
};

const SHEET_VIEW_MAP = {
  sheet_base: "base",
  sheet_progress: "progress",
  sheet_finance: "finance",
};

let currentView = "pilot_overview";
let suppressHash = false;

function normalizeView(viewName) {
  if (viewName === "pilot_sheet") return "sheet_base";
  if (viewName in PAGE_TITLES) return viewName;
  return "pilot_overview";
}

function viewFromHash(rawHash) {
  const clean = String(rawHash || "").replace(/^#\/?/, "").trim().toLowerCase();
  if (clean.startsWith("base") || clean.startsWith("sheet_base") || clean.startsWith("sheet") || clean.startsWith("pilot_sheet") || clean.startsWith("import")) {
    return "sheet_base";
  }
  if (clean.startsWith("progress") || clean.startsWith("sheet_progress")) {
    return "sheet_progress";
  }
  if (clean.startsWith("finance") || clean.startsWith("sheet_finance")) {
    return "sheet_finance";
  }
  if (clean.startsWith("ai") || clean.startsWith("pilot_ai") || clean.startsWith("analyst")) {
    return "pilot_ai";
  }
  return "pilot_overview";
}

function hashForView(view) {
  if (view === "sheet_base") return "#/base";
  if (view === "sheet_progress") return "#/progress";
  if (view === "sheet_finance") return "#/finance";
  if (view === "pilot_ai") return "#/ai";
  return "#/overview";
}

function sectionIdForView(view) {
  if (view in SHEET_VIEW_MAP) return "view-pilot_sheet";
  if (view === "pilot_ai") return "view-pilot_ai";
  return "view-pilot_overview";
}

export function switchView(viewName, { skipHash = false } = {}) {
  const target = normalizeView(viewName);
  currentView = target;

  const targetSectionId = sectionIdForView(target);
  document.querySelectorAll(".view-section").forEach((sec) => {
    sec.classList.toggle("active", sec.id === targetSectionId);
  });
  document.querySelectorAll(".nav-item[data-view]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === target);
  });

  const titleEl = document.getElementById("page-title");
  if (titleEl) titleEl.textContent = PAGE_TITLES[target] || "管理层驾驶舱";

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
    if (currentView in SHEET_VIEW_MAP) {
      await renderPilotSheet(switchView, SHEET_VIEW_MAP[currentView]);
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
