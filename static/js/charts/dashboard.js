/** 驾驶舱核心图表：风险矩阵、逾期账龄、成本利润预测、月度趋势、逾期爬坡 */

import { ALERT_COLORS } from "../state.js?v=3.9.0-pmap";
import { esc, fmtMoney, shortName, toWan } from "../api.js?v=3.9.0-pmap";
import { initChart } from "./base.js?v=3.9.0-pmap";

/** 图 1：项目风险矩阵气泡图 */
export function renderRiskMatrixChart(domId, matrixItems, onSelectProject) {
  if (!Array.isArray(matrixItems) || !matrixItems.length) {
    initChart(domId, {
      title: { text: "暂无可绘制的项目风险矩阵数据", left: "center", top: "center", textStyle: { color: "#94a3b8", fontSize: 13, fontWeight: "normal" } },
    });
    return;
  }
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
      symbolSize: (val) => Math.max(16, Math.min(48, Math.sqrt(val[2] || 0) * 1.8)),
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
  if (!Array.isArray(agingBuckets) || !agingBuckets.length) {
    initChart(domId, {
      title: { text: "暂无逾期账龄数据", left: "center", top: "center", textStyle: { color: "#94a3b8", fontSize: 13, fontWeight: "normal" } },
    });
    return;
  }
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
  if (!Array.isArray(cpList) || !cpList.length) {
    const emptyOpt = {
      title: { text: "暂无成本与利润预测数据", left: "center", top: "center", textStyle: { color: "#94a3b8", fontSize: 13, fontWeight: "normal" } },
    };
    initChart(costDomId, emptyOpt);
    initChart(profitDomId, emptyOpt);
    return;
  }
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
            value: x.eac_reliable ? toWan(x.eac_cost) : null,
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
            value: x.eac_reliable && x.estimated_gross_profit != null ? toWan(x.estimated_gross_profit) : null,
            itemStyle: { color: !x.eac_reliable ? "#94a3b8" : x.estimated_gross_profit < 0 ? "#dc2626" : x.estimated_margin_rate < x.target_margin_rate ? "#f97316" : "#16a34a" },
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
  if (!Array.isArray(trend) || !trend.length) {
    initChart(domId, {
      title: { text: "暂无月度收支趋势数据", left: "center", top: "center", textStyle: { color: "#94a3b8", fontSize: 13, fontWeight: "normal" } },
    });
    return;
  }
  initChart(domId, {
    tooltip: { trigger: "axis", confine: true },
    legend: { top: 0, textStyle: { fontSize: 12 } },
    grid: { left: 58, right: 24, top: 40, bottom: 32 },
    xAxis: { type: "category", data: trend.map((t) => t.month), axisLabel: { hideOverlap: true } },
    yAxis: { type: "value", name: "万元", splitLine: { lineStyle: { type: "dashed", color: "#e2e8f0" } } },
    series: [
      {
        name: "净现金流",
        type: "bar",
        barMaxWidth: 28,
        data: trend.map((t) => ({
          value: toWan(t.net_cash_flow),
          itemStyle: { color: t.net_cash_flow >= 0 ? "rgba(22,163,74,0.28)" : "rgba(220,38,38,0.28)" },
        })),
      },
      { name: "确认收入", type: "line", smooth: true, data: trend.map((t) => toWan(t.recognized_revenue)), itemStyle: { color: "#2563eb" }, lineStyle: { width: 2.5 } },
      { name: "实际成本", type: "line", smooth: true, data: trend.map((t) => toWan(t.actual_cost)), itemStyle: { color: "#64748b" }, lineStyle: { width: 2, type: "dashed" } },
      { name: "回款到账", type: "line", smooth: true, data: trend.map((t) => toWan(t.received_amount)), itemStyle: { color: "#16a34a" }, lineStyle: { width: 2.5 } },
      { name: "现金支出", type: "line", smooth: true, data: trend.map((t) => toWan(t.cash_outflow)), itemStyle: { color: "#dc2626" }, lineStyle: { width: 2.5 } },
    ],
  });
}

/** 图 6：v3.0 全公司 30/60/90 天不作为逾期应收爬坡曲线 */
export function renderOverdueClimbingChart(domId, pf) {
  if (!pf) return;
  const pts = [
    ["当前", toWan(pf.current_overdue || 0)],
    ["30天后", toWan(pf.projected_overdue_30d || 0)],
    ["60天后", toWan(pf.projected_overdue_60d || 0)],
    ["90天后", toWan(pf.projected_overdue_90d || 0)],
  ];
  initChart(domId, {
    tooltip: {
      trigger: "axis",
      confine: true,
      formatter: (params) => {
        const p = params[0];
        return `<strong>${esc(p.name)}</strong><br/>预计逾期应收总额：<strong>¥${p.value}万</strong>`;
      },
    },
    grid: { left: 56, right: 24, top: 26, bottom: 26 },
    xAxis: { type: "category", data: pts.map((x) => x[0]), axisLabel: { fontSize: 12 } },
    yAxis: { type: "value", name: "万元", splitLine: { lineStyle: { type: "dashed", color: "#e2e8f0" } } },
    series: [
      {
        name: "预计逾期应收",
        type: "line",
        smooth: true,
        symbolSize: 8,
        data: pts.map((x) => x[1]),
        itemStyle: { color: "#dc2626" },
        lineStyle: { width: 2.5, color: "#dc2626" },
        areaStyle: { color: "rgba(220,38,38,0.10)" },
        label: { show: true, position: "top", fontSize: 11.5, formatter: (p) => `¥${p.value}万`, color: "#991b1b" },
      },
    ],
  });
}

/** 图 7：全盘商业转化漏斗（合同 → 成本 → 结算 → 收入 → 开票 → 实收 → 到期未收） */
export function renderCommercialFunnelChart(domId, funnelData) {
  const totalContract = Number(funnelData?.contract_amount || 0);
  if (!funnelData || totalContract <= 0) {
    initChart(domId, {
      title: { text: "暂无商业转化漏斗数据", left: "center", top: "center", textStyle: { color: "#94a3b8", fontSize: 13, fontWeight: "normal" } },
    });
    return;
  }

  const nodes = [
    { name: "合同总额", key: "contract_amount", color: "#64748b" },
    { name: "实际成本", key: "actual_cost", color: "#3b82f6" },
    { name: "审定结算", key: "approved_settlement_amount", color: "#8b5cf6" },
    { name: "确认收入", key: "recognized_revenue", color: "#0ea5e9" },
    { name: "已开票", key: "invoiced_amount", color: "#f59e0b" },
    { name: "累计实收", key: "received_amount", color: "#16a34a" },
    { name: "到期未收", key: "due_unpaid_amount", color: "#dc2626" },
  ];

  const submittedAmt = Number(funnelData.submitted_settlement_amount || 0);
  const deductedAmt = Number(funnelData.deducted_settlement_amount || 0);
  const overdueGe1m = Number(funnelData.overdue_ge1m_amount || 0);

  initChart(domId, {
    tooltip: {
      trigger: "axis",
      confine: true,
      axisPointer: { type: "shadow" },
      formatter: (params) => {
        const item = params[0]?.data?.raw;
        if (!item) return "";
        const amt = Number(funnelData[item.key] || 0);
        const pct = totalContract > 0 ? ((amt / totalContract) * 100).toFixed(1) : "0.0";
        let extra = "";
        if (item.key === "approved_settlement_amount") {
          extra = `<br/>累计申报结算：${fmtMoney(submittedAmt)} · 审减：${fmtMoney(deductedAmt)}`;
        } else if (item.key === "due_unpaid_amount") {
          extra = `<br/>其中满月督办逾期：${fmtMoney(overdueGe1m)}`;
        }
        return `<strong>${esc(item.name)}</strong><br/>金额：<strong>${fmtMoney(amt)}</strong>（占合同额 ${pct}%）${extra}`;
      },
    },
    grid: { left: 56, right: 20, top: 36, bottom: 40 },
    xAxis: {
      type: "category",
      data: nodes.map((n) => n.name),
      axisLabel: { interval: 0, fontSize: 11.5, color: "#334155" },
    },
    yAxis: {
      type: "value",
      name: "万元",
      splitLine: { lineStyle: { type: "dashed", color: "#e2e8f0" } },
    },
    series: [
      {
        type: "bar",
        barMaxWidth: 36,
        data: nodes.map((n) => {
          const rawAmt = Number(funnelData[n.key] || 0);
          return {
            value: toWan(rawAmt) ?? 0,
            itemStyle: { color: n.color, borderRadius: [6, 6, 0, 0] },
            raw: n,
          };
        }),
        label: {
          show: true,
          position: "top",
          fontSize: 11,
          color: "#334155",
          formatter: (p) => {
            const v = Number(p.value || 0);
            return v > 0 ? `¥${v}万` : "0";
          },
        },
      },
    ],
  });
}
