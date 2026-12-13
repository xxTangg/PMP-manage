/** 单项目页签 1：项目概况（经营结论 → 三个最重要事项 → 相比上期变化 → 下一里程碑） */

import { state } from "../../state.js?v=3.9.0-pmap";
import { alertBadge, api, esc, fmtMoney, toast } from "../../api.js?v=3.9.0-pmap";
import { openVizDrawer } from "../../viz_drawer.js?v=3.9.0-pmap";
import { openCaseDrawer } from "../../case_drawer.js?v=3.9.0-pmap";

function renderTriageCard(triagePanel, project, rep, triggerTriage) {
  if (!triagePanel || !rep) return;
  triagePanel.hidden = false;
  const isRed = rep.ai_attention_level === "立即干预";
  const isOrg = rep.ai_attention_level === "重点观察";
  const isGrn = rep.ai_attention_level === "业务常态降噪";
  const lvlCls = isRed ? "badge-红" : isOrg ? "badge-橙" : isGrn ? "badge-ok" : "badge-status";
  const hyps = (rep.root_cause_hypotheses || []).slice(0, 3);
  const actions = rep.tailored_actions || {};

  triagePanel.innerHTML = `
    <div class="ai-exec-card">
      <div class="ai-exec-verdict">
        <div class="ai-exec-badges">
          <span class="badge ${lvlCls}">${esc(rep.ai_attention_level)}</span>
          <span class="badge badge-status">硬灯号 ${esc(rep.hard_alert_level || "—")}</span>
        </div>
        <div class="ai-exec-verdict-text">${esc(rep.executive_verdict || rep.raw_summary || "")}</div>
        <button type="button" class="btn btn-ghost btn-sm" id="btn-force-ai-triage">重新研判</button>
      </div>
      <div class="ai-exec-body">
        ${rep.noise_reduction_note ? `<div class="banner banner-blue detail-flush"><strong>风险降噪说明：</strong>${esc(rep.noise_reduction_note)}</div>` : ""}
        ${hyps.length ? `
          <div class="ai-action-cards">
            ${hyps.map((h, idx) => `
              <div class="ai-action-card">
                <div class="ai-action-card-head">
                  <span class="badge ${h.certainty === "程序确定事实" ? "badge-红" : "badge-黄"}">${h.certainty === "程序确定事实" ? "已确认" : "待核实"}</span>
                  ${(h.evidence_refs || []).length ? `<button type="button" class="btn btn-ghost btn-sm btn-xs" data-hyp-ev="${idx}">依据(${h.evidence_refs.length})</button>` : ""}
                </div>
                <strong class="ai-action-title">${esc(h.cause_type || `异常项 #${idx + 1}`)}</strong>
                <div class="ai-action-summary" title="${esc(h.summary || "")}">${esc(h.summary || "")}</div>
                ${h.verify_question ? `
                  <div class="ai-ask-box">
                    <span><strong>建议核查问题：</strong>${esc(h.verify_question)}</span>
                    <button type="button" class="btn btn-ghost btn-sm btn-xs" data-copy-q="${esc(h.verify_question)}">复制</button>
                  </div>
                ` : ""}
              </div>
            `).join("")}
          </div>
        ` : ""}
        <details class="compact-disclosure detail-flush-top">
          <summary class="muted detail-caption">展开各角色分工建议（PM / 销售 / 财务 / 管理层）</summary>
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
        toast("核查问题已复制");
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
            <h4>引用的原始证据锚点</h4>
            <ul class="detail-list">${(h.evidence_refs || []).map((r) => `<li><code>${esc(r)}</code></li>`).join("")}</ul>
          </div>
        `,
      });
    });
  });
}

export function renderOverviewPerspective(container, detail, forecast, projectCases = [], reload, switchView) {
  const { project: p, metrics: m } = detail;
  const openCases = (projectCases || []).filter((c) => c.case_status !== "已办结");
  const top3Cases = openCases.slice(0, 3);
  const latestChange = detail.latest_change || null;
  const milestones = m.schedule?.milestones || [];
  const nextMilestone = milestones.find((ms) => ms.status !== "已完成") || milestones[milestones.length - 1] || null;
  const wl = forecast?.waterline || null;

  container.innerHTML = `
    <!-- 1. 四项核心经营指标条（点击直接穿透到经营账） -->
    <section class="erp-doc-header" aria-label="核心经营指标">
      <dl class="erp-kpi-strip">
        <div class="erp-kpi-cell">
          <dt>合同金额</dt>
          <dd class="erp-kpi-val"><button type="button" class="erp-drill-btn" data-ov-goto="ledger">${m.has_contract ? fmtMoney(m.contract_amount) : "待补录"}</button></dd>
          <dd class="erp-kpi-sub">累计确收 ${fmtMoney(m.recognized_revenue)}</dd>
        </div>
        <div class="erp-kpi-cell">
          <dt>预计毛利率</dt>
          <dd class="erp-kpi-val ${m.margin_alert ? "text-red" : ""}"><button type="button" class="erp-drill-btn ${m.margin_alert ? "text-red" : ""}" data-ov-goto="ledger">${m.estimated_margin_reliable ? m.estimated_margin_rate + "%" : "待评估"}</button></dd>
          <dd class="erp-kpi-sub">控制线 ${m.target_margin_rate}%</dd>
        </div>
        <div class="erp-kpi-cell">
          <dt>满月逾期回款</dt>
          <dd class="erp-kpi-val ${m.receivable?.total_overdue_amount > 0 ? "text-red" : ""}"><button type="button" class="erp-drill-btn ${m.receivable?.total_overdue_amount > 0 ? "text-red" : ""}" data-ov-goto="ledger">${m.receivable?.assessment_status === "data_missing" ? "待评估" : fmtMoney(m.receivable?.total_overdue_amount || 0)}</button></dd>
          <dd class="erp-kpi-sub">净现金流 ${fmtMoney(m.net_cash_flow || 0)}</dd>
        </div>
        <div class="erp-kpi-cell">
          <dt>实际成本 / 预计完工</dt>
          <dd class="erp-kpi-val"><button type="button" class="erp-drill-btn" data-ov-goto="ledger">${fmtMoney(m.actual_cost || 0)}</button></dd>
          <dd class="erp-kpi-sub">预计完工 ${m.eac_reliable ? fmtMoney(m.eac_cost) : "待估算"}</dd>
        </div>
      </dl>
    </section>

    <!-- 2. 三个最重要经营事项（不铺满整页，点击直接打开统一问题抽屉） -->
    <section class="data-panel">
      <div class="data-panel-header">
        <h2 class="data-panel-title">当前最需关注的事项（显示前 3 项，共 ${openCases.length} 项未办结）</h2>
        <div style="display:flex; gap:8px;">
          <button type="button" class="btn btn-secondary btn-sm" data-ov-goto="issues">全部问题与整改 (${openCases.length}) →</button>
          <button type="button" class="btn btn-secondary btn-sm" data-ov-goto="process">查看流程与卡点</button>
        </div>
      </div>
      ${top3Cases.length ? `
        <div class="table-wrap">
          <table class="erp-warn-table">
            <thead>
              <tr>
                <th scope="col" style="width:68px;">等级</th>
                <th scope="col">核心问题与事实依据</th>
                <th scope="col" style="width:110px;text-align:right;">经营影响</th>
                <th scope="col" style="width:130px;">状态 / 经办</th>
                <th scope="col" style="width:96px;text-align:right;">下一步</th>
              </tr>
            </thead>
            <tbody>
              ${top3Cases.map((c) => `
                <tr class="erp-warn-row" data-ov-case="${c.id}">
                  <td>${alertBadge(c.alert_level)}</td>
                  <td>
                    <div class="erp-warn-title"><span class="badge badge-status" style="margin-right:4px;">${esc(c.category)}</span>${esc(c.title)}</div>
                    <div class="erp-warn-sub">${esc(c.confirmed_fact)}</div>
                  </td>
                  <td class="num" style="text-align:right;font-weight:600;color:${c.impact_amount > 0 ? "#cf1322" : "#595959"};">${esc(c.impact_label || "—")}</td>
                  <td>
                    <span class="badge ${c.case_status === "待复核" ? "badge-橙" : c.case_status === "待核实" ? "badge-红" : "badge-蓝"}">${esc(c.case_status)}</span>
                    <div class="muted" style="font-size:11.5px;margin-top:2px;">${esc(c.owner || "尚未分派")}</div>
                  </td>
                  <td style="text-align:right;">
                    <button type="button" class="btn btn-primary btn-sm btn-xs" data-ov-case="${c.id}">${c.case_status === "待核实" ? "核查分派" : c.case_status === "待复核" ? "复核裁定" : "提交复核"}</button>
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      ` : `<div class="detail-panel-body"><p class="muted detail-flush">当前项目无未办结经营问题。</p></div>`}
    </section>

    <!-- 3. 相比上期变化 + 下一里程碑 + 预算水位 -->
    <div class="grid-2">
      <section class="data-panel">
        <div class="data-panel-header"><h2 class="data-panel-title">相比上期变化</h2></div>
        <div class="detail-panel-body">
          ${latestChange ? `
            <div style="margin-bottom:6px;"><strong>整体趋势：</strong>${esc(latestChange.overall_trend || "平稳")}</div>
            ${(latestChange.risk_changes || []).length ? `
              <ul class="detail-list">
                ${latestChange.risk_changes.slice(0, 3).map((rc) => `<li><span class="badge badge-status">${esc(rc.status)}</span> ${esc(rc.title || rc.finding_key)}</li>`).join("")}
              </ul>
            ` : `<p class="muted detail-flush">本期与上期快照无显著风险项变动。</p>`}
          ` : `<p class="muted detail-flush">当前仅有单期数据快照，导入新周期月报后将自动对比变化。</p>`}
        </div>
      </section>

      <section class="data-panel">
        <div class="data-panel-header">
          <h2 class="data-panel-title">下一里程碑与预算水位</h2>
          <button type="button" class="link-action" data-ov-goto="process">查看完整进度 →</button>
        </div>
        <div class="detail-panel-body">
          ${nextMilestone ? `
            <div style="margin-bottom:8px;">
              <strong>${esc(nextMilestone.name || "下一阶段节点")}</strong>
              <span class="badge badge-status" style="margin-left:6px;">${esc(nextMilestone.status || "进行中")}</span>
              <div class="muted" style="font-size:12px;margin-top:2px;">计划完成日：${esc(nextMilestone.planned_end || nextMilestone.planned_date || "—")}${nextMilestone.delay_days > 0 ? ` · <span class="text-red">已延期 ${nextMilestone.delay_days} 天</span>` : ""}</div>
            </div>
          ` : `<p class="muted" style="margin:0 0 8px;">暂未维护里程碑计划。</p>`}
          ${wl ? `
            <div class="erp-compare-kv">
              预算已消耗 <strong>${wl.budget_waterline_pct ?? 0}%</strong>（${esc(wl.waterline_tier || "正常")}） ·
              趋势 <strong>${esc(forecast.trajectory_verdict)}（${forecast.slippage_score}分）</strong>
            </div>
          ` : ""}
        </div>
      </section>
    </div>

    <div id="ai-triage-panel" hidden></div>
    <div id="ai-diagnosis" class="detail-ai-panel" hidden></div>
  `;

  container.querySelectorAll("[data-ov-goto]").forEach((btn) => {
    btn.addEventListener("click", () => {
      switchView("detail", p.id, { detailTab: btn.dataset.ovGoto, preserveReturn: true });
    });
  });

  container.querySelectorAll("[data-ov-case]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      openCaseDrawer(Number(el.dataset.ovCase), { onUpdated: reload });
    });
  });

  const triagePanel = container.querySelector("#ai-triage-panel");
  const triggerTriage = async (force = false) => {
    triagePanel.hidden = false;
    triagePanel.innerHTML = '<div class="detail-ai-panel"><p class="muted detail-flush" role="status">正在生成项目综合诊断报告…</p></div>';
    try {
      const result = await api(`/api/ai/triage/${p.id}?force=${force ? "true" : "false"}`, { method: "POST" });
      renderTriageCard(triagePanel, p, result, triggerTriage);
    } catch (error) {
      triagePanel.innerHTML = `<div class="detail-ai-panel"><p class="text-red detail-flush" role="alert">${esc(error.message)}</p></div>`;
    }
  };
  container._triggerTriage = triggerTriage;

  if (state.detailTriggerTriage) {
    state.detailTriggerTriage = false;
    triggerTriage(false);
  }
}
