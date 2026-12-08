/** 12 步项目生命周期轨道（活传导导航：阶段经营归因 + 下游制度传导 + 证据三态核实） */

import { state } from "../../state.js?v=2.10.1";
import { api, esc, fmtMoney, getOperator, refreshProjectsCache, toast } from "../../api.js?v=2.5.0";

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

function renderStageAttributionHtml(active) {
  const sigs = active.stage_signals || [];
  const down = active.downstream_impacts || [];
  const up = active.upstream_impacts || [];
  if (!sigs.length && !down.length && !up.length) return "";
  return `
    <div class="sub-panel" style="margin:10px 0 12px;">
      ${sigs.length ? `
        <h4 style="margin:0 0 8px;">本阶段实时经营归因（${sigs.length} 项）</h4>
        <ul style="margin:0;padding-left:18px;font-size:12.5px;line-height:1.65;">
          ${sigs.map((s) => `
            <li style="margin-bottom:5px;">
              <span class="badge badge-${esc(s.alert_level || "黄")}">${esc(s.alert_level || "黄")}灯</span>
              <strong>${esc(s.title)}</strong>
              ${s.impact_amount > 0 ? `<span class="text-red" style="margin-left:4px;">${fmtMoney(s.impact_amount)}</span>` : ""}
              <span class="muted" style="margin-left:6px;">责任：${esc(s.owner_name || s.owner_role || "—")} · ${esc(s.policy_clause || "")}</span>
              ${s.fact ? `<div class="muted" style="margin-top:2px;">${esc(s.fact)}</div>` : ""}
            </li>
          `).join("")}
        </ul>
      ` : ""}
      ${up.length ? `
        <div style="margin-top:${sigs.length ? "10px" : "0"};padding-top:${sigs.length ? "10px" : "0"};${sigs.length ? "border-top:1px dashed var(--border-strong);" : ""}">
          <div style="font-size:12px;font-weight:600;color:#c2410c;margin-bottom:6px;">来自上游阶段的制度传导风险（点上游步骤溯源）：</div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            ${up.map((u) => `
              <button type="button" class="corr-pill" data-lc-jump="${esc(u.source_stage_key)}" title="${esc(u.policy_clause)} · 源头：${esc(u.source_title)}">
                <span>← 来自第 ${u.source_stage_order} 步 · ${esc(u.source_stage_name)}：${esc(u.effect)}</span>
              </button>
            `).join("")}
          </div>
        </div>
      ` : ""}
      ${down.length ? `
        <div style="margin-top:${sigs.length || up.length ? "10px" : "0"};padding-top:${sigs.length || up.length ? "10px" : "0"};${sigs.length || up.length ? "border-top:1px dashed var(--border-strong);" : ""}">
          <div style="font-size:12px;font-weight:600;color:var(--text-secondary);margin-bottom:6px;">按制度向下游传导的后果（点下游步骤直接联动查看）：</div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            ${down.map((d) => `
              <button type="button" class="corr-pill" data-lc-jump="${esc(d.target_stage_key)}" title="${esc(d.policy_clause)} · 来源：${esc(d.source_title)}">
                <span>→ 第 ${d.target_stage_order} 步 · ${esc(d.target_stage_name)}：${esc(d.effect)}</span>
              </button>
            `).join("")}
          </div>
        </div>
      ` : ""}
    </div>
  `;
}

export function renderLifecycleRail(cardEl, detail, reload) {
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
    <div class="card-header">
      <h2>12 步项目生命周期与归因传导</h2>
      <time class="muted">截止 ${esc(lc.as_of_date)} · 点击任意步骤查看经营归因、下游传导与证据核验</time>
    </div>
    <div class="lc-stage-grid" aria-label="生命周期步骤">
      ${lc.stages.map((stage) => {
        const priorMissing = stage.order < current.order && stage.missing_count;
        const sigs = stage.stage_signals || [];
        const hasRedSig = sigs.some((s) => s.alert_level === "红");
        const hasOrgSig = sigs.some((s) => s.alert_level === "橙");
        const tileCls = stage.inversion_count || hasRedSig
          ? " lc-stage-inversion"
          : (priorMissing || hasOrgSig) ? " lc-stage-missing" : "";
        return `<button type="button" class="lc-stage${tileCls}"
          data-lc-stage="${esc(stage.key)}" aria-expanded="${active?.key === stage.key}"
          ${stage.key === current.key ? 'aria-current="step"' : ""}>
          <strong>${stage.order} · ${esc(stage.name)}</strong>
          <small>
            ${stage.inversion_count ? `<span class="badge badge-红">倒挂 ${stage.inversion_count}</span> ` : ""}
            ${sigs.length ? `<span class="badge ${hasRedSig ? "badge-红" : hasOrgSig ? "badge-橙" : "badge-黄"}">归因 ${sigs.length}</span> ` : ""}
            ${priorMissing ? `<span class="badge badge-黄">缺 ${priorMissing}</span>`
              : (!sigs.length && !stage.inversion_count) ? (stage.missing_count ? `缺 ${stage.missing_count} 项` : esc(stage.status)) : ""}
          </small>
        </button>`;
      }).join("")}
    </div>
    ${active ? `<section class="lifecycle-stage-panel" id="lifecycle-stage-panel">
      <h3>${active.order} · ${esc(active.name)}</h3>
      <div class="meta-strip"><span>${esc(active.policy_clause)}</span><span>责任角色 ${esc(active.owner_role)}</span>
        <span>交接 ${esc(active.handoff_department)}</span></div>
      ${renderStageAttributionHtml(active)}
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
  cardEl.querySelectorAll("[data-lc-jump]").forEach((btn) => btn.addEventListener("click", () => {
    state.selectedLifecycleStage = btn.dataset.lcJump;
    state.selectedLifecycleCheck = null;
    renderLifecycleRail(cardEl, detail, reload);
    cardEl.querySelector("#lifecycle-stage-panel")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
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
