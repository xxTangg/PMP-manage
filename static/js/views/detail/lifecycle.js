/** 已发布本体流程、经营对象和本地凭据。 */

import { selectWorkflow, state } from "../../state.js?v=3.9.0-pmap";
import { api, esc, fmtMoney, getOperator, refreshProjectsCache, toast } from "../../api.js?v=3.9.0-pmap";
import { processHealth } from "../../project_summary.js?v=3.9.0-pmap";
import { mountCausalGraph, renderCausalEvidence, renderIssueChoices, sourceLinks } from "./causal_graph.js?v=3.9.0-pmap";
import { bindSwimlane, renderSwimlane } from "./swimlane.js?v=3.9.0-pmap";
import { bindBusinessPanorama, renderBusinessPanorama } from "./business_panorama.js?v=3.9.0-pmap";

function evidenceFields(check, projectId, milestones, contracts, scope) {
  const evidences = check.evidences || [];
  const files = evidences.filter((item) => item.attachment_name || item.file_ref);
  return `
    ${evidences.length ? `<ul class="lc-evidence-list">${evidences.map((ev) => {
      const link = `/api/projects/${projectId}/evidences/${ev.id}/file`;
      return `<li><strong>${esc(ev.verification_status)}</strong> ${esc(ev.oa_ref || "")}
        ${esc(ev.attachment_name || ev.file_ref || "")}
        ${ev.attachment_name ? `<a href="${link}" target="_blank" rel="noopener">预览</a> <a href="${link}?download=true">下载</a>` : ""}
        ${esc(ev.note || "")}<small class="muted">${esc(ev.verified_at || ev.created_at)} ${esc(ev.verified_by || "")}</small></li>`;
    }).join("")}</ul>` : ""}
    ${check.activity ? `<form class="lc-evidence-form form-grid">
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
        <option value="">请选择</option>${milestones.map((name) => `<option value="${esc(name)}" ${scope.milestone_name === name ? "selected" : ""}>${esc(name)}</option>`).join("")}
      </select></label>
      <label class="form-field">关联合同<select name="related_contract_no">
        <option value="">请选择</option>${contracts.map((number) =>
          `<option value="${esc(number)}" ${scope.contract === number ? "selected" : ""}>${esc(number)}</option>`).join("")}
      </select></label>
      <label class="form-field">外部审批单号<input name="oa_ref"></label>
      ${check.options ? `<label class="form-field">处理结果<select name="note">
        <option value="">请选择</option>${check.options.map((option) =>
          `<option value="${esc(option)}">${esc(option)}</option>`).join("")}</select></label>`
        : '<label class="form-field">核实说明<input name="note"></label>'}
      <div><button type="submit" class="btn btn-primary btn-sm">保存并重算</button></div>
    </form>` : ""}
  `;
}

function bindEvidenceForm(form, projectId, stageKey, checkKey, reload) {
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
      stage_key: stageKey, check_key: checkKey, verification_status: status,
      file_ref: fields.get("file_ref"), oa_ref: fields.get("oa_ref"), note: fields.get("note"),
      evidence_date: fields.get("evidence_date"), related_milestone: fields.get("related_milestone"),
      related_contract_no: fields.get("related_contract_no"),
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


const DATA_ACTIONS = {
  "05": [["前往工时补录", "timesheet"], ["上传工时分摊表", "imports"]],
  "02": [["登记已批变更", "form-new-change"]],
  "03": [["补录进度与里程碑", "form-progress"]],
  "04": [["核对或补录分包收支", "form-ledger"]],
  "06": [["核对或补录成本台账", "form-ledger"]],
  "08": [["登记发票流转或核对回款", "form-invoice-tracking"]],
  "09": [["前往决算复盘", "settlement"]],
};
const STAGE_BADGE = { green: "badge-ok", yellow: "badge-黄", orange: "badge-橙", red: "badge-红" };
const SCOPED_STATUS = {
  blocked: ["被阻塞", "orange"], inverted: ["流程倒挂", "red"], unverified: ["待核实", "yellow"],
};
const IDENTITY = ["contract", "payment", "milestone"];

function inScope(row, scope) {
  if (IDENTITY.some((key) => scope[key] && row[key] && scope[key] !== row[key])) return false;
  if (IDENTITY.some((key) => scope[key]) && !IDENTITY.some((key) => scope[key] && row[key] === scope[key])) return false;
  if (scope.period && row.period !== scope.period) return false;
  return !scope.period_list || scope.period_list.includes(row.period) ||
    row.period_list?.some((period) => scope.period_list.includes(period));
}

function instanceTable(rows, projectId, selected) {
  if (!rows.length) return "";
  return `<section class="workflow-detail-section">
    <h4 class="lc-section-title">业务实例明细</h4>
    <div class="workflow-scroll" tabindex="0" role="region" aria-label="业务实例明细表">
      <table class="data-table workflow-instance-table">
        <thead><tr><th scope="col">合同 / 归属期</th><th scope="col">记录</th><th scope="col">状态</th>
          <th scope="col">金额</th><th scope="col">日期</th><th scope="col">来源</th></tr></thead>
        <tbody>${rows.map((row) => `<tr>
          <td>${Object.keys(row.scope).length ? `<button class="btn btn-ghost btn-sm" type="button"
            data-workflow-instance="${esc(row.id)}" aria-pressed="${selected === row.id}">${esc(row.scope_label)}</button>` : esc(row.scope_label)}</td>
          <td>${esc(row.label)}</td><td>${esc(row.status)}</td>
          <td>${row.amount == null ? "—" : fmtMoney(row.amount)}
            ${row.received_amount != null ? `<small>已到账 ${fmtMoney(row.received_amount)}</small>` : ""}
            ${row.outstanding_amount > 0 ? `<small>待结清 ${fmtMoney(row.outstanding_amount)}</small>` : ""}</td>
          <td>${esc(row.date || "—")}</td>
          <td>${row.source ? sourceLinks(row.source, projectId) ||
            `<span title="${esc(row.source.ref || "")}">台账记录</span>` : "—"}</td>
        </tr>`).join("")}</tbody>
      </table>
    </div>
  </section>`;
}

function unresolvedPayments(detail) {
  const sources = {
    cost_and_cash_ledger: "ledger", invoice_trackings: "invoice", process_settlements: "process_settlement",
  };
  const rows = detail.process_lifecycle.unresolved_bindings;
  if (!rows.length) return "";
  return `<details class="workflow-unverified">
    <summary>待核对的回款关联（${rows.length} 项）</summary><ul class="lc-evidence-list">
      ${rows.map((row) => `<li>${esc(row.reference)} · ${esc(row.source)}
        <form class="row-actions" data-bind-payment="${esc(row.id)}" data-source-type="${esc(sources[row.table])}">
          <select name="payment_node" aria-label="对应付款节点" required><option value="">选择对应付款节点</option>
            ${detail.metrics.receivable.items.map((node) => `<option value="${esc(node.id)}">${esc(
              [node.contract_no, node.name].filter(Boolean).join(" · "))}</option>`).join("")}
          </select><button type="submit" class="btn btn-secondary btn-sm">确认关联</button>
        </form></li>`).join("")}
    </ul>
  </details>`;
}

function renderChecks(active, detail, selection, payment) {
  const { scope, checkKey } = selection;
  const milestones = [...new Set(detail.metrics.schedule.milestones.filter((milestone) =>
    !scope.contract || !milestone.contract_no || milestone.contract_no === scope.contract).map((row) => row.name))];
  const contracts = [...new Set([...detail.contracts.map((row) => row.contract_no), scope.contract].filter(Boolean))];
  const rows = active.checks.flatMap((check) => {
    if (check.scopes?.length && !check.scopes.some((candidate) => inScope(candidate, scope))) return [];
    const periods = check.periods?.filter((row) => inScope({ period: row.month }, scope));
    if (check.periods && !periods.length) return [];
    const evidences = check.evidences?.filter((row) =>
      inScope(row.scope || {}, scope) || row.id === payment?.precondition_evidence_id);
    const last = evidences?.at(-1);
    if (last && Object.keys(scope).length) {
      const color = { "已确认完成": "green", "确认未完成": "orange", "缺少证据待核实": "yellow", "特批豁免": "green" };
      return [{ ...check, periods, evidences, status: last.verification_status,
        color: color[last.verification_status], fact: last.note || last.verification_status }];
    }
    if (payment && check.key === "final_acceptance" && active.key === payment.precondition_activity) {
      return [{ ...check, periods, evidences, status: payment.precondition_status, fact: payment.overdue_root_cause,
        color: { "已确认完成": "green", "确认未完成": "orange" }[payment.precondition_status] || "yellow" }];
    }
    return [{ ...check, periods, evidences }];
  });
  if (!rows.length) return "";
  return `<section class="workflow-detail-section" aria-label="凭据核验"><h4 class="lc-section-title">待核实与凭据核验</h4>
    ${rows.map((check) => {
      const expandable = Boolean(check.activity || check.evidences?.length);
      const expanded = expandable && checkKey === check.key;
      const badge = `<span class="badge ${STAGE_BADGE[check.color] || "badge-status"}">${esc(check.status)}</span>`;
      const sourceTag = check.compile_status === "compiled_active"
        ? '<span class="badge badge-ok" style="margin-left:6px;">运行态规则</span>'
        : check.compile_status === "native" ? '<span class="badge badge-蓝" style="margin-left:6px;">原生制度</span>' : "";
      const evChips = Array.isArray(check.evidence) && check.evidence.length
        ? `<div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:4px;">${check.evidence.slice(0, 6).map((e) => `<code style="font-size:11.5px; padding:1px 6px; border-radius:4px; background:var(--bg-subtle, #f3f4f6);">${esc(e.field)}=${esc(e.value == null || e.value === "" ? "空" : e.value)}</code>`).join("")}</div>`
        : "";
      return `<article class="lc-check">
        ${expandable ? `<button class="lc-check-toggle" type="button" data-lc-check="${esc(check.key)}" aria-expanded="${expanded}">
          <strong>${esc(check.title)}</strong>${badge}${sourceTag}</button>`
          : `<div class="lc-check-label"><strong>${esc(check.title)}</strong>${badge}${sourceTag}</div>`}
        ${check.periods ? "" : `<p>${esc(check.fact)}${check.due_date ? " · 截止 " + esc(check.due_date) : ""}</p>`}
        ${evChips}
        ${check.periods?.length ? `<details><summary>查看 ${check.periods.length} 期报送明细</summary>
          <ul class="lc-evidence-list">${check.periods.map((period) => `<li>${esc(period.month)} · 截止 ${esc(period.deadline)}
            · ${period.submitted ? `逾期补报 ${esc(period.submitted)}` : "缺报"}</li>`).join("")}</ul></details>` : ""}
        ${expanded ? evidenceFields(check, detail.project.id, milestones, contracts,
          { ...scope, milestone_name: payment?.precondition_milestone }) : ""}
      </article>`;
    }).join("")}</section>`;
}

function activityDetail(active, node, detail, selection, graph) {
  const { scope } = selection;
  const scoped = Object.keys(scope).length > 0;
  const graphNode = graph?.nodes.find((item) => item.activity === active.key);
  const useGraphScope = scoped && inScope(scope, graph?.center.scope || {});
  const refs = new Set(useGraphScope ? graphNode?.instance_refs : []);
  const [status, color] = (useGraphScope && SCOPED_STATUS[graphNode?.state]) || [active.status, active.color];
  const rows = node.instances.filter((row) => inScope(row.scope, scope) || refs.has(row.id));
  const inputs = active.input_specs;
  const payment = detail.metrics.receivable.items.find((item) => item.id === scope.payment);
  const label = payment?.name || scope.period || scope.period_list?.join("、") || "";
  const actions = DATA_ACTIONS[active.key.split(".")[1]] || [["维护项目主档与数据明细", "card-custom-fields-edit"]];
  const rules = active.bound_rules;
  return `<section class="lifecycle-stage-panel" id="lifecycle-stage-panel" tabindex="-1" aria-labelledby="lifecycle-activity-title">
    <header class="lc-stage-header">
      <div><h3 id="lifecycle-activity-title">${esc(active.name)} <small class="muted">${esc(active.key)}</small></h3>
        <div class="meta-strip">
          <span class="badge ${STAGE_BADGE[color] || "badge-status"}">${esc(status)}</span>
          <span>责任角色 ${esc(active.owner_role || "待核定")}</span>
          ${scoped ? `<span>${esc([scope.contract, label].filter(Boolean).join(" · "))}</span>
            <button class="btn btn-ghost btn-sm" type="button" data-workflow-clear-scope>查看全部实例</button>` : ""}
        </div>
      </div>
      <div class="row-actions">${actions.map(([label, target], index) => `<button type="button"
        class="btn ${index ? "btn-secondary" : "btn-primary"} btn-sm" data-lc-action="${target}">${label}</button>`).join("")}</div>
    </header>
    ${instanceTable(rows, detail.project.id, selection.instanceId)}
    ${graphNode && useGraphScope ? renderCausalEvidence(graph.evidence.filter((item) =>
      refs.has(item.instance_id) || item.source.id === payment?.precondition_evidence_id && active.key === payment.precondition_activity
    ), detail.project.id) : ""}
    ${inputs.length ? `<details class="workflow-inputs"><summary>前置输入对象</summary><ul class="lc-evidence-list">
      ${inputs.map((item) => `<li>${esc(item.name)}${!scoped ? ` · ${item.present ? `已有 ${item.instance_ids.length} 条记录` : "缺少记录"}` : ""}</li>`).join("")}
    </ul></details>` : ""}
    ${renderChecks(active, detail, selection, payment)}
    ${rules.length ? `<section class="workflow-detail-section"><h4 class="lc-section-title">本活动制度校验规则</h4>
      ${rules.map((rule) => {
        const stLabel = {
          compiled_active: '<span class="badge badge-ok">运行态已启用</span>',
          native: '<span class="badge badge-蓝">原生自动校验</span>',
          stale: '<span class="badge badge-橙">条款已变更·待重编</span>',
          placeholder: '<span class="badge badge-黄">占位待活化</span>',
          unformalized: '<span class="badge badge-status">待活化</span>',
        }[rule.compile_status || (rule.executable ? "native" : "unformalized")] || "";
        return `<details><summary>${esc(rule.name)} ${stLabel}
          ${rule.triggered ? '<span class="badge badge-橙">已触发预警</span>' : ""}
        </summary><p class="muted">${esc(rule.expression)}${rule.mandatory ? " · 强制要求" : ""}${!rule.executable ? ' · <button type="button" class="btn btn-ghost btn-sm" data-lc-goto-governance style="padding:0 4px;">前往「制度口径参考」AI 试编启用 →</button>' : ""}</p></details>`;
      }).join("")}
    </section>` : ""}
  </section>`;
}

export function renderLifecycleWorkspace(card, detail, reload, switchView, openEvidenceSection) {
  const { project, process_lifecycle: lifecycle, issue_chains: issues, swimlanes, causal_graphs, next_todos: todos } = detail;
  const stages = new Map(lifecycle.stages.map((item) => [item.key, item]));
  const stored = state.workflowSelection.projectId === project.id ? state.workflowSelection : {};
  const previous = stored.view === "causal" && stored.issueId && !causal_graphs[stored.issueId] ? {} : stored;
  const issue = issues.find((item) => item.id === previous.issueId) || issues[0];
  const defaultActivity = issue?.activity || todos[0]?.activity || lifecycle.current_stage.key;
  const active = stages.get(previous.activity) || stages.get(defaultActivity);
  const selection = selectWorkflow(project.id, {
    ...previous, issueId: issue?.id || null, activity: active.key, processId: active.process_id,
    scope: previous.activity ? previous.scope : issue?.scope || {}, view: issue ? previous.view || "causal" : "swimlane",
  });
  const graph = causal_graphs[issue?.id];
  const lane = swimlanes.find((row) => row.id === selection.processId);
  const node = lane.nodes.find((item) => item.code === active.key);
  const view = selection.view;
  const wasExpanded = card.querySelector(".workflow-more")?.open;
  const previousView = card.querySelector('[data-workflow-view][aria-pressed="true"]')?.dataset.workflowView;
  const previousProcess = card.querySelector('[data-workflow-process][aria-pressed="true"]')?.dataset.workflowProcess;
  const scrollLeft = card.querySelector(".workflow-visual .fc-scroll")?.scrollLeft || 0;
  const groups = Object.groupBy(lifecycle.stages, (stage) => stage.process_id);
  const processHealthById = new Map(swimlanes.map((process) => [process.id, processHealth(groups[process.id])]));
  const hasGraphForCurrentIssue = Boolean(issue && causal_graphs[issue.id]);
  const issueBelongsToLane = Boolean(issue && issue.process_id === lane.id);
  const effectiveView = view === "causal" && hasGraphForCurrentIssue ? "causal" : "swimlane";

  const wasDiagramOpen = Boolean(card.querySelector("#lc-diagram-disclosure")?.open);

  card.innerHTML = `
    <div class="data-panel-header">
      <div>
        <h2 class="data-panel-title">凭据核验与活动明细</h2>
        <p class="muted detail-flush detail-caption">聚焦当前环节的业务实例、原件凭据上传与制度规则校验（流程全景与因果图可在「体检总览」直接查看）</p>
      </div>
      <span class="data-panel-caption">截至 <time>${esc(lifecycle.as_of_date)}</time></span>
    </div>
    <div class="detail-panel-body lc-workspace">
      <div class="wf-focus-choices" aria-label="${issue ? "按卡点快速切换环节" : "当前待办"}">
        <div class="wf-focus-choices-label">${issue ? `快速切换卡点环节（${issues.length}）` : "当前待办环节"}</div>
        ${issue ? renderIssueChoices(issues, issue.id, 3, wasExpanded || issues.indexOf(issue) >= 3) :
          todos.length ? `<div class="workflow-choices">${todos.map((todo) => `<button type="button"
            class="workflow-choice" data-workflow-todo="${esc(todo.activity)}" aria-pressed="${todo.activity === active.key}">
            <strong>${esc(todo.title)}</strong><span>${esc(todo.owner)}</span>
            ${todo.inputs.length ? `<small>需准备 ${esc(todo.inputs.join("、"))}</small>` : ""}</button>`).join("")}</div>`
          : `<div class="row-actions">
              <select class="compact-select workflow-process-picker" data-workflow-process-picker aria-label="选择工作流程">
                ${swimlanes.map((process) => {
                  const { issues: count } = processHealthById.get(process.id);
                  return `<option value="${esc(process.id)}" ${process.id === lane.id ? "selected" : ""}>
                    ${esc(process.name)}${count ? ` · ${count} 项关注` : ""}</option>`;
                }).join("")}
              </select>
            </div>`}
      </div>

      ${activityDetail(active, node, detail, selection, graph)}
      ${unresolvedPayments(detail)}

      <details class="compact-disclosure" id="lc-diagram-disclosure" ${wasDiagramOpen ? "open" : ""}>
        <summary>展开完整流程全景图与角色泳道对照（${esc(lane.name)}）</summary>
        <div class="lc-workspace detail-spaced-top">
          ${renderBusinessPanorama(detail, lane.id, active.key, processHealthById)}

          <section class="wf-focus-card" aria-label="当前卡点聚焦流程图">
            <div class="wf-focus-header">
              <div>
                <h3 class="wf-focus-title">${issue ? "当前卡点流程图" : "当前流程明细图"}</h3>
                <p class="wf-focus-sub">
                  所属流程：<strong>${esc(lane.name)}</strong> · 聚焦节点：<strong>${esc(active.name)}</strong>（${esc(active.owner_role || "待核定")}）
                </p>
              </div>
              <div class="workflow-visual-toolbar">
                <div class="workflow-view-switch" role="group" aria-label="切换卡点视图">
                  ${hasGraphForCurrentIssue ? `<button type="button" class="btn btn-ghost" data-workflow-view="causal" aria-pressed="${effectiveView === "causal"}">卡点阻塞流程图</button>` : ""}
                  <button type="button" class="btn btn-ghost" data-workflow-view="swimlane" aria-pressed="${effectiveView === "swimlane"}">子流程角色泳道</button>
                </div>
                ${effectiveView === "causal" ? '<button type="button" class="btn btn-secondary btn-sm" data-workflow-center-lane>展开所属角色泳道</button>' : ""}
              </div>
            </div>

            <div class="workflow-visual" aria-label="流程可视化">
              ${effectiveView === "causal" ? '<div data-causal-slot></div>' : `
                <select class="compact-select workflow-process-picker" data-workflow-process-picker aria-label="选择工作流程">
                  ${swimlanes.map((process) => {
                    const { issues: count } = processHealthById.get(process.id);
                    return `<option value="${esc(process.id)}" ${process.id === lane.id ? "selected" : ""}>
                      ${esc(process.name)}${count ? ` · ${count} 项关注` : ""}</option>`;
                  }).join("")}
                </select>
                ${!issueBelongsToLane && issue ? `<div class="wf-lane-hint muted">当前正在查看「${esc(lane.name)}」完整角色泳道 · 点击上方卡点卡片可随时回到阻塞因果图</div>` : ""}
                ${renderSwimlane(lane, active.key)}`}
            </div>
          </section>
        </div>
      </details>
    </div>`;

  bindBusinessPanorama(card, detail, lane.id);

  if (effectiveView === "swimlane") {
    bindSwimlane(card, lane, active.key);
    const scroll = card.querySelector(".workflow-visual .fc-scroll");
    if (scroll) {
      scroll.scrollLeft = scrollLeft;
      if (effectiveView !== previousView || lane.id !== previousProcess) {
        const button = card.querySelector(`[data-diagram-activity="${CSS.escape(active.key)}"]`);
        if (button) {
          const bounds = scroll.getBoundingClientRect();
          const target = button.getBoundingClientRect();
          const available = bounds.width - 110;
          scroll.scrollLeft += target.right - bounds.right + Math.max(0, (available - target.width) / 2);
        }
      }
    }
  }

  const redraw = (updates, focus, reveal = false) => {
    selectWorkflow(project.id, { ...selection, ...updates });
    renderLifecycleWorkspace(card, detail, reload, switchView, openEvidenceSection);
    const target = focus ? card.querySelector(focus) : null;
    target?.focus({ preventScroll: true });
    if (reveal) target?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };
  const choose = (activity, updates = {}, focus, reveal) => redraw({
    activity, processId: stages.get(activity).process_id, scope: {}, checkKey: null, instanceId: null, ...updates,
  }, focus || `[data-diagram-activity="${CSS.escape(activity)}"]`, reveal);
  mountCausalGraph(card, "detail-causal-chart", effectiveView === "causal" ? graph : null, active.key,
    (activity) => choose(activity, { scope: issue.scope }, "#lifecycle-stage-panel"));
  const bindButtons = (attribute, handler) => card.querySelectorAll(`[${attribute}]`).forEach((button) =>
    button.addEventListener("click", () => handler(button.getAttribute(attribute), button)));
  bindButtons("data-workflow-issue", (id) => {
    const picked = issues.find((row) => row.id === id);
    choose(picked.activity, { issueId: id, scope: picked.scope, view: "causal" }, `[data-workflow-issue="${CSS.escape(id)}"]`);
  });
  bindButtons("data-workflow-todo", (activity) => choose(activity, { view: "swimlane" },
    `[data-workflow-todo="${CSS.escape(activity)}"]`));
  bindButtons("data-diagram-activity", (activity) => choose(activity));
  bindButtons("data-workflow-center-lane", () => choose(issue.activity, { view: "swimlane", scope: issue.scope }, null, true));
  bindButtons("data-workflow-view", (next) => {
    if (next === effectiveView) return;
    if (next === "causal" && issue) {
      const targetAct = graph?.nodes.some((item) => item.activity === active.key) ? active.key : issue.activity;
      choose(targetAct, { view: "causal", scope: issue.scope }, `[data-workflow-view="${next}"]`);
      return;
    }
    choose(active.key, { view: next, scope: selection.scope }, `[data-workflow-view="${next}"]`);
  });
  const chooseProcess = (id, focus) => {
    const targetLane = swimlanes.find((row) => row.id === id);
    if (!targetLane) return;
    const picked = issues.find((row) => row.process_id === id && causal_graphs[row.id]);
    if (picked) {
      choose(picked.activity, { issueId: picked.id, scope: picked.scope, view: "causal" }, focus);
      return;
    }
    const preferred =
      targetLane.nodes.find((n) => ["inverted", "blocked", "rule", "unverified"].includes(n.state)) ||
      targetLane.nodes.find((n) => n.state === "completed") ||
      targetLane.nodes[0];
    choose(preferred.code, { scope: {}, view: "swimlane" }, focus);
  };
  bindButtons("data-panorama-process", (id) => chooseProcess(id, `[data-panorama-process="${CSS.escape(id)}"]`));
  bindButtons("data-panorama-activity", (activity) => {
    const picked = issues.find((row) => row.activity === activity && causal_graphs[row.id]);
    if (picked) {
      choose(picked.activity, { issueId: picked.id, scope: picked.scope, view: "causal" }, ".wf-focus-card", true);
    } else if (stages.get(activity)) {
      choose(activity, { view: "swimlane" }, ".wf-focus-card", true);
    }
  });
  bindButtons("data-workflow-process", (id) => chooseProcess(id, `[data-workflow-process="${CSS.escape(id)}"]`));
  card.querySelector("[data-workflow-process-picker]")?.addEventListener("change", (event) =>
    chooseProcess(event.target.value, "[data-workflow-process-picker]"));
  bindButtons("data-workflow-handoff", (activity) => choose(activity, { view: "swimlane" }, null, true));
  bindButtons("data-workflow-instance", (id) => {
    const row = node.instances.find((item) => item.id === id);
    redraw({ scope: row.scope, checkKey: null, instanceId: id }, `[data-workflow-instance="${CSS.escape(id)}"]`);
  });
  bindButtons("data-workflow-clear-scope", () => redraw({ scope: {}, checkKey: null, instanceId: null }, "#lifecycle-stage-panel"));
  bindButtons("data-lc-check", (key) => redraw({ checkKey: selection.checkKey === key ? null : key }, `[data-lc-check="${CSS.escape(key)}"]`));
  bindButtons("data-lc-action", (target) => {
    if (target === "imports") state.importTargetProject = { id: project.id, project_code: project.project_code, name: project.name };
    if (["timesheet", "imports", "settlement"].includes(target)) switchView(target, project.id);
    else openEvidenceSection(target);
  });
  card.querySelectorAll("[data-lc-goto-governance]").forEach((btn) =>
    btn.addEventListener("click", () => switchView("governance"))
  );
  const form = card.querySelector(".lc-evidence-form");
  if (form) bindEvidenceForm(form, project.id, active.key, selection.checkKey, reload);
  card.querySelectorAll("[data-bind-payment]").forEach((binding) => binding.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = binding.querySelector("button");
    button.disabled = true;
    try {
      await api(`/api/projects/${project.id}/links`, { method: "POST", body: JSON.stringify({
        src_type: binding.dataset.sourceType, src_id: binding.dataset.bindPayment,
        rel_type: "maps_to", dst_type: "payment_node", dst_id: binding.elements.payment_node.value, operator: getOperator(),
      }) });
      await refreshProjectsCache();
      await reload();
      toast("关联已保存，项目归因已重算");
    } catch (error) {
      toast(error.message, "err");
    } finally {
      button.disabled = false;
    }
  }));
}
