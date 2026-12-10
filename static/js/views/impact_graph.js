/** 关联诊断中心（公司共性问题与单项目卡点溯源） */

import { state } from "../state.js?v=3.3.0-ontology";
import { api, esc, refreshProjectsCache } from "../api.js?v=3.3.0-ontology";
import { sendPromptToAi } from "./impact/shared.js?v=3.3.0-ontology";
import { renderPortfolioSection } from "./impact/portfolio.js?v=3.3.0-ontology";
import { renderProjectSection } from "./impact/project_flows.js?v=3.3.0-ontology";

function skeletonHtml(tab) {
  return tab === "portfolio"
    ? `
      <div class="spot-grid" aria-busy="true">
        ${[1, 2, 3].map(() => '<div class="kpi-card corr-skeleton-card"><div class="corr-skeleton-line w-40"></div><div class="corr-skeleton-line w-60 lg"></div><div class="corr-skeleton-line w-80"></div></div>').join("")}
      </div>
      <div class="card corr-skeleton-card">
        <div class="corr-skeleton-line w-40 lg"></div>
        <div class="corr-skeleton-line w-80"></div>
      </div>
    `
    : `
      <div class="card corr-skeleton-card" aria-busy="true">
        <div class="corr-skeleton-line w-60 lg"></div>
        <div class="corr-skeleton-line w-80"></div>
      </div>
    `;
}

export async function renderImpactGraphView(switchView) {
  if (!state.projectsCache.length) await refreshProjectsCache();
  const el = document.getElementById("view-impact");
  state.selectedProjectId ||= state.projectsCache[0]?.project.id;
  if (!state.projectsCache.length) {
    el.innerHTML = '<div class="page-stack"><div class="data-panel"><div class="data-panel-body"><p class="empty-state">暂无项目，上传经营台账后即可查看关联诊断。</p></div></div></div>';
    return;
  }

  const reloadView = () => renderImpactGraphView(switchView);
  const tab = state.impactTab === "project" ? "project" : "portfolio";
  el.innerHTML = `
    <div class="page-stack">
      <div class="filter-bar corr-view-bar">
        <div class="seg-tabs" id="impact-view-tabs" role="tablist" aria-label="关联诊断视角">
          <button type="button" class="seg-tab ${tab === "portfolio" ? "active" : ""}" role="tab" id="impact-tab-portfolio" aria-selected="${tab === "portfolio"}" data-impact-tab="portfolio">公司共性雷区</button>
          <button type="button" class="seg-tab ${tab === "project" ? "active" : ""}" role="tab" id="impact-tab-project" aria-selected="${tab === "project"}" data-impact-tab="project">单项目卡点溯源</button>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-impact-page-ai">让 AI 总结重点</button>
      </div>
      <div id="impact-tab-body" class="page-stack">${skeletonHtml(tab)}</div>
    </div>
  `;

  el.querySelectorAll("[data-impact-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextTab = btn.dataset.impactTab;
      if (!nextTab || nextTab === state.impactTab) return;
      state.impactTab = nextTab;
      reloadView();
    });
  });

  el.querySelector("#btn-impact-page-ai")?.addEventListener("click", () => {
    if (tab === "portfolio") {
      sendPromptToAi("请用大白话按紧急程度总结全公司最严重的 3 个共性问题，并告诉我本周先督办谁。");
    } else {
      const pName =
        state.projectsCache.find((x) => x.project.id === state.selectedProjectId)?.project.name ||
        `项目#${state.selectedProjectId}`;
      sendPromptToAi(`请用大白话总结项目「${pName}」目前卡在哪、冻住了多少钱，以及最先该找谁处理。`);
    }
  });

  const body = el.querySelector("#impact-tab-body");

  try {
    if (tab === "portfolio") {
      const portfolio = state.impactPortfolioCache || (await api("/api/correlations/portfolio"));
      state.impactPortfolioCache = portfolio;
      if (state.currentView !== "impact" || state.impactTab !== "portfolio") return;
      renderPortfolioSection(body, portfolio, reloadView);
    } else {
      const projectId = state.selectedProjectId;
      const page = await api(`/api/projects/${projectId}/impact-graph`);
      if (state.currentView !== "impact" || state.impactTab !== "project" || state.selectedProjectId !== projectId) return;
      renderProjectSection(body, page, switchView, reloadView);
    }
  } catch (err) {
    body.innerHTML = `
      <div class="data-panel corr-error-state" role="alert">
        <div class="data-panel-body">
          <p class="corr-error-copy"><strong>关联诊断加载失败：</strong>${esc(err?.message || "网络或服务异常")}</p>
          <button type="button" class="btn btn-primary btn-sm" id="btn-impact-retry">重新加载</button>
        </div>
      </div>
    `;
    body.querySelector("#btn-impact-retry")?.addEventListener("click", () => {
      state.impactPortfolioCache = null;
      reloadView();
    });
  }
}
