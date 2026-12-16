/** 单项目专属宽屏「AI 深度分析」工作台（默认深度调查模式：结合确定性核算口径、台账下钻与关系追溯） */

import { state } from "../../state.js?v=5.3.0";
import { api, alertBadge, esc, fmtMoney, renderTokenUsageHtml, toast } from "../../api.js?v=5.3.0";
import { renderMarkdown } from "../../markdown.js?v=5.3.0";
import { initChart } from "../../charts/base.js?v=5.3.0";

const TOOL_LABELS = {
  get_semantic_catalog: "业务语义与数据字典",
  calculate_project_metrics: "确定性口径核算引擎",
  query_sql_readonly: "台账明细下钻",
  query_cypher_readonly: "跨项目关联追溯",
  get_source_evidence: "原始单据与凭据溯源",
  search_policy: "管理制度条款检索",
  render_analysis: "结构化图表与路径渲染",
  deterministic_rules: "规则口径核算",
};

const GRAPH_TOOLS = new Set(["query_cypher_readonly"]);

// 按项目 ID 缓存会话，切换项目页签（如去经营账/流程图核对）回来不丢失报告与审计轨
const projectSessions = new Map();

function getSession(projectId) {
  let s = projectSessions.get(projectId);
  if (!s) {
    s = {
      mode: "investigate",
      history: [], // 发给后端的多轮对话历史
      entries: [], // 前端渲染条目：{ id, role, userText, mode, badgeText, badgeCls, metaText, steps, reasoning, content, toolTags, error }
      audits: [], // 本项目会话执行过的工具/SQL/Cypher 审计清单
      activeAbort: null,
      investigationId: "",
      busy: false,
    };
    projectSessions.set(projectId, s);
  }
  return s;
}

function buildProjectTemplates(p) {
  const name = p.name || "本项目";
  return [
    {
      group: "经营与成本",
      items: [
        {
          title: "成本超支与毛利偏低深挖",
          desc: "逐层排查成本分项、人工工时、外协与变更基线",
          prompt: `深度调查「${name}」为何成本变化或毛利偏低？请核对确定性核算指标，并顺着成本明细流水、人工工时、外协采购与目标成本基线变更逐层深挖根因，给出责任人与可执行止损措施。`,
        },
        {
          title: "业财差异与滞留存货核对",
          desc: "对照项目业务账与财务入账、未核销发票及存货",
          prompt: `核查「${name}」业务口径与财务入账口径的差异，排查未入账成本、待核销发票、长期未确权存货及近三个月成本与回款是否匹配。`,
        },
      ],
    },
    {
      group: "回款与风险",
      items: [
        {
          title: "回款滞后与逾期穿透排查",
          desc: "联动付款节点、开票状态、验收里程碑与分包借款",
          prompt: `深度排查「${name}」回款滞后与逾期的真实原因：核查所有付款节点、逾期账龄、开票与验收里程碑衔接情况，以及是否存在分包借款超期风险。`,
        },
        {
          title: "预算调整是否掩盖超支",
          desc: "比对原始基线 v1 与历次变更审批依据",
          prompt: `核查「${name}」是否存在通过调高目标成本基线掩盖真实超支的情况，对比原始基线 v1 与当前基线差异，并核验变更审批凭据是否合规。`,
        },
      ],
    },
    {
      group: "图谱多跳与流程追溯",
      items: [
        {
          title: "沿流程骨架多跳追溯卡点与制度",
          desc: "追溯前置缺失凭据、触发条款与下游影响",
          prompt: `请使用图谱多跳查询（query_cypher_readonly）结合原始凭据，沿流程骨架追溯「${name}」当前卡点的上游缺失动作、触发的制度条款与下游阻塞影响。`,
        },
        {
          title: "跨项目实体关联风险排查",
          desc: "多跳排查同甲方、同供应商、核心员工跨项目风险传导",
          prompt: `请使用图谱多跳查询（query_cypher_readonly）排查「${name}」关联的甲方客户、外协供应商、项目经理与核心投入员工，是否同时牵涉公司其他红橙高风险或逾期项目，分析潜在风险传导。`,
        },
      ],
    },
  ];
}

function bindInternalLinks(container, switchView) {
  container.querySelectorAll(".md-internal-link").forEach((a) => {
    a.addEventListener("click", (e) => {
      const href = a.getAttribute("href");
      if (href && href.startsWith("#/")) {
        e.preventDefault();
        window.location.hash = href;
      }
    });
  });
  container.querySelectorAll("[data-jump-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = btn.dataset.jumpTab;
      if (tab && typeof switchView === "function") {
        switchView("detail", Number(btn.dataset.jumpPid), { detailTab: tab, preserveReturn: true });
      }
    });
  });
}

function renderAuditList(container, audits) {
  if (!container) return;
  if (!audits.length) {
    container.innerHTML = `<div class="muted" style="font-size:12px; padding:6px 0;">发起调查后，查询步骤与底层核验语句会汇总在这里，支持按需展开审计。</div>`;
    return;
  }
  container.innerHTML = audits
    .slice()
    .reverse()
    .map((a, idx) => {
      const label = TOOL_LABELS[a.tool] || a.tool;
      const isGraph = GRAPH_TOOLS.has(a.tool);
      const statusCls = a.status === "running" ? "is-running" : a.ok === false ? "is-warn" : "is-ok";
      const icon = a.status === "running" ? "…" : a.ok === false ? "!" : "✓";
      const ms = typeof a.elapsed_ms === "number" ? ` · ${a.elapsed_ms}ms` : "";
      const code = a.queryCode || "";
      return `
        <div class="pa-audit-item ${statusCls}">
          <div class="pa-audit-head">
            <span class="pa-audit-icon">${icon}</span>
            <span class="pa-audit-tool ${isGraph ? "is-graph" : ""}">${esc(label)}</span>
            <span class="muted" style="font-size:11px; margin-left:auto;">#${audits.length - idx}${ms}</span>
          </div>
          <div class="pa-audit-summary">${esc(a.summary || a.reason || "执行中...")}</div>
          ${
            code
              ? `<details class="pa-audit-code"><summary>查看只读查询语句</summary><pre>${esc(code)}</pre></details>`
              : ""
          }
        </div>
      `;
    })
    .join("");
}

function renderEntryHtml(entry) {
  if (entry.role === "user") {
    return `
      <div class="pa-msg pa-msg-user">
        <div class="pa-msg-user-bubble">${esc(entry.userText)}</div>
      </div>
    `;
  }

  const stepsHtml = (entry.steps || [])
    .map((st) => {
      const cls = st.status === "running" ? "is-running" : st.ok === false ? "is-warn" : st.status === "err" ? "is-err" : "is-ok";
      const icon = st.status === "running" ? "…" : st.status === "err" ? "✕" : st.ok === false ? "!" : "✓";
      const auditHtml = st.queryCode
        ? `<details class="ai-inv-audit"><summary>查看只读查询语句</summary><pre>${esc(st.queryCode)}</pre></details>`
        : "";
      return `
        <div class="ai-inv-step ${cls}">
          <div class="ai-inv-step-line">
            <span class="ai-inv-icon">${icon}</span>
            <span class="ai-inv-text">${esc(st.text)}</span>
          </div>
          ${auditHtml}
        </div>
      `;
    })
    .join("");

  const toolTagsHtml = (entry.toolTags || []).length
    ? `<div class="ai-tool-tags">${entry.toolTags
        .map((t) => {
          const label = TOOL_LABELS[t] || t;
          const isGraph = GRAPH_TOOLS.has(t);
          return `<span class="ai-tool-tag"${isGraph ? ' style="border-color:#1677ff; color:#0958d9; font-weight:600;"' : ""}>${isGraph ? "图谱：" : "原语："}${esc(label)}</span>`;
        })
        .join("")}</div>`
    : "";

  const offlineNoticeHtml = entry.offlineNotice
    ? `<div class="banner banner-orange" style="margin:6px 0;">${esc(entry.offlineNotice)}</div>`
    : "";

  const reasoningHtml = entry.reasoning
    ? `<details class="ai-reasoning" style="margin:6px 0;"><summary>查看模型思考过程</summary><div class="ai-reasoning-text">${esc(entry.reasoning)}</div></details>`
    : "";

  const errorHtml = entry.error
    ? `<div class="banner banner-red" style="margin:6px 0 0;"><div><strong>分析执行失败</strong>：${esc(entry.error)}</div></div>`
    : "";

  const bodyHtml = entry.content
    ? `<div class="md-body pa-md-body">${renderMarkdown(entry.content)}</div>`
    : entry.loadingText
      ? `<div class="muted" style="font-size:12.5px; padding:4px 0;">${esc(entry.loadingText)}</div>`
      : "";

  const chartsHtml = (entry.charts || []).length
    ? `<div class="pa-charts-grid" style="margin-top:10px;">${entry.charts
        .map((_, idx) => `<div id="pa-chart-${entry.id}-${idx}" style="width:100%;height:260px;margin-top:8px;"></div>`)
        .join("")}</div>`
    : "";

  let verifyHtml = "";
  if (entry.verification && entry.verification.status) {
    const v = entry.verification;
    const stLabel =
      v.status === "verified"
        ? "后端已核验"
        : v.status === "conflict"
          ? "存在证据冲突"
          : "部分结论已降级为待核实";
    const stCls = v.status === "verified" ? "badge-ok" : v.status === "conflict" ? "badge-红" : "badge-橙";
    const reasons = (v.downgrade_reasons || []).map((r) => `<li>${esc(r)}</li>`).join("");
    const evMap = new Map((entry.evidenceIndex || []).map((e) => [String(e.evidence_id || ""), e]));
    const findings = (v.findings || [])
      .map((f) => {
        const evIds = Array.isArray(f.evidence_ids) ? f.evidence_ids : [];
        const evRows = evIds
          .map((eid) => {
            const hitEv = evMap.get(String(eid));
            return hitEv
              ? `<li><strong>[${esc(eid)}]</strong> ${esc(hitEv.summary || hitEv.tool || "台账证据")}</li>`
              : `<li><strong>[${esc(eid)}]</strong> 见本次调查审计清单</li>`;
          })
          .join("");
        return `
        <div class="pa-finding-card" style="border:1px solid var(--border, #e5e7eb);border-radius:6px;padding:8px 10px;margin-top:6px;background:#fafbfc;">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <span class="badge badge-status">${esc(f.finding_id || "F")}</span>
            <strong style="font-size:12.5px;">${esc(f.title || "")}</strong>
            <span class="muted" style="font-size:11px;margin-left:auto;">可信度：${esc(f.confidence_level || "待核实")}</span>
          </div>
          ${f.claim ? `<div style="font-size:12px;margin-top:4px;color:#334155;">${esc(f.claim)}</div>` : ""}
          <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-ghost btn-xs" data-followup-finding="${esc(f.finding_id || "")}" data-entry-id="${entry.id}">针对此发现追问</button>
            <button type="button" class="btn btn-ghost btn-xs" data-toggle-evidence="${esc(f.finding_id || "")}" data-entry-id="${entry.id}">查看证据 (${evIds.length})</button>
            ${(entry.graphPaths || []).length ? `<button type="button" class="btn btn-ghost btn-xs" data-view-graph="${entry.id}" data-finding-id="${esc(f.finding_id || "")}">查看路径</button>` : ""}
          </div>
          <div class="pa-finding-ev hidden" data-ev-box="${entry.id}:${esc(f.finding_id || "")}" style="margin-top:6px;padding:6px 8px;background:#fff;border:1px solid #e5e7eb;border-radius:4px;font-size:11.5px;">
            ${evRows ? `<ul style="margin:0 0 0 16px;">${evRows}</ul>` : `<span class="muted">该条发现未关联显式证据编号，已降级为待核实。</span>`}
          </div>
        </div>
      `;
      })
      .join("");
    verifyHtml = `
      <div class="pa-verify-box" style="margin-top:10px;padding-top:8px;border-top:1px dashed var(--border, #e5e7eb);">
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
          <span class="badge ${stCls}">${stLabel}</span>
          <span class="muted" style="font-size:11.5px;">证据 ${v.evidence_count || 0} 条 · 图谱路径 ${v.graph_path_count || 0} 条</span>
        </div>
        ${reasons ? `<ul style="margin:4px 0 0 16px;font-size:11.5px;color:#b45309;">${reasons}</ul>` : ""}
        ${
          findings
            ? `<details class="pa-evidence-drawer" style="margin-top:6px;">
                <summary style="cursor:pointer;font-size:12px;color:#475569;user-select:none;">展开证据核验与逐条追问（${(v.findings || []).length} 条）</summary>
                <div style="margin-top:4px;">${findings}</div>
              </details>`
            : ""
        }
      </div>
    `;
  }

  const actionsHtml =
    entry.content && entry.mode === "investigate"
      ? `<div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="btn btn-secondary btn-xs" data-save-report="${entry.id}" ${entry.savedReportId ? "disabled" : ""}>${entry.savedReportId ? `已保存（${esc(entry.savedReportKey || "")}）` : "保存为报告"}</button>
          ${entry.savedReportId ? `<a class="btn btn-ghost btn-xs" href="/api/ai/reports/${entry.savedReportId}/export?fmt=markdown" target="_blank" rel="noopener">导出 Markdown</a>` : ""}
          ${(entry.graphPaths || []).length ? `<button type="button" class="btn btn-ghost btn-xs" data-view-graph="${entry.id}">在图谱中查看路径</button>` : ""}
        </div>`
      : "";

  const tokenFooterHtml = renderTokenUsageHtml(entry.usage, {
    mode: entry.backendMode || "",
    latencyMs: entry.latencyMs || 0,
    rounds: entry.roundsUsed || 0,
  });

  return `
    <article class="pa-msg pa-msg-bot" data-entry-id="${entry.id}">
      <div class="pa-bot-head">
        <span class="badge ${entry.badgeCls || "badge-蓝"}">${esc(entry.badgeText || "分析中...")}</span>
        ${entry.metaText ? `<span class="muted" style="font-size:12px;">${esc(entry.metaText)}</span>` : ""}
        ${
          entry.content
            ? `<button type="button" class="btn btn-ghost btn-xs pa-copy-entry" data-copy-entry="${entry.id}" style="margin-left:auto;">复制结论</button>`
            : ""
        }
      </div>
      ${offlineNoticeHtml}
      ${toolTagsHtml}
      ${stepsHtml ? `<div class="ai-inv-timeline">${stepsHtml}</div>` : ""}
      ${reasoningHtml}
      ${bodyHtml}
      ${chartsHtml}
      ${verifyHtml}
      ${actionsHtml}
      ${
        entry.usageStats && entry.usageStats.llm_calls !== undefined
          ? `<div class="muted" style="margin-top:8px;padding-top:6px;border-top:1px solid var(--border, #e5e7eb);font-size:11.5px;">已用 Token 数量：<strong>${esc(String(entry.usageStats.total_tokens ?? entry.usageStats.known_total_tokens ?? "未知"))}</strong>（输入 ${esc(String(entry.usageStats.prompt_tokens ?? "未知"))} / 输出 ${esc(String(entry.usageStats.completion_tokens ?? "未知"))}） · 模型调用 ${entry.usageStats.llm_calls} 次</div>`
          : tokenFooterHtml
      }
      ${errorHtml}
    </article>
  `;
}

export function renderAiAnalysisTab(container, detail, switchView) {
  if (!container || !detail?.project) return;
  const p = detail.project;
  const m = detail.metrics || {};
  const session = getSession(p.id);
  const templates = buildProjectTemplates(p);

  const marginVal = m.estimated_margin_reliable && m.estimated_margin_rate != null ? `${m.estimated_margin_rate}%` : "待评估";
  const overdueVal = m.receivable?.assessment_status === "data_missing" ? "数据不足" : fmtMoney(m.receivable?.total_overdue_amount ?? 0);
  const contractVal = m.has_contract ? fmtMoney(m.contract_amount) : "待补合同额";

  container.innerHTML = `
    <div class="pa-shell">
      <!-- 左侧：项目锁定上下文 + 专题调查模板 + SQL/Cypher 审计轨 -->
      <aside class="pa-sidebar">
        <section class="pa-card">
          <div class="pa-card-head">
            <span>当前分析对象</span>
            ${alertBadge(m.overall_alert_level)}
          </div>
          <div class="pa-proj-title">${esc(p.name)}</div>
          <div class="muted" style="font-size:11.5px; margin-top:2px;">${esc(p.project_code || "待编号")} · ${esc(p.customer_name || "—")} · ${esc(p.project_manager || "—")}</div>
          <div class="pa-kpi-mini">
            <div><span class="muted">合同额</span><strong class="num">${contractVal}</strong></div>
            <div><span class="muted">预计毛利率</span><strong class="num ${m.margin_alert ? "text-orange" : ""}">${marginVal}</strong></div>
            <div><span class="muted">逾期回款</span><strong class="num ${(m.receivable?.total_overdue_amount || 0) > 0 ? "text-red" : ""}">${overdueVal}</strong></div>
          </div>
          <div class="pa-quick-jumps">
            <button type="button" class="btn btn-ghost btn-xs" data-jump-tab="ledger" data-jump-pid="${p.id}">对照经营账</button>
            <button type="button" class="btn btn-ghost btn-xs" data-jump-tab="process" data-jump-pid="${p.id}">对照流程图</button>
            <button type="button" class="btn btn-ghost btn-xs" data-jump-tab="issues" data-jump-pid="${p.id}">对照问题单</button>
          </div>
        </section>

        <section class="pa-card">
          <div class="pa-card-head"><span>专题调查模板（点击即查）</span></div>
          <div class="pa-template-groups">
            ${templates
              .map(
                (g) => `
                <div class="pa-tpl-group">
                  <div class="pa-tpl-group-title">${esc(g.group)}</div>
                  ${g.items
                    .map(
                      (it) => `
                      <button type="button" class="pa-tpl-btn" data-pa-prompt="${esc(it.prompt)}">
                        <span class="pa-tpl-title">${esc(it.title)}</span>
                        <span class="pa-tpl-desc">${esc(it.desc)}</span>
                      </button>
                    `
                    )
                    .join("")}
                </div>
              `
              )
              .join("")}
          </div>
        </section>

        <section class="pa-card pa-audit-card">
          <div class="pa-card-head">
            <span>本次证据与查询审计</span>
            <span class="count-badge" id="pa-audit-count">${session.audits.length}</span>
          </div>
          <div id="pa-audit-list" class="pa-audit-list"></div>
        </section>
      </aside>

      <!-- 右侧：宽屏主分析工作区 -->
      <section class="pa-main">
        <header class="pa-main-header">
          <div class="pa-mode-wrap">
            <div class="seg-tabs" role="tablist" aria-label="单项目分析模式">
              <button type="button" class="seg-tab ${session.mode === "investigate" ? "active" : ""}" data-pa-mode="investigate" aria-pressed="${session.mode === "investigate"}">深度调查（多步交叉核验）</button>
              <button type="button" class="seg-tab ${session.mode === "standard" ? "active" : ""}" data-pa-mode="standard" aria-pressed="${session.mode === "standard"}">快速问数</button>
            </div>
            <span class="muted pa-mode-hint" id="pa-mode-hint"></span>
          </div>
          <div class="pa-main-actions">
            <button type="button" class="btn btn-danger btn-sm ${session.busy && session.activeAbort ? "" : "hidden"}" id="pa-btn-stop">停止调查</button>
            <button type="button" class="btn btn-secondary btn-sm" id="pa-btn-copy-last">复制最新报告</button>
            <button type="button" class="btn btn-ghost btn-sm" id="pa-btn-clear">清空记录</button>
          </div>
        </header>

        <div id="pa-messages" class="pa-messages"></div>

        <form id="pa-form" class="pa-input-bar">
          <textarea id="pa-input" rows="2" placeholder="围绕「${esc(p.name)}」直接提问，例如：排查本项目成本超支与回款逾期的根因，并核查关联供应商和核心人员是否涉及其他高风险项目（Enter 发送，Shift+Enter 换行）"></textarea>
          <button type="submit" class="btn btn-primary" id="pa-btn-send" ${session.busy ? "disabled" : ""}>开始分析</button>
        </form>
      </section>
    </div>
  `;

  const msgBox = container.querySelector("#pa-messages");
  const auditListEl = container.querySelector("#pa-audit-list");
  const auditCountEl = container.querySelector("#pa-audit-count");
  const modeHintEl = container.querySelector("#pa-mode-hint");
  const stopBtn = container.querySelector("#pa-btn-stop");
  const clearBtn = container.querySelector("#pa-btn-clear");
  const copyLastBtn = container.querySelector("#pa-btn-copy-last");
  const form = container.querySelector("#pa-form");
  const input = container.querySelector("#pa-input");
  const sendBtn = container.querySelector("#pa-btn-send");

  const syncModeHint = () => {
    if (!modeHintEl) return;
    modeHintEl.textContent =
      session.mode === "investigate"
        ? "已锁定当前项目上下文 · 结论自动关联台账与制度依据"
        : "已锁定当前项目上下文 · 快速返回确定性口径指标";
  };

  const syncBusyUi = () => {
    if (!container.isConnected) return;
    sendBtn.disabled = session.busy;
    stopBtn.classList.toggle("hidden", !(session.busy && session.activeAbort));
  };

  const renderAllMessages = (scrollToBottom = true) => {
    if (!container.isConnected) return;
    if (!session.entries.length) {
      msgBox.innerHTML = `
        <div class="pa-welcome">
          <h3>单项目 AI 深度分析</h3>
          <p class="muted">已锁定 <strong>${esc(p.project_code || "待编号")} · ${esc(p.name)}</strong>。点击左侧专题模板或直接输入问题，结论将关联确定性指标与原始凭据。</p>
        </div>
      `;
    } else {
      msgBox.innerHTML = session.entries.map(renderEntryHtml).join("");
      bindInternalLinks(msgBox, switchView);
      session.entries.forEach((entry) => {
        (entry.charts || []).forEach((ch, idx) => {
          const domId = `pa-chart-${entry.id}-${idx}`;
          if (ch?.echarts_option && document.getElementById(domId)) {
            initChart(domId, ch.echarts_option);
          }
        });
      });
      msgBox.querySelectorAll("[data-copy-entry]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const hit = session.entries.find((e) => String(e.id) === btn.dataset.copyEntry);
          if (!hit?.content) return;
          try {
            await navigator.clipboard.writeText(hit.content);
            toast("分析结论已复制到剪贴板");
          } catch {
            toast("复制失败，请手动选中复制", "err");
          }
        });
      });
      msgBox.querySelectorAll("[data-save-report]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const hit = session.entries.find((e) => String(e.id) === btn.dataset.saveReport);
          if (!hit || hit.savedReportId) return;
          btn.disabled = true;
          try {
            const saved = await api("/api/ai/reports", {
              method: "POST",
              body: JSON.stringify({
                title: `${p.name} · ${(hit.question || "深度分析").slice(0, 45)}`,
                question: hit.question || "",
                project_id: p.id,
                data_revision: hit.sourceRevision || 0,
                source_fingerprint: hit.sourceFingerprint || "",
                mode: hit.backendMode || "llm",
                model: hit.model || "",
                early_stop_reason: hit.earlyStopReason || "",
                markdown_content: hit.content,
                verification: hit.verification || {},
                charts: hit.charts || [],
                graph_paths: hit.graphPaths || [],
                round_logs: hit.roundLogs || [],
                evidence_index: hit.evidenceIndex || [],
                usage_stats: hit.usageStats || {},
                scope_preflight: hit.scopePreflight || {},
              }),
            });
            hit.savedReportId = saved.id;
            hit.savedReportKey = saved.report_key;
            toast(`报告已保存（${saved.report_key}）`);
            renderAllMessages(false);
          } catch (err) {
            toast(`保存失败：${err.message}`, "err");
            btn.disabled = false;
          }
        });
      });
      msgBox.querySelectorAll("[data-toggle-evidence]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const key = `${btn.dataset.entryId}:${btn.dataset.toggleEvidence}`;
          const box = msgBox.querySelector(`[data-ev-box="${CSS.escape(key)}"]`);
          if (box) box.classList.toggle("hidden");
        });
      });
      msgBox.querySelectorAll("[data-view-graph]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const hit = session.entries.find((e) => String(e.id) === btn.dataset.viewGraph);
          if (!hit) return;
          state.highlightedGraphPath = (hit.graphPaths || [])[0] || null;
          state.entityGraphProjectId = p.id;
          if (typeof switchView === "function") {
            switchView("graph", null, {
              fromView: "detail",
              fromProjectId: p.id,
              fromDetailTab: "ai_analysis",
              fromLabel: `「${p.name}」`,
            });
          } else {
            state.graphReturnHash = window.location.hash;
            window.location.hash = "#/graph";
          }
        });
      });
      msgBox.querySelectorAll("[data-followup-finding]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          if (session.busy) return;
          const hit = session.entries.find((e) => String(e.id) === btn.dataset.entryId);
          const fid = btn.dataset.followupFinding;
          if (!hit) return;
          const finding = (hit.verification?.findings || []).find((f) => String(f.finding_id) === String(fid));
          const promptText = finding
            ? `针对发现 [${fid}]「${finding.title}」继续深挖根因并核验原始凭据：${finding.claim || ""}`
            : `针对发现 [${fid}] 继续深挖`;
          if (hit.savedReportId) {
            session.busy = true;
            syncBusyUi();
            session.entries.push({ id: Date.now() + Math.random(), role: "user", userText: promptText });
            const botEntry = {
              id: Date.now() + Math.random(),
              role: "bot",
              mode: "investigate",
              question: promptText,
              badgeText: "基于已存报告追问中...",
              badgeCls: "badge-蓝",
              metaText: `父报告 #${hit.savedReportId}`,
              steps: [],
              reasoning: "",
              content: "",
              toolTags: [],
              charts: [],
              graphPaths: [],
              roundLogs: [],
              evidenceIndex: [],
              verification: null,
              loadingText: "正在基于原报告上下文与最新台账执行深度追问...",
              error: "",
            };
            session.entries.push(botEntry);
            renderAllMessages();
            try {
              const reqId = `fu-${hit.savedReportId}-${fid}-${Date.now()}`;
              const res = await api(`/api/ai/reports/${hit.savedReportId}/followup`, {
                method: "POST",
                body: JSON.stringify({ question: promptText, finding_id: fid, request_id: reqId }),
              });
              if (res.data_drifted_from_parent) {
                toast("提示：底层台账已更新，本次追问已按最新数据重新核验", "info");
              }
              botEntry.loadingText = "";
              botEntry.backendMode = res.mode || "llm";
              botEntry.badgeText = res.mode === "deterministic_rules" ? "规则口径核算" : "深度追问";
              botEntry.badgeCls = res.mode === "deterministic_rules" ? "badge-蓝" : "badge-ok";
              botEntry.content = res.content || "";
              botEntry.reasoning = res.reasoning_content || "";
              botEntry.usage = res.usage || null;
              botEntry.latencyMs = res.latency_ms || 0;
              botEntry.roundsUsed = res.rounds_used || 0;
              botEntry.verification = res.verification || null;
              botEntry.charts = res.charts || [];
              botEntry.graphPaths = res.graph_paths || [];
              botEntry.roundLogs = res.round_logs || [];
              botEntry.evidenceIndex = res.evidence_index || [];
              botEntry.sourceRevision = res.source_revision || 0;
              botEntry.sourceFingerprint = res.source_fingerprint || "";
              botEntry.savedReportId = res.saved_report?.id || null;
              botEntry.savedReportKey = res.saved_report?.report_key || "";
              if (botEntry.content) {
                session.history.push({ role: "user", content: promptText });
                session.history.push({ role: "assistant", content: botEntry.content });
              }
            } catch (err) {
              botEntry.badgeText = "追问失败";
              botEntry.badgeCls = "badge-红";
              botEntry.loadingText = "";
              botEntry.error = err.message || String(err);
            } finally {
              session.busy = false;
              syncBusyUi();
              renderAllMessages();
            }
            return;
          }
          ask(promptText);
        });
      });
    }
    if (auditCountEl) auditCountEl.textContent = String(session.audits.length);
    renderAuditList(auditListEl, session.audits);
    if (scrollToBottom) msgBox.scrollTop = msgBox.scrollHeight;
  };

  // 构建发给后端的问题文本：若用户未显式提及项目名/编号，则附加项目上下文锚点，确保不跑偏
  const buildScopedQuestion = (rawText) => {
    const q = rawText.trim();
    const hasName = p.name && q.includes(p.name);
    const hasCode = p.project_code && q.includes(p.project_code);
    if (hasName || hasCode) return q;
    return `【当前聚焦项目：${p.project_code || "未编号"} ${p.name}（project_id=${p.id}）】${q}`;
  };

  const runStandard = async (rawQuestion, scopedQuestion) => {
    session.busy = true;
    syncBusyUi();
    const botEntry = {
      id: Date.now() + Math.random(),
      role: "bot",
      mode: "standard",
      badgeText: "标准问数查询中...",
      badgeCls: "badge-蓝",
      metaText: "",
      steps: [],
      reasoning: "",
      content: "",
      toolTags: [],
      loadingText: "正在调用确定性核算口径与只读查询原语...",
      error: "",
    };
    session.entries.push(botEntry);
    renderAllMessages();

    try {
      const res = await api("/api/ai/ask", {
        method: "POST",
        body: JSON.stringify({ question: scopedQuestion, history: session.history, scope_project_ids: [p.id] }),
      });
      session.history.push({ role: "user", content: scopedQuestion });
      session.history.push({ role: "assistant", content: res.content });
      if (session.history.length > 10) session.history.splice(0, session.history.length - 10);

      const isRule = res.mode === "deterministic_rules";
      botEntry.backendMode = res.mode || "llm";
      botEntry.badgeText = isRule ? "规则口径核算" : "AI 深度分析";
      botEntry.badgeCls = isRule ? "badge-蓝" : "badge-ok";
      botEntry.usage = res.usage || null;
      botEntry.latencyMs = res.latency_ms || 0;
      botEntry.metaText = res.latency_ms > 0 ? `${(res.latency_ms / 1000).toFixed(1)}s` : "";
      botEntry.toolTags = res.tool_calls_used || [];
      botEntry.reasoning = res.reasoning_content || "";
      botEntry.content = res.content || "";
      botEntry.loadingText = "";

      for (const toolName of botEntry.toolTags) {
        session.audits.push({
          tool: toolName,
          status: "done",
          ok: true,
          summary: `标准问数调用 ${TOOL_LABELS[toolName] || toolName}`,
          queryCode: "",
        });
      }
    } catch (err) {
      botEntry.badgeText = "查询失败";
      botEntry.badgeCls = "badge-红";
      botEntry.loadingText = "";
      botEntry.error = err.message || String(err);
    } finally {
      session.busy = false;
      syncBusyUi();
      renderAllMessages();
      if (container.isConnected) input.focus();
    }
  };

  const runInvestigate = async (rawQuestion, scopedQuestion) => {
    session.busy = true;
    const controller = new AbortController();
    session.activeAbort = controller;
    syncBusyUi();

    const botEntry = {
      id: Date.now() + Math.random(),
      role: "bot",
      mode: "investigate",
      question: rawQuestion,
      badgeText: "深度调查启动中...",
      badgeCls: "badge-蓝",
      metaText: "上限 4 轮",
      offlineNotice: "",
      steps: [],
      reasoning: "",
      content: "",
      toolTags: [],
      charts: [],
      graphPaths: [],
      roundLogs: [],
      evidenceIndex: [],
      verification: null,
      sourceRevision: 0,
      sourceFingerprint: "",
      backendMode: "",
      model: "",
      earlyStopReason: "",
      loadingText: "",
      error: "",
    };
    session.entries.push(botEntry);
    renderAllMessages();

    const pendingSteps = [];
    const pendingAudits = [];

    const handleEvent = (ev) => {
      if (!ev || !ev.type) return;
      if (ev.type === "meta") {
        session.investigationId = ev.investigation_id || "";
        botEntry.backendMode = ev.mode || "llm";
        botEntry.model = ev.model || "";
        const isRule = ev.mode === "deterministic_rules" || ev.mode === "preflight";
        botEntry.badgeCls = isRule ? "badge-蓝" : "badge-ok";
        botEntry.badgeText =
          ev.mode === "preflight"
            ? "数据预检（0 次模型调用）"
            : isRule
              ? "规则口径核算（离线）"
              : `深度调查 · ${ev.model || "DeepSeek"}`;
        botEntry.metaText = ev.max_llm_calls != null ? `上限 ${ev.max_llm_calls} 次模型调用` : `上限 ${ev.max_rounds || 12} 轮`;
        if (ev.offline_notice) botEntry.offlineNotice = ev.offline_notice;
      } else if (ev.type === "preflight" && ev.preflight) {
        const pf = ev.preflight;
        botEntry.steps.push({ status: "done", ok: true, text: `范围预检：${pf.scope_label || "全部项目"} · 匹配 ${pf.matched_project_count ?? 0}/${pf.authorized_total_projects ?? 0} 个项目`, queryCode: "" });
      } else if (ev.type === "plan" && ev.plan) {
        botEntry.steps.push({ status: "done", ok: true, text: `查询计划：${ev.plan.step_count || 0} 步（${ev.plan.answer_style || "report"}）`, queryCode: "" });
      } else if (ev.type === "supplement") {
        botEntry.steps.push({ status: "done", ok: false, text: `针对性补查：${ev.reason || ev.conflict_or_gap || "补充关键证据"}`, queryCode: "" });
      } else if (ev.type === "step_start") {
        const batchTxt = ev.batch ? `批次 ${ev.batch} · ` : "";
        botEntry.metaText = `${batchTxt}第 ${ev.round}/${ev.max_rounds} 阶段执行中...`;
      } else if (ev.type === "warning" && ev.message) {
        botEntry.steps.push({ status: "done", ok: false, text: ev.message, queryCode: "" });
      } else if (ev.type === "tool_call") {
        const label = TOOL_LABELS[ev.tool] || ev.tool;
        const desc = ev.reason ? `${label}：${ev.reason}` : `正在调用 ${label}...`;
        const queryCode = ev.arguments?.sql || ev.arguments?.cypher || "";
        const stepObj = { status: "running", ok: true, text: desc, queryCode };
        botEntry.steps.push(stepObj);
        pendingSteps.push(stepObj);

        const auditObj = {
          tool: ev.tool,
          status: "running",
          ok: true,
          reason: ev.reason || "",
          summary: desc,
          queryCode,
          elapsed_ms: null,
        };
        session.audits.push(auditObj);
        pendingAudits.push(auditObj);
      } else if (ev.type === "tool_result") {
        const ok = ev.ok !== false;
        const ms = typeof ev.elapsed_ms === "number" ? ` (${ev.elapsed_ms}ms)` : "";
        const evTag = ev.evidence_id ? `[${ev.evidence_id}] ` : "";
        const text = `${evTag}${ev.summary || TOOL_LABELS[ev.tool] || ev.tool}${ms}`;
        const prevStep = pendingSteps.shift();
        if (prevStep) {
          prevStep.status = "done";
          prevStep.ok = ok;
          prevStep.text = text;
        } else {
          botEntry.steps.push({ status: "done", ok, text, queryCode: "" });
        }
        const prevAudit = pendingAudits.shift();
        if (prevAudit) {
          prevAudit.status = "done";
          prevAudit.ok = ok;
          prevAudit.summary = `${evTag}${ev.summary || TOOL_LABELS[ev.tool] || ev.tool}`;
          prevAudit.elapsed_ms = ev.elapsed_ms;
        }
      } else if (ev.type === "reasoning" && ev.delta) {
        botEntry.reasoning += (botEntry.reasoning ? "\n\n" : "") + ev.delta;
      } else if (ev.type === "content" && ev.delta) {
        botEntry.content += ev.delta;
      } else if (ev.type === "verification") {
        botEntry.verification = ev;
      } else if (ev.type === "error") {
        botEntry.steps.push({ status: "err", ok: false, text: `调查异常：${ev.message || "未知错误"}`, queryCode: "" });
      } else if (ev.type === "done") {
        session.investigationId = "";
        const usage = ev.usage_stats || {};
        const sec = ev.latency_ms ? `${(ev.latency_ms / 1000).toFixed(1)}s` : "";
        const callTxt = usage.llm_calls != null ? `${usage.llm_calls} 次调用` : (ev.rounds_used ? `${ev.rounds_used} 轮` : "");
        const tokTxt = usage.total_tokens != null ? `${usage.total_tokens} tok` : (usage.llm_calls ? "用量未知" : "");
        const costTxt = usage.estimated_cost_cny != null ? `¥${Number(usage.estimated_cost_cny).toFixed(4)}` : (usage.llm_calls ? "费用未知" : "");
        const lim = ev.early_stop_reason ? ` · 收敛(${ev.early_stop_reason})` : (ev.hit_round_limit ? " · 达轮次上限收敛" : "");
        botEntry.metaText = [callTxt, tokTxt, costTxt, sec].filter(Boolean).join(" · ") + lim;
        botEntry.usageStats = usage;
        botEntry.scopePreflight = ev.scope_preflight || {};
        botEntry.usage = ev.usage || null;
        botEntry.latencyMs = ev.latency_ms || 0;
        botEntry.roundsUsed = ev.rounds_used || 0;
        if (ev.mode) botEntry.backendMode = ev.mode;
        botEntry.charts = ev.charts || [];
        botEntry.graphPaths = ev.graph_paths || [];
        botEntry.roundLogs = ev.round_logs || [];
        botEntry.evidenceIndex = ev.evidence_index || [];
        botEntry.sourceRevision = ev.source_revision || 0;
        botEntry.sourceFingerprint = ev.source_fingerprint || "";
        botEntry.earlyStopReason = ev.early_stop_reason || "";
        if (ev.verification && !botEntry.verification) botEntry.verification = ev.verification;
      }
      renderAllMessages();
    };

    try {
      const reqId = `inv-${p.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const resp = await fetch("/api/ai/investigate/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: scopedQuestion,
          history: session.history,
          max_rounds: 4,
          scope_project_ids: [p.id],
          request_id: reqId,
        }),
        signal: controller.signal,
      });
      if (!resp.ok || !resp.body) {
        const errText = await resp.text();
        let msg = errText || `HTTP ${resp.status}`;
        try {
          const parsed = JSON.parse(errText);
          if (parsed && (parsed.detail || parsed.message)) msg = String(parsed.detail || parsed.message);
        } catch {
          // keep raw text
        }
        throw new Error(msg);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";

      const processChunks = (chunks) => {
        for (const chunk of chunks) {
          for (const line of chunk.split("\n")) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;
            const jsonStr = trimmed.slice(5).trim();
            if (!jsonStr || jsonStr === "[DONE]") continue;
            try {
              handleEvent(JSON.parse(jsonStr));
            } catch {
              // ignore malformed SSE chunk
            }
          }
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop() || "";
        processChunks(parts);
      }
      buffer += decoder.decode();
      if (buffer.trim()) processChunks(buffer.split("\n\n"));

      if (botEntry.content) {
        session.history.push({ role: "user", content: scopedQuestion });
        session.history.push({ role: "assistant", content: botEntry.content });
        if (session.history.length > 10) session.history.splice(0, session.history.length - 10);
      }
    } catch (err) {
      if (err.name === "AbortError") {
        botEntry.steps.push({ status: "done", ok: false, text: "已手动停止本次深度调查", queryCode: "" });
        botEntry.metaText = "已停止";
      } else {
        botEntry.badgeText = "深度调查失败";
        botEntry.badgeCls = "badge-红";
        botEntry.error = err.message || String(err);
      }
    } finally {
      if (session.activeAbort === controller) session.activeAbort = null;
      session.busy = false;
      syncBusyUi();
      renderAllMessages();
      if (container.isConnected) input.focus();
    }
  };

  const ask = async (rawText) => {
    if (session.busy) return;
    const q = String(rawText || "").trim();
    if (!q) return;
    session.entries.push({ id: Date.now() + Math.random(), role: "user", userText: q });
    input.value = "";
    renderAllMessages();
    const scoped = buildScopedQuestion(q);
    if (session.mode === "investigate") {
      await runInvestigate(q, scoped);
    } else {
      await runStandard(q, scoped);
    }
  };

  bindInternalLinks(container, switchView);

  container.querySelectorAll("[data-pa-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.dataset.paMode || "investigate";
      if (next === session.mode) return;
      if (session.activeAbort) {
        session.activeAbort.abort();
        session.activeAbort = null;
      }
      session.mode = next;
      container.querySelectorAll("[data-pa-mode]").forEach((b) => {
        const active = b.dataset.paMode === session.mode;
        b.classList.toggle("active", active);
        b.setAttribute("aria-pressed", String(active));
      });
      syncModeHint();
    });
  });

  container.querySelectorAll("[data-pa-prompt]").forEach((btn) => {
    btn.addEventListener("click", () => ask(btn.dataset.paPrompt));
  });

  stopBtn?.addEventListener("click", () => {
    if (session.investigationId) {
      fetch(`/api/ai/investigate/${encodeURIComponent(session.investigationId)}/stop`, { method: "POST" }).catch(() => {});
    }
    if (session.activeAbort) {
      session.activeAbort.abort();
      session.activeAbort = null;
    }
  });

  clearBtn?.addEventListener("click", () => {
    if (session.activeAbort) {
      session.activeAbort.abort();
      session.activeAbort = null;
    }
    session.history.length = 0;
    session.entries.length = 0;
    session.audits.length = 0;
    session.busy = false;
    syncBusyUi();
    renderAllMessages();
    toast("已清空本项目分析记录", "info");
  });

  copyLastBtn?.addEventListener("click", async () => {
    const lastBot = [...session.entries].reverse().find((e) => e.role === "bot" && e.content);
    if (!lastBot) {
      toast("暂无可复制的分析报告", "info");
      return;
    }
    try {
      await navigator.clipboard.writeText(lastBot.content);
      toast("最新分析报告已复制到剪贴板");
    } catch {
      toast("复制失败，请手动选中复制", "err");
    }
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    ask(input.value);
  });

  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      ask(input.value);
    }
  });

  syncModeHint();
  syncBusyUi();
  renderAllMessages(false);

  const pending = state.pendingAiAnalysisPrompt;
  if (pending && Number(pending.projectId) === Number(p.id) && pending.prompt) {
    state.pendingAiAnalysisPrompt = null;
    if (pending.autoSend && !session.busy) {
      ask(pending.prompt);
    } else if (input) {
      input.value = pending.prompt;
      input.focus();
    }
  }
}
