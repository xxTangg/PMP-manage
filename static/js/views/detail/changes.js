/** 视角 2：两期经营变化复核与历史快照记录 */

import { alertBadge, api, esc, fmtMoney, getOperator, toast } from "../../api.js?v=3.3.0-ontology";

export function renderChangesPerspective(container, detail, reload) {
  const p = detail.project;
  const m = detail.metrics;
  const snapshots = detail.snapshots || [];
  let activeComparison = detail.latest_change || null;

  const renderBody = (comp) => {
    const md = comp ? comp.metric_deltas : null;
    const fmtDelta = (val, isMoney = true) => {
      if (val == null) return "不可比";
      if (isMoney) return `${val >= 0 ? "+" : ""}${fmtMoney(val)}`;
      return `${val >= 0 ? "+" : ""}${val}`;
    };

    container.innerHTML = `
      <section class="data-panel">
        <div class="data-panel-header">
          <div>
            <h2 class="data-panel-title">两期经营变化对比</h2>
            <div class="data-panel-caption">保留原始基线 v1 与当前批准基线对照，区分真实经营改善与基线调整</div>
          </div>
          <div class="filter-footer-actions">
            ${snapshots.length >= 2 ? `
              <select id="snap-prev-sel">
                ${snapshots.map((s, i) => `<option value="${s.id}" ${comp && comp.prev_snapshot_id === s.id ? "selected" : (i === 1 && !comp ? "selected" : "")}>上期：${esc(s.snapshot_date)} (#${s.id})</option>`).join("")}
              </select>
              <span class="muted">→</span>
              <select id="snap-curr-sel">
                ${snapshots.map((s, i) => `<option value="${s.id}" ${comp && comp.curr_snapshot_id === s.id ? "selected" : (i === 0 && !comp ? "selected" : "")}>本期：${esc(s.snapshot_date)} (#${s.id})</option>`).join("")}
              </select>
              <button class="btn btn-secondary btn-sm" id="btn-compare-snaps">重新对比</button>
            ` : ""}
            <button class="btn btn-primary btn-sm" id="btn-create-snapshot">生成本期快照</button>
          </div>
        </div>

        <div class="detail-panel-body">
        ${!comp ? `
          <p class="muted">当前项目仅有 ${snapshots.length} 期快照。再次上传更新后的经营 Excel 后，系统将自动生成新一期快照并展示两期对比。</p>
        ` : `
          <div class="detail-inline-meta">
            <span>对比周期：<strong>${esc(comp.prev_date)} → ${esc(comp.curr_date)}</strong></span>
            <span class="badge ${comp.overall_trend.includes("恶化") || comp.overall_trend.includes("新增") ? "badge-红" : comp.overall_trend.includes("基线") ? "badge-橙" : comp.overall_trend.includes("改善") ? "badge-ok" : "badge-status"}">${esc(comp.overall_trend)}</span>
            <span class="muted">规则版本：v${esc(comp.prev_rule_version)} → v${esc(comp.curr_rule_version)}</span>
          </div>

          ${(comp.warnings || []).map((w) => `<div class="banner banner-red">${esc(w)}</div>`).join("")}
          ${(comp.baseline_adjustment_flags || []).map((f) => `<div class="banner banner-yellow">${esc(f)}</div>`).join("")}
          ${(comp.cost_with_progress_notes || []).map((n) => `<div class="banner banner-blue">${esc(n)}</div>`).join("")}

          <div class="table-wrap detail-spaced-bottom">
            <table class="data-table">
              <thead><tr><th>核心经营指标</th><th>上期 (${esc(comp.prev_date)})</th><th>本期 (${esc(comp.curr_date)})</th><th>变动值</th></tr></thead>
              <tbody>
                <tr><td>目标成本基线（原始 v1：${fmtMoney(m.original_target_cost)}）</td><td>${fmtMoney(md.target_cost.prev)}</td><td>${fmtMoney(md.target_cost.curr)}</td><td>${fmtDelta(md.target_cost.delta)}</td></tr>
                <tr><td>累计实际成本</td><td>${fmtMoney(md.actual_cost.prev)}</td><td>${fmtMoney(md.actual_cost.curr)}</td><td>${fmtDelta(md.actual_cost.delta)}</td></tr>
                <tr><td>预计完工成本 (EAC)</td><td>${md.eac_cost.prev != null ? fmtMoney(md.eac_cost.prev) : "缺失"}</td><td>${md.eac_cost.curr != null ? fmtMoney(md.eac_cost.curr) : "缺失"}</td><td>${fmtDelta(md.eac_cost.delta)}</td></tr>
                <tr><td>累计确认收入</td><td>${fmtMoney(md.recognized_revenue.prev)}</td><td>${fmtMoney(md.recognized_revenue.curr)}</td><td>${fmtDelta(md.recognized_revenue.delta)}</td></tr>
                <tr><td>累计回款</td><td>${fmtMoney(md.received_amount.prev)}</td><td>${fmtMoney(md.received_amount.curr)}</td><td>${fmtDelta(md.received_amount.delta)}</td></tr>
                <tr><td>逾期回款总额</td><td>${fmtMoney(md.overdue_amount.prev)}</td><td>${fmtMoney(md.overdue_amount.curr)}</td><td class="${md.overdue_amount.delta > 0 ? "text-red" : md.overdue_amount.delta < 0 ? "text-green" : ""}">${fmtDelta(md.overdue_amount.delta)}</td></tr>
                <tr><td>计划工期 / 实际已耗工期</td><td>${md.planned_duration_days.prev}天 / ${md.actual_elapsed_days.prev}天</td><td>${md.planned_duration_days.curr}天 / ${md.actual_elapsed_days.curr}天</td><td>计划 ${fmtDelta(md.planned_duration_days.delta, false)}天 · 实际 ${fmtDelta(md.actual_elapsed_days.delta, false)}天</td></tr>
                <tr><td>已完成里程碑 / 最长延期</td><td>${md.completed_milestones.prev}项 / ${md.max_milestone_delay_days.prev}天</td><td>${md.completed_milestones.curr}项 / ${md.max_milestone_delay_days.curr}天</td><td>新增完成 ${fmtDelta(md.completed_milestones.delta, false)}项</td></tr>
              </tbody>
            </table>
          </div>

          <h3 class="detail-section-title">风险项演变明细</h3>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>风险项</th><th>上期</th><th>本期</th><th>演变状态</th><th>说明</th></tr></thead>
              <tbody>
                ${(comp.risk_changes || []).length === 0 ? `<tr><td colspan="5" class="muted">两期均无风险项</td></tr>` :
                  comp.risk_changes.map((rc) => `<tr>
                    <td><strong>${esc(rc.title)}</strong></td>
                    <td>${esc(rc.prev_level)}</td>
                    <td>${esc(rc.curr_level)}</td>
                    <td><span class="badge ${rc.status.includes("恶化") || rc.status === "新增" ? "badge-红" : rc.status.includes("基线") ? "badge-橙" : rc.status.includes("改善") || rc.status === "已解除" ? "badge-ok" : "badge-status"}">${esc(rc.status)}</span></td>
                    <td class="detail-caption">${esc(rc.explanation)}</td>
                  </tr>`).join("")}
              </tbody>
            </table>
          </div>
        `}
        </div>
      </section>

      <section class="data-panel">
        <div class="data-panel-header">
          <h2 class="data-panel-title">历史经营快照记录（共 ${snapshots.length} 期）</h2>
          <span class="data-panel-caption">按数据截止日固化，历史时点不受未来数据污染</span>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>截止日期</th><th>规则版本</th><th>基线版本</th><th>综合等级</th><th>实际成本</th><th>逾期回款</th><th>异常 / 缺失</th><th>来源说明</th></tr></thead>
            <tbody>
              ${snapshots.length === 0 ? `<tr><td colspan="8" class="muted">暂无历史快照</td></tr>` :
                snapshots.map((s) => `<tr>
                  <td><strong>${esc(s.snapshot_date)}</strong></td>
                  <td>v${esc(s.rule_version)}</td>
                  <td>v${s.current_baseline_version}（原始 v${s.original_baseline_version}）</td>
                  <td>${alertBadge((s.metrics || {}).overall_alert_level || "未评估")}</td>
                  <td>${fmtMoney((s.metrics || {}).actual_cost)}</td>
                  <td>${fmtMoney(((s.metrics || {}).receivable || {}).total_overdue_amount)}</td>
                  <td>${(s.findings || []).length} / ${(s.data_gaps || []).length}</td>
                  <td class="muted">${esc(s.note || (s.source_summary || {}).source_label || "—")}</td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </section>
    `;

    const snapBtn = document.getElementById("btn-create-snapshot");
    if (snapBtn) {
      snapBtn.addEventListener("click", async () => {
        try {
          const q = new URLSearchParams({ note: "手工生成经营体检快照", operator: getOperator() });
          await api(`/api/projects/${p.id}/snapshots?${q.toString()}`, { method: "POST" });
          toast("已生成新一期经营体检快照");
          reload();
        } catch (err) { toast(err.message, "err"); }
      });
    }

    const cmpBtn = document.getElementById("btn-compare-snaps");
    if (cmpBtn) {
      cmpBtn.addEventListener("click", async () => {
        const prevId = Number(document.getElementById("snap-prev-sel").value);
        const currId = Number(document.getElementById("snap-curr-sel").value);
        if (prevId === currId) {
          toast("请选择两个不同时期的快照进行对比", "info");
          return;
        }
        try {
          const res = await api(`/api/projects/${p.id}/snapshots?prev_id=${prevId}&curr_id=${currId}`);
          activeComparison = res.comparison;
          renderBody(activeComparison);
        } catch (err) { toast(err.message, "err"); }
      });
    }
  };

  renderBody(activeComparison);
}
