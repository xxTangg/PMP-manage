/** 单项目核心展示层：02 预警与问题清单 + 03 复用制度流程图画布（React Flow 实景叠加） */

import { alertBadge, esc, fmtMoney } from "../../api.js?v=3.9.0-pmap";
import { operatingFindings } from "../../project_summary.js?v=3.9.0-pmap";
import { state } from "../../state.js?v=3.9.0-pmap";
import { mountEmbeddedProcessMap } from "../ontology_explorer.js?v=3.9.9-rf";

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
 * 渲染单项目分析的核心中段：
 *   02 预警与问题清单  <-- 点击联动 -->  03 React Flow 制度泳道画布（实景叠加）
 */
export function renderProcessIssueWorkspace(container, detail, onOpenAttribution) {
  const lifecycle = detail.process_lifecycle || { stages: [], inversions: [], handoffs: [], current_stage: {} };
  const stages = new Map((lifecycle.stages || []).map((s) => [s.key, s]));
  const gaps = detail.data_gaps || [];
  const warnings = buildUnifiedWarnings(detail);

  const firstWarning = warnings[0] || null;
  const presetStageKey =
    state.workflowSelection?.projectId === detail.project?.id ? state.workflowSelection?.activity || "" : "";
  const fallbackStageKey =
    presetStageKey || lifecycle.progression?.latest_stage?.primary_activity || firstWarning?.stageKey || lifecycle.current_stage?.key || lifecycle.stages?.[0]?.key || "";
  const fallbackStage = stages.get(fallbackStageKey) || lifecycle.stages?.[0] || null;

  const uiState = {
    selectedWarningId:
      (presetStageKey && warnings.find((w) => w.stageKey === presetStageKey)?.id) || firstWarning?.id || null,
    activeStageKey: fallbackStage?.key || "",
    showAllWarnings: false,
    expandedWarningIds: new Set(),
  };

  function getSelectedWarning() {
    return warnings.find((w) => w.id === uiState.selectedWarningId) || null;
  }

  container.innerHTML = `
    <div id="proc-warn-list-slot"></div>
    <section class="data-panel" id="card-process-issue-graph" aria-labelledby="graph-step-title">
      <div class="data-panel-header">
        <div>
          <h2 id="graph-step-title" class="data-panel-title">流程与问题关联图谱（制度泳道 · 实景叠加）</h2>
          <p class="muted detail-flush detail-caption" id="proc-graph-caption" style="margin-top:2px;"></p>
        </div>
        <div class="workflow-visual-toolbar">
          ${onOpenAttribution ? `<button type="button" class="btn btn-secondary btn-sm" data-open-attribution>查看凭据核验 →</button>` : ""}
        </div>
      </div>
      <div class="detail-panel-body" style="padding:10px;">
        <div id="embedded-rf-process-map"></div>
      </div>
    </section>
  `;

  const warnSlot = container.querySelector("#proc-warn-list-slot");
  const captionEl = container.querySelector("#proc-graph-caption");
  const mapHost = container.querySelector("#embedded-rf-process-map");

  container.querySelector("[data-open-attribution]")?.addEventListener("click", () => {
    if (onOpenAttribution) {
      onOpenAttribution(uiState.activeStageKey || "", null, "swimlane");
    }
  });

  function syncGraphFocus(shouldScroll = false) {
    const selected = getSelectedWarning();
    const activeStage = stages.get(uiState.activeStageKey) || fallbackStage;
    if (captionEl) {
      const labelTitle = selected ? selected.title : (activeStage?.name || "项目标准流程");
      const procPart = activeStage?.process_name ? ` · 所属流程：${activeStage.process_name}` : "";
      const stagePart = activeStage ? ` · 环节：${activeStage.key} ${activeStage.name}（${activeStage.owner_role || "待核定"}）` : "";
      captionEl.innerHTML = `当前定位：<strong>${esc(labelTitle)}</strong>${esc(procPart)}${esc(stagePart)}`;
    }
    if (mapHost) {
      mountEmbeddedProcessMap(mapHost, {
        projectId: detail.project.id,
        focusActivityCode: uiState.activeStageKey || null,
        initialMode: "flow",
        compactHeight: 680,
      });
    }
    if (shouldScroll) {
      container.querySelector("#card-process-issue-graph")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  function renderWarnings() {
    if (!warnSlot) return;
    const redCount = warnings.filter((w) => w.alert_level === "红").length;
    const orangeCount = warnings.filter((w) => w.alert_level === "橙").length;
    const invCount = warnings.filter((w) => w.kind === "inversion").length;
    const visibleLimit = 5;
    const shownWarnings = uiState.showAllWarnings ? warnings : warnings.slice(0, visibleLimit);

    warnSlot.innerHTML = `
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
                  <th scope="col">预警事项</th>
                  <th scope="col" style="width:120px;">关联环节</th>
                  <th scope="col" style="width:96px;text-align:right;">影响</th>
                  <th scope="col" style="width:100px;">责任角色/人</th>
                  <th scope="col" style="width:128px;text-align:right;">操作</th>
                </tr>
              </thead>
              <tbody>
                ${shownWarnings.map((w, idx) => {
                  const isSelected = w.id === uiState.selectedWarningId;
                  const isExpanded = uiState.expandedWarningIds.has(w.id);
                  const km = KIND_META[w.kind] || KIND_META.operating;
                  const clause = w.finding?.policy_clause || w.issueChain?.policy_clause || "";
                  const supervision = w.finding?.supervision_level ? ` · ${w.finding.supervision_level}` : "";
                  const sourceRefs = w.finding?.source_refs?.length ? w.finding.source_refs : (w.issueChain?.source_refs || []);
                  const verifyActions = w.finding?.verify_actions?.length ? w.finding.verify_actions : (w.issueChain?.verify_actions || []);
                  return `
                    <tr class="erp-warn-row ${isSelected ? "is-selected" : ""}" data-warn-select="${esc(w.id)}">
                      <td style="text-align:center;" class="num muted">${idx + 1}</td>
                      <td>${alertBadge(w.alert_level)}</td>
                      <td><span class="badge ${km.badgeCls}">${km.label}</span></td>
                      <td>
                        <div class="erp-warn-title">${esc(w.title)}</div>
                      </td>
                      <td>${w.stageName ? esc(w.stageName) : `<span class="muted">—</span>`}</td>
                      <td class="num" style="text-align:right;font-weight:600;color:${w.impactText ? "#cf1322" : "#8c8c8c"};">${w.impactText ? esc(w.impactText) : "—"}</td>
                      <td>${w.owner ? esc(w.owner) : `<span class="muted">待核定</span>`}</td>
                      <td style="text-align:right;white-space:nowrap;">
                        <button type="button" class="link-action" data-warn-open-detail="${esc(w.id)}">${isExpanded ? "收起" : "详情"}</button>
                        <button type="button" class="link-action" data-warn-focus="${esc(w.id)}">${isSelected ? "已定位" : "定位流程"}</button>
                      </td>
                    </tr>
                    <tr class="erp-warn-detail-row ${isExpanded ? "" : "hidden"}" data-warn-detail-box="${esc(w.id)}">
                      <td colspan="8">
                        <dl class="finding-body detail-flush">
                          ${w.summary ? `<div><dt>事实说明</dt><dd>${esc(w.summary)}</dd></div>` : ""}
                          ${w.finding?.calculation_basis ? `<div><dt>计算依据</dt><dd>${esc(w.finding.calculation_basis)}</dd></div>` : ""}
                          ${clause ? `<div><dt>制度条款</dt><dd>${esc(clause + supervision)}</dd></div>` : ""}
                          ${sourceRefs.length ? `<div><dt>数据来源</dt><dd>${esc(sourceRefs.join("；"))}</dd></div>` : ""}
                          ${verifyActions.length ? `<div><dt>核查动作</dt><dd>${esc(verifyActions.join("；"))}</dd></div>` : ""}
                        </dl>
                      </td>
                    </tr>`;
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
    `;

    warnSlot.querySelectorAll("[data-warn-open-detail]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = btn.dataset.warnOpenDetail;
        const box = warnSlot.querySelector(`[data-warn-detail-box="${CSS.escape(id)}"]`);
        if (!box) return;
        const hidden = box.classList.toggle("hidden");
        if (hidden) {
          uiState.expandedWarningIds.delete(id);
        } else {
          uiState.expandedWarningIds.add(id);
        }
        btn.textContent = hidden ? "详情" : "收起";
      });
    });

    warnSlot.querySelectorAll("[data-warn-focus]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        selectWarning(btn.dataset.warnFocus, true);
      });
    });

    warnSlot.querySelectorAll("[data-warn-select]").forEach((card) => {
      card.addEventListener("click", (e) => {
        if (e.target.closest("button, a, details, summary")) return;
        selectWarning(card.dataset.warnSelect, false);
      });
    });

    warnSlot.querySelector("[data-warn-toggle-all]")?.addEventListener("click", () => {
      uiState.showAllWarnings = !uiState.showAllWarnings;
      renderWarnings();
    });
  }

  function selectWarning(warningId, shouldScroll = false) {
    const picked = warnings.find((w) => w.id === warningId);
    if (!picked) return;
    uiState.selectedWarningId = picked.id;
    if (picked.stageKey && stages.has(picked.stageKey)) {
      uiState.activeStageKey = picked.stageKey;
    }
    renderWarnings();
    syncGraphFocus(shouldScroll);
  }

  function focusActivity(activityKey) {
    const st = stages.get(activityKey);
    if (!st) return;
    uiState.activeStageKey = st.key;
    const matchedWarn = warnings.find((w) => w.stageKey === st.key);
    if (matchedWarn) {
      uiState.selectedWarningId = matchedWarn.id;
    }
    renderWarnings();
    syncGraphFocus(false);
  }

  renderWarnings();
  syncGraphFocus(false);

  return {
    focusStage(stageKey, scroll = true) {
      focusActivity(stageKey);
      if (scroll) {
        container.querySelector("#card-process-issue-graph")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    },
  };
}
