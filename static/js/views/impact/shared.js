/** 关联诊断中心共享常量、项目胶囊与 AI 联动辅助 */

import { state } from "../../state.js?v=2.10.1";
import { esc } from "../../api.js?v=2.5.0";

export const COLUMNS_SHORT = ["前置原因", "交付环节", "回款环节", "经营影响"];

export const TONES = {
  red: { label: "异常/阻塞", rank: 3, badge: "badge-红", dot: "red" },
  amber: { label: "待核实", rank: 2, badge: "badge-黄", dot: "amber" },
  gray: { label: "未到期", rank: 1, badge: "badge-status", dot: "gray" },
  green: { label: "已正常完成", rank: 0, badge: "badge-ok", dot: "green" },
};

export const DIM_ORDER = ["cost", "manager", "gaps", "customer", "labor", "inventory"];

export const DIM_META = {
  cost: {
    key: "cost",
    label: "超支最多的费用",
    unit: "万元",
    help: "汇总 ≥2 个项目同时超预算的费用科目，帮您一眼找到普遍估算偏低或外协失控的科目。",
  },
  manager: {
    key: "manager",
    label: "管得太满的经理",
    unit: "项",
    help: "同一项目经理同时背负 ≥2 个在管项目且含红橙风险时标出，方便及时调配人力。",
  },
  gaps: {
    key: "gaps",
    label: "漏做最多的动作",
    unit: "项",
    help: "统计 ≥2 个项目同时漏做或超期的关键动作（仅提示同频出现，点击项目查看具体证据）。",
  },
  customer: {
    key: "customer",
    label: "多次逾期的客户",
    unit: "万元",
    help: "同一甲方在多个项目上同时出现逾期或预警，提示收紧该客户新项目的付款条件。",
  },
  labor: {
    key: "labor",
    label: "人工分摊有误",
    unit: "%",
    help: "同一员工单月跨项目分摊比例合计偏离 100%（>105% 虚增或 <95% 漏算）。",
  },
  inventory: {
    key: "inventory",
    label: "没合同/滞留存货",
    unit: "万元",
    help: "没签生效合同就先投入形成的死存货，或超 90 天未确权的大额在产品。",
  },
};

export const FIELDS = {
  contract_no: "合同编号",
  signed_date: "签订日",
  planned_date: "计划回款日",
  planned_end: "计划完成日",
  actual_end: "实际完成日",
  delay_days: "延期天数",
  planned_amount: "计划回款额",
  payment_condition: "付款条件",
  precondition_status: "前置条件状态",
  supervision_level: "督办级别",
  budget: "预算",
  actual: "实际支出",
  cost_variance: "成本偏差",
  estimated_gross_profit: "预计毛利",
  oa_ref: "外部单号",
  customer_recipient: "客户接收人",
  customer_flow_status: "客户流转状态",
  stalled_days: "停滞天数",
};

export const MONEY_FIELDS = new Set([
  "planned_amount",
  "budget",
  "actual",
  "cost_variance",
  "estimated_gross_profit",
]);

export function sendPromptToAi(promptText) {
  const panel = document.getElementById("panel-ai-assistant");
  const input = document.getElementById("ai-assistant-input");
  if (!panel || !input) return;
  panel.classList.remove("hidden");
  input.value = promptText;
  input.focus();
  document.getElementById("form-ai-assistant")?.requestSubmit();
}

export function projectPillHtml(proj, extraText = "", dimKey = "") {
  const dotTone = { "红": "red", "橙": "orange", "黄": "yellow", "蓝": "blue", "未评估": "gray" }[proj.overall_alert_level] || "gray";
  const code = esc(proj.project_code || "未编号");
  const rawName = String(proj.name || "");
  const cleanExtra =
    extraText && !rawName.includes(`（${extraText}）`) && !rawName.includes(`(${extraText})`)
      ? extraText
      : "";
  const suffix = cleanExtra ? `（${esc(cleanExtra)}）` : "";
  const dimAttr = dimKey ? ` data-corr-dim="${esc(dimKey)}"` : "";
  return `
    <button type="button" class="corr-pill" data-corr-pid="${proj.id}"${dimAttr} title="点击查看「${esc(rawName)}」卡点线路图">
      <span class="corr-pill-dot corr-pill-dot-${dotTone}" aria-hidden="true"></span>
      <span>${code} · ${esc(rawName)}${suffix}</span>
    </button>
  `;
}

export function bindProjectPills(container, reloadView, fallbackDim = "") {
  container.querySelectorAll("[data-corr-pid]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const pid = Number(btn.dataset.corrPid);
      if (!pid) return;
      const fromDim = btn.dataset.corrDim || fallbackDim;
      if (fromDim && DIM_META[fromDim]) {
        state.impactBreadcrumb = {
          dim: fromDim,
          dimLabel: DIM_META[fromDim].label,
          scrollY: window.scrollY,
        };
      }
      state.selectedProjectId = pid;
      state.impactTab = "project";
      reloadView();
    });
  });
}

export function readableGapTitle(item) {
  if (item.title) return item.title;
  return String(item.label || "").replace(/^\d+\./, "");
}
