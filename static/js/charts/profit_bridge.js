/** 利润差额瀑布桥图（先收入后成本 · 台阶虚线连接 · 汇总柱中性色区分 · 标签位置统一） */

import { esc, fmtMoney, toWan } from "../api.js?v=3.3.0-ontology";
import { initChart, wrapLabel } from "./base.js?v=3.3.0-ontology";

/** 将利润桥后端长文案映射为 2 行大白话短标签（零省略号、一眼分清收入/成本） */
function formatBridgeLabel(rawItem) {
  const s = String(rawItem || "");
  if (s.includes("已确收") && s.includes("尚未入账")) return "已确收收入\n财务未入账";
  if (s.includes("已发生") && s.includes("尚未入账")) return "已发生成本\n财务未入账";
  if (s.includes("剩余待确收")) return "合同剩余\n待确收收入";
  if (s.includes("待发生剩余成本") || s.includes("ETC")) return "后面预计\n还要花成本";
  return wrapLabel(s, 6);
}

/** 统一利润桥增减项排序：先正向增利（收入），后负向减利（成本），同向保持后端自然逻辑顺序 */
export function orderBridgeItems(bridgeItems) {
  const nonZero = [...(bridgeItems || [])].filter((x) => Math.abs(Number(x.amount || 0)) >= 1);
  const positives = nonZero.filter((x) => Number(x.amount || 0) > 0);
  const negatives = nonZero.filter((x) => Number(x.amount || 0) < 0);
  return [...positives, ...negatives];
}

export function renderProfitBridgeChart(domId, dp) {
  if (!dp) return;
  const finRaw = Number(dp.financial_basis?.profit || 0);
  const mgmtRaw = Number(dp.management_basis?.profit || 0);
  const finVal = toWan(finRaw);
  const mgmtVal = toWan(mgmtRaw);

  const ordered = orderBridgeItems(dp.bridge_items);
  const displayItems = ordered.slice(0, 4);
  if (ordered.length > 4) {
    const restAmt = ordered.slice(4).reduce((acc, x) => acc + Number(x.amount || 0), 0);
    if (Math.abs(restAmt) >= 1) {
      displayItems.push({ item: `其余 ${ordered.length - 4} 项差额`, amount: restAmt });
    }
  }

  const TOTAL_START_COLOR = "#64748b";
  const TOTAL_END_COLOR = "#334155";

  const points = [
    {
      idx: 0,
      label: "账面利润",
      fullLabel: "财务已入账利润",
      y0: 0,
      y1: finVal,
      rawAmt: finRaw,
      deltaWan: finVal,
      cumRaw: finRaw,
      color: TOTAL_START_COLOR,
      labelColor: finVal < 0 ? "#b91c1c" : "#1e293b",
      isTotal: true,
    },
  ];

  let running = finVal;
  let runningRaw = finRaw;
  for (const it of displayItems) {
    const rawAmt = Number(it.amount || 0);
    const deltaWan = toWan(rawAmt);
    const nextVal = Math.round((running + deltaWan) * 100) / 100;
    runningRaw = Math.round((runningRaw + rawAmt) * 100) / 100;
    points.push({
      idx: points.length,
      label: formatBridgeLabel(it.item),
      fullLabel: it.item,
      y0: running,
      y1: nextVal,
      rawAmt,
      deltaWan,
      cumRaw: runningRaw,
      color: deltaWan >= 0 ? "#16a34a" : "#dc2626",
      labelColor: deltaWan >= 0 ? "#15803d" : "#b91c1c",
      isTotal: false,
    });
    running = nextVal;
  }

  const eacIncluded = Boolean(dp.management_basis?.eac_included);
  points.push({
    idx: points.length,
    label: eacIncluded ? "预计完工\n利润" : "经营利润\n(缺剩余成本)",
    fullLabel: eacIncluded ? "预计完工总利润（含未入账与剩余成本）" : "经营测算利润（含未入账，缺剩余成本 ETC）",
    y0: 0,
    y1: mgmtVal,
    rawAmt: mgmtRaw,
    deltaWan: mgmtVal,
    cumRaw: mgmtRaw,
    color: TOTAL_END_COLOR,
    labelColor: mgmtVal < 0 ? "#dc2626" : "#0f766e",
    isTotal: true,
  });

  const allY = [0, ...points.flatMap((p) => [p.y0, p.y1])];
  const minY = Math.min(...allY);
  const maxY = Math.max(...allY);
  const span = Math.max(20, maxY - minY);
  const yMin = minY < 0 ? Math.floor((minY - span * 0.2) / 10) * 10 : 0;
  const yMax = maxY > 0 ? Math.ceil((maxY + span * 0.2) / 10) * 10 : Math.ceil((span * 0.2) / 10) * 10;

  initChart(domId, {
    animationDuration: 240,
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      confine: true,
      formatter: (params) => {
        const idx = params[0]?.dataIndex ?? 0;
        const p = points[idx];
        if (!p) return "";
        const sign = !p.isTotal && p.rawAmt > 0 ? "+" : "";
        const cumLine = !p.isTotal ? `<br/><span style="color:#64748b;">变动后累计：${fmtMoney(p.cumRaw)}</span>` : "";
        return `<strong>${esc(p.fullLabel)}</strong><br/>${sign}${fmtMoney(p.rawAmt)}${cumLine}`;
      },
    },
    grid: { left: 54, right: 18, top: 32, bottom: 50 },
    xAxis: {
      type: "category",
      data: points.map((p) => p.label),
      axisLabel: { interval: 0, fontSize: 11.5, lineHeight: 15, color: "#334155" },
      axisLine: { lineStyle: { color: "#cbd5e1" } },
      axisTick: { show: false },
    },
    yAxis: {
      type: "value",
      name: "万元",
      min: yMin,
      max: yMax,
      splitLine: { lineStyle: { type: "dashed", color: "#e2e8f0" } },
    },
    series: [
      {
        name: "利润桥",
        type: "custom",
        data: points.map((p) => [p.idx, p.y0, p.y1]),
        markLine: {
          silent: true,
          symbol: "none",
          animation: false,
          lineStyle: { color: "#94a3b8", width: 1, type: "solid" },
          label: { show: false },
          data: [{ yAxis: 0 }],
        },
        renderItem(params, api) {
          const idx = params.dataIndex;
          const p = points[idx];
          const [cx, py0] = api.coord([p.idx, p.y0]);
          const [, py1] = api.coord([p.idx, p.y1]);
          const barW = Math.min(46, api.size([1, 0])[0] * 0.56);
          const isZeroBar = Math.abs(py1 - py0) < 2;
          const topY = isZeroBar ? py1 - 1.5 : Math.min(py0, py1);
          const botY = isZeroBar ? py1 + 1.5 : Math.max(py0, py1);
          const h = Math.max(3, botY - topY);

          const labelText = p.isTotal
            ? `${p.deltaWan}万`
            : `${p.deltaWan >= 0 ? "+" : ""}${p.deltaWan}万`;
          const placeBelow = p.isTotal ? p.y1 < 0 : p.deltaWan < 0;
          const textY = placeBelow ? botY + 12 : topY - 9;

          const children = [];
          if (idx < points.length - 1) {
            const [nextCx] = api.coord([p.idx + 1, p.y1]);
            children.push({
              type: "line",
              silent: true,
              shape: {
                x1: cx + barW / 2 + 1,
                y1: py1,
                x2: nextCx - barW / 2 - 1,
                y2: py1,
              },
              style: { stroke: "#94a3b8", lineWidth: 1, lineDash: [3, 3] },
            });
          }

          children.push(
            {
              type: "rect",
              shape: { x: cx - barW / 2, y: topY, width: barW, height: h, r: 4 },
              style: { fill: p.color },
            },
            {
              type: "text",
              style: {
                text: labelText,
                x: cx,
                y: textY,
                textAlign: "center",
                textVerticalAlign: "middle",
                fill: p.labelColor,
                fontSize: 11.5,
                fontWeight: 650,
              },
            }
          );

          return { type: "group", children };
        },
      },
    ],
  });
}
