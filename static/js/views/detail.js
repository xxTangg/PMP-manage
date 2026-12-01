/** 单项目体检：按三个经营问题视角组织（经营概况 / 变化复核 / 数据依据） */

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
    document.getElementById("view-detail").innerHTML = `<div class="card">暂无项目数据，请先上传 Excel 经营台账。</div>`;
    return;
  }

  // 兼容旧 tab 名映射到新三视角
  if (!["overview", "changes", "evidence"].includes(state.detailTab)) {
    state.detailTab = "overview";
  }

  const detail = await api("/api/projects/" + state.selectedProjectId);
  const p = detail.project;
  const m = detail.metrics;
  const bl = detail.current_baseline;
  const srcLabel = (detail.source_summary && detail.source_summary.source_label) || `数据截止 ${m.as_of_date}`;
  const el = document.getElementById("view-detail");

  el.innerHTML = `
    <div class="card" style="padding:12px 16px;">
      <div class="filter-bar" style="margin-bottom:6px; justify-content:space-between;">
        <div style="display:flex; gap:10px; align-items:center; flex-wrap:wrap;">
          <select id="detail-project-picker" style="min-width:260px; font-weight:600;">
            ${state.projectsCache.map((x) => `<option value="${x.project.id}" ${x.project.id === p.id ? "selected" : ""}>[${esc(x.project.project_code || "未编号")}] ${esc(x.project.name)}</option>`).join("")}
          </select>
          ${alertBadge(m.overall_alert_level)}
          <span class="badge badge-status">${esc(p.status)}</span>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="btn btn-primary btn-sm" id="btn-detail-upload">上传更新 Excel</button>
          <button class="btn btn-secondary btn-sm" id="btn-detail-anomaly">异常摘要抽屉</button>
          ${p.status === "已立项执行" ? `<button class="btn btn-secondary btn-sm" id="btn-detail-to-accept">进入验收</button>` : ""}
          ${p.status !== "商机筹备" ? `<button class="btn btn-secondary btn-sm" id="btn-detail-to-settle">${p.status === "验收中" ? "前往决算封口" : "决算复盘"}</button>` : ""}
        </div>
      </div>
      <div class="meta-strip" style="margin-bottom:0;">
        <span>甲方：<strong>${esc(p.customer_name || "未填")}</strong></span>
        <span>项目经理：<strong>${esc(p.project_manager)}</strong>（${esc(p.branch)}）</span>
        <span>类型：<strong>${esc(p.business_type)} · ${esc(p.scale_level)}</strong></span>
        <span>数据来源：<strong>${esc(srcLabel)}</strong></span>
      </div>
    </div>

    ${p.status === "商机筹备" ? (() => {
      const reqFields = (state.meta.management_fields || []).filter((f) => {
        if (!f.is_active) return false;
        if (f.applicable_business_types.length && !f.applicable_business_types.includes(p.business_type)) return false;
        if (f.applicable_scale_levels.length && !f.applicable_scale_levels.includes(p.scale_level)) return false;
        return f.required_stage === "商机筹备" || f.required_stage === "已立项执行";
      });
      const existingCf = p.custom_fields || {};
      const cfHtml = reqFields.map((f) => {
        const cur = existingCf[f.field_key] ?? "";
        if (f.field_type === "select") {
          return `<div class="form-field"><label>${esc(f.label)} <span class="text-red">*</span></label>
            <select data-init-cf="${esc(f.field_key)}" required>
              <option value="">请选择</option>
              ${(f.options || []).map((o) => `<option value="${esc(o)}" ${String(cur) === String(o) ? "selected" : ""}>${esc(o)}</option>`).join("")}
            </select></div>`;
        }
        const inpType = f.field_type === "number" ? "number" : f.field_type === "date" ? "date" : "text";
        return `<div class="form-field"><label>${esc(f.label)} <span class="text-red">*</span></label>
          <input type="${inpType}" data-init-cf="${esc(f.field_key)}" value="${esc(cur)}" required /></div>`;
      }).join("");
      return `
      <div class="card" style="border-color:var(--primary);">
        <div class="card-header">
          <div>
            <h3>商机转正式立项（第 7/8/9 条）</h3>
            <div class="muted">补齐正式项目编号、阶段必填管理字段与首版目标成本基线后即可转为「已立项执行」，解锁工时、成本台账与决算闭环</div>
          </div>
        </div>
        <form id="form-initiate-project" class="form-grid">
          <div class="form-field"><label>正式项目编号 <span class="text-red">*</span></label><input name="project_code" required value="${esc(p.project_code || "")}" placeholder="例如：XM-2026-099" /></div>
          ${cfHtml}
          ${!bl ? `
            <div class="form-field"><label>自有员工预算（元）</label><input name="ci_own_labor" type="number" value="${Math.round(p.contract_amount * 0.35)}" /></div>
            <div class="form-field"><label>外协服务预算（元）</label><input name="ci_subcontract" type="number" value="${Math.round(p.contract_amount * 0.2)}" /></div>
            <div class="form-field"><label>采购/租赁预算（元）</label><input name="ci_procurement" type="number" value="${Math.round(p.contract_amount * 0.2)}" /></div>
            <div class="form-field"><label>计划工期（天）</label><input name="planned_duration_days" type="number" value="120" /></div>
          ` : `<div class="form-field"><label>首版基线</label><input value="已存在 v${bl.version}" disabled /></div>`}
          <div class="form-field" style="justify-content:flex-end;">
            <button class="btn btn-primary btn-sm" type="submit">保存基线并转为正式立项</button>
          </div>
        </form>
      </div>`;
    })() : ""}

    <div class="tabs">
      <button class="tab-btn ${state.detailTab === "overview" ? "active" : ""}" data-tab="overview">经营概况</button>
      <button class="tab-btn ${state.detailTab === "changes" ? "active" : ""}" data-tab="changes">变化复核 (${(detail.snapshots || []).length}期)</button>
      <button class="tab-btn ${state.detailTab === "evidence" ? "active" : ""}" data-tab="evidence">数据依据与明细</button>
    </div>

    <div id="detail-tab-body"></div>
  `;

  document.getElementById("detail-project-picker").addEventListener("change", (e) => {
    state.selectedProjectId = Number(e.target.value);
    renderProjectDetail(switchView);
  });
  document.getElementById("btn-detail-upload").addEventListener("click", () => switchView("imports"));
  document.getElementById("btn-detail-anomaly").addEventListener("click", () => openAnomalyDrawer(p.id));
  const toAcceptBtn = document.getElementById("btn-detail-to-accept");
  if (toAcceptBtn) {
    toAcceptBtn.addEventListener("click", async () => {
      try {
        await api(`/api/projects/${p.id}/transition`, {
          method: "POST",
          body: JSON.stringify({ target_status: "验收中", operator: getOperator(), reason: "项目完工进入验收阶段" }),
        });
        toast("项目状态已更新为「验收中」");
        await refreshProjectsCache();
        renderProjectDetail(switchView);
      } catch (err) { toast(err.message, "err"); }
    });
  }
  const toSettleBtn = document.getElementById("btn-detail-to-settle");
  if (toSettleBtn) {
    toSettleBtn.addEventListener("click", () => switchView("settlement", p.id));
  }
  const formInit = document.getElementById("form-initiate-project");
  if (formInit) {
    formInit.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(formInit);
      const code = String(fd.get("project_code") || "").trim();
      const updatedCf = Object.assign({}, p.custom_fields || {});
      let hasCf = false;
      formInit.querySelectorAll("[data-init-cf]").forEach((inp) => {
        if (inp.value !== "") {
          updatedCf[inp.dataset.initCf] = inp.type === "number" ? Number(inp.value) : inp.value;
          hasCf = true;
        }
      });
      try {
        if (hasCf) {
          await api(`/api/projects/${p.id}/profile`, {
            method: "PUT",
            body: JSON.stringify({ custom_fields: updatedCf, operator: getOperator(), reason: "补齐正式立项阶段必填管理字段" }),
          });
        }
        if (!bl) {
          await api(`/api/projects/${p.id}/baselines`, {
            method: "POST",
            body: JSON.stringify({
              cost_items: {
                "自有员工成本": Number(fd.get("ci_own_labor") || 0),
                "外协服务费": Number(fd.get("ci_subcontract") || 0),
                "软硬件采购/租赁费": Number(fd.get("ci_procurement") || 0),
              },
              planned_duration_days: Number(fd.get("planned_duration_days") || 120),
              actual_elapsed_days: 0,
              etc_cost: 0,
              change_reason: "商机转正式立项首版基线 v1",
              operator: getOperator(),
            }),
          });
        }
        await api(`/api/projects/${p.id}/transition`, {
          method: "POST",
          body: JSON.stringify({
            target_status: "已立项执行",
            project_code: code,
            operator: getOperator(),
            reason: "商机筹备转为正式立项执行",
          }),
        });
        toast(`项目「${p.name}」已正式立项并进入执行阶段`);
        await refreshProjectsCache();
        renderProjectDetail(switchView);
      } catch (err) { toast(err.message, "err"); }
    });
  }
  el.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.detailTab = btn.dataset.tab;
      renderProjectDetail(switchView);
    });
  });

  const body = document.getElementById("detail-tab-body");
  const reload = () => renderProjectDetail(switchView);
  if (state.detailTab === "overview") renderOverviewPerspective(body, detail);
  else if (state.detailTab === "changes") renderChangesPerspective(body, detail, reload);
  else renderEvidencePerspective(body, detail, bl, reload, switchView);
}

/** 视角 1：经营概况（目前经营怎么样？哪里出了问题？） */
function renderOverviewPerspective(container, detail) {
  const m = detail.metrics;
  const findings = detail.findings || [];
  const gaps = detail.data_gaps || [];
  const correlations = detail.correlations || [];
  const lc = detail.latest_change || null;
  const riskChangeMap = {};
  if (lc && lc.risk_changes) {
    lc.risk_changes.forEach((rc) => { riskChangeMap[rc.finding_key] = rc; });
  }

  container.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">合同金额 / 确认收入</div>
        <div class="kpi-value">${fmtMoney(m.contract_amount)}</div>
        <div class="kpi-sub">已确认收入 ${fmtMoney(m.recognized_revenue)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">实际成本 / 完工预测</div>
        <div class="kpi-value ${m.actual_cost_alert_level === "红" ? "text-red" : m.actual_cost_alert_level === "橙" ? "text-orange" : ""}">${fmtMoney(m.actual_cost)}</div>
        <div class="kpi-sub">目标 ${fmtMoney(m.target_cost)} · ${m.eac_reliable ? `EAC ${fmtMoney(m.eac_cost)}` : "缺ETC未预测"}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">预计毛利率</div>
        <div class="kpi-value ${m.margin_alert ? "text-red" : ""}">${m.estimated_margin_reliable ? `${m.estimated_margin_rate}%` : "未评估"}</div>
        <div class="kpi-sub">控制线 ${m.target_margin_rate}% · ${esc(m.margin_status)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">逾期回款 / 净现金流</div>
        <div class="kpi-value ${m.receivable.total_overdue_amount > 0 ? "text-red" : ""}">${fmtMoney(m.receivable.total_overdue_amount)}</div>
        <div class="kpi-sub">已回款 ${fmtMoney(m.received_amount)} · 净现金流 ${fmtMoney(m.net_cash_flow)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">进度与里程碑</div>
        <div class="kpi-value ${m.schedule.alert_level === "红" ? "text-red" : m.schedule.alert_level === "橙" ? "text-orange" : ""}">${m.schedule.max_milestone_delay_days > 0 ? `延期 ${m.schedule.max_milestone_delay_days}天` : (m.schedule.assessment_status === "data_missing" ? "未评估" : `${m.schedule.delay_ratio_pct >= 0 ? "+" : ""}${m.schedule.delay_ratio_pct}%`)}</div>
        <div class="kpi-sub">${esc(m.schedule.label)}</div>
      </div>
    </div>

    ${gaps.length ? `
      <div class="banner banner-yellow">
        <div>
          <strong>数据完整性提醒（缺失项未直接认定违规）：</strong>
          ${gaps.map((g) => `<div style="margin-top:2px;">• <strong>${esc(g.field)}</strong>：${esc(g.message)}</div>`).join("")}
        </div>
      </div>
    ` : ""}

    <div class="card">
      <div class="card-header">
        <h3>当前经营异常（${findings.length} 项）</h3>
        <span class="muted">默认展开重点异常，点击其余项可查看完整依据与制度条款</span>
      </div>
      ${findings.length === 0 ? `<p class="muted">当前已评估维度未发现达到预警阈值的经营异常。</p>` : `
        <div class="finding-list">
          ${findings.map((f, idx) => {
            const rc = riskChangeMap[f.finding_key] || null;
            const impactText = f.impact_amount > 0 ? `涉及 ${fmtMoney(f.impact_amount)}` : (f.risk_type === "进度风险" ? `偏差 ${f.impact_metric_value}天` : "");
            return `
              <details class="finding-item" ${idx === 0 ? "open" : ""}>
                <summary class="finding-summary">
                  <div class="finding-summary-main">
                    ${alertBadge(f.alert_level)}
                    <strong>${esc(f.risk_type)}</strong>
                    <span style="color:var(--border-strong);">｜</span>
                    <span>${esc(f.title)}</span>
                    ${impactText ? `<span style="color:var(--border-strong);">｜</span><span class="${f.alert_level === "红" ? "text-red" : ""}">${esc(impactText)}</span>` : ""}
                    ${rc ? `<span class="badge badge-status">${esc(rc.status)}</span>` : ""}
                  </div>
                  <span class="finding-chevron">▶</span>
                </summary>
                <div class="finding-body">
                  <div><span class="finding-row-label">异常事实与影响：</span>${esc(f.fact)} ${esc(f.impact)}</div>
                  <div><span class="finding-row-label">计算依据：</span>${esc(f.calculation_basis)}</div>
                  <div><span class="finding-row-label">制度依据：</span><code>${esc(f.policy_clause)}</code>（督办：${esc(f.supervision_level)}）</div>
                  <div><span class="finding-row-label">数据来源：</span><span class="muted">${esc((f.source_refs || []).join("；"))}</span></div>
                  <div><span class="finding-row-label">核查方向：</span>${esc((f.verify_actions || []).join("；"))}</div>
                </div>
              </details>
            `;
          }).join("")}
        </div>
      `}
      ${correlations.length ? `
        <div class="sub-panel" style="margin-top:12px;">
          <h4>关联风险核查提示</h4>
          ${correlations.map((c) => `<div style="font-size:12.5px; margin-bottom:6px;"><strong>${esc(c.pattern)}</strong>：${esc(c.verify_direction)} <span class="muted">（${esc(c.hypothesis_to_verify)}）</span></div>`).join("")}
        </div>
      ` : ""}
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <h3>成本与利润预测</h3>
          <span class="muted">${m.eac_reliable ? "含剩余完工预测" : "缺 ETC，按已发生成本展示"}</span>
        </div>
        <div id="chart-single-forecast" class="chart-box-sm"></div>
      </div>
      <div class="card">
        <div class="card-header">
          <h3>成本分项预算偏差</h3>
          <span class="muted">主要超支：${esc(m.top_overrun_category)}</span>
        </div>
        <div id="chart-cost-structure" class="chart-box-sm"></div>
      </div>
    </div>
  `;

  renderSingleProjectCharts("chart-single-forecast", "chart-cost-structure", m);
}

/** 视角 2：变化复核（相比上次，项目经营发生了什么变化？） */
function renderChangesPerspective(container, detail, reload) {
  const p = detail.project;
  const m = detail.metrics;
  const snapshots = detail.snapshots || [];
  let activeComparison = detail.latest_change || null;

  const renderBody = (comp) => {
    const md = comp ? comp.metric_deltas : null;
    const fmtDelta = (val, isMoney = true) => {
      if (val == null) return "不可比";
      if (isMoney) return `${val >= 0 ? "+" : ""}${fmtMoney(val)}`;
      return `${val >= 0 ? "+" : ""}${val}`;
    };

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h3>两期经营变化对比</h3>
            <div class="muted">保留原始基线 v1 与当前批准基线对照，区分真实经营改善与基线调整</div>
          </div>
          <div class="filter-bar" style="margin-bottom:0;">
            ${snapshots.length >= 2 ? `
              <select id="snap-prev-sel">
                ${snapshots.map((s, i) => `<option value="${s.id}" ${comp && comp.prev_snapshot_id === s.id ? "selected" : (i === 1 && !comp ? "selected" : "")}>上期：${esc(s.snapshot_date)} (#${s.id})</option>`).join("")}
              </select>
              <span class="muted">→</span>
              <select id="snap-curr-sel">
                ${snapshots.map((s, i) => `<option value="${s.id}" ${comp && comp.curr_snapshot_id === s.id ? "selected" : (i === 0 && !comp ? "selected" : "")}>本期：${esc(s.snapshot_date)} (#${s.id})</option>`).join("")}
              </select>
              <button class="btn btn-secondary btn-sm" id="btn-compare-snaps">重新对比</button>
            ` : ""}
            <button class="btn btn-primary btn-sm" id="btn-create-snapshot">生成本期快照</button>
          </div>
        </div>

        ${!comp ? `
          <p class="muted">当前项目仅有 ${snapshots.length} 期快照。再次上传更新后的经营 Excel 后，系统将自动生成新一期快照并展示两期对比。</p>
        ` : `
          <div style="display:flex; align-items:center; gap:10px; margin-bottom:12px; flex-wrap:wrap;">
            <span>对比周期：<strong>${esc(comp.prev_date)} → ${esc(comp.curr_date)}</strong></span>
            <span class="badge ${comp.overall_trend.includes("恶化") || comp.overall_trend.includes("新增") ? "badge-红" : comp.overall_trend.includes("基线") ? "badge-橙" : comp.overall_trend.includes("改善") ? "badge-ok" : "badge-status"}">${esc(comp.overall_trend)}</span>
            <span class="muted">规则版本：v${esc(comp.prev_rule_version)} → v${esc(comp.curr_rule_version)}</span>
          </div>

          ${(comp.warnings || []).map((w) => `<div class="banner banner-red">${esc(w)}</div>`).join("")}
          ${(comp.baseline_adjustment_flags || []).map((f) => `<div class="banner banner-yellow">${esc(f)}</div>`).join("")}
          ${(comp.cost_with_progress_notes || []).map((n) => `<div class="banner banner-blue">${esc(n)}</div>`).join("")}

          <div class="table-wrap" style="margin-bottom:16px;">
            <table>
              <thead><tr><th>核心经营指标</th><th>上期 (${esc(comp.prev_date)})</th><th>本期 (${esc(comp.curr_date)})</th><th>变动值</th></tr></thead>
              <tbody>
                <tr><td>目标成本基线（原始 v1：${fmtMoney(m.original_target_cost)}）</td><td>${fmtMoney(md.target_cost.prev)}</td><td>${fmtMoney(md.target_cost.curr)}</td><td>${fmtDelta(md.target_cost.delta)}</td></tr>
                <tr><td>累计实际成本</td><td>${fmtMoney(md.actual_cost.prev)}</td><td>${fmtMoney(md.actual_cost.curr)}</td><td>${fmtDelta(md.actual_cost.delta)}</td></tr>
                <tr><td>预计完工成本 (EAC)</td><td>${md.eac_cost.prev != null ? fmtMoney(md.eac_cost.prev) : "缺失"}</td><td>${md.eac_cost.curr != null ? fmtMoney(md.eac_cost.curr) : "缺失"}</td><td>${fmtDelta(md.eac_cost.delta)}</td></tr>
                <tr><td>累计确认收入</td><td>${fmtMoney(md.recognized_revenue.prev)}</td><td>${fmtMoney(md.recognized_revenue.curr)}</td><td>${fmtDelta(md.recognized_revenue.delta)}</td></tr>
                <tr><td>累计回款</td><td>${fmtMoney(md.received_amount.prev)}</td><td>${fmtMoney(md.received_amount.curr)}</td><td>${fmtDelta(md.received_amount.delta)}</td></tr>
                <tr><td>逾期回款总额</td><td>${fmtMoney(md.overdue_amount.prev)}</td><td>${fmtMoney(md.overdue_amount.curr)}</td><td class="${md.overdue_amount.delta > 0 ? "text-red" : md.overdue_amount.delta < 0 ? "text-green" : ""}">${fmtDelta(md.overdue_amount.delta)}</td></tr>
                <tr><td>计划工期 / 实际已耗工期</td><td>${md.planned_duration_days.prev}天 / ${md.actual_elapsed_days.prev}天</td><td>${md.planned_duration_days.curr}天 / ${md.actual_elapsed_days.curr}天</td><td>计划 ${fmtDelta(md.planned_duration_days.delta, false)}天 · 实际 ${fmtDelta(md.actual_elapsed_days.delta, false)}天</td></tr>
                <tr><td>已完成里程碑 / 最长延期</td><td>${md.completed_milestones.prev}项 / ${md.max_milestone_delay_days.prev}天</td><td>${md.completed_milestones.curr}项 / ${md.max_milestone_delay_days.curr}天</td><td>新增完成 ${fmtDelta(md.completed_milestones.delta, false)}项</td></tr>
              </tbody>
            </table>
          </div>

          <h4 style="margin:0 0 8px; font-size:13.5px;">风险项演变明细</h4>
          <div class="table-wrap">
            <table>
              <thead><tr><th>风险项</th><th>上期</th><th>本期</th><th>演变状态</th><th>说明</th></tr></thead>
              <tbody>
                ${(comp.risk_changes || []).length === 0 ? `<tr><td colspan="5" class="muted">两期均无风险项</td></tr>` :
                  comp.risk_changes.map((rc) => `<tr>
                    <td><strong>${esc(rc.title)}</strong></td>
                    <td>${esc(rc.prev_level)}</td>
                    <td>${esc(rc.curr_level)}</td>
                    <td><span class="badge ${rc.status.includes("恶化") || rc.status === "新增" ? "badge-红" : rc.status.includes("基线") ? "badge-橙" : rc.status.includes("改善") || rc.status === "已解除" ? "badge-ok" : "badge-status"}">${esc(rc.status)}</span></td>
                    <td style="font-size:12.5px;">${esc(rc.explanation)}</td>
                  </tr>`).join("")}
              </tbody>
            </table>
          </div>
        `}
      </div>

      <div class="card">
        <div class="card-header">
          <h3>历史经营快照记录（共 ${snapshots.length} 期）</h3>
          <span class="muted">按数据截止日固化，历史时点不受未来数据污染</span>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>截止日期</th><th>规则版本</th><th>基线版本</th><th>综合等级</th><th>实际成本</th><th>逾期回款</th><th>异常 / 缺失</th><th>来源说明</th></tr></thead>
            <tbody>
              ${snapshots.length === 0 ? `<tr><td colspan="8" class="muted">暂无历史快照</td></tr>` :
                snapshots.map((s) => `<tr>
                  <td><strong>${esc(s.snapshot_date)}</strong></td>
                  <td>v${esc(s.rule_version)}</td>
                  <td>v${s.current_baseline_version}（原始 v${s.original_baseline_version}）</td>
                  <td>${alertBadge((s.metrics || {}).overall_alert_level || "未评估")}</td>
                  <td>${fmtMoney((s.metrics || {}).actual_cost)}</td>
                  <td>${fmtMoney(((s.metrics || {}).receivable || {}).total_overdue_amount)}</td>
                  <td>${(s.findings || []).length} / ${(s.data_gaps || []).length}</td>
                  <td class="muted">${esc(s.note || (s.source_summary || {}).source_label || "—")}</td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;

    const snapBtn = document.getElementById("btn-create-snapshot");
    if (snapBtn) {
      snapBtn.addEventListener("click", async () => {
        try {
          const q = new URLSearchParams({ note: "手工生成经营体检快照", operator: getOperator() });
          await api(`/api/projects/${p.id}/snapshots?${q.toString()}`, { method: "POST" });
          toast("已生成新一期经营体检快照");
          reload();
        } catch (err) { toast(err.message, "err"); }
      });
    }

    const cmpBtn = document.getElementById("btn-compare-snaps");
    if (cmpBtn) {
      cmpBtn.addEventListener("click", async () => {
        const prevId = Number(document.getElementById("snap-prev-sel").value);
        const currId = Number(document.getElementById("snap-curr-sel").value);
        if (prevId === currId) {
          toast("请选择两个不同时期的快照进行对比", "info");
          return;
        }
        try {
          const res = await api(`/api/projects/${p.id}/snapshots?prev_id=${prevId}&curr_id=${currId}`);
          activeComparison = res.comparison;
          renderBody(activeComparison);
        } catch (err) { toast(err.message, "err"); }
      });
    }
  };

  renderBody(activeComparison);
}

/** 视角 3：数据依据（数据和判断从哪里来？里程碑、预算、回款、流水及次级修正入口） */
function renderEvidencePerspective(container, detail, bl, reload, switchView) {
  const p = detail.project;
  const m = detail.metrics;
  const msList = (m.schedule && m.schedule.milestones) || [];
  const costCats = (state.meta.standard_cost_items || []).map((x) => x.name);

  container.innerHTML = `
    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <h3>关键里程碑明细</h3>
          <span class="muted">延期 ${m.schedule.delayed_milestones_count || 0} 项 · 最长 ${m.schedule.max_milestone_delay_days || 0} 天</span>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>里程碑</th><th>计划完成日</th><th>实际完成日</th><th>状态</th><th>延期</th></tr></thead>
            <tbody>
              ${msList.length === 0 ? `<tr><td colspan="5" class="muted">暂无里程碑数据</td></tr>` :
                msList.map((ms) => `<tr>
                  <td><strong>${esc(ms.name)}</strong></td>
                  <td>${esc(ms.planned_end || "—")}</td>
                  <td>${esc(ms.actual_end || "—")}</td>
                  <td><span class="badge ${ms.status === "已完成" ? "badge-ok" : ms.is_delayed ? "badge-红" : "badge-status"}">${esc(ms.status)}</span></td>
                  <td class="${ms.delay_days >= 30 ? "text-red" : ""}">${ms.delay_days > 0 ? `+${ms.delay_days}天` : "按期"}</td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3>回款计划与核销明细</h3>
          <span class="muted">匹配方式：${esc(m.receivable.allocation_mode || "—")}</span>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>回款节点</th><th>计划日期</th><th>计划金额</th><th>已核销</th><th>逾期</th></tr></thead>
            <tbody>
              ${(m.receivable.items || []).length === 0 ? `<tr><td colspan="5" class="muted">暂无回款计划</td></tr>` :
                m.receivable.items.map((it) => `<tr>
                  <td>${esc(it.name)}</td>
                  <td>${esc(it.planned_date || "—")}</td>
                  <td>${fmtMoney(it.planned_amount)}</td>
                  <td>${fmtMoney(it.received_covered)}</td>
                  <td class="${it.overdue_calendar_months >= 1 ? "text-red" : ""}">${it.overdue_days > 0 ? `${it.overdue_calendar_months}月${it.overdue_remainder_days}天` : "正常"}</td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h3>预算基线版本（原始基线 v1 vs 当前批准基线）</h3>
        <span class="muted">共 ${detail.baselines.length} 个版本</span>
      </div>
      <div class="table-wrap">
        <table>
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
    </div>

    <div class="card">
      <div class="card-header">
        <h3>成本与收支记录（含原始 Excel 来源定位）</h3>
        <span class="muted">共 ${detail.ledgers.length} 条记录</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>发生日期</th><th>类型</th><th>科目</th><th>金额</th><th>口径 / 来源定位</th></tr></thead>
          <tbody>
            ${detail.ledgers.length === 0 ? `<tr><td colspan="5" class="muted">暂无收支记录</td></tr>` :
              detail.ledgers.map((l) => `<tr>
                <td style="white-space:nowrap;">${esc(l.occurred_date)}</td>
                <td><span class="badge badge-status">${esc(l.entry_type)}</span></td>
                <td>${esc(l.category)}</td>
                <td><strong>${fmtFullMoney(l.amount)}</strong></td>
                <td class="muted" style="font-size:12px;">${esc(l.source_ref || l.description || "手工录入")}</td>
              </tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>

    <!-- 次级手工数据修正入口（默认折叠，保留全部存量能力） -->
    <details class="card">
      <summary style="cursor:pointer; font-weight:600; color:var(--text-secondary);">手工数据修正入口（优先通过「上传 / 更新 Excel」维护数据）</summary>
      <div style="margin-top:14px;">
        ${bl ? `
          <form id="form-progress" class="sub-panel" style="display:flex; gap:10px; align-items:flex-end; flex-wrap:wrap; margin-top:0;">
            <div class="form-field"><label>实际已耗工期（天）</label><input name="actual_elapsed_days" type="number" value="${bl.actual_elapsed_days}" style="width:140px;" /></div>
            <div class="form-field"><label>剩余完工成本 ETC（元，留空为未提供）</label><input name="etc_cost" type="number" step="1000" value="${bl.etc_cost ?? ""}" style="width:180px;" /></div>
            <button class="btn btn-secondary btn-sm" type="submit">保存进度与 ETC</button>
          </form>
        ` : ""}
        <form id="form-ledger" class="sub-panel form-grid">
          <div class="form-field"><label>新增台账类型</label>
            <select name="entry_type">
              <option value="实际成本">实际成本</option><option value="回款到账">回款到账</option>
              <option value="收入确认">收入确认</option><option value="现金支出">现金支出</option>
              <option value="分包借款">分包借款</option><option value="借款冲抵">借款冲抵</option>
            </select>
          </div>
          <div class="form-field"><label>科目</label><select name="category">${costCats.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("")}<option value="合同回款">合同回款</option></select></div>
          <div class="form-field"><label>金额（元）*</label><input name="amount" type="number" step="0.01" required /></div>
          <div class="form-field"><label>发生日期</label><input name="occurred_date" type="date" value="${todayStr()}" /></div>
          <div class="form-field"><label>说明</label><input name="description" placeholder="凭证或摘要" /></div>
          <div class="form-field" style="justify-content:flex-end;"><button class="btn btn-secondary btn-sm" type="submit">记入台账</button></div>
        </form>
      </div>
    </details>
  `;

  const fp = document.getElementById("form-progress");
  if (fp) {
    fp.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(fp);
      const etcRaw = String(fd.get("etc_cost") || "").trim();
      try {
        await api(`/api/projects/${p.id}/progress`, {
          method: "POST",
          body: JSON.stringify({
            actual_elapsed_days: Number(fd.get("actual_elapsed_days")),
            etc_cost: etcRaw !== "" ? Number(etcRaw) : null,
            operator: getOperator(),
            reason: "手工修正实际工期与 ETC",
          }),
        });
        toast("进度与 ETC 已更新");
        reload();
      } catch (err) { toast(err.message, "err"); }
    });
  }

  const fl = document.getElementById("form-ledger");
  if (fl) {
    fl.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(fl);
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
        toast("台账记录已保存");
        reload();
      } catch (err) { toast(err.message, "err"); }
    });
  }
}
