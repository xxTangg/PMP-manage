/** 新建项目弹窗与 AI 经营风险简报弹窗 */

import { state, todayStr } from "./state.js";
import { api, esc, getOperator, refreshProjectsCache, toast } from "./api.js";

export function setupNewProjectModal(onProjectCreated) {
  const modal = document.getElementById("modal-new-project");
  const open = () => modal.classList.remove("hidden");
  const close = () => modal.classList.add("hidden");

  document.getElementById("btn-open-new-project").addEventListener("click", open);
  document.getElementById("btn-close-new-project").addEventListener("click", close);
  document.getElementById("btn-cancel-new-project").addEventListener("click", close);

  const fill = (id, arr) => {
    document.getElementById(id).innerHTML = arr.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join("");
  };
  fill("new-proj-business-type", state.meta.business_types);
  fill("new-proj-source", state.meta.project_sources);
  fill("new-proj-decision", state.meta.decision_types);
  fill("new-proj-scale", state.meta.scale_levels);
  fill("new-proj-branch", state.meta.branches);

  const statusSel = document.getElementById("new-proj-status");
  const blBox = document.getElementById("new-proj-baseline-box");
  statusSel.addEventListener("change", () => {
    blBox.style.display = statusSel.value === "已立项执行" ? "block" : "none";
  });

  document.getElementById("form-new-project").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const st = fd.get("status");
    const contractAmt = Number(fd.get("contract_amount"));
    const payload = {
      name: fd.get("name"),
      project_code: fd.get("project_code"),
      status: st,
      business_type: fd.get("business_type"),
      source: fd.get("source"),
      decision_type: fd.get("decision_type"),
      scale_level: fd.get("scale_level"),
      branch: fd.get("branch"),
      contract_amount: contractAmt,
      target_margin_rate: Number(fd.get("target_margin_rate")),
      project_manager: fd.get("project_manager"),
      operator: getOperator(),
    };
    if (st === "已立项执行") {
      payload.baseline = {
        labor_budget: Number(fd.get("labor_budget")),
        subcontract_budget: Number(fd.get("subcontract_budget")),
        procurement_budget: Number(fd.get("procurement_budget")),
        travel_special_budget: Number(fd.get("travel_special_budget")),
        indirect_tax_budget: Number(fd.get("indirect_tax_budget")),
        planned_duration_days: Number(fd.get("planned_duration_days")),
        actual_elapsed_days: 0,
        etc_cost: 0,
        milestones: [{ name: "立项启动", planned_days: 15, status: "已完成" }],
        payment_plan: [
          { name: "首付款(40%)", planned_date: todayStr(), amount: Math.round(contractAmt * 0.4) },
          { name: "验收款(60%)", planned_date: todayStr(), amount: Math.round(contractAmt * 0.6) },
        ],
        change_reason: "立项评审首版基线 v1",
      };
    }
    try {
      const created = await api("/api/projects", { method: "POST", body: JSON.stringify(payload) });
      toast(`项目「${created.project.name}」创建成功`);
      close();
      e.target.reset();
      await refreshProjectsCache();
      onProjectCreated(created.project.id);
    } catch (err) { toast(err.message, "err"); }
  });
}

export function setupAIBriefingModal() {
  const modal = document.getElementById("modal-ai-briefing");
  const body = document.getElementById("ai-briefing-body");
  const modeTag = document.getElementById("ai-briefing-mode");
  const close = () => modal.classList.add("hidden");

  document.getElementById("btn-close-ai-briefing").addEventListener("click", close);
  document.getElementById("btn-open-ai-briefing").addEventListener("click", async () => {
    modal.classList.remove("hidden");
    body.textContent = "正在基于确定性规则数据生成经营风险简报...";
    try {
      const res = await api("/api/ai/briefing", { method: "POST" });
      modeTag.textContent = res.mode === "llm" ? `大模型模式 (${res.model})` : "确定性规则降级模式";
      body.textContent = res.content;
    } catch (err) {
      body.textContent = "生成失败：" + err.message;
    }
  });
}
