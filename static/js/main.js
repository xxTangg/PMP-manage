/** 前端入口引导：路由切换、全局 ⌘K 项目速查、实时风险角标与快捷键支持 */

import { selectWorkflow, state, VIEW_META } from "./state.js?v=3.3.0-ontology";
import { alertBadge, api, esc, refreshProjectsCache, toast } from "./api.js?v=3.3.0-ontology";
import { initAnomalyDrawer, openAnomalyDrawer } from "./anomaly_drawer.js?v=3.3.0-ontology";
import { initAIAssistant } from "./assistant.js?v=3.3.0-ontology";
import { setupAIBriefingModal, setupNewProjectModal } from "./modals.js?v=3.3.0-ontology";
import { renderDashboard } from "./views/dashboard.js?v=3.3.0-ontology";
import { renderImportsView } from "./views/imports.js?v=3.3.0-ontology";
import { renderProjectsList } from "./views/projects.js?v=3.3.0-ontology";
import { renderProjectDetail } from "./views/detail.js?v=3.3.0-ontology";
import { renderImpactGraphView } from "./views/impact_graph.js?v=3.3.0-ontology";
import { renderTimesheetView } from "./views/timesheet.js?v=3.3.0-ontology";
import { renderSettlementView } from "./views/settlement.js?v=3.3.0-ontology";
import { renderGovernanceView } from "./views/governance.js?v=3.3.0-ontology";

VIEW_META.impact = ["关联诊断", "看清公司共性漏洞，查明单项目卡点与责任人"];

export function updateSidebarBadges() {
  const items = state.projectsCache || [];
  const highRisk = items.filter((x) => {
    const lvl = x.metrics && x.metrics.overall_alert_level;
    return lvl === "红" || lvl === "橙";
  }).length;
  const riskEl = document.getElementById("nav-badge-risk");
  const totalEl = document.getElementById("nav-badge-total");
  if (riskEl) {
    riskEl.textContent = String(highRisk);
    riskEl.style.display = highRisk > 0 ? "inline-block" : "none";
  }
  if (totalEl) {
    totalEl.textContent = String(items.length);
    totalEl.style.display = items.length > 0 ? "inline-block" : "none";
  }
}

export function switchView(viewName, projectId) {
  state.currentView = viewName;
  if (viewName === "impact") {
    state.impactTab = projectId ? "project" : "portfolio";
  }
  if (projectId && Number(projectId) !== state.selectedProjectId) {
    if (state.workflowSelection.projectId !== Number(projectId)) selectWorkflow(Number(projectId));
    state.selectedProjectId = Number(projectId);
  }

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === viewName);
  });
  document.querySelectorAll(".view-section").forEach((sec) => {
    sec.classList.toggle("active", sec.id === "view-" + viewName);
  });
  const meta = VIEW_META[viewName] || ["", ""];
  document.getElementById("page-title").textContent = meta[0];
  const subtitle = document.getElementById("page-subtitle");
  subtitle.hidden = viewName === "dashboard" || viewName === "detail";
  subtitle.textContent = meta[1];
  document.getElementById("btn-goto-imports").hidden = viewName === "detail";
  document.getElementById("btn-open-ai-briefing").hidden = viewName === "detail";

  renderCurrentView();
}

export async function renderCurrentView() {
  try {
    if (state.currentView === "dashboard") await renderDashboard(switchView);
    else if (state.currentView === "imports") await renderImportsView(switchView);
    else if (state.currentView === "projects") await renderProjectsList(switchView);
    else if (state.currentView === "detail") await renderProjectDetail(switchView);
    else if (state.currentView === "impact") await renderImpactGraphView(switchView);
    else if (state.currentView === "timesheet") await renderTimesheetView();
    else if (state.currentView === "settlement") await renderSettlementView();
    else if (state.currentView === "governance") await renderGovernanceView();
    updateSidebarBadges();
  } catch (err) {
    toast(err.message, "err");
  }
}

function setupGlobalSearchAndShortcuts() {
  const input = document.getElementById("global-project-search");
  const dropdown = document.getElementById("global-search-dropdown");
  if (!input || !dropdown) return;

  const hideDropdown = () => dropdown.classList.add("hidden");

  const renderMatches = (query) => {
    const q = (query || "").trim().toLowerCase();
    const list = (state.projectsCache || []).filter((item) => {
      if (!q) return true;
      const p = item.project;
      return (
        String(p.name || "").toLowerCase().includes(q) ||
        String(p.project_code || "").toLowerCase().includes(q) ||
        String(p.project_manager || "").toLowerCase().includes(q) ||
        String(p.branch || "").toLowerCase().includes(q)
      );
    }).slice(0, 8);

    if (!list.length) {
      dropdown.innerHTML = `<div class="empty-state" style="padding:16px 10px;">未找到匹配项目</div>`;
    } else {
      dropdown.innerHTML = list.map((item) => {
        const p = item.project;
        const m = item.metrics;
        return `
          <div class="global-search-item" role="option" data-gs-pid="${p.id}">
            <div class="global-search-item-main">
              <div class="global-search-item-title">${esc(p.name)}</div>
              <div class="global-search-item-sub">${esc(p.project_code || "待编号")} · ${esc(p.project_manager)} · ${esc(p.branch)}</div>
            </div>
            <div style="display:flex; align-items:center; gap:6px; flex-shrink:0;">
              ${alertBadge(m.overall_alert_level)}
              <button type="button" class="btn btn-ghost btn-sm" data-gs-anom="${p.id}" style="padding:2px 6px;">依据</button>
            </div>
          </div>
        `;
      }).join("");

      dropdown.querySelectorAll("[data-gs-pid]").forEach((row) => {
        row.addEventListener("click", () => {
          const pid = Number(row.dataset.gsPid);
          input.value = "";
          hideDropdown();
          state.detailTab = "overview";
          switchView("detail", pid);
        });
      });
      dropdown.querySelectorAll("[data-gs-anom]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const pid = Number(btn.dataset.gsAnom);
          hideDropdown();
          openAnomalyDrawer(pid);
        });
      });
    }
    dropdown.classList.remove("hidden");
  };

  input.addEventListener("focus", () => renderMatches(input.value));
  input.addEventListener("input", () => renderMatches(input.value));

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".global-search-wrap")) hideDropdown();
  });

  // ⌘K / Ctrl+K 全局速查；Esc 关闭抽屉、弹窗与下拉
  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      input.focus();
      input.select();
      renderMatches(input.value);
      return;
    }
    if (e.key === "Escape") {
      if (!dropdown.classList.contains("hidden")) {
        hideDropdown();
        input.blur();
        return;
      }
      const drawer = document.getElementById("drawer-anomaly");
      if (drawer && !drawer.classList.contains("hidden")) {
        drawer.classList.add("hidden");
        return;
      }
      ["modal-ai-briefing", "modal-new-project"].forEach((mid) => {
        const m = document.getElementById(mid);
        if (m && !m.classList.contains("hidden")) m.classList.add("hidden");
      });
      const aiPanel = document.getElementById("panel-ai-assistant");
      if (aiPanel && !aiPanel.classList.contains("hidden")) aiPanel.classList.add("hidden");
    }
  });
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
  setupGlobalSearchAndShortcuts();

  document.querySelectorAll(".nav-item[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });
  const gotoImpBtn = document.getElementById("btn-goto-imports");
  if (gotoImpBtn) gotoImpBtn.addEventListener("click", () => switchView("imports"));

  document.getElementById("btn-refresh").addEventListener("click", async () => {
    state.impactPortfolioCache = null;
    await refreshProjectsCache();
    renderCurrentView();
    toast("数据已刷新", "info");
  });

  await refreshProjectsCache();
  updateSidebarBadges();
  await renderDashboard(switchView);
}

boot().catch((err) => {
  console.error("[PMP boot error]", err);
  toast("初始化失败：" + err.message, "err");
});
