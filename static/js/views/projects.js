/** 视图：项目全景（高频/低频筛选分层 · 经营指标/风险/数据完整性 · 点击直达单项目工作区） */

import { state } from "../state.js?v=5.3.0";
import { alertBadge, api, esc, fmtMoney } from "../api.js?v=5.3.0";

let moreFiltersOpen = false;

let projectsPage = 1;
const PROJECTS_PAGE_SIZE = 15;
let keywordDebounceTimer = null;

export async function renderProjectsList(switchView) {
  const q = new URLSearchParams();
  Object.keys(state.filters).forEach((k) => {
    if (state.filters[k]) q.set(k, state.filters[k]);
  });
  const res = await api("/api/projects?" + q.toString());
  const rawItems = res.items || [];
  if (!q.toString()) state.projectsCache = rawItems;

  const activePreset = state.projectsPreset || "all";
  const presetLabels = {
    all: "全部项目",
    high_risk: "红橙高风险",
    margin_alert: "毛利异常",
    overdue: "有逾期回款",
    data_gap: "数据待补",
  };

  const filteredItems = rawItems.filter((x) => {
    if (activePreset === "high_risk") return ["红", "橙"].includes(x.metrics.overall_alert_level);
    if (activePreset === "margin_alert") return Boolean(x.metrics.margin_alert);
    if (activePreset === "overdue") return Number((x.metrics.receivable && x.metrics.receivable.total_overdue_amount) || 0) > 0;
    if (activePreset === "data_gap") return (x.data_gaps || []).length > 0 || x.metrics.overall_alert_level === "未评估";
    return true;
  });

  const el = document.getElementById("view-projects");
  const optHtml = (arr, cur, label) =>
    `<option value="">全部${label}</option>` +
    arr.map((v) => `<option value="${esc(v)}" ${cur === v ? "selected" : ""}>${esc(v)}</option>`).join("");

  const totalItems = filteredItems.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / PROJECTS_PAGE_SIZE));
  if (projectsPage > totalPages) projectsPage = totalPages;
  const pageItems = filteredItems.slice((projectsPage - 1) * PROJECTS_PAGE_SIZE, projectsPage * PROJECTS_PAGE_SIZE);

  const hasLowFreqActive = Boolean(state.filters.business_type || state.filters.scale_level || state.filters.status);
  const showMoreFilters = moreFiltersOpen || hasLowFreqActive;

  el.innerHTML = `
    <div class="page-stack projects-page">
      <section class="filter-panel" aria-label="项目台账筛选">
        <div class="filter-grid">
          <div class="filter-field">
            <label for="flt-keyword">项目关键词</label>
            <input id="flt-keyword" placeholder="项目名称 / 编号 / 项目经理" value="${esc(state.filters.keyword)}" />
          </div>
          <div class="filter-field">
            <label for="flt-alert">风险等级</label>
            <select id="flt-alert">${optHtml(state.meta.alert_levels, state.filters.alert_level, "风险等级")}</select>
          </div>
          <div class="filter-field">
            <label for="flt-branch">分支机构</label>
            <select id="flt-branch">${optHtml([...new Set([...state.meta.branches, state.filters.branch].filter(Boolean))], state.filters.branch, "分支机构")}</select>
          </div>
          <div class="filter-actions">
            <button type="button" class="btn btn-secondary btn-sm" id="btn-toggle-more-filters" aria-expanded="${showMoreFilters}">${showMoreFilters ? "收起筛选 ▲" : "更多筛选 ▼"}${hasLowFreqActive ? " · 已选" : ""}</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-reset-filters">重置</button>
          </div>
        </div>

        <div class="filter-grid filter-more-row ${showMoreFilters ? "" : "hidden"}" id="proj-more-filters">
          <div class="filter-field">
            <label for="flt-business">业务类型</label>
            <select id="flt-business">${optHtml(state.meta.business_types, state.filters.business_type, "业务类型")}</select>
          </div>
          <div class="filter-field">
            <label for="flt-scale">规模分级</label>
            <select id="flt-scale">${optHtml(state.meta.scale_levels, state.filters.scale_level, "规模分级")}</select>
          </div>
          <div class="filter-field">
            <label for="flt-status">项目状态</label>
            <select id="flt-status">${optHtml(state.meta.project_statuses, state.filters.status, "项目状态")}</select>
          </div>
        </div>
      </section>

      <section class="data-panel" aria-label="项目台账数据">
        <div class="data-panel-header">
          <div class="data-panel-title">项目台账 · ${esc(presetLabels[activePreset] || "全部项目")} <span class="count-badge">${totalItems}</span></div>
          <div class="panel-actions">
            <button type="button" class="btn btn-secondary btn-sm" id="btn-export-projects-csv">导出 CSV</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-print-projects">打印 / PDF</button>
            <button type="button" class="btn btn-primary btn-sm" id="btn-projects-new">+ 新建项目</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="erp-ledger-table projects-table" aria-label="项目台账列表">
            <thead>
              <tr>
                <th scope="col" style="width:108px;">项目编号</th>
                <th scope="col">项目名称</th>
                <th scope="col" style="width:82px;">项目经理</th>
                <th scope="col" style="width:94px;">风险等级</th>
                <th scope="col" class="num" style="width:102px;">合同金额</th>
                <th scope="col" class="num" style="width:102px;">实际成本</th>
                <th scope="col" class="num" style="width:88px;">预计毛利率</th>
                <th scope="col" style="width:108px;">较上期变化</th>
                <th scope="col" style="width:144px;">数据截止 / 完整度</th>
                <th scope="col" style="width:106px;text-align:right;">操作</th>
              </tr>
            </thead>
            <tbody>
              ${pageItems.length === 0 ? `<tr><td colspan="10"><div class="empty-state">没有匹配当前条件的项目，可点击「重置筛选」查看全部台账。</div></td></tr>` :
                pageItems.map((item) => {
                  const p = item.project;
                  const m = item.metrics;
                  const gaps = item.data_gaps || [];
                  const findings = item.findings || [];
                  const lc = item.latest_change || null;
                  const trend = lc ? lc.overall_trend : "单期数据";
                  const trendCls = trend.includes("恶化") || trend.includes("新增")
                    ? "badge-红"
                    : trend.includes("基线")
                      ? "badge-橙"
                      : trend.includes("改善")
                        ? "badge-ok"
                        : "badge-status";
                  const metaTip = [p.customer_name, p.branch, p.business_type, p.status].filter(Boolean).join(" · ");
                  const marginTip = `目标毛利控制线 ${m.target_margin_rate}%`;
                  return `<tr class="clickable" data-open-id="${p.id}">
                    <td class="num muted" style="text-align:left;">${esc(p.project_code || "待编号")}</td>
                    <td title="${esc(metaTip)}"><span class="cell-strong">${esc(p.name)}</span></td>
                    <td style="white-space:nowrap;">${esc(p.project_manager || "—")}</td>
                    <td style="white-space:nowrap;">${alertBadge(m.overall_alert_level)}${findings.length ? ` <span class="muted" style="font-size:11.5px;">${findings.length}项</span>` : ""}</td>
                    <td class="num cell-strong">${fmtMoney(m.contract_amount)}</td>
                    <td class="num" title="${m.eac_reliable ? `EAC ${fmtMoney(m.eac_cost)}` : "缺ETC"}">${fmtMoney(m.actual_cost)}</td>
                    <td class="num ${m.margin_alert ? "text-red" : "cell-strong"}" title="${esc(marginTip)}">${m.estimated_margin_reliable ? `${m.estimated_margin_rate}%` : `<span class="muted">—</span>`}</td>
                    <td style="white-space:nowrap;"><span class="badge ${trendCls}">${esc(trend)}</span></td>
                    <td class="num" style="text-align:left;white-space:nowrap;">
                      <span>${esc(m.as_of_date || "—")}</span>
                      ${gaps.length ? ` <span class="badge badge-黄">缺${gaps.length}项</span>` : ""}
                    </td>
                    <td style="text-align:right;white-space:nowrap;">
                      <div class="row-actions" style="justify-content:flex-end;">
                        <button type="button" class="link-action" data-proj-diag="${p.id}">风险诊断</button>
                        ${gaps.length ? `<button type="button" class="link-action" data-proj-datacenter="${p.id}">补数</button>` : ""}
                      </div>
                    </td>
                  </tr>`;
                }).join("")}
            </tbody>
          </table>
        </div>
        <div class="pagination">
          <span class="muted">共 ${totalItems} 个项目</span>
          <div class="pagination-actions">
            <button type="button" class="btn btn-secondary btn-sm" id="btn-proj-prev" ${projectsPage <= 1 ? "disabled" : ""}>上一页</button>
            <span class="page-indicator">${projectsPage} / ${totalPages}</span>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-proj-next" ${projectsPage >= totalPages ? "disabled" : ""}>下一页</button>
          </div>
        </div>
      </section>
    </div>
  `;

  document.getElementById("btn-projects-new")?.addEventListener("click", () => {
    if (typeof window.__pmpOpenNewProject === "function") window.__pmpOpenNewProject();
  });

  const bind = (id, key) => {
    document.getElementById(id).addEventListener("change", (e) => {
      state.filters[key] = e.target.value;
      if (key === "alert_level" && e.target.value && state.projectsPreset === "high_risk") {
        projectsPage = 1;
        switchView("projects", null, { projectsPreset: "all" });
        return;
      }
      projectsPage = 1;
      renderProjectsList(switchView);
    });
  };
  bind("flt-business", "business_type");
  bind("flt-scale", "scale_level");
  bind("flt-status", "status");
  bind("flt-alert", "alert_level");
  bind("flt-branch", "branch");

  const kwInput = document.getElementById("flt-keyword");
  kwInput.addEventListener("input", (e) => {
    const val = e.target.value;
    clearTimeout(keywordDebounceTimer);
    keywordDebounceTimer = setTimeout(async () => {
      state.filters.keyword = val;
      projectsPage = 1;
      await renderProjectsList(switchView);
      const newInp = document.getElementById("flt-keyword");
      if (newInp) { newInp.focus(); newInp.setSelectionRange(val.length, val.length); }
    }, 300);
  });
  kwInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      clearTimeout(keywordDebounceTimer);
      state.filters.keyword = e.target.value;
      projectsPage = 1;
      renderProjectsList(switchView);
    }
  });
  document.getElementById("btn-proj-prev").addEventListener("click", () => {
    if (projectsPage > 1) { projectsPage -= 1; renderProjectsList(switchView); }
  });
  document.getElementById("btn-proj-next").addEventListener("click", () => {
    if (projectsPage < totalPages) { projectsPage += 1; renderProjectsList(switchView); }
  });
  document.getElementById("btn-reset-filters").addEventListener("click", () => {
    state.filters = { business_type: "", scale_level: "", status: "", alert_level: "", branch: "", keyword: "" };
    projectsPage = 1;
    switchView("projects", null, { projectsPreset: "all" });
  });
  document.getElementById("btn-print-projects").addEventListener("click", () => window.print());
  document.getElementById("btn-export-projects-csv").addEventListener("click", () => {
    const headers = ["项目编号", "项目名称", "项目经理", "分支机构", "业务类型", "规模分级", "项目状态", "风险等级", "合同金额(元)", "累计实际成本(元)", "EAC预测成本(元)", "预计毛利率(%)", "毛利控制线(%)", "逾期回款(元)", "数据截止日", "较上期变化"];
    const csvEsc = (v) => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`;
    const rows = filteredItems.map((item) => {
      const p = item.project;
      const m = item.metrics;
      const trend = item.latest_change ? item.latest_change.overall_trend : "单期数据";
      return [
        p.project_code || "", p.name, p.project_manager, p.branch, p.business_type, p.scale_level, p.status,
        m.overall_alert_level, m.contract_amount, m.actual_cost, m.eac_reliable ? m.eac_cost : "",
        m.estimated_margin_reliable ? m.estimated_margin_rate : "", m.target_margin_rate,
        (m.receivable && m.receivable.total_overdue_amount) || 0, m.as_of_date, trend,
      ].map(csvEsc).join(",");
    });
    const csvContent = "\uFEFF" + [headers.map(csvEsc).join(","), ...rows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `项目经营台账_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  });
  el.querySelectorAll("[data-open-id]").forEach((tr) => {
    tr.addEventListener("click", () => {
      switchView("detail", Number(tr.dataset.openId), {
        detailTab: "overview",
        fromView: "projects",
        fromLabel: "项目全景",
      });
    });
  });
  document.getElementById("btn-toggle-more-filters")?.addEventListener("click", () => {
    moreFiltersOpen = !moreFiltersOpen;
    renderProjectsList(switchView);
  });
  el.querySelectorAll("[data-proj-diag]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      switchView("cases", null, { routeContext: { project_id: Number(btn.dataset.projDiag) }, fromView: "projects", fromLabel: "项目全景" });
    });
  });
  el.querySelectorAll("[data-proj-datacenter]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const pid = Number(btn.dataset.projDatacenter);
      const hit = rawItems.find((x) => Number(x.project.id) === pid);
      if (hit) {
        state.importTargetProject = { id: pid, project_code: hit.project.project_code, name: hit.project.name };
      }
      switchView("imports", pid, {
        importsSubTab: "overview",
        fromView: "projects",
        fromLabel: "项目全景",
      });
    });
  });
}
