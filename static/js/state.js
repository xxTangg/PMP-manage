/** 全局前端状态与视图元数据（含第 6 视图：制度口径与管理字段配置） */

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
};

export const VIEW_META = {
  dashboard: ["经营驾驶舱 / 预警看板", "1:1 对齐《销售项目管理办法》 · 经营异常可识别 · 资金风险可预判 · 管理责任可追踪"],
  projects: ["项目台账与立项筛选", "按 9 类制度业务、4 档自动规模分级、状态与预警等级快速检索与建档"],
  detail: ["项目详情工作台", "EAC 成本与利润预测 · 11 项标准成本偏差 · 自定义管理字段 · 90 天分包借款与审计留痕"],
  timesheet: ["一日一填报（快捷工时）", "区分自有人员 / 劳务外包批量填报与一键审核，支撑月度双签人工分摊"],
  settlement: ["决算与复盘归档", "核对最终收入/成本/利润/回款闭环、勾选 5 类利润偏差归因与归档封口"],
  governance: ["制度口径与管理字段配置", "对照《销售项目管理办法》条款透明展示规则阈值，并支持动态定义项目扩展管理字段"],
};

export const state = {
  meta: null,
  currentView: "dashboard",
  selectedProjectId: null,
  drawerProjectId: null,
  detailTab: "overview",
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
    { project_id: "", employee_name: "林晓峰", staff_type: "自有人员", work_date: todayStr(), hours: 8, daily_rate: 1400, work_content: "" },
  ],
};
