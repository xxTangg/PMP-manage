/** 单项目页签 2：经营账（回答五个核心经营问题：目标毛利 / 预计毛利 / 差额 / 利润减少原因 / 实际回款与节点核销） */

import { alertBadge, api, esc, fmtMoney } from "../../api.js?v=3.8.2-loop";
import { openVizDrawer } from "../../viz_drawer.js?v=3.8.2-loop";
import { openCaseDrawer } from "../../case_drawer.js?v=3.8.2-loop";
import { renderFinanceCard } from "./finance.js?v=3.8.2-loop";

function signedMoney(v) {
  if (v == null || Number.isNaN(Number(v))) return "—";
  const n = Number(v);
  return `${n > 0 ? "+" : ""}${fmtMoney(n)}`;
}

export function renderLedgerTab(container, detail, reload, switchView, onJumpStage = null) {
  const p = detail.project;
  const m = detail.metrics || {};
  const dp = m.dual_profit_view || {};
  const rec = m.receivable || {};
  const cf = m.commercial_funnel || {};
  const bl = detail.current_baseline || {};

  const contractAmt = Number(m.contract_amount || 0);
  const targetCost = Number(m.target_cost || 0);
  const actualCost = Number(m.actual_cost || 0);
  const hasEtc = bl.etc_cost != null && bl.etc_cost !== "";
  const etcCost = hasEtc ? Number(bl.etc_cost) : null;
  const eacCost = m.eac_reliable ? Number(m.eac_cost || 0) : null;

  const targetProfit = m.has_contract && m.has_budget ? contractAmt - targetCost : null;
  const estProfit = m.has_contract && eacCost != null ? contractAmt - eacCost : null;
  const profitDelta = targetProfit != null && estProfit != null ? estProfit - targetProfit : null;

  const costBreakdown = Array.isArray(m.cost_structure_variance) ? m.cost_structure_variance : [];
  const explainedOverrun = costBreakdown.reduce((acc, row) => acc + Math.max(0, Number(row.actual || 0) - Number(row.budget || 0)), 0);
  const totalEacOverrun = eacCost != null && m.has_budget ? Math.max(0, eacCost - targetCost) : 0;
  const unexplainedEtcGap = Math.max(0, totalEacOverrun - explainedOverrun);

  const paymentNodes = Array.isArray(rec.items) ? rec.items : [];
  const ledgerRows = Array.isArray(detail.ledgers) ? detail.ledgers : [];

  container.innerHTML = `
    <div class="page-stack">
      <!-- 首屏三组核心经营账：先回答利润，再看成本，最后看现金 -->
      <div class="erp-ledger-summary" aria-label="项目经营账核心汇总">
        <div class="erp-ledger-box">
          <div class="erp-ledger-box-title">
            <span>一、利润账（目标毛利 → 预计毛利）</span>
            <span class="badge ${profitDelta != null && profitDelta < 0 ? "badge-红" : "badge-ok"}">${profitDelta == null ? "待估算" : profitDelta < 0 ? "预计减利" : "符合目标"}</span>
          </div>
          <div class="erp-ledger-eq">
            <div>
              <div class="muted" style="font-size:11.5px;">预计毛利</div>
              <div class="erp-ledger-main ${estProfit != null && estProfit < 0 ? "text-red" : ""}">${estProfit == null ? "待估算" : fmtMoney(estProfit)}</div>
            </div>
            <div style="text-align:right;">
              <div class="muted" style="font-size:11.5px;">较目标毛利差额</div>
              <button type="button" class="erp-drill-btn ${profitDelta != null && profitDelta < 0 ? "text-red" : ""}" id="btn-drill-profit-delta">
                ${profitDelta == null ? "缺剩余成本估计" : signedMoney(profitDelta)}
              </button>
            </div>
          </div>
          <div class="erp-ledger-sub">
            <span>目标毛利：${targetProfit == null ? "待补基线" : fmtMoney(targetProfit)}</span>
            <span>预计毛利率：<strong>${m.estimated_margin_reliable ? m.estimated_margin_rate + "%" : "待评估"}</strong>（控制线 ${m.target_margin_rate}%）</span>
          </div>
        </div>

        <div class="erp-ledger-box">
          <div class="erp-ledger-box-title">
            <span>二、成本账（已发生 + 剩余估计 = 预计完工）</span>
            <span class="badge ${totalEacOverrun > 0 ? "badge-橙" : "badge-status"}">${hasEtc ? "含剩余估计" : "待估算"}</span>
          </div>
          <div class="erp-ledger-eq">
            <div>
              <div class="muted" style="font-size:11.5px;">预计完工成本（EAC）</div>
              <div class="erp-ledger-main ${totalEacOverrun > 0 ? "text-red" : ""}">${eacCost == null ? "待估算" : fmtMoney(eacCost)}</div>
            </div>
            <div style="text-align:right;">
              <div class="muted" style="font-size:11.5px;">目标成本基线</div>
              <div style="font-weight:600;font-size:14px;" class="num">${m.has_budget ? fmtMoney(targetCost) : "待补"}</div>
            </div>
          </div>
          <div class="erp-ledger-sub">
            <span>已发生：<strong>${fmtMoney(actualCost)}</strong></span>
            <span>申报剩余（ETC）：<strong>${etcCost == null ? "待估算" : fmtMoney(etcCost)}</strong></span>
          </div>
        </div>

        <div class="erp-ledger-box">
          <div class="erp-ledger-box-title">
            <span>三、资金账（计划到期应收 vs 累计实收）</span>
            <span class="badge ${rec.total_overdue_amount > 0 ? "badge-红" : "badge-ok"}">${rec.total_overdue_amount > 0 ? "存在未收" : "回款正常"}</span>
          </div>
          <div class="erp-ledger-eq">
            <div>
              <div class="muted" style="font-size:11.5px;">满月逾期未收</div>
              <div class="erp-ledger-main ${rec.total_overdue_amount > 0 ? "text-red" : ""}">${rec.assessment_status === "data_missing" ? "待评估" : fmtMoney(rec.total_overdue_amount || 0)}</div>
            </div>
            <div style="text-align:right;">
              <div class="muted" style="font-size:11.5px;">累计实收 / 净现金流</div>
              <div style="font-weight:600;font-size:13.5px;" class="num">${fmtMoney(cf.received_amount || 0)}</div>
            </div>
          </div>
          <div class="erp-ledger-sub">
            <span>计划到期应收：${cf.planned_receivable_to_date != null ? fmtMoney(cf.planned_receivable_to_date) : "待核"}</span>
            <span>净现金流：<strong class="${(m.net_cash_flow || 0) < 0 ? "text-red" : ""}">${fmtMoney(m.net_cash_flow || 0)}</strong></span>
          </div>
        </div>
      </div>

      <!-- 一、成本科目偏差穿透表（单列未解释的剩余估计差额，不硬凑） -->
      <section class="data-panel">
        <div class="data-panel-header">
          <h2 class="data-panel-title">成本科目偏差与金额穿透（点击科目查看业务流水明细）</h2>
          <span class="data-panel-caption">事实发生额与未来剩余成本分栏核算 · 数据截至 ${esc(p.data_as_of || "最新")}</span>
        </div>
        <div class="table-wrap">
          <table class="erp-warn-table">
            <thead>
              <tr>
                <th scope="col">成本科目</th>
                <th scope="col" style="text-align:right;">目标预算</th>
                <th scope="col" style="text-align:right;">累计已发生</th>
                <th scope="col" style="text-align:right;">已发生偏差</th>
                <th scope="col" style="text-align:right;">预算使用率</th>
                <th scope="col" style="width:110px;text-align:right;">流水穿透</th>
              </tr>
            </thead>
            <tbody>
              ${costBreakdown.length ? costBreakdown.map((row) => {
                const b = Number(row.budget || 0);
                const a = Number(row.actual || 0);
                const diff = a - b;
                const pct = b > 0 ? Math.round((a / b) * 1000) / 10 : null;
                return `
                  <tr class="erp-warn-row" data-drill-cost-cat="${esc(row.category)}">
                    <td><strong>${esc(row.category)}</strong></td>
                    <td class="num" style="text-align:right;">${fmtMoney(b)}</td>
                    <td class="num" style="text-align:right;">${fmtMoney(a)}</td>
                    <td class="num" style="text-align:right;font-weight:600;color:${diff > 0 ? "#cf1322" : "#389e0d"};">${signedMoney(diff)}</td>
                    <td class="num" style="text-align:right;">${pct == null ? "—" : pct + "%"}</td>
                    <td style="text-align:right;"><button type="button" class="link-action" data-drill-cost-cat="${esc(row.category)}">看明细流水</button></td>
                  </tr>
                `;
              }).join("") : `<tr><td colspan="6" class="muted" style="text-align:center;padding:16px;">暂无分项成本基线数据</td></tr>`}
              ${unexplainedEtcGap > 0 ? `
                <tr style="background:#fffbe6;">
                  <td><strong>未来剩余成本（ETC）引起的预计超支差额</strong><div class="erp-warn-sub">已发生科目超支 ${fmtMoney(explainedOverrun)}，其余 ${fmtMoney(unexplainedEtcGap)} 来自未来待发生工作量估计，需按任务与分包承诺复核，不归入已超支科目。</div></td>
                  <td class="num" style="text-align:right;">—</td>
                  <td class="num" style="text-align:right;">${etcCost == null ? "待估算" : fmtMoney(etcCost)}</td>
                  <td class="num text-red" style="text-align:right;font-weight:600;">+${fmtMoney(unexplainedEtcGap)}</td>
                  <td class="num" style="text-align:right;">预测口径</td>
                  <td style="text-align:right;"><button type="button" class="link-action" id="btn-open-cost-case">关联问题</button></td>
                </tr>
              ` : ""}
            </tbody>
          </table>
        </div>
      </section>

      <!-- 二、合同收款节点台账（区分未达条件 / 条件待核 / 到期未收 / 待核销） -->
      <section class="data-panel">
        <div class="data-panel-header">
          <h2 class="data-panel-title">合同收款节点与回款核销台账（${paymentNodes.length} 个节点）</h2>
          <span class="data-panel-caption">缺少明确收款匹配时按日期暂配，不直接认定客户违约</span>
        </div>
        ${paymentNodes.length ? `
          <div class="table-wrap">
            <table class="erp-warn-table">
              <thead>
                <tr>
                  <th scope="col">付款节点</th>
                  <th scope="col" style="width:104px;">计划收款日</th>
                  <th scope="col" style="text-align:right;">计划金额</th>
                  <th scope="col" style="text-align:right;">已匹配回款</th>
                  <th scope="col" style="text-align:right;">未收余额</th>
                  <th scope="col" style="width:120px;">节点状态</th>
                  <th scope="col" style="width:96px;text-align:right;">核查</th>
                </tr>
              </thead>
              <tbody>
                ${paymentNodes.map((n, idx) => {
                  const recvAmt = Number(n.received_covered ?? n.received_amount ?? 0);
                  const unpaid = Math.max(0, Number(n.unpaid_amount ?? (Number(n.planned_amount || 0) - recvAmt)));
                  const overDays = Number(n.overdue_days || 0);
                  const stLabel = unpaid <= 0 ? "已收清" : overDays > 0 ? `超计划日 ${overDays} 天` : "未到期";
                  const stCls = unpaid <= 0 ? "badge-ok" : overDays >= 30 ? "badge-红" : overDays > 0 ? "badge-橙" : "badge-status";
                  const condText = n.payment_condition || n.precondition_message || n.overdue_root_cause || "";
                  return `
                    <tr class="erp-warn-row" data-drill-payment="${idx}">
                      <td>
                        <strong>${esc(n.name || n.milestone_name || `节点 ${idx + 1}`)}</strong>
                        ${condText ? `<div class="erp-warn-sub">${esc(condText)}</div>` : ""}
                      </td>
                      <td class="num">${esc(n.planned_date || "—")}</td>
                      <td class="num" style="text-align:right;">${fmtMoney(n.planned_amount || 0)}</td>
                      <td class="num" style="text-align:right;">${fmtMoney(recvAmt)}</td>
                      <td class="num" style="text-align:right;font-weight:600;color:${unpaid > 0 && overDays > 0 ? "#cf1322" : "#262626"};">${fmtMoney(unpaid)}</td>
                      <td><span class="badge ${stCls}">${esc(stLabel)}</span></td>
                      <td style="text-align:right;"><button type="button" class="link-action" data-drill-payment="${idx}">核查依据</button></td>
                    </tr>
                  `;
                }).join("")}
              </tbody>
            </table>
          </div>
        ` : `<div class="detail-panel-body"><p class="muted detail-flush">当前项目尚未维护合同付款计划节点，可在「数据中心」补录。</p></div>`}
      </section>

      <!-- 三、业务与财务对账（保留成熟的利润瀑布桥与四算对账） -->
      <section class="data-panel" aria-labelledby="ledger-finance-title">
        <div class="data-panel-header">
          <h2 id="ledger-finance-title" class="data-panel-title">业务与财务对账及归因明细</h2>
          <div class="seg-tabs" aria-label="财务对账口径">
            <button type="button" class="seg-tab" data-finance-tab="profit" aria-controls="finance-content">利润偏差瀑布</button>
            <button type="button" class="seg-tab" data-finance-tab="funnel" aria-controls="finance-content">四算与回款漏斗</button>
            <button type="button" class="seg-tab" data-finance-tab="attribution" aria-controls="finance-content">责任归因明细</button>
          </div>
        </div>
        <div class="detail-panel-body">
          <div id="finance-content"></div>
          <details id="cost-structure" class="compact-disclosure"><summary>展开分项预算偏差柱图</summary>
            <div id="chart-cost-structure" class="chart-box-sm"></div></details>
        </div>
      </section>
    </div>
  `;

  renderFinanceCard(container, detail, onJumpStage);

  // 点击利润差额：公式与依据抽屉
  container.querySelector("#btn-drill-profit-delta")?.addEventListener("click", () => {
    openVizDrawer({
      title: "预计毛利差额核算依据",
      subtitle: `${p.project_code || ""} ${p.name} · 截至 ${p.data_as_of || "最新"}`,
      badgeHtml: alertBadge(m.overall_alert_level),
      bodyHtml: `
        <div class="sub-panel detail-flush">
          <h4>计算公式（同合同收入假设下）</h4>
          <ul class="detail-list">
            <li>合同收入口径：<strong>${fmtMoney(contractAmt)}</strong></li>
            <li>目标毛利 = 合同收入 − 目标成本 = ${fmtMoney(contractAmt)} − ${fmtMoney(targetCost)} = <strong>${targetProfit == null ? "待补" : fmtMoney(targetProfit)}</strong></li>
            <li>预计完工成本（EAC）= 实际已发生（${fmtMoney(actualCost)}）+ 剩余成本估计（${etcCost == null ? "待估算" : fmtMoney(etcCost)}）= <strong>${eacCost == null ? "待估算" : fmtMoney(eacCost)}</strong></li>
            <li>预计毛利差额 = 预计毛利 − 目标毛利 = <strong class="${profitDelta < 0 ? "text-red" : ""}">${signedMoney(profitDelta)}</strong></li>
          </ul>
        </div>
        <div class="sub-panel detail-flush">
          <h4>差额构成拆分</h4>
          <p class="detail-copy detail-flush">已发生成本科目超支合计 <strong>${fmtMoney(explainedOverrun)}</strong>；剩余未解释预测超支 <strong>${fmtMoney(unexplainedEtcGap)}</strong>（来自未来工作量与分包剩余估计）。</p>
        </div>
      `,
    });
  });

  // 点击成本科目：展开该科目原始业务流水
  container.querySelectorAll("[data-drill-cost-cat]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      const cat = el.dataset.drillCostCat;
      const rows = ledgerRows.filter((r) => (r.entry_type === "实际成本" || r.entry_type === "成本") && r.category === cat);
      openVizDrawer({
        title: `成本科目明细：${cat}`,
        subtitle: `${p.name} · 共 ${rows.length} 笔有效流水`,
        badgeHtml: `<span class="badge badge-status">事实流水</span>`,
        bodyHtml: rows.length
          ? `<div class="table-wrap"><table class="data-table">
              <thead><tr><th>发生日期</th><th class="num">金额</th><th>说明 / 来源</th></tr></thead>
              <tbody>${rows.map((r) => `<tr><td class="num">${esc(r.occurred_date || "—")}</td><td class="num"><strong>${fmtMoney(r.amount)}</strong></td><td>${esc(r.description || "—")}<div class="muted" style="font-size:11.5px;">${esc(r.source_ref || r.data_source_trust || "")}</div></td></tr>`).join("")}</tbody>
            </table></div>`
          : `<div class="empty-state">该科目暂无独立明细流水（可能来自汇总导入表，请在数据中心查看导入批次）。</div>`,
      });
    });
  });

  // 点击收款节点：优先打开关联的回款经营问题抽屉，否则展示节点核查详情
  const openLinkedCase = async (keyword) => {
    try {
      const res = await api(`/api/cases?project_id=${p.id}`);
      const hit = (res.items || []).find((x) => String(x.category || "").includes(keyword) || String(x.title || "").includes(keyword));
      if (hit) {
        openCaseDrawer(hit.id, { onUpdated: reload });
        return true;
      }
    } catch { /* ignore */ }
    return false;
  };

  container.querySelector("#btn-open-cost-case")?.addEventListener("click", async () => {
    const ok = await openLinkedCase("成本");
    if (!ok) switchView("detail", p.id, { detailTab: "issues", preserveReturn: true });
  });

  container.querySelectorAll("[data-drill-payment]").forEach((el) => {
    el.addEventListener("click", async (e) => {
      e.stopPropagation();
      const ok = await openLinkedCase("回款");
      if (ok) return;
      const n = paymentNodes[Number(el.dataset.drillPayment)];
      if (!n) return;
      openVizDrawer({
        title: `付款节点核查：${n.milestone_name || n.name || "付款节点"}`,
        subtitle: p.name,
        badgeHtml: `<span class="badge badge-status">计划日 ${esc(n.planned_date || "—")}</span>`,
        bodyHtml: `
          <div class="sub-panel detail-flush">
            <ul class="detail-list">
              <li>计划金额：<strong>${fmtMoney(n.planned_amount || 0)}</strong></li>
              <li>已匹配回款：<strong>${fmtMoney(n.received_covered ?? n.received_amount ?? 0)}</strong></li>
              <li>剩余未收：<strong>${fmtMoney(n.unpaid_amount || 0)}</strong></li>
              <li>前置条件说明：${esc(n.payment_condition || n.precondition_message || n.overdue_root_cause || "未绑定合同前置条件，请核对主合同付款条款及验收签认单。")}</li>
            </ul>
          </div>
        `,
      });
    });
  });
}
