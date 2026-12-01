/** 视图 1：经营驾驶舱 / 预警看板（P0 3图 + P1 趋势图 + 异常闭环清单） */

import { alertBadge, api, esc, fmtMoney } from "../api.js?v=2.3.0";
import { openAnomalyDrawer } from "../anomaly_drawer.js?v=2.3.0";
import {
  renderDashboardForecastCharts,
  renderMonthlyTrendChart,
  renderOverdueAgingChart,
  renderRiskMatrixChart,
} from "../charts.js?v=2.3.0";

export async function renderDashboard() {
  const data = await api("/api/dashboard");
  const k = data.kpi;
  const gov = data.rule_governance;
  const charts = data.charts;
  const el = document.getElementById("view-dashboard");

  el.innerHTML = `
    <div class="rule-strip">
      <strong>口径说明（${esc(gov.policy_name)}）：</strong>
      <span>成本/EAC超支：橙 &gt;${gov.cost_overrun_thresholds_pct.orange}% / 红 &gt;${gov.cost_overrun_thresholds_pct.red}%</span>
      <span>进度滞后：黄 ≥${gov.schedule_delay_thresholds_pct.yellow}% / 橙 ≥${gov.schedule_delay_thresholds_pct.orange}% / 红 ≥${gov.schedule_delay_thresholds_pct.red}%</span>
      <span>回款督办：1/3/6/9个月四档</span>
      <span>资金缺口 = 累计回款 − 累计现金支出（独立于权责成本）</span>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card ok">
        <div class="kpi-label">全局项目健康度（蓝+黄）</div>
        <div class="kpi-value">${k.health_rate_pct}%</div>
        <div class="kpi-sub">共 ${k.total_projects} 个项目（蓝 ${k.blue_count} / 黄 ${k.yellow_count}）</div>
      </div>
      <div class="kpi-card danger">
        <div class="kpi-label">红 / 橙高风险预警项目</div>
        <div class="kpi-value text-red">${k.red_count} 红 / ${k.orange_count} 橙</div>
        <div class="kpi-sub">点击下方气泡或清单直达异常整改闭环</div>
      </div>
      <div class="kpi-card info">
        <div class="kpi-label">预计完工总成本 (EAC) / 目标基线</div>
        <div class="kpi-value">${fmtMoney(k.total_eac_cost)}</div>
        <div class="kpi-sub">目标 ${fmtMoney(k.total_target_cost)} · 已发生 ${fmtMoney(k.total_actual_cost)}</div>
      </div>
      <div class="kpi-card ${k.total_net_cash_flow < 0 ? "danger" : "ok"}">
        <div class="kpi-label">全局净现金流（回款 − 现金支出）</div>
        <div class="kpi-value ${k.total_net_cash_flow < 0 ? "text-red" : "text-green"}">${fmtMoney(k.total_net_cash_flow)}</div>
        <div class="kpi-sub">已回款 ${fmtMoney(k.total_received_amount)} · 现金支出 ${fmtMoney(k.total_cash_outflow)}</div>
      </div>
      <div class="kpi-card warn">
        <div class="kpi-label">回款逾期总额（≥1个月）</div>
        <div class="kpi-value text-red">${fmtMoney(k.total_overdue_amount)}</div>
        <div class="kpi-sub">整体回款率 ${k.overall_collection_rate_pct}% / 合同总额 ${fmtMoney(k.total_contract_amount)}</div>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <h3><span class="tag-p0">P0</span>项目风险矩阵气泡图（哪些项目最危险？涉及多少钱？）</h3>
          <span class="muted">气泡大小=合同额 · 点击气泡打开整改闭环</span>
        </div>
        <div id="chart-risk-matrix" class="chart-box"></div>
      </div>
      <div class="card">
        <div class="card-header">
          <h3><span class="tag-p0">P0</span>回款逾期账龄柱状图（哪些钱收不回来？需要谁督办？）</h3>
          <span class="muted">按制度 4 档督办分级 · 点击柱子定位逾期项目</span>
        </div>
        <div id="chart-overdue-aging" class="chart-box"></div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h3><span class="tag-p0">P0</span>项目成本与利润预测图（重点风险 Top 6 · 拆分为两组同口径对比）</h3>
        <span class="muted">左图看「是否突破目标成本(EAC)」 · 右图看「最终会不会亏(预计完工毛利 vs 控制线)」 · 点击柱子下钻</span>
      </div>
      <div class="grid-2" style="margin-bottom:0;">
        <div>
          <div class="muted" style="margin-bottom:6px; font-weight:600;">组 A（成本预测口径）：目标预算 vs 已发生成本 vs 预计完工成本 (EAC)</div>
          <div id="chart-cost-forecast" class="chart-box-sm"></div>
        </div>
        <div>
          <div class="muted" style="margin-bottom:6px; font-weight:600;">组 B（收入与利润口径）：合同额 vs 确认收入 vs 预计完工毛利 vs 控制线毛利</div>
          <div id="chart-profit-forecast" class="chart-box-sm"></div>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h3><span class="tag-p1">P1</span>月度收入、成本、回款与现金流出趋势图（经营状况在改善还是恶化？）</h3>
        <span class="muted">严格区分「权责口径：确认收入/实际成本」与「现金口径：回款到账/现金支出/净现金流」</span>
      </div>
      <div id="chart-monthly-trend" class="chart-box"></div>
    </div>

    <div class="card">
      <div class="card-header">
        <h3>高风险异常项目清单与整改跟踪（点击行直接打开异常闭环抽屉）</h3>
        <span class="muted">发现异常 → 定位成本/账款原因 → 责任人/措施/期限闭环</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>预警</th><th>项目名称 / 编号</th><th>项目经理 / 分支</th><th>预计完工超支 (EAC)</th>
              <th>主要失控成本项</th><th>进度滞后</th><th>逾期应收 / 资金缺口</th><th>在途整改</th><th>操作</th>
            </tr>
          </thead>
          <tbody>
            ${data.high_risk_projects.length === 0 ? `<tr><td colspan="9" class="muted">当前无红橙预警项目</td></tr>` :
              data.high_risk_projects.map((p) => `<tr class="clickable" data-anomaly-id="${p.id}">
                <td>${alertBadge(p.overall_alert_level)}</td>
                <td><strong>${esc(p.name)}</strong><div class="muted">${esc(p.project_code)} · ${esc(p.status)}</div></td>
                <td>${esc(p.project_manager)}<div class="muted">${esc(p.branch)}</div></td>
                <td class="${p.eac_overrun_pct > 10 ? "text-red" : p.eac_overrun_pct > 5 ? "text-orange" : ""}">${p.eac_overrun_pct >= 0 ? "+" : ""}${p.eac_overrun_pct}%<div class="muted">${p.eac_variance >= 0 ? "+" : ""}${fmtMoney(p.eac_variance)}</div></td>
                <td>${esc(p.top_overrun_category)}</td>
                <td class="${p.delay_ratio_pct >= 50 ? "text-red" : ""}">${p.delay_ratio_pct > 0 ? "+" : ""}${p.delay_ratio_pct}%</td>
                <td><span class="${p.overdue_amount > 0 ? "text-red" : ""}">逾期 ${fmtMoney(p.overdue_amount)}</span><div class="muted">缺口 ${fmtMoney(p.cash_gap)}</div></td>
                <td><span class="badge ${p.open_risk_count > 0 ? "badge-橙" : "badge-status"}">${p.open_risk_count} 项</span></td>
                <td><button class="btn btn-primary btn-sm" data-anomaly-btn="${p.id}">归因与整改</button></td>
              </tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  renderRiskMatrixChart("chart-risk-matrix", charts.risk_matrix, openAnomalyDrawer);
  renderOverdueAgingChart("chart-overdue-aging", charts.overdue_aging_buckets, openAnomalyDrawer);
  renderDashboardForecastCharts("chart-cost-forecast", "chart-profit-forecast", charts.cost_profit_forecast, openAnomalyDrawer);
  renderMonthlyTrendChart("chart-monthly-trend", charts.monthly_trend);

  el.querySelectorAll("[data-anomaly-id]").forEach((tr) => {
    tr.addEventListener("click", () => openAnomalyDrawer(tr.dataset.anomalyId));
  });
  el.querySelectorAll("[data-anomaly-btn]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openAnomalyDrawer(btn.dataset.anomalyBtn);
    });
  });
}
