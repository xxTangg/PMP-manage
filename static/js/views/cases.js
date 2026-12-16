/** 风险诊断工作台：统一组织「正式风险台账（RiskCase）」与「AI 待核验线索（ProactiveFinding）」
 * 严格分离领域模型、四维正交语义与人工跟进状态，支持数据驱动一键复核与线索核验转正式风险。
 */

import { addDaysStr, invalidateAllCaches, state } from "../state.js?v=5.3.0";
import { alertBadge, api, esc, getOperator, refreshProjectsCache, toast } from "../api.js?v=5.3.0";
import { openCaseDrawer } from "../case_drawer.js?v=5.3.0";

const OBJ_RISK_TABS = [
  { key: "active", label: "全部活跃风险" },
  { key: "风险持续", label: "风险持续" },
  { key: "风险恶化", label: "风险恶化" },
  { key: "风险缓解", label: "风险缓解" },
  { key: "closed", label: "已解除/接受" },
];

let activeDomainMode = "formal"; // "formal" | "proactive"
let lastReconcileReceipt = null;
let lastAutoOpenedRiskId = null;
let pendingOpenNewCaseForm = false;
let casesPage = 1;
let casesPageSize = 10;
let lastCasesScopeKey = "";
let proactivePage = 1;

function badgeObjRisk(status) {
  const cls =
    status === "风险已解除"
      ? "badge-ok"
      : status === "风险恶化"
        ? "badge-红"
        : status === "风险缓解"
          ? "badge-蓝"
          : status === "经授权接受"
            ? "badge-status"
            : "badge-橙";
  return `<span class="badge ${cls}" title="客观风险状态">${esc(status || "风险持续")}</span>`;
}

function badgeTracking(status) {
  const cls = status === "已记录措施" ? "badge-蓝" : status === "跟进中" ? "badge-status" : status === "申请豁免" ? "badge-黄" : "badge-status";
  return `<span class="badge ${cls}" title="人工跟进状态">${esc(status || "未跟进")}</span>`;
}

function isFormalClosed(item) {
  const obj = item.objective_risk_status || item.semantics?.risk_status || "";
  return item.case_status === "已办结" || obj === "风险已解除" || obj === "经授权接受";
}

function buildPageList(page, totalPages) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const set = new Set([1, totalPages, page - 1, page, page + 1]);
  const sorted = [...set].filter((n) => n >= 1 && n <= totalPages).sort((a, b) => a - b);
  const res = [];
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i] - sorted[i - 1] > 1) res.push("...");
    res.push(sorted[i]);
  }
  return res;
}

export async function renderCasesView(switchView) {
  const el = document.getElementById("view-cases");
  const rctx = state.routeContext || {};
  if ((rctx.finding_id || rctx.tab === "proactive") && !rctx.risk_id) {
    activeDomainMode = "proactive";
  } else if (rctx.risk_id || rctx.tab === "formal") {
    activeDomainMode = "formal";
  }
  await renderCasesWorkspace(el, {
    projectId: rctx.project_id ? Number(rctx.project_id) : null,
    scopedFromRoute: Boolean(rctx.project_id),
    highlightFindingId: rctx.finding_id ? Number(rctx.finding_id) : null,
    autoOpenRiskId: rctx.risk_id ? Number(rctx.risk_id) : null,
    switchView,
    onMutate: () => renderCasesView(switchView),
  });
}

export async function renderProjectCasesTab(container, detail, reload, switchView, openCrudDrawer = null) {
  await renderCasesWorkspace(container, {
    projectId: detail.project.id,
    projectDetail: detail,
    scopedFromRoute: false,
    switchView,
    onMutate: reload,
    openCrudDrawer,
  });
}

async function renderCasesWorkspace(
  container,
  {
    projectId = null,
    projectDetail = null,
    scopedFromRoute = false,
    highlightFindingId = null,
    autoOpenRiskId = null,
    switchView,
    onMutate,
    openCrudDrawer = null,
  }
) {
  const qs = new URLSearchParams();
  if (projectId) qs.set("project_id", String(projectId));
  if (state.asOfDate) qs.set("as_of", state.asOfDate);

  const isGlobal = !projectDetail;
  const [data, proactiveResp] = await Promise.all([
    api(`/api/cases${qs.toString() ? "?" + qs.toString() : ""}`),
    isGlobal
      ? api("/api/ai/proactive/findings?include_retracted=false&limit=50").catch(() => ({ items: [] }))
      : Promise.resolve({ items: [] }),
  ]);

  if (!projectId) {
    state.casesCache = data;
    syncCasesSidebarBadge(data.counts);
  }

  const allItems = data.items || [];
  const proactiveAll = (proactiveResp.items || proactiveResp.findings || []).filter(
    (f) => f.status !== "已忽略" && f.status !== "已撤回" && f.status !== "dismissed" && f.status !== "retracted"
  );
  const proactivePending = proactiveAll.filter((f) => f.status !== "已转正式风险");

  const activeItems = allItems.filter((x) => !isFormalClosed(x));
  const tabCounts = {
    active: activeItems.length,
    "风险持续": activeItems.filter((x) => (x.objective_risk_status || x.semantics?.risk_status) === "风险持续").length,
    "风险恶化": activeItems.filter((x) => (x.objective_risk_status || x.semantics?.risk_status) === "风险恶化").length,
    "风险缓解": activeItems.filter((x) => (x.objective_risk_status || x.semantics?.risk_status) === "风险缓解").length,
    closed: allItems.filter((x) => isFormalClosed(x)).length,
  };

  const validTabKeys = OBJ_RISK_TABS.map((t) => t.key);
  const activeTab = validTabKeys.includes(state.casesStatusTab) ? state.casesStatusTab : "active";
  const quick = state.casesQuickFilter || "all";
  const cat = state.casesCategoryFilter || "";
  const opName = (getOperator().split("/")[0] || "").trim();

  const categories = [...new Set(allItems.map((x) => x.category).filter(Boolean))];
  const filtered = allItems.filter((item) => {
    const obj = item.objective_risk_status || item.semantics?.risk_status || "风险持续";
    const closed = isFormalClosed(item);
    if (activeTab === "active" && closed) return false;
    if (activeTab === "closed" && !closed) return false;
    if (!["active", "closed"].includes(activeTab) && (closed || obj !== activeTab)) return false;
    if (cat && item.category !== cat) return false;
    if (quick === "untracked" && (item.tracking_status || "未跟进") !== "未跟进") return false;
    if (quick === "overdue" && !item.is_overdue) return false;
    if (quick === "mine" && opName && !String(item.owner || "").includes(opName) && !String(item.project_manager || "").includes(opName)) return false;
    return true;
  });

  const scopeKey = `${isGlobal ? "g" : "p"}:${projectId || 0}:${activeTab}:${quick}:${cat}`;
  if (scopeKey !== lastCasesScopeKey) {
    lastCasesScopeKey = scopeKey;
    casesPage = 1;
  }
  const totalFiltered = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / casesPageSize));
  casesPage = Math.min(Math.max(1, casesPage), totalPages);
  const startIdx = (casesPage - 1) * casesPageSize;
  const pageItems = filtered.slice(startIdx, startIdx + casesPageSize);
  const endIdx = startIdx + pageItems.length;
  const pageList = buildPageList(casesPage, totalPages);

  const proactiveTotal = proactiveAll.length;
  const proactiveTotalPages = Math.max(1, Math.ceil(proactiveTotal / casesPageSize));
  proactivePage = Math.min(Math.max(1, proactivePage), proactiveTotalPages);
  const proactiveStartIdx = (proactivePage - 1) * casesPageSize;
  const proactivePageItems = proactiveAll.slice(proactiveStartIdx, proactiveStartIdx + casesPageSize);
  const proactiveEndIdx = proactiveStartIdx + proactivePageItems.length;

  const projectsList = state.projectsCache || [];
  const projectMap = new Map(projectsList.map((x) => [Number(x.project.id), x.project]));
  const scopedProjName = projectId && projectMap.get(projectId)?.name;

  const receiptHtml = lastReconcileReceipt ? `
    <div class="banner banner-blue" style="margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;gap:12px;">
      <div>
        <strong>规则复核回执：</strong>
        自动解除 <strong>${lastReconcileReceipt.cleared_count || 0}</strong> 项 ·
        风险恶化 <strong>${lastReconcileReceipt.worsened_count || 0}</strong> 项 ·
        风险缓解 <strong>${lastReconcileReceipt.mitigated_count || 0}</strong> 项 ·
        新增 <strong>${lastReconcileReceipt.new_count || 0}</strong> 项 ·
        复发重开 <strong>${lastReconcileReceipt.reopened_count || 0}</strong> 项
      </div>
      <button type="button" class="btn btn-ghost btn-xs" id="btn-dismiss-reconcile-receipt">关闭提示</button>
    </div>
  ` : "";

  container.innerHTML = `
    <div class="page-stack">
      ${receiptHtml}

      ${isGlobal ? `
        <div class="filter-bar filter-bar-spread" style="gap:10px;flex-wrap:wrap;">
          <div class="seg-tabs" role="tablist" aria-label="风险诊断对象类型">
            <button type="button" class="seg-tab ${activeDomainMode === "formal" ? "active" : ""}" data-diag-mode="formal">
              正式风险台账 <strong>${activeItems.length}</strong>
            </button>
            <button type="button" class="seg-tab ${activeDomainMode === "proactive" ? "active" : ""}" data-diag-mode="proactive">
              AI 待核验线索 <strong>${proactivePending.length}</strong>
            </button>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            ${scopedFromRoute && scopedProjName ? `
              <span class="badge badge-蓝">上下文项目：${esc(scopedProjName)} <button type="button" id="btn-clear-route-proj" style="border:none;background:none;color:inherit;cursor:pointer;margin-left:4px;font-weight:700;">×</button></span>
            ` : ""}
            <button type="button" class="btn btn-secondary btn-sm" id="btn-run-reconcile">立即规则复核</button>
            <button type="button" class="btn btn-primary btn-sm" id="btn-toggle-new-case">+ 登记专项风险</button>
          </div>
        </div>
      ` : ""}

      ${(!isGlobal || activeDomainMode === "formal") ? `
        <section class="data-panel">
          <div class="data-panel-header dash-focus-toolbar">
            <div class="seg-tabs" role="tablist" aria-label="客观风险状态">
              ${OBJ_RISK_TABS.map((t) => `
                <button type="button" class="seg-tab ${activeTab === t.key ? "active" : ""}" data-case-tab="${t.key}" aria-pressed="${activeTab === t.key}">
                  ${t.label} <strong>${tabCounts[t.key] ?? 0}</strong>
                </button>
              `).join("")}
            </div>
            <div class="dash-focus-controls">
              <button type="button" class="filter-pill" data-case-quick="all" aria-pressed="${quick === "all"}">全部</button>
              <button type="button" class="filter-pill" data-case-quick="untracked" aria-pressed="${quick === "untracked"}">未跟进</button>
              <button type="button" class="filter-pill" data-case-quick="overdue" aria-pressed="${quick === "overdue"}">目标日超期</button>
              <button type="button" class="filter-pill" data-case-quick="mine" aria-pressed="${quick === "mine"}">我负责的</button>
              <select class="compact-select" id="cases-cat-select" aria-label="按风险类别筛选">
                <option value="">全部类别</option>
                ${categories.map((c) => `<option value="${esc(c)}" ${c === cat ? "selected" : ""}>${esc(c)}</option>`).join("")}
              </select>
              ${projectDetail && openCrudDrawer ? `<button type="button" class="btn btn-secondary btn-sm" id="btn-cases-reg-change">+ 登记变更</button>` : ""}
              ${projectDetail ? `<button type="button" class="btn btn-primary btn-sm" id="btn-toggle-new-case">+ 登记风险</button>` : ""}
            </div>
          </div>

          <div id="new-case-form-wrap" class="detail-panel-body hidden" style="background:#fafafa; border-bottom:1px solid #e8e8e8;">
            <form id="form-new-risk-case" class="form-grid">
              ${projectId ? `<input type="hidden" name="project_id" value="${projectId}" />` : `
                <div class="form-field">
                  <label>所属项目 *</label>
                  <select name="project_id" required>
                    ${projectsList.map((x) => `<option value="${x.project.id}">[${esc(x.project.project_code || "待编号")}] ${esc(x.project.name)}</option>`).join("")}
                  </select>
                </div>
              `}
              <div class="form-field"><label>风险类别</label>
                <select name="category">
                  <option value="回款风险">回款风险</option>
                  <option value="成本风险">成本风险</option>
                  <option value="进度风险">进度风险</option>
                  <option value="流程倒挂">流程倒挂</option>
                  <option value="交付风险">交付风险</option>
                </select>
              </div>
              <div class="form-field"><label>预警等级</label>
                <select name="alert_level"><option value="红">红灯</option><option value="橙" selected>橙灯</option><option value="黄">黄灯</option></select>
              </div>
              <div class="form-field"><label>责任人</label><input name="owner" value="${projectDetail ? esc(projectDetail.project.project_manager || "") : ""}" placeholder="实名责任人" /></div>
              <div class="form-field"><label>目标日期</label><input name="due_date" type="date" value="${addDaysStr(7)}" /></div>
              <div class="form-field"><label>影响金额（元，可选）</label><input name="impact_amount" type="number" step="1000" value="0" /></div>
              <div class="form-field form-field-full"><label>风险标题 *</label><input name="title" required placeholder="例如：验收款逾期超 3 个月未到账" /></div>
              <div class="form-field form-field-full"><label>已确认事实依据</label><textarea name="confirmed_fact" rows="2" placeholder="写明当前事实依据、涉及节点或金额"></textarea></div>
              <div class="form-actions">
                <button type="button" class="btn btn-secondary btn-sm" id="btn-cancel-new-case">取消</button>
                <button type="submit" class="btn btn-primary btn-sm">保存正式风险</button>
              </div>
            </form>
          </div>

          ${filtered.length ? `
            <div class="table-wrap">
              <table class="erp-ledger-table">
                <thead>
                  <tr>
                    <th scope="col" style="width:106px;">编号</th>
                    ${projectId && projectDetail ? "" : `<th scope="col" style="width:200px;">所属项目</th>`}
                    <th scope="col" style="width:58px;">等级</th>
                    <th scope="col" style="width:106px;">风险类别</th>
                    <th scope="col">风险事项</th>
                    <th scope="col" class="num" style="width:98px;">经营影响</th>
                    <th scope="col" style="width:128px;">状态</th>
                    <th scope="col" style="width:112px;">责任人 / 目标日</th>
                    <th scope="col" style="width:68px;text-align:right;">操作</th>
                  </tr>
                </thead>
                <tbody>
                  ${pageItems.map((item) => {
                    const sem = item.semantics || {};
                    const objRisk = item.objective_risk_status || sem.risk_status || "风险持续";
                    const track = item.tracking_status || sem.tracking_status || "未跟进";
                    const isDataGap = sem.data_quality && sem.data_quality !== "完整可计算";
                    const projTip = [item.project_code, item.branch].filter(Boolean).join(" · ");
                    const riskTip = [item.confirmed_fact, item.stage_name ? `环节：${item.stage_key} ${item.stage_name}` : ""].filter(Boolean).join(" | ");
                    return `
                      <tr class="erp-warn-row" data-open-case="${item.id}">
                        <td class="num muted" style="text-align:left;">${esc(item.case_no)}</td>
                        ${projectId && projectDetail ? "" : `
                          <td title="${esc(projTip)}">
                            <button type="button" class="erp-drill-btn" style="text-align:left;" data-case-goto-proj="${item.project_id}">${esc(item.project_name)}</button>
                          </td>
                        `}
                        <td>${alertBadge(item.alert_level)}</td>
                        <td style="white-space:nowrap;color:var(--text-secondary);">${esc(item.category || "—")}</td>
                        <td title="${esc(riskTip)}">
                          <div class="erp-cell-title">
                            <span>${esc(item.title)}</span>
                            ${isDataGap ? `<span class="badge badge-黄">${esc(sem.data_quality)}</span>` : ""}
                            ${item.recurrence_count ? `<span class="badge badge-红">复发${item.recurrence_count}次</span>` : ""}
                          </div>
                        </td>
                        <td class="num" style="font-weight:600;color:${item.impact_amount > 0 ? "var(--red-fg)" : "var(--muted)"};">${esc(item.impact_label || "—")}</td>
                        <td style="white-space:nowrap;">
                          ${badgeObjRisk(objRisk)}
                          ${track !== "未跟进" ? ` ${badgeTracking(track)}` : ""}
                        </td>
                        <td style="white-space:nowrap;">
                          <span>${esc(item.owner || "—")}</span>
                          ${item.due_date ? `<div class="${item.is_overdue ? "text-red" : "muted"}" style="font-size:11.5px;">${esc(item.due_date)}${item.is_overdue ? " 超期" : ""}</div>` : ""}
                        </td>
                        <td style="text-align:right;white-space:nowrap;">
                          <button type="button" class="link-action" data-open-case-btn="${item.id}">诊断</button>
                        </td>
                      </tr>
                    `;
                  }).join("")}
                </tbody>
              </table>
            </div>
            <div class="pagination" id="cases-pagination">
              <span class="muted">共 ${totalFiltered} 条 · 显示第 ${startIdx + 1}–${endIdx} 条</span>
              <div class="pagination-actions">
                <label class="muted" for="cases-page-size">每页</label>
                <select id="cases-page-size" class="compact-select" aria-label="每页显示条数">
                  ${[10, 20, 50].map((n) => `<option value="${n}" ${n === casesPageSize ? "selected" : ""}>${n} 条</option>`).join("")}
                </select>
                <button type="button" class="btn btn-secondary btn-sm" id="btn-cases-prev" ${casesPage <= 1 ? "disabled" : ""}>上一页</button>
                ${pageList.map((p) => (p === "..."
                  ? `<span class="muted" style="padding:0 4px;">…</span>`
                  : `<button type="button" class="btn ${p === casesPage ? "btn-primary" : "btn-ghost"} btn-sm btn-xs" data-case-page="${p}">${p}</button>`
                )).join("")}
                <button type="button" class="btn btn-secondary btn-sm" id="btn-cases-next" ${casesPage >= totalPages ? "disabled" : ""}>下一页</button>
              </div>
            </div>
          ` : `
            <div class="detail-panel-body">
              <div class="empty-state">当前筛选条件下暂无正式风险记录。</div>
            </div>
          `}
        </section>
      ` : `
        <!-- AI 待核验线索（ProactiveFinding）：严格与 RiskCase 模型隔离，核验补齐证据后方可转入正式风险 -->
        <section class="data-panel">
          <div class="data-panel-header">
            <div>
              <h2 class="data-panel-title">AI 主动发现线索（待核验 · ${proactivePending.length} 项）</h2>
              <div class="data-panel-caption">AI 巡检发现的跨项目异常线索不直接计入正式风险考核，经人工核验并补充业务依据后方可转为正式风险。</div>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-goto-ai-investigate">进入 AI 经营分析深度调查 →</button>
          </div>
          <div class="detail-panel-body">
            ${proactiveAll.length ? `
              <div style="display:flex;flex-direction:column;gap:10px;">
                ${proactivePageItems.map((pf) => {
                  const sem = pf.semantics || {};
                  const affIds = Array.isArray(pf.affected_projects) ? pf.affected_projects : (Array.isArray(pf.project_ids) ? pf.project_ids : []);
                  const isHighlighted = highlightFindingId && Number(pf.id) === Number(highlightFindingId);
                  const isPromoted = pf.status === "已转正式风险" && pf.promoted_case_id;
                  const defaultPid = affIds.length ? Number(affIds[0]) : (projectsList[0]?.project?.id || "");
                  return `
                    <div style="border:${isHighlighted ? "2px solid #1677ff" : "1px solid #e5e7eb"};border-radius:6px;padding:12px 14px;background:#fff;">
                      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;">
                        <div>
                          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                            <span class="badge badge-橙">AI 假设 · 非正式风险</span>
                            <span class="badge ${pf.severity === "高" || pf.severity === "high" || pf.severity === "critical" ? "badge-红" : "badge-黄"}">${esc(pf.severity || "中")}</span>
                            <span class="badge badge-status">${esc(sem.verification_status || "未核验")}</span>
                            <strong>${esc(pf.title || "主动发现异常线索")}</strong>
                          </div>
                          <div style="margin-top:6px;font-size:13px;color:#333;">${esc(pf.summary || "")}</div>
                          ${affIds.length ? `
                            <div class="muted" style="font-size:12px;margin-top:4px;">
                              涉及项目：${affIds.map((pid) => esc(projectMap.get(Number(pid))?.name || `#${pid}`)).join("、")}
                            </div>
                          ` : ""}
                        </div>
                        <div style="display:flex;gap:6px;align-items:center;flex-shrink:0;">
                          ${isPromoted ? `
                            <button type="button" class="btn btn-primary btn-xs" data-open-promoted-case="${pf.promoted_case_id}">查看已转正式风险 #${pf.promoted_case_id}</button>
                          ` : `
                            <button type="button" class="btn btn-primary btn-xs" data-toggle-promote="${pf.id}">核验转为正式风险</button>
                            <button type="button" class="btn btn-secondary btn-xs" data-ask-finding="${esc(pf.title || pf.summary || "")}">AI 追问</button>
                            <button type="button" class="btn btn-ghost btn-xs" data-dismiss-finding="${pf.id}">忽略</button>
                          `}
                        </div>
                      </div>

                      ${!isPromoted ? `
                        <form class="promote-finding-form hidden" data-promote-form="${pf.id}" style="margin-top:10px;padding-top:10px;border-top:1px dashed #e5e7eb;display:grid;grid-template-columns:220px 1fr auto;gap:8px;align-items:end;">
                          <div class="form-field" style="margin:0;">
                            <label>归属正式项目 *</label>
                            <select name="project_id" required>
                              ${(affIds.length ? affIds.map((pid) => projectMap.get(Number(pid))).filter(Boolean) : projectsList.map((x) => x.project)).map((p) => `
                                <option value="${p.id}" ${Number(p.id) === Number(defaultPid) ? "selected" : ""}>[${esc(p.project_code || "待编号")}] ${esc(p.name)}</option>
                              `).join("")}
                            </select>
                          </div>
                          <div class="form-field" style="margin:0;">
                            <label>核验事实与证据说明（至少4字）*</label>
                            <input name="evidence_note" required minlength="4" placeholder="例如：已核对财务回款台账与合同条款，确认存在实质风险" />
                          </div>
                          <button type="submit" class="btn btn-primary btn-sm">确认转正</button>
                        </form>
                      ` : ""}
                    </div>
                  `;
                }).join("")}
              </div>
            ` : `<div class="empty-state">当前暂无待核验的 AI 主动发现线索。</div>`}
          </div>
          ${proactiveTotal > casesPageSize ? `
            <div class="pagination" id="proactive-pagination">
              <span class="muted">共 ${proactiveTotal} 条线索 · 显示第 ${proactiveStartIdx + 1}–${proactiveEndIdx} 条</span>
              <div class="pagination-actions">
                <button type="button" class="btn btn-secondary btn-sm" id="btn-proactive-prev" ${proactivePage <= 1 ? "disabled" : ""}>上一页</button>
                <span class="page-indicator">${proactivePage} / ${proactiveTotalPages}</span>
                <button type="button" class="btn btn-secondary btn-sm" id="btn-proactive-next" ${proactivePage >= proactiveTotalPages ? "disabled" : ""}>下一页</button>
              </div>
            </div>
          ` : ""}
        </section>
      `}
    </div>
  `;

  // Bind domain mode tabs
  container.querySelectorAll("[data-diag-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeDomainMode = btn.dataset.diagMode;
      renderCasesWorkspace(container, { projectId, projectDetail, scopedFromRoute, highlightFindingId, switchView, onMutate, openCrudDrawer });
    });
  });

  container.querySelector("#btn-clear-route-proj")?.addEventListener("click", () => {
    state.routeContext = {};
    switchView("cases", null, { routeContext: {} });
  });

  container.querySelector("#btn-dismiss-reconcile-receipt")?.addEventListener("click", () => {
    lastReconcileReceipt = null;
    renderCasesWorkspace(container, { projectId, projectDetail, scopedFromRoute, highlightFindingId, switchView, onMutate, openCrudDrawer });
  });

  container.querySelector("#btn-run-reconcile")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = "复核重算中…";
    try {
      const res = await api("/api/cases/reconcile", {
        method: "POST",
        body: JSON.stringify({
          project_ids: projectId ? [projectId] : null,
          operator: getOperator(),
        }),
      });
      lastReconcileReceipt = res;
      state.casesCache = null;
      await refreshProjectsCache();
      toast(`规则复核完成：自动解除 ${res.cleared_count || 0} 项，恶化 ${res.worsened_count || 0} 项`);
      if (typeof onMutate === "function") onMutate();
    } catch (err) {
      toast(err.message, "err");
      btn.disabled = false;
      btn.textContent = "立即规则复核";
    }
  });

  // Bind formal risk filters
  container.querySelectorAll("[data-case-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.casesStatusTab = btn.dataset.caseTab;
      renderCasesWorkspace(container, { projectId, projectDetail, scopedFromRoute, highlightFindingId, switchView, onMutate, openCrudDrawer });
    });
  });

  container.querySelectorAll("[data-case-quick]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.casesQuickFilter = btn.dataset.caseQuick;
      renderCasesWorkspace(container, { projectId, projectDetail, scopedFromRoute, highlightFindingId, switchView, onMutate, openCrudDrawer });
    });
  });

  container.querySelector("#cases-cat-select")?.addEventListener("change", (e) => {
    state.casesCategoryFilter = e.target.value;
    renderCasesWorkspace(container, { projectId, projectDetail, scopedFromRoute, highlightFindingId, switchView, onMutate, openCrudDrawer });
  });

  const rerenderAndScroll = () => {
    renderCasesWorkspace(container, { projectId, projectDetail, scopedFromRoute, highlightFindingId, switchView, onMutate, openCrudDrawer }).then(() => {
      container.querySelector(".data-panel")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  container.querySelector("#cases-page-size")?.addEventListener("change", (e) => {
    casesPageSize = Number(e.target.value) || 10;
    casesPage = 1;
    proactivePage = 1;
    rerenderAndScroll();
  });

  container.querySelectorAll("[data-case-page]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = Number(btn.dataset.casePage);
      if (!next || next < 1 || next > totalPages || next === casesPage) return;
      casesPage = next;
      rerenderAndScroll();
    });
  });

  container.querySelector("#btn-cases-prev")?.addEventListener("click", () => {
    if (casesPage <= 1) return;
    casesPage -= 1;
    rerenderAndScroll();
  });

  container.querySelector("#btn-cases-next")?.addEventListener("click", () => {
    if (casesPage >= totalPages) return;
    casesPage += 1;
    rerenderAndScroll();
  });

  container.querySelector("#btn-proactive-prev")?.addEventListener("click", () => {
    if (proactivePage <= 1) return;
    proactivePage -= 1;
    rerenderAndScroll();
  });

  container.querySelector("#btn-proactive-next")?.addEventListener("click", () => {
    if (proactivePage >= proactiveTotalPages) return;
    proactivePage += 1;
    rerenderAndScroll();
  });

  const formWrap = container.querySelector("#new-case-form-wrap");
  if (pendingOpenNewCaseForm && formWrap) {
    pendingOpenNewCaseForm = false;
    formWrap.classList.remove("hidden");
  }
  container.querySelector("#btn-toggle-new-case")?.addEventListener("click", () => {
    if (activeDomainMode !== "formal") {
      activeDomainMode = "formal";
      pendingOpenNewCaseForm = true;
      renderCasesWorkspace(container, { projectId, projectDetail, scopedFromRoute, highlightFindingId, switchView, onMutate, openCrudDrawer });
      return;
    }
    formWrap?.classList.toggle("hidden");
  });
  container.querySelector("#btn-cases-reg-change")?.addEventListener("click", () => openCrudDrawer && openCrudDrawer("change"));
  container.querySelector("#btn-cancel-new-case")?.addEventListener("click", () => formWrap?.classList.add("hidden"));

  container.querySelector("#form-new-risk-case")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await api("/api/cases", {
        method: "POST",
        body: JSON.stringify({
          project_id: Number(fd.get("project_id")),
          category: fd.get("category"),
          alert_level: fd.get("alert_level"),
          owner: fd.get("owner"),
          due_date: fd.get("due_date"),
          impact_amount: Number(fd.get("impact_amount") || 0),
          title: fd.get("title"),
          confirmed_fact: fd.get("confirmed_fact"),
          operator: getOperator(),
        }),
      });
      toast("已登记正式风险记录");
      state.casesCache = null;
      await refreshProjectsCache();
      invalidateAllCaches();
      if (typeof onMutate === "function") onMutate();
    } catch (err) {
      toast(err.message, "err");
    }
  });

  container.querySelectorAll("[data-case-goto-proj]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      switchView("detail", Number(btn.dataset.caseGotoProj), { detailTab: "overview", fromView: "cases", fromLabel: "风险诊断" });
    });
  });

  container.querySelectorAll("[data-case-toggle-detail]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const cid = btn.dataset.caseToggleDetail;
      const box = container.querySelector(`[data-case-detail-box="${CSS.escape(cid)}"]`);
      if (!box) return;
      const hidden = box.classList.toggle("hidden");
      btn.textContent = hidden ? "详情" : "收起";
    });
  });

  container.querySelectorAll("[data-open-case], [data-open-case-btn]").forEach((el) => {
    el.addEventListener("click", (e) => {
      if (e.target.closest("[data-case-goto-proj], [data-case-toggle-detail]")) return;
      e.stopPropagation();
      const cid = Number(el.dataset.openCaseBtn || el.dataset.openCase);
      openCaseDrawer(cid, { onUpdated: onMutate });
    });
  });

  // Bind proactive findings actions
  container.querySelector("#btn-goto-ai-investigate")?.addEventListener("click", () => {
    switchView("ai_workbench", null, { aiWorkbenchTab: "investigate", fromView: "cases", fromLabel: "风险诊断" });
  });

  container.querySelectorAll("[data-toggle-promote]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const fid = btn.dataset.togglePromote;
      container.querySelector(`[data-promote-form="${fid}"]`)?.classList.toggle("hidden");
    });
  });

  container.querySelectorAll("[data-promote-form]").forEach((form) => {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fid = Number(form.dataset.promoteForm);
      const fd = new FormData(form);
      try {
        const res = await api(`/api/ai/proactive/findings/${fid}/promote`, {
          method: "POST",
          body: JSON.stringify({
            project_id: Number(fd.get("project_id")),
            evidence_note: String(fd.get("evidence_note") || "").trim(),
            operator: getOperator(),
          }),
        });
        toast(`已核验转为正式风险 #${res.finding?.promoted_case_id || ""}`);
        state.casesCache = null;
        activeDomainMode = "formal";
        if (typeof onMutate === "function") onMutate();
      } catch (err) {
        toast(err.message, "err");
      }
    });
  });

  container.querySelectorAll("[data-open-promoted-case]").forEach((btn) => {
    btn.addEventListener("click", () => {
      openCaseDrawer(Number(btn.dataset.openPromotedCase), { onUpdated: onMutate });
    });
  });

  container.querySelectorAll("[data-ask-finding]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.pendingWorkbenchQuestion = `请针对 AI 主动发现线索做深入核验与证据拆解：${btn.dataset.askFinding}`;
      switchView("ai_workbench", null, { aiWorkbenchTab: "investigate", fromView: "cases", fromLabel: "风险诊断" });
    });
  });

  container.querySelectorAll("[data-dismiss-finding]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const fid = Number(btn.dataset.dismissFinding);
      try {
        await api(`/api/ai/proactive/findings/${fid}/review`, {
          method: "POST",
          body: JSON.stringify({ action: "dismiss", note: "风险诊断台人工忽略" }),
        });
        toast("已忽略该线索");
        if (typeof onMutate === "function") onMutate();
      } catch (err) {
        toast(err.message, "err");
      }
    });
  });

  // Auto-open RiskCase drawer if routeContext specified risk_id
  if (!autoOpenRiskId) {
    lastAutoOpenedRiskId = null;
  } else if (autoOpenRiskId !== lastAutoOpenedRiskId) {
    lastAutoOpenedRiskId = autoOpenRiskId;
    if (state.routeContext && "risk_id" in state.routeContext) {
      delete state.routeContext.risk_id;
    }
    openCaseDrawer(autoOpenRiskId, { onUpdated: onMutate });
  }
}

export function syncCasesSidebarBadge(counts) {
  const badge = document.getElementById("nav-badge-cases");
  if (!badge || !counts) return;
  const active = Number(counts.active || 0);
  badge.textContent = String(active);
  badge.style.display = active > 0 ? "inline-block" : "none";
}
