/** 关联诊断 — 单项目地铁线路图式因果链与抽屉详情 */

import { state } from "../../state.js?v=2.10.1";
import { alertBadge, esc, fmtMoney } from "../../api.js?v=2.5.0";
import { openVizDrawer } from "../../viz_drawer.js?v=3.1.0";
import { COLUMNS_SHORT, FIELDS, MONEY_FIELDS, TONES, bindProjectPills, projectPillHtml, sendPromptToAi } from "./shared.js?v=3.1.3";

function nodeFields(node) {
  return [
    [node.entity_type === "payment_node" ? "未收金额" : "金额", node.amount == null ? "" : fmtMoney(node.amount)],
    ...Object.entries(FIELDS).map(([key, label]) => {
      const value = node.meta?.[key];
      return [label, value == null || value === "" ? "" : MONEY_FIELDS.has(key) ? fmtMoney(value) : value];
    }),
    ["制度依据", node.policy_clause],
    ["核查责任", node.owner],
    ["核查动作", node.verify_action],
  ].filter(([, value]) => value !== "" && value != null);
}

function openNodeDrawer(page, node, nodeMap, edges) {
  if (!node) return;
  const toneInfo = TONES[node.tone] || TONES.gray;
  const fields = nodeFields(node);
  const related = edges.filter((e) => e.source === node.id || e.target === node.id);

  const bodyHtml = `
    ${node.fact ? `<div class="drawer-verdict" style="margin:0;">${esc(node.fact)}</div>` : ""}
    <dl style="display:grid;grid-template-columns:max-content minmax(0,1fr);gap:8px 14px;margin:0;font-size:13px;">
      ${fields.map(([k, v]) => `<dt class="muted" style="margin:0;">${esc(k)}</dt><dd style="margin:0;font-weight:500;">${esc(v)}</dd>`).join("")}
    </dl>
    ${
      related.length
        ? `<div class="sub-panel" style="margin:0;">
            <h4>上下游传导关系（${related.length} 条）</h4>
            <ul style="margin:0;padding-left:18px;font-size:12.5px;line-height:1.6;">
              ${related
                .map((e) => {
                  const isOut = e.source === node.id;
                  const other = nodeMap.get(isOut ? e.target : e.source);
                  return `<li>${isOut ? "影响 →" : "来自 ←"} <strong>${esc(other?.label || "")}</strong>（${esc(e.label)}）${e.note ? `<div class="muted">${esc(e.note)}</div>` : ""}</li>`;
                })
                .join("")}
            </ul>
          </div>`
        : ""
    }
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:4px;">
      ${node.meta?.attachment_name ? `<a class="btn btn-secondary btn-sm" href="/api/projects/${page.project_id}/evidences/${node.meta.evidence_id}/file" target="_blank" rel="noopener">预览原件</a>` : ""}
      <button type="button" class="btn btn-primary btn-sm" id="btn-drawer-ask-node">让 AI 帮我追问这个卡点</button>
    </div>
  `;

  openVizDrawer({
    title: node.label,
    subtitle: `${page.project_name} · 节点详情与制度依据`,
    badgeHtml: `<span class="badge ${toneInfo.badge}">${esc(node.status)}</span>`,
    bodyHtml,
    onBind: (body) => {
      body.querySelector("#btn-drawer-ask-node")?.addEventListener("click", () => {
        sendPromptToAi(`请分析项目「${page.project_name}」中「${node.label}」（${node.status}）的制度依据、下游影响和具体追问话术。`);
      });
    },
  });
}

function buildCausalPaths(connectedNodes, activeEdges, nodeMap) {
  const outEdges = new Map();
  const inCount = new Map();
  for (const n of connectedNodes) {
    outEdges.set(n.id, []);
    inCount.set(n.id, 0);
  }
  for (const e of activeEdges) {
    if (!nodeMap.has(e.source) || !nodeMap.has(e.target)) continue;
    outEdges.get(e.source)?.push(e);
    inCount.set(e.target, (inCount.get(e.target) || 0) + 1);
  }

  let starts = connectedNodes.filter((n) => (inCount.get(n.id) || 0) === 0 && (outEdges.get(n.id) || []).length > 0);
  if (!starts.length && activeEdges.length) {
    starts = [...connectedNodes].sort((a, b) => a.column - b.column).slice(0, 1);
  }

  const paths = [];
  const MAX_DEPTH = 5;

  function dfs(curId, pathNodes, pathEdges, visited) {
    const edgesFromHere = (outEdges.get(curId) || []).filter((e) => !visited.has(e.target));
    if (!edgesFromHere.length || pathNodes.length >= MAX_DEPTH) {
      if (pathEdges.length > 0) paths.push({ nodes: pathNodes, edges: pathEdges });
      return;
    }
    for (const edge of edgesFromHere) {
      const nextNode = nodeMap.get(edge.target);
      if (!nextNode) continue;
      const nextVisited = new Set(visited);
      nextVisited.add(edge.target);
      dfs(edge.target, [...pathNodes, nextNode], [...pathEdges, edge], nextVisited);
    }
  }

  for (const s of starts) dfs(s.id, [s], [], new Set([s.id]));

  paths.sort((a, b) => {
    const aActive = a.edges.some((e) => e.active) ? 1 : 0;
    const bActive = b.edges.some((e) => e.active) ? 1 : 0;
    if (bActive !== aActive) return bActive - aActive;
    const aRank = Math.max(...a.nodes.map((n) => TONES[n.tone]?.rank || 0));
    const bRank = Math.max(...b.nodes.map((n) => TONES[n.tone]?.rank || 0));
    if (bRank !== aRank) return bRank - aRank;
    const aAmt = Math.max(...a.nodes.map((n) => Number(n.amount || 0)));
    const bAmt = Math.max(...b.nodes.map((n) => Number(n.amount || 0)));
    return bAmt - aAmt;
  });

  return paths;
}

function stationRoleLabel(node) {
  if (node.entity_type === "invoice_stall") return "发票卡点";
  if (node.entity_type === "delivery_signal") return "交付信号";
  return COLUMNS_SHORT[(node.column || 1) - 1] || "节点";
}

function stationMetricText(node) {
  if (node.amount != null && !(node.tone === "green" && Number(node.amount) === 0)) {
    return fmtMoney(node.amount);
  }
  if (node.meta?.stalled_days > 0) return `停滞 ${node.meta.stalled_days} 天`;
  if (node.meta?.delay_days > 0) return `延期 ${node.meta.delay_days} 天`;
  return "";
}

function renderMetroLinesHtml(paths, selectedId) {
  return paths
    .map((path, idx) => {
      const isBlocked = path.edges.some((e) => e.active);
      const segments = path.nodes
        .map((node, nIdx) => {
          const tone = node.tone || "gray";
          const dotCls = (TONES[tone] || TONES.gray).dot;
          const metric = stationMetricText(node);
          const isSel = node.id === selectedId;
          const stationHtml = `
            <button type="button"
              class="metro-station tone-${esc(tone)} ${isSel ? "is-selected" : ""}"
              data-metro-node="${esc(node.id)}">
              <span class="metro-station-role">
                <span>${esc(stationRoleLabel(node))}</span>
                <span class="metro-dot ${dotCls}" title="${esc(node.status)}"></span>
              </span>
              <span class="metro-station-title" title="${esc(node.label)}">${esc(node.label)}</span>
              ${metric ? `<span class="metro-station-metric">${esc(metric)}</span>` : `<span class="metro-station-hint">${esc(node.status)}</span>`}
              <span class="metro-station-hint">点开看依据 ›</span>
            </button>
          `;
          if (nIdx >= path.edges.length) return stationHtml;
          const edge = path.edges[nIdx];
          const kindClass = edge.active ? "is-active" : edge.link_kind === "observed_association" ? "is-observed" : "is-normal";
          return `${stationHtml}
            <div class="metro-connector ${kindClass}" title="${esc(edge.note || edge.label)}">
              <span class="metro-connector-pill">${esc(edge.label)}</span>
              <span class="metro-connector-track" aria-hidden="true"></span>
            </div>`;
        })
        .join("");

      return `
        <div class="metro-line ${isBlocked ? "is-blocked" : ""}" aria-label="因果线路 ${idx + 1}">
          <span class="metro-line-tag">${isBlocked ? "红线阻塞" : "关注链路"}</span>
          ${segments}
        </div>
      `;
    })
    .join("");
}

function formatPlainFactSentence(c) {
  if (c.fact_a && c.fact_b) return `${c.fact_a}，${c.fact_b}。`;
  return c.confirmed_facts || "";
}

export function renderProjectSection(container, page, switchView, reloadView, showAllEdges = false) {
  const projectId = page.project_id;
  const { nodes, edges, summary } = page.graph;
  const nodeMap = new Map(nodes.map((node) => [node.id, node]));
  const riskEdges = edges.filter((edge) => {
    const srcTone = nodeMap.get(edge.source)?.tone;
    const dstTone = nodeMap.get(edge.target)?.tone;
    return (
      edge.active ||
      edge.link_kind === "observed_association" ||
      ["red", "amber"].includes(srcTone) ||
      ["red", "amber"].includes(dstTone)
    );
  });
  const activeEdges = showAllEdges ? edges : riskEdges;
  const connectedIds = new Set(activeEdges.flatMap((e) => [e.source, e.target]));
  const connectedNodes = nodes.filter((n) => connectedIds.has(n.id));
  const paths = buildCausalPaths(connectedNodes, activeEdges, nodeMap);

  const correlations = page.observed_correlations || [];
  const confirmed = correlations.filter((c) => c.certainty === "已确认阻塞");
  const pending = correlations.filter((c) => c.certainty === "待核实关联");
  const refs = correlations.filter((c) => c.certainty === "历史参考");
  const variance = summary.cost_variance;
  const crumb = state.impactBreadcrumb;

  const blockedPaths = paths.filter((p) => p.edges.some((e) => e.active));
  const blockerCount = Math.max(confirmed.length, blockedPaths.length);
  const defaultShowCount = blockedPaths.length > 3 ? Math.min(blockedPaths.length, 6) : 3;
  const primaryPaths = paths.slice(0, defaultShowCount);
  const extraPaths = paths.slice(defaultShowCount);

  container.innerHTML = `
    ${
      crumb
        ? `<div class="corr-breadcrumb-bar">
            <button type="button" class="btn btn-ghost btn-sm" id="btn-back-to-portfolio">← 返回「${esc(crumb.dimLabel)}」</button>
          </div>`
        : ""
    }

    <section class="card" style="margin-bottom:14px;">
      <div class="card-header" style="margin-bottom:12px;">
        <div class="corr-project-identity">
          ${alertBadge(page.overall_alert_level || "未评估")}
          <select id="impact-project-picker" class="project-picker-select" aria-label="切换项目">
            ${state.projectsCache
              .map(
                ({ project }) => `<option value="${project.id}" ${project.id === projectId ? "selected" : ""}>
              ${esc(project.project_code || "未编号")} · ${esc(project.name)}</option>`
              )
              .join("")}
          </select>
          <span class="help-tip" title="各卡片金额按不同风险口径单独测算，不可直接相加；截止日 ${esc(page.as_of_date)}">?</span>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <span class="muted" style="font-size:12px;">PM：${esc(page.project_manager || "-")}</span>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-impact-to-detail">查看项目详情</button>
        </div>
      </div>

      <div class="metro-summary-strip">
        <div class="metro-stat ${summary.affected_receivable > 0 ? "is-danger" : ""}">
          <span class="metro-stat-label">当前被卡住的回款</span>
          <span class="metro-stat-value ${summary.affected_receivable > 0 ? "text-red" : ""}">${fmtMoney(summary.affected_receivable)}</span>
          <span class="metro-stat-sub">${summary.affected_receivable > 0 ? "解决前置卡点才能收回" : "暂无被阻塞回款"}</span>
        </div>
        <div class="metro-stat ${blockerCount > 0 ? "is-danger" : pending.length > 0 ? "is-warn" : ""}">
          <span class="metro-stat-label">明确卡点</span>
          <span class="metro-stat-value ${blockerCount > 0 ? "text-red" : ""}">${blockerCount} 处</span>
          <span class="metro-stat-sub">${blockedPaths.length ? `图内 ${blockedPaths.length} 条红线阻塞` : (pending.length ? `另有 ${pending.length} 条待核实线索` : "无其他待核实线索")}</span>
        </div>
        <div class="metro-stat ${variance > 0 ? "is-warn" : ""}">
          <span class="metro-stat-label">预计成本偏差</span>
          <span class="metro-stat-value ${variance > 0 ? "text-red" : ""}">${variance == null ? "待补数" : (variance > 0 ? "+" : "") + fmtMoney(variance)}</span>
          <span class="metro-stat-sub">${variance == null ? "缺剩余成本估算" : variance > 0 ? "按目前节奏将超预算" : "目前在预算控制内"}</span>
        </div>
      </div>

      <div class="card-header" style="margin:6px 0 10px;">
        <div>
          <h3 style="margin:0;font-size:15px;">卡点因果线路图</h3>
          <p class="muted" style="margin:2px 0 0;font-size:12px;">从左到右看「原因 → 卡在哪个环节 → 影响多少钱」，点击任意站点查看条款和追问话术</p>
        </div>
        <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--muted);cursor:pointer;">
          <input type="checkbox" id="chk-show-all-edges" ${showAllEdges ? "checked" : ""} />
          <span>显示正常路径（${edges.length}）</span>
        </label>
      </div>

      ${
        paths.length
          ? `<div class="metro-board" id="metro-board">
              ${renderMetroLinesHtml(primaryPaths, null)}
            </div>
            ${
              extraPaths.length
                ? `<details class="compact-disclosure" style="margin-top:10px;">
                    <summary class="muted" style="font-size:12.5px;">展开其余 ${extraPaths.length} 条因果路径</summary>
                    <div class="metro-board" id="metro-board-extra" style="margin-top:10px;">
                      ${renderMetroLinesHtml(extraPaths, null)}
                    </div>
                  </details>`
                : ""
            }`
          : `<div class="corr-clear-strip">✓ 当前项目没有卡住的风险传导链${edges.length ? "（勾选右上角可看正常合同路径）" : ""}。</div>`
      }
    </section>

    ${
      confirmed.length
        ? `<section class="card" style="margin-bottom:14px;">
            <div class="card-header" style="margin-bottom:10px;">
              <h3 style="margin:0;font-size:15px;">当下最该先办的 ${confirmed.length} 件事</h3>
              <span class="badge badge-红">已有合同/制度依据</span>
            </div>
            <div class="corr-tier-list">
              ${confirmed
                .map((c, i) => `
                  <article class="corr-blocker-card">
                    <div class="corr-item-head">
                      <div class="corr-item-tags">
                        <strong>${i + 1}. ${esc(c.pattern)}</strong>
                        ${c.impact_label ? `<span class="corr-impact-chip">${esc(c.impact_label)}</span>` : ""}
                      </div>
                      <button type="button" class="btn btn-secondary btn-sm" data-open-corr-drawer="${correlations.indexOf(c)}">看依据 / 追问</button>
                    </div>
                    <div class="corr-action-line">
                      <span><strong>马上做：</strong>${esc(c.verify_direction)}</span>
                      <span class="muted">找谁：${esc(c.owner || "-")}</span>
                    </div>
                  </article>
                `)
                .join("")}
            </div>
          </section>`
        : ""
    }

    ${
      pending.length
        ? `<details class="corr-ref-section">
            <summary>待人工核实的线索（${pending.length} 条，系统提示可能有关联）</summary>
            <div class="corr-ref-body corr-tier-list">
              ${pending
                .map(
                  (c) => `
                  <div class="corr-ref-row" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
                    <div style="min-width:0;flex:1;">
                      <strong>${esc(c.pattern)}</strong>
                      <p class="corr-ref-note" style="margin-top:3px;">${esc(formatPlainFactSentence(c))}</p>
                    </div>
                    <button type="button" class="btn btn-ghost btn-sm" data-open-corr-drawer="${correlations.indexOf(c)}">核查要点 ›</button>
                  </div>
                `
                )
                .join("")}
            </div>
          </details>`
        : ""
    }

    ${
      page.impact_chains.length
        ? `<details class="corr-ref-section">
            <summary>合同付款前置明细（${page.impact_chains.length} 条）</summary>
            <div class="corr-ref-body">
              ${page.impact_chains
                .map(
                  (chain) => `
                  <article class="impact-chain-card">
                    <strong>${esc(chain.trigger)}</strong> · <span class="badge ${chain.blocked ? "badge-红" : "badge-黄"}">${chain.blocked ? "阻塞" : "待核实"}</span>
                    <ol style="padding-left:20px;margin:6px 0 0;font-size:12.5px;">${chain.steps.map((item) => `<li>${esc(item)}</li>`).join("")}</ol>
                  </article>
                `
                )
                .join("")}
            </div>
          </details>`
        : ""
    }

    ${
      refs.length
        ? refs
            .map((c) => {
              const rels = c.related_projects || [];
              if (!rels.length) return "";
              return `<details class="corr-ref-section">
                <summary>历史相似项目参考（${rels.length} 个）</summary>
                <div class="corr-ref-body corr-ref-list">
                  ${rels
                    .map(
                      (rp) => `
                      <div class="corr-ref-row">
                        <div class="corr-ref-head">
                          <span class="badge ${rp.outcome_type === "反面教训" ? "badge-红" : "badge-蓝"}">${esc(rp.outcome_type)}</span>
                          ${projectPillHtml(rp, `相似度 ${rp.similarity_score}分`)}
                        </div>
                        <p class="corr-ref-note">${esc(rp.retrospective_notes || `${rp.overall_alert_level}灯`)}</p>
                      </div>
                    `
                    )
                    .join("")}
                </div>
              </details>`;
            })
            .join("")
        : ""
    }
  `;

  bindProjectPills(container, reloadView);

  container.querySelectorAll("[data-metro-node]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nodeId = btn.dataset.metroNode;
      container.querySelectorAll("[data-metro-node]").forEach((el) => {
        el.classList.toggle("is-selected", el.dataset.metroNode === nodeId);
      });
      openNodeDrawer(page, nodeMap.get(nodeId), nodeMap, activeEdges);
    });
  });

  container.querySelectorAll("[data-open-corr-drawer]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const item = correlations[Number(btn.dataset.openCorrDrawer)];
      if (!item) return;
      openVizDrawer({
        title: item.pattern,
        subtitle: `${page.project_name} · ${item.category || "卡点核查"}`,
        badgeHtml: `<span class="badge ${item.certainty === "已确认阻塞" ? "badge-红" : "badge-黄"}">${esc(item.certainty)}</span>`,
        bodyHtml: `
          <div class="drawer-verdict" style="margin:0;">${esc(formatPlainFactSentence(item))}</div>
          ${item.hypothesis_to_verify ? `<div class="sub-panel" style="margin:0;"><h4>需要核对什么</h4><p style="margin:0;font-size:13px;">${esc(item.hypothesis_to_verify)}</p></div>` : ""}
          <dl style="display:grid;grid-template-columns:max-content minmax(0,1fr);gap:8px 14px;margin:0;font-size:13px;">
            <dt class="muted" style="margin:0;">建议动作</dt><dd style="margin:0;font-weight:600;">${esc(item.verify_direction || "—")}</dd>
            <dt class="muted" style="margin:0;">责任人</dt><dd style="margin:0;">${esc(item.owner || "—")}</dd>
            <dt class="muted" style="margin:0;">制度条款</dt><dd style="margin:0;">${esc(item.policy_clause || "《销售项目管理办法》")}</dd>
          </dl>
          <button type="button" class="btn btn-primary btn-sm" id="btn-drawer-ask-corr">让 AI 生成追问清单</button>
        `,
        onBind: (body) => {
          body.querySelector("#btn-drawer-ask-corr")?.addEventListener("click", () => {
            sendPromptToAi(`针对项目「${page.project_name}」的「${item.pattern}」：${item.confirmed_facts} 请给我 3 条简洁的核查清单和催办话术。`);
          });
        },
      });
    });
  });

  container.querySelector("#btn-back-to-portfolio")?.addEventListener("click", async () => {
    const saved = state.impactBreadcrumb;
    state.impactTab = "portfolio";
    if (saved?.dim) {
      state.impactPortfolioDim = saved.dim;
      state.impactPortfolioDimPinned = true;
    }
    state.impactBreadcrumb = null;
    await reloadView();
    if (saved?.scrollY) window.scrollTo(0, saved.scrollY);
  });

  container.querySelector("#impact-project-picker")?.addEventListener("change", (e) => {
    state.selectedProjectId = Number(e.target.value);
    state.impactTab = "project";
    reloadView();
  });
  container.querySelector("#btn-impact-to-detail")?.addEventListener("click", () => switchView("detail", projectId));
  container.querySelector("#chk-show-all-edges")?.addEventListener("change", (e) => {
    renderProjectSection(container, page, switchView, reloadView, e.target.checked);
  });
}
