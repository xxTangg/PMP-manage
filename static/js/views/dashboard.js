/** 工作台：管理者每天打开的第一个页面（第一屏核心指标 → 第二屏重点问题/我的待办清单 → 第三屏近期变化） */

import { ROLE_PRESETS, state } from "../state.js?v=3.9.0-pmap";
import { alertBadge, api, esc, fmtMoney, getOperator } from "../api.js?v=3.9.0-pmap";
import { openCaseDrawer } from "../case_drawer.js?v=3.9.0-pmap";
import { syncCasesSidebarBadge } from "./cases.js?v=3.9.0-pmap";

const SEV_WEIGHT = { "红": 3, "橙": 2, "黄": 1, "未评估": 0.5, "蓝": 0 };

function buildProjectSummaryRow(item, projectCases) {
  const p = item.project;
  const m = item.metrics || {};
  const lc = item.process_lifecycle || {};
  const latestChange = item.latest_change || null;
  const changeStatuses = (latestChange?.risk_changes || []).map((c) => c.status);
  const stagnantCount = ((item.attribution && item.attribution.stagnant_items) || []).length;

  const overdueAmt = Number((m.receivable && m.receivable.total_overdue_amount) || 0);
  const costOverrun = Math.max(0, Number(m.eac_reliable ? m.eac_variance : m.cost_variance) || 0);
  const openCases = projectCases.filter((c) => c.case_status !== "已办结");
  const primaryCase = openCases[0] || null;
  const secondaryCases = openCases.slice(1);

  const isNew = changeStatuses.includes("新增");
  const isWorsened = changeStatuses.includes("恶化");
  const isImproved = Boolean(latestChange && String(latestChange.overall_trend || "").includes("改善"));
  const isLongStagnant = stagnantCount > 0 || openCases.some((c) => c.is_overdue);

  return {
    id: p.id,
    name: p.name,
    code: p.project_code || "待编号",
    customer: p.customer_name || "—",
    manager: p.project_manager || "—",
    branch: p.branch || "—",
    alertLevel: m.overall_alert_level || "未评估",
    stageText: lc.current_stage ? `${lc.current_stage.key} ${lc.current_stage.name}` : p.status,
    overdueAmt,
    costOverrun,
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
      (isWorsened || isNew ? 300 : 0) +
      Math.min(500, (overdueAmt + costOverrun) / 10000),
  };
}

export async function renderDashboard(switchView) {
  const [data, casesResp] = await Promise.all([
    api("/api/dashboard"),
    api("/api/cases"),
  ]);
  state.casesCache = casesResp;
  syncCasesSidebarBadge(casesResp.counts);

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
  const branchScoped = state.dashboardFocusBranch
    ? allProjects.filter((r) => r.branch === state.dashboardFocusBranch)
    : allProjects;

  // 第一屏 4 项核心经营指标（不混加口径）
  const interveneProjects = branchScoped.filter((r) => r.alertLevel === "红" || r.alertLevel === "橙");
  const totalExpectedOverrun = branchScoped.reduce((acc, r) => acc + r.costOverrun, 0);
  const totalOverdue = branchScoped.reduce((acc, r) => acc + r.overdueAmt, 0);
  const activeTaskCount = counts.active || 0;
  const overdueOrUnassigned = (counts.overdue || 0) + (counts.unassigned || 0);

  // 第三屏：近期变化四类统计
  const changeCounts = {
    new: branchScoped.filter((r) => r.isNew).length,
    worsened: branchScoped.filter((r) => r.isWorsened).length,
    improved: branchScoped.filter((r) => r.isImproved).length,
    stagnant: branchScoped.filter((r) => r.isLongStagnant).length,
  };

  // 第二屏过滤逻辑（重点项目）
  const flt = state.dashboardFocusFilter || "all";
  let focusRows = branchScoped.filter((r) => {
    if (flt === "intervene") return r.alertLevel === "红" || r.alertLevel === "橙";
    if (flt === "overrun") return r.costOverrun > 0;
    if (flt === "overdue") return r.overdueAmt > 0;
    if (flt === "new") return r.isNew;
    if (flt === "worsened") return r.isWorsened;
    if (flt === "improved") return r.isImproved;
    if (flt === "stagnant") return r.isLongStagnant;
    return r.alertLevel !== "蓝" || r.openCases.length > 0;
  });
  focusRows.sort((a, b) => {
    if (flt === "overdue") return b.overdueAmt - a.overdueAmt;
    if (flt === "overrun") return b.costOverrun - a.costOverrun;
    return b.sortWeight - a.sortWeight;
  });

  // 我的待办列表（根据当前角色聚焦）
  const opName = (getOperator().split("/")[0] || "").trim();
  const todoCases = allCases
    .filter((c) => c.case_status !== "已办结")
    .filter((c) => {
      if (state.dashboardFocusBranch && c.branch !== state.dashboardFocusBranch) return false;
      if (state.userRole === "finance") return /回款|成本|财务|发票|毛利/.test(c.category + c.title);
      if (state.userRole === "pmo") return !c.owner || c.is_overdue || c.case_status === "待复核" || c.category === "流程倒挂";
      if (state.userRole === "pm" && opName) return String(c.owner || "").includes(opName) || String(c.project_manager || "").includes(opName);
      return true;
    })
    .slice(0, 20);

  const missingDataProjects = branchScoped.filter((r) => r.gapsCount > 0).length;
  const el = document.getElementById("view-dashboard");

  el.innerHTML = `
    <div class="page-stack">
      <!-- 顶部工作台切换栏 -->
      <div class="filter-bar filter-bar-spread">
        <div style="display:flex; align-items:center; gap:12px; flex-wrap:wrap;">
          <div class="seg-tabs" role="tablist" aria-label="工作台视图">
            <button type="button" class="seg-tab ${activeTab === "focus" ? "active" : ""}" data-wb-tab="focus" aria-pressed="${activeTab === "focus"}">重点项目 (${focusRows.length})</button>
            <button type="button" class="seg-tab ${activeTab === "todo" ? "active" : ""}" data-wb-tab="todo" aria-pressed="${activeTab === "todo"}">我的待办 (${todoCases.length})</button>
          </div>
          <span class="muted" style="font-size:12px;">当前视角：<strong>${esc(role.label)}</strong>（${esc(role.focusHint)}）</span>
        </div>
        <div class="dash-focus-controls">
          <select id="wb-branch-select" class="compact-select" aria-label="组织范围">
            <option value="">全公司（${k.total_projects || 0} 项）</option>
            ${branches.map((b) => `<option value="${esc(b)}" ${b === state.dashboardFocusBranch ? "selected" : ""}>${esc(b)}</option>`).join("")}
          </select>
          <span class="muted" style="font-size:12px;">截至 <time>${esc(k.as_of_date || "最新")}</time></span>
        </div>
      </div>

      <!-- 第一屏：4 项核心经营指标（点击直接过滤下方清单） -->
      <div class="kpi-grid kpi-grid-flush">
        <button type="button" class="kpi-card kpi-interactive ${flt === "intervene" ? "is-active" : ""}" data-wb-kpi="intervene">
          <span class="kpi-label">需干预项目</span>
          <strong class="kpi-value num ${interveneProjects.length ? "text-red" : ""}">${interveneProjects.length} 项</strong>
          <span class="kpi-sub">红灯 ${k.red_count || 0} · 橙灯 ${k.orange_count || 0}</span>
        </button>
        <button type="button" class="kpi-card kpi-interactive ${flt === "overrun" ? "is-active" : ""}" data-wb-kpi="overrun">
          <span class="kpi-label">预计超支金额</span>
          <strong class="kpi-value num ${totalExpectedOverrun > 0 ? "text-red" : ""}">${fmtMoney(totalExpectedOverrun)}</strong>
          <span class="kpi-sub">预测完工超目标成本合计</span>
        </button>
        <button type="button" class="kpi-card kpi-interactive ${flt === "overdue" ? "is-active" : ""}" data-wb-kpi="overdue">
          <span class="kpi-label">计划到期未收</span>
          <strong class="kpi-value num ${totalOverdue > 0 ? "text-red" : ""}">${fmtMoney(totalOverdue)}</strong>
          <span class="kpi-sub">综合回款率 ${k.overall_collection_rate_pct ?? 0}%</span>
        </button>
        <button type="button" class="kpi-card kpi-interactive" data-wb-kpi="cases">
          <span class="kpi-label">未办结经营问题</span>
          <strong class="kpi-value num ${overdueOrUnassigned > 0 ? "text-orange" : ""}">${activeTaskCount} 项</strong>
          <span class="kpi-sub">未分派 ${counts.unassigned || 0} · 待复核 ${counts["待复核"] || 0} · 逾期 ${counts.overdue || 0}</span>
        </button>
      </div>

      <!-- 第二屏：重点经营问题 / 我的待办行动清单 -->
      ${activeTab === "focus" ? `
        <section class="data-panel" aria-label="重点经营问题清单">
          <div class="data-panel-header">
            <h2 class="data-panel-title">重点经营问题清单（${focusRows.length} 个项目）</h2>
            <div style="display:flex; align-items:center; gap:8px;">
              ${flt !== "all" ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-wb-clear-flt">清除筛选条件</button>` : ""}
              <button type="button" class="btn btn-secondary btn-sm" id="btn-wb-goto-cases">进入风险与督办 →</button>
            </div>
          </div>
          ${focusRows.length ? `
            <div class="table-wrap">
              <table class="erp-warn-table">
                <thead>
                  <tr>
                    <th scope="col" style="width:210px;">项目</th>
                    <th scope="col">首要经营问题</th>
                    <th scope="col" style="width:120px;text-align:right;">经营影响</th>
                    <th scope="col" style="width:140px;">经办 / 状态</th>
                    <th scope="col" style="width:148px;text-align:right;">下一步</th>
                  </tr>
                </thead>
                <tbody>
                  ${focusRows.slice(0, 12).map((r) => {
                    const pc = r.primaryCase;
                    return `
                      <tr class="erp-warn-row" data-wb-proj="${r.id}">
                        <td>
                          <div class="erp-warn-title">
                            ${alertBadge(r.alertLevel)}
                            <button type="button" class="erp-drill-btn" style="margin-left:4px;text-align:left;" data-wb-open-proj="${r.id}">${esc(r.name)}</button>
                          </div>
                          <div class="muted" style="font-size:11.5px;margin-top:2px;">${esc(r.code)} · ${esc(r.manager)} · ${esc(r.branch)}</div>
                        </td>
                        <td>
                          ${pc ? `
                            <div class="erp-warn-title">${esc(pc.title)}</div>
                            <div class="erp-warn-sub">${esc(pc.confirmed_fact)}</div>
                            ${r.secondaryCases.length ? `<div class="muted" style="font-size:11.5px;margin-top:2px;">另有 ${r.secondaryCases.length} 项待处理问题（${esc(r.secondaryCases[0].category)}等）</div>` : ""}
                          ` : `<div class="muted">暂无未办结异常 · 当前阶段：${esc(r.stageText)}</div>`}
                        </td>
                        <td class="num" style="text-align:right;">
                          ${r.overdueAmt > 0 ? `<div class="text-red" style="font-weight:600;">未收 ${fmtMoney(r.overdueAmt)}</div>` : ""}
                          ${r.costOverrun > 0 ? `<div class="text-orange" style="font-weight:600;">预计超 ${fmtMoney(r.costOverrun)}</div>` : ""}
                          ${!r.overdueAmt && !r.costOverrun ? `<span class="muted">${pc ? esc(pc.impact_label) : "—"}</span>` : ""}
                        </td>
                        <td>
                          ${pc ? `
                            <div><strong>${esc(pc.owner || "尚未分派")}</strong></div>
                            <div style="margin-top:2px;"><span class="badge ${pc.case_status === "待复核" ? "badge-橙" : pc.case_status === "待核实" ? "badge-红" : "badge-蓝"}">${esc(pc.case_status)}</span></div>
                          ` : `<span class="muted">—</span>`}
                        </td>
                        <td style="text-align:right;white-space:nowrap;">
                          ${pc ? `<button type="button" class="btn btn-primary btn-sm btn-xs" data-wb-open-case="${pc.id}">${pc.case_status === "待核实" ? "核查依据" : pc.case_status === "待复核" ? "复核裁定" : "查看进展"}</button>` : ""}
                          <button type="button" class="btn btn-ghost btn-sm btn-xs" data-wb-open-proj="${r.id}">查账</button>
                        </td>
                      </tr>
                    `;
                  }).join("")}
                </tbody>
              </table>
            </div>
          ` : `<div class="detail-panel-body"><div class="empty-state">当前筛选条件下无待干预项目。</div></div>`}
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
                    <th scope="col" style="width:120px;">状态 / 期限</th>
                    <th scope="col" style="width:96px;text-align:right;">操作</th>
                  </tr>
                </thead>
                <tbody>
                  ${todoCases.map((c) => `
                    <tr class="erp-warn-row" data-wb-open-case="${c.id}">
                      <td class="num muted">${esc(c.case_no)}</td>
                      <td><strong>${esc(c.project_name)}</strong><div class="muted" style="font-size:11.5px;">${esc(c.project_code || "")}</div></td>
                      <td>
                        <div class="erp-warn-title">${alertBadge(c.alert_level)} ${esc(c.title)}</div>
                        <div class="erp-warn-sub">${esc(c.missing_evidence || c.confirmed_fact)}</div>
                      </td>
                      <td class="num" style="text-align:right;font-weight:600;color:${c.impact_amount > 0 ? "#cf1322" : "#595959"};">${esc(c.impact_label || "—")}</td>
                      <td>
                        <div><span class="badge ${c.case_status === "待复核" ? "badge-橙" : c.case_status === "待核实" ? "badge-红" : "badge-蓝"}">${esc(c.case_status)}</span></div>
                        <div class="${c.is_overdue ? "text-red" : "muted"}" style="font-size:11.5px;margin-top:2px;">${esc(c.due_date || "未设期限")}</div>
                      </td>
                      <td style="text-align:right;">
                        <button type="button" class="btn btn-primary btn-sm btn-xs" data-wb-open-case="${c.id}">${c.case_status === "待核实" ? "分派核查" : c.case_status === "待复核" ? "复核" : "提交复核"}</button>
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
          <span class="data-panel-caption">数据缺口项目：<strong>${missingDataProjects} 个</strong> · <button type="button" class="link-action" id="btn-wb-goto-imports">去数据中心补录</button></span>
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

  el.querySelectorAll("[data-wb-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.workbenchTab = btn.dataset.wbTab;
      renderDashboard(switchView);
    });
  });

  el.querySelector("#wb-branch-select")?.addEventListener("change", (e) => {
    state.dashboardFocusBranch = e.target.value;
    renderDashboard(switchView);
  });

  el.querySelectorAll("[data-wb-kpi]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.wbKpi;
      if (key === "cases") {
        switchView("cases");
        return;
      }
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

  el.querySelector("#btn-wb-clear-flt")?.addEventListener("click", () => {
    state.dashboardFocusFilter = "all";
    renderDashboard(switchView);
  });

  el.querySelector("#btn-wb-goto-cases")?.addEventListener("click", () => switchView("cases"));
  el.querySelector("#btn-wb-goto-imports")?.addEventListener("click", () => switchView("imports"));

  el.querySelectorAll("[data-wb-open-proj]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const pid = Number(btn.dataset.wbOpenProj);
      switchView("detail", pid, { detailTab: "ledger", fromView: "dashboard", fromLabel: "工作台" });
    });
  });

  el.querySelectorAll("[data-wb-open-case]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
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
