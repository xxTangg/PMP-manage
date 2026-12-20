/**
 * 页面 1【盘账总览】（一页纸经营诊断总览）
 * - 顶栏：年度切换胶囊（全部年度 + 动态年份）+ 导出诊断报告 (.xlsx) + 在线改表 / 导表
 * - 单年视角未分年提示条（支持一键切回全部年度）
 * - 第 1 层：5 张带比率/辅助口径的核心经营指标卡（随全周期/具体年度自动切换口径）
 * - 第 2 层：左栏经营总诊断（1 句总定性 + Top 3 优先拍板动作，点击定位项目）；右栏纯 CSS 双横向结构条（三类成本占比 + 各阶段压资/投入分布）
 * - 第 3 层：双视角台账（按项目看 / 按负责人看）+ 大白话筛选胶囊（0 项自动回退全部）+ 简洁抽屉（分年度投入回款拆解 + 成本占比 + 卡点备注）
 */

import { api, esc, toast } from "../api.js?v=5.3.0";

const viewState = {
  year: "all", // "all" | "2026" | ...
  tab: "projects", // "projects" | "owners"
  bucket: "all", // all | loss_or_risk | heavy_advance | missing_or_fake
  owner: "",
  highlightPid: null,
};

function fmtWan(val, emptyText = "未填") {
  if (val === null || val === undefined || val === "") return emptyText;
  const num = Number(val);
  if (Number.isNaN(num)) return emptyText;
  const fixed = Number(num.toFixed(2));
  return `${fixed}`;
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
    <div class="pilot-table-card" style="padding:48px 24px; text-align:center;">
      <h2 style="margin:0 0 8px; font-size:18px; color:#0f172a;">当前还没有在盘项目</h2>
      <p class="muted" style="margin:0 0 20px; font-size:13.5px;">
        你可以直接载入 6 个云安全跨年典型“烂账”样板体验一页纸经营诊断，或进入在线表格粘贴/上传 Excel。
      </p>
      <div style="display:flex; gap:10px; justify-content:center; flex-wrap:wrap;">
        <button type="button" class="btn btn-primary" id="btn-pilot-empty-seed">一键载入 6 个云安全演示样板</button>
        <button type="button" class="btn btn-secondary" id="btn-pilot-empty-sheet">去在线盘账 / 导表</button>
      </div>
    </div>
  `;
  container.querySelector("#btn-pilot-empty-seed")?.addEventListener("click", async () => {
    try {
      await api("/api/pilot/reset-demo", { method: "POST", body: JSON.stringify({}) });
      toast("已载入 6 个云安全跨年典型烂账演示样板", "ok");
      viewState.year = "all";
      await renderPilotOverview(switchView);
    } catch (err) {
      toast(err.message, "err");
    }
  });
  container.querySelector("#btn-pilot-empty-sheet")?.addEventListener("click", () => {
    switchView("pilot_sheet");
  });
}

function renderKpiCards(s, isYear, selectedYear) {
  if (!isYear) {
    const marginTxt = s.overall_margin_pct !== null && s.overall_margin_pct !== undefined
      ? `整体预测毛利率 ${s.overall_margin_pct}%`
      : "多项缺 ETC 暂无法测算毛利率";
    const profitTxt = s.predictable_profit_wan !== null && s.predictable_profit_wan !== undefined
      ? `可预测总盈亏 ${fmtSignedWan(s.predictable_profit_wan)} 万`
      : "待补后续投入";
    const colRate = s.collection_rate_pct !== null && s.collection_rate_pct !== undefined
      ? `整体回款率 ${s.collection_rate_pct}%`
      : "无合同基数";
    const advWan = Number(s.total_net_advance_wan || 0);
    const uncolWan = Number(s.accepted_uncollected_wan || 0);

    return `
      <div class="pilot-kpi-grid-5" aria-label="核心经营指标">
        <div class="pilot-kpi-card">
          <div class="pilot-kpi-label">在盘合同盘子</div>
          <div class="pilot-kpi-main">${fmtWan(s.total_contract_wan, "0")}<span class="pilot-kpi-unit">万</span></div>
          <div class="pilot-kpi-sub">${s.project_count || 0} 个项目 · ${profitTxt}</div>
          <div class="pilot-kpi-sub-muted">${marginTxt}</div>
        </div>
        <div class="pilot-kpi-card">
          <div class="pilot-kpi-label">累计投入 / 累计回款</div>
          <div class="pilot-kpi-main">${fmtWan(s.total_cost_wan, "0")}<span class="pilot-kpi-sep">/</span>${fmtWan(s.total_received_wan, "0")}<span class="pilot-kpi-unit">万</span></div>
          <div class="pilot-kpi-sub">${colRate}</div>
          <div class="pilot-kpi-sub-muted">人工占 ${s.cost_structure?.labor_pct || 0}% · 外协占 ${s.cost_structure?.subcontract_pct || 0}%</div>
        </div>
        <div class="pilot-kpi-card">
          <div class="pilot-kpi-label">部门净垫资</div>
          <div class="pilot-kpi-main ${advWan > 0 ? "is-warn" : "is-ok"}">${fmtWan(s.total_net_advance_wan, "0")}<span class="pilot-kpi-unit">万</span></div>
          <div class="pilot-kpi-sub">严重垫资 ${s.heavy_advance_count || 0} 项</div>
          <div class="pilot-kpi-sub-muted">累计已投入 − 累计已回款</div>
        </div>
        <div class="pilot-kpi-card">
          <div class="pilot-kpi-label">已验收未回款</div>
          <div class="pilot-kpi-main ${uncolWan > 0 ? "is-danger" : "is-ok"}">${fmtWan(s.accepted_uncollected_wan, "0")}<span class="pilot-kpi-unit">万</span></div>
          <div class="pilot-kpi-sub">涉及 ${s.accepted_uncollected_count || 0} 个已验/结项项目</div>
          <div class="pilot-kpi-sub-muted">已验未结清与已结项待收尾款</div>
        </div>
        <div class="pilot-kpi-card">
          <div class="pilot-kpi-label">亏损高危 / 缺数项目</div>
          <div class="pilot-kpi-main ${(s.loss_or_risk_count || 0) > 0 ? "is-danger" : "is-ok"}">${s.loss_or_risk_count || 0}<span class="pilot-kpi-unit">项高危</span></div>
          <div class="pilot-kpi-sub">风险敞口 ${fmtWan(s.risk_exposure_wan, "0")} 万 · 缺数 ${s.missing_or_fake_count || 0} 项</div>
          <div class="pilot-kpi-sub-muted">超期未验 ${s.overdue_count || 0} 项${s.max_overdue_days > 0 ? `（最长 ${s.max_overdue_days} 天）` : ""}</div>
        </div>
      </div>
    `;
  }

  // 具体年度视角
  const yoyTxt = s.yoy_cost_pct !== null && s.yoy_cost_pct !== undefined
    ? `较上年 ${s.yoy_cost_pct >= 0 ? "+" : ""}${s.yoy_cost_pct}%（上年 ${fmtWan(s.prev_year_total_cost_wan, "0")} 万）`
    : "无上年可比数据";
  const cfWan = Number(s.year_net_cashflow_wan || 0);
  const uncolWan = Number(s.accepted_uncollected_wan || 0);

  return `
    <div class="pilot-kpi-grid-5" aria-label="${esc(selectedYear)} 年度经营指标">
      <div class="pilot-kpi-card">
        <div class="pilot-kpi-label">${esc(selectedYear)} 年活跃项目</div>
        <div class="pilot-kpi-main">${s.project_count || 0}<span class="pilot-kpi-unit">项</span></div>
        <div class="pilot-kpi-sub">对应合同盘子 ${fmtWan(s.total_contract_wan, "0")} 万</div>
        <div class="pilot-kpi-sub-muted">跨年项目合同额已去重</div>
      </div>
      <div class="pilot-kpi-card">
        <div class="pilot-kpi-label">${esc(selectedYear)} 年总投入</div>
        <div class="pilot-kpi-main">${fmtWan(s.year_total_cost_wan, "0")}<span class="pilot-kpi-unit">万</span></div>
        <div class="pilot-kpi-sub">${yoyTxt}</div>
        <div class="pilot-kpi-sub-muted">人工 ${s.cost_structure?.labor_pct || 0}% · 外协 ${s.cost_structure?.subcontract_pct || 0}% · 采购 ${s.cost_structure?.procurement_pct || 0}%</div>
      </div>
      <div class="pilot-kpi-card">
        <div class="pilot-kpi-label">${esc(selectedYear)} 年总回款</div>
        <div class="pilot-kpi-main">${fmtWan(s.year_received_wan, "0")}<span class="pilot-kpi-unit">万</span></div>
        <div class="pilot-kpi-sub">当年收支比 ${s.year_total_cost_wan > 0 ? `${Math.round((s.year_received_wan / s.year_total_cost_wan) * 100)}%` : "—"}</div>
        <div class="pilot-kpi-sub-muted">全周期累计回款 ${fmtWan(s.total_received_wan, "0")} 万</div>
      </div>
      <div class="pilot-kpi-card">
        <div class="pilot-kpi-label">${esc(selectedYear)} 年净现金流</div>
        <div class="pilot-kpi-main ${cfWan < 0 ? "is-danger" : "is-ok"}">${fmtSignedWan(s.year_net_cashflow_wan)}<span class="pilot-kpi-unit">万</span></div>
        <div class="pilot-kpi-sub">${cfWan < 0 ? "当年净垫资" : "当年净流入"}（当年回款 − 当年投入）</div>
        <div class="pilot-kpi-sub-muted">涉及已验收未回款 ${fmtWan(uncolWan, "0")} 万</div>
      </div>
      <div class="pilot-kpi-card">
        <div class="pilot-kpi-label">全周期高危 / 缺数对照</div>
        <div class="pilot-kpi-main ${(s.loss_or_risk_count || 0) > 0 ? "is-danger" : "is-ok"}">${s.loss_or_risk_count || 0}<span class="pilot-kpi-unit">项高危</span></div>
        <div class="pilot-kpi-sub">缺数/漏报人工 ${s.missing_or_fake_count || 0} 项 · 超期 ${s.overdue_count || 0} 项</div>
        <div class="pilot-kpi-sub-muted">按全周期口径防年度切片误判</div>
      </div>
    </div>
  `;
}

function renderStructurePanel(s, isYear, selectedYear) {
  const cs = s.cost_structure || {};
  const stages = (s.stage_distribution || []).filter((st) => st.count > 0);
  const maxStageVal = Math.max(
    1,
    ...stages.map((st) => Math.abs(Number(isYear ? st.cost_wan : st.net_advance_wan) || 0))
  );

  const stageColors = {
    "执行中": "#2563eb",
    "待验收": "#f59e0b",
    "已验收未结清": "#dc2626",
    "已结项": "#16a34a",
    "无合同先实施": "#7c3aed",
  };

  return `
    <div class="pilot-panel">
      <div class="pilot-panel-title">结构透视（${isYear ? `${esc(selectedYear)} 年发生口径` : "全周期累计口径"}）</div>

      <div class="pilot-struct-block">
        <div class="pilot-struct-head">
          <span>三类成本结构占比</span>
          <span class="muted">合计 ${fmtWan(isYear ? s.year_total_cost_wan : s.total_cost_wan, "0")} 万</span>
        </div>
        <div class="pilot-stacked-bar" aria-label="三类成本结构条">
          ${(cs.labor_pct || 0) > 0 ? `<div class="pilot-seg" style="width:${cs.labor_pct}%; background:#2563eb;" title="人工 ${cs.labor_wan} 万 (${cs.labor_pct}%)"></div>` : ""}
          ${(cs.subcontract_pct || 0) > 0 ? `<div class="pilot-seg" style="width:${cs.subcontract_pct}%; background:#f59e0b;" title="外协 ${cs.subcontract_wan} 万 (${cs.subcontract_pct}%)"></div>` : ""}
          ${(cs.procurement_pct || 0) > 0 ? `<div class="pilot-seg" style="width:${cs.procurement_pct}%; background:#10b981;" title="采购及其他 ${cs.procurement_wan} 万 (${cs.procurement_pct}%)"></div>` : ""}
          ${(cs.unsplit_pct || 0) > 0 ? `<div class="pilot-seg" style="width:${cs.unsplit_pct}%; background:#94a3b8;" title="未拆结构 ${cs.unsplit_wan} 万 (${cs.unsplit_pct}%)"></div>` : ""}
        </div>
        <div class="pilot-struct-legend">
          <span><i style="background:#2563eb;"></i>人工 ${fmtWan(cs.labor_wan, "0")}万 (${cs.labor_pct || 0}%)</span>
          <span><i style="background:#f59e0b;"></i>外协 ${fmtWan(cs.subcontract_wan, "0")}万 (${cs.subcontract_pct || 0}%)</span>
          <span><i style="background:#10b981;"></i>采购 ${fmtWan(cs.procurement_wan, "0")}万 (${cs.procurement_pct || 0}%)</span>
          ${(cs.unsplit_wan || 0) > 0 ? `<span><i style="background:#94a3b8;"></i>未拆 ${fmtWan(cs.unsplit_wan, "0")}万 (${cs.unsplit_pct || 0}%)</span>` : ""}
        </div>
      </div>

      <div class="pilot-struct-block" style="margin-top:14px;">
        <div class="pilot-struct-head">
          <span>${isYear ? "各阶段当年投入分布" : "各阶段净垫资分布"}</span>
          <span class="muted">${stages.length} 个活跃阶段</span>
        </div>
        <div class="pilot-stage-bars">
          ${stages.length === 0 ? `<div class="muted" style="font-size:12.5px;">暂无阶段分布数据</div>` : stages.map((st) => {
            const val = Number(isYear ? st.cost_wan : st.net_advance_wan) || 0;
            const width = Math.min(100, Math.max(4, Math.round((Math.abs(val) / maxStageVal) * 100)));
            const color = stageColors[st.status] || "#475569";
            return `
              <div class="pilot-stage-row">
                <span class="pilot-stage-name">${esc(st.status)}<em>(${st.count})</em></span>
                <div class="pilot-cost-track"><div class="pilot-cost-fill" style="width:${width}%; background:${color};"></div></div>
                <span class="pilot-stage-val ${!isYear && val > 30 ? "is-danger" : ""}">${fmtWan(val, "0")} 万</span>
              </div>
            `;
          }).join("")}
        </div>
      </div>
    </div>
  `;
}

function renderExecutivePanel(ed) {
  const actions = ed?.top_actions || [];
  return `
    <div class="pilot-panel pilot-exec-panel">
      <div class="pilot-panel-title">经营总诊断与优先拍板动作</div>
      <div class="pilot-exec-headline">${esc(ed?.headline || "暂无诊断结论")}</div>
      <div class="pilot-top-actions">
        ${actions.length === 0 ? `<div class="muted" style="font-size:13px;">当前视角下无高危或待催收异常项，按计划推进即可。</div>` : actions.map((act) => `
          <button type="button" class="pilot-action-card" data-jump-pid="${act.project_id}">
            <div class="pilot-action-card-head">
              <span class="pilot-priority-badge is-${esc(act.category_code || "bleed")}">P${act.priority} · ${esc(act.category)}</span>
              <span class="pilot-action-amount">${esc(act.amount_label || "")}</span>
            </div>
            <div class="pilot-action-card-title">${esc(act.title)}</div>
            <div class="pilot-action-card-desc">${esc(act.action)}</div>
          </button>
        `).join("")}
      </div>
    </div>
  `;
}

function renderProjectsTable(items, isYear, selectedYear) {
  return `
    <div class="pilot-table-wrap">
      <table class="pilot-table">
        <thead>
          <tr>
            <th>项目与负责人</th>
            <th>${isYear ? `${esc(selectedYear)} 投入 / 回款 / 净现金流(万)` : "合同 / 已投入 / 已回款(万)"}</th>
            <th>${isYear ? "全周期盈亏判断（对照）" : "盈亏判断"}</th>
            <th>亏在哪</th>
            <th>状态与超期</th>
            <th>建议管理动作</th>
            <th style="width:68px; text-align:center;">明细</th>
          </tr>
        </thead>
        <tbody>
          ${items.length === 0 ? `
            <tr><td colspan="7" style="text-align:center; padding:32px; color:#64748b;">当前筛选条件下暂无项目</td></tr>
          ` : items.map((it) => `
            <tr data-pilot-pid="${it.project_id}" class="${viewState.highlightPid === it.project_id ? "is-highlighted" : ""}">
              <td>
                <div class="pilot-proj-name">${esc(it.name)}</div>
                <div class="pilot-proj-meta">${it.customer_name ? `${esc(it.customer_name)} · ` : ""}${esc(it.owner || "未指定")} · ${esc(it.project_code || "")}${isYear ? ` · 合同 ${fmtWan(it.contract_wan, "无")}万` : ""}</div>
              </td>
              ${isYear ? `
                <td class="pilot-money-stack">
                  <div class="pilot-money-line"><span class="pilot-money-k">投入</span><span class="pilot-money-v">${fmtWan(it.year_total_cost_wan, "0")}</span></div>
                  <div class="pilot-money-line"><span class="pilot-money-k">回款</span><span class="pilot-money-v">${fmtWan(it.year_received_wan, "0")}</span></div>
                  <div class="pilot-money-line"><span class="pilot-money-k">净流</span><span class="pilot-money-v ${Number(it.year_net_cashflow_wan || 0) < 0 ? "is-danger" : "is-ok"}">${fmtSignedWan(it.year_net_cashflow_wan)}</span></div>
                </td>
              ` : `
                <td class="pilot-money-stack">
                  <div class="pilot-money-line"><span class="pilot-money-k">合同</span><span class="pilot-money-v">${fmtWan(it.contract_wan, "无")}</span></div>
                  <div class="pilot-money-line"><span class="pilot-money-k">投入</span><span class="pilot-money-v">${fmtWan(it.total_cost_wan, "未报")}</span></div>
                  <div class="pilot-money-line"><span class="pilot-money-k">回款</span><span class="pilot-money-v">${fmtWan(it.received_wan, "0")}</span></div>
                </td>
              `}
              <td>
                <span class="pilot-pill ${pillClass(it.profit_level)}">${esc(it.profit_label)}</span>
                ${it.cost_unsplit ? `<div style="margin-top:4px;"><span class="pilot-status-tag">成本结构未拆</span></div>` : ""}
              </td>
              <td class="pilot-where-lost">${esc(it.where_lost_label)}</td>
              <td>
                <div><span class="pilot-status-tag">${esc(it.pilot_status)}</span></div>
                ${it.overdue_days > 0 ? `<span class="pilot-overdue-tag">超期 ${it.overdue_days} 天</span>` : (it.planned_end_date ? `<div class="pilot-proj-meta" style="margin-top:4px;">计划 ${esc(it.planned_end_date)}</div>` : "")}
              </td>
              <td class="pilot-action-text">${esc(it.management_action)}</td>
              <td style="text-align:center;">
                <button type="button" class="btn btn-secondary btn-sm" data-open-detail="${it.project_id}">查看</button>
              </td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderOwnersTable(byOwner, isYear, selectedYear) {
  return `
    <div class="pilot-table-wrap">
      <table class="pilot-table">
        <thead>
          <tr>
            <th>负责人</th>
            <th>项目数</th>
            <th>合同总额(万)</th>
            <th>${isYear ? `${esc(selectedYear)} 投入(万)` : "累计已投入(万)"}</th>
            <th>${isYear ? `${esc(selectedYear)} 回款(万)` : "累计已回款(万)"}</th>
            <th>${isYear ? `${esc(selectedYear)} 净现金流(万)` : "净垫资(万)"}</th>
            <th>已验收未回款(万)</th>
            <th>亏损 / 高危</th>
            <th>缺数 / 漏报</th>
            <th style="width:92px; text-align:center;">下钻</th>
          </tr>
        </thead>
        <tbody>
          ${(byOwner || []).length === 0 ? `
            <tr><td colspan="10" style="text-align:center; padding:32px; color:#64748b;">暂无负责人汇总数据</td></tr>
          ` : byOwner.map((o) => `
            <tr data-owner-row="${esc(o.owner)}">
              <td><strong>${esc(o.owner)}</strong></td>
              <td>${o.project_count}</td>
              <td class="num">${fmtWan(o.contract_wan, "0")}</td>
              <td class="num">${fmtWan(o.total_cost_wan, "0")}</td>
              <td class="num">${fmtWan(o.received_wan, "0")}</td>
              <td class="num ${isYear ? (Number(o.net_cashflow_wan || 0) < 0 ? "is-danger" : "is-ok") : (Number(o.net_advance_wan || 0) > 30 ? "is-danger" : "")}">
                ${isYear ? fmtSignedWan(o.net_cashflow_wan) : fmtWan(o.net_advance_wan, "0")}
              </td>
              <td class="num ${Number(o.accepted_uncollected_wan || 0) > 0 ? "is-warn" : ""}">${fmtWan(o.accepted_uncollected_wan, "0")}</td>
              <td>${o.loss_or_risk_count > 0 ? `<span class="pilot-pill pilot-pill-danger">${o.loss_or_risk_count} 项</span>` : `<span class="muted">0</span>`}</td>
              <td>${o.missing_or_fake_count > 0 ? `<span class="pilot-pill pilot-pill-missing">${o.missing_or_fake_count} 项</span>` : `<span class="muted">0</span>`}</td>
              <td style="text-align:center;">
                <button type="button" class="btn btn-secondary btn-sm" data-drill-owner="${esc(o.owner)}">看项目</button>
              </td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

export async function renderPilotOverview(switchView) {
  const container = document.getElementById("view-pilot_overview");
  if (!container) return;

  container.innerHTML = `<div class="empty-state" style="padding:36px;">正在核算经营诊断总览...</div>`;

  const query = viewState.year && viewState.year !== "all" ? `?year=${encodeURIComponent(viewState.year)}` : "";
  const data = await api(`/api/pilot/overview${query}`);
  const s = data.summary || {};
  const allItems = data.items || [];
  const availableYears = data.available_years || [];
  const selectedYear = data.selected_year || "all";
  const isYear = selectedYear !== "all";
  const unassignedCount = Number(data.unassigned_year_count || 0);

  // 若全库空（全部年度也 0 项），显示空状态引导
  if (!isYear && allItems.length === 0) {
    renderEmptyState(container, switchView);
    return;
  }

  // 若选中年份已无数据，自动回退全部年度
  if (isYear && !availableYears.includes(selectedYear)) {
    viewState.year = "all";
    await renderPilotOverview(switchView);
    return;
  }

  if (viewState.owner && !(s.owners || []).includes(viewState.owner)) {
    viewState.owner = "";
  }

  const draw = () => {
    // 若当前筛选胶囊为 0 项（但总列表非空），自动回退到「全部」，避免展示空表
    let items = getFilteredItems(allItems);
    if (viewState.bucket !== "all" && items.length === 0 && allItems.length > 0) {
      viewState.bucket = "all";
      items = getFilteredItems(allItems);
    }

    const exportUrl = `/api/pilot/export${isYear ? `?year=${encodeURIComponent(selectedYear)}` : ""}`;

    container.innerHTML = `
      <!-- 顶部操作行：年度切换胶囊 + 导出诊断报告 + 在线改表 -->
      <div class="pilot-top-controls">
        <div class="pilot-year-pills" role="tablist" aria-label="年度切换">
          <button type="button" class="pilot-year-pill ${!isYear ? "active" : ""}" data-year="all">全部年度</button>
          ${availableYears.map((yr) => `
            <button type="button" class="pilot-year-pill ${selectedYear === yr ? "active" : ""}" data-year="${esc(yr)}">${esc(yr)} 年</button>
          `).join("")}
        </div>
        <div class="pilot-top-right">
          <a class="btn btn-secondary btn-sm" href="${exportUrl}" download>导出诊断报告 (.xlsx)</a>
          <button type="button" class="btn btn-primary btn-sm" id="btn-go-pilot-sheet">在线改表 / 导表</button>
        </div>
      </div>

      ${isYear && unassignedCount > 0 ? `
        <div class="pilot-unassigned-banner">
          <span>提示：另有 <strong>${unassignedCount}</strong> 个未分年历史项目未计入 ${esc(selectedYear)} 年发生额（防历史老账混入当年）。</span>
          <button type="button" class="pilot-link-btn" id="btn-back-all-year">切回全部年度查看完整盘子 →</button>
        </div>
      ` : ""}

      <!-- 第 1 层：5 张核心经营指标卡 -->
      ${renderKpiCards(s, isYear, selectedYear)}

      <!-- 第 2 层：经营总诊断 + 纯 CSS 结构透视 -->
      <div class="pilot-mid-grid">
        ${renderExecutivePanel(data.executive_diagnosis || s.executive_diagnosis)}
        ${renderStructurePanel(s, isYear, selectedYear)}
      </div>

      <!-- 第 3 层：双视角台账（按项目看 / 按负责人看） -->
      <div class="pilot-filter-bar">
        <div class="pilot-filter-left">
          <div class="pilot-seg-tabs" role="tablist" aria-label="台账视角切换">
            <button type="button" class="pilot-seg-tab ${viewState.tab === "projects" ? "active" : ""}" data-tab="projects">按项目看 (${allItems.length})</button>
            <button type="button" class="pilot-seg-tab ${viewState.tab === "owners" ? "active" : ""}" data-tab="owners">按负责人看 (${(s.by_owner || []).length})</button>
          </div>
          ${viewState.tab === "projects" ? `
            <div class="pilot-capsules" role="tablist" aria-label="快速筛选">
              <button type="button" class="pilot-capsule ${viewState.bucket === "all" ? "active" : ""}" data-bucket="all">
                全部 <span class="pilot-capsule-cnt">${allItems.length}</span>
              </button>
              <button type="button" class="pilot-capsule ${viewState.bucket === "loss_or_risk" ? "active" : ""}" data-bucket="loss_or_risk">
                亏了或快亏了 <span class="pilot-capsule-cnt">${s.loss_or_risk_count || 0}</span>
              </button>
              <button type="button" class="pilot-capsule ${viewState.bucket === "heavy_advance" ? "active" : ""}" data-bucket="heavy_advance">
                严重垫资 <span class="pilot-capsule-cnt">${s.heavy_advance_count || 0}</span>
              </button>
              <button type="button" class="pilot-capsule ${viewState.bucket === "missing_or_fake" ? "active" : ""}" data-bucket="missing_or_fake">
                缺数与假盈利 <span class="pilot-capsule-cnt">${s.missing_or_fake_count || 0}</span>
              </button>
            </div>
          ` : ""}
        </div>

        ${viewState.tab === "projects" ? `
          <div class="pilot-filter-right">
            <select id="pilot-owner-filter" class="pilot-owner-select" aria-label="按负责人筛选">
              <option value="">全部负责人</option>
              ${(s.owners || []).map((o) => `<option value="${esc(o)}" ${viewState.owner === o ? "selected" : ""}>${esc(o)}</option>`).join("")}
            </select>
          </div>
        ` : ""}
      </div>

      <div class="pilot-table-card">
        ${viewState.tab === "projects"
          ? renderProjectsTable(items, isYear, selectedYear)
          : renderOwnersTable(s.by_owner || data.by_owner || [], isYear, selectedYear)}
      </div>
    `;

    // 年度切换
    container.querySelectorAll(".pilot-year-pill[data-year]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const nextYear = btn.dataset.year || "all";
        if (nextYear === viewState.year) return;
        viewState.year = nextYear;
        viewState.highlightPid = null;
        await renderPilotOverview(switchView);
      });
    });

    container.querySelector("#btn-back-all-year")?.addEventListener("click", async () => {
      viewState.year = "all";
      await renderPilotOverview(switchView);
    });

    container.querySelector("#btn-go-pilot-sheet")?.addEventListener("click", () => {
      switchView("pilot_sheet");
    });

    // Top 3 优先动作点击：高亮并打开对应项目抽屉
    container.querySelectorAll("[data-jump-pid]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pid = Number(btn.dataset.jumpPid);
        viewState.tab = "projects";
        viewState.bucket = "all";
        viewState.owner = "";
        viewState.highlightPid = pid;
        draw();
        const row = container.querySelector(`tr[data-pilot-pid="${pid}"]`);
        row?.scrollIntoView({ behavior: "smooth", block: "center" });
        openPilotDetailDrawer(pid, () => renderPilotOverview(switchView));
      });
    });

    // 按项目看 / 按负责人看切换
    container.querySelectorAll(".pilot-seg-tab[data-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        viewState.tab = btn.dataset.tab || "projects";
        draw();
      });
    });

    container.querySelectorAll(".pilot-capsule[data-bucket]").forEach((btn) => {
      btn.addEventListener("click", () => {
        viewState.bucket = btn.dataset.bucket || "all";
        draw();
      });
    });

    container.querySelector("#pilot-owner-filter")?.addEventListener("change", (e) => {
      viewState.owner = e.target.value || "";
      draw();
    });

    container.querySelectorAll("tr[data-pilot-pid]").forEach((tr) => {
      tr.addEventListener("click", () => {
        const pid = Number(tr.dataset.pilotPid);
        viewState.highlightPid = pid;
        openPilotDetailDrawer(pid, () => renderPilotOverview(switchView));
      });
    });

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

async function openPilotDetailDrawer(projectId, onSaved) {
  const drawer = document.getElementById("drawer-pilot-detail");
  const titleEl = document.getElementById("drawer-pilot-title");
  const subEl = document.getElementById("drawer-pilot-sub");
  const bodyEl = document.getElementById("drawer-pilot-body");
  if (!drawer || !bodyEl) return;

  drawer.classList.remove("hidden");
  titleEl.textContent = "加载项目明细...";
  subEl.textContent = "";
  bodyEl.innerHTML = `<div class="empty-state" style="padding:28px;">正在读取项目盘账明细...</div>`;

  try {
    const res = await api(`/api/pilot/projects/${projectId}/details`);
    const d = res.diagnosis;
    const yearly = res.yearly_breakdown || [];

    titleEl.textContent = d.name;
    subEl.textContent = `${d.customer_name ? `甲方：${d.customer_name} · ` : ""}负责人：${d.owner || "未指定"} · ${d.pilot_status} · ${d.project_code || ""}`;

    const totalCost = Math.max(Number(d.total_cost_wan || 0), 0.01);
    const laborWan = Number(d.labor_wan || 0);
    const subWan = Number(d.subcontract_wan || 0);
    const procWan = Number(d.procurement_wan || 0);
    const pct = (v) => (d.total_cost_wan > 0 ? Math.min(100, Math.round((v / totalCost) * 100)) : 0);

    bodyEl.innerHTML = `
      <div class="pilot-drawer-section">
        <h3>全周期诊断结论与管理动作</h3>
        <div style="margin-bottom:8px;">
          <span class="pilot-pill ${pillClass(d.profit_level)}">${esc(d.profit_label)}</span>
          ${(d.risk_tags || []).map((tag) => `<span class="pilot-status-tag" style="margin-left:6px;">${esc(tag)}</span>`).join("")}
        </div>
        <div style="font-size:13px; color:#334155; margin-bottom:6px;"><strong>出血点：</strong>${esc(d.where_lost_label)}</div>
        <div style="font-size:13px; color:#0f172a;"><strong>建议动作：</strong>${esc(d.management_action)}</div>
      </div>

      <div class="pilot-drawer-section">
        <h3>分年度投入与回款拆解（万元）</h3>
        <div class="pilot-table-wrap">
          <table class="pilot-mini-table">
            <thead>
              <tr>
                <th>年度</th>
                <th>人工</th>
                <th>外协</th>
                <th>采购</th>
                <th>合计投入</th>
                <th>回款</th>
                <th>净现金流</th>
              </tr>
            </thead>
            <tbody>
              ${yearly.length === 0 ? `
                <tr><td colspan="7" style="text-align:center; color:#64748b;">暂无分年度数据</td></tr>
              ` : yearly.map((y) => `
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
        <h3>全周期成本三项占比（万元）${d.cost_unsplit ? ' <span class="pilot-status-tag">成本结构未拆</span>' : ""}</h3>
        ${d.cost_unsplit ? `
          <div style="font-size:13px; color:#475569;">本项目仅填报累计已投入 <strong>${fmtWan(d.total_cost_wan, "0")} 万</strong>，未拆分人工/外协/采购三项。</div>
        ` : `
          <div class="pilot-cost-bars">
            <div class="pilot-cost-row">
              <span>总人工成本</span>
              <div class="pilot-cost-track"><div class="pilot-cost-fill" style="width:${pct(laborWan)}%; background:#2563eb;"></div></div>
              <span style="text-align:right; font-variant-numeric:tabular-nums;">${d.labor_wan === null ? "未填" : `${fmtWan(d.labor_wan)} 万 (${pct(laborWan)}%)`}</span>
            </div>
            <div class="pilot-cost-row">
              <span>外协 / 分包</span>
              <div class="pilot-cost-track"><div class="pilot-cost-fill" style="width:${pct(subWan)}%; background:#f59e0b;"></div></div>
              <span style="text-align:right; font-variant-numeric:tabular-nums;">${d.subcontract_wan === null ? "未填" : `${fmtWan(d.subcontract_wan)} 万 (${pct(subWan)}%)`}</span>
            </div>
            <div class="pilot-cost-row">
              <span>采购及其他</span>
              <div class="pilot-cost-track"><div class="pilot-cost-fill" style="width:${pct(procWan)}%; background:#10b981;"></div></div>
              <span style="text-align:right; font-variant-numeric:tabular-nums;">${d.procurement_wan === null ? "未填" : `${fmtWan(d.procurement_wan)} 万 (${pct(procWan)}%)`}</span>
            </div>
          </div>
        `}
      </div>

      <div class="pilot-drawer-section">
        <h3>资金与进度概览</h3>
        <div class="pilot-detail-grid">
          <div class="pilot-detail-kv">
            <div class="k">净垫资（累计投入 − 累计回款）</div>
            <div class="v" style="color:${Number(d.net_advance_wan || 0) > 30 ? "#cf1322" : "#0f172a"};">${fmtWan(d.net_advance_wan, "0")} 万</div>
          </div>
          <div class="pilot-detail-kv">
            <div class="k">已验收未回款</div>
            <div class="v" style="color:${Number(d.accepted_uncollected_wan || 0) > 0 ? "#d46b08" : "#0f172a"};">${fmtWan(d.accepted_uncollected_wan, "0")} 万</div>
          </div>
          <div class="pilot-detail-kv">
            <div class="k">预计还要花（ETC）</div>
            <div class="v">${d.etc_wan === null ? "未填报" : `${fmtWan(d.etc_wan)} 万`}</div>
          </div>
          <div class="pilot-detail-kv">
            <div class="k">计划完工 / 验收日</div>
            <div class="v">${esc(d.planned_end_date || "未填")}${d.overdue_days > 0 ? `（超期 ${d.overdue_days} 天）` : ""}</div>
          </div>
        </div>
      </div>

      <div class="pilot-drawer-section">
        <h3>卡点 / 备注</h3>
        <textarea id="pilot-drawer-note" rows="3" style="width:100%; padding:8px; border:1px solid #cbd5e1; border-radius:6px; font-size:13px;" placeholder="记录当前验收、回款或外协卡点...">${esc(d.note || "")}</textarea>
      </div>

      <div style="display:flex; justify-content:flex-end; gap:8px; padding-bottom:8px;">
        <button type="button" class="btn btn-primary" id="btn-pilot-save-details">保存卡点备注</button>
      </div>
    `;

    bodyEl.querySelector("#btn-pilot-save-details")?.addEventListener("click", async () => {
      const note = bodyEl.querySelector("#pilot-drawer-note")?.value || "";
      try {
        await api(`/api/pilot/projects/${projectId}/details`, {
          method: "PUT",
          body: JSON.stringify({ note }),
        });
        toast("已保存卡点备注", "ok");
        if (typeof onSaved === "function") await onSaved();
      } catch (err) {
        toast(err.message, "err");
      }
    });
  } catch (err) {
    bodyEl.innerHTML = `<div class="empty-state" style="padding:28px; color:#cf1322;">加载失败：${esc(err.message)}</div>`;
  }
}
