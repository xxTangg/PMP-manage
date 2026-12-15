/** 视图 6：制度口径、运行态规则活化工作台、管理字段配置与业务流程全景 */

import { invalidateAllCaches, state } from "../state.js?v=3.9.0-pmap";
import {
  api,
  confirmAction,
  esc,
  getOperator,
  ontologyRulesApi,
  refreshProjectsCache,
  toast,
} from "../api.js?v=3.9.0-pmap";
import { renderProcessMapView } from "./ontology_explorer.js?v=3.9.9-rf";

const COMPILE_STATUS_META = {
  compiled_active: { label: "运行态已启用", cls: "badge-ok" },
  native: { label: "原生自动校验", cls: "badge-蓝" },
  unformalized: { label: "待活化", cls: "badge-status" },
  placeholder: { label: "占位待重编", cls: "badge-黄" },
  stale: { label: "条款已变更·待重编", cls: "badge-橙" },
};

let activeRuleFilter = "all";
let cachedSwitchView = null;

function ensureCompilerModal() {
  let modal = document.getElementById("modal-rule-compiler");
  if (modal) return modal;
  modal = document.createElement("div");
  modal.id = "modal-rule-compiler";
  modal.className = "modal hidden";
  modal.innerHTML = `
    <div class="modal-backdrop" id="rule-compiler-backdrop"></div>
    <div class="modal-card" style="max-width: 880px;">
      <div class="modal-header">
        <div>
          <h2 id="rc-title" style="margin:0;">AI 制度规则试编与全库试跑</h2>
          <div id="rc-sub" class="muted">基于允许字段白名单编译为安全确定性规则，先在真实项目数据上试跑验证，人工批准后生效</div>
        </div>
        <button type="button" class="icon-btn" id="rc-close" aria-label="关闭弹窗">✕</button>
      </div>
      <div class="modal-body" id="rc-body" style="max-height:76vh; overflow-y:auto;"></div>
      <div class="modal-footer" id="rc-footer" style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
        <span id="rc-footer-hint" class="muted" style="font-size:12.5px;">试跑通过后方可启用生效，所有启停自动留痕审计。</span>
        <div style="display:flex; gap:8px;">
          <button type="button" class="btn btn-secondary" id="rc-cancel">关闭</button>
          <button type="button" class="btn btn-primary" id="rc-activate" disabled>批准并启用生效</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  const close = () => modal.classList.add("hidden");
  modal.querySelector("#rc-close").addEventListener("click", close);
  modal.querySelector("#rc-cancel").addEventListener("click", close);
  modal.querySelector("#rule-compiler-backdrop").addEventListener("click", close);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !modal.classList.contains("hidden")) close();
  });
  return modal;
}

function renderDryRunBlock(dryRun, explanation = "", cannotReason = "") {
  if (!dryRun) {
    return cannotReason
      ? `<div class="banner banner-yellow" style="margin-top:12px;"><strong>当前暂不可自动编译：</strong>${esc(cannotReason)}</div>`
      : "";
  }
  if (!dryRun.valid) {
    return `
      <div class="banner banner-red" style="margin-top:12px;">
        <strong>规则校验未通过（已拦截）：</strong>
        <ul style="margin:6px 0 0; padding-left:18px;">
          ${(dryRun.validation_errors || []).map((e) => `<li>${esc(e)}</li>`).join("")}
        </ul>
      </div>
    `;
  }
  const s = dryRun.summary || {};
  const matched = dryRun.matched_samples || [];
  const unmatched = dryRun.unmatched_samples || [];
  return `
    <div class="sub-panel" style="margin-top:12px;">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
        <h3 style="margin:0;">全库真实数据试跑报告</h3>
        <span class="badge badge-ok">AST 安全校验通过</span>
      </div>
      ${explanation ? `<p style="margin:0 0 10px; font-size:13px;"><strong>规则口径说明：</strong>${esc(explanation)}</p>` : ""}
      <div style="display:flex; gap:14px; flex-wrap:wrap; font-size:13px; margin-bottom:10px;">
        <span>评估实例：<strong>${s.evaluated_instances ?? 0}</strong></span>
        <span>命中实例：<strong style="color:var(--orange, #d97706);">${s.matched_count ?? 0}</strong></span>
        <span>涉及项目：<strong>${s.matched_projects_count ?? 0}</strong> 个</span>
        <span>未命中：<strong>${s.unmatched_count ?? 0}</strong></span>
        <span>字段缺值：<strong>${s.unknown_count ?? 0}</strong></span>
      </div>
      ${
        matched.length
          ? `<div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>命中项目</th><th>对象实例</th><th>叶子字段证据</th><th>来源</th></tr></thead>
                <tbody>
                  ${matched
                    .map(
                      (m) => `<tr>
                        <td><strong>${esc(m.project_name)}</strong><div class="muted">${esc(m.project_code || "")}</div></td>
                        <td>${esc(m.label || m.instance_id)}</td>
                        <td><code>${esc(m.evidence_summary || "—")}</code></td>
                        <td class="muted">${esc(m.source_ref || "—")}</td>
                      </tr>`
                    )
                    .join("")}
                </tbody>
              </table>
            </div>`
          : `<p class="muted" style="margin:6px 0;">当前库内真实项目均未触发该规则（0 命中）。</p>`
      }
      ${
        unmatched.length
          ? `<details style="margin-top:8px;">
              <summary class="muted" style="cursor:pointer; font-size:12.5px;">抽样查看未命中实例（${unmatched.length} 条，用于核验无漏报）</summary>
              <ul class="lc-evidence-list" style="margin-top:6px;">
                ${unmatched
                  .map(
                    (u) => `<li><strong>${esc(u.project_name)}</strong> · ${esc(u.label || u.instance_id)} · <code>${esc(u.evidence_summary || "空")}</code></li>`
                  )
                  .join("")}
              </ul>
            </details>`
          : ""
      }
    </div>
  `;
}

async function openRuleCompilerModal(ruleItem, onActivated) {
  const modal = ensureCompilerModal();
  const body = modal.querySelector("#rc-body");
  const titleEl = modal.querySelector("#rc-title");
  // 先替换旧按钮以清除上次打开残留的点击监听，确保后续闭包始终引用真实在 DOM 中的按钮
  const oldActivateBtn = modal.querySelector("#rc-activate");
  const activateBtn = oldActivateBtn.cloneNode(true);
  oldActivateBtn.parentNode.replaceChild(activateBtn, oldActivateBtn);
  const hintEl = modal.querySelector("#rc-footer-hint");

  titleEl.textContent = `制度活化试跑 · ${ruleItem.name}`;
  activateBtn.disabled = true;
  hintEl.textContent = "正在加载规则上下文与真实投影字段白名单...";
  body.innerHTML = `<p class="muted" role="status">正在读取当前项目台账的真实字段白名单与样本...</p>`;
  modal.classList.remove("hidden");

  let ctx;
  let currentDraft = null;
  let currentDryRun = null;
  let currentModel = "";

  const syncActivateState = () => {
    const canActivate = Boolean(currentDraft?.ast_json && currentDryRun?.valid);
    activateBtn.disabled = !canActivate;
    hintEl.textContent = canActivate
      ? `已通过安全校验与全库试跑（涉及 ${currentDryRun.summary?.matched_projects_count ?? 0} 个项目），可批准启用。`
      : "请先运行「AI 编译并试跑」或「重新全库试跑」，通过校验后方可启用。";
  };

  try {
    ctx = await ontologyRulesApi.getContext(ruleItem.rule_id);
  } catch (err) {
    body.innerHTML = `<div class="banner banner-red">${esc(err.message)}</div>`;
    return;
  }

  const existingCompiled = ruleItem.compiled_rule;
  const initialAst = existingCompiled?.ast_json || ctx.native_ast || null;
  const initialObjId = existingCompiled?.object_id || ctx.target_object_id;
  const initialMatchWhen = existingCompiled?.match_when || ctx.default_match_when || "true";
  const initialExplanation = existingCompiled?.explanation || "";

  body.innerHTML = `
    <div class="sub-panel" style="margin-top:0;">
      <div style="display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap;">
        <strong>制度条款原文</strong>
        <span class="muted">${esc(ctx.citation || "")}</span>
      </div>
      <p style="margin:6px 0 0; line-height:1.6;">${esc(ctx.expression_text || "（无表达式原文）")}</p>
    </div>

    <div class="form-grid" style="margin-top:10px;">
      <div class="form-field">
        <label>目标业务对象（${ctx.candidate_objects.length} 个候选）</label>
        <select id="rc-object-select">
          ${ctx.candidate_objects
            .map(
              (o) => `<option value="${esc(o.object_id)}" ${o.object_id === initialObjId ? "selected" : ""}>${esc(o.object_name)}（库内 ${o.instance_count} 条实例 / ${o.fields.length} 个字段）</option>`
            )
            .join("")}
        </select>
      </div>
      <div class="form-field">
        <label>触发判定语义</label>
        <select id="rc-match-when">
          <option value="true" ${initialMatchWhen === "true" ? "selected" : ""}>条件成立时触发预警（风险/超支/逾期）</option>
          <option value="false" ${initialMatchWhen === "false" ? "selected" : ""}>条件不满足时触发违规（合规不变量）</option>
        </select>
      </div>
      <div class="form-field" style="grid-column:1 / -1;">
        <label>补充口径说明（可选，用于指导 AI 精确理解管理口径）</label>
        <input id="rc-instruction" type="text" placeholder="例如：仅对合同额大于 100 万且未闭环的项目触发" />
      </div>
    </div>

    <div id="rc-fields-box" class="muted" style="font-size:12px; margin-top:6px;">
      <strong>允许字段白名单：</strong>${ctx.allowed_fields.length ? ctx.allowed_fields.map((f) => `<code>${esc(f)}</code>`).join(" ") : "当前对象暂无投影字段"}
    </div>

    <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:12px;">
      <button type="button" class="btn btn-primary btn-sm" id="rc-btn-ai-compile">AI 试编并全库试跑</button>
      <button type="button" class="btn btn-secondary btn-sm" id="rc-btn-dry-run">按下方 AST 重新试跑</button>
    </div>

    <details style="margin-top:10px;" ${initialAst ? "" : ""}>
      <summary class="muted" style="cursor:pointer; font-size:12.5px;">高级：查看或微调确定性规则 AST（JSON）</summary>
      <textarea id="rc-ast-editor" rows="7" style="width:100%; margin-top:6px; font-family:monospace; font-size:12px; padding:8px; border:1px solid var(--border-strong); border-radius:6px;">${
        initialAst ? esc(JSON.stringify(initialAst, null, 2)) : ""
      }</textarea>
    </details>

    <div id="rc-dry-run-result"></div>
  `;

  const objSelect = body.querySelector("#rc-object-select");
  const matchSelect = body.querySelector("#rc-match-when");
  const instrInput = body.querySelector("#rc-instruction");
  const astEditor = body.querySelector("#rc-ast-editor");
  const fieldsBox = body.querySelector("#rc-fields-box");
  const resultBox = body.querySelector("#rc-dry-run-result");
  const btnAiCompile = body.querySelector("#rc-btn-ai-compile");
  const btnDryRun = body.querySelector("#rc-btn-dry-run");

  const renderFieldsWhitelist = () => {
    const picked = ctx.candidate_objects.find((o) => o.object_id === objSelect.value);
    const flist = picked?.fields || [];
    fieldsBox.innerHTML = `<strong>允许字段白名单：</strong>${flist.length ? flist.map((f) => `<code>${esc(f)}</code>`).join(" ") : "当前对象暂无投影字段"}`;
  };
  const invalidateDryRun = () => {
    if (currentDryRun) {
      currentDryRun = null;
      syncActivateState();
    }
  };

  objSelect.addEventListener("change", () => {
    renderFieldsWhitelist();
    invalidateDryRun();
  });
  matchSelect.addEventListener("change", invalidateDryRun);
  astEditor.addEventListener("input", invalidateDryRun);

  btnAiCompile.addEventListener("click", async () => {
    btnAiCompile.disabled = true;
    btnDryRun.disabled = true;
    resultBox.innerHTML = `<p class="muted" style="margin-top:12px;">正在调用大模型编译规则并在全库真实项目上试跑...</p>`;
    try {
      const res = await ontologyRulesApi.compileDraft(ruleItem.rule_id, {
        object_id: objSelect.value,
        instruction: instrInput.value.trim(),
      });
      currentModel = res.model || "";
      currentDraft = res.draft;
      currentDryRun = res.dry_run;
      if (res.draft?.object_id) {
        objSelect.value = res.draft.object_id;
        renderFieldsWhitelist();
      }
      if (res.draft?.match_when) matchSelect.value = res.draft.match_when;
      if (res.draft?.ast_json) astEditor.value = JSON.stringify(res.draft.ast_json, null, 2);
      resultBox.innerHTML = renderDryRunBlock(res.dry_run, res.draft?.explanation, res.cannot_compile_reason);
      syncActivateState();
    } catch (err) {
      currentDryRun = null;
      resultBox.innerHTML = `<div class="banner banner-red" style="margin-top:12px;">${esc(err.message)}</div>`;
      syncActivateState();
    } finally {
      btnAiCompile.disabled = false;
      btnDryRun.disabled = false;
    }
  });

  btnDryRun.addEventListener("click", async () => {
    let parsedAst;
    try {
      parsedAst = JSON.parse(astEditor.value || "null");
    } catch {
      toast("AST JSON 格式不合法，请检查语法。", "err");
      return;
    }
    btnDryRun.disabled = true;
    resultBox.innerHTML = `<p class="muted" style="margin-top:12px;">正在全库真实项目上试跑...</p>`;
    try {
      const dryRun = await ontologyRulesApi.dryRun(ruleItem.rule_id, {
        object_id: objSelect.value,
        match_when: matchSelect.value,
        ast_json: parsedAst,
      });
      currentDraft = {
        rule_id: ruleItem.rule_id,
        object_id: objSelect.value,
        match_when: matchSelect.value,
        ast_json: parsedAst,
        explanation: currentDraft?.explanation || initialExplanation || "人工微调并试跑通过",
      };
      currentDryRun = dryRun;
      resultBox.innerHTML = renderDryRunBlock(dryRun, currentDraft.explanation);
      syncActivateState();
    } catch (err) {
      currentDryRun = null;
      resultBox.innerHTML = `<div class="banner banner-red" style="margin-top:12px;">${esc(err.message)}</div>`;
      syncActivateState();
    } finally {
      btnDryRun.disabled = false;
    }
  });

  activateBtn.addEventListener("click", async () => {
    if (!currentDraft?.ast_json || !currentDryRun?.valid) return;
    activateBtn.disabled = true;
    try {
      await ontologyRulesApi.activate(ruleItem.rule_id, {
        object_id: objSelect.value,
        match_when: matchSelect.value,
        ast_json: currentDraft.ast_json,
        explanation: currentDraft.explanation || "",
        compiled_by: getOperator(),
        model_name: currentModel,
        reason: `全库试跑命中 ${currentDryRun.summary?.matched_projects_count ?? 0} 个项目，批准启用`,
      });
      await refreshProjectsCache();
      invalidateAllCaches();
      modal.classList.add("hidden");
      toast(`规则「${ruleItem.name}」已启用生效，全站项目体检已更新`);
      onActivated();
    } catch (err) {
      toast(err.message, "err");
      activateBtn.disabled = false;
    }
  });

  syncActivateState();
}

export async function renderGovernanceView(switchView) {
  if (typeof switchView === "function") cachedSwitchView = switchView;
  const el = document.getElementById("view-governance");
  const activeTab = state.governanceTab === "process_map" ? "process_map" : "rules";

  const tabBarHtml = `
    <div class="filter-bar filter-bar-spread">
      <div class="seg-tabs" role="tablist" aria-label="制度与设置分区">
        <button type="button" class="seg-tab ${activeTab === "rules" ? "active" : ""}" data-gov-tab="rules" aria-pressed="${activeTab === "rules"}">规则与配置</button>
        <button type="button" class="seg-tab ${activeTab === "process_map" ? "active" : ""}" data-gov-tab="process_map" aria-pressed="${activeTab === "process_map"}">业务流程全景</button>
      </div>
      <span class="muted" style="font-size:12.5px;">${
        activeTab === "process_map"
          ? "项目管理 10 条业务流程全景、角色泳道与领域对象图谱"
          : "制度规则运行态活化、硬规则口径与可配置管理字段"
      }</span>
    </div>
  `;

  const bindGovTabs = () => {
    el.querySelectorAll("[data-gov-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = btn.dataset.govTab || "rules";
        if (next === state.governanceTab) return;
        if (typeof cachedSwitchView === "function") {
          cachedSwitchView("governance", null, { governanceTab: next });
        } else {
          state.governanceTab = next;
          renderGovernanceView();
        }
      });
    });
  };

  if (activeTab === "process_map") {
    el.innerHTML = `
      <div class="page-stack governance-page">
        ${tabBarHtml}
        <div id="gov-process-map-slot" class="gov-process-map-slot"></div>
      </div>
    `;
    bindGovTabs();
    const slot = el.querySelector("#gov-process-map-slot");
    await renderProcessMapView(slot);
    return;
  }

  const [metaRes, ruleStatuses] = await Promise.all([
    api("/api/meta"),
    ontologyRulesApi.listStatuses().catch(() => null),
  ]);
  state.meta = metaRes;
  const fields = state.meta.management_fields || [];
  const gov = state.meta.rule_governance;
  const margins = state.meta.default_margin_by_business_type || {};

  const counts = ruleStatuses?.counts || { compiled_active: 0, native: 0, placeholder: 0, unformalized: 0, stale: 0 };
  const activeTotal = (counts.compiled_active || 0) + (counts.native || 0);
  const pendingTotal = (counts.unformalized || 0) + (counts.placeholder || 0);
  const allRules = ruleStatuses?.items || [];
  const filteredRules = allRules.filter((r) => {
    if (activeRuleFilter === "active") return r.compile_status === "compiled_active" || r.compile_status === "native";
    if (activeRuleFilter === "pending") return r.compile_status === "unformalized" || r.compile_status === "placeholder";
    if (activeRuleFilter === "stale") return r.compile_status === "stale";
    return true;
  });

  el.innerHTML = `
    <div class="page-stack governance-page">
      ${tabBarHtml}
      ${
        ruleStatuses
          ? `<section class="data-panel" aria-label="制度规则运行态活化工作台">
              <div class="data-panel-header" style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap;">
                <div>
                  <div class="data-panel-title">制度规则活化工作台（不改代码 · 试跑验真 · 人工批准生效）</div>
                  <div class="muted" style="font-size:12.5px; margin-top:2px;">
                    共 <strong>${ruleStatuses.total}</strong> 条制度规则 ·
                    已自动校验 <strong>${activeTotal}</strong> 条（原生 ${counts.native} / 运行态启用 ${counts.compiled_active}） ·
                    待活化 <strong>${pendingTotal}</strong> 条
                    ${counts.stale ? ` · <strong style="color:var(--orange, #d97706);">条款已变更待重编 ${counts.stale} 条</strong>` : ""}
                  </div>
                </div>
                <div style="display:flex; gap:6px; flex-wrap:wrap;" role="group" aria-label="规则状态筛选">
                  ${[
                    ["all", `全部 (${ruleStatuses.total})`],
                    ["active", `已生效 (${activeTotal})`],
                    ["pending", `待活化 (${pendingTotal})`],
                    ...(counts.stale ? [["stale", `条款已变更 (${counts.stale})`]] : []),
                  ]
                    .map(
                      ([key, text]) => `<button type="button" class="btn ${activeRuleFilter === key ? "btn-primary" : "btn-ghost"} btn-sm" data-rule-filter="${key}">${text}</button>`
                    )
                    .join("")}
                </div>
              </div>
              <div class="table-wrap" style="max-height:420px; overflow-y:auto;">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th style="width:24%;">规则名称与适用环节</th>
                      <th>制度条款原文</th>
                      <th style="width:14%;">校验状态</th>
                      <th style="width:17%;">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${filteredRules
                      .map((r) => {
                        const meta = COMPILE_STATUS_META[r.compile_status] || COMPILE_STATUS_META.unformalized;
                        const acts = (r.bound_activities || []).map((a) => `${a.activity} ${a.name}`).slice(0, 2).join("、");
                        const hasCompiled = Boolean(r.compiled_rule && r.compiled_rule.status === "active");
                        return `<tr>
                          <td>
                            <strong>${esc(r.name)}</strong>
                            ${acts ? `<div class="muted" style="font-size:12px;">${esc(acts)}</div>` : ""}
                          </td>
                          <td>
                            <div style="font-size:12.5px; line-height:1.5;">${esc((r.expression_text || "").slice(0, 140))}${(r.expression_text || "").length > 140 ? "…" : ""}</div>
                            ${r.compiled_rule?.explanation ? `<div class="muted" style="font-size:12px; margin-top:3px;">已启用口径：${esc(r.compiled_rule.explanation)}</div>` : ""}
                          </td>
                          <td>
                            <span class="badge ${meta.cls}">${meta.label}</span>
                            ${r.compiled_rule?.dry_run_summary?.matched_projects_count != null && hasCompiled ? `<div class="muted" style="font-size:11.5px; margin-top:3px;">试跑涉及 ${r.compiled_rule.dry_run_summary.matched_projects_count} 个项目</div>` : ""}
                          </td>
                          <td>
                            <div class="row-actions row-actions-wrap">
                              <button type="button" class="btn ${hasCompiled && r.compile_status !== "stale" ? "btn-secondary" : "btn-primary"} btn-sm" data-compile-rule="${esc(r.rule_id)}">
                                ${r.compile_status === "stale" ? "条款已变·重编" : hasCompiled ? "重新试编" : "AI 试编并试跑"}
                              </button>
                              ${hasCompiled ? `<button type="button" class="btn btn-danger btn-sm" data-disable-rule="${esc(r.rule_id)}">停用</button>` : ""}
                            </div>
                          </td>
                        </tr>`;
                      })
                      .join("")}
                  </tbody>
                </table>
              </div>
            </section>`
          : ""
      }

      <div class="grid-2 governance-grid">
        <section class="data-panel" aria-label="制度硬规则口径">
          <div class="data-panel-header">
            <div class="data-panel-title">已内置的制度硬规则口径（v${esc(gov.rule_version)}，${esc(gov.policy_name)}）</div>
          </div>
          <div class="table-wrap">
            <table class="data-table governance-table">
              <thead><tr><th>管控维度</th><th>制度条款</th><th>确定性规则阈值</th></tr></thead>
              <tbody>
                ${(() => {
                  const change = gov.change_thresholds_pct;
                  const schedule = gov.schedule_delay_thresholds_pct;
                  const terminal = gov.terminal_milestone_thresholds_months;
                  const cost = gov.cost_overrun_thresholds_pct;
                  const rows = [
                    ["规模自动划档", "第3条(三)", Object.entries(gov.scale_thresholds_wan).map(([label, range]) => `${label} ${range}`).join(" · ")],
                    ["立项与涉密卡点", "第7/8/9/61条", "项目立项并取得项目编号后方可执行。涉密项目须通过保密办定密审核。"],
                    ["变更自动分级", "第12/44条", `相对原始基线 v1 累计超 ${change.important}% 为重要变更（蓝），超 ${change.major}% 为重大变更（黄），超 30% 橙、超 50% 红。变更后毛利率低于控制线 10 个百分点及以上为红。`],
                    ["进度四色预警", "第17/44条", `工期延期率低于 ${schedule.yellow}% 蓝，达到 ${schedule.yellow}% 黄、${schedule.orange}% 橙、${schedule.red}% 红。终验满 ${["蓝", "黄", "橙", "红"].map((level) => terminal[level]).join("/")} 个自然月分别对应蓝/黄/橙/红。缺阶段起始日时按 30/60/90 天辅助提醒。`],
                    ["成本与毛利预警", "第37/44条", `单项或总成本超预算黄，总成本超过 ${cost.orange}% 橙，超过 ${cost.red}% 或超合同额红。同期计划单独考核。毛利率为 0% 至低于 ${cost.margin_floor}% 时为橙，亏损为红。介于 3% 与控制线之间时，已获低毛利审批为黄，其余为橙。异常关闭且已有成本、实收为零时为红。`],
                    ["回款逾期与分包借款", "第27/44/49条", `回款逾期满 ${gov.receivable_overdue_tiers_months.map(({ months, alert }) => `${months}月${alert}`).join(" / ")}。分包借款超 ${gov.subcontract_loan_max_days} 天未冲抵为红。`],
                    ["质量与满意度", "第44条/附件19", "客户满意度低于 80 分橙，80 至低于 85 分黄，85 至低于 90 分蓝。"],
                    ["决算封口与关闭", "第10/50/51条", "决算中或已关闭项目拦截变更与采购成本。常规关闭须完成验收、决算、回款及归档，异常关闭须专项审批。"],
                  ];
                  return rows.map(([dim, clause, desc]) => `<tr><td><strong>${esc(dim)}</strong></td><td>${esc(clause)}</td><td>${esc(desc)}</td></tr>`).join("");
                })()}
              </tbody>
            </table>
          </div>
        </section>

        <section class="data-panel" aria-label="默认毛利控制线与标准成本科目">
          <div class="data-panel-header"><div class="data-panel-title">9 类业务默认毛利控制线 & 11 项标准成本科目</div></div>
          <div class="table-wrap">
            <table class="data-table margin-table">
              <thead><tr><th>业务类型（第2/3条）</th><th>默认毛利控制线</th></tr></thead>
              <tbody>
                ${state.meta.business_types.map((bt) => `<tr><td>${esc(bt)}</td><td><strong>${margins[bt] ?? 20}%</strong></td></tr>`).join("")}
              </tbody>
            </table>
          </div>
          <div class="muted panel-body"><strong>11 项标准成本科目（附件 5/8/13）：</strong>${state.meta.standard_cost_items.map((x) => `${x.code} ${x.name}`).join(" · ")}</div>
        </section>
      </div>

      <details class="data-panel">
        <summary class="panel-details-summary">可配置管理字段定义</summary>
        <div class="panel-body">
          <p class="muted">项目体检按业务类型、规模和阶段提示待补充字段。</p>
          <div class="table-wrap">
            <table class="data-table fields-table">
              <thead>
                <tr><th>字段标识</th><th>字段名称</th><th>类型</th><th>适用业务类型</th><th>适用规模</th><th>开始提醒阶段</th><th>状态</th><th>操作</th></tr>
              </thead>
              <tbody>
                ${fields.map((f) => `<tr>
                  <td><code>${esc(f.field_key)}</code></td>
                  <td><strong>${esc(f.label)}</strong>${f.options.length ? `<div class="muted">选项：${esc(f.options.join(" / "))}</div>` : ""}</td>
                  <td>${esc(f.field_type)}</td>
                  <td>${f.applicable_business_types.length ? esc(f.applicable_business_types.join("、")) : "<span class='muted'>全部业务</span>"}</td>
                  <td>${f.applicable_scale_levels.length ? esc(f.applicable_scale_levels.join("、")) : "<span class='muted'>全部规模</span>"}</td>
                  <td><span class="badge ${f.required_stage === "选填" ? "badge-status" : "badge-橙"}">${esc(f.required_stage)}</span></td>
                  <td><span class="badge ${f.is_active ? "badge-ok" : "badge-status"}">${f.is_active ? "启用" : "停用"}</span></td>
                  <td>
                    <div class="row-actions row-actions-wrap">
                      <button class="btn btn-secondary btn-sm" data-toggle-field="${f.id}" data-active="${f.is_active ? "0" : "1"}">${f.is_active ? "停用" : "启用"}</button>
                      <button class="btn btn-danger btn-sm" data-del-field="${f.id}">删除</button>
                    </div>
                  </td>
                </tr>`).join("")}
              </tbody>
            </table>
          </div>

          <form id="form-new-field" class="sub-panel">
            <h3>+ 新增自定义管理字段</h3>
            <div class="form-grid">
              <div class="form-field"><label>字段英文标识 *</label><input name="field_key" required placeholder="例如：client_industry" /></div>
              <div class="form-field"><label>字段中文名称 *</label><input name="label" required placeholder="例如：客户所属行业" /></div>
              <div class="form-field"><label>数据类型</label>
                <select name="field_type">
                  <option value="text">文本 (text)</option>
                  <option value="number">数字 (number)</option>
                  <option value="date">日期 (date)</option>
                  <option value="select">单选枚举 (select)</option>
                </select>
              </div>
              <div class="form-field"><label>单选选项（逗号分隔）</label><input name="options" placeholder="例如：电网,金融,政务,制造" /></div>
              <div class="form-field"><label>适用业务类型（留空=全部）</label>
                <select name="applicable_business_type">
                  <option value="">全部业务类型</option>
                  ${state.meta.business_types.map((bt) => `<option value="${esc(bt)}">${esc(bt)}</option>`).join("")}
                </select>
              </div>
              <div class="form-field"><label>适用规模分级（留空=全部）</label>
                <select name="applicable_scale_level">
                  <option value="">全部规模</option>
                  ${state.meta.scale_levels.map((sc) => `<option value="${esc(sc)}">${esc(sc)}</option>`).join("")}
                </select>
              </div>
              <div class="form-field"><label>开始提醒阶段</label>
                <select name="required_stage">
                  <option value="选填">选填</option>
                  <option value="商机筹备">商机筹备</option>
                  <option value="已立项执行">已立项执行</option>
                  <option value="验收中">验收中</option>
                  <option value="决算中">决算中</option>
                </select>
              </div>
              <div class="form-field form-field-action">
                <button class="btn btn-primary btn-sm" type="submit">保存管理字段</button>
              </div>
            </div>
          </form>
        </div>
      </details>
    </div>
  `;

  bindGovTabs();

  el.querySelectorAll("[data-rule-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeRuleFilter = btn.dataset.ruleFilter;
      renderGovernanceView();
    });
  });

  const ruleMap = new Map(allRules.map((r) => [r.rule_id, r]));
  el.querySelectorAll("[data-compile-rule]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const item = ruleMap.get(btn.dataset.compileRule);
      if (item) openRuleCompilerModal(item, () => renderGovernanceView());
    });
  });

  el.querySelectorAll("[data-disable-rule]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const item = ruleMap.get(btn.dataset.disableRule);
      if (!item) return;
      const ok = await confirmAction({
        title: "停用运行态规则",
        message: `确认停用「${item.name}」的本地编译版本？停用后将回退到制度原生状态并留痕审计。`,
        confirmText: "确认停用",
        danger: true,
      });
      if (!ok) return;
      try {
        await ontologyRulesApi.disable(item.rule_id, { reason: `人工停用规则：${item.name}` });
        await refreshProjectsCache();
        invalidateAllCaches();
        toast(`已停用「${item.name}」的运行态规则`);
        renderGovernanceView();
      } catch (err) {
        toast(err.message, "err");
      }
    });
  });

  el.querySelectorAll("[data-toggle-field]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        await api(`/api/fields/${btn.dataset.toggleField}`, {
          method: "PUT",
          body: JSON.stringify({ is_active: btn.dataset.active === "1" }),
        });
        toast("管理字段状态已更新");
        renderGovernanceView();
      } catch (err) { toast(err.message, "err"); }
    });
  });

  el.querySelectorAll("[data-del-field]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const ok = await confirmAction({
        title: "确认删除自定义管理字段",
        message: "删除后该字段将从项目建档与体检提示中移除。",
        confirmText: "确认删除",
        danger: true,
      });
      if (!ok) return;
      try {
        await api(`/api/fields/${btn.dataset.delField}`, { method: "DELETE" });
        toast("管理字段已删除");
        renderGovernanceView();
      } catch (err) { toast(err.message, "err"); }
    });
  });

  document.getElementById("form-new-field").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const opts = String(fd.get("options") || "").split(/[,，]/).map((s) => s.trim()).filter(Boolean);
    const bt = String(fd.get("applicable_business_type") || "");
    const sc = String(fd.get("applicable_scale_level") || "");
    try {
      await api("/api/fields", {
        method: "POST",
        body: JSON.stringify({
          field_key: fd.get("field_key"),
          label: fd.get("label"),
          field_type: fd.get("field_type"),
          options: opts,
          applicable_business_types: bt ? [bt] : [],
          applicable_scale_levels: sc ? [sc] : [],
          required_stage: fd.get("required_stage"),
        }),
      });
      toast("新管理字段已生效");
      renderGovernanceView();
    } catch (err) { toast(err.message, "err"); }
  });
}
