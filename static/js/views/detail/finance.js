/** 钱去哪了与全生命周期归因体检卡片（利润瀑布桥 / 4 栏生命周期归因树 / 四算与回款） */

import { api, esc, fmtMoney } from "../../api.js?v=2.5.0";
import { orderBridgeItems, renderCostStructureChart, renderProfitBridgeChart } from "../../charts.js?v=3.1.3";
import { closeVizDrawer, openVizDrawer } from "../../viz_drawer.js?v=3.1.0";

export function renderFinanceCard(container, detail, forecast = null, onJumpStage = null) {
  const m = detail.metrics;
  const dp = m.dual_profit_view;
  const attr = detail.attribution || {};
  const pa = attr.profit_and_cost || {};
  const ra = attr.receivable_and_invoice || {};
  const da = attr.delivery_and_bypass || {};
  const pg = (detail.project.program_group || "").trim();
  const signedMoney = (amount) => (amount > 0 ? "+" : "") + fmtMoney(amount);
  const tabs = container.querySelectorAll("[data-finance-tab]");
  const panel = container.querySelector("#finance-content");
  const bridgeItems = orderBridgeItems(dp.bridge_items);
  const bridgeItem = (item) => `<li><span>${esc(item.item)}</span><strong>${signedMoney(item.amount)}</strong></li>`;
  const steps = (items) => `<dl class="finance-steps">${items.map(([label, amount]) =>
    `<div><dt>${label}</dt><dd>${amount == null ? "待补" : fmtMoney(amount)}</dd></div>`).join("")}</dl>`;

  function show(key) {
    tabs.forEach((tab) => tab.setAttribute("aria-pressed", String(tab.dataset.financeTab === key)));
    if (key === "profit") {
      panel.innerHTML = `
        <dl class="finance-totals">
          <div><dt>账面利润（财务口径）</dt><dd>${fmtMoney(dp.financial_basis.profit)}</dd></div>
          <div><dt>${dp.management_basis.eac_included ? "预计完工利润" : "经营利润（缺剩余成本）"}</dt><dd class="${dp.management_basis.profit < 0 ? "text-red" : ""}">${fmtMoney(dp.management_basis.profit)}</dd></div>
          <div><dt>两边差了多少</dt><dd class="${dp.profit_gap < 0 ? "text-red" : ""}">${signedMoney(dp.profit_gap)}</dd></div>
        </dl>
        <ul class="gantt-legend" style="margin-top:12px;" aria-label="利润瀑布图图例">
          <li><i style="background:#16a34a;"></i>增利（收入）</li>
          <li><i style="background:#dc2626;"></i>减利（成本）</li>
          <li><i style="background:#334155;"></i>口径汇总</li>
        </ul>
        <div id="chart-profit-bridge" class="bridge-chart-wrap" role="img" aria-label="利润差额瀑布桥图"></div>
        ${bridgeItems.length ? `<details class="compact-disclosure"><summary class="muted" style="font-size:12px;">展开差额文字明细（${bridgeItems.length} 项）</summary><ul class="finance-differences">${bridgeItems.map(bridgeItem).join("")}</ul></details>` : ""}
      `;
      renderProfitBridgeChart("chart-profit-bridge", dp);
    } else if (key === "funnel") {
      panel.innerHTML = `
        <h3>成本四算</h3>
        ${steps([["投标预算", m.bid_budget || null], ["立项目标成本", m.has_budget ? m.target_cost : null],
          ["累计同期计划", m.period_plan.cum_planned_cost_to_date], ["累计实际成本", m.actual_cost]])}
        <h3>商业回款</h3>
        ${steps([["申报结算", m.commercial_funnel.submitted_settlement_amount], ["审定结算", m.commercial_funnel.approved_settlement_amount],
          ["累计确收", m.commercial_funnel.recognized_revenue], ["累计开票", m.commercial_funnel.invoiced_amount],
          ["到期应收", m.receivable.assessment_status === "evaluated" ? m.commercial_funnel.planned_receivable_to_date : null],
          ["累计实收", m.commercial_funnel.received_amount]])}
      `;
    } else {
      renderLifecyclePillars(panel, detail, forecast, { pa, ra, da, pg, attr }, onJumpStage);
    }
  }

  show("profit");
  tabs.forEach((tab) => tab.addEventListener("click", () => show(tab.dataset.financeTab)));
  const costs = container.querySelector("#cost-structure");
  costs.addEventListener("toggle", () => {
    if (costs.open) renderCostStructureChart("chart-cost-structure", m);
  });
}

function renderLifecyclePillars(panel, detail, forecast, { pa, ra, da, pg, attr }, onJumpStage) {
  const wl = forecast?.waterline || {};
  const rawPillars = (attr.lifecycle_pillars || []).map((pl) => ({ ...pl, items: [...(pl.items || [])] }));

  // 仅当后端尚未产出 cost:etc_understatement 时，用预测层兜底注入（不覆盖更严重的硬红线，且同步刷新责任人）
  const truthPillar = rawPillars.find((x) => x.key === "profit_truth");
  const hasEtc = truthPillar && truthPillar.items.some((x) => x.finding_key === "cost:etc_understatement");
  if (truthPillar && wl.etc_understatement_flag && !hasEtc) {
    truthPillar.items.push({
      finding_key: "forecast:etc_understatement",
      title: `申报剩余成本(ETC)疑似低估 ${fmtMoney(wl.etc_understatement_gap)}`,
      fact: `按当前燃尽速率推算 Trend-EAC 为 ${fmtMoney(wl.trend_eac)}，显著高于申报 EAC，存在把当期亏损往后拖的“刷信用卡”风险。`,
      alert_level: "橙",
      impact_amount: Number(wl.etc_understatement_gap || 0),
      policy_clause: "《销售项目管理办法》第37、44条",
      owner_name: `项目经理（${detail.project.project_manager || "待指定"}）`,
      stage_key: "execution_and_monitoring",
      stage_order: 7,
      stage_name: "执行监控",
      verify_action: "复核剩余工作量与在途外协/采购，重估真实 ETC。",
    });
    const sev = { 红: 4, 橙: 3, 黄: 2, 蓝: 1 };
    truthPillar.items.sort((a, b) =>
      (sev[b.alert_level] || 0) - (sev[a.alert_level] || 0)
      || (a.finding_key === "forecast:etc_understatement" ? 1 : 0) - (b.finding_key === "forecast:etc_understatement" ? 1 : 0)
      || (b.impact_amount || 0) - (a.impact_amount || 0)
    );
    const top = truthPillar.items[0];
    truthPillar.count = truthPillar.items.length;
    truthPillar.alert_level = top.alert_level;
    truthPillar.tone = top.alert_level === "红" ? "tone-red" : "tone-orange";
    truthPillar.headline = top.title;
    truthPillar.top_owner = top.owner_name || truthPillar.top_owner;
    truthPillar.total_impact_amount = Math.round((truthPillar.total_impact_amount + Number(wl.etc_understatement_gap || 0)) * 100) / 100;
  }

  const stagnant = attr.stagnant_items || [];
  const dotCls = (tone) => (tone === "tone-red" ? "red" : tone === "tone-orange" ? "amber" : "green");

  panel.innerHTML = `
    <div class="diag-tile-grid">
      ${rawPillars.map((pl) => {
        const metricText = pl.count === 0
          ? "正常"
          : (pl.total_impact_amount > 0 ? fmtMoney(pl.total_impact_amount) : `${pl.count} 项信号`);
        return `
          <button type="button" class="diag-tile ${pl.tone} is-clickable" data-pillar-key="${esc(pl.key)}">
            <div class="diag-tile-top">
              <span class="diag-tile-title"><span class="metro-dot ${dotCls(pl.tone)}"></span>${esc(pl.title)}</span>
              <span class="diag-tile-link">定位第 ${pl.primary_stage_order} 步 ›</span>
            </div>
            <div class="diag-tile-num">${esc(metricText)}</div>
            <div class="diag-tile-say">${esc(pl.headline)}</div>
            <div class="muted" style="font-size:11.5px;margin-top:2px;">
              ${pl.count > 0 ? `共 ${pl.count} 项 · 找谁：${esc(pl.top_owner)}` : esc(pl.subtitle)}
            </div>
          </button>
        `;
      }).join("")}
    </div>

    ${stagnant.length ? `<div class="banner banner-red" style="margin-top:10px;margin-bottom:0;">
      <span><strong>连续多期没动静的卡点（${stagnant.length} 项）：</strong>${stagnant.slice(0, 2).map((st) => esc(st.title)).join("；")}${stagnant.length > 2 ? ` 等 ${stagnant.length} 项` : ""}</span>
      <button type="button" class="btn btn-secondary btn-sm" id="btn-open-stagnant-drawer" style="flex-shrink:0;">看清单</button>
    </div>` : ""}
  `;

  panel.querySelectorAll("[data-pillar-key]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const pl = rawPillars.find((x) => x.key === btn.dataset.pillarKey);
      if (pl) openPillarDrawer(pl, detail, { pa, ra, da, pg }, onJumpStage);
    });
  });

  panel.querySelector("#btn-open-stagnant-drawer")?.addEventListener("click", () => {
    openVizDrawer({
      title: "跨期连续停滞事项清单",
      subtitle: detail.project.name,
      badgeHtml: `<span class="badge badge-红">连续停滞 ${stagnant.length} 项</span>`,
      bodyHtml: `<div class="sub-panel" style="margin:0;border-color:var(--red-border);background:var(--red-bg);">
        <h4>连续多期未解决的事项（${stagnant.length}）</h4>
        <ul style="margin:0;padding-left:18px;font-size:12.5px;line-height:1.65;">${stagnant.map((st) => `<li><strong>${esc(st.title)}</strong> <span class="muted">（首次发现 ${esc(st.first_seen_date || "—")} · 责任人 ${esc(st.owner || "—")}）</span></li>`).join("")}</ul>
      </div>`,
    });
  });
}

function openPillarDrawer(pl, detail, { pa, ra, da, pg }, onJumpStage) {
  const itemsHtml = pl.items.length
    ? pl.items.map((it) => `
        <div class="sub-panel" style="margin:0;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
            <span><span class="badge badge-${esc(it.alert_level)}">${esc(it.alert_level)}灯</span> <strong>${esc(it.title)}</strong></span>
            <button type="button" class="btn btn-ghost btn-sm" data-drawer-jump-stage="${esc(it.stage_key)}" style="padding:2px 8px;font-size:11.5px;">→ 第 ${it.stage_order} 步 · ${esc(it.stage_name)}</button>
          </div>
          <p style="margin:0 0 6px;font-size:12.5px;color:var(--text-secondary);line-height:1.55;">${esc(it.fact)}</p>
          <div class="muted" style="font-size:12px;">
            <strong>责任：</strong>${esc(it.owner_name || "—")} · <strong>依据：</strong>${esc(it.policy_clause || "—")}
            ${it.verify_action ? `<br/><strong>马上核查：</strong>${esc(it.verify_action)}` : ""}
          </div>
        </div>
      `).join("")
    : `<div class="corr-clear-strip">✓ 该维度目前干干净净，未检出异常归因。</div>`;

  let extraHtml = "";
  if (pl.key === "cash_collection") {
    const rcs = ra.five_level_root_causes || [];
    const unrec = Number(ra.business_reported_unreconciled || 0);
    extraHtml = `
      <dl class="finance-totals" style="grid-template-columns:repeat(2,minmax(0,1fr));">
        <div><dt>财务已核销回款</dt><dd>${fmtMoney(ra.financial_verified_received || 0)}</dd></div>
        <div><dt>业务已到账待核销</dt><dd class="${unrec > 0 ? "text-orange" : ""}">${fmtMoney(unrec)}</dd></div>
      </dl>
      ${rcs.length ? `<div class="sub-panel" style="margin:0;"><h4>5 级回款卡点明细（${rcs.length}）</h4><ul style="margin:0;padding-left:18px;font-size:12.5px;line-height:1.7;">${rcs.map((rc) => `<li><strong>${esc(rc.payment_node)}</strong>（未收 ${fmtMoney(rc.unpaid_amount)}）→ <span class="badge badge-橙">${esc(rc.root_cause_level)}</span></li>`).join("")}</ul></div>` : ""}
    `;
  } else if (pl.key === "profit_truth") {
    const rows = pa.cross_period_monthly_comparison || [];
    extraHtml = `
      <dl class="finance-totals" style="grid-template-columns:repeat(2,minmax(0,1fr));">
        <div><dt>未确权存货敞口</dt><dd>${fmtMoney(pa.unconfirmed_inventory_amount || 0)}</dd></div>
        <div><dt>跨期成本占比</dt><dd>${Number(pa.cross_period_ratio_pct || 0)}%</dd></div>
      </dl>
      ${rows.length ? `<div class="table-wrap"><table><thead><tr><th>月份</th><th class="num">财务记账月</th><th class="num">实际干活月</th><th class="num">差额</th></tr></thead><tbody>${rows.map((cp) => `<tr><td>${esc(cp.month)}</td><td class="num">${fmtMoney(cp.booked_amount)}</td><td class="num">${fmtMoney(cp.service_amount)}</td><td class="num ${cp.delta !== 0 ? "text-orange" : ""}">${cp.delta >= 0 ? "+" : ""}${fmtMoney(cp.delta)}</td></tr>`).join("")}</tbody></table></div>` : ""}
    `;
  } else if (pl.key === "business_scope") {
    const contracts = pa.by_contract || [];
    extraHtml = `
      ${contracts.length ? `<div class="sub-panel" style="margin:0;"><h4>单项目多合同拆分（${contracts.length} 份）</h4><div class="table-wrap"><table><thead><tr><th>合同</th><th class="num">合同额</th><th class="num">成本</th><th class="num">收入</th></tr></thead><tbody>${contracts.map((c) => `<tr><td>${esc(c.contract_no || c.title)}</td><td class="num">${fmtMoney(c.amount)}</td><td class="num">${fmtMoney(c.cost)}</td><td class="num">${fmtMoney(c.revenue)}</td></tr>`).join("")}</tbody></table></div></div>` : ""}
      <div id="drawer-pg-box">${pg ? `<p class="muted" style="margin:0;">正在加载项目群「${esc(pg)}」并表总账…</p>` : ""}</div>
    `;
  } else if (pl.key === "delivery_quality") {
    extraHtml = `
      <dl class="finance-totals" style="grid-template-columns:repeat(2,minmax(0,1fr));">
        <div><dt>团队月度离出率</dt><dd>${Number(da.monthly_churn_rate_pct || 0)}%</dd></div>
        <div><dt>口头进度核验</dt><dd>${da.unverified_progress_flag ? "缺佐证" : "正常"}</dd></div>
      </dl>
    `;
  }

  openVizDrawer({
    title: pl.title,
    subtitle: `${detail.project.name} · ${pl.subtitle}`,
    badgeHtml: `<span class="badge ${pl.count ? `badge-${esc(pl.alert_level)}` : "badge-ok"}">${pl.count ? `命中 ${pl.count} 项` : "正常"}</span>`,
    bodyHtml: `
      ${itemsHtml}
      ${extraHtml}
      <div style="display:flex;justify-content:flex-end;">
        <button type="button" class="btn btn-primary btn-sm" data-drawer-jump-stage="${esc(pl.primary_stage_key)}">定位到生命周期第 ${pl.primary_stage_order} 步（${esc(pl.primary_stage_name)}）→</button>
      </div>
    `,
    onBind: async (drawerBody) => {
      drawerBody.querySelectorAll("[data-drawer-jump-stage]").forEach((b) => {
        b.addEventListener("click", () => {
          const sk = b.dataset.drawerJumpStage;
          closeVizDrawer();
          if (typeof onJumpStage === "function") onJumpStage(sk);
        });
      });
      if (pl.key === "business_scope" && pg) {
        try {
          const cons = await api(`/api/programs/${encodeURIComponent(pg)}/consolidation`);
          const box = drawerBody.querySelector("#drawer-pg-box");
          if (box) {
            box.innerHTML = `<div class="sub-panel" style="margin:0;">
              <h4>项目群「${esc(cons.program_group)}」并表总账（${cons.project_count} 项 · 合并毛利率 ${cons.group_margin_rate_pct ?? "—"}%）</h4>
              <div class="table-wrap"><table>
                <thead><tr><th>项目</th><th class="num">合同额</th><th class="num">单项目毛利率</th><th class="num">较并表</th></tr></thead>
                <tbody>${(cons.projects || []).map((x) => `<tr><td>${esc(x.project_code)} · ${esc(x.name)}</td><td class="num">${fmtMoney(x.contract_amount)}</td><td class="num">${x.estimated_margin_rate == null ? "—" : x.estimated_margin_rate + "%"}</td><td class="num">${x.margin_delta_vs_group_pct == null ? "—" : (x.margin_delta_vs_group_pct > 0 ? "+" : "") + x.margin_delta_vs_group_pct + "pct"}</td></tr>`).join("")}</tbody>
              </table></div>
            </div>`;
          }
        } catch { /* ignore */ }
      }
    },
  });
}
