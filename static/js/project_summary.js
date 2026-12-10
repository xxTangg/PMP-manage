import { alertBadge, esc, fmtMoney } from "./api.js?v=3.3.0-ontology";

const FLOW_TONES = ["gray", "green", "yellow", "orange", "red"];
const FLOW_STATUS = ["未进入或待办理", "已有步骤完成", "待核实", "阻塞或规则预警", "倒挂或红灯"];

function activityTone(stage) {
  const levels = { "黄": 2, "橙": 3, "红": 4 };
  const signals = stage.stage_signals.filter((signal) => !signal.finding_key.startsWith("gap:"));
  return Math.max(0, FLOW_TONES.indexOf(stage.color), ...signals.map((signal) => levels[signal.alert_level] || 0));
}

export function processHealth(stages) {
  const tones = stages.map((stage) => activityTone(stage));
  const severity = Math.max(0, ...tones);
  return { color: FLOW_TONES[severity], status: FLOW_STATUS[severity], issues: tones.filter((tone) => tone >= 2).length };
}

export function operatingFindings(findings) {
  return findings.filter((item) => !item.finding_key.startsWith("evidence:"));
}

export function projectVerdictParts({ metrics: m, process_lifecycle: lifecycle }) {
  const stage = lifecycle.current_stage;
  const missing = lifecycle.stages.filter((step) => step.order < stage.order).flatMap((step) =>
    step.checks.filter((check) => check.missing).map((check) => check.title));
  const marginGap = m.target_gross_profit - m.estimated_gross_profit;
  let margin = "预计盈亏待评估";
  if (m.estimated_margin_reliable) {
    const rate = `${m.estimated_margin_rate}%`;
    margin = m.estimated_gross_profit < 0
      ? `预计亏损 ${fmtMoney(-m.estimated_gross_profit)}（毛利率 ${rate}）`
      : `预计毛利率 ${rate}`;
    if (marginGap > 0) {
      margin += `，距 ${m.target_margin_rate}% 控制线差 ${fmtMoney(marginGap)}`;
    }
  } else if (m.estimated_gross_profit_reliable && m.estimated_gross_profit < 0) {
    margin = `已发生成本超合同额 ${fmtMoney(-m.estimated_gross_profit)}`;
  }
  const delay = m.schedule.max_milestone_delay_days;
  const schedule = delay > 0 ? `关键节点延期 ${delay} 天`
    : m.schedule.delay_days > 0 && m.schedule.delay_ratio_reliable ? `总工期超出 ${m.schedule.delay_days} 天`
    : m.schedule.alert_level === "蓝" ? "进度正常" : "待核实进度";
  const receivable = m.receivable;
  const overdue = receivable.total_overdue_amount > 0
    ? `逾期回款 ${fmtMoney(receivable.total_overdue_amount)}（${receivable.supervision_level}）`
    : receivable.assessment_status === "data_missing" ? "回款计划待补" : "无满月逾期回款";
  const prerequisites = missing.length
    ? `前置缺 ${missing.length} 项（${missing.slice(0, 2).join("、")}${missing.length > 2 ? "等" : ""}）`
    : "前置无缺项";
  const inversion = lifecycle.inversions.find((item) => item.risk_kind === "倒挂");
  const process = inversion
    ? `流程倒挂（${inversion.title}）${missing.length ? "，" + prerequisites : ""}`
    : prerequisites;
  return { headline: margin, support: [`${stage.name}，${schedule}`, overdue, process] };
}

export function projectVerdict(detail) {
  const { headline, support } = projectVerdictParts(detail);
  return [headline, ...support].join(" · ");
}

export function renderOperatingFindings(findings) {
  if (!findings.length) return '<p class="muted">暂无经营预警。</p>';
  return `<div class="finding-list">${findings.map((item) => {
    const title = item.title.replace(/^预测完工[红橙黄]灯（EAC 预计超支 (.+)）$/, "预计完工成本超预算 $1");
    const impact = item.impact_amount > 0 ? fmtMoney(item.impact_amount)
      : item.risk_type === "进度风险" && item.impact_metric_value > 0 ? `${item.impact_metric_value} 天` : "";
    const stageTag = item.stage_name
      ? `<span class="badge badge-status">${esc(item.stage_name)}</span>`
      : "";
    return `<details class="finding-item">
      <summary class="finding-summary"><span class="finding-summary-main">
        ${alertBadge(item.alert_level)} <strong>${esc(title)}</strong>
        ${stageTag}
        ${impact && !title.includes(impact) ? `<span class="finding-impact">${impact}</span>` : ""}
      </span><span class="finding-chevron" aria-hidden="true"></span></summary>
      <dl class="finding-body">
        <div><dt>事实与影响</dt><dd>${esc(item.fact)} ${esc(item.impact)}</dd></div>
        <div><dt>归属活动与责任人</dt><dd>${esc(item.stage_name || "执行阶段")}${item.owner_name ? ` · 责任人 ${esc(item.owner_name)}` : ""}${item.stage_key ? ` <button type="button" class="btn btn-ghost btn-sm" data-finding-jump-stage="${esc(item.stage_key)}">查看活动明细</button>` : ""}</dd></div>
        <div><dt>计算依据</dt><dd>${esc(item.calculation_basis)}</dd></div>
        <div><dt>制度依据</dt><dd>${esc(item.policy_clause)} · ${esc(item.supervision_level)}</dd></div>
        <div><dt>数据来源</dt><dd>${esc(item.source_refs.join("；"))}</dd></div>
        <div><dt>核查方向</dt><dd>${esc(item.verify_actions.join("；"))}</dd></div>
      </dl>
    </details>`;
  }).join("")}</div>`;
}
