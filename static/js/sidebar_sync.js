/** 左侧二级导航实时角标与当前项目上下文同步（独立无环模块） */

export function syncImpactSidebarBadges(portfolio) {
  if (!portfolio) return;
  const counts = {
    cost: (portfolio.systemic_cost_overruns || []).length,
    inventory: (portfolio.high_risk_inventory_projects || []).length,
    customer: (portfolio.shared_customer_risks || []).length,
    labor: (portfolio.labor_allocation_anomalies || []).length,
    manager: (portfolio.shared_manager_overload || []).length,
    gaps: (portfolio.systemic_lifecycle_gaps || []).length,
  };
  const totalDimsWithIssues = Object.values(counts).filter((n) => n > 0).length;
  const totalBadge = document.getElementById("nav-badge-impact-total");
  if (totalBadge) {
    totalBadge.textContent = String(totalDimsWithIssues);
    totalBadge.style.display = totalDimsWithIssues > 0 ? "inline-block" : "none";
  }
  for (const [key, count] of Object.entries(counts)) {
    const badge = document.getElementById(`nav-badge-impact-${key}`);
    const row = document.querySelector(`[data-nav-impact="${key}"]`);
    if (badge) {
      badge.textContent = String(count);
      badge.style.display = "inline-block";
      badge.classList.toggle("nav-pill-zero", count === 0);
    }
    if (row) row.classList.toggle("is-zero", count === 0);
  }
}

export function syncSidebarProjectDetail(detail) {
  const wrap = document.getElementById("nav-project-sub");
  if (!wrap) return;
  if (!detail || !detail.project) {
    wrap.classList.add("hidden");
    return;
  }
  const p = detail.project;
  const m = detail.metrics || {};
  const openRectCount = (detail.changes_and_risks || []).filter(
    (r) => r.record_type === "风险预警" && r.approval_status !== "已闭环"
  ).length;
  const issueCount = (detail.issue_chains || []).length;
  const snapCount = (detail.snapshots || []).length;

  wrap.classList.remove("hidden");
  const nameEl = document.getElementById("nav-project-name");
  const curLabel = document.getElementById("nav-project-current-label");
  const dotEl = document.getElementById("nav-project-dot");
  if (nameEl) nameEl.textContent = p.name || "当前项目";
  if (curLabel) curLabel.title = `[${p.project_code || "未编号"}] ${p.name || ""}`;
  if (dotEl) {
    dotEl.className = "nav-project-dot";
    const lvl = m.overall_alert_level;
    dotEl.classList.add(lvl === "红" ? "is-red" : lvl === "橙" ? "is-orange" : lvl === "黄" ? "is-yellow" : "is-blue");
  }

  const setPill = (id, count, suffix = "") => {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = `${count}${suffix}`;
    el.style.display = count > 0 ? "inline-block" : "none";
  };
  setPill("nav-badge-detail-issues", issueCount);
  setPill("nav-badge-detail-rect", openRectCount);
  setPill("nav-badge-detail-snaps", snapCount, "期");

  const settleLabel = document.getElementById("nav-label-detail-settlement");
  if (settleLabel) settleLabel.textContent = p.status === "商机筹备" ? "商机转立项" : "验收与决算";
}
