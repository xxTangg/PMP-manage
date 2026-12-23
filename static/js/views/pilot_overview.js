/**
 * 页面 00【管理层驾驶舱】（一屏清过会大屏 + 离线 ECharts 可视化 + 甘特进度条 + 3-Tab 血缘/试算抽屉）
 * - 顶栏：年度视角切换 + 只读防篡改徽章 + 导出过会报告 (.xlsx) + 去填报底表
 * - 第一排：4 张财务底盘 KPI 卡（点击溯源）+ 1 张红黄绿健康灯与倒计时聚合卡（点击即筛选）
 * - 第二排：左栏 62% 重点项目甘特进度条与明细（可切按负责人）；右栏 38% 双 Tab（待决策议题 / ECharts 阶段漏斗与成本环形图）
 * - 第三排：紧凑 2×2 四宫格过会汇报（一键复制 + 联动 AI 深度润色）
 */

import { api, esc, toast } from "../api.js?v=5.3.0";

const viewState = {
  year: "all",
  tab: "projects", // "projects" | "owners"
  rightTab: "auto", // "auto" | "decisions" | "charts"
  bucket: "all",
  owner: "",
  highlightPid: null,
};

const FILTER_LABELS = {
  light_red: "红灯项目",
  light_yellow: "黄灯项目",
  light_green: "绿灯项目",
  overdue: "已超期未验收",
  due_30d: "30天内待验收",
  no_contract: "无合同先实施",
  needs_decision: "需拍板/协调",
  loss_or_risk: "亏了或快亏了",
  heavy_advance: "严重垫资",
  missing_or_fake: "缺数与假盈利",
};

let chartInstances = [];

function destroyCharts() {
  chartInstances.forEach((inst) => {
    try {
      if (inst && !inst.isDisposed()) inst.dispose();
    } catch {
      // ignore
    }
  });
  chartInstances = [];
}

function fmtWan(val, emptyText = "未填") {
  if (val === null || val === undefined || val === "") return emptyText;
  const num = Number(val);
  if (Number.isNaN(num)) return emptyText;
  return `${Number(num.toFixed(2))}`;
}

function fmtSignedWan(val) {
  if (val === null || val === undefined || val === "") return "0";
  const num = Number(val);
  if (Number.isNaN(num)) return "0";
  const fixed = Number(num.toFixed(2));
  return fixed > 0 ? `+${fixed}` : `${fixed}`;
}

function pillClass(level) {
  if (level === "danger") return "pilot-pill-danger";
  if (level === "missing") return "pilot-pill-missing";
  if (level === "warning") return "pilot-pill-warning";
  return "pilot-pill-ok";
}

function getFilteredItems(items) {
  return (items || []).filter((item) => {
    if (viewState.bucket !== "all" && !(item.filter_buckets || []).includes(viewState.bucket)) {
      return false;
    }
    if (viewState.owner && item.owner !== viewState.owner) {
      return false;
    }
    return true;
  });
}

function renderEmptyState(container, switchView) {
  container.innerHTML = `
    <div class="v6-card" style="padding:48px 24px; text-align:center;">
      <h2 style="margin:0 0 8px; font-size:18px; color:#0f172a;">当前还没有在盘项目</h2>
      <p class="muted" style="margin:0 0 20px; font-size:13.5px;">
        可直接一键载入 6 个云安全跨年典型演示样板体验一屏清驾驶舱，或前往「01 立项与合同盘」新建/导入 Excel。
      </p>
      <div style="display:flex; gap:10px; justify-content:center; flex-wrap:wrap;">
        <button type="button" class="btn btn-primary" id="btn-pilot-empty-seed">一键载入 6 个演示样板</button>
        <button type="button" class="btn btn-secondary" id="btn-pilot-empty-sheet">去 01 立项与合同盘</button>
      </div>
    </div>
  `;
  container.querySelector("#btn-pilot-empty-seed")?.addEventListener("click", async () => {
    try {
      await api("/api/pilot/reset-demo", { method: "POST", body: JSON.stringify({}) });
      toast("已载入 6 个云安全跨年演示样板", "ok");
      viewState.year = "all";
      await renderPilotOverview(switchView);
    } catch (err) {
      toast(err.message, "err");
    }
  });
  container.querySelector("#btn-pilot-empty-sheet")?.addEventListener("click", () => {
    switchView("sheet_base");
  });
}

function renderTopKpiRow(s, isYear, selectedYear) {
  const lights = s.health_lights || { red: 0, yellow: 0, green: 0 };
  const cd = s.countdown || {
    overdue_count: s.overdue_count || 0,
    max_overdue_days: s.max_overdue_days || 0,
    due_within_30d_count: 0,
    no_contract_count: 0,
    needs_decision_count: 0,
  };
  const advWan = Number(isYear ? (s.year_net_cashflow_wan || 0) : (s.total_net_advance_wan || 0));
  const uncolWan = Number(s.accepted_uncollected_wan || 0);

  const financialCards = !isYear
    ? `
      <div class="v6-kpi-card is-clickable" role="button" tabindex="0" data-lineage-target="total_contract" title="点击查看血缘构成">
        <div class="v6-kpi-top"><span>在盘合同盘子</span><span class="v6-trace-link">血缘 ↗</span></div>
        <div class="v6-kpi-val">${fmtWan(s.total_contract_wan, "0")}<small>万</small></div>
        <div class="v6-kpi-sub">${s.project_count || 0} 项 · 毛利率 ${s.overall_margin_pct != null ? `${s.overall_margin_pct}%` : "待补数"}</div>
      </div>
      <div class="v6-kpi-card is-clickable" role="button" tabindex="0" data-lineage-target="total_cost" title="点击查看血缘构成">
        <div class="v6-kpi-top"><span>累计投入 / 回款</span><span class="v6-trace-link">血缘 ↗</span></div>
        <div class="v6-kpi-val">${fmtWan(s.total_cost_wan, "0")}<em>/</em>${fmtWan(s.total_received_wan, "0")}<small>万</small></div>
        <div class="v6-kpi-sub">回款率 ${s.collection_rate_pct != null ? `${s.collection_rate_pct}%` : "—"} · 人工占 ${s.cost_structure?.labor_pct || 0}%</div>
      </div>
      <div class="v6-kpi-card is-clickable" role="button" tabindex="0" data-lineage-target="total_net_advance" title="点击查看血缘构成">
        <div class="v6-kpi-top"><span>部门净垫资</span><span class="v6-trace-link">血缘 ↗</span></div>
        <div class="v6-kpi-val ${advWan > 0 ? "is-warn" : "is-ok"}">${fmtWan(s.total_net_advance_wan, "0")}<small>万</small></div>
        <div class="v6-kpi-sub">严重垫资 ${s.heavy_advance_count || 0} 项 · 缺数 ${s.missing_or_fake_count || 0} 项</div>
      </div>
      <div class="v6-kpi-card is-clickable" role="button" tabindex="0" data-lineage-target="accepted_uncollected" title="点击查看血缘构成">
        <div class="v6-kpi-top"><span>已验收未回款</span><span class="v6-trace-link">血缘 ↗</span></div>
        <div class="v6-kpi-val ${uncolWan > 0 ? "is-danger" : "is-ok"}">${fmtWan(s.accepted_uncollected_wan, "0")}<small>万</small></div>
        <div class="v6-kpi-sub">涉及 ${s.accepted_uncollected_count || 0} 个已验/结项项目</div>
      </div>
    `
    : `
      <div class="v6-kpi-card is-clickable" role="button" tabindex="0" data-lineage-target="total_contract">
        <div class="v6-kpi-top"><span>${esc(selectedYear)} 活跃盘子</span><span class="v6-trace-link">血缘 ↗</span></div>
        <div class="v6-kpi-val">${fmtWan(s.total_contract_wan, "0")}<small>万</small></div>
        <div class="v6-kpi-sub">${s.project_count || 0} 个活跃项目（合同已去重）</div>
      </div>
      <div class="v6-kpi-card is-clickable" role="button" tabindex="0" data-lineage-target="year_total_cost">
        <div class="v6-kpi-top"><span>${esc(selectedYear)} 投入 / 回款</span><span class="v6-trace-link">血缘 ↗</span></div>
        <div class="v6-kpi-val">${fmtWan(s.year_total_cost_wan, "0")}<em>/</em>${fmtWan(s.year_received_wan, "0")}<small>万</small></div>
        <div class="v6-kpi-sub">收支比 ${s.year_total_cost_wan > 0 ? `${Math.round((s.year_received_wan / s.year_total_cost_wan) * 100)}%` : "—"}</div>
      </div>
      <div class="v6-kpi-card is-clickable" role="button" tabindex="0" data-lineage-target="year_net_cashflow">
        <div class="v6-kpi-top"><span>${esc(selectedYear)} 净现金流</span><span class="v6-trace-link">血缘 ↗</span></div>
        <div class="v6-kpi-val ${advWan < 0 ? "is-danger" : "is-ok"}">${fmtSignedWan(s.year_net_cashflow_wan)}<small>万</small></div>
        <div class="v6-kpi-sub">${advWan < 0 ? "当年净垫资" : "当年净流入"}</div>
      </div>
      <div class="v6-kpi-card is-clickable" role="button" tabindex="0" data-lineage-target="accepted_uncollected">
        <div class="v6-kpi-top"><span>已验收未回款</span><span class="v6-trace-link">血缘 ↗</span></div>
        <div class="v6-kpi-val ${uncolWan > 0 ? "is-danger" : "is-ok"}">${fmtWan(s.accepted_uncollected_wan, "0")}<small>万</small></div>
        <div class="v6-kpi-sub">风险敞口 ${fmtWan(s.risk_exposure_wan, "0")} 万</div>
      </div>
    `;

  return `
    <div class="v6-kpi-grid">
      ${financialCards}
      <div class="v6-kpi-card v6-health-card">
        <div class="v6-kpi-top"><span>健康灯与倒计时</span><span class="muted">点击筛选</span></div>
        <div class="v6-lights-inline">
          <button type="button" class="v6-light-btn ${viewState.bucket === "light_red" ? "active" : ""}" data-bucket="light_red"><i class="pilot-light-dot is-red"></i>红 <strong>${lights.red || 0}</strong></button>
          <button type="button" class="v6-light-btn ${viewState.bucket === "light_yellow" ? "active" : ""}" data-bucket="light_yellow"><i class="pilot-light-dot is-yellow"></i>黄 <strong>${lights.yellow || 0}</strong></button>
          <button type="button" class="v6-light-btn ${viewState.bucket === "light_green" ? "active" : ""}" data-bucket="light_green"><i class="pilot-light-dot is-green"></i>绿 <strong>${lights.green || 0}</strong></button>
        </div>
        <div class="v6-cd-inline">
          <button type="button" class="v6-cd-chip ${cd.overdue_count > 0 ? "is-danger" : ""} ${viewState.bucket === "overdue" ? "active" : ""}" data-bucket="overdue">超期 ${cd.overdue_count || 0}</button>
          <button type="button" class="v6-cd-chip ${cd.due_within_30d_count > 0 ? "is-warn" : ""} ${viewState.bucket === "due_30d" ? "active" : ""}" data-bucket="due_30d">30天内 ${cd.due_within_30d_count || 0}</button>
          <button type="button" class="v6-cd-chip ${cd.no_contract_count > 0 ? "is-danger" : ""} ${viewState.bucket === "no_contract" ? "active" : ""}" data-bucket="no_contract">无合同 ${cd.no_contract_count || 0}</button>
        </div>
      </div>
    </div>
  `;
}

function renderGanttProjectsTable(items, isYear, selectedYear) {
  return `
    <div class="v6-table-scroll">
      <table class="v6-gantt-table">
        <thead>
          <tr>
            <th style="width:29%;">项目 / 甲方 / 负责人</th>
            <th style="width:27%;">阶段与推进进度条</th>
            <th style="width:20%;">${isYear ? `${esc(selectedYear)} 投入/回款(万)` : "合同 / 投入 / 回款(万)"}</th>
            <th style="width:24%;">盈亏诊断与出血点</th>
          </tr>
        </thead>
        <tbody>
          ${items.length === 0 ? `
            <tr><td colspan="4" style="text-align:center; padding:32px; color:#64748b;">
              当前筛选条件下暂无项目
              ${(viewState.bucket !== "all" || viewState.owner) ? ` <button type="button" class="pilot-link-btn" id="btn-reset-table-filters" style="margin-left:8px;">重置筛选</button>` : ""}
            </td></tr>
          ` : items.map((it) => {
            const pct = Math.max(0, Math.min(100, Number(it.display_progress_pct ?? 50)));
            const barColor =
              it.health_light === "red"
                ? "#ef4444"
                : it.health_light === "yellow"
                  ? "#f59e0b"
                  : "#16a34a";
            const timeBadge =
              it.overdue_days > 0
                ? `<span class="v6-time-tag is-danger">超期 ${it.overdue_days}天</span>`
                : it.is_due_within_30d
                  ? `<span class="v6-time-tag is-warn">剩 ${it.days_to_acceptance}天</span>`
                  : it.planned_end_date
                    ? `<span class="v6-time-tag is-muted">${esc(it.planned_end_date)}</span>`
                    : "";
            return `
              <tr data-pilot-pid="${it.project_id}" class="${viewState.highlightPid === it.project_id ? "is-highlighted" : ""}">
                <td>
                  <div class="v6-proj-row-head">
                    <i class="pilot-light-dot is-${esc(it.health_light || "green")}" title="${esc(it.health_light_label || "绿灯")}"></i>
                    <span class="v6-proj-title">${esc(it.name)}</span>
                    ${(it.decision_tags || []).map((t) => `<span class="pilot-decision-tag ${t === "需协调" ? "is-coord" : ""}">${esc(t)}</span>`).join("")}
                  </div>
                  <div class="v6-proj-sub">${it.customer_name ? `${esc(it.customer_name)} · ` : ""}${esc(it.owner || "待指定")}</div>
                </td>
                <td>
                  <div class="v6-gantt-meta">
                    <span class="pilot-status-tag">${esc(it.pilot_status)}</span>
                    ${timeBadge}
                    <strong class="v6-gantt-pct">${pct}%</strong>
                  </div>
                  <div class="v6-gantt-track" title="进度 ${pct}%">
                    <div class="v6-gantt-fill" style="width:${pct}%; background:${barColor};"></div>
                  </div>
                </td>
                <td class="v6-money-cell">
                  ${isYear ? `
                    <div><span>投</span><strong>${fmtWan(it.year_total_cost_wan, "0")}</strong> <span>回</span><strong>${fmtWan(it.year_received_wan, "0")}</strong></div>
                    <div class="v6-money-sub ${Number(it.year_net_cashflow_wan || 0) < 0 ? "is-danger" : "is-ok"}">净流 ${fmtSignedWan(it.year_net_cashflow_wan)} 万</div>
                  ` : `
                    <div><span>合</span><strong>${fmtWan(it.contract_wan, "无")}</strong> <span>投</span><strong>${fmtWan(it.total_cost_wan, "未报")}</strong></div>
                    <div class="v6-money-sub">回款 ${fmtWan(it.received_wan, "0")} 万 · 垫资 ${fmtWan(it.net_advance_wan, "0")} 万</div>
                  `}
                </td>
                <td>
                  <span class="pilot-pill ${pillClass(it.profit_level)}">${esc(it.profit_label)}</span>
                  <div class="v6-lost-sub">${esc(it.where_lost_label)}</div>
                </td>
              </tr>
            `;
          }).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderOwnersCompactTable(byOwner, isYear, selectedYear) {
  return `
    <div class="v6-table-scroll">
      <table class="v6-gantt-table">
        <thead>
          <tr>
            <th>负责人</th>
            <th>红 / 黄 / 绿灯</th>
            <th>合同(万)</th>
            <th>${isYear ? `${esc(selectedYear)} 投入` : "已投入"}(万)</th>
            <th>${isYear ? "净现金流" : "净垫资"}(万)</th>
            <th>已验未回(万)</th>
            <th style="text-align:center;">下钻</th>
          </tr>
        </thead>
        <tbody>
          ${(byOwner || []).length === 0 ? `
            <tr><td colspan="7" style="text-align:center; padding:32px; color:#64748b;">暂无负责人汇总数据</td></tr>
          ` : byOwner.map((o) => `
            <tr data-owner-row="${esc(o.owner)}">
              <td><strong>${esc(o.owner)}</strong> <span class="muted">(${o.project_count})</span></td>
              <td style="white-space:nowrap;">
                <span style="margin-right:6px;"><i class="pilot-light-dot is-red"></i>${o.red_count || 0}</span>
                <span style="margin-right:6px;"><i class="pilot-light-dot is-yellow"></i>${o.yellow_count || 0}</span>
                <span><i class="pilot-light-dot is-green"></i>${o.green_count || 0}</span>
              </td>
              <td class="c-num">${fmtWan(o.contract_wan, "0")}</td>
              <td class="c-num">${fmtWan(o.total_cost_wan, "0")}</td>
              <td class="c-num ${isYear ? (Number(o.net_cashflow_wan || 0) < 0 ? "is-danger" : "is-ok") : (Number(o.net_advance_wan || 0) > 30 ? "is-danger" : "")}">
                ${isYear ? fmtSignedWan(o.net_cashflow_wan) : fmtWan(o.net_advance_wan, "0")}
              </td>
              <td class="c-num ${Number(o.accepted_uncollected_wan || 0) > 0 ? "is-warn" : ""}">${fmtWan(o.accepted_uncollected_wan, "0")}</td>
              <td style="text-align:center;"><button type="button" class="btn btn-secondary btn-sm" data-drill-owner="${esc(o.owner)}">看项目</button></td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function mountRightCharts(container, s, isYear) {
  destroyCharts();
  if (typeof window.echarts === "undefined") return;

  const stageEl = container.querySelector("#v6-chart-stage");
  const costEl = container.querySelector("#v6-chart-cost");

  if (stageEl) {
    const stages = s.stage_distribution || [];
    const labels = stages.map((st) => st.status);
    const counts = stages.map((st) => st.count || 0);
    const colors = ["#1677ff", "#f59e0b", "#ef4444", "#16a34a", "#7c3aed"];
    const ch1 = window.echarts.init(stageEl);
    ch1.setOption({
      animationDuration: 300,
      grid: { left: 86, right: 28, top: 8, bottom: 18 },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: (params) => {
          const p = params[0];
          const st = stages[p.dataIndex];
          if (!st) return "";
          return `${st.status}：<b>${st.count} 项</b><br/>合同 ${st.contract_wan || 0} 万 · ${isYear ? "投入" : "净垫资"} ${(isYear ? st.cost_wan : st.net_advance_wan) || 0} 万`;
        },
      },
      xAxis: { type: "value", minInterval: 1, splitLine: { lineStyle: { color: "#f1f5f9" } }, axisLabel: { color: "#64748b", fontSize: 11 } },
      yAxis: { type: "category", data: labels, inverse: true, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: "#334155", fontSize: 11.5 } },
      series: [{
        type: "bar",
        barWidth: 14,
        data: counts.map((v, i) => ({ value: v, itemStyle: { color: colors[i % colors.length], borderRadius: [0, 4, 4, 0] } })),
        label: { show: true, position: "right", formatter: "{c}项", color: "#334155", fontSize: 11 },
      }],
    });
    chartInstances.push(ch1);
  }

  if (costEl) {
    const cs = s.cost_structure || {};
    const totalWan = fmtWan(isYear ? s.year_total_cost_wan : s.total_cost_wan, "0");
    const pieData = [
      { name: "人工成本", value: Number(cs.labor_wan || 0), itemStyle: { color: "#1677ff" } },
      { name: "外协分包", value: Number(cs.subcontract_wan || 0), itemStyle: { color: "#f59e0b" } },
      { name: "采购及其他", value: Number(cs.procurement_wan || 0), itemStyle: { color: "#10b981" } },
      ...(Number(cs.unsplit_wan || 0) > 0 ? [{ name: "未拆结构", value: Number(cs.unsplit_wan || 0), itemStyle: { color: "#94a3b8" } }] : []),
    ].filter((d) => d.value > 0);

    const ch2 = window.echarts.init(costEl);
    ch2.setOption({
      animationDuration: 300,
      tooltip: { trigger: "item", formatter: "{b}：{c} 万 ({d}%)" },
      legend: { orient: "vertical", right: 4, top: "middle", itemWidth: 10, itemHeight: 10, textStyle: { fontSize: 11.5, color: "#334155" } },
      title: {
        text: `${totalWan}万`,
        subtext: "总投入",
        left: "31%",
        top: "38%",
        textAlign: "center",
        textStyle: { fontSize: 15, fontWeight: 700, color: "#0f172a" },
        subtextStyle: { fontSize: 11, color: "#64748b" },
      },
      series: [{
        type: "pie",
        radius: ["50%", "74%"],
        center: ["32%", "50%"],
        label: { show: false },
        data: pieData.length ? pieData : [{ name: "暂无投入", value: 1, itemStyle: { color: "#e2e8f0" } }],
      }],
    });
    chartInstances.push(ch2);
  }
}

export async function renderPilotOverview(switchView) {
  const container = document.getElementById("view-pilot_overview");
  if (!container) return;

  destroyCharts();
  container.innerHTML = `<div class="empty-state" style="padding:36px;">正在核算管理层驾驶舱...</div>`;

  const query = viewState.year && viewState.year !== "all" ? `?year=${encodeURIComponent(viewState.year)}` : "";
  const data = await api(`/api/pilot/overview${query}`);
  const s = data.summary || {};
  const allItems = data.items || [];
  const availableYears = data.available_years || [];
  const selectedYear = data.selected_year || "all";
  const isYear = selectedYear !== "all";
  const unassignedCount = Number(data.unassigned_year_count || 0);

  if (!isYear && allItems.length === 0) {
    renderEmptyState(container, switchView);
    return;
  }

  if (isYear && !availableYears.includes(selectedYear)) {
    viewState.year = "all";
    await renderPilotOverview(switchView);
    return;
  }

  if (viewState.owner && !(s.owners || []).includes(viewState.owner)) {
    viewState.owner = "";
  }

  const draw = () => {
    const items = getFilteredItems(allItems);
    const decisions = s.decision_items || [];
    const activeRightTab =
      viewState.rightTab === "auto"
        ? (decisions.length > 0 ? "decisions" : "charts")
        : viewState.rightTab;
    const activeFilterLabel = FILTER_LABELS[viewState.bucket] || "";
    const exportUrl = `/api/pilot/export${isYear ? `?year=${encodeURIComponent(selectedYear)}` : ""}`;
    const q = s.meeting_quadrant || { progress: [], issues: [], next_actions: [], support_needed: [] };

    container.innerHTML = `
      <!-- 顶栏控制条 -->
      <div class="pilot-top-controls v6-top-controls">
        <div class="pilot-year-pills" role="tablist" aria-label="年度切换">
          <button type="button" class="pilot-year-pill ${!isYear ? "active" : ""}" data-year="all">全部年度</button>
          ${availableYears.map((yr) => `
            <button type="button" class="pilot-year-pill ${selectedYear === yr ? "active" : ""}" data-year="${esc(yr)}">${esc(yr)} 年</button>
          `).join("")}
        </div>
        <div class="pilot-top-right">
          <span class="pilot-readonly-badge" title="全部指标由 3 张底表确定性算出，严禁过会前手改">🔒 看板只读 · 数出同源 · 截至 ${esc(data.as_of || "—")}</span>
          <a class="btn btn-secondary btn-sm" href="${exportUrl}" download>导出过会报告 (.xlsx)</a>
          <button type="button" class="btn btn-primary btn-sm" id="btn-go-progress-sheet">去打卡 / 填表</button>
        </div>
      </div>

      ${isYear && unassignedCount > 0 ? `
        <div class="pilot-unassigned-banner">
          <span>另有 <strong>${unassignedCount}</strong> 个未分年历史项目未计入 ${esc(selectedYear)} 年发生额。</span>
          <button type="button" class="pilot-link-btn" id="btn-back-all-year">切回全部年度 →</button>
        </div>
      ` : ""}

      <!-- 第一排：4 张财务底盘卡 + 1 张红黄绿灯倒计时聚合卡 -->
      ${renderTopKpiRow(s, isYear, selectedYear)}

      <!-- 第二排：左 62% 重点项目甘特进度条明细 + 右 38% 双 Tab（待决策议题 / ECharts 阶段漏斗与成本图） -->
      <div class="v6-cockpit-grid">
        <div class="v6-card v6-left-panel">
          <div class="v6-panel-head">
            <div class="v6-panel-head-left">
              <div class="pilot-seg-tabs" role="tablist">
                <button type="button" class="pilot-seg-tab ${viewState.tab === "projects" ? "active" : ""}" data-tab="projects">项目甘特与明细 (${allItems.length})</button>
                <button type="button" class="pilot-seg-tab ${viewState.tab === "owners" ? "active" : ""}" data-tab="owners">按负责人 (${(s.by_owner || []).length})</button>
              </div>
              ${activeFilterLabel ? `
                <button type="button" class="pilot-active-filter-chip" id="btn-clear-banner-bucket" title="清除筛选">
                  筛选：${esc(activeFilterLabel)} ×
                </button>
              ` : ""}
            </div>
            ${viewState.tab === "projects" ? `
              <div class="v6-panel-head-right">
                <select id="pilot-owner-filter" class="pilot-owner-select" aria-label="按负责人筛选">
                  <option value="">全部负责人</option>
                  ${(s.owners || []).map((o) => `<option value="${esc(o)}" ${viewState.owner === o ? "selected" : ""}>${esc(o)}</option>`).join("")}
                </select>
              </div>
            ` : ""}
          </div>
          ${viewState.tab === "projects"
            ? renderGanttProjectsTable(items, isYear, selectedYear)
            : renderOwnersCompactTable(s.by_owner || data.by_owner || [], isYear, selectedYear)}
        </div>

        <div class="v6-card v6-right-panel">
          <div class="v6-panel-head">
            <div class="pilot-seg-tabs" role="tablist">
              <button type="button" class="pilot-seg-tab ${activeRightTab === "decisions" ? "active" : ""}" data-right-tab="decisions">
                待决策议题 ${decisions.length > 0 ? `<span class="v6-red-badge">${decisions.length}</span>` : ""}
              </button>
              <button type="button" class="pilot-seg-tab ${activeRightTab === "charts" ? "active" : ""}" data-right-tab="charts">
                阶段漏斗与成本图
              </button>
            </div>
          </div>

          ${activeRightTab === "decisions" ? `
            <div class="v6-decision-scroll">
              ${decisions.length === 0 ? `
                <div class="empty-state" style="padding:36px 12px;">当前无触发红线或标记「需拍板/需协调」的议题。</div>
              ` : decisions.map((d) => `
                <div class="v6-decision-item is-${esc(d.health_light || "red")}">
                  <div class="v6-decision-top">
                    <div class="pilot-decision-tags">
                      <i class="pilot-light-dot is-${esc(d.health_light || "red")}"></i>
                      ${(d.trigger_tags || []).slice(0, 3).map((t) => `<span class="pilot-decision-tag ${t === "需协调" ? "is-coord" : ""}">${esc(t)}</span>`).join("")}
                    </div>
                    <span class="pilot-action-amount">${esc(d.amount_label || "")}</span>
                  </div>
                  <div class="v6-decision-name">${esc(d.project_name)} <span class="muted">· ${esc(d.owner)}</span></div>
                  <div class="v6-decision-desc">${esc(d.note || d.issue_summary)}</div>
                  <div class="v6-decision-foot">
                    <span class="v6-decision-act">${esc(d.suggested_action)}</span>
                    <button type="button" class="btn btn-secondary btn-sm" data-jump-whatif="${d.project_id}">试算 ↗</button>
                  </div>
                </div>
              `).join("")}
            </div>
          ` : `
            <div class="v6-charts-stack">
              <div class="v6-chart-block">
                <div class="v6-chart-title">各阶段项目分布</div>
                <div id="v6-chart-stage" style="width:100%; height:172px;"></div>
              </div>
              <div class="v6-chart-block">
                <div class="v6-chart-title">三类成本结构占比（${isYear ? `${esc(selectedYear)} 年` : "全周期"}）</div>
                <div id="v6-chart-cost" style="width:100%; height:176px;"></div>
              </div>
            </div>
          `}
        </div>
      </div>

      <!-- 第三排：紧凑 2×2 四宫格过会汇报 -->
      <div class="v6-card v6-quadrant-card" aria-label="四宫格过会汇报">
        <div class="pilot-quadrant-head">
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <span class="pilot-panel-title" style="margin:0;">四宫格过会汇报（${isYear ? `${esc(selectedYear)} 年度` : "全周期"} · 自动汇总）</span>
            <span class="muted" style="font-size:12px;">${esc((data.executive_diagnosis || s.executive_diagnosis)?.headline || "")}</span>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" id="btn-copy-quadrant">一键复制四宫格</button>
            <button type="button" class="btn btn-primary btn-sm" id="btn-ai-deep-quadrant">AI 深度润色 →</button>
          </div>
        </div>
        <div class="pilot-quadrant-grid">
          <div class="pilot-quadrant-box">
            <div class="pilot-quadrant-box-title">① 本期核心进展</div>
            <ul class="pilot-quadrant-list">${(q.progress || []).map((line) => `<li>${esc(line)}</li>`).join("")}</ul>
          </div>
          <div class="pilot-quadrant-box">
            <div class="pilot-quadrant-box-title">② 偏差与卡点（血缘可查）</div>
            <ul class="pilot-quadrant-list">${(q.issues || []).map((line) => `<li>${esc(line)}</li>`).join("")}</ul>
          </div>
          <div class="pilot-quadrant-box">
            <div class="pilot-quadrant-box-title">③ 下期动作</div>
            <ul class="pilot-quadrant-list">${(q.next_actions || []).map((line) => `<li>${esc(line)}</li>`).join("")}</ul>
          </div>
          <div class="pilot-quadrant-box is-support">
            <div class="pilot-quadrant-box-title">④ 需领导拍板 / 支持事项</div>
            <ul class="pilot-quadrant-list">${(q.support_needed || []).map((line) => `<li>${esc(line)}</li>`).join("")}</ul>
          </div>
        </div>
      </div>
    `;

    if (activeRightTab === "charts") {
      mountRightCharts(container, s, isYear);
    } else {
      destroyCharts();
    }

    // 年度切换
    container.querySelectorAll(".pilot-year-pill[data-year]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const nextYear = btn.dataset.year || "all";
        if (nextYear === viewState.year) return;
        viewState.year = nextYear;
        viewState.bucket = "all";
        viewState.highlightPid = null;
        await renderPilotOverview(switchView);
      });
    });

    container.querySelector("#btn-back-all-year")?.addEventListener("click", async () => {
      viewState.year = "all";
      viewState.bucket = "all";
      await renderPilotOverview(switchView);
    });

    container.querySelector("#btn-go-progress-sheet")?.addEventListener("click", () => {
      switchView("sheet_progress");
    });

    container.querySelector("#btn-clear-banner-bucket")?.addEventListener("click", () => {
      viewState.bucket = "all";
      draw();
    });

    container.querySelector("#btn-reset-table-filters")?.addEventListener("click", () => {
      viewState.bucket = "all";
      viewState.owner = "";
      draw();
    });

    // 右栏双 Tab 切换
    container.querySelectorAll("[data-right-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        viewState.rightTab = btn.dataset.rightTab || "decisions";
        draw();
      });
    });

    // 左栏按项目 / 按负责人切换
    container.querySelectorAll("[data-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        viewState.tab = btn.dataset.tab || "projects";
        draw();
      });
    });

    // 红黄绿灯与倒计时点击筛选
    container.querySelectorAll("[data-bucket]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = btn.dataset.bucket || "all";
        viewState.tab = "projects";
        viewState.bucket = viewState.bucket === next && next !== "all" ? "all" : next;
        draw();
      });
    });

    container.querySelector("#pilot-owner-filter")?.addEventListener("change", (e) => {
      viewState.owner = e.target.value || "";
      draw();
    });

    // KPI 卡点击溯源
    container.querySelectorAll("[data-lineage-target]").forEach((card) => {
      const trigger = () => {
        const target = card.dataset.lineageTarget;
        if (target) openPortfolioLineageDrawer(target, selectedYear, () => renderPilotOverview(switchView));
      };
      card.addEventListener("click", trigger);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          trigger();
        }
      });
    });

    // 项目行点击打开 3-Tab 抽屉
    container.querySelectorAll("tr[data-pilot-pid]").forEach((tr) => {
      tr.addEventListener("click", () => {
        const pid = Number(tr.dataset.pilotPid);
        viewState.highlightPid = pid;
        openPilotDetailDrawer(pid, () => renderPilotOverview(switchView), "lineage");
      });
    });

    // 待决策议题点击直达抽屉「现场假设试算」Tab
    container.querySelectorAll("[data-jump-whatif]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pid = Number(btn.dataset.jumpWhatif);
        viewState.highlightPid = pid;
        openPilotDetailDrawer(pid, () => renderPilotOverview(switchView), "whatif");
      });
    });

    // 按负责人下钻
    container.querySelectorAll("[data-drill-owner], tr[data-owner-row]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        const owner = el.dataset.drillOwner || el.dataset.ownerRow || "";
        if (!owner) return;
        viewState.tab = "projects";
        viewState.owner = owner;
        viewState.bucket = "all";
        draw();
      });
    });

    // 四宫格一键复制 & AI 深度润色
    container.querySelector("#btn-copy-quadrant")?.addEventListener("click", async () => {
      const title = `部门项目四宫格过会汇报（${isYear ? `${selectedYear}年度` : "全周期"} · 截至 ${data.as_of || "—"}）`;
      const fmtList = (arr) => (arr || []).map((line) => `- ${line}`).join("\n");
      const text = [
        title,
        "\n【① 本期核心进展】\n" + fmtList(q.progress),
        "\n【② 偏差与卡点】\n" + fmtList(q.issues),
        "\n【③ 下期动作】\n" + fmtList(q.next_actions),
        "\n【④ 需领导拍板/支持事项】\n" + fmtList(q.support_needed),
      ].join("\n");
      try {
        await navigator.clipboard.writeText(text);
        toast("已复制四宫格过会汇报", "ok");
      } catch {
        toast("复制失败，请手动选中复制", "err");
      }
    });

    container.querySelector("#btn-ai-deep-quadrant")?.addEventListener("click", () => {
      window.__pilotAiPendingMode = { mode: "quadrant", year: selectedYear };
      switchView("pilot_ai");
    });
  };

  draw();
}

export function initPilotDetailDrawer() {
  const drawer = document.getElementById("drawer-pilot-detail");
  const close = () => drawer?.classList.add("hidden");
  document.getElementById("btn-close-pilot-drawer")?.addEventListener("click", close);
  document.getElementById("drawer-pilot-backdrop")?.addEventListener("click", close);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && drawer && !drawer.classList.contains("hidden")) close();
  });
}

export async function openPortfolioLineageDrawer(target, selectedYear, onSaved) {
  const drawer = document.getElementById("drawer-pilot-detail");
  const titleEl = document.getElementById("drawer-pilot-title");
  const subEl = document.getElementById("drawer-pilot-sub");
  const bodyEl = document.getElementById("drawer-pilot-body");
  if (!drawer || !bodyEl) return;

  drawer.classList.remove("hidden");
  titleEl.textContent = "加载指标血缘...";
  subEl.textContent = "";
  bodyEl.innerHTML = `<div class="empty-state" style="padding:28px;">正在向上溯源该指标的计算公式与逐项目构成...</div>`;

  try {
    const qs = new URLSearchParams({ target, year: selectedYear || "all" }).toString();
    const res = await api(`/api/pilot/lineage?${qs}`);
    const scopeLabel = res.selected_year && res.selected_year !== "all" ? `${res.selected_year} 年度视角` : "全周期视角";
    const batches = res.source_batches || [];
    const batchTxt = batches.length > 0
      ? batches.map((b) => `${b.filename}${b.data_as_of ? `（${b.data_as_of}）` : ""}`).join("、")
      : "在线盘账台账";

    titleEl.textContent = `${res.label} · 指标血缘溯源`;
    subEl.textContent = `${scopeLabel} · 当前结果：${res.display_value} · 核算日 ${res.as_of || "—"}`;

    const bps = res.missing_breakpoints || [];
    const contribs = res.contributions || [];

    bodyEl.innerHTML = `
      <div class="pilot-drawer-section">
        <h3>计算公式与统计口径</h3>
        <div class="pilot-lineage-formula-box">
          <div class="pilot-lineage-val-row">
            <span class="pilot-lineage-val-label">${esc(res.label)}</span>
            <strong class="pilot-lineage-val-main">${esc(res.display_value)}</strong>
          </div>
          <div class="pilot-lineage-formula"><strong>公式：</strong>${esc(res.formula || "")}</div>
          <div class="pilot-lineage-def"><strong>口径：</strong>${esc(res.definition || "")}</div>
          <div class="pilot-lineage-source">数据来源：${esc(batchTxt)}</div>
        </div>
      </div>

      ${bps.length > 0 ? `
        <div class="pilot-drawer-section">
          <h3>影响口径的缺失断点提醒（${bps.length} 处）</h3>
          <div class="pilot-bp-list">
            ${bps.map((bp) => `
              <div class="pilot-bp-row is-${esc(bp.severity || "warning")}" data-jump-project="${bp.project_id}">
                <div class="pilot-bp-row-head">
                  <span class="pilot-bp-tag is-${esc(bp.severity || "warning")}">缺 ${esc(bp.label)}</span>
                  <strong>${esc(bp.project_name)}</strong>
                  <span class="muted">${bp.customer_name ? `${esc(bp.customer_name)} · ` : ""}${esc(bp.owner || "")}</span>
                </div>
                <div class="pilot-bp-row-impact">${esc(bp.impact)}</div>
              </div>
            `).join("")}
          </div>
        </div>
      ` : ""}

      <div class="pilot-drawer-section">
        <h3>逐项目贡献明细（点击项目查看单项目血缘与试算）</h3>
        <div class="pilot-table-wrap">
          <table class="pilot-mini-table pilot-contrib-table">
            <thead>
              <tr><th>项目与甲方</th><th>贡献额(万)</th><th>占比</th><th>口径说明</th></tr>
            </thead>
            <tbody>
              ${contribs.length === 0 ? `
                <tr><td colspan="4" style="text-align:center; color:#64748b;">暂无贡献项目</td></tr>
              ` : contribs.map((c) => `
                <tr class="pilot-clickable-row" data-jump-project="${c.project_id}">
                  <td>
                    <div style="font-weight:600; color:#0f172a;">${esc(c.project_name)}</div>
                    <div style="font-size:11.5px; color:#64748b;">${c.customer_name ? `${esc(c.customer_name)} · ` : ""}${esc(c.owner || "")}</div>
                  </td>
                  <td style="font-weight:700; color:${Number(c.contribution_wan || 0) < 0 ? "#cf1322" : "#0f172a"};">
                    ${res.target === "year_net_cashflow" ? fmtSignedWan(c.contribution_wan) : fmtWan(c.contribution_wan, "0")}
                  </td>
                  <td>${c.share_pct != null ? `${c.share_pct}%` : "—"}</td>
                  <td style="text-align:left; white-space:normal; color:#475569; font-size:12px;">${esc(c.note_detail || c.profit_label || "")}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;

    bodyEl.querySelectorAll("[data-jump-project]").forEach((el) => {
      el.addEventListener("click", () => {
        const pid = Number(el.dataset.jumpProject);
        if (pid) openPilotDetailDrawer(pid, onSaved, "lineage");
      });
    });
  } catch (err) {
    bodyEl.innerHTML = `<div class="empty-state" style="padding:28px; color:#cf1322;">加载指标血缘失败：${esc(err.message)}</div>`;
  }
}

function renderProjectLineageSection(lineage) {
  if (!lineage) return "";
  const bps = lineage.missing_breakpoints || [];
  const chain = lineage.evidence_chain || [];
  const src = lineage.source_meta || {};

  const statusBadge = (status) => {
    if (status === "missing") return `<span class="pilot-l0-chip is-missing">未填</span>`;
    if (status === "unassigned") return `<span class="pilot-l0-chip is-warn">未分年</span>`;
    return "";
  };

  return `
    <div class="pilot-drawer-section">
      <div class="pilot-section-head-row">
        <h3>字段血缘与缺失断点</h3>
        <span class="pilot-source-badge">来源：${esc(src.filename || "在线盘账台账")}${src.data_as_of ? ` · ${esc(src.data_as_of)}` : ""}</span>
      </div>

      ${bps.length > 0 ? `
        <div class="pilot-bp-tags">
          ${bps.map((bp) => `<span class="pilot-bp-tag is-${esc(bp.severity || "warning")}" title="${esc(bp.impact)}">断点：${esc(bp.label)}（${esc(bp.impact)}）</span>`).join("")}
        </div>
      ` : `<div class="pilot-bp-ok">关键字段完整，未发生血缘降级断点。</div>`}

      <div class="pilot-lineage-steps">
        ${chain.map((step) => `
          <div class="pilot-lineage-step is-${esc((step.layer || "L0").toLowerCase())}">
            <div class="pilot-lineage-step-head">
              <span class="pilot-lineage-step-badge">${esc(step.layer)}</span>
              <strong>${esc(step.title)}</strong>
              <span class="pilot-lineage-step-summary">${esc(step.summary || "")}</span>
            </div>
            <div class="pilot-lineage-step-body">
              ${step.layer === "L0" ? `
                <div class="pilot-l0-grid">
                  ${(step.items || []).map((it) => `
                    <div class="pilot-l0-item ${it.status === "missing" ? "is-missing" : ""}">
                      <span class="k">${esc(it.label)}</span>
                      <span class="v">${esc(it.value)} ${statusBadge(it.status)}</span>
                    </div>
                  `).join("")}
                </div>
              ` : step.layer === "L1" ? `
                <div class="pilot-l1-list">
                  ${(step.items || []).map((it) => `
                    <div class="pilot-l1-row">
                      <div class="pilot-l1-top">
                        <span><strong>${esc(it.label)}</strong> = ${esc(it.value)}</span>
                        ${(it.degraded_by || []).length > 0 ? `<span class="pilot-bp-tag is-warning">缺 ${esc(it.degraded_by.join("、"))}</span>` : ""}
                      </div>
                      <div class="pilot-l1-formula">${esc(it.formula)}</div>
                    </div>
                  `).join("")}
                </div>
              ` : `
                <div class="pilot-l2-list">
                  ${(step.items || []).map((it) => `
                    <div class="pilot-l2-row is-${esc(it.severity || "ok")}">
                      <div class="pilot-l2-head"><span class="pilot-pill ${pillClass(it.severity)}">${esc(it.label)}</span></div>
                      <div class="pilot-l2-detail"><strong>实际：</strong>${esc(it.actual)}</div>
                      <div class="pilot-l2-detail muted"><strong>阈值：</strong>${esc(it.threshold)}</div>
                    </div>
                  `).join("")}
                </div>
              `}
            </div>
          </div>
        `).join("")}
      </div>
    </div>
  `;
}

function renderWhatIfResult(sim) {
  const pb = sim.before?.project || {};
  const pa = sim.after?.project || {};
  const pd = sim.delta?.project || {};
  const portB = sim.before?.portfolio || {};
  const portA = sim.after?.portfolio || {};
  const portD = sim.delta?.portfolio || {};

  const deltaTxt = (val, unit = "万") => {
    if (val === null || val === undefined || Number(val) === 0) return `<span class="muted">无变化</span>`;
    const num = Number(val);
    return `<strong>${num > 0 ? `+${num}` : `${num}`} ${unit}</strong>`;
  };

  return `
    <div class="pilot-whatif-result">
      <div class="pilot-whatif-summary">
        ${pd.rating_flipped ? `<span class="pilot-pill pilot-pill-warning" style="margin-right:6px;">评级翻转</span>` : ""}
        ${esc(sim.impact_summary || "")}
      </div>
      <div class="pilot-whatif-compare-grid">
        <div class="pilot-whatif-box">
          <div class="pilot-whatif-box-title">单项目影响（前 → 后）</div>
          <div class="pilot-whatif-kv">
            <span>盈亏判断</span>
            <span><span class="pilot-pill ${pillClass(pb.profit_level)}">${esc(pb.profit_label)}</span><span class="pilot-arrow">→</span><span class="pilot-pill ${pillClass(pa.profit_level)}">${esc(pa.profit_label)}</span></span>
          </div>
          <div class="pilot-whatif-kv">
            <span>预计盈亏</span>
            <span>${fmtWan(pb.projected_profit_wan, "暂缺")} 万 → <strong>${fmtWan(pa.projected_profit_wan, "暂缺")} 万</strong></span>
          </div>
          <div class="pilot-whatif-kv">
            <span>项目净垫资</span>
            <span>${fmtWan(pb.net_advance_wan, "0")} 万 → <strong>${fmtWan(pa.net_advance_wan, "0")} 万</strong>（${deltaTxt(pd.net_advance_wan)}）</span>
          </div>
        </div>
        <div class="pilot-whatif-box">
          <div class="pilot-whatif-box-title">部门总盘子级联影响</div>
          <div class="pilot-whatif-kv"><span>部门净垫资</span><span>${fmtWan(portB.total_net_advance_wan, "0")} 万 → <strong>${fmtWan(portA.total_net_advance_wan, "0")} 万</strong>（${deltaTxt(portD.total_net_advance_wan)}）</span></div>
          <div class="pilot-whatif-kv"><span>已验收未回款</span><span>${fmtWan(portB.accepted_uncollected_wan, "0")} 万 → <strong>${fmtWan(portA.accepted_uncollected_wan, "0")} 万</strong>（${deltaTxt(portD.accepted_uncollected_wan)}）</span></div>
          <div class="pilot-whatif-kv"><span>亏损/高危项数</span><span>${portB.loss_or_risk_count ?? 0} 项 → <strong>${portA.loss_or_risk_count ?? 0} 项</strong>（${deltaTxt(portD.loss_or_risk_count, "项")}）</span></div>
          <div class="pilot-whatif-kv"><span>整体预测毛利率</span><span>${portB.overall_margin_pct ?? "—"}% → <strong>${portA.overall_margin_pct ?? "—"}%</strong>（${deltaTxt(portD.overall_margin_pct, "%")}）</span></div>
        </div>
      </div>
    </div>
  `;
}

export async function openPilotDetailDrawer(projectId, onSaved, initialTab = "lineage") {
  const drawer = document.getElementById("drawer-pilot-detail");
  const titleEl = document.getElementById("drawer-pilot-title");
  const subEl = document.getElementById("drawer-pilot-sub");
  const bodyEl = document.getElementById("drawer-pilot-body");
  if (!drawer || !bodyEl) return;

  drawer.classList.remove("hidden");
  titleEl.textContent = "加载项目明细...";
  subEl.textContent = "";
  bodyEl.innerHTML = `<div class="empty-state" style="padding:28px;">正在读取项目详情与字段血缘...</div>`;

  try {
    const res = await api(`/api/pilot/projects/${projectId}/details`);
    const d = res.diagnosis;
    const yearly = res.yearly_breakdown || [];
    const lineage = res.lineage || null;

    titleEl.textContent = d.name;
    subEl.textContent = `${d.customer_name ? `甲方：${d.customer_name} · ` : ""}负责人：${d.owner || "未指定"} · ${d.pilot_status} · 进度 ${d.display_progress_pct ?? 50}%`;

    const totalCost = Math.max(Number(d.total_cost_wan || 0), 0.01);
    const laborWan = Number(d.labor_wan || 0);
    const subWan = Number(d.subcontract_wan || 0);
    const procWan = Number(d.procurement_wan || 0);
    const pct = (v) => (d.total_cost_wan > 0 ? Math.min(100, Math.round((v / totalCost) * 100)) : 0);

    const initLabor = d.labor_wan != null ? d.labor_wan : "";
    const initEtc = d.etc_wan != null ? d.etc_wan : "";
    const initRecv = d.received_wan != null ? d.received_wan : 0;

    let activeDrawerTab = initialTab;
    let simResultHtml = "";

    const renderDrawerBody = () => {
      bodyEl.innerHTML = `
        <div class="v6-drawer-tabs" role="tablist">
          <button type="button" class="v6-drawer-tab ${activeDrawerTab === "lineage" ? "active" : ""}" data-dtab="lineage">① 诊断与血缘</button>
          <button type="button" class="v6-drawer-tab ${activeDrawerTab === "breakdown" ? "active" : ""}" data-dtab="breakdown">② 分年度与成本拆解</button>
          <button type="button" class="v6-drawer-tab ${activeDrawerTab === "whatif" ? "active" : ""}" data-dtab="whatif">③ 现场假设试算</button>
        </div>

        ${activeDrawerTab === "lineage" ? `
          <div class="pilot-drawer-section">
            <h3>全周期诊断结论与管理动作</h3>
            <div style="margin-bottom:8px;">
              <span class="pilot-pill ${pillClass(d.profit_level)}">${esc(d.profit_label)}</span>
              ${(d.risk_tags || []).map((tag) => `<span class="pilot-status-tag" style="margin-left:6px;">${esc(tag)}</span>`).join("")}
            </div>
            <div style="font-size:13px; color:#334155; margin-bottom:6px;"><strong>出血点：</strong>${esc(d.where_lost_label)}</div>
            <div style="font-size:13px; color:#0f172a;"><strong>建议动作：</strong>${esc(d.management_action)}</div>
          </div>
          ${renderProjectLineageSection(lineage)}
        ` : activeDrawerTab === "breakdown" ? `
          <div class="pilot-drawer-section">
            <h3>分年度投入与回款拆解（万元）</h3>
            <div class="pilot-table-wrap">
              <table class="pilot-mini-table">
                <thead><tr><th>年度</th><th>人工</th><th>外协</th><th>采购</th><th>合计投入</th><th>回款</th><th>净现金流</th></tr></thead>
                <tbody>
                  ${yearly.length === 0 ? `<tr><td colspan="7" style="text-align:center; color:#64748b;">暂无分年度数据</td></tr>` : yearly.map((y) => `
                    <tr>
                      <td><strong>${esc(y.label)}</strong></td>
                      <td>${fmtWan(y.labor_wan, "—")}</td>
                      <td>${fmtWan(y.subcontract_wan, "—")}</td>
                      <td>${fmtWan(y.procurement_wan, "—")}</td>
                      <td><strong>${fmtWan(y.total_cost_wan, "0")}</strong></td>
                      <td>${fmtWan(y.received_wan, "0")}</td>
                      <td class="${Number(y.net_cashflow_wan || 0) < 0 ? "is-danger" : "is-ok"}">${fmtSignedWan(y.net_cashflow_wan)}</td>
                    </tr>
                  `).join("")}
                </tbody>
              </table>
            </div>
          </div>

          <div class="pilot-drawer-section">
            <h3>全周期成本三项占比（万元）</h3>
            <div class="pilot-cost-bars">
              <div class="pilot-cost-row"><span>总人工成本</span><div class="pilot-cost-track"><div class="pilot-cost-fill" style="width:${pct(laborWan)}%; background:#1677ff;"></div></div><span style="text-align:right;">${d.labor_wan == null ? "未填" : `${fmtWan(d.labor_wan)} 万 (${pct(laborWan)}%)`}</span></div>
              <div class="pilot-cost-row"><span>外协 / 分包</span><div class="pilot-cost-track"><div class="pilot-cost-fill" style="width:${pct(subWan)}%; background:#f59e0b;"></div></div><span style="text-align:right;">${d.subcontract_wan == null ? "未填" : `${fmtWan(d.subcontract_wan)} 万 (${pct(subWan)}%)`}</span></div>
              <div class="pilot-cost-row"><span>采购及其他</span><div class="pilot-cost-track"><div class="pilot-cost-fill" style="width:${pct(procWan)}%; background:#10b981;"></div></div><span style="text-align:right;">${d.procurement_wan == null ? "未填" : `${fmtWan(d.procurement_wan)} 万 (${pct(procWan)}%)`}</span></div>
            </div>
          </div>

          <div class="pilot-drawer-section">
            <h3>快速更新进度与卡点备注</h3>
            <div style="display:flex; align-items:center; gap:10px; margin-bottom:10px;">
              <label style="font-size:12.5px; color:#334155;">当前进度 (%)：</label>
              <input type="number" min="0" max="100" step="5" id="pilot-drawer-progress" value="${esc(d.progress_pct != null ? d.progress_pct : d.display_progress_pct)}" style="width:88px; height:32px; padding:0 8px; border:1px solid #cbd5e1; border-radius:6px;" />
            </div>
            <textarea id="pilot-drawer-note" rows="3" style="width:100%; padding:8px; border:1px solid #cbd5e1; border-radius:6px; font-size:13px;" placeholder="记录当前验收、回款或外协卡点（加 [需拍板] 或 [需协调] 可置顶过会）...">${esc(d.note || "")}</textarea>
            <div style="display:flex; justify-content:flex-end; margin-top:10px;">
              <button type="button" class="btn btn-primary btn-sm" id="btn-pilot-save-details">保存进度与备注</button>
            </div>
          </div>
        ` : `
          <div class="pilot-drawer-section pilot-whatif-panel">
            <div class="pilot-section-head-row">
              <h3>现场假设试算（纯内存推演，绝不改真实台账）</h3>
            </div>
            <div class="pilot-whatif-inputs">
              <label class="pilot-whatif-field"><span>人工成本 (万)</span><input type="number" step="0.5" id="whatif-labor" value="${esc(initLabor)}" placeholder="未填" /></label>
              <label class="pilot-whatif-field"><span>预计还要花 (万)</span><input type="number" step="0.5" id="whatif-etc" value="${esc(initEtc)}" placeholder="未填" /></label>
              <label class="pilot-whatif-field"><span>累计回款 (万)</span><input type="number" step="0.5" id="whatif-received" value="${esc(initRecv)}" placeholder="0" /></label>
            </div>
            <div class="pilot-whatif-actions">
              <button type="button" class="btn btn-primary btn-sm" id="btn-pilot-simulate">立即试算影响</button>
              <button type="button" class="btn btn-ghost btn-sm" id="btn-pilot-simulate-reset">恢复当前值</button>
            </div>
            <div id="pilot-whatif-output">${simResultHtml}</div>
          </div>
        `}
      `;

      bodyEl.querySelectorAll("[data-dtab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          activeDrawerTab = btn.dataset.dtab || "lineage";
          renderDrawerBody();
        });
      });

      bodyEl.querySelector("#btn-pilot-save-details")?.addEventListener("click", async () => {
        const note = bodyEl.querySelector("#pilot-drawer-note")?.value || "";
        const rawProg = bodyEl.querySelector("#pilot-drawer-progress")?.value;
        const progress_pct = rawProg !== undefined && rawProg !== "" ? Number(rawProg) : undefined;
        try {
          await api(`/api/pilot/projects/${projectId}/details`, {
            method: "PUT",
            body: JSON.stringify({ note, progress_pct }),
          });
          toast("已保存进度与卡点备注", "ok");
          if (typeof onSaved === "function") await onSaved();
        } catch (err) {
          toast(err.message, "err");
        }
      });

      const simBtn = bodyEl.querySelector("#btn-pilot-simulate");
      const resetSimBtn = bodyEl.querySelector("#btn-pilot-simulate-reset");
      const simOutput = bodyEl.querySelector("#pilot-whatif-output");
      const laborInp = bodyEl.querySelector("#whatif-labor");
      const etcInp = bodyEl.querySelector("#whatif-etc");
      const recvInp = bodyEl.querySelector("#whatif-received");

      resetSimBtn?.addEventListener("click", () => {
        if (laborInp) laborInp.value = String(initLabor);
        if (etcInp) etcInp.value = String(initEtc);
        if (recvInp) recvInp.value = String(initRecv);
        simResultHtml = "";
        if (simOutput) simOutput.innerHTML = "";
      });

      simBtn?.addEventListener("click", async () => {
        const overrides = {};
        if (laborInp && laborInp.value.trim() !== "") overrides.labor_wan = Number(laborInp.value);
        if (etcInp && etcInp.value.trim() !== "") overrides.etc_wan = Number(etcInp.value);
        if (recvInp && recvInp.value.trim() !== "") overrides.received_wan = Number(recvInp.value);
        if (Object.keys(overrides).length === 0) {
          toast("请至少填写一个试算数值", "err");
          return;
        }
        simBtn.disabled = true;
        simBtn.textContent = "推演中...";
        try {
          const sim = await api("/api/pilot/simulate", {
            method: "POST",
            body: JSON.stringify({ project_id: projectId, year: "all", overrides }),
          });
          simResultHtml = renderWhatIfResult(sim);
          if (simOutput) simOutput.innerHTML = simResultHtml;
        } catch (err) {
          toast(err.message, "err");
        } finally {
          simBtn.disabled = false;
          simBtn.textContent = "立即试算影响";
        }
      });
    };

    renderDrawerBody();
  } catch (err) {
    bodyEl.innerHTML = `<div class="empty-state" style="padding:28px; color:#cf1322;">加载失败：${esc(err.message)}</div>`;
  }
}
