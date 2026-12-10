/** 当前卡点阻塞流程图：复用统一正交流程图引擎（上游根因 → 当前病灶 → 下游影响） */

import { alertBadge, esc } from "../../api.js?v=3.3.0-ontology";
import {
  bindFlowchartInteractions,
  polylineMidpoint,
  renderFlowchartCanvas,
  roundedPolylinePath,
  routeOrthogonalEdge,
} from "../../components/flowchart.js?v=3.4.3-pop";

const KINDS = {
  confirmed_blocker: { label: "已确认阻断", tone: "red" },
  confirmed_block: { label: "下游实际阻塞", tone: "orange" },
  observed: { label: "已发生事实", tone: "red" },
  rule: { label: "制度规则预警", tone: "orange" },
  forecast: { label: "预测风险", tone: "yellow" },
  unverified: { label: "待核实", tone: "yellow" },
  conditional_impact: { label: "条件影响", tone: "neutral" },
};
const EDGE_KINDS = ["confirmed_blocker", "confirmed_block", "unverified", "conditional_impact"];
const CONFIRMED = new Set(["confirmed_blocker", "confirmed_block"]);
const DASHED = new Set(["forecast", "unverified", "conditional_impact"]);
const COLUMN_TITLES = { up: "上游根因", center: "当前病灶", down: "下游影响" };

const NODE_W = 196;
const NODE_H = 60;
const COL_GAP = 124; // 宽阔走廊以清爽容纳关系标签胶囊
const ROW_GAP = 34;
const PAD_X = 28;
const PAD_TOP = 46;
const PAD_BOTTOM = 28;

const mounted = new Map();

function kindOf(value) {
  return KINDS[value] || KINDS.unverified;
}

function groupByColumn(nodes) {
  const grouped = new Map();
  for (const node of nodes) {
    if (!grouped.has(node.col)) grouped.set(node.col, []);
    grouped.get(node.col).push(node);
  }
  return [...grouped].sort((a, b) => a[0] - b[0]).map(([col, rows]) => ({ col, rows }));
}

function confirmedGraph(nodes, edges, center) {
  const confirmedEdges = edges.filter((edge) => CONFIRMED.has(edge.kind));
  const shown = new Set([center]);
  for (const { source, target } of confirmedEdges) {
    shown.add(source);
    shown.add(target);
  }
  return { nodes: nodes.filter((node) => shown.has(node.id)), edges: confirmedEdges };
}

function layoutCausalDiagram(visible, selectedActivity, centerActivity) {
  const cols = groupByColumn(visible.nodes);
  const maxRows = Math.max(1, ...cols.map((c) => c.rows.length));
  const contentHeight = maxRows * NODE_H + (maxRows - 1) * ROW_GAP;
  const width = Math.max(680, PAD_X * 2 + cols.length * NODE_W + Math.max(0, cols.length - 1) * COL_GAP);
  const height = PAD_TOP + contentHeight + PAD_BOTTOM;

  const colHeaders = [];
  const fcNodes = [];
  const byId = new Map();

  cols.forEach((group, colIdx) => {
    const x = PAD_X + colIdx * (NODE_W + COL_GAP);
    const key = group.col < 0 ? "up" : group.col > 0 ? "down" : "center";
    colHeaders.push({
      left: x,
      width: NODE_W,
      top: 12,
      label: COLUMN_TITLES[key],
      cls: `is-${key}`,
    });

    const colHeight = group.rows.length * NODE_H + (group.rows.length - 1) * ROW_GAP;
    const startY = PAD_TOP + (contentHeight - colHeight) / 2;

    group.rows.forEach((node, rowIdx) => {
      const y = startY + rowIdx * (NODE_H + ROW_GAP);
      const kind = kindOf(node.certainty);
      const isCenter = node.activity === centerActivity || group.col === 0;
      const tone = kind.tone === "neutral" ? "gray" : kind.tone;
      const badgeTone = kind.tone === "red" ? "red" : kind.tone === "orange" ? "orange" : kind.tone === "yellow" ? "yellow" : "neutral";
      const fcNode = {
        id: node.id,
        activity: node.activity,
        col: colIdx,
        row: rowIdx,
        x,
        y,
        width: NODE_W,
        height: NODE_H,
        tone,
        selected: node.activity === selectedActivity,
        dashed: DASHED.has(node.certainty),
        title: node.name,
        subtitle: `${node.role || "待核定"} · ${node.process_name}`,
        badge: isCenter ? "病灶" : kind.label.replace(/^已确认/, "").replace(/^下游实际/, "").replace(/^制度规则/, ""),
        badgeTone: isCenter ? "primary" : badgeTone,
        detailText: `${node.name}：${node.key_fact}（${node.role || "待核定"} · ${node.process_name}）`,
        tooltip: `${kind.label} · ${node.name}：${node.key_fact}`,
        popover: {
          kind: `${kind.label} · ${node.activity}`,
          title: node.name,
          body: node.key_fact,
          meta: `责任角色：${node.role || "待核定"} · 所属流程：${node.process_name}`,
          jumpSelector: "#lifecycle-stage-panel",
          jumpLabel: "定位活动明细与凭据 ↓",
        },
        dataAttrs: { "data-chain-node": node.activity },
      };
      fcNodes.push(fcNode);
      byId.set(node.id, fcNode);
    });
  });

  const channelCount = new Map();
  const usedLabels = [];
  const fcEdges = [];

  for (const edge of visible.edges) {
    const src = byId.get(edge.source);
    const dst = byId.get(edge.target);
    if (!src || !dst) continue;
    const kind = kindOf(edge.kind);
    const chKey = `${src.col}-${dst.col}-${src.row}-${dst.row}`;
    const pairIndex = channelCount.get(chKey) || 0;
    channelCount.set(chKey, pairIndex + 1);

    const points = routeOrthogonalEdge(src, dst, {
      pairIndex,
      topCorridorY: PAD_TOP - 14,
      rowGap: ROW_GAP,
    });
    const d = roundedPolylinePath(points, 10);
    let labelPoint = edge.label ? polylineMidpoint(points) : null;
    if (labelPoint) {
      // 防止多条边标签在同一垂直走廊重叠
      for (const prev of usedLabels) {
        if (Math.abs(prev.x - labelPoint.x) < 72 && Math.abs(prev.y - labelPoint.y) < 24) {
          labelPoint = { x: labelPoint.x, y: prev.y + 24 };
        }
      }
      usedLabels.push(labelPoint);
    }

    fcEdges.push({
      source: edge.source,
      target: edge.target,
      tone: kind.tone,
      dashed: DASHED.has(edge.kind),
      labelText: edge.label || "",
      labelPoint,
      tooltip: `${kind.label}${edge.label ? ` · ${edge.label}` : ""}`,
      popover: {
        kind: kind.label,
        title: `${src.title} → ${dst.title}`,
        body: edge.label || kind.label,
        meta: `${src.activity} → ${dst.activity}`,
      },
      d,
    });
  }

  return { width, height, colHeaders, nodes: fcNodes, edges: fcEdges };
}

function createChain(host, id, graph, activity, onSelect) {
  const slot = host.querySelector("[data-causal-slot]");
  if (!slot) return null;
  slot.innerHTML = `
    <div class="chain-body">
      <div class="chain-toolbar">
        <select class="compact-select chain-picker" aria-label="选择归因活动"></select>
        <button class="btn btn-secondary btn-sm" type="button" data-chain-filter aria-pressed="false">仅看已确认阻断</button>
      </div>
      <div data-causal-canvas-slot></div>
      <div class="chain-footer">
        <small class="chain-meta" aria-live="polite"></small>
        <ul class="chain-legend" aria-label="关系图例"></ul>
      </div>
      ${graph.unverified_items.length ? `<details class="workflow-unverified" ${graph.meta.total_nodes === 1 ? "open" : ""}>
        <summary>待核实凭据（${graph.unverified_items.length} 项）</summary>
        <ul>${graph.unverified_items.map((item) => `<li><strong>${esc(item.title)}</strong> · ${esc(item.detail)}</li>`).join("")}</ul>
      </details>` : ""}
    </div>`;

  const root = slot.querySelector(".chain-body");
  const canvasSlot = root.querySelector("[data-causal-canvas-slot]");
  const picker = root.querySelector(".chain-picker");
  const filter = root.querySelector("[data-chain-filter]");
  const meta = root.querySelector(".chain-meta");
  const legend = root.querySelector(".chain-legend");
  const full = { nodes: graph.nodes, edges: graph.edges };
  const confirmed = confirmedGraph(graph.nodes, graph.edges, graph.center.id);
  let visible = full;
  let selected = activity;
  let selectActivity = onSelect;

  function renderDiagram() {
    const layout = layoutCausalDiagram(visible, selected, graph.center.activity);
    const selectedNode = layout.nodes.find((n) => n.activity === selected) || layout.nodes.find((n) => n.activity === graph.center.activity) || layout.nodes[0];

    canvasSlot.innerHTML = renderFlowchartCanvas({
      markerPrefix: `fc-causal-${id}`,
      width: layout.width,
      height: layout.height,
      ariaLabel: "当前卡点阻塞流程图",
      colHeaders: layout.colHeaders,
      nodes: layout.nodes,
      edges: layout.edges,
      showAllEdges: true,
      statusbar: {
        defaultText: selectedNode?.detailText || "",
        hintText: "悬停节点高亮因果链路 · 点击节点查看下方明细与凭据",
      },
    });

    bindFlowchartInteractions(canvasSlot, {
      onNodeClick: (_nid, btn) => {
        const act = btn.dataset.chainNode;
        if (act) selectActivity(act);
      },
    });
  }

  function updateControls() {
    picker.innerHTML = visible.nodes.map((node) =>
      `<option value="${esc(node.activity)}">${esc(node.name)}</option>`).join("");
    if (visible.nodes.some((node) => node.activity === selected)) picker.value = selected;
    filter.setAttribute("aria-pressed", String(visible === confirmed));
    filter.textContent = visible === full ? "仅看已确认阻断" : "显示全部（含待核实）";
    meta.textContent = visible === full
      ? `${graph.meta.total_nodes} 个活动 · ${graph.meta.confirmed_count} 个确认为阻断 · ${graph.meta.unverified_count} 个待核实`
      : visible.edges.length ? `显示 ${visible.nodes.length} 个活动` : "本图暂无已确认阻断关系";
    const kinds = new Set(visible.edges.map((edge) => edge.kind));
    legend.innerHTML = EDGE_KINDS.filter((kind) => kinds.has(kind))
      .map((kind) => `<li class="is-${kindOf(kind).tone}">${kindOf(kind).label}</li>`).join("");
  }

  picker.addEventListener("change", () => {
    const value = picker.value;
    selectActivity(value);
    requestAnimationFrame(() => root.querySelector(`[data-chain-node="${CSS.escape(value)}"]`)
      ?.scrollIntoView({ block: "nearest", inline: "nearest" }));
  });
  filter.addEventListener("click", () => {
    visible = visible === full ? confirmed : full;
    renderDiagram();
    updateControls();
  });

  renderDiagram();
  updateControls();

  const scroller = canvasSlot.querySelector(".fc-scroll");
  const centerBtn = canvasSlot.querySelector(`[data-chain-node="${CSS.escape(graph.center.activity)}"]`);
  if (scroller && centerBtn && scroller.scrollWidth > scroller.clientWidth) {
    const centerLeft = parseFloat(centerBtn.closest(".fc-node-wrap")?.style.left || "0");
    scroller.scrollLeft = Math.max(0, centerLeft - (scroller.clientWidth - NODE_W) / 2);
  }

  return {
    host, graph, root,
    update(nextActivity, callback) {
      selectActivity = callback;
      selected = nextActivity;
      canvasSlot.querySelectorAll("[data-chain-node]").forEach((button) => {
        const hit = button.dataset.chainNode === selected;
        button.setAttribute("aria-pressed", String(hit));
        button.classList.toggle("is-selected", hit);
      });
      if (visible.nodes.some((node) => node.activity === selected)) picker.value = selected;
    },
  };
}

export function mountCausalGraph(host, id, graph, activity, onSelect) {
  const view = mounted.get(id);
  const slot = host.querySelector("[data-causal-slot]");
  if (graph && view?.graph === graph && view.host === host && slot) {
    slot.append(view.root);
    view.update(activity, onSelect);
  } else {
    mounted.delete(id);
    if (graph) {
      const created = createChain(host, id, graph, activity, onSelect);
      if (created) mounted.set(id, created);
    }
  }
}

export function renderIssueChoices(issues, selectedId, limit = issues.length, expanded = false) {
  const cards = (rows) => rows.map((issue) => `
    <button class="workflow-choice" type="button" data-workflow-issue="${esc(issue.id)}"
      aria-pressed="${selectedId === issue.id}">
      <span class="workflow-choice-head">${alertBadge(issue.alert_level)}<strong>${esc(issue.title)}</strong></span>
      <span>${esc(issue.blocker_text)}</span>
      <small>${esc(issue.owner)}</small>
    </button>`).join("");
  return `<div class="workflow-choices">${cards(issues.slice(0, limit))}</div>
    ${issues.length > limit ? `<details class="workflow-more" ${expanded ? "open" : ""}>
      <summary>展开其余 ${issues.length - limit} 条问题</summary>
      <div class="workflow-choices">${cards(issues.slice(limit))}</div>
    </details>` : ""}`;
}

export function sourceLinks(source, projectId) {
  if (!source) return "";
  return [
    source.attachment ? `<a href="/api/projects/${projectId}/evidences/${encodeURIComponent(source.id)}/file" target="_blank" rel="noopener">预览原件</a>` : "",
    source.import_batch_id ? `<a href="/api/imports/batches/${encodeURIComponent(source.import_batch_id)}/download">导入原表</a>` : "",
  ].filter(Boolean).join(" ");
}

export function renderCausalEvidence(evidence, projectId) {
  return evidence.length ? `<details><summary>图中凭据（${evidence.length} 条）</summary>
    <ul class="lc-evidence-list">${evidence.map((item) => `<li><strong>${esc(item.object)}</strong>
      · ${esc(item.source.ref)} ${esc(item.date)} ${sourceLinks(item.source, projectId)}</li>`).join("")}</ul></details>` : "";
}
