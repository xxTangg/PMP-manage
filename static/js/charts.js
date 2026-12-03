/** 5 张核心离线 ECharts 图表封装（恢复原版鲜明配色 · 保留防裁切、防重叠与缺 ETC 灰态区分） */

import { ALERT_COLORS } from "./state.js?v=2.5.0";
import { esc, fmtMoney, shortName, toWan } from "./api.js?v=2.5.0";

const chartInstances = {};

function initChart(domId, option, onClick) {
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
    if (chartInstances[k] && !chartInstances[k].isDisposed()) {
      chartInstances[k].resize();
    }
  });
});

/** 图 1：项目风险矩阵气泡图 */
export function renderRiskMatrixChart(domId, matrixItems, onSelectProject) {
  const levels = [
    { key: "红", name: "红灯" },
    { key: "橙", name: "橙灯" },
    { key: "黄", name: "黄灯" },
    { key: "蓝", name: "蓝灯" },
  ];

  const markLineConfig = {
    silent: true,
    symbol: "none",
    label: { fontSize: 10, position: "insideEndTop", distance: 4 },
    data: [
      { yAxis: 5, lineStyle: { color: "#f97316", type: "dashed" }, label: { formatter: "成本+5%", color: "#c2410c" } },
      { yAxis: 10, lineStyle: { color: "#dc2626", type: "dashed" }, label: { formatter: "成本+10%", color: "#b91c1c" } },
      { xAxis: 25, lineStyle: { color: "#ca8a04", type: "dashed" }, label: { formatter: "滞后25%", color: "#a16207" } },
      { xAxis: 50, lineStyle: { color: "#f97316", type: "dashed" }, label: { formatter: "滞后50%", color: "#c2410c" } },
      { xAxis: 75, lineStyle: { color: "#dc2626", type: "dashed" }, label: { formatter: "滞后75%", color: "#b91c1c" } },
    ],
  };

  const series = levels.map((lvl, idx) => {
    const items = matrixItems
      .filter((it) => it.overall_alert_level === lvl.key)
      .map((item) => ({
        value: [item.delay_ratio_pct, item.eac_overrun_pct, toWan(item.contract_amount)],
        raw: item,
      }));
    const cfg = {
      name: lvl.name,
      type: "scatter",
      data: items,
      itemStyle: { color: ALERT_COLORS[lvl.key], opacity: 0.86 },
      symbolSize: (val) => Math.max(16, Math.min(48, Math.sqrt(val[2]) * 1.8)),
      label: {
        show: true,
        position: "top",
        fontSize: 11,
        color: "#334155",
        formatter: (p) => shortName(p.data.raw.name, 6),
      },
      labelLayout: { hideOverlap: true },
    };
    if (idx === 0) cfg.markLine = markLineConfig;
    return cfg;
  });

  initChart(
    domId,
    {
      legend: { top: 0, right: 8, textStyle: { fontSize: 11 } },
      tooltip: {
        trigger: "item",
        confine: true,
        formatter: (params) => {
          const r = params.data.raw;
          const costLbl = r.eac_reliable ? `EAC预计超支：${r.eac_overrun_pct}% (${fmtMoney(r.eac_variance)})` : `已发成本偏差：${r.cost_overrun_pct}%（缺ETC）`;
          return `<strong>${esc(r.name)}</strong> (${esc(r.project_code)})<br/>
            预警：<strong>${esc(r.overall_alert_level)}灯</strong> · 合同额：${fmtMoney(r.contract_amount)}<br/>
            进度滞后：${r.delay_ratio_pct}% · ${costLbl}<br/>
            主要失控分项：${esc(r.top_overrun_category)}<br/>
            逾期应收：${fmtMoney(r.overdue_amount)} (${esc(r.supervision_level)})<br/>
            <span style="color:#2563eb;">点击气泡查看异常依据</span>`;
        },
      },
      grid: { left: 56, right: 32, top: 48, bottom: 44 },
      xAxis: {
        name: "进度滞后率 (%)",
        nameLocation: "middle",
        nameGap: 26,
        splitLine: { lineStyle: { type: "dashed", color: "#e2e8f0" } },
      },
      yAxis: {
        name: "EAC 预计超支率 (%)",
        nameGap: 14,
        nameTextStyle: { align: "left", padding: [0, 0, 0, -6] },
        axisLine: { onZero: false },
        max: (v) => Math.ceil((v.max + 5) / 5) * 5,
        splitLine: { lineStyle: { type: "dashed", color: "#e2e8f0" } },
      },
      series,
    },
    (params) => {
      if (params.data && params.data.raw) onSelectProject(params.data.raw.id);
    }
  );
}

/** 图 2：回款逾期账龄柱状图（自然月 4 档） */
export function renderOverdueAgingChart(domId, agingBuckets, onSelectProject) {
  const agingColors = ["#eab308", "#f97316", "#ef4444", "#991b1b"];
  const xLabels = agingBuckets.map((b) => String(b.label || "").replace(" · ", "\n"));

  initChart(
    domId,
    {
      tooltip: {
        trigger: "axis",
        confine: true,
        axisPointer: { type: "shadow" },
        formatter: (params) => {
          const b = agingBuckets[params[0].dataIndex];
          const plist =
            b.projects.map((x) => `· ${esc(x.name)}：${fmtMoney(x.unpaid_amount)}（逾期 ${x.overdue_months} 月）`).join("<br/>") ||
            "无逾期项目";
          return `<strong>${esc(b.label)}</strong><br/>逾期金额：${fmtMoney(b.amount)}（${b.project_count} 个项目）<br/>${plist}`;
        },
      },
      grid: { left: 58, right: 20, top: 34, bottom: 54 },
      xAxis: {
        type: "category",
        data: xLabels,
        axisLabel: { interval: 0, fontSize: 11, lineHeight: 15, hideOverlap: true },
      },
      yAxis: { type: "value", name: "逾期金额 (万元)", splitLine: { lineStyle: { type: "dashed", color: "#e2e8f0" } } },
      series: [
        {
          type: "bar",
          barMaxWidth: 46,
          data: agingBuckets.map((b, idx) => ({
            value: toWan(b.amount),
            itemStyle: { color: agingColors[idx], borderRadius: [6, 6, 0, 0] },
            raw: b,
          })),
          label: {
            show: true,
            position: "top",
            fontSize: 11,
            formatter: (p) => {
              const b = p.data.raw;
              return b.amount > 0 ? `${toWan(b.amount)}万\n(${b.project_count}项)` : "0";
            },
          },
        },
      ],
    },
    (params) => {
      const b = agingBuckets[params.dataIndex];
      if (b && b.projects && b.projects.length > 0) {
        const sorted = [...b.projects].sort((x, y) => (y.unpaid_amount || 0) - (x.unpaid_amount || 0));
        onSelectProject(sorted[0].id);
      }
    }
  );
}

/** 图 3：驾驶舱双组同口径成本与利润预测图 */
export function renderDashboardForecastCharts(costDomId, profitDomId, cpList, onSelectProject) {
  const names = cpList.map((x) => shortName(x.name, 7));

  initChart(
    costDomId,
    {
      tooltip: { trigger: "axis", confine: true, axisPointer: { type: "shadow" } },
      legend: { top: 0, textStyle: { fontSize: 11 } },
      grid: { left: 52, right: 16, top: 34, bottom: 48 },
      xAxis: { type: "category", data: names, axisLabel: { interval: 0, rotate: 14, fontSize: 11, hideOverlap: true } },
      yAxis: { type: "value", name: "万元", splitLine: { lineStyle: { type: "dashed", color: "#e2e8f0" } } },
      series: [
        { name: "目标成本基线", type: "bar", data: cpList.map((x) => toWan(x.target_cost)), itemStyle: { color: "#94a3b8" } },
        { name: "已发生实际成本", type: "bar", data: cpList.map((x) => toWan(x.actual_cost)), itemStyle: { color: "#3b82f6" } },
        {
          name: "预计完工成本(EAC)",
          type: "bar",
          data: cpList.map((x) => ({
            value: toWan(x.eac_cost),
            itemStyle: { color: !x.eac_reliable ? "#94a3b8" : x.eac_overrun_pct > 10 ? "#dc2626" : x.eac_overrun_pct > 5 ? "#f97316" : "#16a34a" },
          })),
        },
      ],
    },
    (params) => {
      const item = cpList[params.dataIndex];
      if (item) onSelectProject(item.id);
    }
  );

  initChart(
    profitDomId,
    {
      tooltip: { trigger: "axis", confine: true, axisPointer: { type: "shadow" } },
      legend: { top: 0, textStyle: { fontSize: 11 } },
      grid: { left: 52, right: 16, top: 34, bottom: 48 },
      xAxis: { type: "category", data: names, axisLabel: { interval: 0, rotate: 14, fontSize: 11, hideOverlap: true } },
      yAxis: { type: "value", name: "万元", splitLine: { lineStyle: { type: "dashed", color: "#e2e8f0" } } },
      series: [
        { name: "合同金额", type: "bar", data: cpList.map((x) => toWan(x.contract_amount)), itemStyle: { color: "#cbd5e1" } },
        { name: "已确认收入", type: "bar", data: cpList.map((x) => toWan(x.recognized_revenue)), itemStyle: { color: "#0ea5e9" } },
        {
          name: "预计完工毛利",
          type: "bar",
          data: cpList.map((x) => ({
            value: toWan(x.estimated_gross_profit),
            itemStyle: { color: x.estimated_gross_profit < 0 ? "#dc2626" : x.estimated_margin_rate < x.target_margin_rate ? "#f97316" : "#16a34a" },
          })),
        },
        { name: "控制线毛利", type: "line", data: cpList.map((x) => toWan(x.target_gross_profit)), itemStyle: { color: "#7c3aed" }, lineStyle: { type: "dashed", width: 2 } },
      ],
    },
    (params) => {
      const item = cpList[params.dataIndex];
      if (item) onSelectProject(item.id);
    }
  );
}

/** 图 4：月度权责与现金流双口径趋势图 */
export function renderMonthlyTrendChart(domId, trend) {
  initChart(domId, {
    tooltip: { trigger: "axis", confine: true },
    legend: { top: 0, textStyle: { fontSize: 12 } },
    grid: { left: 58, right: 24, top: 40, bottom: 32 },
    xAxis: { type: "category", data: trend.map((t) => t.month), axisLabel: { hideOverlap: true } },
    yAxis: { type: "value", name: "万元", splitLine: { lineStyle: { type: "dashed", color: "#e2e8f0" } } },
    series: [
      {
        name: "净现金流(回款−现金支出)",
        type: "bar",
        barMaxWidth: 28,
        data: trend.map((t) => ({
          value: toWan(t.net_cash_flow),
          itemStyle: { color: t.net_cash_flow >= 0 ? "rgba(22,163,74,0.28)" : "rgba(220,38,38,0.28)" },
        })),
      },
      { name: "确认收入(权责)", type: "line", smooth: true, data: trend.map((t) => toWan(t.recognized_revenue)), itemStyle: { color: "#2563eb" }, lineStyle: { width: 2.5 } },
      { name: "实际成本(权责)", type: "line", smooth: true, data: trend.map((t) => toWan(t.actual_cost)), itemStyle: { color: "#64748b" }, lineStyle: { width: 2, type: "dashed" } },
      { name: "回款到账(现金流入)", type: "line", smooth: true, data: trend.map((t) => toWan(t.received_amount)), itemStyle: { color: "#16a34a" }, lineStyle: { width: 2.5 } },
      { name: "现金支出(现金流出)", type: "line", smooth: true, data: trend.map((t) => toWan(t.cash_outflow)), itemStyle: { color: "#dc2626" }, lineStyle: { width: 2.5 } },
    ],
  });
}

/** 图 5：单项目成本与利润预测图 + 成本结构与预算偏差图 */
export function renderSingleProjectCharts(forecastDomId, structureDomId, m) {
  const eacVal = m.eac_reliable && m.eac_cost != null ? toWan(m.eac_cost) : toWan(m.actual_cost);
  const eacLbl = m.eac_reliable ? "预计完工EAC" : "已发(缺ETC)";

  initChart(forecastDomId, {
    tooltip: { trigger: "axis", confine: true, axisPointer: { type: "shadow" } },
    grid: { left: 54, right: 20, top: 26, bottom: 38 },
    xAxis: {
      type: "category",
      data: ["目标预算", "已发成本", eacLbl, "合同金额", "预计毛利", "控制线毛利"],
      axisLabel: { interval: 0, fontSize: 11, hideOverlap: true },
    },
    yAxis: { type: "value", name: "万元", splitLine: { lineStyle: { type: "dashed", color: "#e2e8f0" } } },
    series: [
      {
        type: "bar",
        barMaxWidth: 36,
        data: [
          { value: toWan(m.target_cost), itemStyle: { color: "#94a3b8" } },
          { value: toWan(m.actual_cost), itemStyle: { color: "#3b82f6" } },
          { value: eacVal, itemStyle: { color: !m.eac_reliable ? "#94a3b8" : m.eac_overrun_pct > 10 ? "#dc2626" : m.eac_overrun_pct > 5 ? "#f97316" : "#16a34a" } },
          { value: toWan(m.contract_amount), itemStyle: { color: "#0ea5e9" } },
          { value: toWan(m.estimated_gross_profit), itemStyle: { color: !m.estimated_gross_profit_reliable ? "#94a3b8" : m.estimated_gross_profit < 0 ? "#dc2626" : m.margin_alert ? "#f97316" : "#16a34a" } },
          { value: toWan(m.target_gross_profit), itemStyle: { color: "#7c3aed" } },
        ],
        label: { show: true, position: "top", fontSize: 11, formatter: "{c}万" },
      },
    ],
  });

  const csv = m.cost_structure_variance || [];
  initChart(structureDomId, {
    tooltip: {
      trigger: "axis",
      confine: true,
      axisPointer: { type: "shadow" },
      formatter: (params) => {
        const item = csv[params[0].dataIndex];
        return `<strong>${esc(item.category)}</strong><br/>
          目标预算：${fmtMoney(item.budget)}<br/>
          已发生成本：${fmtMoney(item.actual)}<br/>
          偏差：<strong style="color:${item.is_overrun ? "#dc2626" : "#15803d"}">${item.variance >= 0 ? "+" : ""}${fmtMoney(item.variance)} (${item.variance_pct >= 0 ? "+" : ""}${item.variance_pct}%)</strong>`;
      },
    },
    legend: { top: 0, textStyle: { fontSize: 11 } },
    grid: { left: 54, right: 20, top: 32, bottom: 32 },
    xAxis: { type: "category", data: csv.map((c) => shortName(c.category, 6)), axisLabel: { interval: 0, fontSize: 11, hideOverlap: true } },
    yAxis: { type: "value", name: "万元", splitLine: { lineStyle: { type: "dashed", color: "#e2e8f0" } } },
    series: [
      { name: "目标预算", type: "bar", data: csv.map((c) => toWan(c.budget)), itemStyle: { color: "#94a3b8" } },
      {
        name: "已发生实际成本",
        type: "bar",
        data: csv.map((c) => ({ value: toWan(c.actual), itemStyle: { color: c.is_overrun ? "#dc2626" : "#2563eb" } })),
        label: {
          show: true,
          position: "top",
          fontSize: 10,
          formatter: (params) => {
            const item = csv[params.dataIndex];
            return item.is_overrun ? `+${toWan(item.variance)}万` : "";
          },
          color: "#dc2626",
        },
      },
    ],
  });
}
