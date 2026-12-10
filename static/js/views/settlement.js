/** 视图 5：决算与复盘归档页（附件 17：5 类利润偏差归因勾选 + AI 自动起草复盘摘要 + 归档封口校验） */

import { state } from "../state.js?v=3.3.0-ontology";
import { api, confirmAction, esc, fmtMoney, getOperator, refreshProjectsCache, toast } from "../api.js?v=3.3.0-ontology";
import { renderMarkdown } from "../markdown.js?v=3.3.0-ontology";

export async function renderSettlementView() {
  await refreshProjectsCache();
  const candidates = state.projectsCache.filter((x) => x.project.status !== "商机筹备");
  if (!state.selectedProjectId || !candidates.some((x) => x.project.id === state.selectedProjectId)) {
    const prefer = candidates.find((x) => x.project.status === "决算中") || candidates[0];
    state.selectedProjectId = prefer ? prefer.project.id : null;
  }
  if (!state.selectedProjectId) {
    document.getElementById("view-settlement").innerHTML = `<div class="data-panel"><div class="empty-state">暂无已立项项目。</div></div>`;
    return;
  }

  const detail = await api("/api/projects/" + state.selectedProjectId);
  const p = detail.project;
  const m = detail.metrics;
  const s = detail.settlement;
  const allReasons = state.meta.profit_variance_reasons || ["成本超支", "收入减少", "资金成本", "分摊调整", "管理因素"];
  const selectedReasons = new Set(s.profit_variance_reasons || []);
  const el = document.getElementById("view-settlement");

  el.innerHTML = `
    <div class="page-stack settlement-page">
      <section class="filter-panel" aria-label="决算项目选择">
        <div class="filter-grid">
          <div class="filter-field filter-field-wide">
            <label for="settlement-project-picker">选择决算项目：</label>
            <select id="settlement-project-picker">
              ${candidates.map((x) => `<option value="${x.project.id}" ${x.project.id === p.id ? "selected" : ""}>[${esc(x.project.project_code)}] ${esc(x.project.name)} (${esc(x.project.status)})</option>`).join("")}
            </select>
            <span class="badge ${p.status === "决算中" || p.status === "已关闭" ? "badge-sealed" : "badge-status"}">${esc(p.status)}</span>
          </div>
        </div>
        ${(p.status === "已立项执行" || p.status === "验收中" || p.status === "决算中") ? `
          <div class="filter-footer">
            <div class="filter-footer-actions">
              ${(p.status === "已立项执行" || p.status === "验收中") ? `<button class="btn btn-danger btn-sm" id="btn-seal-settlement">进入决算封口（第50条）</button>` : ""}
              ${p.status === "决算中" ? `<button class="btn btn-primary btn-sm" id="btn-close-project">执行项目关闭（第51条）</button>` : ""}
            </div>
          </div>
        ` : ""}
      </section>

      <div class="kpi-grid">
        <div class="kpi-card info"><div class="kpi-label">合同金额 / 已确认收入</div><div class="kpi-value">${fmtMoney(m.contract_amount)}</div><div class="kpi-sub">已确认收入 ${fmtMoney(m.recognized_revenue)}</div></div>
        <div class="kpi-card"><div class="kpi-label">累计实际成本 / EAC</div><div class="kpi-value">${fmtMoney(m.actual_cost)}</div><div class="kpi-sub">目标成本 ${fmtMoney(m.target_cost)}</div></div>
        <div class="kpi-card ${m.uncollected_amount > 0 ? "warn" : "ok"}"><div class="kpi-label">已回款 / 未收余额</div><div class="kpi-value">${fmtMoney(m.received_amount)}</div><div class="kpi-sub">未收余额 ${fmtMoney(m.uncollected_amount)}（回款率 ${m.collection_rate_pct}%）</div></div>
        <div class="kpi-card ok"><div class="kpi-label">决算利润 / 决算毛利率</div><div class="kpi-value">${fmtMoney(s.final_profit)}</div><div class="kpi-sub">决算毛利率 ${s.final_margin_rate}%</div></div>
      </div>

      <section class="data-panel form-panel" aria-label="决算核算与归档">
        <div class="data-panel-header">
          <div class="data-panel-title">验收、决算核算、利润偏差归因（附件 17）与归档清单</div>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-ai-settlement-review">AI 起草决算复盘摘要</button>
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
              <div class="form-field form-field-check"><label><input type="checkbox" name="receivable_cleared" ${s.receivable_cleared ? "checked" : ""} /> 确认回款已结清</label></div>
            </div>

            <h3 class="form-section-title">利润偏差归因勾选（附件 17）</h3>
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
            <h3 class="form-section-title">决算归档清单勾选（第 50/53 条 · 需全部勾选方可正常关闭）</h3>
            <div class="checklist-grid">
              ${s.archive_checklist.map((item, idx) => `<label class="check-item"><input type="checkbox" data-arch-idx="${idx}" ${item.checked ? "checked" : ""} /><span>${esc(item.label)}</span></label>`).join("")}
            </div>

            <div class="form-grid">
              <div class="form-field form-field-full">
                <label><input type="checkbox" name="typical_project" ${s.typical_project ? "checked" : ""} /> 典型项目</label>
                <label>项目经营复盘要点（第 52 条 · 重大与典型项目必做）</label>
                <textarea id="settlement-retro-notes" name="retrospective_notes" rows="4" placeholder="记录盈利情况、成本管控问题、回款问题与流程改进建议">${esc(s.retrospective_notes)}</textarea>
              </div>
            </div>

            <div class="sub-panel">
              <h3>异常关闭专项 / 总经理办公会审批通道（第 10/51 条）</h3>
              <div class="form-grid">
                <div class="form-field form-field-check"><label><input type="checkbox" name="abnormal_close_approved" ${s.abnormal_close_approved ? "checked" : ""} /> 已获公司专项 / 总经理办公会异常关闭审批</label></div>
                <div class="form-field"><label>异常关闭审批依据</label><input name="abnormal_close_reason" value="${esc(s.abnormal_close_reason)}" placeholder="例如：经总经理办公会纪要批准转法务追偿并异常关闭" /></div>
              </div>
            </div>

            <div class="form-actions"><button class="btn btn-primary" type="submit">保存决算与归档记录</button></div>
          </form>
        </div>
      </section>
    </div>
  `;

  document.getElementById("settlement-project-picker").addEventListener("change", (e) => {
    state.selectedProjectId = Number(e.target.value);
    renderSettlementView();
  });

  document.getElementById("btn-ai-settlement-review").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const box = document.getElementById("settlement-ai-review-box");
    btn.disabled = true;
    btn.textContent = "正在起草复盘摘要...";
    box.style.display = "block";
    box.innerHTML = `<div class="muted">正在汇总该项目收支毛利、成本分项偏差与回款数据起草复盘初稿...</div>`;
    try {
      const res = await api(`/api/ai/settlement-review/${p.id}`, { method: "POST" });
      const modeLabel = `DeepSeek · ${esc(res.model)}`;
      const modeCls = "badge-ok";
      const latencyText = res.latency_ms > 0 ? `耗时 ${(res.latency_ms / 1000).toFixed(1)}s` : "";
      const reasoningHtml = res.reasoning_content
        ? `<details class="ai-reasoning"><summary>查看推理过程</summary><div class="ai-reasoning-text">${esc(res.reasoning_content)}</div></details>`
        : "";
      const sug = res.suggested_settlement || null;
      box.innerHTML = `
        <div class="ai-advice-header">
          <div class="ai-meta-group">
            <span class="badge ${modeCls}">${modeLabel}</span>
            ${latencyText ? `<span class="muted">${latencyText}</span>` : ""}
          </div>
          ${sug ? `<button type="button" class="btn btn-primary btn-sm" id="btn-apply-ai-settlement">采纳并一键回填复盘与偏差归因</button>` : ""}
        </div>
        ${reasoningHtml}
        <div class="md-body">${renderMarkdown(res.content)}</div>
      `;
      const applyBtn = document.getElementById("btn-apply-ai-settlement");
      if (applyBtn && sug) {
        applyBtn.addEventListener("click", () => {
          const reasonSet = new Set(sug.profit_variance_reasons || []);
          el.querySelectorAll("[data-pvr]").forEach((cb) => {
            cb.checked = reasonSet.has(cb.dataset.pvr);
          });
          const notesEl = document.getElementById("settlement-retro-notes");
          if (notesEl && sug.retrospective_notes) {
            notesEl.value = sug.retrospective_notes;
            notesEl.scrollIntoView({ behavior: "smooth", block: "center" });
            notesEl.classList.remove("form-highlight");
            void notesEl.offsetWidth;
            notesEl.classList.add("form-highlight");
          }
          toast("已自动勾选附件 17 偏差归因并回填复盘要点，请核对后点击「保存决算与归档记录」");
        });
      }
    } catch (err) {
      box.innerHTML = `<div class="banner banner-red banner-flush">${esc(err.message)}</div>`;
      toast(err.message, "err");
    } finally {
      btn.disabled = false;
      btn.textContent = "重新起草决算复盘摘要";
    }
  });

  const sealBtn = document.getElementById("btn-seal-settlement");
  if (sealBtn) {
    sealBtn.addEventListener("click", async () => {
      const ok = await confirmAction({
        title: "确认进入决算封口（第 50 条）",
        message: `即将把项目「${p.name}」从「${p.status}」推进至「决算中」封口状态。`,
        details: [
          "封口后将拦截新增变更申请、基线调整及采购/成本录入",
          "若缺少阶段必填管理字段，请先前往「单项目体检 → 数据依据与明细」补录",
        ],
        confirmText: "确认进入决算封口",
        danger: true,
      });
      if (!ok) return;
      try {
        await api(`/api/projects/${p.id}/transition`, { method: "POST", body: JSON.stringify({ target_status: "决算中", operator: getOperator(), reason: "进入决算封口" }) });
        toast("项目已进入「决算中」封口状态");
        renderSettlementView();
      } catch (err) { toast(err.message, "err"); }
    });
  }

  const closeBtn = document.getElementById("btn-close-project");
  if (closeBtn) {
    closeBtn.addEventListener("click", async () => {
      const doneArch = (s.archive_checklist || []).filter((x) => x.checked).length;
      const totalArch = (s.archive_checklist || []).length;
      const ok = await confirmAction({
        title: "确认执行项目关闭（第 51 条）",
        message: `项目「${p.name}」关闭后状态机将永久锁定，不可再退回执行或修改台账。`,
        details: [
          `归档清单完成度：${doneArch} / ${totalArch} 项`,
          "关闭前须已保存验收通过、决算完成、回款结清（或异常关闭审批）及完整归档清单",
        ],
        confirmText: "确认永久关闭",
        danger: true,
      });
      if (!ok) return;
      try {
        await api(`/api/projects/${p.id}/transition`, { method: "POST", body: JSON.stringify({ target_status: "已关闭", operator: getOperator(), reason: "完成决算复盘与归档封口关闭" }) });
        toast("项目已正式关闭并完成封口归档");
        renderSettlementView();
      } catch (err) { toast(err.message, "err"); }
    });
  }

  document.getElementById("form-settlement").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const updatedChecklist = s.archive_checklist.map((item, idx) => {
      const cb = el.querySelector(`[data-arch-idx="${idx}"]`);
      return Object.assign({}, item, { checked: Boolean(cb && cb.checked) });
    });
    const checkedReasons = [];
    el.querySelectorAll("[data-pvr]").forEach((cb) => {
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
          profit_variance_reasons: checkedReasons,
          archive_checklist: updatedChecklist,
          retrospective_notes: fd.get("retrospective_notes"),
          typical_project: Boolean(fd.get("typical_project")),
          abnormal_close_approved: Boolean(fd.get("abnormal_close_approved")),
          abnormal_close_reason: fd.get("abnormal_close_reason"),
          operator: getOperator(),
        }),
      });
      toast("决算核算、偏差归因与归档清单已保存");
      renderSettlementView();
    } catch (err) { toast(err.message, "err"); }
  });
}
