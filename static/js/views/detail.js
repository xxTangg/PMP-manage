/** 项目体检工作区：统一承载单项目全生命周期（体检总览 / 卡点归因与凭据 / 风险整改跟踪 / 变化复核与台账 / 验收与决算） */

import { selectWorkflow, state } from "../state.js?v=3.3.0-ontology";
import { alertBadge, api, esc, fmtMoney, refreshProjectsCache, toast } from "../api.js?v=3.3.0-ontology";
import { projectVerdictParts } from "../project_summary.js?v=3.3.0-ontology";
import { renderLifecycleWorkspace } from "./detail/lifecycle.js?v=3.3.0-ontology";
import { renderAiDiagnosis } from "./detail/forecast_ai.js?v=3.3.0-ontology";
import { renderOverviewPerspective } from "./detail/overview.js?v=3.4.4-radar";
import { renderRectificationTab } from "./detail/rectification.js?v=3.3.0-ontology";
import { renderChangesPerspective } from "./detail/changes.js?v=3.3.0-ontology";
import { renderEvidencePerspective } from "./detail/evidence.js?v=3.3.0-ontology";
import { renderSettlementTab } from "./detail/settlement_tab.js?v=3.3.0-ontology";

const VALID_TABS = new Set(["overview", "attribution", "rectification", "changes", "settlement"]);

export async function renderProjectDetail(switchView) {
  if (!state.projectsCache.length) await refreshProjectsCache();
  if (!state.selectedProjectId && state.projectsCache.length) {
    state.selectedProjectId = state.projectsCache[0].project.id;
  }
  if (!state.selectedProjectId) {
    document.getElementById("view-detail").innerHTML = `<div class="data-panel detail-panel-body">暂无项目数据，请先点击右上角「更新经营数据」。</div>`;
    return;
  }

  if (!VALID_TABS.has(state.detailTab)) state.detailTab = "overview";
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

  const openRectCount = (detail.changes_and_risks || []).filter(
    (r) => r.record_type === "风险预警" && r.approval_status !== "已闭环"
  ).length;
  const issueCount = (detail.issue_chains || []).length;
  const snapCount = (detail.snapshots || []).length;

  el.innerHTML = `
    <div class="page-stack detail-page">
      <section class="project-verdict data-panel" aria-labelledby="project-verdict-title">
        <div class="verdict-head">
          <div class="verdict-headline">
            ${alertBadge(m.overall_alert_level)}
            <h2 id="project-verdict-title">${esc(verdict.headline)}</h2>
            <span class="badge ${p.status === "决算中" || p.status === "已关闭" ? "badge-sealed" : "badge-status"}">${esc(p.status)}</span>
          </div>
          <div class="verdict-actions">
            <select id="detail-project-picker" aria-label="切换项目" title="${esc(p.name)}">
              ${state.projectsCache.map((x) => `<option value="${x.project.id}" ${x.project.id === p.id ? "selected" : ""}>[${esc(x.project.project_code || "未编号")}] ${esc(x.project.name)}</option>`).join("")}
            </select>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-detail-upload">更新本项目数据</button>
            <button type="button" class="btn btn-primary btn-sm" id="btn-detail-diagnose">AI 诊断</button>
          </div>
        </div>
        <p class="verdict-support">${verdict.support.map((clause) => esc(clause)).join(" · ")}</p>
        <dl class="verdict-metrics">
          <div><dt>合同额</dt>
            <dd class="num">${m.has_contract ? fmtMoney(m.contract_amount) : "待补"}</dd>
            <dd class="verdict-metric-sub">累计确收 ${fmtMoney(m.recognized_revenue)}</dd></div>
          <div><dt>预计毛利率</dt>
            <dd class="num ${m.margin_alert ? "text-red" : ""}">${m.estimated_margin_reliable ? m.estimated_margin_rate + "%" : "待评估"}</dd>
            <dd class="verdict-metric-sub">控制线 ${m.target_margin_rate}%</dd></div>
          <div><dt>满月逾期回款</dt>
            <dd class="num ${m.receivable.total_overdue_amount > 0 ? "text-red" : ""}">${m.receivable.assessment_status === "data_missing" ? "待评估" : fmtMoney(m.receivable.total_overdue_amount)}</dd>
            <dd class="verdict-metric-sub">净现金流 ${fmtMoney(m.net_cash_flow)}</dd></div>
          <div><dt>实际成本</dt>
            <dd class="num">${fmtMoney(m.actual_cost)}</dd>
            <dd class="verdict-metric-sub">预计完工 ${m.eac_reliable ? fmtMoney(m.eac_cost) : "待评估"}</dd></div>
        </dl>
      </section>

      <nav class="tabs workspace-tabs" role="tablist" aria-label="项目工作区视图">
        <button type="button" class="tab-btn ${tab === "overview" ? "active" : ""}" role="tab" aria-selected="${tab === "overview"}" data-tab="overview">体检总览</button>
        <button type="button" class="tab-btn ${tab === "attribution" ? "active" : ""}" role="tab" aria-selected="${tab === "attribution"}" data-tab="attribution">
          卡点归因与凭据${issueCount ? ` <span class="tab-pill">${issueCount}</span>` : ""}
        </button>
        <button type="button" class="tab-btn ${tab === "rectification" ? "active" : ""}" role="tab" aria-selected="${tab === "rectification"}" data-tab="rectification">
          风险整改跟踪${openRectCount ? ` <span class="tab-pill tab-pill-warn">${openRectCount}</span>` : ""}
        </button>
        <button type="button" class="tab-btn ${tab === "changes" ? "active" : ""}" role="tab" aria-selected="${tab === "changes"}" data-tab="changes">
          变化复核与台账${snapCount ? ` <span class="tab-pill">${snapCount}期</span>` : ""}
        </button>
        <button type="button" class="tab-btn ${tab === "settlement" ? "active" : ""}" role="tab" aria-selected="${tab === "settlement"}" data-tab="settlement">
          ${p.status === "商机筹备" ? "商机转立项" : "验收与决算"}
        </button>
      </nav>

      <div id="detail-tab-body" class="page-stack detail-workspace"></div>
    </div>
  `;

  bindDetailHeaderActions(el, p, switchView);

  const body = document.getElementById("detail-tab-body");
  const reload = () => renderProjectDetail(switchView);

  const openEvidenceSection = async (targetId) => {
    state.detailEvidenceTargetId = targetId;
    if (state.detailTab !== "changes") {
      switchView("detail", projectId, { detailTab: "changes", preserveReturn: true });
      return;
    }
    scrollToEvidenceTarget(targetId);
  };

  const jumpToLifecycleStage = (stageKey) => {
    if (!stageKey) return;
    selectWorkflow(projectId, { activity: stageKey, view: "swimlane" });
    switchView("detail", projectId, { detailTab: "attribution", preserveReturn: true });
  };

  if (tab === "overview") {
    renderOverviewPerspective(body, detail, forecastBundle ? forecastBundle.forecast : null, reload, switchView, jumpToLifecycleStage);
  } else if (tab === "attribution") {
    body.innerHTML = `<section class="data-panel" id="card-lifecycle-rail"></section>`;
    const lifecycleCard = document.getElementById("card-lifecycle-rail");
    renderLifecycleWorkspace(lifecycleCard, detail, reload, switchView, openEvidenceSection);
    if (state.scrollToLifecycle) {
      state.scrollToLifecycle = false;
      lifecycleCard.querySelector("#lifecycle-stage-panel")?.scrollIntoView({ block: "start" });
    }
  } else if (tab === "rectification") {
    renderRectificationTab(body, detail, reload);
  } else if (tab === "changes") {
    body.innerHTML = `
      <div id="detail-changes-slot" class="page-stack"></div>
      <div id="detail-evidence-slot" class="page-stack"></div>
    `;
    renderChangesPerspective(document.getElementById("detail-changes-slot"), detail, reload);
    renderEvidencePerspective(document.getElementById("detail-evidence-slot"), detail, bl, reload);
    if (state.detailEvidenceTargetId) {
      const targetId = state.detailEvidenceTargetId;
      state.detailEvidenceTargetId = null;
      requestAnimationFrame(() => scrollToEvidenceTarget(targetId));
    }
  } else if (tab === "settlement") {
    renderSettlementTab(body, detail, bl, reload, switchView);
  }
}

function scrollToEvidenceTarget(targetId) {
  const target = document.getElementById(targetId);
  if (!target) return;
  for (let panel = target.closest("details"); panel; panel = panel.parentElement?.closest("details")) {
    panel.open = true;
  }
  target.scrollIntoView({ behavior: "smooth", block: "center" });
  const field = target.querySelector("input:not([type=hidden]), select, summary");
  field?.focus({ preventScroll: true });
}

function bindDetailHeaderActions(el, p, switchView) {
  document.getElementById("detail-project-picker")?.addEventListener("change", (e) => {
    const nextPid = Number(e.target.value);
    selectWorkflow(nextPid);
    switchView("detail", nextPid, { detailTab: state.detailTab, preserveReturn: true });
  });

  document.getElementById("btn-detail-upload")?.addEventListener("click", () => {
    state.importTargetProject = { id: p.id, project_code: p.project_code, name: p.name };
    switchView("imports", p.id, {
      importsSubTab: "grid",
      fromView: "detail",
      fromProjectId: p.id,
      fromDetailTab: state.detailTab,
      fromLabel: `「${p.name}」`,
    });
  });

  document.getElementById("btn-detail-diagnose")?.addEventListener("click", async () => {
    if (state.detailTab !== "overview") {
      state.detailTriggerTriage = true;
      switchView("detail", p.id, { detailTab: "overview", preserveReturn: true });
      return;
    }
    const triageBtn = document.getElementById("btn-run-ai-triage");
    if (triageBtn) {
      document.getElementById("card-trend-forecast")?.scrollIntoView({ behavior: "smooth", block: "start" });
      triageBtn.click();
    } else {
      renderAiDiagnosis(document.getElementById("ai-diagnosis"), p.id, document.getElementById("btn-detail-diagnose"));
    }
  });

  el.querySelectorAll(".tab-btn[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextTab = btn.dataset.tab;
      if (nextTab === state.detailTab) return;
      switchView("detail", p.id, { detailTab: nextTab, preserveReturn: true });
    });
  });
}
