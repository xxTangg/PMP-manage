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

  container.innerHTML = `
    <!-- 1. 第一问：项目现在怎么样？ -->
    <section class="data-panel" aria-label="一、项目现在怎么样">
      <div class="data-panel-header">
        <div>
          <h2 class="data-panel-title">一、项目现在怎么样？</h2>
          <div class="data-panel-caption">${esc(p.business_type)} · ${esc(p.scale_level)}规模 · ${esc(p.decision_type)} · 当前环节：<strong>${esc(detail.process_lifecycle?.current_stage ? `${detail.process_lifecycle.current_stage.key} ${detail.process_lifecycle.current_stage.name}` : p.status)}</strong></div>
        </div>
        <div style="display:flex; gap:8px; align-items:center;">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-ov-completeness">数据可信度：${esc(dc.credibility_grade || "部分可信")}（${dc.credibility_score ?? 0}分）</button>
          <button type="button" class="btn btn-ghost btn-sm" data-ov-goto="process">流程与进度 →</button>
        </div>
      </div>
      <div class="detail-panel-body">
        <dl class="erp-kpi-strip">
          <div class="erp-kpi-cell">
            <dt>综合经营判断</dt>
            <dd class="erp-kpi-val">${alertBadge(m.overall_alert_level)}</dd>
            <dd class="erp-kpi-sub">${(m.alert_reasons || []).length ? esc(m.alert_reasons.slice(0, 3).join(" · ")) : "暂无红橙黄预警"}</dd>
          </div>
          <div class="erp-kpi-cell">
            <dt>待办经营问题</dt>
            <dd class="erp-kpi-val ${openCases.length ? "text-red" : ""}"><button type="button" class="erp-drill-btn ${openCases.length ? "text-red" : ""}" data-ov-goto="issues">${openCases.length} 项未办结</button></dd>
            <dd class="erp-kpi-sub">待核实 ${openCases.filter((c) => c.case_status === "待核实").length} · 风险仍存在 ${openCases.filter((c) => c.case_status === "风险仍存在").length}</dd>
          </div>
          <div class="erp-kpi-cell">
            <dt>数据完整度（18维）</dt>
            <dd class="erp-kpi-val"><button type="button" class="erp-drill-btn" id="btn-ov-completeness-2">已确认 ${dc.confirmed_count ?? 0}/${dc.applicable_count ?? 0}</button></dd>
            <dd class="erp-kpi-sub">缺失 ${dc.missing_count ?? 0} 项 · 冲突 ${dc.conflict_count ?? 0} 项 · 待确认 ${dc.unconfirmed_count ?? 0} 项</dd>
          </div>
          <div class="erp-kpi-cell">
            <dt>相比上期趋势</dt>
            <dd class="erp-kpi-val" style="font-size:15px;">${esc(latestChange ? latestChange.overall_trend : "单期数据")}</dd>
            <dd class="erp-kpi-sub">${latestChange ? `对照 ${esc(latestChange.prev_date)} → ${esc(latestChange.curr_date)}` : "导入新期快照后自动对比"}</dd>
          </div>
        </dl>
      </div>
    </section>

    <!-- 二、项目还能赚多少钱？ + 三、项目能否按期交付？ -->
    <div class="grid-2">
      <section class="data-panel" aria-label="二、项目还能赚多少钱">
        <div class="data-panel-header">
          <h2 class="data-panel-title">二、项目还能赚多少钱？</h2>
          <button type="button" class="link-action" data-ov-goto="ledger">穿透四算与利润桥 →</button>
        </div>
        <div class="detail-panel-body">
          <ul class="detail-list" style="margin:0;">
            <li>原始目标利润：<strong>${fmtOptMoney(origProfit)}</strong>（${margins.original_target?.margin_rate_pct != null ? margins.original_target.margin_rate_pct + "%" : "—"}） · 当前目标利润：<strong>${fmtOptMoney(margins.current_target?.profit)}</strong></li>
            <li>预计完工利润：<strong>${fmtOptMoney(estProfit)}</strong>（${m.estimated_margin_reliable ? m.estimated_margin_rate + "%" : esc(m.margin_status || "缺ETC无法可靠预测")}）</li>
            <li>财务账面利润：<strong>${fmtOptMoney(margins.financial_booked?.profit)}</strong> · 最终决算利润：<strong>${fmtOptMoney(margins.final_settlement?.profit)}</strong></li>
            <li>较原始目标利润变化：<strong class="${estLoss > 0 ? "text-red" : ""}">${pAttr.vs_original_profit_delta == null ? "缺ETC待核算" : (pAttr.vs_original_profit_delta >= 0 ? "+" : "") + fmtMoney(pAttr.vs_original_profit_delta)}</strong>${m.baseline_adjusted ? `（含批准预算调整 ${fmtMoney(m.baseline_cost_adjustment)}）` : ""}</li>
          </ul>
        </div>
      </section>

      <section class="data-panel" aria-label="三、项目能否按期交付">
        <div class="data-panel-header">
          <h2 class="data-panel-title">三、项目能否按期交付？</h2>
          <button type="button" class="link-action" data-ov-goto="process">查看里程碑与凭据 →</button>
        </div>
        <div class="detail-panel-body">
          <ul class="detail-list" style="margin:0;">
            <li>进度综合判断：${alertBadge(sch.alert_level || "未评估")} <strong>${esc(sch.label || "数据不足")}</strong></li>
            <li>工期消耗：已耗 <strong>${sch.actual_elapsed_days != null ? sch.actual_elapsed_days : "—"}</strong> 天 / 计划 <strong>${sch.planned_duration_days > 0 ? sch.planned_duration_days : "待补"}</strong> 天（偏差 ${sch.delay_ratio_reliable ? `${sch.delay_days >= 0 ? "+" : ""}${sch.delay_days}天` : "缺计划"}）</li>
            <li>关键节点：延期 <strong>${delayedMs.length}</strong> 个（最长 ${sch.max_milestone_delay_days || 0} 天） · 缺完成日期/凭据 <strong class="${unverifiedMs.length ? "text-orange" : ""}">${unverifiedMs.length}</strong> 个</li>
            <li>下一重点节点：${nextMilestone ? `<strong>${esc(nextMilestone.name)}</strong>（计划 ${esc(nextMilestone.planned_end || "—")} · ${esc(nextMilestone.status)}）` : "暂未维护里程碑"}</li>
          </ul>
        </div>
      </section>
    </div>

    <!-- 四、还有多少钱没收回来？ + 五、问题为什么发生？ -->
    <div class="grid-2">
      <section class="data-panel" aria-label="四、还有多少钱没收回来">
        <div class="data-panel-header">
          <h2 class="data-panel-title">四、还有多少钱没收回来？</h2>
          <button type="button" class="link-action" data-ov-goto="ledger">查看节点核销与资金账 →</button>
        </div>
        <div class="detail-panel-body">
          <ul class="detail-list" style="margin:0;">
            <li>合同应收总额：<strong>${fmtMoney(rec.contract_receivable_total ?? m.contract_amount)}</strong> · 已确收 <strong>${fmtMoney(m.recognized_revenue)}</strong> · 已开票 <strong>${m.has_invoice_records ? fmtMoney(m.invoiced_amount) : "数据不足"}</strong> · 实收 <strong>${fmtMoney(m.received_amount)}</strong></li>
            <li>到期未收：<strong class="${(rec.due_unpaid_amount || 0) > 0 ? "text-red" : ""}">${rec.assessment_status === "data_missing" ? "数据不足" : fmtMoney(rec.due_unpaid_amount || 0)}</strong>（满月督办 ${fmtMoney(rec.total_overdue_amount || 0)} · 未满月 ${fmtMoney(rec.overdue_under_1m_amount || 0)}）</li>
            <li>督办与责任：<strong>${esc(rec.supervision_level || "数据不足")}</strong>（责任主体：${esc(rec.current_owner_role || "—")}）</li>
            <li>原因分析：${recvRootCauses.length ? esc(recvRootCauses.slice(0, 2).map((x) => `${x.payment_node}: ${x.root_cause_level}`).join("；")) : esc(rec.advisory_message || "暂无逾期节点")}</li>
          </ul>
        </div>
      </section>

      <section class="data-panel" aria-label="五、问题为什么发生">
        <div class="data-panel-header">
          <h2 class="data-panel-title">五、问题为什么发生？</h2>
          <button type="button" class="link-action" data-ov-goto="process">查看因果与证据链 →</button>
        </div>
        <div class="detail-panel-body">
          ${topCorr ? `
            <ul class="detail-list" style="margin:0;">
              <li>关联结论（<strong>${esc(topCorr.certainty_level || topCorr.certainty)}</strong>）：${esc(topCorr.confirmed_facts)}</li>
              <li>可能原因与验证方向：${esc(topCorr.hypothesis_to_verify || topCorr.verify_direction)}</li>
              <li>制度依据：<strong>${esc(topCorr.policy_clause || "《销售项目管理办法》")}</strong> · 涉及金额 ${fmtMoney(topCorr.impact_amount || 0)}</li>
            </ul>
          ` : findings.length ? `
            <ul class="detail-list" style="margin:0;">
              <li>已确认异常：${esc(findings[0].fact)}</li>
              <li>影响与依据：${esc(findings[0].impact)}（${esc(findings[0].policy_clause)}）</li>
            </ul>
          ` : `<p class="muted detail-flush">当前未检测到跨维度风险关联，请关注数据完整性检查。</p>`}
        </div>
      </section>
    </div>

    <!-- 六、接下来怎么办？ -->
    <section class="data-panel" aria-label="六、接下来怎么办">
      <div class="data-panel-header">
        <div>
          <h2 class="data-panel-title">六、接下来怎么办？（共 ${openCases.length} 项未关闭）</h2>
          ${topCase ? `<div class="data-panel-caption">首要风险：${esc(topCase.title)} · 责任人：<strong>${esc(topCase.owner || "待认领")}</strong> · 目标日：${esc(topCase.due_date || "未设定")} · 解除依据：以最新业务数据自动核验，台账或流程纠偏后即可关闭</div>` : ""}
        </div>
        <div style="display:flex; gap:8px;">
          <button type="button" class="btn btn-secondary btn-sm" data-ov-goto="issues">全部问题与整改 (${openCases.length}) →</button>
        </div>
      </div>
      ${top3Cases.length ? `
        <div class="table-wrap">
          <table class="erp-warn-table">
            <thead>
              <tr>
                <th scope="col" style="width:68px;">等级</th>
                <th scope="col">优先处理风险与核查要点</th>
                <th scope="col" style="width:110px;text-align:right;">经营影响</th>
                <th scope="col" style="width:140px;">责任人 / 目标日</th>
                <th scope="col" style="width:96px;text-align:right;">操作</th>
              </tr>
            </thead>
            <tbody>
              ${top3Cases.map((c) => `
                <tr class="erp-warn-row" data-ov-case="${c.id}">
                  <td>${alertBadge(c.alert_level)}</td>
                  <td>
                    <div class="erp-warn-title"><span class="badge badge-status" style="margin-right:4px;">${esc(c.category)}</span>${esc(c.title)}</div>
                    <div class="erp-warn-sub">核查要点：${esc(c.action_plan || c.deliverable || c.missing_evidence)}</div>
                  </td>
                  <td class="num" style="text-align:right;font-weight:600;color:${c.impact_amount > 0 ? "#cf1322" : "#595959"};">${esc(c.impact_label || "—")}</td>
                  <td>
                    <div><strong>${esc(c.owner || "待认领")}</strong></div>
                    <div class="muted" style="font-size:11.5px;">${esc(c.due_date || "未设目标日")} · ${esc(c.case_status === "待核实" ? "待认领" : c.case_status === "处理中" ? "跟进中" : c.case_status === "风险仍存在" ? "持续关注" : c.case_status === "待复核" ? "待核销" : c.case_status)}</div>
                  </td>
                  <td style="text-align:right;">
                    <button type="button" class="btn btn-primary btn-sm btn-xs" data-ov-case="${c.id}">${c.case_status === "待核实" ? "去核实" : "查看与跟进"}</button>
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      ` : `<div class="detail-panel-body"><p class="muted detail-flush">当前项目无未办结经营问题。</p></div>`}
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
