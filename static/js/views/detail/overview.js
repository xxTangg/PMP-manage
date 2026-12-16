/** 单项目页签 1：项目概况（经营结论 → 三个最重要事项 → 相比上期变化 → 下一里程碑） */

import { state } from "../../state.js?v=5.3.0";
import { alertBadge, api, esc, fmtMoney, toast } from "../../api.js?v=5.3.0";
import { openVizDrawer } from "../../viz_drawer.js?v=5.3.0";
import { openCaseDrawer } from "../../case_drawer.js?v=5.3.0";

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
            <h4>引用的原始凭据</h4>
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
  const sch = m.schedule || {};
  const rec = m.receivable || {};
  const cf = m.commercial_funnel || {};
  const dc = detail.data_completeness || {};
  const margins = m.five_margin_views || {};
  const pAttr = m.profit_attribution || {};
  const milestones = sch.milestones || [];
  const nextMilestone = milestones.find((ms) => ms.status !== "已完成") || milestones[milestones.length - 1] || null;
  const delayedMs = milestones.filter((ms) => ms.is_delayed);
  const unverifiedMs = milestones.filter((ms) => ms.completion_evidence_missing);
  const recvRootCauses = (detail.attribution?.receivable_and_invoice?.five_level_root_causes) || [];
  const findings = detail.findings || [];
  const correlations = detail.correlations || [];
  const topCorr = correlations[0] || null;
  const topCase = openCases[0] || null;

  const fmtOptMoney = (val) => (val == null ? "数据不足" : fmtMoney(val));
  const estProfit = margins.estimated_eac?.profit ?? (m.estimated_gross_profit_reliable ? m.estimated_gross_profit : null);
  const origProfit = margins.original_target?.profit;
  const estLoss = estProfit != null && origProfit != null ? Math.max(0, origProfit - estProfit) : null;

  const top5Cases = openCases.slice(0, 5);

  container.innerHTML = `
    <!-- 1. 经营状态总览条 -->
    <section class="data-panel" aria-label="项目经营状态">
      <div class="data-panel-header">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
          <h2 class="data-panel-title">项目经营结论</h2>
          <span class="muted">${esc(p.business_type)} · ${esc(p.scale_level)}规模 · 当前环节：${esc(detail.process_lifecycle?.current_stage ? `${detail.process_lifecycle.current_stage.key} ${detail.process_lifecycle.current_stage.name}` : p.status)}</span>
        </div>
        <div class="panel-actions">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-ov-completeness">数据可信度 ${dc.credibility_score ?? 0}分</button>
          <button type="button" class="btn btn-ghost btn-sm" data-ov-goto="settlement">${p.status === "商机筹备" ? "商机转立项 →" : "验收交付 →"}</button>
          <button type="button" class="btn btn-ghost btn-sm" data-ov-goto="ai_analysis">AI 深度分析 →</button>
        </div>
      </div>
      <div class="detail-panel-body">
        <dl class="erp-kpi-strip">
          <div class="erp-kpi-cell">
            <dt>综合预警</dt>
            <dd class="erp-kpi-val">${alertBadge(m.overall_alert_level)}</dd>
            ${(m.alert_reasons || []).length ? `<dd class="erp-kpi-sub">${esc(m.alert_reasons.slice(0, 2).join(" · "))}</dd>` : ""}
          </div>
          <div class="erp-kpi-cell">
            <dt>未结经营风险</dt>
            <dd class="erp-kpi-val ${openCases.length ? "text-red" : ""}"><button type="button" class="erp-drill-btn ${openCases.length ? "text-red" : ""}" data-ov-goto="issues">${openCases.length} 项</button></dd>
            <dd class="erp-kpi-sub">待认领 ${openCases.filter((c) => c.case_status === "待核实").length} · 持续关注 ${openCases.filter((c) => c.case_status === "风险仍存在").length}</dd>
          </div>
          <div class="erp-kpi-cell">
            <dt>数据完整度</dt>
            <dd class="erp-kpi-val"><button type="button" class="erp-drill-btn" id="btn-ov-completeness-2">${dc.confirmed_count ?? 0} / ${dc.applicable_count ?? 0}</button></dd>
            ${(dc.missing_count || dc.conflict_count) ? `<dd class="erp-kpi-sub">缺失 ${dc.missing_count ?? 0} · 冲突 ${dc.conflict_count ?? 0}</dd>` : ""}
          </div>
          <div class="erp-kpi-cell">
            <dt>较上期变化</dt>
            <dd class="erp-kpi-val" style="font-size:15px;">${esc(latestChange ? latestChange.overall_trend : "单期数据")}</dd>
            ${latestChange ? `<dd class="erp-kpi-sub">${esc(latestChange.prev_date)} → ${esc(latestChange.curr_date)}</dd>` : ""}
          </div>
        </dl>
      </div>
    </section>

    <!-- 2. 经营四维导览（一页看清全貌，状态徽标指示优先进入哪个页签） -->
    <div class="grid-2">
      <section class="data-panel" aria-label="盈利与毛利">
        <div class="data-panel-header">
          <div style="display:flex;align-items:center;gap:8px;">
            <h2 class="data-panel-title">盈利与毛利</h2>
            <span class="badge ${estProfit != null && estProfit < 0 ? "badge-红" : estLoss > 0 ? "badge-橙" : estProfit == null ? "badge-status" : "badge-ok"}">${estProfit != null && estProfit < 0 ? "预计亏损" : estLoss > 0 ? "预计减利" : estProfit == null ? "待补ETC" : "受控"}</span>
          </div>
          <button type="button" class="link-action" data-ov-goto="ledger">查经营账明细 →</button>
        </div>
        <div class="detail-panel-body">
          <table class="erp-kv-table">
            <tbody>
              <tr><th>原始 / 当前目标</th><td class="num" style="text-align:left;"><strong>${fmtOptMoney(origProfit)}</strong>（${margins.original_target?.margin_rate_pct != null ? margins.original_target.margin_rate_pct + "%" : "—"}） / <strong>${fmtOptMoney(margins.current_target?.profit)}</strong></td></tr>
              <tr><th>预计完工利润</th><td class="num" style="text-align:left;"><strong>${fmtOptMoney(estProfit)}</strong>（${m.estimated_margin_reliable ? m.estimated_margin_rate + "%" : esc(m.margin_status || "缺ETC")}）</td></tr>
              <tr><th>账面 / 决算利润</th><td class="num" style="text-align:left;">${fmtOptMoney(margins.financial_booked?.profit)} / ${fmtOptMoney(margins.final_settlement?.profit)}</td></tr>
              <tr><th>较原目标变化</th><td class="num" style="text-align:left;"><strong class="${estLoss > 0 ? "text-red" : ""}">${pAttr.vs_original_profit_delta == null ? "缺ETC" : (pAttr.vs_original_profit_delta >= 0 ? "+" : "") + fmtMoney(pAttr.vs_original_profit_delta)}</strong>${m.baseline_adjusted ? `（含批准调基 ${fmtMoney(m.baseline_cost_adjustment)}）` : ""}</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="data-panel" aria-label="进度与交付">
        <div class="data-panel-header">
          <div style="display:flex;align-items:center;gap:8px;">
            <h2 class="data-panel-title">进度与交付</h2>
            ${alertBadge(sch.alert_level || "未评估")}
          </div>
          <button type="button" class="link-action" data-ov-goto="process">查业务流程 →</button>
        </div>
        <div class="detail-panel-body">
          <table class="erp-kv-table">
            <tbody>
              <tr><th>进度判断</th><td><strong>${esc(sch.label || "数据不足")}</strong></td></tr>
              <tr><th>工期消耗</th><td class="num" style="text-align:left;">已耗 <strong>${sch.actual_elapsed_days != null ? sch.actual_elapsed_days : "—"}</strong> / 计划 <strong>${sch.planned_duration_days > 0 ? sch.planned_duration_days : "待补"}</strong> 天${sch.delay_ratio_reliable ? `（${sch.delay_days >= 0 ? "+" : ""}${sch.delay_days}天）` : ""}</td></tr>
              <tr><th>里程碑异常</th><td>延期 <strong>${delayedMs.length}</strong> 个（最长 ${sch.max_milestone_delay_days || 0} 天）${unverifiedMs.length ? ` · 缺凭据 <strong class="text-orange">${unverifiedMs.length}</strong> 个` : ""}</td></tr>
              <tr><th>下一重点节点</th><td>${nextMilestone ? `<strong>${esc(nextMilestone.name)}</strong>（${esc(nextMilestone.planned_end || "—")} · ${esc(nextMilestone.status)}）` : "—"}</td></tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>

    <div class="grid-2">
      <section class="data-panel" aria-label="回款与资金">
        <div class="data-panel-header">
          <div style="display:flex;align-items:center;gap:8px;">
            <h2 class="data-panel-title">回款与资金</h2>
            <span class="badge ${(rec.total_overdue_amount || 0) > 0 ? "badge-红" : (rec.due_unpaid_amount || 0) > 0 ? "badge-橙" : rec.assessment_status === "data_missing" ? "badge-status" : "badge-ok"}">${(rec.total_overdue_amount || 0) > 0 ? "存在满月逾期" : (rec.due_unpaid_amount || 0) > 0 ? "有到期未收" : rec.assessment_status === "data_missing" ? "待补计划" : "回款正常"}</span>
          </div>
          <button type="button" class="link-action" data-ov-goto="ledger">查收款核销 →</button>
        </div>
        <div class="detail-panel-body">
          <table class="erp-kv-table">
            <tbody>
              <tr><th>合同 / 已确收</th><td class="num" style="text-align:left;"><strong>${fmtMoney(rec.contract_receivable_total ?? m.contract_amount)}</strong> / ${fmtMoney(m.recognized_revenue)}</td></tr>
              <tr><th>已开票 / 实收</th><td class="num" style="text-align:left;">${m.has_invoice_records ? fmtMoney(m.invoiced_amount) : "缺开票记录"} / <strong>${fmtMoney(m.received_amount)}</strong></td></tr>
              <tr><th>到期未收</th><td class="num" style="text-align:left;"><strong class="${(rec.due_unpaid_amount || 0) > 0 ? "text-red" : ""}">${rec.assessment_status === "data_missing" ? "数据不足" : fmtMoney(rec.due_unpaid_amount || 0)}</strong>${(rec.total_overdue_amount || 0) > 0 ? `（满月督办 ${fmtMoney(rec.total_overdue_amount)}）` : ""}</td></tr>
              <tr><th>督办责任</th><td><strong>${esc(rec.supervision_level || "—")}</strong>${rec.current_owner_role ? ` · ${esc(rec.current_owner_role)}` : ""}</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="data-panel" aria-label="核心风险归因">
        <div class="data-panel-header">
          <div style="display:flex;align-items:center;gap:8px;">
            <h2 class="data-panel-title">核心风险归因</h2>
            ${openCases.length ? `<span class="badge badge-红">${openCases.length} 项待处理</span>` : `<span class="badge badge-ok">无未结风险</span>`}
          </div>
          <button type="button" class="link-action" data-ov-goto="issues">处理风险问题 →</button>
        </div>
        <div class="detail-panel-body">
          ${topCorr ? `
            <table class="erp-kv-table">
              <tbody>
                <tr><th>归因定性</th><td><span class="badge badge-status">${esc(topCorr.certainty_level || topCorr.certainty)}</span> · 涉及 <strong class="${(topCorr.impact_amount || 0) > 0 ? "text-red" : ""}">${fmtMoney(topCorr.impact_amount || 0)}</strong></td></tr>
                <tr><th>核心事实</th><td>${esc(topCorr.confirmed_facts)}</td></tr>
                <tr><th>制度依据</th><td><strong>${esc(topCorr.policy_clause || "《销售项目管理办法》")}</strong></td></tr>
              </tbody>
            </table>
          ` : findings.length ? `
            <table class="erp-kv-table">
              <tbody>
                <tr><th>首要异常</th><td>${esc(findings[0].fact)}</td></tr>
                <tr><th>制度依据</th><td><strong>${esc(findings[0].policy_clause || "—")}</strong></td></tr>
              </tbody>
            </table>
          ` : `<div class="muted">当前未检测到跨维度风险关联。</div>`}
        </div>
      </section>
    </div>

    <!-- 3. 重点待处理风险（L1 单行台账，详情下沉至诊断抽屉） -->
    <section class="data-panel" aria-label="重点待处理风险">
      <div class="data-panel-header">
        <h2 class="data-panel-title">重点待处理风险（${openCases.length} 项）</h2>
        <button type="button" class="btn btn-secondary btn-sm" data-ov-goto="issues">全部风险问题 →</button>
      </div>
      ${top5Cases.length ? `
        <div class="table-wrap">
          <table class="erp-ledger-table">
            <thead>
              <tr>
                <th scope="col" style="width:64px;">等级</th>
                <th scope="col" style="width:110px;">风险类别</th>
                <th scope="col">风险事项</th>
                <th scope="col" class="num" style="width:104px;">经营影响</th>
                <th scope="col" style="width:120px;">责任人 / 目标日</th>
                <th scope="col" style="width:76px;text-align:right;">操作</th>
              </tr>
            </thead>
            <tbody>
              ${top5Cases.map((c) => `
                <tr class="erp-warn-row" data-ov-case="${c.id}">
                  <td>${alertBadge(c.alert_level)}</td>
                  <td style="white-space:nowrap;color:var(--text-secondary);">${esc(c.category || "—")}</td>
                  <td title="${esc(c.action_plan || c.confirmed_fact || "")}"><span class="erp-cell-title">${esc(c.title)}</span></td>
                  <td class="num" style="font-weight:600;color:${c.impact_amount > 0 ? "var(--red-fg)" : "var(--muted)"};">${esc(c.impact_label || "—")}</td>
                  <td style="white-space:nowrap;">
                    <span>${esc(c.owner || "—")}</span>
                    ${c.due_date ? `<div class="${c.is_overdue ? "text-red" : "muted"}" style="font-size:11.5px;">${esc(c.due_date)}${c.is_overdue ? " 超期" : ""}</div>` : ""}
                  </td>
                  <td style="text-align:right;white-space:nowrap;">
                    <button type="button" class="link-action" data-ov-case="${c.id}">诊断</button>
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      ` : `<div class="detail-panel-body"><p class="muted detail-flush">当前项目无未办结经营风险。</p></div>`}
    </section>

    <div id="ai-triage-panel" hidden></div>
    <div id="ai-diagnosis" class="detail-ai-panel" hidden></div>
  `;

  const openCompletenessDrawer = () => {
    const items = dc.items || [];
    openVizDrawer({
      title: `18 维经营数据完整性与可信度检查`,
      subtitle: `${p.name} · 综合评分 ${dc.credibility_score ?? 0}分（${dc.credibility_grade || "部分可信"}）`,
      badgeHtml: `<span class="badge badge-status">截至 ${esc(dc.as_of_date || m.as_of_date)}</span>`,
      bodyHtml: `
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>资料维度</th><th>数据状态</th><th>责任部门</th><th>影响判断 / 补充方式</th></tr></thead>
            <tbody>
              ${items.map((it) => `
                <tr>
                  <td><strong>${esc(it.name)}</strong><div class="muted" style="font-size:11px;">来源：${esc(it.data_source)} · 更新：${esc(it.last_updated_at)}</div></td>
                  <td><span class="badge ${it.status === "已确认" ? "badge-ok" : it.status === "数据不足" || it.status === "数据冲突" ? "badge-红" : it.status === "不适用" ? "badge-status" : "badge-橙"}">${esc(it.status)}</span></td>
                  <td>${esc(it.responsible_dept)}</td>
                  <td><div style="font-size:12px;">${esc((it.affected_judgments || []).join("、"))}</div><div class="muted" style="font-size:11px;">${esc(it.remediation_hint)}</div></td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      `,
    });
  };
  container.querySelector("#btn-ov-completeness")?.addEventListener("click", openCompletenessDrawer);
  container.querySelector("#btn-ov-completeness-2")?.addEventListener("click", openCompletenessDrawer);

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
