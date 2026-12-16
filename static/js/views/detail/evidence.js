/** 视角 3：数据依据与明细（装配区块并绑定表单/作废/复核事件） */

import { state, todayStr } from "../../state.js?v=5.3.0";
import { api, confirmAction, esc, getOperator, refreshProjectsCache, toast } from "../../api.js?v=5.3.0";
import {
  buildCluesAndBaselinesHtml,
  buildInvoicesAndLaborHtml,
  buildMilestonesAndReceivablesHtml,
  buildPeriodAndSettlementHtml,
  buildProfileChangesLedgersHtml,
} from "./evidence_sections.js?v=5.3.0";

const SECTION_LABELS = {
  invoice: "发票流转卡点维护",
  clue: "会议纪要与文本线索抽取",
  profile: "项目主档与专项管理字段",
  change: "已批变更登记（附件 10）",
  ledger: "单笔收支流水与 ETC 补录",
};

function snapshotMetricsForFeedback(projectId) {
  const hit = (state.projectsCache || []).find((x) => Number(x.project?.id) === Number(projectId));
  const m = hit?.metrics || {};
  return {
    margin: m.forecast_margin_rate ?? m.actual_margin_rate ?? null,
    alert: m.overall_alert_level || "",
    overdue: Number(m.receivable?.total_overdue_amount || 0),
  };
}

function formatImpactToast(projectId, before, baseMsg) {
  const after = snapshotMetricsForFeedback(projectId);
  const parts = [baseMsg];
  if (before.margin != null && after.margin != null && Math.abs(Number(after.margin) - Number(before.margin)) >= 0.05) {
    parts.push(`预计毛利率 ${Number(before.margin).toFixed(1)}% → ${Number(after.margin).toFixed(1)}%`);
  }
  if (before.alert && after.alert && before.alert !== after.alert) {
    parts.push(`预警等级 ${before.alert} → ${after.alert}`);
  }
  if (Math.abs(after.overdue - before.overdue) >= 100) {
    parts.push(`逾期回款 ${(before.overdue / 10000).toFixed(1)}万 → ${(after.overdue / 10000).toFixed(1)}万`);
  }
  if (parts.length === 1) parts.push("经营指标与风险已同步重算");
  return parts.join(" · ");
}

export function renderEvidencePerspective(container, detail, bl, reload, focusSection = "all") {
  const p = detail.project;
  const m = detail.metrics;
  const costCats = (state.meta.standard_cost_items || []).map((x) => x.name);
  const focusBar = focusSection !== "all" && SECTION_LABELS[focusSection] ? `
    <div class="dc-focus-bar" id="evidence-focus-bar">
      <span>当前聚焦：<strong>${esc(SECTION_LABELS[focusSection])}</strong>（单项目原地维护）</span>
      <button type="button" class="btn btn-secondary btn-sm" id="btn-show-all-evidence">展开全部项目档案</button>
    </div>
  ` : "";

  container.innerHTML = [
    focusBar,
    buildPeriodAndSettlementHtml(detail, m),
    buildMilestonesAndReceivablesHtml(m, bl),
    buildInvoicesAndLaborHtml(detail, p, m),
    buildCluesAndBaselinesHtml(detail),
    buildProfileChangesLedgersHtml(detail, p, m, bl, costCats),
  ].join("\n");

  const applyFocus = (section) => {
    const allowed = section === "ledger" ? new Set(["ledger", "ledger_list"]) : new Set([section]);
    container.querySelectorAll("[data-crud-section]").forEach((sec) => {
      const key = sec.getAttribute("data-crud-section");
      const show = section === "all" || allowed.has(key);
      sec.classList.toggle("hidden", !show);
      if (show && sec.tagName === "DETAILS" && section !== "all") {
        sec.open = true;
      }
    });
  };
  applyFocus(focusSection);
  container.querySelector("#btn-show-all-evidence")?.addEventListener("click", () => {
    container.querySelector("#evidence-focus-bar")?.remove();
    applyFocus("all");
  });

  bindProfileForm(p, reload);
  bindClueHandlers(container, p, reload);
  bindChangeAndLedgerHandlers(container, p, costCats, reload);
  bindInvoiceHandlers(container, p, reload);
}

function bindProfileForm(p, reload) {
  const fpf = document.getElementById("form-profile-fields");
  if (!fpf) return;
  fpf.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(fpf);
    const updatedCf = Object.assign({}, p.custom_fields || {});
    fpf.querySelectorAll("[data-edit-cf]").forEach((inp) => {
      if (inp.value === "") delete updatedCf[inp.dataset.editCf];
      else updatedCf[inp.dataset.editCf] = inp.type === "number" ? Number(inp.value) : inp.value;
    });
    const satRaw = String(fd.get("satisfaction_score") || "").trim();
    const payload = {
      name: String(fd.get("name") || "").trim() || p.name,
      program_group: String(fd.get("program_group") || "").trim(),
      customer_name: String(fd.get("customer_name") || "").trim(),
      project_manager: String(fd.get("project_manager") || "").trim() || p.project_manager,
      branch: fd.get("branch") || p.branch,
      contract_amount: Number(fd.get("contract_amount") || 0),
      target_margin_rate: Number(fd.get("target_margin_rate") || 20),
      confidential_approved: Boolean(fd.get("confidential_approved")),
      custom_fields: updatedCf,
      operator: getOperator(),
      reason: "更新项目基础主档与专项管理字段",
    };
    if (satRaw !== "") payload.satisfaction_score = Number(satRaw);
    const before = snapshotMetricsForFeedback(p.id);
    try {
      await api(`/api/projects/${p.id}/profile`, { method: "PUT", body: JSON.stringify(payload) });
      await refreshProjectsCache();
      toast(formatImpactToast(p.id, before, "项目主档已保存"));
      reload();
    } catch (err) { toast(err.message, "err"); }
  });
}

function bindClueHandlers(container, p, reload) {
  const formExtractClues = document.getElementById("form-extract-clues");
  if (formExtractClues) {
    formExtractClues.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("btn-run-clue-extract");
      const fd = new FormData(formExtractClues);
      if (btn) { btn.disabled = true; btn.textContent = "AI 抽取中..."; }
      try {
        const res = await api(`/api/ai/extract-clues/${p.id}`, {
          method: "POST",
          body: JSON.stringify({
            source_doc_type: fd.get("source_doc_type"),
            source_doc_name: fd.get("source_doc_name") || "粘贴材料",
            raw_text: fd.get("raw_text"),
            operator: getOperator(),
          }),
        });
        toast(`已抽取 ${res.extracted_count} 条待核实线索，请人工复核`);
        reload();
      } catch (err) {
        toast(err.message, "err");
        if (btn) { btn.disabled = false; btn.textContent = "AI 抽取待核实线索"; }
      }
    });
  }
  container.querySelectorAll("[data-review-clue]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        await api(`/api/clues/${btn.dataset.reviewClue}/review`, {
          method: "POST",
          body: JSON.stringify({
            review_status: btn.dataset.clueStatus,
            adopt_action: btn.dataset.clueAction,
            operator: getOperator(),
            review_note: "前端一键复核",
          }),
        });
        toast("线索复核已保存，项目风险与生命线已重算");
        await refreshProjectsCache();
        reload();
      } catch (err) { toast(err.message, "err"); }
    });
  });
}

function bindChangeAndLedgerHandlers(container, p, costCats, reload) {
  const formNewChange = document.getElementById("form-new-change");
  if (formNewChange) {
    formNewChange.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(formNewChange);
      const before = snapshotMetricsForFeedback(p.id);
      try {
        await api(`/api/projects/${p.id}/changes`, {
          method: "POST",
          body: JSON.stringify({
            record_type: "变更申请",
            title: fd.get("title"),
            category: fd.get("category"),
            impact_budget_delta: Number(fd.get("impact_budget_delta") || 0),
            approval_basis: fd.get("approval_basis"),
            impact_cost_category: fd.get("impact_cost_category"),
            impact_days_delta: Number(fd.get("impact_days_delta") || 0),
            description: fd.get("description") || "",
            operator: getOperator(),
          }),
        });
        await refreshProjectsCache();
        toast(formatImpactToast(p.id, before, "已登记批准变更"));
        reload();
      } catch (err) { toast(err.message, "err"); }
    });
  }

  container.querySelectorAll("[data-void-ledger]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const lid = btn.dataset.voidLedger;
      const desc = btn.dataset.ledgerDesc || "该台账记录";
      const ok = await confirmAction({
        title: "确认作废手工台账记录",
        message: `即将留痕作废「${desc}」（ID #${lid}）。`,
        details: ["作废后不再计入最新实际成本/回款/现金流汇总", "作废前原始数据将完整保留在审计日志中"],
        confirmText: "确认作废",
        danger: true,
      });
      if (!ok) return;
      const before = snapshotMetricsForFeedback(p.id);
      try {
        const q = new URLSearchParams({ operator: getOperator(), reason: `手工纠错作废：${desc}` });
        await api(`/api/ledgers/${lid}/void?${q.toString()}`, { method: "POST" });
        await refreshProjectsCache();
        toast(formatImpactToast(p.id, before, "台账记录已作废"));
        reload();
      } catch (err) { toast(err.message, "err"); }
    });
  });

  const fp = document.getElementById("form-progress");
  if (fp) {
    fp.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(fp);
      const etcRaw = String(fd.get("etc_cost") || "").trim();
      const before = snapshotMetricsForFeedback(p.id);
      try {
        await api(`/api/projects/${p.id}/progress`, {
          method: "POST",
          body: JSON.stringify({
            actual_elapsed_days: Number(fd.get("actual_elapsed_days")),
            etc_cost: etcRaw !== "" ? Number(etcRaw) : null,
            operator: getOperator(),
            reason: "手工修正实际工期与 ETC",
          }),
        });
        await refreshProjectsCache();
        toast(formatImpactToast(p.id, before, "进度与 ETC 已更新"));
        reload();
      } catch (err) { toast(err.message, "err"); }
    });
  }

  const fl = document.getElementById("form-ledger");
  const typeSel = document.getElementById("ledger-entry-type");
  const catSel = document.getElementById("ledger-category");
  const catMap = state.meta.ledger_categories_by_type || { "实际成本": costCats, "回款到账": ["合同回款"], "收入确认": ["合同收入"], "开票记录": ["合同开票"], "现金支出": ["采购付款"], "分包借款": ["分包加急借款"], "借款冲抵": ["回款冲抵分包借款"] };
  const syncLedgerCategories = () => {
    if (!typeSel || !catSel) return;
    const opts = catMap[typeSel.value] || [];
    catSel.innerHTML = opts.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
  };
  if (typeSel && catSel) {
    syncLedgerCategories();
    typeSel.addEventListener("change", syncLedgerCategories);
  }
  if (fl) {
    fl.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(fl);
      const before = snapshotMetricsForFeedback(p.id);
      try {
        await api(`/api/projects/${p.id}/ledgers`, {
          method: "POST",
          body: JSON.stringify({
            entry_type: fd.get("entry_type"),
            category: fd.get("category"),
            amount: Number(fd.get("amount")),
            occurred_date: fd.get("occurred_date"),
            description: fd.get("description"),
            operator: getOperator(),
          }),
        });
        await refreshProjectsCache();
        toast(formatImpactToast(p.id, before, "台账记录已保存"));
        reload();
      } catch (err) { toast(err.message, "err"); }
    });
  }
}

function bindInvoiceHandlers(container, p, reload) {
  container.querySelectorAll("[data-void-invoice]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const invId = Number(btn.dataset.voidInvoice);
      const invNo = btn.dataset.invoiceNo || `#${invId}`;
      const ok = await confirmAction({
        title: "确认作废发票追踪记录",
        message: `即将留痕作废发票「${invNo}」的流转追踪记录。`,
        confirmText: "确认作废",
        danger: true,
      });
      if (!ok) return;
      try {
        await api(`/api/projects/${p.id}/invoices`, {
          method: "POST",
          body: JSON.stringify({ id: invId, invoice_no: invNo, is_voided: true, operator: getOperator(), reason: `前端纠错作废发票 ${invNo}` }),
        });
        toast(`发票「${invNo}」已留痕作废`);
        await refreshProjectsCache();
        reload();
      } catch (err) { toast(err.message, "err"); }
    });
  });

  const finv = document.getElementById("form-invoice-tracking");
  if (finv) {
    finv.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(finv);
      try {
        await api(`/api/projects/${p.id}/invoices`, {
          method: "POST",
          body: JSON.stringify({
            invoice_no: String(fd.get("invoice_no") || "").trim(),
            payment_milestone: String(fd.get("payment_milestone") || "").trim(),
            invoice_date: String(fd.get("invoice_date") || "").trim(),
            amount: Number(fd.get("amount") || 0),
            customer_recipient: String(fd.get("customer_recipient") || "").trim(),
            customer_flow_status: String(fd.get("customer_flow_status") || "待确认"),
            follow_up_owner: String(fd.get("follow_up_owner") || "").trim(),
            status_updated_at: todayStr(),
            operator: getOperator(),
          }),
        });
        toast("发票流转状态已更新，项目卡点已重算");
        await refreshProjectsCache();
        reload();
      } catch (err) { toast(err.message, "err"); }
    });
  }
}
