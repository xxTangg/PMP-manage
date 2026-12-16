/** 单项目页签 3：流程与进度（默认只呈现四件事：当前办理 / 被阻塞 / 缺件 / 下一步责任人；完整图谱与凭据按需展开） */

import { state } from "../../state.js?v=3.9.0-pmap";
import { esc } from "../../api.js?v=3.9.0-pmap";
import { renderProjectGanttChart } from "../../charts.js?v=3.9.0-pmap";
import { renderProcessIssueWorkspace } from "./process_issue_map.js?v=4.2.1";
import { renderLifecycleWorkspace } from "./lifecycle.js?v=3.9.0-pmap";

export function renderProcessTab(container, detail, reload, switchView, openEvidenceSection = null) {
  const { project, metrics: m } = detail;
  const lc = detail.process_lifecycle || { stages: [], inversions: [], current_stage: {} };
  const stages = lc.stages || [];
  const prog = lc.progression || null;
  const curStage = lc.current_stage || stages[0] || {};
  const blockedStages = stages.filter((s) => ["red", "orange"].includes(s.color));
  const backwardGaps = prog?.backward_gaps || [];
  const nextStep = prog?.next_steps?.[0] || null;
  const latestNode = prog?.latest_stage || null;
  const latestEv = latestNode?.evidences?.[0] || null;
  const nextMilestone = prog?.upcoming_context?.next_milestone || null;
  const nextPayment = prog?.upcoming_context?.next_payment || null;
  const hasTasks = (m.schedule?.milestones || []).some((node) => node.tasks?.length);

  const stageStepClass = (status) => {
    if (status === "frontier") return "is-active";
    if (status === "before_ok") return "is-done";
    if (status === "before_inverted") return "is-danger";
    return "";
  };

  const stageStepStyle = (status, isSelected) => {
    const base = "cursor:pointer;border:1px solid transparent;";
    const ring = isSelected ? "box-shadow:0 0 0 2px #155eef;" : "";
    if (status === "before_missing") {
      return `${base}${ring}background:#fff7e6;color:#d46b08;border-color:#ffd591;`;
    }
    if (status === "upcoming") {
      return `${base}${ring}border:1px dashed #cbd5e1;`;
    }
    return `${base}${ring}`;
  };

  const stageDotText = (node) => {
    if (node.status === "before_ok") return "✓";
    if (node.status === "before_missing" || node.status === "before_inverted") return "!";
    return String(node.order);
  };

  const renderLineageDetail = (node) => {
    if (!node) return "";
    const statusLabelMap = {
      frontier: "最新到达节点（数据锚点）",
      before_ok: "前置节点（数据齐全）",
      before_missing: "前置节点（数据缺失）",
      before_inverted: "前置节点（顺序倒挂）",
      upcoming: "后续待推进步骤",
    };
    const badgeCls =
      node.status === "frontier"
        ? "badge-蓝"
        : node.status === "before_ok"
          ? "badge-ok"
          : node.status === "before_missing"
            ? "badge-橙"
            : node.status === "before_inverted"
              ? "badge-红"
              : "badge-status";

    return `
      <div class="sub-panel" style="margin-top:12px;padding:12px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong>${esc(node.stage_id)} ${esc(node.name)}</strong>
            <span class="badge ${badgeCls}">${esc(statusLabelMap[node.status] || node.status)}</span>
            <span class="muted" style="font-size:12px;">对应制度节点：${esc(node.primary_activity)} · 责任角色：${esc(node.owner_role || "—")}</span>
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            ${node.primary_activity ? `<button type="button" class="btn btn-primary btn-xs" data-locate-activity="${esc(node.primary_activity)}">在流程图中定位 →</button>` : ""}
            ${node.sheet_name ? `<button type="button" class="btn btn-secondary btn-xs" data-prog-goto-sheet="${esc(node.sheet_name)}">去数据中心「${esc(node.sheet_name)}」→</button>` : ""}
          </div>
        </div>
        <dl class="finding-body detail-flush">
          ${node.evidences?.length ? `
            <div>
              <dt>命中数据依据</dt>
              <dd>${node.evidences.map((ev) => `【${esc(ev.sheet_name)}】${esc(ev.label)}（表 ${esc(ev.table)}.${esc(ev.field)}，共 ${ev.count} 条${ev.latest_date ? `，最新 ${esc(ev.latest_date)}` : ""}）`).join("；")}</dd>
            </div>
          ` : ""}
          ${!node.matched && node.status !== "upcoming" ? `
            <div><dt>缺失判定</dt><dd>未检测到该环节对应的业务台账记录（应在「${esc(node.sheet_name)}」补充）。</dd></div>
          ` : ""}
          ${node.missing_checks?.length ? `
            <div>
              <dt>前置缺失项</dt>
              <dd>${node.missing_checks.map((mc) => `【${esc(mc.sheet_name)}】${esc(mc.reason)}`).join("；")}</dd>
            </div>
          ` : ""}
          ${node.inversions?.length ? `
            <div>
              <dt>日期倒挂冲突</dt>
              <dd class="text-red">${node.inversions.map((inv) => `${esc(inv.title)}：${esc(inv.fact)}`).join("；")}</dd>
            </div>
          ` : ""}
          ${node.status === "upcoming" && node.next_deliverables?.length ? `
            <div><dt>下一步核心交付与数据要求</dt><dd>${node.next_deliverables.map((d) => esc(d)).join("、")}</dd></div>
          ` : ""}
        </dl>
      </div>
    `;
  };

  container.innerHTML = `
    <div class="page-stack" id="proc-tab-root">
      <!-- 分析视角摘要：当前步骤 / 前置数据缺失 / 规则与倒挂异常 / 下一步做什么 -->
      <div class="erp-guidance-grid" aria-label="流程分析摘要">
        <div class="erp-guidance-card">
          <div class="erp-guidance-label" style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
            <span>1. 当前步骤</span>
            ${(latestNode?.primary_activity || curStage.key) ? `<button type="button" class="link-action" data-locate-activity="${esc(latestNode?.primary_activity || curStage.key)}">在图中定位 →</button>` : ""}
          </div>
          <div class="erp-guidance-val">${esc(latestNode ? `${latestNode.stage_id} ${latestNode.name}` : (curStage.key ? `${curStage.key} ${curStage.name}` : "未识别阶段"))}</div>
          <div class="erp-guidance-sub">${latestEv ? `${esc(latestEv.sheet_name)} · ${esc(latestEv.label)}${latestEv.latest_date ? ` (${esc(latestEv.latest_date)})` : ""}` : `状态：${esc(curStage.status || project.status || "执行中")}`}</div>
        </div>
        <div class="erp-guidance-card">
          <div class="erp-guidance-label">2. 前置数据缺失</div>
          <div class="erp-guidance-val ${backwardGaps.length ? "text-orange" : ""}">${backwardGaps.length ? `${backwardGaps.length} 处缺数/倒挂` : "前置数据齐全"}</div>
          <div class="erp-guidance-sub">${backwardGaps.length ? esc(backwardGaps.slice(0, 2).map((g) => `${g.stage_name}(${g.field_label})`).join("；")) : "最新节点前各环节均有数据佐证"}</div>
        </div>
        <div class="erp-guidance-card">
          <div class="erp-guidance-label">3. 规则与倒挂异常</div>
          <div class="erp-guidance-val ${blockedStages.length ? "text-red" : ""}">${blockedStages.length ? `${blockedStages.length} 处异常` : "当前无流程异常"}</div>
          <div class="erp-guidance-sub">${blockedStages.length ? esc(blockedStages.slice(0, 2).map((s) => s.name).join("、")) : "制度与时限规则正常"}</div>
        </div>
        <div class="erp-guidance-card">
          <div class="erp-guidance-label" style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
            <span>4. 下一步做什么</span>
            ${nextStep?.primary_activity ? `<button type="button" class="link-action" data-locate-activity="${esc(nextStep.primary_activity)}">在图中定位 →</button>` : ""}
          </div>
          <div class="erp-guidance-val">${esc(nextStep ? `${nextStep.stage_id} ${nextStep.name}` : "已至项目收口")}</div>
          <div class="erp-guidance-sub">${nextMilestone ? `近期节点：${esc(nextMilestone.name)}${nextMilestone.planned_date ? ` (${esc(nextMilestone.planned_date)})` : ""}` : nextPayment ? `待收节点：${esc(nextPayment.name)}` : (nextStep ? esc(nextStep.deliverables.slice(0, 2).join("、")) : "项目已完成全主干流程")}</div>
        </div>
      </div>

      <!-- 里程碑与回款进度甘特图 -->
      <section class="data-panel" aria-labelledby="process-gantt-title">
        <div class="data-panel-header">
          <h2 id="process-gantt-title" class="data-panel-title">里程碑与回款进度计划</h2>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            ${hasTasks ? `<div class="seg-tabs" aria-label="进度图范围">
              <button type="button" class="seg-tab" data-gantt-mode="milestones" aria-pressed="true">仅看里程碑</button>
              <button type="button" class="seg-tab" data-gantt-mode="tasks" aria-pressed="false">展开子任务</button>
            </div>` : ""}
            <button type="button" class="btn btn-secondary btn-sm" id="btn-proc-goto-milestone-grid">去数据中心改里程碑计划</button>
          </div>
        </div>
        <div class="detail-panel-body">
          <ul id="gantt-legend" class="gantt-legend" aria-label="甘特图图例">
            <li><i class="gantt-plan"></i>计划</li><li><i class="gantt-active"></i>进行中</li><li><i class="gantt-done"></i>已完成</li>
            <li><i class="gantt-late"></i>延期</li><li><i class="gantt-payment"></i>回款节点</li><li><i class="gantt-cutoff"></i>截止日</li>
          </ul>
          <div id="chart-project-gantt" class="gantt-chart"></div>
        </div>
      </section>

      ${prog?.mainline_nodes?.length ? `
        <section class="data-panel" aria-label="主干流程锚定与数据反推">
          <div class="data-panel-header">
            <h2 class="data-panel-title">主干流程锚定与数据反推（9 表血缘）</h2>
            <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
              ${(prog.bypass_tracks || []).filter((bt) => bt.active).map((bt) => `<span class="badge badge-status">旁路激活：${esc(bt.name)}</span>`).join("")}
            </div>
          </div>
          <div class="detail-panel-body">
            <div class="stage-stepper" id="proc-mainline-stepper">
              ${prog.mainline_nodes.map((node) => `
                <button type="button" class="stage-step ${stageStepClass(node.status)}" data-prog-stage="${esc(node.stage_id)}" style="${stageStepStyle(node.status, node.status === "frontier")}">
                  <span class="stage-step-dot">${stageDotText(node)}</span>
                  <span>${esc(node.stage_id)} ${esc(node.name)}</span>
                  ${node.status === "frontier" ? `<span class="badge badge-蓝" style="padding:1px 6px;font-size:10.5px;">当前</span>` : ""}
                  ${nextStep && node.stage_id === nextStep.stage_id ? `<span class="badge badge-status" style="padding:1px 6px;font-size:10.5px;">下一步</span>` : ""}
                </button>
              `).join("")}
            </div>
            <div id="proc-lineage-detail-slot">${renderLineageDetail(prog.mainline_nodes.find((n) => n.status === "frontier") || prog.mainline_nodes[0])}</div>
          </div>
        </section>
      ` : ""}

      <!-- 按需切换：流程与问题关联图谱 / 完整凭据核验工作区 -->
      <section class="data-panel">
        <div class="data-panel-header">
          <h2 class="data-panel-title">流程深层分析与凭据核验</h2>
          <div class="seg-tabs" role="group" aria-label="流程分析模式">
            <button type="button" class="seg-tab active" data-proc-mode="map" aria-pressed="true">预警与流程关联图谱</button>
            <button type="button" class="seg-tab" data-proc-mode="evidence" aria-pressed="false">完整流程与凭据核验</button>
          </div>
        </div>
        <div id="proc-deep-slot" class="detail-panel-body"></div>
      </section>
    </div>
  `;

  const ganttModes = container.querySelectorAll("[data-gantt-mode]");
  function renderGantt(showTasks) {
    const drawn = renderProjectGanttChart("chart-project-gantt", project, m, showTasks);
    const legend = container.querySelector("#gantt-legend");
    if (legend) legend.hidden = !drawn;
    ganttModes.forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.ganttMode === "tasks") === showTasks)));
  }
  renderGantt(false);
  ganttModes.forEach((b) => b.addEventListener("click", () => renderGantt(b.dataset.ganttMode === "tasks")));

  const gotoImportSheet = (sheetName) => {
    state.importTargetProject = { id: project.id, project_code: project.project_code, name: project.name };
    switchView("imports", project.id, {
      importsSubTab: "grid",
      importInitialSheet: sheetName,
      fromView: "detail",
      fromProjectId: project.id,
      fromDetailTab: "process",
      fromLabel: `「${project.name}」`,
    });
  };

  container.querySelector("#btn-proc-goto-milestone-grid")?.addEventListener("click", () => {
    gotoImportSheet("关键里程碑计划");
  });

  const slot = container.querySelector("#proc-deep-slot");
  const modeBtns = container.querySelectorAll("[data-proc-mode]");
  let mode = "map";
  let issueWorkspace = null;

  const lineageSlot = container.querySelector("#proc-lineage-detail-slot");
  let selectedProgStageId = latestNode?.stage_id || null;

  const bindLineageSheetButtons = () => {
    lineageSlot?.querySelectorAll("[data-prog-goto-sheet]").forEach((btn) => {
      btn.addEventListener("click", () => gotoImportSheet(btn.dataset.progGotoSheet));
    });
  };
  bindLineageSheetButtons();

  container.querySelectorAll("[data-prog-stage]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sid = btn.dataset.progStage;
      const node = prog?.mainline_nodes?.find((n) => n.stage_id === sid);
      if (!node || !lineageSlot) return;
      if (selectedProgStageId === sid) {
        selectedProgStageId = null;
        lineageSlot.innerHTML = "";
      } else {
        selectedProgStageId = sid;
        lineageSlot.innerHTML = renderLineageDetail(node);
        bindLineageSheetButtons();
        if (mode === "map" && issueWorkspace && node.primary_activity) {
          issueWorkspace.focusStage(node.primary_activity, false);
        }
      }
      container.querySelectorAll("[data-prog-stage]").forEach((el) => {
        const n = prog?.mainline_nodes?.find((x) => x.stage_id === el.dataset.progStage);
        if (n) el.setAttribute("style", stageStepStyle(n.status, n.stage_id === selectedProgStageId));
      });
    });
  });

  function renderDeep() {
    modeBtns.forEach((b) => {
      const active = b.dataset.procMode === mode;
      b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", String(active));
    });
    if (mode === "map") {
      slot.innerHTML = `<div id="proc-map-inner" class="page-stack"></div>`;
      issueWorkspace = renderProcessIssueWorkspace(slot.querySelector("#proc-map-inner"), detail, () => {
        mode = "evidence";
        container.querySelector("#proc-tab-root")?.addEventListener("click", (e) => {
    const locateBtn = e.target.closest("[data-locate-activity]");
    if (!locateBtn) return;
    const actCode = locateBtn.dataset.locateActivity;
    if (!actCode) return;
    if (mode !== "map" || !issueWorkspace) {
      mode = "map";
      renderDeep();
    }
    issueWorkspace?.focusStage(actCode, true);
  });

  renderDeep();
      });
    } else {
      issueWorkspace = null;
      slot.innerHTML = `<div id="proc-lifecycle-inner"></div>`;
      renderLifecycleWorkspace(slot.querySelector("#proc-lifecycle-inner"), detail, reload, switchView, openEvidenceSection);
    }
  }

  modeBtns.forEach((b) => {
    b.addEventListener("click", () => {
      mode = b.dataset.procMode;
      container.querySelector("#proc-tab-root")?.addEventListener("click", (e) => {
    const locateBtn = e.target.closest("[data-locate-activity]");
    if (!locateBtn) return;
    const actCode = locateBtn.dataset.locateActivity;
    if (!actCode) return;
    if (mode !== "map" || !issueWorkspace) {
      mode = "map";
      renderDeep();
    }
    issueWorkspace?.focusStage(actCode, true);
  });

  renderDeep();
    });
  });

  container.querySelector("#proc-tab-root")?.addEventListener("click", (e) => {
    const locateBtn = e.target.closest("[data-locate-activity]");
    if (!locateBtn) return;
    const actCode = locateBtn.dataset.locateActivity;
    if (!actCode) return;
    if (mode !== "map" || !issueWorkspace) {
      mode = "map";
      renderDeep();
    }
    issueWorkspace?.focusStage(actCode, true);
  });

  renderDeep();
}
