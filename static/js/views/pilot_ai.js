/**
 * 页面 2【AI 经营分析】（基于 4 层字段血缘底座 + 真实 DeepSeek）
 * - 一键生成深度经营归因报告（mode='diagnosis'）+ 自由追问（mode='qa'）
 * - 严格只读：仅消费阶段 A 的 LineageFactPacket / trace_lineage / simulate_what_if
 * - 严禁伪造 LLM 回复：未配置 DEEPSEEK_API_KEY 时明确提示 HTTP 503 配置指引
 * - 报告中所有 lineage://project/<id> 与 lineage://kpi/<target> 链接均可点击直接穿透到阶段 A 血缘抽屉
 */

import { api, esc, toast } from "../api.js?v=5.3.0";
import { openPilotDetailDrawer, openPortfolioLineageDrawer } from "./pilot_overview.js?v=6.0.0";

const aiState = {
  year: "all",
  loading: false,
  lastResult: null,
  lastError: null,
  question: "",
};

const QUICK_QUESTIONS = [
  "如果能源集团本月收回 200 万尾款，部门净垫资和已验收未回款会降多少？",
  "按甲方和负责人盘点，谁手上的高危和垫资压力最大？",
  "老旧安全网关补填 60 万人工和 10 万预计还要花后，真实盈亏和评级会怎么变？",
  "哪些项目存在缺数或假盈利风险，应该怎么排催交底的优先级？",
];

function fmtWan(val, emptyText = "—") {
  if (val === null || val === undefined || val === "") return emptyText;
  const num = Number(val);
  if (Number.isNaN(num)) return emptyText;
  return `${Number(num.toFixed(2))}`;
}

/**
 * 轻量安全 Markdown 渲染器：支持标题、粗体、行内代码、无序/有序列表、简单表格，
 * 并将 `[文本](lineage://project/12)` 与 `[文本](lineage://kpi/accepted_uncollected)` 渲染为可点击血缘穿透按钮。
 */
function renderInline(text) {
  let out = esc(text);
  // 血缘穿透链接：[label](lineage://project/12) 或 [label](lineage://kpi/total_net_advance)
  out = out.replace(
    /\[([^\]]+)\]\(lineage:\/\/(project|kpi)\/([a-zA-Z0-9_-]+)\)/g,
    (_, label, kind, id) => {
      const icon = kind === "project" ? "🔍" : "📊";
      return `<button type="button" class="pilot-lineage-chip is-${kind}" data-ai-lineage-kind="${kind}" data-ai-lineage-id="${id}" title="点击穿透查看字段血缘">${icon} ${label}</button>`;
    }
  );
  // 粗体
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  // 行内代码
  out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
  return out;
}

function renderMarkdownWithLineage(mdText) {
  const lines = String(mdText || "").replace(/\r\n/g, "\n").split("\n");
  const html = [];
  let inUl = false;
  let inOl = false;
  let inTable = false;
  let tableRows = [];

  const closeLists = () => {
    if (inUl) {
      html.push("</ul>");
      inUl = false;
    }
    if (inOl) {
      html.push("</ol>");
      inOl = false;
    }
  };

  const flushTable = () => {
    if (!inTable || tableRows.length === 0) {
      inTable = false;
      tableRows = [];
      return;
    }
    const header = tableRows[0];
    const body = tableRows.slice(1).filter((r) => !r.every((c) => /^:?-+:?$/.test(c.trim())));
    html.push(`<div class="pilot-table-wrap"><table class="pilot-mini-table pilot-ai-md-table"><thead><tr>${
      header.map((c) => `<th>${renderInline(c.trim())}</th>`).join("")
    }</tr></thead><tbody>${
      body.map((r) => `<tr>${r.map((c) => `<td>${renderInline(c.trim())}</td>`).join("")}</tr>`).join("")
    }</tbody></table></div>`);
    inTable = false;
    tableRows = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      closeLists();
      flushTable();
      continue;
    }
    if (line.startsWith("|") && line.endsWith("|")) {
      closeLists();
      const cells = line.slice(1, -1).split("|");
      inTable = true;
      tableRows.push(cells);
      continue;
    }
    flushTable();

    const hMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      closeLists();
      const level = Math.min(4, Math.max(2, hMatch[1].length + 1));
      html.push(`<h${level} class="pilot-ai-md-h">${renderInline(hMatch[2])}</h${level}>`);
      continue;
    }

    const ulMatch = line.match(/^[-*•]\s+(.+)$/);
    if (ulMatch) {
      if (inOl) {
        html.push("</ol>");
        inOl = false;
      }
      if (!inUl) {
        html.push('<ul class="pilot-ai-md-list">');
        inUl = true;
      }
      html.push(`<li>${renderInline(ulMatch[1])}</li>`);
      continue;
    }

    const olMatch = line.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      if (inUl) {
        html.push("</ul>");
        inUl = false;
      }
      if (!inOl) {
        html.push('<ol class="pilot-ai-md-list">');
        inOl = true;
      }
      html.push(`<li>${renderInline(olMatch[1])}</li>`);
      continue;
    }

    closeLists();
    html.push(`<p class="pilot-ai-md-p">${renderInline(line)}</p>`);
  }

  closeLists();
  flushTable();
  return html.join("\n");
}

function renderSimulationCards(simulations) {
  if (!Array.isArray(simulations) || simulations.length === 0) return "";
  const deltaBadge = (val, unit = "万") => {
    if (val === null || val === undefined || Number(val) === 0) return `<span class="muted">无变化</span>`;
    const num = Number(val);
    return `<strong>${num > 0 ? `+${num}` : `${num}`} ${unit}</strong>`;
  };
  return `
    <div class="pilot-ai-sim-block">
      <div class="pilot-panel-title">AI 触发的假设推演对比（纯内存 What-If，绝不修改真实台账）</div>
      <div class="pilot-ai-sim-grid">
        ${simulations.map((sim) => {
          const pb = sim.before?.project || {};
          const pa = sim.after?.project || {};
          const pd = sim.delta?.project || {};
          const portB = sim.before?.portfolio || {};
          const portA = sim.after?.portfolio || {};
          const portD = sim.delta?.portfolio || {};
          return `
            <div class="pilot-ai-sim-card">
              <div class="pilot-ai-sim-head">
                <button type="button" class="pilot-lineage-chip is-project" data-ai-lineage-kind="project" data-ai-lineage-id="${sim.project_id}">
                  🔍 ${esc(sim.project_name)}
                </button>
                ${pd.rating_flipped ? `<span class="pilot-pill pilot-pill-warning">评级翻转</span>` : ""}
              </div>
              <div class="pilot-ai-sim-summary">${esc(sim.impact_summary || "")}</div>
              <div class="pilot-whatif-kv">
                <span>项目盈亏判断</span>
                <span>${esc(pb.profit_label || "—")} → <strong>${esc(pa.profit_label || "—")}</strong></span>
              </div>
              <div class="pilot-whatif-kv">
                <span>部门净垫资</span>
                <span>${fmtWan(portB.total_net_advance_wan, "0")} 万 → <strong>${fmtWan(portA.total_net_advance_wan, "0")} 万</strong>（${deltaBadge(portD.total_net_advance_wan)}）</span>
              </div>
              <div class="pilot-whatif-kv">
                <span>已验收未回款</span>
                <span>${fmtWan(portB.accepted_uncollected_wan, "0")} 万 → <strong>${fmtWan(portA.accepted_uncollected_wan, "0")} 万</strong>（${deltaBadge(portD.accepted_uncollected_wan)}）</span>
              </div>
              <div class="pilot-whatif-kv">
                <span>高危项数 / 毛利率</span>
                <span>${portB.loss_or_risk_count ?? 0} → <strong>${portA.loss_or_risk_count ?? 0} 项</strong> · ${portB.overall_margin_pct ?? "—"}% → <strong>${portA.overall_margin_pct ?? "—"}%</strong></span>
              </div>
            </div>
          `;
        }).join("")}
      </div>
    </div>
  `;
}

export async function renderPilotAI(switchView) {
  const container = document.getElementById("view-pilot_ai");
  if (!container) return;

  container.innerHTML = `<div class="empty-state" style="padding:36px;">正在初始化 AI 经营分析师...</div>`;

  let statusData = { enabled: false, model: "deepseek-flash", message: "" };
  let availableYears = [];
  let projectCount = 0;

  try {
    const [st, ov] = await Promise.all([
      api("/api/pilot/ai/status"),
      api("/api/pilot/overview"),
    ]);
    statusData = st || statusData;
    availableYears = ov?.available_years || [];
    projectCount = ov?.summary?.project_count || 0;
  } catch (err) {
    toast(err.message || "初始化失败", "err");
  }

  const pendingJump = window.__pilotAiPendingMode || null;
  window.__pilotAiPendingMode = null;
  if (pendingJump && pendingJump.year) {
    aiState.year = pendingJump.year;
  }

  if (aiState.year !== "all" && !availableYears.includes(aiState.year)) {
    aiState.year = "all";
  }

  let triggerAnalyze = null;

  const draw = () => {
    const isYear = aiState.year !== "all";
    const res = aiState.lastResult;
    const errObj = aiState.lastError;

    container.innerHTML = `
      <div class="pilot-top-controls">
        <div class="pilot-year-pills" role="tablist" aria-label="AI 分析视角">
          <button type="button" class="pilot-year-pill ${!isYear ? "active" : ""}" data-ai-year="all">全部年度</button>
          ${availableYears.map((yr) => `
            <button type="button" class="pilot-year-pill ${aiState.year === yr ? "active" : ""}" data-ai-year="${esc(yr)}">${esc(yr)} 年</button>
          `).join("")}
        </div>
        <div class="pilot-top-right">
          <span class="pilot-ai-status-pill ${statusData.enabled ? "is-ready" : "is-unconfigured"}">
            ${statusData.enabled ? `● DeepSeek 已就绪 (${esc(statusData.model)})` : "● 未配置 DEEPSEEK_API_KEY"}
          </span>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-ai-run-quadrant" ${aiState.loading ? "disabled" : ""}>
            ${aiState.loading ? "生成中..." : "生成四宫格过会汇报"}
          </button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-ai-run-diagnosis" ${aiState.loading ? "disabled" : ""}>
            ${aiState.loading ? "正在基于血缘推演..." : "一键生成经营归因报告"}
          </button>
        </div>
      </div>

      ${!statusData.enabled ? `
        <div class="pilot-unassigned-banner">
          <span><strong>尚未配置真实 DeepSeek API Key：</strong>${esc(statusData.message)}（系统严禁伪造 LLM 回复，配置后即可使用一键归因报告、四宫格过会汇报与自由追问。）</span>
        </div>
      ` : ""}

      <div class="pilot-panel pilot-ai-qa-card">
        <div class="pilot-panel-title">自由追问与假设推演（严格基于 4 层血缘底座 · 纯只读）</div>
        <div class="pilot-ai-qa-row">
          <input
            type="text"
            id="pilot-ai-question-input"
            class="pilot-ai-input"
            value="${esc(aiState.question)}"
            placeholder="例如：如果能源集团本月收回 200 万尾款，部门净垫资和已验收未回款会降多少？"
            ${aiState.loading ? "disabled" : ""}
          />
          <button type="button" class="btn btn-primary" id="btn-ai-run-qa" ${aiState.loading ? "disabled" : ""}>
            ${aiState.loading ? "分析中..." : "追问分析师"}
          </button>
        </div>
        <div class="pilot-ai-quick-chips">
          ${QUICK_QUESTIONS.map((q) => `
            <button type="button" class="pilot-ai-quick-chip" data-quick-q="${esc(q)}" ${aiState.loading ? "disabled" : ""}>${esc(q)}</button>
          `).join("")}
        </div>
      </div>

      ${aiState.loading ? `
        <div class="pilot-panel pilot-ai-loading">
          <div style="font-weight:600; color:#0f172a; margin-bottom:6px;">DeepSeek 正在调用血缘事实包与确定性推演工具...</div>
          <div class="muted" style="font-size:13px;">全部数字均由阶段 A 血缘引擎核算，请稍候（通常需 8–20 秒）。</div>
        </div>
      ` : errObj ? `
        <div class="pilot-panel pilot-ai-error">
          <div style="font-weight:700; color:#cf1322; margin-bottom:6px;">分析未执行（${esc(errObj.code || "ERROR")}）</div>
          <div style="font-size:13.5px; color:#334155; line-height:1.6;">${esc(errObj.message)}</div>
        </div>
      ` : res ? `
        <div class="pilot-panel pilot-ai-report-card">
          <div class="pilot-ai-report-head">
            <div>
              <span class="pilot-pill pilot-pill-ok">${res.mode === "qa" ? "自由追问" : res.mode === "quadrant" ? "四宫格过会汇报" : "深度经营归因报告"}</span>
              <span class="muted" style="margin-left:8px; font-size:12.5px;">
                视角：${res.selected_year === "all" ? "全周期" : `${esc(res.selected_year)} 年度`} · 模型：${esc(res.model)} · 耗时 ${Math.round((res.latency_ms || 0) / 100) / 10}s
              </span>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              <span class="muted" style="font-size:12px;">点击正文蓝色/青色徽章可直达字段血缘抽屉</span>
              <button type="button" class="btn btn-secondary btn-sm" id="btn-ai-copy-report">一键复制汇报</button>
            </div>
          </div>

          ${res.question ? `<div class="pilot-ai-asked-q"><strong>提问：</strong>${esc(res.question)}</div>` : ""}

          ${(res.tool_traces || []).length > 0 ? `
            <details class="pilot-ai-traces">
              <summary>已核查血缘与推演工具调用轨迹（${res.tool_traces.length} 次只读调用）</summary>
              <ul class="pilot-ai-trace-list">
                ${res.tool_traces.map((t) => `
                  <li><code>${esc(t.tool)}</code> — ${esc(t.summary)}</li>
                `).join("")}
              </ul>
            </details>
          ` : ""}

          <div class="pilot-ai-report-body">
            ${renderMarkdownWithLineage(res.content)}
          </div>

          ${renderSimulationCards(res.simulations)}
        </div>
      ` : `
        <div class="pilot-panel" style="text-align:center; padding:36px 20px;">
          <div style="font-size:15px; font-weight:600; color:#0f172a; margin-bottom:6px;">
            当前在盘 ${projectCount} 个项目已接入 4 层血缘底座
          </div>
          <div class="muted" style="font-size:13px; margin-bottom:14px;">
            点击右上角「生成四宫格过会汇报」或「一键生成经营归因报告」，也可直接提问，AI 将自动调用血缘溯源与假设试算工具给出带穿透锚点的管理层结论。
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-ai-back-overview">先看盘账总览 →</button>
        </div>
      `}
    `;

    // 年度切换
    container.querySelectorAll("[data-ai-year]").forEach((btn) => {
      btn.addEventListener("click", () => {
        aiState.year = btn.dataset.aiYear || "all";
        draw();
      });
    });

    const runAnalyze = async (mode, questionText = "") => {
      if (aiState.loading) return;
      if (mode === "qa" && !questionText.trim()) {
        toast("请输入要追问的经营问题", "err");
        return;
      }
      aiState.loading = true;
      aiState.lastError = null;
      if (mode === "qa") aiState.question = questionText.trim();
      draw();
      try {
        const result = await api("/api/pilot/ai/analyze", {
          method: "POST",
          body: JSON.stringify({
            mode,
            question: mode === "qa" ? questionText.trim() : null,
            year: aiState.year,
          }),
        });
        aiState.lastResult = result;
        aiState.lastError = null;
      } catch (err) {
        aiState.lastError = {
          code: err.status === 503 ? "HTTP 503 · AI 未配置" : "请求失败",
          message: err.message || "AI 经营分析调用失败",
        };
      } finally {
        aiState.loading = false;
        draw();
      }
    };

    container.querySelector("#btn-ai-run-diagnosis")?.addEventListener("click", () => {
      runAnalyze("diagnosis");
    });

    container.querySelector("#btn-ai-run-quadrant")?.addEventListener("click", () => {
      runAnalyze("quadrant");
    });

    triggerAnalyze = runAnalyze;

    container.querySelector("#btn-ai-copy-report")?.addEventListener("click", async () => {
      const plain = String(aiState.lastResult?.content || "").replace(
        /\[([^\]]+)\]\(lineage:\/\/(?:project|kpi)\/[a-zA-Z0-9_-]+\)/g,
        "$1"
      );
      try {
        await navigator.clipboard.writeText(plain);
        toast("已复制汇报正文（已自动去除内部链接标记）", "ok");
      } catch {
        toast("复制失败，请手动选中复制", "err");
      }
    });

    const qInput = container.querySelector("#pilot-ai-question-input");
    qInput?.addEventListener("input", (e) => {
      aiState.question = e.target.value;
    });
    qInput?.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        runAnalyze("qa", qInput.value);
      }
    });

    container.querySelector("#btn-ai-run-qa")?.addEventListener("click", () => {
      runAnalyze("qa", qInput ? qInput.value : aiState.question);
    });

    container.querySelectorAll("[data-quick-q]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const q = btn.dataset.quickQ || "";
        aiState.question = q;
        runAnalyze("qa", q);
      });
    });

    container.querySelector("#btn-ai-back-overview")?.addEventListener("click", () => {
      switchView("pilot_overview");
    });

    // 绑定正文与推演卡片中的血缘穿透按钮 -> 直接复用阶段 A 右侧血缘抽屉
    container.querySelectorAll("[data-ai-lineage-kind]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const kind = btn.dataset.aiLineageKind;
        const id = btn.dataset.aiLineageId;
        if (kind === "project") {
          const pid = Number(id);
          if (pid) openPilotDetailDrawer(pid);
        } else if (kind === "kpi" && id) {
          openPortfolioLineageDrawer(id, aiState.year);
        }
      });
    });
  };

  draw();
  if (pendingJump && pendingJump.mode) {
    if (statusData.enabled && typeof triggerAnalyze === "function") {
      triggerAnalyze(pendingJump.mode);
    } else if (!statusData.enabled) {
      toast("未配置 DEEPSEEK_API_KEY，无法调用 AI 深度生成；盘账总览页已提供免模型即时四宫格", "err");
    }
  }
}
