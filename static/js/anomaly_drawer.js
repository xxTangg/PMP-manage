/** 异常解释抽屉：结论先行（默认单行摘要），按需展开（五问证据与溯源） */

import { state, todayStr } from "./state.js?v=2.5.0";
import { alertBadge, api, confirmAction, esc, fmtMoney, getOperator, toast } from "./api.js?v=2.5.0";
import { renderMarkdown } from "./markdown.js?v=2.5.0";

let onNavigateToDetail = () => {};
let onAfterMutate = () => {};

export function initAnomalyDrawer({ navigateToDetail, afterMutate }) {
  onNavigateToDetail = navigateToDetail;
  onAfterMutate = afterMutate;

  const close = () => document.getElementById("drawer-anomaly").classList.add("hidden");
  document.getElementById("btn-close-anomaly").addEventListener("click", close);
  document.getElementById("drawer-anomaly-backdrop").addEventListener("click", close);
  document.getElementById("btn-drawer-open-detail").addEventListener("click", () => {
    close();
    if (state.drawerProjectId) {
      state.detailTab = "overview";
      onNavigateToDetail(state.drawerProjectId);
    }
  });
  const fcBtn = document.getElementById("btn-drawer-open-forecast");
  if (fcBtn) {
    fcBtn.addEventListener("click", () => {
      close();
      if (state.drawerProjectId) {
        state.detailTab = "overview";
        state.detailFocusForecast = true;
        onNavigateToDetail(state.drawerProjectId);
      }
    });
  }
}

function renderFindingAccordion(findings, riskChangeMap) {
  if (!findings.length) {
    return `<p class="muted" style="margin:6px 0;">当前已评估维度未发现达到预警阈值的经营异常。</p>`;
  }
  return `<div class="finding-list">
    ${findings.map((f, idx) => {
      const rc = riskChangeMap[f.finding_key] || null;
      const changeTag = rc ? `<span class="badge ${rc.status.includes("恶化") || rc.status === "新增" ? "badge-红" : rc.status.includes("基线") ? "badge-橙" : rc.status.includes("改善") ? "badge-ok" : "badge-status"}">${esc(rc.status)}</span>` : "";
      const impactText = f.impact_amount > 0 ? `涉及 ${fmtMoney(f.impact_amount)}` : (f.risk_type === "进度风险" ? `偏差 ${f.impact_metric_value}天` : "");
      return `
        <details class="finding-item" ${idx === 0 ? "open" : ""}>
          <summary class="finding-summary">
            <div class="finding-summary-main">
              ${alertBadge(f.alert_level)}
              <strong>${esc(f.risk_type)}</strong>
              <span style="color:var(--border-strong);">｜</span>
              <span>${esc(f.title)}</span>
              ${impactText ? `<span style="color:var(--border-strong);">｜</span><span class="${f.alert_level === "红" ? "text-red" : ""}">${esc(impactText)}</span>` : ""}
              ${changeTag}
            </div>
            <span class="finding-chevron">▶</span>
          </summary>
          <div class="finding-body">
            <div><span class="finding-row-label">异常事实与影响：</span>${esc(f.fact)} ${esc(f.impact)}</div>
            <div><span class="finding-row-label">计算依据：</span>${esc(f.calculation_basis)}</div>
            <div><span class="finding-row-label">制度依据：</span><code>${esc(f.policy_clause)}</code>（督办要求：${esc(f.supervision_level)}）</div>
            <div><span class="finding-row-label">数据来源：</span><span class="muted">${esc((f.source_refs || []).join("；"))}</span></div>
            <div>
              <span class="finding-row-label">建议核实：</span>
              ${(f.verify_actions || []).map((a) => `<div style="margin-left:10px;">• ${esc(a)}</div>`).join("")}
            </div>
          </div>
        </details>
      `;
    }).join("")}
  </div>`;
}

export async function openAnomalyDrawer(projectId) {
  state.drawerProjectId = Number(projectId);
  const drawer = document.getElementById("drawer-anomaly");
  const body = document.getElementById("drawer-anomaly-body");
  drawer.classList.remove("hidden");
  body.innerHTML = `<p class="muted">正在加载异常摘要与依据...</p>`;

  try {
    const data = await api(`/api/projects/${projectId}/anomaly-panel`);
    const p = data.project;
    const d = data.diagnosis;
    const findings = data.findings || [];
    const gaps = data.data_gaps || [];
    const correlations = data.correlations || [];
    const lc = data.latest_change || null;
    const srcLabel = (data.source_summary && data.source_summary.source_label) || `截止 ${d.as_of_date}`;

    const riskChangeMap = {};
    if (lc && lc.risk_changes) {
      lc.risk_changes.forEach((rc) => { riskChangeMap[rc.finding_key] = rc; });
    }

    document.getElementById("drawer-anomaly-title").textContent = p.name;
    document.getElementById("drawer-anomaly-sub").innerHTML =
      `${esc(p.project_code || "未编号")} · ${esc(p.project_manager)} · ${alertBadge(data.overall_alert_level)} · <span class="muted">${esc(srcLabel)}</span>`;

    body.innerHTML = `
      <!-- 紧凑核心数据一行总览（避免与下方异常重复堆叠大卡） -->
      <div class="meta-strip" style="background:var(--surface-subtle); padding:9px 12px; border-radius:8px; border:1px solid var(--border); margin-bottom:12px;">
        <span>合同额 <strong>${fmtMoney(p.contract_amount)}</strong></span>
        <span>实际成本 <strong>${fmtMoney(d.actual_cost)}</strong> / 目标 ${fmtMoney(d.target_cost)}</span>
        <span>逾期 <strong class="${d.total_overdue_amount > 0 ? "text-red" : ""}">${fmtMoney(d.total_overdue_amount)}</strong></span>
        <span>净现金流 <strong class="${d.net_cash_flow < 0 ? "text-red" : ""}">${fmtMoney(d.net_cash_flow)}</strong></span>
        ${lc ? `<span>较上期 <strong>${esc(lc.overall_trend)}</strong></span>` : ""}
      </div>

      <div class="meta-strip" style="margin-bottom:12px;">
        ${[["成本", "cost_trust"], ["确收", "revenue_trust"], ["开票", "invoice_trust"], ["实收", "receipt_trust"]]
          .filter(([, key]) => data.metrics.trust_summary[key]).map(([label, key]) => `
            <span class="badge ${data.metrics.trust_summary[key] === "财资部确认" ? "badge-ok" : "badge-status"}">
              ${label} · ${esc(data.metrics.trust_summary[key])}
            </span>`).join("")}
      </div>
      ${gaps.length ? `
        <div class="banner banner-yellow" style="margin-bottom:12px;">
          <div>
            <strong>数据可信度提示（缺失项未认定违规）：</strong>
            ${gaps.map((g) => `<div style="margin-top:2px;">• ${esc(g.field)}：${esc(g.message)}</div>`).join("")}
          </div>
        </div>
      ` : ""}

      <!-- 基线调整/口径提示（如有） -->
      ${lc && ((lc.baseline_adjustment_flags || []).length || (lc.warnings || []).length) ? `
        <div class="banner banner-yellow" style="margin-bottom:12px;">
          <div>
            <strong>跨期对比提醒（${esc(lc.prev_date)} → ${esc(lc.curr_date)}）：</strong>
            ${(lc.baseline_adjustment_flags || []).map((f) => `<div style="margin-top:2px;">• ${esc(f)}</div>`).join("")}
            ${(lc.warnings || []).map((w) => `<div style="margin-top:2px;">• ${esc(w)}</div>`).join("")}
          </div>
        </div>
      ` : ""}

      <!-- 核心经营异常：默认仅展开第 1 条，其余单行摘要按需展开 -->
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
        <h4 style="margin:0; font-size:14px;">经营异常摘要（${findings.length} 项 · 点击展开依据）</h4>
        <button class="btn btn-secondary btn-sm" id="btn-drawer-ai-advice">AI 核查建议</button>
      </div>
      <div id="drawer-ai-advice-box" class="ai-advice-card" style="display:none;"></div>
      ${renderFindingAccordion(findings, riskChangeMap)}

      ${correlations.length ? `
        <div class="sub-panel" style="margin-top:14px;">
          <h4>关联风险核查提示（事实与待核查推测分离）</h4>
          ${correlations.map((c) => `<div style="margin-bottom:8px; font-size:12.5px;">
            <strong>${esc(c.pattern)}</strong>：${esc(c.verify_direction)}
            <div class="muted">${esc(c.hypothesis_to_verify)}</div>
          </div>`).join("")}
        </div>
      ` : ""}

      <!-- 次级区域：轻量跟进备忘 -->
      <details id="drawer-rect-details" class="sub-panel" style="margin-top:14px;">
        <summary style="cursor:pointer; font-weight:600; font-size:12.5px; color:var(--text-secondary);">风险跟踪复核记录（附件 18 · ${data.rectification_items.length}）</summary>
        <div style="margin-top:10px;">
          ${data.rectification_items.length === 0 ? `<p class="muted">暂无风险跟踪记录。</p>` :
            data.rectification_items.map((r) => `<div style="padding:8px 10px; border:1px solid var(--border); border-radius:6px; background:#fff; margin-bottom:8px; font-size:12.5px;">
              <div style="display:flex; justify-content:space-between; gap:8px;">
                <strong>${esc(r.title)}</strong>
                <span class="badge ${r.approval_status === "已闭环" ? "badge-ok" : "badge-status"}">${esc(r.approval_status)}</span>
              </div>
              ${r.approval_status === "已闭环" ? `<div class="muted">${esc(r.measure_status)} · ${esc(r.control_result || "未填写控制结果")}</div>` : ""}
              <div class="muted" style="margin-top:3px;">${esc(r.rectification_plan || "")} · 责任人：${esc(r.owner || p.project_manager)} · 期限：${esc(r.due_date || "-")}</div>
              <div style="display:flex; gap:6px; margin-top:6px; align-items:center; flex-wrap:wrap;">
                ${r.approval_status !== "已闭环" ? `
                  <input type="number" min="0" max="100" step="10" value="${r.progress_pct}" data-rect-pct="${r.id}" style="width:68px; padding:3px 6px; border:1px solid var(--border-strong); border-radius:5px;" />
                  <select data-rect-measure="${r.id}" aria-label="措施完成情况">
                    ${state.meta.risk_measure_statuses.map((value) => `<option value="${esc(value)}" ${value === r.measure_status ? "selected" : ""}>${esc(value)}</option>`).join("")}
                  </select>
                  <input data-rect-result="${r.id}" value="${esc(r.control_result)}" placeholder="风险控制结果">
                  <button class="btn btn-secondary btn-sm" data-rect-save="${r.id}">保存复核</button>
                  <button class="btn btn-secondary btn-sm" data-rect-close="${r.id}">标记已处理</button>
                ` : ""}
                <button class="btn btn-danger btn-sm" data-rect-void="${r.id}" data-rect-title="${esc(r.title)}">作废</button>
              </div>
            </div>`).join("")}
          <form id="form-drawer-rect" style="margin-top:10px; border-top:1px dashed var(--border); padding-top:10px;">
            <div class="form-grid">
              <div class="form-field"><label>类别</label><select name="category"><option value="成本风险">成本风险</option><option value="回款风险">回款风险</option><option value="进度风险">进度风险</option><option value="交付风险">交付风险</option></select></div>
              <div class="form-field"><label>级别</label><select name="alert_level"><option value="红">红</option><option value="橙">橙</option><option value="黄">黄</option></select></div>
              <div class="form-field"><label>跟进人</label><input name="owner" required value="${esc(p.project_manager)}" /></div>
              <div class="form-field"><label>复核日期</label><input name="due_date" type="date" required value="${todayStr()}" /></div>
              <div class="form-field" style="grid-column:1 / -1;"><label>备忘标题 *</label><input name="title" required placeholder="例如：周会核实外协超支与中期款进展" /></div>
              <div class="form-field" style="grid-column:1 / -1;"><label>备忘说明 *</label><textarea name="rectification_plan" rows="2" required></textarea></div>
            </div>
            <button class="btn btn-secondary btn-sm" type="submit" style="margin-top:8px;">登记跟踪记录</button>
          </form>
        </div>
      </details>
    `;

    document.getElementById("btn-drawer-ai-advice").addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      const box = document.getElementById("drawer-ai-advice-box");
      btn.disabled = true;
      btn.textContent = "生成中...";
      box.style.display = "block";
      box.innerHTML = `<p class="muted" style="margin:0;">正在基于确定性异常数据生成核查建议...</p>`;
      try {
        const res = await api(`/api/ai/anomaly-advice/${projectId}`, { method: "POST" });
        const modeLabel = `DeepSeek · ${esc(res.model)}`;
        const sug = res.suggested_rectification || null;
        const reasoningHtml = res.reasoning_content
          ? `<details class="ai-reasoning"><summary>查看推理过程</summary><div class="ai-reasoning-text">${esc(res.reasoning_content)}</div></details>`
          : "";
        const checklistHtml = (res.verify_checklist || []).length
          ? `<div style="margin-top:8px; font-size:12.5px;"><strong>建议核实清单：</strong>${res.verify_checklist.map((q) => `<div>• ${esc(q)}</div>`).join("")}</div>`
          : "";
        box.innerHTML = `
          <div class="ai-advice-header">
            <div style="display:flex; gap:8px; align-items:center;">
              <span class="badge badge-ok">${modeLabel}</span>
              ${res.latency_ms > 0 ? `<span class="muted">${(res.latency_ms / 1000).toFixed(1)}s</span>` : ""}
            </div>
            ${sug ? `<button type="button" class="btn btn-primary btn-sm" id="btn-apply-ai-rect">采纳并一键回填备忘</button>` : ""}
          </div>
          ${reasoningHtml}
          <div class="md-body">${renderMarkdown(res.content)}</div>
          ${checklistHtml}
        `;
        const applyBtn = document.getElementById("btn-apply-ai-rect");
        if (applyBtn && sug) {
          applyBtn.addEventListener("click", () => {
            const detailsEl = document.getElementById("drawer-rect-details");
            const formRect = document.getElementById("form-drawer-rect");
            if (detailsEl) detailsEl.open = true;
            if (formRect) {
              if (formRect.querySelector("[name='category']")) formRect.querySelector("[name='category']").value = sug.category;
              if (formRect.querySelector("[name='alert_level']")) formRect.querySelector("[name='alert_level']").value = sug.alert_level;
              if (formRect.querySelector("[name='owner']")) formRect.querySelector("[name='owner']").value = sug.owner;
              if (formRect.querySelector("[name='due_date']")) formRect.querySelector("[name='due_date']").value = sug.due_date;
              if (formRect.querySelector("[name='title']")) formRect.querySelector("[name='title']").value = sug.title;
              if (formRect.querySelector("[name='rectification_plan']")) formRect.querySelector("[name='rectification_plan']").value = sug.rectification_plan;
              formRect.scrollIntoView({ behavior: "smooth", block: "center" });
            }
            toast("已将 AI 核查建议回填至下方备忘表单，核对后点击「登记跟踪记录」即可落库");
          });
        }
      } catch (err) {
        box.innerHTML = `<div class="banner banner-red" style="margin:0;">${esc(err.message)}</div>`;
        toast(err.message, "err");
      } finally {
        btn.disabled = false;
        btn.textContent = "重新生成";
      }
    });

    body.querySelectorAll("[data-rect-save]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const rid = btn.dataset.rectSave;
        const pct = Number(body.querySelector(`[data-rect-pct="${rid}"]`)?.value || 0);
        try {
          await api(`/api/changes/${rid}/handle`, {
            method: "POST",
            body: JSON.stringify({
              approval_status: pct >= 100 ? "已闭环" : "整改中", progress_pct: pct,
              measure_status: body.querySelector(`[data-rect-measure="${rid}"]`).value,
              control_result: body.querySelector(`[data-rect-result="${rid}"]`).value,
              operator: getOperator(), reason: "更新附件 18 风险跟踪复核",
            }),
          });
          toast("复核记录已保存");
          openAnomalyDrawer(projectId);
          onAfterMutate();
        } catch (err) { toast(err.message, "err"); }
      });
    });

    body.querySelectorAll("[data-rect-close]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const rid = btn.dataset.rectClose;
        try {
          await api(`/api/changes/${rid}/handle`, {
            method: "POST",
            body: JSON.stringify({
              approval_status: "已闭环", progress_pct: 100,
              measure_status: body.querySelector(`[data-rect-measure="${rid}"]`).value,
              control_result: body.querySelector(`[data-rect-result="${rid}"]`).value,
              operator: getOperator(), reason: "完成附件 18 风险复核",
            }),
          });
          toast("已标记处理");
          openAnomalyDrawer(projectId);
          onAfterMutate();
        } catch (err) { toast(err.message, "err"); }
      });
    });

    body.querySelectorAll("[data-rect-void]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const rid = btn.dataset.rectVoid;
        const title = btn.dataset.rectTitle || "该备忘记录";
        const ok = await confirmAction({
          title: "确认作废备忘记录",
          message: `即将留痕作废「${title}」，作废后将从备忘列表移除并保留审计记录。`,
          confirmText: "确认作废",
          danger: true,
        });
        if (!ok) return;
        try {
          const q = new URLSearchParams({ operator: getOperator(), reason: `作废备忘：${title}` });
          await api(`/api/changes/${rid}/void?${q.toString()}`, { method: "POST" });
          toast("备忘已留痕作废");
          openAnomalyDrawer(projectId);
          onAfterMutate();
        } catch (err) { toast(err.message, "err"); }
      });
    });

    const formRect = document.getElementById("form-drawer-rect");
    if (formRect) {
      formRect.addEventListener("submit", async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          await api(`/api/projects/${projectId}/changes`, {
            method: "POST",
            body: JSON.stringify({
              record_type: "风险预警",
              category: fd.get("category"),
              alert_level: fd.get("alert_level"),
              owner: fd.get("owner"),
              due_date: fd.get("due_date"),
              title: fd.get("title"),
              description: "经营体检核查备忘",
              rectification_plan: fd.get("rectification_plan"),
              progress_pct: 10,
              operator: getOperator(),
            }),
          });
          toast("备忘已保存");
          openAnomalyDrawer(projectId);
          onAfterMutate();
        } catch (err) { toast(err.message, "err"); }
      });
    }
  } catch (err) {
    body.innerHTML = `<div class="banner banner-red">${esc(err.message)}</div>`;
  }
}
