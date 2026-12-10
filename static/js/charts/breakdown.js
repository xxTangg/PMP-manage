/** 分项预算偏差图与通用 Top-6 横向排行条形图 */

import { esc, fmtMoney, toWan } from "../api.js?v=3.3.0-ontology";
import { initChart, wrapLabel } from "./base.js?v=3.3.0-ontology";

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
    grid: { left: 54, right: 20, top: 36, bottom: 46 },
    xAxis: {
      type: "category",
      data: csv.map((c) => wrapLabel(c.category, 6)),
      axisLabel: { interval: 0, fontSize: 11.5, lineHeight: 15, color: "#334155" },
    },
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

/** 通用 Top-6 横向排行条形图（左侧自动换行不截断 + 右侧留足空间不裁切） */
export function renderSimpleRankingChart(domId, items, options = {}) {
  const { unit = "", valueFormatter, onSelect } = options;
  const rows = [...(items || [])].slice(0, 6).reverse();
  if (!rows.length) return null;

  return initChart(
    domId,
    {
      animationDuration: 220,
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        confine: true,
        formatter: (params) => {
          const row = rows[params[0]?.dataIndex ?? 0];
          if (!row) return "";
          return `<strong>${esc(row.label)}</strong><br/>${esc(row.tooltip || row.valueLabel || "")}`;
        },
      },
      grid: { left: 132, right: 120, top: 10, bottom: 24 },
      xAxis: {
        type: "value",
        name: unit,
        minInterval: unit === "项" || unit === "个" ? 1 : 0,
        splitLine: { lineStyle: { type: "dashed", color: "#e2e8f0" } },
      },
      yAxis: {
        type: "category",
        data: rows.map((r) => wrapLabel(r.label, 8)),
        axisLabel: { color: "#0f172a", fontSize: 11.5, lineHeight: 14, fontWeight: 500 },
        axisTick: { show: false },
      },
      series: [
        {
          type: "bar",
          barMaxWidth: 20,
          cursor: "pointer",
          data: rows.map((r) => ({
            value: r.value,
            raw: r,
            itemStyle: {
              color: r.color || "#ea580c",
              borderRadius: [0, 5, 5, 0],
            },
          })),
          label: {
            show: true,
            position: "right",
            fontSize: 11.5,
            color: "#334155",
            formatter: (p) => {
              const r = p.data.raw;
              return valueFormatter ? valueFormatter(r) : r.shortValueLabel || r.valueLabel || String(p.value);
            },
          },
        },
      ],
    },
    (params) => {
      const r = params.data?.raw;
      if (r && typeof onSelect === "function") onSelect(r.index);
    }
  );
}
