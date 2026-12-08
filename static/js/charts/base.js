/** ECharts 实例生命周期管理与通用坐标轴标签工具 */

const chartInstances = {};

export function disposeChart(domId) {
  if (chartInstances[domId]) {
    chartInstances[domId].dispose();
    delete chartInstances[domId];
  }
}

export function initChart(domId, option, onClick) {
  const dom = document.getElementById(domId);
  if (!dom || typeof window.echarts === "undefined") return null;
  if (chartInstances[domId]) {
    chartInstances[domId].dispose();
  }
  const inst = window.echarts.init(dom);
  inst.setOption(option);
  if (typeof onClick === "function") {
    inst.on("click", onClick);
  }
  chartInstances[domId] = inst;
  return inst;
}

window.addEventListener("resize", () => {
  Object.keys(chartInstances).forEach((k) => {
    const chart = chartInstances[k];
    if (!chart.getDom().isConnected) {
      chart.dispose();
      delete chartInstances[k];
    } else if (chart.getDom().offsetWidth) {
      chart.resize();
    }
  });
});

/** 按字数自动换行（最多 2 行），彻底消灭图表坐标轴上的 "..." 截断 */
export function wrapLabel(text, lineChars = 6) {
  const clean = String(text || "").replace(/[（(].*?[)）]/g, "").trim();
  if (clean.length <= lineChars) return clean;
  if (clean.length <= lineChars * 2) {
    const mid = Math.ceil(clean.length / 2);
    return `${clean.slice(0, mid)}\n${clean.slice(mid)}`;
  }
  return `${clean.slice(0, lineChars)}\n${clean.slice(lineChars, lineChars * 2 - 1)}…`;
}
