/** 全局前端状态、路由上下文与 5+1 视图元数据 */

export function todayStr() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export function addDaysStr(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export function selectWorkflow(projectId, selection = {}) {
  state.workflowSelection = {
    projectId,
    issueId: null,
    activity: null,
    processId: null,
    scope: {},
    view: null,
    checkKey: null,
    ...selection,
  };
  return state.workflowSelection;
}

export const ALERT_COLORS = {
  "蓝": "#1677ff",
  "黄": "#d48806",
  "橙": "#d46b08",
  "红": "#cf1322",
  "未评估": "#8c8c8c",
};

export const ROLE_PRESETS = {
  executive: { label: "公司领导", defaultTab: "focus", focusHint: "重大经营风险、利润损失与资金占用" },
  biz_ops: { label: "经营管理部", defaultTab: "focus", focusHint: "经营异常、利润偏差与跨项目共性问题" },
  pmo: { label: "项目管理部", defaultTab: "todo", focusHint: "流程卡点、未分派与待复核督办任务" },
  finance: { label: "财务人员", defaultTab: "todo", focusHint: "收支差异、成本核对与回款核销" },
  pm: { label: "项目经理", defaultTab: "todo", focusHint: "我的项目、我的待办与待补充资料" },
};

export const VIEW_META = {
  dashboard: ["工作台", "今日应关注的核心经营问题与待办清单"],
  projects: ["项目管理", "项目台账与单项目综合管控"],
  cases: ["风险与督办", "跨项目经营问题池：待核实 → 处理中 → 待复核 → 已办结"],
  analytics: ["经营分析", "盈利与成本、回款与资金、交付与资源、趋势与对标"],
  imports: ["数据中心", "数据质量检查、在线填报、批量导入与工时补录"],
  detail: ["项目管理", "项目概况 · 经营账 · 流程与进度 · 问题与整改 · 验收与决算"],
  process_map: ["业务流程", "项目管理 10 条业务流程全景、角色泳道与领域对象图谱"],
  governance: ["制度与设置", "制度依据、规则口径与系统配置"],
};

export const state = {
  meta: null,
  userRole: localStorage.getItem("pmp_user_role") || "executive",
  currentView: "dashboard",
  selectedProjectId: null,
  drawerProjectId: null,
  returnContext: null,
  // 工作台子页签：focus（重点项目）| todo（我的待办）
  workbenchTab: "focus",
  // 单项目固定 5 页签：overview | ledger | process | issues | settlement
  detailTab: "overview",
  // 风险与督办 4 状态页签：待核实 | 处理中 | 待复核 | 已办结
  casesStatusTab: "待核实",
  casesQuickFilter: "all", // all | unassigned | overdue | mine
  casesCategoryFilter: "",
  casesCache: null,
  // 经营分析 4 二级页签：profit | cash | delivery | trend
  analyticsTab: "profit",
  // 数据中心子页签：quality | grid | upload | timesheet
  importsSubTab: "grid",
  workflowSelection: { projectId: null, issueId: null, activity: null, processId: null, scope: {}, view: null, checkKey: null },
  dashboardLifecycleStage: "",
  dashboardLifecycleProcess: "",
  dashboardMainTab: "focus",
  dashboardChartTab: "risk_receivable",
  dashboardFocusFilter: "all",
  dashboardFocusBranch: "",
  dashboardFocusSort: "composite",
  impactPortfolioDim: "cost",
  impactPortfolioDimPinned: false,
  impactPortfolioCache: null,
  importTargetProject: null,
  detailFocusForecast: false,
  detailTriggerTriage: false,
  detailEvidenceTargetId: null,
  projectsPreset: "all",
  aiForecastCache: {},
  projectsCache: [],
  filters: {
    business_type: "",
    scale_level: "",
    status: "",
    alert_level: "",
    branch: "",
    keyword: "",
  },
  quickRows: [
    { project_id: "", employee_name: "", staff_type: "自有人员", work_date: todayStr(), hours: 8, daily_rate: 1400, work_content: "" },
  ],
};
