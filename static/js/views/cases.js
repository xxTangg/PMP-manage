/** 风险与督办中心：独立管理对象「经营问题 RiskCase」（待核实 → 处理中 → 待复核 → 已办结） */

import { addDaysStr, state } from "../state.js?v=3.9.0-pmap";
import { alertBadge, api, esc, getOperator, refreshProjectsCache, toast } from "../api.js?v=3.9.0-pmap";
import { openCaseDrawer } from "../case_drawer.js?v=3.9.0-pmap";

const STATUS_TABS = ["待核实", "处理中", "待复核", "风险仍存在", "已办结"];

function primaryActionLabel(status) {
  if (status === "待核实") return "核查分派";
  if (status === "处理中" || status === "风险仍存在") return "提交复核";
  if (status === "待复核") return "复核裁定";
  return "查看档案";
}

function caseStatusBadge(status) {
  const cls =
    status === "待复核"
      ? "badge-橙"
      : status === "待核实" || status === "风险仍存在"
        ? "badge-红"
        : status === "处理中"
          ? "badge-蓝"
          : "badge-ok";
  return `<span class="badge ${cls}">${esc(status)}</span>`;
}

function taskStatusBadge(status) {
  const cls = status === "已完成" ? "badge-ok" : status === "处理中" ? "badge-蓝" : "badge-status";
  return `<span class="badge ${cls}">${esc(status)}</span>`;
}

export async function renderCasesView(switchView) {
  const el = document.getElementById("view-cases");
  await renderCasesWorkspace(el, {
    projectId: null,
    switchView,
    onMutate: () => renderCasesView(switchView),
  });
}

export async function renderProjectCasesTab(container, detail, reload, switchView, openCrudDrawer = null) {
  await renderCasesWorkspace(container, {
    projectId: detail.project.id,
    projectDetail: detail,
    switchView,
    onMutate: reload,
    openCrudDrawer,
  });
}

async function renderCasesWorkspace(container, { projectId = null, projectDetail = null, switchView, onMutate, openCrudDrawer = null }) {
  const qs = new URLSearchParams();
  if (projectId) qs.set("project_id", String(projectId));
  const data = await api(`/api/cases${qs.toString() ? "?" + qs.toString() : ""}`);
  if (!projectId) {
    state.casesCache = data;
    syncCasesSidebarBadge(data.counts);
  }

  const counts = data.counts || {};
  const allItems = data.items || [];
  const activeTab = STATUS_TABS.includes(state.casesStatusTab) ? state.casesStatusTab : "待核实";
  const quick = state.casesQuickFilter || "all";
  const cat = state.casesCategoryFilter || "";
  const opName = (getOperator().split("/")[0] || "").trim();

  const categories = [...new Set(allItems.map((x) => x.category).filter(Boolean))];
  const filtered = allItems.filter((item) => {
    if (item.case_status !== activeTab) return false;
    if (cat && item.category !== cat) return false;
    if (quick === "unassigned" && item.owner) return false;
    if (quick === "overdue" && !item.is_overdue) return false;
    if (quick === "mine" && opName && !String(item.owner || "").includes(opName) && !String(item.project_manager || "").includes(opName)) return false;
    return true;
  });

  const projectsList = state.projectsCache || [];

  container.innerHTML = `
    <div class="page-stack">
      <section class="data-panel">
        <div class="data-panel-header dash-focus-toolbar">
          <div class="seg-tabs" role="tablist" aria-label="问题处理状态">
            ${STATUS_TABS.map((st) => `
              <button type="button" class="seg-tab ${activeTab === st ? "active" : ""}" data-case-tab="${st}" aria-pressed="${activeTab === st}">
                ${st} <strong>${counts[st] ?? 0}</strong>
              </button>
            `).join("")}
          </div>
          <div class="dash-focus-controls">
            <button type="button" class="filter-pill" data-case-quick="all" aria-pressed="${quick === "all"}">全部</button>
            <button type="button" class="filter-pill" data-case-quick="unassigned" aria-pressed="${quick === "unassigned"}">未分派 <strong>${counts.unassigned ?? 0}</strong></button>
            <button type="button" class="filter-pill" data-case-quick="overdue" aria-pressed="${quick === "overdue"}">已逾期 <strong>${counts.overdue ?? 0}</strong></button>
            <button type="button" class="filter-pill" data-case-quick="mine" aria-pressed="${quick === "mine"}">我的经办</button>
            <select class="compact-select" id="cases-cat-select" aria-label="按风险类别筛选">
              <option value="">全部类别</option>
              ${categories.map((c) => `<option value="${esc(c)}" ${c === cat ? "selected" : ""}>${esc(c)}</option>`).join("")}
            </select>
            ${projectDetail && openCrudDrawer ? `<button type="button" class="btn btn-secondary btn-sm" id="btn-cases-reg-change">+ 登记变更(附件10)</button>` : ""}
            ${projectDetail && openCrudDrawer ? `<button type="button" class="btn btn-secondary btn-sm" id="btn-cases-extract-clue">粘贴纪要抽线索</button>` : ""}
            <button type="button" class="btn btn-primary btn-sm" id="btn-toggle-new-case">+ 登记问题</button>
          </div>
        </div>

        <div id="new-case-form-wrap" class="detail-panel-body hidden" style="background:#fafafa; border-bottom:1px solid #e8e8e8;">
          <form id="form-new-risk-case" class="form-grid">
            ${projectId ? `<input type="hidden" name="project_id" value="${projectId}" />` : `
              <div class="form-field">
                <label>所属项目 *</label>
                <select name="project_id" required>
                  ${projectsList.map((x) => `<option value="${x.project.id}">[${esc(x.project.project_code || "待编号")}] ${esc(x.project.name)}</option>`).join("")}
                </select>
              </div>
            `}
            <div class="form-field"><label>风险类别</label>
              <select name="category">
                <option value="回款风险">回款风险</option>
                <option value="成本风险">成本风险</option>
                <option value="进度风险">进度风险</option>
                <option value="流程倒挂">流程倒挂</option>
                <option value="交付风险">交付风险</option>
              </select>
            </div>
            <div class="form-field"><label>预警等级</label>
              <select name="alert_level"><option value="红">红灯</option><option value="橙" selected>橙灯</option><option value="黄">黄灯</option></select>
            </div>
            <div class="form-field"><label>主责人（留空则进入待核实）</label><input name="owner" value="${projectDetail ? esc(projectDetail.project.project_manager || "") : ""}" placeholder="实名主责人" /></div>
            <div class="form-field"><label>办理期限</label><input name="due_date" type="date" value="${addDaysStr(7)}" /></div>
            <div class="form-field"><label>影响金额（元，可选）</label><input name="impact_amount" type="number" step="1000" value="0" /></div>
            <div class="form-field form-field-full"><label>问题标题 *</label><input name="title" required placeholder="例如：上线款 210 万合同付款条件与开票核销待核实" /></div>
            <div class="form-field form-field-full"><label>已确认事实与核查要求</label><textarea name="confirmed_fact" rows="2" placeholder="写明当前事实依据、涉及节点或金额"></textarea></div>
            <div class="form-field form-field-full" style="display:flex; justify-content:flex-end; gap:8px;">
              <button type="button" class="btn btn-secondary btn-sm" id="btn-cancel-new-case">取消</button>
              <button type="submit" class="btn btn-primary btn-sm">保存经营问题</button>
            </div>
          </form>
        </div>

        ${filtered.length ? `
          <div class="table-wrap">
            <table class="erp-warn-table">
              <thead>
                <tr>
                  <th scope="col" style="width:108px;">问题编号</th>
                  ${projectId ? "" : `<th scope="col" style="width:190px;">所属项目</th>`}
                  <th scope="col" style="width:68px;">等级</th>
                  <th scope="col">经营问题与事实摘要</th>
                  <th scope="col" style="width:96px;text-align:right;">经营影响</th>
                  <th scope="col" style="width:150px;">问题状态 / 任务状态</th>
                  <th scope="col" style="width:120px;">主责人 / 期限</th>
                  <th scope="col" style="width:92px;text-align:right;">下一步</th>
                </tr>
              </thead>
              <tbody>
                ${filtered.map((item) => `
                  <tr class="erp-warn-row" data-open-case="${item.id}">
                    <td class="num muted">${esc(item.case_no)}</td>
                    ${projectId ? "" : `
                      <td>
                        <button type="button" class="erp-drill-btn" style="text-align:left;" data-case-goto-proj="${item.project_id}">${esc(item.project_name)}</button>
                        <div class="muted" style="font-size:11.5px;">${esc(item.project_code || "待编号")} · ${esc(item.branch || "")}</div>
                      </td>
                    `}
                    <td>${alertBadge(item.alert_level)}</td>
                    <td>
                      <div class="erp-warn-title">
                        <span class="badge badge-status" style="margin-right:4px;">${esc(item.category)}</span>
                        ${esc(item.title)}
                      </div>
                      <div class="erp-warn-sub">${esc(item.confirmed_fact)}</div>
                      ${item.stage_name ? `<div class="muted" style="font-size:11.5px;margin-top:2px;">环节：${esc(item.stage_key)} ${esc(item.stage_name)}</div>` : ""}
                    </td>
                    <td class="num" style="text-align:right;font-weight:600;color:${item.impact_amount > 0 ? "#cf1322" : "#595959"};">${esc(item.impact_label || "—")}</td>
                    <td>
                      <div class="erp-state-pair">
                        ${caseStatusBadge(item.case_status)}
                        ${taskStatusBadge(item.task_status)}
                      </div>
                      <div class="muted" style="font-size:11.5px;margin-top:2px;">风险：${esc(item.risk_status || "经营风险仍存在")}${item.recurrence_count ? ` · 复发${item.recurrence_count}次` : ""}</div>
                      ${item.review_conclusion ? `<div class="muted" style="font-size:11.5px;margin-top:2px;">裁定：${esc(item.review_conclusion)}</div>` : ""}
                    </td>
                    <td>
                      <div><strong>${esc(item.owner || "未分派")}</strong></div>
                      <div class="${item.is_overdue ? "text-red" : "muted"}" style="font-size:11.5px;">${esc(item.due_date || "未设期限")}${item.is_overdue ? "（逾期）" : ""}</div>
                    </td>
                    <td style="text-align:right;white-space:nowrap;">
                      <button type="button" class="btn btn-secondary btn-sm btn-xs" data-open-case-btn="${item.id}">${primaryActionLabel(item.case_status)}</button>
                    </td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        ` : `
          <div class="detail-panel-body">
            <div class="empty-state">「${esc(activeTab)}」状态下暂无符合条件的经营问题。</div>
          </div>
        `}
      </section>
    </div>
  `;

  container.querySelectorAll("[data-case-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.casesStatusTab = btn.dataset.caseTab;
      renderCasesWorkspace(container, { projectId, projectDetail, switchView, onMutate });
    });
  });

  container.querySelectorAll("[data-case-quick]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.casesQuickFilter = btn.dataset.caseQuick;
      renderCasesWorkspace(container, { projectId, projectDetail, switchView, onMutate });
    });
  });

  container.querySelector("#cases-cat-select")?.addEventListener("change", (e) => {
    state.casesCategoryFilter = e.target.value;
    renderCasesWorkspace(container, { projectId, projectDetail, switchView, onMutate });
  });

  const formWrap = container.querySelector("#new-case-form-wrap");
  container.querySelector("#btn-toggle-new-case")?.addEventListener("click", () => formWrap?.classList.toggle("hidden"));
  container.querySelector("#btn-cases-reg-change")?.addEventListener("click", () => openCrudDrawer && openCrudDrawer("change"));
  container.querySelector("#btn-cases-extract-clue")?.addEventListener("click", () => openCrudDrawer && openCrudDrawer("clue"));
  container.querySelector("#btn-cancel-new-case")?.addEventListener("click", () => formWrap?.classList.add("hidden"));

  container.querySelector("#form-new-risk-case")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await api("/api/cases", {
        method: "POST",
        body: JSON.stringify({
          project_id: Number(fd.get("project_id")),
          category: fd.get("category"),
          alert_level: fd.get("alert_level"),
          owner: fd.get("owner"),
          due_date: fd.get("due_date"),
          impact_amount: Number(fd.get("impact_amount") || 0),
          title: fd.get("title"),
          confirmed_fact: fd.get("confirmed_fact"),
          operator: getOperator(),
        }),
      });
      toast("已登记新的经营问题");
      state.casesCache = null;
      await refreshProjectsCache();
      if (typeof onMutate === "function") onMutate();
    } catch (err) {
      toast(err.message, "err");
    }
  });

  container.querySelectorAll("[data-case-goto-proj]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      switchView("detail", Number(btn.dataset.caseGotoProj), { detailTab: "overview", fromView: "cases", fromLabel: "风险与督办" });
    });
  });

  container.querySelectorAll("[data-open-case], [data-open-case-btn]").forEach((el) => {
    el.addEventListener("click", (e) => {
      if (e.target.closest("[data-case-goto-proj]")) return;
      e.stopPropagation();
      const cid = Number(el.dataset.openCaseBtn || el.dataset.openCase);
      openCaseDrawer(cid, { onUpdated: onMutate });
    });
  });
}

export function syncCasesSidebarBadge(counts) {
  const badge = document.getElementById("nav-badge-cases");
  if (!badge || !counts) return;
  const active = Number(counts.active || 0);
  badge.textContent = String(active);
  badge.style.display = active > 0 ? "inline-block" : "none";
}
