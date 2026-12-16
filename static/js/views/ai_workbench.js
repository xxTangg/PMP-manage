/** 顶级一级入口：AI 经营分析工作台（自由提问与深度调查 / 已保存调查报告 / AI 主动经营发现） */

import { state } from "../state.js?v=3.9.0-pmap";
import { api, esc, getOperator, renderTokenUsageHtml, toast } from "../api.js?v=3.9.0-pmap";
import { renderMarkdown } from "../markdown.js?v=3.9.0-pmap";
import { initChart } from "../charts/base.js?v=3.9.0-pmap";

const QUICK_EXECUTIVE_PROMPTS = [
  "为什么今年软件技术类项目的利润率普遍下降了？",
  "为什么项目持续投入，但是回款没有改善？",
  "是否存在同一家供应商导致多个项目成本异常？",
  "是否存在通过调整预算掩盖实际成本超支的项目？",
  "当前有哪些尚未被管理人员发现的重要经营问题？",
];

let activeAbortController = null;
let currentInvestigationId = "";
let lastResult = null;
let lastQuestion = "";
let lastProjectId = null;
let savedReportId = null;
let selectedReportDetail = null;
let lastSeenClientRevision = -1;

function makeRequestId(prefix = "wb") {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function verificationBadge(status) {
  const s = String(status || "").toLowerCase();
  if (s === "verified" || s === "passed") return `<span class="badge badge-ok">已基于实时台账</span>`;
  if (s === "downgraded" || s === "partial" || s === "warning") return `<span class="badge badge-黄">部分内容待核实</span>`;
  if (s === "conflict") return `<span class="badge badge-红">口径待核对</span>`;
  if (s === "unverifiable") return `<span class="badge badge-status">暂不可核验</span>`;
  if (s === "failed" || s === "unverified" || s === "rejected") return `<span class="badge badge-红">待核查</span>`;
  return `<span class="badge badge-status">${esc(status || "待核对")}</span>`;
}

function severityBadge(sev) {
  const s = String(sev || "").toLowerCase();
  if (s === "critical" || s === "high" || s === "红") return `<span class="badge badge-红">${esc(sev)}</span>`;
  if (s === "medium" || s === "橙" || s === "warning") return `<span class="badge badge-橙">${esc(sev)}</span>`;
  return `<span class="badge badge-黄">${esc(sev || "关注")}</span>`;
}

function renderFindingsHtml(findings, reportId, switchView) {
  if (!Array.isArray(findings) || !findings.length) return "";
  return `
    <details class="sub-panel" style="margin-top:12px;">
      <summary style="cursor:pointer;font-weight:600;user-select:none;">查看结构化证据核验与逐条追问（${findings.length} 项）</summary>
      <div class="finding-list" style="margin-top:8px;">
        ${findings.map((f, idx) => {
          const fid = f.id || f.finding_id || `F-${idx + 1}`;
          const claim = f.claim || f.title || f.summary || "";
          const detail = f.detail || f.explanation || f.evidence_summary || "";
          const vStatus = f.verification_status || f.status || (f.verified === true ? "verified" : f.verified === false ? "unverified" : "partial");
          const evList = Array.isArray(f.evidence_ids) && f.evidence_ids.length
            ? f.evidence_ids
            : (Array.isArray(f.evidence) ? f.evidence : (Array.isArray(f.evidences) ? f.evidences : []));
          const graphPath = f.graph_path || (Array.isArray(f.graph_path_ids) && f.graph_path_ids.length ? f.graph_path_ids[0] : null);
          return `
            <div class="finding-item" style="padding:10px 12px;border:1px solid #e5e7eb;border-radius:6px;margin-bottom:8px;background:#fff;">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;">
                <div style="flex:1;min-width:220px;">
                  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                    <span class="badge badge-status">${esc(fid)}</span>
                    ${verificationBadge(vStatus)}
                    <strong>${esc(claim)}</strong>
                  </div>
                  ${detail ? `<div class="muted" style="margin-top:4px;font-size:12.5px;">${esc(detail)}</div>` : ""}
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  <button type="button" class="btn btn-ghost btn-xs" data-wb-toggle-ev="${idx}">查看证据 (${evList.length})</button>
                  ${graphPath ? `<button type="button" class="btn btn-secondary btn-xs" data-wb-jump-graph="${idx}">查看路径</button>` : ""}
                  <button type="button" class="btn btn-primary btn-xs" data-wb-followup-finding="${idx}" data-wb-report-id="${reportId || ""}">针对此发现追问</button>
                </div>
              </div>
              <div id="wb-ev-box-${idx}" class="hidden" style="margin-top:8px;padding:8px 10px;background:#f8fafc;border-radius:4px;font-size:12px;">
                ${evList.length
                  ? `<ul class="detail-list" style="margin:0;">${evList.map((e) => `<li><code>${esc(typeof e === "string" ? e : JSON.stringify(e))}</code></li>`).join("")}</ul>`
                  : `<div class="muted">该发现未附带独立明细条，请展开下方调查审计轨迹核对。</div>`}
              </div>
            </div>
          `;
        }).join("")}
      </div>
    </details>
  `;
}

function fmtOptNum(val, suffix = "") {
  if (val === null || val === undefined || val === "") return "未知";
  return `${val}${suffix}`;
}

function fmtOptCost(val) {
  if (val === null || val === undefined || val === "") return "未知";
  const num = Number(val);
  if (!Number.isFinite(num)) return "未知";
  return `¥${num.toFixed(4)}`;
}

function renderTelemetrySummaryHtml(res) {
  const pre = res?.scope_preflight || {};
  const usage = res?.usage_stats || {};
  const cov = res?.coverage_summary || res?.verification?.coverage_summary || {};
  const covRecords = Array.isArray(cov.records) ? cov.records : [];
  const covText = covRecords.length
    ? covRecords.map((r) => `${r.kind}: ${r.shown_count}/${r.total_count}条`).join(" · ")
    : "";
  const altActions = Array.isArray(res?.alternative_actions) ? res.alternative_actions : [];
  const supReason = res?.supplement_reason || "";
  const hasTelemetry = Boolean(pre.scope_label || usage.llm_calls !== undefined || covText || supReason || altActions.length);
  if (!hasTelemetry) return "";

  const cacheTxt = usage.cache_hit_tokens != null
    ? `${usage.cache_hit_tokens}${usage.cache_hit_rate_pct != null ? ` (${usage.cache_hit_rate_pct}%)` : ""}`
    : "未知";
  const timeTxt = usage.total_latency_ms != null
    ? `${(usage.total_latency_ms / 1000).toFixed(2)}s（模型 ${((usage.llm_latency_ms || 0) / 1000).toFixed(2)}s / 取数 ${((usage.tool_latency_ms || 0) / 1000).toFixed(2)}s）`
    : (res?.latency_ms ? `${(res.latency_ms / 1000).toFixed(2)}s` : "—");

  return `
    <div class="sub-panel" style="margin-bottom:10px;padding:10px 12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;font-size:12px;">
      <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;">
        <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;">
          ${pre.scope_label ? `<span><strong>锁定范围：</strong>${esc(pre.scope_label)}（匹配 ${pre.matched_project_count ?? "—"} / 可见 ${pre.authorized_total_projects ?? "—"} 个项目）</span>` : ""}
          ${covText ? `<span><strong>证据覆盖：</strong>${esc(covText)}</span>` : ""}
          ${supReason ? `<span class="badge badge-蓝">触发补查：${esc(supReason)}</span>` : ""}
        </div>
        ${altActions.map((a) => a.action === "expand_to_all_projects"
          ? `<button type="button" class="btn btn-primary btn-xs" data-wb-expand-all="1">${esc(a.label || "改看全部项目")}</button>`
          : "").join("")}
      </div>
      ${usage.llm_calls !== undefined ? `
        <div class="muted" style="margin-top:6px;display:flex;flex-wrap:wrap;gap:12px;">
          <span>模型调用：<strong>${usage.llm_calls}</strong> 次${usage.retry_calls ? `（含重试 ${usage.retry_calls} 次）` : ""}</span>
          <span>工具调用：<strong>${usage.tool_calls ?? 0}</strong> 次</span>
          <span>输入/输出 Token：<strong>${fmtOptNum(usage.prompt_tokens)}</strong> / <strong>${fmtOptNum(usage.completion_tokens)}</strong></span>
          <span>缓存命中：<strong>${esc(cacheTxt)}</strong></span>
          <span>估算费用：<strong>${esc(fmtOptCost(usage.estimated_cost_cny))}</strong></span>
          <span>耗时：${esc(timeTxt)}</span>
          ${usage.stop_reason ? `<span>停止原因：<code>${esc(usage.stop_reason)}</code></span>` : ""}
        </div>
      ` : ""}
    </div>
  `;
}

function renderTokenFooterHtml(res) {
  const usage = res?.usage_stats || {};
  if (usage.llm_calls === undefined && usage.total_tokens === undefined && usage.known_total_tokens === undefined) {
    if (res?.usage) {
      return renderTokenUsageHtml(res.usage, { mode: res.mode || "", latencyMs: res.latency_ms || 0, rounds: res.rounds_used || 0 });
    }
    return "";
  }
  const totalTok = usage.total_tokens != null
    ? usage.total_tokens
    : (usage.known_total_tokens != null ? `${usage.known_total_tokens}（部分）` : "未知");
  const inTok = fmtOptNum(usage.prompt_tokens);
  const outTok = fmtOptNum(usage.completion_tokens);
  const hitTok = fmtOptNum(usage.cache_hit_tokens);
  const costTxt = fmtOptCost(usage.estimated_cost_cny);
  return `
    <div class="muted" style="margin-top:12px;padding-top:10px;border-top:1px solid #e2e8f0;font-size:12px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;">
      <span>已用 Token 数量：<strong>${esc(String(totalTok))}</strong>（输入 ${esc(String(inTok))} / 输出 ${esc(String(outTok))} · 缓存命中 ${esc(String(hitTok))}）</span>
      <span>模型调用 <strong>${usage.llm_calls ?? 0}</strong> 次 · 估算费用 <strong>${esc(costTxt)}</strong></span>
    </div>
  `;
}

function renderProcessDetailsHtml(res, steps, reasoningText = "") {
  const stepList = Array.isArray(steps) ? steps : [];
  const usage = res?.usage_stats || {};
  const toolCalls = usage.tool_calls ?? stepList.filter((s) => s.type !== "tool_call").length;
  const totalMs = usage.total_latency_ms ?? res?.latency_ms;
  const secTxt = totalMs ? ` · 耗时 ${(totalMs / 1000).toFixed(1)}s` : "";
  const hasUsage = usage.llm_calls !== undefined || usage.total_tokens !== undefined;
  if (!stepList.length && !reasoningText && !hasUsage) return "";

  const totalTok = usage.total_tokens != null
    ? usage.total_tokens
    : (usage.known_total_tokens != null ? `${usage.known_total_tokens}` : "—");
  const cacheTxt = usage.cache_hit_rate_pct != null ? `（缓存命中 ${usage.cache_hit_rate_pct}%）` : "";

  return `
    <details class="sub-panel" style="margin-top:14px;">
      <summary style="cursor:pointer;font-weight:600;font-size:13px;">查看数据来源与分析过程（调用 ${toolCalls} 次查询${secTxt}）</summary>
      <div style="margin-top:10px;display:flex;flex-direction:column;gap:8px;">
        ${hasUsage ? `
          <div class="muted" style="font-size:12px;display:flex;flex-wrap:wrap;gap:12px;padding-bottom:6px;border-bottom:1px solid #e2e8f0;">
            ${res?.model ? `<span>模型：${esc(res.model)}</span>` : ""}
            ${usage.llm_calls != null ? `<span>模型调用：${usage.llm_calls} 次</span>` : ""}
            <span>Token 消耗：${esc(String(totalTok))}${esc(cacheTxt)}</span>
            ${usage.estimated_cost_cny != null ? `<span>估算费用：${esc(fmtOptCost(usage.estimated_cost_cny))}</span>` : ""}
          </div>
        ` : ""}
        ${stepList.map((s, idx) => {
          const title = s.tool || s.action || s.type || "step";
          const ms = s.elapsed_ms ?? s.duration_ms;
          const summaryText = s.summary || s.message || "";
          const queryCode = s.arguments?.sql || s.arguments?.cypher || s.sql || s.cypher || "";
          return `
            <div style="padding:7px 10px;border:1px solid #e5e7eb;border-radius:4px;background:#f8fafc;font-size:12px;">
              <div><strong>第 ${idx + 1} 步 · ${esc(title)}</strong>${ms != null ? `<span class="muted" style="margin-left:6px;">${ms}ms</span>` : ""}</div>
              ${summaryText ? `<div class="muted" style="margin-top:2px;">${esc(summaryText)}</div>` : ""}
              ${queryCode ? `<pre style="margin:4px 0 0;white-space:pre-wrap;word-break:break-all;background:#fff;padding:6px;border-radius:4px;">${esc(queryCode)}</pre>` : ""}
            </div>
          `;
        }).join("")}
        ${reasoningText ? `
          <details style="margin-top:4px;">
            <summary class="muted" style="cursor:pointer;font-size:12px;">模型推理摘要</summary>
            <div class="ai-reasoning-text" style="margin-top:4px;">${esc(reasoningText)}</div>
          </details>
        ` : ""}
      </div>
    </details>
  `;
}

function bindFindingActions(root, findings, reportId, switchView, onFollowup) {
  root.querySelectorAll("[data-wb-toggle-ev]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = btn.dataset.wbToggleEv;
      const box = root.querySelector(`#wb-ev-box-${idx}`);
      if (box) box.classList.toggle("hidden");
    });
  });
  root.querySelectorAll("[data-wb-jump-graph]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.wbJumpGraph);
      const f = findings[idx];
      if (!f || !f.graph_path) return;
      state.highlightedGraphPath = f.graph_path;
      state.graphReturnHash = window.location.hash || "#/ai_workbench";
      if (f.project_id) state.entityGraphProjectId = Number(f.project_id);
      switchView("graph");
    });
  });
  root.querySelectorAll("[data-wb-followup-finding]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const idx = Number(btn.dataset.wbFollowupFinding);
      const f = findings[idx];
      if (!f) return;
      const fid = f.id || f.finding_id || `F-${idx + 1}`;
      const rId = btn.dataset.wbReportId || reportId;
      const followQ = `请针对发现 ${fid}（${f.claim || f.title || ""}）继续深挖原始凭据与反证`;
      if (typeof onFollowup === "function") {
        await onFollowup(rId, fid, followQ);
      }
    });
  });
}

export async function renderAIWorkbench(switchView) {
  const el = document.getElementById("view-ai_workbench");
  if (!el) return;

  if (lastSeenClientRevision !== (state.clientRevision || 0)) {
    lastResult = null;
    selectedReportDetail = null;
    savedReportId = null;
    lastSeenClientRevision = state.clientRevision || 0;
  }

  if (state.pendingWorkbenchQuestion) {
    state.aiWorkbenchTab = "investigate";
  }
  const activeTab = state.aiWorkbenchTab === "reports" ? "reports" : "investigate";
  const projects = state.projectsCache || [];

  el.innerHTML = `
    <div class="page-stack">
      <div class="filter-bar filter-bar-spread">
        <div class="seg-tabs" role="tablist" aria-label="AI 经营分析功能区">
          <button type="button" class="seg-tab ${activeTab === "investigate" ? "active" : ""}" data-aiwb-tab="investigate">自由提问与深度调查</button>
          <button type="button" class="seg-tab ${activeTab === "reports" ? "active" : ""}" data-aiwb-tab="reports">已保存报告</button>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-aiwb-goto-proactive">查看 AI 待核验线索（风险诊断） →</button>
      </div>

      <div id="aiwb-tab-body"></div>
    </div>
  `;

  el.querySelectorAll("[data-aiwb-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.aiWorkbenchTab = btn.dataset.aiwbTab;
      renderAIWorkbench(switchView);
    });
  });
  el.querySelector("#btn-aiwb-goto-proactive")?.addEventListener("click", () => {
    switchView("cases", null, { routeContext: { tab: "proactive" } });
  });

  const body = el.querySelector("#aiwb-tab-body");
  if (activeTab === "reports") {
    await renderReportsSubtab(body, switchView);
  } else {
    await renderInvestigateSubtab(body, projects, switchView);
  }
}

async function renderInvestigateSubtab(body, projects, switchView) {
  const initialQ = state.pendingWorkbenchQuestion || lastQuestion || "";
  const autoRun = Boolean(state.pendingWorkbenchQuestion);
  state.pendingWorkbenchQuestion = null;

  body.innerHTML = `
    <section class="data-panel">
      <div class="data-panel-header">
        <h2 class="data-panel-title">AI 自主经营调查</h2>
        <select id="aiwb-proj-scope" class="compact-select" aria-label="限定分析项目范围">
          <option value="">全公司跨项目分析</option>
          ${projects.map((x) => `<option value="${x.project.id}" ${Number(lastProjectId) === Number(x.project.id) ? "selected" : ""}>[${esc(x.project.project_code || "待编号")}] ${esc(x.project.name)}</option>`).join("")}
        </select>
      </div>
      <div class="detail-panel-body">
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
          ${QUICK_EXECUTIVE_PROMPTS.map((q) => `<button type="button" class="btn btn-ghost btn-xs" data-aiwb-quick="${esc(q)}">${esc(q)}</button>`).join("")}
        </div>
        <form id="aiwb-form" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <input id="aiwb-question" type="text" class="compact-input" style="flex:1;min-width:260px;height:36px;" placeholder="例如：为什么今年软件技术类项目的利润率普遍下降了？" value="${esc(initialQ)}" autocomplete="off" />
          <button type="submit" class="btn btn-primary" id="aiwb-run-btn">开始自主调查</button>
          <button type="button" class="btn btn-danger hidden" id="aiwb-stop-btn">停止</button>
        </form>
        <div id="aiwb-live-status" class="muted" style="margin-top:8px;font-size:12.5px;"></div>
      </div>
    </section>

    <div id="aiwb-result-host"></div>
  `;

  const qInput = body.querySelector("#aiwb-question");
  const projSel = body.querySelector("#aiwb-proj-scope");
  const runBtn = body.querySelector("#aiwb-run-btn");
  const stopBtn = body.querySelector("#aiwb-stop-btn");
  const statusEl = body.querySelector("#aiwb-live-status");
  const resultHost = body.querySelector("#aiwb-result-host");

  function renderResultPanel(res) {
    if (!res) {
      resultHost.innerHTML = "";
      return;
    }
    const answerMd = res.content || res.markdown_content || res.answer || res.summary || res.report_markdown || "";
    const ver = res.verification || {};
    const findings = res.findings || ver.findings || res.report?.findings || [];
    const steps = (Array.isArray(res.steps) && res.steps.length ? res.steps : null) || res.round_logs || res.trace || [];
    const vStatus = ver.status || res.verification_status || "partial";
    const downgradeReasons = Array.isArray(ver.downgrade_reasons) ? ver.downgrade_reasons : [];
    const charts = Array.isArray(res.charts)
      ? res.charts
      : (res.chart_spec ? [{ echarts_option: res.chart_spec }] : []);
    const reasoningText = res.reasoning_content || "";
    const passedCount = findings.filter((f) => {
      const st = String(f.verification_status || f.status || "").toLowerCase();
      return st === "verified" || st === "passed" || f.verified === true;
    }).length;

    resultHost.innerHTML = `
      <section class="data-panel">
        <div class="data-panel-header">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <h2 class="data-panel-title">经营分析结论</h2>
            ${verificationBadge(vStatus)}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" id="aiwb-save-report">${savedReportId ? `已保存 (#${savedReportId})` : "保存为报告"}</button>
            ${savedReportId ? `<a class="btn btn-ghost btn-sm" href="/api/ai/reports/${savedReportId}/export?fmt=markdown" download>导出 Markdown</a>` : ""}
          </div>
        </div>
        <div class="detail-panel-body">
          ${renderTelemetrySummaryHtml(res)}
          ${downgradeReasons.length ? `
            <div class="banner banner-orange" style="margin-bottom:12px;font-size:12.5px;">
              <strong>口径提示：</strong>${downgradeReasons.map((r) => esc(r)).join("；")}
            </div>
          ` : ""}
          ${answerMd
            ? `<div class="md-body" style="line-height:1.75;font-size:14px;">${renderMarkdown(answerMd)}</div>`
            : `<div class="muted">未生成正文结论，请展开下方分析过程查看或重试。</div>`}
          ${charts.map((_, idx) => `<div id="aiwb-chart-${idx}" style="width:100%;height:320px;margin-top:12px;"></div>`).join("")}
          ${renderFindingsHtml(findings, savedReportId, switchView)}
          ${renderProcessDetailsHtml(res, steps, reasoningText)}
          ${renderTokenFooterHtml(res)}
        </div>
      </section>
    `;

    charts.forEach((ch, idx) => {
      try {
        const option = ch?.echarts_option || ch;
        if (option) initChart(`aiwb-chart-${idx}`, option);
      } catch {
        // ignore chart render errors on partial specs
      }
    });

    resultHost.querySelector("#aiwb-save-report")?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        const saved = await api("/api/ai/reports", {
          method: "POST",
          body: JSON.stringify({
            title: (lastQuestion || "AI 经营调查报告").slice(0, 120),
            question: lastQuestion,
            scope: lastProjectId ? { project_ids: [lastProjectId] } : {},
            data_revision: Number(res.source_revision || 0),
            source_fingerprint: String(res.source_fingerprint || ""),
            mode: String(res.mode || "llm"),
            model: String(res.model || ""),
            early_stop_reason: String(res.early_stop_reason || ""),
            markdown_content: answerMd,
            content: answerMd,
            verification: res.verification || {},
            charts: Array.isArray(res.charts) ? res.charts : [],
            graph_paths: Array.isArray(res.graph_paths) ? res.graph_paths : [],
            round_logs: Array.isArray(res.round_logs) ? res.round_logs : [],
            evidence_index: Array.isArray(res.evidence_index) ? res.evidence_index : [],
            findings,
            usage_stats: res.usage_stats || {},
            scope_preflight: res.scope_preflight || {},
            supplement_reason: res.supplement_reason || "",
            coverage_summary: res.coverage_summary || res.verification?.coverage_summary || {},
          }),
        });
        savedReportId = saved.id || saved.report_id;
        toast("调查报告已保存并完成服务端复核");
        renderResultPanel(res);
      } catch (err) {
        toast("保存失败：" + err.message, "err");
        btn.disabled = false;
      }
    });

    resultHost.querySelector("[data-wb-expand-all]")?.addEventListener("click", async () => {
      await runInvestigation(lastQuestion, { scopeOverride: "all" });
    });

    bindFindingActions(resultHost, findings, savedReportId, switchView, async (rId, fid, followQ) => {
      if (rId) {
        statusEl.textContent = `正在针对报告 #${rId} 的发现 ${fid} 进行定向追问…`;
        try {
          const fRes = await api(`/api/ai/reports/${rId}/followup`, {
            method: "POST",
            body: JSON.stringify({
              finding_id: fid,
              question: followQ,
              request_id: makeRequestId("wb_fu"),
            }),
          });
          lastResult = fRes;
          statusEl.textContent = `已完成针对 ${fid} 的定向追问。`;
          renderResultPanel(fRes);
        } catch (err) {
          toast("追问失败：" + err.message, "err");
        }
      } else {
        qInput.value = followQ;
        await runInvestigation(followQ);
      }
    });
  }

  async function runInvestigation(questionText, opts = {}) {
    const q = String(questionText || "").trim();
    if (!q) {
      toast("请输入经营分析问题", "info");
      return;
    }
    const scopeOverride = opts.scopeOverride || null;
    if (activeAbortController) {
      activeAbortController.abort();
    }
    activeAbortController = new AbortController();
    currentInvestigationId = "";
    lastQuestion = q;
    lastProjectId = projSel.value ? Number(projSel.value) : null;
    savedReportId = null;

    runBtn.disabled = true;
    stopBtn.classList.remove("hidden");
    statusEl.textContent = "正在检索实时经营台账并生成分析简报…";

    // 初始化实时结果面板
    resultHost.innerHTML = `
      <section class="data-panel">
        <div class="data-panel-header">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <h2 class="data-panel-title">经营分析结论</h2>
            <span id="aiwb-live-badge" class="badge badge-蓝">分析中…</span>
            <span id="aiwb-live-meta" class="muted" style="font-size:12px;"></span>
          </div>
        </div>
        <div class="detail-panel-body">
          <div id="aiwb-live-notice" class="hidden"></div>
          <div id="aiwb-live-steps" style="display:flex;flex-direction:column;gap:4px;margin-bottom:10px;font-size:12.5px;"></div>
          <details id="aiwb-live-reasoning" class="ai-reasoning hidden" style="margin-bottom:10px;">
            <summary>查看模型推理过程</summary>
            <div id="aiwb-live-reasoning-text" class="ai-reasoning-text"></div>
          </details>
          <div id="aiwb-live-body" class="md-body" style="line-height:1.75;font-size:14px;"><span class="muted">正在按业务问题检索台账数据，请稍候…</span></div>
          <div id="aiwb-live-token-footer" class="hidden"></div>
        </div>
      </section>
    `;

    const liveBadgeEl = resultHost.querySelector("#aiwb-live-badge");
    const liveMetaEl = resultHost.querySelector("#aiwb-live-meta");
    const liveNoticeEl = resultHost.querySelector("#aiwb-live-notice");
    const liveStepsEl = resultHost.querySelector("#aiwb-live-steps");
    const liveReasoningBox = resultHost.querySelector("#aiwb-live-reasoning");
    const liveReasoningTextEl = resultHost.querySelector("#aiwb-live-reasoning-text");
    const liveBodyEl = resultHost.querySelector("#aiwb-live-body");
    const liveTokenFooterEl = resultHost.querySelector("#aiwb-live-token-footer");

    const appendLiveStep = (icon, text, color = "#475569") => {
      if (!liveStepsEl) return null;
      const row = document.createElement("div");
      row.style.cssText = `padding:4px 8px;border-left:2px solid ${color};background:#f8fafc;border-radius:0 4px 4px 0;color:${color};`;
      row.innerHTML = `<span style="margin-right:6px;font-weight:600;">${esc(icon)}</span><span>${esc(text)}</span>`;
      liveStepsEl.appendChild(row);
      return row;
    };

    const reqId = makeRequestId("wb_inv");
    const scopeProjectIds = lastProjectId ? [lastProjectId] : null;
    const streamedSteps = [];
    const pendingCallRows = [];
    let fullContent = "";
    let fullReasoning = "";
    let metaPayload = null;
    let verifyPayload = null;
    let streamError = "";
    let finalPayload = null;

    const handleSseEvent = (evt) => {
      if (!evt || !evt.type) return;
      if (evt.type === "meta") {
        metaPayload = evt;
        currentInvestigationId = evt.investigation_id || "";
        const isRule = evt.mode === "deterministic_rules";
        if (liveBadgeEl) {
          liveBadgeEl.className = `badge ${isRule ? "badge-蓝" : "badge-ok"}`;
          liveBadgeEl.textContent = isRule ? "确定性规则引擎（离线）" : `深度调查 · ${evt.model || "DeepSeek"}`;
        }
        if (liveMetaEl && evt.max_rounds) {
          liveMetaEl.textContent = `上限 ${evt.max_rounds} 轮`;
        }
        if (evt.offline_notice && liveNoticeEl) {
          liveNoticeEl.className = "banner banner-orange";
          liveNoticeEl.style.marginBottom = "10px";
          liveNoticeEl.textContent = evt.offline_notice;
        }
        statusEl.textContent = isRule
          ? "已切换至离线确定性规则引擎，正在检索数据…"
          : `已连接 ${evt.model || "DeepSeek"}，正在执行自主调查…`;
      } else if (evt.type === "preflight" && evt.preflight) {
        const pf = evt.preflight;
        const msg = `范围预检：${pf.scope_label || "全部项目"} · 匹配 ${pf.matched_project_count ?? 0}/${pf.authorized_total_projects ?? 0} 个项目`;
        statusEl.textContent = msg;
        appendLiveStep("◎", msg, "#0369a1");
      } else if (evt.type === "plan" && evt.plan) {
        const pl = evt.plan;
        const msg = `已生成查询计划（${pl.step_count || 0} 步 · 模式 ${pl.answer_style || "report"}）：${pl.intent_summary || ""}`;
        statusEl.textContent = msg;
        appendLiveStep("☰", msg, "#4338ca");
      } else if (evt.type === "supplement") {
        const msg = `触发针对性补查：${evt.reason || evt.conflict_or_gap || "补充关键证据"}`;
        statusEl.textContent = msg;
        appendLiveStep("↻", msg, "#b45309");
      } else if (evt.type === "step_start") {
        const batchTxt = evt.batch ? `批次 ${evt.batch} · ` : "";
        const msg = `${batchTxt}第 ${evt.round}/${evt.max_rounds} 阶段执行中…`;
        if (liveMetaEl) liveMetaEl.textContent = msg;
        statusEl.textContent = msg;
      } else if (evt.type === "tool_call") {
        const stepObj = evt.data || evt;
        streamedSteps.push(stepObj);
        const label = stepObj.tool || "工具";
        const desc = stepObj.reason ? `${label}：${stepObj.reason}` : `正在调用 ${label}…`;
        statusEl.textContent = `第 ${streamedSteps.length} 步：${desc}`;
        pendingCallRows.push(appendLiveStep("…", desc, "#2563eb"));
      } else if (evt.type === "tool_result") {
        const stepObj = evt.data || evt;
        streamedSteps.push(stepObj);
        const ok = stepObj.ok !== false;
        const ms = typeof stepObj.elapsed_ms === "number" ? ` (${stepObj.elapsed_ms}ms)` : "";
        const evTag = stepObj.evidence_id ? `[${stepObj.evidence_id}] ` : "";
        const desc = `${evTag}${stepObj.summary || stepObj.tool || "检索完成"}${ms}`;
        statusEl.textContent = `已完成第 ${streamedSteps.length} 步调查：${desc}`;
        const prevRow = pendingCallRows.shift();
        if (prevRow) {
          prevRow.style.borderLeftColor = ok ? "#16a34a" : "#d97706";
          prevRow.style.color = ok ? "#166534" : "#92400e";
          const spans = prevRow.querySelectorAll("span");
          if (spans[0]) spans[0].textContent = ok ? "✓" : "!";
          if (spans[1]) spans[1].textContent = desc;
        } else {
          appendLiveStep(ok ? "✓" : "!", desc, ok ? "#166534" : "#92400e");
        }
      } else if (evt.type === "step" || evt.type === "tool") {
        const stepObj = evt.data || evt;
        streamedSteps.push(stepObj);
        const desc = `${stepObj.tool || evt.tool || evt.message || "检索数据"}`;
        statusEl.textContent = `已完成第 ${streamedSteps.length} 步调查：${desc}…`;
        appendLiveStep("✓", desc, "#166534");
      } else if (evt.type === "warning" && evt.message) {
        streamedSteps.push(evt);
        statusEl.textContent = evt.message;
        appendLiveStep("!", evt.message, "#d97706");
      } else if (evt.type === "reasoning" && evt.delta) {
        fullReasoning += (fullReasoning ? "\n\n" : "") + evt.delta;
        if (liveReasoningBox && liveReasoningTextEl) {
          liveReasoningBox.classList.remove("hidden");
          liveReasoningTextEl.textContent = fullReasoning;
        }
      } else if (evt.type === "content" && evt.delta) {
        fullContent += evt.delta;
        if (liveBodyEl) liveBodyEl.innerHTML = renderMarkdown(fullContent);
      } else if (evt.type === "verification") {
        verifyPayload = evt;
      } else if (evt.type === "error") {
        streamError = evt.message || evt.error || "调查中断";
        appendLiveStep("✕", `调查异常：${streamError}`, "#dc2626");
      } else if (evt.type === "done" || evt.type === "result" || evt.type === "final") {
        finalPayload = evt.data || evt;
        if (liveTokenFooterEl && finalPayload?.usage_stats) {
          liveTokenFooterEl.className = "";
          liveTokenFooterEl.innerHTML = renderTokenFooterHtml(finalPayload);
        }
      }
    };

    try {
      const resp = await fetch("/api/ai/investigate/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: activeAbortController.signal,
        body: JSON.stringify({
          question: q,
          scope_project_ids: scopeProjectIds,
          scope_override: scopeOverride,
          request_id: reqId,
        }),
      });
      if (!resp.ok) {
        const errBody = await resp.json().catch(() => ({}));
        throw new Error(errBody.detail || errBody.error || errBody.message || `调查请求失败 (${resp.status})`);
      }
      const reader = resp.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buf = "";


      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const chunks = buf.split("\n\n");
        buf = chunks.pop() || "";
        for (const chunk of chunks) {
          const lines = chunk.split("\n").filter((l) => l.startsWith("data:"));
          for (const line of lines) {
            const raw = line.slice(5).trim();
            if (!raw || raw === "[DONE]") continue;
            let evt = null;
            try {
              evt = JSON.parse(raw);
            } catch {
              continue;
            }
            handleSseEvent(evt);
          }
        }
      }
      if (buf.trim()) {
        const lines = buf.split("\n").filter((l) => l.startsWith("data:"));
        for (const line of lines) {
          const raw = line.slice(5).trim();
          if (!raw || raw === "[DONE]") continue;
          try {
            handleSseEvent(JSON.parse(raw));
          } catch {
            // ignore trailing non-JSON keepalive
          }
        }
      }

      if (streamError && !fullContent && !(finalPayload && (finalPayload.content || finalPayload.answer))) {
        throw new Error(streamError);
      }

      if (!finalPayload) {
        // 回退到同步端点确保结果完整
        finalPayload = await api("/api/ai/investigate", {
          method: "POST",
          body: JSON.stringify({
            question: q,
            scope_project_ids: scopeProjectIds,
            scope_override: scopeOverride,
            request_id: reqId,
          }),
        });
      }

      const mergedVer = finalPayload.verification || verifyPayload || {};
      const mergedFindings =
        (Array.isArray(finalPayload.findings) && finalPayload.findings.length ? finalPayload.findings : null) ||
        mergedVer.findings ||
        [];
      finalPayload = {
        ...finalPayload,
        content: fullContent || finalPayload.content || finalPayload.markdown_content || finalPayload.answer || "",
        reasoning_content: fullReasoning || finalPayload.reasoning_content || "",
        verification: mergedVer,
        findings: mergedFindings,
        steps: streamedSteps.length ? streamedSteps : (finalPayload.steps || finalPayload.round_logs || []),
        mode: finalPayload.mode || metaPayload?.mode || "llm",
        model: finalPayload.model || metaPayload?.model || "",
      };

      lastResult = finalPayload;
      const secInfo = finalPayload.latency_ms ? ` · 用时 ${(finalPayload.latency_ms / 1000).toFixed(1)}s` : "";
      statusEl.textContent = `分析完成${secInfo}。`;
      renderResultPanel(finalPayload);
    } catch (err) {
      if (err.name === "AbortError") {
        statusEl.textContent = "已手动停止当前调查。";
      } else {
        statusEl.textContent = `调查失败：${err.message}`;
        toast(err.message, "err");
      }
    } finally {
      runBtn.disabled = false;
      stopBtn.classList.add("hidden");
      activeAbortController = null;
      currentInvestigationId = "";
    }
  }

  body.querySelectorAll("[data-aiwb-quick]").forEach((btn) => {
    btn.addEventListener("click", () => {
      qInput.value = btn.dataset.aiwbQuick;
      runInvestigation(qInput.value);
    });
  });

  body.querySelector("#aiwb-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    runInvestigation(qInput.value);
  });

  stopBtn?.addEventListener("click", () => {
    if (currentInvestigationId) {
      fetch(`/api/ai/investigate/${encodeURIComponent(currentInvestigationId)}/stop`, {
        method: "POST",
      }).catch(() => {});
    }
    if (activeAbortController) activeAbortController.abort();
  });

  if (lastResult && !autoRun) {
    renderResultPanel(lastResult);
  }
  if (autoRun && initialQ) {
    await runInvestigation(initialQ);
  }
}

async function renderReportsSubtab(body, switchView) {
  body.innerHTML = `<div class="muted" style="padding:16px;">正在加载已保存的经营调查报告…</div>`;
  try {
    const res = await api("/api/ai/reports?limit=30");
    let items = res.items || res.reports || [];
    body.innerHTML = `
      <div id="aiwb-rep-list-host"></div>
      <div id="aiwb-report-detail-host"></div>
    `;

    const listHost = body.querySelector("#aiwb-rep-list-host");
    const detailHost = body.querySelector("#aiwb-report-detail-host");

    async function deleteReport(rid, title) {
      const label = title ? `（${title}）` : "";
      if (!window.confirm(`确认永久删除报告 #${rid}${label}？删除后不可恢复。`)) return;
      try {
        await api(`/api/ai/reports/${rid}`, { method: "DELETE" });
        if (Number(selectedReportDetail?.id) === Number(rid)) {
          selectedReportDetail = null;
        }
        toast(`已删除报告 #${rid}`);
        await renderReportsSubtab(body, switchView);
      } catch (err) {
        toast("删除失败：" + err.message, "err");
      }
    }

    function renderReportListPanel(listItems) {
      listHost.innerHTML = `
        <section class="data-panel">
          <div class="data-panel-header">
            <h2 class="data-panel-title">已保存经营调查报告（${listItems.length} 份）</h2>
          </div>
          ${listItems.length ? `
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>报告标题 / 经营问题</th>
                    <th>核验状态</th>
                    <th>创建时间</th>
                    <th class="col-actions">操作</th>
                  </tr>
                </thead>
                <tbody>
                  ${listItems.map((r) => `
                    <tr>
                      <td class="num">#${r.id}</td>
                      <td><strong>${esc(r.title || r.question || "未命名报告")}</strong></td>
                      <td>${verificationBadge(r.verification?.status || r.verification_status || r.status)}</td>
                      <td class="muted">${esc(r.created_at || "—")}</td>
                      <td>
                        <div class="row-actions">
                          <button type="button" class="btn btn-primary btn-xs" data-rep-open="${r.id}">查看与追问</button>
                          <a class="btn btn-secondary btn-xs" href="/api/ai/reports/${r.id}/export?fmt=markdown" download>导出 MD</a>
                          <button type="button" class="btn btn-ghost btn-xs" style="color:#dc2626;" data-rep-del="${r.id}" data-rep-title="${esc(r.title || r.question || "")}">删除</button>
                        </div>
                      </td>
                    </tr>
                  `).join("")}
                </tbody>
              </table>
            </div>
          ` : `<div class="detail-panel-body"><div class="empty-state">暂无已保存的调查报告，请在「自由提问与深度调查」完成后保存。</div></div>`}
        </section>
      `;
      listHost.querySelectorAll("[data-rep-open]").forEach((btn) => {
        btn.addEventListener("click", () => openReport(Number(btn.dataset.repOpen)));
      });
      listHost.querySelectorAll("[data-rep-del]").forEach((btn) => {
        btn.addEventListener("click", () => deleteReport(Number(btn.dataset.repDel), btn.dataset.repTitle || ""));
      });
    }

    async function refreshReportsList() {
      try {
        const nextRes = await api("/api/ai/reports?limit=30");
        items = nextRes.items || nextRes.reports || [];
        renderReportListPanel(items);
      } catch (_err) {
        // 追问后静默刷新列表失败不影响已展开的报告详情与追问输出
      }
    }

    async function openReport(rid) {
      detailHost.innerHTML = `<div class="muted" style="padding:12px;">正在加载报告 #${rid}…</div>`;
      try {
        const rep = await api(`/api/ai/reports/${rid}`);
        selectedReportDetail = rep;
        const repMd = rep.markdown_content || rep.content || rep.answer || rep.report_markdown || rep.summary || "";
        const repSteps = rep.report?.round_logs || rep.round_logs || [];
        const processHtml = renderProcessDetailsHtml(
          { model: rep.model || rep.report?.model, usage_stats: rep.report?.usage_stats },
          repSteps,
          ""
        );
        detailHost.innerHTML = `
          <section class="data-panel">
            <div class="data-panel-header">
              <div>
                <h2 class="data-panel-title">#${rep.id} ${esc(rep.title || rep.question || "")}</h2>
                <div class="data-panel-caption">创建于 ${esc(rep.created_at || "")} · ${verificationBadge(rep.verification?.status || rep.verification_status || rep.status)}</div>
              </div>
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                <a class="btn btn-secondary btn-sm" href="/api/ai/reports/${rep.id}/export?fmt=markdown" download>导出 Markdown</a>
                <button type="button" class="btn btn-ghost btn-sm" style="color:#dc2626;" data-rep-del="${rep.id}" data-rep-title="${esc(rep.title || rep.question || "")}">删除报告</button>
              </div>
            </div>
            <div class="detail-panel-body">
              <div class="md-body" style="line-height:1.75;font-size:14px;">${renderMarkdown(repMd)}</div>
              ${processHtml}
              <div class="sub-panel" style="margin-top:14px;">
                <div style="font-weight:600;font-size:13.5px;margin-bottom:8px;">基于本报告继续追问</div>
                <form id="aiwb-rep-followup-form" style="display:flex;gap:8px;align-items:center;">
                  <input id="aiwb-rep-followup-input" type="text" placeholder="输入追问问题，例如：把相关项目的明细与责任人列出来" autocomplete="off" style="flex:1;" />
                  <button type="submit" class="btn btn-primary btn-sm" id="aiwb-rep-followup-submit">发送追问</button>
                </form>
                <div id="aiwb-rep-followup-out" style="display:flex;flex-direction:column;gap:10px;margin-top:12px;"></div>
              </div>
            </div>
          </section>
        `;

        detailHost.querySelectorAll("[data-rep-del]").forEach((btn) => {
          btn.addEventListener("click", () => deleteReport(Number(btn.dataset.repDel), btn.dataset.repTitle || ""));
        });

        const fuForm = detailHost.querySelector("#aiwb-rep-followup-form");
        const fuInput = detailHost.querySelector("#aiwb-rep-followup-input");
        const fuSubmit = detailHost.querySelector("#aiwb-rep-followup-submit");
        const fuOut = detailHost.querySelector("#aiwb-rep-followup-out");

        fuForm?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const q = (fuInput?.value || "").trim();
          if (!q) {
            fuInput?.focus();
            return;
          }
          fuInput.disabled = true;
          fuSubmit.disabled = true;
          fuSubmit.textContent = "追问分析中…";

          const card = document.createElement("div");
          card.style.cssText = "padding:12px;border:1px solid #dbeafe;border-radius:6px;background:#f8fafc;";
          card.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
              <strong style="font-size:13.5px;">追问：${esc(q)}</strong>
              <span class="badge badge-蓝" data-fu-status>分析中…</span>
            </div>
            <div class="muted" data-fu-body style="font-size:13.5px;">正在结合原报告结论与实时台账进行分析…</div>
          `;
          fuOut.appendChild(card);
          card.scrollIntoView({ behavior: "smooth", block: "nearest" });

          try {
            const fuRes = await api(`/api/ai/reports/${rep.id}/followup`, {
              method: "POST",
              body: JSON.stringify({
                question: q,
                finding_id: "",
                request_id: makeRequestId("rep_fu"),
              }),
            });
            const ansMd = fuRes.content || fuRes.answer || "";
            const fuProcess = renderProcessDetailsHtml(
              fuRes,
              fuRes.round_logs || fuRes.steps || [],
              fuRes.reasoning_content || ""
            );
            const savedTag = fuRes.saved_report?.id
              ? `<span class="muted" style="font-size:12px;margin-left:6px;">已存档为 #${fuRes.saved_report.id}</span>`
              : "";
            card.style.borderColor = "#e2e8f0";
            card.style.background = "#ffffff";
            card.innerHTML = `
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
                <strong style="font-size:13.5px;">追问：${esc(q)}</strong>
                <div style="display:flex;align-items:center;gap:4px;">
                  ${verificationBadge(fuRes.verification?.status || "verified")}
                  ${savedTag}
                </div>
              </div>
              <div class="md-body" style="line-height:1.75;font-size:14px;">${renderMarkdown(ansMd)}</div>
              ${fuProcess}
            `;
            fuInput.value = "";
            await refreshReportsList();
          } catch (err) {
            const stEl = card.querySelector("[data-fu-status]");
            const bodyEl = card.querySelector("[data-fu-body]");
            if (stEl) {
              stEl.className = "badge badge-红";
              stEl.textContent = "失败";
            }
            if (bodyEl) {
              bodyEl.innerHTML = `<div class="banner banner-red">追问失败：${esc(err.message)}</div>`;
            }
          } finally {
            fuInput.disabled = false;
            fuSubmit.disabled = false;
            fuSubmit.textContent = "发送追问";
            fuInput.focus();
          }
        });
      } catch (err) {
        detailHost.innerHTML = `<div class="banner banner-red">加载报告失败：${esc(err.message)}</div>`;
      }
    }

    renderReportListPanel(items);
    if (selectedReportDetail?.id && !items.some((r) => Number(r.id) === Number(selectedReportDetail.id))) {
      selectedReportDetail = null;
    }
    if (selectedReportDetail?.id) {
      await openReport(selectedReportDetail.id);
    }
  } catch (err) {
    body.innerHTML = `<div class="banner banner-red">加载报告列表失败：${esc(err.message)}</div>`;
  }
}

async function renderProactiveSubtab(body, switchView) {
  body.innerHTML = `<div class="muted" style="padding:16px;">正在加载 AI 主动经营发现…</div>`;
  try {
    const res = await api("/api/ai/proactive/findings?include_retracted=false&limit=50");
    const items = res.items || res.findings || [];
    body.innerHTML = `
      <section class="data-panel">
        <div class="data-panel-header">
          <div>
            <h2 class="data-panel-title">AI 主动巡检线索（${items.length} 项）</h2>
            <div class="data-panel-caption">主动巡检线索统一汇入「风险诊断」进行事实核验与转正</div>
          </div>
          <div style="display:flex;gap:8px;align-items:center;">
            <button type="button" class="btn btn-secondary btn-sm" id="aiwb-goto-cases-proactive">去风险诊断核验 →</button>
            <button type="button" class="btn btn-primary btn-sm" id="aiwb-run-proactive">立即执行主动巡检</button>
          </div>
        </div>
        ${items.length ? `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>严重度</th>
                  <th>异常主题与摘要</th>
                  <th>状态</th>
                  <th>发现时间</th>
                  <th class="col-actions">操作</th>
                </tr>
              </thead>
              <tbody>
                ${items.map((f) => {
                  const st = String(f.status || "");
                  const isAnnotated = st === "已标注" || st === "acknowledged";
                  const isDismissed = st === "已忽略" || st === "dismissed";
                  return `
                  <tr>
                    <td>${severityBadge(f.severity)}</td>
                    <td>
                      <div><strong>${esc(f.title || f.finding_type || "")}</strong></div>
                      <div class="muted" style="font-size:12px;">${esc(f.summary || "")}</div>
                    </td>
                    <td><span class="badge badge-status">${esc(f.status || "待核验")}</span></td>
                    <td class="muted">${esc(f.detected_at || f.created_at || "—")}</td>
                    <td>
                      <div class="row-actions">
                        <button type="button" class="btn btn-secondary btn-xs" data-pf-diag="${f.id}">风险诊断核验</button>
                        <button type="button" class="btn btn-primary btn-xs" data-pf-investigate="${esc(f.title || f.summary || "")}">深度调查</button>
                        ${!isAnnotated && f.status !== "已转正式风险" ? `<button type="button" class="btn btn-secondary btn-xs" data-pf-ack="${f.id}">已阅</button>` : ""}
                        ${!isDismissed && f.status !== "已转正式风险" ? `<button type="button" class="btn btn-ghost btn-xs" data-pf-dismiss="${f.id}">忽略</button>` : ""}
                      </div>
                    </td>
                  </tr>
                `;
                }).join("")}
              </tbody>
            </table>
          </div>
        ` : `<div class="detail-panel-body"><div class="empty-state">当前暂无未处理的主动发现，可点击右上角「立即执行主动巡检」触发全库扫描。</div></div>`}
      </section>
    `;

    body.querySelector("#aiwb-run-proactive")?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = "巡检中…";
      try {
        await api("/api/ai/proactive/run", { method: "POST", body: JSON.stringify({}) });
        toast("主动经营巡检已完成");
        await renderProactiveSubtab(body, switchView);
      } catch (err) {
        toast("巡检失败：" + err.message, "err");
        btn.disabled = false;
        btn.textContent = "立即执行主动巡检";
      }
    });

    body.querySelector("#aiwb-goto-cases-proactive")?.addEventListener("click", () => {
      switchView("cases", null, { routeContext: { tab: "proactive" } });
    });
    body.querySelectorAll("[data-pf-diag]").forEach((btn) => {
      btn.addEventListener("click", () => {
        switchView("cases", null, { routeContext: { finding_id: Number(btn.dataset.pfDiag) } });
      });
    });
    body.querySelectorAll("[data-pf-investigate]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.pendingWorkbenchQuestion = `请深入调查主动发现的经营异常：${btn.dataset.pfInvestigate}`;
        state.aiWorkbenchTab = "investigate";
        renderAIWorkbench(switchView);
      });
    });

    const reviewFinding = async (id, action) => {
      try {
        await api(`/api/ai/proactive/findings/${id}/review`, {
          method: "POST",
          body: JSON.stringify({ action, note: "" }),
        });
        toast(action === "annotate" ? "已标注该线索" : "已忽略该线索");
        await renderProactiveSubtab(body, switchView);
      } catch (err) {
        toast(err.message, "err");
      }
    };
    body.querySelectorAll("[data-pf-ack]").forEach((btn) => {
      btn.addEventListener("click", () => reviewFinding(Number(btn.dataset.pfAck), "annotate"));
    });
    body.querySelectorAll("[data-pf-dismiss]").forEach((btn) => {
      btn.addEventListener("click", () => reviewFinding(Number(btn.dataset.pfDismiss), "dismiss"));
    });
  } catch (err) {
    body.innerHTML = `<div class="banner banner-red">加载主动发现失败：${esc(err.message)}</div>`;
  }
}
