/** Phase 2 业务实体关系图谱视图：跨项目共享实体集中度台账 + 单项目 ECharts 实体关系网络 */

import { state } from "../state.js?v=3.9.0-pmap";
import { alertBadge, api, esc, fmtMoney, shortName } from "../api.js?v=3.9.0-pmap";
import { initChart } from "../charts/base.js?v=3.9.0-pmap";

const ENTITY_TYPE_META = {
  Project: { label: "当前项目", color: "#1677ff", size: 34 },
  RelatedProject: { label: "关联项目", color: "#4f46e5", size: 24 },
  Customer: { label: "甲方客户", color: "#0284c7", size: 26 },
  Vendor: { label: "分包/往来方", color: "#d97706", size: 24 },
  Person: { label: "人员", color: "#059669", size: 20 },
  Branch: { label: "分支机构", color: "#64748b", size: 22 },
  Contract: { label: "合同", color: "#0f766e", size: 19 },
  Invoice: { label: "发票", color: "#7c3aed", size: 17 },
  RiskCase: { label: "风险工单", color: "#dc2626", size: 20 },
  ProcessSettlement: { label: "过程结算", color: "#0891b2", size: 17 },
  SettlementCloseout: { label: "验收决算", color: "#475569", size: 18 },
};

const CROSS_FILTERS = [
  { key: "", label: "全部共享实体" },
  { key: "Customer", label: "甲方客户" },
  { key: "Vendor", label: "分包/往来方" },
  { key: "Person", label: "人员" },
  { key: "Branch", label: "分支机构" },
];

function sourceBadge(source) {
  if (source === "neo4j_cypher") {
    return `<span class="badge badge-ok">Neo4j 实体图谱</span>`;
  }
  return `<span class="badge badge-status">SQLite 实体视图</span>`;
}

function extractHighlightSet(gp) {
  const nodeTokens = new Set();
  const edgePairs = new Set();
  if (!gp || typeof gp !== "object") return { nodeTokens, edgePairs };
  const addTok = (v) => {
    const s = String(v || "").trim();
    if (s) nodeTokens.add(s);
  };
  (gp.nodes || []).forEach((n) => {
    if (typeof n === "string") addTok(n);
    else if (n && typeof n === "object") {
      addTok(n.id);
      addTok(n.label);
      addTok(n.name);
      addTok(n.project_code);
    }
  });
  (gp.edges || gp.links || []).forEach((e) => {
    if (e && typeof e === "object") {
      const s = String(e.source || "").trim();
      const t = String(e.target || "").trim();
      if (s && t) {
        edgePairs.add(`${s}|${t}`);
        edgePairs.add(`${t}|${s}`);
      }
    }
  });
  (gp.labels || []).forEach(addTok);
  return { nodeTokens, edgePairs };
}

function renderEntityNetworkChart(domId, network, onNavigate, highlightPath = null) {
  const rawNodes = network.nodes || [];
  const rawEdges = network.edges || [];
  if (!rawNodes.length) return null;

  const { nodeTokens, edgePairs } = extractHighlightSet(highlightPath);
  const hasHighlight = nodeTokens.size > 0 || edgePairs.size > 0;
  const isNodeHighlighted = (n) => {
    if (!hasHighlight) return false;
    return nodeTokens.has(String(n.id || "")) || nodeTokens.has(String(n.label || ""));
  };

  const presentTypes = Array.from(new Set(rawNodes.map((n) => n.entity_type)));
  const categories = presentTypes.map((t) => ({
    name: ENTITY_TYPE_META[t]?.label || t,
    itemStyle: { color: ENTITY_TYPE_META[t]?.color || "#64748b" },
  }));
  const typeToIdx = Object.fromEntries(presentTypes.map((t, i) => [t, i]));

  const nodes = rawNodes.map((n) => {
    const meta = ENTITY_TYPE_META[n.entity_type] || { label: n.entity_type, color: "#64748b", size: 18 };
    const isRed = n.alert_level === "红";
    const isOrange = n.alert_level === "橙";
    const hl = isNodeHighlighted(n);
    return {
      id: n.id,
      name: shortName(n.label, 14),
      category: typeToIdx[n.entity_type] ?? 0,
      symbolSize: hl ? meta.size + 8 : meta.size,
      raw: n,
      itemStyle: {
        color: meta.color,
        borderColor: hl ? "#dc2626" : isRed ? "#dc2626" : isOrange ? "#ea580c" : "#ffffff",
        borderWidth: hl ? 3.5 : isRed || isOrange ? 2.5 : 1.5,
      },
      label: {
        show: hl || n.entity_type === "Project" || n.entity_type === "Customer" || n.entity_type === "Vendor" || n.entity_type === "RelatedProject" || rawNodes.length <= 28,
        fontSize: hl || n.entity_type === "Project" ? 12 : 10.5,
        fontWeight: hl || n.entity_type === "Project" ? 600 : 400,
        color: hl ? "#b91c1c" : "#1f2329",
      },
    };
  });

  const links = rawEdges.map((e) => {
    const edgeHl =
      hasHighlight &&
      (edgePairs.has(`${e.source}|${e.target}`) ||
        (nodeTokens.has(String(e.source || "")) && nodeTokens.has(String(e.target || ""))));
    return {
      source: e.source,
      target: e.target,
      value: e.label || e.rel_type,
      lineStyle: {
        color: edgeHl ? "#dc2626" : e.rel_type === "SHARED_PROJECT" ? "#6366f1" : "#cbd5e1",
        type: e.rel_type === "SHARED_PROJECT" && !edgeHl ? "dashed" : "solid",
        width: edgeHl ? 3.2 : e.rel_type === "SHARED_PROJECT" ? 1.8 : 1.2,
        curveness: 0.08,
      },
    };
  });

  return initChart(
    domId,
    {
      animationDuration: 300,
      tooltip: {
        trigger: "item",
        confine: true,
        formatter: (params) => {
          if (params.dataType === "edge") {
            return `<strong>关系：</strong>${esc(params.data.value || "")}`;
          }
          const raw = params.data?.raw;
          if (!raw) return "";
          const tLabel = ENTITY_TYPE_META[raw.entity_type]?.label || raw.entity_type;
          const hint = raw.route_hash ? `<div style="margin-top:4px;color:#1677ff;">点击跳转详情</div>` : "";
          return `<div><span style="color:#8c8c8c;">[${esc(tLabel)}]</span> <strong>${esc(raw.label)}</strong></div>
            ${raw.subtitle ? `<div style="margin-top:2px;color:#595959;">${esc(raw.subtitle)}</div>` : ""}
            ${hint}`;
        },
      },
      legend: {
        top: 2,
        left: 6,
        itemWidth: 10,
        itemHeight: 10,
        textStyle: { fontSize: 11, color: "#595959" },
        data: categories.map((c) => c.name),
      },
      series: [
        {
          type: "graph",
          layout: "force",
          roam: true,
          draggable: true,
          top: 34,
          bottom: 10,
          categories,
          data: nodes,
          links,
          edgeSymbol: ["none", "arrow"],
          edgeSymbolSize: [4, 7],
          force: {
            repulsion: rawNodes.length > 25 ? 210 : 280,
            edgeLength: [58, 125],
            gravity: 0.12,
          },
          emphasis: {
            focus: "adjacency",
            lineStyle: { width: 2.4 },
          },
        },
      ],
    },
    (params) => {
      if (params.dataType === "node") {
        const raw = params.data?.raw;
        if (raw && typeof onNavigate === "function") onNavigate(raw);
      }
    }
  );
}

function renderGroupedInventory(network, switchView, onSelectProject) {
  const nodes = network.nodes || [];
  const related = network.related_projects || [];

  const byType = (t) => nodes.filter((n) => n.entity_type === t);
  const customers = byType("Customer");
  const branches = byType("Branch");
  const vendors = byType("Vendor");
  const persons = byType("Person");
  const contracts = byType("Contract");
  const invoices = byType("Invoice");
  const riskCases = byType("RiskCase");
  const settlements = byType("ProcessSettlement");
  const closeouts = byType("SettlementCloseout");

  const pid = network.project?.id;
  const chipList = (items, emptyText) =>
    items.length
      ? `<div class="eg-chip-list">${items
          .map(
            (n) => `<span class="eg-chip" title="${esc(n.subtitle || "")}"><strong>${esc(n.label)}</strong>${n.subtitle ? `<span class="muted"> · ${esc(n.subtitle)}</span>` : ""}</span>`
          )
          .join("")}</div>`
      : `<div class="muted eg-empty">${emptyText}</div>`;

  return `
    <div class="eg-inv-group">
      <div class="eg-inv-head">
        <span>二跳跨项目关联（同客户 / 同分包方 / 同人员）</span>
        <span class="badge ${related.length ? "badge-橙" : "badge-status"}">${related.length} 项</span>
      </div>
      ${
        related.length
          ? `<div class="eg-related-list">${related
              .map(
                (rp) => `
              <div class="eg-related-row">
                <div>
                  <button type="button" class="erp-drill-btn" data-eg-open-proj="${rp.id}">[${esc(rp.project_code)}] ${esc(rp.name)}</button>
                  <div class="muted eg-subline">${esc((rp.shared_via || []).join(" · "))}</div>
                </div>
                <div class="eg-row-actions">
                  ${alertBadge(rp.overall_alert_level)}
                  <button type="button" class="btn btn-secondary btn-xs" data-eg-focus-proj="${rp.id}">看图谱</button>
                </div>
              </div>`
              )
              .join("")}</div>`
          : `<div class="muted eg-empty">当前项目未发现与其他项目共享客户、供应商或人员。</div>`
      }
    </div>

    <div class="eg-inv-group">
      <div class="eg-inv-head"><span>甲方客户与分支机构</span><span class="muted">${customers.length + branches.length}</span></div>
      ${chipList([...customers, ...branches], "暂无客户或分支信息")}
    </div>

    <div class="eg-inv-group">
      <div class="eg-inv-head"><span>分包/采购合同与往来方</span><button type="button" class="erp-drill-btn" data-eg-jump-tab="ledger">进经营账</button></div>
      ${chipList([...vendors, ...contracts], "暂无合同或分包往来记录")}
    </div>

    <div class="eg-inv-group">
      <div class="eg-inv-head"><span>项目核心与参建人员</span><span class="muted">${persons.length} 人</span></div>
      ${chipList(persons.slice(0, 14), "暂无人员记录")}
    </div>

    <div class="eg-inv-group">
      <div class="eg-inv-head"><span>风险工单、开票与结算闭环</span><button type="button" class="erp-drill-btn" data-eg-jump-tab="issues">看工单</button></div>
      ${chipList([...riskCases.slice(0, 6), ...invoices.slice(0, 4), ...settlements.slice(0, 4), ...closeouts], "暂无风险工单或开票结算记录")}
    </div>
  `;
}

export async function renderEntityGraphSection(container, switchView) {
  const projects = state.projectsCache || [];
  let entityType = state.entityGraphFilterType || "";
  let keyword = state.entityGraphKeyword || "";
  let selectedProjectId =
    state.entityGraphProjectId ||
    state.selectedProjectId ||
    (projects[0] ? projects[0].project.id : null);

  container.innerHTML = `
    <section class="data-panel">
      <div class="data-panel-header">
        <div>
          <h2 class="data-panel-title">跨项目共享实体关联台账</h2>
          <div class="data-panel-caption">识别横跨 2 个及以上项目的共享甲方客户、分包/往来方、核心人员与分支机构集中度</div>
        </div>
        <div id="eg-cross-source"></div>
      </div>
      <div class="detail-panel-body">
        <div class="filter-bar filter-bar-spread" style="margin-bottom:10px;padding:6px 10px;">
          <div class="seg-tabs" id="eg-type-tabs">
            ${CROSS_FILTERS.map(
              (f) => `<button type="button" class="seg-tab ${entityType === f.key ? "active" : ""}" data-eg-type="${f.key}">${f.label}</button>`
            ).join("")}
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            <input type="text" id="eg-keyword-input" class="compact-input" placeholder="筛选实体名称…" value="${esc(keyword)}" style="width:170px;" />
            <button type="button" class="btn btn-secondary btn-sm" id="eg-search-btn">筛选</button>
          </div>
        </div>
        <div id="eg-cross-table-slot" class="muted">正在加载跨项目共享实体关系…</div>
      </div>
    </section>

    <section class="data-panel">
      <div class="data-panel-header">
        <div>
          <h2 class="data-panel-title">单项目业务实体关系图谱</h2>
          <div class="data-panel-caption">项目 → 客户 / 分支 / 人员 / 合同 / 分包方 / 发票 / 风险工单 / 结算与二跳关联项目（可拖拽、滚轮缩放、点击跳转）</div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          <div id="eg-proj-source"></div>
          <select id="eg-project-select" class="compact-select" aria-label="选择查看图谱的项目">
            ${projects
              .map(
                (item) =>
                  `<option value="${item.project.id}" ${Number(selectedProjectId) === Number(item.project.id) ? "selected" : ""}>[${esc(item.project.project_code || "未编号")}] ${esc(item.project.name)}</option>`
              )
              .join("")}
          </select>
        </div>
      </div>
      <div class="detail-panel-body">
        <div id="eg-highlight-banner"></div>
        <div class="eg-network-split">
          <div class="eg-chart-wrap">
            <div id="eg-network-chart" class="eg-network-canvas" role="img" aria-label="单项目业务实体关系图谱"></div>
          </div>
          <div id="eg-inventory-slot" class="eg-inventory-col muted">正在加载项目实体网络…</div>
        </div>
      </div>
    </section>
  `;

  const crossSlot = container.querySelector("#eg-cross-table-slot");
  const crossSource = container.querySelector("#eg-cross-source");
  const projSource = container.querySelector("#eg-proj-source");
  const invSlot = container.querySelector("#eg-inventory-slot");
  const projSelect = container.querySelector("#eg-project-select");
  const kwInput = container.querySelector("#eg-keyword-input");

  async function loadCrossEntities() {
    crossSlot.innerHTML = `<div class="muted" style="padding:10px 0;">正在检索共享实体…</div>`;
    try {
      const qs = new URLSearchParams();
      if (entityType) qs.set("entity_type", entityType);
      if (keyword.trim()) qs.set("keyword", keyword.trim());
      qs.set("limit", "30");
      const data = await api(`/api/graph/entities/cross-project?${qs.toString()}`);
      if (!document.body.contains(crossSlot)) return;

      crossSource.innerHTML = sourceBadge(data.source);
      const rows = data.entities || [];
      if (!rows.length) {
        crossSlot.innerHTML = `<div class="empty-state">当前筛选条件下暂无跨 2 个及以上项目的共享实体。</div>`;
        return;
      }

      crossSlot.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>实体类型</th>
                <th>实体名称</th>
                <th class="num">关联项目</th>
                <th class="num">红/橙高风险</th>
                <th>关联角色</th>
                <th class="num">涉及合同总额 / 逾期总额</th>
                <th>涉及项目（点击看详情 / 切换图谱）</th>
              </tr>
            </thead>
            <tbody>
              ${rows
                .map((r) => {
                  const tMeta = ENTITY_TYPE_META[r.entity_type] || { label: r.entity_type };
                  return `<tr>
                    <td><span class="badge badge-status">${esc(tMeta.label)}</span></td>
                    <td><strong>${esc(r.name)}</strong></td>
                    <td class="num">${r.project_count} 项</td>
                    <td class="num">${r.high_risk_count > 0 ? `<span class="text-red"><strong>${r.high_risk_count} 项</strong></span>` : `<span class="muted">0</span>`}</td>
                    <td class="muted">${esc((r.relation_roles || []).join("、"))}</td>
                    <td class="num">${fmtMoney(r.total_contract_amount)} / <span class="${r.total_overdue_amount > 0 ? "text-red" : "muted"}">${fmtMoney(r.total_overdue_amount)}</span></td>
                    <td>
                      <div class="eg-proj-pills">
                        ${(r.projects || [])
                          .map(
                            (p) => `<span class="eg-proj-pill">
                              <button type="button" class="erp-drill-btn" data-eg-open-proj="${p.id}" title="${esc(p.relation || "")}">[${esc(p.project_code)}] ${esc(shortName(p.name, 10))}</button>
                              <button type="button" class="eg-pill-graph-btn" data-eg-focus-proj="${p.id}" title="在下方加载该项目实体图谱">图谱</button>
                            </span>`
                          )
                          .join("")}
                      </div>
                    </td>
                  </tr>`;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      `;
      bindProjectLinks(crossSlot);
    } catch (err) {
      crossSlot.innerHTML = `<div class="banner banner-red">加载跨项目实体关系失败：${esc(err?.message || String(err))}</div>`;
    }
  }

  async function loadProjectNetwork(pid) {
    if (!pid) {
      invSlot.innerHTML = `<div class="empty-state">暂无可展示的项目。</div>`;
      return;
    }
    selectedProjectId = Number(pid);
    state.entityGraphProjectId = selectedProjectId;
    if (projSelect && Number(projSelect.value) !== selectedProjectId) {
      projSelect.value = String(selectedProjectId);
    }
    invSlot.innerHTML = `<div class="muted" style="padding:10px 0;">正在加载项目实体图谱…</div>`;
    try {
      const net = await api(`/api/graph/projects/${selectedProjectId}/entities`);
      if (!document.body.contains(invSlot)) return;

      projSource.innerHTML = sourceBadge(net.source);
      const hlBanner = container.querySelector("#eg-highlight-banner");
      const activeHl = state.highlightedGraphPath || null;
      if (hlBanner) {
        if (activeHl) {
          const gpDesc = activeHl.summary || activeHl.title || activeHl.path_id || "AI 调查路径";
          const returnHash = state.graphReturnHash || "";
          hlBanner.innerHTML = `
            <div class="banner banner-blue" style="margin-bottom:10px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
              <span><strong>已高亮调查路径</strong>：${esc(gpDesc)}</span>
              <div style="display:flex;gap:6px;align-items:center;">
                ${returnHash ? `<button type="button" class="btn btn-secondary btn-xs" id="eg-return-source">返回原分析页</button>` : ""}
                <button type="button" class="btn btn-ghost btn-xs" id="eg-clear-hl">清除高亮</button>
              </div>
            </div>
          `;
          hlBanner.querySelector("#eg-return-source")?.addEventListener("click", () => {
            const targetHash = state.graphReturnHash;
            state.graphReturnHash = null;
            if (targetHash) window.location.hash = targetHash;
          });
          hlBanner.querySelector("#eg-clear-hl")?.addEventListener("click", () => {
            state.highlightedGraphPath = null;
            loadProjectNetwork(selectedProjectId);
          });
        } else {
          hlBanner.innerHTML = "";
        }
      }
      renderEntityNetworkChart("eg-network-chart", net, (raw) => {
        if (raw.entity_type === "RelatedProject" && raw.meta?.id) {
          loadProjectNetwork(raw.meta.id);
        } else if (raw.route_hash && raw.route_hash.startsWith("#/projects/")) {
          const parts = raw.route_hash.split("/");
          const targetPid = Number(parts[2] || selectedProjectId);
          const targetTab = parts[3] || "overview";
          switchView("detail", targetPid, { detailTab: targetTab, fromView: "analytics", fromLabel: "经营分析 · 实体网络" });
        }
      }, activeHl);

      invSlot.innerHTML = renderGroupedInventory(net, switchView, loadProjectNetwork);
      bindProjectLinks(invSlot);
      invSlot.querySelectorAll("[data-eg-jump-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          switchView("detail", selectedProjectId, {
            detailTab: btn.dataset.egJumpTab,
            fromView: "analytics",
            fromLabel: "经营分析 · 实体网络",
          });
        });
      });
    } catch (err) {
      invSlot.innerHTML = `<div class="banner banner-red">加载项目实体图谱失败：${esc(err?.message || String(err))}</div>`;
    }
  }

  function bindProjectLinks(root) {
    root.querySelectorAll("[data-eg-open-proj]").forEach((btn) => {
      btn.addEventListener("click", () => {
        switchView("detail", Number(btn.dataset.egOpenProj), {
          detailTab: "overview",
          fromView: "analytics",
          fromLabel: "经营分析 · 实体网络",
        });
      });
    });
    root.querySelectorAll("[data-eg-focus-proj]").forEach((btn) => {
      btn.addEventListener("click", () => {
        loadProjectNetwork(Number(btn.dataset.egFocusProj));
      });
    });
  }

  container.querySelectorAll("[data-eg-type]").forEach((btn) => {
    btn.addEventListener("click", () => {
      entityType = btn.dataset.egType || "";
      state.entityGraphFilterType = entityType;
      container.querySelectorAll("[data-eg-type]").forEach((b) => b.classList.toggle("active", b === btn));
      loadCrossEntities();
    });
  });

  const triggerSearch = () => {
    keyword = kwInput?.value || "";
    state.entityGraphKeyword = keyword;
    loadCrossEntities();
  };
  container.querySelector("#eg-search-btn")?.addEventListener("click", triggerSearch);
  kwInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") triggerSearch();
  });

  projSelect?.addEventListener("change", (e) => {
    loadProjectNetwork(Number(e.target.value));
  });

  await Promise.all([loadCrossEntities(), loadProjectNetwork(selectedProjectId)]);
}
