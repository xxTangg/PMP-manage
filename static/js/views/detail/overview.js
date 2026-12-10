/** 视角 1：经营概况（KPI -> 水位线 -> 甘特图 -> 钱去哪了 -> 当前异常 -> 撞线预警与 AI 诊断） */

import { state } from "../../state.js?v=3.3.0-ontology";
import { api, esc, fmtMoney, toast } from "../../api.js?v=3.3.0-ontology";
import { renderProjectGanttChart, renderSixDimRadarChart } from "../../charts.js?v=3.4.4-radar";
import { operatingFindings, renderOperatingFindings } from "../../project_summary.js?v=3.3.0-ontology";
import { openVizDrawer } from "../../viz_drawer.js?v=3.3.0-ontology";
import { renderFinanceCard } from "./finance.js?v=3.3.0-ontology";
import { renderAiForecastResult } from "./forecast_ai.js?v=3.3.0-ontology";

function renderTriageCard(triagePanel, project, rep, triggerTriage) {
  if (!triagePanel || !rep) return;
  triagePanel.hidden = false;
  const isRed = rep.ai_attention_level === "立即干预";
  const isOrg = rep.ai_attention_level === "重点观察";
  const isGrn = rep.ai_attention_level === "业务常态降噪";
  const lvlCls = isRed ? "badge-红" : isOrg ? "badge-橙" : isGrn ? "badge-ok" : "badge-status";
  const headerTone = isRed ? "is-red" : isOrg ? "is-orange" : isGrn ? "is-green" : "";
  const hyps = (rep.root_cause_hypotheses || []).slice(0, 3);
  const actions = rep.tailored_actions || {};

  triagePanel.innerHTML = `
    <div class="ai-exec-card">
      <div class="ai-exec-verdict ${headerTone}">
        <div class="ai-exec-badges">
          <span class="badge ${lvlCls}">${esc(rep.ai_attention_level)}</span>
          <span class="badge badge-status">硬灯号 ${esc(rep.hard_alert_level || "—")}</span>
        </div>
        <div class="ai-exec-verdict-text">${esc(rep.executive_verdict || rep.raw_summary || "")}</div>
        <button type="button" class="btn btn-ghost btn-sm" id="btn-force-ai-triage">重新研判</button>
      </div>
      <div class="ai-exec-body">
        ${rep.noise_reduction_note ? `<div class="banner banner-blue detail-flush"><strong>为什么不用太紧张：</strong>${esc(rep.noise_reduction_note)}</div>` : ""}
        ${hyps.length ? `
          <div class="ai-action-cards">
            ${hyps.map((h, idx) => `
              <div class="ai-action-card">
                <div class="ai-action-card-head">
                  <span class="badge ${h.certainty === "程序确定事实" ? "badge-红" : "badge-黄"}">${h.certainty === "程序确定事实" ? "已坐实" : "待核实"}</span>
                  ${(h.evidence_refs || []).length ? `<button type="button" class="btn btn-ghost btn-sm btn-xs" data-hyp-ev="${idx}">依据(${h.evidence_refs.length})</button>` : ""}
                </div>
                <strong class="ai-action-title">${esc(h.cause_type || `病灶 #${idx + 1}`)}</strong>
                <div class="ai-action-summary" title="${esc(h.summary || "")}">${esc(h.summary || "")}</div>
                ${h.verify_question ? `
                  <div class="ai-ask-box">
                    <span><strong>直接这样问：</strong>${esc(h.verify_question)}</span>
                    <button type="button" class="btn btn-ghost btn-sm btn-xs" data-copy-q="${esc(h.verify_question)}">复制</button>
                  </div>
                ` : ""}
              </div>
            `).join("")}
          </div>
        ` : ""}
        <details class="compact-disclosure detail-flush-top">
          <summary class="muted detail-caption">展开各角色分工（PM / 销售 / 财务 / 管理层）</summary>
          <div class="ai-role-grid detail-spaced">
            ${[["项目经理", actions.project_manager || []], ["销售", actions.sales || []], ["财务", actions.finance || []], ["管理层", actions.management || []]].map(([role, list]) => `<div class="ai-mini-card">
              <div class="ai-mini-title">${role}</div>
              ${list.length ? `<ul class="ai-action-list">${list.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : `<div class="muted detail-caption">暂无专项动作</div>`}
            </div>`).join("")}
          </div>
        </details>
      </div>
    </div>
  `;

  triagePanel.querySelector("#btn-force-ai-triage")?.addEventListener("click", () => triggerTriage(true));
  triagePanel.querySelectorAll("[data-copy-q]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(btn.dataset.copyQ || "");
        toast("追问话术已复制，可直接发微信/钉钉");
      } catch {
        toast("复制失败，请手动选中复制", "info");
      }
    });
  });
  triagePanel.querySelectorAll("[data-hyp-ev]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const h = hyps[Number(btn.dataset.hypEv)];
      if (!h) return;
      openVizDrawer({
        title: h.cause_type || "研判依据",
        subtitle: `${project.name} · 置信度 ${h.confidence || "中"}`,
        badgeHtml: `<span class="badge ${h.certainty === "程序确定事实" ? "badge-红" : "badge-黄"}">${esc(h.certainty || "待核实")}</span>`,
        bodyHtml: `
          <div class="drawer-verdict detail-flush">${esc(h.summary || "")}</div>
          <div class="sub-panel detail-flush">
            <h4>系统引用的原始证据锚点</h4>
            <ul class="detail-list">${(h.evidence_refs || []).map((r) => `<li><code>${esc(r)}</code></li>`).join("")}</ul>
          </div>
          ${h.verify_question ? `<div class="sub-panel detail-flush"><h4>建议追问话术</h4><p class="detail-flush detail-copy">${esc(h.verify_question)}</p></div>` : ""}
        `,
      });
    });
  });
}

export function renderOverviewPerspective(container, detail, forecast, reload, switchView, onJumpStage = null) {
  const { project, metrics: m, data_gaps: gaps } = detail;
  const findings = operatingFindings(detail.findings);
  const riskCount = 4;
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
    ${forecast ? (() => {
      const wlTop = forecast.waterline || {};
      const bPct = Math.min(130, Number(wlTop.budget_waterline_pct || 0));
      const mPct = wlTop.margin_ceiling_waterline_pct;
      const pdPct = m.labor_crosscheck?.burn_rate_pct;
      const barTone = wlTop.waterline_tier === "已破水位" ? "is-red" : wlTop.waterline_tier === "逼近红线" ? "is-orange" : wlTop.waterline_tier === "关注" ? "is-amber" : "is-green";
      return `<section class="data-panel detail-panel-body" id="card-top-waterline">
        <div class="waterline-header">
          <span><strong>预算已花 ${wlTop.budget_waterline_pct ?? 0}%</strong>
            ${mPct != null ? `<span class="muted"> · 距毛利上限 ${mPct}%</span>` : ""}
            ${pdPct != null ? `<span class="muted"> · 人天已耗 ${pdPct}%</span>` : ""}
            <span class="badge ${wlTop.waterline_tier === "已破水位" ? "badge-红" : wlTop.waterline_tier === "逼近红线" ? "badge-橙" : wlTop.waterline_tier === "关注" ? "badge-黄" : "badge-ok"}">${esc(wlTop.waterline_tier || "正常")}</span>
          </span>
          <span class="muted detail-caption">
            破控制线倒计时 <strong>${wlTop.months_to_target_margin_breach == null ? "安全" : wlTop.months_to_target_margin_breach + "个月"}</strong> ·
            转亏倒计时 <strong>${wlTop.months_to_loss_0pct == null ? "安全" : wlTop.months_to_loss_0pct + "个月"}</strong>
          </span>
        </div>
        <div class="waterline-track"><div class="waterline-fill ${barTone}" style="width:${Math.min(100, bPct)}%;"></div></div>
        ${wlTop.etc_understatement_flag ? `<div class="banner banner-red detail-spaced-top"><span>按现在花钱速度，后面实际可能还要多花 <strong>${fmtMoney(wlTop.etc_understatement_gap)}</strong>（比目前报的剩余成本更高）。</span><span class="help-tip" title="按月均燃尽推算的 Trend-EAC 为 ${fmtMoney(wlTop.trend_eac)}，显著高于申报 EAC">?</span></div>` : ""}
      </section>`;
    })() : ""}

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
      <div class="data-panel-header"><h2 id="finance-title" class="data-panel-title">钱去哪了与归因体检</h2>
        <div class="seg-tabs" aria-label="财务对账口径">
          <button type="button" class="seg-tab" data-finance-tab="profit" aria-controls="finance-content">利润去哪了</button>
          <button type="button" class="seg-tab" data-finance-tab="attribution" aria-controls="finance-content">归因红绿灯</button>
          <button type="button" class="seg-tab" data-finance-tab="funnel" aria-controls="finance-content">四算与回款</button>
        </div>
      </div>
      <div class="detail-panel-body">
      <div id="finance-content"></div>
      <details id="cost-structure" class="compact-disclosure"><summary>查看分项预算偏差图</summary>
        <div id="chart-cost-structure" class="chart-box-sm"></div></details>
      </div>
    </section>

    <section class="data-panel" aria-labelledby="project-findings-title">
      <div class="data-panel-header"><h2 id="project-findings-title" class="data-panel-title">当前经营异常（${findings.length}）</h2></div>
      <div class="detail-panel-body">
      ${renderOperatingFindings(findings.slice(0, riskCount))}
      ${findings.length > riskCount ? `<details class="compact-disclosure"><summary>查看其余 ${findings.length - riskCount} 项</summary>
        ${renderOperatingFindings(findings.slice(riskCount))}</details>` : ""}
      ${gaps.length ? `<details class="compact-disclosure data-hints"><summary>数据提示 · 缺 ${gaps.length} 项</summary>
        <ul>${gaps.map((gap) => `<li><strong>${esc(gap.field)}</strong> ${esc(gap.message)}</li>`).join("")}</ul></details>` : ""}
      <div id="ai-diagnosis" class="detail-ai-panel" hidden></div>
      </div>
    </section>

    ${forecast ? (() => {
      const timeline = forecast.breach_timeline || [];
      const penalty = forecast.monthly_delay_penalty || {};
      return `<section class="data-panel" id="card-trend-forecast">
      <div class="trend-summary data-panel-header">
        <div>
          <h2 class="data-panel-title">未来撞线预警与 AI 一键诊断</h2>
          <p class="muted detail-flush detail-caption">趋势定性：<strong>${esc(forecast.trajectory_verdict)}（${forecast.slippage_score} 分）</strong>${forecastReasons ? ` · 主要拉低项：${esc(forecastReasons)}` : ""}</p>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="btn-run-ai-triage">AI 一键诊断</button>
      </div>

      <div class="detail-panel-body">
      ${penalty.summary ? `<div class="banner banner-yellow detail-flush"><span><strong>拖下去的代价：</strong>${esc(penalty.summary)}</span></div>` : ""}

      ${timeline.length ? `<div class="detail-spaced-top">
        <div class="muted detail-caption detail-spaced-sm">不处理的话，接下来 30 / 60 / 90 天会撞到哪些红线：</div>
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

      <div id="ai-triage-panel" hidden></div>

      <details class="compact-disclosure detail-spaced-top" id="trend-details"><summary>查看六维风险雷达、历史同类案例与深度情景推演</summary>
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
        <div class="detail-spaced-top detail-actions">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-run-ai-forecast">生成 DeepSeek 情景推演并可一键转整改</button>
        </div>
        <div class="detail-ai-panel" id="ai-forecast-panel" hidden></div>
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
  if (onJumpStage) {
    container.querySelectorAll("[data-finding-jump-stage]").forEach((btn) => {
      btn.addEventListener("click", () => onJumpStage(btn.dataset.findingJumpStage));
    });
  }

  if (!forecast) {
    state.detailFocusForecast = false;
    return;
  }
  const aiPanel = container.querySelector("#ai-forecast-panel");
  renderAiForecastResult(aiPanel, project, state.aiForecastCache[project.id], reload);
  container.querySelectorAll("[data-jump-project]").forEach((button) => {
    button.addEventListener("click", () => switchView("detail", Number(button.dataset.jumpProject)));
  });

  const triagePanel = container.querySelector("#ai-triage-panel");
  const triggerTriage = async (force = false) => {
    const btn = container.querySelector("#btn-run-ai-triage");
    if (btn) btn.disabled = true;
    triagePanel.hidden = false;
    triagePanel.innerHTML = '<div class="detail-ai-panel"><p class="muted detail-flush" role="status">正在生成一页纸高管诊断卡…</p></div>';
    try {
      const result = await api(`/api/ai/triage/${project.id}?force=${force ? "true" : "false"}`, { method: "POST" });
      renderTriageCard(triagePanel, project, result, triggerTriage);
    } catch (error) {
      triagePanel.innerHTML = `<div class="detail-ai-panel"><p class="text-red detail-flush" role="alert">${esc(error.message)}</p></div>`;
    } finally {
      if (btn) btn.disabled = false;
    }
  };
  container.querySelector("#btn-run-ai-triage")?.addEventListener("click", () => triggerTriage(false));
  api(`/api/ai/triage/${project.id}`).then((res) => {
    if (res && res.cached && res.report) renderTriageCard(triagePanel, project, { ...res.report, cache_hit: true }, triggerTriage);
  }).catch(() => {});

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

  radarBtns.forEach((btn) => {
    btn.addEventListener("click", () => selectRadarDim(Number(btn.dataset.radarDim)));
  });
  if (dims.length) selectRadarDim(activeRadarIdx);

  const mountRadar = () => {
    if (!trendDetails || !trendDetails.open || !dims.length) return;
    requestAnimationFrame(() => {
      renderSixDimRadarChart("chart-forecast-radar", dims, { onSelect: selectRadarDim });
    });
  };
  trendDetails?.addEventListener("toggle", mountRadar);
  mountRadar();

  if (state.detailTriggerTriage) {
    state.detailTriggerTriage = false;
    state.detailFocusForecast = false;
    container.querySelector("#card-trend-forecast")?.scrollIntoView({ behavior: "smooth", block: "start" });
    triggerTriage(false);
  } else if (state.detailFocusForecast) {
    state.detailFocusForecast = false;
    container.querySelector("#card-trend-forecast")?.scrollIntoView({ block: "start" });
  }
}
