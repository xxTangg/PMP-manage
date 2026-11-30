/** 视图 5：决算与复盘归档页 */

import { state } from "../state.js";
import { api, esc, fmtMoney, getOperator, refreshProjectsCache, toast } from "../api.js";

export async function renderSettlementView() {
  await refreshProjectsCache();
  const candidates = state.projectsCache.filter((x) => x.project.status !== "商机筹备");
  if (!state.selectedProjectId || !candidates.some((x) => x.project.id === state.selectedProjectId)) {
    const prefer = candidates.find((x) => x.project.status === "决算中") || candidates[0];
    state.selectedProjectId = prefer ? prefer.project.id : null;
  }
  if (!state.selectedProjectId) {
    document.getElementById("view-settlement").innerHTML = `<div class="card">暂无已立项项目。</div>`;
    return;
  }

  const detail = await api("/api/projects/" + state.selectedProjectId);
  const p = detail.project;
  const m = detail.metrics;
  const s = detail.settlement;
  const el = document.getElementById("view-settlement");

  el.innerHTML = `
    <div class="card" style="padding:12px 16px;">
      <div class="filter-bar" style="margin-bottom:0; justify-content:space-between;">
        <div style="display:flex; gap:10px; align-items:center;">
          <strong>选择决算项目：</strong>
          <select id="settlement-project-picker" style="min-width:300px;">
            ${candidates.map((x) => `<option value="${x.project.id}" ${x.project.id === p.id ? "selected" : ""}>[${esc(x.project.project_code)}] ${esc(x.project.name)} (${esc(x.project.status)})</option>`).join("")}
          </select>
          <span class="badge ${p.status === "决算中" || p.status === "已关闭" ? "badge-sealed" : "badge-status"}">${esc(p.status)}</span>
        </div>
        <div style="display:flex; gap:8px;">
          ${(p.status === "已立项执行" || p.status === "验收中") ? `<button class="btn btn-danger btn-sm" id="btn-seal-settlement">进入决算封口</button>` : ""}
          ${p.status === "决算中" ? `<button class="btn btn-primary btn-sm" id="btn-close-project">执行项目关闭（校验规则 5）</button>` : ""}
        </div>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card info"><div class="kpi-label">合同金额 / 已确认收入</div><div class="kpi-value">${fmtMoney(m.contract_amount)}</div><div class="kpi-sub">已确认收入 ${fmtMoney(m.recognized_revenue)}</div></div>
      <div class="kpi-card"><div class="kpi-label">累计实际成本</div><div class="kpi-value">${fmtMoney(m.actual_cost)}</div><div class="kpi-sub">目标成本 ${fmtMoney(m.target_cost)}</div></div>
      <div class="kpi-card ${m.uncollected_amount > 0 ? "warn" : "ok"}"><div class="kpi-label">已回款 / 未收余额</div><div class="kpi-value">${fmtMoney(m.received_amount)}</div><div class="kpi-sub">未收余额 ${fmtMoney(m.uncollected_amount)}（回款率 ${m.collection_rate_pct}%）</div></div>
      <div class="kpi-card ok"><div class="kpi-label">决算利润 / 决算毛利率</div><div class="kpi-value">${fmtMoney(s.final_profit)}</div><div class="kpi-sub">决算毛利率 ${s.final_margin_rate}%</div></div>
    </div>

    <div class="card">
      <div class="card-header"><h3>验收、决算核算与归档清单</h3></div>
      <form id="form-settlement">
        <div class="form-grid">
          <div class="form-field"><label>预验收状态</label>
            <select name="pre_acceptance_status">${["未开始", "待整改", "已通过"].map((v) => `<option value="${v}" ${s.pre_acceptance_status === v ? "selected" : ""}>${v}</option>`).join("")}</select>
          </div>
          <div class="form-field"><label>正式验收状态</label>
            <select name="final_acceptance_status">${["未开始", "待整改", "已通过"].map((v) => `<option value="${v}" ${s.final_acceptance_status === v ? "selected" : ""}>${v}</option>`).join("")}</select>
          </div>
          <div class="form-field"><label>决算核算状态</label>
            <select name="settlement_status">${["未开始", "核算中", "已完成"].map((v) => `<option value="${v}" ${s.settlement_status === v ? "selected" : ""}>${v}</option>`).join("")}</select>
          </div>
          <div class="form-field"><label>决算最终收入（元）</label><input name="final_revenue" type="number" step="0.01" value="${s.final_revenue || m.recognized_revenue || m.contract_amount}" /></div>
          <div class="form-field"><label>决算最终成本（元）</label><input name="final_cost" type="number" step="0.01" value="${s.final_cost || m.actual_cost}" /></div>
          <div class="form-field" style="justify-content:center;"><label><input type="checkbox" name="receivable_cleared" ${s.receivable_cleared ? "checked" : ""} /> 确认回款已结清</label></div>
        </div>

        <h4 style="margin:16px 0 6px;">归档清单勾选（需全部勾选方可正常关闭）</h4>
        <div class="checklist-grid">
          ${s.archive_checklist.map((item, idx) => `<label class="check-item"><input type="checkbox" data-arch-idx="${idx}" ${item.checked ? "checked" : ""} /><span>${esc(item.label)}</span></label>`).join("")}
        </div>

        <div class="form-field" style="margin-bottom:12px;">
          <label>项目复盘要点</label>
          <textarea name="retrospective_notes" rows="3" placeholder="记录经验教训、成本控制复盘与后续可复用资产">${esc(s.retrospective_notes)}</textarea>
        </div>

        <div class="sub-panel">
          <h4>异常关闭专项 / 高阶审批通道（仅在未完全满足正常关闭条件时使用）</h4>
          <div class="form-grid">
            <div class="form-field" style="justify-content:center;"><label><input type="checkbox" name="abnormal_close_approved" ${s.abnormal_close_approved ? "checked" : ""} /> 已获公司高阶专项异常关闭审批</label></div>
            <div class="form-field"><label>异常关闭审批依据</label><input name="abnormal_close_reason" value="${esc(s.abnormal_close_reason)}" placeholder="例如：经总经理办公会纪要批准转法务追偿并异常关闭" /></div>
          </div>
        </div>

        <div style="margin-top:14px;"><button class="btn btn-primary" type="submit">保存决算与归档记录</button></div>
      </form>
    </div>
  `;

  document.getElementById("settlement-project-picker").addEventListener("change", (e) => {
    state.selectedProjectId = Number(e.target.value);
    renderSettlementView();
  });

  const sealBtn = document.getElementById("btn-seal-settlement");
  if (sealBtn) {
    sealBtn.addEventListener("click", async () => {
      try {
        await api(`/api/projects/${p.id}/transition`, { method: "POST", body: JSON.stringify({ target_status: "决算中", operator: getOperator(), reason: "进入决算封口" }) });
        toast("项目已进入「决算中」封口状态");
        renderSettlementView();
      } catch (err) { toast(err.message, "err"); }
    });
  }

  const closeBtn = document.getElementById("btn-close-project");
  if (closeBtn) {
    closeBtn.addEventListener("click", async () => {
      try {
        await api(`/api/projects/${p.id}/transition`, { method: "POST", body: JSON.stringify({ target_status: "已关闭", operator: getOperator(), reason: "完成决算复盘与归档封口关闭" }) });
        toast("项目已正式关闭并完成封口归档");
        renderSettlementView();
      } catch (err) { toast(err.message, "err"); }
    });
  }

  document.getElementById("form-settlement").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const updatedChecklist = s.archive_checklist.map((item, idx) => {
      const cb = el.querySelector(`[data-arch-idx="${idx}"]`);
      return Object.assign({}, item, { checked: Boolean(cb && cb.checked) });
    });
    try {
      await api(`/api/projects/${p.id}/settlement`, {
        method: "PUT",
        body: JSON.stringify({
          pre_acceptance_status: fd.get("pre_acceptance_status"),
          final_acceptance_status: fd.get("final_acceptance_status"),
          settlement_status: fd.get("settlement_status"),
          final_revenue: Number(fd.get("final_revenue")),
          final_cost: Number(fd.get("final_cost")),
          receivable_cleared: Boolean(fd.get("receivable_cleared")),
          archive_checklist: updatedChecklist,
          retrospective_notes: fd.get("retrospective_notes"),
          abnormal_close_approved: Boolean(fd.get("abnormal_close_approved")),
          abnormal_close_reason: fd.get("abnormal_close_reason"),
          operator: getOperator(),
        }),
      });
      toast("决算核算与归档清单已保存");
      renderSettlementView();
    } catch (err) { toast(err.message, "err"); }
  });
}
