/** 项目工作区 Tab 5：验收、决算复盘与阶段流转（收编原独立 settlement.js，所有状态推进集中一处） */

import { state } from "../../state.js?v=3.9.0-pmap";
import { api, confirmAction, esc, fmtMoney, getOperator, refreshProjectsCache, toast } from "../../api.js?v=3.9.0-pmap";
import { renderMarkdown } from "../../markdown.js?v=3.9.0-pmap";

function renderOpportunityInitSection(p, bl) {
  const reqFields = (state.meta.management_fields || []).filter((f) => {
    if (!f.is_active) return false;
    if (f.applicable_business_types.length && !f.applicable_business_types.includes(p.business_type)) return false;
    if (f.applicable_scale_levels.length && !f.applicable_scale_levels.includes(p.scale_level)) return false;
    return f.required_stage === "商机筹备" || f.required_stage === "已立项执行";
  });
  const existingCf = p.custom_fields || {};
  const cfHtml = reqFields.map((f) => {
    const cur = existingCf[f.field_key] ?? "";
    if (f.field_type === "select") {
      return `<div class="form-field"><label>${esc(f.label)}</label>
        <select data-init-cf="${esc(f.field_key)}">
          <option value="">请选择</option>
          ${(f.options || []).map((o) => `<option value="${esc(o)}" ${String(cur) === String(o) ? "selected" : ""}>${esc(o)}</option>`).join("")}
        </select></div>`;
    }
    const inpType = f.field_type === "number" ? "number" : f.field_type === "date" ? "date" : "text";
    return `<div class="form-field"><label>${esc(f.label)}</label>
      <input type="${inpType}" data-init-cf="${esc(f.field_key)}" value="${esc(cur)}" /></div>`;
  }).join("");

  return `
    <section class="data-panel">
      <div class="data-panel-header">
        <div>
          <h2 class="data-panel-title">商机转正式立项</h2>
          <div class="data-panel-caption">当前处于「商机筹备」阶段，补齐正式项目编号与首版预算基线后即可转入执行</div>
        </div>
        <button type="button" class="btn btn-danger btn-sm" id="btn-settle-delete-opp">删除商机</button>
      </div>
      <div class="detail-panel-body">
        <form id="form-initiate-project" class="form-grid">
          <div class="form-field"><label>正式项目编号 <span class="text-red">*</span></label><input name="project_code" required value="${esc(p.project_code || "")}" placeholder="例如：XM-2026-099" /></div>
          ${cfHtml}
          ${!bl ? `
            <div class="form-field"><label>自有员工预算（元）</label><input name="ci_own_labor" type="number" value="${Math.round(p.contract_amount * 0.35)}" /></div>
            <div class="form-field"><label>外协服务预算（元）</label><input name="ci_subcontract" type="number" value="${Math.round(p.contract_amount * 0.2)}" /></div>
            <div class="form-field"><label>采购/租赁预算（元）</label><input name="ci_procurement" type="number" value="${Math.round(p.contract_amount * 0.2)}" /></div>
            <div class="form-field"><label>计划工期（天）</label><input name="planned_duration_days" type="number" value="120" /></div>
          ` : `<div class="form-field"><label>首版基线</label><input value="已存在 v${bl.version}" disabled /></div>`}
          <div class="form-field form-actions"><button class="btn btn-primary btn-sm" type="submit">保存基线并转为正式立项</button></div>
        </form>
      </div>
    </section>
  `;
}

export function renderSettlementTab(container, detail, bl, reload, switchView) {
  const p = detail.project;
  const m = detail.metrics;
  const s = detail.settlement;

  if (p.status === "商机筹备") {
    container.innerHTML = `<div class="page-stack">${renderOpportunityInitSection(p, bl)}</div>`;
    bindOpportunityHandlers(container, p, bl, reload, switchView);
    return;
  }

  const allReasons = state.meta.profit_variance_reasons || ["成本超支", "收入减少", "资金成本", "分摊调整", "管理因素"];
  const selectedReasons = new Set(s.profit_variance_reasons || []);
  const chk = detail.closeout_check || {};
  const stages = ["已立项执行", "验收中", "决算中", "已关闭"];
  const curIdx = stages.indexOf(p.status);

  container.innerHTML = `
    <div class="page-stack settlement-page">
      <section class="data-panel">
        <div class="data-panel-header">
          <div>
            <h2 class="data-panel-title">项目收尾阶段推进</h2>
            <div class="data-panel-caption">当前状态：<strong>${esc(p.status)}</strong> · 进入决算封口后将锁定新增变更与成本录入</div>
          </div>
          <div class="row-actions">
            <button type="button" class="btn btn-ghost btn-sm" id="btn-settle-goto-datacenter">核查数据全景</button>
            ${p.status === "已立项执行" ? `<button type="button" class="btn btn-secondary btn-sm" id="btn-settle-to-accept">进入验收阶段</button>` : ""}
            ${(p.status === "已立项执行" || p.status === "验收中") ? `<button type="button" class="btn btn-danger btn-sm" id="btn-seal-settlement">进入决算封口</button>` : ""}
            ${p.status === "决算中" ? `<button type="button" class="btn btn-primary btn-sm" id="btn-close-project">执行项目关闭</button>` : ""}
            ${["已立项执行", "验收中", "决算中"].includes(p.status) ? `<button type="button" class="btn btn-ghost btn-sm text-red" id="btn-settle-terminate">终止项目</button>` : ""}
          </div>
        </div>
        <div class="detail-panel-body">
          <div class="stage-stepper" aria-label="项目阶段进度">
            ${stages.map((st, idx) => {
              const cls = p.status === "已终止" ? "is-muted" : idx < curIdx ? "is-done" : idx === curIdx ? "is-active" : "";
              return `<div class="stage-step ${cls}"><span class="stage-step-dot">${idx < curIdx ? "✓" : idx + 1}</span><span>${st}</span></div>`;
            }).join("")}
            ${p.status === "已终止" ? `<div class="stage-step is-danger"><span class="stage-step-dot">!</span><span>已终止</span></div>` : ""}
          </div>
        </div>
      </section>

      <div class="kpi-grid kpi-grid-flush">
        <div class="kpi-card"><span class="kpi-label">有效合同应收 / 已确收</span><strong class="kpi-value">${fmtMoney(chk.effective_contract_amount ?? m.contract_amount)}</strong><span class="kpi-sub">已确认收入 ${fmtMoney(m.recognized_revenue)}</span></div>
        <div class="kpi-card"><span class="kpi-label">累计实际成本</span><strong class="kpi-value">${fmtMoney(m.actual_cost)}</strong><span class="kpi-sub">目标成本 ${fmtMoney(m.target_cost)}</span></div>
        <div class="kpi-card"><span class="kpi-label">实际到账 / 未收余额</span><strong class="kpi-value ${(chk.uncollected_amount ?? m.uncollected_amount) > 0 ? "text-red" : ""}">${fmtMoney(chk.actual_received ?? m.received_amount)}</strong><span class="kpi-sub">未收 ${fmtMoney(chk.uncollected_amount ?? m.uncollected_amount)}（待核销 ${fmtMoney(chk.unreconciled_received || 0)}）</span></div>
        <div class="kpi-card"><span class="kpi-label">决算利润 / 未结风险</span><strong class="kpi-value">${s.settlement_status === "已完成" || s.final_revenue > 0 ? fmtMoney(s.final_profit) : "待决算"}</strong><span class="kpi-sub">决算毛利率 ${s.settlement_status === "已完成" && s.final_margin_rate != null ? `${s.final_margin_rate}%` : "待决算"} · 未办结风险 ${chk.unresolved_risk_count ?? 0} 项</span></div>
      </div>

      ${chk.has_reconciliation_diff ? `
        <div class="banner banner-red">
          <strong>财务确认与系统流水存在差异（¥${Number(chk.reconciliation_diff_amount || 0).toLocaleString("zh-CN", {minimumFractionDigits: 2})}）：</strong>
          已勾选“确认回款已结清/财务确认已结清”，但系统实际回款流水仍存在未收余额。已阻止无依据正常关闭并转入差异核对；请核对银行回单或按第 10 条办理异常关闭审批。
        </div>
      ` : ""}

      ${(chk.checks || []).length ? `
        <section class="data-panel" aria-label="第51条关闭条件核验">
          <div class="data-panel-header">
            <h2 class="data-panel-title">项目正常关闭合规核验（第 51 条）</h2>
            <span class="badge ${chk.can_normal_close ? "badge-ok" : "badge-红"}">${chk.can_normal_close ? "满足正常关闭条件" : "暂不满足正常关闭"}</span>
          </div>
          <div class="table-wrap">
            <table class="erp-warn-table">
              <thead><tr><th>核验项</th><th>结论</th><th>事实依据</th></tr></thead>
              <tbody>
                ${chk.checks.map((c) => `
                  <tr>
                    <td><strong>${esc(c.label)}</strong></td>
                    <td><span class="badge ${c.passed ? "badge-ok" : "badge-红"}">${esc(c.status)}</span></td>
                    <td class="muted">${esc(c.detail)}</td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        </section>
      ` : ""}

      <section class="data-panel form-panel" aria-label="决算核算与归档">
        <div class="data-panel-header">
          <div>
            <h2 class="data-panel-title">验收、决算核算、利润偏差归因与归档清单</h2>
            <div class="data-panel-caption">完整核对验收日期、决算收支与归档资料，支持 AI 一键起草复盘摘要</div>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-ai-settlement-review">AI 起草复盘摘要</button>
        </div>
        <div class="panel-body">
          <div id="settlement-ai-review-box" class="ai-advice-card is-collapsed"></div>
          <form id="form-settlement">
            <div class="form-grid">
              <div class="form-field"><label>内部预验收状态</label>
                <select name="pre_acceptance_status">${["未开始", "待整改", "已通过"].map((v) => `<option value="${v}" ${s.pre_acceptance_status === v ? "selected" : ""}>${v}</option>`).join("")}</select>
              </div>
              <div class="form-field"><label>客户正式验收状态</label>
                <select name="final_acceptance_status">${["未开始", "待整改", "已通过"].map((v) => `<option value="${v}" ${s.final_acceptance_status === v ? "selected" : ""}>${v}</option>`).join("")}</select>
              </div>
              <div class="form-field"><label>项目决算报告状态</label>
                <select name="settlement_status">${["未开始", "核算中", "已完成"].map((v) => `<option value="${v}" ${s.settlement_status === v ? "selected" : ""}>${v}</option>`).join("")}</select>
              </div>
              <div class="form-field"><label>决算最终收入（元）</label><input name="final_revenue" type="number" step="0.01" value="${s.final_revenue || m.recognized_revenue || m.contract_amount}" /></div>
              <div class="form-field"><label>决算最终成本（元）</label><input name="final_cost" type="number" step="0.01" value="${s.final_cost || m.actual_cost}" /></div>
              <div class="form-field form-field-check"><label><input type="checkbox" name="receivable_cleared" ${s.receivable_cleared ? "checked" : ""} /> 人工确认回款已结清（不得覆盖系统流水，若冲突将进入差异核对）</label></div>
              <div class="form-field form-field-check"><label><input type="checkbox" name="finance_confirmed_cleared" ${s.finance_confirmed_cleared ? "checked" : ""} /> 财资部已核对结清</label></div>
              <div class="form-field"><label>财务确认人与差异核对说明</label><input name="reconciliation_diff_reason" value="${esc(s.reconciliation_diff_reason || "")}" placeholder="若存在财务确认与系统流水差异，写明原因与凭证号" /></div>
              <div class="form-field"><label>差异核对凭据号</label><input name="reconciliation_diff_evidence" value="${esc(s.reconciliation_diff_evidence || "")}" placeholder="例如：银行回单 / 抹账审批号" /></div>
            </div>

            <h3 class="form-section-title">利润偏差归因</h3>
            <div id="settlement-pvr-group" class="checklist-grid">
              ${allReasons.map((r) => `<label class="check-item">
                <input type="checkbox" data-pvr="${esc(r)}" ${selectedReasons.has(r) ? "checked" : ""} /><span>${esc(r)}</span>
              </label>`).join("")}
            </div>

            <div class="form-grid">
              <label class="form-field">内部预验收实际日<input type="date" name="pre_acceptance_date" value="${esc(s.pre_acceptance_date || "")}" /></label>
              <label class="form-field">客户正式验收实际日<input type="date" name="final_acceptance_date" value="${esc(s.final_acceptance_date || "")}" /></label>
              <label class="form-field">实际决算完成日<input type="date" name="settlement_completed_date" value="${esc(s.settlement_completed_date || "")}" /></label>
              <label class="form-field">全套归档实际日<input type="date" name="archive_completed_date" value="${esc(s.archive_completed_date || "")}" /></label>
            </div>

            <h3 class="form-section-title">决算归档清单（全部勾选方可正常关闭）</h3>
            <div class="checklist-grid">
              ${(s.archive_checklist || []).map((item, idx) => `<label class="check-item"><input type="checkbox" data-arch-idx="${idx}" ${item.checked ? "checked" : ""} /><span>${esc(item.label)}</span></label>`).join("")}
            </div>

            <div class="form-grid">
              <div class="form-field form-field-full">
                <label><input type="checkbox" name="typical_project" ${s.typical_project ? "checked" : ""} /> 标记为典型复盘项目</label>
                <label>项目经营复盘要点</label>
                <textarea id="settlement-retro-notes" name="retrospective_notes" rows="4" placeholder="记录盈利情况、成本管控问题、回款问题与流程改进建议">${esc(s.retrospective_notes)}</textarea>
              </div>
            </div>

            <details class="compact-disclosure" ${s.abnormal_close_approved ? "open" : ""}>
              <summary class="muted">异常关闭专项审批通道（第 10 条 · 保留未收款与剩余经营风险）</summary>
              <div class="sub-panel" style="margin-top:8px;">
                <div class="form-grid">
                  <div class="form-field form-field-check"><label><input type="checkbox" name="abnormal_close_approved" ${s.abnormal_close_approved ? "checked" : ""} /> 已获公司专项 / 总经理办公会异常关闭审批</label></div>
                  <div class="form-field"><label>审批责任人</label><input name="abnormal_close_approver" value="${esc(s.abnormal_close_approver || "")}" placeholder="例如：分管领导 / 总经理办公会" /></div>
                  <div class="form-field"><label>异常关闭审批依据</label><input name="abnormal_close_reason" value="${esc(s.abnormal_close_reason)}" placeholder="例如：经总经理办公会纪要批准转法务追偿并异常关闭" /></div>
                  <div class="form-field"><label>后续处理与追偿措施</label><input name="abnormal_close_followup" value="${esc(s.abnormal_close_followup || "")}" placeholder="例如：法务部每双周跟进诉讼与保全进度" /></div>
                </div>
                ${(chk.unresolved_risk_count || 0) > 0 ? `<p class="text-red" style="font-size:12px;margin:6px 0 0;">注意：当前尚有 ${chk.unresolved_risk_count} 项未解决经营风险，异常关闭后系统将完整保留这些风险并继续留痕。</p>` : ""}
              </div>
            </details>

            <div class="form-actions"><button class="btn btn-primary" type="submit">保存决算与归档记录</button></div>
          </form>
        </div>
      </section>
    </div>
  `;

  bindSettlementHandlers(container, p, s, reload);
  container.querySelector("#btn-settle-goto-datacenter")?.addEventListener("click", () => {
    state.importTargetProject = { id: p.id, project_code: p.project_code, name: p.name };
    switchView("imports", p.id, {
      importsSubTab: "overview",
      fromView: "detail",
      fromProjectId: p.id,
      fromDetailTab: "settlement",
      fromLabel: `「${p.name}」`,
    });
  });
}

function bindOpportunityHandlers(container, p, bl, reload, switchView) {
  container.querySelector("#btn-settle-delete-opp")?.addEventListener("click", async () => {
    const ok = await confirmAction({
      title: "确认删除商机筹备项目",
      message: `即将永久删除尚未立项的商机项目「${p.name}」。`,
      details: ["仅允许删除无台账、无工时、无变更记录的商机项目", "删除快照将保留在系统审计日志中"],
      confirmText: "确认删除商机",
      danger: true,
    });
    if (!ok) return;
    try {
      const q = new URLSearchParams({ operator: getOperator(), reason: `删除误建商机：${p.name}` });
      await api(`/api/projects/${p.id}?${q.toString()}`, { method: "DELETE" });
      toast(`商机项目「${p.name}」已删除`);
      state.selectedProjectId = null;
      await refreshProjectsCache();
      switchView("projects");
    } catch (err) {
      toast(err.message, "err");
    }
  });

  const formInit = container.querySelector("#form-initiate-project");
  if (!formInit) return;
  formInit.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(formInit);
    const code = String(fd.get("project_code") || "").trim();
    const updatedCf = Object.assign({}, p.custom_fields || {});
    let hasCf = false;
    formInit.querySelectorAll("[data-init-cf]").forEach((inp) => {
      if (inp.value !== "") {
        updatedCf[inp.dataset.initCf] = inp.type === "number" ? Number(inp.value) : inp.value;
        hasCf = true;
      }
    });
    try {
      if (hasCf) {
        await api(`/api/projects/${p.id}/profile`, {
          method: "PUT",
          body: JSON.stringify({ custom_fields: updatedCf, operator: getOperator(), reason: "补充立项管理字段" }),
        });
      }
      if (!bl) {
        await api(`/api/projects/${p.id}/baselines`, {
          method: "POST",
          body: JSON.stringify({
            cost_items: {
              "自有员工成本": Number(fd.get("ci_own_labor") || 0),
              "外协服务费": Number(fd.get("ci_subcontract") || 0),
              "软硬件采购/租赁费": Number(fd.get("ci_procurement") || 0),
            },
            planned_duration_days: Number(fd.get("planned_duration_days") || 120),
            actual_elapsed_days: 0,
            etc_cost: 0,
            change_reason: "商机转正式立项首版基线 v1",
            operator: getOperator(),
          }),
        });
      }
      await api(`/api/projects/${p.id}/transition`, {
        method: "POST",
        body: JSON.stringify({
          target_status: "已立项执行",
          project_code: code,
          operator: getOperator(),
          reason: "商机筹备转为正式立项执行",
        }),
      });
      toast(`项目「${p.name}」已正式立项并进入执行阶段`);
      await refreshProjectsCache();
      reload();
    } catch (err) {
      toast(err.message, "err");
    }
  });
}

function bindSettlementHandlers(container, p, s, reload) {
  container.querySelector("#btn-settle-to-accept")?.addEventListener("click", async () => {
    const ok = await confirmAction({
      title: "确认进入验收阶段",
      message: `即将把项目「${p.name}」从「${p.status}」推进至「验收中」。`,
      confirmText: "确认进入验收",
    });
    if (!ok) return;
    try {
      await api(`/api/projects/${p.id}/transition`, {
        method: "POST",
        body: JSON.stringify({ target_status: "验收中", operator: getOperator(), reason: "项目完工进入验收阶段" }),
      });
      toast("项目状态已更新为「验收中」");
      await refreshProjectsCache();
      reload();
    } catch (err) {
      toast(err.message, "err");
    }
  });

  container.querySelector("#btn-seal-settlement")?.addEventListener("click", async () => {
    const ok = await confirmAction({
      title: "确认进入决算封口",
      message: `即将把项目「${p.name}」推进至「决算中」封口状态。`,
      details: ["封口后将拦截新增变更申请、基线调整及采购/成本录入", "如缺少阶段必填管理字段，请先前往「变化复核与台账」补录"],
      confirmText: "确认进入决算封口",
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/api/projects/${p.id}/transition`, {
        method: "POST",
        body: JSON.stringify({ target_status: "决算中", operator: getOperator(), reason: "进入决算封口" }),
      });
      toast("项目已进入「决算中」封口状态");
      await refreshProjectsCache();
      reload();
    } catch (err) {
      toast(err.message, "err");
    }
  });

  container.querySelector("#btn-close-project")?.addEventListener("click", async () => {
    const doneArch = (s.archive_checklist || []).filter((x) => x.checked).length;
    const totalArch = (s.archive_checklist || []).length;
    const ok = await confirmAction({
      title: "确认执行项目关闭",
      message: `项目「${p.name}」关闭后状态机将永久锁定，不可再退回执行或修改台账。`,
      details: [`归档清单完成度：${doneArch} / ${totalArch} 项`, "关闭前须已保存验收通过、决算完成、回款结清（或异常关闭审批）及完整归档清单"],
      confirmText: "确认永久关闭",
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/api/projects/${p.id}/transition`, {
        method: "POST",
        body: JSON.stringify({ target_status: "已关闭", operator: getOperator(), reason: "完成决算复盘与归档封口关闭" }),
      });
      toast("项目已正式关闭并完成封口归档");
      await refreshProjectsCache();
      reload();
    } catch (err) {
      toast(err.message, "err");
    }
  });

  container.querySelector("#btn-settle-terminate")?.addEventListener("click", async () => {
    const ok = await confirmAction({
      title: "确认终止项目",
      message: `即将把项目「${p.name}」状态变更为「已终止」。`,
      details: ["终止后将封口锁定成本、工时与变更录入", "历史台账与经营快照均完整留痕，不作物理删除"],
      confirmText: "确认终止项目",
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/api/projects/${p.id}/transition`, {
        method: "POST",
        body: JSON.stringify({ target_status: "已终止", operator: getOperator(), reason: "手工发起项目终止封口" }),
      });
      toast(`项目「${p.name}」已终止`);
      await refreshProjectsCache();
      reload();
    } catch (err) {
      toast(err.message, "err");
    }
  });

  container.querySelector("#btn-ai-settlement-review")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const box = container.querySelector("#settlement-ai-review-box");
    btn.disabled = true;
    btn.textContent = "正在起草复盘摘要...";
    box.style.display = "block";
    box.innerHTML = `<div class="muted">正在汇总该项目收支毛利、成本分项偏差与回款数据起草复盘初稿...</div>`;
    try {
      const res = await api(`/api/ai/settlement-review/${p.id}`, { method: "POST" });
      const latencyText = res.latency_ms > 0 ? `耗时 ${(res.latency_ms / 1000).toFixed(1)}s` : "";
      const reasoningHtml = res.reasoning_content
        ? `<details class="ai-reasoning"><summary>查看推理过程</summary><div class="ai-reasoning-text">${esc(res.reasoning_content)}</div></details>`
        : "";
      const sug = res.suggested_settlement || null;
      box.innerHTML = `
        <div class="ai-advice-header">
          <div class="ai-meta-group">
            <span class="badge badge-ok">DeepSeek · ${esc(res.model)}</span>
            ${latencyText ? `<span class="muted">${latencyText}</span>` : ""}
          </div>
          ${sug ? `<button type="button" class="btn btn-primary btn-sm" id="btn-apply-ai-settlement">采纳并回填复盘要点</button>` : ""}
        </div>
        ${reasoningHtml}
        <div class="md-body">${renderMarkdown(res.content)}</div>
      `;
      const applyBtn = container.querySelector("#btn-apply-ai-settlement");
      if (applyBtn && sug) {
        applyBtn.addEventListener("click", () => {
          const reasonSet = new Set(sug.profit_variance_reasons || []);
          container.querySelectorAll("[data-pvr]").forEach((cb) => {
            cb.checked = reasonSet.has(cb.dataset.pvr);
          });
          const notesEl = container.querySelector("#settlement-retro-notes");
          if (notesEl && sug.retrospective_notes) {
            notesEl.value = sug.retrospective_notes;
            notesEl.scrollIntoView({ behavior: "smooth", block: "center" });
          }
          toast("已自动勾选偏差归因并回填复盘要点，请核对后点击保存");
        });
      }
    } catch (err) {
      box.innerHTML = `<div class="banner banner-red banner-flush">${esc(err.message)}</div>`;
      toast(err.message, "err");
    } finally {
      btn.disabled = false;
      btn.textContent = "重新起草复盘摘要";
    }
  });

  container.querySelector("#form-settlement")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitBtn = e.target.querySelector("button[type='submit']");
    if (submitBtn) submitBtn.disabled = true;
    const fd = new FormData(e.target);
    const updatedChecklist = (s.archive_checklist || []).map((item, idx) => {
      const cb = container.querySelector(`[data-arch-idx="${idx}"]`);
      return Object.assign({}, item, { checked: Boolean(cb && cb.checked) });
    });
    const checkedReasons = [];
    container.querySelectorAll("[data-pvr]").forEach((cb) => {
      if (cb.checked) checkedReasons.push(cb.dataset.pvr);
    });
    try {
      await api(`/api/projects/${p.id}/settlement`, {
        method: "PUT",
        body: JSON.stringify({
          pre_acceptance_status: fd.get("pre_acceptance_status"),
          final_acceptance_status: fd.get("final_acceptance_status"),
          settlement_status: fd.get("settlement_status"),
          pre_acceptance_date: fd.get("pre_acceptance_date"),
          final_acceptance_date: fd.get("final_acceptance_date"),
          settlement_completed_date: fd.get("settlement_completed_date"),
          archive_completed_date: fd.get("archive_completed_date"),
          final_revenue: Number(fd.get("final_revenue")),
          final_cost: Number(fd.get("final_cost")),
          receivable_cleared: Boolean(fd.get("receivable_cleared")),
          finance_confirmed_cleared: Boolean(fd.get("finance_confirmed_cleared")),
          reconciliation_diff_reason: fd.get("reconciliation_diff_reason"),
          reconciliation_diff_evidence: fd.get("reconciliation_diff_evidence"),
          profit_variance_reasons: checkedReasons,
          archive_checklist: updatedChecklist,
          retrospective_notes: fd.get("retrospective_notes"),
          typical_project: Boolean(fd.get("typical_project")),
          abnormal_close_approved: Boolean(fd.get("abnormal_close_approved")),
          abnormal_close_approver: fd.get("abnormal_close_approver"),
          abnormal_close_reason: fd.get("abnormal_close_reason"),
          abnormal_close_followup: fd.get("abnormal_close_followup"),
          operator: getOperator(),
        }),
      });
      toast("决算核算、偏差归因与归档清单已保存");
      await refreshProjectsCache();
      reload();
    } catch (err) {
      toast(err.message, "err");
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });
}
