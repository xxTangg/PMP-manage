/** 视图：项目台账列表（精简 7 列 · 显性标识数据缺失与较上期变化 · 支持直达异常抽屉或单项目体检） */

import { state } from "../state.js?v=2.3.0";
import { alertBadge, api, esc, fmtMoney } from "../api.js?v=2.3.0";
import { openAnomalyDrawer } from "../anomaly_drawer.js?v=2.3.0";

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
        <input id="flt-keyword" placeholder="搜索项目名 / 编号 / 项目经理" value="${esc(state.filters.keyword)}" style="min-width:210px;" />
        <select id="flt-alert">${optHtml(state.meta.alert_levels, state.filters.alert_level, "风险等级")}</select>
        <select id="flt-business">${optHtml(state.meta.business_types, state.filters.business_type, "业务类型")}</select>
        <select id="flt-scale">${optHtml(state.meta.scale_levels, state.filters.scale_level, "规模分级")}</select>
        <select id="flt-status">${optHtml(state.meta.project_statuses, state.filters.status, "项目状态")}</select>
        <select id="flt-branch">${optHtml(state.meta.branches, state.filters.branch, "分支机构")}</select>
        <button class="btn btn-ghost btn-sm" id="btn-reset-filters">重置</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>项目名称</th>
              <th>风险等级</th>
              <th>合同额 / 实际成本</th>
              <th>预计毛利率</th>
              <th>较上期变化</th>
              <th>数据截止 / 完整性</th>
              <th style="width:136px;">操作</th>
            </tr>
          </thead>
          <tbody>
            ${res.items.length === 0 ? `<tr><td colspan="7" class="muted">没有匹配条件的项目</td></tr>` :
              res.items.map((item) => {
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
                    <strong>${esc(p.name)}</strong>
                    <div class="muted">${esc(p.project_code || "待编号")} · ${esc(p.project_manager)} · ${esc(p.branch)} · ${esc(p.status)}</div>
                  </td>
                  <td>
                    ${alertBadge(m.overall_alert_level)}
                    <div class="muted">${findings.length ? `${findings.length} 项异常` : "无预警"}</div>
                  </td>
                  <td>
                    <div>${fmtMoney(m.contract_amount)}</div>
                    <div class="muted">实发 ${fmtMoney(m.actual_cost)}${m.eac_reliable ? ` · EAC ${fmtMoney(m.eac_cost)}` : " · 缺ETC"}</div>
                  </td>
                  <td class="${m.margin_alert ? "text-red" : ""}">
                    ${m.estimated_margin_reliable ? `${m.estimated_margin_rate}%` : `<span class="muted">未评估</span>`}
                    <div class="muted">控制线 ${m.target_margin_rate}%</div>
                  </td>
                  <td><span class="badge ${trendCls}">${esc(trend)}</span></td>
                  <td>
                    <div>${esc(m.as_of_date)}</div>
                    <div class="muted">${gaps.length ? `<span style="color:var(--yellow-fg);">缺 ${gaps.length} 项数据</span>` : "数据完整"}</div>
                  </td>
                  <td>
                    <div style="display:flex; gap:6px;">
                      <button class="btn btn-secondary btn-sm" data-proj-anom="${p.id}">异常</button>
                      <button class="btn btn-ghost btn-sm" data-proj-detail="${p.id}">体检</button>
                    </div>
                  </td>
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
  el.querySelectorAll("[data-proj-anom]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openAnomalyDrawer(btn.dataset.projAnom);
    });
  });
  el.querySelectorAll("[data-proj-detail]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      switchView("detail", btn.dataset.projDetail);
    });
  });
}
