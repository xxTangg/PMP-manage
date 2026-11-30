/** 视图 3：项目详情工作台（3 Tab：概览预测与成本结构 / 工时收支 / 变更整改与审计） */

import { state, todayStr } from "../state.js";
import { alertBadge, api, esc, fmtFullMoney, fmtMoney, getOperator, refreshProjectsCache, toast } from "../api.js";
import { openAnomalyDrawer } from "../anomaly_drawer.js";
import { renderSingleProjectCharts } from "../charts.js";

export async function renderProjectDetail(switchView) {
  if (!state.projectsCache.length) await refreshProjectsCache();
  if (!state.selectedProjectId && state.projectsCache.length) {
    state.selectedProjectId = state.projectsCache[0].project.id;
  }
  if (!state.selectedProjectId) {
    document.getElementById("view-detail").innerHTML = `<div class="card">暂无项目数据，请先新建项目。</div>`;
    return;
  }

  const detail = await api("/api/projects/" + state.selectedProjectId);
  const p = detail.project;
  const m = detail.metrics;
  const bl = detail.current_baseline;
  const sealed = p.status === "决算中" || p.status === "已关闭" || p.status === "已终止";
  const el = document.getElementById("view-detail");

  el.innerHTML = `
    <div class="card" style="padding:12px 16px;">
      <div class="filter-bar" style="margin-bottom:0; justify-content:space-between;">
        <div style="display:flex; gap:10px; align-items:center; flex-wrap:wrap;">
          <strong>切换项目：</strong>
          <select id="detail-project-picker" style="min-width:290px;">
            ${state.projectsCache.map((x) => `<option value="${x.project.id}" ${x.project.id === p.id ? "selected" : ""}>[${esc(x.project.project_code || "未编号")}] ${esc(x.project.name)} (${esc(x.project.status)})</option>`).join("")}
          </select>
          ${alertBadge(m.overall_alert_level, m.alert_reasons.join(" / ") || "综合健康")}
          <span class="badge ${sealed ? "badge-sealed" : "badge-status"}">${esc(p.status)}</span>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="btn btn-secondary btn-sm" id="btn-detail-anomaly">异常归因与整改闭环</button>
          ${p.status === "商机筹备" ? `<button class="btn btn-primary btn-sm" id="btn-initiate-project">立项转入执行</button>` : ""}
          ${p.status === "已立项执行" ? `<button class="btn btn-secondary btn-sm" data-trans="验收中">推进至验收中</button>` : ""}
          ${(p.status === "已立项执行" || p.status === "验收中") ? `<button class="btn btn-danger btn-sm" data-trans="决算中">进入决算封口</button>` : ""}
          ${p.status === "决算中" ? `<button class="btn btn-primary btn-sm" id="btn-goto-settlement">前往决算复盘与关闭</button>` : ""}
        </div>
      </div>
    </div>

    ${p.status === "商机筹备" ? `<div class="banner banner-yellow"><span>规则 1 提示：该项目尚未完成立项或缺少项目编号，系统已自动锁定工时填报、成本/采购录入与变更申请。</span></div>` : ""}
    ${sealed ? `<div class="banner banner-red"><span>规则 5 封口生效：项目当前处于「${esc(p.status)}」，系统强制拦截新增变更申请、基线预算调整与新增采购/实际成本录入（允许补充回款到账）。</span></div>` : ""}

    <div class="kpi-grid">
      <div class="kpi-card info"><div class="kpi-label">合同金额 / 已确认收入</div><div class="kpi-value">${fmtMoney(m.contract_amount)}</div><div class="kpi-sub">已确认收入 ${fmtMoney(m.recognized_revenue)}</div></div>
      <div class="kpi-card ${m.cost_alert_level === "红" ? "danger" : m.cost_alert_level === "橙" ? "warn" : "ok"}"><div class="kpi-label">预计完工成本 (EAC)</div><div class="kpi-value">${fmtMoney(m.eac_cost)}</div><div class="kpi-sub">目标 ${fmtMoney(m.target_cost)} · 已发 ${fmtMoney(m.actual_cost)} + 剩余 ${fmtMoney(m.etc_cost)}</div></div>
      <div class="kpi-card ${m.margin_alert ? "danger" : "ok"}"><div class="kpi-label">预计完工毛利率</div><div class="kpi-value ${m.margin_alert ? "text-red" : "text-green"}">${m.estimated_margin_rate}%</div><div class="kpi-sub">控制线 ${m.target_margin_rate}% · ${esc(m.margin_status)}</div></div>
      <div class="kpi-card ${m.net_cash_flow < 0 ? "danger" : "ok"}"><div class="kpi-label">净现金流（回款 − 现金支出）</div><div class="kpi-value ${m.net_cash_flow < 0 ? "text-red" : "text-green"}">${fmtMoney(m.net_cash_flow)}</div><div class="kpi-sub">回款 ${fmtMoney(m.received_amount)} · 支出 ${fmtMoney(m.cash_outflow_amount)}</div></div>
      <div class="kpi-card ${m.schedule.alert_level === "红" ? "danger" : m.schedule.alert_level === "橙" ? "warn" : "info"}"><div class="kpi-label">进度偏差（规则 2）</div><div class="kpi-value">${m.schedule.delay_ratio_pct > 0 ? "+" : ""}${m.schedule.delay_ratio_pct}%</div><div class="kpi-sub">${m.schedule.actual_elapsed_days} / ${m.schedule.planned_duration_days} 天 · ${alertBadge(m.schedule.alert_level, m.schedule.label)}</div></div>
    </div>

    <div class="tabs">
      <button class="tab-btn ${state.detailTab === "overview" ? "active" : ""}" data-tab="overview">概览、EAC 预测与成本结构偏差</button>
      <button class="tab-btn ${state.detailTab === "cost" ? "active" : ""}" data-tab="cost">工时、人工分摊与收支台账</button>
      <button class="tab-btn ${state.detailTab === "change" ? "active" : ""}" data-tab="change">变更、整改闭环与审计留痕</button>
    </div>

    <div id="detail-tab-body"></div>
  `;

  document.getElementById("detail-project-picker").addEventListener("change", (e) => {
    state.selectedProjectId = Number(e.target.value);
    renderProjectDetail(switchView);
  });
  document.getElementById("btn-detail-anomaly").addEventListener("click", () => openAnomalyDrawer(p.id));
  el.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.detailTab = btn.dataset.tab;
      renderProjectDetail(switchView);
    });
  });
  el.querySelectorAll("[data-trans]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const target = btn.dataset.trans;
      try {
        await api(`/api/projects/${p.id}/transition`, {
          method: "POST",
          body: JSON.stringify({ target_status: target, operator: getOperator(), reason: "工作台推进状态至 " + target }),
        });
        toast(`项目状态已更新为「${target}」`);
        await refreshProjectsCache();
        renderProjectDetail(switchView);
      } catch (err) { toast(err.message, "err"); }
    });
  });

  const initBtn = document.getElementById("btn-initiate-project");
  if (initBtn) {
    initBtn.addEventListener("click", async () => {
      const code = window.prompt("请输入正式项目编号（例如 XM-2026-099）：", p.project_code || "XM-2026-099");
      if (code === null) return;
      try {
        await api(`/api/projects/${p.id}/transition`, {
          method: "POST",
          body: JSON.stringify({ target_status: "已立项执行", project_code: code, operator: getOperator(), reason: "完成立项审批并编号" }),
        });
        toast("项目已完成立项并进入执行阶段");
        await refreshProjectsCache();
        renderProjectDetail(switchView);
      } catch (err) { toast(err.message, "err"); }
    });
  }
  const gotoSetBtn = document.getElementById("btn-goto-settlement");
  if (gotoSetBtn) gotoSetBtn.addEventListener("click", () => switchView("settlement", p.id));

  const body = document.getElementById("detail-tab-body");
  if (state.detailTab === "overview") renderOverviewTab(body, detail, bl, () => renderProjectDetail(switchView));
  else if (state.detailTab === "cost") renderCostTab(body, detail, () => renderProjectDetail(switchView));
  else renderChangeTab(body, detail, () => renderProjectDetail(switchView));
}

function renderOverviewTab(container, detail, bl, reload) {
  const p = detail.project;
  const m = detail.metrics;
  container.innerHTML = `
    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <h3><span class="tag-p0">P0</span>单项目成本与利润预测（同口径分组）</h3>
          <span class="muted">判断最终是否突破目标成本及是否亏损</span>
        </div>
        <div id="chart-single-forecast" class="chart-box-sm"></div>
      </div>
      <div class="card">
        <div class="card-header">
          <h3><span class="tag-p1">P1</span>项目成本结构与预算偏差图</h3>
          <span class="muted">主要失控项：<strong class="${m.top_overrun_category !== "无超支分项" ? "text-red" : "text-green"}">${esc(m.top_overrun_category)}</strong></span>
        </div>
        <div id="chart-cost-structure" class="chart-box-sm"></div>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header"><h3>当前基线与回款计划（${bl ? "v" + bl.version : "尚未录入"}）</h3></div>
        ${bl ? `
          <div class="table-wrap">
            <table>
              <thead><tr><th>回款节点</th><th>计划日期</th><th>计划金额</th><th>已核销</th><th>逾期</th><th>督办级别</th></tr></thead>
              <tbody>
                ${m.receivable.items.length === 0 ? `<tr><td colspan="6" class="muted">暂无回款计划节点</td></tr>` :
                  m.receivable.items.map((it) => `<tr>
                    <td>${esc(it.name)}</td><td>${esc(it.planned_date)}</td><td>${fmtMoney(it.planned_amount)}</td>
                    <td>${fmtMoney(it.received_covered)}</td>
                    <td class="${it.overdue_days >= 30 ? "text-red" : ""}">${it.overdue_days > 0 ? it.overdue_days + "天" : "-"}</td>
                    <td>${alertBadge(it.alert_level, it.supervision_level)}</td>
                  </tr>`).join("")}
              </tbody>
            </table>
          </div>
          <form id="form-progress" class="sub-panel" style="display:flex; gap:10px; align-items:flex-end; flex-wrap:wrap;">
            <div class="form-field"><label>实际已耗工期（天，计划 ${bl.planned_duration_days} 天）</label><input name="actual_elapsed_days" type="number" value="${bl.actual_elapsed_days}" style="width:160px;" /></div>
            <div class="form-field"><label>预计剩余完工成本 ETC（元）</label><input name="etc_cost" type="number" step="1000" value="${bl.etc_cost || 0}" style="width:170px;" /></div>
            <button class="btn btn-primary btn-sm" type="submit">保存进度与 ETC 并重算 EAC</button>
          </form>
        ` : `<p class="muted">当前项目尚无目标基线，请在右侧表单录入首版基线（v1）。</p>`}
      </div>

      <div class="card">
        <div class="card-header"><h3>录入 / 调整目标基线（自动保留历史版本）</h3></div>
        <form id="form-baseline" class="form-grid">
          <div class="form-field"><label>人力预算（元）</label><input name="labor_budget" type="number" value="${bl ? bl.labor_budget : 300000}" /></div>
          <div class="form-field"><label>分包/外协（元）</label><input name="subcontract_budget" type="number" value="${bl ? bl.subcontract_budget : 150000}" /></div>
          <div class="form-field"><label>软硬件/采购（元）</label><input name="procurement_budget" type="number" value="${bl ? bl.procurement_budget : 120000}" /></div>
          <div class="form-field"><label>差旅/专项（元）</label><input name="travel_special_budget" type="number" value="${bl ? bl.travel_special_budget : 40000}" /></div>
          <div class="form-field"><label>间接/税费（元）</label><input name="indirect_tax_budget" type="number" value="${bl ? bl.indirect_tax_budget : 40000}" /></div>
          <div class="form-field"><label>计划工期（天）</label><input name="planned_duration_days" type="number" value="${bl ? bl.planned_duration_days : 120}" /></div>
          <div class="form-field" style="grid-column:1 / -1;"><label>基线制定/调整依据 *</label><input name="change_reason" required placeholder="例如：立项评审通过 / 补充协议调整目标成本" /></div>
          <div style="grid-column:1 / -1;"><button class="btn btn-primary btn-sm" type="submit">保存为新版本基线</button></div>
        </form>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><h3>基线历史版本对比</h3></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>版本</th><th>状态</th><th>目标总成本</th><th>计划工期</th><th>调整依据</th><th>操作人 / 时间</th></tr></thead>
          <tbody>
            ${detail.baselines.length === 0 ? `<tr><td colspan="6" class="muted">暂无基线记录</td></tr>` :
              detail.baselines.map((b) => `<tr>
                <td><strong>v${b.version}</strong></td>
                <td>${b.is_current ? `<span class="badge badge-ok">当前生效</span>` : `<span class="badge badge-status">历史快照</span>`}</td>
                <td>${fmtFullMoney(b.total_target_cost)}</td><td>${b.planned_duration_days} 天</td>
                <td>${esc(b.change_reason)}</td><td>${esc(b.created_by)} · ${esc(b.created_at)}</td>
              </tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  renderSingleProjectCharts("chart-single-forecast", "chart-cost-structure", m);

  const fp = document.getElementById("form-progress");
  if (fp) {
    fp.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(fp);
      try {
        await api(`/api/projects/${p.id}/progress`, {
          method: "POST",
          body: JSON.stringify({
            actual_elapsed_days: Number(fd.get("actual_elapsed_days")),
            etc_cost: Number(fd.get("etc_cost")),
            operator: getOperator(),
            reason: "工作台更新实际工期与预计剩余成本 ETC",
          }),
        });
        toast("已更新进度与 ETC 并重算 EAC 预警");
        reload();
      } catch (err) { toast(err.message, "err"); }
    });
  }

  document.getElementById("form-baseline").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await api(`/api/projects/${p.id}/baselines`, {
        method: "POST",
        body: JSON.stringify({
          labor_budget: Number(fd.get("labor_budget")),
          subcontract_budget: Number(fd.get("subcontract_budget")),
          procurement_budget: Number(fd.get("procurement_budget")),
          travel_special_budget: Number(fd.get("travel_special_budget")),
          indirect_tax_budget: Number(fd.get("indirect_tax_budget")),
          planned_duration_days: Number(fd.get("planned_duration_days")),
          actual_elapsed_days: bl ? bl.actual_elapsed_days : 0,
          etc_cost: bl ? bl.etc_cost : 0,
          milestones: bl ? bl.milestones : [],
          payment_plan: bl ? bl.payment_plan : [],
          change_reason: fd.get("change_reason"),
          operator: getOperator(),
        }),
      });
      toast("新版本基线已保存并留痕");
      reload();
    } catch (err) { toast(err.message, "err"); }
  });
}

function renderCostTab(container, detail, reload) {
  const p = detail.project;
  container.innerHTML = `
    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <h3>月度人工成本分摊归集</h3>
          <button class="btn btn-primary btn-sm" id="btn-settle-labor">一键归集已审核工时 (${detail.pending_labor_count}条 · ${fmtFullMoney(detail.pending_labor_allocation)})</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>日期</th><th>人员</th><th>工时</th><th>分摊快照</th><th>审核状态</th><th>归集状态</th></tr></thead>
            <tbody>
              ${detail.timesheets.length === 0 ? `<tr><td colspan="6" class="muted">暂无工时记录，可前往「一日一填报」录入</td></tr>` :
                detail.timesheets.map((t) => `<tr>
                  <td>${esc(t.work_date)}</td><td>${esc(t.employee_name)}</td><td>${t.hours}h</td>
                  <td>${fmtFullMoney(t.allocated_cost)}</td>
                  <td><span class="badge ${t.review_status === "已审核" ? "badge-ok" : t.review_status === "异常" ? "badge-红" : "badge-黄"}">${esc(t.review_status)}</span></td>
                  <td>${t.settled_to_ledger ? "已归集" : "待归集"}</td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3>新增成本 / 收入 / 回款 / 现金支出流水</h3></div>
        <form id="form-ledger" class="form-grid">
          <div class="form-field"><label>台账类型（区分权责与现金口径）</label>
            <select name="entry_type">
              <option value="实际成本">实际成本（权责口径 · 受规则1/5拦截）</option>
              <option value="现金支出">现金支出（现金流出 · 计算资金缺口）</option>
              <option value="收入确认">收入确认（权责口径）</option>
              <option value="开票记录">开票记录</option>
              <option value="回款到账">回款到账（现金流入）</option>
            </select>
          </div>
          <div class="form-field"><label>细类（对应 5 大成本分项）</label>
            <select name="category">
              <option value="人力成本">人力成本</option><option value="分包/外协">分包/外协</option>
              <option value="软硬件/采购">软硬件/采购</option><option value="差旅/专项">差旅/专项</option>
              <option value="间接/税费">间接/税费</option><option value="阶段结算">阶段结算</option>
              <option value="合同回款">合同回款</option>
            </select>
          </div>
          <div class="form-field"><label>金额（元）*</label><input name="amount" type="number" step="0.01" required placeholder="例如 150000" /></div>
          <div class="form-field"><label>发生日期</label><input name="occurred_date" type="date" value="${todayStr()}" /></div>
          <div class="form-field" style="grid-column:1 / -1;"><label>摘要 / 凭证依据</label><input name="description" placeholder="例如：二期服务器采购付款 / 终验尾款到账" /></div>
          <div style="grid-column:1 / -1;"><button class="btn btn-primary btn-sm" type="submit">记入收支台账</button></div>
        </form>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><h3>成本与收支流水台账</h3></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>发生日期</th><th>类型</th><th>细类</th><th>金额</th><th>说明/依据</th><th>操作人</th></tr></thead>
          <tbody>
            ${detail.ledgers.length === 0 ? `<tr><td colspan="6" class="muted">暂无台账流水</td></tr>` :
              detail.ledgers.map((l) => {
                const badgeCls = l.entry_type === "实际成本" ? "badge-橙" : l.entry_type === "现金支出" ? "badge-红" : l.entry_type === "回款到账" ? "badge-ok" : "badge-蓝";
                return `<tr>
                  <td>${esc(l.occurred_date)}</td><td><span class="badge ${badgeCls}">${esc(l.entry_type)}</span></td>
                  <td>${esc(l.category)}</td><td><strong>${fmtFullMoney(l.amount)}</strong></td>
                  <td>${esc(l.description)}</td><td>${esc(l.operator)}</td>
                </tr>`;
              }).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById("btn-settle-labor").addEventListener("click", async () => {
    try {
      await api(`/api/projects/${p.id}/timesheets/settle`, { method: "POST", body: JSON.stringify({ operator: getOperator() }) });
      toast("已审核工时已按分摊快照归集至实际成本台账");
      reload();
    } catch (err) { toast(err.message, "err"); }
  });

  document.getElementById("form-ledger").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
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
      toast("流水已记账并实时重算指标");
      reload();
    } catch (err) { toast(err.message, "err"); }
  });
}

function renderChangeTab(container, detail, reload) {
  const p = detail.project;
  container.innerHTML = `
    <div class="grid-2">
      <div class="card">
        <div class="card-header"><h3>发起变更申请 / 登记整改任务</h3></div>
        <form id="form-change-risk" class="form-grid">
          <div class="form-field"><label>记录类型</label>
            <select name="record_type">
              <option value="变更申请">变更申请（获批自动刷新基线版本）</option>
              <option value="风险预警">风险预警（责任人/期限/进度闭环）</option>
            </select>
          </div>
          <div class="form-field"><label>变更分级</label>
            <select name="change_level"><option value="一般变更">一般变更</option><option value="重要变更">重要变更</option><option value="重大变更">重大变更</option></select>
          </div>
          <div class="form-field"><label>类别</label>
            <select name="category">
              <option value="预算">预算</option><option value="工期">工期</option><option value="范围">范围</option>
              <option value="成本风险">成本风险</option><option value="进度风险">进度风险</option><option value="回款风险">回款风险</option>
            </select>
          </div>
          <div class="form-field"><label>预警等级</label>
            <select name="alert_level"><option value="黄">黄</option><option value="橙">橙</option><option value="红">红</option><option value="蓝">蓝</option></select>
          </div>
          <div class="form-field"><label>责任人</label><input name="owner" value="${esc(p.project_manager)}" /></div>
          <div class="form-field"><label>整改/审批期限</label><input name="due_date" type="date" value="${todayStr()}" /></div>
          <div class="form-field"><label>预算影响（元）</label><input name="impact_budget_delta" type="number" value="0" /></div>
          <div class="form-field"><label>工期影响（天）</label><input name="impact_days_delta" type="number" value="0" /></div>
          <div class="form-field" style="grid-column:1 / -1;"><label>标题 *</label><input name="title" required placeholder="例如：客户新增接口导致采购预算追加 20 万" /></div>
          <div class="form-field" style="grid-column:1 / -1;"><label>原因说明 / 整改措施</label><textarea name="rectification_plan" rows="2"></textarea></div>
          <div style="grid-column:1 / -1;"><button class="btn btn-primary btn-sm" type="submit">提交记录</button></div>
        </form>
      </div>

      <div class="card">
        <div class="card-header"><h3>变更与整改跟踪清单</h3></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>类型/分级</th><th>标题与责任追踪</th><th>状态/进度</th><th>操作</th></tr></thead>
            <tbody>
              ${detail.changes_and_risks.length === 0 ? `<tr><td colspan="4" class="muted">暂无变更或风险记录</td></tr>` :
                detail.changes_and_risks.map((r) => `<tr>
                  <td>${alertBadge(r.alert_level, r.record_type)}<div class="muted">${esc(r.change_level || r.category)}</div></td>
                  <td>
                    <strong>${esc(r.title)}</strong>
                    <div class="muted">责任人：${esc(r.owner || p.project_manager)} · 期限：${esc(r.due_date || "未设")}</div>
                    ${r.rectification_plan ? `<div class="muted">措施：${esc(r.rectification_plan)}</div>` : ""}
                  </td>
                  <td><span class="badge badge-status">${esc(r.approval_status)}</span><div class="muted">${r.progress_pct}%</div></td>
                  <td>
                    ${r.record_type === "变更申请" && r.approval_status === "待审批" ? `
                      <button class="btn btn-success btn-sm" data-handle="${r.id}" data-status="已批准">批准</button>
                      <button class="btn btn-secondary btn-sm" data-handle="${r.id}" data-status="已驳回">驳回</button>
                    ` : ""}
                    ${r.record_type === "风险预警" && r.approval_status !== "已闭环" ? `
                      <button class="btn btn-primary btn-sm" data-handle="${r.id}" data-status="已闭环">整改闭环</button>
                    ` : ""}
                  </td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><h3>全链路审计留痕（最近 60 条）</h3></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>时间</th><th>操作人</th><th>动作</th><th>对象</th><th>变更依据 / 说明</th></tr></thead>
          <tbody>
            ${detail.audits.map((a) => `<tr>
              <td style="white-space:nowrap;">${esc(a.created_at)}</td><td>${esc(a.operator)}</td>
              <td><span class="badge badge-status">${esc(a.action)}</span></td>
              <td>${esc(a.entity_type)} #${a.entity_id || "-"}</td><td>${esc(a.reason)}</td>
            </tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById("form-change-risk").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await api(`/api/projects/${p.id}/changes`, {
        method: "POST",
        body: JSON.stringify({
          record_type: fd.get("record_type"),
          change_level: fd.get("change_level"),
          category: fd.get("category"),
          alert_level: fd.get("alert_level"),
          owner: fd.get("owner"),
          due_date: fd.get("due_date"),
          impact_budget_delta: Number(fd.get("impact_budget_delta")),
          impact_days_delta: Number(fd.get("impact_days_delta")),
          title: fd.get("title"),
          description: fd.get("rectification_plan"),
          rectification_plan: fd.get("rectification_plan"),
          operator: getOperator(),
        }),
      });
      toast("变更/整改记录已提交并留痕");
      reload();
    } catch (err) { toast(err.message, "err"); }
  });

  container.querySelectorAll("[data-handle]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        await api(`/api/changes/${btn.dataset.handle}/handle`, {
          method: "POST",
          body: JSON.stringify({ approval_status: btn.dataset.status, approver: getOperator(), reason: "工作台操作：" + btn.dataset.status }),
        });
        toast(`已更新状态为「${btn.dataset.status}」`);
        reload();
      } catch (err) { toast(err.message, "err"); }
    });
  });
}
