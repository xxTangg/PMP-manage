/** 异常归因与整改闭环抽屉（发现异常 -> 定位原因 -> 跟踪处置 + AI 建议草案） */

import { state, todayStr } from "./state.js?v=2.3.0";
import { alertBadge, api, esc, fmtMoney, getOperator, toast } from "./api.js?v=2.3.0";
import { renderMarkdown } from "./markdown.js?v=2.3.0";

let onNavigateToDetail = () => {};
let onAfterMutate = () => {};

export function initAnomalyDrawer({ navigateToDetail, afterMutate }) {
  onNavigateToDetail = navigateToDetail;
  onAfterMutate = afterMutate;

  const close = () => document.getElementById("drawer-anomaly").classList.add("hidden");
  document.getElementById("btn-close-anomaly").addEventListener("click", close);
  document.getElementById("drawer-anomaly-backdrop").addEventListener("click", close);
  document.getElementById("btn-drawer-open-detail").addEventListener("click", () => {
    close();
    if (state.drawerProjectId) onNavigateToDetail(state.drawerProjectId);
  });
}

export async function openAnomalyDrawer(projectId) {
  state.drawerProjectId = Number(projectId);
  const drawer = document.getElementById("drawer-anomaly");
  const body = document.getElementById("drawer-anomaly-body");
  drawer.classList.remove("hidden");
  body.innerHTML = `<p class="muted">正在加载项目异常归因与整改闭环...</p>`;

  try {
    const data = await api(`/api/projects/${projectId}/anomaly`);
    const p = data.project;
    const d = data.diagnosis;

    document.getElementById("drawer-anomaly-title").textContent = p.name;
    document.getElementById("drawer-anomaly-sub").innerHTML =
      `${esc(p.project_code || "未编号")} · ${esc(p.branch)} · 项目经理：${esc(p.project_manager)} · ${alertBadge(data.overall_alert_level, data.alert_reasons.join(" / ") || "健康")}`;

    body.innerHTML = `
      <div class="sub-panel" style="margin-top:0;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
          <h4 style="margin:0;"><span class="step-badge">Step 1 · 发现异常</span>风险、预测超支与资金缺口</h4>
          <button class="btn btn-secondary btn-sm" id="btn-drawer-ai-advice">生成 AI 整改建议草案</button>
        </div>
        <div id="drawer-ai-advice-box" class="ai-advice-card" style="display:none;"></div>
        <div class="kpi-grid" style="margin-bottom:0; grid-template-columns: repeat(2, 1fr);">
          <div class="kpi-card ${d.eac_overrun_pct > 10 ? "danger" : d.eac_overrun_pct > 5 ? "warn" : "ok"}">
            <div class="kpi-label">预计完工成本 (EAC) vs 目标基线</div>
            <div class="kpi-value ${d.eac_overrun_pct > 5 ? "text-red" : ""}">${fmtMoney(d.eac_cost)}</div>
            <div class="kpi-sub">目标 ${fmtMoney(d.target_cost)} · 预计偏差 ${d.eac_variance >= 0 ? "+" : ""}${fmtMoney(d.eac_variance)}（${d.eac_overrun_pct >= 0 ? "+" : ""}${d.eac_overrun_pct}%）</div>
          </div>
          <div class="kpi-card ${d.cash_gap > 0 ? "danger" : "ok"}">
            <div class="kpi-label">真实资金缺口（累计回款 − 现金支出）</div>
            <div class="kpi-value ${d.net_cash_flow < 0 ? "text-red" : "text-green"}">${fmtMoney(d.net_cash_flow)}</div>
            <div class="kpi-sub">回款 ${fmtMoney(d.received_amount)} · 现金支出 ${fmtMoney(d.cash_outflow_amount)}</div>
          </div>
          <div class="kpi-card ${d.estimated_gross_profit < 0 || d.estimated_margin_rate < d.target_margin_rate ? "danger" : "ok"}">
            <div class="kpi-label">预计完工毛利 / 毛利率</div>
            <div class="kpi-value ${d.estimated_gross_profit < 0 ? "text-red" : ""}">${fmtMoney(d.estimated_gross_profit)} (${d.estimated_margin_rate}%)</div>
            <div class="kpi-sub">控制线 ${d.target_margin_rate}% · ${esc(d.margin_status)}</div>
          </div>
          <div class="kpi-card ${d.total_overdue_amount > 0 ? "warn" : "info"}">
            <div class="kpi-label">逾期回款 / 进度滞后</div>
            <div class="kpi-value ${d.total_overdue_amount > 0 ? "text-red" : ""}">${fmtMoney(d.total_overdue_amount)}</div>
            <div class="kpi-sub">督办：${esc(d.supervision_level)} · 进度 ${d.delay_ratio_pct > 0 ? "+" : ""}${d.delay_ratio_pct}%</div>
          </div>
        </div>
      </div>

      <div class="sub-panel">
        <h4><span class="step-badge">Step 2 · 定位原因</span>失控成本分项与逾期账款节点</h4>
        <div style="margin-bottom:10px;">
          <strong>主要失控成本项：</strong><span class="${data.overrun_categories.length ? "text-red" : "text-green"}">${esc(d.top_overrun_category)}</span>
        </div>
        <div class="table-wrap" style="margin-bottom:12px;">
          <table>
            <thead><tr><th>成本分项</th><th>目标预算</th><th>已发生成本</th><th>偏差金额</th><th>偏差率</th></tr></thead>
            <tbody>
              ${data.cost_structure_variance.map((c) => `<tr>
                <td>${esc(c.category)}</td>
                <td>${fmtMoney(c.budget)}</td>
                <td>${fmtMoney(c.actual)}</td>
                <td class="${c.is_overrun ? "text-red" : "text-green"}">${c.variance >= 0 ? "+" : ""}${fmtMoney(c.variance)}</td>
                <td class="${c.is_overrun ? "text-red" : ""}">${c.variance_pct >= 0 ? "+" : ""}${c.variance_pct}%</td>
              </tr>`).join("")}
            </tbody>
          </table>
        </div>
        ${data.overdue_nodes.length ? `
          <strong>逾期未结清回款节点：</strong>
          <div class="table-wrap" style="margin-top:6px;">
            <table>
              <thead><tr><th>回款节点</th><th>计划日期</th><th>未收金额</th><th>逾期时长</th><th>督办级别</th></tr></thead>
              <tbody>
                ${data.overdue_nodes.map((n) => `<tr>
                  <td>${esc(n.name)}</td>
                  <td>${esc(n.planned_date)}</td>
                  <td class="text-red">${fmtMoney(n.unpaid_amount)}</td>
                  <td>${n.overdue_months} 个月</td>
                  <td>${alertBadge(n.alert_level, n.supervision_level)}</td>
                </tr>`).join("")}
              </tbody>
            </table>
          </div>
        ` : `<div class="muted">当前无逾期超过 1 个月的未收账款节点。</div>`}
      </div>

      <div class="sub-panel">
        <h4><span class="step-badge">Step 3 · 跟踪处置</span>责任人、整改措施、期限与整改进度</h4>
        ${data.rectification_items.length === 0 ? `<p class="muted">该项目尚无在途整改项，可在下方直接派发整改任务。</p>` :
          data.rectification_items.map((r) => `<div class="card" style="padding:12px 14px; margin-bottom:10px;">
            <div style="display:flex; justify-content:space-between; gap:8px; align-items:center;">
              <div>${alertBadge(r.alert_level, r.category)} <strong>${esc(r.title)}</strong></div>
              <span class="badge ${r.approval_status === "已闭环" ? "badge-ok" : "badge-橙"}">${esc(r.approval_status)}</span>
            </div>
            <div class="muted" style="margin:6px 0;">原因：${esc(r.description || "无")}</div>
            <div style="font-size:13px; margin-bottom:6px;"><strong>整改措施：</strong>${esc(r.rectification_plan || "待补充")}</div>
            <div style="display:flex; justify-content:space-between; font-size:12px; color:#475569;">
              <span>责任人：<strong>${esc(r.owner || p.project_manager)}</strong></span>
              <span>截止期限：<strong>${esc(r.due_date || "未设定")}</strong></span>
              <span>当前进度：<strong>${r.progress_pct}%</strong></span>
            </div>
            <div class="progress-track"><div class="progress-fill" style="width:${r.progress_pct}%"></div></div>
            ${r.approval_status !== "已闭环" ? `
              <div style="display:flex; gap:8px; margin-top:10px; align-items:center;">
                <input type="number" min="0" max="100" step="10" value="${r.progress_pct}" data-rect-pct="${r.id}" style="width:78px; padding:4px 6px; border:1px solid var(--border); border-radius:5px;" />
                <button class="btn btn-secondary btn-sm" data-rect-save="${r.id}">更新进度</button>
                <button class="btn btn-success btn-sm" data-rect-close="${r.id}">确认整改闭环</button>
              </div>
            ` : ""}
          </div>`).join("")}

        <form id="form-drawer-rect" style="margin-top:12px; border-top:1px dashed var(--border); padding-top:12px;">
          <div style="font-weight:600; margin-bottom:8px;">+ 派发新整改 / 督办任务</div>
          <div class="form-grid">
            <div class="form-field"><label>异常类别</label>
              <select name="category">
                <option value="成本风险">成本风险</option>
                <option value="回款风险">回款风险</option>
                <option value="进度风险">进度风险</option>
                <option value="交付风险">交付风险</option>
              </select>
            </div>
            <div class="form-field"><label>预警级别</label>
              <select name="alert_level"><option value="红">红</option><option value="橙">橙</option><option value="黄">黄</option></select>
            </div>
            <div class="form-field"><label>责任人 *</label><input name="owner" required value="${esc(p.project_manager)}" /></div>
            <div class="form-field"><label>整改期限 *</label><input name="due_date" type="date" required value="${todayStr()}" /></div>
            <div class="form-field" style="grid-column:1 / -1;"><label>异常标题 *</label><input name="title" required placeholder="例如：严控剩余外协成本并追回二期里程碑回款" /></div>
            <div class="form-field" style="grid-column:1 / -1;"><label>整改措施 *</label><textarea name="rectification_plan" rows="2" required placeholder="明确具体动作与验证标准"></textarea></div>
          </div>
          <button class="btn btn-primary btn-sm" type="submit" style="margin-top:10px;">派发整改任务并留痕</button>
        </form>
      </div>
    `;

    document.getElementById("btn-drawer-ai-advice").addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      const box = document.getElementById("drawer-ai-advice-box");
      btn.disabled = true;
      btn.textContent = "分析生成中...";
      box.style.display = "block";
      box.innerHTML = `<p class="muted" style="margin:0;">正在基于该项目成本、进度与逾期回款数据生成归因与整改建议...</p>`;
      try {
        const res = await api(`/api/ai/anomaly-advice/${projectId}`, { method: "POST" });
        const modeLabel = res.mode === "llm" ? `DeepSeek · ${esc(res.model)}` : "确定性规则引擎";
        const modeCls = res.mode === "llm" ? "badge-ok" : "badge-蓝";
        const latencyText = res.latency_ms > 0 ? `耗时 ${(res.latency_ms / 1000).toFixed(1)}s` : "";
        const reasoningHtml = res.reasoning_content
          ? `<details class="ai-reasoning"><summary>查看推理过程</summary><div class="ai-reasoning-text">${esc(res.reasoning_content)}</div></details>`
          : "";
        const rect = res.suggested_rectification || null;
        box.innerHTML = `
          <div class="ai-advice-header">
            <div style="display:flex; gap:8px; align-items:center;">
              <span class="badge ${modeCls}">${modeLabel}</span>
              ${latencyText ? `<span class="muted">${latencyText}</span>` : ""}
            </div>
            ${rect ? `<button type="button" class="btn btn-primary btn-sm" id="btn-apply-ai-rect">采纳并一键回填到下方整改表单</button>` : ""}
          </div>
          ${reasoningHtml}
          <div class="md-body">${renderMarkdown(res.content)}</div>
        `;
        const applyBtn = document.getElementById("btn-apply-ai-rect");
        if (applyBtn && rect) {
          applyBtn.addEventListener("click", () => {
            const form = document.getElementById("form-drawer-rect");
            if (!form) return;
            const setVal = (name, val) => {
              const el = form.querySelector(`[name='${name}']`);
              if (el && val != null) el.value = val;
            };
            setVal("category", rect.category);
            setVal("alert_level", rect.alert_level);
            setVal("owner", rect.owner);
            setVal("due_date", rect.due_date);
            setVal("title", rect.title);
            setVal("rectification_plan", rect.rectification_plan);
            form.scrollIntoView({ behavior: "smooth", block: "center" });
            form.classList.remove("form-highlight");
            void form.offsetWidth;
            form.classList.add("form-highlight");
            toast("已将 AI 整改草案回填至下方表单，核对后点击「派发整改任务并留痕」即可落库");
          });
        }
      } catch (err) {
        box.innerHTML = `<div class="banner banner-red" style="margin:0;">${esc(err.message)}</div>`;
        toast(err.message, "err");
      } finally {
        btn.disabled = false;
        btn.textContent = "重新生成 AI 整改建议";
      }
    });

    body.querySelectorAll("[data-rect-save]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const rid = btn.dataset.rectSave;
        const pct = Number(body.querySelector(`[data-rect-pct="${rid}"]`)?.value || 0);
        try {
          await api(`/api/changes/${rid}/handle`, {
            method: "POST",
            body: JSON.stringify({
              approval_status: pct >= 100 ? "已闭环" : "整改中",
              progress_pct: pct,
              operator: getOperator(),
              reason: `异常闭环抽屉更新整改进度为 ${pct}%`,
            }),
          });
          toast("整改进度已更新");
          openAnomalyDrawer(projectId);
          onAfterMutate();
        } catch (err) { toast(err.message, "err"); }
      });
    });

    body.querySelectorAll("[data-rect-close]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const rid = btn.dataset.rectClose;
        try {
          await api(`/api/changes/${rid}/handle`, {
            method: "POST",
            body: JSON.stringify({ approval_status: "已闭环", progress_pct: 100, operator: getOperator(), reason: "异常闭环抽屉确认整改完成" }),
          });
          toast("该异常项已完成整改闭环");
          openAnomalyDrawer(projectId);
          onAfterMutate();
        } catch (err) { toast(err.message, "err"); }
      });
    });

    document.getElementById("form-drawer-rect").addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await api(`/api/projects/${projectId}/changes`, {
          method: "POST",
          body: JSON.stringify({
            record_type: "风险预警",
            category: fd.get("category"),
            alert_level: fd.get("alert_level"),
            owner: fd.get("owner"),
            due_date: fd.get("due_date"),
            title: fd.get("title"),
            description: "管理层异常督办派发",
            rectification_plan: fd.get("rectification_plan"),
            progress_pct: 10,
            operator: getOperator(),
          }),
        });
        toast("整改督办任务已派发并留痕");
        openAnomalyDrawer(projectId);
        onAfterMutate();
      } catch (err) { toast(err.message, "err"); }
    });
  } catch (err) {
    body.innerHTML = `<div class="banner banner-red">${esc(err.message)}</div>`;
  }
}
