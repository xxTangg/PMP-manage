/** DeepSeek 情景推演面板与单项目 AI 核查建议 */

import { api, esc, getOperator, refreshProjectsCache, toast } from "../../api.js?v=3.3.0-ontology";
import { openAnomalyDrawer } from "../../anomaly_drawer.js?v=3.3.0-ontology";
import { renderMarkdown } from "../../markdown.js?v=3.3.0-ontology";

export function renderAiForecastResult(panelEl, project, aiData, reload) {
  if (!panelEl) return;
  panelEl.hidden = !aiData;
  if (!aiData) {
    panelEl.replaceChildren();
    return;
  }

  const verdictCls = aiData.trajectory_verdict === "加速恶化" ? "badge-红" : aiData.trajectory_verdict === "隐性滑坡" ? "badge-橙" : aiData.trajectory_verdict === "良性可控" ? "badge-ok" : "badge-status";
  const scenarios = aiData.if_unadjusted_scenarios || [];
  const hl = aiData.historical_lessons || {};
  const ra = aiData.role_actions || {};
  const rect = aiData.suggested_rectification || null;

  panelEl.innerHTML = `
    <div class="detail-section-header">
      <div class="ai-exec-badges">
        <span class="detail-copy detail-strong">DeepSeek 情景推演与干预方案</span>
        <span class="badge ${verdictCls}">${esc(aiData.trajectory_verdict || "—")}</span>
        <span class="muted detail-caption">模型 ${esc(aiData.model || "deepseek")} · ${(aiData.latency_ms / 1000).toFixed(1)}s</span>
      </div>
      ${rect ? `<button type="button" class="btn btn-primary btn-sm" id="btn-adopt-forecast-rect">采纳建议转为整改跟踪项</button>` : ""}
    </div>
    <div class="ai-mini-card detail-copy detail-flush detail-spaced-bottom">
      ${esc(aiData.executive_summary || "")}
    </div>
    ${scenarios.length ? `
      <div class="detail-spaced-bottom">
        <div class="detail-strong detail-caption detail-spaced-bottom-sm">若不干预的演进后果推演</div>
        <div class="ai-scenario-grid">
          ${scenarios.map((sc) => `<div class="ai-mini-card">
            <div class="detail-section-header detail-spaced-bottom-sm">
              <strong>${esc(sc.horizon)}</strong>
              <span class="badge ${sc.severity === "高" ? "badge-红" : sc.severity === "中" ? "badge-橙" : "badge-status"}">${esc(sc.severity)}风险</span>
            </div>
            <div class="detail-copy">${esc(sc.risk_event)}</div>
          </div>`).join("")}
        </div>
      </div>
    ` : ""}
    ${(hl.negative_warning || hl.positive_reference) ? `
      <div class="ai-lesson-grid">
        ${hl.negative_warning ? `<div class="ai-mini-card detail-tone-danger"><strong>历史反面警示：</strong><span>${esc(hl.negative_warning)}</span></div>` : ""}
        ${hl.positive_reference ? `<div class="ai-mini-card detail-tone-success"><strong>历史标杆借鉴：</strong><span>${esc(hl.positive_reference)}</span></div>` : ""}
      </div>
    ` : ""}
    <div class="ai-role-grid">
      ${[
        ["项目经理动作", ra.project_manager || []],
        ["销售动作", ra.sales || []],
        ["财务动作", ra.finance || []],
      ].map(([title, list]) => `<div class="ai-mini-card">
        <div class="ai-mini-title">${title}</div>
        ${list.length ? `<ul class="ai-action-list detail-muted-list">${list.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : `<div class="muted">暂无专项动作</div>`}
      </div>`).join("")}
    </div>
    ${rect ? `
      <div class="detail-rectification">
        <strong>推荐整改跟踪项：</strong>[${esc(rect.category)} · ${esc(rect.alert_level)}灯] ${esc(rect.title)}（责任人：${esc(rect.owner)} · 复核日：${esc(rect.due_date)}）— ${esc(rect.rectification_plan)}
      </div>
    ` : ""}
  `;

  const adoptBtn = document.getElementById("btn-adopt-forecast-rect");
  if (adoptBtn && rect) {
    adoptBtn.addEventListener("click", async () => {
      adoptBtn.disabled = true;
      adoptBtn.textContent = "写入整改跟踪中...";
      try {
        await api(`/api/projects/${project.id}/changes`, {
          method: "POST",
          body: JSON.stringify({
            record_type: "风险预警",
            category: rect.category,
            alert_level: rect.alert_level,
            title: rect.title,
            owner: rect.owner,
            due_date: rect.due_date,
            description: "[AI 趋势情景推演采纳] " + rect.rectification_plan,
            rectification_plan: rect.rectification_plan,
            operator: getOperator(),
          }),
        });
        toast("已将推演干预建议写入项目整改跟踪清单");
        await refreshProjectsCache();
        reload();
      } catch (err) {
        toast(err.message, "err");
        adoptBtn.disabled = false;
        adoptBtn.textContent = "采纳建议转为整改跟踪项";
      }
    });
  }
}

export async function renderAiDiagnosis(panel, projectId, button) {
  if (!panel || button.disabled) return;
  panel.hidden = false;
  panel.innerHTML = '<p class="muted" role="status">正在生成核查建议…</p>';
  panel.scrollIntoView({ block: "nearest" });
  button.disabled = true;
  try {
    const advice = await api(`/api/ai/anomaly-advice/${projectId}`, { method: "POST" });
    panel.innerHTML = `<h3>AI 核查建议</h3><div class="md-body">${renderMarkdown(advice.content)}</div>
      ${advice.verify_checklist?.length ? `<ul>${advice.verify_checklist.map((item) => "<li>" + esc(item) + "</li>").join("")}</ul>` : ""}
      ${advice.suggested_rectification ? '<button type="button" class="btn btn-secondary btn-sm">回填风险跟踪记录</button>' : ""}`;
    panel.querySelector("button")?.addEventListener("click", () =>
      openAnomalyDrawer(projectId, { draft: advice.suggested_rectification }));
  } catch (error) {
    panel.innerHTML = `<p class="text-red" role="alert">${esc(error.message)}</p>`;
  } finally {
    button.disabled = false;
  }
}
