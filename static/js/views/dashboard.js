/** 界面 1：经营关注事项（去报表化：首屏聚焦流程倒挂、证据缺口与重点风险，图表下沉至「经营分析」Tab） */

import { state } from "../state.js?v=2.10.1";
import { alertBadge, api, esc, fmtMoney } from "../api.js?v=2.5.0";
import { openAnomalyDrawer } from "../anomaly_drawer.js?v=2.9.0";
import {
  renderDashboardForecastCharts,
  renderMonthlyTrendChart,
  renderOverdueAgingChart,
  renderRiskMatrixChart,
} from "../charts.js?v=2.9.0";

let showAllFocus = false;
const SEV_WEIGHT = { "红": 3, "橙": 2, "黄": 1, "未评估": 0.5, "蓝": 0 };

function summarizeProjectRow(item) {
  const p = item.project;
  const m = item.metrics;
  const lc = item.process_lifecycle || {};
  const findings = item.findings || [];
  const gaps = item.data_gaps || [];
  const inversions = (lc.inversions || []).filter((item) => item.risk_kind === "倒挂");
  const evidenceGaps = lc.evidence_gaps || [];
  const latestChange = item.latest_change || null;
  const topFinding = findings.find((item) => !item.finding_key.startsWith("evidence:"));
  const changeStatuses = (latestChange?.risk_changes || []).map((change) => change.status);

  const overdueAmt = Number((m.receivable && m.receivable.total_overdue_amount) || 0);
  const costVar = Math.max(0, Number(m.eac_reliable ? m.eac_variance : m.cost_variance) || 0);
  const delayDays = Number((m.schedule && m.schedule.max_milestone_delay_days) || 0);
  const delayPct = Number((m.schedule && m.schedule.delay_ratio_pct) || 0);
  const isStale = gaps.some((g) => g.gap_key === "stale_data");
  const trend = latestChange ? latestChange.overall_trend : "单期数据";
  const isNew = changeStatuses.includes("新增");
  const isWorsened = changeStatuses.includes("恶化");
  const isImprovedOpen = trend.includes("部分改善") || (trend.includes("改善") && findings.length > 0);

  let coreIssue = "暂无预警异常";
  let keyImpact = "—";
  if (inversions.length) {
    coreIssue = inversions[0].title;
    keyImpact = inversions[0].impact_amount > 0 ? `敞口 ${fmtMoney(inversions[0].impact_amount)}` : "制度前置缺失";
  } else if (topFinding) {
    coreIssue = `${topFinding.risk_type}：${topFinding.title}`;
    const parts = [];
    if (costVar > 0) parts.push(`超支 ${fmtMoney(costVar)}`);
    if (overdueAmt > 0) parts.push(`逾期 ${fmtMoney(overdueAmt)}`);
    if (delayDays > 0) parts.push(`延期 ${delayDays}天`);
    else if (delayPct >= 25) parts.push(`滞后 +${delayPct}%`);
    keyImpact = parts.slice(0, 2).join(" / ") || (topFinding.impact_amount > 0 ? fmtMoney(topFinding.impact_amount) : "见依据");
  } else if (evidenceGaps.length || m.overall_alert_level === "未评估" || gaps.length > 0) {
    coreIssue = evidenceGaps.length ? evidenceGaps[0].title : `数据待补（缺 ${gaps.length} 项）`;
    keyImpact = "—";
  }

  const impactWan = (overdueAmt + costVar + (inversions[0]?.impact_amount || 0)) / 10000;
  const compositeScore =
    (SEV_WEIGHT[m.overall_alert_level] || 0) * 1000 +
    (inversions.length ? 450 : 0) +
    (isWorsened || isNew ? 350 : 0) +
    Math.min(500, impactWan) +
    delayDays * 0.8;

  return {
    id: p.id,
    lifecycle: item.lifecycle_attention,
    name: p.name,
    code: p.project_code || "未编号",
    manager: p.project_manager,
    branch: p.branch,
    alertLevel: m.overall_alert_level,
    coreIssue,
    keyImpact,
    trend,
    isNew,
    isWorsened,

    isImprovedOpen,
    isStale,
    gapsCount: gaps.length,
    inversionsCount: inversions.length,
    evidenceGapsCount: evidenceGaps.length,
    overdueAmt,
    costVar,
    delayDays,
    compositeScore,
  };
}

export async function renderDashboard(switchView) {
  const data = await api("/api/dashboard");
  const k = data.kpi;
  const charts = data.charts;
  const forecasts = new Map(data.potential_slippage_projects.map((item) => [item.id, item]));
  const allRows = data.focus_projects.map((item) => ({
    ...summarizeProjectRow(item), forecast: forecasts.get(item.project.id),
  }));
  const el = document.getElementById("view-dashboard");

  const branches = [...new Set(allRows.map((r) => r.branch).filter(Boolean))];
  const branchRows = state.dashboardFocusBranch
    ? allRows.filter((r) => r.branch === state.dashboardFocusBranch)
    : allRows;

  const filters = [
    ["all", "全部关注", (r) => r.alertLevel !== "蓝" || r.inversionsCount || r.evidenceGapsCount ||
      r.isNew || r.isWorsened || r.isImprovedOpen || r.isStale || r.forecast],
    ["red", "高风险", (r) => r.alertLevel === "红" || r.alertLevel === "橙"],
    ["inversion", "流程倒挂", (r) => r.inversionsCount > 0],
    ["slippage", "潜在滑坡", (r) => Boolean(r.forecast)],
    ["evidence_gap", "证据缺口", (r) => r.evidenceGapsCount > 0 || r.gapsCount > 0 || r.alertLevel === "未评估"],
  ];
  const changeFilters = [
    ["new", "新增", (r) => r.isNew],
    ["worsened", "恶化", (r) => r.isWorsened],
    ["improving", "改善中", (r) => r.isImprovedOpen],
    ["stale", "数据过期", (r) => r.isStale],
  ];
  const filter = [...filters, ...changeFilters].find(([key]) => key === state.dashboardFocusFilter) || filters[0];
  const step = state.dashboardLifecycleStage;
  const focusCandidates = branchRows.filter(step
    ? (r) => r.lifecycle.current_stage.key === step || r.lifecycle.attention.some((item) => item.stage_key === step)
    : filter[2]);
  focusCandidates.sort((a, b) => {
    const key = { overdue: "overdueAmt", cost: "costVar", delay: "delayDays" }[state.dashboardFocusSort];
    if (key && a[key] !== b[key]) return b[key] - a[key];
    if (filter[0] === "slippage" && !step) return b.forecast.slippage_score - a.forecast.slippage_score;
    return b.compositeScore - a.compositeScore;
  });

  const displayFocus = showAllFocus ? focusCandidates : focusCandidates.slice(0, 12);

  el.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; margin-bottom:14px;">
      <div class="seg-tabs" id="dash-main-tabs">
        <button type="button" class="seg-tab ${state.dashboardMainTab === "analytics" ? "active" : ""}" data-main-tab="analytics">经营分析图表与对标</button>
        <button type="button" class="seg-tab ${state.dashboardMainTab === "focus" ? "active" : ""}" data-main-tab="focus">经营关注事项</button>
      </div>
      <p class="dashboard-asof">在管 <strong>${k.total_projects} 个</strong> · 截止 <time>${esc(k.as_of_date)}</time></p>
    </div>

    ${state.dashboardMainTab === "focus" ? `<section class="card">
      <div class="card-header"><h2>12 步项目分布</h2></div>
      <div class="lc-stage-grid" aria-label="按生命周期步骤筛选">
        ${data.lifecycle_distribution.map((stage) => `<button class="lc-stage" type="button" data-dashboard-stage="${esc(stage.key)}"
          aria-pressed="${state.dashboardLifecycleStage === stage.key}">
          <strong>${stage.order} · ${esc(stage.name)}</strong>
          <small>${stage.current_count} 项目 · 前置缺 ${stage.missing_count} · 倒挂 ${stage.inversion_count}</small>
        </button>`).join("")}
      </div>
      ${state.dashboardLifecycleStage ? `<button class="btn btn-ghost btn-sm" data-dashboard-stage="">清除步骤筛选</button>` : ""}
    </section>` : ""}
    <div class="kpi-grid">
      ${[
        ["red", "高风险项目", `${k.red_count} 红 / ${k.orange_count} 橙`, k.red_count > 0 ? "text-red" : k.orange_count > 0 ? "text-orange" : "", ""],
        ["overdue", "逾期回款（满一自然月）", fmtMoney(k.total_overdue_amount), k.total_overdue_amount > 0 ? "text-red" : "", `回款率 ${k.overall_collection_rate_pct}%`],
        ["slippage", "潜在滑坡项目", `${forecasts.size} 个`, forecasts.size ? "text-orange" : "", ""],
        ["projects", "合同总额", fmtMoney(k.total_contract_amount), "", `净现金流 ${fmtMoney(k.total_net_cash_flow)}`],
      ].map(([action, label, value, tone, note]) => `<button type="button" class="kpi-card kpi-interactive" data-kpi-action="${action}">
        <span class="kpi-label">${label}</span><strong class="kpi-value ${tone}">${value}</strong>
        ${note ? `<span class="kpi-sub">${note}</span>` : ""}
      </button>`).join("")}
    </div>

    ${state.dashboardMainTab === "focus" ? `
      <section class="card" id="card-dash-focus">
        <div class="card-header"><h2>关注事项（${focusCandidates.length}）</h2></div>
        <div class="focus-controls">
          <div class="seg-tabs" aria-label="关注类型">${filters.map(([key, label, matches]) =>
            `<button type="button" class="seg-tab ${!step && filter[0] === key ? "active" : ""}" data-focus-flt="${key}"
              aria-pressed="${!step && filter[0] === key}">${label}${key === "all" ? "" : ` ${branchRows.filter(matches).length}`}</button>`).join("")}</div>
          <div class="filter-bar focus-selects">
            <select id="focus-branch-select" aria-label="按分支机构筛选">
              <option value="">全部分支</option>
              ${branches.map((b) => `<option value="${esc(b)}" ${b === state.dashboardFocusBranch ? "selected" : ""}>${esc(b)}</option>`).join("")}
            </select>
            <select id="focus-sort-select" aria-label="排序依据">
              ${[["composite", "综合影响优先"], ["overdue", "逾期金额优先"], ["cost", "成本超支优先"],
                ["delay", "里程碑延期优先"]].map(([key, label]) =>
                  `<option value="${key}" ${state.dashboardFocusSort === key ? "selected" : ""}>${label}</option>`).join("")}
            </select>
          </div>
          <div class="focus-change-filters" aria-label="跨期变化">${changeFilters.map(([key, label, matches]) =>
            `<button type="button" class="filter-pill" data-focus-flt="${key}" aria-pressed="${!step && filter[0] === key}">${label} <strong>${branchRows.filter(matches).length}</strong></button>`).join("")}</div>
        </div>
        ${displayFocus.length ? `<div class="table-wrap"><table class="focus-table">
          <thead><tr><th scope="col">项目与责任人</th><th scope="col">风险与影响</th><th scope="col">当前步骤</th><th scope="col">核查入口</th></tr></thead>
          <tbody>${displayFocus.map((r) => `<tr class="clickable" data-anomaly-id="${r.id}">
            <td><button type="button" class="focus-project" data-anomaly-btn="${r.id}">${esc(r.name)}</button>
              <span class="muted">${esc(r.code)} · ${esc(r.manager)}</span></td>
            <td><div class="focus-alerts">${alertBadge(r.alertLevel)}
              ${r.forecast ? `<button type="button" class="filter-pill slip-label" data-drill-forecast="${r.id}" title="${esc(r.forecast.primary_reason)}">${r.forecast.is_hidden_warning ? "隐性滑坡" : "潜在滑坡"} ${r.forecast.slippage_score}</button>` : ""}
              ${r.isNew || r.isWorsened || r.isImprovedOpen ? `<span class="muted">${esc(r.trend)}</span>` : ""}</div>
              <span class="focus-impact">${esc(r.keyImpact === "—" || r.keyImpact === "见依据" ? r.coreIssue : r.keyImpact)}</span></td>
            <td>${r.lifecycle.current_stage.order} · ${esc(r.lifecycle.current_stage.name)}</td>
            <td>${r.lifecycle.prerequisite_missing_count ? `<strong class="text-orange">前置缺 ${r.lifecycle.prerequisite_missing_count} 项</strong>` : ""}
              <div class="lc-focus-links">${r.lifecycle.attention.filter((item) => !step || item.stage_key === step)
                .sort((a, b) => ["red", "orange", "yellow"].indexOf(a.color) - ["red", "orange", "yellow"].indexOf(b.color))
                .slice(0, 3).map((item) => `<button type="button" class="btn btn-ghost btn-sm" data-detail-btn="${r.id}"
                  data-detail-stage="${esc(item.stage_key)}" data-detail-check="${esc(item.check_key)}">${item.order} · ${esc(item.title)}</button>`).join("")}
                <button type="button" class="btn btn-ghost btn-sm" data-detail-btn="${r.id}">项目体检</button>
              </div></td>
          </tr>`).join("")}</tbody>
        </table></div>` : '<p class="empty-state">当前筛选没有待关注项目。</p>'}
        ${focusCandidates.length > 12 ? `<button type="button" class="btn btn-secondary btn-sm" id="btn-toggle-focus-all">
          ${showAllFocus ? "收起至前 12 项" : `展开全部 ${focusCandidates.length} 项`}</button>` : ""}
      </section>
    ` : `
      <!-- 次级 Tab：经营分析图表与分支机构对标 -->
      <div class="card">
        <div class="card-header">
          <h2>专题分析图表</h2>
          <div class="seg-tabs" id="dash-chart-tabs">
            <button type="button" class="seg-tab ${state.dashboardChartTab === "risk_receivable" ? "active" : ""}" data-chart-tab="risk_receivable">风险分布与回款账龄</button>
            <button type="button" class="seg-tab ${state.dashboardChartTab === "cost_trend" ? "active" : ""}" data-chart-tab="cost_trend">成本利润预测与月度趋势</button>
          </div>
        </div>
        <div id="dash-chart-panel"></div>
      </div>

      <div class="card">
        <div class="card-header"><h2>分支机构经营与毛利对标</h2><span class="muted">附件 1 部门利润率考核 · 点击行下钻分公司项目</span></div>
        ${data.by_branch.length ? `<div class="table-wrap"><table>
          <thead><tr><th>分支机构</th><th>项目数 · 红 / 橙</th><th class="num">合同总额</th><th class="num">实际 / EAC 成本</th>
            <th class="num">加权预计毛利率 / 控制线</th><th class="num">回款率 / 逾期额</th><th class="num">净现金流</th></tr></thead>
          <tbody>${data.by_branch.map((branch) => `
            <tr data-branch-drilldown="${esc(branch.branch)}" style="cursor:pointer;">
              <td><strong>${esc(branch.branch)}</strong></td>
              <td>${branch.count} 项 · <span class="${branch.red_count > 0 ? "text-red" : ""}">${branch.red_count}</span> / <span class="${branch.orange_count > 0 ? "text-orange" : ""}">${branch.orange_count}</span></td>
              <td class="num" style="font-weight:600;">${fmtMoney(branch.contract_amount)}</td>
              <td class="num">${fmtMoney(branch.actual_cost)} / ${branch.eac_missing_count === branch.count ? "—" : fmtMoney(branch.eac_cost)}</td>
              <td class="num"><strong class="${branch.weighted_margin_rate_pct != null && branch.weighted_margin_rate_pct < branch.weighted_target_margin_rate_pct ? "text-orange" : ""}">${branch.weighted_margin_rate_pct == null ? "待评估" : `${branch.weighted_margin_rate_pct}%`}</strong> / ${branch.weighted_target_margin_rate_pct == null ? "—" : `${branch.weighted_target_margin_rate_pct}%`}</td>
              <td class="num">${branch.collection_rate_pct == null ? "—" : `${branch.collection_rate_pct}%`} / <span class="${branch.overdue_amount > 0 ? "text-red" : ""}">${fmtMoney(branch.overdue_amount)}</span></td>
              <td class="num ${branch.net_cash_flow < 0 ? "text-red" : ""}">${fmtMoney(branch.net_cash_flow)}</td>
            </tr>`).join("")}</tbody>
        </table></div>` : `<div class="empty-state">暂无分支机构经营数据。</div>`}
      </div>
    `}
  `;

  el.querySelectorAll("[data-main-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.dashboardMainTab = btn.dataset.mainTab;
      renderDashboard(switchView);
    });
  });

  if (state.dashboardMainTab === "analytics") {
    const renderChartPanel = () => {
      const panel = document.getElementById("dash-chart-panel");
      if (!panel) return;
      if (state.dashboardChartTab === "risk_receivable") {
        panel.innerHTML = `
          <div class="grid-2" style="margin-bottom:0;">
            <div>
              <div style="font-weight:600; font-size:13px; margin-bottom:6px;">项目风险分布（进度滞后 vs 成本超支）</div>
              <div id="chart-risk-matrix" class="chart-box"></div>
            </div>
            <div>
              <div style="font-weight:600; font-size:13px; margin-bottom:6px;">回款逾期账龄分布（自然月四档）</div>
              <div id="chart-overdue-aging" class="chart-box"></div>
            </div>
          </div>
        `;
        renderRiskMatrixChart("chart-risk-matrix", charts.risk_matrix, openAnomalyDrawer);
        renderOverdueAgingChart("chart-overdue-aging", charts.overdue_aging_buckets, openAnomalyDrawer);
      } else {
        panel.innerHTML = `
          <div class="grid-2">
            <div>
              <div style="font-weight:600; font-size:13px; margin-bottom:6px;">重点项目成本预测对比</div>
              <div id="chart-cost-forecast" class="chart-box-sm"></div>
            </div>
            <div>
              <div style="font-weight:600; font-size:13px; margin-bottom:6px;">重点项目收入与毛利对比</div>
              <div id="chart-profit-forecast" class="chart-box-sm"></div>
            </div>
          </div>
          <div>
            <div style="font-weight:600; font-size:13px; margin-bottom:6px;">月度收入、成本与现金流趋势</div>
            <div id="chart-monthly-trend" class="chart-box"></div>
            ${charts.monthly_trend_note ? `<div class="muted">${esc(charts.monthly_trend_note)}</div>` : ""}
          </div>
        `;
        renderDashboardForecastCharts("chart-cost-forecast", "chart-profit-forecast", charts.cost_profit_forecast, openAnomalyDrawer);
        renderMonthlyTrendChart("chart-monthly-trend", charts.monthly_trend);
      }
    };
    renderChartPanel();
    el.querySelectorAll("[data-chart-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.dashboardChartTab = btn.dataset.chartTab;
        el.querySelectorAll("[data-chart-tab]").forEach((b) => b.classList.toggle("active", b === btn));
        renderChartPanel();
      });
    });
    el.querySelectorAll("[data-branch-drilldown]").forEach((row) => {
      row.addEventListener("click", () => {
        state.filters.branch = row.dataset.branchDrilldown;
        switchView("projects");
      });
    });
  }

  document.getElementById("btn-toggle-focus-all")?.addEventListener("click", () => {
    showAllFocus = !showAllFocus;
    renderDashboard(switchView);
  });
  el.querySelectorAll("[data-dashboard-stage]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const stage = btn.dataset.dashboardStage;
      state.dashboardLifecycleStage = state.dashboardLifecycleStage === stage ? "" : stage;
      showAllFocus = false;
      renderDashboard(switchView);
    });
  });
  el.querySelectorAll("[data-focus-flt]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.focusFlt;
      state.dashboardFocusFilter = changeFilters.some(([value]) => value === key) && state.dashboardFocusFilter === key ? "all" : key;
      state.dashboardLifecycleStage = "";
      showAllFocus = false;
      renderDashboard(switchView);
    });
  });
  document.getElementById("focus-branch-select")?.addEventListener("change", (e) => {
    state.dashboardFocusBranch = e.target.value;
    renderDashboard(switchView);
  });
  document.getElementById("focus-sort-select")?.addEventListener("change", (e) => {
    state.dashboardFocusSort = e.target.value;
    renderDashboard(switchView);
  });

  el.querySelectorAll("[data-anomaly-id]").forEach((node) => {
    node.addEventListener("click", () => openAnomalyDrawer(node.dataset.anomalyId));
  });
  el.querySelectorAll("[data-anomaly-btn]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openAnomalyDrawer(btn.dataset.anomalyBtn);
    });
  });
  el.querySelectorAll("[data-detail-btn]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      state.detailTab = "overview";
      const row = allRows.find((item) => item.id === Number(btn.dataset.detailBtn));
      state.selectedLifecycleStage = btn.dataset.detailStage || row?.lifecycle.current_stage.key;
      state.selectedLifecycleCheck = btn.dataset.detailCheck || null;
      state.scrollToLifecycle = true;
      switchView("detail", Number(btn.dataset.detailBtn));
    });
  });
  el.querySelectorAll("[data-kpi-action]").forEach((card) => {
    card.addEventListener("click", () => {
      const action = card.dataset.kpiAction;
      if (action === "projects") {
        switchView("projects");
        return;
      }
      state.dashboardMainTab = "focus";
      state.dashboardLifecycleStage = "";
      state.dashboardFocusFilter = action === "overdue" ? "all" : action;
      state.dashboardFocusSort = action === "overdue" ? "overdue" : "composite";
      showAllFocus = false;
      renderDashboard(switchView);
    });
  });
  el.querySelectorAll("[data-drill-forecast]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      state.selectedProjectId = Number(btn.dataset.drillForecast);
      state.detailTab = "overview";
      state.detailFocusForecast = true;
      switchView("detail", state.selectedProjectId);
    });
  });
}
