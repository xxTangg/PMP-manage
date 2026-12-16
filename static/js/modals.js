/** 两阶段建档弹窗（商机立项 / 正式立项 + 自动规模划档 + 动态管理字段 + 里程碑与回款计划） & AI 经营简报弹窗 */

import { addDaysStr, invalidateAllCaches, state } from "./state.js?v=5.3.0";
import { api, confirmAction, esc, getOperator, refreshProjectsCache, toast } from "./api.js?v=5.3.0";
import { renderMarkdown } from "./markdown.js?v=5.3.0";

function calcScaleLevel(amount) {
  const v = Number(amount || 0);
  if (v >= 10000000) return "重大 (≥1000万)";
  if (v >= 3000000) return "中型 (300~1000万)";
  if (v >= 300000) return "小型 (30~300万)";
  return "零星 (<30万)";
}

function calcScaleRaw(amount) {
  const v = Number(amount || 0);
  if (v >= 10000000) return "重大";
  if (v >= 3000000) return "中型";
  if (v >= 300000) return "小型";
  return "零星";
}

export function setupNewProjectModal(onProjectCreated) {
  const modal = document.getElementById("modal-new-project");
  const form = document.getElementById("form-new-project");
  let milestones = [
    { name: "需求确认与方案评审", planned_days: 30, status: "未开始" },
    { name: "系统交付与客户终验", planned_days: 90, status: "未开始" },
  ];
  let payments = [
    { name: "首付款(30%)", planned_date: addDaysStr(15), amount: 900000 },
    { name: "里程碑款(40%)", planned_date: addDaysStr(75), amount: 1200000 },
    { name: "终验款(30%)", planned_date: addDaysStr(120), amount: 900000 },
  ];
  let paymentsEdited = false;
  let formDirty = false;
  let confirmingClose = false;

  const close = () => {
    formDirty = false;
    modal.classList.add("hidden");
  };

  const requestClose = async () => {
    if (confirmingClose) return;
    if (formDirty) {
      confirmingClose = true;
      const ok = await confirmAction({
        title: "放弃未保存内容？",
        message: "建档表单已有未保存的填写内容，确定放弃并关闭弹窗吗？",
        confirmText: "放弃并关闭",
        danger: true,
      });
      confirmingClose = false;
      if (!ok) return;
    }
    close();
  };

  const syncDefaultPayments = () => {
    if (paymentsEdited) return;
    const amt = Number(form.querySelector("[name='contract_amount']").value || 0);
    if (amt <= 0) return;
    const p1 = Math.round(amt * 0.3);
    const p2 = Math.round(amt * 0.4);
    const p3 = Math.max(0, Math.round(amt - p1 - p2));
    payments = [
      { name: "首付款(30%)", planned_date: addDaysStr(15), amount: p1 },
      { name: "里程碑款(40%)", planned_date: addDaysStr(75), amount: p2 },
      { name: "终验款(30%)", planned_date: addDaysStr(120), amount: p3 },
    ];
  };

  const renderDynamicFields = () => {
    const bt = document.getElementById("new-proj-business-type").value;
    const amt = Number(form.querySelector("[name='contract_amount']").value || 0);
    const scale = calcScaleRaw(amt);
    const stage = document.getElementById("new-proj-status").value;
    document.getElementById("new-proj-scale-preview").textContent = calcScaleLevel(amt);

    const defs = (state.meta.management_fields || []).filter((f) => {
      if (!f.is_active) return false;
      if (f.applicable_business_types.length && !f.applicable_business_types.includes(bt)) return false;
      if (f.applicable_scale_levels.length && !f.applicable_scale_levels.includes(scale)) return false;
      return true;
    });

    const box = document.getElementById("new-proj-custom-fields");
    if (!defs.length) {
      box.innerHTML = `<div class="muted">当前业务类型与规模无额外专项管理字段。</div>`;
      return;
    }
    box.innerHTML = `<div class="form-grid">${defs.map((f) => {
      const labelHtml = `${esc(f.label)}${f.required_stage === "选填" ? "" : ` <span class="muted">${esc(f.required_stage)}起提醒</span>`}`;
      if (f.field_type === "select") {
        return `<div class="form-field"><label>${labelHtml}</label>
          <select data-cf-key="${esc(f.field_key)}">
            <option value="">请选择</option>
            ${f.options.map((o) => `<option value="${esc(o)}">${esc(o)}</option>`).join("")}
          </select></div>`;
      }
      const inpType = f.field_type === "number" ? "number" : f.field_type === "date" ? "date" : "text";
      return `<div class="form-field"><label>${labelHtml}</label><input type="${inpType}" data-cf-key="${esc(f.field_key)}" /></div>`;
    }).join("")}</div>`;
  };

  const renderPlanTables = () => {
    const msBox = document.getElementById("new-proj-milestones");
    msBox.innerHTML = milestones.map((m, i) => `
      <div style="display:flex; gap:8px; margin-bottom:6px; align-items:center;">
        <input data-ms-idx="${i}" data-ms-f="name" value="${esc(m.name)}" placeholder="里程碑阶段名称" style="flex:2; padding:5px 8px; border:1px solid var(--border); border-radius:6px;" />
        <input data-ms-idx="${i}" data-ms-f="planned_days" type="number" value="${m.planned_days}" placeholder="计划天数" style="width:95px; padding:5px 8px; border:1px solid var(--border); border-radius:6px;" />
        <button type="button" class="btn btn-secondary btn-sm" data-ms-del="${i}">删</button>
      </div>`).join("");
    msBox.querySelectorAll("[data-ms-idx]").forEach((inp) => {
      inp.addEventListener("change", () => {
        const i = Number(inp.dataset.msIdx);
        milestones[i][inp.dataset.msF] = inp.dataset.msF === "planned_days" ? Number(inp.value) : inp.value;
        formDirty = true;
      });
    });
    msBox.querySelectorAll("[data-ms-del]").forEach((b) => {
      b.addEventListener("click", () => { milestones.splice(Number(b.dataset.msDel), 1); formDirty = true; renderPlanTables(); });
    });

    const pyBox = document.getElementById("new-proj-payments");
    pyBox.innerHTML = payments.map((p, i) => `
      <div style="display:flex; gap:8px; margin-bottom:6px; align-items:center;">
        <input data-py-idx="${i}" data-py-f="name" value="${esc(p.name)}" placeholder="回款节点" style="flex:1.5; padding:5px 8px; border:1px solid var(--border); border-radius:6px;" />
        <input data-py-idx="${i}" data-py-f="planned_date" type="date" value="${esc(p.planned_date)}" style="width:140px; padding:5px 8px; border:1px solid var(--border); border-radius:6px;" />
        <input data-py-idx="${i}" data-py-f="amount" type="number" value="${p.amount}" placeholder="金额(元)" style="width:125px; padding:5px 8px; border:1px solid var(--border); border-radius:6px;" />
        <button type="button" class="btn btn-secondary btn-sm" data-py-del="${i}">删</button>
      </div>`).join("");
    pyBox.querySelectorAll("[data-py-idx]").forEach((inp) => {
      inp.addEventListener("change", () => {
        const i = Number(inp.dataset.pyIdx);
        payments[i][inp.dataset.pyF] = inp.dataset.pyF === "amount" ? Number(inp.value) : inp.value;
        if (inp.dataset.pyF === "amount") paymentsEdited = true;
        formDirty = true;
      });
    });
    pyBox.querySelectorAll("[data-py-del]").forEach((b) => {
      b.addEventListener("click", () => { payments.splice(Number(b.dataset.pyDel), 1); paymentsEdited = true; formDirty = true; renderPlanTables(); });
    });
  };

  const statusSel = document.getElementById("new-proj-status");
  const blBox = document.getElementById("new-proj-baseline-box");
  const step1Pane = document.getElementById("new-proj-step-1");
  const step2Pane = document.getElementById("new-proj-step-2");
  const step1Btn = document.getElementById("btn-new-proj-step-1");
  const step2Btn = document.getElementById("btn-new-proj-step-2");
  const btnPrev = document.getElementById("btn-new-proj-prev");
  const btnNext = document.getElementById("btn-new-proj-next");
  const btnQuickSave = document.getElementById("btn-new-proj-quick-save");
  const btnSubmit = document.getElementById("btn-new-proj-submit");
  const btnCancel = document.getElementById("btn-cancel-new-project");
  let wizardStep = 1;

  const setWizardStep = (step) => {
    const isFormal = statusSel.value === "已立项执行";
    wizardStep = isFormal && step === 2 ? 2 : 1;
    step1Pane?.classList.toggle("hidden", wizardStep !== 1);
    step2Pane?.classList.toggle("hidden", wizardStep !== 2);
    if (step2Btn) step2Btn.classList.toggle("hidden", !isFormal);
    if (step1Btn) {
      step1Btn.classList.toggle("is-active", wizardStep === 1);
      step1Btn.classList.toggle("is-done", wizardStep === 2);
      step1Btn.setAttribute("aria-selected", String(wizardStep === 1));
    }
    if (step2Btn) {
      step2Btn.classList.toggle("is-active", wizardStep === 2);
      step2Btn.setAttribute("aria-selected", String(wizardStep === 2));
    }
    btnPrev?.classList.toggle("hidden", wizardStep !== 2);
    btnCancel?.classList.toggle("hidden", wizardStep === 2);
    btnNext?.classList.toggle("hidden", wizardStep !== 1 || !isFormal);
    if (btnQuickSave) {
      btnQuickSave.classList.toggle("hidden", wizardStep !== 1);
      btnQuickSave.className = isFormal ? "btn btn-secondary" : "btn btn-primary";
      btnQuickSave.textContent = isFormal ? "跳过基线，直接建档" : "确认建档并保存";
    }
    btnSubmit?.classList.toggle("hidden", wizardStep !== 2);
    if (blBox) blBox.style.display = isFormal ? "block" : "none";
  };

  const validateStep1 = () => {
    const requiredInputs = step1Pane ? [...step1Pane.querySelectorAll("[required]")] : [];
    for (const inp of requiredInputs) {
      if (!inp.reportValidity()) return false;
    }
    return true;
  };

  const open = async () => {
    state.meta = await api("/api/meta");
    const fill = (id, arr) => {
      const target = document.getElementById(id);
      if (target) target.innerHTML = (arr || []).map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join("");
    };
    fill("new-proj-business-type", state.meta.business_types);
    fill("new-proj-source", state.meta.project_sources);
    fill("new-proj-decision", state.meta.decision_types);
    fill("new-proj-branch", state.meta.branches);
    fill("new-proj-basis", state.meta.initiation_basis_types);
    paymentsEdited = false;
    formDirty = false;
    const moreMeta = document.getElementById("new-proj-more-meta");
    if (moreMeta) moreMeta.open = false;
    syncDefaultPayments();
    setWizardStep(1);
    renderDynamicFields();
    renderPlanTables();
    modal.classList.remove("hidden");
  };

  const openBtn = document.getElementById("btn-open-new-project");
  if (openBtn) openBtn.addEventListener("click", open);
  window.__pmpOpenNewProject = open;
  document.getElementById("btn-close-new-project").addEventListener("click", requestClose);
  document.getElementById("btn-cancel-new-project").addEventListener("click", requestClose);
  const newProjBackdrop = modal.querySelector(".modal-backdrop");
  if (newProjBackdrop) newProjBackdrop.addEventListener("click", requestClose);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !modal.classList.contains("hidden")) {
      requestClose();
    }
  });
  form.addEventListener("input", () => { formDirty = true; });

  btnNext?.addEventListener("click", () => {
    if (!validateStep1()) return;
    setWizardStep(2);
  });
  btnPrev?.addEventListener("click", () => setWizardStep(1));
  step1Btn?.addEventListener("click", () => setWizardStep(1));
  step2Btn?.addEventListener("click", () => {
    if (!validateStep1()) return;
    setWizardStep(2);
  });

  document.getElementById("btn-add-ms-row").addEventListener("click", () => {
    milestones.push({ name: "新里程碑节点", planned_days: 30, status: "未开始" });
    formDirty = true;
    renderPlanTables();
  });
  document.getElementById("btn-add-py-row").addEventListener("click", () => {
    payments.push({ name: "新回款节点", planned_date: addDaysStr(60), amount: 500000 });
    paymentsEdited = true;
    formDirty = true;
    renderPlanTables();
  });

  statusSel.addEventListener("change", () => {
    setWizardStep(wizardStep);
    renderDynamicFields();
  });

  document.getElementById("new-proj-business-type").addEventListener("change", (e) => {
    const defMargin = (state.meta.default_margin_by_business_type || {})[e.target.value];
    if (defMargin != null) form.querySelector("[name='target_margin_rate']").value = defMargin;
    renderDynamicFields();
  });
  form.querySelector("[name='contract_amount']").addEventListener("input", () => {
    syncDefaultPayments();
    renderPlanTables();
    renderDynamicFields();
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const st = fd.get("status");
    const customFields = {};
    form.querySelectorAll("[data-cf-key]").forEach((inp) => {
      if (inp.value !== "") customFields[inp.dataset.cfKey] = inp.type === "number" ? Number(inp.value) : inp.value;
    });

    const payload = {
      name: fd.get("name"),
      project_code: fd.get("project_code"),
      contract_no: fd.get("contract_no"),
      initiation_basis: fd.get("initiation_basis"),
      customer_name: fd.get("customer_name"),
      status: st,
      business_type: fd.get("business_type"),
      source: fd.get("source"),
      decision_type: fd.get("decision_type"),
      branch: fd.get("branch"),
      contract_amount: Number(fd.get("contract_amount")),
      target_margin_rate: fd.get("target_margin_rate") ? Number(fd.get("target_margin_rate")) : null,
      project_manager: fd.get("project_manager"),
      sales_owner: fd.get("sales_owner"),
      tech_owner: fd.get("tech_owner"),
      is_confidential: Boolean(fd.get("is_confidential")),
      confidential_approved: Boolean(fd.get("confidential_approved")),
      custom_fields: customFields,
      operator: getOperator(),
    };

    if (st === "已立项执行") {
      payload.baseline = {
        cost_items: {
          "自有员工成本": Number(fd.get("ci_own_labor") || 0),
          "劳务派遣成本": Number(fd.get("ci_dispatch_labor") || 0),
          "外协服务费": Number(fd.get("ci_subcontract") || 0),
          "软硬件采购/租赁费": Number(fd.get("ci_procurement") || 0),
          "其他直接费(差旅/招待/交通)": Number(fd.get("ci_travel") || 0),
          "税费": Number(fd.get("ci_tax") || 0),
        },
        planned_duration_days: fd.get("planned_duration_days") ? Number(fd.get("planned_duration_days")) : 0,
        actual_elapsed_days: 0,
        etc_cost: null,
        milestones: milestones.filter((m) => m.name.trim()),
        payment_plan: payments.filter((p) => p.name.trim() && p.amount > 0),
        change_reason: "立项评审首版基线 v1（含里程碑与回款计划）",
      };
    }

    try {
      const created = await api("/api/projects", { method: "POST", body: JSON.stringify(payload) });
      toast(`项目「${created.project.name}」创建成功（自动划档：${created.project.scale_level}项目）`);
      close();
      form.reset();
      await refreshProjectsCache();
      invalidateAllCaches();
      onProjectCreated(created.project.id);
    } catch (err) { toast(err.message, "err"); }
  });
}

export function setupAIBriefingModal() {
  const modal = document.getElementById("modal-ai-briefing");
  const body = document.getElementById("ai-briefing-body");
  const modeTag = document.getElementById("ai-briefing-mode");
  const latencyEl = document.getElementById("ai-briefing-latency");
  const reasoningBox = document.getElementById("ai-briefing-reasoning");
  const reasoningText = document.getElementById("ai-briefing-reasoning-text");
  const btnRegen = document.getElementById("btn-ai-regen");
  const btnStop = document.getElementById("btn-ai-stop");
  const btnCopy = document.getElementById("btn-ai-copy");
  const btnTest = document.getElementById("btn-ai-test");

  let lastMarkdown = "";
  let activeController = null;
  let timerId = null;

  const stopTimer = () => {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
    if (btnStop) btnStop.classList.add("hidden");
  };

  const renderBriefingError = (rawMessage) => {
    return `<div class="banner banner-red" style="flex-direction:column; gap:6px;">
      <div><strong>AI 经营简报服务暂时不可用</strong>，请检查网络连接或点击“测试模型连接”后重试。</div>
      <details style="font-size:12px;">
        <summary style="cursor:pointer;">查看技术诊断信息</summary>
        <div style="margin-top:4px; word-break:break-all;">${esc(rawMessage)}</div>
      </details>
    </div>`;
  };

  const close = () => {
    stopTimer();
    if (activeController) {
      activeController.abort();
      activeController = null;
    }
    modal.classList.add("hidden");
  };

  const runStreamBriefing = async () => {
    stopTimer();
    if (activeController) activeController.abort();
    activeController = new AbortController();

    lastMarkdown = "";
    let reasoningAcc = "";
    const startedAt = Date.now();
    reasoningBox.classList.add("hidden");
    reasoningText.textContent = "";
    latencyEl.textContent = "已耗时 0.0s";
    modeTag.className = "badge badge-蓝";
    modeTag.textContent = "正在生成经营简报...";
    body.innerHTML = `<p class="muted">正在汇总本期经营指标并生成风险简报...</p>`;
    btnRegen.disabled = true;
    if (btnStop) btnStop.classList.remove("hidden");

    timerId = setInterval(() => {
      const sec = ((Date.now() - startedAt) / 1000).toFixed(1);
      latencyEl.textContent = `已耗时 ${sec}s · 已输出 ${lastMarkdown.length} 字`;
    }, 300);

    try {
      const resp = await fetch("/api/ai/briefing/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ as_of: state.asOfDate || null }),
        signal: activeController.signal,
      });
      if (!resp.ok || !resp.body) {
        const errBody = await resp.json().catch(() => ({}));
        throw new Error(errBody.error || errBody.detail || `简报生成服务返回异常 (${resp.status})`);
      }
      const reader = resp.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";
      let streamError = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop() || "";

        for (const chunk of parts) {
          const line = chunk.trim();
          if (!line.startsWith("data:")) continue;
          let ev;
          try {
            ev = JSON.parse(line.slice(5).trim());
          } catch {
            continue;
          }
          if (ev.type === "meta") {
            modeTag.className = "badge badge-ok";
            modeTag.textContent = "AI 实时分析";
          } else if (ev.type === "reasoning" && ev.delta) {
            reasoningAcc += ev.delta;
            reasoningBox.classList.remove("hidden");
            reasoningText.textContent = reasoningAcc;
          } else if (ev.type === "content" && ev.delta) {
            lastMarkdown += ev.delta;
            body.innerHTML = renderMarkdown(lastMarkdown);
          } else if (ev.type === "error") {
            streamError = ev.message || "简报生成失败";
            modeTag.className = "badge badge-红";
            modeTag.textContent = "生成失败";
            body.innerHTML = renderBriefingError(streamError);
          } else if (ev.type === "done" && typeof ev.latency_ms === "number") {
            stopTimer();
            latencyEl.textContent = ev.latency_ms > 0 ? `耗时 ${(ev.latency_ms / 1000).toFixed(1)}s · ${lastMarkdown.length} 字` : "";
          }
        }
      }
      if (!lastMarkdown && !streamError) {
        modeTag.className = "badge badge-红";
        modeTag.textContent = "生成失败";
        body.innerHTML = renderBriefingError("未收到简报内容，请点击“重新生成”重试。");
      }
    } catch (err) {
      if (err.name === "AbortError") {
        modeTag.className = "badge badge-status";
        modeTag.textContent = "已停止生成";
        if (!lastMarkdown) body.innerHTML = `<p class="muted">已手动停止生成。</p>`;
        return;
      }
      modeTag.className = "badge badge-红";
      modeTag.textContent = "生成失败";
      body.innerHTML = renderBriefingError(err.message);
    } finally {
      stopTimer();
      btnRegen.disabled = false;
    }
  };

  if (btnStop) {
    btnStop.addEventListener("click", () => {
      if (activeController) activeController.abort();
    });
  }
  document.getElementById("btn-close-ai-briefing").addEventListener("click", close);
  document.getElementById("modal-ai-briefing-backdrop").addEventListener("click", close);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !modal.classList.contains("hidden")) close();
  });
  document.getElementById("btn-open-ai-briefing").addEventListener("click", () => {
    modal.classList.remove("hidden");
    runStreamBriefing();
  });
  btnRegen.addEventListener("click", runStreamBriefing);

  btnCopy.addEventListener("click", async () => {
    if (!lastMarkdown) {
      toast("暂无可复制的简报内容", "info");
      return;
    }
    try {
      await navigator.clipboard.writeText(lastMarkdown);
      toast("简报内容已复制到剪贴板");
    } catch {
      toast("浏览器未授权剪贴板，请手动选中复制", "info");
    }
  });

  btnTest.addEventListener("click", async () => {
    btnTest.disabled = true;
    btnTest.textContent = "检测中...";
    try {
      const res = await api("/api/ai/test", { method: "POST" });
      toast(res.message, res.ok ? "ok" : "info");
    } catch (err) {
      toast(err.message, "err");
    } finally {
      btnTest.disabled = false;
      btnTest.textContent = "测试模型连接";
    }
  });
}
