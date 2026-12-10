/** 全局前端状态、路由上下文与视图元数据 */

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
  "蓝": "#2563eb",
  "黄": "#eab308",
  "橙": "#f97316",
  "红": "#dc2626",
  "未评估": "#94a3b8",
};

export const VIEW_META = {
  dashboard: ["经营驾驶舱", "先看重点异常与恶化趋势，按影响优先级跟踪处置"],
  projects: ["项目台账", "全量项目目录 · 快捷筛选与一键导出"],
  impact: ["共性风险雷达", "识别跨项目系统性漏洞，一键进入关联项目归因"],
  detail: ["项目体检工作区", "体检总览 · 卡点归因 · 整改跟踪 · 变化台账 · 验收决算"],
  imports: ["更新经营数据", "在线改表 / 上传 Excel / 零星工时补录"],
  governance: ["制度口径参考", "规则阈值、预警分级与管理字段口径说明"],
};

export const state = {
  meta: null,
  currentView: "dashboard",
  selectedProjectId: null,
  drawerProjectId: null,
  // 统一返回上下文：{ view, label, projectId?, detailTab?, importsSubTab? }
  returnContext: null,
  // 项目体检工作区 5 个正交 Tab：overview | attribution | rectification | changes | settlement
  detailTab: "overview",
  // 数据更新工作台 3 个子 Tab：grid | upload | timesheet
  importsSubTab: "grid",
  workflowSelection: { projectId: null, issueId: null, activity: null, processId: null, scope: {}, view: null, checkKey: null },
  dashboardLifecycleStage: "",
  dashboardLifecycleProcess: "",
  // 默认首屏即「待办与重点风险」，图表与恶化沙盘放第二个 Tab
  dashboardMainTab: "focus", // focus | analytics
  dashboardChartTab: "risk_receivable", // risk_receivable | cost_trend
  dashboardFocusFilter: "all", // all | red | inversion | slippage | evidence_gap | ...
  dashboardFocusBranch: "",
  dashboardFocusSort: "composite", // composite | overdue | cost | delay
  impactPortfolioDim: "cost", // cost | manager | gaps | customer | labor | inventory
  impactPortfolioDimPinned: false,
  impactPortfolioCache: null,
  importTargetProject: null, // { id, project_code, name } 从单项目工作区跳转导入时的定向上下文
  detailFocusForecast: false,
  detailTriggerTriage: false,
  detailEvidenceTargetId: null,
  projectsPreset: "all", // all | high_risk | margin_alert | overdue | data_gap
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
