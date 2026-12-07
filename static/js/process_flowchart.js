/**
 * 《销售项目管理办法》全生命周期交互式业务流程图（SVG 拓扑 + 当前位置高亮 + 流程倒挂跳线 + 三态证据核验）
 */

import { esc } from "./api.js?v=2.5.0";

/** 9 节点在 1120×404 画布上的固定拓扑坐标（双行左向右 Z 型主干 + 03 涉密并联门禁） */
const NODE_LAYOUT = {
  opportunity_initiation:        { x: 24,  y: 66,  w: 224, h: 84, row: 1, shortTitle: "商机识别与立项" },
  bidding_and_contract:          { x: 304, y: 66,  w: 224, h: 84, row: 1, shortTitle: "投标评审与合同生效" },
  confidential_clearance:        { x: 304, y: 164, w: 224, h: 44, row: 1, compact: true, shortTitle: "涉密定密审批与保密方案" },
  formal_initiation:             { x: 584, y: 66,  w: 224, h: 84, row: 1, shortTitle: "正式立项与基线固化" },
  execution_and_monitoring:      { x: 864, y: 66,  w: 224, h: 84, row: 1, shortTitle: "执行监控与变更/风险" },
  pre_acceptance:                { x: 24,  y: 294, w: 224, h: 84, row: 2, shortTitle: "内部预验收" },
  final_acceptance:              { x: 304, y: 294, w: 224, h: 84, row: 2, shortTitle: "客户正式验收" },
  settlement_revenue_collection: { x: 584, y: 294, w: 224, h: 84, row: 2, shortTitle: "结算、确收与回款" },
  final_settlement_and_closeout: { x: 864, y: 294, w: 224, h: 84, row: 2, shortTitle: "决算、复盘与关闭" },
};

const STATUS_THEME = {
  "已确认完成": {
    fill: "#ffffff",
    stroke: "#10b981",
    accent: "#059669",
    badgeBg: "#ecfdf5",
    badgeFg: "#047857",
    iconBg: "#059669",
    iconFg: "#ffffff",
    shortLabel: "已完成",
  },
  "进行中": {
    fill: "#f5f9ff",
    stroke: "#1d4ed8",
    accent: "#1d4ed8",
    badgeBg: "#dbeafe",
    badgeFg: "#1e40af",
    iconBg: "#1d4ed8",
    iconFg: "#ffffff",
    shortLabel: "进行中",
  },
  "缺少证据待核实": {
    fill: "#fffdf5",
    stroke: "#d97706",
    accent: "#d97706",
    badgeBg: "#fef3c7",
    badgeFg: "#92400e",
    iconBg: "#d97706",
    iconFg: "#ffffff",
    shortLabel: "缺证据",
  },
  "流程倒挂": {
    fill: "#fff5f5",
    stroke: "#dc2626",
    accent: "#dc2626",
    badgeBg: "#fee2e2",
    badgeFg: "#991b1b",
    iconBg: "#dc2626",
    iconFg: "#ffffff",
    shortLabel: "流程倒挂",
  },
  "确认未完成": {
    fill: "#fff5f5",
    stroke: "#dc2626",
    accent: "#dc2626",
    badgeBg: "#fee2e2",
    badgeFg: "#991b1b",
    iconBg: "#dc2626",
    iconFg: "#ffffff",
    shortLabel: "未完成",
  },
  "不适用": {
    fill: "#f8fafc",
    stroke: "#cbd5e1",
    accent: "#94a3b8",
    badgeBg: "#f1f5f9",
    badgeFg: "#64748b",
    iconBg: "#cbd5e1",
    iconFg: "#ffffff",
    shortLabel: "不适用",
    dashed: true,
  },
  "未到期": {
    fill: "#ffffff",
    stroke: "#d8dee8",
    accent: "#94a3b8",
    badgeBg: "#f1f5f9",
    badgeFg: "#64748b",
    iconBg: "#e2e8f0",
    iconFg: "#475569",
    shortLabel: "未到期",
  },
};

function getTheme(status) {
  return STATUS_THEME[status] || STATUS_THEME["未到期"];
}

/** 自动识别项目当前最核心的所处节点（用于“当前所在”强高亮） */
export function resolveCurrentStage(stages) {
  const applicable = (stages || []).filter((s) => s.applicable !== false && s.status !== "不适用");
  if (!applicable.length) return null;

  const active = applicable.find((s) => s.status === "进行中");
  if (active) return active;

  const actionable = applicable.find((s) => ["流程倒挂", "缺少证据待核实", "确认未完成"].includes(s.status));
  if (actionable) return actionable;

  const completed = applicable.filter((s) => s.status === "已确认完成");
  if (completed.length === applicable.length) return completed[completed.length - 1];

  return applicable.find((s) => s.status === "未到期") || applicable[0];
}

function truncateText(text, maxChars) {
  const str = String(text || "");
  return str.length > maxChars ? `${str.slice(0, maxChars - 1)}…` : str;
}

/** 判定连线视觉状态 */
function edgeStyle(srcStage, dstStage, currentKey) {
  const srcStatus = srcStage ? srcStage.status : "未到期";
  const dstStatus = dstStage ? dstStage.status : "未到期";
  const isNa = srcStatus === "不适用" || dstStatus === "不适用";

  if (isNa) {
    return { stroke: "#cbd5e1", width: 1.5, dash: "4 4", marker: "fc-arrow-muted", opacity: 0.65 };
  }
  if (dstStatus === "流程倒挂" || srcStatus === "流程倒挂") {
    return { stroke: "#dc2626", width: 2.2, dash: "5 3", marker: "fc-arrow-red", opacity: 0.95 };
  }
  if (dstStatus === "缺少证据待核实" || srcStatus === "缺少证据待核实") {
    return { stroke: "#d97706", width: 2, dash: "5 3", marker: "fc-arrow-amber", opacity: 0.95 };
  }
  if (srcStatus === "已确认完成" && dstStatus === "已确认完成") {
    return { stroke: "#059669", width: 2.4, dash: "", marker: "fc-arrow-green", opacity: 1 };
  }
  if (srcStatus === "已确认完成" && (dstStatus === "进行中" || (dstStage && dstStage.key === currentKey))) {
    return { stroke: "#1d4ed8", width: 2.5, dash: "", marker: "fc-arrow-blue", opacity: 1, animated: true };
  }
  return { stroke: "#cbd5e1", width: 1.8, dash: "", marker: "fc-arrow-muted", opacity: 0.9 };
}

function renderStatusIcon(cx, cy, status, order, theme) {
  if (status === "已确认完成") {
    return `
      <circle cx="${cx}" cy="${cy}" r="10.5" fill="${theme.iconBg}" />
      <path d="M ${cx - 4.2} ${cy + 0.3} L ${cx - 1.2} ${cy + 3.4} L ${cx + 4.8} ${cy - 3.2}"
            fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
    `;
  }
  if (status === "流程倒挂" || status === "确认未完成") {
    return `
      <circle cx="${cx}" cy="${cy}" r="10.5" fill="${theme.iconBg}" />
      <text x="${cx}" y="${cy + 4.2}" text-anchor="middle" font-size="12" font-weight="800" fill="#ffffff">!</text>
    `;
  }
  if (status === "缺少证据待核实") {
    return `
      <circle cx="${cx}" cy="${cy}" r="10.5" fill="${theme.iconBg}" />
      <text x="${cx}" y="${cy + 4.2}" text-anchor="middle" font-size="12" font-weight="800" fill="#ffffff">?</text>
    `;
  }
  return `
    <circle cx="${cx}" cy="${cy}" r="10.5" fill="${theme.iconBg}" />
    <text x="${cx}" y="${cy + 3.8}" text-anchor="middle" font-size="10.5" font-weight="700" fill="${theme.iconFg}">0${order}</text>
  `;
}

function renderNode(stage, isCurrent, isSelected) {
  const layout = NODE_LAYOUT[stage.key];
  if (!layout) return "";
  const theme = getTheme(stage.status);
  const { x, y, w, h, compact } = layout;
  const evCount = (stage.evidences || []).length;
  const blockCount = (stage.blocking_issues || []).length;

  const badgeColor = stage.status === "流程倒挂" || stage.status === "确认未完成"
    ? "#dc2626"
    : stage.status === "缺少证据待核实"
      ? "#d97706"
      : stage.status === "已确认完成"
        ? "#059669"
        : "#1d4ed8";

  const currentTag = isCurrent ? `
    <g class="fc-current-pin" transform="translate(${x + w / 2}, ${y - 16})">
      <rect x="-42" y="-11" width="84" height="20" rx="10" fill="${badgeColor}" />
      <text x="0" y="2.5" text-anchor="middle" font-size="10.5" font-weight="700" fill="#ffffff">▼ 当前所在</text>
    </g>
  ` : "";

  const pulseHalo = isCurrent ? `
    <rect class="fc-pulse-ring" x="${x - 4}" y="${y - 4}" width="${w + 8}" height="${h + 8}" rx="${compact ? 13 : 15}"
          fill="none" stroke="${badgeColor}" stroke-width="2" />
  ` : "";

  const selectedHalo = isSelected ? `
    <rect x="${x - 3}" y="${y - 3}" width="${w + 6}" height="${h + 6}" rx="${compact ? 12 : 14}"
          fill="none" stroke="#1d4ed8" stroke-width="2.5" />
  ` : "";

  if (compact) {
    const tagText = stage.applicable === false ? "非涉密·跳过" : theme.shortLabel;
    const tagW = tagText.length * 10 + 14;
    return `
      <g class="fc-node ${isSelected ? "is-selected" : ""} ${stage.applicable === false ? "is-na" : ""}"
         data-lc-stage="${esc(stage.key)}" role="button" tabindex="0" aria-label="${esc(stage.name)}：${esc(stage.status)}">
        ${pulseHalo}
        ${selectedHalo}
        <rect class="fc-node-card" x="${x}" y="${y}" width="${w}" height="${h}" rx="10"
              fill="${theme.fill}" stroke="${theme.stroke}" stroke-width="${isCurrent ? 2 : 1.4}"
              ${theme.dashed ? 'stroke-dasharray="5 3"' : ""} filter="url(#fc-shadow)" />
        ${renderStatusIcon(x + 20, y + h / 2, stage.status, stage.order, theme)}
        <text x="${x + 38}" y="${y + 19}" font-size="11.5" font-weight="700" fill="#0f172a">${esc(truncateText(layout.shortTitle, 11))}</text>
        <text x="${x + 38}" y="${y + 34}" font-size="10" fill="#64748b">${esc(stage.policy_clause)} · 涉密门禁</text>
        <rect x="${x + w - tagW - 8}" y="${y + 13}" width="${tagW}" height="18" rx="9" fill="${theme.badgeBg}" />
        <text x="${x + w - tagW / 2 - 8}" y="${y + 25.5}" text-anchor="middle" font-size="10" font-weight="600" fill="${theme.badgeFg}">${esc(tagText)}</text>
        ${currentTag}
      </g>
    `;
  }

  const pillText = theme.shortLabel;
  const pillW = pillText.length * 10.5 + 16;
  const rightMeta = blockCount > 0
    ? { text: `阻塞 ${blockCount}`, bg: "#fee2e2", fg: "#b91c1c" }
    : evCount > 0
      ? { text: `证据 ${evCount}`, bg: "#ecfdf5", fg: "#047857" }
      : null;

  return `
    <g class="fc-node ${isSelected ? "is-selected" : ""} ${stage.applicable === false ? "is-na" : ""}"
       data-lc-stage="${esc(stage.key)}" role="button" tabindex="0" aria-label="${esc(stage.name)}：${esc(stage.status)}">
      ${pulseHalo}
      ${selectedHalo}
      <rect class="fc-node-card" x="${x}" y="${y}" width="${w}" height="${h}" rx="12"
            fill="${theme.fill}" stroke="${theme.stroke}" stroke-width="${isCurrent ? 2.2 : 1.5}"
            ${theme.dashed ? 'stroke-dasharray="5 3"' : ""} filter="url(#fc-shadow)" />
      <path d="M ${x + 12} ${y + 0.75} L ${x + w - 12} ${y + 0.75}" stroke="${theme.accent}" stroke-width="3" stroke-linecap="round" opacity="${stage.status === "未到期" || stage.status === "不适用" ? 0.35 : 0.95}" />
      ${renderStatusIcon(x + 22, y + 22, stage.status, stage.order, theme)}
      <text x="${x + 39}" y="${y + 25.5}" font-size="10.5" font-weight="600" fill="#64748b">${esc(truncateText(stage.policy_clause, 12))}</text>
      <rect x="${x + w - pillW - 10}" y="${y + 12}" width="${pillW}" height="19" rx="9.5" fill="${theme.badgeBg}" />
      <text x="${x + w - pillW / 2 - 10}" y="${y + 25}" text-anchor="middle" font-size="10.5" font-weight="700" fill="${theme.badgeFg}">${esc(pillText)}</text>
      <text x="${x + 14}" y="${y + 51}" font-size="13.5" font-weight="700" fill="#0f172a">${esc(truncateText(layout.shortTitle || stage.name, 13))}</text>
      <text x="${x + 14}" y="${y + 71}" font-size="10.5" fill="#64748b">${esc(truncateText(stage.owner_role, rightMeta ? 12 : 17))}</text>
      ${rightMeta ? `
        <rect x="${x + w - 58}" y="${y + 59}" width="48" height="17" rx="8.5" fill="${rightMeta.bg}" />
        <text x="${x + w - 34}" y="${y + 71}" text-anchor="middle" font-size="10" font-weight="700" fill="${rightMeta.fg}">${esc(rightMeta.text)}</text>
      ` : ""}
      ${currentTag}
    </g>
  `;
}

/** 构建完整的交互式业务流程图 SVG 字符串 */
export function buildProcessFlowchartSvg(lifecycle, selectedStageKey) {
  const stages = (lifecycle && lifecycle.stages) || [];
  const stageMap = Object.fromEntries(stages.map((s) => [s.key, s]));
  const currentStage = resolveCurrentStage(stages);
  const currentKey = currentStage ? currentStage.key : null;
  const inversions = (lifecycle && lifecycle.inversions) || [];
  const hasWorkBeforeContract = inversions.some((inv) => inv.inversion_key === "process:work_before_contract");

  const line = (x1, y1, x2, y2, srcKey, dstKey) => {
    const st = edgeStyle(stageMap[srcKey], stageMap[dstKey], currentKey);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"
      stroke="${st.stroke}" stroke-width="${st.width}" ${st.dash ? `stroke-dasharray="${st.dash}"` : ""}
      opacity="${st.opacity}" marker-end="url(#${st.marker})"
      class="${st.animated ? "fc-edge-active" : ""}" />`;
  };

  const pathEdge = (d, srcKey, dstKey) => {
    const st = edgeStyle(stageMap[srcKey], stageMap[dstKey], currentKey);
    return `<path d="${d}" fill="none" stroke="${st.stroke}" stroke-width="${st.width}"
      ${st.dash ? `stroke-dasharray="${st.dash}"` : ""} opacity="${st.opacity}"
      stroke-linecap="round" stroke-linejoin="round" marker-end="url(#${st.marker})"
      class="${st.animated ? "fc-edge-active" : ""}" />`;
  };

  const row1Edges = [
    line(248, 108, 300, 108, "opportunity_initiation", "bidding_and_contract"),
    line(528, 108, 580, 108, "bidding_and_contract", "formal_initiation"),
    line(808, 108, 860, 108, "formal_initiation", "execution_and_monitoring"),
  ].join("");

  const confEdges = [
    pathEdge("M 136 150 L 136 174 Q 136 186 148 186 L 300 186", "opportunity_initiation", "confidential_clearance"),
    pathEdge("M 528 186 L 684 186 Q 696 186 696 174 L 696 154", "confidential_clearance", "formal_initiation"),
  ].join("");

  const bridgeEdge = pathEdge(
    "M 976 150 L 976 220 Q 976 232 964 232 L 148 232 Q 136 232 136 244 L 136 290",
    "execution_and_monitoring",
    "pre_acceptance"
  );

  const row2Edges = [
    line(248, 336, 300, 336, "pre_acceptance", "final_acceptance"),
    line(528, 336, 580, 336, "final_acceptance", "settlement_revenue_collection"),
    line(808, 336, 860, 336, "settlement_revenue_collection", "final_settlement_and_closeout"),
  ].join("");

  const inversionArc = hasWorkBeforeContract ? `
    <g class="fc-inversion-arc">
      <path d="M 136 64 Q 556 -4 976 62" fill="none" stroke="#dc2626" stroke-width="2.2"
            stroke-dasharray="6 4" marker-end="url(#fc-arrow-red)" />
      <rect x="410" y="16" width="292" height="22" rx="11" fill="#fef2f2" stroke="#fca5a5" stroke-width="1" />
      <text x="556" y="30.5" text-anchor="middle" font-size="11" font-weight="700" fill="#b91c1c">⚡ 流程倒挂：先干后签 / 跳过合同与立项门禁（第7条）</text>
    </g>
  ` : "";

  const nodesSvg = stages
    .map((stage) => renderNode(stage, stage.key === currentKey, stage.key === selectedStageKey))
    .join("");

  return `
    <svg class="fc-svg" viewBox="0 0 1120 404" role="img" aria-label="销售项目管理全生命周期业务流程图">
      <defs>
        <pattern id="fc-dot-grid" width="20" height="20" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1" fill="#e2e8f0" />
        </pattern>
        <filter id="fc-shadow" x="-6%" y="-10%" width="112%" height="126%">
          <feDropShadow dx="0" dy="2" stdDeviation="2.5" flood-color="#0f172a" flood-opacity="0.06" />
        </filter>
        <marker id="fc-arrow-green" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
          <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill="#059669" />
        </marker>
        <marker id="fc-arrow-blue" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
          <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill="#1d4ed8" />
        </marker>
        <marker id="fc-arrow-amber" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
          <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill="#d97706" />
        </marker>
        <marker id="fc-arrow-red" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
          <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill="#dc2626" />
        </marker>
        <marker id="fc-arrow-muted" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#cbd5e1" />
        </marker>
      </defs>

      <rect x="0" y="0" width="1120" height="404" rx="12" fill="#faf9f7" />
      <rect x="0" y="0" width="1120" height="404" rx="12" fill="url(#fc-dot-grid)" opacity="0.85" />

      <rect x="12" y="14" width="1096" height="204" rx="10" fill="#ffffff" fill-opacity="0.58" stroke="#e2e8f0" stroke-width="1" />
      <text x="26" y="32" font-size="10.5" font-weight="700" fill="#64748b" letter-spacing="0.04em">阶段一 · 商机立项、契约门禁与执行监控</text>

      <rect x="12" y="252" width="1096" height="140" rx="10" fill="#ffffff" fill-opacity="0.58" stroke="#e2e8f0" stroke-width="1" />
      <text x="26" y="271" font-size="10.5" font-weight="700" fill="#64748b" letter-spacing="0.04em">阶段二 · 验收确认、收现回款与决算收尾</text>

      <g class="fc-edges">
        ${row1Edges}
        ${confEdges}
        ${bridgeEdge}
        ${row2Edges}
      </g>

      <g>
        <rect x="444" y="221" width="232" height="22" rx="11" fill="#ffffff" stroke="#dbeafe" stroke-width="1" />
        <text x="560" y="235.5" text-anchor="middle" font-size="10.5" font-weight="600" fill="#1e40af">交付完工 → 进入验收与收现闭环（第46条）</text>
      </g>

      ${inversionArc}

      <g class="fc-nodes">
        ${nodesSvg}
      </g>
    </svg>
  `;
}
