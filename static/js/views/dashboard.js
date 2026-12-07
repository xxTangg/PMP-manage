/** 界面 1：经营关注事项（去报表化：首屏聚焦流程倒挂、证据缺口与重点风险，图表下沉至「经营分析」Tab） */

import { state } from "../state.js?v=2.5.0";
import { alertBadge, api, esc, fmtMoney } from "../api.js?v=2.5.0";
import { openAnomalyDrawer } from "../anomaly_drawer.js?v=2.5.0";
import {
  renderDashboardForecastCharts,
  renderMonthlyTrendChart,
  renderOverdueAgingChart,
  renderRiskMatrixChart,
} from "../charts.js?v=2.5.0";

let showAllFocus = false;
const SEV_WEIGHT = { "红": 3, "橙": 2, "黄": 1, "未评估": 0.5, "蓝": 0 };

function summarizeProjectRow(item) {
  const p = item.project;
  const m = item.metrics;
  const lc = item.process_lifecycle || {};
  const findings = item.findings || [];
  const gaps = item.data_gaps || [];
  const inversions = lc.inversions || [];
  const evidenceGaps = lc.evidence_gaps || [];
  const slaAlerts = lc.sla_alerts || [];
  const latestChange = item.latest_change || null;
  const topFinding = findings[0] || null;

  const overdueAmt = Number((m.receivable && m.receivable.total_overdue_amount) || 0);
  const costVar = Math.max(0, Number(m.eac_reliable ? m.eac_variance : m.cost_variance) || 0);
  const delayDays = Number((m.schedule && m.schedule.max_milestone_delay_days) || 0);
  const delayPct = Number((m.schedule && m.schedule.delay_ratio_pct) || 0);
  const isStale = gaps.some((g) => g.gap_key === "stale_data");
  const trend = latestChange ? latestChange.overall_trend : "单期数据";
  const isWorsened = trend.includes("恶化") || trend.includes("新增");
  const isImprovedOpen = trend.includes("部分改善") || (trend.includes("改善") && findings.length > 0);

  let coreIssue = "暂无预警异常";
  let issueKind = "正常";
  let keyImpact = "—";
  if (inversions.length) {
    coreIssue = inversions[0].title;
    issueKind = "流程倒挂";
    keyImpact = inversions[0].impact_amount > 0 ? `敞口 ${fmtMoney(inversions[0].impact_amount)}` : "制度前置缺失";
  } else if (topFinding) {
    coreIssue = `${topFinding.risk_type}：${topFinding.title}`;
    issueKind = topFinding.risk_nature || "已确认事实";
    const parts = [];
    if (costVar > 0) parts.push(`超支 ${fmtMoney(costVar)}`);
    if (overdueAmt > 0) parts.push(`逾期 ${fmtMoney(overdueAmt)}`);
    if (delayDays > 0) parts.push(`延期 ${delayDays}天`);
    else if (delayPct >= 25) parts.push(`滞后 +${delayPct}%`);
    keyImpact = parts.slice(0, 2).join(" / ") || (topFinding.impact_amount > 0 ? fmtMoney(topFinding.impact_amount) : "见依据");
  } else if (evidenceGaps.length || m.overall_alert_level === "未评估" || gaps.length > 0) {
    coreIssue = evidenceGaps.length ? evidenceGaps[0].title : `数据待补（缺 ${gaps.length} 项）`;
    issueKind = "待核实线索";
    keyImpact = "暂不直接判违规";
  }

  const impactWan = (overdueAmt + costVar + (inversions[0]?.impact_amount || 0)) / 10000;
  const compositeScore =
    (SEV_WEIGHT[m.overall_alert_level] || 0) * 1000 +
    (inversions.length ? 450 : 0) +
    (isWorsened ? 350 : 0) +
    Math.min(500, impactWan) +
    delayDays * 0.8;

  return {
    id: p.id,
    name: p.name,
    code: p.project_code || "未编号",
    manager: p.project_manager,
    branch: p.branch,
    status: p.status,
    alertLevel: m.overall_alert_level,
    coreIssue,
    issueKind,
    keyImpact,
    trend,
    isWorsened,
    isImprovedOpen,
    isStale,
    dataAsOf: m.as_of_date,
    gapsCount: gaps.length,
    inversionsCount: inversions.length,
    evidenceGapsCount: evidenceGaps.length,
    slaCount: slaAlerts.length,
    impactChainsCount: (lc.impact_chains || []).length,
    overdueAmt,
    costVar,
    delayDays,
    compositeScore,
  };
}

export async function renderDashboard(switchView) {
  const [data, projRes] = await Promise.all([api("/api/dashboard"), api("/api/projects")]);
  const k = data.kpi;
  const charts = data.charts;
  const allRows = (projRes.items || []).map(summarizeProjectRow);
  const el = document.getElementById("view-dashboard");

  const branches = [...new Set(allRows.map((r) => r.branch).filter(Boolean))];
  const branchRows = state.dashboardFocusBranch
    ? allRows.filter((r) => r.branch === state.dashboardFocusBranch)
    : allRows;

  const totalInversions = branchRows.filter((r) => r.inversionsCount > 0).length;
  const totalEvidenceOrGaps = branchRows.filter((r) => r.evidenceGapsCount > 0 || r.gapsCount > 0 || r.alertLevel === "未评估").length;
  const totalSla = branchRows.filter((r) => r.slaCount > 0).length;

  const focusCandidates = branchRows.filter((r) => {
    const flt = state.dashboardFocusFilter;
    if (flt === "red") return r.alertLevel === "红" || r.alertLevel === "橙";
    if (flt === "inversion") return r.inversionsCount > 0;
    if (flt === "evidence_gap") return r.evidenceGapsCount > 0 || r.gapsCount > 0 || r.alertLevel === "未评估";
    if (flt === "worsened") return r.isWorsened || r.slaCount > 0;
    return r.alertLevel === "红" || r.alertLevel === "橙" || r.inversionsCount > 0 || r.evidenceGapsCount > 0 || r.isWorsened || r.alertLevel === "未评估";
  });

  focusCandidates.sort((a, b) => {
    const s = state.dashboardFocusSort;
    if (s === "overdue") return b.overdueAmt - a.overdueAmt || b.compositeScore - a.compositeScore;
    if (s === "cost") return b.costVar - a.costVar || b.compositeScore - a.compositeScore;
    if (s === "delay") return b.delayDays - a.delayDays || b.compositeScore - a.compositeScore;
    return b.compositeScore - a.compositeScore;
  });

  const newlyAdded = branchRows.filter((r) => r.trend.includes("新增"));
  const worsenedList = branchRows.filter((r) => r.trend.includes("恶化"));
  const improvedOpenList = branchRows.filter((r) => r.isImprovedOpen);
  const staleOrGapList = branchRows.filter((r) => r.isStale || r.gapsCount > 0 || r.evidenceGapsCount > 0);

  const renderBucketLinks = (list, emptyText) => {
    if (!list.length) return `<div class="muted">${emptyText}</div>`;
    return list.slice(0, 3).map((r) =>
      `<button type="button" class="change-link" data-anomaly-id="${r.id}">
        <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(r.name)}</span>
        <span class="muted" style="flex-shrink:0;">${esc(r.evidenceGapsCount ? "缺证据" : r.isStale ? "数据过期" : r.alertLevel)}</span>
      </button>`
    ).join("");
  };

  const displayFocus = showAllFocus ? focusCandidates : focusCandidates.slice(0, 12);

  el.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; margin-bottom:14px;">
      <div class="meta-strip" style="margin-bottom:0;">
        <span>在管项目 <strong>${k.total_projects} 个</strong></span>
        <span>数据截止 <strong>${esc(k.as_of_date)}</strong></span>
        <span>规则引擎 <strong>v${esc(k.rule_version)}</strong></span>
        ${totalInversions ? `<span class="text-red">流程倒挂 ${totalInversions} 项</span>` : ""}
        ${totalSla ? `<span class="text-orange">制度时限待核实 ${totalSla} 项</span>` : ""}
      </div>
      <div class="seg-tabs" id="dash-main-tabs">
        <button type="button" class="seg-tab ${state.dashboardMainTab === "focus" ? "active" : ""}" data-main-tab="focus">经营关注事项</button>
        <button type="button" class="seg-tab ${state.dashboardMainTab === "analytics" ? "active" : ""}" data-main-tab="analytics">经营分析图表与对标</button>
      </div>
    </div>

    <!-- 精简经营概况条（可点击下钻） -->
    <div class="kpi-grid">
      <div class="kpi-card kpi-interactive" data-kpi-action="red" title="筛选红/橙高风险项目">
        <div class="kpi-label"><span>重点风险 / 流程倒挂</span><span class="kpi-action-hint">聚焦处置 →</span></div>
        <div class="kpi-value ${k.red_count > 0 ? "text-red" : k.orange_count > 0 ? "text-orange" : ""}">${k.red_count} 红 / ${k.orange_count} 橙</div>
        <div class="kpi-sub">流程倒挂 ${totalInversions} 项 · 证据/数据待补 ${totalEvidenceOrGaps} 项</div>
      </div>
      <div class="kpi-card kpi-interactive" data-kpi-action="overdue" title="按逾期金额降序查看">
        <div class="kpi-label"><span>逾期回款（≥1自然月）</span><span class="kpi-action-hint">按逾期排 →</span></div>
        <div class="kpi-value ${k.total_overdue_amount > 0 ? "text-red" : ""}">${fmtMoney(k.total_overdue_amount)}</div>
        <div class="kpi-sub">整体回款率 ${k.overall_collection_rate_pct}% · 实收 ${fmtMoney(k.total_received_amount)}</div>
      </div>
      <div class="kpi-card kpi-interactive" data-kpi-action="slippage" title="查看未来 30~60 天潜在滑坡候选池">
        <div class="kpi-label"><span>未来 30~60 天潜在滑坡</span><span class="kpi-action-hint">看预警 →</span></div>
        <div class="kpi-value ${(data.potential_slippage_projects || []).length > 0 ? "text-orange" : ""}">${(data.potential_slippage_projects || []).length} 项</div>
        <div class="kpi-sub">累计成本 ${fmtMoney(k.total_actual_cost)} / 预测 ${fmtMoney(k.total_eac_cost)}</div>
      </div>
      <div class="kpi-card kpi-interactive" data-kpi-action="projects" title="查看全部项目台账">
        <div class="kpi-label"><span>合同总额 / 净现金流</span><span class="kpi-action-hint">看台账 →</span></div>
        <div class="kpi-value">${fmtMoney(k.total_contract_amount)}</div>
        <div class="kpi-sub">净现金流 <strong class="${k.total_net_cash_flow < 0 ? "text-red" : ""}">${fmtMoney(k.total_net_cash_flow)}</strong> · 健康度 ${k.health_rate_pct}%</div>
      </div>
    </div>

    ${state.dashboardMainTab === "focus" ? `
      <!-- 首屏主工作台：系统主动检出的经营关注事项 -->
      <div class="card" id="card-dash-focus">
        <div class="card-header">
          <div>
            <h3>主动检出关注事项（${focusCandidates.length}）</h3>
            <div class="muted">先看异常、流程倒挂、证据缺口与超期未处理事项 · 严禁将“缺少证据”直接误判为违约</div>
          </div>
          <div class="filter-bar" style="margin-bottom:0;">
            <div class="seg-tabs" id="focus-filter-tabs">
              ${[
                ["all", `全部关注`],
                ["red", `高风险 (${branchRows.filter((r) => r.alertLevel === "红" || r.alertLevel === "橙").length})`],
                ["inversion", `流程倒挂 (${totalInversions})`],
                ["evidence_gap", `证据/数据缺口 (${totalEvidenceOrGaps})`],
                ["worsened", `恶化与时限 (${branchRows.filter((r) => r.isWorsened || r.slaCount > 0).length})`],
              ].map(([val, lbl]) => `<button type="button" class="seg-tab ${state.dashboardFocusFilter === val ? "active" : ""}" data-focus-flt="${val}">${lbl}</button>`).join("")}
            </div>
            <select id="focus-branch-select" aria-label="按分支机构筛选">
              <option value="">全部部门/分支</option>
              ${branches.map((b) => `<option value="${esc(b)}" ${state.dashboardFocusBranch === b ? "selected" : ""}>${esc(b)}</option>`).join("")}
            </select>
            <select id="focus-sort-select" aria-label="排序依据">
              <option value="composite" ${state.dashboardFocusSort === "composite" ? "selected" : ""}>综合影响优先</option>
              <option value="overdue" ${state.dashboardFocusSort === "overdue" ? "selected" : ""}>逾期金额优先</option>
              <option value="cost" ${state.dashboardFocusSort === "cost" ? "selected" : ""}>成本超支优先</option>
              <option value="delay" ${state.dashboardFocusSort === "delay" ? "selected" : ""}>里程碑延期优先</option>
            </select>
          </div>
        </div>
        <div class="table-wrap" style="max-height:500px; overflow-y:auto;">
          <table>
            <thead style="position:sticky; top:0; z-index:2; background:var(--surface-subtle);">
              <tr>
                <th>项目与责任人</th>
                <th>等级 / 性质</th>
                <th>核心关注事项</th>
                <th>经营影响</th>
                <th>较上期变化</th>
                <th style="width:206px;">快速下钻</th>
              </tr>
            </thead>
            <tbody>
              ${displayFocus.length === 0 ? `<tr><td colspan="6"><div class="empty-state">当前筛选条件下无待关注事项</div></td></tr>` :
                displayFocus.map((r) => `<tr class="clickable" data-anomaly-id="${r.id}">
                  <td>
                    <strong>${esc(r.name)}</strong>
                    <div class="muted">
                      ${esc(r.code)} · ${esc(r.manager)}（${esc(r.branch)}）
                      ${r.evidenceGapsCount ? ` · <span style="color:var(--yellow-fg);">缺 ${r.evidenceGapsCount} 项证据</span>` : ""}
                      ${r.slaCount ? ` · <span style="color:var(--orange-fg);">${r.slaCount} 项时限提醒</span>` : ""}
                    </div>
                  </td>
                  <td>
                    <div style="display:flex; gap:5px; align-items:center; flex-wrap:wrap;">
                      ${alertBadge(r.alertLevel)}
                      <span class="badge ${r.issueKind === "流程倒挂" ? "badge-红" : r.issueKind === "待核实线索" ? "badge-黄" : "badge-status"}">${esc(r.issueKind)}</span>
                    </div>
                  </td>
                  <td style="max-width:300px;">${esc(r.coreIssue)}</td>
                  <td class="num" style="text-align:left; font-weight:600;">${esc(r.keyImpact)}</td>
                  <td>
                    <span class="badge ${r.isWorsened ? "badge-红" : r.trend.includes("改善") ? "badge-ok" : "badge-status"}">${esc(r.trend)}</span>
                  </td>
                  <td>
                    <div style="display:flex; gap:5px;">
                      <button class="btn btn-secondary btn-sm" data-anomaly-btn="${r.id}">依据</button>
                      <button class="btn btn-ghost btn-sm" data-detail-btn="${r.id}">生命线</button>
                      <button class="btn btn-ghost btn-sm" data-impact-btn="${r.id}">影响链</button>
                    </div>
                  </td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>
        ${focusCandidates.length > 12 ? `
          <div style="margin-top:10px; text-align:center;">
            <button type="button" class="btn btn-secondary btn-sm" id="btn-toggle-focus-all">
              ${showAllFocus ? "收起至 Top 12" : `展开全部 (${focusCandidates.length} 项)`}
            </button>
          </div>
        ` : ""}
      </div>

      <!-- 未来 30~60 天潜在滑坡预警 -->
      ${(() => {
        const slipList = data.potential_slippage_projects || [];
        return `
        <div class="card" id="card-dash-slippage">
          <div class="card-header">
            <div>
              <h3>未来 30~60 天潜在滑坡预警（${slipList.length}）</h3>
              <div class="muted">确定性趋势初筛（零 Token 消耗）· 提前捕获隐性滑坡并按需下钻 DeepSeek 推演</div>
            </div>
          </div>
          ${slipList.length === 0 ? `<p class="muted">当前在建项目未来 30~60 天暂无显著滑坡信号。</p>` : `
            <div class="table-wrap">
              <table>
                <thead><tr><th>项目名称</th><th>当前状态 / 趋势</th><th>置信度</th><th>核心滑坡信号</th><th style="width:132px;">操作</th></tr></thead>
                <tbody>
                  ${slipList.map((s) => `<tr>
                    <td><strong>${esc(s.name)}</strong><div class="muted">${esc(s.project_code)} · ${esc(s.project_manager)} · ${esc(s.branch)}</div></td>
                    <td><div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">${alertBadge(s.overall_alert_level)}<span class="badge ${s.trajectory_verdict === "加速恶化" ? "badge-红" : "badge-橙"}">${esc(s.trajectory_verdict)} (${s.slippage_score}分)</span></div></td>
                    <td><span class="badge ${s.confidence_code === "high" ? "badge-ok" : s.confidence_code === "medium" ? "badge-黄" : "badge-status"}">${esc(s.confidence_level)}</span></td>
                    <td style="max-width:360px; font-size:12.5px;">${esc(s.primary_reason)}</td>
                    <td><button type="button" class="btn btn-primary btn-sm" data-drill-forecast="${s.id}">趋势 / AI推演</button></td>
                  </tr>`).join("")}
                </tbody>
              </table>
            </div>
          `}
        </div>`;
      })()}

      <!-- 经营变化与证据时效 -->
      <div class="card">
        <div class="card-header">
          <h3>跨期变化与数据时效</h3>
          <span class="muted">对比最近两期快照识别真实演变与基线调整</span>
        </div>
        <div class="change-grid">
          <div class="change-bucket">
            <div class="change-bucket-head"><span>本期新增风险</span><span class="badge ${newlyAdded.length ? "badge-红" : "badge-status"}">${newlyAdded.length}</span></div>
            <div class="change-bucket-list">${renderBucketLinks(newlyAdded, "暂无新增风险")}</div>
          </div>
          <div class="change-bucket">
            <div class="change-bucket-head"><span>较上期恶化</span><span class="badge ${worsenedList.length ? "badge-红" : "badge-status"}">${worsenedList.length}</span></div>
            <div class="change-bucket-list">${renderBucketLinks(worsenedList, "暂无恶化项目")}</div>
          </div>
          <div class="change-bucket">
            <div class="change-bucket-head"><span>改善中（未解除）</span><span class="badge ${improvedOpenList.length ? "badge-ok" : "badge-status"}">${improvedOpenList.length}</span></div>
            <div class="change-bucket-list">${renderBucketLinks(improvedOpenList, "暂无改善中项目")}</div>
          </div>
          <div class="change-bucket">
            <div class="change-bucket-head"><span>缺证据 / 待更新</span><span class="badge ${staleOrGapList.length ? "badge-黄" : "badge-status"}">${staleOrGapList.length}</span></div>
            <div class="change-bucket-list">${renderBucketLinks(staleOrGapList, "数据与证据完整")}</div>
          </div>
        </div>
      </div>
    ` : `
      <!-- 次级 Tab：经营分析图表与分支机构对标 -->
      <div class="card">
        <div class="card-header">
          <h3>专题分析图表</h3>
          <div class="seg-tabs" id="dash-chart-tabs">
            <button type="button" class="seg-tab ${state.dashboardChartTab === "risk_receivable" ? "active" : ""}" data-chart-tab="risk_receivable">风险分布与回款账龄</button>
            <button type="button" class="seg-tab ${state.dashboardChartTab === "cost_trend" ? "active" : ""}" data-chart-tab="cost_trend">成本利润预测与月度趋势</button>
          </div>
        </div>
        <div id="dash-chart-panel"></div>
      </div>

      <div class="card">
        <div class="card-header"><h3>分支机构经营与毛利对标</h3><span class="muted">附件 1 部门利润率考核 · 点击行下钻分公司项目</span></div>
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
  el.querySelectorAll("[data-focus-flt]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.dashboardFocusFilter = btn.dataset.focusFlt;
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
      switchView("detail", Number(btn.dataset.detailBtn));
    });
  });
  el.querySelectorAll("[data-impact-btn]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      switchView("impact", Number(btn.dataset.impactBtn));
    });
  });
  el.querySelectorAll("[data-kpi-action]").forEach((card) => {
    card.addEventListener("click", () => {
      const act = card.dataset.kpiAction;
      if (act === "projects") {
        switchView("projects");
      } else if (act === "red") {
        state.dashboardMainTab = "focus";
        state.dashboardFocusFilter = "red";
        renderDashboard(switchView);
      } else if (act === "overdue") {
        state.dashboardMainTab = "focus";
        state.dashboardFocusFilter = "all";
        state.dashboardFocusSort = "overdue";
        renderDashboard(switchView);
      } else if (act === "slippage") {
        state.dashboardMainTab = "focus";
        renderDashboard(switchView).then(() => {
          document.getElementById("card-dash-slippage")?.scrollIntoView({ behavior: "smooth", block: "start" });
        });
      }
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
