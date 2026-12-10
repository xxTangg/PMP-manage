/** 共性风险雷达：聚焦跨项目 6 维系统性漏洞，点击关联项目直达「项目体检工作区 → 卡点归因」 */

import { state } from "../state.js?v=3.3.0-ontology";
import { api, esc, refreshProjectsCache } from "../api.js?v=3.3.0-ontology";
import { sendPromptToAi } from "./impact/shared.js?v=3.3.0-ontology";
import { renderPortfolioSection } from "./impact/portfolio.js?v=3.3.0-ontology";

function skeletonHtml() {
  return `
    <div class="spot-grid" aria-busy="true">
      ${[1, 2, 3].map(() => '<div class="kpi-card corr-skeleton-card"><div class="corr-skeleton-line w-40"></div><div class="corr-skeleton-line w-60 lg"></div><div class="corr-skeleton-line w-80"></div></div>').join("")}
    </div>
    <div class="card corr-skeleton-card">
      <div class="corr-skeleton-line w-40 lg"></div>
      <div class="corr-skeleton-line w-80"></div>
    </div>
  `;
}

export async function renderImpactGraphView(switchView) {
  if (!state.projectsCache.length) await refreshProjectsCache();
  const el = document.getElementById("view-impact");
  if (!state.projectsCache.length) {
    el.innerHTML = '<div class="page-stack"><div class="data-panel"><div class="data-panel-body"><p class="empty-state">暂无项目，更新经营数据后即可扫描全公司共性风险。</p></div></div></div>';
    return;
  }

  const reloadView = () => renderImpactGraphView(switchView);
  el.innerHTML = `
    <div class="page-stack">
      <div class="filter-bar corr-view-bar">
        <div class="muted">汇总多项目共现的超支科目、逾期客户、滞留存货、工时异常、经理过载与漏做动作 · 点击任意项目直达其卡点归因</div>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-impact-page-ai">让 AI 总结本周督办重点</button>
      </div>
      <div id="impact-tab-body" class="page-stack">${skeletonHtml()}</div>
    </div>
  `;

  el.querySelector("#btn-impact-page-ai")?.addEventListener("click", () => {
    sendPromptToAi("请用大白话按紧急程度总结全公司最严重的 3 个共性问题，并告诉我本周先督办谁。");
  });

  const body = el.querySelector("#impact-tab-body");

  try {
    const portfolio = state.impactPortfolioCache || (await api("/api/correlations/portfolio"));
    state.impactPortfolioCache = portfolio;
    if (state.currentView !== "impact") return;
    renderPortfolioSection(body, portfolio, switchView);
  } catch (err) {
    body.innerHTML = `
      <div class="data-panel corr-error-state" role="alert">
        <div class="data-panel-body">
          <p class="corr-error-copy"><strong>共性风险雷达加载失败：</strong>${esc(err?.message || "网络或服务异常")}</p>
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
