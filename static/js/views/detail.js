/** 单项目体检：按三个经营问题视角组织（经营概况 / 变化复核 / 数据依据） */

import { selectWorkflow, state } from "../state.js?v=3.3.0-ontology";
import { alertBadge, api, confirmAction, esc, fmtMoney, getOperator, refreshProjectsCache, toast } from "../api.js?v=3.3.0-ontology";
import { openAnomalyDrawer } from "../anomaly_drawer.js?v=3.3.0-ontology";
import { projectVerdictParts } from "../project_summary.js?v=3.3.0-ontology";
import { renderLifecycleWorkspace } from "./detail/lifecycle.js?v=3.3.0-ontology";
import { renderAiDiagnosis } from "./detail/forecast_ai.js?v=3.3.0-ontology";
import { renderOverviewPerspective } from "./detail/overview.js?v=3.3.0-ontology";
import { renderChangesPerspective } from "./detail/changes.js?v=3.3.0-ontology";
import { renderEvidencePerspective } from "./detail/evidence.js?v=3.3.0-ontology";

function buildOpportunityInitHtml(p, bl) {
  if (p.status !== "商机筹备") return "";
  const reqFields = (state.meta.management_fields || []).filter((f) => {
    if (!f.is_active) return false;
    if (f.applicable_business_types.length && !f.applicable_business_types.includes(p.business_type)) return false;
    if (f.applicable_scale_levels.length && !f.applicable_scale_levels.includes(p.scale_level)) return false;
    return f.required_stage === "商机筹备" || f.required_stage === "已立项执行";
  });
  const existingCf = p.custom_fields || {};
  const cfHtml = reqFields.map((f) => {
    const cur = existingCf[f.field_key] ?? "";
    if (f.field_type === "select") {
      return `<div class="form-field"><label>${esc(f.label)}</label>
        <select data-init-cf="${esc(f.field_key)}">
          <option value="">请选择</option>
          ${(f.options || []).map((o) => `<option value="${esc(o)}" ${String(cur) === String(o) ? "selected" : ""}>${esc(o)}</option>`).join("")}
        </select></div>`;
    }
    const inpType = f.field_type === "number" ? "number" : f.field_type === "date" ? "date" : "text";
    return `<div class="form-field"><label>${esc(f.label)}</label>
      <input type="${inpType}" data-init-cf="${esc(f.field_key)}" value="${esc(cur)}" /></div>`;
  }).join("");

  return `
    <details class="data-panel detail-disclosure">
      <summary class="data-panel-title">商机转正式立项</summary>
      <div class="detail-panel-body">
      <form id="form-initiate-project" class="form-grid">
        <div class="form-field"><label>正式项目编号 <span class="text-red">*</span></label><input name="project_code" required value="${esc(p.project_code || "")}" placeholder="例如：XM-2026-099" /></div>
        ${cfHtml}
        ${!bl ? `
          <div class="form-field"><label>自有员工预算（元）</label><input name="ci_own_labor" type="number" value="${Math.round(p.contract_amount * 0.35)}" /></div>
          <div class="form-field"><label>外协服务预算（元）</label><input name="ci_subcontract" type="number" value="${Math.round(p.contract_amount * 0.2)}" /></div>
          <div class="form-field"><label>采购/租赁预算（元）</label><input name="ci_procurement" type="number" value="${Math.round(p.contract_amount * 0.2)}" /></div>
          <div class="form-field"><label>计划工期（天）</label><input name="planned_duration_days" type="number" value="120" /></div>
        ` : `<div class="form-field"><label>首版基线</label><input value="已存在 v${bl.version}" disabled /></div>`}
        <div class="form-field form-actions"><button class="btn btn-primary btn-sm" type="submit">保存基线并转为正式立项</button></div>
      </form>
      </div>
    </details>`;
}

export async function renderProjectDetail(switchView) {
  if (!state.projectsCache.length) await refreshProjectsCache();
  if (!state.selectedProjectId && state.projectsCache.length) {
    state.selectedProjectId = state.projectsCache[0].project.id;
  }
  if (!state.selectedProjectId) {
    document.getElementById("view-detail").innerHTML = `<div class="data-panel detail-panel-body">暂无项目数据，请先上传 Excel 经营台账。</div>`;
    return;
  }

  const projectId = state.selectedProjectId;
  const tab = state.detailTab;
  const [detail, forecastBundle] = await Promise.all([
    api("/api/projects/" + projectId),
    tab === "overview" ? api("/api/projects/" + projectId + "/forecast").catch(() => null) : null,
  ]);
  if (state.currentView !== "detail" || projectId !== state.selectedProjectId || tab !== state.detailTab) return;
  const p = detail.project;
  const m = detail.metrics;
  const bl = detail.current_baseline;
  const verdict = projectVerdictParts(detail);
  const el = document.getElementById("view-detail");

  el.innerHTML = `
    <div class="page-stack detail-page">
    <section class="project-verdict data-panel" aria-labelledby="project-verdict-title">
      <div class="verdict-head">
        <div class="verdict-headline">
          ${alertBadge(m.overall_alert_level)}
          <h2 id="project-verdict-title">${esc(verdict.headline)}</h2>
        </div>
        <div class="verdict-actions">
          <select id="detail-project-picker" aria-label="切换项目" title="${esc(p.name)}">
            ${state.projectsCache.map((x) => `<option value="${x.project.id}" ${x.project.id === p.id ? "selected" : ""}>[${esc(x.project.project_code || "未编号")}] ${esc(x.project.name)}</option>`).join("")}
          </select>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-detail-upload">上传 / 粘贴更新</button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-detail-diagnose">AI 一键诊断</button>
        </div>
      </div>
      <p class="verdict-support">${verdict.support.map((clause) => esc(clause)).join(" · ")}</p>
      <dl class="verdict-metrics">
        <div><dt>合同额</dt>
          <dd>${m.has_contract ? fmtMoney(m.contract_amount) : "待补"}</dd>
          <dd class="verdict-metric-sub">累计确收 ${fmtMoney(m.recognized_revenue)}</dd></div>
        <div><dt>预计毛利率</dt>
          <dd class="${m.margin_alert ? "text-red" : ""}">${m.estimated_margin_reliable ? m.estimated_margin_rate + "%" : "待评估"}</dd>
          <dd class="verdict-metric-sub">控制线 ${m.target_margin_rate}%</dd></div>
        <div><dt>满月逾期回款</dt>
          <dd class="${m.receivable.total_overdue_amount > 0 ? "text-red" : ""}">${m.receivable.assessment_status === "data_missing" ? "待评估" : fmtMoney(m.receivable.total_overdue_amount)}</dd>
          <dd class="verdict-metric-sub">净现金流 ${fmtMoney(m.net_cash_flow)}</dd></div>
        <div><dt>实际成本</dt>
          <dd>${fmtMoney(m.actual_cost)}</dd>
          <dd class="verdict-metric-sub">预计完工成本 ${m.eac_reliable ? fmtMoney(m.eac_cost) : "待评估"}</dd></div>
      </dl>
      <details class="detail-secondary">
        <summary>项目操作</summary>
        <div class="detail-secondary-actions">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-detail-anomaly">快览与风险跟踪</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-detail-impact">关联诊断</button>
          ${p.status === "已立项执行" ? '<button class="btn btn-secondary btn-sm" id="btn-detail-to-accept">进入验收</button>' : ""}
          ${p.status !== "商机筹备" ? `<button class="btn btn-secondary btn-sm" id="btn-detail-to-settle">${p.status === "验收中" ? "前往决算封口" : "决算复盘"}</button>` : ""}
          ${p.status === "商机筹备" ? '<button class="btn btn-danger btn-sm" id="btn-detail-delete-opp">删除商机</button>' : ""}
          ${["已立项执行", "验收中", "决算中"].includes(p.status) ? '<button class="btn btn-danger btn-sm" id="btn-detail-terminate">终止项目</button>' : ""}
        </div>
      </details>
    </section>

    ${buildOpportunityInitHtml(p, bl)}

    <section class="data-panel" id="card-lifecycle-rail"></section>

    <nav class="tabs">
      <button class="tab-btn ${state.detailTab === "overview" ? "active" : ""}" data-tab="overview">经营概况</button>
      <button class="tab-btn ${state.detailTab === "changes" ? "active" : ""}" data-tab="changes">变化复核 (${(detail.snapshots || []).length}期)</button>
      <button class="tab-btn ${state.detailTab === "evidence" ? "active" : ""}" data-tab="evidence">数据依据与明细</button>
    </nav>

    <div id="detail-tab-body" class="page-stack detail-workspace"></div>
    </div>
  `;

  bindDetailHeaderActions(el, p, bl, switchView);

  const body = document.getElementById("detail-tab-body");
  const reload = () => renderProjectDetail(switchView);
  const lifecycleCard = document.getElementById("card-lifecycle-rail");
  const openEvidenceSection = async (targetId) => {
    state.detailTab = "evidence";
    try {
      if (tab !== "evidence") await reload();
      if (state.currentView !== "detail" || projectId !== state.selectedProjectId) return;
      const target = document.getElementById(targetId);
      if (!target) return;
      for (let panel = target.closest("details"); panel; panel = panel.parentElement.closest("details")) {
        panel.open = true;
      }
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      const field = target.querySelector("input:not([type=hidden]), select, summary");
      field?.focus({ preventScroll: true });
    } catch (error) {
      toast(error.message, "err");
    }
  };
  const renderWorkflow = () => renderLifecycleWorkspace(lifecycleCard, detail, reload, switchView, openEvidenceSection);
  renderWorkflow();
  const jumpToLifecycleStage = (stageKey) => {
    if (!stageKey || !lifecycleCard) return;
    selectWorkflow(projectId, { activity: stageKey, view: "swimlane" });
    renderWorkflow();
    lifecycleCard.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  if (state.scrollToLifecycle) {
    state.scrollToLifecycle = false;
    lifecycleCard.querySelector("#lifecycle-stage-panel")?.scrollIntoView({ block: "start" });
  }
  if (state.detailTab === "overview") renderOverviewPerspective(body, detail, forecastBundle ? forecastBundle.forecast : null, reload, switchView, jumpToLifecycleStage);
  else if (state.detailTab === "changes") renderChangesPerspective(body, detail, reload);
  else renderEvidencePerspective(body, detail, bl, reload);
}

function bindDetailHeaderActions(el, p, bl, switchView) {
  document.getElementById("detail-project-picker").addEventListener("change", (e) => {
    state.selectedProjectId = Number(e.target.value);
    selectWorkflow(state.selectedProjectId);
    renderProjectDetail(switchView);
  });
  document.getElementById("btn-detail-upload").addEventListener("click", () => {
    state.importTargetProject = { id: p.id, project_code: p.project_code, name: p.name };
    switchView("imports");
  });
  document.getElementById("btn-detail-diagnose").addEventListener("click", async () => {
    if (state.detailTab !== "overview") {
      state.detailTab = "overview";
      await renderProjectDetail(switchView);
    }
    const triageBtn = document.getElementById("btn-run-ai-triage");
    if (triageBtn) {
      document.getElementById("card-trend-forecast")?.scrollIntoView({ behavior: "smooth", block: "start" });
      triageBtn.click();
    } else {
      renderAiDiagnosis(document.getElementById("ai-diagnosis"), p.id, document.getElementById("btn-detail-diagnose"));
    }
  });
  document.getElementById("btn-detail-impact").addEventListener("click", () => switchView("impact", p.id));
  document.getElementById("btn-detail-anomaly").addEventListener("click", () => openAnomalyDrawer(p.id));

  document.getElementById("btn-detail-to-accept")?.addEventListener("click", async () => {
    const ok = await confirmAction({
      title: "确认进入验收阶段",
      message: `即将把项目「${p.name}」从「${p.status}」推进至「验收中」。`,
      details: ["进入验收后，可前往「决算复盘」执行第 50 条决算封口"],
      confirmText: "确认进入验收",
    });
    if (!ok) return;
    try {
      await api(`/api/projects/${p.id}/transition`, {
        method: "POST",
        body: JSON.stringify({ target_status: "验收中", operator: getOperator(), reason: "项目完工进入验收阶段" }),
      });
      toast("项目状态已更新为「验收中」");
      await refreshProjectsCache();
      renderProjectDetail(switchView);
    } catch (err) { toast(err.message, "err"); }
  });

  document.getElementById("btn-detail-to-settle")?.addEventListener("click", () => switchView("settlement", p.id));

  document.getElementById("btn-detail-delete-opp")?.addEventListener("click", async () => {
    const ok = await confirmAction({
      title: "确认删除商机筹备项目",
      message: `即将永久删除尚未立项的商机项目「${p.name}」。`,
      details: ["仅允许删除无台账、无工时、无变更记录的商机项目", "删除快照将保留在系统审计日志中"],
      confirmText: "确认删除商机",
      danger: true,
    });
    if (!ok) return;
    try {
      const q = new URLSearchParams({ operator: getOperator(), reason: `删除误建商机：${p.name}` });
      await api(`/api/projects/${p.id}?${q.toString()}`, { method: "DELETE" });
      toast(`商机项目「${p.name}」已删除`);
      state.selectedProjectId = null;
      await refreshProjectsCache();
      switchView("projects");
    } catch (err) { toast(err.message, "err"); }
  });

  document.getElementById("btn-detail-terminate")?.addEventListener("click", async () => {
    const ok = await confirmAction({
      title: "确认终止项目",
      message: `即将把项目「${p.name}」状态变更为「已终止」。`,
      details: ["终止后将封口锁定成本、工时与变更录入", "历史台账与经营快照均完整留痕，不作物理删除"],
      confirmText: "确认终止项目",
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/api/projects/${p.id}/transition`, {
        method: "POST",
        body: JSON.stringify({ target_status: "已终止", operator: getOperator(), reason: "手工发起项目终止封口" }),
      });
      toast(`项目「${p.name}」已终止`);
      await refreshProjectsCache();
      renderProjectDetail(switchView);
    } catch (err) { toast(err.message, "err"); }
  });

  const formInit = document.getElementById("form-initiate-project");
  if (formInit) {
    formInit.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(formInit);
      const code = String(fd.get("project_code") || "").trim();
      const updatedCf = Object.assign({}, p.custom_fields || {});
      let hasCf = false;
      formInit.querySelectorAll("[data-init-cf]").forEach((inp) => {
        if (inp.value !== "") {
          updatedCf[inp.dataset.initCf] = inp.type === "number" ? Number(inp.value) : inp.value;
          hasCf = true;
        }
      });
      try {
        if (hasCf) {
          await api(`/api/projects/${p.id}/profile`, {
            method: "PUT",
            body: JSON.stringify({ custom_fields: updatedCf, operator: getOperator(), reason: "补充立项管理字段" }),
          });
        }
        if (!bl) {
          await api(`/api/projects/${p.id}/baselines`, {
            method: "POST",
            body: JSON.stringify({
              cost_items: {
                "自有员工成本": Number(fd.get("ci_own_labor") || 0),
                "外协服务费": Number(fd.get("ci_subcontract") || 0),
                "软硬件采购/租赁费": Number(fd.get("ci_procurement") || 0),
              },
              planned_duration_days: Number(fd.get("planned_duration_days") || 120),
              actual_elapsed_days: 0,
              etc_cost: 0,
              change_reason: "商机转正式立项首版基线 v1",
              operator: getOperator(),
            }),
          });
        }
        await api(`/api/projects/${p.id}/transition`, {
          method: "POST",
          body: JSON.stringify({
            target_status: "已立项执行",
            project_code: code,
            operator: getOperator(),
            reason: "商机筹备转为正式立项执行",
          }),
        });
        toast(`项目「${p.name}」已正式立项并进入执行阶段`);
        await refreshProjectsCache();
        renderProjectDetail(switchView);
      } catch (err) { toast(err.message, "err"); }
    });
  }

  el.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.detailTab = btn.dataset.tab;
      renderProjectDetail(switchView);
    });
  });
}
