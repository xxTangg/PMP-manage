/** 关联诊断 — 全公司 6 维共性雷区左图右钻视图 */

import { state } from "../../state.js?v=3.3.0-ontology";
import { esc, fmtMoney, toWan } from "../../api.js?v=3.3.0-ontology";
import { renderSimpleRankingChart } from "../../charts.js?v=3.3.0-ontology";
import { DIM_META, DIM_ORDER, bindProjectPills, projectPillHtml, readableGapTitle } from "./shared.js?v=3.3.0-ontology";

function normalizePortfolioDimItems(dimKey, data) {
  if (dimKey === "cost") {
    return (data.systemic_cost_overruns || []).map((c, idx) => ({
      index: idx,
      label: c.category,
      value: toWan(c.total_variance),
      valueLabel: `+¥${toWan(c.total_variance)}万（${c.project_count}项）`,
      tooltip: `累计超支 ${fmtMoney(c.total_variance)} · 涉及 ${c.project_count} 个项目`,
      severity: c.severity || "橙",
      color: toWan(c.total_variance) >= 50 ? "#dc2626" : "#ea580c",
      headline: `${c.category}：${c.project_count} 个项目合计超支 ${fmtMoney(c.total_variance)}`,
      conclusion: c.conclusion,
      projects: (c.projects || []).map((p) => ({ proj: p, extra: `+${fmtMoney(p.variance)}` })),
    }));
  }
  if (dimKey === "manager") {
    return (data.shared_manager_overload || []).map((m, idx) => ({
      index: idx,
      label: m.project_manager,
      value: m.project_count,
      valueLabel: `${m.project_count} 项（${m.high_risk_count} 项红橙）`,
      tooltip: `在管 ${m.project_count} 个项目，合同总额 ${fmtMoney(m.total_contract_amount)}`,
      severity: m.severity || "橙",
      color: m.high_risk_count >= 2 ? "#dc2626" : "#ea580c",
      headline: `${m.project_manager}：同时管 ${m.project_count} 个项目，${m.high_risk_count} 个红橙预警`,
      conclusion: m.conclusion,
      projects: (m.projects || []).map((p) => ({ proj: p, extra: p.status })),
    }));
  }
  if (dimKey === "gaps") {
    return (data.systemic_lifecycle_gaps || []).map((g, idx) => ({
      index: idx,
      label: readableGapTitle(g),
      value: g.project_count,
      valueLabel: `${g.project_count} 项漏做（${g.co_occurred_risk_count} 异常）`,
      shortValueLabel: `${g.project_count} 项（${g.co_occurred_risk_count} 异常）`,
      tooltip: `${readableGapTitle(g)}：${g.project_count} 个项目缺失，其中 ${g.co_occurred_risk_count} 个伴随异常`,
      severity: g.severity || "黄",
      color: g.co_occurred_risk_count >= 2 ? "#ea580c" : "#d97706",
      headline: `「${readableGapTitle(g)}」：${g.project_count} 个项目没做齐`,
      conclusion: g.conclusion,
      clause: g.policy_clause,
      projects: (g.projects || []).map((p) => ({ proj: p, extra: p.has_biz_anomaly ? "伴随异常" : "缺项" })),
    }));
  }
  if (dimKey === "customer") {
    return (data.shared_customer_risks || []).map((cu, idx) => ({
      index: idx,
      label: cu.customer_name,
      value: toWan(cu.total_overdue_amount || cu.total_contract_amount || 0),
      valueLabel: cu.total_overdue_amount > 0 ? `逾期 ¥${toWan(cu.total_overdue_amount)}万` : `${cu.project_count} 个项目异常`,
      tooltip: `关联 ${cu.project_count} 项（${cu.risk_project_count} 项异常）· 逾期 ${fmtMoney(cu.total_overdue_amount)}`,
      severity: cu.severity || "红",
      color: "#dc2626",
      headline: `${cu.customer_name}：${cu.risk_project_count}/${cu.project_count} 个项目异常`,
      conclusion: cu.conclusion,
      projects: (cu.projects || []).map((p) => ({
        proj: p,
        extra: p.overdue_amount > 0 ? `逾期${fmtMoney(p.overdue_amount)}` : p.status,
      })),
    }));
  }
  if (dimKey === "labor") {
    return (data.labor_allocation_anomalies || []).map((la, idx) => ({
      index: idx,
      label: `${la.employee_name} (${la.allocation_month})`,
      value: Number(la.total_ratio_pct || 0),
      valueLabel: `合计 ${la.total_ratio_pct}%`,
      tooltip: `${la.anomaly_type} · 合计分摊 ${la.total_ratio_pct}%`,
      severity: la.severity || "红",
      color: "#dc2626",
      headline: `${la.employee_name} 在 ${la.allocation_month} 分摊合计 ${la.total_ratio_pct}%`,
      conclusion: la.conclusion,
      projects: (la.projects || []).map((p) => ({
        proj: { id: p.project_id, project_code: p.project_code, name: p.project_name, overall_alert_level: la.severity },
        extra: p.allocation_ratio_pct != null ? `${p.allocation_ratio_pct}%` : `${p.approved_hours}h`,
      })),
    }));
  }
  return (data.high_risk_inventory_projects || []).map((inv, idx) => ({
    index: idx,
    label: inv.name || inv.project_code,
    value: toWan(inv.exposure_amount || 0),
    valueLabel: `¥${toWan(inv.exposure_amount || 0)}万`,
    tooltip: `${inv.inventory_type} · 敞口 ${fmtMoney(inv.exposure_amount)}`,
    severity: inv.severity || "红",
    color: "#dc2626",
    headline: `${inv.name}：${inv.inventory_type} ${fmtMoney(inv.exposure_amount)}`,
    conclusion: inv.conclusion,
    projects: [{ proj: inv, extra: inv.aged_days ? `滞留${inv.aged_days}天` : inv.inventory_type }],
  }));
}

function renderPortfolioDimensionPanel(panelEl, dimKey, data, reloadView) {
  const meta = DIM_META[dimKey] || DIM_META.cost;
  const items = normalizePortfolioDimItems(dimKey, data);

  if (!items.length) {
    panelEl.innerHTML = `
      <div class="data-panel-header">
        <h2 class="data-panel-title">${esc(meta.label)} <span class="help-tip" title="${esc(meta.help)}">?</span></h2>
        <span class="badge badge-ok">全部正常</span>
      </div>
      <div class="data-panel-body">
        <div class="corr-clear-strip">✓ 这一项目前干干净净，没有跨项目异常。</div>
      </div>
    `;
    return;
  }

  const topItems = items.slice(0, 6);

  panelEl.innerHTML = `
    <div class="data-panel-header">
      <h2 class="data-panel-title corr-item-tags">
        <span>${esc(meta.label)}</span>
        <span class="help-tip" title="${esc(meta.help)}">?</span>
        <span class="badge badge-${esc(items[0].severity || "橙")}">共 ${items.length} 项</span>
      </h2>
      <span class="data-panel-caption">点击左侧柱子或条目，右侧直接看涉及哪些项目 · 截止 ${esc(data.as_of_date)}</span>
    </div>

    <div class="data-panel-body">
      <div class="spot-split">
        <div>
          <div id="portfolio-rank-chart" class="chart-box chart-box-sm" role="img" aria-label="${esc(meta.label)}排行图"></div>
          <div class="spot-rank-list" id="portfolio-rank-list">
            ${topItems
              .map(
                (it, i) => `
              <button type="button" class="spot-rank-btn ${i === 0 ? "is-active" : ""}" data-rank-idx="${i}" title="${esc(it.label)}">
                <span class="corr-item-tags">
                  <span class="badge badge-${esc(it.severity)}">${esc(it.severity)}</span>
                  <span class="spot-rank-text">${esc(it.label)}</span>
                </span>
                <span class="num muted spot-rank-value">${esc(it.valueLabel)}</span>
              </button>
            `
              )
              .join("")}
          </div>
        </div>
        <div class="spot-detail-box" id="portfolio-detail-box"></div>
      </div>
    </div>
  `;

  const detailBox = panelEl.querySelector("#portfolio-detail-box");
  const listEl = panelEl.querySelector("#portfolio-rank-list");

  function renderSelectedDetail(idx) {
    const item = topItems[idx] || topItems[0];
    if (!item) return;

    listEl.querySelectorAll("[data-rank-idx]").forEach((btn) => {
      btn.classList.toggle("is-active", Number(btn.dataset.rankIdx) === idx);
    });

    detailBox.innerHTML = `
      <div class="corr-item-head">
        <span class="badge badge-${esc(item.severity)}">${esc(item.severity)}风险</span>
        ${item.clause ? `<span class="muted corr-inline-meta">${esc(item.clause)}</span>` : ""}
      </div>
      <div class="spot-detail-headline">${esc(item.headline)}</div>
      <p class="corr-plain-fact">${esc(item.conclusion)}</p>
      <div>
        <div class="muted corr-inline-meta spot-detail-hint">点项目卡片，直接看它的卡点线路图：</div>
        <div class="corr-pills">
          ${item.projects.map((p) => projectPillHtml(p.proj, p.extra, dimKey)).join("")}
        </div>
      </div>
    `;
    bindProjectPills(detailBox, reloadView, dimKey);
  }

  renderSelectedDetail(0);
  listEl.querySelectorAll("[data-rank-idx]").forEach((btn) => {
    btn.addEventListener("click", () => renderSelectedDetail(Number(btn.dataset.rankIdx)));
  });

  renderSimpleRankingChart("portfolio-rank-chart", topItems, {
    unit: meta.unit,
    onSelect: (idx) => renderSelectedDetail(idx),
  });
}

export function renderPortfolioSection(container, data, reloadView) {
  const s = data.summary || {};
  const counts = {
    cost: (data.systemic_cost_overruns || []).length,
    manager: (data.shared_manager_overload || []).length,
    gaps: (data.systemic_lifecycle_gaps || []).length,
    customer: (data.shared_customer_risks || []).length,
    labor: (data.labor_allocation_anomalies || []).length,
    inventory: (data.high_risk_inventory_projects || []).length,
  };

  const cards = [
    { key: "cost", count: counts.cost, label: DIM_META.cost.label, value: `${counts.cost} 个科目`, tone: "text-red", badge: "badge-红", sub: `合计超支 ${fmtMoney(s.systemic_cost_total_variance || 0)}` },
    { key: "inventory", count: counts.inventory, label: DIM_META.inventory.label, value: `${counts.inventory} 个项目`, tone: "text-red", badge: "badge-红", sub: `压住资金 ${fmtMoney(s.high_risk_inventory_total_amount || 0)}` },
    { key: "customer", count: counts.customer, label: DIM_META.customer.label, value: `${counts.customer} 家甲方`, tone: "text-red", badge: "badge-红", sub: "同客户多个项目逾期或预警" },
    { key: "labor", count: counts.labor, label: DIM_META.labor.label, value: `${counts.labor} 条异常`, tone: "text-red", badge: "badge-红", sub: "单月分摊合计偏离 100%" },
    { key: "manager", count: counts.manager, label: DIM_META.manager.label, value: `${counts.manager} 位经理`, tone: "text-orange", badge: "badge-橙", sub: "同时管 ≥2 项且含高风险" },
    { key: "gaps", count: counts.gaps, label: DIM_META.gaps.label, value: `${counts.gaps} 类动作`, tone: "text-orange", badge: "badge-黄", sub: "多个项目重复漏做或超期" },
  ];

  const riskCards = cards.filter((c) => c.count > 0);
  const normalCards = cards.filter((c) => c.count === 0);

  if (!DIM_ORDER.includes(state.impactPortfolioDim)) {
    state.impactPortfolioDim = riskCards[0]?.key || "cost";
  }
  if (!state.impactPortfolioDimPinned && counts[state.impactPortfolioDim] === 0 && riskCards.length) {
    state.impactPortfolioDim = riskCards[0].key;
  }
  const activeDim = state.impactPortfolioDim;

  container.innerHTML = `
    <section class="data-panel" aria-label="共性风险维度">
      <div class="data-panel-header">
        <div class="data-panel-title">共性风险维度</div>
        <div class="data-panel-caption">选择维度，下钻查看涉及项目与处置线索</div>
      </div>
      <div class="data-panel-body">
        ${
          riskCards.length
            ? `<div class="spot-grid" role="tablist" aria-label="当前有异常的共性维度">
                ${riskCards
                  .map((k) => {
                    const selected = k.key === activeDim;
                    return `
                      <button type="button"
                        class="spot-card ${selected ? "is-active" : ""}"
                        role="tab"
                        aria-selected="${selected}"
                        data-dim="${k.key}">
                        <span class="spot-card-head">
                          <span>${esc(k.label)}</span>
                          <span class="badge ${k.badge}">有异常</span>
                        </span>
                        <span class="spot-card-val ${k.tone}">${esc(k.value)}</span>
                        <span class="spot-card-sub">${esc(k.sub)}</span>
                      </button>
                    `;
                  })
                  .join("")}
              </div>`
            : `<div class="corr-clear-strip">✓ 全公司 6 项共性体检全部正常，暂无跨项目系统性雷区。</div>`
        }

        ${
          normalCards.length
            ? `<div class="spot-normal-bar">
                <span>✓ 其余 ${normalCards.length} 项目前正常</span>
                <div class="spot-normal-chips">
                  ${normalCards
                    .map((k) => `<button type="button" class="filter-pill spot-normal-chip ${k.key === activeDim ? "is-active" : ""}" data-dim="${k.key}">${esc(k.label)}</button>`)
                    .join("")}
                </div>
              </div>`
            : ""
        }
      </div>
    </section>

    <section class="data-panel corr-dim-panel" id="impact-dim-panel"></section>
  `;

  const panelEl = container.querySelector("#impact-dim-panel");

  const activateDim = (dim) => {
    if (!dim || !DIM_META[dim]) return;
    state.impactPortfolioDim = dim;
    state.impactPortfolioDimPinned = true;
    container.querySelectorAll("[data-dim]").forEach((el) => {
      const hit = el.dataset.dim === dim;
      el.classList.toggle("is-active", hit);
      if (el.getAttribute("role") === "tab") el.setAttribute("aria-selected", String(hit));
    });
    renderPortfolioDimensionPanel(panelEl, dim, data, reloadView);
  };

  container.querySelectorAll("[data-dim]").forEach((btn) => {
    btn.addEventListener("click", () => activateDim(btn.dataset.dim));
  });

  renderPortfolioDimensionPanel(panelEl, activeDim, data, reloadView);
}
