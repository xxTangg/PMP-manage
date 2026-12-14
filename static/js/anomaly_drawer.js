/** 异常解释抽屉：结论先行（默认单行摘要），按需展开（五问证据与溯源） */

import { state, todayStr } from "./state.js?v=3.9.0-pmap";
import { alertBadge, api, confirmAction, esc, getOperator, toast } from "./api.js?v=3.9.0-pmap";
import { operatingFindings, projectVerdict, renderOperatingFindings } from "./project_summary.js?v=3.9.0-pmap";

let onNavigateToDetail = () => {};
let onAfterMutate = () => {};
let returnFocus;

export function initAnomalyDrawer({ navigateToDetail, afterMutate }) {
  onNavigateToDetail = navigateToDetail;
  onAfterMutate = afterMutate;

  const close = () => {
    document.getElementById("drawer-anomaly").classList.add("hidden");
    if (returnFocus?.isConnected) returnFocus.focus();
  };
  document.getElementById("btn-close-anomaly").addEventListener("click", close);
  document.getElementById("drawer-anomaly-backdrop").addEventListener("click", close);
  document.getElementById("btn-drawer-open-detail").addEventListener("click", () => {
    close();
    if (state.drawerProjectId) {
      state.detailTab = "overview";
      onNavigateToDetail(state.drawerProjectId);
    }
  });
  document.getElementById("drawer-anomaly").addEventListener("keydown", (event) => {
    if (event.key === "Escape") close();
    if (event.key !== "Tab") return;
    const controls = [...event.currentTarget.querySelectorAll("button, select, input, textarea, summary, a[href]")]
      .filter((control) => !control.disabled && control.getClientRects().length);
    const first = controls[0];
    const last = controls.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
}

export async function openAnomalyDrawer(projectId, { review = false, draft = null } = {}) {
  state.drawerProjectId = Number(projectId);
  const drawer = document.getElementById("drawer-anomaly");
  const body = document.getElementById("drawer-anomaly-body");
  if (drawer.classList.contains("hidden")) returnFocus = document.activeElement;
  drawer.classList.remove("hidden");
  document.getElementById("drawer-anomaly-title").textContent = "项目快览";
  document.getElementById("drawer-anomaly-sub").replaceChildren();
  body.innerHTML = '<p class="muted" role="status">正在加载项目快览…</p>';
  document.getElementById("btn-close-anomaly").focus();
  const afterSave = (message) => {
    toast(message);
    if (state.drawerProjectId === Number(projectId) && !drawer.classList.contains("hidden")) {
      openAnomalyDrawer(projectId, { review: true });
    }
    onAfterMutate();
  };

  try {
    const detail = await api(`/api/projects/${projectId}`);
    if (state.drawerProjectId !== Number(projectId) || drawer.classList.contains("hidden")) return;
    const p = detail.project;
    const records = detail.changes_and_risks.filter((item) => item.record_type === "风险预警");
    const allFindings = operatingFindings(detail.findings);
    const findings = allFindings.slice(0, 3);
    document.getElementById("drawer-anomaly-title").textContent = p.name;
    document.getElementById("drawer-anomaly-sub").innerHTML =
      `${esc(p.project_code || "未编号")} · ${esc(p.project_manager)} · ${alertBadge(detail.metrics.overall_alert_level)}`;

    body.innerHTML = `
      <p class="drawer-verdict">${esc(projectVerdict(detail))}</p>
      <h3>主要经营异常（${allFindings.length}）</h3>
      ${renderOperatingFindings(findings)}
      ${allFindings.length > 3 ? `<details class="compact-disclosure"><summary>查看其余 ${allFindings.length - 3} 项异常</summary>${renderOperatingFindings(allFindings.slice(3))}</details>` : ""}
      <div style="display:flex; gap:8px; flex-wrap:wrap; margin:10px 0 6px;">
        <button type="button" class="btn btn-primary btn-sm" id="btn-drawer-open-ai">AI 深度排查本项目 →</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-drawer-open-rect">查看项目风险与整改 →</button>
      </div>
      <details id="drawer-rect-details" class="sub-panel drawer-review" ${review || draft ? "open" : ""}>
        <summary style="cursor:pointer; font-weight:600; font-size:12.5px; color:var(--text-secondary);">管理备忘记录（${records.length}）</summary>
        <div style="margin-top:6px;">
          ${records.length === 0 ? `<p class="muted">暂无管理备忘记录。</p>` :
            records.map((r) => `<div style="padding:8px 10px; border:1px solid var(--border); border-radius:6px; background:#fff; margin-bottom:8px; font-size:12.5px;">
              <div style="display:flex; justify-content:space-between; gap:8px;">
                <strong>${esc(r.title)}</strong>
                <span class="badge ${r.approval_status === "已闭环" ? "badge-ok" : "badge-status"}">${esc(r.approval_status)}</span>
              </div>
              ${r.approval_status === "已闭环" ? `<div class="muted">${esc(r.measure_status)} · ${esc(r.control_result || "未填写进展说明")}</div>` : ""}
              <div class="muted" style="margin-top:3px;">${esc(r.rectification_plan || "")} · 责任人：${esc(r.owner || p.project_manager)} · 目标日：${esc(r.due_date || "-")}</div>
              <div style="display:flex; gap:6px; margin-top:6px; align-items:center; flex-wrap:wrap;">
                ${r.approval_status !== "已闭环" ? `
                  <input type="number" min="0" max="100" value="${r.progress_pct}" aria-label="进展百分比" data-rect-pct="${r.id}" style="width:68px; padding:3px 6px; border:1px solid var(--border-strong); border-radius:5px;" />
                  <select data-rect-measure="${r.id}" aria-label="措施状态">
                    ${state.meta.risk_measure_statuses.map((value) => `<option value="${esc(value)}" ${value === r.measure_status ? "selected" : ""}>${esc(value)}</option>`).join("")}
                  </select>
                  <input data-rect-result="${r.id}" value="${esc(r.control_result)}" aria-label="跟进进展" placeholder="最新跟进进展">
                  <button class="btn btn-secondary btn-sm" data-rect-save="${r.id}">保存进展</button>
                  <button class="btn btn-secondary btn-sm" data-rect-close="${r.id}">标记已处理</button>
                ` : ""}
                <button class="btn btn-danger btn-sm" data-rect-void="${r.id}" data-rect-title="${esc(r.title)}">作废</button>
              </div>
            </div>`).join("")}
          <form id="form-drawer-rect" style="margin-top:10px; border-top:1px dashed var(--border); padding-top:10px;">
            <div class="form-grid">
              <div class="form-field"><label>类别</label><select name="category"><option value="成本风险">成本风险</option><option value="回款风险">回款风险</option><option value="进度风险">进度风险</option><option value="交付风险">交付风险</option></select></div>
              <div class="form-field"><label>级别</label><select name="alert_level"><option value="红">红</option><option value="橙">橙</option><option value="黄">黄</option></select></div>
              <div class="form-field"><label>跟进人</label><input name="owner" required value="${esc(p.project_manager)}" /></div>
              <div class="form-field"><label>复核日期</label><input name="due_date" type="date" required value="${todayStr()}" /></div>
              <div class="form-field" style="grid-column:1 / -1;"><label>备忘标题 *</label><input name="title" required placeholder="例如：周会核实外协超支与中期款进展" /></div>
              <div class="form-field" style="grid-column:1 / -1;"><label>备忘说明 *</label><textarea name="rectification_plan" rows="2" required></textarea></div>
            </div>
            <button class="btn btn-secondary btn-sm" type="submit" style="margin-top:8px;">登记跟踪记录</button>
          </form>
        </div>
      </details>
    `;

    body.querySelector("#btn-drawer-open-ai")?.addEventListener("click", () => {
      drawer.classList.add("hidden");
      onNavigateToDetail(projectId, "ai_analysis");
    });
    body.querySelector("#btn-drawer-open-rect")?.addEventListener("click", () => {
      drawer.classList.add("hidden");
      onNavigateToDetail(projectId, "issues");
    });

    body.querySelectorAll("[data-rect-save], [data-rect-close]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const closing = Boolean(btn.dataset.rectClose);
        const rid = btn.dataset.rectClose || btn.dataset.rectSave;
        const progress = body.querySelector(`[data-rect-pct="${rid}"]`);
        if (!closing && !progress.reportValidity()) return;
        const pct = closing ? 100 : Number(progress.value);
        btn.disabled = true;
        try {
          await api(`/api/changes/${rid}/handle`, {
            method: "POST",
            body: JSON.stringify({
              approval_status: pct >= 100 ? "已闭环" : "整改中", progress_pct: pct,
              measure_status: body.querySelector(`[data-rect-measure="${rid}"]`).value,
              control_result: body.querySelector(`[data-rect-result="${rid}"]`).value,
              operator: getOperator(), reason: closing ? "标记管理备忘已处理" : "更新管理备忘进展",
            }),
          });
          afterSave(closing ? "已标记处理" : "跟进进展已保存");
        } catch (err) {
          toast(err.message, "err");
        } finally {
          btn.disabled = false;
        }
      });
    });

    body.querySelectorAll("[data-rect-void]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const rid = btn.dataset.rectVoid;
        const title = btn.dataset.rectTitle || "该备忘记录";
        const ok = await confirmAction({
          title: "确认作废备忘记录",
          message: `即将留痕作废「${title}」，作废后将从备忘列表移除并保留审计记录。`,
          confirmText: "确认作废",
          danger: true,
        });
        if (!ok) return;
        try {
          const q = new URLSearchParams({ operator: getOperator(), reason: `作废备忘：${title}` });
          await api(`/api/changes/${rid}/void?${q.toString()}`, { method: "POST" });
          afterSave("备忘已留痕作废");
        } catch (err) { toast(err.message, "err"); }
      });
    });

    const formRect = document.getElementById("form-drawer-rect");
    if (draft) {
      for (const key of ["category", "alert_level", "owner", "due_date", "title", "rectification_plan"]) {
        if (draft[key]) formRect.elements[key].value = draft[key];
      }
      formRect.scrollIntoView({ block: "nearest" });
    }
    if (formRect) {
      formRect.addEventListener("submit", async (e) => {
        e.preventDefault();
        const submitBtn = formRect.querySelector("button[type='submit']");
        if (submitBtn) submitBtn.disabled = true;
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
              description: "经营体检核查备忘",
              rectification_plan: fd.get("rectification_plan"),
              progress_pct: 10,
              operator: getOperator(),
            }),
          });
          afterSave("备忘已保存");
        } catch (err) {
          toast(err.message, "err");
        } finally {
          if (submitBtn) submitBtn.disabled = false;
        }
      });
    }
  } catch (err) {
    body.innerHTML = `<div class="banner banner-red">${esc(err.message)}</div>`;
  }
}
