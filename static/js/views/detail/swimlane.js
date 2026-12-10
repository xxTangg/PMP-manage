import { esc } from "../../api.js?v=3.3.0-ontology";
const SVG = "http://www.w3.org/2000/svg";
const diagrams = new Map();
const observer = new ResizeObserver((entries) => {
  for (const { target } of entries) {
    if (target.isConnected) diagrams.get(target)?.();
    else {
      observer.unobserve(target);
      diagrams.delete(target);
    }
  }
});

function bindSwimlaneLinks(container, edges) {
  for (const stage of diagrams.keys()) {
    if (!stage.isConnected) {
      observer.unobserve(stage);
      diagrams.delete(stage);
    }
  }
  const stage = container.querySelector("[data-diagram]");
  if (!stage) return;
  const svg = stage.querySelector("svg");
  const buttons = new Map([...stage.querySelectorAll("[data-diagram-activity]")].map(
    (button) => [button.dataset.diagramActivity, button],
  ));
  const draw = () => {
    const rect = stage.getBoundingClientRect();
    svg.setAttribute("viewBox", `0 0 ${rect.width} ${rect.height}`);
    const lines = edges.map((edge) => {
      const source = buttons.get(edge.source).getBoundingClientRect();
      const target = buttons.get(edge.target).getBoundingClientRect();
      const forward = target.left >= source.right;
      const x1 = (forward ? source.right : source.left) - rect.left;
      const x2 = (forward ? target.left : target.right) - rect.left;
      const y1 = source.top + source.height / 2 - rect.top;
      const y2 = target.top + target.height / 2 - rect.top;
      const bend = Math.max(12, Math.abs(x2 - x1) * .45) * (forward ? 1 : -1);
      const group = document.createElementNS(SVG, "g");
      group.setAttribute("class", `diagram-edge is-${edge.kind}`);
      const title = document.createElementNS(SVG, "title");
      title.textContent = edge.label || "";
      const path = document.createElementNS(SVG, "path");
      path.setAttribute("d", `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`);
      const arrow = document.createElementNS(SVG, "path");
      const tail = x2 + (forward ? -5 : 5);
      arrow.setAttribute("d", `M ${tail} ${y2 - 3} L ${x2} ${y2} L ${tail} ${y2 + 3}`);
      group.append(title, path, arrow);
      return group;
    });
    svg.replaceChildren(...lines);
  };
  diagrams.set(stage, draw);
  observer.observe(stage);
  draw();
}

export function renderSwimlane(lane, activity) {
  const anchors = (code) => lane.handoffs.filter((edge) => edge.activity === code).map((edge) => `
    <button class="swimlane-handoff" type="button" data-workflow-handoff="${esc(edge.peer_activity)}">
      ${edge.incoming ? "来自" : "交给"} · ${esc(edge.peer_name)}</button>`).join("");
  return `<div class="workflow-scroll" tabindex="0" role="region" aria-label="${esc(lane.name)}角色泳道">
    <div class="diagram-stage swimlane-stage" data-diagram>
      <svg class="diagram-links swimlane-links" aria-hidden="true"></svg>
      <div class="swimlane-grid">
        ${lane.lanes.map((role, index) => `<div class="swimlane-row">
          <strong class="swimlane-role">${esc(role)}</strong>
          ${Array.from({ length: lane.column_count }, (_, col) => `<div class="swimlane-cell">
            ${lane.nodes.filter((node) => node.lane_index === index && node.col_index === col).map((node) => `
              <div class="swimlane-step">
                <button type="button" class="diagram-node is-${esc(node.color)}"
                  data-diagram-activity="${esc(node.code)}" aria-pressed="${activity === node.code}">
                  <strong>${esc(node.name)}</strong>
                  <span>${esc(node.status)}${node.headline_metric ? ` · ${esc(node.headline_metric)}` : ""}</span>
                  <small>${esc(node.code)}${node.co_roles.length ? ` · +${node.co_roles.length} 协同` : ""}</small>
                </button>
                ${anchors(node.code)}
              </div>`).join("")}
          </div>`).join("")}
        </div>`).join("")}
      </div>
    </div>
  </div>`;
}

export function bindSwimlane(container, lane, activity) {
  const nodes = new Map(lane.nodes.map((node) => [node.code, node]));
  const edges = lane.routes.map((edge) => {
    if (["return", "withdraw"].includes(edge.kind)) {
      const kind = [edge.source, edge.target].includes(activity) ? "return" : "return-muted";
      return { ...edge, kind, label: edge.condition };
    }
    const blocked = [edge.source, edge.target].some((code) => ["blocked", "inverted"].includes(nodes.get(code).state));
    const kind = blocked && edge.state !== "inactive" ? "blocked" : edge.state === "active" ? "active" : "pending";
    return { ...edge, kind, label: edge.condition };
  });
  bindSwimlaneLinks(container, edges);
}
