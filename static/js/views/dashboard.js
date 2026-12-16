/** 经营驾驶舱：管理者首屏总览（统一截止日与筛选 → 核心决策 KPI → 经营总览图 → AI 主动发现摘要 → 重点风险项目/待办 → 近期变化） */

import { ALERT_COLORS, ROLE_PRESETS, state } from "../state.js?v=5.3.0";
import { alertBadge, api, esc, fmtMoney, getOperator, refreshProjectsCache } from "../api.js?v=5.3.0";
import { openCaseDrawer } from "../case_drawer.js?v=5.3.0";
import { openVizDrawer } from "../viz_drawer.js?v=5.3.0";
import { initChart } from "../charts/base.js?v=5.3.0";
import {
  renderCommercialFunnelChart,
  renderDashboardForecastCharts,
  renderMonthlyTrendChart,
  renderOverdueAgingChart,
  renderRiskMatrixChart,
} from "../charts/dashboard.js?v=5.3.0";
import { syncCasesSidebarBadge } from "./cases.js?v=5.3.0";

const SEV_WEIGHT = { "红": 3, "橙": 2, "黄": 1, "未评估": 0.5, "蓝": 0 };

function renderBranchAlertChart(domId, scoped, onSelectBranch) {
  const levels = [
    { key: "红", name: "红灯" },
    { key: "橙", name: "橙灯" },
    { key: "黄", name: "黄灯" },
    { key: "蓝", name: "蓝灯" },
    { key: "未评估", name: "未评估" },
  ];
  const byBranch = new Map();
  for (const r of scoped) {
    const b = r.branch || "未分配";
    if (!byBranch.has(b)) byBranch.set(b, { branch: b, 红: 0, 橙: 0, 黄: 0, 蓝: 0, 未评估: 0, total: 0 });
    const row = byBranch.get(b);
    const lvl = levels.some((l) => l.key === r.alertLevel) ? r.alertLevel : "未评估";
    row[lvl] += 1;
    row.total += 1;
  }
  const rows = [...byBranch.values()].sort(
    (a, b) => (b.红 * 10 + b.橙 * 3 + b.total) - (a.红 * 10 + a.橙 * 3 + a.total)
  );
  if (rows.length <= 1) {
    const counts = levels
      .map((l) => ({
        name: l.name,
        value: scoped.filter((r) => (r.alertLevel || "未评估") === l.key).length,
        itemStyle: { color: ALERT_COLORS[l.key] || "#94a3b8" },
      }))
      .filter((x) => x.value > 0);
    initChart(domId, {
      tooltip: { trigger: "item", confine: true, formatter: "{b}：{c} 项 ({d}%)" },
      legend: { bottom: 0, textStyle: { fontSize: 12 } },
      series: [
        {
          type: "pie",
          radius: ["44%", "70%"],
          center: ["50%", "44%"],
          label: { show: true, fontSize: 12, formatter: "{b}\n{c}项" },
          data: counts,
        },
      ],
    });
    return;
  }
  const topRows = rows.slice(0, 8).reverse();
  initChart(
    domId,
    {
      tooltip: { trigger: "axis", confine: true, axisPointer: { type: "shadow" } },
      legend: { top: 0, textStyle: { fontSize: 12 } },
      grid: { left: 84, right: 20, top: 34, bottom: 26 },
      xAxis: { type: "value", minInterval: 1, splitLine: { lineStyle: { type: "dashed", color: "#e2e8f0" } } },
      yAxis: { type: "category", data: topRows.map((r) => r.branch), axisLabel: { fontSize: 12 } },
      series: levels.map((l) => ({
        name: l.name,
        type: "bar",
        stack: "alert",
        barMaxWidth: 20,
        itemStyle: { color: ALERT_COLORS[l.key] || "#94a3b8" },
        data: topRows.map((r) => r[l.key]),
      })),
    },
    (params) => {
      const branch = params.name;
      if (branch && onSelectBranch) onSelectBranch(branch);
    }
  );
}

function buildProjectSummaryRow(item, projectCases) {
  const p = item.project;
  const m = item.metrics || {};
  const lc = item.process_lifecycle || {};
  const rec = m.receivable || {};
  const sch = m.schedule || {};
  const dc = item.data_completeness || {};
  const latestChange = item.latest_change || null;
  const changeStatuses = (latestChange?.risk_changes || []).map((c) => c.status);
  const stagnantCount = ((item.attribution && item.attribution.stagnant_items) || []).length;

  const overdueAmt = Number(rec.total_overdue_amount || 0);
  const dueUnpaidAmt = Number(rec.due_unpaid_amount ?? overdueAmt);
  const overdueUnder1m = Number(rec.overdue_under_1m_amount || 0);
  const maxOverdueMonths = Number(rec.max_overdue_calendar_months || 0);
  const recItems = Array.isArray(rec.items) ? rec.items : [];
  const priorityCollectionAmt = recItems.length
    ? recItems
        .filter((n) => Number(n.unpaid_amount || 0) > 0 && Number(n.overdue_calendar_months || 0) >= 3)
        .reduce((acc, n) => acc + Number(n.unpaid_amount || 0), 0)
    : (maxOverdueMonths >= 3 ? overdueAmt : 0);
  const estProfit = m.estimated_gross_profit_reliable ? Number(m.estimated_gross_profit) : null;
  const isLoss = estProfit !== null && estProfit < 0;
  const projectedLossAmt = isLoss ? Math.abs(estProfit) : 0;
  const costOverrun = Math.max(0, Number(m.eac_reliable ? m.eac_variance : m.cost_variance) || 0);
  const openCases = projectCases.filter((c) => c.case_status !== "已办结");
  const primaryCase = openCases[0] || null;
  const secondaryCases = openCases.slice(1);

  const isMajorDeliveryRisk = sch.alert_level === "红" || sch.alert_level === "橙" || Boolean(sch.has_unverified_completions);
  const needsExecDecision = Boolean(
    m.overall_alert_level === "红" ||
    maxOverdueMonths >= 9 ||
    (lc.inversions || []).length > 0 ||
    isLoss
  );
  const isUnassessed = dc.credibility_grade === "低可信" || m.overall_alert_level === "未评估" || !m.has_budget || !m.eac_reliable;
  const gapsCount = (item.data_gaps || []).length;
  const isInsufficientData = gapsCount > 0 || isUnassessed;

  const isNew = changeStatuses.includes("新增");
  const isWorsened = changeStatuses.includes("恶化") || Boolean(latestChange && String(latestChange.overall_trend || "").includes("恶化"));
  const isImproved = Boolean(latestChange && String(latestChange.overall_trend || "").includes("改善"));
  const isLongStagnant = stagnantCount > 0 || openCases.some((c) => c.is_overdue);

  return {
    id: p.id,
    name: p.name,
    code: p.project_code || "待编号",
    customer: p.customer_name || "—",
    manager: p.project_manager || "—",
    branch: p.branch || "—",
    businessType: p.business_type || "—",
    scaleLevel: p.scale_level || "—",
    decisionType: p.decision_type || "非战略性项目",
    status: p.status || "—",
    alertLevel: m.overall_alert_level || "未评估",
    stageText: lc.current_stage ? `${lc.current_stage.key} ${lc.current_stage.name}` : p.status,
    contractAmount: Number(m.contract_amount || 0),
    actualCost: Number(m.actual_cost || 0),
    eacCost: m.eac_reliable ? Number(m.eac_cost || 0) : null,
    receivedAmount: Number(m.received_amount || 0),
    overdueAmt,
    dueUnpaidAmt,
    overdueUnder1m,
    priorityCollectionAmt,
    supervisionLevel: rec.supervision_level || "未评估",
    estProfit,
    isLoss,
    projectedLossAmt,
    costOverrun,
    isMajorDeliveryRisk,
    needsExecDecision,
    isUnassessed,
    isInsufficientData,
    credibilityGrade: dc.credibility_grade || "部分可信",
    credibilityScore: dc.credibility_score ?? 0,
    openCases,
    primaryCase,
    secondaryCases,
    isNew,
    isWorsened,
    isImproved,
    isLongStagnant,
    gapsCount,
    sortWeight:
      (SEV_WEIGHT[m.overall_alert_level] || 0) * 1000 +
      (isLoss ? 400 : 0) +
      (isWorsened || isNew ? 300 : 0) +
      Math.min(500, (dueUnpaidAmt + costOverrun) / 10000),
  };
}

export async function renderDashboard(switchView) {
  const asOfParam = state.asOfDate ? `?as_of=${encodeURIComponent(state.asOfDate)}` : "";
  const [data, casesResp, asOfResp, proactiveResp] = await Promise.all([
    api(`/api/dashboard${asOfParam}`),
    api(`/api/cases${asOfParam}`),
    api("/api/as-of-dates").catch(() => ({ today: "", dates: [] })),
    api("/api/ai/proactive/findings?include_retracted=false&limit=6").catch(() => ({ items: [] })),
  ]);
  state.casesCache = casesResp;
  state.availableAsOfDates = asOfResp.dates || [];
  syncCasesSidebarBadge(casesResp.counts);
  const proactiveFindings = (proactiveResp.items || proactiveResp.findings || []).filter(
    (f) => f.status !== "已忽略" && f.status !== "已撤回" && f.status !== "已转正式风险" && f.status !== "dismissed" && f.status !== "retracted"
  );
  // AI 主动发现统一归属风险诊断，驾驶舱仅保留摘要条

  const k = data.kpi || {};
  const allCases = casesResp.items || [];
  const counts = casesResp.counts || {};
  const casesByProject = new Map();
  for (const c of allCases) {
    if (!casesByProject.has(c.project_id)) casesByProject.set(c.project_id, []);
    casesByProject.get(c.project_id).push(c);
  }

  const allProjects = (data.focus_projects || []).map((item) =>
    buildProjectSummaryRow(item, casesByProject.get(item.project.id) || [])
  );

  const role = ROLE_PRESETS[state.userRole] || ROLE_PRESETS.executive;
  const activeTab = state.workbenchTab === "todo" ? "todo" : "focus";

  const branches = [...new Set(allProjects.map((r) => r.branch).filter(Boolean))];
  const managers = [...new Set(allProjects.map((r) => r.manager).filter((x) => x && x !== "—"))];
  const businessTypes = [...new Set(allProjects.map((r) => r.businessType).filter(Boolean))];
  const scales = ["重大", "中型", "小型", "零星"];
  const decisions = ["战略性项目", "非战略性项目"];

  const scoped = allProjects.filter((r) => {
    if (state.dashboardFocusBranch && r.branch !== state.dashboardFocusBranch) return false;
    if (state.dashboardFocusManager && r.manager !== state.dashboardFocusManager) return false;
    if (state.dashboardFocusBusinessType && r.businessType !== state.dashboardFocusBusinessType) return false;
    if (state.dashboardFocusScale && r.scaleLevel !== state.dashboardFocusScale) return false;
    if (state.dashboardFocusDecision && r.decisionType !== state.dashboardFocusDecision) return false;
    return true;
  });

  // 管理者决策 KPI 聚合（严格基于统一后端指标，点击可过滤及查看计算依据）
  const totalContractAmt = scoped.reduce((acc, r) => acc + r.contractAmount, 0);
  const totalActualCost = scoped.reduce((acc, r) => acc + r.actualCost, 0);
  const totalReceivedAmt = scoped.reduce((acc, r) => acc + r.receivedAmount, 0);
  const marginCovered = scoped.filter((r) => r.estProfit !== null && r.contractAmount > 0);
  const weightedMarginRatePct = marginCovered.length
    ? Math.round((marginCovered.reduce((acc, r) => acc + r.estProfit, 0) / marginCovered.reduce((acc, r) => acc + r.contractAmount, 0)) * 10000) / 100
    : null;
  const collectionRatePct = totalContractAmt > 0 ? Math.round((totalReceivedAmt / totalContractAmt) * 1000) / 10 : null;
  const lossProjects = scoped.filter((r) => r.isLoss);
  const totalProjectedLoss = lossProjects.reduce((acc, r) => acc + r.projectedLossAmt, 0);
  const totalDueUnpaid = scoped.reduce((acc, r) => acc + r.dueUnpaidAmt, 0);
  const totalOverdueGe1m = scoped.reduce((acc, r) => acc + r.overdueAmt, 0);
  const totalOverdueUnder1m = scoped.reduce((acc, r) => acc + r.overdueUnder1m, 0);
  const totalPriorityCollection = scoped.reduce((acc, r) => acc + r.priorityCollectionAmt, 0);
  const deliveryRiskProjects = scoped.filter((r) => r.isMajorDeliveryRisk);
  const execDecisionProjects = scoped.filter((r) => r.needsExecDecision);
  const insufficientProjects = scoped.filter((r) => r.isInsufficientData);
  const unassessedProjects = scoped.filter((r) => r.isUnassessed);
  const interveneProjects = scoped.filter((r) => r.alertLevel === "红" || r.alertLevel === "橙");

  const changeCounts = {
    new: scoped.filter((r) => r.isNew).length,
    worsened: scoped.filter((r) => r.isWorsened).length,
    improved: scoped.filter((r) => r.isImproved).length,
    stagnant: scoped.filter((r) => r.isLongStagnant).length,
  };

  const flt = state.dashboardFocusFilter || "all";
  let focusRows = scoped.filter((r) => {
    if (flt === "loss") return r.isLoss;
    if (flt === "intervene") return r.alertLevel === "红" || r.alertLevel === "橙";
    if (flt === "overdue") return r.dueUnpaidAmt > 0;
    if (flt === "priority_collect") return r.priorityCollectionAmt > 0;
    if (flt === "delivery") return r.isMajorDeliveryRisk;
    if (flt === "exec_decision") return r.needsExecDecision;
    if (flt === "insufficient") return r.isInsufficientData;
    if (flt === "new") return r.isNew;
    if (flt === "worsened") return r.isWorsened;
    if (flt === "improved") return r.isImproved;
    if (flt === "stagnant") return r.isLongStagnant;
    return r.alertLevel !== "蓝" || r.openCases.length > 0 || r.dueUnpaidAmt > 0;
  });

  focusRows.sort((a, b) => {
    if (flt === "loss") return b.projectedLossAmt - a.projectedLossAmt;
    if (flt === "overdue" || flt === "priority_collect") return b.dueUnpaidAmt - a.dueUnpaidAmt;
    if (state.userRole === "finance") return (b.dueUnpaidAmt + b.costOverrun) - (a.dueUnpaidAmt + a.costOverrun);
    if (state.userRole === "biz_ops") return b.projectedLossAmt - a.projectedLossAmt || b.sortWeight - a.sortWeight;
    return b.sortWeight - a.sortWeight;
  });

  const scopedIds = new Set(scoped.map((r) => r.id));
  const scopedRaw = (data.focus_projects || []).filter((item) => scopedIds.has(item.project.id));
  const hasClientFilter = scopedIds.size < allProjects.length;
  const scopedRiskMatrix = (data.charts?.risk_matrix || []).filter((it) => scopedIds.has(it.id));

  const funnelData = scopedRaw.reduce(
    (acc, item) => {
      const m = item.metrics || {};
      const cf = m.commercial_funnel || {};
      const rec = m.receivable || {};
      acc.contract_amount += Number(m.contract_amount || 0);
      acc.actual_cost += Number(m.actual_cost || 0);
      acc.submitted_settlement_amount += Number(cf.submitted_settlement_amount || 0);
      acc.approved_settlement_amount += Number(cf.approved_settlement_amount || 0);
      acc.deducted_settlement_amount += Number(cf.deducted_settlement_amount || 0);
      acc.recognized_revenue += Number(m.recognized_revenue || 0);
      acc.invoiced_amount += Number(m.invoiced_amount || 0);
      acc.received_amount += Number(m.received_amount || 0);
      acc.due_unpaid_amount += Number(rec.due_unpaid_amount ?? rec.total_overdue_amount ?? 0);
      acc.overdue_ge1m_amount += Number(rec.total_overdue_amount || 0);
      return acc;
    },
    {
      contract_amount: 0,
      actual_cost: 0,
      submitted_settlement_amount: 0,
      approved_settlement_amount: 0,
      deducted_settlement_amount: 0,
      recognized_revenue: 0,
      invoiced_amount: 0,
      received_amount: 0,
      due_unpaid_amount: 0,
      overdue_ge1m_amount: 0,
    }
  );

  const rawAgingBuckets = data.charts?.overdue_aging_buckets || [];
  let agingBuckets = rawAgingBuckets;
  if (hasClientFilter && rawAgingBuckets.length) {
    const bucketMap = new Map(
      rawAgingBuckets.map((b) => [b.tier, { ...b, amount: 0, project_count: 0, projects: [] }])
    );
    for (const item of scopedRaw) {
      const p = item.project || {};
      const nodes = item.metrics?.receivable?.items || [];
      const seenTiers = new Set();
      for (const node of nodes) {
        const tier = node.supervision_level;
        const unpaid = Number(node.unpaid_amount || 0);
        if (bucketMap.has(tier) && unpaid > 0 && Number(node.overdue_calendar_months || 0) >= 1) {
          const b = bucketMap.get(tier);
          b.amount = Number((b.amount + unpaid).toFixed(2));
          if (!seenTiers.has(p.id)) {
            seenTiers.add(p.id);
            b.project_count += 1;
            b.projects.push({
              id: p.id,
              name: p.name,
              project_manager: p.project_manager,
              unpaid_amount: unpaid,
              overdue_months: node.overdue_months,
            });
          }
        }
      }
    }
    agingBuckets = [...bucketMap.values()];
  }

  const scopedOpenCases = allCases.filter((c) => c.case_status !== "已办结" && scopedIds.has(c.project_id));
  const scopedPendingVerify = scopedOpenCases.filter((c) => c.case_status === "待核实").length;
  const scopedOverdueCases = scopedOpenCases.filter((c) => c.is_overdue).length;
  const opName = (getOperator().split("/")[0] || "").trim();
  const todoCases = allCases
    .filter((c) => c.case_status !== "已办结" && scopedIds.has(c.project_id))
    .filter((c) => {
      if (state.userRole === "finance") return /回款|成本|财务|发票|毛利|核算/.test(c.category + c.title);
      if (state.userRole === "pmo") return !c.owner || c.is_overdue || c.case_status === "待复核" || c.case_status === "风险仍存在" || c.category === "流程倒挂";
      if (state.userRole === "biz_ops") return /毛利|利润|变更|决算|成本/.test(c.category + c.title);
      if (state.userRole === "branch") return true;
      if (state.userRole === "pm" && opName) return String(c.owner || "").includes(opName) || String(c.project_manager || "").includes(opName);
      return true;
    })
    .slice(0, 20);

  const charts = data.charts || {};
  const chartTab = ["risk_receivable", "funnel", "trend", "cost_profit"].includes(state.dashboardChartTab)
    ? state.dashboardChartTab
    : "risk_receivable";
  const scopedMatrix = scopedRiskMatrix;
  const scopedAging = hasClientFilter ? agingBuckets : (charts.overdue_aging_buckets || []);
  const scopedForecast = (charts.cost_profit_forecast || []).filter((it) => scopedIds.has(it.id));
  const monthlyTrend = charts.monthly_trend || [];

  const el = document.getElementById("view-dashboard");
  const dateOpts = (state.availableAsOfDates || []).slice(0, 18);
  const secondaryFilterCount = [
    state.dashboardFocusManager,
    state.dashboardFocusBusinessType,
    state.dashboardFocusScale,
    state.dashboardFocusDecision,
  ].filter(Boolean).length;

  el.innerHTML = `
    <div class="page-stack">
      <!-- 顶部工作台切换栏 + 统一截止日与收口筛选 -->
      <div class="filter-bar filter-bar-spread" style="gap:10px; flex-wrap:wrap;">
        <div style="display:flex; align-items:center; gap:12px; flex-wrap:wrap;">
          <div class="seg-tabs" role="tablist" aria-label="工作台视图">
            <button type="button" class="seg-tab ${activeTab === "focus" ? "active" : ""}" data-wb-tab="focus" aria-pressed="${activeTab === "focus"}">重点项目 (${focusRows.length})</button>
            <button type="button" class="seg-tab ${activeTab === "todo" ? "active" : ""}" data-wb-tab="todo" aria-pressed="${activeTab === "todo"}">我的待办 (${todoCases.length})</button>
          </div>
          <span class="muted" style="font-size:12px;">当前视角：<strong>${esc(role.label)}</strong>（${esc(role.focusHint)}）</span>
        </div>
        <div class="dash-focus-controls" style="flex-wrap:wrap;">
          <select id="wb-branch-select" class="compact-select" aria-label="分支机构">
            <option value="">全部分支（${allProjects.length}）</option>
            ${branches.map((b) => `<option value="${esc(b)}" ${b === state.dashboardFocusBranch ? "selected" : ""}>${esc(b)}</option>`).join("")}
          </select>
          <label style="display:inline-flex;align-items:center;gap:4px;font-size:12px;">
            <span class="muted">截止日</span>
            <select id="wb-asof-select" class="compact-select" aria-label="统计截止日">
              <option value="" ${!state.asOfDate ? "selected" : ""}>最新 (${esc(k.as_of_date || "今日")})</option>
              ${dateOpts.map((d) => `<option value="${esc(d)}" ${d === state.asOfDate ? "selected" : ""}>${esc(d)}</option>`).join("")}
            </select>
          </label>
          <details class="dash-more-filters" id="wb-more-filters">
            <summary class="btn btn-secondary btn-sm">更多筛选${secondaryFilterCount ? ` (${secondaryFilterCount})` : ""} ▾</summary>
            <div class="dash-more-popover">
              <div class="form-field">
                <label for="wb-manager-select">项目经理</label>
                <select id="wb-manager-select" class="compact-select" aria-label="项目经理">
                  <option value="">全部经理</option>
                  ${managers.map((m) => `<option value="${esc(m)}" ${m === state.dashboardFocusManager ? "selected" : ""}>${esc(m)}</option>`).join("")}
                </select>
              </div>
              <div class="form-field">
                <label for="wb-btype-select">业务类型</label>
                <select id="wb-btype-select" class="compact-select" aria-label="业务类型">
                  <option value="">全部业务</option>
                  ${businessTypes.map((bt) => `<option value="${esc(bt)}" ${bt === state.dashboardFocusBusinessType ? "selected" : ""}>${esc(bt)}</option>`).join("")}
                </select>
              </div>
              <div class="form-field">
                <label for="wb-scale-select">项目规模</label>
                <select id="wb-scale-select" class="compact-select" aria-label="项目规模">
                  <option value="">全部规模</option>
                  ${scales.map((sc) => `<option value="${esc(sc)}" ${sc === state.dashboardFocusScale ? "selected" : ""}>${esc(sc)}</option>`).join("")}
                </select>
              </div>
              <div class="form-field">
                <label for="wb-decision-select">战略属性</label>
                <select id="wb-decision-select" class="compact-select" aria-label="战略属性">
                  <option value="">全部属性</option>
                  ${decisions.map((dc) => `<option value="${esc(dc)}" ${dc === state.dashboardFocusDecision ? "selected" : ""}>${esc(dc)}</option>`).join("")}
                </select>
              </div>
              ${secondaryFilterCount ? `<div style="display:flex;justify-content:flex-end;"><button type="button" class="link-action" id="btn-wb-reset-more">清空次级筛选</button></div>` : ""}
            </div>
          </details>
        </div>
      </div>

      <!-- 第一屏：大盘基线摘要条（静态） + 4 张可点击风险决策 KPI 卡 -->
      <section class="data-panel" aria-label="经营大盘基线">
        <dl class="erp-kpi-strip cols-3">
          <div class="erp-kpi-cell">
            <dt>在管合同总额（${scoped.length} 项）</dt>
            <dd class="erp-kpi-val">${fmtMoney(totalContractAmt)}</dd>
            <dd class="erp-kpi-sub">累计实际成本 ${fmtMoney(totalActualCost)}</dd>
          </div>
          <div class="erp-kpi-cell">
            <dt>加权预计毛利率</dt>
            <dd class="erp-kpi-val ${weightedMarginRatePct !== null && weightedMarginRatePct < (k.weighted_target_margin_rate_pct || 0) ? "text-orange" : ""}">${weightedMarginRatePct === null ? "待评估" : `${weightedMarginRatePct}%`}</dd>
            <dd class="erp-kpi-sub">控制线 ${k.weighted_target_margin_rate_pct ?? "—"}% · 覆盖 ${marginCovered.length}/${scoped.length} 项</dd>
          </div>
          <div class="erp-kpi-cell">
            <dt>累计回款 / 回款率</dt>
            <dd class="erp-kpi-val">${fmtMoney(totalReceivedAmt)} <span class="muted" style="font-size:12.5px;font-weight:500;">(${collectionRatePct === null ? "—" : `${collectionRatePct}%`})</span></dd>
            <dd class="erp-kpi-sub">统计口径截至 ${esc(k.as_of_date || "最新")}</dd>
          </div>
        </dl>
      </section>

      <div class="kpi-grid kpi-grid-flush" style="grid-template-columns:repeat(auto-fit, minmax(220px, 1fr));" aria-label="风险决策筛选指标">
        <button type="button" class="kpi-card kpi-interactive ${flt === "loss" ? "is-active" : ""}" data-wb-kpi="loss" aria-pressed="${flt === "loss"}">
          <div class="kpi-card-head">
            <span class="kpi-label">预计亏损项目 / 损失额</span>
            <span class="kpi-filter-hint">${flt === "loss" ? "已筛选 ×" : "筛选 ›"}</span>
          </div>
          <strong class="kpi-value num ${lossProjects.length ? "text-red" : ""}">${lossProjects.length} 项 · ${fmtMoney(totalProjectedLoss)}</strong>
          <span class="kpi-sub">红灯 ${interveneProjects.filter((x) => x.alertLevel === "红").length} · 橙灯 ${interveneProjects.filter((x) => x.alertLevel === "橙").length}</span>
        </button>
        <button type="button" class="kpi-card kpi-interactive ${flt === "overdue" ? "is-active" : ""}" data-wb-kpi="overdue" aria-pressed="${flt === "overdue"}">
          <div class="kpi-card-head">
            <span class="kpi-label">到期未收 / 重点催收</span>
            <span class="kpi-filter-hint">${flt === "overdue" ? "已筛选 ×" : "筛选 ›"}</span>
          </div>
          <strong class="kpi-value num ${totalDueUnpaid > 0 ? "text-red" : ""}">${fmtMoney(totalDueUnpaid)}</strong>
          <span class="kpi-sub">满月督办 ${fmtMoney(totalOverdueGe1m)} · 重点(≥3月) ${fmtMoney(totalPriorityCollection)}</span>
        </button>
        <button type="button" class="kpi-card kpi-interactive ${flt === "delivery" ? "is-active" : ""}" data-wb-kpi="delivery" aria-pressed="${flt === "delivery"}">
          <div class="kpi-card-head">
            <span class="kpi-label">重大交付风险 / 需协调</span>
            <span class="kpi-filter-hint">${flt === "delivery" ? "已筛选 ×" : "筛选 ›"}</span>
          </div>
          <strong class="kpi-value num ${execDecisionProjects.length ? "text-red" : ""}">${deliveryRiskProjects.length} 交付 · ${execDecisionProjects.length} 决策</strong>
          <span class="kpi-sub">里程碑延期 / 流程倒挂</span>
        </button>
        <button type="button" class="kpi-card kpi-interactive ${flt === "insufficient" ? "is-active" : ""}" data-wb-kpi="insufficient" aria-pressed="${flt === "insufficient"}">
          <div class="kpi-card-head">
            <span class="kpi-label">数据待补 / 未办结问题</span>
            <span class="kpi-filter-hint">${flt === "insufficient" ? "已筛选 ×" : "筛选 ›"}</span>
          </div>
          <strong class="kpi-value num ${insufficientProjects.length > 0 ? "text-orange" : ""}">${insufficientProjects.length} 缺口 · ${hasClientFilter ? scopedOpenCases.length : (counts.active ?? scopedOpenCases.length)} 问题</strong>
          <span class="kpi-sub">待认领 ${hasClientFilter ? scopedPendingVerify : (counts["待核实"] ?? scopedPendingVerify)} · 超期 ${hasClientFilter ? scopedOverdueCases : (counts.overdue ?? scopedOverdueCases)}</span>
        </button>
      </div>

      <!-- 经营总览图表区（点击图形直达风险诊断，随顶部筛选联动） -->
      <section class="data-panel" aria-label="经营总览图表">
        <div class="data-panel-header" style="flex-wrap:wrap;gap:8px;">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <h2 class="data-panel-title">经营总览图</h2>
            <div class="seg-tabs" role="tablist" aria-label="总览图表切换">
              <button type="button" class="seg-tab ${chartTab === "risk_receivable" ? "active" : ""}" data-wb-chart-tab="risk_receivable">风险矩阵与账龄</button>
              <button type="button" class="seg-tab ${chartTab === "funnel" ? "active" : ""}" data-wb-chart-tab="funnel">商业转化漏斗</button>
              <button type="button" class="seg-tab ${chartTab === "trend" ? "active" : ""}" data-wb-chart-tab="trend">月度趋势与分支分布</button>
              <button type="button" class="seg-tab ${chartTab === "cost_profit" ? "active" : ""}" data-wb-chart-tab="cost_profit">重点项目成本与毛利</button>
            </div>
          </div>
          <span class="muted" style="font-size:12px;">范围：${scoped.length} 个项目 · 点击气泡或柱条进入风险诊断</span>
        </div>
        <div class="detail-panel-body">
          ${chartTab === "risk_receivable" ? `
            <div class="grid-2">
              <div>
                <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:6px;">
                  <strong style="font-size:13px;">项目风险矩阵（进度滞后 × EAC 超支）</strong>
                  <span class="muted" style="font-size:11.5px;">气泡大小 = 合同额</span>
                </div>
                ${scopedMatrix.length
                  ? `<div id="wb-chart-risk-matrix" class="chart-box-sm" style="height:265px;"></div>`
                  : `<div class="empty-state">当前筛选范围内暂无可绘制的风险矩阵项目</div>`}
              </div>
              <div>
                <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:6px;">
                  <strong style="font-size:13px;">回款逾期账龄分布（自然月 4 档）</strong>
                  <span class="muted" style="font-size:11.5px;">点击柱条定位首要逾期项目</span>
                </div>
                ${scopedAging.some((b) => b.amount > 0)
                  ? `<div id="wb-chart-aging" class="chart-box-sm" style="height:265px;"></div>`
                  : `<div class="empty-state">当前筛选范围内暂无满月逾期应收</div>`}
              </div>
            </div>
          ` : chartTab === "funnel" ? `
            <div>
              <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:6px;">
                <strong style="font-size:13px;">全盘商业转化漏斗（合同 → 结算 → 开票 → 回款）</strong>
                <span class="muted" style="font-size:11.5px;">随顶部筛选联动聚合</span>
              </div>
              ${scoped.length
                ? `<div id="wb-chart-commercial-funnel" class="chart-box-sm" style="height:265px;"></div>`
                : `<div class="empty-state">当前筛选范围内暂无项目</div>`}
            </div>
          ` : chartTab === "trend" ? `
            <div class="grid-2">
              <div>
                <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:6px;">
                  <strong style="font-size:13px;">月度权责收入成本与现金流趋势</strong>
                  <span class="muted" style="font-size:11.5px;">公司全口径近 8 个月</span>
                </div>
                ${monthlyTrend.length
                  ? `<div id="wb-chart-monthly-trend" class="chart-box-sm" style="height:265px;"></div>`
                  : `<div class="empty-state">暂无月度经营趋势数据</div>`}
                ${charts.monthly_trend_note ? `<div class="muted" style="font-size:11.5px;margin-top:4px;">${esc(charts.monthly_trend_note)}</div>` : ""}
              </div>
              <div>
                <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:6px;">
                  <strong style="font-size:13px;">${branches.length > 1 && !state.dashboardFocusBranch ? "各分支机构预警分布" : "当前范围预警灯号结构"}</strong>
                  <span class="muted" style="font-size:11.5px;">${branches.length > 1 && !state.dashboardFocusBranch ? "点击分支柱条可联动筛选" : `${scoped.length} 个项目`}</span>
                </div>
                ${scoped.length
                  ? `<div id="wb-chart-branch-alert" class="chart-box-sm" style="height:265px;"></div>`
                  : `<div class="empty-state">当前筛选范围内暂无项目</div>`}
              </div>
            </div>
          ` : `
            <div class="grid-2">
              <div>
                <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:6px;">
                  <strong style="font-size:13px;">重点项目成本预测对比（目标 vs 实际 vs EAC）</strong>
                  <span class="muted" style="font-size:11.5px;">万元</span>
                </div>
                ${scopedForecast.length
                  ? `<div id="wb-chart-cost-forecast" class="chart-box-sm" style="height:265px;"></div>`
                  : `<div class="empty-state">当前筛选范围内暂无成本预测对比项目</div>`}
              </div>
              <div>
                <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:6px;">
                  <strong style="font-size:13px;">重点项目毛利预测对比（合同 / 确收 / 预计毛利）</strong>
                  <span class="muted" style="font-size:11.5px;">虚线 = 控制线毛利</span>
                </div>
                ${scopedForecast.length
                  ? `<div id="wb-chart-profit-forecast" class="chart-box-sm" style="height:265px;"></div>`
                  : `<div class="empty-state">当前筛选范围内暂无毛利预测对比项目</div>`}
              </div>
            </div>
          `}
        </div>
      </section>

      <!-- AI 主动发现摘要条（高密度列表，点击直达风险诊断→AI待核验线索） -->
      <section class="data-panel" aria-label="AI 主动发现摘要">
        <div class="data-panel-header"${proactiveFindings.length ? "" : ' style="border-bottom:none;"'}>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <h2 class="data-panel-title">AI 主动发现摘要</h2>
            ${proactiveFindings.length ? `<span class="badge badge-橙">${proactiveFindings.length} 项待核验（AI 假设）</span>` : `<span class="muted" style="font-size:12px;">当前暂无待核验线索</span>`}
          </div>
          <div class="panel-actions">
            <button type="button" class="btn btn-secondary btn-sm" id="btn-wb-open-ai">AI 经营分析 →</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-wb-all-proactive">进入风险诊断核验 →</button>
          </div>
        </div>
        ${proactiveFindings.length ? `
          <div class="table-wrap">
            <table class="erp-warn-table">
              <tbody>
                ${proactiveFindings.slice(0, 4).map((pf) => `
                  <tr class="erp-warn-row" data-wb-proactive-id="${pf.id}">
                    <td style="width:72px;"><span class="badge ${pf.severity === "高" || pf.severity === "high" || pf.severity === "critical" || pf.severity === "红" ? "badge-红" : "badge-橙"}">${esc(pf.severity || "关注")}</span></td>
                    <td>
                      <strong>${esc(pf.title || pf.finding_type || "经营异常线索")}</strong>
                      <span class="muted" style="font-size:12px;margin-left:8px;">${esc((pf.summary || "").slice(0, 88))}${(pf.summary || "").length > 88 ? "…" : ""}</span>
                    </td>
                    <td style="width:130px;text-align:right;white-space:nowrap;">
                      <button type="button" class="btn btn-secondary btn-xs" data-wb-proactive-id="${pf.id}">核验诊断 →</button>
                    </td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        ` : ""}
      </section>

      <!-- 第二屏：重点风险项目排行 / 关注清单 -->
      ${activeTab === "focus" ? `
        <section class="data-panel" aria-label="重点风险项目排行">
          <div class="data-panel-header">
            <h2 class="data-panel-title">重点风险项目排行（${focusRows.length} 个项目）</h2>
            <div class="panel-actions">
              <button type="button" class="btn btn-secondary btn-sm" id="btn-wb-kpi-basis">指标口径与组成</button>
              ${flt !== "all" ? `<button type="button" class="btn btn-secondary btn-sm" id="btn-wb-clear-flt">清除筛选</button>` : ""}
              <button type="button" class="btn btn-secondary btn-sm" id="btn-wb-goto-cases">进入风险诊断 →</button>
            </div>
          </div>
          ${focusRows.length ? `
            <div class="table-wrap">
              <table class="erp-ledger-table">
                <thead>
                  <tr>
                    <th scope="col" style="width:58px;">等级</th>
                    <th scope="col" style="width:210px;">项目名称</th>
                    <th scope="col">首要风险事项</th>
                    <th scope="col" class="num" style="width:130px;">经营影响</th>
                    <th scope="col" style="width:110px;">风险状态</th>
                    <th scope="col" style="width:116px;text-align:right;">操作</th>
                  </tr>
                </thead>
                <tbody>
                  ${focusRows.slice(0, 15).map((r) => {
                    const pc = r.primaryCase;
                    const projTip = [r.code, r.manager, r.branch, r.scaleLevel].filter(Boolean).join(" · ");
                    const objStatus = pc ? (pc.objective_risk_status || pc.semantics?.risk_status || "风险持续") : "";
                    return `
                      <tr class="erp-warn-row" data-wb-proj="${r.id}">
                        <td>${alertBadge(r.alertLevel)}</td>
                        <td title="${esc(projTip)}">
                          <button type="button" class="erp-drill-btn" style="text-align:left;" data-wb-open-proj="${r.id}">${esc(r.name)}</button>
                        </td>
                        <td title="${esc(pc?.confirmed_fact || "")}">
                          ${pc ? `
                            <span class="erp-cell-title">
                              <span>${esc(pc.title)}</span>
                              ${r.secondaryCases.length ? `<span class="badge badge-status">+${r.secondaryCases.length}项</span>` : ""}
                            </span>
                          ` : `<span class="muted">${esc(r.stageText)}</span>`}
                        </td>
                        <td class="num" style="white-space:nowrap;">
                          ${r.isLoss ? `<span class="text-red">预亏 ${fmtMoney(r.projectedLossAmt)}</span>` : r.dueUnpaidAmt > 0 ? `<span class="text-red">未收 ${fmtMoney(r.dueUnpaidAmt)}</span>` : r.costOverrun > 0 ? `<span class="text-orange">超支 ${fmtMoney(r.costOverrun)}</span>` : `<span class="muted">${pc ? esc(pc.impact_label) : "—"}</span>`}
                        </td>
                        <td style="white-space:nowrap;">
                          ${pc ? `<span class="badge ${objStatus === "风险恶化" ? "badge-红" : "badge-橙"}">${esc(objStatus)}</span>` : `<span class="muted">—</span>`}
                        </td>
                        <td style="text-align:right;white-space:nowrap;">
                          ${pc ? `<button type="button" class="link-action" data-wb-diag-proj="${r.id}" data-wb-diag-risk="${pc.id}">风险诊断</button>` : ""}
                          <button type="button" class="link-action" style="margin-left:8px;" data-wb-open-proj="${r.id}">工作区</button>
                        </td>
                      </tr>
                    `;
                  }).join("")}
                </tbody>
              </table>
            </div>
          ` : `<div class="detail-panel-body"><div class="empty-state">${allProjects.length === 0 ? "当前暂无项目数据，请先前往「数据中心」导入经营台账或新建项目。" : "当前筛选条件下无待干预项目。"}</div></div>`}
        </section>
      ` : `
        <section class="data-panel" aria-label="我的待办清单">
          <div class="data-panel-header">
            <h2 class="data-panel-title">我的待办任务（${todoCases.length} 项）</h2>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-wb-goto-cases">查看全部经营问题 →</button>
          </div>
          ${todoCases.length ? `
            <div class="table-wrap">
              <table class="erp-ledger-table">
                <thead>
                  <tr>
                    <th scope="col" style="width:104px;">编号</th>
                    <th scope="col" style="width:190px;">所属项目</th>
                    <th scope="col" style="width:58px;">等级</th>
                    <th scope="col">待办风险事项</th>
                    <th scope="col" class="num" style="width:100px;">经营影响</th>
                    <th scope="col" style="width:120px;">状态 / 期限</th>
                    <th scope="col" style="width:72px;text-align:right;">操作</th>
                  </tr>
                </thead>
                <tbody>
                  ${todoCases.map((c) => `
                    <tr class="erp-warn-row" data-wb-open-case="${c.id}">
                      <td class="num muted" style="text-align:left;">${esc(c.case_no)}</td>
                      <td title="${esc(c.project_code || "")}">${esc(c.project_name)}</td>
                      <td>${alertBadge(c.alert_level)}</td>
                      <td title="${esc(c.missing_evidence || c.confirmed_fact || "")}"><span class="erp-cell-title">${esc(c.title)}</span></td>
                      <td class="num" style="font-weight:600;color:${c.impact_amount > 0 ? "var(--red-fg)" : "var(--muted)"};">${esc(c.impact_label || "—")}</td>
                      <td style="white-space:nowrap;">
                        <span class="badge ${c.case_status === "待复核" || c.case_status === "风险仍存在" ? "badge-橙" : c.case_status === "待核实" ? "badge-黄" : "badge-蓝"}">${esc(c.case_status === "待核实" ? "待认领" : c.case_status === "处理中" ? "跟进中" : c.case_status === "风险仍存在" ? "持续关注" : c.case_status === "待复核" ? "待核销" : c.case_status)}</span>
                        ${c.due_date ? `<div class="${c.is_overdue ? "text-red" : "muted"}" style="font-size:11.5px;margin-top:2px;">${esc(c.due_date)}</div>` : ""}
                      </td>
                      <td style="text-align:right;white-space:nowrap;">
                        <button type="button" class="link-action" data-wb-open-case="${c.id}">诊断</button>
                      </td>
                    </tr>
                  `).join("")}
                </tbody>
              </table>
            </div>
          ` : `<div class="detail-panel-body"><div class="empty-state">当前角色视角下暂无待办经营问题。</div></div>`}
        </section>
      `}

      <!-- 第三屏：近期变化（新增风险 / 持续恶化 / 整改改善 / 长期未解决） -->
      <section class="data-panel" aria-label="近期经营变化">
        <div class="data-panel-header">
          <h2 class="data-panel-title">近期经营变化与数据状态</h2>
          <span class="data-panel-caption">数据不足/缺数项目：<strong>${insufficientProjects.length} 个</strong> · <button type="button" class="link-action" id="btn-wb-goto-imports">去数据中心补录</button></span>
        </div>
        <div class="detail-panel-body">
          <div class="erp-change-strip">
            <button type="button" class="erp-change-tile ${flt === "new" ? "is-active" : ""}" data-wb-change="new">
              <div class="erp-change-tile-head"><span>本期新增风险</span><span class="erp-change-tile-num text-red">${changeCounts.new}</span></div>
            </button>
            <button type="button" class="erp-change-tile ${flt === "worsened" ? "is-active" : ""}" data-wb-change="worsened">
              <div class="erp-change-tile-head"><span>持续恶化项目</span><span class="erp-change-tile-num text-orange">${changeCounts.worsened}</span></div>
            </button>
            <button type="button" class="erp-change-tile ${flt === "improved" ? "is-active" : ""}" data-wb-change="improved">
              <div class="erp-change-tile-head"><span>整改改善中</span><span class="erp-change-tile-num" style="color:var(--green-fg);">${changeCounts.improved}</span></div>
            </button>
            <button type="button" class="erp-change-tile ${flt === "stagnant" ? "is-active" : ""}" data-wb-change="stagnant">
              <div class="erp-change-tile-head"><span>长期未解决</span><span class="erp-change-tile-num text-red">${changeCounts.stagnant}</span></div>
            </button>
          </div>
        </div>
      </section>
    </div>
  `;

  // 渲染经营总览 ECharts 图表，点击钻取到风险诊断上下文
  const drillToRisk = (projectId) => {
    if (!projectId) return;
    switchView("cases", null, { routeContext: { project_id: Number(projectId) }, fromView: "dashboard", fromLabel: "经营驾驶舱" });
  };
  if (chartTab === "risk_receivable") {
    if (scopedMatrix.length) renderRiskMatrixChart("wb-chart-risk-matrix", scopedMatrix, drillToRisk);
    if (scopedAging.some((b) => b.amount > 0)) renderOverdueAgingChart("wb-chart-aging", scopedAging, drillToRisk);
  } else if (chartTab === "funnel") {
    if (scoped.length) renderCommercialFunnelChart("wb-chart-commercial-funnel", funnelData);
  } else if (chartTab === "trend") {
    if (monthlyTrend.length) renderMonthlyTrendChart("wb-chart-monthly-trend", monthlyTrend);
    if (scoped.length) {
      renderBranchAlertChart("wb-chart-branch-alert", scoped, (branchName) => {
        state.dashboardFocusBranch = state.dashboardFocusBranch === branchName ? "" : branchName;
        renderDashboard(switchView);
      });
    }
  } else if (chartTab === "cost_profit") {
    if (scopedForecast.length) {
      renderDashboardForecastCharts("wb-chart-cost-forecast", "wb-chart-profit-forecast", scopedForecast, drillToRisk);
    }
  }

  el.querySelectorAll("[data-wb-chart-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.dashboardChartTab = btn.dataset.wbChartTab;
      renderDashboard(switchView);
    });
  });

  el.querySelectorAll("[data-wb-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.workbenchTab = btn.dataset.wbTab;
      renderDashboard(switchView);
    });
  });

  const bindFilter = (id, key) => {
    el.querySelector(id)?.addEventListener("change", (e) => {
      state[key] = e.target.value;
      renderDashboard(switchView);
    });
  };
  bindFilter("#wb-branch-select", "dashboardFocusBranch");
  bindFilter("#wb-manager-select", "dashboardFocusManager");
  bindFilter("#wb-btype-select", "dashboardFocusBusinessType");
  bindFilter("#wb-scale-select", "dashboardFocusScale");
  bindFilter("#wb-decision-select", "dashboardFocusDecision");
  el.querySelector("#wb-asof-select")?.addEventListener("change", async (e) => {
    state.asOfDate = e.target.value;
    await refreshProjectsCache().catch(() => {});
    renderDashboard(switchView);
  });

  el.querySelectorAll("[data-wb-kpi]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.wbKpi;
      state.workbenchTab = "focus";
      state.dashboardFocusFilter = state.dashboardFocusFilter === key ? "all" : key;
      renderDashboard(switchView);
    });
  });

  el.querySelectorAll("[data-wb-change]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.wbChange;
      state.workbenchTab = "focus";
      state.dashboardFocusFilter = state.dashboardFocusFilter === key ? "all" : key;
      renderDashboard(switchView);
    });
  });

  el.querySelector("#btn-wb-kpi-basis")?.addEventListener("click", () => {
    openVizDrawer({
      title: "驾驶舱经营指标口径与组成项目",
      subtitle: `统计截止日：${k.as_of_date || "最新"} · 规则版本 v${k.rule_version || "3.0.0"}`,
      badgeHtml: `<span class="badge badge-status">确定性汇总</span>`,
      bodyHtml: `
        <div class="sub-panel detail-flush">
          <h4>核心口径说明</h4>
          <ul class="detail-list">
            <li><strong>预计亏损项目 (${lossProjects.length}项 · ${fmtMoney(totalProjectedLoss)})：</strong>仅统计具备可靠 EAC（或实际成本已超合同额）且预计毛利 &lt; 0 的项目，缺 ETC 不强行算亏损。</li>
            <li><strong>到期未收 (${fmtMoney(totalDueUnpaid)})：</strong>含满 1 个自然月督办逾期 ${fmtMoney(totalOverdueGe1m)} + 未满 1 个月到期未收 ${fmtMoney(totalOverdueUnder1m)}；其中重点催收(≥3个月) ${fmtMoney(totalPriorityCollection)}。</li>
            <li><strong>需领导协调决策 (${execDecisionProjects.length}项)：</strong>含红灯项目、逾期≥9个月、存在流程倒挂或预计亏损的项目。</li>
            <li><strong>数据待补 / 缺口项目 (${insufficientProjects.length}项)：</strong>存在数据缺口提示、缺少预算基线/ETC 或关键资料可信度为“低可信”的项目（其中不可算核心指标 ${unassessedProjects.length} 项）。</li>
          </ul>
        </div>
        <div class="sub-panel detail-flush">
          <h4>当前筛选范围内项目（${focusRows.length}项）</h4>
          <ul class="detail-list">
            ${focusRows.slice(0, 12).map((r) => `<li><strong>${esc(r.name)}</strong>（${esc(r.alertLevel)}灯 · 未收 ${fmtMoney(r.dueUnpaidAmt)} · 可信度 ${r.credibilityScore}分）</li>`).join("") || "<li>无</li>"}
          </ul>
        </div>
      `,
    });
  });

  el.querySelector("#btn-wb-reset-more")?.addEventListener("click", () => {
    state.dashboardFocusManager = "";
    state.dashboardFocusBusinessType = "";
    state.dashboardFocusScale = "";
    state.dashboardFocusDecision = "";
    renderDashboard(switchView);
  });

  el.querySelector("#btn-wb-clear-flt")?.addEventListener("click", () => {
    state.dashboardFocusFilter = "all";
    state.dashboardFocusBranch = "";
    state.dashboardFocusManager = "";
    state.dashboardFocusBusinessType = "";
    state.dashboardFocusScale = "";
    state.dashboardFocusDecision = "";
    renderDashboard(switchView);
  });

  el.querySelector("#btn-wb-goto-cases")?.addEventListener("click", () => switchView("cases", null, { fromView: "dashboard", fromLabel: "经营驾驶舱" }));
  el.querySelector("#btn-wb-goto-imports")?.addEventListener("click", () => switchView("imports", null, { fromView: "dashboard", fromLabel: "经营驾驶舱" }));
  el.querySelector("#btn-wb-open-ai")?.addEventListener("click", () => switchView("ai_workbench", null, { aiWorkbenchTab: "investigate", fromView: "dashboard", fromLabel: "经营驾驶舱" }));
  el.querySelector("#btn-wb-all-proactive")?.addEventListener("click", () => switchView("cases", null, { routeContext: { tab: "proactive" }, fromView: "dashboard", fromLabel: "经营驾驶舱" }));
  el.querySelectorAll("[data-wb-proactive-id]").forEach((node) => {
    node.addEventListener("click", (e) => {
      e.stopPropagation();
      const fid = Number(node.dataset.wbProactiveId);
      switchView("cases", null, { routeContext: { finding_id: fid }, fromView: "dashboard", fromLabel: "经营驾驶舱" });
    });
  });
  el.querySelectorAll("[data-wb-diag-proj]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const pid = Number(btn.dataset.wbDiagProj);
      const rid = Number(btn.dataset.wbDiagRisk);
      switchView("cases", null, { routeContext: { project_id: pid, risk_id: rid }, fromView: "dashboard", fromLabel: "经营驾驶舱" });
    });
  });

  el.querySelectorAll("[data-wb-open-proj]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const pid = Number(btn.dataset.wbOpenProj);
      switchView("detail", pid, { detailTab: "overview", fromView: "dashboard", fromLabel: "经营驾驶舱" });
    });
  });

  el.querySelectorAll("[data-wb-toggle-detail]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const pid = btn.dataset.wbToggleDetail;
      const box = el.querySelector(`[data-wb-detail-box="${pid}"]`);
      if (!box) return;
      const collapsed = box.classList.toggle("hidden");
      btn.textContent = collapsed ? "详情" : "收起";
    });
  });

  el.querySelectorAll("[data-wb-toggle-todo-detail]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const cid = btn.dataset.wbToggleTodoDetail;
      const box = el.querySelector(`[data-wb-todo-detail-box="${cid}"]`);
      if (!box) return;
      const collapsed = box.classList.toggle("hidden");
      btn.textContent = collapsed ? "详情" : "收起";
    });
  });

  el.querySelectorAll("[data-wb-open-case]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      if (btn.tagName === "TR" && e.target.closest("button")) return;
      e.stopPropagation();
      openCaseDrawer(Number(btn.dataset.wbOpenCase), { onUpdated: () => renderDashboard(switchView) });
    });
  });

  el.querySelectorAll("[data-wb-proj]").forEach((row) => {
    row.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      switchView("detail", Number(row.dataset.wbProj), { detailTab: "overview", fromView: "dashboard", fromLabel: "经营驾驶舱" });
    });
  });
}
