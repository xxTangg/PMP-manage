/** 关联诊断 — 全公司 6 维共性雷区左图右钻视图 */

import { state } from "../../state.js?v=3.8.2-loop";
import { esc, fmtMoney, toWan } from "../../api.js?v=3.8.2-loop";
import { renderSimpleRankingChart } from "../../charts.js?v=3.8.2-loop";
import { DIM_META, DIM_ORDER, bindProjectPills, projectPillHtml, readableGapTitle } from "./shared.js?v=3.8.2-loop";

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

function renderPortfolioDimensionPanel(panelEl, dimKey, data, switchView) {
  const meta = DIM_META[dimKey] || DIM_META.cost;
  const items = normalizePortfolioDimItems(dimKey, data);

  if (!items.length) {
    panelEl.innerHTML = `
      <div class="data-panel-header">
        <h2 class="data-panel-title">${esc(meta.label)} <span class="help-tip" title="${esc(meta.help)}">?</span></h2>
        <span class="badge badge-ok">全部正常</span>
      </div>
      <div class="data-panel-body">
        <div class="corr-clear-strip">当前维度无跨项目异常记录。</div>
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
        <div class="muted corr-inline-meta spot-detail-hint">涉及项目明细（点击进入项目分析）：</div>
        <div class="corr-pills">
          ${item.projects.map((p) => projectPillHtml(p.proj, p.extra, dimKey)).join("")}
        </div>
      </div>
    `;
    bindProjectPills(detailBox, switchView, dimKey);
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

export function renderPortfolioSection(container, data, switchView) {
  const counts = {
    cost: (data.systemic_cost_overruns || []).length,
    manager: (data.shared_manager_overload || []).length,
    gaps: (data.systemic_lifecycle_gaps || []).length,
    customer: (data.shared_customer_risks || []).length,
    labor: (data.labor_allocation_anomalies || []).length,
    inventory: (data.high_risk_inventory_projects || []).length,
  };

  const firstRiskDim = DIM_ORDER.find((key) => counts[key] > 0) || "cost";
  if (!DIM_ORDER.includes(state.impactPortfolioDim)) {
    state.impactPortfolioDim = firstRiskDim;
  }
  if (!state.impactPortfolioDimPinned && counts[state.impactPortfolioDim] === 0) {
    state.impactPortfolioDim = firstRiskDim;
  }
  const activeDim = state.impactPortfolioDim;

  // 6 维切换已收口至左侧「共性风险雷达」二级小导航，主内容区直接呈现聚焦排行图与项目下钻
  container.innerHTML = `<section class="data-panel corr-dim-panel" id="impact-dim-panel"></section>`;
  const panelEl = container.querySelector("#impact-dim-panel");
  renderPortfolioDimensionPanel(panelEl, activeDim, data, switchView);
}
