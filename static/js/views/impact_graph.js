/** 界面 3：风险关联分析视图（离线 ECharts 实体关系图 + 硬依赖传导链 + AI 节点追问） */

import { state } from "../state.js?v=2.5.0";
import { api, esc, fmtMoney, refreshProjectsCache } from "../api.js?v=2.5.0";

let graphChartInstance = null;

const ENTITY_STYLE = {
  project: { name: "项目", color: "#1d4ed8", size: 46 },
  contract: { name: "合同/协议", color: "#0f766e", size: 36 },
  milestone: { name: "里程碑/验收", color: "#7c3aed", size: 34 },
  payment_node: { name: "付款/回款节点", color: "#ea580c", size: 34 },
  evidence: { name: "过程证据", color: "#059669", size: 30 },
  risk: { name: "风险事项", color: "#dc2626", size: 34 },
};

function askAiAboutNode(projectName, node) {
  const panel = document.getElementById("panel-ai-assistant");
  const input = document.getElementById("ai-assistant-input");
  const form = document.getElementById("form-ai-assistant");
  if (!panel || !input) return;
  panel.classList.remove("hidden");
  const etype = (ENTITY_STYLE[node.entity_type] && ENTITY_STYLE[node.entity_type].name) || node.entity_type;
  input.value = `请分析项目「${projectName}」中 ${etype}「${node.label}」（状态：${node.status || "—"}）的制度依据、下游回款或成本影响以及核查建议。`;
  input.focus();
  if (form) form.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
}

export async function renderImpactGraphView(switchView) {
  if (!state.projectsCache.length) await refreshProjectsCache();
  if (!state.selectedProjectId && state.projectsCache.length) {
    state.selectedProjectId = state.projectsCache[0].project.id;
  }
  const el = document.getElementById("view-impact");
  if (!state.selectedProjectId) {
    el.innerHTML = `<div class="card"><div class="empty-state">暂无项目数据，请先上传 Excel 经营台账。</div></div>`;
    return;
  }

  const data = await api(`/api/projects/${state.selectedProjectId}/impact-graph`);
  const chains = data.impact_chains || [];
  const correlations = data.observed_correlations || [];
  const rawNodes = (data.graph && data.graph.nodes) || [];
  const rawEdges = (data.graph && data.graph.edges) || [];

  el.innerHTML = `
    <div class="card" style="padding:12px 16px;">
      <div class="filter-bar" style="margin-bottom:0; justify-content:space-between;">
        <div style="display:flex; gap:10px; align-items:center; flex-wrap:wrap;">
          <select id="impact-project-picker" style="min-width:260px; font-weight:600;">
            ${state.projectsCache.map((x) => `<option value="${x.project.id}" ${x.project.id === data.project_id ? "selected" : ""}>[${esc(x.project.project_code || "未编号")}] ${esc(x.project.name)}</option>`).join("")}
          </select>
          <span class="badge badge-status">实体 ${rawNodes.length} 个</span>
          <span class="badge badge-status">依赖边 ${rawEdges.length} 条</span>
          <span class="badge ${chains.length ? "badge-红" : "badge-ok"}">硬依赖影响链 ${chains.length} 条</span>
        </div>
        <div style="display:flex; gap:8px;">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-impact-to-detail">查看全生命周期</button>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h3>项目业务实体与依赖关系图</h3>
          <div class="muted">实线 = 制度/合同硬依赖（确定性前置阻断）；虚线 = 经营现象关联（待核查非既定因果）· 点击节点查看详情或向 AI 追问</div>
        </div>
      </div>
      <div class="impact-graph-layout">
        <div id="impact-echarts-canvas" class="impact-graph-canvas"></div>
        <div class="sub-panel" id="impact-node-inspector" style="margin-top:0;">
          <h4>节点依据检查器</h4>
          <p class="muted">点击左侧图中的任意实体节点（项目、合同、里程碑、回款节点、证据），查看其状态、金额与关联依据。</p>
        </div>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <h3>确定性硬依赖传导链（${chains.length}）</h3>
          <span class="muted">由制度条款或合同付款条件直接推导</span>
        </div>
        ${chains.length === 0 ? `<div class="empty-state" style="padding:16px;">当前项目未检测到前置阻断或流程倒挂传导链。</div>` :
          chains.map((ch) => `
            <div class="impact-chain-card">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                <strong>${esc(ch.trigger)}</strong>
                <div style="display:flex; gap:6px; align-items:center;">
                  ${ch.impact_amount > 0 ? `<span class="badge badge-红">影响 ${fmtMoney(ch.impact_amount)}</span>` : ""}
                  <span class="badge badge-status">${esc(ch.policy_clause || "制度/合同依赖")}</span>
                </div>
              </div>
              <div class="impact-chain-steps">
                ${(ch.steps || []).map((st, idx) => `${idx > 0 ? `<span class="funnel-arrow">→</span>` : ""}<span class="impact-step-pill">${esc(st)}</span>`).join("")}
              </div>
            </div>
          `).join("")}
      </div>

      <div class="card">
        <div class="card-header">
          <h3>待核查经营关联（${correlations.length}）</h3>
          <span class="muted">多项风险并存，不直接等同因果，需结合现场核实</span>
        </div>
        ${correlations.length === 0 ? `<div class="empty-state" style="padding:16px;">暂无跨维度待核查关联。</div>` :
          correlations.map((c) => `
            <div class="impact-chain-card">
              <div style="font-weight:600; margin-bottom:4px;">${esc(c.pattern)}</div>
              <div style="font-size:12.5px; color:var(--text-secondary); margin-bottom:4px;">${esc(c.confirmed_facts)}</div>
              <div class="muted" style="margin-bottom:4px;">${esc(c.hypothesis_to_verify)}</div>
              <div style="font-size:12.5px;"><strong>核查方向：</strong>${esc(c.verify_direction)}</div>
            </div>
          `).join("")}
      </div>
    </div>
  `;

  document.getElementById("impact-project-picker").addEventListener("change", (e) => {
    state.selectedProjectId = Number(e.target.value);
    renderImpactGraphView(switchView);
  });
  document.getElementById("btn-impact-to-detail").addEventListener("click", () => {
    switchView("detail", data.project_id);
  });

  // 渲染离线 ECharts Graph
  const canvas = document.getElementById("impact-echarts-canvas");
  if (!canvas || typeof echarts === "undefined") return;
  if (graphChartInstance) {
    graphChartInstance.dispose();
    graphChartInstance = null;
  }
  graphChartInstance = echarts.init(canvas);

  const categories = Object.entries(ENTITY_STYLE).map(([k, v]) => ({
    name: v.name,
    itemStyle: { color: v.color },
  }));
  const catIdxMap = Object.fromEntries(Object.keys(ENTITY_STYLE).map((k, i) => [k, i]));

  const nodes = rawNodes.map((n) => {
    const st = ENTITY_STYLE[n.entity_type] || { name: "其他", color: "#64748b", size: 30 };
    const isRed = n.alert_level === "红" || String(n.status || "").includes("倒挂") || String(n.status || "").includes("未完成");
    const isWarn = n.alert_level === "橙" || n.alert_level === "黄" || String(n.status || "").includes("缺少证据");
    return {
      id: n.id,
      name: n.label,
      category: catIdxMap[n.entity_type] ?? 0,
      symbolSize: st.size,
      itemStyle: {
        color: isRed ? "#dc2626" : isWarn ? "#d97706" : st.color,
        borderColor: "#ffffff",
        borderWidth: 2,
      },
      rawNode: n,
    };
  });

  const links = rawEdges.map((e) => ({
    source: e.source,
    target: e.target,
    value: e.ref_clause || e.rel_type,
    lineStyle: {
      type: e.link_kind === "hard_dependency" ? "solid" : "dashed",
      width: e.link_kind === "hard_dependency" ? 2.2 : 1.5,
      color: e.link_kind === "hard_dependency" ? "#475569" : "#94a3b8",
      curveness: 0.12,
    },
    label: {
      show: true,
      formatter: e.ref_clause || e.rel_type,
      fontSize: 10.5,
      color: "#64748b",
    },
  }));

  graphChartInstance.setOption({
    tooltip: {
      trigger: "item",
      formatter: (p) => {
        if (p.dataType === "node" && p.data.rawNode) {
          const rn = p.data.rawNode;
          return `<strong>${esc(rn.label)}</strong><br/>状态：${esc(rn.status || "—")}`;
        }
        return esc(p.data.value || "");
      },
    },
    legend: [{ data: categories.map((c) => c.name), top: 8, textStyle: { fontSize: 11.5 } }],
    series: [
      {
        type: "graph",
        layout: "force",
        roam: true,
        draggable: true,
        categories,
        data: nodes,
        links,
        edgeSymbol: ["none", "arrow"],
        edgeSymbolSize: [4, 9],
        label: { show: true, position: "bottom", fontSize: 11.5, color: "#1e293b" },
        force: { repulsion: 420, edgeLength: [110, 170], gravity: 0.08 },
      },
    ],
  });

  graphChartInstance.on("click", (params) => {
    if (params.dataType !== "node" || !params.data.rawNode) return;
    const rn = params.data.rawNode;
    const insp = document.getElementById("impact-node-inspector");
    if (!insp) return;
    const metaRows = Object.entries(rn.meta || {})
      .filter(([, v]) => v !== null && v !== undefined && v !== "")
      .map(([k, v]) => `<div><span class="muted">${esc(k)}：</span><strong>${esc(typeof v === "number" && k.includes("amount") ? fmtMoney(v) : String(v))}</strong></div>`)
      .join("");
    insp.innerHTML = `
      <h4>${esc(rn.label)}</h4>
      <div style="margin-bottom:8px;">
        <span class="badge badge-status">${esc((ENTITY_STYLE[rn.entity_type] && ENTITY_STYLE[rn.entity_type].name) || rn.entity_type)}</span>
        <span class="badge ${String(rn.status || "").includes("缺少证据") ? "badge-黄" : String(rn.status || "").includes("未完成") || rn.alert_level === "红" ? "badge-红" : "badge-ok"}">${esc(rn.status || "—")}</span>
      </div>
      <div style="display:flex; flex-direction:column; gap:5px; font-size:12.5px; margin-bottom:12px;">
        ${metaRows || `<span class="muted">无额外元数据</span>`}
      </div>
      <button type="button" class="btn btn-primary btn-sm" id="btn-ask-ai-node" style="width:100%;">向 AI 助手追问此节点</button>
    `;
    document.getElementById("btn-ask-ai-node")?.addEventListener("click", () => askAiAboutNode(data.project_name, rn));
  });
}
