/** 前端入口引导：稳定 5+1 ERP 导航、角色视角切换、统一问题抽屉、Hash 路由与全局 ⌘K 项目速查 */

import { ROLE_PRESETS, selectWorkflow, state, VIEW_META } from "./state.js?v=3.9.0-pmap";
import { alertBadge, api, esc, refreshProjectsCache, toast } from "./api.js?v=3.9.0-pmap";
import { initAnomalyDrawer, openAnomalyDrawer } from "./anomaly_drawer.js?v=3.9.0-pmap";
import { initCaseDrawer } from "./case_drawer.js?v=3.9.0-pmap";
import { initAIAssistant, refreshAIAssistantContext } from "./assistant.js?v=3.9.0-pmap";
import { setupAIBriefingModal, setupNewProjectModal } from "./modals.js?v=3.9.0-pmap";
import { renderDashboard } from "./views/dashboard.js?v=3.9.0-pmap";
import { renderProjectsList } from "./views/projects.js?v=3.9.9-rf";
import { renderCasesView, syncCasesSidebarBadge } from "./views/cases.js?v=3.9.0-pmap";
import { renderAnalyticsCenter } from "./views/analytics_center.js?v=3.9.0-pmap";
import { renderProjectDetail } from "./views/detail.js?v=3.9.9-rf";
import { renderImportsView } from "./views/imports.js?v=3.9.0-pmap";
import { renderProcessMapView } from "./views/ontology_explorer.js?v=3.9.9-rf";
import { renderGovernanceView } from "./views/governance.js?v=3.9.0-pmap";

const GLOBAL_VIEWS = new Set(["dashboard", "projects", "cases", "analytics", "imports", "process_map", "governance"]);
const VALID_DETAIL_TABS = new Set(["overview", "ledger", "process", "issues", "settlement"]);
const VALID_PROJECT_PRESETS = new Set(["all", "high_risk", "margin_alert", "overdue", "data_gap"]);
const VALID_ANALYTICS_TABS = new Set(["profit", "cash", "delivery", "trend"]);
const VALID_IMPORT_TABS = new Set(["overview", "grid", "upload", "timesheet"]);

const LEGACY_DETAIL_TAB_MAP = {
  analytics: "ledger",
  attribution: "process",
  rectification: "issues",
  changes: "overview",
};

const SUB_TITLE_MAP = {
  dashboard: { focus: "工作台 / 重点项目", todo: "工作台 / 我的待办" },
  projects: {
    all: "项目管理 / 全部项目",
    high_risk: "项目管理 / 红橙高风险",
    margin_alert: "项目管理 / 毛利异常",
    overdue: "项目管理 / 有逾期回款",
    data_gap: "项目管理 / 数据待补",
  },
  cases: {
    "待核实": "风险与督办 / 待核实",
    "处理中": "风险与督办 / 处理中",
    "待复核": "风险与督办 / 待复核",
    "风险仍存在": "风险与督办 / 风险仍存在",
    "已办结": "风险与督办 / 已办结",
  },
  analytics: {
    profit: "经营分析 / 盈利与成本",
    cash: "经营分析 / 回款与资金",
    delivery: "经营分析 / 交付与资源",
    trend: "经营分析 / 趋势与对标",
  },
  detail: {
    overview: "项目管理 / 项目概况",
    ledger: "项目管理 / 经营账",
    process: "项目管理 / 流程与进度",
    issues: "项目管理 / 问题与整改",
    settlement: "项目管理 / 验收与决算",
  },
  imports: {
    overview: "数据中心 / 数据资产全景",
    grid: "数据中心 / 在线填报与改表",
    upload: "数据中心 / 批量文件导入",
    timesheet: "数据中心 / 工时补录与归集",
  },
};

let suppressHashSync = false;

export function updateSidebarBadges() {
  const items = state.projectsCache || [];
  const highRisk = items.filter((x) => {
    const lvl = x.metrics && x.metrics.overall_alert_level;
    return lvl === "红" || lvl === "橙";
  }).length;
  const marginAlert = items.filter((x) => Boolean(x.metrics && x.metrics.margin_alert)).length;
  const overdue = items.filter((x) => Number((x.metrics?.receivable && x.metrics.receivable.total_overdue_amount) || 0) > 0).length;
  const dataGap = items.filter((x) => (x.data_gaps || []).length > 0 || x.metrics?.overall_alert_level === "未评估").length;

  const setBadge = (id, count) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = String(count);
    el.style.display = count > 0 ? "inline-block" : "none";
    const row = el.closest(".nav-sub-item");
    if (row) row.classList.toggle("is-zero", count === 0);
  };
  setBadge("nav-badge-risk", highRisk);
  setBadge("nav-badge-total", items.length);
  setBadge("nav-badge-proj-high-risk", highRisk);
  setBadge("nav-badge-proj-margin", marginAlert);
  setBadge("nav-badge-proj-overdue", overdue);
  setBadge("nav-badge-proj-gap", dataGap);
}

function syncSidebarActiveState() {
  const view = state.currentView;
  const preset = state.projectsPreset || "all";
  document.querySelectorAll(".nav-item[data-view]").forEach((btn) => {
    const dv = btn.dataset.view;
    const isActive =
      dv === "projects"
        ? (view === "projects" && preset === "all") || view === "detail"
        : dv === view;
    btn.classList.toggle("active", isActive);
  });
  document.querySelectorAll(".nav-sub-item[data-proj-nav-preset]").forEach((btn) => {
    btn.classList.toggle("active", view === "projects" && preset === btn.dataset.projNavPreset);
  });
}

function buildHashForState() {
  if (state.currentView === "detail" && state.selectedProjectId) {
    return `#/projects/${state.selectedProjectId}/${state.detailTab || "overview"}`;
  }
  if (state.currentView === "projects") {
    const preset = state.projectsPreset || "all";
    return preset !== "all" ? `#/projects/${preset}` : "#/projects";
  }
  if (state.currentView === "dashboard") {
    return state.workbenchTab === "todo" ? "#/dashboard/todo" : "#/dashboard/focus";
  }
  if (state.currentView === "analytics") {
    return `#/analytics/${state.analyticsTab || "profit"}`;
  }
  if (state.currentView === "imports") {
    return `#/imports/${state.importsSubTab || "overview"}`;
  }
  if (state.currentView === "process_map") {
    return "#/process-map";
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
  if (parts[0] === "projects") {
    if (parts[1] && /^\d+$/.test(parts[1])) {
      const rawTab = parts[2] || "overview";
      const mapped = LEGACY_DETAIL_TAB_MAP[rawTab] || rawTab;
      const tab = VALID_DETAIL_TABS.has(mapped) ? mapped : "overview";
      return { view: "detail", projectId: Number(parts[1]), detailTab: tab };
    }
    const preset = parts[1] && VALID_PROJECT_PRESETS.has(parts[1]) ? parts[1] : "all";
    return { view: "projects", projectsPreset: preset };
  }
  if (parts[0] === "dashboard") {
    if (parts[1] === "analytics") return { view: "analytics", analyticsTab: "trend" };
    return { view: "dashboard", workbenchTab: parts[1] === "todo" ? "todo" : "focus" };
  }
  if (parts[0] === "impact") {
    const dim = parts[1];
    const tab = dim === "customer" ? "cash" : ["labor", "manager", "gaps"].includes(dim) ? "delivery" : "profit";
    return { view: "analytics", analyticsTab: tab, impactDim: dim };
  }
  if (parts[0] === "analytics") {
    const tab = VALID_ANALYTICS_TABS.has(parts[1]) ? parts[1] : "profit";
    return { view: "analytics", analyticsTab: tab };
  }
  if (parts[0] === "imports") {
    const sub = VALID_IMPORT_TABS.has(parts[1]) ? parts[1] : "overview";
    return { view: "imports", importsSubTab: sub };
  }
  if (parts[0] === "process-map" || parts[0] === "process_map") {
    return { view: "process_map" };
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
  if (state.currentView !== "detail") {
    btn.classList.add("hidden");
    return;
  }
  const ctx = state.returnContext || { view: "projects", label: "项目管理" };
  label.textContent = `返回${ctx.label}`;
  btn.classList.remove("hidden");
}

function updateTopbarHeading() {
  const view = state.currentView;
  let title = (VIEW_META[view] && VIEW_META[view][0]) || "工作台";
  if (view === "dashboard") title = SUB_TITLE_MAP.dashboard[state.workbenchTab] || title;
  else if (view === "projects") title = SUB_TITLE_MAP.projects[state.projectsPreset || "all"] || title;
  else if (view === "cases") title = SUB_TITLE_MAP.cases[state.casesStatusTab] || title;
  else if (view === "analytics") title = SUB_TITLE_MAP.analytics[state.analyticsTab] || title;
  else if (view === "detail") title = SUB_TITLE_MAP.detail[state.detailTab] || title;
  else if (view === "imports") title = SUB_TITLE_MAP.imports[state.importsSubTab] || title;
  document.getElementById("page-title").textContent = title;
  const subtitle = document.getElementById("page-subtitle");
  if (subtitle) subtitle.hidden = true;
}

function defaultLabelForView(viewName, projectId) {
  if (viewName === "detail") {
    const hit = (state.projectsCache || []).find((x) => x.project.id === Number(projectId));
    return hit ? `「${hit.project.name}」` : "项目工作区";
  }
  return (VIEW_META[viewName] && VIEW_META[viewName][0]) || "工作台";
}

export function switchView(viewName, projectId, opts = {}) {
  let targetView = viewName;
  const nextOpts = { ...opts };
  if (targetView === "settlement") {
    targetView = "detail";
    nextOpts.detailTab = "settlement";
  } else if (targetView === "timesheet") {
    targetView = "imports";
    nextOpts.importsSubTab = "timesheet";
  } else if (targetView === "impact") {
    targetView = "analytics";
  }

  if (nextOpts.detailTab && LEGACY_DETAIL_TAB_MAP[nextOpts.detailTab]) {
    nextOpts.detailTab = LEGACY_DETAIL_TAB_MAP[nextOpts.detailTab];
  }

  if (targetView === "detail") {
    if (nextOpts.fromView) {
      state.returnContext = {
        view: nextOpts.fromView,
        label: nextOpts.fromLabel || defaultLabelForView(nextOpts.fromView, nextOpts.fromProjectId),
        projectId: nextOpts.fromProjectId || null,
        detailTab: nextOpts.fromDetailTab || null,
      };
    } else if (!nextOpts.preserveReturn && state.currentView !== "detail") {
      state.returnContext = {
        view: state.currentView,
        label: defaultLabelForView(state.currentView, state.selectedProjectId),
        projectId: null,
        detailTab: null,
      };
    }
  } else {
    state.returnContext = null;
  }

  state.currentView = targetView;

  if (nextOpts.workbenchTab) state.workbenchTab = nextOpts.workbenchTab;
  if (nextOpts.projectsPreset && VALID_PROJECT_PRESETS.has(nextOpts.projectsPreset)) {
    state.projectsPreset = nextOpts.projectsPreset;
    if (state.projectsPreset === "high_risk" && state.filters?.alert_level) {
      state.filters.alert_level = "";
    }
  }
  if (nextOpts.analyticsTab && VALID_ANALYTICS_TABS.has(nextOpts.analyticsTab)) state.analyticsTab = nextOpts.analyticsTab;
  if (nextOpts.impactDim) {
    state.impactPortfolioDim = nextOpts.impactDim;
    state.impactPortfolioDimPinned = true;
  }
  if (nextOpts.detailTab && VALID_DETAIL_TABS.has(nextOpts.detailTab)) state.detailTab = nextOpts.detailTab;
  if (nextOpts.importsSubTab && VALID_IMPORT_TABS.has(nextOpts.importsSubTab)) state.importsSubTab = nextOpts.importsSubTab;
  if ("importInitialSheet" in nextOpts) state.importInitialSheet = nextOpts.importInitialSheet || null;
  if (projectId && Number(projectId) !== state.selectedProjectId) {
    if (state.workflowSelection.projectId !== Number(projectId)) selectWorkflow(Number(projectId));
    state.selectedProjectId = Number(projectId);
  }

  document.querySelectorAll(".view-section").forEach((sec) => {
    sec.classList.toggle("active", sec.id === "view-" + targetView);
  });

  syncSidebarActiveState();
  updateTopbarHeading();
  updateTopbarBackButton();

  const briefingBtn = document.getElementById("btn-open-ai-briefing");
  if (briefingBtn) briefingBtn.hidden = targetView === "detail";

  if (!nextOpts.skipHash) syncHash();
  refreshAIAssistantContext();
  renderCurrentView();
}

export async function renderCurrentView() {
  try {
    if (state.currentView === "dashboard") await renderDashboard(switchView);
    else if (state.currentView === "projects") await renderProjectsList(switchView);
    else if (state.currentView === "cases") await renderCasesView(switchView);
    else if (state.currentView === "analytics") await renderAnalyticsCenter(switchView);
    else if (state.currentView === "detail") await renderProjectDetail(switchView);
    else if (state.currentView === "imports") await renderImportsView(switchView);
    else if (state.currentView === "process_map") await renderProcessMapView();
    else if (state.currentView === "governance") await renderGovernanceView(switchView);
    updateSidebarBadges();
    syncSidebarActiveState();
    updateTopbarHeading();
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
        String(p.customer_name || "").toLowerCase().includes(q) ||
        String(p.contract_no || "").toLowerCase().includes(q) ||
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
              <div class="global-search-item-sub">${esc(p.project_code || "待编号")} · ${esc(p.customer_name || "")} · ${esc(p.project_manager)}</div>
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
          hideDropdown();
          openAnomalyDrawer(Number(btn.dataset.gsAnom));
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
      const aiPanel = document.getElementById("panel-ai-assistant");
      if (aiPanel && !aiPanel.classList.contains("hidden")) aiPanel.classList.add("hidden");
    }
  });
}

function setupSidebarNavigation() {
  document.querySelectorAll(".nav-item[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.view;
      if (target === "imports") state.importTargetProject = null;
      if (target === "projects") {
        switchView("projects", null, { projectsPreset: "all" });
        return;
      }
      switchView(target);
    });
  });

  document.querySelectorAll(".nav-sub-item[data-proj-nav-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const preset = btn.dataset.projNavPreset || "all";
      switchView("projects", null, { projectsPreset: preset });
    });
  });

  const roleSelect = document.getElementById("global-role-select");
  if (roleSelect) {
    roleSelect.value = ROLE_PRESETS[state.userRole] ? state.userRole : "executive";
    roleSelect.addEventListener("change", () => {
      state.userRole = roleSelect.value;
      localStorage.setItem("pmp_user_role", state.userRole);
      const preset = ROLE_PRESETS[state.userRole] || ROLE_PRESETS.executive;
      state.workbenchTab = preset.defaultTab;
      toast(`已切换至「${preset.label}」视角`, "info");
      if (state.currentView === "dashboard") renderDashboard(switchView);
    });
  }
}

async function boot() {
  state.meta = await api("/api/meta");
  const badge = document.getElementById("sidebar-rule-badge");
  if (badge && state.meta && state.meta.rule_version) {
    badge.textContent = `核算口径 v${state.meta.rule_version}`;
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

  setupNewProjectModal((pid) => switchView("detail", pid, { detailTab: "overview", fromView: "projects", fromLabel: "项目管理" }));
  setupAIBriefingModal();
  initAIAssistant();
  initAnomalyDrawer({
    navigateToDetail: (pid, tab = "overview") => switchView("detail", pid, { detailTab: tab }),
    afterMutate: () => renderCurrentView(),
  });
  initCaseDrawer({
    navigateToDetail: (pid, tab = "overview", stageKey = null) => {
      if (stageKey) selectWorkflow(pid, { activity: stageKey, view: "swimlane" });
      switchView("detail", pid, { detailTab: tab });
    },
    afterMutate: () => renderCurrentView(),
  });
  setupGlobalSearchAndShortcuts();
  setupSidebarNavigation();

  document.getElementById("topbar-back-btn")?.addEventListener("click", () => {
    const ctx = state.returnContext || { view: "projects" };
    switchView(ctx.view, ctx.projectId || null, {
      detailTab: ctx.detailTab || undefined,
      preserveReturn: false,
    });
  });

  document.getElementById("btn-refresh")?.addEventListener("click", async () => {
    state.impactPortfolioCache = null;
    state.casesCache = null;
    await refreshProjectsCache();
    renderCurrentView();
    toast("数据已刷新", "info");
  });

  window.addEventListener("hashchange", () => {
    if (suppressHashSync) return;
    const route = parseHashRoute(window.location.hash);
    switchView(route.view, route.projectId, {
      workbenchTab: route.workbenchTab,
      projectsPreset: route.projectsPreset,
      analyticsTab: route.analyticsTab,
      impactDim: route.impactDim,
      detailTab: route.detailTab,
      importsSubTab: route.importsSubTab,
      skipHash: true,
      preserveReturn: true,
    });
  });

  await refreshProjectsCache();
  updateSidebarBadges();

  // 预加载经营问题角标
  api("/api/cases").then((res) => {
    state.casesCache = res;
    syncCasesSidebarBadge(res.counts);
  }).catch(() => {});

  const initialRoute = parseHashRoute(window.location.hash);
  switchView(initialRoute.view, initialRoute.projectId, {
    workbenchTab: initialRoute.workbenchTab,
    projectsPreset: initialRoute.projectsPreset,
    analyticsTab: initialRoute.analyticsTab,
    impactDim: initialRoute.impactDim,
    detailTab: initialRoute.detailTab,
    importsSubTab: initialRoute.importsSubTab,
    skipHash: false,
  });
}

boot().catch((err) => {
  console.error("[PMP boot error]", err);
  toast("初始化失败：" + err.message, "err");
});
