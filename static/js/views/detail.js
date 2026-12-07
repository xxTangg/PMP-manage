/** 单项目体检：按三个经营问题视角组织（经营概况 / 变化复核 / 数据依据） */

import { state, todayStr } from "../state.js?v=2.5.0";
import { alertBadge, api, confirmAction, esc, fmtFullMoney, fmtMoney, getOperator, refreshProjectsCache, toast } from "../api.js?v=2.5.0";
import { openAnomalyDrawer } from "../anomaly_drawer.js?v=2.5.0";
import { renderSingleProjectCharts } from "../charts.js?v=2.5.0";
import { buildProcessFlowchartSvg, resolveCurrentStage } from "../process_flowchart.js?v=2.7.0";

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

  const [detail, forecastBundle] = await Promise.all([
    api("/api/projects/" + state.selectedProjectId),
    api("/api/projects/" + state.selectedProjectId + "/forecast").catch(() => null),
  ]);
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
          <button class="btn btn-primary btn-sm" id="btn-detail-upload">在线表格 / Excel 更新</button>
          <button class="btn btn-secondary btn-sm" id="btn-detail-impact">风险影响链</button>
          <button class="btn btn-secondary btn-sm" id="btn-detail-anomaly">异常摘要抽屉</button>
          ${p.status === "已立项执行" ? `<button class="btn btn-secondary btn-sm" id="btn-detail-to-accept">进入验收</button>` : ""}
          ${p.status !== "商机筹备" ? `<button class="btn btn-secondary btn-sm" id="btn-detail-to-settle">${p.status === "验收中" ? "前往决算封口" : "决算复盘"}</button>` : ""}
          ${p.status === "商机筹备" ? `<button class="btn btn-danger btn-sm" id="btn-detail-delete-opp">删除商机</button>` : ""}
          ${["已立项执行", "验收中", "决算中"].includes(p.status) ? `<button class="btn btn-danger btn-sm" id="btn-detail-terminate">终止项目</button>` : ""}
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
          return `<div class="form-field"><label>${esc(f.label)}</label>
            <select data-init-cf="${esc(f.field_key)}">
              <option value="">请选择</option>
              ${(f.options || []).map((o) => `<option value="${esc(o)}" ${String(cur) === String(o) ? "selected" : ""}>${esc(o)}</option>`).join("")}
            </select></div>`;
        }
        const inpType = f.field_type === "number" ? "number" : f.field_type === "date" ? "date" : "text";
        return `<div class="form-field"><label>${esc(f.label)}</label>
          <input type="${inpType}" data-init-cf="${esc(f.field_key)}" value="${esc(cur)}" /></div>`;
      }).join("");
      return `
      <div class="card" style="border-color:var(--primary);">
        <div class="card-header">
          <div>
            <h3>商机转正式立项（第 7/8/9 条）</h3>
            <div class="muted">请填写正式项目编号并确认首版基线。适用的管理字段可在体检时补充。</div>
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

    <!-- 9 阶段制度生命线骨架（点击节点展开制度条款、阻塞项与三态证据核验） -->
    <div class="card" id="card-lifecycle-rail" style="padding:14px 18px;"></div>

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
  document.getElementById("btn-detail-upload").addEventListener("click", () => {
    state.importTargetProject = { id: p.id, project_code: p.project_code, name: p.name };
    switchView("imports");
  });
  document.getElementById("btn-detail-impact").addEventListener("click", () => switchView("impact", p.id));
  document.getElementById("btn-detail-anomaly").addEventListener("click", () => openAnomalyDrawer(p.id));
  const toAcceptBtn = document.getElementById("btn-detail-to-accept");
  if (toAcceptBtn) {
    toAcceptBtn.addEventListener("click", async () => {
      const ok = await confirmAction({
        title: "确认进入验收阶段",
        message: `即将把项目「${p.name}」从「${p.status}」推进至「验收中」。`,
        details: ["进入验收后，可前往「决算复盘」执行第 50 条决算封口"],
        confirmText: "确认进入验收",
      });
      if (!ok) return;
      try {
        await api(`/api/projects/${p.id}/transition`, {
          method: "POST",
          body: JSON.stringify({ target_status: "验收中", operator: getOperator(), reason: "项目完工进入验收阶段" }),
        });
        toast("项目状态已更新为「验收中」");
        await refreshProjectsCache();
        renderProjectDetail(switchView);
      } catch (err) {
        toast(err.message, "err");
      }
    });
  }
  const toSettleBtn = document.getElementById("btn-detail-to-settle");
  if (toSettleBtn) {
    toSettleBtn.addEventListener("click", () => switchView("settlement", p.id));
  }
  const delOppBtn = document.getElementById("btn-detail-delete-opp");
  if (delOppBtn) {
    delOppBtn.addEventListener("click", async () => {
      const ok = await confirmAction({
        title: "确认删除商机筹备项目",
        message: `即将永久删除尚未立项的商机项目「${p.name}」。`,
        details: ["仅允许删除无台账、无工时、无变更记录的商机项目", "删除快照将保留在系统审计日志中"],
        confirmText: "确认删除商机",
        danger: true,
      });
      if (!ok) return;
      try {
        const q = new URLSearchParams({ operator: getOperator(), reason: `删除误建商机：${p.name}` });
        await api(`/api/projects/${p.id}?${q.toString()}`, { method: "DELETE" });
        toast(`商机项目「${p.name}」已删除`);
        state.selectedProjectId = null;
        await refreshProjectsCache();
        switchView("projects");
      } catch (err) { toast(err.message, "err"); }
    });
  }
  const termBtn = document.getElementById("btn-detail-terminate");
  if (termBtn) {
    termBtn.addEventListener("click", async () => {
      const ok = await confirmAction({
        title: "确认终止项目",
        message: `即将把项目「${p.name}」状态变更为「已终止」。`,
        details: ["终止后将封口锁定成本、工时与变更录入", "历史台账与经营快照均完整留痕，不作物理删除"],
        confirmText: "确认终止项目",
        danger: true,
      });
      if (!ok) return;
      try {
        await api(`/api/projects/${p.id}/transition`, {
          method: "POST",
          body: JSON.stringify({ target_status: "已终止", operator: getOperator(), reason: "手工发起项目终止封口" }),
        });
        toast(`项目「${p.name}」已终止`);
        await refreshProjectsCache();
        renderProjectDetail(switchView);
      } catch (err) { toast(err.message, "err"); }
    });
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
            body: JSON.stringify({ custom_fields: updatedCf, operator: getOperator(), reason: "补充立项管理字段" }),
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
  renderLifecycleRail(document.getElementById("card-lifecycle-rail"), detail, reload);
  if (state.detailTab === "overview") renderOverviewPerspective(body, detail, forecastBundle ? forecastBundle.forecast : null, reload, switchView);
  else if (state.detailTab === "changes") renderChangesPerspective(body, detail, reload);
  else renderEvidencePerspective(body, detail, bl, reload, switchView);
}

/** 渲染 9 阶段交互式业务流程图与节点三态证据核验面板 */
function renderLifecycleRail(cardEl, detail, reload) {
  if (!cardEl) return;
  const p = detail.project;
  const lc = detail.process_lifecycle;
  if (!lc || !lc.stages) {
    cardEl.style.display = "none";
    return;
  }
  const stages = lc.stages;
  const summary = lc.summary || {};
  const currentStage = resolveCurrentStage(stages);
  const activeStage = stages.find((s) => s.key === state.selectedLifecycleStage) || null;
  const milestones = (detail.metrics.schedule && detail.metrics.schedule.milestones) || [];

  const currentBannerCls = !currentStage ? ""
    : (currentStage.status === "流程倒挂" || currentStage.status === "确认未完成") ? "is-danger"
    : currentStage.status === "缺少证据待核实" ? "is-warn"
    : currentStage.status === "已确认完成" ? "is-ok"
    : "";

  const totalApp = summary.total_applicable_stages || 0;
  const doneCnt = summary.completed_stages || 0;
  const pct = totalApp > 0 ? Math.round((doneCnt / totalApp) * 100) : 0;

  cardEl.innerHTML = `
    <div class="fc-header-row">
      <div>
        <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
          <h3 style="margin:0; font-size:15px;">全生命周期业务流程图</h3>
          ${currentStage ? `
            <span class="fc-current-banner ${currentBannerCls}">
              <span class="fc-current-dot"></span>
              <span>当前所在：0${currentStage.order} ${esc(currentStage.name)}（${esc(currentStage.status)}）</span>
            </span>
          ` : ""}
          <span class="muted" style="margin:0;">已完成 <strong>${doneCnt} / ${totalApp}</strong> 适用环节（${pct}%）</span>
        </div>
      </div>
      <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
        ${summary.inversion_count ? `<span class="badge badge-红">流程倒挂 ${summary.inversion_count}</span>` : ""}
        ${summary.evidence_gap_count ? `<span class="badge badge-黄">缺证据待核实 ${summary.evidence_gap_count}</span>` : ""}
        ${summary.sla_alert_count ? `<span class="badge badge-橙">时限提醒 ${summary.sla_alert_count}</span>` : ""}
      </div>
    </div>

    <div class="fc-canvas-wrap">
      ${buildProcessFlowchartSvg(lc, state.selectedLifecycleStage)}
    </div>

    <div class="fc-footer-hint">
      <div class="fc-legend">
        <span class="fc-legend-item"><span class="fc-legend-swatch" style="background:#059669;"></span>已完成</span>
        <span class="fc-legend-item"><span class="fc-legend-swatch" style="background:#1d4ed8;"></span>进行中 / 当前位置</span>
        <span class="fc-legend-item"><span class="fc-legend-swatch" style="background:#d97706;"></span>缺证据待核实（≠未完成）</span>
        <span class="fc-legend-item"><span class="fc-legend-swatch" style="background:#dc2626;"></span>流程倒挂 / 阻断</span>
        <span class="fc-legend-item"><span class="fc-legend-swatch" style="background:#cbd5e1;"></span>未到期 / 不适用</span>
      </div>
      <span>点击图中任意环节，可查看制度条款、阻塞依据并登记三态证据核验</span>
    </div>

    ${activeStage ? `
      <div class="lifecycle-stage-panel">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; flex-wrap:wrap; margin-bottom:8px;">
          <div>
            <strong>0${activeStage.order} · ${esc(activeStage.name)}</strong>
            <span class="badge ${activeStage.status === "已确认完成" ? "badge-ok" : (activeStage.status === "流程倒挂" || activeStage.status === "确认未完成") ? "badge-红" : activeStage.status === "缺少证据待核实" ? "badge-黄" : activeStage.status === "进行中" ? "badge-蓝" : "badge-status"}" style="margin-left:6px;">${esc(activeStage.status)}</span>
            <span class="muted" style="margin-left:8px;">${esc(activeStage.policy_clause)} · 责任角色：${esc(activeStage.owner_role)}</span>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-close-lc-stage">收起</button>
        </div>
        <div style="font-size:12.5px; color:var(--text-secondary); margin-bottom:8px;">${esc(activeStage.status_note || "")}</div>
        ${(activeStage.blocking_issues || []).length ? `<div class="banner banner-red" style="margin-bottom:10px;"><div><strong>当前阻塞 / 倒挂提醒：</strong>${activeStage.blocking_issues.map((b) => `<div>• ${esc(b)}</div>`).join("")}</div></div>` : ""}
        ${(activeStage.evidences || []).length ? `
          <div style="margin-bottom:10px; font-size:12.5px;">
            <strong>已登记证据（${activeStage.evidences.length}）：</strong>
            ${activeStage.evidences.map((ev) => `<span class="badge ${ev.verification_status === "已确认完成" ? "badge-ok" : ev.verification_status === "确认未完成" ? "badge-红" : "badge-黄"}" style="margin-left:4px;">${esc(ev.evidence_type)} · ${esc(ev.verification_status)}${ev.file_ref ? ` (${esc(ev.file_ref)})` : ""}</span>`).join("")}
          </div>
        ` : ""}
        ${activeStage.applicable ? `
          <form id="form-verify-evidence" class="form-grid" style="margin-top:8px;">
            <div class="form-field"><label>证据类型</label>
              <input name="evidence_type" required value="${esc((activeStage.required_evidence && activeStage.required_evidence[0]) || activeStage.name + "确认材料")}" />
            </div>
            <div class="form-field"><label>核验结论（三态）</label>
              <select name="verification_status">
                <option value="已确认完成">已确认完成</option>
                <option value="缺少证据待核实">缺少证据待核实</option>
                <option value="确认未完成">确认未完成</option>
              </select>
            </div>
            <div class="form-field"><label>关联里程碑（可选）</label>
              <select name="related_milestone">
                <option value="">不绑定特定里程碑</option>
                ${milestones.map((ms) => `<option value="${esc(ms.name)}">${esc(ms.name)}</option>`).join("")}
              </select>
            </div>
            <div class="form-field"><label>凭证/OA单号或文件名</label><input name="file_ref" placeholder="如 OA-YS-20260625.pdf" /></div>
            <div class="form-field"><label>核验说明</label><input name="note" placeholder="补充说明或核实结果" /></div>
            <div class="form-field" style="justify-content:flex-end;"><button type="submit" class="btn btn-primary btn-sm">保存核验并重算</button></div>
          </form>
        ` : ""}
      </div>
    ` : ""}
  `;

  const toggleStage = (k) => {
    state.selectedLifecycleStage = state.selectedLifecycleStage === k ? null : k;
    renderLifecycleRail(cardEl, detail, reload);
  };
  cardEl.querySelectorAll("[data-lc-stage]").forEach((node) => {
    node.addEventListener("click", () => toggleStage(node.dataset.lcStage));
    node.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        toggleStage(node.dataset.lcStage);
      }
    });
  });
  document.getElementById("btn-close-lc-stage")?.addEventListener("click", () => {
    state.selectedLifecycleStage = null;
    renderLifecycleRail(cardEl, detail, reload);
  });
  const formEv = document.getElementById("form-verify-evidence");
  if (formEv && activeStage) {
    formEv.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(formEv);
      try {
        await api(`/api/projects/${p.id}/evidences/verify`, {
          method: "POST",
          body: JSON.stringify({
            stage_key: activeStage.key,
            evidence_type: fd.get("evidence_type"),
            verification_status: fd.get("verification_status"),
            related_milestone: fd.get("related_milestone") || "",
            file_ref: fd.get("file_ref") || "",
            note: fd.get("note") || "",
            evidence_date: todayStr(),
            operator: getOperator(),
          }),
        });
        toast("证据核验已保存，系统已重新计算生命线与风险状态");
        await refreshProjectsCache();
        reload();
      } catch (err) { toast(err.message, "err"); }
    });
  }
}

/** 渲染第三层 DeepSeek 情景推演结果面板 */
function renderAiForecastResult(panelEl, project, aiData, reload) {
  if (!panelEl) return;
  if (!aiData) {
    panelEl.innerHTML = `
      <div style="font-size:12.5px; color:var(--text-secondary); line-height:1.6;">
        点击右上角「<strong>生成 DeepSeek 情景推演</strong>」，系统将把上方已核对的 6 维确定性趋势证据包与历史正反案例提交 DeepSeek，推演未来 30~90 天不干预后果，并生成<strong>项目经理 / 销售 / 财务</strong>分角色可执行动作（支持一键转为整改跟踪项）。
      </div>
    `;
    return;
  }

  const verdictCls = aiData.trajectory_verdict === "加速恶化" ? "badge-红" : aiData.trajectory_verdict === "隐性滑坡" ? "badge-橙" : aiData.trajectory_verdict === "良性可控" ? "badge-ok" : "badge-status";
  const scenarios = aiData.if_unadjusted_scenarios || [];
  const hl = aiData.historical_lessons || {};
  const ra = aiData.role_actions || {};
  const rect = aiData.suggested_rectification || null;

  panelEl.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
      <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
        <span style="font-weight:600; font-size:13.5px;">DeepSeek 情景推演与干预方案</span>
        <span class="badge ${verdictCls}">${esc(aiData.trajectory_verdict || "—")}</span>
        <span class="muted" style="font-size:12px;">模型 ${esc(aiData.model || "deepseek")} · ${(aiData.latency_ms / 1000).toFixed(1)}s · 严格绑定证据包</span>
      </div>
      ${rect ? `<button type="button" class="btn btn-primary btn-sm" id="btn-adopt-forecast-rect">采纳建议转为整改跟踪项</button>` : ""}
    </div>
    <div class="ai-mini-card" style="font-size:13px; line-height:1.65; margin-bottom:12px;">
      ${esc(aiData.executive_summary || "")}
    </div>
    ${scenarios.length ? `
      <div style="margin-bottom:12px;">
        <div style="font-weight:600; font-size:12.5px; margin-bottom:6px;">若不干预的演进后果推演</div>
        <div class="ai-scenario-grid">
          ${scenarios.map((sc) => `<div class="ai-mini-card">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
              <strong>${esc(sc.horizon)}</strong>
              <span class="badge ${sc.severity === "高" ? "badge-红" : sc.severity === "中" ? "badge-橙" : "badge-status"}">${esc(sc.severity)}风险</span>
            </div>
            <div style="color:var(--text-secondary); line-height:1.5;">${esc(sc.risk_event)}</div>
          </div>`).join("")}
        </div>
      </div>
    ` : ""}
    ${(hl.negative_warning || hl.positive_reference) ? `
      <div class="ai-lesson-grid">
        ${hl.negative_warning ? `<div class="ai-mini-card" style="background:var(--red-bg); border-color:var(--red-border);"><strong style="color:var(--red-fg);">历史反面警示：</strong><span style="color:#7f1d1d;">${esc(hl.negative_warning)}</span></div>` : ""}
        ${hl.positive_reference ? `<div class="ai-mini-card" style="background:var(--green-bg); border-color:var(--green-border);"><strong style="color:var(--green-fg);">历史标杆借鉴：</strong><span style="color:#065f46;">${esc(hl.positive_reference)}</span></div>` : ""}
      </div>
    ` : ""}
    <div class="ai-role-grid">
      ${[
        ["项目经理动作", ra.project_manager || []],
        ["销售动作", ra.sales || []],
        ["财务动作", ra.finance || []],
      ].map(([title, list]) => `<div class="ai-mini-card">
        <div style="font-weight:600; margin-bottom:5px;">${title}</div>
        ${list.length ? `<ul style="margin:0; padding-left:16px; line-height:1.6; color:var(--text-secondary);">${list.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : `<div class="muted">暂无专项动作</div>`}
      </div>`).join("")}
    </div>
    ${rect ? `
      <div style="margin-top:10px; padding:8px 11px; border-radius:var(--radius-xs); background:var(--surface); border:1px dashed var(--border-strong); font-size:12px; color:var(--text-secondary);">
        <strong>推荐整改跟踪项：</strong>[${esc(rect.category)} · ${esc(rect.alert_level)}灯] ${esc(rect.title)}（责任人：${esc(rect.owner)} · 复核日：${esc(rect.due_date)}）— ${esc(rect.rectification_plan)}
      </div>
    ` : ""}
  `;

  const adoptBtn = document.getElementById("btn-adopt-forecast-rect");
  if (adoptBtn && rect) {
    adoptBtn.addEventListener("click", async () => {
      adoptBtn.disabled = true;
      adoptBtn.textContent = "写入整改跟踪中...";
      try {
        await api(`/api/projects/${project.id}/changes`, {
          method: "POST",
          body: JSON.stringify({
            record_type: "风险预警",
            category: rect.category,
            alert_level: rect.alert_level,
            title: rect.title,
            owner: rect.owner,
            due_date: rect.due_date,
            description: "[AI 趋势情景推演采纳] " + rect.rectification_plan,
            rectification_plan: rect.rectification_plan,
            operator: getOperator(),
          }),
        });
        toast("已将推演干预建议写入项目整改跟踪清单");
        await refreshProjectsCache();
        reload();
      } catch (err) {
        toast(err.message, "err");
        adoptBtn.disabled = false;
        adoptBtn.textContent = "采纳建议转为整改跟踪项";
      }
    });
  }
}

/** 视角 1：经营概况（核心 KPI -> 四算商业双轨漏斗 -> 当前异常 -> 未来 30~60 天趋势预判） */
function renderOverviewPerspective(container, detail, forecast, reload, switchView) {
  const p = detail.project;
  const m = detail.metrics;
  const findings = detail.findings || [];
  const gaps = detail.data_gaps || [];
  const correlations = detail.correlations || [];
  const lc = detail.latest_change || null;
  const riskChangeMap = {};
  if (lc && lc.risk_changes) {
    lc.risk_changes.forEach((rc) => { riskChangeMap[rc.finding_key] = rc; });
  }

  const fc = forecast || null;
  const conf = (fc && fc.confidence) || null;
  const verdictCls = fc ? (fc.trajectory_verdict === "加速恶化" ? "badge-红" : fc.trajectory_verdict === "隐性滑坡" ? "badge-橙" : fc.trajectory_verdict === "良性可控" ? "badge-ok" : "badge-status") : "badge-status";
  const confCls = conf ? (conf.code === "high" ? "badge-ok" : conf.code === "medium" ? "badge-黄" : "badge-status") : "badge-status";
  const dimStatusCls = (st) => st === "恶化" ? "badge-红" : st === "关注" ? "badge-黄" : st === "可控" ? "badge-ok" : "badge-status";
  const cachedAi = state.aiForecastCache[p.id] || null;

  const renderAnalogueItems = (items, emptyText) => {
    if (!items || !items.length) return `<div class="muted" style="font-size:12.5px;">${emptyText}</div>`;
    return items.map((it) => `
      <div class="analogue-item">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:3px;">
          <button type="button" class="analogue-link" data-jump-project="${it.project_id}">[${esc(it.project_code)}] ${esc(it.name)}</button>
          <span class="badge badge-status" style="flex-shrink:0;">相似度 ${it.similarity_score}分</span>
        </div>
        <div class="muted" style="font-size:11.5px; margin-bottom:3px;">${esc((it.match_reasons || []).join(" · "))} · ${esc(it.status)}</div>
        <div style="color:var(--text-secondary); line-height:1.45;">${esc(it.retrospective_notes)}</div>
        ${(it.profit_variance_reasons && it.profit_variance_reasons.length) ? `<div class="muted" style="font-size:11.5px; margin-top:3px;">决算归因：${esc(it.profit_variance_reasons.join("、"))}</div>` : ""}
      </div>
    `).join("");
  };

  const renderFunnelSteps = (steps) => steps.map(([label, amount, note, highlight], idx) => `
    ${idx > 0 ? `<span class="funnel-arrow" aria-hidden="true">→</span>` : ""}
    <div class="funnel-step">
      <div class="funnel-step-label">${esc(label)}</div>
      <div class="funnel-value ${highlight || ""}">${amount == null ? `<span class="muted" style="font-weight:500;">待补齐</span>` : fmtMoney(amount)}</div>
      ${note ? `<div class="funnel-step-note" title="${esc(note)}">${esc(note)}</div>` : ""}
    </div>
  `).join("");

  const costTrackSteps = [
    ["投标预算", m.bid_budget || null, ""],
    [`目标成本 v${detail.current_baseline?.version || "—"}`, m.has_budget ? m.target_cost : null, detail.current_baseline?.version > 1 ? `v1 ${fmtMoney(m.original_target_cost)}` : ""],
    ["累计同期计划", m.period_plan.cum_planned_cost_to_date, m.period_plan.period_plan_variance_pct == null ? "" : `偏差 ${m.period_plan.period_plan_variance_pct}%`],
    ["累计实际成本", m.actual_cost, m.eac_reliable ? `EAC ${fmtMoney(m.eac_cost)}` : "缺ETC未预测", m.actual_cost_alert_level === "红" ? "text-red" : m.actual_cost_alert_level === "橙" ? "text-orange" : ""],
  ];

  const commercialTrackSteps = [
    ["申报结算", m.commercial_funnel.submitted_settlement_amount, ""],
    ["审定结算", m.commercial_funnel.approved_settlement_amount, m.commercial_funnel.deduction_rate_pct == null ? "" : `审减 ${m.commercial_funnel.deduction_rate_pct}%`],
    ["累计确收", m.commercial_funnel.recognized_revenue, ""],
    ["累计开票", m.commercial_funnel.invoiced_amount, ""],
    ["到期应收", m.receivable.assessment_status === "evaluated" ? m.commercial_funnel.planned_receivable_to_date : null, m.receivable.assessment_status === "evaluated" && m.commercial_funnel.total_overdue_amount > 0 ? `逾期 ${fmtMoney(m.commercial_funnel.total_overdue_amount)}` : "", m.commercial_funnel.total_overdue_amount > 0 ? "text-red" : ""],
    ["累计实收", m.commercial_funnel.received_amount, `净现金流 ${fmtMoney(m.net_cash_flow)}`],
  ];

  const dp = m.dual_profit_view || null;
  const dualProfitHtml = dp ? `
    <div class="card">
      <div class="card-header">
        <div>
          <h3>财务口径 vs 项目经营测算口径 · 利润差额桥</h3>
          <div class="muted">并列展示财务已入账、业务已发生未入账与 ETC 估算，逐项解释利润差额来源</div>
        </div>
        <span class="badge ${dp.profit_gap < 0 ? "badge-红" : "badge-ok"}">双口径利润差额：${dp.profit_gap >= 0 ? "+" : ""}${fmtMoney(dp.profit_gap)}</span>
      </div>
      <div class="profit-bridge-grid">
        <div class="profit-bridge-box">
          <div class="profit-bridge-box-title">${esc(dp.financial_basis.label)}</div>
          <div class="profit-bridge-box-val ${dp.financial_basis.profit < 0 ? "text-red" : ""}">${fmtMoney(dp.financial_basis.profit)}</div>
          <div class="profit-bridge-box-sub">已入账收入 ${fmtMoney(dp.financial_basis.revenue)} − 已入账成本 ${fmtMoney(dp.financial_basis.cost)}</div>
        </div>
        <div class="profit-bridge-box">
          <div class="profit-bridge-box-title">${esc(dp.management_basis.label)}</div>
          <div class="profit-bridge-box-val ${dp.management_basis.profit < 0 ? "text-red" : ""}">${fmtMoney(dp.management_basis.profit)}</div>
          <div class="profit-bridge-box-sub">合同/测算收入 ${fmtMoney(dp.management_basis.revenue)} − 全口径成本 ${fmtMoney(dp.management_basis.cost)}</div>
        </div>
        <div class="profit-bridge-box">
          <div class="profit-bridge-box-title">成本三态拆分</div>
          <div class="profit-bridge-box-val">${fmtMoney(dp.cost_states.incurred_unbooked_cost)}</div>
          <div class="profit-bridge-box-sub">已发生未入账 · 已入账 ${fmtMoney(dp.cost_states.financial_booked_cost)} · ETC ${dp.cost_states.etc_cost == null ? "缺失" : fmtMoney(dp.cost_states.etc_cost)}</div>
        </div>
      </div>
      ${(dp.bridge_items || []).length ? `
        <div class="table-wrap"><table>
          <thead><tr><th>差额调节项</th><th>口径类别</th><th class="num">对利润影响</th></tr></thead>
          <tbody>${dp.bridge_items.map((it) => `<tr>
            <td>${esc(it.item)}</td>
            <td><span class="badge badge-status">${esc(it.direction)}</span></td>
            <td class="num ${it.amount < 0 ? "text-red" : "text-green"}">${it.amount >= 0 ? "+" : ""}${fmtMoney(it.amount)}</td>
          </tr>`).join("")}</tbody>
        </table></div>
      ` : `<div class="muted">财务已入账口径与经营测算口径当前一致，无未入账或估算差额。</div>`}
    </div>
  ` : "";

  container.innerHTML = `
    <!-- 核心经营 4 指标（高管 3 秒速览） -->
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">合同额 / 累计确收</div>
        <div class="kpi-value">${m.has_contract ? fmtMoney(m.contract_amount) : "待补齐"}</div>
        <div class="kpi-sub">累计确收 ${fmtMoney(m.commercial_funnel.recognized_revenue)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">预计毛利率</div>
        <div class="kpi-value ${m.margin_alert ? "text-red" : ""}">${m.estimated_margin_reliable ? `${m.estimated_margin_rate}%` : "未评估"}</div>
        <div class="kpi-sub">控制线 ${m.target_margin_rate}% · ${esc(m.margin_status)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">逾期回款 / 净现金流</div>
        <div class="kpi-value ${m.receivable.total_overdue_amount > 0 ? "text-red" : ""}">${fmtMoney(m.receivable.total_overdue_amount)}</div>
        <div class="kpi-sub">实收 ${fmtMoney(m.commercial_funnel.received_amount)} · 净现金流 ${fmtMoney(m.net_cash_flow)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">进度与里程碑</div>
        <div class="kpi-value ${m.schedule.alert_level === "红" ? "text-red" : m.schedule.alert_level === "橙" ? "text-orange" : ""}">${m.schedule.max_milestone_delay_days > 0 ? `延期 ${m.schedule.max_milestone_delay_days}天` : (m.schedule.assessment_status === "data_missing" ? "未评估" : `${m.schedule.delay_ratio_pct >= 0 ? "+" : ""}${m.schedule.delay_ratio_pct}%`)}</div>
        <div class="kpi-sub">${esc(m.schedule.label)}</div>
      </div>
    </div>

    ${dualProfitHtml}

    <!-- 四算联动与商业漏斗（双轨流式布局，消除 10 卡嵌套噪音） -->
    <div class="card">
      <div class="card-header">
        <h3>四算联动与商业漏斗</h3>
        <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
          ${[["成本", "cost_trust"], ["确收", "revenue_trust"], ["开票", "invoice_trust"], ["实收", "receipt_trust"]]
            .filter(([, key]) => m.trust_summary[key]).map(([label, key]) => `
              <span class="badge ${m.trust_summary[key] === "财资部确认" ? "badge-ok" : "badge-status"}">${label}·${esc(m.trust_summary[key])}</span>`).join("")}
        </div>
      </div>
      <div class="funnel-tracks">
        <div class="funnel-track">
          <div class="funnel-track-label">成本四算<span class="muted" style="font-weight:400;">控本链路</span></div>
          <div class="funnel-steps">${renderFunnelSteps(costTrackSteps)}</div>
        </div>
        <div class="funnel-track">
          <div class="funnel-track-label">商业回款<span class="muted" style="font-weight:400;">收现漏斗</span></div>
          <div class="funnel-steps">${renderFunnelSteps(commercialTrackSteps)}</div>
        </div>
      </div>
      <div class="muted" style="margin-top:8px;">${esc(m.margin_calculation_basis)}</div>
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
      ${findings.length === 0 ? `<div class="empty-state" style="padding:16px;">当前已评估维度未发现达到预警阈值的经营异常。</div>` : `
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

    ${fc ? `
      <div class="card forecast-card" id="card-trend-forecast">
        <div class="card-header">
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <h3>未来 30~60 天趋势预判与历史镜鉴</h3>
            <span class="badge ${verdictCls}">${esc(fc.trajectory_verdict)}（滑坡分 ${fc.slippage_score}）</span>
            <span class="badge ${confCls}">${esc(conf.level)}</span>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="btn-run-ai-forecast">${cachedAi ? "重新生成 DeepSeek 推演" : "生成 DeepSeek 情景推演"}</button>
        </div>

        <div class="forecast-confidence-bar">
          <strong>趋势置信度依据：</strong>${esc(conf.reason)}
          ${(fc.not_extrapolated_dimensions && fc.not_extrapolated_dimensions.length) ? ` · <span style="color:var(--yellow-fg); font-weight:600;">暂不强外推维度：${esc(fc.not_extrapolated_dimensions.join("、"))}</span>` : ""}
        </div>

        <div class="forecast-dim-grid">
          ${(fc.dimension_list || []).map((d) => `
            <div class="forecast-dim-item ${d.status === "恶化" ? "is-bad" : d.status === "关注" ? "is-warn" : ""}">
              <div class="forecast-dim-head">
                <span class="forecast-dim-title">${esc(d.dimension)}</span>
                <span class="badge ${dimStatusCls(d.status)}">${esc(d.status)}</span>
              </div>
              <div class="forecast-dim-summary">${esc(d.summary)}</div>
            </div>
          `).join("")}
        </div>

        <div class="grid-2" style="margin-bottom:14px;">
          <div class="sub-panel" style="margin-top:0;">
            <h4>历史同类反面教训（${(fc.historical_analogues.negative_lessons || []).length}）</h4>
            ${renderAnalogueItems(fc.historical_analogues.negative_lessons, "历史库暂无同类反面案例")}
          </div>
          <div class="sub-panel" style="margin-top:0;">
            <h4>历史同类正面标杆（${(fc.historical_analogues.positive_benchmarks || []).length}）</h4>
            ${renderAnalogueItems(fc.historical_analogues.positive_benchmarks, "历史库暂无同类正面标杆")}
          </div>
        </div>

        <div class="sub-panel" id="ai-forecast-panel" style="margin-top:0;"></div>
      </div>
    ` : ""}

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

  if (fc) {
    const aiPanel = document.getElementById("ai-forecast-panel");
    renderAiForecastResult(aiPanel, p, cachedAi, reload);

    container.querySelectorAll("[data-jump-project]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedProjectId = Number(btn.dataset.jumpProject);
        state.detailTab = "overview";
        switchView("detail", state.selectedProjectId);
      });
    });

    const runBtn = document.getElementById("btn-run-ai-forecast");
    if (runBtn) {
      runBtn.addEventListener("click", async () => {
        runBtn.disabled = true;
        runBtn.textContent = "DeepSeek 推演中...";
        if (aiPanel) {
          aiPanel.innerHTML = `<div class="muted" style="font-size:12.5px;">正在结合 6 维确定性趋势与历史正反案例调用 DeepSeek 进行情景推演，请稍候...</div>`;
        }
        try {
          const res = await api(`/api/ai/trend-forecast/${p.id}`, { method: "POST" });
          state.aiForecastCache[p.id] = res;
          renderAiForecastResult(aiPanel, p, res, reload);
          runBtn.textContent = "重新生成 DeepSeek 推演";
        } catch (err) {
          toast(err.message, "err");
          renderAiForecastResult(aiPanel, p, state.aiForecastCache[p.id] || null, reload);
          runBtn.textContent = cachedAi ? "重新生成 DeepSeek 推演" : "生成 DeepSeek 情景推演";
        } finally {
          runBtn.disabled = false;
        }
      });
    }

    if (state.detailFocusForecast) {
      state.detailFocusForecast = false;
      const card = document.getElementById("card-trend-forecast");
      if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }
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
function renderProgressTaskTable(tasks) {
  return `<div class="table-wrap"><table>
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


function renderEvidencePerspective(container, detail, bl, reload, switchView) {
  const p = detail.project;
  const m = detail.metrics;
  const msList = m.schedule.milestones;
  const unaligned = bl?.source_meta?.unaligned_tasks || [];
  const labor = m.labor_crosscheck;
  const laborRows = detail.labor_allocations;
  const riskRecords = detail.changes_and_risks.filter((record) => record.record_type === "风险预警");
  const costCats = (state.meta.standard_cost_items || []).map((x) => x.name);

  const monthlyPlan = m.period_plan.calendar_periods;
  const monthlyActual = m.period_plan.period_cost_reports;
  const months = [...new Set([...Object.keys(monthlyPlan), ...Object.keys(monthlyActual)])].sort();

  container.innerHTML = `
    <div class="grid-2">
      <div class="card">
        <div class="card-header"><h3>分期成本计划与当期实际</h3></div>
        ${months.length ? `<div class="table-wrap"><table>
          <thead><tr><th>期间</th><th>分期计划</th><th>填报本期计划</th><th>本期实际</th></tr></thead>
          <tbody>${months.map((month) => `<tr>
            <td>${esc(month)}</td>
            <td>${monthlyPlan[month] ? fmtMoney(monthlyPlan[month].total) : "—"}</td>
            <td>${monthlyActual[month]?.planned == null ? "—" : fmtMoney(monthlyActual[month].planned)}</td>
            <td>${monthlyActual[month]?.actual == null ? "—" : fmtMoney(monthlyActual[month].actual)}</td>
          </tr>`).join("")}</tbody></table></div>` : `<p class="muted">缺少可评估的分期计划或本期成本台账。</p>`}
      </div>
      <div class="card">
        <div class="card-header"><h3>过程结算明细</h3></div>
        ${detail.process_settlements.length ? `<div class="table-wrap"><table>
          <thead><tr><th>阶段</th><th>期间 / 日期</th><th>申报</th><th>审定</th><th>审减</th><th>可信等级</th></tr></thead>
          <tbody>${detail.process_settlements.map((row) => `<tr>
            <td title="${esc(row.source_ref)}"><strong>${esc(row.stage_name)}</strong>${row.remark ? `<div class="muted">${esc(row.remark)}</div>` : ""}</td>
            <td>${esc(row.settlement_period || row.settlement_date)}</td><td>${fmtMoney(row.submitted_amount)}</td>
            <td>${fmtMoney(row.approved_amount)}</td><td>${fmtMoney(row.deducted_amount)}</td>
            <td>${esc(row.data_source_trust)}</td>
          </tr>`).join("")}</tbody></table></div>` : `<p class="muted">暂无过程结算记录。</p>`}
      </div>
    </div>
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
        ${unaligned.length ? `<details style="margin-top:12px;">
          <summary>未归属阶段的任务（${unaligned.length}）</summary>
          ${renderProgressTaskTable(unaligned)}
        </details>` : ""}
      </div>

      <div class="card">
        <div class="card-header">
          <h3>回款计划与核销明细</h3>
          <span class="muted">匹配方式：${esc(m.receivable.allocation_mode || "—")}</span>
        </div>
        <div class="table-wrap">
          <table>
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
    </div>

    <div class="card">
      <div class="card-header"><h3>人工成本与工时交叉核查</h3></div>
      ${laborRows.length ? `
        <div class="meta-strip">
          <span>累计投入 <strong>${labor.used_person_days}</strong> 人天</span>
          <span>计划 <strong>${labor.planned_person_days || "—"}</strong> 人天</span>
          ${labor.burn_rate_pct == null ? "" : `<span>人天消耗率 <strong>${labor.burn_rate_pct}%</strong></span>`}
          ${labor.unconfirmed_months.length ? `<span class="text-orange">待复核双签 ${esc(labor.unconfirmed_months.join("、"))}</span>` : ""}
        </div>
        ${labor.has_allocations ? `<div class="table-wrap"><table>
          <thead><tr><th>用工类型</th><th>附件 9 分摊额</th><th>附件 13 人工成本</th><th>差额</th></tr></thead>
          <tbody>${labor.staff_amounts.map((row) => `<tr><td>${esc(row.staff_type)}</td><td>${fmtMoney(row.allocated_amount)}</td>
            <td>${labor.has_cost_ledger ? fmtMoney(row.cost_ledger_amount) : "待补传"}</td>
            <td>${labor.has_cost_ledger ? fmtMoney(row.difference_amount) : "—"}</td></tr>`).join("")}</tbody>
        </table></div>` : ""}
        <details style="margin-top:10px;"><summary>附件 9/12 明细（${laborRows.length} 条）</summary>
          <div class="table-wrap"><table>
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
    </div>

    <!-- Phase 3：非结构化材料 AI 线索抽取与人工复核闭环 -->
    <div class="card">
      <div class="card-header">
        <div>
          <h3>非结构化材料线索抽取与人工复核（${(detail.clues || []).length}）</h3>
          <div class="muted">粘贴合同、补充协议、经营会纪要或验收材料正文，由 AI 抽取「待核实线索」，人工确认后再转入整改或证据</div>
        </div>
      </div>
      <form id="form-extract-clues" class="sub-panel" style="margin-top:0; margin-bottom:12px;">
        <div class="form-grid" style="margin-bottom:8px;">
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
        <div class="form-field" style="margin-bottom:8px;">
          <label>材料正文（AI 仅抽取待核实线索，严禁直接改写正式台账）</label>
          <textarea name="raw_text" rows="3" required placeholder="粘贴合同付款条款、会议承诺或验收沟通原文..."></textarea>
        </div>
        <div style="display:flex; gap:8px; justify-content:flex-end;">
          <button type="submit" class="btn btn-primary btn-sm" id="btn-run-clue-extract">AI 抽取待核实线索</button>
        </div>
      </form>
      ${(detail.clues || []).length ? `<div class="table-wrap"><table>
        <thead><tr><th>线索 / 原文摘录</th><th>类别</th><th>建议责任人 / 期限</th><th>状态</th><th style="width:220px;">人工复核</th></tr></thead>
        <tbody>${(detail.clues || []).map((cl) => `<tr>
          <td>
            <strong>${esc(cl.title)}</strong>
            <div style="font-size:12px; color:var(--text-secondary);">${esc(cl.content)}</div>
            ${cl.excerpt ? `<div class="muted" style="font-size:11.5px;">摘录：“${esc(cl.excerpt)}”</div>` : ""}
          </td>
          <td><span class="badge badge-status">${esc(cl.clue_type)}</span><div class="muted">${esc(cl.source_doc_type)}</div></td>
          <td>${esc(cl.suggested_owner || "—")}<div class="muted">${esc(cl.suggested_due_date || "无期限")}</div></td>
          <td><span class="badge ${cl.review_status === "已采纳" ? "badge-ok" : cl.review_status === "已驳回" ? "badge-status" : "badge-黄"}">${esc(cl.review_status)}</span></td>
          <td>
            ${cl.review_status === "待核实" ? `<div style="display:flex; gap:5px; flex-wrap:wrap;">
              <button type="button" class="btn btn-primary btn-sm" data-review-clue="${cl.id}" data-clue-status="已采纳" data-clue-action="to_risk">转整改</button>
              <button type="button" class="btn btn-secondary btn-sm" data-review-clue="${cl.id}" data-clue-status="已采纳" data-clue-action="to_evidence">转证据</button>
              <button type="button" class="btn btn-ghost btn-sm" data-review-clue="${cl.id}" data-clue-status="已驳回" data-clue-action="record_only">驳回</button>
            </div>` : `<span class="muted">${esc(cl.reviewed_by || "已复核")}</span>`}
          </td>
        </tr>`).join("")}</tbody>
      </table></div>` : `<p class="muted">暂无抽取或登记的非结构化线索。</p>`}
    </div>

    <div class="card">
      <div class="card-header"><h3>风险跟踪复核记录（附件 18）</h3></div>
      ${riskRecords.length ? `<div class="table-wrap"><table>
        <thead><tr><th>风险与措施</th><th>复核期限</th><th>措施完成情况</th><th>风险控制结果</th><th>操作</th></tr></thead>
        <tbody>${riskRecords.map((record) => `<tr data-risk-review="${record.id}">
          <td><strong>${esc(record.title)}</strong><div class="muted">${esc(record.rectification_plan || record.category)}</div></td>
          <td>${esc(record.due_date || "—")}</td>
          <td><select data-measure-status aria-label="${esc(record.title)} 措施完成情况">${state.meta.risk_measure_statuses
            .map((value) => `<option value="${esc(value)}" ${value === record.measure_status ? "selected" : ""}>${esc(value)}</option>`).join("")}</select></td>
          <td><input data-control-result aria-label="${esc(record.title)} 风险控制结果" value="${esc(record.control_result)}" placeholder="填写复核结论"></td>
          <td><button type="button" class="btn btn-secondary btn-sm" data-save-risk-review>保存复核</button></td>
        </tr>`).join("")}</tbody>
      </table></div>` : `<p class="muted">暂无复核记录，可在异常抽屉登记。</p>`}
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

    ${(() => {
      const applicableFields = (state.meta.management_fields || []).filter((f) => {
        if (!f.is_active) return false;
        if (f.applicable_business_types.length && !f.applicable_business_types.includes(p.business_type)) return false;
        if (f.applicable_scale_levels.length && !f.applicable_scale_levels.includes(p.scale_level)) return false;
        return true;
      });
      const curCf = p.custom_fields || {};
      const missingReq = m.missing_custom_fields;
      const isSealed = p.status === "已关闭" || p.status === "已终止";
      return `
        <details id="card-custom-fields-edit" class="card" ${missingReq.length ? "open" : ""} style="${missingReq.length ? "border-color:#d97706;" : ""}">
          <summary style="cursor:pointer; font-weight:600;">
            项目主档与管理字段编辑（${applicableFields.length} 项专项字段${missingReq.length ? ` · <span class=\"text-red\">待补充 ${missingReq.length} 项：${esc(missingReq.join("、"))}</span>` : " · 已完整"}）
          </summary>
          <form id="form-profile-fields" style="margin-top:12px;">
            <div class="sub-panel" style="margin-top:0; margin-bottom:12px;">
              <h4>项目基础主档信息</h4>
              <div class="form-grid">
                <div class="form-field"><label>项目名称 *</label><input name="name" required value="${esc(p.name || "")}" ${isSealed ? "disabled" : ""} /></div>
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
                <div class="form-field" style="justify-content:flex-end;">
                  <label style="display:flex; gap:8px; align-items:center; font-size:12.5px;">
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
            ${!isSealed ? `<div style="margin-top:10px;"><button class="btn btn-primary btn-sm" type="submit">保存主档与管理字段</button></div>` : ""}
          </form>
        </details>
      `;
    })()}

    ${(() => {
      const changeList = (detail.changes_and_risks || []).filter((r) => r.record_type === "变更申请");
      const canCreateChange = p.status !== "商机筹备" && p.status !== "决算中" && p.status !== "已关闭" && p.status !== "已终止";
      return `
        <div class="card">
          <div class="card-header">
            <h3>已批变更登记（附件 10）</h3>
            <span class="muted">共 ${changeList.length} 条变更 · 登记预算或工期调整后生成新版基线</span>
          </div>
          <div class="table-wrap" style="margin-bottom:${canCreateChange ? "12px" : "0"};">
            <table>
              <thead><tr><th>标题 / 类别</th><th>变更分级</th><th>预算 / 工期影响</th><th>审批状态</th><th>时间</th><th>登记人</th></tr></thead>
              <tbody>
                ${changeList.length === 0 ? `<tr><td colspan="6" class="muted">暂无变更记录</td></tr>` :
                  changeList.map((c) => `<tr>
                    <td><strong>${esc(c.title)}</strong><div class="muted">${esc(c.category || "综合")} · ${esc(c.description || "—")}</div></td>
                    <td><span class="badge ${c.change_level === "重大变更" ? "badge-红" : c.change_level === "重要变更" ? "badge-橙" : "badge-status"}">${esc(c.change_level || "一般变更")}</span></td>
                    <td>预算 ${c.impact_budget_delta >= 0 ? "+" : ""}${fmtMoney(c.impact_budget_delta)} / 工期 ${c.impact_days_delta >= 0 ? "+" : ""}${c.impact_days_delta}天</td>
                    <td><span class="badge ${c.approval_status === "已批准" ? "badge-ok" : c.approval_status === "已驳回" ? "badge-红" : "badge-黄"}">${esc(c.approval_status)}</span></td>
                    <td class="muted" style="font-size:12px;">${esc(c.created_at)}</td>
                    <td class="muted">${esc(c.operator || "—")}</td>
                  </tr>`).join("")}
              </tbody>
            </table>
          </div>
          ${canCreateChange ? `
            <form id="form-new-change" class="sub-panel form-grid" style="margin-top:0;">
              <div class="form-field"><label>变更标题 *</label><input name="title" required placeholder="例如：新增二期接口开发预算调整" /></div>
              <div class="form-field"><label>变更类别</label>
                <select name="category">
                  <option value="预算">预算</option>
                  <option value="工期">工期</option>
                  <option value="范围">范围</option>
                  <option value="综合">综合</option>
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
              <div class="form-field" style="justify-content:flex-end;"><button class="btn btn-primary btn-sm" type="submit">登记已批变更</button></div>
            </form>
          ` : ""}
        </div>
      `;
    })()}

    <div class="card">
      <div class="card-header">
        <h3>成本与收支记录（含原始 Excel 来源定位）</h3>
        <span class="muted">共 ${detail.ledgers.length} 条记录</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>发生日期</th><th>类型</th><th>科目</th><th>金额</th><th>口径 / 来源定位</th><th style="width:72px;">操作</th></tr></thead>
          <tbody>
            ${detail.ledgers.length === 0 ? `<tr><td colspan="6" class="muted">暂无收支记录</td></tr>` :
              detail.ledgers.map((l) => `<tr>
                <td style="white-space:nowrap;">${esc(l.occurred_date)}</td>
                <td><span class="badge badge-status">${esc(l.entry_type)}</span></td>
                <td>${esc(l.category)}</td>
                <td><strong>${fmtFullMoney(l.amount)}</strong></td>
                <td class="muted" style="font-size:12px;">${esc(l.source_ref || l.description || "手工录入")}</td>
                <td>
                  ${!l.import_batch_id && p.status !== "已关闭" && p.status !== "已终止" ? `<button type="button" class="btn btn-danger btn-sm" data-void-ledger="${l.id}" data-ledger-desc="${esc(l.entry_type + ' · ' + l.category)}">作废</button>` : `<span class="muted">—</span>`}
                </td>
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
            <select name="entry_type" id="ledger-entry-type">
              ${Object.keys(state.meta.ledger_categories_by_type || { "实际成本": costCats, "回款到账": ["合同回款"], "收入确认": ["合同收入"], "开票记录": ["合同开票"], "现金支出": ["采购付款"], "分包借款": ["分包加急借款"], "借款冲抵": ["回款冲抵分包借款"] }).map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join("")}
            </select>
          </div>
          <div class="form-field"><label>科目（随类型联动）</label><select name="category" id="ledger-category"></select></div>
          <div class="form-field"><label>金额（元）*</label><input name="amount" type="number" step="0.01" required /></div>
          <div class="form-field"><label>发生日期</label><input name="occurred_date" type="date" value="${todayStr()}" /></div>
          <div class="form-field"><label>说明</label><input name="description" placeholder="凭证或摘要" /></div>
          <div class="form-field" style="justify-content:flex-end;"><button class="btn btn-secondary btn-sm" type="submit">记入台账</button></div>
        </form>
      </div>
    </details>
  `;

  const fpf = document.getElementById("form-profile-fields");
  if (fpf) {
    fpf.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(fpf);
      const updatedCf = Object.assign({}, p.custom_fields || {});
      fpf.querySelectorAll("[data-edit-cf]").forEach((inp) => {
        if (inp.value === "") delete updatedCf[inp.dataset.editCf];
        else updatedCf[inp.dataset.editCf] = inp.type === "number" ? Number(inp.value) : inp.value;
      });
      const satRaw = String(fd.get("satisfaction_score") || "").trim();
      const payload = {
        name: String(fd.get("name") || "").trim() || p.name,
        customer_name: String(fd.get("customer_name") || "").trim(),
        project_manager: String(fd.get("project_manager") || "").trim() || p.project_manager,
        branch: fd.get("branch") || p.branch,
        contract_amount: Number(fd.get("contract_amount") || 0),
        target_margin_rate: Number(fd.get("target_margin_rate") || 20),
        confidential_approved: Boolean(fd.get("confidential_approved")),
        custom_fields: updatedCf,
        operator: getOperator(),
        reason: "更新项目基础主档与专项管理字段",
      };
      if (satRaw !== "") payload.satisfaction_score = Number(satRaw);
      try {
        await api(`/api/projects/${p.id}/profile`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        toast("项目主档与管理字段已保存");
        await refreshProjectsCache();
        reload();
      } catch (err) { toast(err.message, "err"); }
    });
  }

  const formExtractClues = document.getElementById("form-extract-clues");
  if (formExtractClues) {
    formExtractClues.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("btn-run-clue-extract");
      const fd = new FormData(formExtractClues);
      if (btn) { btn.disabled = true; btn.textContent = "AI 抽取中..."; }
      try {
        const res = await api(`/api/ai/extract-clues/${p.id}`, {
          method: "POST",
          body: JSON.stringify({
            source_doc_type: fd.get("source_doc_type"),
            source_doc_name: fd.get("source_doc_name") || "粘贴材料",
            raw_text: fd.get("raw_text"),
            operator: getOperator(),
          }),
        });
        toast(`已抽取 ${res.extracted_count} 条待核实线索，请人工复核`);
        reload();
      } catch (err) {
        toast(err.message, "err");
        if (btn) { btn.disabled = false; btn.textContent = "AI 抽取待核实线索"; }
      }
    });
  }
  container.querySelectorAll("[data-review-clue]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        await api(`/api/clues/${btn.dataset.reviewClue}/review`, {
          method: "POST",
          body: JSON.stringify({
            review_status: btn.dataset.clueStatus,
            adopt_action: btn.dataset.clueAction,
            operator: getOperator(),
            review_note: "前端一键复核",
          }),
        });
        toast("线索复核已保存，项目风险与生命线已重算");
        await refreshProjectsCache();
        reload();
      } catch (err) { toast(err.message, "err"); }
    });
  });

  container.querySelectorAll("[data-save-risk-review]").forEach((button) => {
    button.addEventListener("click", async () => {
      const row = button.closest("[data-risk-review]");
      try {
        await api(`/api/changes/${row.dataset.riskReview}/handle`, {
          method: "POST",
          body: JSON.stringify({
            measure_status: row.querySelector("[data-measure-status]").value,
            control_result: row.querySelector("[data-control-result]").value,
            operator: getOperator(),
            reason: "更新附件 18 风险跟踪复核",
          }),
        });
        toast("复核记录已保存");
        reload();
      } catch (err) { toast(err.message, "err"); }
    });
  });

  const formNewChange = document.getElementById("form-new-change");
  if (formNewChange) {
    formNewChange.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(formNewChange);
      try {
        await api(`/api/projects/${p.id}/changes`, {
          method: "POST",
          body: JSON.stringify({
            record_type: "变更申请",
            title: fd.get("title"),
            category: fd.get("category"),
            impact_budget_delta: Number(fd.get("impact_budget_delta") || 0),
            approval_basis: fd.get("approval_basis"),
            impact_cost_category: fd.get("impact_cost_category"),
            impact_days_delta: Number(fd.get("impact_days_delta") || 0),
            description: fd.get("description") || "",
            operator: getOperator(),
          }),
        });
        toast("已登记批准的变更");
        await refreshProjectsCache();
        reload();
      } catch (err) { toast(err.message, "err"); }
    });
  }

  container.querySelectorAll("[data-void-ledger]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const lid = btn.dataset.voidLedger;
      const desc = btn.dataset.ledgerDesc || "该台账记录";
      const ok = await confirmAction({
        title: "确认作废手工台账记录",
        message: `即将留痕作废「${desc}」（ID #${lid}）。`,
        details: ["作废后不再计入最新实际成本/回款/现金流汇总", "作废前原始数据将完整保留在审计日志中"],
        confirmText: "确认作废",
        danger: true,
      });
      if (!ok) return;
      try {
        const q = new URLSearchParams({ operator: getOperator(), reason: `手工纠错作废：${desc}` });
        await api(`/api/ledgers/${lid}/void?${q.toString()}`, { method: "POST" });
        toast("台账记录已留痕作废");
        await refreshProjectsCache();
        reload();
      } catch (err) { toast(err.message, "err"); }
    });
  });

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
  const typeSel = document.getElementById("ledger-entry-type");
  const catSel = document.getElementById("ledger-category");
  const catMap = state.meta.ledger_categories_by_type || { "实际成本": costCats, "回款到账": ["合同回款"], "收入确认": ["合同收入"], "开票记录": ["合同开票"], "现金支出": ["采购付款"], "分包借款": ["分包加急借款"], "借款冲抵": ["回款冲抵分包借款"] };
  const syncLedgerCategories = () => {
    if (!typeSel || !catSel) return;
    const opts = catMap[typeSel.value] || [];
    catSel.innerHTML = opts.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
  };
  if (typeSel && catSel) {
    syncLedgerCategories();
    typeSel.addEventListener("change", syncLedgerCategories);
  }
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
        await refreshProjectsCache();
        reload();
      } catch (err) { toast(err.message, "err"); }
    });
  }
}
