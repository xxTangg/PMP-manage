/** 单项目核心展示层：02 预警与问题清单 + 03 流程与问题关联图谱（解释「为什么错」与「按流程应该怎样」） */

import { alertBadge, esc, fmtMoney } from "../../api.js?v=3.9.0-pmap";
import { operatingFindings, processHealth } from "../../project_summary.js?v=3.9.0-pmap";
import { mountCausalGraph } from "./causal_graph.js?v=3.9.0-pmap";
import { bindSwimlane, renderSwimlane } from "./swimlane.js?v=3.9.0-pmap";
import { bindBusinessPanorama, renderBusinessPanorama } from "./business_panorama.js?v=3.9.0-pmap";

const ALERT_RANK = { "红": 0, "橙": 1, "黄": 2, "蓝": 3, "未评估": 4 };
const KIND_META = {
  inversion: { label: "流程倒挂", badgeCls: "badge-红" },
  blocker: { label: "流程卡点", badgeCls: "badge-橙" },
  operating: { label: "经营预警", badgeCls: "badge-蓝" },
};

function cleanFindingTitle(title) {
  return String(title || "").replace(/^预测完工[红橙黄]灯（EAC 预计超支 (.+)）$/, "预计完工成本超预算 $1");
}

function normText(s) {
  return String(s || "").replace(/[\s，。；：、（）()【】\[\]-]/g, "").toLowerCase();
}

/**
 * 汇总项目的所有暴露问题（流程倒挂 + 流程卡点 + 经营预警），并自动映射到对应流程节点与因果图。
 */
export function buildUnifiedWarnings(detail) {
  const lifecycle = detail.process_lifecycle || { stages: [], inversions: [] };
  const stagesByKey = new Map((lifecycle.stages || []).map((s) => [s.key, s]));
  const issueChains = detail.issue_chains || [];
  const causalGraphs = detail.causal_graphs || {};
  const findings = operatingFindings(detail.findings || []);
  const inversions = (lifecycle.inversions || []).filter((inv) => inv.risk_kind === "倒挂");

  const issueByActivity = new Map();
  for (const ic of issueChains) {
    if (ic.activity && !issueByActivity.has(ic.activity)) {
      issueByActivity.set(ic.activity, ic);
    }
  }

  const items = [];
  const seenKeys = new Set();

  // 1. 流程卡点（自带最完整的因果阻塞图）
  for (const ic of issueChains) {
    const stage = stagesByKey.get(ic.activity);
    const isInv = inversions.some((inv) => inv.stage_key === ic.activity);
    const relatedFinding = findings.find(
      (f) => f.stage_key === ic.activity && (normText(f.title).includes(normText(ic.title).slice(0, 6)) || f.alert_level === ic.alert_level)
    );
    const dedupKey = `${ic.activity || ""}:${normText(ic.title).slice(0, 12)}`;
    seenKeys.add(dedupKey);
    items.push({
      id: `ic:${ic.id}`,
      kind: isInv ? "inversion" : "blocker",
      alert_level: ic.alert_level || (isInv ? "红" : "橙"),
      title: ic.title,
      summary: ic.blocker_text || relatedFinding?.fact || "当前节点存在前置未闭环或规则阻断。",
      impactText: relatedFinding?.impact_amount > 0
        ? fmtMoney(relatedFinding.impact_amount)
        : relatedFinding?.risk_type === "进度风险" && relatedFinding?.impact_metric_value > 0
          ? `${relatedFinding.impact_metric_value} 天`
          : "",
      stageKey: ic.activity || stage?.key || "",
      stageName: stage?.name || relatedFinding?.stage_name || "",
      processId: ic.process_id || stage?.process_id || "",
      owner: ic.owner || stage?.owner_role || relatedFinding?.owner_name || "",
      issueId: causalGraphs[ic.id] ? ic.id : null,
      scope: ic.scope || {},
      finding: relatedFinding || null,
      issueChain: ic,
    });
  }

  // 2. 未被卡点覆盖的流程倒挂
  for (let idx = 0; idx < inversions.length; idx++) {
    const inv = inversions[idx];
    const stage = stagesByKey.get(inv.stage_key);
    const linkedIssue = issueByActivity.get(inv.stage_key);
    if (linkedIssue && items.some((x) => x.issueId === linkedIssue.id && x.stageKey === inv.stage_key)) {
      continue;
    }
    const dedupKey = `${inv.stage_key || ""}:${normText(inv.title).slice(0, 12)}`;
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);
    items.push({
      id: `inv:${idx}:${inv.stage_key || idx}`,
      kind: "inversion",
      alert_level: "红",
      title: inv.title || "流程顺序倒挂",
      summary: inv.detail || inv.reason || "未完成前置必要流程即提前触发后续执行或财务动作。",
      impactText: "",
      stageKey: inv.stage_key || "",
      stageName: stage?.name || "",
      processId: stage?.process_id || "",
      owner: stage?.owner_role || "",
      issueId: linkedIssue && causalGraphs[linkedIssue.id] ? linkedIssue.id : null,
      scope: linkedIssue?.scope || {},
      finding: null,
      issueChain: linkedIssue || null,
    });
  }

  // 3. 经营预警（findings），自动关联同节点或同流程的因果图
  for (const f of findings) {
    const title = cleanFindingTitle(f.title);
    const dedupKey = `${f.stage_key || ""}:${normText(title).slice(0, 12)}`;
    if (seenKeys.has(dedupKey)) continue;
    // 如果已作为某条卡点的主关联 finding 且标题高度重合，则不重复列出
    const alreadyMerged = items.some((x) => x.finding === f && x.stageKey === f.stage_key && normText(x.title) === normText(title));
    if (alreadyMerged) continue;
    seenKeys.add(dedupKey);

    const stage = stagesByKey.get(f.stage_key);
    const linkedIssue = issueByActivity.get(f.stage_key)
      || (stage?.process_id ? issueChains.find((ic) => ic.process_id === stage.process_id && causalGraphs[ic.id]) : null);
    const impactText = f.impact_amount > 0
      ? fmtMoney(f.impact_amount)
      : f.risk_type === "进度风险" && f.impact_metric_value > 0
        ? `${f.impact_metric_value} 天`
        : "";

    items.push({
      id: `f:${f.finding_key || title}`,
      kind: "operating",
      alert_level: f.alert_level || "黄",
      title,
      summary: [f.fact, f.impact].filter(Boolean).join(" "),
      impactText,
      stageKey: f.stage_key || stage?.key || "",
      stageName: f.stage_name || stage?.name || "",
      processId: stage?.process_id || linkedIssue?.process_id || "",
      owner: f.owner_name || stage?.owner_role || "",
      issueId: linkedIssue && causalGraphs[linkedIssue.id] ? linkedIssue.id : null,
      scope: linkedIssue?.scope || {},
      finding: f,
      issueChain: linkedIssue || null,
    });
  }

  items.sort((a, b) => {
    const ra = ALERT_RANK[a.alert_level] ?? 9;
    const rb = ALERT_RANK[b.alert_level] ?? 9;
    if (ra !== rb) return ra - rb;
    const ka = a.kind === "inversion" ? 0 : a.kind === "blocker" ? 1 : 2;
    const kb = b.kind === "inversion" ? 0 : b.kind === "blocker" ? 1 : 2;
    return ka - kb;
  });

  return items;
}

/**
 * 从标准泳道与本体活动定义中推导：
 * 1) 为什么会错（上游阻断 / 倒挂 / 缺失凭据 / 触发规则）
 * 2) 按流程本来应该怎样（前置步骤 → 当前标准节点 → 下游步骤 + 前置输入与制度要求）
 */
function deriveProcessExplanation(detail, selectedItem, activeStage, activeLane, graph) {
  const lifecycle = detail.process_lifecycle || { stages: [], inversions: [] };
  const inversions = (lifecycle.inversions || []).filter((inv) => inv.risk_kind === "倒挂");

  // 1. 为什么会错
  const whyBullets = [];
  if (graph && Array.isArray(graph.nodes)) {
    const upstream = graph.nodes.filter((n) => n.col < 0);
    const downstream = graph.nodes.filter((n) => n.col > 0);
    if (upstream.length) {
      for (const up of upstream.slice(0, 2)) {
        whyBullets.push(`上游「${up.name}」：${up.key_fact}`);
      }
    }
    if (downstream.length) {
      whyBullets.push(`进而影响下游：${downstream.slice(0, 2).map((d) => `「${d.name}」`).join("、")}`);
    }
  }
  if (activeStage) {
    const stageInvs = inversions.filter((inv) => inv.stage_key === activeStage.key);
    for (const inv of stageInvs.slice(0, 1)) {
      whyBullets.push(`顺序倒挂：${inv.title}`);
    }
    const failedChecks = (activeStage.checks || []).filter((c) => c.missing || ["red", "orange", "yellow"].includes(c.color));
    for (const chk of failedChecks.slice(0, 2)) {
      const line = `${chk.title}（${chk.status}）：${chk.fact || "待补充核实"}`;
      if (!whyBullets.some((b) => b.includes(chk.title))) whyBullets.push(line);
    }
  }
  if (!whyBullets.length && selectedItem?.finding?.calculation_basis) {
    whyBullets.push(selectedItem.finding.calculation_basis);
  }
  if (!whyBullets.length && selectedItem?.summary) {
    whyBullets.push(selectedItem.summary);
  }

  // 2. 按流程应该怎样（从泳道 routes 推导前后节点）
  const prevSteps = [];
  const nextSteps = [];
  let currentStep = null;
  if (activeLane && activeStage) {
    const nodeByCode = new Map((activeLane.nodes || []).map((n) => [n.code, n]));
    currentStep = nodeByCode.get(activeStage.key) || {
      code: activeStage.key,
      name: activeStage.name,
      status: activeStage.status,
      color: activeStage.color,
    };
    const seenPrev = new Set();
    const seenNext = new Set();
    for (const route of activeLane.routes || []) {
      if (["return", "withdraw"].includes(route.kind)) continue;
      if (route.target === activeStage.key && !seenPrev.has(route.source)) {
        const n = nodeByCode.get(route.source);
        if (n) {
          seenPrev.add(route.source);
          prevSteps.push({ code: n.code, name: n.name, status: n.status, color: n.color, condition: route.condition || "" });
        }
      }
      if (route.source === activeStage.key && !seenNext.has(route.target)) {
        const n = nodeByCode.get(route.target);
        if (n) {
          seenNext.add(route.target);
          nextSteps.push({ code: n.code, name: n.name, status: n.status, color: n.color, condition: route.condition || "" });
        }
      }
    }
  }

  const requiredInputs = (activeStage?.input_specs || []).map((inp) => ({
    name: inp.name,
    present: Boolean(inp.present),
  }));
  const triggeredRules = (activeStage?.bound_rules || []).filter((r) => r.triggered || r.mandatory).slice(0, 2);
  const policyText = selectedItem?.finding?.policy_clause
    || (triggeredRules.length ? triggeredRules.map((r) => r.name).join("；") : "");
  const nextActions = selectedItem?.finding?.verify_actions?.slice(0, 2) || [];

  return {
    whyBullets: whyBullets.slice(0, 3),
    prevSteps: prevSteps.slice(0, 2),
    currentStep,
    nextSteps: nextSteps.slice(0, 2),
    requiredInputs: requiredInputs.slice(0, 4),
    policyText,
    nextActions,
  };
}

function renderStandardChain(exp, activeStage) {
  if (!exp.currentStep && !activeStage) {
    return `<p class="muted detail-flush detail-caption">点击下方流程节点查看标准流转路径。</p>`;
  }
  const dotCls = (color) => (color === "green" ? "is-green" : color === "red" ? "is-red" : color === "orange" ? "is-orange" : color === "yellow" ? "is-yellow" : "is-gray");
  const pill = (step, roleLabel, isCurrent = false) => `
    <button type="button" class="std-flow-node ${isCurrent ? "is-current" : ""} is-${step.color || "gray"}" data-std-jump-activity="${esc(step.code || "")}" title="${esc(step.name)}（${esc(step.status || "")}）">
      <span class="std-flow-role">${roleLabel}</span>
      <span class="std-flow-name"><i class="lc-state-dot ${dotCls(step.color)}"></i>${esc(step.name)}</span>
    </button>`;

  const parts = [];
  if (exp.prevSteps.length) {
    parts.push(`<div class="std-flow-group">${exp.prevSteps.map((s) => pill(s, "前置应完成")).join("")}</div>`);
    parts.push(`<span class="std-flow-arrow" aria-hidden="true">→</span>`);
  }
  const cur = exp.currentStep || { code: activeStage.key, name: activeStage.name, status: activeStage.status, color: activeStage.color };
  parts.push(`<div class="std-flow-group">${pill(cur, "当前异常环节", true)}</div>`);
  if (exp.nextSteps.length) {
    parts.push(`<span class="std-flow-arrow" aria-hidden="true">→</span>`);
    parts.push(`<div class="std-flow-group">${exp.nextSteps.map((s) => pill(s, "完成后流转")).join("")}</div>`);
  }
  return `<div class="std-flow-chain" aria-label="标准流程前后置对照">${parts.join("")}</div>`;
}

/**
 * 渲染单项目分析的核心中段：
 *   02 预警与问题清单  <-- 点击联动 -->  03 流程与问题关联图谱
 */
export function renderProcessIssueWorkspace(container, detail, onOpenAttribution) {
  const lifecycle = detail.process_lifecycle || { stages: [], inversions: [], handoffs: [], current_stage: {} };
  const stages = new Map((lifecycle.stages || []).map((s) => [s.key, s]));
  const swimlanes = detail.swimlanes || [];
  const causalGraphs = detail.causal_graphs || {};
  const gaps = detail.data_gaps || [];
  const warnings = buildUnifiedWarnings(detail);

  const groups = Object.groupBy(lifecycle.stages || [], (s) => s.process_id);
  const processHealthById = new Map(swimlanes.map((p) => [p.id, processHealth(groups[p.id] || [])]));

  // 组件内部交互状态（支持无刷新秒切问题与图谱视角）
  const firstWarning = warnings[0] || null;
  const fallbackStageKey = firstWarning?.stageKey || lifecycle.current_stage?.key || lifecycle.stages?.[0]?.key || "";
  const fallbackStage = stages.get(fallbackStageKey) || lifecycle.stages?.[0] || null;

  const uiState = {
    selectedWarningId: firstWarning?.id || null,
    activeStageKey: fallbackStage?.key || "",
    activeProcessId: firstWarning?.processId || fallbackStage?.process_id || swimlanes[0]?.id || "",
    activeIssueId: firstWarning?.issueId || null,
    graphView: firstWarning?.issueId && causalGraphs[firstWarning.issueId] ? "causal" : "swimlane", // causal | swimlane | panorama
    showAllWarnings: false,
  };

  function getSelectedWarning() {
    return warnings.find((w) => w.id === uiState.selectedWarningId) || null;
  }

  function render() {
    const selected = getSelectedWarning();
    const activeStage = stages.get(uiState.activeStageKey) || fallbackStage;
    const activeLane = swimlanes.find((l) => l.id === (uiState.activeProcessId || activeStage?.process_id)) || swimlanes[0] || null;
    const graph = uiState.activeIssueId ? causalGraphs[uiState.activeIssueId] : null;
    const effectiveGraphView = uiState.graphView === "causal" && !graph ? "swimlane" : uiState.graphView;

    const redCount = warnings.filter((w) => w.alert_level === "红").length;
    const orangeCount = warnings.filter((w) => w.alert_level === "橙").length;
    const invCount = warnings.filter((w) => w.kind === "inversion").length;
    const visibleLimit = 5;
    const shownWarnings = uiState.showAllWarnings ? warnings : warnings.slice(0, visibleLimit);

    const exp = deriveProcessExplanation(detail, selected, activeStage, activeLane, graph);

    container.innerHTML = `
      <!-- 预警与问题明细表 -->
      <section class="data-panel" id="card-project-warnings" aria-labelledby="warnings-step-title">
        <div class="data-panel-header">
          <div>
            <h2 id="warnings-step-title" class="data-panel-title">预警与问题明细（${warnings.length} 项）</h2>
          </div>
          <div class="warn-summary-pills">
            ${redCount ? `<span class="badge badge-红">红灯 ${redCount}</span>` : ""}
            ${orangeCount ? `<span class="badge badge-橙">橙灯 ${orangeCount}</span>` : ""}
            ${invCount ? `<span class="badge badge-红">流程倒挂 ${invCount}</span>` : ""}
            ${!warnings.length ? `<span class="badge badge-ok">无异常预警</span>` : ""}
          </div>
        </div>
        ${warnings.length ? `
          <div class="table-wrap">
            <table class="erp-warn-table">
              <thead>
                <tr>
                  <th scope="col" style="width:44px;text-align:center;">序号</th>
                  <th scope="col" style="width:68px;">等级</th>
                  <th scope="col" style="width:86px;">风险类别</th>
                  <th scope="col">预警事项与事实摘要</th>
                  <th scope="col" style="width:120px;">关联环节</th>
                  <th scope="col" style="width:96px;text-align:right;">影响</th>
                  <th scope="col" style="width:100px;">责任角色/人</th>
                  <th scope="col" style="width:128px;text-align:right;">操作</th>
                </tr>
              </thead>
              <tbody>
                ${shownWarnings.map((w, idx) => {
                  const isSelected = w.id === uiState.selectedWarningId;
                  const km = KIND_META[w.kind] || KIND_META.operating;
                  return `
                    <tr class="erp-warn-row ${isSelected ? "is-selected" : ""}" data-warn-select="${esc(w.id)}">
                      <td style="text-align:center;" class="num muted">${idx + 1}</td>
                      <td>${alertBadge(w.alert_level)}</td>
                      <td><span class="badge ${km.badgeCls}">${km.label}</span></td>
                      <td>
                        <div class="erp-warn-title">${esc(w.title)}</div>
                        <div class="erp-warn-sub">${esc(w.summary)}</div>
                      </td>
                      <td>${w.stageName ? esc(w.stageName) : `<span class="muted">—</span>`}</td>
                      <td class="num" style="text-align:right;font-weight:600;color:${w.impactText ? "#cf1322" : "#8c8c8c"};">${w.impactText ? esc(w.impactText) : "—"}</td>
                      <td>${w.owner ? esc(w.owner) : `<span class="muted">待核定</span>`}</td>
                      <td style="text-align:right;white-space:nowrap;">
                        <button type="button" class="link-action" data-warn-focus="${esc(w.id)}">${isSelected ? "已定位" : "定位流程"}</button>
                        ${w.finding ? ` <button type="button" class="link-action" data-warn-toggle-detail="${esc(w.id)}">依据</button>` : ""}
                      </td>
                    </tr>
                    ${w.finding ? `
                      <tr class="erp-warn-detail-row hidden" data-warn-detail-box="${esc(w.id)}">
                        <td colspan="8">
                          <dl class="finding-body detail-flush">
                            ${w.finding.calculation_basis ? `<div><dt>计算依据</dt><dd>${esc(w.finding.calculation_basis)}</dd></div>` : ""}
                            ${w.finding.policy_clause ? `<div><dt>制度条款</dt><dd>${esc(w.finding.policy_clause)}${w.finding.supervision_level ? ` · ${esc(w.finding.supervision_level)}` : ""}</dd></div>` : ""}
                            ${w.finding.source_refs?.length ? `<div><dt>数据来源</dt><dd>${esc(w.finding.source_refs.join("；"))}</dd></div>` : ""}
                            ${w.finding.verify_actions?.length ? `<div><dt>核查动作</dt><dd>${esc(w.finding.verify_actions.join("；"))}</dd></div>` : ""}
                          </dl>
                        </td>
                      </tr>
                    ` : ""}`;
                }).join("")}
              </tbody>
            </table>
          </div>
          ${warnings.length > visibleLimit || gaps.length ? `
            <div class="detail-panel-body" style="padding-top:8px;padding-bottom:8px;">
              ${warnings.length > visibleLimit ? `
                <button type="button" class="btn btn-ghost btn-sm" data-warn-toggle-all>
                  ${uiState.showAllWarnings ? "收起部分记录" : `展开其余 ${warnings.length - visibleLimit} 条预警记录`}
                </button>
              ` : ""}
              ${gaps.length ? `
                <details class="compact-disclosure data-hints ${warnings.length > visibleLimit ? "detail-spaced-top" : ""}">
                  <summary>数据缺失提示（缺 ${gaps.length} 项，可能影响规则判定）</summary>
                  <ul>${gaps.map((g) => `<li><strong>${esc(g.field)}</strong> ${esc(g.message)}</li>`).join("")}</ul>
                </details>
              ` : ""}
            </div>
          ` : ""}
        ` : `
          <div class="detail-panel-body">
            <p class="muted detail-flush">当前未检出经营或流程预警，可在下方流程图中查看项目当前阶段与标准路径。</p>
            ${gaps.length ? `
              <details class="compact-disclosure data-hints detail-spaced-top">
                <summary>数据缺失提示（缺 ${gaps.length} 项）</summary>
                <ul>${gaps.map((g) => `<li><strong>${esc(g.field)}</strong> ${esc(g.message)}</li>`).join("")}</ul>
              </details>
            ` : ""}
          </div>
        `}
      </section>

      <!-- 流程与问题关联图谱 -->
      <section class="data-panel" id="card-process-issue-graph" aria-labelledby="graph-step-title">
        <div class="data-panel-header">
          <div>
            <h2 id="graph-step-title" class="data-panel-title">流程与问题关联图谱</h2>
            <p class="muted detail-flush detail-caption" style="margin-top:2px;">
              当前定位：<strong>${esc(selected ? selected.title : (activeStage?.name || "项目标准流程"))}</strong>
              ${activeLane ? ` · 所属流程：${esc(activeLane.name)}` : ""}
              ${activeStage ? ` · 环节：${esc(activeStage.name)}（${esc(activeStage.owner_role || "待核定")}）` : ""}
            </p>
          </div>
          <div class="workflow-visual-toolbar">
            <div class="seg-tabs" role="group" aria-label="切换图谱视角">
              ${graph ? `<button type="button" class="seg-tab" data-map-view="causal" aria-pressed="${effectiveGraphView === "causal"}">因果关系图</button>` : ""}
              <button type="button" class="seg-tab" data-map-view="swimlane" aria-pressed="${effectiveGraphView === "swimlane"}">标准流程泳道</button>
              <button type="button" class="seg-tab" data-map-view="panorama" aria-pressed="${effectiveGraphView === "panorama"}">全生命周期全景</button>
            </div>
            ${onOpenAttribution ? `<button type="button" class="btn btn-secondary btn-sm" data-open-attribution>查看凭据核验 →</button>` : ""}
          </div>
        </div>

        <div class="detail-panel-body lc-workspace">
          <!-- 规整双栏实线对照表：异常事实与阻断原因 vs 标准流程路径与前置要求 -->
          <table class="erp-compare-table" aria-label="异常原因与标准流程对照">
            <thead>
              <tr>
                <th scope="col">异常事实与阻断原因</th>
                <th scope="col">标准流程路径与前置要求</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  ${selected ? `
                    <div class="diagnosis-headline" style="margin-bottom:4px;">
                      ${alertBadge(selected.alert_level)}
                      <strong>${esc(selected.title)}</strong>
                    </div>
                  ` : `
                    <div class="diagnosis-headline" style="margin-bottom:4px;"><strong>${esc(activeStage?.name || "流程正常推进")}</strong></div>
                  `}
                  ${exp.whyBullets.length
                    ? `<ul class="diagnosis-list">${exp.whyBullets.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>`
                    : `<p class="diagnosis-text muted">当前节点未发现上游阻塞或前置缺失。</p>`}
                  ${exp.policyText ? `<div class="erp-compare-kv"><strong>制度依据：</strong>${esc(exp.policyText)}</div>` : ""}
                </td>
                <td>
                  ${renderStandardChain(exp, activeStage)}
                  ${exp.requiredInputs.length ? `
                    <div class="erp-compare-kv">
                      <strong>必备前置：</strong>
                      ${exp.requiredInputs.map((inp) => `
                        <span class="diagnosis-input-chip ${inp.present ? "is-ok" : "is-miss"}">
                          ${inp.present ? "✓" : "缺"} ${esc(inp.name)}
                        </span>
                      `).join(" ")}
                    </div>
                  ` : ""}
                  ${exp.nextActions.length ? `<div class="erp-compare-kv"><strong>核查建议：</strong>${esc(exp.nextActions.join("；"))}</div>` : ""}
                </td>
              </tr>
            </tbody>
          </table>

          <!-- 交互式图谱画布 -->
          <div class="map-canvas-shell">
            ${effectiveGraphView === "causal" ? `
              <div class="map-view-hint">
                <strong>因果关系图</strong>：按「上游原因 → 异常节点 → 下游影响」展示阻塞链路；切换至「标准流程泳道」可查看完整制度流程位置。
              </div>
              <div data-causal-slot></div>
            ` : effectiveGraphView === "swimlane" ? `
              <div class="map-view-hint map-view-hint-row">
                <span><strong>标准流程泳道</strong>：展示「${esc(activeLane?.name || "")}」各责任角色的标准节点顺序与退回路径。</span>
                <select class="compact-select" data-map-lane-picker aria-label="切换查看子流程泳道">
                  ${swimlanes.map((l) => {
                    const h = processHealthById.get(l.id);
                    return `<option value="${esc(l.id)}" ${l.id === activeLane?.id ? "selected" : ""}>${esc(l.name)}${h?.issues ? `（${h.issues}项异常）` : ""}</option>`;
                  }).join("")}
                </select>
              </div>
              ${activeLane ? renderSwimlane(activeLane, activeStage?.key || "") : '<p class="muted">暂无流程泳道数据。</p>'}
            ` : `
              ${renderBusinessPanorama(detail, activeLane?.id || "", activeStage?.key || "", processHealthById)}
            `}
          </div>
        </div>
      </section>
    `;

    bindEvents(effectiveGraphView, graph, activeLane, activeStage);
  }

  function selectWarning(warningId, shouldScroll = false) {
    const picked = warnings.find((w) => w.id === warningId);
    if (!picked) return;
    uiState.selectedWarningId = picked.id;
    if (picked.stageKey && stages.has(picked.stageKey)) {
      uiState.activeStageKey = picked.stageKey;
      uiState.activeProcessId = picked.processId || stages.get(picked.stageKey).process_id;
    } else if (picked.processId) {
      uiState.activeProcessId = picked.processId;
    }
    uiState.activeIssueId = picked.issueId || null;
    uiState.graphView = picked.issueId && causalGraphs[picked.issueId] ? "causal" : "swimlane";
    render();
    if (shouldScroll) {
      container.querySelector("#card-process-issue-graph")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  function focusActivity(activityKey, preferredView = null) {
    const st = stages.get(activityKey);
    if (!st) return;
    uiState.activeStageKey = st.key;
    uiState.activeProcessId = st.process_id;
    // 如果有对应此节点的预警，自动同步选中该预警
    const matchedWarn = warnings.find((w) => w.stageKey === st.key);
    if (matchedWarn) {
      uiState.selectedWarningId = matchedWarn.id;
      uiState.activeIssueId = matchedWarn.issueId || uiState.activeIssueId;
    }
    if (preferredView) uiState.graphView = preferredView;
    render();
  }

  function bindEvents(effectiveGraphView, graph, activeLane, activeStage) {
    // 1. 预警卡片点击与展开依据
    container.querySelectorAll("[data-warn-toggle-detail]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = btn.dataset.warnToggleDetail;
        const box = container.querySelector(`[data-warn-detail-box="${CSS.escape(id)}"]`);
        if (box) box.classList.toggle("hidden");
      });
    });

    container.querySelectorAll("[data-warn-focus]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        selectWarning(btn.dataset.warnFocus, true);
      });
    });

    container.querySelectorAll("[data-warn-select]").forEach((card) => {
      card.addEventListener("click", (e) => {
        if (e.target.closest("button, a, details, summary")) return;
        selectWarning(card.dataset.warnSelect, false);
      });
    });

    container.querySelector("[data-warn-toggle-all]")?.addEventListener("click", () => {
      uiState.showAllWarnings = !uiState.showAllWarnings;
      render();
    });

    // 2. 图谱视角切换
    container.querySelectorAll("[data-map-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextView = btn.dataset.mapView;
        if (nextView === uiState.graphView) return;
        uiState.graphView = nextView;
        render();
      });
    });

    // 3. 标准流程链芯片点击
    container.querySelectorAll("[data-std-jump-activity]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const act = btn.dataset.stdJumpActivity;
        if (act) focusActivity(act, "swimlane");
      });
    });

    // 4. 跳转完整「卡点归因与凭据」Tab
    container.querySelector("[data-open-attribution]")?.addEventListener("click", () => {
      if (onOpenAttribution) {
        onOpenAttribution(activeStage?.key || "", uiState.activeIssueId, effectiveGraphView === "causal" ? "causal" : "swimlane");
      }
    });

    // 5. 挂载具体图谱交互
    if (effectiveGraphView === "causal" && graph) {
      mountCausalGraph(container, "overview-causal-chart", graph, activeStage?.key || graph.center.activity, (act) => {
        focusActivity(act);
      });
    } else if (effectiveGraphView === "swimlane" && activeLane) {
      bindSwimlane(container);
      container.querySelector("[data-map-lane-picker]")?.addEventListener("change", (e) => {
        const nextProcId = e.target.value;
        const targetLane = swimlanes.find((l) => l.id === nextProcId);
        if (!targetLane) return;
        uiState.activeProcessId = targetLane.id;
        const pref = targetLane.nodes.find((n) => ["inverted", "blocked", "rule", "unverified"].includes(n.state))
          || targetLane.nodes.find((n) => n.state === "completed")
          || targetLane.nodes[0];
        if (pref) uiState.activeStageKey = pref.code;
        render();
      });
      container.querySelectorAll("[data-diagram-activity]").forEach((btn) => {
        btn.addEventListener("click", () => focusActivity(btn.dataset.diagramActivity, "swimlane"));
      });
      container.querySelectorAll("[data-workflow-handoff]").forEach((btn) => {
        btn.addEventListener("click", () => focusActivity(btn.dataset.workflowHandoff, "swimlane"));
      });
    } else if (effectiveGraphView === "panorama") {
      bindBusinessPanorama(container);
      container.querySelectorAll("[data-panorama-process]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const procId = btn.dataset.panoramaProcess;
          const targetLane = swimlanes.find((l) => l.id === procId);
          if (!targetLane) return;
          uiState.activeProcessId = procId;
          const pref = targetLane.nodes.find((n) => ["inverted", "blocked", "rule", "unverified"].includes(n.state))
            || targetLane.nodes[0];
          if (pref) focusActivity(pref.code, "swimlane");
        });
      });
      container.querySelectorAll("[data-panorama-activity]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const act = btn.dataset.panoramaActivity;
          if (act) focusActivity(act);
        });
      });
    }
  }

  render();

  return {
    focusStage(stageKey) {
      focusActivity(stageKey, "swimlane");
      container.querySelector("#card-process-issue-graph")?.scrollIntoView({ behavior: "smooth", block: "start" });
    },
  };
}
