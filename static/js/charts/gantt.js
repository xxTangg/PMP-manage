/** 项目进度与回款节点甘特图 */

import { esc, fmtMoney } from "../api.js?v=3.3.0-ontology";
import { disposeChart, initChart } from "./base.js?v=3.3.0-ontology";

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
    disposeChart(domId);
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
      bars.push({
        value: [start === null || start > right ? right : start, right, index],
        actual, color, dashed, label,
      });
    }
    addBar(planStart, planEnd, false, GANTT_COLORS.plan);
    const missingStart = delayed && actualStart === null && row.actualEnd === null;
    addBar(
      actualStart ?? (incompleteDate && planEnd !== null ? planStart : null), end, true,
      actualColor, incompleteDate || missingStart,
      incompleteDate ? "缺实际完成日" : delayed ? (delay ? `+${delay}天` : "延期") : ""
    );
  }

  const paymentTooltip = ({ payments: items }) => items.map((item) =>
    `<strong>${esc(item.name)}</strong> · ${esc(item.planned_date)}<br>未收 ${item.planned_amount == null ? "待核对" : fmtMoney(item.unpaid_amount)} · ${esc(item.precondition_status)}`
  ).join("<br>");

  const range = [cutoff, ...bars.flatMap(({ value }) => value.slice(0, 2)), ...[...markers.values()].map(({ value }) => value[0])];
  const start = Math.min(...range);
  const end = Math.max(...range);
  const padding = Math.max(DAY, Math.ceil((end - start) * 0.05));
  dom.style.height = `${Math.max(200, Math.min(520, rows.length * 44 + 72))}px`;
  dom.replaceChildren();

  initChart(domId, {
    useUTC: true,
    animation: false,
    aria: { enabled: true, label: { description: "项目甘特图：计划、实际进度和合同回款节点。日期明细见数据依据。" } },
    grid: { left: 197, right: rows.length > 10 ? 28 : 12, top: 29, bottom: 35 },
    xAxis: {
      type: "time", min: start - padding, max: end + padding,
      axisLabel: { fontSize: 12, hideOverlap: true },
      splitLine: { show: true, lineStyle: { color: "#e2e8f0" } },
    },
    yAxis: {
      type: "category", inverse: true, data: rows.map((_, index) => String(index)),
      axisTick: { show: false },
      axisLabel: {
        fontSize: 12, width: 185, overflow: "truncate",
        formatter: (value) => `${rows[value].task ? "　↳ " : ""}${rows[value].name}`,
      },
    },
    media: [
      { query: { maxWidth: 550 }, option: { grid: { left: 110 }, yAxis: { axisLabel: { width: 98 } } } },
      { option: { grid: { left: 197 }, yAxis: { axisLabel: { width: 185 } } } },
    ],
    dataZoom: rows.length > 10 ? [{
      type: "slider", yAxisIndex: 0, startValue: 0, endValue: 9,
      width: 10, right: 4, filterMode: "none", showDetail: false,
    }] : [],
    tooltip: {
      confine: true,
      extraCssText: "white-space:normal;max-width:260px",
      formatter: ({ data, seriesType }) => {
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
      },
    },
    series: [{
      type: "custom", data: bars, encode: { x: [0, 1], y: 2 }, clip: true,
      markLine: {
        silent: true, symbol: "none", lineStyle: { color: "#b91c1c", type: "dashed" },
        label: { formatter: "截止日", position: "insideStartTop", rotate: 0, color: "#b91c1c" },
        data: [{ xAxis: cutoff }],
      },
      renderItem(params, api) {
        const style = bars[params.dataIndex];
        const [x, middle] = api.coord([api.value(0), api.value(2)]);
        const [right] = api.coord([api.value(1), api.value(2)]);
        const y = middle + (style.actual ? 7 : -6);
        const paint = style.dashed
          ? { fill: "#fff", stroke: style.color, lineDash: [3, 2], lineWidth: 1.5 }
          : { fill: style.color };
        const shape = right - x < 5
          ? { type: "polygon", shape: { points: [[x, y - 5], [x + 5, y], [x, y + 5], [x - 5, y]] }, style: paint }
          : { type: "rect", shape: { x, y: y - 4, width: right - x, height: 8, r: 2 }, style: paint };
        const label = style.label && (right + 8 < params.coordSys.x + params.coordSys.width - 62)
          ? { type: "text", style: { text: style.label, x: right + 6, y, align: "left", verticalAlign: "middle", fill: style.dashed ? "#475569" : "#9a3412", fontSize: 12 } }
          : null;
        if (style.label && !label) {
          return {
            type: "group",
            children: [shape, {
              type: "text",
              style: { text: style.label, x: right - 5, y: y + 12, align: "right", verticalAlign: "middle", fill: "#9a3412", fontSize: 12 },
            }],
          };
        }
        return label ? { type: "group", children: [shape, label] } : shape;
      },
    }, {
      type: "scatter", symbol: "diamond", symbolSize: 13, z: 5, symbolOffset: [0, "-55%"],
      data: [...markers.values()].map((marker) => ({
        ...marker,
        itemStyle: {
          opacity: 1, borderColor: "#fff", borderWidth: 1,
          color: marker.payments.some((item) => item.unpaid_amount > 0 && timelineDate(item.planned_date) < cutoff)
            ? GANTT_COLORS.severe
            : marker.payments.some((item) => item.unpaid_amount > 0) ? GANTT_COLORS.active
            : marker.payments.some((item) => item.planned_amount == null) ? "#64748b" : GANTT_COLORS.done,
        },
      })),
    }],
  });
  return true;
}
