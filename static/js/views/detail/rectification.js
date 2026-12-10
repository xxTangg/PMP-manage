/** 项目工作区 Tab 3：风险整改跟踪（原隐藏在抽屉折叠区，现升级为独立闭环工作区） */

import { state, todayStr } from "../../state.js?v=3.3.0-ontology";
import { api, confirmAction, esc, getOperator, refreshProjectsCache, toast } from "../../api.js?v=3.3.0-ontology";

export function renderRectificationTab(container, detail, reload) {
  const p = detail.project;
  const records = (detail.changes_and_risks || []).filter((item) => item.record_type === "风险预警");
  const openRecords = records.filter((r) => r.approval_status !== "已闭环");
  const closedRecords = records.filter((r) => r.approval_status === "已闭环");

  container.innerHTML = `
    <div class="page-stack">
      <section class="data-panel">
        <div class="data-panel-header">
          <div>
            <h2 class="data-panel-title">风险整改跟踪清单（进行中 ${openRecords.length} / 已闭环 ${closedRecords.length}）</h2>
            <div class="data-panel-caption">跟踪管理层介入后的整改措施、进度与控制结果，所有变更自动留痕</div>
          </div>
        </div>
        <div class="detail-panel-body">
          ${records.length === 0 ? `<div class="empty-state">暂无风险整改记录，可在下方登记一条新的风险跟踪项。</div>` : `
            <div class="rect-list">
              ${records.map((r) => {
                const isClosed = r.approval_status === "已闭环";
                return `
                  <article class="rect-card ${isClosed ? "is-closed" : ""}">
                    <div class="rect-card-head">
                      <div class="rect-card-title-row">
                        <span class="badge badge-${esc(r.alert_level || "橙")}">${esc(r.alert_level || "橙")}灯</span>
                        <span class="badge badge-status">${esc(r.category || "经营风险")}</span>
                        <strong>${esc(r.title)}</strong>
                      </div>
                      <span class="badge ${isClosed ? "badge-ok" : "badge-橙"}">${esc(r.approval_status)}</span>
                    </div>
                    <p class="rect-card-plan">${esc(r.rectification_plan || r.description || "未填写整改计划")}</p>
                    <div class="rect-card-meta muted">
                      <span>责任人：${esc(r.owner || p.project_manager)}</span>
                      <span>复核期限：${esc(r.due_date || "—")}</span>
                      <span>当前进度：${r.progress_pct ?? 0}%</span>
                      ${isClosed ? `<span>措施状态：${esc(r.measure_status || "—")} · 控制结果：${esc(r.control_result || "未填写")}</span>` : ""}
                    </div>
                    <div class="rect-card-actions">
                      ${!isClosed ? `
                        <label class="rect-inline-field">
                          <span>进度%</span>
                          <input type="number" min="0" max="100" value="${r.progress_pct ?? 0}" data-rect-pct="${r.id}" style="width:68px;" />
                        </label>
                        <select data-rect-measure="${r.id}" aria-label="措施完成情况">
                          ${(state.meta.risk_measure_statuses || ["推进中", "基本落实", "已落实"]).map((v) => `<option value="${esc(v)}" ${v === r.measure_status ? "selected" : ""}>${esc(v)}</option>`).join("")}
                        </select>
                        <input data-rect-result="${r.id}" value="${esc(r.control_result || "")}" placeholder="填写阶段进展或控制结果" style="flex:1; min-width:180px;" />
                        <button type="button" class="btn btn-secondary btn-sm" data-rect-save="${r.id}">保存复核</button>
                        <button type="button" class="btn btn-primary btn-sm" data-rect-close="${r.id}">标记已闭环</button>
                      ` : ""}
                      <button type="button" class="btn btn-ghost btn-sm text-red" data-rect-void="${r.id}" data-rect-title="${esc(r.title)}">作废</button>
                    </div>
                  </article>
                `;
              }).join("")}
            </div>
          `}
        </div>
      </section>

      <section class="data-panel">
        <div class="data-panel-header">
          <div>
            <h2 class="data-panel-title">登记新的整改跟踪项</h2>
            <div class="data-panel-caption">用于记录经营会督办事项、回款催收计划或成本纠偏动作</div>
          </div>
        </div>
        <div class="detail-panel-body">
          <form id="form-tab-rect">
            <div class="form-grid">
              <div class="form-field"><label>风险类别</label>
                <select name="category">
                  <option value="成本风险">成本风险</option>
                  <option value="回款风险">回款风险</option>
                  <option value="进度风险">进度风险</option>
                  <option value="交付风险">交付风险</option>
                </select>
              </div>
              <div class="form-field"><label>预警级别</label>
                <select name="alert_level">
                  <option value="红">红灯</option>
                  <option value="橙" selected>橙灯</option>
                  <option value="黄">黄灯</option>
                </select>
              </div>
              <div class="form-field"><label>跟进责任人 *</label><input name="owner" required value="${esc(p.project_manager)}" /></div>
              <div class="form-field"><label>计划复核日 *</label><input name="due_date" type="date" required value="${todayStr()}" /></div>
              <div class="form-field form-field-full"><label>督办 / 整改标题 *</label><input name="title" required placeholder="例如：周会核实外协超支原因并明确中期款回款节点" /></div>
              <div class="form-field form-field-full"><label>具体整改措施与核查要求 *</label><textarea name="rectification_plan" rows="2" required placeholder="写清具体动作、预期结果和核验凭据"></textarea></div>
            </div>
            <div class="form-actions">
              <button class="btn btn-primary btn-sm" type="submit">登记跟踪记录</button>
            </div>
          </form>
        </div>
      </section>
    </div>
  `;

  container.querySelectorAll("[data-rect-save], [data-rect-close]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const closing = Boolean(btn.dataset.rectClose);
      const rid = btn.dataset.rectClose || btn.dataset.rectSave;
      const progress = container.querySelector(`[data-rect-pct="${rid}"]`);
      if (!closing && progress && !progress.reportValidity()) return;
      const pct = closing ? 100 : Number(progress?.value || 0);
      btn.disabled = true;
      try {
        await api(`/api/changes/${rid}/handle`, {
          method: "POST",
          body: JSON.stringify({
            approval_status: pct >= 100 ? "已闭环" : "整改中",
            progress_pct: pct,
            measure_status: container.querySelector(`[data-rect-measure="${rid}"]`)?.value || "推进中",
            control_result: container.querySelector(`[data-rect-result="${rid}"]`)?.value || "",
            operator: getOperator(),
            reason: closing ? "完成风险整改复核并闭环" : "更新风险整改跟踪进度",
          }),
        });
        toast(closing ? "该整改项已标记闭环" : "整改复核进度已保存");
        await refreshProjectsCache();
        reload();
      } catch (err) {
        toast(err.message, "err");
      } finally {
        btn.disabled = false;
      }
    });
  });

  container.querySelectorAll("[data-rect-void]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const rid = btn.dataset.rectVoid;
      const title = btn.dataset.rectTitle || "该整改记录";
      const ok = await confirmAction({
        title: "确认作废整改记录",
        message: `即将留痕作废「${title}」，作废后将从清单移除并保留审计记录。`,
        confirmText: "确认作废",
        danger: true,
      });
      if (!ok) return;
      try {
        const q = new URLSearchParams({ operator: getOperator(), reason: `作废整改记录：${title}` });
        await api(`/api/changes/${rid}/void?${q.toString()}`, { method: "POST" });
        toast("整改记录已留痕作废");
        await refreshProjectsCache();
        reload();
      } catch (err) {
        toast(err.message, "err");
      }
    });
  });

  container.querySelector("#form-tab-rect")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitBtn = e.target.querySelector("button[type='submit']");
    if (submitBtn) submitBtn.disabled = true;
    const fd = new FormData(e.target);
    try {
      await api(`/api/projects/${p.id}/changes`, {
        method: "POST",
        body: JSON.stringify({
          record_type: "风险预警",
          category: fd.get("category"),
          alert_level: fd.get("alert_level"),
          owner: fd.get("owner"),
          due_date: fd.get("due_date"),
          title: fd.get("title"),
          description: "项目经营体检整改督办",
          rectification_plan: fd.get("rectification_plan"),
          progress_pct: 10,
          operator: getOperator(),
        }),
      });
      toast("已新增风险整改跟踪项");
      await refreshProjectsCache();
      reload();
    } catch (err) {
      toast(err.message, "err");
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });
}
