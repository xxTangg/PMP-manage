/** 统一经营问题抽屉（全系统共用同一套问题详情：发生了什么 → 依据是什么 → 可能原因 → 唯一主操作与复核闭环） */

import { addDaysStr, state } from "./state.js?v=3.9.0-pmap";
import { alertBadge, api, esc, fmtMoney, getOperator, toast } from "./api.js?v=3.9.0-pmap";

let drawerHooks = {
  navigateToDetail: () => {},
  afterMutate: () => {},
};
let activeCaseId = null;

function statusBadge(status) {
  const cls =
    status === "待复核"
      ? "badge-橙"
      : status === "待核实" || status === "风险仍存在"
        ? "badge-红"
        : status === "处理中"
          ? "badge-蓝"
          : "badge-ok";
  return `<span class="badge ${cls}">${esc(status)}</span>`;
}

function riskStatusBadge(status) {
  const cls =
    status === "经营风险已解除"
      ? "badge-ok"
      : status === "经营风险仍存在" || status === "问题已发现"
        ? "badge-红"
        : status === "经授权接受风险" || status === "经确认属于误判"
          ? "badge-status"
          : "badge-橙";
  return `<span class="badge ${cls}">风险：${esc(status || "经营风险仍存在")}</span>`;
}

function taskBadge(status) {
  const cls = status === "已完成" ? "badge-ok" : status === "处理中" ? "badge-蓝" : "badge-status";
  return `<span class="badge ${cls}">任务：${esc(status)}</span>`;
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
  titleEl.textContent = "加载经营问题详情…";
  subEl.textContent = "";
  bodyEl.innerHTML = `<div class="muted" style="padding:20px 0;">正在读取最新经营事实与复核记录…</div>`;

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

  const actionHtml = buildActionForm(c, ver);

  bodyEl.innerHTML = `
    <div class="erp-case-meta-bar">
      <div><span class="muted">流程状态：</span>${statusBadge(c.case_status)} ${taskBadge(c.task_status)}</div>
      <div><span class="muted">经营风险：</span>${riskStatusBadge(c.risk_status)}${c.recurrence_count ? ` <span class="badge badge-红">复发 ${c.recurrence_count} 次</span>` : ""}</div>
      <div><span class="muted">预警与类别：</span>${alertBadge(c.alert_level)} <span class="badge badge-status">${esc(c.category)}</span></div>
      <div><span class="muted">经营影响：</span><strong class="${c.impact_amount > 0 ? "text-red" : ""}">${esc(c.impact_label || "—")}</strong>${Number(c.residual_impact_amount || 0) > 0 ? ` <span class="muted">(剩余 ¥${(Number(c.residual_impact_amount)/10000).toFixed(2)}万)</span>` : ""}</div>
      <div><span class="muted">发生环节：</span>${c.stage_name ? esc(`${c.stage_key} ${c.stage_name}`) : "—"}</div>
      <div><span class="muted">主责人：</span><strong>${esc(c.owner || "未分派")}</strong>${c.co_owner ? `（协同：${esc(c.co_owner)}）` : ""}</div>
      <div><span class="muted">办理期限：</span><span class="${c.is_overdue ? "text-red" : ""}">${esc(c.due_date || "未设定")}${c.is_overdue ? "（已逾期）" : ""}</span></div>
      <div><span class="muted">首次 / 最近：</span>${esc(c.first_seen_date || "—")} / ${esc(c.last_seen_date || "—")}${c.reopen_count ? ` · 重开 ${c.reopen_count} 次` : ""}</div>
    </div>

    ${ver ? `
      <div class="banner ${ver.still_exists ? "banner-red" : "banner-blue"}" style="margin:8px 0;">
        <div>
          <strong>最新经营事实核验（${esc(ver.risk_domain || c.category)}）：</strong>${esc(ver.summary)}
          ${(ver.checked_items || []).length ? `<div class="muted" style="font-size:12px;margin-top:4px;">${ver.checked_items.map((x) => esc(x)).join(" · ")}</div>` : ""}
        </div>
      </div>
    ` : ""}

    <div style="display:flex; gap:8px; flex-wrap:wrap;">
      <button type="button" class="btn btn-secondary btn-sm" id="btn-case-goto-ledger">查看项目经营账</button>
      <button type="button" class="btn btn-secondary btn-sm" id="btn-case-goto-process">定位流程与卡点</button>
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
      <div class="erp-case-section-head">2. 尚缺依据与核查要求</div>
      <div class="erp-case-section-body">${esc(c.missing_evidence || "待核实相关合同、凭据或财务流水。")}</div>
    </div>

    <div class="erp-case-section">
      <div class="erp-case-section-head">3. 可能原因与制度依据</div>
      <div class="erp-case-section-body">
        <div>${esc(c.possible_causes || "待经办人补充根因核查结果。")}</div>
        ${c.policy_clause ? `<div class="erp-compare-kv"><strong>制度条款：</strong>${esc(c.policy_clause)}</div>` : ""}
        ${c.action_plan ? `<div class="erp-compare-kv"><strong>当前措施：</strong>${esc(c.action_plan)}</div>` : ""}
        ${c.deliverable ? `<div class="erp-compare-kv"><strong>要求交付物：</strong>${esc(c.deliverable)}</div>` : ""}
        ${c.evidence_note ? `<div class="erp-compare-kv"><strong>经办提交凭据：</strong>${esc(c.evidence_note)}</div>` : ""}
      </div>
    </div>

    ${actionHtml}

    <div class="erp-case-section">
      <div class="erp-case-section-head">4. 办理与复核记录（${reviews.length}）</div>
      <div class="erp-case-section-body">
        ${reviews.length ? `
          <ul class="erp-case-timeline">
            ${reviews.map((r) => `
              <li>
                <div><strong>${esc(r.action)}</strong> · ${esc(r.reviewer)} · <span class="muted">${esc(r.created_at)}</span></div>
                ${r.before_status || r.after_status ? `<div class="muted">状态流转：${esc(r.before_status || "新建")} → ${esc(r.after_status)}</div>` : ""}
                <div>${esc(r.comment)}</div>
              </li>
            `).join("")}
          </ul>
        ` : `<div class="muted">尚无分派或复核记录，请先分派核查。</div>`}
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

  bindCaseActionForms(bodyEl, c, opts);
}

function buildActionForm(c, ver) {
  if (c.case_status === "待核实") {
    return `
      <div class="erp-case-action-box">
        <h4>下一步：分派核查与整改责任</h4>
        <form id="form-case-assign" class="form-grid" style="grid-template-columns:1fr 1fr; gap:8px;">
          <div class="form-field"><label>主责人 *</label><input name="owner" required value="${esc(c.owner || c.project_manager || "")}" placeholder="实名主责人" /></div>
          <div class="form-field"><label>办理期限 *</label><input name="due_date" type="date" required value="${esc(c.due_date || addDaysStr(7))}" /></div>
          <div class="form-field"><label>协同人 / 部门</label><input name="co_owner" value="${esc(c.co_owner || "")}" placeholder="例如：财务部 / 销售负责人" /></div>
          <div class="form-field"><label>要求交付物 *</label><input name="deliverable" required value="${esc(c.deliverable || "合同条款核对单 / 签认凭据 / 核销流水")}" /></div>
          <div class="form-field" style="grid-column:1 / -1;"><label>核查与整改措施</label><textarea name="action_plan" rows="2" placeholder="明确需核实的事实、纠偏动作及预期结果">${esc(c.action_plan || "")}</textarea></div>
          <div style="grid-column:1 / -1; display:flex; justify-content:flex-end;">
            <button type="submit" class="btn btn-primary btn-sm">确认分派（进入处理中）</button>
          </div>
        </form>
      </div>
    `;
  }
  if (c.case_status === "处理中" || c.case_status === "风险仍存在") {
    const isPersist = c.case_status === "风险仍存在";
    return `
      <div class="erp-case-action-box">
        <h4>${isPersist ? "下一步：继续跟进并提交最新实证复核" : "下一步：经办人提交凭据与复核申请"}</h4>
        <p class="muted" style="margin:0 0 8px; font-size:12px;">${isPersist ? "当前整改任务虽曾标记完成，但最新业务事实显示经营风险仍存在；补充最新到账/成本/凭据后可再次提交独立复核。" : "注意：提交任务完成仅将问题推进至「待复核」，需由复核人核对最新经营数据后方可认定风险解除。"}</p>
        <form id="form-case-submit" style="display:flex; flex-direction:column; gap:8px;">
          <div class="form-field"><label>整改结果与原始凭据说明 *</label><textarea name="evidence_note" rows="3" required placeholder="例如：已补充上线签认单并核对银行流水，客户已到账 80 万，余额 130 万待开票核销">${esc(c.evidence_note || "")}</textarea></div>
          <div style="display:flex; justify-content:flex-end;">
            <button type="submit" class="btn btn-primary btn-sm">任务完成并提交独立复核</button>
          </div>
        </form>
      </div>
    `;
  }
  if (c.case_status === "待复核") {
    const blockedClear = Boolean(ver && ver.still_exists);
    return `
      <div class="erp-case-action-box">
        <h4>下一步：独立复核裁定</h4>
        <p class="muted" style="margin:0 0 8px; font-size:12px;">${blockedClear ? "⚠️ 系统已核验最新业务数据：原经营风险依然存在，禁止直接认定「解除风险」。若跟进动作已完成，请选择「任务完成但风险仍存在」继续追踪，或退回/申请授权接受。" : "请核对最新经营事实与凭据后再裁定；若风险仍存在，请选择「任务完成但风险仍存在」或「退回重办」。"}</p>
        <form id="form-case-review" class="form-grid" style="grid-template-columns:1fr 1fr; gap:8px;">
          <div class="form-field">
            <label>复核裁定 *</label>
            <select name="result" id="select-case-review-result" required>
              <option value="解除风险" ${blockedClear ? "disabled" : ""}>${blockedClear ? "解除风险（已拦截：最新数据仍支持原风险）" : "解除风险（经营事实已消除，办结）"}</option>
              <option value="任务完成但风险仍存在" ${blockedClear ? "selected" : ""}>任务完成但风险仍存在（记录动作完成，持续跟踪剩余风险）</option>
              <option value="退回重办">退回重办（证据不足，退回处理中）</option>
              <option value="授权接受">授权接受（损失/风险经授权批准接受，办结留痕）</option>
              <option value="更正误判">更正误判（原口径/数据有误，办结）</option>
            </select>
          </div>
          <div class="form-field"><label>核验凭据编号 / 审批单号</label><input name="evidence_ref" placeholder="例如：OA审批单号 / 银行回单号" /></div>
          <div class="form-field" id="wrap-accepted-by" style="display:none;"><label>授权审批人</label><input name="accepted_by" placeholder="例如：分管领导 / 总经理办公会" /></div>
          <div class="form-field" id="wrap-accepted-basis" style="display:none;"><label>授权接受依据</label><input name="accepted_basis" placeholder="审批会议纪要或特批文号" /></div>
          <div class="form-field" style="grid-column:1 / -1;"><label>复核意见与事实依据 *</label><textarea name="comment" rows="2" required placeholder="写明复核前后数据对比及裁定依据"></textarea></div>
          <div style="grid-column:1 / -1; display:flex; justify-content:flex-end;">
            <button type="submit" class="btn btn-primary btn-sm">提交复核裁定</button>
          </div>
        </form>
      </div>
    `;
  }
  return `
    <div class="banner banner-blue detail-flush">
      <span>该问题已办结（裁定结论：<strong>${esc(c.review_conclusion || "已办结")}</strong> · ${riskStatusBadge(c.risk_status)}${c.accepted_by ? ` · 审批人：${esc(c.accepted_by)}` : ""}）。如后续经营数据再次触发同类异常，系统将自动识别风险复发并保留历次复核记录。</span>
    </div>
  `;
}

function bindCaseActionForms(bodyEl, c, opts) {
  const reloadAfter = async () => {
    state.casesCache = null;
    await openCaseDrawer(c.id, opts);
    if (typeof opts.onUpdated === "function") opts.onUpdated();
    if (typeof drawerHooks.afterMutate === "function") drawerHooks.afterMutate();
  };

  bodyEl.querySelector("#form-case-assign")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await api(`/api/cases/${c.id}/assign`, {
        method: "POST",
        body: JSON.stringify({
          owner: fd.get("owner"),
          co_owner: fd.get("co_owner"),
          due_date: fd.get("due_date"),
          deliverable: fd.get("deliverable"),
          action_plan: fd.get("action_plan"),
          operator: getOperator(),
        }),
      });
      toast(`已分派给 ${fd.get("owner")}，问题进入「处理中」`);
      await reloadAfter();
    } catch (err) {
      toast(err.message, "err");
    }
  });

  bodyEl.querySelector("#form-case-submit")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await api(`/api/cases/${c.id}/submit-review`, {
        method: "POST",
        body: JSON.stringify({
          evidence_note: fd.get("evidence_note"),
          operator: getOperator(),
        }),
      });
      toast("任务已标记完成，问题已进入「待复核」队列");
      await reloadAfter();
    } catch (err) {
      toast(err.message, "err");
    }
  });

  const reviewResultSel = bodyEl.querySelector("#select-case-review-result");
  const toggleAcceptFields = () => {
    const show = reviewResultSel && reviewResultSel.value === "授权接受";
    const w1 = bodyEl.querySelector("#wrap-accepted-by");
    const w2 = bodyEl.querySelector("#wrap-accepted-basis");
    if (w1) w1.style.display = show ? "" : "none";
    if (w2) w2.style.display = show ? "" : "none";
  };
  reviewResultSel?.addEventListener("change", toggleAcceptFields);
  toggleAcceptFields();

  bodyEl.querySelector("#form-case-review")?.addEventListener("submit", async (e) => {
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
      toast(`复核完成：${fd.get("result")} → 当前流程「${res.case.case_status}」· 风险「${res.case.risk_status}」`);
      await reloadAfter();
    } catch (err) {
      toast(err.message, "err");
    }
  });
}
