/** 核心 ECharts 图表统一门面（保持所有调用方零改动兼容） */

export {
  renderRiskMatrixChart,
  renderOverdueAgingChart,
  renderDashboardForecastCharts,
  renderMonthlyTrendChart,
  renderOverdueClimbingChart,
} from "./charts/dashboard.js?v=3.8.2-loop";
export { renderProjectGanttChart } from "./charts/gantt.js?v=3.8.2-loop";
export { orderBridgeItems, renderProfitBridgeChart } from "./charts/profit_bridge.js?v=3.8.2-loop";
export { renderCostStructureChart, renderSimpleRankingChart, renderSixDimRadarChart } from "./charts/breakdown.js?v=3.8.2-loop";
