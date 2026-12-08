/** 5 张核心离线 ECharts 图表封装（恢复原版鲜明配色 · 保留防裁切、防重叠与缺 ETC 灰态区分） */

import { ALERT_COLORS } from "./state.js?v=2.10.1";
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
    const chart = chartInstances[k];
    if (!chart.getDom().isConnected) {
      chart.dispose();
      delete chartInstances[k];
    } else if (chart.getDom().offsetWidth) chart.resize();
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
    label: { fontSize: 12, position: "insideEndTop", distance: 4 },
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
        fontSize: 12,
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
      legend: { top: 0, right: 8, textStyle: { fontSize: 12 } },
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
        axisLabel: { interval: 0, fontSize: 12, lineHeight: 15, hideOverlap: true },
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
            fontSize: 12,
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
      legend: { top: 0, textStyle: { fontSize: 12 } },
      grid: { left: 52, right: 16, top: 34, bottom: 48 },
      xAxis: { type: "category", data: names, axisLabel: { interval: 0, rotate: 14, fontSize: 12, hideOverlap: true } },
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
      legend: { top: 0, textStyle: { fontSize: 12 } },
      grid: { left: 52, right: 16, top: 34, bottom: 48 },
      xAxis: { type: "category", data: names, axisLabel: { interval: 0, rotate: 14, fontSize: 12, hideOverlap: true } },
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

const DAY = 86400000;
const GANTT_COLORS = { plan: "#cbd5e1", done: "#16a34a", active: "#2563eb", late: "#f97316", severe: "#dc2626" };

function timelineDate(value) {
  const match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(value || "");
  if (!match) return null;
  const time = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return new Date(time).getUTCDate() === Number(match[3]) ? time : null;
}

function timelineDay(time) {
  return new Date(time).toISOString().slice(0, 10);
}

export function renderProjectGanttChart(domId, project, metrics, showTasks) {
  const dom = document.getElementById(domId);
  const cutoff = timelineDate(metrics.as_of_date);
  const milestones = metrics.schedule.milestones;
  const payments = metrics.receivable.items.filter((item) => timelineDate(item.planned_date) !== null);
  const dates = ["planned_start", "planned_end", "actual_start", "actual_end"];
  const byDate = (a, b) => {
    const firstDate = (node) => dates.map((key) => timelineDate(node[key])).find((time) => time !== null) ?? Infinity;
    return firstDate(a) - firstDate(b) || 0;
  };
  const rows = [];
  const milestoneRows = new Map();
  let previousEnd = timelineDate(project.start_date);
  function appendRow(node, task, fallback) {
    const planEnd = timelineDate(node.planned_end);
    const rawStart = timelineDate(node.actual_start);
    const rawEnd = timelineDate(node.actual_end);
    const actualStart = rawStart > cutoff ? null : rawStart;
    const actualEnd = rawEnd > cutoff ? null : rawEnd;
    if ([timelineDate(node.planned_start), planEnd, actualStart, actualEnd].every((time) => time === null)) return;
    const planStart = timelineDate(node.planned_start)
      ?? (planEnd === null ? null : node.planned_days > 0 ? planEnd - node.planned_days * DAY : fallback);
    const status = rawEnd > cutoff ? "进行中" : node.status;
    const incompleteDate = status === "已完成" && actualEnd === null;
    const reportedDelay = node.is_delayed || status === "已滞后";
    const end = actualEnd ?? (incompleteDate ? planEnd : actualStart !== null || reportedDelay ? cutoff : null);
    const delay = node.delay_days ?? (planEnd !== null && end !== null && !incompleteDate
      ? Math.max(0, Math.round((end - planEnd) / DAY)) : 0);
    const delayed = !incompleteDate && (delay > 0 || reportedDelay);
    const actualColor = delayed ? GANTT_COLORS[node.alert_level === "红" ? "severe" : "late"]
      : GANTT_COLORS[status === "已完成" ? "done" : "active"];
    rows.push({
      node, task, status, name: node.name || node.task_name, planStart, planEnd, actualStart, actualEnd, end,
      incompleteDate, delay, delayed, actualColor, payments: [],
    });
  }
  for (const milestone of [...milestones].sort(byDate)) {
    const index = rows.length;
    appendRow(milestone, false, previousEnd);
    if (rows.length > index) {
      const matches = milestoneRows.get(milestone.name) || [];
      matches.push(index);
      milestoneRows.set(milestone.name, matches);
    }
    if (showTasks) {
      let taskFallback = timelineDate(milestone.planned_start);
      for (const task of [...(milestone.tasks || [])].sort(byDate)) {
        appendRow(task, true, taskFallback);
        taskFallback = timelineDate(task.planned_end) ?? taskFallback;
      }
    }
    previousEnd = timelineDate(milestone.planned_end) ?? previousEnd;
  }
  if (!rows.length) {
    chartInstances[domId]?.dispose();
    delete chartInstances[domId];
    dom.style.removeProperty("height");
    dom.innerHTML = '<p class="gantt-empty">暂无可绘制的进度日期。可上传附件 6 或附件 11 补充计划和实际进度。</p>';
    return false;
  }
  const bars = [];
  const markers = new Map();
  const paymentRow = rows.length;
  for (const payment of payments) {
    const candidates = milestoneRows.get(payment.precondition_milestone);
    const index = candidates?.length === 1 ? candidates[0] : paymentRow;
    if (index === rows.length) rows.push({ name: "回款节点", payments: [] });
    rows[index].payments.push(payment);
    const time = timelineDate(payment.planned_date);
    const key = `${index}:${time}`;
    if (!markers.has(key)) markers.set(key, { value: [time, index], payments: [] });
    markers.get(key).payments.push(payment);
  }
  for (const [index, row] of rows.entries()) {
    if (!row.node) continue;
    const { planStart, planEnd, actualStart, end, incompleteDate, actualColor, delayed, delay } = row;
    function addBar(start, finish, actual, color, dashed, label) {
      if (start === null && finish === null) return;
      const right = finish ?? start;
      bars.push({ value: [start === null || start > right ? right : start, right, index],
        actual, color, dashed, label });
    }
    addBar(planStart, planEnd, false, GANTT_COLORS.plan);
    const missingStart = delayed && actualStart === null && row.actualEnd === null;
    addBar(actualStart ?? (incompleteDate && planEnd !== null ? planStart : null), end, true,
      actualColor, incompleteDate || missingStart, incompleteDate ? "缺实际完成日" : delayed ? (delay ? `+${delay}天` : "延期") : "");
  }
  const paymentTooltip = ({ payments: items }) => items.map((item) =>
    `<strong>${esc(item.name)}</strong> · ${esc(item.planned_date)}<br>未收 ${item.planned_amount == null ? "待核对" : fmtMoney(item.unpaid_amount)} · ${esc(item.precondition_status)}`
  ).join("<br>");
  const range = [cutoff, ...bars.flatMap(({ value }) => value.slice(0, 2)), ...[...markers.values()].map(({ value }) => value[0])];
  const start = Math.min(...range);
  const end = Math.max(...range);
  const padding = Math.max(DAY, Math.ceil((end - start) * .05));
  dom.style.height = `${Math.max(200, Math.min(520, rows.length * 44 + 72))}px`;
  dom.replaceChildren();
  initChart(domId, {
    useUTC: true,
    animation: false,
    aria: { enabled: true, label: { description: "项目甘特图：计划、实际进度和合同回款节点。日期明细见数据依据。" } },
    grid: { left: 197, right: rows.length > 10 ? 28 : 12, top: 29, bottom: 35 },
    xAxis: { type: "time", min: start - padding, max: end + padding, axisLabel: { fontSize: 12, hideOverlap: true },
      splitLine: { show: true, lineStyle: { color: "#e2e8f0" } } },
    yAxis: { type: "category", inverse: true, data: rows.map((_, index) => String(index)),
      axisTick: { show: false }, axisLabel: { fontSize: 12, width: 185, overflow: "truncate",
        formatter: (value) => `${rows[value].task ? "　↳ " : ""}${rows[value].name}` } },
    media: [
      { query: { maxWidth: 550 }, option: { grid: { left: 110 }, yAxis: { axisLabel: { width: 98 } } } },
      { option: { grid: { left: 197 }, yAxis: { axisLabel: { width: 185 } } } },
    ],
    dataZoom: rows.length > 10 ? [{ type: "slider", yAxisIndex: 0, startValue: 0, endValue: 9,
      width: 10, right: 4, filterMode: "none", showDetail: false }] : [],
    tooltip: { confine: true, extraCssText: "white-space:normal;max-width:260px", formatter: ({ data, seriesType }) => {
      if (seriesType === "scatter") return paymentTooltip(data);
      const row = rows[data.value[2]];
      const dateText = (value) => value === null ? "—" : timelineDay(value);
      return `<strong>${esc(row.name)}${row.node.is_final_acceptance ? "（终验）" : ""}</strong><br>
        计划 ${dateText(row.planStart)} 至 ${dateText(row.planEnd)}<br>
        实际 ${row.actualStart === null ? "缺实际开始日" : dateText(row.actualStart)}
        ${row.incompleteDate ? " · 缺实际完成日" : row.actualEnd !== null ? " 至 " + dateText(row.actualEnd) : ""}<br>
        ${esc(row.status || "状态待补")}${row.node.progress_pct != null ? ` · 完成 ${esc(row.node.progress_pct)}%` : ""}
        ${row.delay > 0 ? ` · 延期 ${row.delay} 天` : ""}
        ${row.payments.length ? "<br>" + paymentTooltip(row) : ""}`;
    } },
    series: [{
      type: "custom", data: bars, encode: { x: [0, 1], y: 2 }, clip: true,
      markLine: { silent: true, symbol: "none", lineStyle: { color: "#b91c1c", type: "dashed" },
        label: { formatter: "截止日", position: "insideStartTop", rotate: 0, color: "#b91c1c" }, data: [{ xAxis: cutoff }] },
      renderItem(params, api) {
        const style = bars[params.dataIndex];
        const [x, middle] = api.coord([api.value(0), api.value(2)]);
        const [right] = api.coord([api.value(1), api.value(2)]);
        const y = middle + (style.actual ? 7 : -6);
        const paint = style.dashed ? { fill: "#fff", stroke: style.color, lineDash: [3, 2], lineWidth: 1.5 }
          : { fill: style.color };
        const shape = right - x < 5
          ? { type: "polygon", shape: { points: [[x, y - 5], [x + 5, y], [x, y + 5], [x - 5, y]] }, style: paint }
          : { type: "rect", shape: { x, y: y - 4, width: right - x, height: 8, r: 2 }, style: paint };
        const label = style.label && (right + 8 < params.coordSys.x + params.coordSys.width - 62)
          ? { type: "text", style: { text: style.label, x: right + 6, y, align: "left", verticalAlign: "middle",
            fill: style.dashed ? "#475569" : "#9a3412", fontSize: 12 } } : null;
        if (style.label && !label) {
          return { type: "group", children: [shape, { type: "text", style: {
            text: style.label, x: right - 5, y: y + 12, align: "right", verticalAlign: "middle", fill: "#9a3412", fontSize: 12,
          } }] };
        }
        return label ? { type: "group", children: [shape, label] } : shape;
      },
    }, {
      type: "scatter", symbol: "diamond", symbolSize: 13, z: 5, symbolOffset: [0, "-55%"],
      data: [...markers.values()].map((marker) => ({ ...marker, itemStyle: { opacity: 1, borderColor: "#fff",
        borderWidth: 1, color: marker.payments.some((item) => item.unpaid_amount > 0 && timelineDate(item.planned_date) < cutoff)
          ? GANTT_COLORS.severe
          : marker.payments.some((item) => item.unpaid_amount > 0) ? GANTT_COLORS.active
          : marker.payments.some((item) => item.planned_amount == null) ? "#64748b" : GANTT_COLORS.done,
      } })),
    }],
  });
  return true;
}

export function renderCostStructureChart(structureDomId, m) {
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
    legend: { top: 0, textStyle: { fontSize: 12 } },
    grid: { left: 54, right: 20, top: 32, bottom: 32 },
    xAxis: { type: "category", data: csv.map((c) => shortName(c.category, 6)), axisLabel: { interval: 0, fontSize: 12, hideOverlap: true } },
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
          fontSize: 12,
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
