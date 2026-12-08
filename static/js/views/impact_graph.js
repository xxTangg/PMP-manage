/** 关联诊断中心：公司共性问题单焦点切换 + 单项目分层卡点与水平因果流 */

import { ALERT_COLORS, state } from "../state.js?v=2.10.1";
import { alertBadge, api, esc, fmtMoney, refreshProjectsCache } from "../api.js?v=2.5.0";

const COLUMNS_SHORT = ["前置依据", "交付节点", "回款节点", "经营影响"];

const TONES = {
  red: { label: "延期、逾期或超支", rank: 3, badge: "badge-红" },
  amber: { label: "待核实", rank: 2, badge: "badge-黄" },
  gray: { label: "未到期或计划", rank: 1, badge: "badge-status" },
  green: { label: "已完成或已回款", rank: 0, badge: "badge-ok" },
};

const DIM_ORDER = ["cost", "manager", "gaps", "customer"];

const DIM_META = {
  cost: {
    key: "cost",
    label: "哪类费用普遍超支",
    unit: "项",
    note: "汇总 ≥2 个项目同时超预算的费用科目，帮助识别立项估算偏低、单价上涨或外协失控等共性问题。",
  },
  manager: {
    key: "manager",
    label: "哪位经理管太多",
    unit: "位",
    note: "同一项目经理同时负责 ≥2 个在管项目且含高风险或超负荷时触发；建议统筹调配副经理或技术骨干分担。",
  },
  gaps: {
    key: "gaps",
    label: "哪些动作普遍漏做",
    unit: "类",
    note: "统计 ≥2 个项目缺失或预警的过程动作；仅代表与经营异常同时出现，不代表直接因果，请核查凭证与报送口径。",
  },
  customer: {
    key: "customer",
    label: "哪个客户多家逾期",
    unit: "家",
    note: "同一客户关联多个项目且存在逾期或红橙预警时触发；建议收紧该客户在建与拟签项目的付款及预付比例。",
  },
};

const FIELDS = {
  contract_no: "合同编号",
  signed_date: "签订日",
  planned_date: "计划回款日",
  planned_end: "计划完成日",
  actual_end: "实际完成日",
  delay_days: "延期天数",
  planned_amount: "计划回款金额",
  payment_condition: "付款条件",
  precondition_status: "付款前置状态",
  supervision_level: "督办",
  budget: "分项预算",
  actual: "分项实际",
  cost_variance: "成本偏差",
  estimated_gross_profit: "预计毛利",
  oa_ref: "外部单号",
};

const MONEY_FIELDS = new Set([
  "planned_amount",
  "budget",
  "actual",
  "cost_variance",
  "estimated_gross_profit",
]);

let portfolioChart = null;

function disposeCharts() {
  portfolioChart?.dispose();
  portfolioChart = null;
}

function sendPromptToAi(promptText) {
  const panel = document.getElementById("panel-ai-assistant");
  const input = document.getElementById("ai-assistant-input");
  if (!panel || !input) return;
  panel.classList.remove("hidden");
  input.value = promptText;
  input.focus();
  document.getElementById("form-ai-assistant")?.requestSubmit();
}

/** 渲染可点击项目胶囊，避免项目名已含状态时重复拼接括号 */
function projectPillHtml(proj, extraText = "", dimKey = "") {
  const dot = ALERT_COLORS[proj.overall_alert_level] || "#94a3b8";
  const code = esc(proj.project_code || "未编号");
  const rawName = String(proj.name || "");
  const cleanExtra =
    extraText && !rawName.includes(`（${extraText}）`) && !rawName.includes(`(${extraText})`)
      ? extraText
      : "";
  const suffix = cleanExtra ? `（${esc(cleanExtra)}）` : "";
  const dimAttr = dimKey ? ` data-corr-dim="${esc(dimKey)}"` : "";
  return `
    <button type="button" class="corr-pill" data-corr-pid="${proj.id}"${dimAttr} title="查看项目「${esc(rawName)}」卡点溯源">
      <span class="corr-pill-dot" style="background:${dot};" aria-hidden="true"></span>
      <span>${code} · ${esc(rawName)}${suffix}</span>
    </button>
  `;
}

function bindProjectPills(container, switchView, fallbackDim = "") {
  container.querySelectorAll("[data-corr-pid]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const pid = Number(btn.dataset.corrPid);
      if (!pid) return;
      const fromDim = btn.dataset.corrDim || fallbackDim;
      if (fromDim && DIM_META[fromDim]) {
        state.impactBreadcrumb = {
          dim: fromDim,
          dimLabel: DIM_META[fromDim].label,
          scrollY: window.scrollY,
        };
      }
      state.selectedProjectId = pid;
      state.impactTab = "project";
      renderImpactGraphView(switchView);
    });
  });
}

/** 为 role="tablist" 绑定 ArrowLeft/ArrowRight/Home/End 键盘导航 */
function bindTablistKeyboard(tablistEl, tabSelector, onActivate) {
  if (!tablistEl) return;
  tablistEl.addEventListener("keydown", (e) => {
    const tabs = [...tablistEl.querySelectorAll(tabSelector)];
    if (!tabs.length) return;
    const idx = tabs.indexOf(document.activeElement);
    if (idx < 0) return;

    let nextIdx = -1;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % tabs.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = tabs.length - 1;
    else return;

    e.preventDefault();
    const target = tabs[nextIdx];
    target.focus();
    onActivate(target);
  });
}

function readableGapTitle(item) {
  if (item.stage_name && item.title) return `${item.stage_name} · ${item.title}`;
  if (item.title) return item.title;
  return String(item.label || "").replace(/^\d+\./, "");
}

function drawPortfolioChart(canvas, dimKey, chartsData) {
  portfolioChart?.dispose();
  portfolioChart = null;
  if (!canvas || typeof echarts === "undefined") return;

  if (dimKey === "gaps") {
    const items = [...(chartsData.lifecycle_gap_cooccurrence || [])].reverse();
    if (!items.length) return;
    portfolioChart = echarts.init(canvas, null, { renderer: "svg" });
    const labels = items.map(readableGapTitle);
    portfolioChart.setOption({
      animationDuration: 220,
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: (params) => {
          const idx = params[0]?.dataIndex ?? 0;
          const row = items[idx];
          if (!row) return "";
          return `<strong>${esc(readableGapTitle(row))}</strong><br/>
            缺失或预警项目：<strong>${row.project_count} 个</strong><br/>
            其中伴随经营异常：<strong>${row.co_occurred_risk_count} 个</strong>`;
        },
      },
      grid: { left: 190, right: 130, top: 14, bottom: 24 },
      xAxis: {
        type: "value",
        name: "项目数",
        minInterval: 1,
        splitLine: { lineStyle: { color: "#e2e8f0" } },
      },
      yAxis: {
        type: "category",
        data: labels,
        axisLabel: { width: 175, overflow: "truncate", color: "#0f172a", fontSize: 12 },
      },
      series: [
        {
          name: "缺失或预警项目数",
          type: "bar",
          data: items.map((i) => i.project_count),
          barMaxWidth: 20,
          itemStyle: { color: "#d97706", borderRadius: [0, 4, 4, 0] },
          label: {
            show: true,
            position: "right",
            formatter: (p) => {
              const row = items[p.dataIndex];
              return `${row.project_count} 项（${row.co_occurred_risk_count} 项伴随异常）`;
            },
            color: "#334155",
            fontSize: 12,
          },
        },
      ],
    });
    return;
  }

  if (dimKey === "cost") {
    const items = [...(chartsData.cost_overrun_by_category || [])].reverse();
    if (!items.length) return;
    portfolioChart = echarts.init(canvas, null, { renderer: "svg" });
    portfolioChart.setOption({
      animationDuration: 220,
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: (params) => {
          const idx = params[0]?.dataIndex ?? 0;
          const row = items[idx];
          if (!row) return "";
          return `<strong>${esc(row.category)}</strong><br/>
            累计超支金额：<strong>${fmtMoney(row.total_variance)}</strong><br/>
            涉及超支项目：<strong>${row.project_count} 个</strong>`;
        },
      },
      grid: { left: 145, right: 120, top: 14, bottom: 24 },
      xAxis: {
        type: "value",
        name: "万元",
        splitLine: { lineStyle: { color: "#e2e8f0" } },
      },
      yAxis: {
        type: "category",
        data: items.map((i) => i.category),
        axisLabel: { width: 132, overflow: "truncate", color: "#0f172a", fontSize: 12, fontWeight: 600 },
      },
      series: [
        {
          name: "共性超支金额",
          type: "bar",
          data: items.map((i) => Math.round((i.total_variance / 10000) * 100) / 100),
          barMaxWidth: 22,
          itemStyle: {
            color: (p) => (p.value >= 50 ? "#dc2626" : "#ea580c"),
            borderRadius: [0, 5, 5, 0],
          },
          label: {
            show: true,
            position: "right",
            formatter: (p) => {
              const row = items[p.dataIndex];
              return `¥${p.value}万（${row?.project_count || 0}项）`;
            },
            color: "#334155",
            fontSize: 12,
          },
        },
      ],
    });
  }
}

/** 构造「项目 × 高频漏做项」紧凑矩阵表，取代重复刷屏的项目胶囊 */
function buildGapMatrixHtml(gaps) {
  if (!gaps.length) return "";
  const cols = gaps.map((g) => ({
    key: g.check_key || g.label,
    title: g.title || String(g.label || "").replace(/^\d+\./, ""),
  }));
  const projMap = new Map();
  const sevRank = { 红: 4, 橙: 3, 黄: 2, 蓝: 1, 未评估: 0 };

  for (const g of gaps) {
    const gKey = g.check_key || g.label;
    for (const p of g.projects || []) {
      if (!projMap.has(p.id)) {
        projMap.set(p.id, {
          id: p.id,
          project_code: p.project_code,
          name: p.name,
          overall_alert_level: p.overall_alert_level,
          has_biz_anomaly: Boolean(p.has_biz_anomaly),
          missing: new Set(),
        });
      }
      projMap.get(p.id).missing.add(gKey);
    }
  }

  const rows = [...projMap.values()].sort(
    (a, b) =>
      b.missing.size - a.missing.size ||
      (sevRank[b.overall_alert_level] || 0) - (sevRank[a.overall_alert_level] || 0)
  );
  if (!rows.length) return "";

  return `
    <div class="corr-matrix-block">
      <div class="corr-matrix-head">
        <strong>项目 × 漏做动作对照表（共 ${rows.length} 个项目）</strong>
        <span class="muted">按缺项数量排序，点击项目名称可直接查看该项目的卡点溯源</span>
      </div>
      <div class="table-wrap">
        <table class="corr-matrix-table">
          <thead>
            <tr>
              <th scope="col">项目</th>
              <th scope="col" class="num">漏做</th>
              ${cols.map((c) => `<th scope="col" class="corr-matrix-col" title="${esc(c.title)}">${esc(c.title)}</th>`).join("")}
            </tr>
          </thead>
          <tbody>
            ${rows
              .map((r) => {
                const dot = ALERT_COLORS[r.overall_alert_level] || "#94a3b8";
                return `
                  <tr>
                    <th scope="row" class="corr-matrix-proj">
                      <button type="button" class="corr-matrix-link" data-corr-pid="${r.id}" data-corr-dim="gaps">
                        <span class="corr-pill-dot" style="background:${dot};" aria-hidden="true"></span>
                        <span>${esc(r.project_code || "未编号")} · ${esc(r.name)}</span>
                      </button>
                    </th>
                    <td class="num"><strong>${r.missing.size}</strong>/${cols.length}</td>
                    ${cols
                      .map((c) => {
                        const hit = r.missing.has(c.key);
                        return `<td class="corr-matrix-cell">${
                          hit
                            ? `<span class="matrix-mark is-miss" title="${esc(r.name)}：缺失「${esc(c.title)}」">漏</span>`
                            : `<span class="matrix-mark is-ok" aria-label="正常">—</span>`
                        }</td>`;
                      })
                      .join("")}
                  </tr>
                `;
              })
              .join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderPortfolioDimensionPanel(panelEl, dimKey, data, switchView) {
  disposeCharts();
  const meta = DIM_META[dimKey] || DIM_META.cost;
  const managers = data.shared_manager_overload || [];
  const costs = data.systemic_cost_overruns || [];
  const gaps = data.systemic_lifecycle_gaps || [];
  const customers = data.shared_customer_risks || [];

  let bodyHtml = "";
  let countLabel = "";
  let badgeClass = "badge-ok";

  if (dimKey === "cost") {
    countLabel = `${costs.length} 个科目`;
    badgeClass = costs.length ? "badge-红" : "badge-ok";
    const chartH = Math.max(190, (data.charts?.cost_overrun_by_category || []).length * 40 + 42);
    bodyHtml = costs.length
      ? `
        <div id="portfolio-corr-chart" class="corr-chart-box" style="height:${chartH}px;" role="img" aria-label="共性超支科目排行柱状图，共 ${costs.length} 个科目"></div>
        <div class="corr-row-list">
          ${costs
            .map(
              (c, idx) => `
              <details class="corr-row" ${idx === 0 ? "open" : ""}>
                <summary class="corr-row-summary">
                  <div class="corr-row-main">
                    <span class="badge badge-${c.severity}">${c.severity}</span>
                    <strong>${esc(c.category)}</strong>
                    <span class="muted">${c.project_count} 个项目超支</span>
                  </div>
                  <span class="corr-impact-chip">累计超 +${fmtMoney(c.total_variance)}</span>
                </summary>
                <div class="corr-row-body">
                  <p class="corr-row-desc">${esc(c.conclusion)}</p>
                  <div class="corr-pills">
                    ${c.projects.map((p) => projectPillHtml(p, `+${fmtMoney(p.variance)}`, "cost")).join("")}
                  </div>
                </div>
              </details>
            `
            )
            .join("")}
        </div>
      `
      : `<div class="corr-clear-strip">✓ 当前暂无在 ≥2 个项目中同时超预算的共性费用科目。</div>`;
  } else if (dimKey === "manager") {
    countLabel = `${managers.length} 位`;
    badgeClass = managers.length ? "badge-橙" : "badge-ok";
    bodyHtml = managers.length
      ? `
        <div class="corr-row-list">
          ${managers
            .map(
              (m, idx) => `
              <details class="corr-row" ${idx === 0 ? "open" : ""}>
                <summary class="corr-row-summary">
                  <div class="corr-row-main">
                    <span class="badge badge-${m.severity}">${m.severity}</span>
                    <strong>${esc(m.project_manager)}</strong>
                    <span class="muted">在管 ${m.project_count} 项 · 含 ${m.high_risk_count} 项红橙</span>
                  </div>
                  <span class="corr-impact-chip is-neutral">在管合同 ${fmtMoney(m.total_contract_amount)}</span>
                </summary>
                <div class="corr-row-body">
                  <p class="corr-row-desc">${esc(m.conclusion)}</p>
                  <div class="corr-pills">
                    ${m.projects.map((p) => projectPillHtml(p, p.status, "manager")).join("")}
                  </div>
                </div>
              </details>
            `
            )
            .join("")}
        </div>
      `
      : `<div class="corr-clear-strip">✓ 当前未发现同一项目经理同时背负多项高风险或超负荷项目。</div>`;
  } else if (dimKey === "gaps") {
    countLabel = `共 ${gaps.length} 类`;
    badgeClass = gaps.length ? "badge-黄" : "badge-ok";
    const chartH = Math.max(210, (data.charts?.lifecycle_gap_cooccurrence || []).length * 36 + 44);
    bodyHtml = gaps.length
      ? `
        <div id="portfolio-corr-chart" class="corr-chart-box" style="height:${chartH}px;" role="img" aria-label="跨项目高频漏做动作分布柱状图，共 ${gaps.length} 类"></div>
        ${buildGapMatrixHtml(gaps)}
        <div class="corr-row-list" style="margin-top:12px;">
          ${gaps
            .map(
              (g) => `
              <details class="corr-row">
                <summary class="corr-row-summary">
                  <div class="corr-row-main">
                    <span class="badge badge-${g.severity}">${g.severity}</span>
                    <strong>${esc(readableGapTitle(g))}</strong>
                    ${g.policy_clause ? `<span class="muted">${esc(g.policy_clause)}</span>` : ""}
                  </div>
                  <span class="corr-impact-chip is-neutral">漏做 ${g.project_count} 项 · 伴随异常 ${g.co_occurred_risk_count} 项</span>
                </summary>
                <div class="corr-row-body">
                  <p class="corr-row-desc">${esc(g.conclusion)}</p>
                  <div class="corr-pills">
                    ${g.projects.map((p) => projectPillHtml(p, p.has_biz_anomaly ? "伴随异常" : "仅缺项", "gaps")).join("")}
                  </div>
                </div>
              </details>
            `
            )
            .join("")}
        </div>
      `
      : `<div class="corr-clear-strip">✓ 各项目过程动作齐套度良好，无跨项目集中漏做项。</div>`;
  } else {
    countLabel = customers.length ? `${customers.length} 家` : "无异常";
    badgeClass = customers.length ? "badge-红" : "badge-ok";
    bodyHtml = customers.length
      ? `
        <div class="corr-row-list">
          ${customers
            .map(
              (cu, idx) => `
              <details class="corr-row" ${idx === 0 ? "open" : ""}>
                <summary class="corr-row-summary">
                  <div class="corr-row-main">
                    <span class="badge badge-${cu.severity}">${cu.severity}</span>
                    <strong>${esc(cu.customer_name)}</strong>
                    <span class="muted">关联 ${cu.project_count} 项（${cu.risk_project_count} 项异常）</span>
                  </div>
                  <span class="corr-impact-chip">${cu.total_overdue_amount > 0 ? `逾期 ${fmtMoney(cu.total_overdue_amount)}` : `合同 ${fmtMoney(cu.total_contract_amount)}`}</span>
                </summary>
                <div class="corr-row-body">
                  <p class="corr-row-desc">${esc(cu.conclusion)}</p>
                  <div class="corr-pills">
                    ${cu.projects.map((p) => projectPillHtml(p, p.overdue_amount > 0 ? `逾期${fmtMoney(p.overdue_amount)}` : p.status, "customer")).join("")}
                  </div>
                </div>
              </details>
            `
            )
            .join("")}
        </div>
      `
      : `<div class="corr-clear-strip">✓ 当前台账暂无同甲方多项目叠加风险；后续录入同一客户多个项目时将自动监测信用与回款联动。</div>`;
  }

  panelEl.setAttribute("aria-labelledby", `dim-tab-${dimKey}`);
  panelEl.innerHTML = `
    <div class="card-header" style="margin-bottom:10px;">
      <div>
        <h2 style="margin:0;font-size:15.5px;">${esc(meta.label)}</h2>
        <p class="muted" style="margin:3px 0 0;font-size:12.5px;">${esc(meta.note)}</p>
      </div>
      <div style="display:flex;align-items:center;gap:8px;flex-shrink:0;">
        <span class="badge ${badgeClass}">${esc(countLabel)}</span>
        <span class="muted" style="font-size:12px;">截止 ${esc(data.as_of_date)}</span>
      </div>
    </div>
    ${bodyHtml}
  `;

  bindProjectPills(panelEl, switchView, dimKey);

  const chartEl = panelEl.querySelector("#portfolio-corr-chart");
  if (chartEl) {
    drawPortfolioChart(chartEl, dimKey, data.charts || {});
    let width = chartEl.clientWidth;
    const ro = new ResizeObserver(() => {
      if (!chartEl.isConnected) ro.disconnect();
      else if (chartEl.clientWidth && chartEl.clientWidth !== width) {
        width = chartEl.clientWidth;
        drawPortfolioChart(chartEl, dimKey, data.charts || {});
      }
    });
    ro.observe(chartEl);
  }
}

function renderPortfolioSection(container, data, switchView) {
  const s = data.summary || {};
  const counts = {
    cost: (data.systemic_cost_overruns || []).length,
    manager: (data.shared_manager_overload || []).length,
    gaps: (data.systemic_lifecycle_gaps || []).length,
    customer: (data.shared_customer_risks || []).length,
  };

  if (!DIM_ORDER.includes(state.impactPortfolioDim)) {
    state.impactPortfolioDim = "cost";
  }
  if (!state.impactPortfolioDimPinned && counts[state.impactPortfolioDim] === 0) {
    const firstNonEmpty = DIM_ORDER.find((k) => counts[k] > 0);
    if (firstNonEmpty) state.impactPortfolioDim = firstNonEmpty;
  }

  const activeDim = state.impactPortfolioDim;
  const kpis = [
    {
      key: "cost",
      label: DIM_META.cost.label,
      value: `${s.systemic_cost_category_count || 0} 项`,
      tone: counts.cost ? "text-red" : "",
      sub: counts.cost ? `累计超支 ${fmtMoney(s.systemic_cost_total_variance || 0)}` : "✓ 暂无共性超支",
    },
    {
      key: "manager",
      label: DIM_META.manager.label,
      value: `${s.shared_manager_count || 0} 位`,
      tone: counts.manager ? "text-orange" : "",
      sub: counts.manager ? "在管 ≥2 项且含红橙风险" : "✓ 负荷分布均衡",
    },
    {
      key: "gaps",
      label: DIM_META.gaps.label,
      value: `${counts.gaps} 类`,
      tone: "",
      sub: counts.gaps ? "≥2 个项目重复漏做或超期" : "✓ 过程动作齐套",
    },
    {
      key: "customer",
      label: DIM_META.customer.label,
      value: counts.customer ? `${counts.customer} 家` : "无异常",
      tone: counts.customer ? "text-red" : "text-green",
      sub: counts.customer ? "同客户多项目逾期或预警" : "✓ 暂无同客户叠加风险",
    },
  ];

  container.innerHTML = `
    <div class="kpi-grid corr-dim-tabs" role="tablist" aria-label="公司共性问题维度">
      ${kpis
        .map((k) => {
          const selected = k.key === activeDim;
          return `
            <button type="button"
              class="kpi-card kpi-interactive corr-dim-tab ${selected ? "is-active" : ""}"
              role="tab"
              id="dim-tab-${k.key}"
              aria-selected="${selected}"
              aria-controls="impact-dim-panel"
              tabindex="${selected ? 0 : -1}"
              data-dim="${k.key}">
              <span class="kpi-label">${esc(k.label)}</span>
              <span class="kpi-value ${k.tone}">${esc(k.value)}</span>
              <span class="kpi-sub">${esc(k.sub)}</span>
            </button>
          `;
        })
        .join("")}
    </div>
    <section class="card corr-dim-panel" id="impact-dim-panel" role="tabpanel" aria-labelledby="dim-tab-${activeDim}"></section>
  `;

  const tablist = container.querySelector(".corr-dim-tabs");
  const panelEl = container.querySelector("#impact-dim-panel");

  const activateDim = (btn) => {
    const dim = btn.dataset.dim;
    if (!dim || !DIM_META[dim]) return;
    state.impactPortfolioDim = dim;
    state.impactPortfolioDimPinned = true;
    tablist.querySelectorAll(".corr-dim-tab").forEach((el) => {
      const isSel = el.dataset.dim === dim;
      el.classList.toggle("is-active", isSel);
      el.setAttribute("aria-selected", String(isSel));
      el.tabIndex = isSel ? 0 : -1;
    });
    renderPortfolioDimensionPanel(panelEl, dim, data, switchView);
  };

  tablist.querySelectorAll(".corr-dim-tab").forEach((btn) => {
    btn.addEventListener("click", () => activateDim(btn));
  });
  bindTablistKeyboard(tablist, ".corr-dim-tab", activateDim);

  renderPortfolioDimensionPanel(panelEl, activeDim, data, switchView);
}

function nodeOrder(a, b) {
  return TONES[b.tone].rank - TONES[a.tone].rank || b.column - a.column || (b.amount ?? 0) - (a.amount ?? 0);
}

function nodeFields(node) {
  return [
    [node.entity_type === "payment_node" ? "未收金额" : "金额", node.amount == null ? "" : fmtMoney(node.amount)],
    ...Object.entries(FIELDS).map(([key, label]) => {
      const value = node.meta[key];
      return [label, value == null || value === "" ? "" : MONEY_FIELDS.has(key) ? fmtMoney(value) : value];
    }),
    ["制度依据", node.policy_clause],
    ["核查责任", node.owner],
    ["核查动作", node.verify_action],
  ].filter(([, value]) => value !== "");
}

function renderInspector(inspector, page, node, nodes, edges) {
  if (!node || !inspector) return;
  const fields = nodeFields(node);
  const related = edges.filter((edge) => edge.source === node.id || edge.target === node.id);
  inspector.innerHTML = `
    <h3 style="margin:0 0 8px;font-size:14px;">节点依据</h3>
    <p id="impact-selected-node" style="font-size:14.5px;font-weight:650;margin:0 0 6px;">${esc(node.label)}</p>
    <span class="badge ${TONES[node.tone].badge}">${esc(node.status)}</span>
    ${node.fact ? `<p style="margin:10px 0;font-size:12.5px;line-height:1.55;">${esc(node.fact)}</p>` : ""}
    <dl style="display:grid;grid-template-columns:max-content minmax(0,1fr);gap:6px 10px;margin:10px 0;font-size:12.5px;">
      ${fields.map(([label, value]) => `<dt class="muted" style="margin:0;">${label}</dt><dd style="margin:0;">${esc(value)}</dd>`).join("")}
    </dl>
    ${related.length ? `<details style="margin:10px 0;font-size:12.5px;">
      <summary>关联路径（${related.length}）</summary>
      <ul style="padding-left:18px;">
        ${related.map((edge) => {
          const other = edge.source === node.id ? nodes.get(edge.target) : nodes.get(edge.source);
          return `<li style="margin:6px 0;">${esc(edge.label)} · ${esc(other?.label || "")}
            ${edge.ref_clause ? `<small class="muted">${esc(edge.ref_clause)}</small>` : ""}
            ${edge.note ? `<p class="muted" style="margin:2px 0 0;">${esc(edge.note)}</p>` : ""}</li>`;
        }).join("")}
      </ul></details>` : ""}
    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:10px;">
      ${node.meta.attachment_name ? `<a class="btn btn-secondary btn-sm" href="/api/projects/${page.project_id}/evidences/${node.meta.evidence_id}/file" target="_blank" rel="noopener">预览原件</a>` : ""}
      <button type="button" class="btn btn-ghost btn-sm" id="btn-ask-ai-node">向 AI 追问此节点</button>
    </div>
  `;
  inspector.querySelector("#btn-ask-ai-node")?.addEventListener("click", () => {
    sendPromptToAi(`请分析项目「${page.project_name}」中「${node.label}」（${node.status}）的制度依据、下游影响和核查步骤。`);
  });
}

/** 将节点与边展开为按业务链分行的水平因果路径（带环路与深度保护） */
function buildCausalPaths(connectedNodes, activeEdges, nodeMap) {
  const outEdges = new Map();
  const inCount = new Map();
  for (const n of connectedNodes) {
    outEdges.set(n.id, []);
    inCount.set(n.id, 0);
  }
  for (const e of activeEdges) {
    if (!nodeMap.has(e.source) || !nodeMap.has(e.target)) continue;
    outEdges.get(e.source)?.push(e);
    inCount.set(e.target, (inCount.get(e.target) || 0) + 1);
  }

  let starts = connectedNodes.filter((n) => (inCount.get(n.id) || 0) === 0 && (outEdges.get(n.id) || []).length > 0);
  if (!starts.length && activeEdges.length) {
    starts = [...connectedNodes].sort((a, b) => a.column - b.column).slice(0, 1);
  }

  const paths = [];
  const MAX_DEPTH = 5;

  function dfs(curId, pathNodes, pathEdges, visited) {
    const edgesFromHere = (outEdges.get(curId) || []).filter((e) => !visited.has(e.target));
    if (!edgesFromHere.length || pathNodes.length >= MAX_DEPTH) {
      if (pathEdges.length > 0) {
        paths.push({ nodes: pathNodes, edges: pathEdges });
      }
      return;
    }
    for (const edge of edgesFromHere) {
      const nextNode = nodeMap.get(edge.target);
      if (!nextNode) continue;
      const nextVisited = new Set(visited);
      nextVisited.add(edge.target);
      dfs(edge.target, [...pathNodes, nextNode], [...pathEdges, edge], nextVisited);
    }
  }

  for (const s of starts) {
    dfs(s.id, [s], [], new Set([s.id]));
  }

  paths.sort((a, b) => {
    const aActive = a.edges.some((e) => e.active) ? 1 : 0;
    const bActive = b.edges.some((e) => e.active) ? 1 : 0;
    if (bActive !== aActive) return bActive - aActive;
    const aRank = Math.max(...a.nodes.map((n) => TONES[n.tone]?.rank || 0));
    const bRank = Math.max(...b.nodes.map((n) => TONES[n.tone]?.rank || 0));
    if (bRank !== aRank) return bRank - aRank;
    const aAmt = Math.max(...a.nodes.map((n) => Number(n.amount || 0)));
    const bAmt = Math.max(...b.nodes.map((n) => Number(n.amount || 0)));
    return bAmt - aAmt;
  });

  return paths;
}

function causalNodeAmountText(node) {
  if (node.amount == null) return "";
  if (node.tone === "green" && Number(node.amount) === 0) return "";
  return fmtMoney(node.amount);
}

function renderCausalFlowLanes(lanesEl, paths, selectedId) {
  lanesEl.innerHTML = paths
    .map((path, idx) => {
      const isBlocked = path.edges.some((e) => e.active);
      const segments = path.nodes
        .map((node, nIdx) => {
          const colTitle = COLUMNS_SHORT[(node.column || 1) - 1] || "节点";
          const amtText = causalNodeAmountText(node);
          const isSel = node.id === selectedId;
          const nodeHtml = `
            <button type="button"
              class="causal-node tone-${esc(node.tone || "gray")} ${isSel ? "is-selected" : ""}"
              data-causal-node="${esc(node.id)}"
              aria-pressed="${isSel}">
              <span class="causal-node-top">
                <span class="causal-node-col">${esc(colTitle)}</span>
                <span class="causal-node-status">${esc(node.status)}</span>
              </span>
              <span class="causal-node-label">${esc(node.label)}</span>
              ${amtText ? `<span class="causal-node-amt num">${esc(amtText)}</span>` : ""}
            </button>
          `;
          if (nIdx >= path.edges.length) return nodeHtml;
          const edge = path.edges[nIdx];
          const kindClass = edge.active ? "is-active" : edge.link_kind === "observed_association" ? "is-observed" : "is-normal";
          return `${nodeHtml}
            <div class="causal-arrow ${kindClass}" title="${esc(edge.note || edge.ref_clause || edge.label)}">
              <span class="causal-arrow-label">${esc(edge.label)}</span>
              <span class="causal-arrow-line" aria-hidden="true">→</span>
            </div>`;
        })
        .join("");

      return `
        <div class="causal-chain-row ${isBlocked ? "is-blocked" : ""}" aria-label="因果路径 ${idx + 1}">
          ${segments}
        </div>
      `;
    })
    .join("");
}

function formatPlainFactSentence(c) {
  if (c.fact_a && c.fact_b) {
    return `${c.fact_a}，${c.fact_b}。`;
  }
  return c.confirmed_facts || "";
}

function renderHistoricalRefHtml(c) {
  const rels = c.related_projects || [];
  if (!rels.length) return "";
  return `
    <details class="corr-ref-section">
      <summary>历史同类对照（${rels.length} 个参考项目）</summary>
      <div class="corr-ref-body">
        ${c.fact_a ? `<p class="muted" style="margin:0 0 8px;font-size:12.5px;">${esc(c.fact_a)}</p>` : ""}
        <div class="corr-ref-list">
          ${rels
            .map((rp) => {
              const isNeg = rp.outcome_type === "反面教训";
              const marginPart =
                rp.estimated_margin_rate != null
                  ? `毛利率 ${Number(rp.estimated_margin_rate).toFixed(1)}%${rp.target_margin_rate != null ? `（控制线 ${Number(rp.target_margin_rate).toFixed(1)}%）` : ""}`
                  : "";
              const noteText = rp.retrospective_notes || `${rp.overall_alert_level}灯 · ${marginPart}`;
              return `
                <div class="corr-ref-row">
                  <div class="corr-ref-head">
                    <span class="badge ${isNeg ? "badge-红" : "badge-蓝"}">${esc(rp.outcome_type)}</span>
                    ${projectPillHtml(rp, `相似度 ${rp.similarity_score}分`)}
                  </div>
                  <p class="corr-ref-note">${esc(noteText)}</p>
                </div>
              `;
            })
            .join("")}
        </div>
      </div>
    </details>
  `;
}

function renderCorrelationTiers(tiersEl, page, correlations, filterMode) {
  const confirmed = correlations.filter((c) => c.certainty === "已确认阻塞");
  const pending = correlations.filter((c) => c.certainty === "待核实关联");
  const refs = correlations.filter((c) => c.certainty === "历史参考");

  if (!correlations.length) {
    tiersEl.innerHTML = `
      <div class="corr-clear-strip">✓ 当前项目进度、成本、回款与流程衔接正常，未检出跨维度卡点或待核实线索。</div>
    `;
    return;
  }

  if (filterMode === "confirmed" && !confirmed.length) {
    tiersEl.innerHTML = `
      <div class="corr-clear-strip">✓ 当前项目无「已确认阻塞」；可切换「全部」查看 ${pending.length} 条待核实线索。</div>
    `;
    return;
  }

  const confirmedHtml = confirmed.length
    ? `
      <div class="corr-tier">
        <div class="corr-tier-head">
          <h3>已确认阻塞（${confirmed.length} 项）</h3>
          <span class="muted">已有制度或合同明确依据，需优先处置</span>
        </div>
        <div class="corr-tier-list">
          ${confirmed
            .map((c) => {
              const origIdx = correlations.indexOf(c);
              return `
                <article class="corr-blocker-card">
                  <div class="corr-item-head">
                    <div class="corr-item-tags">
                      <span class="badge badge-红">已确认阻塞</span>
                      <span class="badge badge-status">${esc(c.category || "卡点")}</span>
                      <strong>${esc(c.pattern)}</strong>
                    </div>
                    ${c.impact_label ? `<span class="corr-impact-chip">${esc(c.impact_label)}</span>` : ""}
                  </div>
                  <p class="corr-plain-fact">${esc(formatPlainFactSentence(c))}</p>
                  <div class="corr-action-line">
                    <span><strong>下一步：</strong>${esc(c.verify_direction)}</span>
                    <span class="muted">责任：${esc(c.owner || "-")}</span>
                  </div>
                  <details class="corr-inline-meta">
                    <summary>依据条款与 AI 追问</summary>
                    <div class="corr-inline-meta-body">
                      <span class="muted">制度依据：${esc(c.policy_clause || "《销售项目管理办法》")}</span>
                      <button type="button" class="btn btn-ghost btn-sm" data-corr-ask="${origIdx}">向 AI 追问</button>
                    </div>
                  </details>
                </article>
              `;
            })
            .join("")}
        </div>
      </div>
    `
    : "";

  const pendingHtml =
    filterMode !== "confirmed" && pending.length
      ? `
      <div class="corr-tier">
        <div class="corr-tier-head">
          <h3>待核实线索（${pending.length} 项）</h3>
          <span class="muted">系统发现两类异常同时出现，是否因果关联需人工核对</span>
        </div>
        <div class="corr-tier-list">
          ${pending
            .map((c, pIdx) => {
              const origIdx = correlations.indexOf(c);
              const openAttr = confirmed.length === 0 && pIdx === 0 ? " open" : "";
              return `
                <details class="corr-clue-row"${openAttr}>
                  <summary class="corr-row-summary">
                    <div class="corr-row-main">
                      <span class="badge badge-黄">待核实</span>
                      <span class="corr-clue-cat">${esc(c.category || "")}</span>
                      <strong>${esc(c.pattern)}</strong>
                    </div>
                    <div class="corr-clue-right">
                      ${c.impact_label ? `<span class="corr-impact-chip is-neutral">${esc(c.impact_label)}</span>` : ""}
                      <span class="muted">责任：${esc(c.owner || "-")}</span>
                    </div>
                  </summary>
                  <div class="corr-row-body">
                    <p class="corr-row-desc">${esc(formatPlainFactSentence(c))}</p>
                    ${c.hypothesis_to_verify ? `<p class="muted" style="margin:0 0 6px;font-size:12.5px;"><strong>核实要点：</strong>${esc(c.hypothesis_to_verify)}</p>` : ""}
                    <div class="corr-action-line">
                      <span><strong>下一步：</strong>${esc(c.verify_direction)}</span>
                      <div style="display:flex;align-items:center;gap:8px;">
                        ${c.policy_clause ? `<span class="muted">${esc(c.policy_clause)}</span>` : ""}
                        <button type="button" class="btn btn-ghost btn-sm" data-corr-ask="${origIdx}">向 AI 追问</button>
                      </div>
                    </div>
                  </div>
                </details>
              `;
            })
            .join("")}
        </div>
      </div>
    `
      : "";

  const refHtml =
    filterMode !== "confirmed" && refs.length ? refs.map(renderHistoricalRefHtml).join("") : "";

  tiersEl.innerHTML = `${confirmedHtml}${pendingHtml}${refHtml}`;

  tiersEl.querySelectorAll("[data-corr-ask]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const item = correlations[Number(btn.dataset.corrAsk)];
      if (!item) return;
      sendPromptToAi(
        `针对项目「${page.project_name}」的关联诊断「${item.pattern}」（${item.certainty}）：${item.confirmed_facts} 请给出具体核查清单与责任人落地步骤。`
      );
    });
  });
}

function renderProjectSection(container, page, switchView, showAllEdges = false) {
  const projectId = page.project_id;
  const { nodes, edges, summary } = page.graph;
  const nodeMap = new Map(nodes.map((node) => [node.id, node]));
  const riskEdges = edges.filter((edge) => {
    const srcTone = nodeMap.get(edge.source)?.tone;
    const dstTone = nodeMap.get(edge.target)?.tone;
    return (
      edge.active ||
      edge.link_kind === "observed_association" ||
      ["red", "amber"].includes(srcTone) ||
      ["red", "amber"].includes(dstTone)
    );
  });
  const activeEdges = showAllEdges ? edges : riskEdges;
  const connectedIds = new Set(activeEdges.flatMap((e) => [e.source, e.target]));
  const connectedNodes = nodes.filter((n) => connectedIds.has(n.id));
  const paths = buildCausalPaths(connectedNodes, activeEdges, nodeMap);

  const correlations = page.observed_correlations || [];
  const confirmedCount = correlations.filter((c) => c.certainty === "已确认阻塞").length;
  const pendingCount = correlations.filter((c) => c.certainty === "待核实关联").length;
  const variance = summary.cost_variance;
  const filterMode = state.impactProjectFilter === "confirmed" ? "confirmed" : "all";
  const crumb = state.impactBreadcrumb;

  container.innerHTML = `
    ${
      crumb
        ? `<div class="corr-breadcrumb-bar">
            <button type="button" class="btn btn-ghost btn-sm" id="btn-back-to-portfolio">← 返回「${esc(crumb.dimLabel)}」</button>
          </div>`
        : ""
    }

    <section class="card" style="margin-bottom:14px;">
      <div class="card-header">
        <div class="corr-project-identity">
          ${alertBadge(page.overall_alert_level || "未评估")}
          <select id="impact-project-picker" class="project-picker-select" aria-label="切换项目">
            ${state.projectsCache
              .map(
                ({ project }) => `<option value="${project.id}" ${project.id === projectId ? "selected" : ""}>
              ${esc(project.project_code || "未编号")} · ${esc(project.name)}</option>`
              )
              .join("")}
          </select>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-impact-to-detail">查看全生命周期</button>
        </div>
      </div>

      <div class="meta-strip" style="gap:8px 18px;margin:0 0 8px;">
        <span>已确认阻塞 <strong class="${confirmedCount ? "text-red" : ""}">${confirmedCount} 条</strong></span>
        <span>待核实线索 <strong class="${pendingCount ? "text-orange" : ""}">${pendingCount} 条</strong></span>
        <span>受影响回款 <strong class="${summary.affected_receivable ? "text-red" : ""}">${fmtMoney(summary.affected_receivable)}</strong></span>
        <span>成本偏差 <strong class="${variance > 0 ? "text-red" : ""}">${variance == null ? "待评估" : (variance > 0 ? "+" : "") + fmtMoney(variance)}</strong>${variance == null ? "" : `（${summary.cost_variance_basis}）`}</span>
        <span class="muted">PM：${esc(page.project_manager || "-")} · ${esc(page.status || "")}</span>
        <time class="muted">截止 ${esc(page.as_of_date)}</time>
      </div>

      <div class="corr-filter-bar">
        <span class="muted" style="font-size:12px;">口径说明：各卡金额按不同风险口径独立测算，不可直接相加；EAC 指按当前速度推算的完工预计总成本。</span>
        <div class="corr-filter-pills" role="group" aria-label="筛选卡点类型">
          <button type="button" class="filter-pill" data-proj-filter="all" aria-pressed="${filterMode === "all"}">全部（${confirmedCount + pendingCount}）</button>
          <button type="button" class="filter-pill" data-proj-filter="confirmed" aria-pressed="${filterMode === "confirmed"}">仅看已确认阻塞（${confirmedCount}）</button>
        </div>
      </div>

      <div id="impact-corr-tiers"></div>
    </section>

    ${
      page.impact_chains.length
        ? `<details class="card" style="margin-bottom:14px;">
            <summary>合同付款前置明细（${page.impact_chains.length} 条）</summary>
            ${page.impact_chains
              .map(
                (chain) => `
              <article class="impact-chain-card" style="margin-top:10px;">
                <strong>${esc(chain.trigger)}</strong> · <span class="badge ${chain.blocked ? "badge-红" : "badge-黄"}">${chain.blocked ? "确认阻塞" : "待核实"}</span>
                <span class="muted" style="margin-left:8px;">${esc(chain.policy_clause)}</span>
                <ol style="padding-left:20px;margin:6px 0 0;">${chain.steps.map((item) => `<li>${esc(item)}</li>`).join("")}</ol>
              </article>
            `
              )
              .join("")}
          </details>`
        : ""
    }

    <section class="card">
      <div class="card-header">
        <div>
          <h3 style="margin:0;font-size:15px;">风险因果流（辅助溯源）</h3>
          <p class="muted" style="margin:2px 0 0;font-size:12.5px;">按业务链逐行展示“原因 → 受阻环节 → 经营影响”，点击任意节点可在右侧查看依据与原件</p>
        </div>
        <label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;cursor:pointer;">
          <input type="checkbox" id="chk-show-all-edges" ${showAllEdges ? "checked" : ""} />
          <span>显示正常合同路径（共 ${edges.length} 条）</span>
        </label>
      </div>

      ${
        paths.length
          ? `
        <div class="causal-legend">
          ${["red", "amber", "gray", "green"].map((k) => `<span class="badge ${TONES[k].badge}">${TONES[k].label}</span>`).join("")}
          <span class="causal-legend-sep" aria-hidden="true"></span>
          <span class="causal-link-key is-active">━ 已确认阻塞</span>
          <span class="causal-link-key is-observed">╌ 待核实关联</span>
          <span class="causal-link-key is-normal">━ 正常合同依赖</span>
        </div>
        <div class="causal-workspace">
          <div id="causal-flow-lanes" class="causal-lanes"></div>
          <aside class="causal-inspector-panel">
            <label class="form-field"><span class="muted">快速切换节点</span>
              <select id="impact-node-select" style="min-width:0;width:100%;">
                ${[...connectedNodes].sort(nodeOrder).map((node) => `<option value="${esc(node.id)}">${esc(node.label)}（${esc(node.status)}）</option>`).join("")}
              </select>
            </label>
            <div id="impact-node-inspector" style="margin-top:12px;" aria-live="polite"></div>
          </aside>
        </div>
      `
          : `<p class="empty-state" style="padding:20px 12px;margin:0;">当前项目无活跃风险传导路径${edges.length ? "（可勾选右上角「显示正常合同路径」查看合同条款依赖）" : ""}。</p>`
      }
    </section>
  `;

  const tiersEl = container.querySelector("#impact-corr-tiers");
  renderCorrelationTiers(tiersEl, page, correlations, filterMode);
  bindProjectPills(tiersEl, switchView);

  container.querySelectorAll("[data-proj-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.dataset.projFilter === "confirmed" ? "confirmed" : "all";
      state.impactProjectFilter = next;
      container.querySelectorAll("[data-proj-filter]").forEach((b) => {
        b.setAttribute("aria-pressed", String(b.dataset.projFilter === next));
      });
      renderCorrelationTiers(tiersEl, page, correlations, next);
      bindProjectPills(tiersEl, switchView);
    });
  });

  container.querySelector("#btn-back-to-portfolio")?.addEventListener("click", async () => {
    const saved = state.impactBreadcrumb;
    state.impactTab = "portfolio";
    if (saved?.dim) {
      state.impactPortfolioDim = saved.dim;
      state.impactPortfolioDimPinned = true;
    }
    state.impactBreadcrumb = null;
    await renderImpactGraphView(switchView);
    if (saved?.scrollY) window.scrollTo(0, saved.scrollY);
  });

  container.querySelector("#impact-project-picker")?.addEventListener("change", (e) => {
    state.selectedProjectId = Number(e.target.value);
    state.impactTab = "project";
    renderImpactGraphView(switchView);
  });
  container.querySelector("#btn-impact-to-detail")?.addEventListener("click", () => switchView("detail", projectId));
  container.querySelector("#chk-show-all-edges")?.addEventListener("change", (e) => {
    renderProjectSection(container, page, switchView, e.target.checked);
  });

  if (!paths.length) return;
  const lanesEl = container.querySelector("#causal-flow-lanes");
  const picker = container.querySelector("#impact-node-select");
  const inspector = container.querySelector("#impact-node-inspector");
  const sortedConnected = [...connectedNodes].sort(nodeOrder);
  let selected = sortedConnected[0]?.id;

  renderCausalFlowLanes(lanesEl, paths, selected);
  picker.value = selected;
  renderInspector(inspector, page, nodeMap.get(selected), nodeMap, activeEdges);

  function selectNode(id) {
    if (!id || !nodeMap.has(id)) return;
    selected = id;
    picker.value = id;
    lanesEl.querySelectorAll("[data-causal-node]").forEach((btn) => {
      const hit = btn.dataset.causalNode === id;
      btn.classList.toggle("is-selected", hit);
      btn.setAttribute("aria-pressed", String(hit));
    });
    renderInspector(inspector, page, nodeMap.get(id), nodeMap, activeEdges);
  }

  lanesEl.querySelectorAll("[data-causal-node]").forEach((btn) => {
    btn.addEventListener("click", () => selectNode(btn.dataset.causalNode));
  });
  picker.addEventListener("change", () => selectNode(picker.value));
}

function skeletonHtml(tab) {
  return tab === "portfolio"
    ? `
      <div class="kpi-grid" aria-busy="true" aria-label="正在加载关联诊断">
        ${[1, 2, 3, 4].map(() => '<div class="kpi-card corr-skeleton-card"><div class="corr-skeleton-line w-40"></div><div class="corr-skeleton-line w-60 lg"></div><div class="corr-skeleton-line w-80"></div></div>').join("")}
      </div>
      <div class="card corr-skeleton-card">
        <div class="corr-skeleton-line w-40 lg"></div>
        <div class="corr-skeleton-line w-80"></div>
        <div class="corr-skeleton-line w-60"></div>
      </div>
    `
    : `
      <div class="card corr-skeleton-card" aria-busy="true" aria-label="正在加载单项目卡点溯源">
        <div class="corr-skeleton-line w-60 lg"></div>
        <div class="corr-skeleton-line w-80"></div>
        <div class="corr-skeleton-line w-80"></div>
      </div>
    `;
}

export async function renderImpactGraphView(switchView) {
  if (!state.projectsCache.length) await refreshProjectsCache();
  const el = document.getElementById("view-impact");
  state.selectedProjectId ||= state.projectsCache[0]?.project.id;
  if (!state.projectsCache.length) {
    disposeCharts();
    el.innerHTML = '<div class="card"><p class="empty-state">暂无项目，上传经营台账后即可查看关联诊断。</p></div>';
    return;
  }

  const tab = state.impactTab === "project" ? "project" : "portfolio";
  el.innerHTML = `
    <div class="corr-view-bar">
      <div class="seg-tabs" id="impact-view-tabs" role="tablist" aria-label="关联诊断视角">
        <button type="button" class="seg-tab ${tab === "portfolio" ? "active" : ""}" role="tab" id="impact-tab-portfolio" aria-selected="${tab === "portfolio"}" aria-controls="impact-tab-body" tabindex="${tab === "portfolio" ? 0 : -1}" data-impact-tab="portfolio">公司共性问题</button>
        <button type="button" class="seg-tab ${tab === "project" ? "active" : ""}" role="tab" id="impact-tab-project" aria-selected="${tab === "project"}" aria-controls="impact-tab-body" tabindex="${tab === "project" ? 0 : -1}" data-impact-tab="project">单项目卡点溯源</button>
      </div>
      <button type="button" class="btn btn-secondary btn-sm" id="btn-impact-page-ai">AI 诊断建议</button>
    </div>
    <div id="impact-tab-body" role="tabpanel" aria-labelledby="impact-tab-${tab}">${skeletonHtml(tab)}</div>
  `;

  const viewTabs = el.querySelector("#impact-view-tabs");
  const switchTopTab = (btn) => {
    const nextTab = btn.dataset.impactTab;
    if (!nextTab || nextTab === state.impactTab) return;
    state.impactTab = nextTab;
    renderImpactGraphView(switchView);
    requestAnimationFrame(() => {
      document.getElementById(`impact-tab-${nextTab}`)?.focus();
    });
  };
  viewTabs.querySelectorAll("[data-impact-tab]").forEach((btn) => {
    btn.addEventListener("click", () => switchTopTab(btn));
  });
  bindTablistKeyboard(viewTabs, "[data-impact-tab]", switchTopTab);

  el.querySelector("#btn-impact-page-ai")?.addEventListener("click", () => {
    if (tab === "portfolio") {
      sendPromptToAi("请调用跨项目关联诊断结果，按紧急程度分析全公司共性超支科目、过载项目经理及高频漏做动作，给出本周管理层督办顺序。");
    } else {
      const pName =
        state.projectsCache.find((x) => x.project.id === state.selectedProjectId)?.project.name ||
        `项目#${state.selectedProjectId}`;
      sendPromptToAi(`请基于项目「${pName}」的关联诊断结果，拆解已确认阻塞项、待核实线索及最优先的整改回款动作。`);
    }
  });

  const body = el.querySelector("#impact-tab-body");
  disposeCharts();

  try {
    if (tab === "portfolio") {
      const portfolio = state.impactPortfolioCache || (await api("/api/correlations/portfolio"));
      state.impactPortfolioCache = portfolio;
      if (state.currentView !== "impact" || state.impactTab !== "portfolio") return;
      renderPortfolioSection(body, portfolio, switchView);
    } else {
      const projectId = state.selectedProjectId;
      const page = await api(`/api/projects/${projectId}/impact-graph`);
      if (state.currentView !== "impact" || state.impactTab !== "project" || state.selectedProjectId !== projectId) return;
      renderProjectSection(body, page, switchView, false);
    }
  } catch (err) {
    body.innerHTML = `
      <div class="card corr-error-state" role="alert">
        <p style="margin:0 0 10px;"><strong>关联诊断加载失败：</strong>${esc(err?.message || "网络或服务异常")}</p>
        <button type="button" class="btn btn-primary btn-sm" id="btn-impact-retry">重新加载</button>
      </div>
    `;
    body.querySelector("#btn-impact-retry")?.addEventListener("click", () => {
      state.impactPortfolioCache = null;
      renderImpactGraphView(switchView);
    });
  }
}
