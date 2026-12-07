/** 全局前端状态与视图元数据 */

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

export const ALERT_COLORS = {
  "蓝": "#2563eb",
  "黄": "#eab308",
  "橙": "#f97316",
  "红": "#dc2626",
  "未评估": "#94a3b8",
};

export const VIEW_META = {
  dashboard: ["经营关注事项", "主动发现流程倒挂、证据缺口与经营风险，按影响优先级跟踪处置"],
  imports: ["上传 / 更新 Excel", "上传项目经营台账，确认字段口径后自动生成体检与快照"],
  projects: ["项目台账", "按业务类型、规模、状态与风险等级筛选项目"],
  detail: ["项目全生命周期", "9 阶段制度生命线 · 双口径利润桥 · 变化复核 · 证据核验"],
  impact: ["风险关联分析", "沿合同、里程碑、回款与成本依赖链追踪影响，区分硬依赖与待核查关联"],
  timesheet: ["工时补录（可选）", "补充零星工时及审核状态"],
  settlement: ["决算复盘", "项目验收、决算与归档（辅助功能）"],
  governance: ["制度口径参考", "《销售项目管理办法》规则阈值与管理字段说明"],
};

export const state = {
  meta: null,
  currentView: "dashboard",
  selectedProjectId: null,
  drawerProjectId: null,
  detailTab: "overview", // overview(经营概况) | changes(变化复核) | evidence(数据依据)
  selectedLifecycleStage: null, // 当前展开查看/核验证据的生命线节点 key
  dashboardMainTab: "focus", // focus(经营关注事项) | analytics(经营分析图表)
  dashboardChartTab: "risk_receivable", // risk_receivable | cost_trend
  dashboardFocusFilter: "all", // all | red | inversion | evidence_gap | worsened | data_gap
  dashboardFocusBranch: "",
  dashboardFocusSort: "composite", // composite | overdue | cost | delay
  importTargetProject: null, // { id, project_code, name } 从单项目体检跳转导入时的定向上下文
  detailFocusForecast: false, // 从经营总览潜在滑坡预警一键下钻时自动定位到趋势预判卡
  aiForecastCache: {}, // 按 project_id 缓存本次会话已生成的 DeepSeek 情景推演结果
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
