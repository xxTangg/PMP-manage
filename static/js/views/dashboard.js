/** 界面 1：经营关注事项（去报表化：首屏聚焦流程倒挂、证据缺口与重点风险，图表下沉至「经营分析」Tab） */

import { selectWorkflow, state } from "../state.js?v=3.3.0-ontology";
import { alertBadge, api, esc, fmtMoney, toast } from "../api.js?v=3.3.0-ontology";
import { openAnomalyDrawer } from "../anomaly_drawer.js?v=3.3.0-ontology";
import {
  renderDashboardForecastCharts,
  renderMonthlyTrendChart,
  renderOverdueAgingChart,
  renderOverdueClimbingChart,
  renderRiskMatrixChart,
} from "../charts.js?v=3.3.0-ontology";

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
  const stagnantItems = (item.attribution && item.attribution.stagnant_items) || [];
  const hasFalseGreenOrRecGap = findings.some((f) => f.finding_key === "commercial:false_green_cash_ratio" || f.finding_key === "receivable:reconciliation_gap");

  const coreWarning = item.lifecycle_attention?.core_warning || "";
  let coreIssue = coreWarning || "暂无预警异常";
  let keyImpact = "—";
  let policyClause = "";
  let hotspotStage = null;
  if (inversions.length) {
    coreIssue = inversions[0].title;
    policyClause = inversions[0].policy_clause || "";
    keyImpact = inversions[0].impact_amount > 0 ? `${coreIssue} · 敞口 ${fmtMoney(inversions[0].impact_amount)}` : `${coreIssue} · 制度前置缺失`;
  } else if (topFinding) {
    coreIssue = coreWarning || topFinding.title;
    policyClause = topFinding.policy_clause || "";
    if (topFinding.stage_order && topFinding.stage_name) {
      hotspotStage = { order: topFinding.stage_order, name: topFinding.stage_name, key: topFinding.stage_key };
    }
    const parts = [];
    if (costVar > 0) parts.push(`超支 ${fmtMoney(costVar)}`);
    if (overdueAmt > 0) parts.push(`逾期 ${fmtMoney(overdueAmt)}`);
    if (delayDays > 0) parts.push(`延期 ${delayDays}天`);
    else if (delayPct >= 25) parts.push(`滞后 +${delayPct}%`);
    const numSummary = parts.slice(0, 2).join(" / ") || (topFinding.impact_amount > 0 ? fmtMoney(topFinding.impact_amount) : "");
    keyImpact = numSummary ? `${coreIssue}（${numSummary}）` : coreIssue;
  } else if (evidenceGaps.length || m.overall_alert_level === "未评估" || gaps.length > 0) {
    coreIssue = evidenceGaps.length ? evidenceGaps[0].title : `数据待补（缺 ${gaps.length} 项）`;
    keyImpact = coreIssue;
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
    policyClause,
    hotspotStage,
    trend,
    isNew,
    isWorsened,

    isImprovedOpen,
    isStale,
    stagnantCount: stagnantItems.length,
    stagnantMaxPeriods: stagnantItems.length ? Math.max(...stagnantItems.map((s) => s.stagnant_periods || 0)) : 0,
    hasFalseGreenOrRecGap,
    aiAttentionLevel: item.ai_attention_level || "",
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
    ["exec_red", "总办会红灯", (r) => r.alertLevel === "红"],
    ["pmo_orange", "项目管理部橙灯", (r) => r.alertLevel === "橙"],
    ["branch_yellow", "分支机构黄灯", (r) => r.alertLevel === "黄"],
    ["stagnant", "连续停滞", (r) => r.stagnantCount > 0],
    ["false_green_rec", "虚绿/核销差异", (r) => r.hasFalseGreenOrRecGap],
    ["ai_immediate", "AI 立即干预", (r) => r.aiAttentionLevel === "立即干预"],
    ["new", "新增", (r) => r.isNew],
    ["worsened", "恶化", (r) => r.isWorsened],
    ["improving", "改善中", (r) => r.isImprovedOpen],
    ["stale", "数据过期", (r) => r.isStale],
  ];
  const filter = [...filters, ...changeFilters].find(([key]) => key === state.dashboardFocusFilter) || filters[0];
  const step = state.dashboardLifecycleStage;
  const proc = state.dashboardLifecycleProcess;
  const filteredProcess = data.process_distribution.find((process) => process.id === proc);
  const hotspots = filteredProcess?.hotspot_stages || data.process_distribution.flatMap((process) => process.hotspot_stages);
  const focusCandidates = branchRows.filter((row) => {
    if (proc && !row.lifecycle.process_ids.includes(proc)) return false;
    if (step) return row.lifecycle.current_stage.key === step || row.lifecycle.attention.some((item) => item.stage_key === step);
    return proc || filter[2](row);
  });
  focusCandidates.sort((a, b) => {
    const key = { overdue: "overdueAmt", cost: "costVar", delay: "delayDays" }[state.dashboardFocusSort];
    if (key && a[key] !== b[key]) return b[key] - a[key];
    if (filter[0] === "slippage" && !proc && !step) return b.forecast.slippage_score - a.forecast.slippage_score;
    return b.compositeScore - a.compositeScore;
  });

  const displayFocus = showAllFocus ? focusCandidates : focusCandidates.slice(0, 12);

  el.innerHTML = `
    <div class="page-stack">
      <div class="filter-bar filter-bar-spread">
        <div class="seg-tabs" id="dash-main-tabs">
          <button type="button" class="seg-tab ${state.dashboardMainTab === "analytics" ? "active" : ""}" data-main-tab="analytics">经营分析图表与对标</button>
          <button type="button" class="seg-tab ${state.dashboardMainTab === "focus" ? "active" : ""}" data-main-tab="focus">经营关注事项</button>
        </div>
        <p class="dashboard-asof">在管 <strong>${k.total_projects} 个</strong> · 截止 <time>${esc(k.as_of_date)}</time></p>
      </div>

      ${state.dashboardMainTab === "focus" ? `<section class="data-panel" aria-label="项目流程卡点分布">
        <div class="data-panel-header">
          <div class="data-panel-title">项目流程卡点分布</div>
        </div>
        <div class="panel-body">
          <div class="lc-process-grid" role="group" aria-label="按流程筛选">
            ${data.process_distribution.map((process) => {
              const alerts = [
                ["倒挂", process.inversion_count, "红"], ["阻塞", process.blocked_count, "橙"],
                ["规则", process.rule_alert_count, "橙"], ["缺", process.missing_count, "黄"],
              ];
              const tone = process.inversion_count ? "is-danger" : alerts.some(([, count]) => count) ? "is-warning"
                : process.affected_project_count ? "" : "is-clean";
              return `<button class="lc-proc-card ${tone}" type="button" data-dashboard-process="${esc(process.id)}"
                aria-pressed="${proc === process.id}">
                <strong>${esc(process.name)}</strong><span>${process.affected_project_count} 项目</span>
                ${alerts.some(([, count]) => count) ? `<span class="lc-proc-alerts">${alerts.filter(([, count]) => count)
                  .map(([label, count, color]) => `<span class="badge badge-${color}">${label} ${count}</span>`).join("")}</span>` : ""}
              </button>`;
            }).join("")}
          </div>
          ${hotspots.length ? `<div class="lc-hotspot-bar" role="group" aria-label="按热点活动筛选">
            ${hotspots.map((stage) => {
              const detail = [["当前", stage.current_count], ["倒挂", stage.inversion_count], ["阻塞", stage.blocked_count],
                ["缺", stage.missing_count], ["规则", stage.rule_alert_count]].filter(([, count]) => count);
              if (!detail.length && stage.signal_count) detail.push(["经营异常", stage.signal_count]);
              return `<button type="button" class="filter-pill" data-dashboard-stage="${esc(stage.key)}"
                data-process-id="${esc(stage.process_id)}" aria-pressed="${step === stage.key}">
                ${esc(stage.key)} · ${esc(stage.name)}${detail.length ? ` <strong>${detail.map(([label, count]) => `${label} ${count}`).join(" · ")}</strong>` : ""}
              </button>`;
            }).join("")}
          </div>` : ""}
        </div>
        ${proc ? `<div class="filter-footer"><button type="button" class="btn btn-ghost btn-sm" data-dashboard-process="">清除流程筛选</button></div>` : ""}
      </section>` : ""}
      <div class="kpi-grid kpi-grid-flush">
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

    ${data.portfolio_forecast ? (() => {
      const pf = data.portfolio_forecast;
      const top5 = pf.top_worsening_projects || [];
      return `<section class="data-panel" id="card-portfolio-sandbox">
        <div class="data-panel-header">
          <div>
            <div class="data-panel-title">全公司 30/60/90 天不作为恶化沙盘</div>
            <div class="data-panel-caption">基于当前烧钱速率与回款节点推演 · 若不干预的演进敞口</div>
          </div>
          <div class="panel-actions">
            <button type="button" class="btn btn-secondary btn-sm" id="btn-batch-ai-triage">经营会前批量 AI 研判</button>
          </div>
        </div>
        <div class="panel-body">
          <div class="kpi-grid kpi-grid-flush">
            <div class="kpi-card"><span class="kpi-label">预计新增红灯（30/60/90天）</span><strong class="kpi-value ${pf.projected_new_red_60d > 0 ? "text-red" : ""}">${pf.projected_new_red_30d} / ${pf.projected_new_red_60d} / ${pf.projected_new_red_90d} 项</strong><span class="kpi-sub">60天内预计转亏 ${pf.projected_new_loss_60d} 项</span></div>
            <div class="kpi-card"><span class="kpi-label">逾期应收爬坡（30天 → 60天）</span><strong class="kpi-value ${pf.projected_overdue_60d > pf.current_overdue ? "text-red" : ""}">${fmtMoney(pf.projected_overdue_30d)} → ${fmtMoney(pf.projected_overdue_60d)}</strong><span class="kpi-sub">90天预计达 ${fmtMoney(pf.projected_overdue_90d)}</span></div>
            <div class="kpi-card"><span class="kpi-label">60天联动资金缺口</span><strong class="kpi-value ${pf.projected_cash_gap_60d > 0 ? "text-orange" : ""}">${fmtMoney(pf.projected_cash_gap_60d)}</strong><span class="kpi-sub">含里程碑顺延导致的垫资放大</span></div>
            <div class="kpi-card"><span class="kpi-label">经营会督办项</span><strong class="kpi-value ${(data.supervision_summary?.stagnant_projects || 0) + (data.supervision_summary?.ai_immediate_intervention || 0) > 0 ? "text-red" : ""}">${(data.supervision_summary?.stagnant_projects || 0) + (data.supervision_summary?.false_green_or_reconciliation || 0) + (data.supervision_summary?.ai_immediate_intervention || 0)} 项</strong><span class="kpi-sub">停滞 ${data.supervision_summary?.stagnant_projects || 0} · 核销差 ${data.supervision_summary?.false_green_or_reconciliation || 0} · AI干预 ${data.supervision_summary?.ai_immediate_intervention || 0}</span></div>
          </div>
          <div id="chart-overdue-climbing" class="chart-box-compact"></div>
        </div>
        ${top5.length ? `<div class="table-wrap"><table class="data-table">
          <thead><tr><th>恶化 Top 5 项目</th><th>趋势 / 水位</th><th>第一定位病灶</th><th>最近制度撞线</th></tr></thead>
          <tbody>${top5.map((w) => `<tr class="clickable" data-drill-forecast="${w.id}">
            <td><strong>${esc(w.name)}</strong><div class="muted">${esc(w.project_code)} · ${esc(w.project_manager)}</div></td>
            <td>${alertBadge(w.overall_alert_level)} <span class="badge badge-status">${esc(w.trajectory_verdict)} ${w.slippage_score}分</span>
              ${w.budget_waterline_pct != null ? `<div class="muted">水位 ${w.budget_waterline_pct}%${w.etc_understatement_flag ? " · <strong class=\"text-red\">ETC疑似低估</strong>" : ""}</div>` : ""}</td>
            <td>${esc(w.primary_lesion)}</td>
            <td>${w.next_breach ? `<span class="badge badge-${esc(w.next_breach.projected_alert_level || "橙")}">${esc(w.next_breach.horizon)}</span> ${esc(w.next_breach.event_title)}` : `<span class="muted">暂无90天内撞线</span>`}</td>
          </tr>`).join("")}</tbody>
        </table></div>` : ""}
      </section>`;
    })() : ""}

    ${state.dashboardMainTab === "focus" ? `
      <section class="filter-panel" aria-label="关注事项筛选">
        <div class="seg-tabs" aria-label="关注类型">${filters.map(([key, label, matches]) =>
          `<button type="button" class="seg-tab ${!proc && !step && filter[0] === key ? "active" : ""}" data-focus-flt="${key}"
            aria-pressed="${!proc && !step && filter[0] === key}">${label}${key === "all" ? "" : ` ${branchRows.filter(matches).length}`}</button>`).join("")}</div>
        <div class="filter-grid filter-grid-half">
          <div class="filter-field">
            <select id="focus-branch-select" aria-label="按分支机构筛选">
              <option value="">全部分支</option>
              ${branches.map((b) => `<option value="${esc(b)}" ${b === state.dashboardFocusBranch ? "selected" : ""}>${esc(b)}</option>`).join("")}
            </select>
          </div>
          <div class="filter-field">
            <select id="focus-sort-select" aria-label="排序依据">
              ${[["composite", "综合影响优先"], ["overdue", "逾期金额优先"], ["cost", "成本超支优先"],
                ["delay", "里程碑延期优先"]].map(([key, label]) =>
                  `<option value="${key}" ${state.dashboardFocusSort === key ? "selected" : ""}>${label}</option>`).join("")}
            </select>
          </div>
        </div>
        <div class="filter-footer">
          <div class="focus-change-filters" aria-label="跨期变化">${changeFilters.map(([key, label, matches]) =>
            `<button type="button" class="filter-pill" data-focus-flt="${key}" aria-pressed="${!proc && !step && filter[0] === key}">${label} <strong>${branchRows.filter(matches).length}</strong></button>`).join("")}</div>
        </div>
      </section>
      <section class="data-panel" id="card-dash-focus">
        <div class="data-panel-header">
          <div class="data-panel-title">关注事项（${focusCandidates.length}）</div>
        </div>
        ${displayFocus.length ? `<div class="table-wrap"><table class="data-table focus-table">
          <thead><tr><th scope="col">项目与责任人</th><th scope="col">风险与影响</th><th scope="col">当前步骤</th><th scope="col">核查入口</th></tr></thead>
          <tbody>${displayFocus.map((r) => `<tr class="clickable" data-anomaly-id="${r.id}">
            <td><button type="button" class="focus-project" data-anomaly-btn="${r.id}">${esc(r.name)}</button>
              <span class="muted">${esc(r.code)} · ${esc(r.manager)}</span></td>
            <td><div class="focus-alerts">${alertBadge(r.alertLevel)}
              ${r.aiAttentionLevel === "立即干预" ? `<span class="badge badge-红">AI 立即干预</span>` : r.aiAttentionLevel === "业务常态降噪" ? `<span class="badge badge-ok">AI 降噪</span>` : ""}
              ${r.stagnantCount > 0 ? `<span class="badge badge-红">连续 ${r.stagnantMaxPeriods} 期停滞</span>` : ""}
              ${r.hasFalseGreenOrRecGap ? `<span class="badge badge-橙">虚绿/核销差</span>` : ""}
              ${r.forecast ? `<button type="button" class="filter-pill slip-label" data-drill-forecast="${r.id}" title="${esc(r.forecast.primary_reason)}">${r.forecast.is_hidden_warning ? "隐性滑坡" : "潜在滑坡"} ${r.forecast.slippage_score}</button>` : ""}
              ${r.policyClause ? `<span class="badge badge-status">${esc(r.policyClause.replace("《销售项目管理办法》", ""))}</span>` : ""}
              ${r.isNew || r.isWorsened || r.isImprovedOpen ? `<span class="muted">${esc(r.trend)}</span>` : ""}</div>
              <span class="focus-impact">${esc(r.keyImpact === "—" || r.keyImpact === "见依据" ? r.coreIssue : r.keyImpact)}</span></td>
            <td><div>${esc(r.lifecycle.current_stage.key)} · ${esc(r.lifecycle.current_stage.name)}</div>${r.hotspotStage && r.hotspotStage.key !== r.lifecycle.current_stage.key ? `<div class="muted">卡点 ${esc(r.hotspotStage.key)} · ${esc(r.hotspotStage.name)}</div>` : ""}</td>
            <td>${r.lifecycle.prerequisite_missing_count ? `<strong class="text-orange">前置缺 ${r.lifecycle.prerequisite_missing_count} 项</strong>` : ""}
              <div class="lc-focus-links">${r.lifecycle.attention.filter((item) => (!proc || item.process_id === proc) && (!step || item.stage_key === step))
                .sort((a, b) => ["red", "orange", "yellow"].indexOf(a.color) - ["red", "orange", "yellow"].indexOf(b.color))
                .slice(0, 3).map((item) => `<button type="button" class="btn btn-ghost btn-sm" data-detail-btn="${r.id}"
                  data-detail-stage="${esc(item.stage_key)}" data-detail-check="${esc(item.check_key)}">${esc(item.stage_key)} · ${esc(item.title)}</button>`).join("")}
                <button type="button" class="btn btn-ghost btn-sm" data-detail-btn="${r.id}">项目体检</button>
              </div></td>
          </tr>`).join("")}</tbody>
        </table></div>` : '<div class="panel-body"><p class="empty-state">当前筛选没有待关注项目。</p></div>'}
        ${focusCandidates.length > 12 ? `<div class="filter-footer"><button type="button" class="btn btn-secondary btn-sm" id="btn-toggle-focus-all">
          ${showAllFocus ? "收起至前 12 项" : `展开全部 ${focusCandidates.length} 项`}</button></div>` : ""}
      </section>
    ` : `
      <!-- 次级 Tab：经营分析图表与分支机构对标 -->
      <section class="data-panel">
        <div class="data-panel-header">
          <div class="data-panel-title">专题分析图表</div>
          <div class="panel-actions">
            <div class="seg-tabs" id="dash-chart-tabs">
              <button type="button" class="seg-tab ${state.dashboardChartTab === "risk_receivable" ? "active" : ""}" data-chart-tab="risk_receivable">风险分布与回款账龄</button>
              <button type="button" class="seg-tab ${state.dashboardChartTab === "cost_trend" ? "active" : ""}" data-chart-tab="cost_trend">成本利润预测与月度趋势</button>
            </div>
          </div>
        </div>
        <div class="panel-body" id="dash-chart-panel"></div>
      </section>

      <section class="data-panel">
        <div class="data-panel-header">
          <div>
            <div class="data-panel-title">分支机构经营与毛利对标</div>
            <div class="data-panel-caption">附件 1 部门利润率考核 · 点击行下钻分公司项目</div>
          </div>
        </div>
        ${data.by_branch.length ? `<div class="table-wrap"><table class="data-table">
          <thead><tr><th>分支机构</th><th>项目数 · 红 / 橙</th><th class="num">合同总额</th><th class="num">实际 / EAC 成本</th>
            <th class="num">加权预计毛利率 / 控制线</th><th class="num">回款率 / 逾期额</th><th class="num">净现金流</th></tr></thead>
          <tbody>${data.by_branch.map((branch) => `
            <tr class="clickable" data-branch-drilldown="${esc(branch.branch)}">
              <td><strong>${esc(branch.branch)}</strong></td>
              <td>${branch.count} 项 · <span class="${branch.red_count > 0 ? "text-red" : ""}">${branch.red_count}</span> / <span class="${branch.orange_count > 0 ? "text-orange" : ""}">${branch.orange_count}</span></td>
              <td class="num cell-strong">${fmtMoney(branch.contract_amount)}</td>
              <td class="num">${fmtMoney(branch.actual_cost)} / ${branch.eac_missing_count === branch.count ? "—" : fmtMoney(branch.eac_cost)}</td>
              <td class="num"><strong class="${branch.weighted_margin_rate_pct != null && branch.weighted_margin_rate_pct < branch.weighted_target_margin_rate_pct ? "text-orange" : ""}">${branch.weighted_margin_rate_pct == null ? "待评估" : `${branch.weighted_margin_rate_pct}%`}</strong> / ${branch.weighted_target_margin_rate_pct == null ? "—" : `${branch.weighted_target_margin_rate_pct}%`}</td>
              <td class="num">${branch.collection_rate_pct == null ? "—" : `${branch.collection_rate_pct}%`} / <span class="${branch.overdue_amount > 0 ? "text-red" : ""}">${fmtMoney(branch.overdue_amount)}</span></td>
              <td class="num ${branch.net_cash_flow < 0 ? "text-red" : ""}">${fmtMoney(branch.net_cash_flow)}</td>
            </tr>`).join("")}</tbody>
        </table></div>` : `<div class="panel-body"><div class="empty-state">暂无分支机构经营数据。</div></div>`}
      </section>
    `}
    </div>
  `;

  if (data.portfolio_forecast) {
    renderOverdueClimbingChart("chart-overdue-climbing", data.portfolio_forecast);
  }
  const batchBtn = document.getElementById("btn-batch-ai-triage");
  if (batchBtn) {
    batchBtn.addEventListener("click", async () => {
      batchBtn.disabled = true;
      batchBtn.textContent = "批量研判扫描中...";
      try {
        const res = await api("/api/ai/triage/batch", { method: "POST", body: JSON.stringify({ force_refresh: false, limit: 10 }) });
        toast(`批量 AI 研判完成：扫描 ${res.total} 项（命中缓存 ${res.cache_hits} · 新研判 ${res.refreshed}）`);
        renderDashboard(switchView);
      } catch (err) {
        toast(err.message, "err");
        batchBtn.disabled = false;
        batchBtn.textContent = "经营会前批量 AI 研判";
      }
    });
  }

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
          <div class="grid-2">
            <div>
              <div class="data-panel-title chart-title">项目风险分布（进度滞后 vs 成本超支）</div>
              <div id="chart-risk-matrix" class="chart-box"></div>
            </div>
            <div>
              <div class="data-panel-title chart-title">回款逾期账龄分布（自然月四档）</div>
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
              <div class="data-panel-title chart-title">重点项目成本预测对比</div>
              <div id="chart-cost-forecast" class="chart-box-sm"></div>
            </div>
            <div>
              <div class="data-panel-title chart-title">重点项目收入与毛利对比</div>
              <div id="chart-profit-forecast" class="chart-box-sm"></div>
            </div>
          </div>
          <div>
            <div class="data-panel-title chart-title">月度收入、成本与现金流趋势</div>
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
      state.dashboardLifecycleProcess = btn.dataset.processId;
      state.dashboardLifecycleStage = state.dashboardLifecycleStage === stage ? "" : stage;
      showAllFocus = false;
      renderDashboard(switchView);
    });
  });
  el.querySelectorAll("[data-dashboard-process]").forEach((button) => {
    button.addEventListener("click", () => {
      const process = button.dataset.dashboardProcess;
      state.dashboardLifecycleProcess = proc === process ? "" : process;
      state.dashboardLifecycleStage = "";
      showAllFocus = false;
      renderDashboard(switchView);
    });
  });
  el.querySelectorAll("[data-focus-flt]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.focusFlt;
      state.dashboardFocusFilter = changeFilters.some(([value]) => value === key) && state.dashboardFocusFilter === key ? "all" : key;
      state.dashboardLifecycleStage = "";
      state.dashboardLifecycleProcess = "";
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
      if (btn.dataset.detailStage) selectWorkflow(Number(btn.dataset.detailBtn), {
        activity: btn.dataset.detailStage, checkKey: btn.dataset.detailCheck || null, view: "swimlane",
      });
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
      state.dashboardLifecycleProcess = "";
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
