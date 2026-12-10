import { alertBadge, esc } from "../../api.js?v=3.3.0-ontology";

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
const SVG = "http://www.w3.org/2000/svg";
const LABEL_GAP = 38;
const mounted = new Map();

function kindOf(value) {
  return KINDS[value] || KINDS.unverified;
}

function columns(nodes) {
  const grouped = new Map();
  for (const node of nodes) {
    if (!grouped.has(node.col)) grouped.set(node.col, []);
    grouped.get(node.col).push(node);
  }
  return [...grouped].sort((left, right) => left[0] - right[0]).map(([col, rows]) => ({ col, rows }));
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

function columnHead(col) {
  const key = col < 0 ? "up" : col > 0 ? "down" : "center";
  return `<h4 class="chain-head is-${key}">${COLUMN_TITLES[key]}</h4>`;
}

function nodeCard(node, selected) {
  const kind = kindOf(node.certainty);
  const dashed = DASHED.has(node.certainty) ? " is-dashed" : "";
  return `<button type="button" class="chain-node is-${kind.tone}${dashed}"
    data-chain-node="${esc(node.activity)}" aria-pressed="${selected}">
    <span class="chain-node-kind">${esc(kind.label)}</span>
    <strong>${esc(node.name)}</strong>
    <span class="chain-node-fact">${esc(node.key_fact)}</span>
    <small>${esc(node.role || "待核定")} · ${esc(node.process_name)}</small>
  </button>`;
}

function createChain(host, id, graph, activity, onSelect) {
  host.querySelector("[data-causal-slot]").innerHTML = `
    <div class="chain-body">
      <div class="chain-toolbar">
        <select class="compact-select chain-picker" aria-label="选择归因活动"></select>
        <button class="btn btn-secondary btn-sm" type="button" data-chain-filter aria-pressed="false">仅看已确认阻断</button>
      </div>
      <div class="chain-scroll" tabindex="0" role="region" aria-label="实例级归因链">
        <div class="chain-stage" data-chain-stage>
          <svg class="chain-links" aria-hidden="true"></svg>
          <div class="chain-labels"></div>
          <div class="chain-heads"></div>
          <div class="chain-cols"></div>
        </div>
      </div>
      <div class="chain-footer">
        <small class="chain-meta" aria-live="polite"></small>
        <ul class="chain-legend" aria-label="关系图例"></ul>
      </div>
      ${graph.unverified_items.length ? `<details class="workflow-unverified" ${graph.meta.total_nodes === 1 ? "open" : ""}>
        <summary>待核实凭据（${graph.unverified_items.length} 项）</summary>
        <ul>${graph.unverified_items.map((item) => `<li><strong>${esc(item.title)}</strong> · ${esc(item.detail)}</li>`).join("")}</ul>
      </details>` : ""}
    </div>`;

  const root = host.querySelector(".chain-body");
  const stage = root.querySelector(".chain-stage");
  const svg = stage.querySelector(".chain-links");
  const labelBox = stage.querySelector(".chain-labels");
  const picker = root.querySelector(".chain-picker");
  const filter = root.querySelector("[data-chain-filter]");
  const meta = root.querySelector(".chain-meta");
  const legend = root.querySelector(".chain-legend");
  const full = { nodes: graph.nodes, edges: graph.edges };
  const confirmed = confirmedGraph(graph.nodes, graph.edges, graph.center.id);
  let visible = full;
  let selected = activity;
  let selectActivity = onSelect;

  function draw() {
    const rect = stage.getBoundingClientRect();
    if (!rect.width) return;
    svg.setAttribute("viewBox", `0 0 ${rect.width} ${rect.height}`);
    const buttons = new Map([...stage.querySelectorAll("[data-chain-node]")].map(
      (button) => [button.dataset.chainNode, button]));
    const paths = [];
    const anchors = [];
    for (const edge of visible.edges) {
      const source = buttons.get(edge.source);
      const target = buttons.get(edge.target);
      if (!source || !target) continue;
      const from = source.getBoundingClientRect();
      const to = target.getBoundingClientRect();
      const kind = kindOf(edge.kind);
      const forward = to.left >= from.right;
      const x1 = (forward ? from.right : from.left) - rect.left;
      const x2 = (forward ? to.left : to.right) - rect.left;
      const y1 = from.top + from.height / 2 - rect.top;
      const y2 = to.top + to.height / 2 - rect.top;
      const bend = Math.max(24, Math.abs(x2 - x1) * .5) * (forward ? 1 : -1);
      const group = document.createElementNS(SVG, "g");
      group.setAttribute("class", `chain-edge is-${kind.tone}${DASHED.has(edge.kind) ? " is-dashed" : ""}`);
      const title = document.createElementNS(SVG, "title");
      title.textContent = `${kind.label} · ${edge.label || ""}`;
      const path = document.createElementNS(SVG, "path");
      path.setAttribute("d", `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`);
      const arrow = document.createElementNS(SVG, "path");
      const tail = x2 + (forward ? -6 : 6);
      arrow.setAttribute("d", `M ${tail} ${y2 - 3.5} L ${x2} ${y2} L ${tail} ${y2 + 3.5}`);
      group.append(title, path, arrow);
      paths.push(group);
      if (forward && edge.label) anchors.push({ x: (x1 + x2) / 2, y: (y1 + y2) / 2, label: edge.label, tone: kind.tone });
    }
    svg.replaceChildren(...paths);

    const byGap = new Map();
    for (const anchor of anchors) {
      const key = Math.round(anchor.x / 8);
      if (!byGap.has(key)) byGap.set(key, []);
      byGap.get(key).push(anchor);
    }
    const labels = [];
    for (const list of byGap.values()) {
      list.sort((left, right) => left.y - right.y);
      list.forEach((anchor, index) => {
        if (index && anchor.y - list[index - 1].y < LABEL_GAP) anchor.y = list[index - 1].y + LABEL_GAP;
      });
      for (const anchor of list) {
        const label = document.createElement("span");
        label.className = `chain-label is-${anchor.tone}`;
        label.textContent = anchor.label;
        label.title = anchor.label;
        label.style.left = `${anchor.x}px`;
        label.style.top = `${anchor.y}px`;
        labels.push(label);
      }
    }
    labelBox.replaceChildren(...labels);
  }

  function renderStage() {
    const cols = columns(visible.nodes);
    stage.querySelector(".chain-heads").innerHTML = cols.map(({ col }) => columnHead(col)).join("");
    stage.querySelector(".chain-cols").innerHTML = cols.map(({ col, rows }) =>
      `<div class="chain-col${col === 0 ? " is-center" : ""}">${rows.map((node) => nodeCard(node, node.activity === selected)).join("")}</div>`).join("");
    draw();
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

  stage.addEventListener("click", (event) => {
    const button = event.target.closest("[data-chain-node]");
    if (button) selectActivity(button.dataset.chainNode);
  });
  picker.addEventListener("change", () => {
    const value = picker.value;
    selectActivity(value);
    requestAnimationFrame(() => root.querySelector(`[data-chain-node="${CSS.escape(value)}"]`)
      ?.scrollIntoView({ block: "nearest", inline: "nearest" }));
  });
  filter.addEventListener("click", () => {
    visible = visible === full ? confirmed : full;
    renderStage();
    updateControls();
  });

  const resize = new ResizeObserver(() => {
    if (!root.isConnected) unmountChain(id);
    else draw();
  });
  resize.observe(stage);
  renderStage();
  updateControls();
  const scroller = root.querySelector(".chain-scroll");
  const centerCol = stage.querySelector(".chain-col.is-center");
  if (scroller && centerCol && scroller.scrollWidth > scroller.clientWidth) {
    scroller.scrollLeft = Math.max(0, centerCol.offsetLeft + 16 - (scroller.clientWidth - centerCol.offsetWidth) / 2);
  }
  return {
    host, graph, root, resize,
    update(activity, callback) {
      selectActivity = callback;
      selected = activity;
      stage.querySelectorAll("[data-chain-node]").forEach((button) =>
        button.setAttribute("aria-pressed", String(button.dataset.chainNode === selected)));
      if (visible.nodes.some((node) => node.activity === selected)) picker.value = selected;
    },
  };
}

function unmountChain(id) {
  mounted.get(id)?.resize.disconnect();
  mounted.delete(id);
}

export function mountCausalGraph(host, id, graph, activity, onSelect) {
  const view = mounted.get(id);
  if (graph && view?.graph === graph && view.host === host) {
    host.querySelector("[data-causal-slot]").append(view.root);
    view.update(activity, onSelect);
  } else {
    if (view) unmountChain(id);
    if (graph) mounted.set(id, createChain(host, id, graph, activity, onSelect));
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
