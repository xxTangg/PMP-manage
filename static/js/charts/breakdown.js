/** 分项预算偏差图与通用 Top-6 横向排行条形图 */

import { esc, fmtMoney, toWan } from "../api.js?v=3.9.0-pmap";
import { initChart, wrapLabel } from "./base.js?v=3.9.0-pmap";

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
          偏差：<strong style="color:${item.is_overrun ? "#dc2626" : "#15803d"}">${item.variance >= 0 ? "+" : ""}${fmtMoney(item.variance)} (${item.variance_pct != null ? `${item.variance_pct >= 0 ? "+" : ""}${item.variance_pct}%` : "无预算基准"})</strong>`;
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

const DIM_SHORT_NAMES = {
  "成本燃尽与毛利": "成本与毛利",
  "进度与产值斜率": "进度斜率",
  "30/60/90天回款与现金流": "回款现金流",
  "合同变更与增补滞后": "变更滞后",
  "里程碑-回款连锁延期": "里程碑连锁",
  "外包依赖与资源集中度": "资源与外包",
};

const DIM_RISK_SCORE = {
  "恶化": 92,
  "关注": 58,
  "数据不足": 0,
  "可控": 18,
};

/** 六维风险雷达图（外扩代表风险压力越高，红/橙区域一眼定位短板） */
export function renderSixDimRadarChart(domId, dimensions, options = {}) {
  const { onSelect } = options;
  const list = dimensions || [];
  if (!list.length) return null;

  const hasBad = list.some((d) => d.status === "恶化");
  const hasWarn = list.some((d) => d.status === "关注");
  const strokeColor = hasBad ? "#dc2626" : hasWarn ? "#ea580c" : "#16a34a";
  const areaColor = hasBad ? "rgba(220, 38, 38, 0.16)" : hasWarn ? "rgba(234, 88, 12, 0.15)" : "rgba(22, 163, 74, 0.14)";

  const values = list.map((d) => DIM_RISK_SCORE[d.status] ?? 0);
  const indicators = list.map((d) => {
    const short = DIM_SHORT_NAMES[d.dimension] || d.dimension;
    const tag = d.status === "恶化" ? "bad" : d.status === "关注" ? "warn" : d.status === "可控" ? "ok" : "muted";
    return { name: `${short}\n{${tag}|${d.status}}`, max: 100 };
  });

  const inst = initChart(domId, {
    animationDuration: 260,
    tooltip: {
      trigger: "item",
      confine: true,
      formatter: () =>
        list
          .map((d) => {
            const color = d.status === "恶化" ? "#dc2626" : d.status === "关注" ? "#ea580c" : "#15803d";
            return `<div style="display:flex;justify-content:space-between;gap:14px;line-height:1.6;">
              <span>${esc(d.dimension)}</span>
              <strong style="color:${color}">${esc(d.status)}</strong>
            </div>`;
          })
          .join(""),
    },
    radar: {
      center: ["50%", "52%"],
      radius: "62%",
      splitNumber: 3,
      triggerEvent: true,
      axisName: {
        color: "#0f172a",
        fontSize: 11.5,
        fontWeight: 600,
        lineHeight: 16,
        rich: {
          bad: { color: "#dc2626", fontSize: 10.5, fontWeight: 700, align: "center" },
          warn: { color: "#ea580c", fontSize: 10.5, fontWeight: 700, align: "center" },
          ok: { color: "#15803d", fontSize: 10.5, fontWeight: 600, align: "center" },
          muted: { color: "#64748b", fontSize: 10.5, align: "center" },
        },
      },
      splitLine: { lineStyle: { color: "#e2e8f0" } },
      splitArea: { areaStyle: { color: ["#ffffff", "#f8fafc"] } },
      axisLine: { lineStyle: { color: "#cbd5e1" } },
      indicator: indicators,
    },
    series: [
      {
        type: "radar",
        symbol: "circle",
        symbolSize: 7,
        lineStyle: { color: strokeColor, width: 2 },
        itemStyle: { color: strokeColor, borderColor: "#fff", borderWidth: 1.5 },
        areaStyle: { color: areaColor },
        data: [{ value: values, name: "六维风险压力" }],
      },
    ],
  });

  if (inst && typeof onSelect === "function") {
    inst.on("click", (params) => {
      if (params.componentType === "radar" && typeof params.name === "string") {
        const idx = list.findIndex((d) => params.name.startsWith(DIM_SHORT_NAMES[d.dimension] || d.dimension));
        if (idx >= 0) onSelect(idx);
      }
    });
  }
  return inst;
}
