/** 共性风险雷达：由左侧二级小导航直接切换 6 大风险维度，主内容区聚焦左图右钻与 AI 督办总结 */

import { state } from "../state.js?v=3.9.0-pmap";
import { api, esc, refreshProjectsCache } from "../api.js?v=3.9.0-pmap";
import { syncImpactSidebarBadges } from "../sidebar_sync.js?v=3.9.0-pmap";
import { sendPromptToAi } from "./impact/shared.js?v=3.9.0-pmap";
import { renderPortfolioSection } from "./impact/portfolio.js?v=3.9.0-pmap";

function skeletonHtml() {
  return `
    <div class="card corr-skeleton-card" aria-busy="true">
      <div class="corr-skeleton-line w-40 lg"></div>
      <div class="corr-skeleton-line w-80"></div>
      <div class="corr-skeleton-line w-60"></div>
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
        <div class="muted">通过左侧「跨项目风险分析」二级菜单切换风险维度 · 点击涉及项目进入单项目分析</div>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-impact-page-ai">生成督办摘要</button>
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
    syncImpactSidebarBadges(portfolio);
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
