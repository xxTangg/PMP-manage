/** 经营分析中心：盈利与成本 / 回款与资金 / 交付与资源 / 趋势与对标（统一跨项目分析与公司级趋势） */

import { state } from "../state.js?v=3.9.0-pmap";
import { alertBadge, api, esc, fmtMoney, refreshProjectsCache } from "../api.js?v=3.9.0-pmap";
import { openAnomalyDrawer } from "../anomaly_drawer.js?v=3.9.0-pmap";
import {
  renderDashboardForecastCharts,
  renderMonthlyTrendChart,
  renderOverdueAgingChart,
  renderOverdueClimbingChart,
  renderRiskMatrixChart,
} from "../charts.js?v=3.9.0-pmap";
import { renderPortfolioSection } from "./impact/portfolio.js?v=3.9.0-pmap";
import { sendPromptToAi } from "./impact/shared.js?v=3.9.0-pmap";
import { renderEntityGraphSection } from "./entity_graph.js?v=3.9.0-pmap";

const ANALYTICS_TABS = [
  { key: "profit", label: "盈利与成本", dims: [["cost", "费用超支科目"], ["inventory", "滞留存货敞口"]] },
  { key: "cash", label: "回款与资金", dims: [["customer", "同客户逾期"]] },
  { key: "delivery", label: "交付与资源", dims: [["labor", "工时分摊异常"], ["manager", "经理负荷过载"], ["gaps", "高频缺失环节"]] },
  { key: "trend", label: "趋势与对标", dims: [] },
  { key: "entities", label: "实体关联网络", dims: [] },
];

export async function renderAnalyticsCenter(switchView) {
  if (!state.projectsCache.length) await refreshProjectsCache();
  const el = document.getElementById("view-analytics");
  const activeTab = ANALYTICS_TABS.find((t) => t.key === state.analyticsTab) || ANALYTICS_TABS[0];

  el.innerHTML = `
    <div class="page-stack">
      <div class="filter-bar filter-bar-spread">
        <div class="seg-tabs" role="tablist" aria-label="经营分析维度">
          ${ANALYTICS_TABS.map((t) => `
            <button type="button" class="seg-tab ${t.key === activeTab.key ? "active" : ""}" data-ana-tab="${t.key}" aria-pressed="${t.key === activeTab.key}">
              ${t.label}
            </button>
          `).join("")}
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-ana-summary">生成经营分析摘要</button>
      </div>
      <div id="analytics-center-body" class="page-stack">
        <div class="data-panel"><div class="detail-panel-body muted">正在加载公司级经营分析数据…</div></div>
      </div>
    </div>
  `;

  el.querySelectorAll("[data-ana-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextTab = btn.dataset.anaTab;
      if (typeof switchView === "function") {
        switchView("analytics", null, { analyticsTab: nextTab });
      } else {
        state.analyticsTab = nextTab;
        renderAnalyticsCenter(switchView);
      }
    });
  });

  el.querySelector("#btn-ana-summary")?.addEventListener("click", () => {
    sendPromptToAi("请按盈利与成本、回款与资金、交付与资源三个维度，汇总全公司最需要优先治理的 3 个系统性问题。");
  });

  const body = el.querySelector("#analytics-center-body");
  if (activeTab.key === "entities") {
    await renderEntityGraphSection(body, switchView);
    return;
  }
  const [dashData, portfolio] = await Promise.all([
    api("/api/dashboard"),
    state.impactPortfolioCache ? Promise.resolve(state.impactPortfolioCache) : api("/api/correlations/portfolio"),
  ]);
  state.impactPortfolioCache = portfolio;
  if (state.currentView !== "analytics") return;

  if (activeTab.key === "trend") {
    renderTrendAndBenchmark(body, dashData, switchView);
    return;
  }

  // 盈利与成本 / 回款与资金 / 交付与资源：展示子专题切换 + 左图右钻 + 配套公司级图表
  const validDims = activeTab.dims.map(([k]) => k);
  if (!validDims.includes(state.impactPortfolioDim)) {
    state.impactPortfolioDim = validDims[0];
    state.impactPortfolioDimPinned = true;
  }

  body.innerHTML = `
    ${activeTab.dims.length > 1 ? `
      <div class="filter-bar" style="padding:6px 12px;">
        <span class="muted" style="font-size:12px;">专题维度：</span>
        <div class="seg-tabs">
          ${activeTab.dims.map(([k, lbl]) => `
            <button type="button" class="seg-tab ${state.impactPortfolioDim === k ? "active" : ""}" data-ana-dim="${k}" aria-pressed="${state.impactPortfolioDim === k}">${lbl}</button>
          `).join("")}
        </div>
      </div>
    ` : ""}
    <div id="ana-portfolio-slot"></div>
    <div id="ana-extra-chart-slot"></div>
  `;

  body.querySelectorAll("[data-ana-dim]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.impactPortfolioDim = btn.dataset.anaDim;
      state.impactPortfolioDimPinned = true;
      renderAnalyticsCenter(switchView);
    });
  });

  renderPortfolioSection(body.querySelector("#ana-portfolio-slot"), portfolio, switchView);

  const extraSlot = body.querySelector("#ana-extra-chart-slot");
  const charts = dashData.charts || {};
  if (activeTab.key === "profit") {
    extraSlot.innerHTML = `
      <section class="data-panel">
        <div class="data-panel-header"><h2 class="data-panel-title">重点项目成本与毛利预测对比</h2></div>
        <div class="detail-panel-body">
          <div class="grid-2">
            <div><div class="muted detail-caption" style="margin-bottom:6px;">成本预算 vs 预计完工</div><div id="ana-cost-forecast" class="chart-box-sm"></div></div>
            <div><div class="muted detail-caption" style="margin-bottom:6px;">收入与毛利预测</div><div id="ana-profit-forecast" class="chart-box-sm"></div></div>
          </div>
        </div>
      </section>
    `;
    renderDashboardForecastCharts("ana-cost-forecast", "ana-profit-forecast", charts.cost_profit_forecast, openAnomalyDrawer);
  } else if (activeTab.key === "cash") {
    extraSlot.innerHTML = `
      <section class="data-panel">
        <div class="data-panel-header"><h2 class="data-panel-title">回款逾期账龄分布（自然月四档）</h2></div>
        <div class="detail-panel-body"><div id="ana-overdue-aging" class="chart-box"></div></div>
      </section>
    `;
    renderOverdueAgingChart("ana-overdue-aging", charts.overdue_aging_buckets, openAnomalyDrawer);
  } else if (activeTab.key === "delivery") {
    extraSlot.innerHTML = `
      <section class="data-panel">
        <div class="data-panel-header"><h2 class="data-panel-title">项目进度滞后与成本超支矩阵</h2></div>
        <div class="detail-panel-body"><div id="ana-risk-matrix" class="chart-box"></div></div>
      </section>
    `;
    renderRiskMatrixChart("ana-risk-matrix", charts.risk_matrix, openAnomalyDrawer);
  }
}

function renderTrendAndBenchmark(body, data, switchView) {
  const pf = data.portfolio_forecast || null;
  const charts = data.charts || {};
  const top5 = pf?.top_worsening_projects || [];

  body.innerHTML = `
    ${pf ? `
      <section class="data-panel">
        <div class="data-panel-header">
          <div>
            <h2 class="data-panel-title">全公司 30/60/90 天风险演进预测</h2>
            <div class="data-panel-caption">基于当前成本消耗速率与回款节点推算的未来敞口</div>
          </div>
        </div>
        <div class="detail-panel-body">
          <div class="sandbox-summary-strip">
            <div><span class="muted">预计新增红灯（30/60/90天）</span><strong class="num ${pf.projected_new_red_60d > 0 ? "text-red" : ""}">${pf.projected_new_red_30d} / ${pf.projected_new_red_60d} / ${pf.projected_new_red_90d} 项</strong></div>
            <div><span class="muted">逾期应收预测（30天 → 60天）</span><strong class="num ${pf.projected_overdue_60d > pf.current_overdue ? "text-red" : ""}">${fmtMoney(pf.projected_overdue_30d)} → ${fmtMoney(pf.projected_overdue_60d)}</strong></div>
            <div><span class="muted">60天预计资金缺口</span><strong class="num ${pf.projected_cash_gap_60d > 0 ? "text-orange" : ""}">${fmtMoney(pf.projected_cash_gap_60d)}</strong></div>
            <div><span class="muted">60天预计转亏</span><strong class="num">${pf.projected_new_loss_60d} 项</strong></div>
          </div>
          <div id="ana-overdue-climbing" class="chart-box-compact"></div>
        </div>
        ${top5.length ? `<div class="table-wrap"><table class="data-table">
          <thead><tr><th>高风险 Top 5 项目</th><th>趋势 / 预算水位</th><th>首要风险原因</th><th>最近预警节点</th></tr></thead>
          <tbody>${top5.map((w) => `<tr class="clickable" data-ana-open-proj="${w.id}">
            <td><strong>${esc(w.name)}</strong><div class="muted">${esc(w.project_code)} · ${esc(w.project_manager)}</div></td>
            <td>${alertBadge(w.overall_alert_level)} <span class="badge badge-status">${esc(w.trajectory_verdict)} ${w.slippage_score}分</span></td>
            <td>${esc(w.primary_lesion)}</td>
            <td>${w.next_breach ? `<span class="badge badge-${esc(w.next_breach.projected_alert_level || "橙")}">${esc(w.next_breach.horizon)}</span> ${esc(w.next_breach.event_title)}` : `<span class="muted">暂无90天内预警</span>`}</td>
          </tr>`).join("")}</tbody>
        </table></div>` : ""}
      </section>
    ` : ""}

    <section class="data-panel">
      <div class="data-panel-header">
        <div>
          <h2 class="data-panel-title">分支机构经营与毛利对标</h2>
          <div class="data-panel-caption">点击分支机构行，下钻至项目管理台账</div>
        </div>
      </div>
      ${(data.by_branch || []).length ? `<div class="table-wrap"><table class="data-table">
        <thead><tr><th>分支机构</th><th>项目数 · 红 / 橙</th><th class="num">合同总额</th><th class="num">实际 / EAC 成本</th>
          <th class="num">加权预计毛利率 / 控制线</th><th class="num">回款率 / 逾期额</th><th class="num">净现金流</th></tr></thead>
        <tbody>${data.by_branch.map((b) => `
          <tr class="clickable" data-ana-branch="${esc(b.branch)}">
            <td><strong>${esc(b.branch)}</strong></td>
            <td class="num">${b.count} 项 · <span class="${b.red_count > 0 ? "text-red" : ""}">${b.red_count}</span> / <span class="${b.orange_count > 0 ? "text-orange" : ""}">${b.orange_count}</span></td>
            <td class="num cell-strong">${fmtMoney(b.contract_amount)}</td>
            <td class="num">${fmtMoney(b.actual_cost)} / ${b.eac_missing_count === b.count ? "—" : fmtMoney(b.eac_cost)}</td>
            <td class="num"><strong class="${b.weighted_margin_rate_pct != null && b.weighted_margin_rate_pct < b.weighted_target_margin_rate_pct ? "text-orange" : ""}">${b.weighted_margin_rate_pct == null ? "待评估" : `${b.weighted_margin_rate_pct}%`}</strong> / ${b.weighted_target_margin_rate_pct == null ? "—" : `${b.weighted_target_margin_rate_pct}%`}</td>
            <td class="num">${b.collection_rate_pct == null ? "—" : `${b.collection_rate_pct}%`} / <span class="${b.overdue_amount > 0 ? "text-red" : ""}">${fmtMoney(b.overdue_amount)}</span></td>
            <td class="num ${b.net_cash_flow < 0 ? "text-red" : ""}">${fmtMoney(b.net_cash_flow)}</td>
          </tr>`).join("")}</tbody>
      </table></div>` : `<div class="detail-panel-body"><div class="empty-state">暂无分支机构对标数据。</div></div>`}
    </section>

    <section class="data-panel">
      <div class="data-panel-header"><h2 class="data-panel-title">月度收入、成本与现金流趋势</h2></div>
      <div class="detail-panel-body">
        <div id="ana-monthly-trend" class="chart-box"></div>
      </div>
    </section>
  `;

  if (pf) renderOverdueClimbingChart("ana-overdue-climbing", pf);
  if (charts.monthly_trend) renderMonthlyTrendChart("ana-monthly-trend", charts.monthly_trend);

  body.querySelectorAll("[data-ana-open-proj]").forEach((row) => {
    row.addEventListener("click", () => switchView("detail", Number(row.dataset.anaOpenProj), { detailTab: "overview", fromView: "analytics", fromLabel: "经营分析" }));
  });
  body.querySelectorAll("[data-ana-branch]").forEach((row) => {
    row.addEventListener("click", () => {
      state.projectsPreset = "all";
      state.filters.branch = row.dataset.anaBranch;
      switchView("projects");
    });
  });
}
