/** 整体业务全景流程图：复用统一正交流程图引擎（4 列拓扑 + 3 泳道 + 跨流程交接） */

import { esc } from "../../api.js?v=3.3.0-ontology";
import {
  bindFlowchartInteractions,
  renderFlowchartCanvas,
  roundedPolylinePath,
  routeOrthogonalEdge,
} from "../../components/flowchart.js?v=3.4.3-pop";

const NODE_W = 160;
const NODE_H = 56;
const COL_X = [76, 304, 532, 760];
const ROW_Y = [42, 148, 254];
const STAGE_W = 948;
const STAGE_H = 342;

const PROCESS_SLOTS = {
  "PM.01": { col: 0, row: 0, shortName: "商机与立项签约" },
  "PM.03": { col: 1, row: 0, shortName: "进度质量与整改" },
  "PM.08": { col: 2, row: 0, shortName: "验收结算与回款" },
  "PM.09": { col: 3, row: 0, shortName: "决算复盘与关闭" },
  "PM.05": { col: 1, row: 1, shortName: "工时与人工分摊" },
  "PM.06": { col: 2, row: 1, shortName: "成本四算与偏差" },
  "PM.02": { col: 0, row: 2, shortName: "变更审批与基线" },
  "PM.04": { col: 1, row: 2, shortName: "分包验收与付款" },
  "PM.07": { col: 2, row: 2, shortName: "风险识别与升级" },
  "PM.10": { col: 3, row: 2, shortName: "专项与突发处置" },
};

const ROW_BANDS = [
  { row: 0, label: "交付主线", cls: "is-main" },
  { row: 1, label: "成本核算", cls: "is-support" },
  { row: 2, label: "变更风控", cls: "is-control" },
];

const SPINE_PAIRS = new Set(["PM.01=>PM.03", "PM.03=>PM.08", "PM.08=>PM.09", "PM.05=>PM.06"]);

function extractPrefix(lane) {
  const parts = (lane?.nodes?.[0]?.code || "").split(".");
  return parts.length >= 2 ? `${parts[0]}.${parts[1]}` : "";
}

function buildProcessNodes(detail, activeProcessId, processHealthById) {
  const { process_lifecycle: lifecycle, swimlanes, issue_chains: issues } = detail;
  const stages = lifecycle.stages || [];
  const inversions = (lifecycle.inversions || []).filter((i) => i.risk_kind === "倒挂");

  let overflowIdx = 0;
  return swimlanes.map((lane) => {
    const prefix = extractPrefix(lane);
    const slot = PROCESS_SLOTS[prefix] || { col: overflowIdx++ % 4, row: 2, shortName: lane.name };
    const procStages = stages.filter((s) => s.process_id === lane.id);
    const completedCount = procStages.filter((s) => s.state === "completed").length;
    const totalCount = procStages.length || lane.nodes.length || 1;
    const procIssues = (issues || []).filter((i) => i.process_id === lane.id);
    const procInversions = inversions.filter((inv) => procStages.some((s) => s.key === inv.stage_key));
    const health = processHealthById.get(lane.id) || { color: "gray", status: "暂未进入", issues: 0 };
    const tone = procInversions.length ? "red" : health.color;
    const selected = lane.id === activeProcessId;

    let detailLine = `${completedCount}/${totalCount} 步 · ${health.status}`;
    if (procInversions.length) detailLine = `流程倒挂：${procInversions[0].title}`;
    else if (procIssues.length) detailLine = `${procIssues.length} 项卡点：${procIssues[0].title}`;

    let badge = "";
    let badgeTone = "primary";
    if (selected) {
      badge = "聚焦";
      badgeTone = "primary";
    } else if (procInversions.length) {
      badge = "倒挂";
      badgeTone = "red";
    } else if (procIssues.length) {
      badge = `${procIssues.length}卡点`;
      badgeTone = "orange";
    }

    return {
      id: lane.id,
      prefix: prefix || "流程",
      fullName: lane.name,
      shortName: slot.shortName,
      col: slot.col,
      row: slot.row,
      x: COL_X[slot.col],
      y: ROW_Y[slot.row],
      width: NODE_W,
      height: NODE_H,
      tone,
      selected,
      title: slot.shortName,
      subtitle: `${prefix || "流程"} · ${completedCount}/${totalCount}`,
      badge,
      badgeTone,
      detailText: `${prefix || "流程"} ${lane.name} · ${detailLine}`,
      tooltip: `${lane.name}（${detailLine}）`,
      popover: {
        kind: `${prefix || "流程"} · ${health.status}`,
        title: lane.name,
        body: detailLine,
        meta: `已完成 ${completedCount} / ${totalCount} 步`,
        jumpSelector: ".wf-focus-card",
        jumpLabel: "查看下方卡点图 ↓",
      },
      dataAttrs: { "data-panorama-process": lane.id },
    };
  });
}

function buildHandoffEdges(handoffs, nodes, activeProcessId) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const occupied = new Set(nodes.map((n) => `${n.col}:${n.row}`));
  const map = new Map();

  for (const h of handoffs || []) {
    const src = byId.get(h.sourceModelId);
    const dst = byId.get(h.targetModelId);
    if (!src || !dst || src.id === dst.id) continue;
    const key = `${src.id}=>${dst.id}`;
    const item = map.get(key) || {
      source: src.id,
      target: dst.id,
      srcNode: src,
      dstNode: dst,
      missingRequired: false,
      ready: false,
      missingNames: [],
    };
    if (h.state === "missing" && h.required) {
      item.missingRequired = true;
      for (const m of h.missing || []) {
        if (m.object && !item.missingNames.includes(m.object)) item.missingNames.push(m.object);
      }
    }
    if (h.state === "ready") item.ready = true;
    map.set(key, item);
  }

  const channelCount = new Map();
  const routed = [...map.values()].map((edge) => {
    const pairKey = `${edge.srcNode.prefix}=>${edge.dstNode.prefix}`;
    const touchesActive = edge.source === activeProcessId || edge.target === activeProcessId;
    let tone = "bg";
    if (edge.missingRequired) tone = "missing";
    else if (touchesActive) tone = "active";
    else if (SPINE_PAIRS.has(pairKey)) tone = "spine";
    else if (edge.ready) tone = "ready";

    const chKey = `${Math.min(edge.srcNode.col, edge.dstNode.col)}-${Math.max(edge.srcNode.col, edge.dstNode.col)}-${edge.srcNode.row}-${edge.dstNode.row}`;
    const pairIndex = channelCount.get(chKey) || 0;
    channelCount.set(chKey, pairIndex + 1);

    const points = routeOrthogonalEdge(edge.srcNode, edge.dstNode, {
      pairIndex,
      topCorridorY: 18,
      rowGap: 50,
      isOccupiedBetween: (col, r1, r2) => {
        const lo = Math.min(r1, r2);
        const hi = Math.max(r1, r2);
        for (let r = lo + 1; r < hi; r++) {
          if (occupied.has(`${col}:${r}`)) return true;
        }
        return false;
      },
    });

    const tooltip = edge.missingRequired
      ? `${edge.srcNode.shortName} → ${edge.dstNode.shortName}（缺交接：${edge.missingNames.slice(0, 2).join("、") || "前置凭据"}）`
      : `${edge.srcNode.shortName} → ${edge.dstNode.shortName}${edge.ready ? "（已打通）" : ""}`;

    return {
      source: edge.source,
      target: edge.target,
      tone,
      dashed: edge.missingRequired,
      tooltip,
      d: roundedPolylinePath(points, 10),
    };
  });

  const weight = { bg: 0, ready: 1, spine: 2, active: 3, missing: 4 };
  return routed.sort((a, b) => weight[a.tone] - weight[b.tone]);
}

export function renderBusinessPanorama(detail, activeProcessId, activeActivityKey, processHealthById) {
  const { process_lifecycle: lifecycle } = detail;
  const stages = lifecycle.stages || [];
  const inversions = (lifecycle.inversions || []).filter((i) => i.risk_kind === "倒挂");
  const nodes = buildProcessNodes(detail, activeProcessId, processHealthById);
  const edges = buildHandoffEdges(lifecycle.handoffs || [], nodes, activeProcessId);
  const activeNode = nodes.find((n) => n.id === activeProcessId) || nodes[0];
  const activeStage = stages.find((s) => s.key === activeActivityKey);

  const bands = ROW_BANDS.map((band) => ({
    top: ROW_Y[band.row] - 12,
    height: NODE_H + 24,
    label: band.label,
    cls: band.cls,
  }));

  return `
    <section class="bp-section" data-panorama-root aria-label="整体业务全景流程图">
      <div class="bp-header">
        <div class="bp-title-block">
          <h3 class="bp-title">整体业务全景流程图</h3>
          <p class="bp-subtitle">
            从左到右展示项目全生命周期流转 · 当前聚焦：
            <strong>${esc(activeNode ? `${activeNode.prefix} ${activeNode.shortName}` : "")}</strong>
            ${activeStage ? ` → <span class="bp-current-act">${esc(activeStage.name)}</span>` : ""}
          </p>
        </div>
        <div class="bp-header-right">
          <ul class="bp-legend" aria-label="全景图图例">
            <li><span class="lc-state-dot is-green"></span>正常</li>
            <li><span class="lc-state-dot is-yellow"></span>待核实</li>
            <li><span class="lc-state-dot is-orange"></span>阻塞</li>
            <li><span class="lc-state-dot is-red"></span>倒挂</li>
            <li class="bp-legend-edge-active">当前流向</li>
            <li class="bp-legend-edge-missing">缺交接</li>
          </ul>
          <button type="button" class="btn btn-ghost btn-sm bp-toggle-all" data-panorama-toggle-edges aria-pressed="false">
            显示全部交接线
          </button>
        </div>
      </div>

      ${
        inversions.length
          ? `<div class="bp-inversion-strip" role="alert">
              <span class="bp-inversion-label">检测到 ${inversions.length} 处流程倒挂：</span>
              ${inversions
                .map(
                  (inv) => `<button type="button" class="bp-inversion-pill" data-panorama-activity="${esc(inv.stage_key)}">
                    ${esc(inv.title)}（定位）
                  </button>`
                )
                .join("")}
            </div>`
          : ""
      }

      ${renderFlowchartCanvas({
        markerPrefix: "fc-pano",
        width: STAGE_W,
        height: STAGE_H,
        ariaLabel: "端到端业务流程图画布",
        bands,
        nodes,
        edges,
        statusbar: {
          defaultText: activeNode?.detailText || "",
          hintText: "悬停节点高亮上下游流向 · 点击节点切换下方卡点流程图",
        },
      })}
    </section>
  `;
}

export function bindBusinessPanorama(container) {
  const root = container.querySelector("[data-panorama-root]");
  if (!root) return;
  bindFlowchartInteractions(root, {
    toggleButton: root.querySelector("[data-panorama-toggle-edges]"),
  });
}
