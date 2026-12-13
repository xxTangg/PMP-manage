/** 独立视角：进度与财务（进度甘特图 / 钱去哪了与归因体检 / 未来 30-90 天撞线预警与六维风险雷达） */

import { state } from "../../state.js?v=3.9.0-pmap";
import { api, esc } from "../../api.js?v=3.9.0-pmap";
import { renderProjectGanttChart, renderSixDimRadarChart } from "../../charts.js?v=3.9.0-pmap";
import { renderFinanceCard } from "./finance.js?v=3.9.0-pmap";
import { renderAiForecastResult } from "./forecast_ai.js?v=3.9.0-pmap";

export function renderAnalyticsTab(container, detail, forecast, reload, switchView, onJumpStage = null) {
  const { project, metrics: m } = detail;
  const hasTasks = m.schedule.milestones.some((node) => node.tasks?.length);
  const forecastReasons = forecast?.dimension_list
    .filter((dimension) => ["恶化", "关注"].includes(dimension.status))
    .slice(0, 2).map((dimension) => dimension.dimension).join("、");
  const cases = (items) => items.length ? items.map((item) => `
    <article class="analogue-item">
      <button type="button" class="analogue-link" data-jump-project="${item.project_id}">${esc(item.name)}</button>
      <span class="muted">相似度 ${item.similarity_score} 分 · ${esc(item.status)}</span>
      <p>${esc(item.retrospective_notes)}</p>
    </article>`).join("") : '<p class="muted">暂无同类案例。</p>';

  container.innerHTML = `
    <section class="data-panel" aria-labelledby="project-gantt-title">
      <div class="data-panel-header">
        <h2 id="project-gantt-title" class="data-panel-title">项目进度与回款</h2>
        ${hasTasks ? `<div class="seg-tabs" aria-label="进度图范围">
          <button type="button" class="seg-tab" data-gantt-mode="milestones" aria-pressed="true">仅看里程碑</button>
          <button type="button" class="seg-tab" data-gantt-mode="tasks" aria-pressed="false">展开子任务</button>
        </div>` : ""}
      </div>
      <div class="detail-panel-body">
        <ul id="gantt-legend" class="gantt-legend" aria-label="甘特图图例">
          <li><i class="gantt-plan"></i>计划</li><li><i class="gantt-active"></i>进行中</li><li><i class="gantt-done"></i>已完成</li>
          <li><i class="gantt-late"></i>延期</li><li><i class="gantt-payment"></i>回款节点</li><li><i class="gantt-cutoff"></i>截止日</li>
        </ul>
        <div id="chart-project-gantt" class="gantt-chart"></div>
      </div>
    </section>

    <section class="data-panel" aria-labelledby="finance-title">
      <div class="data-panel-header">
        <h2 id="finance-title" class="data-panel-title">成本利润与财务分析</h2>
        <div class="seg-tabs" aria-label="财务对账口径">
          <button type="button" class="seg-tab" data-finance-tab="profit" aria-controls="finance-content">利润偏差分析</button>
          <button type="button" class="seg-tab" data-finance-tab="attribution" aria-controls="finance-content">责任归因明细</button>
          <button type="button" class="seg-tab" data-finance-tab="funnel" aria-controls="finance-content">四算与回款对账</button>
        </div>
      </div>
      <div class="detail-panel-body">
        <div id="finance-content"></div>
        <details id="cost-structure" class="compact-disclosure"><summary>查看分项预算偏差图</summary>
          <div id="chart-cost-structure" class="chart-box-sm"></div></details>
      </div>
    </section>

    ${forecast ? (() => {
      const timeline = forecast.breach_timeline || [];
      const penalty = forecast.monthly_delay_penalty || {};
      return `<section class="data-panel" id="card-trend-forecast">
        <div class="trend-summary data-panel-header">
          <div>
            <h2 class="data-panel-title">未来 30 / 60 / 90 天风险预警预测</h2>
            <p class="muted detail-flush detail-caption">趋势定性：<strong>${esc(forecast.trajectory_verdict)}（${forecast.slippage_score} 分）</strong>${forecastReasons ? ` · 主要影响项：${esc(forecastReasons)}` : ""}</p>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-run-ai-forecast">生成趋势推演报告</button>
        </div>

        <div class="detail-panel-body">
          ${penalty.summary ? `<div class="banner banner-yellow detail-flush"><span><strong>延期影响测算：</strong>${esc(penalty.summary)}</span></div>` : ""}

          ${timeline.length ? `<div class="detail-spaced-top">
            <div class="muted detail-caption detail-spaced-sm">若不干预，未来 30 / 60 / 90 天预计触发以下预警节点：</div>
            <div class="ai-horizon-strip">
              ${timeline.slice(0, 3).map((ev) => {
                const isRed = ev.projected_alert_level === "红";
                const isOrg = ev.projected_alert_level === "橙";
                return `<div class="ai-horizon-pill ${isRed ? "is-red" : isOrg ? "is-orange" : ""}">
                  <div class="ai-horizon-top">
                    <span>${esc(ev.horizon)}（${ev.days_from_now}天后）</span>
                    <span class="badge badge-${esc(ev.projected_alert_level || "橙")}">${esc(ev.projected_alert_level || "橙")}灯</span>
                  </div>
                  <strong class="detail-copy">${esc(ev.event_title)}</strong>
                  <div class="ai-horizon-desc">${esc(ev.projected_state)}</div>
                </div>`;
              }).join("")}
            </div>
          </div>` : ""}

          <div class="detail-ai-panel detail-spaced-top" id="ai-forecast-panel" hidden></div>

          <details class="compact-disclosure detail-spaced-top" id="trend-details"><summary>查看六维风险雷达与历史同类案例</summary>
            <p class="muted detail-caption">${esc(forecast.confidence.reason)}</p>
            <div class="radar-split">
              <div id="chart-forecast-radar" class="radar-box" aria-label="六维风险雷达图"></div>
              <div class="radar-side">
                <div class="radar-dim-list" id="radar-dim-list">
                  ${(forecast.dimension_list || []).map((dimension, idx) => {
                    const dotColor = dimension.status === "恶化" ? "#dc2626" : dimension.status === "关注" ? "#ea580c" : dimension.status === "可控" ? "#16a34a" : "#94a3b8";
                    const bCls = dimension.status === "恶化" ? "badge-红" : dimension.status === "关注" ? "badge-橙" : dimension.status === "可控" ? "badge-ok" : "badge-status";
                    return `<button type="button" class="radar-dim-btn" data-radar-dim="${idx}" title="${esc(dimension.dimension)}">
                      <span class="radar-dim-name"><i style="display:inline-block;width:7px;height:7px;border-radius:50%;flex-shrink:0;background:${dotColor};"></i>${esc(dimension.dimension)}</span>
                      <span class="badge ${bCls}">${esc(dimension.status)}</span>
                    </button>`;
                  }).join("")}
                </div>
                <div class="radar-dim-detail" id="radar-dim-detail"></div>
              </div>
            </div>
            <div class="grid-2">
              <div><h3>历史标杆</h3>${cases(forecast.historical_analogues.positive_benchmarks)}</div>
              <div><h3>历史教训</h3>${cases(forecast.historical_analogues.negative_lessons)}</div>
            </div>
          </details>
        </div>
      </section>`;
    })() : ""}
  `;

  const ganttModes = container.querySelectorAll("[data-gantt-mode]");
  function renderGantt(showTasks) {
    const drawn = renderProjectGanttChart("chart-project-gantt", project, m, showTasks);
    container.querySelector("#gantt-legend").hidden = !drawn;
    ganttModes.forEach((button) => {
      button.setAttribute("aria-pressed", String((button.dataset.ganttMode === "tasks") === showTasks));
    });
  }
  renderGantt(false);
  ganttModes.forEach((button) => button.addEventListener("click", () => renderGantt(button.dataset.ganttMode === "tasks")));
  renderFinanceCard(container, detail, onJumpStage);

  if (!forecast) return;

  const aiPanel = container.querySelector("#ai-forecast-panel");
  renderAiForecastResult(aiPanel, project, state.aiForecastCache[project.id], reload);
  container.querySelectorAll("[data-jump-project]").forEach((button) => {
    button.addEventListener("click", () => switchView("detail", Number(button.dataset.jumpProject)));
  });

  const run = container.querySelector("#btn-run-ai-forecast");
  run?.addEventListener("click", async () => {
    run.disabled = true;
    aiPanel.hidden = false;
    aiPanel.innerHTML = '<p class="muted" role="status">正在生成趋势推演…</p>';
    try {
      const result = await api(`/api/ai/trend-forecast/${project.id}`, { method: "POST" });
      state.aiForecastCache[project.id] = result;
      renderAiForecastResult(aiPanel, project, result, reload);
    } catch (error) {
      aiPanel.innerHTML = `<p class="text-red" role="alert">${esc(error.message)}</p>`;
    } finally {
      run.disabled = false;
    }
  });

  const dims = forecast.dimension_list || [];
  const trendDetails = container.querySelector("#trend-details");
  const radarDetailBox = container.querySelector("#radar-dim-detail");
  const radarBtns = container.querySelectorAll("[data-radar-dim]");
  let activeRadarIdx = Math.max(0, dims.findIndex((d) => d.status === "恶化"));
  const statusBadgeClass = (st) =>
    st === "恶化" ? "badge-红" : st === "关注" ? "badge-橙" : st === "可控" ? "badge-ok" : "badge-status";

  function selectRadarDim(idx) {
    const dim = dims[idx];
    if (!dim || !radarDetailBox) return;
    activeRadarIdx = idx;
    radarBtns.forEach((b) => b.classList.toggle("is-active", Number(b.dataset.radarDim) === idx));
    radarDetailBox.innerHTML = `
      <div class="radar-dim-detail-head">
        <strong>${esc(dim.dimension)}</strong>
        <span class="badge ${statusBadgeClass(dim.status)}">${esc(dim.status)}</span>
      </div>
      <p class="radar-dim-detail-text">${esc(dim.summary || "暂无详细说明")}</p>
    `;
  }

  radarBtns.forEach((btn) => btn.addEventListener("click", () => selectRadarDim(Number(btn.dataset.radarDim))));
  if (dims.length) selectRadarDim(activeRadarIdx);

  const mountRadar = () => {
    if (!trendDetails || !trendDetails.open || !dims.length) return;
    requestAnimationFrame(() => {
      renderSixDimRadarChart("chart-forecast-radar", dims, { onSelect: selectRadarDim });
    });
  };
  trendDetails?.addEventListener("toggle", mountRadar);
  mountRadar();
}
