/** 全局前端状态与视图元数据 */

export function todayStr() {
  const d = new Date();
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
  dashboard: ["经营驾驶舱 / 预警看板", "经营异常可识别 · 资金风险可预判 · 管理责任可追踪（点击气泡/柱子/行直达整改闭环）"],
  projects: ["项目台账与立项筛选", "按 9 类业务、规模分级、状态与预警等级快速检索与建档"],
  detail: ["项目详情工作台", "成本与利润预测双组图 · 分项预算偏差 · 工时分摊与审计留痕"],
  timesheet: ["一日一填报（快捷工时）", "极简批量填报与项目经理一键审核，支撑月度人工成本归集"],
  settlement: ["决算与复盘归档", "核对最终收入、成本、利润与回款闭环，执行归档勾选与项目封口"],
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
    { project_id: "", employee_name: "林晓峰", work_date: todayStr(), hours: 8, daily_rate: 1400, work_content: "" },
  ],
};
