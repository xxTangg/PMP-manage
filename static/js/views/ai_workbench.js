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
let lastResult = null;
let lastQuestion = "";
let lastProjectId = null;
let savedReportId = null;
let selectedReportDetail = null;

function makeRequestId(prefix = "wb") {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function verificationBadge(status) {
  const s = String(status || "").toLowerCase();
  if (s === "verified" || s === "passed") return `<span class="badge badge-ok">已核验</span>`;
  if (s === "partial" || s === "warning") return `<span class="badge badge-黄">部分核验</span>`;
  if (s === "failed" || s === "unverified" || s === "rejected") return `<span class="badge badge-红">待核查</span>`;
  return `<span class="badge badge-status">${esc(status || "未核验")}</span>`;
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
          const evList = Array.isArray(f.evidence) ? f.evidence : (Array.isArray(f.evidences) ? f.evidences : (Array.isArray(f.evidence_ids) ? f.evidence_ids : []));
          const graphPath = f.graph_path || null;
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

function renderAuditTraceHtml(steps) {
  if (!Array.isArray(steps) || !steps.length) return "";
  return `
    <details class="sub-panel" style="margin-top:12px;">
      <summary style="cursor:pointer;font-weight:600;">查看调查过程与底层查询审计（共 ${steps.length} 步）</summary>
      <div style="margin-top:8px;display:flex;flex-direction:column;gap:8px;">
        ${steps.map((s, idx) => `
          <div style="padding:8px 10px;border:1px solid #e5e7eb;border-radius:4px;background:#f8fafc;font-size:12px;">
            <div><strong>第 ${idx + 1} 步 · ${esc(s.tool || s.action || s.type || "step")}</strong>
              ${s.duration_ms != null ? `<span class="muted" style="margin-left:6px;">${s.duration_ms}ms</span>` : ""}
            </div>
            ${s.input || s.query || s.sql || s.cypher ? `<pre style="margin:4px 0;white-space:pre-wrap;word-break:break-all;background:#fff;padding:6px;border-radius:4px;">${esc(s.sql || s.cypher || s.query || (typeof s.input === "string" ? s.input : JSON.stringify(s.input, null, 2)))}</pre>` : ""}
            ${s.summary ? `<div class="muted">${esc(s.summary)}</div>` : ""}
          </div>
        `).join("")}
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
    const answerMd = res.answer || res.summary || res.report_markdown || "";
    const findings = res.findings || [];
    const steps = res.steps || res.trace || [];
    const ver = res.verification || {};
    const vStatus = ver.status || res.verification_status || "partial";
    const chartSpec = res.chart_spec || null;

    resultHost.innerHTML = `
      <section class="data-panel">
        <div class="data-panel-header">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <h2 class="data-panel-title">经营调查结论</h2>
            ${verificationBadge(vStatus)}
            ${ver.passed_count != null ? `<span class="muted" style="font-size:12px;">核验通过 ${ver.passed_count}/${ver.total_count || findings.length}</span>` : ""}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" id="aiwb-save-report">${savedReportId ? `已保存 (#${savedReportId})` : "保存为报告"}</button>
            ${savedReportId ? `<a class="btn btn-ghost btn-sm" href="/api/ai/reports/${savedReportId}/export?fmt=markdown" download>导出 Markdown</a>` : ""}
          </div>
        </div>
        <div class="detail-panel-body">
          <div class="md-body">${renderMarkdown(answerMd)}</div>
          ${chartSpec ? `<div id="aiwb-chart-box" style="width:100%;height:320px;margin-top:12px;"></div>` : ""}
          ${renderFindingsHtml(findings, savedReportId, switchView)}
          ${renderAuditTraceHtml(steps)}
          ${renderTokenUsageHtml(res.usage, { mode: res.mode || "", latencyMs: res.latency_ms || 0, rounds: res.rounds_used || 0 })}
        </div>
      </section>
    `;

    if (chartSpec) {
      try {
        initChart("aiwb-chart-box", chartSpec);
      } catch {
        // ignore chart render errors on partial specs
      }
    }

    resultHost.querySelector("#aiwb-save-report")?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        const saved = await api("/api/ai/reports", {
          method: "POST",
          body: JSON.stringify({
            title: lastQuestion.slice(0, 60) || "AI 经营调查报告",
            question: lastQuestion,
            project_id: lastProjectId || null,
            answer: answerMd,
            findings,
            steps,
            operator: getOperator(),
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

  async function runInvestigation(questionText) {
    const q = String(questionText || "").trim();
    if (!q) {
      toast("请输入经营分析问题", "info");
      return;
    }
    if (activeAbortController) {
      activeAbortController.abort();
    }
    activeAbortController = new AbortController();
    lastQuestion = q;
    lastProjectId = projSel.value ? Number(projSel.value) : null;
    savedReportId = null;

    runBtn.disabled = true;
    stopBtn.classList.remove("hidden");
    statusEl.textContent = "正在执行跨项目经营调查与数据核验…";

    const reqId = makeRequestId("wb_inv");
    const streamedSteps = [];

    try {
      const resp = await fetch("/api/ai/investigate/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: activeAbortController.signal,
        body: JSON.stringify({
          question: q,
          scope_project_ids: lastProjectId ? [Number(lastProjectId)] : null,
          request_id: reqId,
        }),
      });
      if (!resp.ok) {
        throw new Error(`调查请求失败 (${resp.status})`);
      }
      const reader = resp.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buf = "";
      let finalPayload = null;
      let streamedContent = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const chunks = buf.split("\n\n");
        buf = chunks.pop() || "";
        for (const chunk of chunks) {
          const line = chunk.split("\n").find((l) => l.startsWith("data:"));
          if (!line) continue;
          const raw = line.slice(5).trim();
          if (!raw || raw === "[DONE]") continue;
          try {
            const evt = JSON.parse(raw);
            if (evt.type === "content" && evt.delta) {
              streamedContent += evt.delta;
            } else if (evt.type === "step" || evt.type === "tool" || evt.type === "tool_result") {
              streamedSteps.push(evt.data || evt);
              statusEl.textContent = `已完成第 ${streamedSteps.length} 步调查：${evt.summary || evt.data?.tool || evt.tool || evt.message || "检索数据"}…`;
            } else if (evt.type === "done" || evt.type === "result" || evt.type === "final") {
              finalPayload = evt.data || evt;
            } else if (evt.type === "error") {
              throw new Error(evt.message || evt.error || "调查中断");
            }
          } catch (parseErr) {
            if (parseErr.message && parseErr.message !== "Unexpected end of JSON input") {
              // ignore non-JSON keepalive lines
            }
          }
        }
      }
      if (finalPayload && streamedContent && !finalPayload.answer && !finalPayload.content) {
        finalPayload.answer = streamedContent;
      }

      if (!finalPayload) {
        // 回退到同步端点确保结果完整
        finalPayload = await api("/api/ai/investigate", {
          method: "POST",
          body: JSON.stringify({
            question: q,
            scope_project_ids: lastProjectId ? [Number(lastProjectId)] : null,
            request_id: reqId,
          }),
        });
      }
      if (!finalPayload.steps && streamedSteps.length) {
        finalPayload.steps = streamedSteps;
      }
      lastResult = finalPayload;
      statusEl.textContent = `调查完成 · 共执行 ${(finalPayload.steps || []).length} 步工具验证。`;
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
    const items = res.items || res.reports || [];
    body.innerHTML = `
      <section class="data-panel">
        <div class="data-panel-header">
          <h2 class="data-panel-title">已保存经营调查报告（${items.length} 份）</h2>
        </div>
        ${items.length ? `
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
                ${items.map((r) => `
                  <tr>
                    <td class="num">#${r.id}</td>
                    <td><strong>${esc(r.title || r.question || "未命名报告")}</strong></td>
                    <td>${verificationBadge(r.verification_status || r.status)}</td>
                    <td class="muted">${esc(r.created_at || "—")}</td>
                    <td>
                      <div class="row-actions">
                        <button type="button" class="btn btn-primary btn-xs" data-rep-open="${r.id}">查看与追问</button>
                        <a class="btn btn-secondary btn-xs" href="/api/ai/reports/${r.id}/export?fmt=markdown" download>导出 MD</a>
                      </div>
                    </td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        ` : `<div class="detail-panel-body"><div class="empty-state">暂无已保存的调查报告，请在「自由提问与深度调查」完成后保存。</div></div>`}
      </section>
      <div id="aiwb-report-detail-host"></div>
    `;

    const detailHost = body.querySelector("#aiwb-report-detail-host");
    async function openReport(rid) {
      detailHost.innerHTML = `<div class="muted" style="padding:12px;">正在加载报告 #${rid}…</div>`;
      try {
        const rep = await api(`/api/ai/reports/${rid}`);
        selectedReportDetail = rep;
        const findings = rep.findings || [];
        detailHost.innerHTML = `
          <section class="data-panel">
            <div class="data-panel-header">
              <div>
                <h2 class="data-panel-title">#${rep.id} ${esc(rep.title || rep.question || "")}</h2>
                <div class="data-panel-caption">创建于 ${esc(rep.created_at || "")} · ${verificationBadge(rep.verification_status || rep.status)}</div>
              </div>
              <a class="btn btn-secondary btn-sm" href="/api/ai/reports/${rep.id}/export?fmt=markdown" download>导出 Markdown</a>
            </div>
            <div class="detail-panel-body">
              <div class="md-body">${renderMarkdown(rep.answer || rep.report_markdown || rep.summary || "")}</div>
              ${renderFindingsHtml(findings, rep.id, switchView)}
              <div id="aiwb-rep-followup-out"></div>
            </div>
          </section>
        `;
        bindFindingActions(detailHost, findings, rep.id, switchView, async (rId, fid, followQ) => {
          const out = detailHost.querySelector("#aiwb-rep-followup-out");
          out.innerHTML = `<div class="muted" style="margin-top:10px;">正在针对 ${esc(fid)} 执行定向追问…</div>`;
          try {
            const fu = await api(`/api/ai/reports/${rId}/followup`, {
              method: "POST",
              body: JSON.stringify({ finding_id: fid, question: followQ, request_id: makeRequestId("rep_fu") }),
            });
            out.innerHTML = `
              <div class="sub-panel" style="margin-top:10px;">
                <h4>针对 ${esc(fid)} 的定向追问结果</h4>
                <div class="md-body">${renderMarkdown(fu.answer || fu.summary || "")}</div>
              </div>
            `;
          } catch (err) {
            out.innerHTML = `<div class="banner banner-red">追问失败：${esc(err.message)}</div>`;
          }
        });
      } catch (err) {
        detailHost.innerHTML = `<div class="banner banner-red">加载报告失败：${esc(err.message)}</div>`;
      }
    }

    body.querySelectorAll("[data-rep-open]").forEach((btn) => {
      btn.addEventListener("click", () => openReport(Number(btn.dataset.repOpen)));
    });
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
                ${items.map((f) => `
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
                        ${f.status !== "已忽略" && f.status !== "已转正式风险" ? `<button type="button" class="btn btn-ghost btn-xs" data-pf-dismiss="${f.id}">忽略</button>` : ""}
                      </div>
                    </td>
                  </tr>
                `).join("")}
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
