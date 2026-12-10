/** 前端入口引导：Hash 路由、上下文返回栈、全局 ⌘K 项目速查与实时风险角标 */

import { selectWorkflow, state, VIEW_META } from "./state.js?v=3.3.0-ontology";
import { alertBadge, api, esc, refreshProjectsCache, toast } from "./api.js?v=3.3.0-ontology";
import { initAnomalyDrawer, openAnomalyDrawer } from "./anomaly_drawer.js?v=3.3.0-ontology";
import { initAIAssistant, refreshAIAssistantContext } from "./assistant.js?v=3.3.0-ontology";
import { setupAIBriefingModal, setupNewProjectModal } from "./modals.js?v=3.3.0-ontology";
import { renderDashboard } from "./views/dashboard.js?v=3.3.0-ontology";
import { renderImportsView } from "./views/imports.js?v=3.3.0-ontology";
import { renderProjectsList } from "./views/projects.js?v=3.3.0-ontology";
import { renderProjectDetail } from "./views/detail.js?v=3.3.0-ontology";
import { renderImpactGraphView } from "./views/impact_graph.js?v=3.3.0-ontology";
import { renderGovernanceView } from "./views/governance.js?v=3.3.0-ontology";

const GLOBAL_VIEWS = new Set(["dashboard", "projects", "impact", "governance"]);
const VALID_DETAIL_TABS = new Set(["overview", "attribution", "rectification", "changes", "settlement"]);
const VALID_IMPORT_TABS = new Set(["grid", "upload", "timesheet"]);

let suppressHashSync = false;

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

function buildHashForState() {
  if (state.currentView === "detail" && state.selectedProjectId) {
    return `#/projects/${state.selectedProjectId}/${state.detailTab || "overview"}`;
  }
  if (state.currentView === "imports") {
    return `#/imports/${state.importsSubTab || "grid"}`;
  }
  return `#/${state.currentView || "dashboard"}`;
}

function syncHash() {
  const nextHash = buildHashForState();
  if (window.location.hash !== nextHash) {
    suppressHashSync = true;
    window.location.hash = nextHash;
    setTimeout(() => {
      suppressHashSync = false;
    }, 0);
  }
}

function parseHashRoute(rawHash) {
  const clean = String(rawHash || "").replace(/^#\/?/, "").trim();
  if (!clean) return { view: "dashboard" };
  const parts = clean.split("/").filter(Boolean);
  if (parts[0] === "projects" && parts[1] && /^\d+$/.test(parts[1])) {
    const tab = VALID_DETAIL_TABS.has(parts[2]) ? parts[2] : "overview";
    return { view: "detail", projectId: Number(parts[1]), detailTab: tab };
  }
  if (parts[0] === "imports") {
    const sub = VALID_IMPORT_TABS.has(parts[1]) ? parts[1] : "grid";
    return { view: "imports", importsSubTab: sub };
  }
  if (GLOBAL_VIEWS.has(parts[0])) {
    return { view: parts[0] };
  }
  return { view: "dashboard" };
}

function updateTopbarBackButton() {
  const btn = document.getElementById("topbar-back-btn");
  const label = document.getElementById("topbar-back-label");
  if (!btn || !label) return;
  if (GLOBAL_VIEWS.has(state.currentView)) {
    btn.classList.add("hidden");
    return;
  }
  const ctx = state.returnContext || { view: "dashboard", label: "经营驾驶舱" };
  label.textContent = `返回${ctx.label}`;
  btn.classList.remove("hidden");
}

function defaultLabelForView(viewName, projectId) {
  if (viewName === "detail") {
    const hit = (state.projectsCache || []).find((x) => x.project.id === Number(projectId));
    return hit ? `「${hit.project.name}」` : "项目工作区";
  }
  return (VIEW_META[viewName] && VIEW_META[viewName][0]) || "经营驾驶舱";
}

export function switchView(viewName, projectId, opts = {}) {
  // 兼容旧视图别名：决算收编至项目工作区 Tab 5，工时补录收编至数据更新 Tab 3
  let targetView = viewName;
  const nextOpts = { ...opts };
  if (targetView === "settlement") {
    targetView = "detail";
    nextOpts.detailTab = "settlement";
  } else if (targetView === "timesheet") {
    targetView = "imports";
    nextOpts.importsSubTab = "timesheet";
  }

  // 记录来源上下文，支持面包屑一键返回
  if (!GLOBAL_VIEWS.has(targetView)) {
    if (nextOpts.fromView) {
      state.returnContext = {
        view: nextOpts.fromView,
        label: nextOpts.fromLabel || defaultLabelForView(nextOpts.fromView, nextOpts.fromProjectId),
        projectId: nextOpts.fromProjectId || null,
        detailTab: nextOpts.fromDetailTab || null,
      };
    } else if (!nextOpts.preserveReturn && state.currentView !== targetView) {
      state.returnContext = {
        view: state.currentView,
        label: defaultLabelForView(state.currentView, state.selectedProjectId),
        projectId: state.currentView === "detail" ? state.selectedProjectId : null,
        detailTab: state.currentView === "detail" ? state.detailTab : null,
      };
    }
  } else {
    state.returnContext = null;
  }

  state.currentView = targetView;

  if (nextOpts.detailTab && VALID_DETAIL_TABS.has(nextOpts.detailTab)) {
    state.detailTab = nextOpts.detailTab;
  }
  if (nextOpts.importsSubTab && VALID_IMPORT_TABS.has(nextOpts.importsSubTab)) {
    state.importsSubTab = nextOpts.importsSubTab;
  }
  if (projectId && Number(projectId) !== state.selectedProjectId) {
    if (state.workflowSelection.projectId !== Number(projectId)) selectWorkflow(Number(projectId));
    state.selectedProjectId = Number(projectId);
  }

  // 侧边栏高亮：在单项目页高亮「项目台账」或来源全局视图，避免无高亮状态
  const activeNavView = GLOBAL_VIEWS.has(targetView)
    ? targetView
    : (state.returnContext && GLOBAL_VIEWS.has(state.returnContext.view) ? state.returnContext.view : "projects");

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === activeNavView);
  });
  document.querySelectorAll(".view-section").forEach((sec) => {
    sec.classList.toggle("active", sec.id === "view-" + targetView);
  });

  const meta = VIEW_META[targetView] || ["", ""];
  document.getElementById("page-title").textContent = meta[0];
  const subtitle = document.getElementById("page-subtitle");
  subtitle.hidden = targetView === "dashboard" || targetView === "detail";
  subtitle.textContent = meta[1];

  const gotoImpBtn = document.getElementById("btn-goto-imports");
  if (gotoImpBtn) gotoImpBtn.hidden = targetView === "imports" || targetView === "detail";
  const briefingBtn = document.getElementById("btn-open-ai-briefing");
  if (briefingBtn) briefingBtn.hidden = targetView === "detail";

  updateTopbarBackButton();
  if (!nextOpts.skipHash) syncHash();
  refreshAIAssistantContext();
  renderCurrentView();
}

export async function renderCurrentView() {
  try {
    if (state.currentView === "dashboard") await renderDashboard(switchView);
    else if (state.currentView === "imports") await renderImportsView(switchView);
    else if (state.currentView === "projects") await renderProjectsList(switchView);
    else if (state.currentView === "detail") await renderProjectDetail(switchView);
    else if (state.currentView === "impact") await renderImpactGraphView(switchView);
    else if (state.currentView === "governance") await renderGovernanceView();
    updateSidebarBadges();
    updateTopbarBackButton();
    refreshAIAssistantContext();
  } catch (err) {
    toast(err.message, "err");
  }
}

function setupGlobalSearchAndShortcuts() {
  const input = document.getElementById("global-project-search");
  const dropdown = document.getElementById("global-search-dropdown");
  if (!input || !dropdown) return;

  let activeIdx = -1;
  const hideDropdown = () => {
    dropdown.classList.add("hidden");
    activeIdx = -1;
  };

  const syncActiveItem = () => {
    const rows = [...dropdown.querySelectorAll(".global-search-item[data-gs-pid]")];
    rows.forEach((row, idx) => {
      const active = idx === activeIdx;
      row.classList.toggle("is-active", active);
      row.setAttribute("aria-selected", String(active));
      if (active) row.scrollIntoView({ block: "nearest" });
    });
  };

  const openItemByRow = (row) => {
    if (!row) return;
    const pid = Number(row.dataset.gsPid);
    input.value = "";
    hideDropdown();
    switchView("detail", pid, { detailTab: "overview" });
  };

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
      activeIdx = -1;
      dropdown.innerHTML = `<div class="empty-state" style="padding:16px 10px;">未找到匹配项目</div>`;
    } else {
      activeIdx = 0;
      dropdown.innerHTML = list.map((item, idx) => {
        const p = item.project;
        const m = item.metrics;
        return `
          <div class="global-search-item ${idx === 0 ? "is-active" : ""}" role="option" aria-selected="${idx === 0}" data-gs-pid="${p.id}">
            <div class="global-search-item-main">
              <div class="global-search-item-title">${esc(p.name)}</div>
              <div class="global-search-item-sub">${esc(p.project_code || "待编号")} · ${esc(p.project_manager)} · ${esc(p.branch)}</div>
            </div>
            <div style="display:flex; align-items:center; gap:6px; flex-shrink:0;">
              ${alertBadge(m.overall_alert_level)}
              <button type="button" class="btn btn-ghost btn-sm" data-gs-anom="${p.id}" style="padding:2px 6px;">快览</button>
            </div>
          </div>
        `;
      }).join("");

      dropdown.querySelectorAll("[data-gs-pid]").forEach((row, idx) => {
        row.addEventListener("mouseenter", () => {
          activeIdx = idx;
          syncActiveItem();
        });
        row.addEventListener("click", () => openItemByRow(row));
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
  input.addEventListener("keydown", (e) => {
    if (dropdown.classList.contains("hidden")) return;
    const rows = [...dropdown.querySelectorAll(".global-search-item[data-gs-pid]")];
    if (!rows.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      activeIdx = (activeIdx + 1) % rows.length;
      syncActiveItem();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      activeIdx = (activeIdx - 1 + rows.length) % rows.length;
      syncActiveItem();
    } else if (e.key === "Enter") {
      e.preventDefault();
      openItemByRow(rows[activeIdx >= 0 ? activeIdx : 0]);
    }
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".global-search-wrap")) hideDropdown();
  });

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
      // 模态弹窗（新建项目 / AI 简报 / 规则编译器 / 确认框）各自管理 Escape，避免绕过未保存确认或中断流式请求
      const aiPanel = document.getElementById("panel-ai-assistant");
      if (aiPanel && !aiPanel.classList.contains("hidden")) aiPanel.classList.add("hidden");
    }
  });
}

async function boot() {
  state.meta = await api("/api/meta");
  const badge = document.getElementById("sidebar-rule-badge");
  if (badge && state.meta && state.meta.rule_version) {
    badge.textContent = `体检口径 v${state.meta.rule_version}`;
  }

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

  setupNewProjectModal((pid) => switchView("detail", pid, { detailTab: "overview", fromView: "projects", fromLabel: "项目台账" }));
  setupAIBriefingModal();
  initAIAssistant();
  initAnomalyDrawer({
    navigateToDetail: (pid, tab = "overview") => switchView("detail", pid, { detailTab: tab }),
    afterMutate: () => renderCurrentView(),
  });
  setupGlobalSearchAndShortcuts();

  document.querySelectorAll(".nav-item[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

  document.getElementById("btn-goto-imports")?.addEventListener("click", () => {
    state.importTargetProject = null;
    switchView("imports", null, { importsSubTab: "grid" });
  });

  document.getElementById("topbar-back-btn")?.addEventListener("click", () => {
    const ctx = state.returnContext || { view: "dashboard" };
    switchView(ctx.view, ctx.projectId || null, {
      detailTab: ctx.detailTab || undefined,
      preserveReturn: false,
    });
  });

  document.getElementById("btn-refresh")?.addEventListener("click", async () => {
    state.impactPortfolioCache = null;
    await refreshProjectsCache();
    renderCurrentView();
    toast("数据已刷新", "info");
  });

  window.addEventListener("hashchange", () => {
    if (suppressHashSync) return;
    const route = parseHashRoute(window.location.hash);
    switchView(route.view, route.projectId, {
      detailTab: route.detailTab,
      importsSubTab: route.importsSubTab,
      skipHash: true,
      preserveReturn: true,
    });
  });

  await refreshProjectsCache();
  updateSidebarBadges();

  const initialRoute = parseHashRoute(window.location.hash);
  switchView(initialRoute.view, initialRoute.projectId, {
    detailTab: initialRoute.detailTab,
    importsSubTab: initialRoute.importsSubTab,
    skipHash: false,
  });
}

boot().catch((err) => {
  console.error("[PMP boot error]", err);
  toast("初始化失败：" + err.message, "err");
});
