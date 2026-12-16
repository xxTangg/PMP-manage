/** 核心 ECharts 图表统一门面（保持所有调用方零改动兼容） */

export {
  renderRiskMatrixChart,
  renderOverdueAgingChart,
  renderDashboardForecastCharts,
  renderMonthlyTrendChart,
  renderOverdueClimbingChart,
  renderCommercialFunnelChart,
} from "./charts/dashboard.js?v=5.3.0";
export { renderProjectGanttChart } from "./charts/gantt.js?v=5.3.0";
export { orderBridgeItems, renderProfitBridgeChart } from "./charts/profit_bridge.js?v=5.3.0";
export { renderCostStructureChart, renderSimpleRankingChart, renderSixDimRadarChart } from "./charts/breakdown.js?v=5.3.0";
