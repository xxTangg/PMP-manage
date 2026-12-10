/** 视图：项目台账目录（全量检索 · 互斥同步筛选 · 新建项目主入口 · 统一点击进工作区） */

import { state } from "../state.js?v=3.3.0-ontology";
import { alertBadge, api, esc, fmtMoney } from "../api.js?v=3.3.0-ontology";
import { openAnomalyDrawer } from "../anomaly_drawer.js?v=3.3.0-ontology";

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
  const presetCounts = {
    all: rawItems.length,
    high_risk: rawItems.filter((x) => ["红", "橙"].includes(x.metrics.overall_alert_level)).length,
    margin_alert: rawItems.filter((x) => Boolean(x.metrics.margin_alert)).length,
    overdue: rawItems.filter((x) => Number((x.metrics.receivable && x.metrics.receivable.total_overdue_amount) || 0) > 0).length,
    data_gap: rawItems.filter((x) => (x.data_gaps || []).length > 0 || x.metrics.overall_alert_level === "未评估").length,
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

  el.innerHTML = `
    <div class="page-stack projects-page">
      <section class="filter-panel" aria-label="项目台账筛选">
        <div class="filter-bar filter-bar-spread" style="margin-bottom:10px;">
          <div class="preset-chips" role="group" aria-label="快捷筛选">
            ${[
              ["all", `全部 (${presetCounts.all})`],
              ["high_risk", `红橙高风险 (${presetCounts.high_risk})`],
              ["margin_alert", `毛利异常 (${presetCounts.margin_alert})`],
              ["overdue", `有逾期回款 (${presetCounts.overdue})`],
              ["data_gap", `数据待补 (${presetCounts.data_gap})`],
            ].map(([key, label]) => `<button type="button" class="preset-chip ${activePreset === key ? "active" : ""}" data-proj-preset="${key}" aria-pressed="${activePreset === key}">${label}</button>`).join("")}
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="btn-projects-new">+ 新建项目</button>
        </div>

        <div class="filter-grid">
          <div class="filter-field filter-field-wide">
            <label for="flt-keyword">项目关键词</label>
            <input id="flt-keyword" placeholder="项目名称 / 编号 / 项目经理" value="${esc(state.filters.keyword)}" />
          </div>
          <div class="filter-field">
            <label for="flt-alert">风险等级</label>
            <select id="flt-alert">${optHtml(state.meta.alert_levels, state.filters.alert_level, "风险等级")}</select>
          </div>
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
          <div class="filter-field">
            <label for="flt-branch">分支机构</label>
            <select id="flt-branch">${optHtml([...new Set([...state.meta.branches, state.filters.branch].filter(Boolean))], state.filters.branch, "分支机构")}</select>
          </div>
        </div>

        <div class="filter-footer">
          <button type="button" class="btn btn-ghost btn-sm" id="btn-reset-filters">重置筛选</button>
          <div class="filter-footer-actions">
            <button type="button" class="btn btn-secondary btn-sm" id="btn-export-projects-csv">导出台账 CSV</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-print-projects">打印 / PDF</button>
          </div>
        </div>
      </section>

      <section class="data-panel" aria-label="项目台账数据">
        <div class="data-panel-header">
          <div class="data-panel-title">项目台账 <span class="count-badge">${totalItems}</span></div>
          <div class="data-panel-caption">点击项目行进入项目体检工作区</div>
        </div>
        <div class="table-wrap">
          <table class="data-table projects-table" aria-label="项目台账列表">
            <thead>
              <tr>
                <th scope="col">项目名称</th>
                <th scope="col">风险等级</th>
                <th scope="col" class="num">合同额 / 实际成本</th>
                <th scope="col" class="num">预计毛利率</th>
                <th scope="col">较上期变化</th>
                <th scope="col">数据截止 / 完整性</th>
                <th scope="col" class="col-actions">操作</th>
              </tr>
            </thead>
            <tbody>
              ${pageItems.length === 0 ? `<tr><td colspan="7"><div class="empty-state">没有匹配当前条件的项目，可点击「重置筛选」查看全部台账。</div></td></tr>` :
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
                  return `<tr class="clickable" data-open-id="${p.id}">
                    <td>
                      <div class="cell-strong">${esc(p.name)}</div>
                      <div class="muted">${esc(p.project_code || "待编号")} · ${esc(p.project_manager)} · ${esc(p.branch)} · ${esc(p.status)}</div>
                    </td>
                    <td>
                      ${alertBadge(m.overall_alert_level)}
                      <div class="muted">${findings.length ? `${findings.length} 项异常` : "无预警"}</div>
                    </td>
                    <td class="num">
                      <div class="cell-strong">${fmtMoney(m.contract_amount)}</div>
                      <div class="muted">实发 ${fmtMoney(m.actual_cost)}${m.eac_reliable ? ` · EAC ${fmtMoney(m.eac_cost)}` : " · 缺ETC"}</div>
                    </td>
                    <td class="num ${m.margin_alert ? "text-red" : ""}">
                      <div class="cell-strong">${m.estimated_margin_reliable ? `${m.estimated_margin_rate}%` : `<span class="muted">未评估</span>`}</div>
                      <div class="muted">控制线 ${m.target_margin_rate}%</div>
                    </td>
                    <td><span class="badge ${trendCls}">${esc(trend)}</span></td>
                    <td>
                      <div class="cell-strong">${esc(m.as_of_date)}</div>
                      <div class="muted">${gaps.length ? `<span class="text-orange">缺 ${gaps.length} 项数据</span>` : "数据完整"}</div>
                    </td>
                    <td>
                      <div class="row-actions">
                        <button type="button" class="link-action" data-proj-anom="${p.id}">快览</button>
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

  el.querySelectorAll("[data-proj-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.projectsPreset = btn.dataset.projPreset;
      // 与风险等级下拉框互斥同步，避免产生无意义的空结果组合
      if (state.projectsPreset === "high_risk" && state.filters.alert_level) {
        state.filters.alert_level = "";
      }
      projectsPage = 1;
      renderProjectsList(switchView);
    });
  });

  const bind = (id, key) => {
    document.getElementById(id).addEventListener("change", (e) => {
      state.filters[key] = e.target.value;
      if (key === "alert_level" && e.target.value && state.projectsPreset === "high_risk") {
        state.projectsPreset = "all";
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
    state.projectsPreset = "all";
    state.filters = { business_type: "", scale_level: "", status: "", alert_level: "", branch: "", keyword: "" };
    projectsPage = 1;
    renderProjectsList(switchView);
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
        fromLabel: "项目台账",
      });
    });
  });
  el.querySelectorAll("[data-proj-anom]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openAnomalyDrawer(btn.dataset.projAnom);
    });
  });
}
