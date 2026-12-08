/** 单项目体检：按三个经营问题视角组织（经营概况 / 变化复核 / 数据依据） */

import { state, todayStr } from "../state.js?v=2.10.1";
import { alertBadge, api, confirmAction, esc, fmtFullMoney, fmtMoney, getOperator, refreshProjectsCache, toast } from "../api.js?v=2.5.0";
import { openAnomalyDrawer } from "../anomaly_drawer.js?v=2.9.0";
import { renderCostStructureChart, renderProjectGanttChart } from "../charts.js?v=2.9.0";
import { operatingFindings, projectVerdict, renderOperatingFindings } from "../project_summary.js?v=2.9.0";
import { renderMarkdown } from "../markdown.js?v=2.5.0";

export async function renderProjectDetail(switchView) {
  if (!state.projectsCache.length) await refreshProjectsCache();
  if (!state.selectedProjectId && state.projectsCache.length) {
    state.selectedProjectId = state.projectsCache[0].project.id;
  }
  if (!state.selectedProjectId) {
    document.getElementById("view-detail").innerHTML = `<div class="card">暂无项目数据，请先上传 Excel 经营台账。</div>`;
    return;
  }

  const projectId = state.selectedProjectId;
  const tab = state.detailTab;
  const [detail, forecastBundle] = await Promise.all([
    api("/api/projects/" + projectId),
    tab === "overview" ? api("/api/projects/" + projectId + "/forecast").catch(() => null) : null,
  ]);
  if (state.currentView !== "detail" || projectId !== state.selectedProjectId || tab !== state.detailTab) return;
  const p = detail.project;
  const m = detail.metrics;
  const bl = detail.current_baseline;
  const el = document.getElementById("view-detail");

  el.innerHTML = `
    <section class="card project-verdict" aria-labelledby="project-verdict-title">
      <div class="project-verdict-header">
        <div class="project-verdict-identity">
          <h2 id="project-verdict-title">经营结论</h2>
          ${alertBadge(m.overall_alert_level)}
          <select id="detail-project-picker" aria-label="切换项目" title="${esc(p.name)}">
            ${state.projectsCache.map((x) => `<option value="${x.project.id}" ${x.project.id === p.id ? "selected" : ""}>[${esc(x.project.project_code || "未编号")}] ${esc(x.project.name)}</option>`).join("")}
          </select>
        </div>
        <div class="verdict-actions">
          <button type="button" class="btn btn-primary btn-sm" id="btn-detail-upload">上传 / 粘贴更新</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-detail-diagnose">AI 诊断</button>
        </div>
      </div>
      <p class="project-verdict-text">${esc(projectVerdict(detail))}</p>
      <details class="detail-secondary">
        <summary>项目操作</summary>
        <div class="detail-secondary-actions">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-detail-anomaly">快览与风险跟踪</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-detail-impact">关联诊断</button>
          ${p.status === "已立项执行" ? '<button class="btn btn-secondary btn-sm" id="btn-detail-to-accept">进入验收</button>' : ""}
          ${p.status !== "商机筹备" ? `<button class="btn btn-secondary btn-sm" id="btn-detail-to-settle">${p.status === "验收中" ? "前往决算封口" : "决算复盘"}</button>` : ""}
          ${p.status === "商机筹备" ? '<button class="btn btn-danger btn-sm" id="btn-detail-delete-opp">删除商机</button>' : ""}
          ${["已立项执行", "验收中", "决算中"].includes(p.status) ? '<button class="btn btn-danger btn-sm" id="btn-detail-terminate">终止项目</button>' : ""}
        </div>
      </details>
    </section>

    ${p.status === "商机筹备" ? (() => {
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
      <details class="card">
        <summary>商机转正式立项</summary>
        <form id="form-initiate-project" class="form-grid">
          <div class="form-field"><label>正式项目编号 <span class="text-red">*</span></label><input name="project_code" required value="${esc(p.project_code || "")}" placeholder="例如：XM-2026-099" /></div>
          ${cfHtml}
          ${!bl ? `
            <div class="form-field"><label>自有员工预算（元）</label><input name="ci_own_labor" type="number" value="${Math.round(p.contract_amount * 0.35)}" /></div>
            <div class="form-field"><label>外协服务预算（元）</label><input name="ci_subcontract" type="number" value="${Math.round(p.contract_amount * 0.2)}" /></div>
            <div class="form-field"><label>采购/租赁预算（元）</label><input name="ci_procurement" type="number" value="${Math.round(p.contract_amount * 0.2)}" /></div>
            <div class="form-field"><label>计划工期（天）</label><input name="planned_duration_days" type="number" value="120" /></div>
          ` : `<div class="form-field"><label>首版基线</label><input value="已存在 v${bl.version}" disabled /></div>`}
          <div class="form-field" style="justify-content:flex-end;">
            <button class="btn btn-primary btn-sm" type="submit">保存基线并转为正式立项</button>
          </div>
        </form>
      </details>`;
    })() : ""}

    <div class="card" id="card-lifecycle-rail" style="padding:14px 18px;"></div>

    <div class="tabs">
      <button class="tab-btn ${state.detailTab === "overview" ? "active" : ""}" data-tab="overview">经营概况</button>
      <button class="tab-btn ${state.detailTab === "changes" ? "active" : ""}" data-tab="changes">变化复核 (${(detail.snapshots || []).length}期)</button>
      <button class="tab-btn ${state.detailTab === "evidence" ? "active" : ""}" data-tab="evidence">数据依据与明细</button>
    </div>

    <div id="detail-tab-body"></div>
  `;

  document.getElementById("detail-project-picker").addEventListener("change", (e) => {
    state.selectedProjectId = Number(e.target.value);
    state.selectedLifecycleStage = null;
    state.selectedLifecycleCheck = null;
    renderProjectDetail(switchView);
  });
  document.getElementById("btn-detail-upload").addEventListener("click", () => {
    state.importTargetProject = { id: p.id, project_code: p.project_code, name: p.name };
    switchView("imports");
  });
  document.getElementById("btn-detail-diagnose").addEventListener("click", async () => {
    if (state.detailTab !== "overview") {
      state.detailTab = "overview";
      await renderProjectDetail(switchView);
    }
    renderAiDiagnosis(document.getElementById("ai-diagnosis"), p.id, document.getElementById("btn-detail-diagnose"));
  });
  document.getElementById("btn-detail-impact").addEventListener("click", () => switchView("impact", p.id));
  document.getElementById("btn-detail-anomaly").addEventListener("click", () => openAnomalyDrawer(p.id));
  const toAcceptBtn = document.getElementById("btn-detail-to-accept");
  if (toAcceptBtn) {
    toAcceptBtn.addEventListener("click", async () => {
      const ok = await confirmAction({
        title: "确认进入验收阶段",
        message: `即将把项目「${p.name}」从「${p.status}」推进至「验收中」。`,
        details: ["进入验收后，可前往「决算复盘」执行第 50 条决算封口"],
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
        renderProjectDetail(switchView);
      } catch (err) {
        toast(err.message, "err");
      }
    });
  }
  const toSettleBtn = document.getElementById("btn-detail-to-settle");
  if (toSettleBtn) {
    toSettleBtn.addEventListener("click", () => switchView("settlement", p.id));
  }
  const delOppBtn = document.getElementById("btn-detail-delete-opp");
  if (delOppBtn) {
    delOppBtn.addEventListener("click", async () => {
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
      } catch (err) { toast(err.message, "err"); }
    });
  }
  const termBtn = document.getElementById("btn-detail-terminate");
  if (termBtn) {
    termBtn.addEventListener("click", async () => {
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
        renderProjectDetail(switchView);
      } catch (err) { toast(err.message, "err"); }
    });
  }
  const formInit = document.getElementById("form-initiate-project");
  if (formInit) {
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
        renderProjectDetail(switchView);
      } catch (err) { toast(err.message, "err"); }
    });
  }
  el.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.detailTab = btn.dataset.tab;
      renderProjectDetail(switchView);
    });
  });

  const body = document.getElementById("detail-tab-body");
  const reload = () => renderProjectDetail(switchView);
  const lifecycleCard = document.getElementById("card-lifecycle-rail");
  renderLifecycleRail(lifecycleCard, detail, reload);
  if (state.scrollToLifecycle) {
    state.scrollToLifecycle = false;
    lifecycleCard.querySelector("#lifecycle-stage-panel")?.scrollIntoView({ block: "start" });
  }
  if (state.detailTab === "overview") renderOverviewPerspective(body, detail, forecastBundle ? forecastBundle.forecast : null, reload, switchView);
  else if (state.detailTab === "changes") renderChangesPerspective(body, detail, reload);
  else renderEvidencePerspective(body, detail, bl, reload, switchView);
}


function renderLifecycleRail(cardEl, detail, reload) {
  if (!cardEl) return;
  const { project, process_lifecycle: lc } = detail;
  const current = lc.current_stage;
  const active = lc.stages.find((stage) => stage.key === state.selectedLifecycleStage);
  const badge = (item) => "badge " + ({ green: "badge-ok", yellow: "badge-黄", orange: "badge-橙", red: "badge-红" }[item.color] || "badge-status");
  const showChecks = (items) => items.map((check) => {
    const expanded = state.selectedLifecycleCheck === check.key;
    return `<article class="lc-check">
      <button class="lc-check-toggle" type="button" data-lc-check="${esc(check.key)}" aria-expanded="${expanded}">
        <strong>${esc(check.title)}${check.attachment ? " · 附件 " + check.attachment : ""}</strong>
        <span class="${badge(check)}">${esc(check.status)}</span>
      </button>
      <p>${esc(check.fact)}${check.due_date ? " · 截止 " + esc(check.due_date) : ""}</p>
      ${expanded ? evidenceFields(check, project.id, detail.metrics.schedule.milestones || []) : ""}
    </article>`;
  }).join("");
  cardEl.innerHTML = `
    <div class="card-header"><h2>12 步项目生命周期</h2><time class="muted">截止 ${esc(lc.as_of_date)}</time></div>
    <div class="lc-stage-grid" aria-label="生命周期步骤">
      ${lc.stages.map((stage) => {
        const priorMissing = stage.order < current.order && stage.missing_count;
        return `<button type="button" class="lc-stage${stage.inversion_count ? " lc-stage-inversion" : priorMissing ? " lc-stage-missing" : ""}"
          data-lc-stage="${esc(stage.key)}" aria-expanded="${active?.key === stage.key}"
          ${stage.key === current.key ? 'aria-current="step"' : ""}>
          <strong>${stage.order} · ${esc(stage.name)}</strong>
          <small>${stage.inversion_count ? `<span class="badge badge-红">倒挂 ${stage.inversion_count}</span>` : ""}
            ${priorMissing ? `<span class="badge badge-黄">前置缺 ${priorMissing}</span>`
              : stage.missing_count ? `缺 ${stage.missing_count} 项` : esc(stage.status)}</small>
        </button>`;
      }).join("")}
    </div>
    ${active ? `<section class="lifecycle-stage-panel" id="lifecycle-stage-panel">
      <h3>${active.order} · ${esc(active.name)}</h3>
      <div class="meta-strip"><span>${esc(active.policy_clause)}</span><span>责任角色 ${esc(active.owner_role)}</span>
        <span>交接 ${esc(active.handoff_department)}</span></div>
      ${active.tracks.length ? active.tracks.map((track) => `<section class="lc-track"><h4>${esc(track.name)}</h4>
        ${showChecks(active.checks.filter((check) => check.track === track.key))}</section>`).join("") : showChecks(active.checks)}
      <p class="muted">${esc(lc.working_days_note)}</p>
    </section>` : ""}
  `;
  cardEl.querySelectorAll("[data-lc-stage]").forEach((btn) => btn.addEventListener("click", () => {
    state.selectedLifecycleStage = active?.key === btn.dataset.lcStage ? null : btn.dataset.lcStage;
    state.selectedLifecycleCheck = null;
    renderLifecycleRail(cardEl, detail, reload);
    cardEl.querySelector(`[data-lc-stage="${btn.dataset.lcStage}"]`)?.focus();
  }));
  cardEl.querySelectorAll("[data-lc-check]").forEach((btn) => btn.addEventListener("click", () => {
    state.selectedLifecycleCheck = state.selectedLifecycleCheck === btn.dataset.lcCheck ? null : btn.dataset.lcCheck;
    renderLifecycleRail(cardEl, detail, reload);
    cardEl.querySelector(`[data-lc-check="${btn.dataset.lcCheck}"]`)?.focus();
  }));
  const form = cardEl.querySelector(".lc-evidence-form");
  if (!form) return;
  bindEvidenceForm(form, project.id, active.key, reload);
}

function bindEvidenceForm(form, projectId, stageKey, reload) {
  const fileInput = form.querySelector('input[type="file"]');
  let pastedFile;
  fileInput.addEventListener("change", () => {
    pastedFile = null;
    form.querySelector("output").textContent = fileInput.files[0]?.name || "";
  });
  form.querySelector(".lc-paste").addEventListener("paste", (event) => {
    const file = Array.from(event.clipboardData.files).find((item) => item.type.startsWith("image/"));
    if (!file) return;
    event.preventDefault();
    pastedFile = file;
    fileInput.value = "";
    form.querySelector("output").textContent = file.name || "剪贴板截图";
  });
  const statusInput = form.elements.verification_status;
  statusInput.addEventListener("change", () => {
    form.elements.oa_ref.required = statusInput.value === "特批豁免";
    form.elements.note.required = ["确认未完成", "特批豁免"].includes(statusInput.value);
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const fields = new FormData(form);
    const status = statusInput.value;
    const file = pastedFile || fileInput.files[0];
    const payload = {
      stage_key: stageKey, check_key: state.selectedLifecycleCheck, verification_status: status,
      file_ref: fields.get("file_ref"), oa_ref: fields.get("oa_ref"), note: fields.get("note"),
      evidence_date: fields.get("evidence_date"), related_milestone: fields.get("related_milestone"),
      operator: getOperator(),
    };
    if (fields.get("reference_id")) payload.id = Number(fields.get("reference_id"));
    if (status === "缺少证据待核实" && !file && !payload.file_ref && !payload.oa_ref && !payload.note) {
      toast("请选择原件或填写凭据。", "info");
      return;
    }
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      if (file) {
        if (file.size > 10 * 1024 * 1024) throw new Error("原件须不超过 10 MB。");
        payload.attachment_name = file.name || "截图.png";
        payload.attachment_base64 = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result.split(",", 2)[1]);
          reader.onerror = () => reject(new Error("无法读取原件。"));
          reader.readAsDataURL(file);
        });
      }
      await api(`/api/projects/${projectId}/evidences/verify`, { method: "POST", body: JSON.stringify(payload) });
      await refreshProjectsCache();
      await reload();
      toast(status === "缺少证据待核实" ? "凭据已登记，等待人工核实" : "核实结果已保存，项目体检已重算");
    } catch (error) {
      toast(error.message, "err");
    } finally {
      button.disabled = false;
    }
  });
}

function evidenceFields(check, projectId, milestones) {
  const files = check.evidences.filter((item) => item.attachment_name || item.file_ref);
  return `
    ${check.evidences.length ? `<ul class="lc-evidence-list">${check.evidences.map((ev) => {
      const link = `/api/projects/${projectId}/evidences/${ev.id}/file`;
      return `<li><strong>${esc(ev.verification_status)}</strong> ${esc(ev.oa_ref || "")}
        ${esc(ev.attachment_name || ev.file_ref || "")}
        ${ev.attachment_name ? `<a href="${link}" target="_blank" rel="noopener">预览</a> <a href="${link}?download=true">下载</a>` : ""}
        ${esc(ev.note || "")}<small class="muted">${esc(ev.verified_at || ev.created_at)} ${esc(ev.verified_by || "")}</small></li>`;
    }).join("")}</ul>` : ""}
    ${(check.applicable || check.key === "incident") ? `<form class="lc-evidence-form form-grid">
      <label class="form-field">操作<select name="verification_status">
        <option>缺少证据待核实</option><option>已确认完成</option><option>确认未完成</option><option>特批豁免</option>
      </select></label>
      <label class="form-field">原件 <input type="file" accept=".pdf,.png,.jpg,.jpeg,.gif,.webp">
        <span class="lc-paste" tabindex="0">在此粘贴截图</span><output aria-live="polite"></output></label>
      <label class="form-field">文件名引用<input name="file_ref"></label>
      <label class="form-field">引用已登记证据<select name="reference_id">
        <option value="">请选择</option>${files.map((ev) => `<option value="${ev.id}">#${ev.id} ${esc(ev.attachment_name || ev.file_ref)}</option>`).join("")}
      </select></label>
      <label class="form-field">原事实发生日<input type="date" name="evidence_date"></label>
      <label class="form-field">相关里程碑<select name="related_milestone">
        <option value="">请选择</option>${milestones.map((m) => `<option value="${esc(m.name)}">${esc(m.name)}</option>`).join("")}
      </select></label>
      <label class="form-field">外部审批单号<input name="oa_ref"></label>
      <label class="form-field">核实说明<input name="note"></label>
      <div><button type="submit" class="btn btn-primary btn-sm">保存并重算</button></div>
    </form>` : ""}
  `;
}

/** 渲染第三层 DeepSeek 情景推演结果面板 */
function renderAiForecastResult(panelEl, project, aiData, reload) {
  if (!panelEl) return;
  panelEl.hidden = !aiData;
  if (!aiData) {
    panelEl.replaceChildren();
    return;
  }

  const verdictCls = aiData.trajectory_verdict === "加速恶化" ? "badge-红" : aiData.trajectory_verdict === "隐性滑坡" ? "badge-橙" : aiData.trajectory_verdict === "良性可控" ? "badge-ok" : "badge-status";
  const scenarios = aiData.if_unadjusted_scenarios || [];
  const hl = aiData.historical_lessons || {};
  const ra = aiData.role_actions || {};
  const rect = aiData.suggested_rectification || null;

  panelEl.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
      <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
        <span style="font-weight:600; font-size:13.5px;">DeepSeek 情景推演与干预方案</span>
        <span class="badge ${verdictCls}">${esc(aiData.trajectory_verdict || "—")}</span>
        <span class="muted" style="font-size:12px;">模型 ${esc(aiData.model || "deepseek")} · ${(aiData.latency_ms / 1000).toFixed(1)}s</span>
      </div>
      ${rect ? `<button type="button" class="btn btn-primary btn-sm" id="btn-adopt-forecast-rect">采纳建议转为整改跟踪项</button>` : ""}
    </div>
    <div class="ai-mini-card" style="font-size:13px; line-height:1.65; margin-bottom:12px;">
      ${esc(aiData.executive_summary || "")}
    </div>
    ${scenarios.length ? `
      <div style="margin-bottom:12px;">
        <div style="font-weight:600; font-size:12.5px; margin-bottom:6px;">若不干预的演进后果推演</div>
        <div class="ai-scenario-grid">
          ${scenarios.map((sc) => `<div class="ai-mini-card">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
              <strong>${esc(sc.horizon)}</strong>
              <span class="badge ${sc.severity === "高" ? "badge-红" : sc.severity === "中" ? "badge-橙" : "badge-status"}">${esc(sc.severity)}风险</span>
            </div>
            <div style="color:var(--text-secondary); line-height:1.5;">${esc(sc.risk_event)}</div>
          </div>`).join("")}
        </div>
      </div>
    ` : ""}
    ${(hl.negative_warning || hl.positive_reference) ? `
      <div class="ai-lesson-grid">
        ${hl.negative_warning ? `<div class="ai-mini-card" style="background:var(--red-bg); border-color:var(--red-border);"><strong style="color:var(--red-fg);">历史反面警示：</strong><span style="color:#7f1d1d;">${esc(hl.negative_warning)}</span></div>` : ""}
        ${hl.positive_reference ? `<div class="ai-mini-card" style="background:var(--green-bg); border-color:var(--green-border);"><strong style="color:var(--green-fg);">历史标杆借鉴：</strong><span style="color:#065f46;">${esc(hl.positive_reference)}</span></div>` : ""}
      </div>
    ` : ""}
    <div class="ai-role-grid">
      ${[
        ["项目经理动作", ra.project_manager || []],
        ["销售动作", ra.sales || []],
        ["财务动作", ra.finance || []],
      ].map(([title, list]) => `<div class="ai-mini-card">
        <div style="font-weight:600; margin-bottom:5px;">${title}</div>
        ${list.length ? `<ul style="margin:0; padding-left:16px; line-height:1.6; color:var(--text-secondary);">${list.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : `<div class="muted">暂无专项动作</div>`}
      </div>`).join("")}
    </div>
    ${rect ? `
      <div style="margin-top:10px; padding:8px 11px; border-radius:var(--radius-xs); background:var(--surface); border:1px dashed var(--border-strong); font-size:12px; color:var(--text-secondary);">
        <strong>推荐整改跟踪项：</strong>[${esc(rect.category)} · ${esc(rect.alert_level)}灯] ${esc(rect.title)}（责任人：${esc(rect.owner)} · 复核日：${esc(rect.due_date)}）— ${esc(rect.rectification_plan)}
      </div>
    ` : ""}
  `;

  const adoptBtn = document.getElementById("btn-adopt-forecast-rect");
  if (adoptBtn && rect) {
    adoptBtn.addEventListener("click", async () => {
      adoptBtn.disabled = true;
      adoptBtn.textContent = "写入整改跟踪中...";
      try {
        await api(`/api/projects/${project.id}/changes`, {
          method: "POST",
          body: JSON.stringify({
            record_type: "风险预警",
            category: rect.category,
            alert_level: rect.alert_level,
            title: rect.title,
            owner: rect.owner,
            due_date: rect.due_date,
            description: "[AI 趋势情景推演采纳] " + rect.rectification_plan,
            rectification_plan: rect.rectification_plan,
            operator: getOperator(),
          }),
        });
        toast("已将推演干预建议写入项目整改跟踪清单");
        await refreshProjectsCache();
        reload();
      } catch (err) {
        toast(err.message, "err");
        adoptBtn.disabled = false;
        adoptBtn.textContent = "采纳建议转为整改跟踪项";
      }
    });
  }
}

/** 视角 1：经营概况（核心 KPI -> 四算商业双轨漏斗 -> 当前异常 -> 未来 30~60 天趋势预判） */
function renderFinanceCard(container, detail) {
  const m = detail.metrics;
  const dp = m.dual_profit_view;
  const signedMoney = (amount) => (amount > 0 ? "+" : "") + fmtMoney(amount);
  const tabs = container.querySelectorAll("[data-finance-tab]");
  const panel = container.querySelector("#finance-content");
  const bridgeItems = [...dp.bridge_items].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
  const bridgeItem = (item) => `<li><span>${esc(item.item)}</span><strong>${signedMoney(item.amount)}</strong></li>`;
  const steps = (items) => `<dl class="finance-steps">${items.map(([label, amount]) =>
    `<div><dt>${label}</dt><dd>${amount == null ? "待补" : fmtMoney(amount)}</dd></div>`).join("")}</dl>`;
  function show(key) {
    tabs.forEach((tab) => tab.setAttribute("aria-pressed", String(tab.dataset.financeTab === key)));
    panel.innerHTML = key === "profit" ? `
      <dl class="finance-totals">
        <div><dt>财务已入账利润</dt><dd>${fmtMoney(dp.financial_basis.profit)}</dd></div>
        <div><dt>经营测算利润${dp.management_basis.eac_included ? "" : "（缺剩余成本）"}</dt><dd>${fmtMoney(dp.management_basis.profit)}</dd></div>
        <div><dt>利润差额</dt><dd>${signedMoney(dp.profit_gap)}</dd></div>
      </dl>
      ${bridgeItems.length ? `<ul class="finance-differences">${bridgeItems.slice(0, 3).map(bridgeItem).join("")}</ul>` : ""}
      ${bridgeItems.length > 3 ? `<details><summary>其他差额</summary><ul class="finance-differences">${bridgeItems.slice(3).map(bridgeItem).join("")}</ul></details>` : ""}
    ` : `
      <h3>成本四算</h3>
      ${steps([["投标预算", m.bid_budget || null], ["立项目标成本", m.has_budget ? m.target_cost : null],
        ["累计同期计划", m.period_plan.cum_planned_cost_to_date], ["累计实际成本", m.actual_cost]])}
      <h3>商业回款</h3>
      ${steps([["申报结算", m.commercial_funnel.submitted_settlement_amount], ["审定结算", m.commercial_funnel.approved_settlement_amount],
        ["累计确收", m.commercial_funnel.recognized_revenue], ["累计开票", m.commercial_funnel.invoiced_amount],
        ["到期应收", m.receivable.assessment_status === "evaluated" ? m.commercial_funnel.planned_receivable_to_date : null],
        ["累计实收", m.commercial_funnel.received_amount]])}
    `;
  }
  show("profit");
  tabs.forEach((tab) => tab.addEventListener("click", () => show(tab.dataset.financeTab)));
  const costs = container.querySelector("#cost-structure");
  costs.addEventListener("toggle", () => {
    if (costs.open) renderCostStructureChart("chart-cost-structure", m);
  });
}

async function renderAiDiagnosis(panel, projectId, button) {
  if (!panel || button.disabled) return;
  panel.hidden = false;
  panel.innerHTML = '<p class="muted" role="status">正在生成核查建议…</p>';
  panel.scrollIntoView({ block: "nearest" });
  button.disabled = true;
  try {
    const advice = await api(`/api/ai/anomaly-advice/${projectId}`, { method: "POST" });
    panel.innerHTML = `<h3>AI 核查建议</h3><div class="md-body">${renderMarkdown(advice.content)}</div>
      ${advice.verify_checklist?.length ? `<ul>${advice.verify_checklist.map((item) => "<li>" + esc(item) + "</li>").join("")}</ul>` : ""}
      ${advice.suggested_rectification ? '<button type="button" class="btn btn-secondary btn-sm">回填风险跟踪记录</button>' : ""}`;
    panel.querySelector("button")?.addEventListener("click", () =>
      openAnomalyDrawer(projectId, { draft: advice.suggested_rectification }));
  } catch (error) {
    panel.innerHTML = `<p class="text-red" role="alert">${esc(error.message)}</p>`;
  } finally {
    button.disabled = false;
  }
}

function renderOverviewPerspective(container, detail, forecast, reload, switchView) {
  const { project, metrics: m, data_gaps: gaps } = detail;
  const findings = operatingFindings(detail.findings);
  const riskCount = 4;
  const hasTasks = m.schedule.milestones.some((node) => node.tasks?.length);
  const forecastReasons = forecast?.dimension_list
    .filter((dimension) => ["恶化", "关注"].includes(dimension.status))
    .slice(0, 2).map((dimension) => dimension.dimension).join("、");
  const metric = (label, value, note, color = "") =>
    `<div class="kpi-card"><span class="kpi-label">${label}</span><strong class="kpi-value ${color}">${value}</strong>
      <span class="kpi-sub">${note}</span></div>`;
  const cases = (items) => items.length ? items.map((item) => `
    <article class="analogue-item">
      <button type="button" class="analogue-link" data-jump-project="${item.project_id}">${esc(item.name)}</button>
      <span class="muted">相似度 ${item.similarity_score} 分 · ${esc(item.status)}</span>
      <p>${esc(item.retrospective_notes)}</p>
    </article>`).join("") : '<p class="muted">暂无同类案例。</p>';
  container.innerHTML = `
    <div class="kpi-grid">
      ${metric("合同额", m.has_contract ? fmtMoney(m.contract_amount) : "待补", "累计确收 " + fmtMoney(m.recognized_revenue))}
      ${metric("预计毛利率", m.estimated_margin_reliable ? m.estimated_margin_rate + "%" : "待评估",
        "控制线 " + m.target_margin_rate + "%", m.margin_alert ? "text-red" : "")}
      ${metric("满月逾期回款", m.receivable.assessment_status === "data_missing" ? "待评估" : fmtMoney(m.receivable.total_overdue_amount),
        "净现金流 " + fmtMoney(m.net_cash_flow), m.receivable.total_overdue_amount > 0 ? "text-red" : "")}
      ${metric("实际成本", fmtMoney(m.actual_cost), "预计完工成本 " + (m.eac_reliable ? fmtMoney(m.eac_cost) : "待评估"))}
    </div>

    <section class="card" aria-labelledby="project-gantt-title">
      <div class="card-header">
        <h2 id="project-gantt-title">项目进度与回款</h2>
        ${hasTasks ? `<div class="seg-tabs" aria-label="进度图范围">
          <button type="button" class="seg-tab" data-gantt-mode="milestones" aria-pressed="true">仅看里程碑</button>
          <button type="button" class="seg-tab" data-gantt-mode="tasks" aria-pressed="false">展开子任务</button>
        </div>` : ""}
      </div>
      <ul id="gantt-legend" class="gantt-legend" aria-label="甘特图图例">
        <li><i class="gantt-plan"></i>计划</li><li><i class="gantt-active"></i>进行中</li><li><i class="gantt-done"></i>已完成</li>
        <li><i class="gantt-late"></i>延期</li><li><i class="gantt-payment"></i>回款节点</li><li><i class="gantt-cutoff"></i>截止日</li>
      </ul>
      <div id="chart-project-gantt" class="gantt-chart"></div>
    </section>

    <section class="card" aria-labelledby="finance-title">
      <div class="card-header"><h2 id="finance-title">财务对账</h2>
        <div class="seg-tabs" aria-label="财务对账口径">
          <button type="button" class="seg-tab" data-finance-tab="profit" aria-controls="finance-content">利润差额</button>
          <button type="button" class="seg-tab" data-finance-tab="funnel" aria-controls="finance-content">四算与商业漏斗</button>
        </div>
      </div>
      <div id="finance-content"></div>
      <details id="cost-structure" class="compact-disclosure"><summary>分项预算偏差</summary>
        <div id="chart-cost-structure" class="chart-box-sm"></div></details>
    </section>

    <section class="card" aria-labelledby="project-findings-title">
      <div class="card-header"><h2 id="project-findings-title">当前经营异常（${findings.length}）</h2></div>
      ${renderOperatingFindings(findings.slice(0, riskCount))}
      ${findings.length > riskCount ? `<details class="compact-disclosure"><summary>查看其余 ${findings.length - riskCount} 项</summary>
        ${renderOperatingFindings(findings.slice(riskCount))}</details>` : ""}
      ${gaps.length ? `<details class="compact-disclosure data-hints"><summary>数据提示 · 缺 ${gaps.length} 项</summary>
        <ul>${gaps.map((gap) => `<li><strong>${esc(gap.field)}</strong> ${esc(gap.message)}</li>`).join("")}</ul></details>` : ""}
      <div id="ai-diagnosis" class="sub-panel" hidden></div>
    </section>

    ${forecast ? `<section class="card" id="card-trend-forecast">
      <div class="trend-summary">
        <h2>30–60 天趋势</h2>
        <p><strong>${esc(forecast.trajectory_verdict)}（${forecast.slippage_score} 分）</strong>
           ${forecastReasons ? ` · ${esc(forecastReasons)}` : ""}</p>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-run-ai-forecast">DeepSeek 推演</button>
      </div>
      <details class="compact-disclosure" id="trend-details"><summary>六维详情与历史案例</summary>
        <p class="muted">${esc(forecast.confidence.reason)}</p>
        <div class="forecast-dim-grid">${forecast.dimension_list.map((dimension) => `<div class="forecast-dim-item">
          <strong>${esc(dimension.dimension)} · ${esc(dimension.status)}</strong>
          <p>${esc(dimension.summary)}</p></div>`).join("")}</div>
        <div class="grid-2">
          <div><h3>历史标杆</h3>${cases(forecast.historical_analogues.positive_benchmarks)}</div>
          <div><h3>历史教训</h3>${cases(forecast.historical_analogues.negative_lessons)}</div>
        </div>
      </details>
      <div class="sub-panel" id="ai-forecast-panel" hidden></div>
    </section>` : ""}
  `;

  const ganttModes = container.querySelectorAll("[data-gantt-mode]");
  function renderGantt(showTasks) {
    const drawn = renderProjectGanttChart("chart-project-gantt", project, m, showTasks);
    container.querySelector("#gantt-legend").hidden = !drawn;
    ganttModes.forEach((button) => {
      button.setAttribute("aria-pressed", String((button.dataset.ganttMode === "tasks") === showTasks));
    });
  }
  renderGantt(false);
  ganttModes.forEach((button) => button.addEventListener("click", () => renderGantt(button.dataset.ganttMode === "tasks")));
  renderFinanceCard(container, detail);

  if (!forecast) {
    state.detailFocusForecast = false;
    return;
  }
  const aiPanel = container.querySelector("#ai-forecast-panel");
  renderAiForecastResult(aiPanel, project, state.aiForecastCache[project.id], reload);
  container.querySelectorAll("[data-jump-project]").forEach((button) => {
    button.addEventListener("click", () => switchView("detail", Number(button.dataset.jumpProject)));
  });
  const run = container.querySelector("#btn-run-ai-forecast");
  run.addEventListener("click", async () => {
    run.disabled = true;
    aiPanel.hidden = false;
    aiPanel.innerHTML = '<p class="muted" role="status">正在生成趋势推演…</p>';
    try {
      const result = await api(`/api/ai/trend-forecast/${project.id}`, { method: "POST" });
      state.aiForecastCache[project.id] = result;
      renderAiForecastResult(aiPanel, project, result, reload);
    } catch (error) {
      aiPanel.innerHTML = `<p class="text-red" role="alert">${esc(error.message)}</p>`;
    } finally {
      run.disabled = false;
    }
  });
  if (state.detailFocusForecast) {
    state.detailFocusForecast = false;
    container.querySelector("#card-trend-forecast").scrollIntoView({ block: "start" });
  }
}



function renderChangesPerspective(container, detail, reload) {
  const p = detail.project;
  const m = detail.metrics;
  const snapshots = detail.snapshots || [];
  let activeComparison = detail.latest_change || null;

  const renderBody = (comp) => {
    const md = comp ? comp.metric_deltas : null;
    const fmtDelta = (val, isMoney = true) => {
      if (val == null) return "不可比";
      if (isMoney) return `${val >= 0 ? "+" : ""}${fmtMoney(val)}`;
      return `${val >= 0 ? "+" : ""}${val}`;
    };

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2>两期经营变化对比</h2>
            <div class="muted">保留原始基线 v1 与当前批准基线对照，区分真实经营改善与基线调整</div>
          </div>
          <div class="filter-bar" style="margin-bottom:0;">
            ${snapshots.length >= 2 ? `
              <select id="snap-prev-sel">
                ${snapshots.map((s, i) => `<option value="${s.id}" ${comp && comp.prev_snapshot_id === s.id ? "selected" : (i === 1 && !comp ? "selected" : "")}>上期：${esc(s.snapshot_date)} (#${s.id})</option>`).join("")}
              </select>
              <span class="muted">→</span>
              <select id="snap-curr-sel">
                ${snapshots.map((s, i) => `<option value="${s.id}" ${comp && comp.curr_snapshot_id === s.id ? "selected" : (i === 0 && !comp ? "selected" : "")}>本期：${esc(s.snapshot_date)} (#${s.id})</option>`).join("")}
              </select>
              <button class="btn btn-secondary btn-sm" id="btn-compare-snaps">重新对比</button>
            ` : ""}
            <button class="btn btn-primary btn-sm" id="btn-create-snapshot">生成本期快照</button>
          </div>
        </div>

        ${!comp ? `
          <p class="muted">当前项目仅有 ${snapshots.length} 期快照。再次上传更新后的经营 Excel 后，系统将自动生成新一期快照并展示两期对比。</p>
        ` : `
          <div style="display:flex; align-items:center; gap:10px; margin-bottom:12px; flex-wrap:wrap;">
            <span>对比周期：<strong>${esc(comp.prev_date)} → ${esc(comp.curr_date)}</strong></span>
            <span class="badge ${comp.overall_trend.includes("恶化") || comp.overall_trend.includes("新增") ? "badge-红" : comp.overall_trend.includes("基线") ? "badge-橙" : comp.overall_trend.includes("改善") ? "badge-ok" : "badge-status"}">${esc(comp.overall_trend)}</span>
            <span class="muted">规则版本：v${esc(comp.prev_rule_version)} → v${esc(comp.curr_rule_version)}</span>
          </div>

          ${(comp.warnings || []).map((w) => `<div class="banner banner-red">${esc(w)}</div>`).join("")}
          ${(comp.baseline_adjustment_flags || []).map((f) => `<div class="banner banner-yellow">${esc(f)}</div>`).join("")}
          ${(comp.cost_with_progress_notes || []).map((n) => `<div class="banner banner-blue">${esc(n)}</div>`).join("")}

          <div class="table-wrap" style="margin-bottom:16px;">
            <table>
              <thead><tr><th>核心经营指标</th><th>上期 (${esc(comp.prev_date)})</th><th>本期 (${esc(comp.curr_date)})</th><th>变动值</th></tr></thead>
              <tbody>
                <tr><td>目标成本基线（原始 v1：${fmtMoney(m.original_target_cost)}）</td><td>${fmtMoney(md.target_cost.prev)}</td><td>${fmtMoney(md.target_cost.curr)}</td><td>${fmtDelta(md.target_cost.delta)}</td></tr>
                <tr><td>累计实际成本</td><td>${fmtMoney(md.actual_cost.prev)}</td><td>${fmtMoney(md.actual_cost.curr)}</td><td>${fmtDelta(md.actual_cost.delta)}</td></tr>
                <tr><td>预计完工成本 (EAC)</td><td>${md.eac_cost.prev != null ? fmtMoney(md.eac_cost.prev) : "缺失"}</td><td>${md.eac_cost.curr != null ? fmtMoney(md.eac_cost.curr) : "缺失"}</td><td>${fmtDelta(md.eac_cost.delta)}</td></tr>
                <tr><td>累计确认收入</td><td>${fmtMoney(md.recognized_revenue.prev)}</td><td>${fmtMoney(md.recognized_revenue.curr)}</td><td>${fmtDelta(md.recognized_revenue.delta)}</td></tr>
                <tr><td>累计回款</td><td>${fmtMoney(md.received_amount.prev)}</td><td>${fmtMoney(md.received_amount.curr)}</td><td>${fmtDelta(md.received_amount.delta)}</td></tr>
                <tr><td>逾期回款总额</td><td>${fmtMoney(md.overdue_amount.prev)}</td><td>${fmtMoney(md.overdue_amount.curr)}</td><td class="${md.overdue_amount.delta > 0 ? "text-red" : md.overdue_amount.delta < 0 ? "text-green" : ""}">${fmtDelta(md.overdue_amount.delta)}</td></tr>
                <tr><td>计划工期 / 实际已耗工期</td><td>${md.planned_duration_days.prev}天 / ${md.actual_elapsed_days.prev}天</td><td>${md.planned_duration_days.curr}天 / ${md.actual_elapsed_days.curr}天</td><td>计划 ${fmtDelta(md.planned_duration_days.delta, false)}天 · 实际 ${fmtDelta(md.actual_elapsed_days.delta, false)}天</td></tr>
                <tr><td>已完成里程碑 / 最长延期</td><td>${md.completed_milestones.prev}项 / ${md.max_milestone_delay_days.prev}天</td><td>${md.completed_milestones.curr}项 / ${md.max_milestone_delay_days.curr}天</td><td>新增完成 ${fmtDelta(md.completed_milestones.delta, false)}项</td></tr>
              </tbody>
            </table>
          </div>

          <h3 style="margin:0 0 8px; font-size:13.5px;">风险项演变明细</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>风险项</th><th>上期</th><th>本期</th><th>演变状态</th><th>说明</th></tr></thead>
              <tbody>
                ${(comp.risk_changes || []).length === 0 ? `<tr><td colspan="5" class="muted">两期均无风险项</td></tr>` :
                  comp.risk_changes.map((rc) => `<tr>
                    <td><strong>${esc(rc.title)}</strong></td>
                    <td>${esc(rc.prev_level)}</td>
                    <td>${esc(rc.curr_level)}</td>
                    <td><span class="badge ${rc.status.includes("恶化") || rc.status === "新增" ? "badge-红" : rc.status.includes("基线") ? "badge-橙" : rc.status.includes("改善") || rc.status === "已解除" ? "badge-ok" : "badge-status"}">${esc(rc.status)}</span></td>
                    <td style="font-size:12.5px;">${esc(rc.explanation)}</td>
                  </tr>`).join("")}
              </tbody>
            </table>
          </div>
        `}
      </div>

      <div class="card">
        <div class="card-header">
          <h2>历史经营快照记录（共 ${snapshots.length} 期）</h2>
          <span class="muted">按数据截止日固化，历史时点不受未来数据污染</span>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>截止日期</th><th>规则版本</th><th>基线版本</th><th>综合等级</th><th>实际成本</th><th>逾期回款</th><th>异常 / 缺失</th><th>来源说明</th></tr></thead>
            <tbody>
              ${snapshots.length === 0 ? `<tr><td colspan="8" class="muted">暂无历史快照</td></tr>` :
                snapshots.map((s) => `<tr>
                  <td><strong>${esc(s.snapshot_date)}</strong></td>
                  <td>v${esc(s.rule_version)}</td>
                  <td>v${s.current_baseline_version}（原始 v${s.original_baseline_version}）</td>
                  <td>${alertBadge((s.metrics || {}).overall_alert_level || "未评估")}</td>
                  <td>${fmtMoney((s.metrics || {}).actual_cost)}</td>
                  <td>${fmtMoney(((s.metrics || {}).receivable || {}).total_overdue_amount)}</td>
                  <td>${(s.findings || []).length} / ${(s.data_gaps || []).length}</td>
                  <td class="muted">${esc(s.note || (s.source_summary || {}).source_label || "—")}</td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;

    const snapBtn = document.getElementById("btn-create-snapshot");
    if (snapBtn) {
      snapBtn.addEventListener("click", async () => {
        try {
          const q = new URLSearchParams({ note: "手工生成经营体检快照", operator: getOperator() });
          await api(`/api/projects/${p.id}/snapshots?${q.toString()}`, { method: "POST" });
          toast("已生成新一期经营体检快照");
          reload();
        } catch (err) { toast(err.message, "err"); }
      });
    }

    const cmpBtn = document.getElementById("btn-compare-snaps");
    if (cmpBtn) {
      cmpBtn.addEventListener("click", async () => {
        const prevId = Number(document.getElementById("snap-prev-sel").value);
        const currId = Number(document.getElementById("snap-curr-sel").value);
        if (prevId === currId) {
          toast("请选择两个不同时期的快照进行对比", "info");
          return;
        }
        try {
          const res = await api(`/api/projects/${p.id}/snapshots?prev_id=${prevId}&curr_id=${currId}`);
          activeComparison = res.comparison;
          renderBody(activeComparison);
        } catch (err) { toast(err.message, "err"); }
      });
    }
  };

  renderBody(activeComparison);
}

/** 视角 3：数据依据（数据和判断从哪里来？里程碑、预算、回款、流水及次级修正入口） */
function renderProgressTaskTable(tasks) {
  return `<div class="table-wrap"><table>
    <thead><tr><th>任务 / 责任人</th><th>计划开始 / 完成</th><th>实际开始 / 完成</th><th>执行状态</th><th>Excel 来源</th></tr></thead>
    <tbody>${tasks.map((task) => `<tr>
      <td><strong>${esc(task.task_name)}</strong><div class="muted">${esc(task.owner || task.stage || "—")}</div></td>
      <td>${esc(task.planned_start || "—")} / ${esc(task.planned_end || "—")}</td>
      <td>${esc(task.actual_start || "—")} / ${esc(task.actual_end || "—")}</td>
      <td>${esc(task.status || "—")} ${task.progress_pct == null ? "" : `${task.progress_pct}%`}</td>
      <td class="muted">${esc(task.source_ref)}</td>
    </tr>`).join("")}</tbody>
  </table></div>`;
}


function renderEvidencePerspective(container, detail, bl, reload, switchView) {
  const p = detail.project;
  const m = detail.metrics;
  const msList = m.schedule.milestones;
  const unaligned = bl?.source_meta?.unaligned_tasks || [];
  const labor = m.labor_crosscheck;
  const laborRows = detail.labor_allocations;
  const costCats = (state.meta.standard_cost_items || []).map((x) => x.name);

  const monthlyPlan = m.period_plan.calendar_periods;
  const monthlyActual = m.period_plan.period_cost_reports;
  const months = [...new Set([...Object.keys(monthlyPlan), ...Object.keys(monthlyActual)])].sort();

  container.innerHTML = `
    <div class="grid-2">
      <div class="card">
        <div class="card-header"><h2>分期成本计划与当期实际</h2></div>
        ${months.length ? `<div class="table-wrap"><table>
          <thead><tr><th>期间</th><th>分期计划</th><th>填报本期计划</th><th>本期实际</th></tr></thead>
          <tbody>${months.map((month) => `<tr>
            <td>${esc(month)}</td>
            <td>${monthlyPlan[month] ? fmtMoney(monthlyPlan[month].total) : "—"}</td>
            <td>${monthlyActual[month]?.planned == null ? "—" : fmtMoney(monthlyActual[month].planned)}</td>
            <td>${monthlyActual[month]?.actual == null ? "—" : fmtMoney(monthlyActual[month].actual)}</td>
          </tr>`).join("")}</tbody></table></div>` : `<p class="muted">缺少可评估的分期计划或本期成本台账。</p>`}
      </div>
      <div class="card">
        <div class="card-header"><h2>过程结算明细</h2></div>
        ${detail.process_settlements.length ? `<div class="table-wrap"><table>
          <thead><tr><th>阶段</th><th>期间 / 日期</th><th>申报</th><th>审定</th><th>审减</th><th>可信等级</th></tr></thead>
          <tbody>${detail.process_settlements.map((row) => `<tr>
            <td title="${esc(row.source_ref)}"><strong>${esc(row.stage_name)}</strong>${row.remark ? `<div class="muted">${esc(row.remark)}</div>` : ""}</td>
            <td>${esc(row.settlement_period || row.settlement_date)}</td><td>${fmtMoney(row.submitted_amount)}</td>
            <td>${fmtMoney(row.approved_amount)}</td><td>${fmtMoney(row.deducted_amount)}</td>
            <td>${esc(row.data_source_trust)}</td>
          </tr>`).join("")}</tbody></table></div>` : `<p class="muted">暂无过程结算记录。</p>`}
      </div>
    </div>
    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <h2>关键里程碑明细</h2>
          <span class="muted">延期 ${m.schedule.delayed_milestones_count || 0} 项 · 最长 ${m.schedule.max_milestone_delay_days || 0} 天</span>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>里程碑</th><th>计划完成日</th><th>实际完成日</th><th>状态</th><th>延期</th></tr></thead>
            <tbody>
              ${msList.length === 0 ? `<tr><td colspan="5" class="muted">暂无里程碑数据</td></tr>` :
                msList.map((ms) => `<tr>
                  <td><strong>${esc(ms.name)}</strong>
                    ${ms.progress_pct == null ? "" : `<div class="muted">进度 ${ms.progress_pct}%</div>`}
                  </td>
                  <td>${esc(ms.planned_end || "—")}</td>
                  <td>${esc(ms.actual_end || "—")}</td>
                  <td><span class="badge ${ms.status === "已完成" ? "badge-ok" : ms.is_delayed ? "badge-红" : "badge-status"}">${esc(ms.status)}</span></td>
                  <td class="${ms.delay_days >= 30 ? "text-red" : ""}">${ms.delay_days > 0 ? `+${ms.delay_days}天` : "按期"}</td>
                </tr>${ms.tasks?.length ? `<tr>
                  <td colspan="5"><details><summary>展开 ${esc(ms.name)}的 ${ms.tasks.length} 条任务</summary>
                    ${renderProgressTaskTable(ms.tasks)}</details></td>
                </tr>` : ""}`).join("")}
            </tbody>
          </table>
        </div>
        ${unaligned.length ? `<details style="margin-top:12px;">
          <summary>未归属阶段的任务（${unaligned.length}）</summary>
          ${renderProgressTaskTable(unaligned)}
        </details>` : ""}
      </div>

      <div class="card">
        <div class="card-header">
          <h2>回款计划与核销明细</h2>
          <span class="muted">匹配方式：${esc(m.receivable.allocation_mode || "—")}</span>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>回款节点</th><th>计划日期</th><th>计划金额</th><th>已开票</th><th>已核销</th><th>逾期</th></tr></thead>
            <tbody>
              ${(m.receivable.items || []).length === 0 ? `<tr><td colspan="6" class="muted">暂无回款计划</td></tr>` :
                m.receivable.items.map((it) => `<tr>
                  <td>${esc(it.name)}</td>
                  <td>${esc(it.planned_date || "—")}</td>
                  <td>${it.planned_amount == null ? "待补齐" : fmtMoney(it.planned_amount)}</td>
                  <td>${it.invoiced_amount == null ? "—" : fmtMoney(it.invoiced_amount)}</td>
                  <td>${fmtMoney(it.received_covered)}</td>
                  <td class="${it.overdue_calendar_months >= 1 ? "text-red" : ""}">${it.planned_amount == null ? "未评估" : it.overdue_days > 0 ? `${it.overdue_calendar_months}月${it.overdue_remainder_days}天` : "正常"}</td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><h2>人工成本与工时交叉核查</h2></div>
      ${laborRows.length ? `
        <div class="meta-strip">
          <span>累计投入 <strong>${labor.used_person_days}</strong> 人天</span>
          <span>计划 <strong>${labor.planned_person_days || "—"}</strong> 人天</span>
          ${labor.burn_rate_pct == null ? "" : `<span>人天消耗率 <strong>${labor.burn_rate_pct}%</strong></span>`}
          ${labor.unconfirmed_months.length ? `<span class="text-orange">待复核双签 ${esc(labor.unconfirmed_months.join("、"))}</span>` : ""}
        </div>
        ${labor.has_allocations ? `<div class="table-wrap"><table>
          <thead><tr><th>用工类型</th><th>附件 9 分摊额</th><th>附件 13 人工成本</th><th>差额</th></tr></thead>
          <tbody>${labor.staff_amounts.map((row) => `<tr><td>${esc(row.staff_type)}</td><td>${fmtMoney(row.allocated_amount)}</td>
            <td>${labor.has_cost_ledger ? fmtMoney(row.cost_ledger_amount) : "待补传"}</td>
            <td>${labor.has_cost_ledger ? fmtMoney(row.difference_amount) : "—"}</td></tr>`).join("")}</tbody>
        </table></div>` : ""}
        <details style="margin-top:10px;"><summary>附件 9/12 明细（${laborRows.length} 条）</summary>
          <div class="table-wrap"><table>
            <thead><tr><th>分摊年月</th><th>人员 / 岗位</th><th>用工类型</th><th>工时 / 人天</th><th>分摊金额</th><th>双签</th><th>来源</th></tr></thead>
            <tbody>${laborRows.map((row) => `<tr>
              <td>${esc(row.allocation_month)}</td><td>${esc(row.employee_name)} · ${esc(row.role_name || "—")}</td>
              <td>${esc(row.staff_type)}</td><td>${row.hours} h / ${row.person_days.toFixed(2)} 人天</td>
              <td>${row.source_attachment === 9 ? fmtMoney(row.allocated_amount) : "—"}</td>
              <td>${row.source_attachment === 9 ? row.dual_signed ? "已双签" : "未双签" : "—"}</td>
              <td class="muted">${esc(row.source_ref)}</td>
            </tr>`).join("")}</tbody>
          </table></div>
        </details>` : `<p class="muted">暂无附件 9 或附件 12 数据。</p>`}
    </div>

    <details class="card">
      <summary>单项目文本线索与人工复核（${(detail.clues || []).length}）</summary>
      <form id="form-extract-clues" class="sub-panel" style="margin-top:0; margin-bottom:12px;">
        <div class="form-grid" style="margin-bottom:8px;">
          <div class="form-field"><label>材料类型</label>
            <select name="source_doc_type">
              <option value="会议纪要">会议纪要</option>
              <option value="合同">合同 / 补充协议</option>
              <option value="验收材料">验收材料</option>
              <option value="其他">其他材料</option>
            </select>
          </div>
          <div class="form-field"><label>材料名称</label><input name="source_doc_name" placeholder="如：12月生产经营会纪要.docx" /></div>
        </div>
        <div class="form-field" style="margin-bottom:8px;">
          <label>材料正文（AI 仅抽取待核实线索，严禁直接改写正式台账）</label>
          <textarea name="raw_text" rows="3" required placeholder="粘贴合同付款条款、会议承诺或验收沟通原文..."></textarea>
        </div>
        <div style="display:flex; gap:8px; justify-content:flex-end;">
          <button type="submit" class="btn btn-primary btn-sm" id="btn-run-clue-extract">AI 抽取待核实线索</button>
        </div>
      </form>
      ${(detail.clues || []).length ? `<div class="table-wrap"><table>
        <thead><tr><th>线索 / 原文摘录</th><th>类别</th><th>建议责任人 / 期限</th><th>状态</th><th style="width:220px;">人工复核</th></tr></thead>
        <tbody>${(detail.clues || []).map((cl) => `<tr>
          <td>
            <strong>${esc(cl.title)}</strong>
            <div style="font-size:12px; color:var(--text-secondary);">${esc(cl.content)}</div>
            ${cl.excerpt ? `<div class="muted" style="font-size:11.5px;">摘录：“${esc(cl.excerpt)}”</div>` : ""}
          </td>
          <td><span class="badge badge-status">${esc(cl.clue_type)}</span><div class="muted">${esc(cl.source_doc_type)}</div></td>
          <td>${esc(cl.suggested_owner || "—")}<div class="muted">${esc(cl.suggested_due_date || "无期限")}</div></td>
          <td><span class="badge ${cl.review_status === "已采纳" ? "badge-ok" : cl.review_status === "已驳回" ? "badge-status" : "badge-黄"}">${esc(cl.review_status)}</span></td>
          <td>
            ${cl.review_status === "待核实" ? `<div style="display:flex; gap:5px; flex-wrap:wrap;">
              <button type="button" class="btn btn-primary btn-sm" data-review-clue="${cl.id}" data-clue-status="已采纳" data-clue-action="to_risk">转整改</button>
              <button type="button" class="btn btn-secondary btn-sm" data-review-clue="${cl.id}" data-clue-status="已采纳" data-clue-action="to_evidence">转证据</button>
              <button type="button" class="btn btn-ghost btn-sm" data-review-clue="${cl.id}" data-clue-status="已驳回" data-clue-action="record_only">驳回</button>
            </div>` : `<span class="muted">${esc(cl.reviewed_by || "已复核")}</span>`}
          </td>
        </tr>`).join("")}</tbody>
      </table></div>` : `<p class="muted">暂无抽取或登记的非结构化线索。</p>`}
    </details>

    <div class="card">
      <div class="card-header">
        <h2>预算基线版本（原始基线 v1 vs 当前批准基线）</h2>
        <span class="muted">共 ${detail.baselines.length} 个版本</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>版本</th><th>状态</th><th>目标总成本</th><th>计划工期</th><th>调整依据</th><th>记录时间</th></tr></thead>
          <tbody>
            ${detail.baselines.length === 0 ? `<tr><td colspan="6" class="muted">暂无基线记录</td></tr>` :
              detail.baselines.map((b) => `<tr>
                <td><strong>v${b.version}</strong>${b.version === 1 ? ` <span class="muted">(原始基线)</span>` : ""}</td>
                <td>${b.is_current ? `<span class="badge badge-ok">当前生效</span>` : `<span class="badge badge-status">历史版本</span>`}</td>
                <td>${fmtFullMoney(b.total_target_cost)}</td>
                <td>${b.planned_duration_days} 天</td>
                <td>${esc(b.change_reason)}</td>
                <td class="muted">${esc(b.created_at)}</td>
              </tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>

    ${(() => {
      const applicableFields = (state.meta.management_fields || []).filter((f) => {
        if (!f.is_active) return false;
        if (f.applicable_business_types.length && !f.applicable_business_types.includes(p.business_type)) return false;
        if (f.applicable_scale_levels.length && !f.applicable_scale_levels.includes(p.scale_level)) return false;
        return true;
      });
      const curCf = p.custom_fields || {};
      const missingReq = m.missing_custom_fields;
      const isSealed = p.status === "已关闭" || p.status === "已终止";
      return `
        <details id="card-custom-fields-edit" class="card" ${missingReq.length ? "open" : ""} style="${missingReq.length ? "border-color:#d97706;" : ""}">
          <summary style="cursor:pointer; font-weight:600;">
            项目主档与管理字段编辑（${applicableFields.length} 项专项字段${missingReq.length ? ` · <span class=\"text-red\">待补充 ${missingReq.length} 项：${esc(missingReq.join("、"))}</span>` : " · 已完整"}）
          </summary>
          <form id="form-profile-fields" style="margin-top:12px;">
            <div class="sub-panel" style="margin-top:0; margin-bottom:12px;">
              <h3>项目基础主档信息</h3>
              <div class="form-grid">
                <div class="form-field"><label>项目名称 *</label><input name="name" required value="${esc(p.name || "")}" ${isSealed ? "disabled" : ""} /></div>
                <div class="form-field"><label>甲方单位</label><input name="customer_name" value="${esc(p.customer_name || "")}" ${isSealed ? "disabled" : ""} /></div>
                <div class="form-field"><label>项目经理</label><input name="project_manager" value="${esc(p.project_manager || "")}" ${isSealed ? "disabled" : ""} /></div>
                <div class="form-field"><label>所属分支机构</label>
                  <select name="branch" ${isSealed ? "disabled" : ""}>
                    ${(state.meta.branches || [p.branch]).map((b) => `<option value="${esc(b)}" ${p.branch === b ? "selected" : ""}>${esc(b)}</option>`).join("")}
                  </select>
                </div>
                <div class="form-field"><label>合同金额（元）</label><input name="contract_amount" type="number" step="1000" value="${p.contract_amount ?? 0}" ${isSealed ? "disabled" : ""} /></div>
                <div class="form-field"><label>毛利控制线（%）</label><input name="target_margin_rate" type="number" step="0.5" value="${p.target_margin_rate ?? 20}" ${isSealed ? "disabled" : ""} /></div>
                <div class="form-field"><label>客户满意度评分（0~100）</label><input name="satisfaction_score" type="number" step="0.5" min="0" max="100" value="${p.satisfaction_score ?? ""}" placeholder="留空表示未评" ${isSealed ? "disabled" : ""} /></div>
                <div class="form-field" style="justify-content:flex-end;">
                  <label style="display:flex; gap:8px; align-items:center; font-size:12.5px;">
                    <input type="checkbox" name="confidential_approved" ${p.confidential_approved ? "checked" : ""} ${isSealed ? "disabled" : ""} /> 已通过保密办定密审核
                  </label>
                </div>
              </div>
            </div>
            ${applicableFields.length === 0 ? `<div class="muted">当前业务类型与规模无额外专项管理字段。</div>` : `
              <div class="form-grid">
                ${applicableFields.map((f) => {
                  const val = curCf[f.field_key] ?? "";
                  const lbl = `${esc(f.label)} <span class="muted">(${esc(f.required_stage)}${f.required_stage === "选填" ? "" : "起提醒"})</span>`;
                  if (f.field_type === "select") {
                    return `<div class="form-field"><label>${lbl}</label>
                      <select data-edit-cf="${esc(f.field_key)}" ${isSealed ? "disabled" : ""}>
                        <option value="">请选择</option>
                        ${(f.options || []).map((o) => `<option value="${esc(o)}" ${String(val) === String(o) ? "selected" : ""}>${esc(o)}</option>`).join("")}
                      </select></div>`;
                  }
                  const t = f.field_type === "number" ? "number" : f.field_type === "date" ? "date" : "text";
                  return `<div class="form-field"><label>${lbl}</label>
                    <input type="${t}" data-edit-cf="${esc(f.field_key)}" value="${esc(val)}" ${isSealed ? "disabled" : ""} /></div>`;
                }).join("")}
              </div>
            `}
            ${!isSealed ? `<div style="margin-top:10px;"><button class="btn btn-primary btn-sm" type="submit">保存主档与管理字段</button></div>` : ""}
          </form>
        </details>
      `;
    })()}

    ${(() => {
      const changeList = (detail.changes_and_risks || []).filter((r) => r.record_type === "变更申请");
      const canCreateChange = p.status !== "商机筹备" && p.status !== "决算中" && p.status !== "已关闭" && p.status !== "已终止";
      return `
        <div class="card">
          <div class="card-header">
            <h2>已批变更登记（附件 10）</h2>
            <span class="muted">共 ${changeList.length} 条变更 · 登记预算或工期调整后生成新版基线</span>
          </div>
          <div class="table-wrap" style="margin-bottom:${canCreateChange ? "12px" : "0"};">
            <table>
              <thead><tr><th>标题 / 类别</th><th>变更分级</th><th>预算 / 工期影响</th><th>审批状态</th><th>时间</th><th>登记人</th></tr></thead>
              <tbody>
                ${changeList.length === 0 ? `<tr><td colspan="6" class="muted">暂无变更记录</td></tr>` :
                  changeList.map((c) => `<tr>
                    <td><strong>${esc(c.title)}</strong><div class="muted">${esc(c.category || "综合")} · ${esc(c.description || "—")}</div></td>
                    <td><span class="badge ${c.change_level === "重大变更" ? "badge-红" : c.change_level === "重要变更" ? "badge-橙" : "badge-status"}">${esc(c.change_level || "一般变更")}</span></td>
                    <td>预算 ${c.impact_budget_delta >= 0 ? "+" : ""}${fmtMoney(c.impact_budget_delta)} / 工期 ${c.impact_days_delta >= 0 ? "+" : ""}${c.impact_days_delta}天</td>
                    <td><span class="badge ${c.approval_status === "已批准" ? "badge-ok" : c.approval_status === "已驳回" ? "badge-红" : "badge-黄"}">${esc(c.approval_status)}</span></td>
                    <td class="muted" style="font-size:12px;">${esc(c.created_at)}</td>
                    <td class="muted">${esc(c.operator || "—")}</td>
                  </tr>`).join("")}
              </tbody>
            </table>
          </div>
          ${canCreateChange ? `
            <form id="form-new-change" class="sub-panel form-grid" style="margin-top:0;">
              <div class="form-field"><label>变更标题 *</label><input name="title" required placeholder="例如：新增二期接口开发预算调整" /></div>
              <div class="form-field"><label>变更类别</label>
                <select name="category">
                  <option value="预算">预算</option>
                  <option value="工期">工期</option>
                  <option value="范围">范围</option>
                  <option value="综合">综合</option>
                </select>
              </div>
              <div class="form-field"><label>影响成本科目</label>
                <select name="impact_cost_category"><option value="">按现有预算占比调整</option>
                  ${costCats.map((name) => `<option value="${esc(name)}">${esc(name)}</option>`).join("")}
                </select>
              </div>
              <div class="form-field"><label>预算变动额（元，正增负减）</label><input name="impact_budget_delta" type="number" step="1000" value="0" /></div>
              <div class="form-field"><label>工期变动（天，正延负缩）</label><input name="impact_days_delta" type="number" value="0" /></div>
              <div class="form-field"><label>审批依据 *</label><input name="approval_basis" required placeholder="已批准的审批单或协议编号" /></div>
              <div class="form-field"><label>变更说明</label><input name="description" placeholder="变更原因" /></div>
              <div class="form-field" style="justify-content:flex-end;"><button class="btn btn-primary btn-sm" type="submit">登记已批变更</button></div>
            </form>
          ` : ""}
        </div>
      `;
    })()}

    <div class="card">
      <div class="card-header">
        <h2>成本与收支记录（含原始 Excel 来源定位）</h2>
        <span class="muted">共 ${detail.ledgers.length} 条记录</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>发生日期</th><th>类型</th><th>科目</th><th>金额</th><th>口径 / 来源定位</th><th style="width:72px;">操作</th></tr></thead>
          <tbody>
            ${detail.ledgers.length === 0 ? `<tr><td colspan="6" class="muted">暂无收支记录</td></tr>` :
              detail.ledgers.map((l) => `<tr>
                <td style="white-space:nowrap;">${esc(l.occurred_date)}</td>
                <td><span class="badge badge-status">${esc(l.entry_type)}</span></td>
                <td>${esc(l.category)}</td>
                <td><strong>${fmtFullMoney(l.amount)}</strong></td>
                <td class="muted" style="font-size:12px;">${esc(l.source_ref || l.description || "手工录入")}</td>
                <td>
                  ${!l.import_batch_id && p.status !== "已关闭" && p.status !== "已终止" ? `<button type="button" class="btn btn-danger btn-sm" data-void-ledger="${l.id}" data-ledger-desc="${esc(l.entry_type + ' · ' + l.category)}">作废</button>` : `<span class="muted">—</span>`}
                </td>
              </tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>

    <!-- 次级手工数据修正入口（默认折叠，保留全部存量能力） -->
    <details class="card">
      <summary style="cursor:pointer; font-weight:600; color:var(--text-secondary);">手工数据修正入口（优先通过「上传 / 更新 Excel」维护数据）</summary>
      <div style="margin-top:14px;">
        ${bl ? `
          <form id="form-progress" class="sub-panel" style="display:flex; gap:10px; align-items:flex-end; flex-wrap:wrap; margin-top:0;">
            <div class="form-field"><label>实际已耗工期（天）</label><input name="actual_elapsed_days" type="number" value="${bl.actual_elapsed_days}" style="width:140px;" /></div>
            <div class="form-field"><label>剩余完工成本 ETC（元，留空为未提供）</label><input name="etc_cost" type="number" step="1000" value="${bl.etc_cost ?? ""}" style="width:180px;" /></div>
            <button class="btn btn-secondary btn-sm" type="submit">保存进度与 ETC</button>
          </form>
        ` : ""}
        <form id="form-ledger" class="sub-panel form-grid">
          <div class="form-field"><label>新增台账类型</label>
            <select name="entry_type" id="ledger-entry-type">
              ${Object.keys(state.meta.ledger_categories_by_type || { "实际成本": costCats, "回款到账": ["合同回款"], "收入确认": ["合同收入"], "开票记录": ["合同开票"], "现金支出": ["采购付款"], "分包借款": ["分包加急借款"], "借款冲抵": ["回款冲抵分包借款"] }).map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join("")}
            </select>
          </div>
          <div class="form-field"><label>科目（随类型联动）</label><select name="category" id="ledger-category"></select></div>
          <div class="form-field"><label>金额（元）*</label><input name="amount" type="number" step="0.01" required /></div>
          <div class="form-field"><label>发生日期</label><input name="occurred_date" type="date" value="${todayStr()}" /></div>
          <div class="form-field"><label>说明</label><input name="description" placeholder="凭证或摘要" /></div>
          <div class="form-field" style="justify-content:flex-end;"><button class="btn btn-secondary btn-sm" type="submit">记入台账</button></div>
        </form>
      </div>
    </details>
  `;

  const fpf = document.getElementById("form-profile-fields");
  if (fpf) {
    fpf.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(fpf);
      const updatedCf = Object.assign({}, p.custom_fields || {});
      fpf.querySelectorAll("[data-edit-cf]").forEach((inp) => {
        if (inp.value === "") delete updatedCf[inp.dataset.editCf];
        else updatedCf[inp.dataset.editCf] = inp.type === "number" ? Number(inp.value) : inp.value;
      });
      const satRaw = String(fd.get("satisfaction_score") || "").trim();
      const payload = {
        name: String(fd.get("name") || "").trim() || p.name,
        customer_name: String(fd.get("customer_name") || "").trim(),
        project_manager: String(fd.get("project_manager") || "").trim() || p.project_manager,
        branch: fd.get("branch") || p.branch,
        contract_amount: Number(fd.get("contract_amount") || 0),
        target_margin_rate: Number(fd.get("target_margin_rate") || 20),
        confidential_approved: Boolean(fd.get("confidential_approved")),
        custom_fields: updatedCf,
        operator: getOperator(),
        reason: "更新项目基础主档与专项管理字段",
      };
      if (satRaw !== "") payload.satisfaction_score = Number(satRaw);
      try {
        await api(`/api/projects/${p.id}/profile`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        toast("项目主档与管理字段已保存");
        await refreshProjectsCache();
        reload();
      } catch (err) { toast(err.message, "err"); }
    });
  }

  const formExtractClues = document.getElementById("form-extract-clues");
  if (formExtractClues) {
    formExtractClues.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("btn-run-clue-extract");
      const fd = new FormData(formExtractClues);
      if (btn) { btn.disabled = true; btn.textContent = "AI 抽取中..."; }
      try {
        const res = await api(`/api/ai/extract-clues/${p.id}`, {
          method: "POST",
          body: JSON.stringify({
            source_doc_type: fd.get("source_doc_type"),
            source_doc_name: fd.get("source_doc_name") || "粘贴材料",
            raw_text: fd.get("raw_text"),
            operator: getOperator(),
          }),
        });
        toast(`已抽取 ${res.extracted_count} 条待核实线索，请人工复核`);
        reload();
      } catch (err) {
        toast(err.message, "err");
        if (btn) { btn.disabled = false; btn.textContent = "AI 抽取待核实线索"; }
      }
    });
  }
  container.querySelectorAll("[data-review-clue]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        await api(`/api/clues/${btn.dataset.reviewClue}/review`, {
          method: "POST",
          body: JSON.stringify({
            review_status: btn.dataset.clueStatus,
            adopt_action: btn.dataset.clueAction,
            operator: getOperator(),
            review_note: "前端一键复核",
          }),
        });
        toast("线索复核已保存，项目风险与生命线已重算");
        await refreshProjectsCache();
        reload();
      } catch (err) { toast(err.message, "err"); }
    });
  });

  const formNewChange = document.getElementById("form-new-change");
  if (formNewChange) {
    formNewChange.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(formNewChange);
      try {
        await api(`/api/projects/${p.id}/changes`, {
          method: "POST",
          body: JSON.stringify({
            record_type: "变更申请",
            title: fd.get("title"),
            category: fd.get("category"),
            impact_budget_delta: Number(fd.get("impact_budget_delta") || 0),
            approval_basis: fd.get("approval_basis"),
            impact_cost_category: fd.get("impact_cost_category"),
            impact_days_delta: Number(fd.get("impact_days_delta") || 0),
            description: fd.get("description") || "",
            operator: getOperator(),
          }),
        });
        toast("已登记批准的变更");
        await refreshProjectsCache();
        reload();
      } catch (err) { toast(err.message, "err"); }
    });
  }

  container.querySelectorAll("[data-void-ledger]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const lid = btn.dataset.voidLedger;
      const desc = btn.dataset.ledgerDesc || "该台账记录";
      const ok = await confirmAction({
        title: "确认作废手工台账记录",
        message: `即将留痕作废「${desc}」（ID #${lid}）。`,
        details: ["作废后不再计入最新实际成本/回款/现金流汇总", "作废前原始数据将完整保留在审计日志中"],
        confirmText: "确认作废",
        danger: true,
      });
      if (!ok) return;
      try {
        const q = new URLSearchParams({ operator: getOperator(), reason: `手工纠错作废：${desc}` });
        await api(`/api/ledgers/${lid}/void?${q.toString()}`, { method: "POST" });
        toast("台账记录已留痕作废");
        await refreshProjectsCache();
        reload();
      } catch (err) { toast(err.message, "err"); }
    });
  });

  const fp = document.getElementById("form-progress");
  if (fp) {
    fp.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(fp);
      const etcRaw = String(fd.get("etc_cost") || "").trim();
      try {
        await api(`/api/projects/${p.id}/progress`, {
          method: "POST",
          body: JSON.stringify({
            actual_elapsed_days: Number(fd.get("actual_elapsed_days")),
            etc_cost: etcRaw !== "" ? Number(etcRaw) : null,
            operator: getOperator(),
            reason: "手工修正实际工期与 ETC",
          }),
        });
        toast("进度与 ETC 已更新");
        reload();
      } catch (err) { toast(err.message, "err"); }
    });
  }

  const fl = document.getElementById("form-ledger");
  const typeSel = document.getElementById("ledger-entry-type");
  const catSel = document.getElementById("ledger-category");
  const catMap = state.meta.ledger_categories_by_type || { "实际成本": costCats, "回款到账": ["合同回款"], "收入确认": ["合同收入"], "开票记录": ["合同开票"], "现金支出": ["采购付款"], "分包借款": ["分包加急借款"], "借款冲抵": ["回款冲抵分包借款"] };
  const syncLedgerCategories = () => {
    if (!typeSel || !catSel) return;
    const opts = catMap[typeSel.value] || [];
    catSel.innerHTML = opts.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
  };
  if (typeSel && catSel) {
    syncLedgerCategories();
    typeSel.addEventListener("change", syncLedgerCategories);
  }
  if (fl) {
    fl.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(fl);
      try {
        await api(`/api/projects/${p.id}/ledgers`, {
          method: "POST",
          body: JSON.stringify({
            entry_type: fd.get("entry_type"),
            category: fd.get("category"),
            amount: Number(fd.get("amount")),
            occurred_date: fd.get("occurred_date"),
            description: fd.get("description"),
            operator: getOperator(),
          }),
        });
        toast("台账记录已保存");
        await refreshProjectsCache();
        reload();
      } catch (err) { toast(err.message, "err"); }
    });
  }
}
