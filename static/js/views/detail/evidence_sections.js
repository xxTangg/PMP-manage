/** 视角 3（数据依据）各卡片区块 HTML 渲染构建器 */

import { state, todayStr } from "../../state.js?v=3.9.0-pmap";
import { esc, fmtFullMoney, fmtMoney } from "../../api.js?v=3.9.0-pmap";

function renderProgressTaskTable(tasks) {
  return `<div class="table-wrap"><table class="data-table">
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

export function buildPeriodAndSettlementHtml(detail, m) {
  const monthlyPlan = m.period_plan.calendar_periods;
  const monthlyActual = m.period_plan.period_cost_reports;
  const months = [...new Set([...Object.keys(monthlyPlan), ...Object.keys(monthlyActual)])].sort();
  return `
    <div class="grid-2" data-crud-section="period">
      <div class="data-panel detail-data-panel">
        <div class="data-panel-header"><h2 class="data-panel-title">分期成本计划与当期实际</h2></div>
        <div class="detail-panel-body">
        ${months.length ? `<div class="table-wrap"><table class="data-table">
          <thead><tr><th>期间</th><th>分期计划</th><th>填报本期计划</th><th>本期实际</th></tr></thead>
          <tbody>${months.map((month) => `<tr>
            <td>${esc(month)}</td>
            <td>${monthlyPlan[month] ? fmtMoney(monthlyPlan[month].total) : "—"}</td>
            <td>${monthlyActual[month]?.planned == null ? "—" : fmtMoney(monthlyActual[month].planned)}</td>
            <td>${monthlyActual[month]?.actual == null ? "—" : fmtMoney(monthlyActual[month].actual)}</td>
          </tr>`).join("")}</tbody></table></div>` : `<p class="muted">缺少可评估的分期计划或本期成本台账。</p>`}
        </div>
      </div>
      <div class="data-panel detail-data-panel">
        <div class="data-panel-header"><h2 class="data-panel-title">过程结算明细</h2></div>
        <div class="detail-panel-body">
        ${detail.process_settlements.length ? `<div class="table-wrap"><table class="data-table">
          <thead><tr><th>阶段</th><th>期间 / 日期</th><th>申报</th><th>审定</th><th>审减</th><th>可信等级</th></tr></thead>
          <tbody>${detail.process_settlements.map((row) => `<tr>
            <td title="${esc(row.source_ref)}"><strong>${esc(row.stage_name)}</strong>${row.remark ? `<div class="muted">${esc(row.remark)}</div>` : ""}</td>
            <td>${esc(row.settlement_period || row.settlement_date)}</td><td>${fmtMoney(row.submitted_amount)}</td>
            <td>${fmtMoney(row.approved_amount)}</td><td>${fmtMoney(row.deducted_amount)}</td>
            <td>${esc(row.data_source_trust)}</td>
          </tr>`).join("")}</tbody></table></div>` : `<p class="muted">暂无过程结算记录。</p>`}
        </div>
      </div>
    </div>`;
}

export function buildMilestonesAndReceivablesHtml(m, bl) {
  const msList = m.schedule.milestones;
  const unaligned = bl?.source_meta?.unaligned_tasks || [];
  return `
    <div class="grid-2" data-crud-section="milestones">
      <div class="data-panel detail-data-panel">
        <div class="data-panel-header">
          <h2 class="data-panel-title">关键里程碑明细</h2>
          <span class="muted">延期 ${m.schedule.delayed_milestones_count || 0} 项 · 最长 ${m.schedule.max_milestone_delay_days || 0} 天</span>
        </div>
        <div class="table-wrap">
          <table class="data-table">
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
        ${unaligned.length ? `<details class="detail-spaced-top">
          <summary>未归属阶段的任务（${unaligned.length}）</summary>
          ${renderProgressTaskTable(unaligned)}
        </details>` : ""}
      </div>

      <div class="data-panel detail-data-panel">
        <div class="data-panel-header">
          <h2 class="data-panel-title">回款计划与核销明细</h2>
          <span class="muted">匹配方式：${esc(m.receivable.allocation_mode || "—")}</span>
        </div>
        <div class="table-wrap">
          <table class="data-table">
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
    </div>`;
}

export function buildInvoicesAndLaborHtml(detail, p, m) {
  const labor = m.labor_crosscheck;
  const laborRows = detail.labor_allocations;
  const isOpen = p.status !== "已关闭" && p.status !== "已终止";
  const paymentNodes = m.receivable?.items || [];
  const nodeLabel = (node) => [node.contract_no, node.name].filter(Boolean).join(" · ");
  return `
    <div class="data-panel detail-data-panel" data-crud-section="invoice">
      <div class="data-panel-header">
        <h2 class="data-panel-title">发票流转卡点台账（${(detail.invoices || []).length}）</h2>
        <span class="muted">精准定位已开票但在客户内部停滞的回款卡点（停滞超 30 天高亮预警）</span>
      </div>
      <div class="table-wrap detail-spaced-bottom">
        <table class="data-table">
          <thead><tr><th>发票号 / 对应节点</th><th>开票日期</th><th class="num">金额</th><th>客户接收人</th><th>客户流转状态 / 停滞</th><th>跟进人 / 更新日</th><th class="col-actions">操作</th></tr></thead>
          <tbody>
            ${(detail.invoices || []).length === 0 ? `<tr><td colspan="7" class="muted">暂无发票流转追踪记录，可通过下方表单登记或导入「发票流转台账」工作表。</td></tr>` :
              detail.invoices.map((inv) => {
                const refMs = Date.parse(m.as_of_date || todayStr());
                const updMs = Date.parse(inv.status_updated_at || inv.invoice_date || "");
                const stalledDays = (!Number.isNaN(refMs) && !Number.isNaN(updMs) && refMs >= updMs) ? Math.floor((refMs - updMs) / 86400000) : 0;
                const isStalled30 = inv.customer_flow_status !== "已核销" && ["客户待入账", "客户审批中", "待付款"].includes(inv.customer_flow_status) && stalledDays > 30;
                return `<tr class="${isStalled30 ? "is-danger" : ""}">
                  <td><strong>${esc(inv.invoice_no || "未编号")}</strong><div class="muted">${esc(
                    nodeLabel(paymentNodes.find((node) => node.id === inv.payment_milestone) || {}) ||
                    (inv.payment_milestone ? "付款节点待确认" : "未关联付款节点")
                  )}</div></td>
                  <td>${esc(inv.invoice_date || "—")}</td>
                  <td class="num">${fmtMoney(inv.amount)}</td>
                  <td>${isStalled30 ? `<strong class="text-red">${esc(inv.customer_recipient || "未登记")}</strong>` : esc(inv.customer_recipient || "未登记")}</td>
                  <td><span class="badge ${inv.customer_flow_status === "已核销" ? "badge-ok" : isStalled30 ? "badge-红" : ["客户待入账", "客户审批中", "待付款"].includes(inv.customer_flow_status) ? "badge-橙" : "badge-黄"}">${esc(inv.customer_flow_status)}</span>
                    ${isStalled30 ? `<span class="badge badge-红 detail-spaced-left">停滞 ${stalledDays} 天</span>` : (inv.customer_flow_status !== "已核销" && stalledDays > 0 ? `<span class="muted detail-caption detail-spaced-left">${stalledDays}天</span>` : "")}</td>
                  <td class="muted">${esc(inv.follow_up_owner || "—")} · ${esc(inv.status_updated_at || inv.invoice_date || "—")}</td>
                  <td>${isOpen ? `<button type="button" class="btn btn-danger btn-sm" data-void-invoice="${inv.id}" data-invoice-no="${esc(inv.invoice_no || "")}">作废</button>` : `<span class="muted">—</span>`}</td>
                </tr>`;
              }).join("")}
          </tbody>
        </table>
      </div>
      ${isOpen ? `
        <form id="form-invoice-tracking" class="sub-panel form-grid detail-flush">
          <div class="form-field"><label>发票号 *</label><input name="invoice_no" required placeholder="如：FP-2026-0088" /></div>
          <div class="form-field"><label>对应回款节点</label><select name="payment_milestone">
            <option value="">待关联</option>${paymentNodes.map((node) =>
              `<option value="${esc(node.id)}">${esc(nodeLabel(node))}</option>`).join("")}
          </select></div>
          <div class="form-field"><label>开票日期</label><input name="invoice_date" type="date" value="${todayStr()}" /></div>
          <div class="form-field"><label>金额（元）</label><input name="amount" type="number" step="0.01" value="0" /></div>
          <div class="form-field"><label>客户接收人</label><input name="customer_recipient" placeholder="客户财务/对接人" /></div>
          <div class="form-field"><label>客户流转状态</label>
            <select name="customer_flow_status">
              ${["未寄出", "已寄出待签收", "客户待入账", "客户审批中", "待付款", "已核销", "待确认"].map((s) => `<option value="${s}">${s}</option>`).join("")}
            </select>
          </div>
          <div class="form-field"><label>内部跟进人</label><input name="follow_up_owner" value="${esc(p.project_manager || "")}" /></div>
          <div class="form-field form-actions"><button class="btn btn-secondary btn-sm" type="submit">登记 / 更新发票状态</button></div>
        </form>` : ""}
    </div>

    <div class="data-panel detail-data-panel" data-crud-section="labor">
      <div class="data-panel-header"><h2 class="data-panel-title">人工成本与工时交叉核查</h2></div>
      ${laborRows.length ? `
        <div class="meta-strip">
          <span>累计投入 <strong>${labor.used_person_days}</strong> 人天</span>
          <span>计划 <strong>${labor.planned_person_days || "—"}</strong> 人天</span>
          ${labor.burn_rate_pct == null ? "" : `<span>人天消耗率 <strong>${labor.burn_rate_pct}%</strong></span>`}
          ${labor.unconfirmed_months.length ? `<span class="text-orange">待复核双签 ${esc(labor.unconfirmed_months.join("、"))}</span>` : ""}
        </div>
        ${labor.has_allocations ? `<div class="table-wrap"><table class="data-table">
          <thead><tr><th>用工类型</th><th>附件 9 分摊额</th><th>附件 13 人工成本</th><th>差额</th></tr></thead>
          <tbody>${labor.staff_amounts.map((row) => `<tr><td>${esc(row.staff_type)}</td><td>${fmtMoney(row.allocated_amount)}</td>
            <td>${labor.has_cost_ledger ? fmtMoney(row.cost_ledger_amount) : "待补传"}</td>
            <td>${labor.has_cost_ledger ? fmtMoney(row.difference_amount) : "—"}</td></tr>`).join("")}</tbody>
        </table></div>` : ""}
        <details class="detail-spaced-top"><summary>附件 9/12 明细（${laborRows.length} 条）</summary>
          <div class="table-wrap"><table class="data-table">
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
    </div>`;
}

export function buildCluesAndBaselinesHtml(detail) {
  return `
    <details class="data-panel detail-data-panel detail-disclosure" data-crud-section="clue">
      <summary class="data-panel-title detail-disclosure-summary">单项目文本线索与人工复核（${(detail.clues || []).length}）</summary>
      <form id="form-extract-clues" class="sub-panel detail-flush detail-spaced-bottom">
        <div class="form-grid detail-spaced-bottom-sm">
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
        <div class="form-field detail-spaced-bottom-sm">
          <label>材料正文（AI 仅抽取待核实线索，严禁直接改写正式台账）</label>
          <textarea name="raw_text" rows="3" required placeholder="粘贴合同付款条款、会议承诺或验收沟通原文..."></textarea>
        </div>
        <div class="detail-actions detail-actions-end">
          <button type="submit" class="btn btn-primary btn-sm" id="btn-run-clue-extract">AI 抽取待核实线索</button>
        </div>
      </form>
      ${(detail.clues || []).length ? `<div class="table-wrap"><table class="data-table">
        <thead><tr><th>线索 / 原文摘录</th><th>类别</th><th>建议责任人 / 期限</th><th>状态</th><th class="detail-col-review">人工复核</th></tr></thead>
        <tbody>${(detail.clues || []).map((cl) => `<tr>
          <td>
            <strong>${esc(cl.title)}</strong>
            <div class="detail-caption detail-copy">${esc(cl.content)}</div>
            ${cl.excerpt ? `<div class="muted detail-caption">摘录：“${esc(cl.excerpt)}”</div>` : ""}
          </td>
          <td><span class="badge badge-status">${esc(cl.clue_type)}</span><div class="muted">${esc(cl.source_doc_type)}</div></td>
          <td>${esc(cl.suggested_owner || "—")}<div class="muted">${esc(cl.suggested_due_date || "无期限")}</div></td>
          <td><span class="badge ${cl.review_status === "已采纳" ? "badge-ok" : cl.review_status === "已驳回" ? "badge-status" : "badge-黄"}">${esc(cl.review_status)}</span></td>
          <td>
            ${cl.review_status === "待核实" ? `<div class="detail-actions detail-actions-wrap">
              <button type="button" class="btn btn-primary btn-sm" data-review-clue="${cl.id}" data-clue-status="已采纳" data-clue-action="to_risk">转整改</button>
              <button type="button" class="btn btn-secondary btn-sm" data-review-clue="${cl.id}" data-clue-status="已采纳" data-clue-action="to_evidence">转证据</button>
              <button type="button" class="btn btn-ghost btn-sm" data-review-clue="${cl.id}" data-clue-status="已驳回" data-clue-action="record_only">驳回</button>
            </div>` : `<span class="muted">${esc(cl.reviewed_by || "已复核")}</span>`}
          </td>
        </tr>`).join("")}</tbody>
      </table></div>` : `<p class="muted">暂无抽取或登记的非结构化线索。</p>`}
    </details>

    <div class="data-panel detail-data-panel" data-crud-section="baselines">
      <div class="data-panel-header">
        <h2 class="data-panel-title">预算基线版本（原始基线 v1 vs 当前批准基线）</h2>
        <span class="muted">共 ${detail.baselines.length} 个版本</span>
      </div>
      <div class="table-wrap">
        <table class="data-table">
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
    </div>`;
}

export function buildProfileChangesLedgersHtml(detail, p, m, bl, costCats) {
  const applicableFields = (state.meta.management_fields || []).filter((f) => {
    if (!f.is_active) return false;
    if (f.applicable_business_types.length && !f.applicable_business_types.includes(p.business_type)) return false;
    if (f.applicable_scale_levels.length && !f.applicable_scale_levels.includes(p.scale_level)) return false;
    return true;
  });
  const curCf = p.custom_fields || {};
  const missingReq = m.missing_custom_fields;
  const isSealed = p.status === "已关闭" || p.status === "已终止";
  const changeList = (detail.changes_and_risks || []).filter((r) => r.record_type === "变更申请");
  const canCreateChange = p.status !== "商机筹备" && p.status !== "决算中" && !isSealed;

  return `
    <details id="card-custom-fields-edit" data-crud-section="profile" class="data-panel detail-data-panel detail-disclosure ${missingReq.length ? "is-warning" : ""}" ${missingReq.length ? "open" : ""}>
      <summary class="data-panel-title detail-disclosure-summary">
        项目主档与管理字段编辑（${applicableFields.length} 项专项字段${missingReq.length ? ` · <span class="text-red">待补充 ${missingReq.length} 项：${esc(missingReq.join("、"))}</span>` : " · 已完整"}）
      </summary>
      <form id="form-profile-fields" class="detail-spaced-top">
        <div class="sub-panel detail-flush detail-spaced-bottom">
          <h3>项目基础主档信息</h3>
          <div class="form-grid">
            <div class="form-field"><label>项目名称 *</label><input name="name" required value="${esc(p.name || "")}" ${isSealed ? "disabled" : ""} /></div>
            <div class="form-field"><label>关联项目群（多合同并表）</label><input name="program_group" value="${esc(p.program_group || "")}" placeholder="例如：一张网主干群" ${isSealed ? "disabled" : ""} /></div>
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
            <div class="form-field form-actions">
              <label class="detail-checkbox">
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
        ${!isSealed ? `<div class="detail-spaced-top"><button class="btn btn-primary btn-sm" type="submit">保存主档与管理字段</button></div>` : ""}
      </form>
    </details>

    <div class="data-panel detail-data-panel" data-crud-section="change">
      <div class="data-panel-header">
        <h2 class="data-panel-title">已批变更登记（附件 10）</h2>
        <span class="muted">共 ${changeList.length} 条变更 · 登记预算或工期调整后生成新版基线</span>
      </div>
      <div class="table-wrap ${canCreateChange ? "detail-spaced-bottom" : "detail-flush"}">
        <table class="data-table">
          <thead><tr><th>标题 / 类别</th><th>变更分级</th><th>预算 / 工期影响</th><th>审批状态</th><th>时间</th><th>登记人</th></tr></thead>
          <tbody>
            ${changeList.length === 0 ? `<tr><td colspan="6" class="muted">暂无变更记录</td></tr>` :
              changeList.map((c) => `<tr>
                <td><strong>${esc(c.title)}</strong><div class="muted">${esc(c.category || "综合")} · ${esc(c.description || "—")}</div></td>
                <td><span class="badge ${c.change_level === "重大变更" ? "badge-红" : c.change_level === "重要变更" ? "badge-橙" : "badge-status"}">${esc(c.change_level || "一般变更")}</span></td>
                <td>预算 ${c.impact_budget_delta >= 0 ? "+" : ""}${fmtMoney(c.impact_budget_delta)} / 工期 ${c.impact_days_delta >= 0 ? "+" : ""}${c.impact_days_delta}天</td>
                <td><span class="badge ${c.approval_status === "已批准" ? "badge-ok" : c.approval_status === "已驳回" ? "badge-红" : "badge-黄"}">${esc(c.approval_status)}</span></td>
                <td class="muted detail-caption">${esc(c.created_at)}</td>
                <td class="muted">${esc(c.operator || "—")}</td>
              </tr>`).join("")}
          </tbody>
        </table>
      </div>
      ${canCreateChange ? `
        <form id="form-new-change" class="sub-panel form-grid detail-flush">
          <div class="form-field"><label>变更标题 *</label><input name="title" required placeholder="例如：新增二期接口开发预算调整" /></div>
          <div class="form-field"><label>变更类别</label>
            <select name="category">
              <option value="预算">预算</option><option value="工期">工期</option>
              <option value="范围">范围</option><option value="综合">综合</option>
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
          <div class="form-field form-actions"><button class="btn btn-primary btn-sm" type="submit">登记已批变更</button></div>
        </form>
      ` : ""}
    </div>

    <div class="data-panel detail-data-panel" data-crud-section="ledger_list">
      <div class="data-panel-header">
        <h2 class="data-panel-title">成本与收支记录（含原始 Excel 来源定位）</h2>
        <span class="muted">共 ${detail.ledgers.length} 条记录</span>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>发生日期</th><th>类型</th><th>科目</th><th>金额</th><th>口径 / 来源定位</th><th class="col-actions">操作</th></tr></thead>
          <tbody>
            ${detail.ledgers.length === 0 ? `<tr><td colspan="6" class="muted">暂无收支记录</td></tr>` :
              detail.ledgers.map((l) => `<tr>
                <td class="detail-nowrap">${esc(l.occurred_date)}</td>
                <td><span class="badge badge-status">${esc(l.entry_type)}</span></td>
                <td>${esc(l.category)}</td>
                <td><strong>${fmtFullMoney(l.amount)}</strong></td>
                <td class="muted detail-caption">${esc(l.source_ref || l.description || "手工录入")}</td>
                <td>
                  ${!l.import_batch_id && !isSealed ? `<button type="button" class="btn btn-danger btn-sm" data-void-ledger="${l.id}" data-ledger-desc="${esc(l.entry_type + " · " + l.category)}">作废</button>` : `<span class="muted">—</span>`}
                </td>
              </tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>

    <details class="data-panel detail-data-panel detail-disclosure" data-crud-section="ledger">
      <summary class="data-panel-title detail-disclosure-summary">手工数据修正入口（批量台账请优先通过「数据中心」更新）</summary>
      <div class="detail-spaced-top">
        ${bl ? `
          <form id="form-progress" class="sub-panel form-grid detail-flush">
            <div class="form-field"><label>实际已耗工期（天）</label><input name="actual_elapsed_days" type="number" value="${bl.actual_elapsed_days}" /></div>
            <div class="form-field"><label>剩余完工成本 ETC（元，留空为未提供）</label><input name="etc_cost" type="number" step="1000" value="${bl.etc_cost ?? ""}" /></div>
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
          <div class="form-field form-actions"><button class="btn btn-secondary btn-sm" type="submit">记入台账</button></div>
        </form>
      </div>
    </details>`;
}
