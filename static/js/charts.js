/** 核心 ECharts 图表统一门面（保持所有调用方零改动兼容） */

export {
  renderRiskMatrixChart,
  renderOverdueAgingChart,
  renderDashboardForecastCharts,
  renderMonthlyTrendChart,
  renderOverdueClimbingChart,
  renderCommercialFunnelChart,
} from "./charts/dashboard.js?v=3.9.0-pmap";
export { renderProjectGanttChart } from "./charts/gantt.js?v=3.9.0-pmap";
export { orderBridgeItems, renderProfitBridgeChart } from "./charts/profit_bridge.js?v=3.9.0-pmap";
export { renderCostStructureChart, renderSimpleRankingChart, renderSixDimRadarChart } from "./charts/breakdown.js?v=3.9.0-pmap";
