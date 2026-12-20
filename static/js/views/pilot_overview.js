/**
 * 页面 1【盘账总览】（默认首页）
 * - 顶部 1 行硬账汇总
 * - 4 个大白话筛选胶囊 + 负责人快速过滤
 * - 7 列干净大表
 * - 点击任意行展开简洁抽屉（成本三项构成、净垫资、卡点备注、选填里程碑与回款节点）
 */

import { api, esc, toast } from "../api.js?v=5.3.0";

const filterState = {
  bucket: "all", // all | loss_or_risk | heavy_advance | missing_or_fake
  owner: "",
};

let latestData = null;

function fmtWan(val, emptyText = "未填") {
  if (val === null || val === undefined || val === "") return emptyText;
  const num = Number(val);
  if (Number.isNaN(num)) return emptyText;
  const fixed = Number(num.toFixed(2));
  return `${fixed}`;
}

function pillClass(level) {
  if (level === "danger") return "pilot-pill-danger";
  if (level === "missing") return "pilot-pill-missing";
  if (level === "warning") return "pilot-pill-warning";
  return "pilot-pill-ok";
}

function getFilteredItems(items) {
  return (items || []).filter((item) => {
    if (filterState.bucket !== "all" && !(item.filter_buckets || []).includes(filterState.bucket)) {
      return false;
    }
    if (filterState.owner && item.owner !== filterState.owner) {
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
        你可以直接载入 6 个云安全典型“烂账”样板体验 30 秒盘账，或进入在线表格粘贴/上传 Excel。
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
      toast("已载入 6 个云安全典型烂账演示样板", "ok");
      await renderPilotOverview(switchView);
    } catch (err) {
      toast(err.message, "err");
    }
  });
  container.querySelector("#btn-pilot-empty-sheet")?.addEventListener("click", () => {
    switchView("pilot_sheet");
  });
}

export async function renderPilotOverview(switchView) {
  const container = document.getElementById("view-pilot_overview");
  if (!container) return;

  container.innerHTML = `<div class="empty-state" style="padding:36px;">正在核算盘账总览...</div>`;

  const data = await api("/api/pilot/overview");
  latestData = data;
  const s = data.summary || {};
  const allItems = data.items || [];

  if (allItems.length === 0) {
    renderEmptyState(container, switchView);
    return;
  }

  // 如果当前选中的负责人已不存在，重置为空
  if (filterState.owner && !(s.owners || []).includes(filterState.owner)) {
    filterState.owner = "";
  }

  const draw = () => {
    const items = getFilteredItems(allItems);
    const netAdvWan = Number(s.total_net_advance_wan || 0);

    container.innerHTML = `
      <!-- 顶部 1 行硬账汇总 -->
      <div class="pilot-kpi-strip" aria-label="硬账汇总">
        <div class="pilot-kpi-item">
          <span class="pilot-kpi-label">在盘项目数</span>
          <span class="pilot-kpi-value">${s.project_count || 0}<span class="pilot-kpi-unit">项</span></span>
        </div>
        <div class="pilot-kpi-item">
          <span class="pilot-kpi-label">合同总额</span>
          <span class="pilot-kpi-value">${fmtWan(s.total_contract_wan, "0")}<span class="pilot-kpi-unit">万</span></span>
        </div>
        <div class="pilot-kpi-item">
          <span class="pilot-kpi-label">累计已投入</span>
          <span class="pilot-kpi-value">${fmtWan(s.total_cost_wan, "0")}<span class="pilot-kpi-unit">万</span></span>
        </div>
        <div class="pilot-kpi-item">
          <span class="pilot-kpi-label">累计已回款</span>
          <span class="pilot-kpi-value">${fmtWan(s.total_received_wan, "0")}<span class="pilot-kpi-unit">万</span></span>
        </div>
        <div class="pilot-kpi-item">
          <span class="pilot-kpi-label">部门净垫资</span>
          <span class="pilot-kpi-value ${netAdvWan > 0 ? "is-warn" : ""}">${fmtWan(s.total_net_advance_wan, "0")}<span class="pilot-kpi-unit">万</span></span>
        </div>
        <div class="pilot-kpi-item">
          <span class="pilot-kpi-label">亏损 / 高危</span>
          <span class="pilot-kpi-value ${(s.loss_or_risk_count || 0) > 0 ? "is-danger" : ""}">${s.loss_or_risk_count || 0}<span class="pilot-kpi-unit">项</span></span>
        </div>
        <div class="pilot-kpi-item">
          <span class="pilot-kpi-label">缺数与假盈利</span>
          <span class="pilot-kpi-value ${(s.missing_or_fake_count || 0) > 0 ? "is-warn" : ""}">${s.missing_or_fake_count || 0}<span class="pilot-kpi-unit">项</span></span>
        </div>
      </div>

      <!-- 4 个大白话筛选胶囊 + 负责人过滤 -->
      <div class="pilot-filter-bar">
        <div class="pilot-capsules" role="tablist" aria-label="快速筛选">
          <button type="button" class="pilot-capsule ${filterState.bucket === "all" ? "active" : ""}" data-bucket="all">
            全部 <span class="pilot-capsule-cnt">${allItems.length}</span>
          </button>
          <button type="button" class="pilot-capsule ${filterState.bucket === "loss_or_risk" ? "active" : ""}" data-bucket="loss_or_risk">
            亏了或快亏了 <span class="pilot-capsule-cnt">${s.loss_or_risk_count || 0}</span>
          </button>
          <button type="button" class="pilot-capsule ${filterState.bucket === "heavy_advance" ? "active" : ""}" data-bucket="heavy_advance">
            严重垫资 <span class="pilot-capsule-cnt">${s.heavy_advance_count || 0}</span>
          </button>
          <button type="button" class="pilot-capsule ${filterState.bucket === "missing_or_fake" ? "active" : ""}" data-bucket="missing_or_fake">
            缺数与假盈利 <span class="pilot-capsule-cnt">${s.missing_or_fake_count || 0}</span>
          </button>
        </div>

        <div class="pilot-filter-right">
          <select id="pilot-owner-filter" class="pilot-owner-select" aria-label="按负责人筛选">
            <option value="">全部负责人</option>
            ${(s.owners || []).map((o) => `<option value="${esc(o)}" ${filterState.owner === o ? "selected" : ""}>${esc(o)}</option>`).join("")}
          </select>
          <button type="button" class="btn btn-primary btn-sm" id="btn-go-pilot-sheet">在线改表 / 导表</button>
        </div>
      </div>

      <!-- 7 列干净大表 -->
      <div class="pilot-table-card">
        <div class="pilot-table-wrap">
          <table class="pilot-table">
            <thead>
              <tr>
                <th>项目与负责人</th>
                <th>合同 / 已投入 / 已回款(万)</th>
                <th>盈亏判断</th>
                <th>亏在哪</th>
                <th>状态与超期</th>
                <th>建议管理动作</th>
                <th style="width:70px; text-align:center;">明细</th>
              </tr>
            </thead>
            <tbody>
              ${items.length === 0 ? `
                <tr><td colspan="7" style="text-align:center; padding:32px; color:#64748b;">当前筛选条件下暂无项目</td></tr>
              ` : items.map((it) => `
                <tr data-pilot-pid="${it.project_id}">
                  <td>
                    <div class="pilot-proj-name">${esc(it.name)}</div>
                    <div class="pilot-proj-meta">${esc(it.owner || "未指定")} · ${esc(it.project_code || "")}</div>
                  </td>
                  <td class="pilot-money-stack">
                    <div class="pilot-money-line"><span class="pilot-money-k">合同</span><span class="pilot-money-v">${fmtWan(it.contract_wan, "无")}</span></div>
                    <div class="pilot-money-line"><span class="pilot-money-k">投入</span><span class="pilot-money-v">${fmtWan(it.total_cost_wan, "未报")}</span></div>
                    <div class="pilot-money-line"><span class="pilot-money-k">回款</span><span class="pilot-money-v">${fmtWan(it.received_wan, "0")}</span></div>
                  </td>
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
      </div>
    `;

    container.querySelectorAll(".pilot-capsule[data-bucket]").forEach((btn) => {
      btn.addEventListener("click", () => {
        filterState.bucket = btn.dataset.bucket || "all";
        draw();
      });
    });

    container.querySelector("#pilot-owner-filter")?.addEventListener("change", (e) => {
      filterState.owner = e.target.value || "";
      draw();
    });

    container.querySelector("#btn-go-pilot-sheet")?.addEventListener("click", () => {
      switchView("pilot_sheet");
    });

    container.querySelectorAll("tr[data-pilot-pid]").forEach((tr) => {
      tr.addEventListener("click", () => {
        openPilotDetailDrawer(Number(tr.dataset.pilotPid), () => renderPilotOverview(switchView));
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
    let milestones = (res.milestones || []).map((m) => ({
      name: m.name || "",
      planned_end: m.planned_end || "",
      status: m.status || "进行中",
    }));
    let paymentPlan = (res.payment_plan || []).map((p) => ({
      name: p.name || "",
      planned_date: p.planned_date || "",
      amount_wan: p.amount != null ? Number((Number(p.amount) / 10000).toFixed(2)) : "",
      received_wan: p.received_amount != null ? Number((Number(p.received_amount) / 10000).toFixed(2)) : "",
    }));

    titleEl.textContent = d.name;
    subEl.textContent = `负责人：${d.owner || "未指定"} · ${d.pilot_status} · ${d.project_code || ""}`;

    const totalCost = Math.max(Number(d.total_cost_wan || 0), 0.01);
    const laborWan = Number(d.labor_wan || 0);
    const subWan = Number(d.subcontract_wan || 0);
    const procWan = Number(d.procurement_wan || 0);
    const pct = (v) => (d.total_cost_wan > 0 ? Math.min(100, Math.round((v / totalCost) * 100)) : 0);

    const renderDrawer = () => {
      bodyEl.innerHTML = `
        <div class="pilot-drawer-section">
          <h3>诊断结论与管理动作</h3>
          <div style="margin-bottom:8px;">
            <span class="pilot-pill ${pillClass(d.profit_level)}">${esc(d.profit_label)}</span>
          </div>
          <div style="font-size:13px; color:#334155; margin-bottom:6px;"><strong>出血点：</strong>${esc(d.where_lost_label)}</div>
          <div style="font-size:13px; color:#0f172a;"><strong>建议动作：</strong>${esc(d.management_action)}</div>
        </div>

        <div class="pilot-drawer-section">
          <h3>成本三项构成（万元）${d.cost_unsplit ? ' <span class="pilot-status-tag">成本结构未拆</span>' : ""}</h3>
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
          <h3>净垫资与资金概览</h3>
          <div class="pilot-detail-grid">
            <div class="pilot-detail-kv">
              <div class="k">净垫资（已投入 − 已回款）</div>
              <div class="v" style="color:${Number(d.net_advance_wan || 0) > 30 ? "#cf1322" : "#0f172a"};">${fmtWan(d.net_advance_wan, "0")} 万</div>
            </div>
            <div class="pilot-detail-kv">
              <div class="k">预计还要花（ETC）</div>
              <div class="v">${d.etc_wan === null ? "未填报" : `${fmtWan(d.etc_wan)} 万`}</div>
            </div>
            <div class="pilot-detail-kv">
              <div class="k">目标成本 / 预算</div>
              <div class="v">${d.target_cost_wan === null ? "未填报" : `${fmtWan(d.target_cost_wan)} 万`}</div>
            </div>
            <div class="pilot-detail-kv">
              <div class="k">计划完工 / 验收日</div>
              <div class="v">${esc(d.planned_end_date || "未填")}${d.overdue_days > 0 ? `（超期 ${d.overdue_days} 天）` : ""}</div>
            </div>
          </div>
        </div>

        <div class="pilot-drawer-section">
          <h3>卡点 / 备注</h3>
          <textarea id="pilot-drawer-note" rows="2" style="width:100%; padding:8px; border:1px solid #cbd5e1; border-radius:6px; font-size:13px;" placeholder="记录当前验收、回款或外协卡点...">${esc(d.note || "")}</textarea>
        </div>

        <div class="pilot-drawer-section">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
            <h3 style="margin:0;">选填：关键里程碑</h3>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-pilot-add-ms">+ 加里程碑</button>
          </div>
          <div class="pilot-mini-list" id="pilot-ms-list">
            ${milestones.length === 0 ? `<div class="muted" style="font-size:12.5px;">暂无里程碑（选填，按需补充）</div>` : milestones.map((m, i) => `
              <div class="pilot-mini-row">
                <input type="text" data-ms-name="${i}" value="${esc(m.name)}" placeholder="里程碑名称" />
                <input type="date" data-ms-date="${i}" value="${esc(m.planned_end)}" />
                <select data-ms-status="${i}">
                  ${["未开始", "进行中", "已完成", "已滞后"].map((st) => `<option value="${st}" ${m.status === st ? "selected" : ""}>${st}</option>`).join("")}
                </select>
                <button type="button" class="btn btn-ghost btn-sm" data-ms-del="${i}">删</button>
              </div>
            `).join("")}
          </div>
        </div>

        <div class="pilot-drawer-section">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
            <h3 style="margin:0;">选填：非定期回款节点（首付 / 验收 / 质保金）</h3>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-pilot-add-pay">+ 加回款节点</button>
          </div>
          <div class="pilot-mini-list" id="pilot-pay-list">
            ${paymentPlan.length === 0 ? `<div class="muted" style="font-size:12.5px;">暂无回款节点（选填，按需补充）</div>` : paymentPlan.map((p, i) => `
              <div class="pilot-mini-row">
                <input type="text" data-pay-name="${i}" value="${esc(p.name)}" placeholder="如：首付款(30%)" />
                <input type="date" data-pay-date="${i}" value="${esc(p.planned_date)}" />
                <input type="number" step="0.1" data-pay-amt="${i}" value="${esc(p.amount_wan)}" placeholder="应收(万)" />
                <button type="button" class="btn btn-ghost btn-sm" data-pay-del="${i}">删</button>
              </div>
            `).join("")}
          </div>
        </div>

        <div style="display:flex; justify-content:flex-end; gap:8px; padding-bottom:8px;">
          <button type="button" class="btn btn-primary" id="btn-pilot-save-details">保存备注与选填明细</button>
        </div>
      `;

      const syncInputs = () => {
        d.note = bodyEl.querySelector("#pilot-drawer-note")?.value || "";
        milestones = milestones.map((m, i) => ({
          name: bodyEl.querySelector(`[data-ms-name="${i}"]`)?.value.trim() || "",
          planned_end: bodyEl.querySelector(`[data-ms-date="${i}"]`)?.value || "",
          status: bodyEl.querySelector(`[data-ms-status="${i}"]`)?.value || "进行中",
        }));
        paymentPlan = paymentPlan.map((p, i) => ({
          name: bodyEl.querySelector(`[data-pay-name="${i}"]`)?.value.trim() || "",
          planned_date: bodyEl.querySelector(`[data-pay-date="${i}"]`)?.value || "",
          amount_wan: bodyEl.querySelector(`[data-pay-amt="${i}"]`)?.value ?? "",
          received_wan: p.received_wan,
        }));
      };

      bodyEl.querySelector("#btn-pilot-add-ms")?.addEventListener("click", () => {
        syncInputs();
        milestones.push({ name: "", planned_end: "", status: "进行中" });
        renderDrawer();
      });
      bodyEl.querySelectorAll("[data-ms-del]").forEach((btn) => {
        btn.addEventListener("click", () => {
          syncInputs();
          milestones.splice(Number(btn.dataset.msDel), 1);
          renderDrawer();
        });
      });

      bodyEl.querySelector("#btn-pilot-add-pay")?.addEventListener("click", () => {
        syncInputs();
        paymentPlan.push({ name: "", planned_date: "", amount_wan: "", received_wan: "" });
        renderDrawer();
      });
      bodyEl.querySelectorAll("[data-pay-del]").forEach((btn) => {
        btn.addEventListener("click", () => {
          syncInputs();
          paymentPlan.splice(Number(btn.dataset.payDel), 1);
          renderDrawer();
        });
      });

      bodyEl.querySelector("#btn-pilot-save-details")?.addEventListener("click", async () => {
        syncInputs();
        try {
          const cleanMs = milestones.filter((m) => m.name);
          const cleanPay = paymentPlan
            .filter((p) => p.name)
            .map((p) => ({
              name: p.name,
              planned_date: p.planned_date,
              amount: p.amount_wan !== "" ? Math.round(Number(p.amount_wan) * 10000) : 0,
              received_amount: p.received_wan !== "" ? Math.round(Number(p.received_wan) * 10000) : 0,
            }));
          await api(`/api/pilot/projects/${projectId}/details`, {
            method: "PUT",
            body: JSON.stringify({
              note: d.note,
              milestones: cleanMs,
              payment_plan: cleanPay,
            }),
          });
          toast("已保存备注与选填明细", "ok");
          if (typeof onSaved === "function") await onSaved();
        } catch (err) {
          toast(err.message, "err");
        }
      });
    };

    renderDrawer();
  } catch (err) {
    bodyEl.innerHTML = `<div class="empty-state" style="padding:28px; color:#cf1322;">加载失败：${esc(err.message)}</div>`;
  }
}
