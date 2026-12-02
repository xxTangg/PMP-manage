/** 前端入口引导：路由切换与视图调度 */

import { state, VIEW_META } from "./state.js?v=2.3.0";
import { api, refreshProjectsCache, toast } from "./api.js?v=2.3.0";
import { initAnomalyDrawer } from "./anomaly_drawer.js?v=2.3.0";
import { initAIAssistant } from "./assistant.js?v=2.3.0";
import { setupAIBriefingModal, setupNewProjectModal } from "./modals.js?v=2.3.0";
import { renderDashboard } from "./views/dashboard.js?v=2.3.0";
import { renderImportsView } from "./views/imports.js?v=2.3.0";
import { renderProjectsList } from "./views/projects.js?v=2.3.0";
import { renderProjectDetail } from "./views/detail.js?v=2.3.0";
import { renderTimesheetView } from "./views/timesheet.js?v=2.3.0";
import { renderSettlementView } from "./views/settlement.js?v=2.3.0";
import { renderGovernanceView } from "./views/governance.js?v=2.3.0";

export function switchView(viewName, projectId) {
  state.currentView = viewName;
  if (projectId) state.selectedProjectId = Number(projectId);

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === viewName);
  });
  document.querySelectorAll(".view-section").forEach((sec) => {
    sec.classList.toggle("active", sec.id === "view-" + viewName);
  });
  const meta = VIEW_META[viewName] || ["", ""];
  document.getElementById("page-title").textContent = meta[0];
  document.getElementById("page-subtitle").textContent = meta[1];

  renderCurrentView();
}

export async function renderCurrentView() {
  try {
    if (state.currentView === "dashboard") await renderDashboard(switchView);
    else if (state.currentView === "imports") await renderImportsView(switchView);
    else if (state.currentView === "projects") await renderProjectsList(switchView);
    else if (state.currentView === "detail") await renderProjectDetail(switchView);
    else if (state.currentView === "timesheet") await renderTimesheetView();
    else if (state.currentView === "settlement") await renderSettlementView();
    else if (state.currentView === "governance") await renderGovernanceView();
  } catch (err) {
    toast(err.message, "err");
  }
}

async function boot() {
  state.meta = await api("/api/meta");
  const badge = document.getElementById("sidebar-rule-badge");
  if (badge && state.meta && state.meta.rule_version) {
    badge.textContent = `规则引擎 v${state.meta.rule_version}`;
  }

  // 操作人身份持久化与桌面/窄屏双向同步
  const deskOp = document.getElementById("global-operator");
  const mobOp = document.getElementById("mobile-operator");
  const savedOp = localStorage.getItem("pmp_operator");
  if (savedOp) {
    if (deskOp) deskOp.value = savedOp;
    if (mobOp) mobOp.value = savedOp;
  }
  const syncOp = (src, other) => {
    if (!src) return;
    src.addEventListener("input", () => {
      const val = src.value;
      if (other) other.value = val;
      if (val.trim()) localStorage.setItem("pmp_operator", val.trim());
    });
  };
  syncOp(deskOp, mobOp);
  syncOp(mobOp, deskOp);

  setupNewProjectModal((pid) => switchView("detail", pid));
  setupAIBriefingModal();
  initAIAssistant();
  initAnomalyDrawer({
    navigateToDetail: (pid) => switchView("detail", pid),
    afterMutate: () => renderCurrentView(),
  });

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });
  const gotoImpBtn = document.getElementById("btn-goto-imports");
  if (gotoImpBtn) gotoImpBtn.addEventListener("click", () => switchView("imports"));

  document.getElementById("btn-refresh").addEventListener("click", () => {
    renderCurrentView();
    toast("数据已刷新", "info");
  });

  await refreshProjectsCache();
  await renderDashboard(switchView);
}

boot().catch((err) => {
  console.error("[PMP boot error]", err);
  toast("初始化失败：" + err.message, "err");
});
