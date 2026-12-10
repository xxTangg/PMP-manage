/** 子流程角色泳道图：复用统一正交流程图引擎（角色水平泳道 + 紧凑活动芯片 + 正交正向/退回连线） */

import { esc } from "../../api.js?v=3.3.0-ontology";
import {
  bindFlowchartInteractions,
  polylineMidpoint,
  renderFlowchartCanvas,
  roundedPolylinePath,
  routeOrthogonalEdge,
} from "../../components/flowchart.js?v=3.4.3-pop";

const LABEL_COL_W = 104;
const NODE_W = 164;
const NODE_H = 56;
const COL_GAP = 64;
const ROW_GAP = 40;
const STACK_GAP = 14;
const HANDOFF_EXTRA_H = 24;
const PAD_TOP = 24;
const PAD_BOTTOM = 44;
const PAD_RIGHT = 28;

function layoutSwimlane(lane, activeActivity) {
  const handoffsByCode = new Map();
  for (const h of lane.handoffs || []) {
    if (!handoffsByCode.has(h.activity)) handoffsByCode.set(h.activity, []);
    handoffsByCode.get(h.activity).push(h);
  }

  // 先按 (lane_index, col_index) 统计每行所需高度
  const cellNodes = new Map();
  for (const node of lane.nodes) {
    const key = `${node.lane_index}:${node.col_index}`;
    if (!cellNodes.has(key)) cellNodes.set(key, []);
    cellNodes.get(key).push(node);
  }

  const rowHeights = lane.lanes.map((_role, rowIdx) => {
    let maxH = NODE_H;
    for (let col = 0; col < lane.column_count; col++) {
      const list = cellNodes.get(`${rowIdx}:${col}`) || [];
      if (!list.length) continue;
      let total = 0;
      list.forEach((n, idx) => {
        const extra = (handoffsByCode.get(n.code)?.length || 0) ? HANDOFF_EXTRA_H : 0;
        total += NODE_H + extra + (idx > 0 ? STACK_GAP : 0);
      });
      if (total > maxH) maxH = total;
    }
    return maxH;
  });

  const rowTops = [];
  let cursorY = PAD_TOP;
  const bands = [];
  rowHeights.forEach((h, rowIdx) => {
    rowTops.push(cursorY);
    bands.push({
      top: cursorY - 12,
      height: h + 24,
      label: lane.lanes[rowIdx],
      cls: rowIdx % 2 === 0 ? "is-main" : "is-support",
    });
    cursorY += h + ROW_GAP;
  });

  const width = Math.max(720, LABEL_COL_W + lane.column_count * NODE_W + Math.max(0, lane.column_count - 1) * COL_GAP + PAD_RIGHT);
  const height = cursorY - ROW_GAP + PAD_BOTTOM;

  const fcNodes = [];
  const byCode = new Map();

  for (let rowIdx = 0; rowIdx < lane.lanes.length; rowIdx++) {
    for (let colIdx = 0; colIdx < lane.column_count; colIdx++) {
      const list = cellNodes.get(`${rowIdx}:${colIdx}`) || [];
      let y = rowTops[rowIdx];
      const x = LABEL_COL_W + colIdx * (NODE_W + COL_GAP);

      for (const node of list) {
        const hs = handoffsByCode.get(node.code) || [];
        const extraHtml = hs.length
          ? `<div class="fc-handoff-row">${hs
              .map(
                (edge) => `<button class="fc-handoff-pill" type="button" data-workflow-handoff="${esc(edge.peer_activity)}" title="${esc(edge.peer_name)}">
                  ${edge.incoming ? "←" : "→"} ${esc(edge.peer_name)}
                </button>`
              )
              .join("")}</div>`
          : "";

        let badge = "";
        let badgeTone = "primary";
        if (node.code === activeActivity) {
          badge = "当前";
          badgeTone = "primary";
        } else if (node.state === "inverted") {
          badge = "倒挂";
          badgeTone = "red";
        } else if (node.state === "blocked" || node.state === "rule") {
          badge = "阻塞";
          badgeTone = "orange";
        } else if (node.state === "unverified") {
          badge = "待核实";
          badgeTone = "yellow";
        }

        const fcNode = {
          id: node.code,
          col: colIdx,
          row: rowIdx,
          x,
          y,
          width: NODE_W,
          height: NODE_H,
          tone: node.color || "gray",
          selected: node.code === activeActivity,
          title: node.name,
          subtitle: `${node.code}${node.headline_metric ? ` · ${node.headline_metric}` : ` · ${node.status}`}`,
          badge,
          badgeTone,
          detailText: `${node.code} ${node.name} · ${node.status}${node.headline_metric ? ` · ${node.headline_metric}` : ""}${node.co_roles?.length ? ` · 协同：${node.co_roles.join("、")}` : ""}`,
          tooltip: `${node.code} ${node.name}（${node.status}）`,
          popover: {
            kind: `${node.code} · ${node.status}`,
            title: node.name,
            body: node.headline_metric ? `当前指标 / 记录：${node.headline_metric}` : `当前状态：${node.status}`,
            meta: `主责角色：${lane.lanes[rowIdx]}${node.co_roles?.length ? ` · 协同：${node.co_roles.join("、")}` : ""}`,
            jumpSelector: "#lifecycle-stage-panel",
            jumpLabel: "定位活动明细与凭据 ↓",
          },
          dataAttrs: { "data-diagram-activity": node.code },
          extraHtml,
        };
        fcNodes.push(fcNode);
        byCode.set(node.code, fcNode);
        y += NODE_H + (hs.length ? HANDOFF_EXTRA_H : 0) + STACK_GAP;
      }
    }
  }

  const occupied = new Set(fcNodes.map((n) => `${n.col}:${n.row}`));
  const channelCount = new Map();
  const fcEdges = [];

  for (const edge of lane.routes || []) {
    const src = byCode.get(edge.source);
    const dst = byCode.get(edge.target);
    if (!src || !dst) continue;
    const isReturn = ["return", "withdraw"].includes(edge.kind);
    const touchesActive = [edge.source, edge.target].includes(activeActivity);
    const blocked = [edge.source, edge.target].some((code) => {
      const raw = lane.nodes.find((n) => n.code === code);
      return raw && ["blocked", "inverted"].includes(raw.state);
    });

    let tone = "bg";
    let dashed = false;
    if (isReturn) {
      tone = touchesActive ? "return" : "bg";
      dashed = true;
    } else if (blocked && edge.state !== "inactive") {
      tone = "red";
    } else if (edge.state === "active") {
      tone = "active";
    } else {
      tone = "spine";
      dashed = edge.state === "inactive";
    }

    const chKey = `${Math.min(src.col, dst.col)}-${Math.max(src.col, dst.col)}-${src.row}-${dst.row}`;
    const pairIndex = channelCount.get(chKey) || 0;
    channelCount.set(chKey, pairIndex + 1);

    const points = routeOrthogonalEdge(src, dst, {
      pairIndex,
      topCorridorY: 12,
      bottomCorridorY: height - 18,
      rowGap: ROW_GAP,
      isReturn,
      isOccupiedBetween: (col, r1, r2) => {
        const lo = Math.min(r1, r2);
        const hi = Math.max(r1, r2);
        for (let r = lo + 1; r < hi; r++) {
          if (occupied.has(`${col}:${r}`)) return true;
        }
        return false;
      },
    });

    const fullCondition = edge.condition || "";
    const showLabel = Boolean(fullCondition && (touchesActive || !isReturn));
    const edgeKindLabel = isReturn ? "退回 / 撤回条件" : blocked ? "阻塞流转条件" : edge.state === "active" ? "已触发流转条件" : "流转条件";
    fcEdges.push({
      source: edge.source,
      target: edge.target,
      tone,
      dashed,
      labelText: showLabel ? fullCondition : "",
      labelPoint: showLabel ? polylineMidpoint(points) : null,
      tooltip: fullCondition || edgeKindLabel,
      popover: {
        kind: edgeKindLabel,
        title: `${src.title} → ${dst.title}`,
        body: fullCondition || "满足前置要求后自动流转至下一节点。",
        meta: `${edge.source} → ${edge.target}`,
      },
      d: roundedPolylinePath(points, 9),
    });
  }

  const weight = { bg: 0, spine: 1, return: 2, active: 3, red: 4 };
  fcEdges.sort((a, b) => (weight[a.tone] ?? 0) - (weight[b.tone] ?? 0));

  return { width, height, bands, nodes: fcNodes, edges: fcEdges };
}

export function renderSwimlane(lane, activity) {
  const layout = layoutSwimlane(lane, activity);
  const activeNode = layout.nodes.find((n) => n.id === activity) || layout.nodes[0];
  return `
    <div class="fc-swimlane-wrap" data-swimlane-root>
      ${renderFlowchartCanvas({
        markerPrefix: `fc-lane-${lane.id.slice(0, 8)}`,
        width: layout.width,
        height: layout.height,
        ariaLabel: `${lane.name}角色泳道流程图`,
        bands: layout.bands,
        nodes: layout.nodes,
        edges: layout.edges,
        showAllEdges: true,
        statusbar: {
          defaultText: activeNode?.detailText || "",
          hintText: "悬停节点高亮内部流转与退回路径 · 点击节点查看活动明细",
        },
      })}
    </div>
  `;
}

export function bindSwimlane(container) {
  const root = container.querySelector("[data-swimlane-root]");
  if (!root) return;
  bindFlowchartInteractions(root);
}
