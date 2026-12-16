/** 统一风险诊断抽屉（四维正交语义 + 四层归因 + 分类型影响预测 + 实时事实核验 + 原地补录闭环） */

import { addDaysStr, invalidateAllCaches, state } from "./state.js?v=5.3.0";
import { alertBadge, api, esc, fmtMoney, getOperator, refreshProjectsCache, toast } from "./api.js?v=5.3.0";
import { closeVizDrawer, openVizDrawer } from "./viz_drawer.js?v=5.3.0";
import { renderEvidencePerspective } from "./views/detail/evidence.js?v=5.3.0";

let drawerHooks = {
  navigateToDetail: () => {},
  navigateToGraph: () => {},
  afterMutate: () => {},
};
let activeCaseId = null;

function badgeForConclusion(val) {
  const cls = val === "已确认事实" ? "badge-蓝" : val === "规则推导" ? "badge-status" : val === "AI 假设" ? "badge-橙" : "badge-黄";
  return `<span class="badge ${cls}" title="结论类型">${esc(val || "规则推导")}</span>`;
}

function badgeForDataQuality(val) {
  const cls = val === "完整可计算" ? "badge-ok" : val === "部分缺失" ? "badge-黄" : "badge-红";
  return `<span class="badge ${cls}" title="数据质量">${esc(val || "完整可计算")}</span>`;
}

function badgeForVerification(val) {
  const cls = val === "已核实成立" ? "badge-ok" : val === "已证伪撤回" ? "badge-status" : "badge-黄";
  return `<span class="badge ${cls}" title="核验状态">${esc(val || "已核实成立")}</span>`;
}

function badgeForObjectiveRisk(val) {
  const cls =
    val === "风险已解除"
      ? "badge-ok"
      : val === "风险恶化"
        ? "badge-红"
        : val === "风险缓解"
          ? "badge-蓝"
          : val === "经授权接受"
            ? "badge-status"
            : "badge-橙";
  return `<span class="badge ${cls}" title="客观风险状态（仅由数据与规则决定）">${esc(val || "风险持续")}</span>`;
}

function badgeForTracking(val) {
  const cls = val === "已记录措施" ? "badge-蓝" : val === "跟进中" ? "badge-status" : val === "申请豁免" ? "badge-黄" : "badge-status";
  return `<span class="badge ${cls}" title="人工跟进状态（不影响客观风险状态）">${esc(val || "未跟进")}</span>`;
}

function buildAiDeepPrompt(c, ver) {
  const fact = (ver && ver.summary) || c.confirmed_fact || c.title;
  return `请针对本项目当前经营风险「${c.title}」（${c.case_no}，类别：${c.category}，影响：${c.impact_label || "待核"}）做专项深度排查。\n当前系统核验事实：${fact}\n请严格区分已确认事实、规则推导与待核验线索，查明真实根因、关联单据/主体，并给出可直接执行的业务纠偏动作。`;
}

function isProcessRisk(c) {
  const text = `${c.category || ""} ${c.object_id || ""} ${c.rule_family || ""}`;
  return /流程|进度|倒挂|schedule|inversion/.test(text);
}

function resolveQuickFixSection(c) {
  const text = `${c.category || ""} ${c.title || ""} ${c.rule_family || ""}`;
  if (/发票|开票/.test(text)) return { key: "invoice", label: "原地登记/更新发票" };
  if (/变更|基线/.test(text)) return { key: "change", label: "原地登记变更审批" };
  if (/涉密|主档|立项依据|缺失/.test(text)) return { key: "profile", label: "原地补录项目主档" };
  return { key: "ledger", label: "原地补录流水/ETC" };
}

export function initCaseDrawer(hooks = {}) {
  drawerHooks = { ...drawerHooks, ...hooks };
  const drawer = document.getElementById("drawer-case");
  if (!drawer) return;
  const close = () => closeCaseDrawer();
  document.getElementById("btn-close-case-drawer")?.addEventListener("click", close);
  document.getElementById("drawer-case-backdrop")?.addEventListener("click", close);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !drawer.classList.contains("hidden")) close();
  });
}

export function closeCaseDrawer() {
  const drawer = document.getElementById("drawer-case");
  if (drawer) drawer.classList.add("hidden");
  activeCaseId = null;
}

export async function openCaseDrawer(caseId, opts = {}) {
  const drawer = document.getElementById("drawer-case");
  const titleEl = document.getElementById("drawer-case-title");
  const subEl = document.getElementById("drawer-case-sub");
  const bodyEl = document.getElementById("drawer-case-body");
  if (!drawer || !bodyEl) return;

  activeCaseId = Number(caseId);
  drawer.classList.remove("hidden");
  titleEl.textContent = "加载风险诊断详情…";
  subEl.textContent = "";
  bodyEl.innerHTML = `<div class="muted" style="padding:20px 0;">正在核对最新经营台账、制度依据与影响预测…</div>`;

  try {
    const data = await api(`/api/cases/${activeCaseId}`);
    if (activeCaseId !== Number(caseId)) return;
    renderCaseDrawerContent(data, opts);
  } catch (err) {
    bodyEl.innerHTML = `<div class="banner banner-red">${esc(err.message)}</div>`;
  }
}

function renderTypedForecastBlock(tf) {
  if (!tf) return "";
  const metrics = Array.isArray(tf.metrics) ? tf.metrics : [];
  return `
    <div class="erp-case-section">
      <div class="erp-case-section-head">
        影响预测（${esc(tf.mechanism_label || "分类型预测")}）
        <span class="badge badge-黄" style="margin-left:6px;font-weight:400;">${esc(tf.conclusion_type || "趋势预测")}</span>
      </div>
      <div class="erp-case-section-body">
        <div style="font-weight:500;">${esc(tf.headline || "维持现状将继续扩大经营敞口")}</div>
        ${metrics.length ? `
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;margin-top:8px;">
            ${metrics.map((m) => `
              <div style="background:#fafafa;border:1px solid #e8e8e8;border-radius:4px;padding:6px 8px;">
                <div class="muted" style="font-size:11px;">${esc(m.label || "")}</div>
                <div style="font-weight:600;font-size:13px;margin-top:2px;">${esc(m.value || "—")}</div>
              </div>
            `).join("")}
          </div>
        ` : ""}
        ${tf.action_hint ? `<div class="muted" style="font-size:12px;margin-top:6px;">处置方向：${esc(tf.action_hint)}</div>` : ""}
      </div>
    </div>
  `;
}

function renderCaseDrawerContent(data, opts = {}) {
  const c = data.case;
  const reviews = data.reviews || [];
  const snap = data.project_snapshot || {};
  const ver = data.verification || null;
  const sem = data.semantics || c.semantics || {};
  const typedForecast = data.typed_forecast || null;
  const titleEl = document.getElementById("drawer-case-title");
  const subEl = document.getElementById("drawer-case-sub");
  const bodyEl = document.getElementById("drawer-case-body");

  titleEl.textContent = `${c.case_no} · ${c.title}`;
  subEl.textContent = `[${c.project_code || "待编号"}] ${c.project_name} · ${c.customer_name || "—"}`;

  const objRiskStatus = c.objective_risk_status || sem.risk_status || "风险持续";
  const trackingStatus = c.tracking_status || sem.tracking_status || "未跟进";
  const isClosed = c.case_status === "已办结" || objRiskStatus === "风险已解除" || objRiskStatus === "经授权接受";
  const factCleared = Boolean(ver && !ver.still_exists);
  const preferProcess = isProcessRisk(c);
  const residualAmt = Number(ver?.residual_amount ?? c.residual_impact_amount ?? 0);
  const showResidual = residualAmt > 0 && !isClosed && Math.abs(residualAmt - Number(c.impact_amount || 0)) > 100;
  const evidenceRefs = Array.isArray(sem.evidence_refs) ? sem.evidence_refs : [];

  bodyEl.innerHTML = `
    <!-- 顶部收敛：3 核心态卡片 + 1 可信度核验胶囊 -->
    <div class="case-status-grid">
      <div class="case-status-tile">
        <span class="case-status-tile-label">客观风险状态</span>
        <div class="case-status-tile-val">${alertBadge(c.alert_level)} ${badgeForObjectiveRisk(objRiskStatus)}${c.recurrence_count ? ` <span class="badge badge-红">复发${c.recurrence_count}次</span>` : ""}</div>
        <span class="case-status-tile-sub">类别：${esc(c.category)}</span>
      </div>
      <div class="case-status-tile">
        <span class="case-status-tile-label">经营影响</span>
        <div class="case-status-tile-val"><strong class="${c.impact_amount > 0 ? "text-red" : ""}">${esc(c.impact_label || "—")}</strong></div>
        <span class="case-status-tile-sub">${showResidual ? `当前剩余 ¥${(residualAmt / 10000).toFixed(2)}万` : `最近发现：${esc(c.last_seen_date || "—")}`}</span>
      </div>
      <div class="case-status-tile">
        <span class="case-status-tile-label">人工跟进</span>
        <div class="case-status-tile-val">${badgeForTracking(trackingStatus)}</div>
        <span class="case-status-tile-sub">${esc(c.owner || "未指定")} · ${esc(c.due_date || "未设期限")}</span>
      </div>
    </div>

    <details class="case-cred-pill">
      <summary>
        <span>可信度与口径：<strong>${esc(sem.conclusion_type || "规则推导")}</strong> · ${esc(sem.data_quality || "完整可计算")} · ${esc(sem.verification_status || "已核实成立")}</span>
        <span class="muted">详情 ▾</span>
      </summary>
      <div class="case-cred-detail">
        <span>结论：${badgeForConclusion(sem.conclusion_type)}</span>
        <span>质量：${badgeForDataQuality(sem.data_quality)}</span>
        <span>核验：${badgeForVerification(sem.verification_status)}</span>
        <span>首次 / 最近发现：${esc(c.first_seen_date || "—")} / ${esc(c.last_seen_date || "—")}</span>
      </div>
    </details>

    ${ver ? `
      <div class="banner ${ver.still_exists ? "banner-red" : "banner-blue"}" style="margin:2px 0;">
        <div>
          <strong>实时数据核验（${esc(ver.risk_domain || c.category)}）：</strong>${esc(ver.summary)}
          ${(ver.checked_items || []).length ? `<div class="muted" style="font-size:12px;margin-top:4px;">${ver.checked_items.map((x) => esc(x)).join(" · ")}</div>` : ""}
        </div>
      </div>
    ` : ""}

    ${(() => {
      const qf = resolveQuickFixSection(c);
      return `
        <div class="case-action-zone">
          <div class="case-action-zone-head">
            <strong>路径 A · 改数据消警（改变客观风险状态）</strong>
            <span class="muted">更新台账后系统自动重算并复核消警</span>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
            ${!isClosed && factCleared ? `
              <button type="button" class="btn btn-primary btn-sm" id="btn-case-quick-close">数据已消除，确认解除</button>
            ` : ""}
            ${!isClosed && !factCleared && !preferProcess ? `
              <button type="button" class="btn btn-primary btn-sm" id="btn-case-inline-fix" data-fix-section="${qf.key}">${esc(qf.label)}</button>
            ` : ""}
            <button type="button" class="btn ${!isClosed && !factCleared && preferProcess ? "btn-primary" : "btn-secondary"} btn-sm" id="btn-case-goto-process">定位流程与卡点</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-case-goto-ledger">去经营账查看</button>
            <button type="button" class="btn btn-ghost btn-sm" id="btn-case-goto-ai">AI 专项排查 →</button>
          </div>
        </div>
      `;
    })()}

    <!-- 四层归因结构：业务流程 → 制度规则 → 关联台账 → 跨项目线索 -->
    <div class="erp-case-section">
      <div class="erp-case-section-head">1. 归因分析与证据溯源（截至 ${esc(c.data_as_of || c.last_seen_date || "最新")}）</div>
      <div class="erp-case-section-body" style="display:flex;flex-direction:column;gap:8px;">
        <div>
          <strong>① 业务流程与上下游事实：</strong>
          ${c.stage_name ? `<span class="badge badge-status" style="margin-right:4px;">${esc(c.stage_key)} ${esc(c.stage_name)}</span>` : ""}
          ${esc(c.confirmed_fact || c.title)}
          ${(c.action_plan || c.deliverable || c.missing_evidence) ? `<div style="margin-top:4px;color:var(--text-secondary);font-size:12.5px;"><strong>核查要点：</strong>${esc(c.action_plan || c.deliverable || c.missing_evidence)}</div>` : ""}
        </div>
        <div>
          <strong>② 制度规则与计算口径：</strong>
          ${esc(c.policy_clause || "《销售项目管理办法》通用口径")}
          ${c.possible_causes ? `<div class="muted" style="font-size:12px;margin-top:2px;">计算与成因依据：${esc(c.possible_causes)}</div>` : ""}
        </div>
        <div>
          <strong>③ 关联台账数据与项目快照：</strong>
          <div class="erp-compare-kv" style="margin-top:2px;">
            合同额 ${fmtMoney(snap.contract_amount || 0)} · 实际成本 ${fmtMoney(snap.actual_cost || 0)} · 预计完工 ${fmtMoney(snap.eac_cost || 0)} · 满月逾期 ${fmtMoney(snap.overdue_amount || 0)}
          </div>
          ${evidenceRefs.length ? `
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px;">
              ${evidenceRefs.map((ref) => `<span class="badge badge-status" style="font-weight:400;">${esc(ref.label || ref.ref_type)}：${esc(ref.value || "")}</span>`).join("")}
            </div>
          ` : ""}
        </div>
        <div style="border-top:1px dashed var(--border);padding-top:6px;display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;">
          <div style="flex:1;min-width:220px;">
            <strong>④ 跨项目关联排查线索</strong> <span class="badge badge-黄" style="font-weight:400;">辅助线索 · 非因果依据</span>
            <div class="muted" style="font-size:12px;margin-top:2px;">
              可横向核查同一客户（${esc(c.customer_name || "当前客户")}）、同分支或同项目经理是否存在共性异常。
            </div>
          </div>
          <button type="button" class="btn btn-secondary btn-xs" id="btn-case-goto-graph">查「${esc(c.customer_name || c.project_name)}」关联 →</button>
        </div>
      </div>
    </div>

    <!-- 按风险类型分化的影响预测 -->
    ${renderTypedForecastBlock(typedForecast)}

    ${isClosed ? `
      <div class="banner banner-blue detail-flush" style="margin:8px 0;">
        <span>该风险客观状态为「<strong>${esc(objRiskStatus)}</strong>」（结论：${esc(c.review_conclusion || "已解除")}${c.accepted_by ? ` · 审批人：${esc(c.accepted_by)}` : ""}）。后续业务数据若再次触发规则阈值，系统将自动重新预警并累计复发次数。</span>
      </div>
    ` : `
      <div class="erp-case-section">
        <div class="erp-case-section-head">2. 路径 B · 登记人工跟进（仅记录进展，不消除客观风险）</div>
        <div class="erp-case-section-body">
          <form id="form-case-note" style="display:flex; flex-direction:column; gap:8px;">
            <div class="form-grid" style="grid-template-columns:1fr 1fr 1fr; gap:8px;">
              <div class="form-field">
                <label>跟进状态</label>
                <select name="tracking_status">
                  ${["未跟进", "跟进中", "已记录措施", "申请豁免"].map((s) => `<option value="${s}" ${s === trackingStatus ? "selected" : ""}>${s}</option>`).join("")}
                </select>
              </div>
              <div class="form-field"><label>责任人</label><input name="owner" value="${esc(c.owner || c.project_manager || "")}" placeholder="实名责任人" /></div>
              <div class="form-field"><label>目标日期</label><input name="due_date" type="date" value="${esc(c.due_date || addDaysStr(7))}" /></div>
            </div>
            <div class="form-field">
              <label>跟进备忘 / 纠偏计划</label>
              <textarea name="note" rows="2" placeholder="记录沟通进展或业务纠偏计划；真正解除风险需通过数据中心/经营账更新实际数据并触发规则复核"></textarea>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
              <span class="muted" style="font-size:11.5px;">提示：保存备忘不会直接解除风险，数据更新后系统自动复核消警。</span>
              <button type="submit" class="btn btn-secondary btn-sm">保存跟进备忘</button>
            </div>
          </form>

          <details style="margin-top:10px; border-top:1px dashed var(--border); padding-top:8px;">
            <summary class="muted" style="cursor:pointer; font-size:12px;">例外处置：管理层特批授权接受 / 标记规则误判</summary>
            <form id="form-case-exception" class="form-grid" style="grid-template-columns:1fr 1fr; gap:8px; margin-top:8px;">
              <div class="form-field">
                <label>处置方式</label>
                <select name="result" id="select-case-exc-result" required>
                  <option value="授权接受">授权接受（管理层特批接受该风险，关闭留痕）</option>
                  <option value="更正误判">更正误判（基础口径或规则误报，关闭留痕）</option>
                </select>
              </div>
              <div class="form-field"><label>依据/文号（可选）</label><input name="evidence_ref" placeholder="例如：办公会纪要 / 口径说明" /></div>
              <div class="form-field" id="wrap-exc-accepted-by"><label>授权审批人</label><input name="accepted_by" placeholder="例如：分管领导 / 总经理办公会" /></div>
              <div class="form-field" id="wrap-exc-accepted-basis"><label>特批依据 *</label><input name="accepted_basis" placeholder="简述特批接受理由或会议纪要" /></div>
              <div class="form-field" style="grid-column:1 / -1;"><label>处置说明 *</label><textarea name="comment" rows="2" required placeholder="说明为何特批接受或判定为误判"></textarea></div>
              <div style="grid-column:1 / -1; display:flex; justify-content:flex-end;">
                <button type="submit" class="btn btn-danger btn-sm">确认例外关闭</button>
              </div>
            </form>
          </details>
        </div>
      </div>
    `}

    <div class="erp-case-section">
      <div class="erp-case-section-head">3. 数据复核与跟进轨迹（${reviews.length}）</div>
      <div class="erp-case-section-body">
        ${reviews.length ? `
          <ul class="erp-case-timeline">
            ${reviews.map((r) => `
              <li>
                <div><strong>${esc(r.action)}</strong> · ${esc(r.reviewer)} · <span class="muted">${esc(r.created_at)}</span></div>
                <div>${esc(r.comment)}</div>
              </li>
            `).join("")}
          </ul>
        ` : `<div class="muted">暂无复核或跟进记录。</div>`}
      </div>
    </div>
  `;

  bodyEl.querySelector("#btn-case-inline-fix")?.addEventListener("click", async (e) => {
    const section = e.currentTarget.dataset.fixSection || "ledger";
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const detail = await api(`/api/projects/${c.project_id}`);
      const bl = detail.current_baseline;
      openVizDrawer({
        title: `原地补录：${detail.project.name}`,
        subtitle: `关联风险 ${c.case_no} · 保存后自动重算指标并刷新当前风险核验`,
        badgeHtml: `<span class="badge badge-蓝">原地闭环</span>`,
        bodyHtml: `<div id="case-inline-fix-slot" class="page-stack"></div>`,
        onBind: (drawerBody) => {
          renderEvidencePerspective(
            drawerBody.querySelector("#case-inline-fix-slot"),
            detail,
            bl,
            async () => {
              closeVizDrawer();
              await refreshProjectsCache();
              invalidateAllCaches();
              await openCaseDrawer(c.id, opts);
              if (typeof opts.onUpdated === "function") opts.onUpdated();
              if (typeof drawerHooks.afterMutate === "function") drawerHooks.afterMutate();
            },
            section
          );
        },
      });
    } catch (err) {
      toast("加载原地维护表单失败：" + err.message, "err");
    } finally {
      btn.disabled = false;
    }
  });
  bodyEl.querySelector("#btn-case-goto-graph")?.addEventListener("click", () => {
    closeCaseDrawer();
    drawerHooks.navigateToGraph(c.project_id, c.customer_name || "", c.customer_name ? "Customer" : "");
  });
  bodyEl.querySelector("#btn-case-goto-ledger")?.addEventListener("click", () => {
    closeCaseDrawer();
    drawerHooks.navigateToDetail(c.project_id, "ledger");
  });
  bodyEl.querySelector("#btn-case-goto-process")?.addEventListener("click", () => {
    closeCaseDrawer();
    drawerHooks.navigateToDetail(c.project_id, "process", c.stage_key || null);
  });
  bodyEl.querySelector("#btn-case-goto-ai")?.addEventListener("click", () => {
    state.pendingAiAnalysisPrompt = {
      projectId: c.project_id,
      prompt: buildAiDeepPrompt(c, ver),
      autoSend: true,
    };
    closeCaseDrawer();
    drawerHooks.navigateToDetail(c.project_id, "ai_analysis");
  });

  bindCaseActionForms(bodyEl, c, ver, opts);
}

function bindCaseActionForms(bodyEl, c, ver, opts) {
  const reloadAfter = async () => {
    await refreshProjectsCache();
    invalidateAllCaches();
    await openCaseDrawer(c.id, opts);
    if (typeof opts.onUpdated === "function") opts.onUpdated();
    if (typeof drawerHooks.afterMutate === "function") drawerHooks.afterMutate();
  };

  bodyEl.querySelector("#btn-case-quick-close")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      await api(`/api/cases/${c.id}/review`, {
        method: "POST",
        body: JSON.stringify({
          result: "解除风险",
          comment: `最新经营事实核验已消除：${(ver && ver.summary) || "业务数据已恢复受控"}`,
          operator: getOperator(),
        }),
      });
      toast("风险已确认解除");
      await reloadAfter();
    } catch (err) {
      toast(err.message, "err");
      btn.disabled = false;
    }
  });

  bodyEl.querySelector("#form-case-note")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await api(`/api/cases/${c.id}/note`, {
        method: "POST",
        body: JSON.stringify({
          tracking_status: fd.get("tracking_status"),
          owner: fd.get("owner"),
          due_date: fd.get("due_date"),
          note: fd.get("note"),
          operator: getOperator(),
        }),
      });
      toast("跟进备忘已保存（客观风险状态保持不变）");
      await reloadAfter();
    } catch (err) {
      toast(err.message, "err");
    }
  });

  const excSel = bodyEl.querySelector("#select-case-exc-result");
  const toggleExcFields = () => {
    const show = !excSel || excSel.value === "授权接受";
    const w1 = bodyEl.querySelector("#wrap-exc-accepted-by");
    const w2 = bodyEl.querySelector("#wrap-exc-accepted-basis");
    if (w1) w1.style.display = show ? "" : "none";
    if (w2) w2.style.display = show ? "" : "none";
  };
  excSel?.addEventListener("change", toggleExcFields);
  toggleExcFields();

  bodyEl.querySelector("#form-case-exception")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const res = await api(`/api/cases/${c.id}/review`, {
        method: "POST",
        body: JSON.stringify({
          result: fd.get("result"),
          evidence_ref: fd.get("evidence_ref"),
          accepted_by: fd.get("accepted_by") || "",
          accepted_basis: fd.get("accepted_basis") || "",
          comment: fd.get("comment"),
          operator: getOperator(),
        }),
      });
      toast(`已完成例外处置：${fd.get("result")}（${res.case.objective_risk_status || res.case.risk_status}）`);
      await reloadAfter();
    } catch (err) {
      toast(err.message, "err");
    }
  });
}
