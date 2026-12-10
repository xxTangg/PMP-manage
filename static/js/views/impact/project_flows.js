import { selectWorkflow, state } from "../../state.js?v=3.3.0-ontology";
import { alertBadge, esc } from "../../api.js?v=3.3.0-ontology";
import { mountCausalGraph, renderCausalEvidence, renderIssueChoices } from "../detail/causal_graph.js?v=3.3.0-ontology";
import { sendPromptToAi } from "./shared.js?v=3.3.0-ontology";

export function renderProjectSection(container, page, switchView, reloadView) {
  const { project_id: projectId, issue_chains: issues, causal_graphs: graphs, observed_correlations: correlations } = page;
  const previous = state.workflowSelection.projectId === projectId ? state.workflowSelection : {};
  const issue = issues.find((row) => row.id === previous.issueId) || issues[0];
  const graph = graphs[issue?.id];
  const node = graph?.nodes.find((row) => row.activity === previous.activity) || graph?.center;
  if (issue) selectWorkflow(projectId, {
    issueId: issue.id, activity: node.activity, processId: node.process_id, scope: issue.scope, view: "causal",
  });
  container.innerHTML = `<section class="data-panel">
    <div class="data-panel-header"><h3>流程归因与交接</h3>
      <select id="impact-project-picker" class="compact-select flow-project-picker" aria-label="切换项目">
        ${state.projectsCache.map(({ project }) => `<option value="${project.id}" ${project.id === projectId ? "selected" : ""}>
          ${esc(project.project_code)} · ${esc(project.name)}</option>`).join("")}
      </select>
      ${alertBadge(page.overall_alert_level)}
      ${state.impactBreadcrumb ? '<button type="button" id="btn-back-to-portfolio" class="btn btn-ghost btn-sm">返回公司关联诊断</button>' : ""}
    </div>
    <div class="data-panel-body lc-workspace">
      ${issue ? `
        <section class="workflow-visual" aria-label="实例级归因">
          <div class="lc-stage-header"><h3>${esc(issue.title)}</h3>
            <div class="row-actions">
              <button type="button" class="btn btn-secondary btn-sm" data-flow-detail>查看活动明细</button>
              <button type="button" class="btn btn-secondary btn-sm" data-flow-ai>AI 解释凭据与影响</button>
            </div>
          </div>
          <div data-causal-slot></div>
          ${renderCausalEvidence(graph.evidence, projectId)}
        </section>
        ${issues.length > 1 ? `<section><h3 class="workflow-title">切换问题链</h3>
          ${renderIssueChoices(issues, issue.id, 3, issues.indexOf(issue) >= 3)}</section>` : ""}
      ` : '<p class="muted">当前没有需要归因的经营问题。</p>'}
      ${correlations.length ? `<details><summary>经营关联与历史参考（${correlations.length}）</summary><ul>
        ${correlations.map((row) => `<li><strong>${esc(row.pattern)}</strong> · ${esc(row.certainty)}<p>
          ${esc(row.confirmed_facts || row.fact_a || row.verify_direction || "")}</p></li>`).join("")}</ul></details>` : ""}
    </div></section>`;
  container.querySelector("#impact-project-picker").addEventListener("change", (event) => {
    state.selectedProjectId = Number(event.target.value);
    selectWorkflow(state.selectedProjectId);
    reloadView();
  });
  container.querySelector("#btn-back-to-portfolio")?.addEventListener("click", () => {
    state.impactTab = "portfolio";
    state.impactBreadcrumb = null;
    reloadView();
  });
  mountCausalGraph(container, "impact-causal-chart", graph, node?.activity, (activity) => {
    selectWorkflow(projectId, { issueId: issue.id, activity });
    renderProjectSection(container, page, switchView, reloadView);
  });
  if (!issue) return;
  container.querySelectorAll("[data-workflow-issue]").forEach((button) => button.addEventListener("click", () => {
    const id = button.dataset.workflowIssue;
    selectWorkflow(projectId, { issueId: id });
    renderProjectSection(container, page, switchView, reloadView);
    container.querySelector(`[data-workflow-issue="${CSS.escape(id)}"]`)?.focus();
  }));
  container.querySelector("[data-flow-detail]").addEventListener("click", () => {
    state.detailTab = "overview";
    state.scrollToLifecycle = true;
    switchView("detail", projectId);
  });
  container.querySelector("[data-flow-ai]").addEventListener("click", () => {
    const { scope } = issue;
    const refs = [...new Set(graph.evidence.map((item) => item.source.ref))].slice(0, 4).join("、");
    const nodes = new Map(graph.nodes.map((row) => [row.activity, row]));
    const facts = graph.edges.map((edge) =>
      `${nodes.get(edge.source).name} → ${nodes.get(edge.target).name}（${edge.kind}，${edge.label}）`);
    sendPromptToAi(`请解释项目「${page.project_name}」的「${issue.title}」，当前查看活动 ${node.name}（${node.activity}）。
业务实例：${issue.subject_label}。${scope.contract ? `合同号 ${scope.contract}。` : ""}${scope.payment ? `回款节点 ID ${scope.payment}。` : ""}${scope.period_list?.length ? `归属期 ${scope.period_list.join("、")}。` : ""}
${refs ? `本地凭据：${refs}。` : ""}${facts.length ? `此实例的关联：${facts.join("；")}。` : ""}
请在该业务实例范围内说明已有凭据、上游卡点、下游影响和待核实事项。`);
  });
}
