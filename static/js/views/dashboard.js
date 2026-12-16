/** 工作台：管理者每天打开的第一个页面（统一截止日与多维筛选 → 核心决策指标 → 重点项目/我的待办 → 近期变化与数据状态） */

import { ROLE_PRESETS, state } from "../state.js?v=3.9.0-pmap";
import { alertBadge, api, esc, fmtMoney, getOperator } from "../api.js?v=3.9.0-pmap";
import { openCaseDrawer } from "../case_drawer.js?v=3.9.0-pmap";
import { openVizDrawer } from "../viz_drawer.js?v=3.9.0-pmap";
import {
  renderCommercialFunnelChart,
  renderMonthlyTrendChart,
  renderOverdueAgingChart,
  renderRiskMatrixChart,
} from "../charts.js?v=3.9.0-pmap";
import { syncCasesSidebarBadge } from "./cases.js?v=3.9.0-pmap";

const SEV_WEIGHT = { "红": 3, "橙": 2, "黄": 1, "未评估": 0.5, "蓝": 0 };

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
  const isInsufficientData = dc.credibility_grade === "低可信" || m.overall_alert_level === "未评估" || !m.has_budget || !m.eac_reliable;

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
    gapsCount: (item.data_gaps || []).length,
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
    (f) => f.status !== "dismissed" && f.status !== "retracted"
  );
  const pBadge = document.getElementById("nav-badge-proactive");
  if (pBadge && proactiveResp.total != null) {
    const totalActive = Number(proactiveResp.total || proactiveFindings.length);
    pBadge.textContent = String(totalActive);
    pBadge.style.display = totalActive > 0 ? "inline-block" : "none";
  }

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
  const lossProjects = scoped.filter((r) => r.isLoss);
  const totalProjectedLoss = lossProjects.reduce((acc, r) => acc + r.projectedLossAmt, 0);
  const totalDueUnpaid = scoped.reduce((acc, r) => acc + r.dueUnpaidAmt, 0);
  const totalOverdueGe1m = scoped.reduce((acc, r) => acc + r.overdueAmt, 0);
  const totalOverdueUnder1m = scoped.reduce((acc, r) => acc + r.overdueUnder1m, 0);
  const totalPriorityCollection = scoped.reduce((acc, r) => acc + r.priorityCollectionAmt, 0);
  const deliveryRiskProjects = scoped.filter((r) => r.isMajorDeliveryRisk);
  const execDecisionProjects = scoped.filter((r) => r.needsExecDecision);
  const insufficientProjects = scoped.filter((r) => r.isInsufficientData);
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
  const monthlyTrend = data.charts?.monthly_trend || [];

  const scopedOpenCases = allCases.filter((c) => c.case_status !== "已办结" && scopedIds.has(c.project_id));
  const scopedPendingVerify = scopedOpenCases.filter((c) => c.case_status === "待核实").length;
  const scopedInProgress = scopedOpenCases.filter((c) => c.case_status === "处理中" || c.case_status === "风险仍存在").length;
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

  const el = document.getElementById("view-dashboard");
  const dateOpts = (state.availableAsOfDates || []).slice(0, 18);

  el.innerHTML = `
    <div class="page-stack">
      <!-- 顶部工作台切换栏 + 统一截止日与多维筛选 -->
      <div class="filter-bar filter-bar-spread" style="gap:10px; flex-wrap:wrap;">
        <div style="display:flex; align-items:center; gap:12px; flex-wrap:wrap;">
          <div class="seg-tabs" role="tablist" aria-label="工作台视图">
            <button type="button" class="seg-tab ${activeTab === "focus" ? "active" : ""}" data-wb-tab="focus" aria-pressed="${activeTab === "focus"}">重点项目 (${focusRows.length})</button>
            <button type="button" class="seg-tab ${activeTab === "todo" ? "active" : ""}" data-wb-tab="todo" aria-pressed="${activeTab === "todo"}">我的待办 (${todoCases.length})</button>
          </div>
          <span class="muted" style="font-size:12px;">当前视角：<strong>${esc(role.label)}</strong></span>
        </div>
        <div class="dash-focus-controls" style="flex-wrap:wrap;">
          <select id="wb-branch-select" class="compact-select" aria-label="分支机构">
            <option value="">全部分支（${allProjects.length}）</option>
            ${branches.map((b) => `<option value="${esc(b)}" ${b === state.dashboardFocusBranch ? "selected" : ""}>${esc(b)}</option>`).join("")}
          </select>
          <select id="wb-manager-select" class="compact-select" aria-label="项目经理">
            <option value="">全部经理</option>
            ${managers.map((m) => `<option value="${esc(m)}" ${m === state.dashboardFocusManager ? "selected" : ""}>${esc(m)}</option>`).join("")}
          </select>
          <select id="wb-btype-select" class="compact-select" aria-label="业务类型">
            <option value="">全部业务</option>
            ${businessTypes.map((bt) => `<option value="${esc(bt)}" ${bt === state.dashboardFocusBusinessType ? "selected" : ""}>${esc(bt)}</option>`).join("")}
          </select>
          <select id="wb-scale-select" class="compact-select" aria-label="项目规模">
            <option value="">全部规模</option>
            ${scales.map((sc) => `<option value="${esc(sc)}" ${sc === state.dashboardFocusScale ? "selected" : ""}>${esc(sc)}</option>`).join("")}
          </select>
          <select id="wb-decision-select" class="compact-select" aria-label="战略属性">
            <option value="">全部属性</option>
            ${decisions.map((dc) => `<option value="${esc(dc)}" ${dc === state.dashboardFocusDecision ? "selected" : ""}>${esc(dc)}</option>`).join("")}
          </select>
          <label style="display:inline-flex;align-items:center;gap:4px;font-size:12px;">
            <span class="muted">统计截止日</span>
            <select id="wb-asof-select" class="compact-select" aria-label="统计截止日">
              <option value="" ${!state.asOfDate ? "selected" : ""}>最新 (${esc(k.as_of_date || "今日")})</option>
              ${dateOpts.map((d) => `<option value="${esc(d)}" ${d === state.asOfDate ? "selected" : ""}>${esc(d)}</option>`).join("")}
            </select>
          </label>
        </div>
      </div>

      <!-- 第一屏：管理者决策 KPI（可点击筛选或查看计算依据） -->
      <div class="kpi-grid kpi-grid-flush" style="grid-template-columns:repeat(auto-fit, minmax(190px, 1fr));">
        <button type="button" class="kpi-card kpi-interactive ${flt === "loss" ? "is-active" : ""}" data-wb-kpi="loss">
          <span class="kpi-label">预计亏损项目 / 损失额</span>
          <strong class="kpi-value num ${lossProjects.length ? "text-red" : ""}">${lossProjects.length} 项 · ${fmtMoney(totalProjectedLoss)}</strong>
          <span class="kpi-sub">红灯 ${interveneProjects.filter((x) => x.alertLevel === "红").length} · 橙灯 ${interveneProjects.filter((x) => x.alertLevel === "橙").length}（含可靠EAC亏损）</span>
        </button>
        <button type="button" class="kpi-card kpi-interactive ${flt === "overdue" ? "is-active" : ""}" data-wb-kpi="overdue">
          <span class="kpi-label">到期未收 / 重点催收</span>
          <strong class="kpi-value num ${totalDueUnpaid > 0 ? "text-red" : ""}">${fmtMoney(totalDueUnpaid)}</strong>
          <span class="kpi-sub">满月督办 ${fmtMoney(totalOverdueGe1m)} · 未满月 ${fmtMoney(totalOverdueUnder1m)} · 重点(≥3月) ${fmtMoney(totalPriorityCollection)}</span>
        </button>
        <button type="button" class="kpi-card kpi-interactive ${flt === "delivery" ? "is-active" : ""}" data-wb-kpi="delivery">
          <span class="kpi-label">重大交付风险 / 需协调</span>
          <strong class="kpi-value num ${execDecisionProjects.length ? "text-red" : ""}">${deliveryRiskProjects.length} 交付 · ${execDecisionProjects.length} 决策</strong>
          <span class="kpi-sub">含关键里程碑红橙延期及领导协调事项</span>
        </button>
        <button type="button" class="kpi-card kpi-interactive ${flt === "insufficient" ? "is-active" : ""}" data-wb-kpi="insufficient">
          <span class="kpi-label">数据不足 / 未办结问题</span>
          <strong class="kpi-value num ${insufficientProjects.length > 0 ? "text-orange" : ""}">${insufficientProjects.length} 缺数 · ${scopedOpenCases.length} 问题</strong>
          <span class="kpi-sub">待认领 ${scopedPendingVerify} · 跟进中 ${scopedInProgress} · 超期 ${scopedOverdueCases}</span>
        </button>
      </div>

      <!-- 经营态势核心图表（2×2 平铺，覆盖 9 张表核心统计结果） -->
      <div class="grid-2" aria-label="经营态势核心图表">
        <section class="data-panel">
          <div class="data-panel-header">
            <h2 class="data-panel-title">项目风险矩阵（进度滞后 × 成本超支）</h2>
          </div>
          <div class="detail-panel-body">
            <div id="wb-chart-risk-matrix" class="chart-box-sm"></div>
          </div>
        </section>
        <section class="data-panel">
          <div class="data-panel-header">
            <h2 class="data-panel-title">全盘商业转化漏斗（合同 → 结算 → 开票 → 回款）</h2>
          </div>
          <div class="detail-panel-body">
            <div id="wb-chart-commercial-funnel" class="chart-box-sm"></div>
          </div>
        </section>
        <section class="data-panel">
          <div class="data-panel-header">
            <h2 class="data-panel-title">回款逾期账龄分布（自然月 4 档）</h2>
          </div>
          <div class="detail-panel-body">
            <div id="wb-chart-overdue-aging" class="chart-box-sm"></div>
          </div>
        </section>
        <section class="data-panel">
          <div class="data-panel-header">
            <h2 class="data-panel-title">月度权责与现金流趋势</h2>
          </div>
          <div class="detail-panel-body">
            <div id="wb-chart-monthly-trend" class="chart-box-sm"></div>
          </div>
        </section>
      </div>

      <!-- 第二屏：重点经营问题 / 我的待办行动清单 -->
      ${activeTab === "focus" ? `
        <section class="data-panel" aria-label="重点经营问题清单">
          <div class="data-panel-header">
            <h2 class="data-panel-title">重点经营问题清单（${focusRows.length} 个项目）</h2>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <button type="button" class="btn btn-ghost btn-sm" id="btn-wb-kpi-basis">查看指标口径与组成</button>
              ${flt !== "all" ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-wb-clear-flt">清除筛选条件</button>` : ""}
              <button type="button" class="btn btn-secondary btn-sm" id="btn-wb-goto-cases">进入风险与督办 →</button>
            </div>
          </div>
          ${focusRows.length ? `
            <div class="table-wrap">
              <table class="erp-warn-table">
                <thead>
                  <tr>
                    <th scope="col" style="width:220px;">项目</th>
                    <th scope="col">首要经营问题</th>
                    <th scope="col" style="width:140px;text-align:right;">经营影响</th>
                    <th scope="col" style="width:140px;">经办 / 状态</th>
                    <th scope="col" style="width:148px;text-align:right;">下一步</th>
                  </tr>
                </thead>
                <tbody>
                  ${focusRows.slice(0, 15).map((r) => {
                    const pc = r.primaryCase;
                    const metaText = [r.code, r.manager, r.branch, r.scaleLevel].filter(Boolean).join(" · ");
                    const credText = `${r.credibilityGrade}（${r.credibilityScore}分）${r.secondaryCases.length ? ` · 另有 ${r.secondaryCases.length} 项待处理问题` : ""}`;
                    return `
                      <tr class="erp-warn-row" data-wb-proj="${r.id}">
                        <td>
                          <div class="erp-warn-title">
                            ${alertBadge(r.alertLevel)}
                            <button type="button" class="erp-drill-btn" style="margin-left:4px;text-align:left;" data-wb-open-proj="${r.id}">${esc(r.name)}</button>
                          </div>
                        </td>
                        <td>
                          ${pc ? `
                            <div class="erp-warn-title">${esc(pc.title)}</div>
                          ` : `<div class="muted">${esc(r.stageText || "—")}</div>`}
                        </td>
                        <td class="num" style="text-align:right;">
                          ${r.isLoss ? `<div class="text-red" style="font-weight:600;">预亏 ${fmtMoney(r.projectedLossAmt)}</div>` : ""}
                          ${r.dueUnpaidAmt > 0 ? `<div class="text-red" style="font-weight:600;">未收 ${fmtMoney(r.dueUnpaidAmt)}</div>` : ""}
                          ${r.costOverrun > 0 ? `<div class="text-orange" style="font-weight:600;">超支 ${fmtMoney(r.costOverrun)}</div>` : ""}
                          ${!r.isLoss && !r.dueUnpaidAmt && !r.costOverrun ? `<span class="muted">${pc ? esc(pc.impact_label) : "—"}</span>` : ""}
                        </td>
                        <td>
                          ${pc ? `
                            <div><strong>${esc(pc.owner || "待认领")}</strong></div>
                            <div style="margin-top:2px;"><span class="badge ${pc.case_status === "待复核" || pc.case_status === "风险仍存在" ? "badge-橙" : pc.case_status === "待核实" ? "badge-黄" : "badge-蓝"}">${esc(pc.case_status === "待核实" ? "待认领" : pc.case_status === "处理中" ? "跟进中" : pc.case_status === "风险仍存在" ? "持续关注" : pc.case_status === "待复核" ? "待核销" : pc.case_status)}</span></div>
                          ` : `<span class="muted">—</span>`}
                        </td>
                        <td style="text-align:right;white-space:nowrap;">
                          ${pc ? `<button type="button" class="btn btn-primary btn-sm btn-xs" data-wb-open-case="${pc.id}">${pc.case_status === "待核实" ? "去核实" : "查看与跟进"}</button>` : ""}
                          <button type="button" class="btn btn-ghost btn-sm btn-xs" data-wb-toggle-detail="${r.id}">详情</button>
                        </td>
                      </tr>
                      <tr class="erp-warn-detail-row hidden" data-wb-detail-box="${r.id}">
                        <td colspan="5">
                          <dl class="finding-body detail-flush">
                            ${metaText ? `<div><dt>项目信息</dt><dd>${esc(metaText)}</dd></div>` : ""}
                            ${pc?.confirmed_fact ? `<div><dt>事实说明</dt><dd>${esc(pc.confirmed_fact)}</dd></div>` : ""}
                            <div><dt>数据可信度</dt><dd>${esc(credText)}</dd></div>
                            <div><dt>项目页面</dt><dd><button type="button" class="link-action" data-wb-open-proj="${r.id}">进入项目详情 →</button></dd></div>
                          </dl>
                        </td>
                      </tr>
                    `;
                  }).join("")}
                </tbody>
              </table>
            </div>
          ` : `<div class="detail-panel-body"><div class="empty-state">${allProjects.length === 0 ? "当前数据库暂无项目数据，请先前往「数据中心」导入 9 张经营表或新建项目。" : "当前筛选条件下无待干预项目。"}</div></div>`}
        </section>
      ` : `
        <section class="data-panel" aria-label="我的待办清单">
          <div class="data-panel-header">
            <h2 class="data-panel-title">我的待办任务（${todoCases.length} 项）</h2>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-wb-goto-cases">查看全部经营问题 →</button>
          </div>
          ${todoCases.length ? `
            <div class="table-wrap">
              <table class="erp-warn-table">
                <thead>
                  <tr>
                    <th scope="col" style="width:104px;">编号</th>
                    <th scope="col" style="width:190px;">项目</th>
                    <th scope="col">待办事项</th>
                    <th scope="col" style="width:100px;text-align:right;">影响</th>
                    <th scope="col" style="width:130px;">状态 / 期限</th>
                    <th scope="col" style="width:148px;text-align:right;">操作</th>
                  </tr>
                </thead>
                <tbody>
                  ${todoCases.map((c) => `
                    <tr class="erp-warn-row" data-wb-open-case="${c.id}">
                      <td class="num muted">${esc(c.case_no)}</td>
                      <td><strong>${esc(c.project_name)}</strong></td>
                      <td>
                        <div class="erp-warn-title">${alertBadge(c.alert_level)} ${esc(c.title)}</div>
                      </td>
                      <td class="num" style="text-align:right;font-weight:600;color:${c.impact_amount > 0 ? "#cf1322" : "#595959"};">${esc(c.impact_label || "—")}</td>
                      <td>
                        <div><span class="badge ${c.case_status === "待复核" || c.case_status === "风险仍存在" ? "badge-橙" : c.case_status === "待核实" ? "badge-黄" : "badge-蓝"}">${esc(c.case_status === "待核实" ? "待认领" : c.case_status === "处理中" ? "跟进中" : c.case_status === "风险仍存在" ? "持续关注" : c.case_status === "待复核" ? "待核销" : c.case_status)}</span></div>
                        <div class="${c.is_overdue ? "text-red" : "muted"}" style="font-size:11.5px;margin-top:2px;">${esc(c.due_date || "未设目标日")}</div>
                      </td>
                      <td style="text-align:right;white-space:nowrap;">
                        <button type="button" class="btn btn-primary btn-sm btn-xs" data-wb-open-case="${c.id}">${c.case_status === "待核实" ? "去核实" : "查看与跟进"}</button>
                        <button type="button" class="btn btn-ghost btn-sm btn-xs" data-wb-toggle-todo-detail="${c.id}">详情</button>
                      </td>
                    </tr>
                    <tr class="erp-warn-detail-row hidden" data-wb-todo-detail-box="${c.id}">
                      <td colspan="6">
                        <dl class="finding-body detail-flush">
                          ${c.project_code ? `<div><dt>项目编号</dt><dd>${esc(c.project_code)}</dd></div>` : ""}
                          ${c.stage_name ? `<div><dt>关联环节</dt><dd>${esc(c.stage_key || "")} ${esc(c.stage_name)}</dd></div>` : ""}
                          ${c.confirmed_fact ? `<div><dt>事实说明</dt><dd>${esc(c.confirmed_fact)}</dd></div>` : ""}
                          ${c.missing_evidence ? `<div><dt>缺失凭据</dt><dd>${esc(c.missing_evidence)}</dd></div>` : ""}
                        </dl>
                      </td>
                    </tr>
                  `).join("")}
                </tbody>
              </table>
            </div>
          ` : `<div class="detail-panel-body"><div class="empty-state">当前角色视角下暂无待办经营问题。</div></div>`}
        </section>
      `}

      <!-- AI 主动经营发现卡片（一键跳转 AI 经营分析深度调查） -->
      <section class="data-panel" aria-label="AI 主动经营发现">
        <div class="data-panel-header">
          <h2 class="data-panel-title">AI 主动经营发现（${proactiveFindings.length} 项）</h2>
          <div style="display:flex;gap:8px;align-items:center;">
            <button type="button" class="btn btn-primary btn-sm" id="btn-wb-open-ai">进入 AI 经营分析 →</button>
            <button type="button" class="btn btn-ghost btn-sm" id="btn-wb-all-proactive">查看全部主动发现</button>
          </div>
        </div>
        <div class="detail-panel-body">
          ${proactiveFindings.length ? `
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:10px;">
              ${proactiveFindings.slice(0, 6).map((pf) => `
                <div style="border:1px solid #e5e7eb;border-radius:6px;padding:10px 12px;background:#fff;display:flex;flex-direction:column;justify-content:space-between;gap:8px;">
                  <div>
                    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                      <span class="badge ${pf.severity === "high" || pf.severity === "critical" || pf.severity === "红" ? "badge-红" : "badge-橙"}">${esc(pf.severity || "关注")}</span>
                      <strong>${esc(pf.title || pf.finding_type || "经营异常")}</strong>
                    </div>
                    <div class="muted" style="font-size:12px;margin-top:4px;">${esc(pf.summary || "")}</div>
                  </div>
                  <div style="display:flex;justify-content:flex-end;">
                    <button type="button" class="btn btn-secondary btn-xs" data-wb-proactive-ask="${esc(pf.title || pf.summary || "")}">一键进入 AI 调查</button>
                  </div>
                </div>
              `).join("")}
            </div>
          ` : `<div class="muted" style="font-size:12.5px;">当前暂无未处理的主动发现，可进入「AI 经营分析」自由提问或手动触发全库巡检。</div>`}
        </div>
      </section>

      <!-- 第三屏：近期变化（新增风险 / 持续恶化 / 整改改善 / 长期未解决） -->
      <section class="data-panel" aria-label="近期经营变化">
        <div class="data-panel-header">
          <h2 class="data-panel-title">近期经营变化与数据状态</h2>
          <span class="data-panel-caption">数据不足/缺数项目：<strong>${insufficientProjects.length} 个</strong> · <button type="button" class="link-action" id="btn-wb-goto-imports">去数据中心补录</button></span>
        </div>
        <div class="detail-panel-body">
          <div class="erp-change-strip">
            <button type="button" class="erp-change-tile ${flt === "new" ? "is-active" : ""}" data-wb-change="new">
              <div class="erp-change-tile-head"><span class="muted">本期新增风险</span><span class="erp-change-tile-num text-red">${changeCounts.new}</span></div>
              <div class="muted" style="font-size:11.5px;margin-top:4px;">相比上期新触发的红橙预警</div>
            </button>
            <button type="button" class="erp-change-tile ${flt === "worsened" ? "is-active" : ""}" data-wb-change="worsened">
              <div class="erp-change-tile-head"><span class="muted">持续恶化项目</span><span class="erp-change-tile-num text-orange">${changeCounts.worsened}</span></div>
              <div class="muted" style="font-size:11.5px;margin-top:4px;">成本偏差或逾期金额较上期扩大</div>
            </button>
            <button type="button" class="erp-change-tile ${flt === "improved" ? "is-active" : ""}" data-wb-change="improved">
              <div class="erp-change-tile-head"><span class="muted">整改改善中</span><span class="erp-change-tile-num" style="color:#389e0d;">${changeCounts.improved}</span></div>
              <div class="muted" style="font-size:11.5px;margin-top:4px;">已见改善但仍需复核确认</div>
            </button>
            <button type="button" class="erp-change-tile ${flt === "stagnant" ? "is-active" : ""}" data-wb-change="stagnant">
              <div class="erp-change-tile-head"><span class="muted">长期未解决</span><span class="erp-change-tile-num text-red">${changeCounts.stagnant}</span></div>
              <div class="muted" style="font-size:11.5px;margin-top:4px;">连续多期停滞或整改已超期</div>
            </button>
          </div>
        </div>
      </section>
    </div>
  `;

  const openProjectFromChart = (pid) =>
    switchView("detail", pid, { detailTab: "overview", fromView: "dashboard", fromLabel: "经营驾驶舱" });
  renderRiskMatrixChart("wb-chart-risk-matrix", scopedRiskMatrix, openProjectFromChart);
  renderCommercialFunnelChart("wb-chart-commercial-funnel", funnelData);
  renderOverdueAgingChart("wb-chart-overdue-aging", agingBuckets, openProjectFromChart);
  renderMonthlyTrendChart("wb-chart-monthly-trend", monthlyTrend);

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
  bindFilter("#wb-asof-select", "asOfDate");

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
            <li><strong>数据不足无法判断 (${insufficientProjects.length}项)：</strong>缺少预算基线、ETC 或关键资料可信度为“低可信”的项目。</li>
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

  el.querySelector("#btn-wb-clear-flt")?.addEventListener("click", () => {
    state.dashboardFocusFilter = "all";
    state.dashboardFocusBranch = "";
    state.dashboardFocusManager = "";
    state.dashboardFocusBusinessType = "";
    state.dashboardFocusScale = "";
    state.dashboardFocusDecision = "";
    renderDashboard(switchView);
  });

  el.querySelector("#btn-wb-goto-cases")?.addEventListener("click", () => switchView("cases"));
  el.querySelector("#btn-wb-goto-imports")?.addEventListener("click", () => switchView("imports"));
  el.querySelector("#btn-wb-open-ai")?.addEventListener("click", () => switchView("ai_workbench", null, { aiWorkbenchTab: "investigate" }));
  el.querySelector("#btn-wb-all-proactive")?.addEventListener("click", () => switchView("ai_workbench", null, { aiWorkbenchTab: "proactive" }));
  el.querySelectorAll("[data-wb-proactive-ask]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.pendingWorkbenchQuestion = `请深入调查主动发现的经营异常：${btn.dataset.wbProactiveAsk}`;
      switchView("ai_workbench", null, { aiWorkbenchTab: "investigate" });
    });
  });

  el.querySelectorAll("[data-wb-open-proj]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const pid = Number(btn.dataset.wbOpenProj);
      switchView("detail", pid, { detailTab: "overview", fromView: "dashboard", fromLabel: "工作台" });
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
      switchView("detail", Number(row.dataset.wbProj), { detailTab: "overview", fromView: "dashboard", fromLabel: "工作台" });
    });
  });
}
