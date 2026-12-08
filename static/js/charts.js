/** 核心 ECharts 图表统一门面（保持所有调用方零改动兼容） */

export {
  renderRiskMatrixChart,
  renderOverdueAgingChart,
  renderDashboardForecastCharts,
  renderMonthlyTrendChart,
  renderOverdueClimbingChart,
} from "./charts/dashboard.js?v=3.1.3";
export { renderProjectGanttChart } from "./charts/gantt.js?v=3.1.3";
export { orderBridgeItems, renderProfitBridgeChart } from "./charts/profit_bridge.js?v=3.1.3";
export { renderCostStructureChart, renderSimpleRankingChart } from "./charts/breakdown.js?v=3.1.3";
