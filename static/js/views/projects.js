/** 视图 2：项目台账与筛选列表 */

import { state } from "../state.js?v=2.3.0";
import { alertBadge, api, esc, fmtMoney } from "../api.js?v=2.3.0";

export async function renderProjectsList(switchView) {
  const q = new URLSearchParams();
  Object.keys(state.filters).forEach((k) => {
    if (state.filters[k]) q.set(k, state.filters[k]);
  });
  const res = await api("/api/projects?" + q.toString());
  state.projectsCache = res.items;

  const el = document.getElementById("view-projects");
  const optHtml = (arr, cur, label) =>
    `<option value="">全部${label}</option>` +
    arr.map((v) => `<option value="${esc(v)}" ${cur === v ? "selected" : ""}>${esc(v)}</option>`).join("");

  el.innerHTML = `
    <div class="card">
      <div class="filter-bar">
        <input id="flt-keyword" placeholder="搜索项目名 / 编号 / 项目经理" value="${esc(state.filters.keyword)}" />
        <select id="flt-business">${optHtml(state.meta.business_types, state.filters.business_type, "业务类型")}</select>
        <select id="flt-scale">${optHtml(state.meta.scale_levels, state.filters.scale_level, "规模分级")}</select>
        <select id="flt-status">${optHtml(state.meta.project_statuses, state.filters.status, "项目状态")}</select>
        <select id="flt-alert">${optHtml(state.meta.alert_levels, state.filters.alert_level, "预警等级")}</select>
        <select id="flt-branch">${optHtml(state.meta.branches, state.filters.branch, "分支机构")}</select>
        <button class="btn btn-secondary btn-sm" id="btn-reset-filters">重置</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>预警</th><th>项目编号</th><th>项目名称</th><th>业务类型 / 规模</th><th>状态</th>
              <th>合同额</th><th>EAC 预计完工 / 目标</th><th>预计毛利率</th><th>净现金流</th><th>项目经理</th>
            </tr>
          </thead>
          <tbody>
            ${res.items.length === 0 ? `<tr><td colspan="10" class="muted">没有匹配条件的项目</td></tr>` :
              res.items.map((item) => {
                const p = item.project;
                const m = item.metrics;
                return `<tr class="clickable" data-open-id="${p.id}">
                  <td>${alertBadge(m.overall_alert_level)}</td>
                  <td>${esc(p.project_code || "待编号")}</td>
                  <td><strong>${esc(p.name)}</strong><div class="muted">${esc(p.branch)}</div></td>
                  <td>${esc(p.business_type)} · ${esc(p.scale_level)}</td>
                  <td><span class="badge ${p.status === "决算中" || p.status === "已关闭" ? "badge-sealed" : "badge-status"}">${esc(p.status)}</span></td>
                  <td>${fmtMoney(m.contract_amount)}</td>
                  <td class="${m.eac_overrun_pct > 5 ? "text-red" : ""}">${fmtMoney(m.eac_cost)} / ${fmtMoney(m.target_cost)}</td>
                  <td class="${m.margin_alert ? "text-red" : "text-green"}">${m.estimated_margin_rate}%</td>
                  <td class="${m.net_cash_flow < 0 ? "text-red" : "text-green"}">${fmtMoney(m.net_cash_flow)}</td>
                  <td>${esc(p.project_manager)}</td>
                </tr>`;
              }).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  const bind = (id, key) => {
    document.getElementById(id).addEventListener("change", (e) => {
      state.filters[key] = e.target.value;
      renderProjectsList(switchView);
    });
  };
  bind("flt-business", "business_type");
  bind("flt-scale", "scale_level");
  bind("flt-status", "status");
  bind("flt-alert", "alert_level");
  bind("flt-branch", "branch");

  document.getElementById("flt-keyword").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      state.filters.keyword = e.target.value;
      renderProjectsList(switchView);
    }
  });
  document.getElementById("btn-reset-filters").addEventListener("click", () => {
    state.filters = { business_type: "", scale_level: "", status: "", alert_level: "", branch: "", keyword: "" };
    renderProjectsList(switchView);
  });
  el.querySelectorAll("[data-open-id]").forEach((tr) => {
    tr.addEventListener("click", () => switchView("detail", tr.dataset.openId));
  });
}
