/** 视图 3：项目详情工作台（EAC 预测 + 11 项成本偏差 + 涉密/满意度/自定义管理字段 + 90 天分包借款） */

import { state, todayStr } from "../state.js?v=2.3.0";
import { alertBadge, api, esc, fmtFullMoney, fmtMoney, getOperator, refreshProjectsCache, toast } from "../api.js?v=2.3.0";
import { openAnomalyDrawer } from "../anomaly_drawer.js?v=2.3.0";
import { renderSingleProjectCharts } from "../charts.js?v=2.3.0";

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
  const loan = m.subcontract_loan || { outstanding_loan_amount: 0, max_loan_days: 0, overdue_90_days: false };
  const sealed = p.status === "决算中" || p.status === "已关闭" || p.status === "已终止";
  const el = document.getElementById("view-detail");

  el.innerHTML = `
    <div class="card" style="padding:12px 16px;">
      <div class="filter-bar" style="margin-bottom:8px; justify-content:space-between;">
        <div style="display:flex; gap:10px; align-items:center; flex-wrap:wrap;">
          <strong>切换项目：</strong>
          <select id="detail-project-picker" style="min-width:290px;">
            ${state.projectsCache.map((x) => `<option value="${x.project.id}" ${x.project.id === p.id ? "selected" : ""}>[${esc(x.project.project_code || x.project.opportunity_code || "未编号")}] ${esc(x.project.name)} (${esc(x.project.status)})</option>`).join("")}
          </select>
          ${alertBadge(m.overall_alert_level, m.alert_reasons.join(" / ") || "综合健康")}
          <span class="badge ${sealed ? "badge-sealed" : "badge-status"}">${esc(p.status)}</span>
          ${p.is_confidential ? `<span class="badge ${p.confidential_approved ? "badge-ok" : "badge-红"}">${p.confidential_approved ? "涉密·已定密" : "涉密·待保密办审核"}</span>` : ""}
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="btn btn-secondary btn-sm" id="btn-detail-anomaly">异常归因与整改闭环</button>
          ${p.status === "商机筹备" ? `<button class="btn btn-primary btn-sm" id="btn-initiate-project">正式立项转入执行</button>` : ""}
          ${p.status === "已立项执行" ? `<button class="btn btn-secondary btn-sm" data-trans="验收中">推进至验收中</button>` : ""}
          ${(p.status === "已立项执行" || p.status === "验收中") ? `<button class="btn btn-danger btn-sm" data-trans="决算中">进入决算封口</button>` : ""}
          ${p.status === "决算中" ? `<button class="btn btn-primary btn-sm" id="btn-goto-settlement">前往决算复盘与关闭</button>` : ""}
        </div>
      </div>
      <div class="muted" style="display:flex; flex-wrap:wrap; gap:14px;">
        <span>商机编号：<strong>${esc(p.opportunity_code || "-")}</strong></span>
        <span>甲方单位：<strong>${esc(p.customer_name || "未填")}</strong></span>
        <span>合同号：<strong>${esc(p.contract_no || "-")}</strong>（${esc(p.initiation_basis || "商机阶段")}）</span>
        <span>分类：<strong>${esc(p.business_type)} · ${esc(p.scale_level)} · ${esc(p.source)} · ${esc(p.decision_type)}</strong></span>
        <span>满意度：<strong>${p.satisfaction_score != null ? p.satisfaction_score + "分" : "待评价"}</strong></span>
      </div>
    </div>

    ${p.status === "商机筹备" ? `<div class="banner banner-yellow"><span>第 7/8/61 条提示：该项目尚处商机筹备阶段，系统已锁定工时、成本与变更。正式立项前须录入基线、编号及必填管理字段${p.is_confidential && !p.confidential_approved ? "，且须先通过保密办定密审核" : ""}。</span></div>` : ""}
    ${loan.overdue_90_days ? `<div class="banner banner-red"><span>第 27 条分包借款红线预警：该项目存在在途分包借款 ${fmtMoney(loan.outstanding_loan_amount)}，最长已达 ${loan.max_loan_days} 天（超过 90 天上限），客户回款到账后须优先冲抵！</span></div>` : ""}
    ${sealed ? `<div class="banner banner-red"><span>第 50 条封口生效：项目当前处于「${esc(p.status)}」，系统强制拦截新增变更、基线调整与新增采购/成本/借款（允许补充回款与借款冲抵）。</span></div>` : ""}

    <div class="kpi-grid">
      <div class="kpi-card info"><div class="kpi-label">合同金额（含税） / 确认收入</div><div class="kpi-value">${fmtMoney(m.contract_amount)}</div><div class="kpi-sub">已确认收入 ${fmtMoney(m.recognized_revenue)}</div></div>
      <div class="kpi-card ${m.cost_alert_level === "红" ? "danger" : m.cost_alert_level === "橙" ? "warn" : "ok"}"><div class="kpi-label">预计完工成本 (EAC)</div><div class="kpi-value">${fmtMoney(m.eac_cost)}</div><div class="kpi-sub">目标 ${fmtMoney(m.target_cost)} · 已发 ${fmtMoney(m.actual_cost)} + ETC ${fmtMoney(m.etc_cost)}</div></div>
      <div class="kpi-card ${m.margin_alert ? "danger" : "ok"}"><div class="kpi-label">预计完工毛利率</div><div class="kpi-value ${m.margin_alert ? "text-red" : "text-green"}">${m.estimated_margin_rate}%</div><div class="kpi-sub">控制线 ${m.target_margin_rate}% · ${esc(m.margin_status)}</div></div>
      <div class="kpi-card ${m.net_cash_flow < 0 ? "danger" : "ok"}"><div class="kpi-label">净现金流（回款 − 现金支出）</div><div class="kpi-value ${m.net_cash_flow < 0 ? "text-red" : "text-green"}">${fmtMoney(m.net_cash_flow)}</div><div class="kpi-sub">回款 ${fmtMoney(m.received_amount)} · 在途借款 ${fmtMoney(loan.outstanding_loan_amount)}</div></div>
      <div class="kpi-card ${m.schedule.alert_level === "红" ? "danger" : m.schedule.alert_level === "橙" ? "warn" : "info"}"><div class="kpi-label">进度偏差（第 17/44 条）</div><div class="kpi-value">${m.schedule.delay_ratio_pct > 0 ? "+" : ""}${m.schedule.delay_ratio_pct}%</div><div class="kpi-sub">${m.schedule.actual_elapsed_days}/${m.schedule.planned_duration_days}天 · ${esc(m.schedule.supervision_owner)}</div></div>
    </div>

    <div class="tabs">
      <button class="tab-btn ${state.detailTab === "overview" ? "active" : ""}" data-tab="overview">概览、EAC 预测与管理字段</button>
      <button class="tab-btn ${state.detailTab === "cost" ? "active" : ""}" data-tab="cost">工时、分包借款与收支台账</button>
      <button class="tab-btn ${state.detailTab === "change" ? "active" : ""}" data-tab="change">变更自动分级、整改与审计</button>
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
  const fieldDefs = (state.meta.management_fields || []).filter((f) => {
    if (!f.is_active) return false;
    if (f.applicable_business_types.length && !f.applicable_business_types.includes(p.business_type)) return false;
    if (f.applicable_scale_levels.length && !f.applicable_scale_levels.includes(p.scale_level)) return false;
    return true;
  });
  const cf = p.custom_fields || {};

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
          <h3><span class="tag-p1">P1</span>标准成本科目预算偏差图（附件 5/13）</h3>
          <span class="muted">主要失控项：<strong class="${m.top_overrun_category !== "无超支分项" ? "text-red" : "text-green"}">${esc(m.top_overrun_category)}</strong></span>
        </div>
        <div id="chart-cost-structure" class="chart-box-sm"></div>
      </div>
    </div>

    <!-- 自定义管理字段、满意度与涉密定密维护 -->
    <div class="card">
      <div class="card-header">
        <h3>项目专项管理字段、客户满意度（附件 19）与涉密定密</h3>
        <span class="muted">动态加载适用于「${esc(p.business_type)} / ${esc(p.scale_level)}」的管理字段</span>
      </div>
      <form id="form-profile-cf" class="form-grid">
        <div class="form-field"><label>客户满意度得分（0~100，&lt;80橙灯）</label><input name="satisfaction_score" type="number" step="0.5" min="0" max="100" value="${p.satisfaction_score ?? ""}" placeholder="例如 92" /></div>
        <div class="form-field"><label>合同编号</label><input name="contract_no" value="${esc(p.contract_no || "")}" /></div>
        <div class="form-field" style="justify-content:center;">
          <label><input type="checkbox" name="confidential_approved" ${p.confidential_approved ? "checked" : ""} /> 涉密项目已获保密办定密审核</label>
        </div>
        ${fieldDefs.map((f) => {
          const val = cf[f.field_key] ?? "";
          if (f.field_type === "select") {
            return `<div class="form-field"><label>${esc(f.label)} <span class="muted">(${esc(f.required_stage)})</span></label>
              <select data-edit-cf="${esc(f.field_key)}">
                <option value="">请选择</option>
                ${f.options.map((o) => `<option value="${esc(o)}" ${String(val) === o ? "selected" : ""}>${esc(o)}</option>`).join("")}
              </select></div>`;
          }
          const itype = f.field_type === "number" ? "number" : f.field_type === "date" ? "date" : "text";
          return `<div class="form-field"><label>${esc(f.label)} <span class="muted">(${esc(f.required_stage)})</span></label><input type="${itype}" data-edit-cf="${esc(f.field_key)}" value="${esc(val)}" /></div>`;
        }).join("")}
        <div style="grid-column:1 / -1;"><button class="btn btn-primary btn-sm" type="submit">保存主档与管理字段</button></div>
      </form>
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
        ` : `<p class="muted">当前项目尚无目标基线，请在右侧录入首版基线（v1）。</p>`}
      </div>

      <div class="card">
        <div class="card-header"><h3>录入 / 调整目标基线（自动保留历史版本）</h3></div>
        <form id="form-baseline" class="form-grid">
          <div class="form-field"><label>1.1 自有员工成本（元）</label><input name="ci_own_labor" type="number" value="${bl?.cost_items?.["自有员工成本"] ?? bl?.labor_budget ?? 300000}" /></div>
          <div class="form-field"><label>1.2 劳务派遣成本（元）</label><input name="ci_dispatch_labor" type="number" value="${bl?.cost_items?.["劳务派遣成本"] ?? 0}" /></div>
          <div class="form-field"><label>1.3 外协服务费（元）</label><input name="ci_subcontract" type="number" value="${bl?.cost_items?.["外协服务费"] ?? bl?.subcontract_budget ?? 150000}" /></div>
          <div class="form-field"><label>1.4 软硬件采购/租赁（元）</label><input name="ci_procurement" type="number" value="${bl?.cost_items?.["软硬件采购/租赁费"] ?? bl?.procurement_budget ?? 120000}" /></div>
          <div class="form-field"><label>1.6 差旅/其他直接费（元）</label><input name="ci_travel" type="number" value="${bl?.cost_items?.["其他直接费(差旅/招待/交通)"] ?? bl?.travel_special_budget ?? 40000}" /></div>
          <div class="form-field"><label>4.2 税费与公摊（元）</label><input name="ci_tax" type="number" value="${bl?.cost_items?.["税费"] ?? bl?.indirect_tax_budget ?? 40000}" /></div>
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

  document.getElementById("form-profile-cf").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const customFields = {};
    e.target.querySelectorAll("[data-edit-cf]").forEach((inp) => {
      customFields[inp.dataset.editCf] = inp.type === "number" && inp.value !== "" ? Number(inp.value) : inp.value;
    });
    const scoreRaw = fd.get("satisfaction_score");
    try {
      await api(`/api/projects/${p.id}/profile`, {
        method: "PUT",
        body: JSON.stringify({
          contract_no: fd.get("contract_no"),
          confidential_approved: Boolean(fd.get("confidential_approved")),
          satisfaction_score: scoreRaw !== "" ? Number(scoreRaw) : null,
          custom_fields: customFields,
          operator: getOperator(),
          reason: "更新主档扩展信息与自定义管理字段",
        }),
      });
      toast("主档与管理字段已更新并重算风险");
      reload();
    } catch (err) { toast(err.message, "err"); }
  });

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
          cost_items: {
            "自有员工成本": Number(fd.get("ci_own_labor") || 0),
            "劳务派遣成本": Number(fd.get("ci_dispatch_labor") || 0),
            "外协服务费": Number(fd.get("ci_subcontract") || 0),
            "软硬件采购/租赁费": Number(fd.get("ci_procurement") || 0),
            "其他直接费(差旅/招待/交通)": Number(fd.get("ci_travel") || 0),
            "税费": Number(fd.get("ci_tax") || 0),
          },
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
  const costCats = (state.meta.standard_cost_items || []).map((x) => x.name);

  container.innerHTML = `
    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <h3>月度人工成本分摊归集（附件 9：自有 / 劳务分列）</h3>
          <button class="btn btn-primary btn-sm" id="btn-settle-labor">一键归集已审核工时 (${detail.pending_labor_count}条 · ${fmtFullMoney(detail.pending_labor_allocation)})</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>日期</th><th>人员 / 类别</th><th>工时</th><th>分摊快照</th><th>审核状态</th><th>归集</th></tr></thead>
            <tbody>
              ${detail.timesheets.length === 0 ? `<tr><td colspan="6" class="muted">暂无工时记录，可前往「一日一填报」录入</td></tr>` :
                detail.timesheets.map((t) => `<tr>
                  <td>${esc(t.work_date)}</td>
                  <td>${esc(t.employee_name)}<div class="muted">${esc(t.staff_type || "自有人员")}</div></td>
                  <td>${t.hours}h</td><td>${fmtFullMoney(t.allocated_cost)}</td>
                  <td><span class="badge ${t.review_status === "已审核" ? "badge-ok" : t.review_status === "异常" ? "badge-红" : "badge-黄"}">${esc(t.review_status)}</span></td>
                  <td>${t.settled_to_ledger ? "已归集" : "待归集"}</td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3>新增成本 / 收入 / 回款 / 现金支出 / 分包借款流水</h3></div>
        <form id="form-ledger" class="form-grid">
          <div class="form-field"><label>台账类型（含第 27 条分包借款）</label>
            <select name="entry_type">
              <option value="实际成本">实际成本（权责口径 · 受第7/50条拦截）</option>
              <option value="现金支出">现金支出（现金流出 · 计算资金缺口）</option>
              <option value="分包借款">分包借款（第27条 · 期限≤90天）</option>
              <option value="借款冲抵">借款冲抵（回款到账优先冲抵）</option>
              <option value="收入确认">收入确认（权责口径）</option>
              <option value="开票记录">开票记录</option>
              <option value="回款到账">回款到账（现金流入）</option>
            </select>
          </div>
          <div class="form-field"><label>标准科目（附件 5/13）</label>
            <select name="category">
              ${costCats.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("")}
              <option value="阶段结算">阶段结算</option>
              <option value="合同回款">合同回款</option>
              <option value="外协加急付款借款">外协加急付款借款</option>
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
          <thead><tr><th>发生日期</th><th>类型</th><th>科目/细类</th><th>金额</th><th>说明/依据</th><th>操作人</th></tr></thead>
          <tbody>
            ${detail.ledgers.length === 0 ? `<tr><td colspan="6" class="muted">暂无台账流水</td></tr>` :
              detail.ledgers.map((l) => {
                const badgeCls = l.entry_type === "实际成本" ? "badge-橙" : l.entry_type === "现金支出" || l.entry_type === "分包借款" ? "badge-红" : l.entry_type === "回款到账" || l.entry_type === "借款冲抵" ? "badge-ok" : "badge-蓝";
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
      toast("已按自有/劳务分列归集至实际成本台账");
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
        <div class="card-header"><h3>发起变更申请（第12条自动分级） / 登记整改任务</h3></div>
        <form id="form-change-risk" class="form-grid">
          <div class="form-field"><label>记录类型</label>
            <select name="record_type">
              <option value="变更申请">变更申请（>10%自动升重要、>20%自动升重大）</option>
              <option value="风险预警">风险预警（责任人/期限/进度闭环）</option>
            </select>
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
          <div class="form-field" style="grid-column:1 / -1;"><label>标题 *</label><input name="title" required placeholder="例如：客户新增接口导致预算追加 40 万" /></div>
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
      toast("变更/整改记录已提交（已按第12条自动判定变更分级）");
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
