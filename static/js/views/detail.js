/** 单项目工作区：固定 5 个 ERP 页签（项目概况 / 经营账 / 流程与进度 / 问题与整改 / 验收与决算） */

import { invalidateAllCaches, selectWorkflow, state } from "../state.js?v=3.9.0-pmap";
import { alertBadge, api, esc, fmtMoney, refreshProjectsCache } from "../api.js?v=3.9.0-pmap";
import { projectVerdictParts } from "../project_summary.js?v=3.9.0-pmap";
import { openVizDrawer } from "../viz_drawer.js?v=3.9.0-pmap";
import { renderOverviewPerspective } from "./detail/overview.js?v=3.9.0-pmap";
import { renderLedgerTab } from "./detail/ledger_tab.js?v=3.9.0-pmap";
import { renderProcessTab } from "./detail/process_tab.js?v=3.9.9-rf";
import { renderProjectCasesTab } from "./cases.js?v=3.9.0-pmap";
import { renderSettlementTab } from "./detail/settlement_tab.js?v=3.9.0-pmap";
import { renderChangesPerspective } from "./detail/changes.js?v=3.9.0-pmap";
import { renderEvidencePerspective } from "./detail/evidence.js?v=3.9.0-pmap";
import { renderAiDiagnosis } from "./detail/forecast_ai.js?v=3.9.0-pmap";
import { renderAiAnalysisTab } from "./detail/ai_analysis_tab.js?v=3.10.0-ai";

const PROJECT_TABS = [
  { key: "overview", label: "项目概况" },
  { key: "ledger", label: "经营账" },
  { key: "process", label: "流程与进度" },
  { key: "issues", label: "问题与整改" },
  { key: "settlement", label: "验收与决算" },
  { key: "ai_analysis", label: "深度分析" },
];
const VALID_TABS = new Set(PROJECT_TABS.map((t) => t.key));

export async function renderProjectDetail(switchView) {
  if (!state.projectsCache.length) await refreshProjectsCache();
  if (!state.selectedProjectId && state.projectsCache.length) {
    state.selectedProjectId = state.projectsCache[0].project.id;
  }
  if (!state.selectedProjectId) {
    document.getElementById("view-detail").innerHTML = `<div class="data-panel detail-panel-body">暂无项目数据，请先进入「数据中心」导入。</div>`;
    return;
  }

  if (!VALID_TABS.has(state.detailTab)) state.detailTab = "overview";
  const projectId = state.selectedProjectId;
  const tab = state.detailTab;

  const asOfQuery = state.asOfDate ? `?as_of=${encodeURIComponent(state.asOfDate)}` : "";
  const caseAsOfQuery = state.asOfDate ? `&as_of=${encodeURIComponent(state.asOfDate)}` : "";
  const [detail, casesResp, forecastBundle, asOfResp] = await Promise.all([
    api(`/api/projects/${projectId}${asOfQuery}`),
    api(`/api/cases?project_id=${projectId}${caseAsOfQuery}`).catch(() => ({ counts: { active: 0 }, items: [] })),
    tab === "overview" ? api("/api/projects/" + projectId + "/forecast").catch(() => null) : null,
    api("/api/as-of-dates").catch(() => ({ dates: [] })),
  ]);
  state.availableAsOfDates = asOfResp.dates || state.availableAsOfDates || [];
  if (state.currentView !== "detail" || projectId !== state.selectedProjectId || tab !== state.detailTab) return;

  const p = detail.project;
  const m = detail.metrics || {};
  const bl = detail.current_baseline;
  const verdict = projectVerdictParts(detail);
  const curStage = detail.process_lifecycle?.current_stage;
  const curStageText = curStage ? `${curStage.key} ${curStage.name}` : "—";
  const activeCasesCount = casesResp?.counts?.active || 0;
  const el = document.getElementById("view-detail");

  el.innerHTML = `
    <div class="page-stack detail-page">
      <section class="erp-doc-header" aria-labelledby="project-verdict-title">
        <div class="erp-doc-bar">
          <div class="erp-doc-title-row">
            <span class="erp-doc-code">${esc(p.project_code || "待编号")}</span>
            <h2 id="project-verdict-title">${esc(p.name)}</h2>
            ${alertBadge(m.overall_alert_level)}
            <span class="badge ${p.status === "决算中" || p.status === "已关闭" ? "badge-sealed" : "badge-status"}">${esc(p.status)}</span>
          </div>
          <div class="verdict-actions">
            <select id="detail-project-picker" aria-label="切换项目" title="${esc(p.name)}">
              ${state.projectsCache.map((x) => `<option value="${x.project.id}" ${x.project.id === p.id ? "selected" : ""}>[${esc(x.project.project_code || "未编号")}] ${esc(x.project.name)}</option>`).join("")}
            </select>
            <select id="detail-asof-select" class="compact-select" aria-label="统计截止日">
              <option value="" ${!state.asOfDate ? "selected" : ""}>最新 (${esc(m.as_of_date || p.data_as_of || "今日")})</option>
              ${(state.availableAsOfDates || []).slice(0, 15).map((d) => `<option value="${esc(d)}" ${d === state.asOfDate ? "selected" : ""}>截止 ${esc(d)}</option>`).join("")}
            </select>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-detail-archive">项目主档与原始留痕</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-detail-upload">数据全景与补录</button>
            <button type="button" class="btn btn-primary btn-sm" id="btn-detail-diagnose">智能诊断</button>
          </div>
        </div>
        <dl class="erp-meta-grid">
          <div class="erp-meta-cell"><dt>甲方单位</dt><dd title="${esc(p.customer_name || "—")}">${esc(p.customer_name || "—")}</dd></div>
          <div class="erp-meta-cell"><dt>项目经理</dt><dd>${esc(p.project_manager || "—")}</dd></div>
          <div class="erp-meta-cell"><dt>所属分支</dt><dd>${esc(p.branch || "—")}</dd></div>
          <div class="erp-meta-cell"><dt>当前阶段</dt><dd title="${esc(curStageText)}">${esc(curStageText)}</dd></div>
        </dl>
        <div class="erp-verdict-line">
          <span><strong>经营结论：</strong>${esc(verdict.headline)}${verdict.support.length ? ` — ${verdict.support.map((clause) => esc(clause)).join("；")}` : ""}</span>
          <span class="muted" style="font-size:12px;">数据截至 ${esc(m.as_of_date || p.data_as_of || "最新")}${detail.historical_restoration?.is_historical_query ? `（历史还原：已排除 ${detail.historical_restoration.excluded_future_ledger_count} 笔未来流水）` : ""}</span>
        </div>

        <!-- 固定 5 个单项目 ERP 页签 -->
        <nav class="erp-proj-tabs" role="tablist" aria-label="单项目功能页签">
          ${PROJECT_TABS.map((t) => {
            const label = t.key === "settlement" && p.status === "商机筹备" ? "商机转立项" : t.label;
            const badge =
              t.key === "issues" && activeCasesCount > 0
                ? `<span class="erp-tab-count is-danger">${activeCasesCount}</span>`
                : "";
            return `<button type="button" role="tab" class="erp-proj-tab ${tab === t.key ? "is-active" : ""}" data-proj-tab="${t.key}" aria-selected="${tab === t.key}">${label}${badge}</button>`;
          }).join("")}
        </nav>
      </section>

      <div id="detail-tab-body" class="page-stack detail-workspace"></div>
    </div>
  `;

  const reload = async () => {
    await refreshProjectsCache();
    invalidateAllCaches();
    return renderProjectDetail(switchView);
  };

  bindDetailHeaderActions(p, detail, bl, switchView, reload);

  const body = document.getElementById("detail-tab-body");
  const openJumpStage = (stageKey) => {
    if (stageKey) selectWorkflow(projectId, { activity: stageKey, view: "swimlane" });
    switchView("detail", projectId, { detailTab: "process", preserveReturn: true });
  };

  const openCrudDrawer = (focusSection = "all") => openArchiveDrawer(detail, bl, reload, focusSection);

  if (tab === "overview") {
    renderOverviewPerspective(body, detail, forecastBundle ? forecastBundle.forecast : null, casesResp?.items || [], reload, switchView);
  } else if (tab === "ledger") {
    renderLedgerTab(body, detail, reload, switchView, openJumpStage, openCrudDrawer);
  } else if (tab === "process") {
    renderProcessTab(body, detail, reload, switchView, () => openArchiveDrawer(detail, bl, reload, "all"));
  } else if (tab === "issues") {
    await renderProjectCasesTab(body, detail, reload, switchView, openCrudDrawer);
  } else if (tab === "settlement") {
    renderSettlementTab(body, detail, bl, reload, switchView);
  } else if (tab === "ai_analysis") {
    renderAiAnalysisTab(body, detail, switchView);
  }
}

function openArchiveDrawer(detail, bl, reload, focusSection = "all") {
  const subtitleMap = {
    all: `${detail.project.project_code || "待编号"} · 变化台账、合同与原始凭据`,
    ledger: `${detail.project.project_code || "待编号"} · 单项目收支流水与 ETC 补录`,
    invoice: `${detail.project.project_code || "待编号"} · 发票流转卡点登记与追踪`,
    change: `${detail.project.project_code || "待编号"} · 附件 10 变更审批登记`,
    clue: `${detail.project.project_code || "待编号"} · 会议纪要与文本线索抽取`,
    profile: `${detail.project.project_code || "待编号"} · 项目主档与专项管理字段`,
  };
  openVizDrawer({
    title: `项目档案：${detail.project.name}`,
    subtitle: subtitleMap[focusSection] || subtitleMap.all,
    badgeHtml: `<span class="badge badge-status">${focusSection === "all" ? "档案与留痕" : "原地维护"}</span>`,
    bodyHtml: `
      ${focusSection === "all" ? `<div id="archive-changes-slot" class="page-stack"></div>` : ""}
      <div id="archive-evidence-slot" class="page-stack" style="${focusSection === "all" ? "margin-top:12px;" : ""}"></div>
    `,
    onBind: (drawerBody) => {
      if (focusSection === "all") {
        renderChangesPerspective(drawerBody.querySelector("#archive-changes-slot"), detail, reload);
      }
      renderEvidencePerspective(drawerBody.querySelector("#archive-evidence-slot"), detail, bl, reload, focusSection);
    },
  });
}

function bindDetailHeaderActions(p, detail, bl, switchView, reload) {
  document.querySelectorAll("[data-proj-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      switchView("detail", p.id, { detailTab: btn.dataset.projTab, preserveReturn: true });
    });
  });

  document.getElementById("detail-project-picker")?.addEventListener("change", (e) => {
    const nextPid = Number(e.target.value);
    selectWorkflow(nextPid);
    switchView("detail", nextPid, { detailTab: state.detailTab, preserveReturn: true });
  });

  document.getElementById("detail-asof-select")?.addEventListener("change", (e) => {
    state.asOfDate = e.target.value;
    reload();
  });

  document.getElementById("btn-detail-archive")?.addEventListener("click", () => {
    openArchiveDrawer(detail, bl, reload);
  });

  document.getElementById("btn-detail-upload")?.addEventListener("click", () => {
    state.importTargetProject = { id: p.id, project_code: p.project_code, name: p.name };
    switchView("imports", p.id, {
      importsSubTab: "overview",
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
    const body = document.getElementById("detail-tab-body");
    if (body && typeof body._triggerTriage === "function") {
      body._triggerTriage(false);
    } else {
      renderAiDiagnosis(document.getElementById("ai-diagnosis"), p.id, document.getElementById("btn-detail-diagnose"));
    }
  });
}
