/** 零星工时补录、审核和归集。 */

import { invalidateAllCaches, state, todayStr } from "../state.js?v=3.9.0-pmap";
import { api, confirmAction, esc, fmtFullMoney, getOperator, refreshProjectsCache, toast } from "../api.js?v=3.9.0-pmap";

let tsStatusFilter = "";
let tsProjectFilter = "";
let tsKeyword = "";
let tsPage = 1;
const TS_PAGE_SIZE = 15;
let tsSearchTimer = null;
let editingTsId = null;
let cachedSwitchView = null;

export async function renderTimesheetView(containerEl = null, switchView = null) {
  if (typeof switchView === "function") cachedSwitchView = switchView;
  await refreshProjectsCache();
  const activeProjects = state.projectsCache.filter(
    (x) => x.project.status === "已立项执行" || x.project.status === "验收中"
  );
  const tsRes = await api("/api/timesheets");
  const allItems = tsRes.items || [];
  const kw = tsKeyword.trim().toLowerCase();
  const visibleItems = allItems.filter((t) => {
    if (tsStatusFilter && t.review_status !== tsStatusFilter) return false;
    if (tsProjectFilter && String(t.project_id) !== tsProjectFilter) return false;
    if (kw && !(
      String(t.project_name || "").toLowerCase().includes(kw) ||
      String(t.project_code || "").toLowerCase().includes(kw) ||
      String(t.employee_name || "").toLowerCase().includes(kw) ||
      String(t.work_content || "").toLowerCase().includes(kw)
    )) return false;
    return true;
  });
  const totalPages = Math.max(1, Math.ceil(visibleItems.length / TS_PAGE_SIZE));
  if (tsPage > totalPages) tsPage = totalPages;
  const pageItems = visibleItems.slice((tsPage - 1) * TS_PAGE_SIZE, tsPage * TS_PAGE_SIZE);

  const draftIds = allItems.filter((t) => t.review_status === "草稿").map((t) => t.id);
  const abnormalCount = allItems.filter((t) => t.review_status === "异常").length;
  const unsettledApproved = allItems.filter((t) => t.review_status === "已审核" && !t.settled_to_ledger);
  const unsettledProjectIds = [...new Set(unsettledApproved.map((t) => t.project_id))];
  const el = containerEl || document.getElementById("imports-timesheet-host") || document.getElementById("view-timesheet");
  if (!el) return;

  el.innerHTML = `
    <div class="page-stack timesheet-page">
      <div class="banner banner-blue" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
        <span>权责说明：批量人工成本分摊（附件 9）与工时表（附件 12）请优先通过「在线粘贴 / 改表」或「批量上传 .xlsx」导入；本页专注零星工时补录、审核与归集（按附件 13 截止日自动去重）。</span>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-ts-goto-labor-grid">在线填报附件 9 分摊表</button>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-ts-goto-upload">批量上传 .xlsx</button>
        </div>
      </div>

      <section class="data-panel form-panel" aria-label="手工补录工时">
        <div class="data-panel-header">
          <div class="data-panel-title">手工补录工时</div>
          <button class="btn btn-secondary btn-sm" id="btn-add-ts-row">+ 增加一行</button>
        </div>
        <div class="panel-body">
          <div id="ts-quick-rows">
            ${state.quickRows.map((row, idx) => `<div class="form-grid quick-row">
              <div class="form-field">
                <label>项目（仅显示已立项在建项目）</label>
                <select data-qrow="${idx}" data-field="project_id">
                  ${activeProjects.map((x) => {
                    const sel = String(row.project_id) === String(x.project.id) || (!row.project_id && activeProjects[0] === x) ? "selected" : "";
                    return `<option value="${x.project.id}" ${sel}>[${esc(x.project.project_code)}] ${esc(x.project.name)}</option>`;
                  }).join("")}
                </select>
              </div>
              <div class="form-field"><label>人员（留空默认当前操作人）</label><input data-qrow="${idx}" data-field="employee_name" value="${esc(row.employee_name)}" placeholder="${esc(getOperator())}" /></div>
              <div class="form-field"><label>人员类别（附件9）</label>
                <select data-qrow="${idx}" data-field="staff_type">
                  <option value="自有人员" ${row.staff_type !== "劳务外包" ? "selected" : ""}>自有人员</option>
                  <option value="劳务外包" ${row.staff_type === "劳务外包" ? "selected" : ""}>劳务外包</option>
                </select>
              </div>
              <div class="form-field"><label>日期</label><input type="date" data-qrow="${idx}" data-field="work_date" value="${esc(row.work_date)}" /></div>
              <div class="form-field"><label>工时（小时）</label><input type="number" step="0.5" data-qrow="${idx}" data-field="hours" value="${row.hours}" /></div>
              <div class="form-field"><label>人天单价（元/8h）</label><input type="number" step="50" data-qrow="${idx}" data-field="daily_rate" value="${row.daily_rate}" /></div>
              <div class="form-field"><label>工作内容</label><input data-qrow="${idx}" data-field="work_content" value="${esc(row.work_content)}" placeholder="当日核心交付内容" /></div>
              ${state.quickRows.length > 1 ? `<div class="quick-row-actions"><button type="button" class="btn btn-secondary btn-sm" data-del-qrow="${idx}">删行</button></div>` : ""}
            </div>`).join("")}
          </div>
          <button class="btn btn-primary" id="btn-submit-ts-batch">批量提交工时</button>
        </div>
      </section>

      <section class="data-panel" aria-label="工时审核与成本归集">
        <div class="data-panel-header">
          <div class="data-panel-title">工时审核与成本归集（共 ${allItems.length} 条 · 筛选命中 ${visibleItems.length} · 待审核 ${draftIds.length} · 异常 ${abnormalCount} · 待归集 ${unsettledApproved.length}）</div>
        </div>
        <div class="filter-panel filter-panel-flush">
          <div class="filter-grid">
            <div class="filter-field filter-field-wide">
              <label for="ts-project-filter">项目</label>
              <select id="ts-project-filter">
                <option value="">全部项目</option>
                ${state.projectsCache.map((x) => `<option value="${x.project.id}" ${tsProjectFilter === String(x.project.id) ? "selected" : ""}>[${esc(x.project.project_code || "未编号")}] ${esc(x.project.name)}</option>`).join("")}
              </select>
            </div>
            <div class="filter-field">
              <label for="ts-status-filter">审核状态</label>
              <select id="ts-status-filter">
                <option value="" ${tsStatusFilter === "" ? "selected" : ""}>全部状态 (${allItems.length})</option>
                <option value="草稿" ${tsStatusFilter === "草稿" ? "selected" : ""}>草稿 (${draftIds.length})</option>
                <option value="已审核" ${tsStatusFilter === "已审核" ? "selected" : ""}>已审核 (${allItems.filter((t) => t.review_status === "已审核").length})</option>
                <option value="异常" ${tsStatusFilter === "异常" ? "selected" : ""}>异常 (${abnormalCount})</option>
              </select>
            </div>
            <div class="filter-field filter-field-wide">
              <label for="ts-keyword-filter">关键词</label>
              <input id="ts-keyword-filter" value="${esc(tsKeyword)}" placeholder="搜索人员/项目/工作内容..." />
            </div>
          </div>
          <div class="filter-footer">
            <div class="filter-footer-actions">
              <button class="btn btn-success btn-sm" id="btn-approve-all-draft" ${draftIds.length === 0 ? "disabled" : ""}>一键审核全部草稿 (${draftIds.length})</button>
              <button class="btn btn-primary btn-sm" id="btn-settle-all-approved" ${unsettledApproved.length === 0 ? "disabled" : ""}>一键归集已审核工时入账 (${unsettledApproved.length})</button>
            </div>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table timesheet-table">
            <thead><tr><th>日期</th><th>项目</th><th>人员 / 类别</th><th>工时 / 单价</th><th>分摊快照</th><th>工作内容</th><th>状态</th><th>操作</th></tr></thead>
            <tbody>
              ${pageItems.length === 0 ? `<tr><td colspan="8"><div class="empty-state">当前筛选状态下无工时记录</div></td></tr>` :
                pageItems.map((t) => {
                  const isEditing = editingTsId === t.id;
                  const canEditOrDel = !t.settled_to_ledger && (t.review_status === "草稿" || t.review_status === "异常");
                  if (isEditing && canEditOrDel) {
                    return `<tr class="is-editing">
                      <td><input class="table-input" type="date" id="edit-ts-date" value="${esc(t.work_date)}" /></td>
                      <td><strong>${esc(t.project_name)}</strong><div class="muted">${esc(t.project_code)}</div></td>
                      <td>
                        <div class="table-input-stack">
                          <input class="table-input" type="text" id="edit-ts-emp" value="${esc(t.employee_name)}" />
                          <select class="table-input" id="edit-ts-type">
                            <option value="自有人员" ${t.staff_type !== "劳务外包" ? "selected" : ""}>自有人员</option>
                            <option value="劳务外包" ${t.staff_type === "劳务外包" ? "selected" : ""}>劳务外包</option>
                          </select>
                        </div>
                      </td>
                      <td>
                        <div class="table-input-stack">
                          <label class="table-input-unit"><input class="table-input" type="number" step="0.5" id="edit-ts-hours" value="${t.hours}" title="小时" /><span>h</span></label>
                          <input class="table-input" type="number" step="50" id="edit-ts-rate" value="${t.daily_rate}" title="人天单价" />
                        </div>
                      </td>
                      <td class="muted">保存后重算</td>
                      <td><input class="table-input" type="text" id="edit-ts-content" value="${esc(t.work_content)}" /></td>
                      <td><span class="badge ${t.review_status === "异常" ? "badge-红" : "badge-黄"}">${esc(t.review_status)}</span></td>
                      <td>
                        <div class="row-actions row-actions-wrap">
                          <button class="btn btn-primary btn-sm" data-ts-save="${t.id}">保存</button>
                          <button class="btn btn-ghost btn-sm" id="btn-ts-cancel-edit">取消</button>
                        </div>
                      </td>
                    </tr>`;
                  }
                  return `<tr>
                    <td>${esc(t.work_date)}</td>
                    <td><strong>${esc(t.project_name)}</strong><div class="muted">${esc(t.project_code)}</div></td>
                    <td>${esc(t.employee_name)}<div class="muted">${esc(t.staff_type || "自有人员")}</div></td>
                    <td>${t.hours}h<div class="muted">${t.daily_rate}元/天</div></td>
                    <td>${fmtFullMoney(t.allocated_cost)}</td>
                    <td>${esc(t.work_content)}</td>
                    <td><span class="badge ${t.review_status === "已审核" ? "badge-ok" : t.review_status === "异常" ? "badge-红" : "badge-黄"}">${esc(t.review_status)}</span></td>
                    <td>
                      <div class="row-actions row-actions-wrap">
                        ${t.review_status === "草稿" ? `
                          <button class="btn btn-success btn-sm" data-ts-review="${t.id}" data-rstatus="已审核">通过</button>
                          <button class="btn btn-secondary btn-sm" data-ts-review="${t.id}" data-rstatus="异常">异常</button>
                        ` : (t.review_status === "异常" ? `
                          <button class="btn btn-success btn-sm" data-ts-review="${t.id}" data-rstatus="已审核">重审通过</button>
                          <button class="btn btn-secondary btn-sm" data-ts-review="${t.id}" data-rstatus="草稿">退回草稿</button>
                        ` : (!t.settled_to_ledger ? `
                          <button class="btn btn-primary btn-sm" data-ts-settle-proj="${t.project_id}">归集入账</button>
                        ` : `<span class="muted">已归集入账</span>`))}
                        ${canEditOrDel ? `
                          <button class="btn btn-ghost btn-sm" data-ts-edit="${t.id}">编辑</button>
                          <button class="btn btn-danger btn-sm" data-ts-del="${t.id}" data-ts-desc="${esc(t.employee_name + ' ' + t.work_date + ' ' + t.hours + 'h')}">删</button>
                        ` : ""}
                      </div>
                    </td>
                  </tr>`;
                }).join("")}
            </tbody>
          </table>
        </div>
        ${totalPages > 1 ? `
          <div class="pagination">
            <span class="muted">第 ${tsPage} / ${totalPages} 页 · 每页 ${TS_PAGE_SIZE} 条</span>
            <div class="pagination-actions">
              <button type="button" class="btn btn-secondary btn-sm" id="btn-ts-prev" ${tsPage <= 1 ? "disabled" : ""}>上一页</button>
              <button type="button" class="btn btn-secondary btn-sm" id="btn-ts-next" ${tsPage >= totalPages ? "disabled" : ""}>下一页</button>
            </div>
          </div>
        ` : ""}
      </section>
    </div>
  `;

  el.querySelector("#btn-ts-goto-labor-grid")?.addEventListener("click", () => {
    if (cachedSwitchView) {
      cachedSwitchView("imports", null, { importsSubTab: "grid", importInitialSheet: "人工成本分摊", preserveReturn: true });
    }
  });
  el.querySelector("#btn-ts-goto-upload")?.addEventListener("click", () => {
    if (cachedSwitchView) {
      cachedSwitchView("imports", null, { importsSubTab: "upload", preserveReturn: true });
    }
  });

  el.querySelectorAll("[data-qrow]").forEach((inp) => {
    inp.addEventListener("change", () => {
      state.quickRows[Number(inp.dataset.qrow)][inp.dataset.field] = inp.value;
    });
  });

  el.querySelectorAll("[data-del-qrow]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.quickRows.splice(Number(btn.dataset.delQrow), 1);
      renderTimesheetView();
    });
  });

  document.getElementById("ts-project-filter").addEventListener("change", (e) => {
    tsProjectFilter = e.target.value;
    tsPage = 1;
    renderTimesheetView();
  });

  document.getElementById("ts-status-filter").addEventListener("change", (e) => {
    tsStatusFilter = e.target.value;
    tsPage = 1;
    renderTimesheetView();
  });

  document.getElementById("ts-keyword-filter").addEventListener("input", (e) => {
    tsKeyword = e.target.value;
    tsPage = 1;
    clearTimeout(tsSearchTimer);
    tsSearchTimer = setTimeout(() => renderTimesheetView(), 300);
  });

  const prevBtn = document.getElementById("btn-ts-prev");
  if (prevBtn) prevBtn.addEventListener("click", () => { tsPage = Math.max(1, tsPage - 1); renderTimesheetView(); });
  const nextBtn = document.getElementById("btn-ts-next");
  if (nextBtn) nextBtn.addEventListener("click", () => { tsPage = Math.min(totalPages, tsPage + 1); renderTimesheetView(); });

  document.getElementById("btn-add-ts-row").addEventListener("click", () => {
    state.quickRows.push({
      project_id: activeProjects[0] ? activeProjects[0].project.id : "",
      employee_name: "",
      staff_type: "自有人员",
      work_date: todayStr(),
      hours: 8,
      daily_rate: 1400,
      work_content: "",
    });
    renderTimesheetView();
  });

  document.getElementById("btn-submit-ts-batch").addEventListener("click", async () => {
    const payloadRows = state.quickRows.map((r, idx) => {
      const selEl = el.querySelector(`[data-qrow="${idx}"][data-field="project_id"]`);
      return {
        project_id: Number(selEl ? selEl.value : r.project_id),
        employee_name: r.employee_name || getOperator(),
        staff_type: r.staff_type || "自有人员",
        work_date: r.work_date,
        hours: Number(r.hours),
        daily_rate: Number(r.daily_rate),
        work_content: r.work_content || "日常交付实施",
      };
    });
    try {
      await api("/api/timesheets/batch", { method: "POST", body: JSON.stringify({ entries: payloadRows, operator: getOperator() }) });
      toast(`已批量提交 ${payloadRows.length} 条工时记录`);
      state.quickRows = [{ project_id: "", employee_name: "", staff_type: "自有人员", work_date: todayStr(), hours: 8, daily_rate: 1400, work_content: "" }];
      renderTimesheetView();
    } catch (err) { toast(err.message, "err"); }
  });

  document.getElementById("btn-approve-all-draft").addEventListener("click", async () => {
    if (!draftIds.length) return;
    const ok = await confirmAction({
      title: "确认批量审核工时",
      message: `即将把当前全部 ${draftIds.length} 条「草稿」工时标记为「已审核」。`,
      details: ["包含列表内所有待审核记录", "审核通过后方可参与月度人工成本归集"],
      confirmText: `确认通过 (${draftIds.length}条)`,
    });
    if (!ok) return;
    try {
      await api("/api/timesheets/review", {
        method: "POST",
        body: JSON.stringify({ entry_ids: draftIds, review_status: "已审核", reviewer: getOperator(), reason: "项目经理一键批量审核" }),
      });
      toast(`已一键审核通过 ${draftIds.length} 条工时`);
      renderTimesheetView();
    } catch (err) { toast(err.message, "err"); }
  });

  document.getElementById("btn-settle-all-approved").addEventListener("click", async () => {
    if (!unsettledProjectIds.length) return;
    const ok = await confirmAction({
      title: "确认批量归集人工成本入账",
      message: `即将把 ${unsettledProjectIds.length} 个项目的 ${unsettledApproved.length} 条已审核工时按「自有员工成本 / 劳务派遣成本」记入项目实际成本台账。`,
      details: ["操作在单事务内原子提交，失败将整体回滚", "入账后对应工时将标记为「已归集入账」"],
      confirmText: "确认归集入账",
    });
    if (!ok) return;
    try {
      await api("/api/timesheets/settle-batch", {
        method: "POST",
        body: JSON.stringify({ project_ids: unsettledProjectIds, operator: getOperator() }),
      });
      toast(`已将 ${unsettledProjectIds.length} 个项目的已审核工时归集入实际成本台账`);
      await refreshProjectsCache();
      invalidateAllCaches();
      renderTimesheetView();
    } catch (err) { toast(err.message, "err"); }
  });

  el.querySelectorAll("[data-ts-settle-proj]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        await api(`/api/projects/${btn.dataset.tsSettleProj}/timesheets/settle`, {
          method: "POST",
          body: JSON.stringify({ operator: getOperator() }),
        });
        toast("该项目已审核工时已归集入实际成本台账");
        await refreshProjectsCache();
        invalidateAllCaches();
        renderTimesheetView();
      } catch (err) { toast(err.message, "err"); }
    });
  });

  el.querySelectorAll("[data-ts-review]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        await api("/api/timesheets/review", {
          method: "POST",
          body: JSON.stringify({
            entry_ids: [Number(btn.dataset.tsReview)],
            review_status: btn.dataset.rstatus,
            reviewer: getOperator(),
            reason: `工时状态变更为 ${btn.dataset.rstatus}`,
          }),
        });
        toast(`工时状态已更新为「${btn.dataset.rstatus}」`);
        renderTimesheetView();
      } catch (err) { toast(err.message, "err"); }
    });
  });

  el.querySelectorAll("[data-ts-edit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      editingTsId = Number(btn.dataset.tsEdit);
      renderTimesheetView();
    });
  });

  const cancelEditBtn = document.getElementById("btn-ts-cancel-edit");
  if (cancelEditBtn) {
    cancelEditBtn.addEventListener("click", () => {
      editingTsId = null;
      renderTimesheetView();
    });
  }

  el.querySelectorAll("[data-ts-save]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.dataset.tsSave);
      try {
        await api(`/api/timesheets/${id}`, {
          method: "PUT",
          body: JSON.stringify({
            work_date: document.getElementById("edit-ts-date").value,
            employee_name: document.getElementById("edit-ts-emp").value,
            staff_type: document.getElementById("edit-ts-type").value,
            hours: Number(document.getElementById("edit-ts-hours").value),
            daily_rate: Number(document.getElementById("edit-ts-rate").value),
            work_content: document.getElementById("edit-ts-content").value,
            operator: getOperator(),
            reason: "行内编辑修改工时草稿",
          }),
        });
        editingTsId = null;
        toast("工时记录已更新并重新计算分摊金额");
        renderTimesheetView();
      } catch (err) { toast(err.message, "err"); }
    });
  });

  el.querySelectorAll("[data-ts-del]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.dataset.tsDel);
      const desc = btn.dataset.tsDesc || `工时 #${id}`;
      const ok = await confirmAction({
        title: "确认删除工时记录",
        message: `即将删除未入账工时「${desc}」。`,
        details: ["删除操作将写入审计日志", "已审核或已归集入账的工时受系统锁定保护"],
        confirmText: "确认删除",
        danger: true,
      });
      if (!ok) return;
      try {
        const q = new URLSearchParams({ operator: getOperator(), reason: `删除误录工时：${desc}` });
        await api(`/api/timesheets/${id}?${q.toString()}`, { method: "DELETE" });
        if (editingTsId === id) editingTsId = null;
        toast("工时记录已删除");
        renderTimesheetView();
      } catch (err) { toast(err.message, "err"); }
    });
  });
}
