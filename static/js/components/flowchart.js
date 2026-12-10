/**
 * 统一流程图渲染引擎（点阵画布 + 单行紧凑芯片 + 圆角正交走线通道 + 点击悬浮详情窗 + 悬停高亮）
 * 供「整体业务全景流程图」「当前卡点阻塞流程图」「子流程角色泳道图」共同复用。
 */

import { esc } from "../api.js?v=3.3.0-ontology";

const MARKER_COLORS = {
  bg: "#94a3b8",
  spine: "#64748b",
  ready: "#16a34a",
  active: "#2563eb",
  missing: "#ea580c",
  red: "#dc2626",
  orange: "#ea580c",
  yellow: "#ca8a04",
  neutral: "#64748b",
  return: "#7c3aed",
};

/** 跨重绘记住当前点击打开的节点悬浮窗，确保点击节点联动刷新后悬浮窗依然就地显示 */
let pendingNodePopover = null; // { prefix: string, nodeId: string }

/** 将折线控制点转为圆角正交 SVG path */
export function roundedPolylinePath(points, radius = 10) {
  if (!points || points.length < 2) return "";
  let d = `M ${points[0][0].toFixed(1)} ${points[0][1].toFixed(1)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    const [x2, y2] = points[i + 1];
    const v1x = x1 - x0;
    const v1y = y1 - y0;
    const v2x = x2 - x1;
    const v2y = y2 - y1;
    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);
    if (len1 < 1 || len2 < 1) continue;
    const r = Math.min(radius, len1 / 2, len2 / 2);
    const p1x = x1 - (v1x / len1) * r;
    const p1y = y1 - (v1y / len1) * r;
    const p2x = x1 + (v2x / len2) * r;
    const p2y = y1 + (v2y / len2) * r;
    d += ` L ${p1x.toFixed(1)} ${p1y.toFixed(1)} Q ${x1.toFixed(1)} ${y1.toFixed(1)}, ${p2x.toFixed(1)} ${p2y.toFixed(1)}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last[0].toFixed(1)} ${last[1].toFixed(1)}`;
  return d;
}

/** 计算折线视觉中点（用于放置边标签胶囊） */
export function polylineMidpoint(points) {
  if (!points || points.length < 2) return null;
  let total = 0;
  const segs = [];
  for (let i = 0; i < points.length - 1; i++) {
    const len = Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]);
    segs.push({ a: points[i], b: points[i + 1], len });
    total += len;
  }
  let target = total / 2;
  for (const s of segs) {
    if (target <= s.len || s === segs[segs.length - 1]) {
      const t = s.len ? Math.max(0, Math.min(1, target / s.len)) : 0.5;
      return {
        x: s.a[0] + (s.b[0] - s.a[0]) * t,
        y: s.a[1] + (s.b[1] - s.a[1]) * t,
      };
    }
    target -= s.len;
  }
  return { x: points[0][0], y: points[0][1] };
}

/** 计算严格走空白通道的圆角正交路径，避免穿过任何节点矩形 */
export function routeOrthogonalEdge(src, dst, opts = {}) {
  const {
    pairIndex = 0,
    topCorridorY = 18,
    bottomCorridorY = null,
    rowGap = 48,
    isOccupiedBetween = null,
    isReturn = false,
  } = opts;

  const sCx = src.x + src.width / 2;
  const sCy = src.y + src.height / 2;
  const dCx = dst.x + dst.width / 2;
  const dCy = dst.y + dst.height / 2;
  const dc = dst.col - src.col;
  const dr = dst.row - src.row;
  const offset = ((pairIndex % 3) - 1) * 7;

  if (isReturn && dc <= 0) {
    const corrY = bottomCorridorY != null
      ? bottomCorridorY + offset * 0.6
      : Math.max(src.y + src.height, dst.y + dst.height) + 22 + offset * 0.6;
    return [
      [sCx + offset, src.y + src.height],
      [sCx + offset, corrY],
      [dCx + offset, corrY],
      [dCx + offset, dst.y + dst.height],
    ];
  }

  if (dr === 0 && Math.abs(dc) === 1) {
    const forward = dc > 0;
    const x1 = forward ? src.x + src.width : src.x;
    const x2 = forward ? dst.x : dst.x + dst.width;
    return [[x1, sCy + offset * 0.5], [x2, dCy + offset * 0.5]];
  }

  if (dr === 0 && Math.abs(dc) >= 2) {
    const useTop = src.row === 0;
    const corridorY = useTop
      ? topCorridorY + offset * 0.7
      : src.y + src.height + Math.min(24, rowGap / 2) + offset * 0.7;
    const yStart = useTop ? src.y : src.y + src.height;
    const yEnd = useTop ? dst.y : dst.y + dst.height;
    return [
      [sCx + offset, yStart],
      [sCx + offset, corridorY],
      [dCx + offset, corridorY],
      [dCx + offset, yEnd],
    ];
  }

  if (dc === 0) {
    const down = dr > 0;
    const blockedMid = Math.abs(dr) > 1 && (isOccupiedBetween ? isOccupiedBetween(src.col, src.row, dst.row) : true);
    if (!blockedMid) {
      return [
        [sCx + offset, down ? src.y + src.height : src.y],
        [dCx + offset, down ? dst.y : dst.y + dst.height],
      ];
    }
    const channelX = src.x + src.width + 20 + offset;
    return [
      [src.x + src.width, sCy],
      [channelX, sCy],
      [channelX, dCy],
      [dst.x + dst.width, dCy],
    ];
  }

  if (Math.abs(dc) === 1) {
    const forward = dc > 0;
    const x1 = forward ? src.x + src.width : src.x;
    const x2 = forward ? dst.x : dst.x + dst.width;
    const midX = (x1 + x2) / 2 + offset;
    return [
      [x1, sCy + offset * 0.4],
      [midX, sCy + offset * 0.4],
      [midX, dCy + offset * 0.4],
      [x2, dCy + offset * 0.4],
    ];
  }

  const goingDown = dr > 0;
  const upperY = goingDown ? src.y + src.height : dst.y + dst.height;
  const corridorY = upperY + Math.max(18, rowGap / 2) + offset * 0.7;
  const startY = goingDown ? src.y + src.height : src.y;
  const endY = goingDown ? dst.y : dst.y + dst.height;
  return [
    [sCx + offset, startY],
    [sCx + offset, corridorY],
    [dCx + offset, corridorY],
    [dCx + offset, endY],
  ];
}

function renderMarkerDefs(prefix) {
  return Object.entries(MARKER_COLORS)
    .map(([tone, color]) => {
      const size = ["active", "missing", "red", "orange"].includes(tone) ? 7 : 6.2;
      return `<marker id="${esc(prefix)}-arrow-${esc(tone)}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="${size}" markerHeight="${size}" orient="auto">
        <path d="M 1 1 L 7 4 L 1 7 z" fill="${color}"></path>
      </marker>`;
    })
    .join("");
}

/** 渲染统一流程图画布 */
export function renderFlowchartCanvas({
  markerPrefix = "fc",
  width,
  height,
  ariaLabel = "业务流程图",
  bands = [],
  colHeaders = [],
  nodes = [],
  edges = [],
  showAllEdges = false,
  statusbar = null,
}) {
  const labelOverlays = edges
    .map((edge, index) => ({ edge, index }))
    .filter(({ edge }) => Boolean(edge.labelText && edge.labelPoint));

  return `
    <div class="fc-scroll" tabindex="0" role="region" aria-label="${esc(ariaLabel)}">
      <div class="fc-canvas${showAllEdges ? " show-all-edges" : ""}" data-fc-canvas data-fc-prefix="${esc(markerPrefix)}" style="width:${width}px;height:${height}px">
        ${bands
          .map(
            (band) => `
              <div class="fc-band ${esc(band.cls || "")}" style="top:${band.top}px;height:${band.height}px">
                <span class="fc-band-label" title="${esc(band.label)}">${esc(band.label)}</span>
              </div>
            `
          )
          .join("")}

        ${colHeaders
          .map(
            (col) => `
              <div class="fc-col-head ${esc(col.cls || "")}" style="left:${col.left}px;width:${col.width}px;top:${col.top ?? 10}px">
                ${esc(col.label)}
              </div>
            `
          )
          .join("")}

        <svg class="fc-svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true">
          <defs>${renderMarkerDefs(markerPrefix)}</defs>
          ${edges
            .map((edge, idx) => {
              const tone = edge.tone || "bg";
              const dashedCls = edge.dashed ? " is-dashed" : "";
              return `
                <g class="fc-edge is-${esc(tone)}${dashedCls}" data-fc-edge-idx="${idx}" data-fc-edge-source="${esc(edge.source)}" data-fc-edge-target="${esc(edge.target)}">
                  ${edge.tooltip ? `<title>${esc(edge.tooltip)}</title>` : ""}
                  <path class="fc-edge-line" d="${edge.d}" marker-end="url(#${esc(markerPrefix)}-arrow-${esc(tone)})"></path>
                </g>
              `;
            })
            .join("")}
        </svg>

        ${
          labelOverlays.length
            ? `<div class="fc-edge-labels">
                ${labelOverlays
                  .map(({ edge, index }) => {
                    const pop = edge.popover || {
                      kind: "流转条件",
                      title: edge.tooltip || edge.labelText,
                      body: edge.labelText,
                      meta: "",
                    };
                    return `
                      <button type="button"
                        class="fc-edge-label is-${esc(edge.tone || "neutral")}"
                        data-fc-edge-btn="${index}"
                        data-fc-label-source="${esc(edge.source)}"
                        data-fc-label-target="${esc(edge.target)}"
                        data-fc-pop-kind="${esc(pop.kind || "流转条件")}"
                        data-fc-pop-tone="${esc(edge.tone || "neutral")}"
                        data-fc-pop-title="${esc(pop.title || "")}"
                        data-fc-pop-body="${esc(pop.body || edge.labelText)}"
                        data-fc-pop-meta="${esc(pop.meta || "")}"
                        style="left:${edge.labelPoint.x.toFixed(1)}px;top:${edge.labelPoint.y.toFixed(1)}px"
                        title="点击查看完整流转条件">
                        ${esc(edge.labelText)}
                      </button>
                    `;
                  })
                  .join("")}
              </div>`
            : ""
        }

        ${nodes
          .map((node) => {
            const tone = node.tone || "gray";
            const extraAttrs = Object.entries(node.dataAttrs || {})
              .map(([k, v]) => `${k}="${esc(v)}"`)
              .join(" ");
            const pop = node.popover || {
              kind: node.badge || "流程节点",
              title: node.title,
              body: node.detailText || node.subtitle || "",
              meta: "",
              jumpSelector: "",
              jumpLabel: "",
            };
            return `
              <div class="fc-node-wrap" style="left:${node.x}px;top:${node.y}px;width:${node.width}px">
                <button type="button"
                  class="fc-chip is-${esc(tone)}${node.selected ? " is-selected" : ""}${node.dashed ? " is-dashed" : ""}"
                  style="width:${node.width}px;height:${node.height}px"
                  data-fc-node="${esc(node.id)}"
                  data-fc-detail="${esc(node.detailText || "")}"
                  data-fc-pop-kind="${esc(pop.kind || "节点详情")}"
                  data-fc-pop-tone="${esc(tone)}"
                  data-fc-pop-title="${esc(pop.title || node.title)}"
                  data-fc-pop-body="${esc(pop.body || node.detailText || "")}"
                  data-fc-pop-meta="${esc(pop.meta || "")}"
                  data-fc-pop-jump="${esc(pop.jumpSelector || "")}"
                  data-fc-pop-jump-label="${esc(pop.jumpLabel || "")}"
                  aria-pressed="${Boolean(node.selected)}"
                  title="${esc(node.tooltip || node.detailText || node.title)}"
                  ${extraAttrs}>
                  <span class="fc-chip-row1">
                    <span class="lc-state-dot is-${esc(tone)}"></span>
                    <strong class="fc-chip-name">${esc(node.title)}</strong>
                  </span>
                  <span class="fc-chip-row2">
                    <span class="fc-chip-sub num">${esc(node.subtitle || "")}</span>
                    ${
                      node.badge
                        ? `<span class="fc-mini-badge is-${esc(node.badgeTone || "primary")}">${esc(node.badge)}</span>`
                        : ""
                    }
                  </span>
                </button>
                ${node.extraHtml || ""}
              </div>
            `;
          })
          .join("")}

        <div class="fc-popover hidden" data-fc-popover role="dialog" aria-label="流程图详情"></div>
      </div>
    </div>
    ${
      statusbar
        ? `<div class="fc-statusbar" data-fc-statusbar>
            <span class="fc-status-main">${esc(statusbar.defaultText || "")}</span>
            <span class="muted">${esc(statusbar.hintText || "")}</span>
          </div>`
        : ""
    }
  `;
}

function positionPopover(canvas, popover, anchorEl) {
  const cRect = canvas.getBoundingClientRect();
  const aRect = anchorEl.getBoundingClientRect();
  const canvasW = canvas.offsetWidth;
  const canvasH = canvas.offsetHeight;
  const popW = popover.offsetWidth || 280;
  const popH = popover.offsetHeight || 110;

  const anchorLeft = aRect.left - cRect.left;
  const anchorTop = aRect.top - cRect.top;
  const anchorCenterX = anchorLeft + aRect.width / 2;

  const left = Math.max(10, Math.min(anchorCenterX - popW / 2, canvasW - popW - 10));
  let top = anchorTop + aRect.height + 8;
  if (top + popH > canvasH - 8) {
    const above = anchorTop - popH - 8;
    top = above >= 8 ? above : Math.max(8, canvasH - popH - 8);
  }
  popover.style.left = `${Math.round(left)}px`;
  popover.style.top = `${Math.round(top)}px`;
}

/** 统一绑定流程图交互：悬停高亮 + 点击节点/边标签弹出就近悬浮详情窗 */
export function bindFlowchartInteractions(root, { onNodeClick = null, toggleButton = null } = {}) {
  const canvas = root.querySelector("[data-fc-canvas]");
  if (!canvas) return;
  const prefix = canvas.dataset.fcPrefix || "fc";
  const svg = canvas.querySelector(".fc-svg");
  const popover = canvas.querySelector("[data-fc-popover]");
  const statusEl = root.querySelector("[data-fc-statusbar] .fc-status-main");
  const defaultStatus = statusEl?.textContent || "";

  let pinnedEdgeIdx = null;

  const clearEdgeHighlight = () => {
    svg?.querySelectorAll("[data-fc-edge-source]").forEach((g) => {
      g.classList.remove("is-hover", "is-dim");
    });
    canvas.querySelectorAll("[data-fc-label-source]").forEach((lbl) => {
      lbl.classList.remove("is-hover", "is-dim", "is-active-pop");
    });
  };

  const applyPinnedEdge = () => {
    if (pinnedEdgeIdx == null) {
      clearEdgeHighlight();
      return;
    }
    svg?.querySelectorAll("[data-fc-edge-idx]").forEach((g) => {
      const hit = g.dataset.fcEdgeIdx === String(pinnedEdgeIdx);
      g.classList.toggle("is-hover", hit);
      g.classList.toggle("is-dim", !hit);
    });
    canvas.querySelectorAll("[data-fc-edge-btn]").forEach((btn) => {
      const hit = btn.dataset.fcEdgeBtn === String(pinnedEdgeIdx);
      btn.classList.toggle("is-hover", hit);
      btn.classList.toggle("is-active-pop", hit);
      btn.classList.toggle("is-dim", !hit);
    });
  };

  const hidePopover = () => {
    if (!popover) return;
    popover.classList.add("hidden");
    popover.innerHTML = "";
    pinnedEdgeIdx = null;
    if (pendingNodePopover?.prefix === prefix) pendingNodePopover = null;
    clearEdgeHighlight();
  };

  const showPopoverFor = (anchorEl, { edgeIdx = null } = {}) => {
    if (!popover || !anchorEl) return;
    const kind = anchorEl.dataset.fcPopKind || "详情";
    const tone = anchorEl.dataset.fcPopTone || "neutral";
    const title = anchorEl.dataset.fcPopTitle || "";
    const body = anchorEl.dataset.fcPopBody || "";
    const meta = anchorEl.dataset.fcPopMeta || "";
    const jumpSelector = anchorEl.dataset.fcPopJump || "";
    const jumpLabel = anchorEl.dataset.fcPopJumpLabel || "查看下方明细";

    popover.innerHTML = `
      <div class="fc-popover-head">
        <span class="fc-mini-badge is-${esc(tone === "red" ? "red" : tone === "orange" || tone === "missing" ? "orange" : tone === "yellow" ? "yellow" : tone === "active" ? "primary" : "neutral")}">${esc(kind)}</span>
        <button type="button" class="fc-popover-close" data-fc-pop-close aria-label="关闭详情">×</button>
      </div>
      ${title ? `<div class="fc-popover-title">${esc(title)}</div>` : ""}
      ${body ? `<div class="fc-popover-body">${esc(body)}</div>` : ""}
      ${meta ? `<div class="fc-popover-meta">${esc(meta)}</div>` : ""}
      ${jumpSelector ? `<div class="fc-popover-actions"><button type="button" class="btn btn-primary btn-sm" data-fc-pop-jump-btn="${esc(jumpSelector)}">${esc(jumpLabel)}</button></div>` : ""}
    `;
    popover.classList.remove("hidden");
    positionPopover(canvas, popover, anchorEl);

    pinnedEdgeIdx = edgeIdx;
    if (edgeIdx != null) applyPinnedEdge();

    popover.querySelector("[data-fc-pop-close]")?.addEventListener("click", (e) => {
      e.stopPropagation();
      hidePopover();
    });
    popover.querySelector("[data-fc-pop-jump-btn]")?.addEventListener("click", (e) => {
      e.stopPropagation();
      const targetSel = e.currentTarget.dataset.fcPopJumpBtn;
      hidePopover();
      document.querySelector(targetSel)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  if (toggleButton) {
    toggleButton.addEventListener("click", () => {
      const next = toggleButton.getAttribute("aria-pressed") !== "true";
      toggleButton.setAttribute("aria-pressed", String(next));
      toggleButton.textContent = next ? "仅看主干与聚焦边" : "显示全部交接线";
      canvas.classList.toggle("show-all-edges", next);
    });
  }

  // 点击边标签 -> 弹出完整条件悬浮窗并高亮对应连线
  canvas.querySelectorAll("[data-fc-edge-btn]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const idx = btn.dataset.fcEdgeBtn;
      if (pinnedEdgeIdx === idx && !popover.classList.contains("hidden")) {
        hidePopover();
        return;
      }
      if (pendingNodePopover?.prefix === prefix) pendingNodePopover = null;
      showPopoverFor(btn, { edgeIdx: idx });
    });
  });

  // 节点悬停高亮 + 点击弹出悬浮详情窗（并在触发重绘后自动保留）
  canvas.querySelectorAll("[data-fc-node]").forEach((btn) => {
    const nid = btn.dataset.fcNode;
    btn.addEventListener("mouseenter", () => {
      if (pinnedEdgeIdx != null) return;
      svg?.querySelectorAll("[data-fc-edge-source]").forEach((g) => {
        const hit = g.dataset.fcEdgeSource === nid || g.dataset.fcEdgeTarget === nid;
        g.classList.toggle("is-hover", hit);
        g.classList.toggle("is-dim", !hit);
      });
      canvas.querySelectorAll("[data-fc-label-source]").forEach((lbl) => {
        const hit = lbl.dataset.fcLabelSource === nid || lbl.dataset.fcLabelTarget === nid;
        lbl.classList.toggle("is-hover", hit);
        lbl.classList.toggle("is-dim", !hit);
      });
      if (statusEl && btn.dataset.fcDetail) {
        statusEl.textContent = btn.dataset.fcDetail;
      }
    });
    btn.addEventListener("mouseleave", () => {
      if (pinnedEdgeIdx != null) return;
      clearEdgeHighlight();
      if (statusEl) statusEl.textContent = defaultStatus;
    });
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      pendingNodePopover = { prefix, nodeId: nid };
      showPopoverFor(btn);
      if (onNodeClick) onNodeClick(nid, btn);
    });
  });

  // 点击画布空白处关闭悬浮窗
  canvas.addEventListener("click", (e) => {
    if (e.target.closest("[data-fc-popover]") || e.target.closest("[data-fc-node]") || e.target.closest("[data-fc-edge-btn]")) {
      return;
    }
    hidePopover();
  });

  // Esc 关闭悬浮窗
  canvas.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !popover?.classList.contains("hidden")) {
      hidePopover();
    }
  });

  // 如果刚刚点击节点导致父级重绘，自动把悬浮窗重新挂回该节点旁
  if (pendingNodePopover && pendingNodePopover.prefix === prefix) {
    const anchor = canvas.querySelector(`[data-fc-node="${CSS.escape(pendingNodePopover.nodeId)}"]`);
    if (anchor) {
      requestAnimationFrame(() => showPopoverFor(anchor));
    }
  }
}
