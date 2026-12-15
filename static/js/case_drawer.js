/** 统一经营问题抽屉（事实驱动的经营管控台：实时事实核验 → 直达业务纠偏 / AI 排查 → 轻量跟进备忘 → 折叠例外处置） */

import { addDaysStr, invalidateAllCaches, state } from "./state.js?v=3.9.0-pmap";
import { alertBadge, api, esc, fmtMoney, getOperator, refreshProjectsCache, toast } from "./api.js?v=3.9.0-pmap";

let drawerHooks = {
  navigateToDetail: () => {},
  afterMutate: () => {},
};
let activeCaseId = null;

function riskFactBadge(c, ver) {
  if (c.case_status === "已办结") {
    const label =
      c.risk_status === "经授权接受风险"
        ? "已特批接受"
        : c.risk_status === "经确认属于误判"
          ? "已标记误判"
          : "已关闭·事实已消";
    const cls = c.risk_status === "经营风险已解除" ? "badge-ok" : "badge-status";
    return `<span class="badge ${cls}">${esc(label)}</span>`;
  }
  if (ver && !ver.still_exists) {
    return `<span class="badge badge-ok">事实已消除·可关闭</span>`;
  }
  return `<span class="badge badge-红">经营事实仍存在</span>`;
}

function trackBadge(status) {
  const map = {
    "待核实": ["待认领", "badge-黄"],
    "处理中": ["跟进中", "badge-蓝"],
    "风险仍存在": ["持续关注", "badge-橙"],
    "待复核": ["待核销", "badge-橙"],
    "已办结": ["已关闭", "badge-ok"],
  };
  const [label, cls] = map[status] || [status || "跟进中", "badge-status"];
  return `<span class="badge ${cls}">${esc(label)}</span>`;
}

function buildAiDeepPrompt(c, ver) {
  const fact = (ver && ver.summary) || c.confirmed_fact || c.title;
  return `请针对本项目当前经营风险「${c.title}」（${c.case_no}，类别：${c.category}，影响：${c.impact_label || "待核"}）做专项深度排查。\n当前系统核验事实：${fact}\n请结合确定性核算指标、只读 SQL 明细流水及图谱多跳关系，查明真实根因、关联单据/主体，并给出可直接执行的业务纠偏动作。`;
}

function isProcessRisk(c) {
  const text = `${c.category || ""} ${c.object_id || ""} ${c.rule_family || ""}`;
  return /流程|进度|倒挂|schedule|inversion/.test(text);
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
  titleEl.textContent = "加载经营风险详情…";
  subEl.textContent = "";
  bodyEl.innerHTML = `<div class="muted" style="padding:20px 0;">正在核对最新经营台账与事实依据…</div>`;

  try {
    const data = await api(`/api/cases/${activeCaseId}`);
    if (activeCaseId !== Number(caseId)) return;
    renderCaseDrawerContent(data, opts);
  } catch (err) {
    bodyEl.innerHTML = `<div class="banner banner-red">${esc(err.message)}</div>`;
  }
}

function renderCaseDrawerContent(data, opts = {}) {
  const c = data.case;
  const reviews = data.reviews || [];
  const snap = data.project_snapshot || {};
  const ver = data.verification || null;
  const titleEl = document.getElementById("drawer-case-title");
  const subEl = document.getElementById("drawer-case-sub");
  const bodyEl = document.getElementById("drawer-case-body");

  titleEl.textContent = `${c.case_no} · ${c.title}`;
  subEl.textContent = `[${c.project_code || "待编号"}] ${c.project_name} · ${c.customer_name || "—"}`;

  const isClosed = c.case_status === "已办结";
  const factCleared = Boolean(ver && !ver.still_exists);
  const preferProcess = isProcessRisk(c);
  const residualAmt = Number(ver?.residual_amount ?? c.residual_impact_amount ?? 0);
  const showResidual = residualAmt > 0 && !isClosed && Math.abs(residualAmt - Number(c.impact_amount || 0)) > 100;

  bodyEl.innerHTML = `
    <div class="erp-case-meta-bar">
      <div><span class="muted">风险状态：</span>${riskFactBadge(c, ver)} ${trackBadge(c.case_status)}${c.recurrence_count ? ` <span class="badge badge-红">复发 ${c.recurrence_count} 次</span>` : ""}</div>
      <div><span class="muted">预警与类别：</span>${alertBadge(c.alert_level)} <span class="badge badge-status">${esc(c.category)}</span></div>
      <div><span class="muted">经营影响：</span><strong class="${c.impact_amount > 0 ? "text-red" : ""}">${esc(c.impact_label || "—")}</strong>${showResidual ? ` <span class="muted">(当前剩余 ¥${(residualAmt / 10000).toFixed(2)}万)</span>` : ""}</div>
      <div><span class="muted">发生环节：</span>${c.stage_name ? esc(`${c.stage_key} ${c.stage_name}`) : "—"}</div>
      <div><span class="muted">责任人：</span><strong>${esc(c.owner || "待认领")}</strong>${c.co_owner ? `（协同：${esc(c.co_owner)}）` : ""}</div>
      <div><span class="muted">目标日期：</span><span class="${c.is_overdue ? "text-red" : ""}">${esc(c.due_date || "未设定")}${c.is_overdue ? "（已超期）" : ""}</span></div>
      <div><span class="muted">首次 / 最近发现：</span>${esc(c.first_seen_date || "—")} / ${esc(c.last_seen_date || "—")}</div>
    </div>

    ${ver ? `
      <div class="banner ${ver.still_exists ? "banner-red" : "banner-blue"}" style="margin:8px 0;">
        <div>
          <strong>最新经营事实核验（${esc(ver.risk_domain || c.category)}）：</strong>${esc(ver.summary)}
          ${(ver.checked_items || []).length ? `<div class="muted" style="font-size:12px;margin-top:4px;">${ver.checked_items.map((x) => esc(x)).join(" · ")}</div>` : ""}
        </div>
      </div>
    ` : ""}

    <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin:6px 0 10px;">
      ${!isClosed && factCleared ? `
        <button type="button" class="btn btn-primary btn-sm" id="btn-case-quick-close">最新事实已消除，确认关闭</button>
      ` : ""}
      <button type="button" class="btn ${!factCleared && !preferProcess ? "btn-primary" : "btn-secondary"} btn-sm" id="btn-case-goto-ledger">去经营账核对/修正</button>
      <button type="button" class="btn ${!factCleared && preferProcess ? "btn-primary" : "btn-secondary"} btn-sm" id="btn-case-goto-process">定位流程与卡点</button>
      <button type="button" class="btn btn-secondary btn-sm" id="btn-case-goto-ai">AI 深度排查此项 →</button>
    </div>

    <div class="erp-case-section">
      <div class="erp-case-section-head">1. 已确认事实（数据截至 ${esc(c.data_as_of || c.last_seen_date || "最新")}）</div>
      <div class="erp-case-section-body">
        <div>${esc(c.confirmed_fact || c.title)}</div>
        <div class="erp-compare-kv">
          项目当前快照：合同额 ${fmtMoney(snap.contract_amount || 0)} · 实际成本 ${fmtMoney(snap.actual_cost || 0)} · 预计完工 ${fmtMoney(snap.eac_cost || 0)} · 满月逾期 ${fmtMoney(snap.overdue_amount || 0)}
        </div>
      </div>
    </div>

    <div class="erp-case-section">
      <div class="erp-case-section-head">2. 业务纠偏与核查要点</div>
      <div class="erp-case-section-body">
        <div>${esc(c.missing_evidence || "请回到对应业务台账或流程节点核对原始单据，数据更新后系统将自动重算核验。")}</div>
        ${c.possible_causes ? `<div class="erp-compare-kv"><strong>口径/成因说明：</strong>${esc(c.possible_causes)}</div>` : ""}
        ${c.policy_clause ? `<div class="erp-compare-kv"><strong>制度条款：</strong>${esc(c.policy_clause)}</div>` : ""}
        ${c.action_plan ? `<div class="erp-compare-kv"><strong>已定措施：</strong>${esc(c.action_plan)}</div>` : ""}
      </div>
    </div>

    ${isClosed ? `
      <div class="banner banner-blue detail-flush" style="margin:8px 0;">
        <span>该风险已关闭（结论：<strong>${esc(c.review_conclusion || "已关闭")}</strong> · ${esc(c.risk_status || "")}${c.accepted_by ? ` · 审批人：${esc(c.accepted_by)}` : ""}）。如后续经营数据再次触发同类异常，系统将自动重新预警并保留历史轨迹。</span>
      </div>
    ` : `
      <div class="erp-case-section">
        <div class="erp-case-section-head">3. 跟进备忘与责任人</div>
        <div class="erp-case-section-body">
          <form id="form-case-note" style="display:flex; flex-direction:column; gap:8px;">
            <div class="form-grid" style="grid-template-columns:1fr 1fr; gap:8px;">
              <div class="form-field"><label>责任人</label><input name="owner" value="${esc(c.owner || c.project_manager || "")}" placeholder="实名责任人" /></div>
              <div class="form-field"><label>目标处理日期</label><input name="due_date" type="date" value="${esc(c.due_date || addDaysStr(7))}" /></div>
            </div>
            <div class="form-field">
              <label>跟进备忘</label>
              <textarea name="note" rows="2" placeholder="随手记录沟通进展、客户反馈或业务纠偏计划（如：已约客户周五对账，下周补录实际ETC）"></textarea>
            </div>
            <div style="display:flex; justify-content:flex-end;">
              <button type="submit" class="btn btn-secondary btn-sm">保存跟进备忘</button>
            </div>
          </form>

          <details style="margin-top:10px; border-top:1px dashed var(--border); padding-top:8px;">
            <summary class="muted" style="cursor:pointer; font-size:12px;">例外处置：管理层特批接受风险 / 标记规则误判</summary>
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
      <div class="erp-case-section-head">4. 变更与跟进轨迹（${reviews.length}）</div>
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
        ` : `<div class="muted">暂无跟进记录。可先通过上方按钮核对业务账/流程卡点，或记录一条跟进备忘。</div>`}
      </div>
    </div>
  `;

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
      toast("风险已确认关闭");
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
          owner: fd.get("owner"),
          due_date: fd.get("due_date"),
          note: fd.get("note"),
          operator: getOperator(),
        }),
      });
      toast("跟进备忘已保存");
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
      toast(`已完成例外处置：${fd.get("result")}（${res.case.risk_status}）`);
      await reloadAfter();
    } catch (err) {
      toast(err.message, "err");
    }
  });
}
