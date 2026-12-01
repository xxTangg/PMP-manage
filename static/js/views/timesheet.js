/** 视图 4：“一日一填报”快捷工时页（附件 9/12：区分自有人员与劳务外包 + 审核 + 一键归集入账） */

import { state, todayStr } from "../state.js?v=2.3.0";
import { api, esc, fmtFullMoney, getOperator, refreshProjectsCache, toast } from "../api.js?v=2.3.0";

export async function renderTimesheetView() {
  await refreshProjectsCache();
  const activeProjects = state.projectsCache.filter(
    (x) => x.project.status === "已立项执行" || x.project.status === "验收中"
  );
  const tsRes = await api("/api/timesheets");
  const draftIds = tsRes.items.filter((t) => t.review_status === "草稿").map((t) => t.id);
  const unsettledApproved = tsRes.items.filter((t) => t.review_status === "已审核" && !t.settled_to_ledger);
  const unsettledProjectIds = [...new Set(unsettledApproved.map((t) => t.project_id))];
  const el = document.getElementById("view-timesheet");

  el.innerHTML = `
    <div class="banner banner-blue">
      <span>第 31/32 条节点提醒：分支机构每月 3 日前上报上月工时 → 项目管理部与经营管理部双签《自有/劳务外包人工成本分摊表》→ 次月 12 日内交财资部入账。</span>
    </div>

    <div class="card">
      <div class="card-header">
        <h3>一日一填报 — 极简批量提交</h3>
        <button class="btn btn-secondary btn-sm" id="btn-add-ts-row">+ 增加一行</button>
      </div>
      <div id="ts-quick-rows">
        ${state.quickRows.map((row, idx) => `<div class="form-grid" style="margin-bottom:10px; align-items:end; border-bottom:1px dashed var(--border); padding-bottom:10px;">
          <div class="form-field">
            <label>项目（仅显示已立项在建项目）</label>
            <select data-qrow="${idx}" data-field="project_id">
              ${activeProjects.map((x) => {
                const sel = String(row.project_id) === String(x.project.id) || (!row.project_id && activeProjects[0] === x) ? "selected" : "";
                return `<option value="${x.project.id}" ${sel}>[${esc(x.project.project_code)}] ${esc(x.project.name)}</option>`;
              }).join("")}
            </select>
          </div>
          <div class="form-field"><label>人员</label><input data-qrow="${idx}" data-field="employee_name" value="${esc(row.employee_name)}" /></div>
          <div class="form-field"><label>人员类别（附件9）</label>
            <select data-qrow="${idx}" data-field="staff_type">
              <option value="自有人员" ${row.staff_type !== "劳务外包" ? "selected" : ""}>自有人员</option>
              <option value="劳务外包" ${row.staff_type === "劳务外包" ? "selected" : ""}>劳务外包</option>
            </select>
          </div>
          <div class="form-field"><label>日期</label><input type="date" data-qrow="${idx}" data-field="work_date" value="${esc(row.work_date)}" /></div>
          <div class="form-field"><label>工时（小时）</label><input type="number" step="0.5" data-qrow="${idx}" data-field="hours" value="${row.hours}" /></div>
          <div class="form-field"><label>人天单价（元）</label><input type="number" step="50" data-qrow="${idx}" data-field="daily_rate" value="${row.daily_rate}" /></div>
          <div class="form-field"><label>工作内容</label><input data-qrow="${idx}" data-field="work_content" value="${esc(row.work_content)}" placeholder="当日核心交付内容" /></div>
        </div>`).join("")}
      </div>
      <button class="btn btn-primary" id="btn-submit-ts-batch">批量提交工时</button>
    </div>

    <div class="card">
      <div class="card-header">
        <h3>工时审核与成本归集（共 ${tsRes.items.length} 条，待审核 ${draftIds.length} 条，待归集 ${unsettledApproved.length} 条）</h3>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="btn btn-success btn-sm" id="btn-approve-all-draft" ${draftIds.length === 0 ? "disabled" : ""}>一键审核全部草稿 (${draftIds.length})</button>
          <button class="btn btn-primary btn-sm" id="btn-settle-all-approved" ${unsettledApproved.length === 0 ? "disabled" : ""}>一键归集已审核工时入账 (${unsettledApproved.length})</button>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>日期</th><th>项目</th><th>人员 / 类别</th><th>工时</th><th>分摊快照</th><th>工作内容</th><th>状态</th><th>操作</th></tr></thead>
          <tbody>
            ${tsRes.items.map((t) => `<tr>
              <td>${esc(t.work_date)}</td>
              <td><strong>${esc(t.project_name)}</strong><div class="muted">${esc(t.project_code)}</div></td>
              <td>${esc(t.employee_name)}<div class="muted">${esc(t.staff_type || "自有人员")}</div></td>
              <td>${t.hours}h</td><td>${fmtFullMoney(t.allocated_cost)}</td>
              <td>${esc(t.work_content)}</td>
              <td><span class="badge ${t.review_status === "已审核" ? "badge-ok" : t.review_status === "异常" ? "badge-红" : "badge-黄"}">${esc(t.review_status)}</span></td>
              <td>
                ${t.review_status === "草稿" ? `
                  <button class="btn btn-success btn-sm" data-ts-review="${t.id}" data-rstatus="已审核">通过</button>
                  <button class="btn btn-secondary btn-sm" data-ts-review="${t.id}" data-rstatus="异常">标记异常</button>
                ` : (t.review_status === "已审核" && !t.settled_to_ledger ? `
                  <button class="btn btn-primary btn-sm" data-ts-settle-proj="${t.project_id}">归集入账</button>
                ` : `<span class="muted">${t.settled_to_ledger ? "已归集入账" : "异常待核查"}</span>`)}
              </td>
            </tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  el.querySelectorAll("[data-qrow]").forEach((inp) => {
    inp.addEventListener("change", () => {
      state.quickRows[Number(inp.dataset.qrow)][inp.dataset.field] = inp.value;
    });
  });

  document.getElementById("btn-add-ts-row").addEventListener("click", () => {
    state.quickRows.push({
      project_id: activeProjects[0] ? activeProjects[0].project.id : "",
      employee_name: "林晓峰",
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
        employee_name: r.employee_name,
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
      state.quickRows = [{ project_id: "", employee_name: "林晓峰", staff_type: "自有人员", work_date: todayStr(), hours: 8, daily_rate: 1400, work_content: "" }];
      renderTimesheetView();
    } catch (err) { toast(err.message, "err"); }
  });

  document.getElementById("btn-approve-all-draft").addEventListener("click", async () => {
    if (!draftIds.length) return;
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
    try {
      for (const pid of unsettledProjectIds) {
        await api(`/api/projects/${pid}/timesheets/settle`, {
          method: "POST",
          body: JSON.stringify({ operator: getOperator() }),
        });
      }
      toast(`已将 ${unsettledProjectIds.length} 个项目的已审核工时归集入实际成本台账`);
      await refreshProjectsCache();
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
        renderTimesheetView();
      } catch (err) { toast(err.message, "err"); }
    });
  });

  el.querySelectorAll("[data-ts-review]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        await api("/api/timesheets/review", {
          method: "POST",
          body: JSON.stringify({ entry_ids: [Number(btn.dataset.tsReview)], review_status: btn.dataset.rstatus, reviewer: getOperator() }),
        });
        toast("工时审核状态已更新");
        renderTimesheetView();
      } catch (err) { toast(err.message, "err"); }
    });
  });
}
