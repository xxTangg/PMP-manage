/** 前端入口引导：稳定 5+1 ERP 导航、角色视角切换、统一问题抽屉、Hash 路由与全局 ⌘K 项目速查 */

import { invalidateAllCaches, ROLE_PRESETS, selectWorkflow, state, VIEW_META } from "./state.js?v=5.3.0";
import { buildHashWithContext, parseHashWithContext } from "./route_context.js?v=5.3.0";
import { alertBadge, api, esc, refreshProjectsCache, toast } from "./api.js?v=5.3.0";
import { initAnomalyDrawer, openAnomalyDrawer } from "./anomaly_drawer.js?v=5.3.0";
import { initCaseDrawer } from "./case_drawer.js?v=5.3.0";
import { initAIAssistant, refreshAIAssistantContext } from "./assistant.js?v=5.3.0";
import { setupAIBriefingModal, setupNewProjectModal } from "./modals.js?v=5.3.0";
import { renderDashboard } from "./views/dashboard.js?v=5.3.0";
import { renderAIWorkbench } from "./views/ai_workbench.js?v=5.3.0";
import { renderProjectsList } from "./views/projects.js?v=5.3.0";
import { renderEntityGraphSection } from "./views/entity_graph.js?v=5.3.0";
import { renderCasesView, syncCasesSidebarBadge } from "./views/cases.js?v=5.3.0";
import { renderProjectDetail } from "./views/detail.js?v=5.3.0";
import { renderImportsView } from "./views/imports.js?v=5.3.0";
import { renderGovernanceView } from "./views/governance.js?v=5.3.0";
import { renderSettingsView } from "./views/settings.js?v=5.3.0";

const GLOBAL_VIEWS = new Set(["dashboard", "ai_workbench", "projects", "graph", "cases", "imports", "governance", "settings"]);
const VALID_DETAIL_TABS = new Set(["overview", "ledger", "process", "issues", "settlement", "ai_analysis"]);
const VALID_PROJECT_PRESETS = new Set(["all", "high_risk", "margin_alert", "overdue", "data_gap"]);
const VALID_IMPORT_TABS = new Set(["overview", "grid", "upload", "timesheet"]);
const VALID_GOVERNANCE_TABS = new Set(["rules", "process_map"]);
const VALID_AI_WB_TABS = new Set(["investigate", "reports"]);

const LEGACY_DETAIL_TAB_MAP = {
  analytics: "ledger",
  attribution: "process",
  rectification: "issues",
  changes: "overview",
};

const SUB_TITLE_MAP = {
  dashboard: { focus: "经营驾驶舱 / 重点项目", todo: "经营驾驶舱 / 关注清单" },
  ai_workbench: {
    investigate: "AI 经营分析 / 自由提问与深度调查",
    reports: "AI 经营分析 / 已保存调查报告",
  },
  projects: {
    all: "项目全景 / 全部项目",
    high_risk: "项目全景 / 红橙高风险",
    margin_alert: "项目全景 / 毛利异常",
    overdue: "项目全景 / 有逾期回款",
    data_gap: "项目全景 / 数据待补",
  },
  graph: { default: "关系查询 / 跨项目实体关联（辅助线索）" },
  cases: {
    active: "风险诊断 / 全部活跃风险",
    "风险持续": "风险诊断 / 风险持续",
    "风险恶化": "风险诊断 / 风险恶化",
    "风险缓解": "风险诊断 / 风险缓解",
    closed: "风险诊断 / 已解除与经授权接受",
  },
  detail: {
    overview: "项目全景 / 项目概况",
    ledger: "项目全景 / 经营账",
    process: "项目全景 / 流程与进度",
    issues: "项目全景 / 风险问题",
    settlement: "项目全景 / 验收与决算",
    ai_analysis: "项目全景 / AI 深度分析",
  },
  imports: {
    overview: "数据中心 / 数据资产全景",
    grid: "数据中心 / 在线填报与改表",
    upload: "数据中心 / 批量文件导入",
    timesheet: "数据中心 / 工时补录与归集",
  },
  governance: {
    rules: "制度与口径 / 指标定义与判定规则",
    process_map: "制度与口径 / 业务流程全景",
  },
  settings: {
    default: "系统设置",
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
  setBadge("nav-badge-total", items.length);
  setBadge("nav-badge-proj-high-risk", highRisk);
  setBadge("nav-badge-proj-margin", marginAlert);
  setBadge("nav-badge-proj-overdue", overdue);
  setBadge("nav-badge-proj-gap", dataGap);
}

function setProjectsGroupOpen(open, persist = false) {
  const group = document.getElementById("nav-projects-group");
  const toggleBtn = document.getElementById("btn-toggle-projects-group");
  if (group) group.classList.toggle("is-open", Boolean(open));
  if (toggleBtn) toggleBtn.setAttribute("aria-expanded", String(Boolean(open)));
  if (persist) {
    try {
      localStorage.setItem("pmp_nav_projects_open", open ? "1" : "0");
    } catch {
      // ignore storage quota errors
    }
  }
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
  if (view === "projects" && preset !== "all") {
    setProjectsGroupOpen(true, false);
  }
}

function buildHashForState() {
  let base = `#/${state.currentView || "dashboard"}`;
  if (state.currentView === "detail" && state.selectedProjectId) {
    base = `#/projects/${state.selectedProjectId}/${state.detailTab || "overview"}`;
  } else if (state.currentView === "projects") {
    const preset = state.projectsPreset || "all";
    base = preset !== "all" ? `#/projects/${preset}` : "#/projects";
  } else if (state.currentView === "dashboard") {
    base = state.workbenchTab === "todo" ? "#/dashboard/todo" : "#/dashboard/focus";
  } else if (state.currentView === "ai_workbench") {
    base = `#/ai_workbench/${state.aiWorkbenchTab || "investigate"}`;
  } else if (state.currentView === "graph") {
    base = "#/graph";
  } else if (state.currentView === "imports") {
    base = `#/imports/${state.importsSubTab || "overview"}`;
  } else if (state.currentView === "governance") {
    base = state.governanceTab === "process_map" ? "#/governance/process-map" : "#/governance";
  } else if (state.currentView === "settings") {
    base = "#/settings";
  }
  const ctx = { ...(state.routeContext || {}) };
  if (state.asOfDate && !ctx.as_of) ctx.as_of = state.asOfDate;
  return buildHashWithContext(base, ctx);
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
  const { path: clean, context } = parseHashWithContext(rawHash);
  const withCtx = (res) => ({ ...res, routeContext: context });
  if (!clean) return withCtx({ view: "dashboard" });
  const parts = clean.split("/").filter(Boolean);
  if (parts[0] === "projects") {
    if (parts[1] && /^\d+$/.test(parts[1])) {
      const rawTab = parts[2] || "overview";
      const mapped = LEGACY_DETAIL_TAB_MAP[rawTab] || rawTab;
      const tab = VALID_DETAIL_TABS.has(mapped) ? mapped : "overview";
      return withCtx({ view: "detail", projectId: Number(parts[1]), detailTab: tab });
    }
    const preset = parts[1] && VALID_PROJECT_PRESETS.has(parts[1]) ? parts[1] : "all";
    return withCtx({ view: "projects", projectsPreset: preset });
  }
  if (parts[0] === "dashboard") {
    if (parts[1] === "analytics") return withCtx({ view: "ai_workbench", aiWorkbenchTab: "investigate" });
    return withCtx({ view: "dashboard", workbenchTab: parts[1] === "todo" ? "todo" : "focus" });
  }
  if (parts[0] === "risks" || parts[0] === "cases") {
    return withCtx({ view: "cases" });
  }
  if (parts[0] === "impact") {
    return withCtx({ view: "ai_workbench", aiWorkbenchTab: "investigate" });
  }
  if (parts[0] === "ai" || parts[0] === "ai_workbench" || parts[0] === "ai-workbench") {
    if (parts[1] === "proactive") {
      return withCtx({ view: "cases", routeContext: { ...context, tab: "proactive" } });
    }
    const tab = VALID_AI_WB_TABS.has(parts[1]) ? parts[1] : "investigate";
    return withCtx({ view: "ai_workbench", aiWorkbenchTab: tab });
  }
  if (parts[0] === "graph") {
    return withCtx({ view: "graph" });
  }
  if (parts[0] === "analytics") {
    if (parts[1] === "entities") return withCtx({ view: "graph" });
    return withCtx({ view: "ai_workbench", aiWorkbenchTab: "investigate" });
  }
  if (parts[0] === "imports" || parts[0] === "data") {
    if (parts[1] === "proactive_config") return withCtx({ view: "settings" });
    if (parts[1] === "knowledge") return withCtx({ view: "governance", governanceTab: "rules" });
    const sub = VALID_IMPORT_TABS.has(parts[1]) ? parts[1] : "overview";
    return withCtx({ view: "imports", importsSubTab: sub });
  }
  if (parts[0] === "settings") {
    return withCtx({ view: "settings" });
  }
  if (parts[0] === "process-map" || parts[0] === "process_map") {
    return withCtx({ view: "governance", governanceTab: "process_map" });
  }
  if (parts[0] === "governance" || parts[0] === "rules") {
    const sub = parts[1] === "process-map" || parts[1] === "process_map" ? "process_map" : "rules";
    return withCtx({ view: "governance", governanceTab: sub });
  }
  if (GLOBAL_VIEWS.has(parts[0])) {
    return withCtx({ view: parts[0] });
  }
  return withCtx({ view: "dashboard" });
}

function updateTopbarBackButton() {
  const btn = document.getElementById("topbar-back-btn");
  const label = document.getElementById("topbar-back-label");
  if (!btn || !label) return;
  const ctx = state.returnContext || (state.currentView === "detail" ? { view: "projects", label: "项目全景" } : null);
  if (!ctx) {
    btn.classList.add("hidden");
    return;
  }
  label.textContent = `返回${ctx.label}`;
  btn.classList.remove("hidden");
}

function updateTopbarHeading() {
  const view = state.currentView;
  let title = (VIEW_META[view] && VIEW_META[view][0]) || "经营驾驶舱";
  if (view === "dashboard") title = SUB_TITLE_MAP.dashboard[state.workbenchTab] || title;
  else if (view === "ai_workbench") title = SUB_TITLE_MAP.ai_workbench[state.aiWorkbenchTab || "investigate"] || title;
  else if (view === "projects") title = SUB_TITLE_MAP.projects[state.projectsPreset || "all"] || title;
  else if (view === "graph") title = SUB_TITLE_MAP.graph.default || title;
  else if (view === "cases") title = SUB_TITLE_MAP.cases[state.casesStatusTab] || title;
  else if (view === "detail") title = SUB_TITLE_MAP.detail[state.detailTab] || title;
  else if (view === "imports") title = SUB_TITLE_MAP.imports[state.importsSubTab] || title;
  else if (view === "governance") title = SUB_TITLE_MAP.governance[state.governanceTab || "rules"] || title;
  else if (view === "settings") title = SUB_TITLE_MAP.settings.default || title;
  document.getElementById("page-title").textContent = title;
  const subtitle = document.getElementById("page-subtitle");
  if (subtitle) subtitle.hidden = true;
}

function defaultLabelForView(viewName, projectId) {
  if (viewName === "detail") {
    const hit = (state.projectsCache || []).find((x) => x.project.id === Number(projectId));
    return hit ? `「${hit.project.name}」` : "项目工作区";
  }
  return (VIEW_META[viewName] && VIEW_META[viewName][0]) || "经营驾驶舱";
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
  } else if (targetView === "impact" || targetView === "analytics") {
    if (nextOpts.analyticsTab === "entities") {
      targetView = "graph";
    } else {
      targetView = "ai_workbench";
      nextOpts.aiWorkbenchTab = nextOpts.aiWorkbenchTab || "investigate";
    }
  } else if (targetView === "process_map" || targetView === "process-map") {
    targetView = "governance";
    nextOpts.governanceTab = "process_map";
  }

  if (nextOpts.detailTab && LEGACY_DETAIL_TAB_MAP[nextOpts.detailTab]) {
    nextOpts.detailTab = LEGACY_DETAIL_TAB_MAP[nextOpts.detailTab];
  }

  if (nextOpts.fromView) {
    state.returnContext = {
      view: nextOpts.fromView,
      label: nextOpts.fromLabel || defaultLabelForView(nextOpts.fromView, nextOpts.fromProjectId),
      projectId: nextOpts.fromProjectId || null,
      detailTab: nextOpts.fromDetailTab || null,
    };
  } else if (targetView === "detail") {
    if (!nextOpts.preserveReturn && state.currentView !== "detail") {
      state.returnContext = {
        view: state.currentView,
        label: defaultLabelForView(state.currentView, state.selectedProjectId),
        projectId: null,
        detailTab: null,
      };
    }
  } else if (!nextOpts.preserveReturn) {
    state.returnContext = null;
  }

  state.currentView = targetView;

  if (nextOpts.workbenchTab) state.workbenchTab = nextOpts.workbenchTab;
  if (nextOpts.aiWorkbenchTab && VALID_AI_WB_TABS.has(nextOpts.aiWorkbenchTab)) state.aiWorkbenchTab = nextOpts.aiWorkbenchTab;
  if (nextOpts.projectsPreset && VALID_PROJECT_PRESETS.has(nextOpts.projectsPreset)) {
    state.projectsPreset = nextOpts.projectsPreset;
    if (state.projectsPreset === "high_risk" && state.filters?.alert_level) {
      state.filters.alert_level = "";
    }
  }
  if (nextOpts.governanceTab && VALID_GOVERNANCE_TABS.has(nextOpts.governanceTab)) {
    state.governanceTab = nextOpts.governanceTab;
  }
  if (nextOpts.impactDim) {
    state.impactPortfolioDim = nextOpts.impactDim;
    state.impactPortfolioDimPinned = true;
  }
  if (nextOpts.detailTab && VALID_DETAIL_TABS.has(nextOpts.detailTab)) state.detailTab = nextOpts.detailTab;
  if (nextOpts.importsSubTab && VALID_IMPORT_TABS.has(nextOpts.importsSubTab)) state.importsSubTab = nextOpts.importsSubTab;
  if ("importInitialSheet" in nextOpts) state.importInitialSheet = nextOpts.importInitialSheet || null;
  if (nextOpts.routeContext && typeof nextOpts.routeContext === "object") {
    state.routeContext = { ...nextOpts.routeContext };
    if (nextOpts.routeContext.as_of) state.asOfDate = nextOpts.routeContext.as_of;
  } else if (!nextOpts.preserveRouteContext) {
    state.routeContext = {};
  }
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

  if (!nextOpts.skipHash) syncHash();
  refreshAIAssistantContext();
  renderCurrentView();
}

export async function renderCurrentView() {
  try {
    if (state.currentView === "dashboard") await renderDashboard(switchView);
    else if (state.currentView === "ai_workbench") await renderAIWorkbench(switchView);
    else if (state.currentView === "projects") await renderProjectsList(switchView);
    else if (state.currentView === "graph") await renderEntityGraphSection(document.getElementById("view-graph"), switchView);
    else if (state.currentView === "cases") await renderCasesView(switchView);
    else if (state.currentView === "detail") await renderProjectDetail(switchView);
    else if (state.currentView === "imports") await renderImportsView(switchView);
    else if (state.currentView === "governance") await renderGovernanceView(switchView);
    else if (state.currentView === "settings") await renderSettingsView(switchView);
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
  const shell = document.getElementById("app-shell");
  const sidebarToggleBtn = document.getElementById("btn-sidebar-toggle");
  const applySidebarCollapsed = (collapsed, persist = false) => {
    if (!shell) return;
    shell.classList.toggle("is-sidebar-collapsed", Boolean(collapsed));
    if (sidebarToggleBtn) {
      sidebarToggleBtn.setAttribute("aria-expanded", String(!collapsed));
      sidebarToggleBtn.title = collapsed ? "展开侧栏" : "收起侧栏";
    }
    if (persist) {
      try {
        localStorage.setItem("pmp_sidebar_collapsed", collapsed ? "1" : "0");
      } catch {
        // ignore storage quota errors
      }
      setTimeout(() => window.dispatchEvent(new Event("resize")), 220);
    }
  };

  try {
    const savedCollapsed = localStorage.getItem("pmp_sidebar_collapsed") === "1";
    applySidebarCollapsed(savedCollapsed, false);
    const savedProjectsOpen = localStorage.getItem("pmp_nav_projects_open");
    setProjectsGroupOpen(savedProjectsOpen === "1", false);
  } catch {
    setProjectsGroupOpen(false, false);
  }

  sidebarToggleBtn?.addEventListener("click", () => {
    const next = !shell?.classList.contains("is-sidebar-collapsed");
    applySidebarCollapsed(next, true);
  });

  document.getElementById("btn-toggle-projects-group")?.addEventListener("click", (e) => {
    e.stopPropagation();
    const group = document.getElementById("nav-projects-group");
    const next = !group?.classList.contains("is-open");
    setProjectsGroupOpen(next, true);
  });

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

  setupIdentitySwitcher();
}

function syncIdentitySummaryUI() {
  const roleSelect = document.getElementById("global-role-select");
  const opInput = document.getElementById("global-operator");
  const summaryEl = document.getElementById("identity-summary-label");
  const hintEl = document.getElementById("identity-role-hint");
  const preset = ROLE_PRESETS[state.userRole] || ROLE_PRESETS.executive;
  if (roleSelect) roleSelect.value = ROLE_PRESETS[state.userRole] ? state.userRole : "executive";
  const rawOp = (opInput?.value || localStorage.getItem("pmp_operator") || "钱总 / 项目管理部").trim();
  const shortName = rawOp.split("/")[0].trim() || "未署名";
  if (summaryEl) summaryEl.textContent = `${shortName} · ${preset.label}`;
  if (hintEl) hintEl.textContent = preset.focusHint || "影响默认看板排序与关注清单呈现";
}

function setupIdentitySwitcher() {
  const wrap = document.getElementById("identity-switcher-wrap");
  const trigger = document.getElementById("btn-identity-switcher");
  const popover = document.getElementById("identity-popover");
  const roleSelect = document.getElementById("global-role-select");
  const opInput = document.getElementById("global-operator");

  const savedOp = localStorage.getItem("pmp_operator");
  if (savedOp && opInput) opInput.value = savedOp;
  syncIdentitySummaryUI();

  const setOpen = (open) => {
    if (!popover || !trigger) return;
    popover.classList.toggle("hidden", !open);
    trigger.setAttribute("aria-expanded", String(Boolean(open)));
  };

  trigger?.addEventListener("click", (e) => {
    e.stopPropagation();
    setOpen(popover?.classList.contains("hidden"));
  });

  document.addEventListener("click", (e) => {
    if (wrap && !wrap.contains(e.target)) setOpen(false);
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && popover && !popover.classList.contains("hidden")) setOpen(false);
  });

  roleSelect?.addEventListener("change", () => {
    state.userRole = roleSelect.value;
    localStorage.setItem("pmp_user_role", state.userRole);
    const preset = ROLE_PRESETS[state.userRole] || ROLE_PRESETS.executive;
    state.workbenchTab = preset.defaultTab;
    syncIdentitySummaryUI();
    toast(`已切换至「${preset.label}」视角`, "info");
    if (state.currentView === "dashboard") renderDashboard(switchView);
    else if (state.currentView === "cases") renderCasesView(switchView);
  });

  opInput?.addEventListener("input", () => {
    const val = opInput.value.trim();
    if (val) localStorage.setItem("pmp_operator", val);
    syncIdentitySummaryUI();
  });

  window.addEventListener("pmp:identity-changed", () => {
    syncIdentitySummaryUI();
  });
}

async function boot() {
  state.meta = await api("/api/meta");
  const badge = document.getElementById("sidebar-rule-badge");
  if (badge && state.meta && state.meta.rule_version) {
    badge.textContent = `核算口径 v${state.meta.rule_version}`;
  }

  setupNewProjectModal((pid) => switchView("detail", pid, { detailTab: "overview", fromView: "projects", fromLabel: "项目全景" }));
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
    navigateToGraph: (pid, keyword = "", entityType = "") => {
      state.entityGraphProjectId = Number(pid) || null;
      state.entityGraphKeyword = keyword || "";
      state.entityGraphFilterType = entityType || "";
      const fromIsDetail = state.currentView === "detail";
      switchView("graph", null, {
        fromView: state.currentView,
        fromProjectId: fromIsDetail ? state.selectedProjectId : null,
        fromDetailTab: fromIsDetail ? state.detailTab : null,
        fromLabel: defaultLabelForView(state.currentView, state.selectedProjectId),
      });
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
    invalidateAllCaches();
    await refreshProjectsCache();
    updateSidebarBadges();
    renderCurrentView();
    toast("数据已刷新", "info");
  });

  window.addEventListener("pmp:data-mutated", () => {
    updateSidebarBadges();
  });

  window.addEventListener("hashchange", () => {
    if (suppressHashSync) return;
    const route = parseHashRoute(window.location.hash);
    switchView(route.view, route.projectId, {
      workbenchTab: route.workbenchTab,
      aiWorkbenchTab: route.aiWorkbenchTab,
      projectsPreset: route.projectsPreset,
      governanceTab: route.governanceTab,
      impactDim: route.impactDim,
      detailTab: route.detailTab,
      importsSubTab: route.importsSubTab,
      routeContext: route.routeContext,
      skipHash: true,
      preserveReturn: true,
    });
  });

  await refreshProjectsCache();
  updateSidebarBadges();

  // 预加载经营问题与主动发现角标
  api("/api/cases").then((res) => {
    state.casesCache = res;
    syncCasesSidebarBadge(res.counts);
  }).catch(() => {});
  // AI 主动发现统一归属风险诊断，不在 AI 经营分析导航重复挂角标

  const initialRoute = parseHashRoute(window.location.hash);
  switchView(initialRoute.view, initialRoute.projectId, {
    workbenchTab: initialRoute.workbenchTab,
    aiWorkbenchTab: initialRoute.aiWorkbenchTab,
    projectsPreset: initialRoute.projectsPreset,
    governanceTab: initialRoute.governanceTab,
    impactDim: initialRoute.impactDim,
    detailTab: initialRoute.detailTab,
    importsSubTab: initialRoute.importsSubTab,
    routeContext: initialRoute.routeContext,
    skipHash: false,
  });
}

boot().catch((err) => {
  console.error("[PMP boot error]", err);
  toast("初始化失败：" + err.message, "err");
});
