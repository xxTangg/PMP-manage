/** 单项目页签 3：流程与进度（默认只呈现四件事：当前办理 / 被阻塞 / 缺件 / 下一步责任人；完整图谱与凭据按需展开） */

import { state } from "../../state.js?v=3.9.0-pmap";
import { esc } from "../../api.js?v=3.9.0-pmap";
import { renderProjectGanttChart } from "../../charts.js?v=3.9.0-pmap";
import { renderProcessIssueWorkspace } from "./process_issue_map.js?v=3.9.9-rf";
import { renderLifecycleWorkspace } from "./lifecycle.js?v=3.9.0-pmap";

export function renderProcessTab(container, detail, reload, switchView, openEvidenceSection = null) {
  const { project, metrics: m } = detail;
  const lc = detail.process_lifecycle || { stages: [], inversions: [], current_stage: {} };
  const stages = lc.stages || [];
  const curStage = lc.current_stage || stages[0] || {};
  const blockedStages = stages.filter((s) => ["red", "orange"].includes(s.color));
  const missingInputs = [];
  for (const st of blockedStages.length ? blockedStages : [curStage]) {
    for (const inp of st?.input_specs || []) {
      if (!inp.present) missingInputs.push(`${st.name}：${inp.name}`);
    }
  }
  const primaryBlocked = blockedStages[0] || curStage;
  const hasTasks = (m.schedule?.milestones || []).some((node) => node.tasks?.length);

  container.innerHTML = `
    <div class="page-stack">
      <!-- 默认只告诉用户四件事：当前办理 / 卡在哪里 / 缺什么条件 / 下一步找谁 -->
      <div class="erp-guidance-grid" aria-label="流程工作指引">
        <div class="erp-guidance-card">
          <div class="erp-guidance-label">1. 当前正在办理</div>
          <div class="erp-guidance-val">${esc(curStage.key ? `${curStage.key} ${curStage.name}` : "未识别阶段")}</div>
          <div class="erp-guidance-sub">状态：${esc(curStage.status || project.status || "执行中")}</div>
        </div>
        <div class="erp-guidance-card">
          <div class="erp-guidance-label">2. 被阻塞 / 倒挂事项</div>
          <div class="erp-guidance-val ${blockedStages.length ? "text-red" : ""}">${blockedStages.length ? `${blockedStages.length} 处流程阻断` : "当前无流程阻断"}</div>
          <div class="erp-guidance-sub">${blockedStages.length ? esc(blockedStages.slice(0, 2).map((s) => s.name).join("、")) : "各前置审批节点正常"}</div>
        </div>
        <div class="erp-guidance-card">
          <div class="erp-guidance-label">3. 尚缺前置条件</div>
          <div class="erp-guidance-val">${missingInputs.length ? `缺 ${missingInputs.length} 项要件` : "要件齐全"}</div>
          <div class="erp-guidance-sub">${missingInputs.length ? esc(missingInputs.slice(0, 2).join("；")) : "未发现必备输入缺项"}</div>
        </div>
        <div class="erp-guidance-card">
          <div class="erp-guidance-label">4. 下一步责任人</div>
          <div class="erp-guidance-val">${esc(primaryBlocked?.owner_role || project.project_manager || "项目经理")}</div>
          <div class="erp-guidance-sub">项目经理：${esc(project.project_manager || "—")}${project.sales_owner ? ` · 销售：${esc(project.sales_owner)}` : ""}</div>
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

  container.querySelector("#btn-proc-goto-milestone-grid")?.addEventListener("click", () => {
    state.importTargetProject = { id: project.id, project_code: project.project_code, name: project.name };
    switchView("imports", project.id, {
      importsSubTab: "grid",
      importInitialSheet: "关键里程碑计划",
      fromView: "detail",
      fromProjectId: project.id,
      fromDetailTab: "process",
      fromLabel: `「${project.name}」`,
    });
  });

  const slot = container.querySelector("#proc-deep-slot");
  const modeBtns = container.querySelectorAll("[data-proc-mode]");
  let mode = "map";

  function renderDeep() {
    modeBtns.forEach((b) => {
      const active = b.dataset.procMode === mode;
      b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", String(active));
    });
    if (mode === "map") {
      slot.innerHTML = `<div id="proc-map-inner" class="page-stack"></div>`;
      renderProcessIssueWorkspace(slot.querySelector("#proc-map-inner"), detail, () => {
        mode = "evidence";
        renderDeep();
      });
    } else {
      slot.innerHTML = `<div id="proc-lifecycle-inner"></div>`;
      renderLifecycleWorkspace(slot.querySelector("#proc-lifecycle-inner"), detail, reload, switchView, openEvidenceSection);
    }
  }

  modeBtns.forEach((b) => {
    b.addEventListener("click", () => {
      mode = b.dataset.procMode;
      renderDeep();
    });
  });

  renderDeep();
}
