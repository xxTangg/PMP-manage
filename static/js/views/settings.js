/** 视图：系统设置（操作人与管理视角 · 关系数据同步 · AI 主动巡检与模型调用配置） */

import { api, esc, getOperator, toast } from "../api.js?v=5.3.0";
import { ROLE_PRESETS, state } from "../state.js?v=5.3.0";

export async function renderSettingsView(switchView) {
  const el = document.getElementById("view-settings");
  if (!el) return;

  el.innerHTML = `<div class="page-stack"><div class="muted" style="padding:14px;">正在加载系统设置…</div></div>`;

  const [proactiveCfg, graphConsistency] = await Promise.all([
    api("/api/ai/proactive/config").catch(() => null),
    api("/api/graph/consistency").catch(() => null),
  ]);

  const triggers = Array.isArray(proactiveCfg?.enabled_triggers) ? proactiveCfg.enabled_triggers : [];
  const syncState = graphConsistency?.sync_state || "unknown";
  const syncBadgeCls = syncState === "in_sync" ? "badge-ok" : syncState === "failed" ? "badge-红" : "badge-黄";
  const syncLabelMap = {
    in_sync: "已同步",
    stale: "已失步（已禁止参与查询）",
    syncing: "同步中",
    failed: "同步异常（已禁止参与查询）",
    disconnected: "未连通",
  };
  const syncLabel = syncLabelMap[syncState] || "未检测";
  const srcRev = graphConsistency?.source_version?.data_revision ?? "—";
  const graphRev = graphConsistency?.graph_version?.data_revision ?? "—";
  const lastSyncAt = graphConsistency?.last_success_sync_at || "—";
  const syncDiffs = graphConsistency?.diffs || [];
  const syncErr = graphConsistency?.last_sync_error || "";
  const ruleVersion = state.meta?.rule_version || "3.0.0";

  el.innerHTML = `
    <div class="page-stack">
      <section class="data-panel" aria-label="操作人与管理视角">
        <div class="data-panel-header">
          <h2 class="data-panel-title">操作人与默认视角</h2>
          <span class="muted">核算口径版本：v${esc(ruleVersion)}</span>
        </div>
        <form id="form-settings-profile" class="panel-body">
          <div class="form-grid">
            <div class="form-field">
              <label for="set-operator">当前操作人</label>
              <input id="set-operator" name="operator" type="text" value="${esc(getOperator())}" placeholder="例如：钱总 / 项目管理部" />
            </div>
            <div class="form-field">
              <label for="set-role">默认管理视角</label>
              <select id="set-role" name="role">
                ${Object.entries(ROLE_PRESETS).map(([k, v]) => `
                  <option value="${esc(k)}" ${state.userRole === k ? "selected" : ""}>${esc(v.label)} — ${esc(v.focusHint)}</option>
                `).join("")}
              </select>
            </div>
          </div>
          <div class="form-actions">
            <button type="submit" class="btn btn-primary btn-sm">保存个人设置</button>
          </div>
        </form>
      </section>

      <section class="data-panel" aria-label="AI 主动巡检与模型配置">
        <div class="data-panel-header">
          <h2 class="data-panel-title">AI 主动巡检与模型调用配置</h2>
          <div class="panel-actions">
            <button type="button" class="btn btn-secondary btn-sm" id="btn-settings-test-ai">检测模型连接</button>
            <button type="button" class="btn btn-primary btn-sm" id="btn-settings-run-proactive">立即执行一次巡检</button>
          </div>
        </div>
        ${proactiveCfg ? `
          <form id="form-settings-proactive" class="panel-body">
            <div class="form-grid">
              <div class="form-field">
                <label class="checkbox-label"><input type="checkbox" name="periodic_llm_enabled" ${proactiveCfg.periodic_llm_enabled ? "checked" : ""} /> 允许自动任务调用外部推理模型</label>
              </div>
              <div class="form-field">
                <label class="checkbox-label"><input type="checkbox" name="trigger_import_complete" ${triggers.includes("import_complete") ? "checked" : ""} /> 数据导入完成后自动巡检</label>
              </div>
              <div class="form-field">
                <label class="checkbox-label"><input type="checkbox" name="trigger_scheduled" ${triggers.includes("scheduled") ? "checked" : ""} /> 启用定时巡检任务</label>
              </div>
              <div class="form-field">
                <label for="set-max-calls">单次巡检最大模型调用次数（1-30）</label>
                <input id="set-max-calls" type="number" name="max_llm_calls_per_run" min="1" max="30" value="${esc(proactiveCfg.max_llm_calls_per_run ?? 12)}" />
              </div>
              <div class="form-field">
                <label for="set-max-conc">最大并发任务数（1-3）</label>
                <input id="set-max-conc" type="number" name="max_concurrent_runs" min="1" max="3" value="${esc(proactiveCfg.max_concurrent_runs ?? 1)}" />
              </div>
            </div>
            <div class="form-actions">
              <button type="submit" class="btn btn-primary btn-sm">保存巡检配置</button>
            </div>
          </form>
        ` : `<div class="panel-body"><div class="empty-state">暂未获取到巡检配置服务。</div></div>`}
      </section>

      <section class="data-panel" aria-label="关联数据索引同步">
        <div class="data-panel-header">
          <h2 class="data-panel-title">跨项目关联索引同步</h2>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-settings-resync-graph">重新同步索引</button>
        </div>
        <div class="panel-body">
          ${graphConsistency ? `
            <div class="meta-strip">
              <span>
                当前状态：<span class="badge ${syncBadgeCls}">${esc(syncLabel)}</span>
                <span class="muted" style="margin-left:10px;">业务库版本 v${esc(srcRev)} · 关联索引版本 v${esc(graphRev)} · 最近成功同步：${esc(lastSyncAt)}</span>
              </span>
              ${syncDiffs.length ? `<span class="text-orange">差异项：${esc(syncDiffs.slice(0, 2).join("；"))}</span>` : ""}
              ${syncErr ? `<span class="text-orange">异常信息：${esc(syncErr)}</span>` : ""}
            </div>
          ` : `<div class="muted">当前环境未启用独立关联索引服务。</div>`}
        </div>
      </section>
    </div>
  `;

  el.querySelector("#form-settings-profile")?.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const fd = new FormData(ev.currentTarget);
    const op = String(fd.get("operator") || "").trim();
    const role = String(fd.get("role") || "executive");
    if (op) {
      localStorage.setItem("pmp_operator", op);
      const deskOp = document.getElementById("global-operator");
      const mobOp = document.getElementById("mobile-operator");
      if (deskOp) deskOp.value = op;
      if (mobOp) mobOp.value = op;
    }
    if (ROLE_PRESETS[role]) {
      state.userRole = role;
      localStorage.setItem("pmp_user_role", role);
      const roleSelect = document.getElementById("global-role-select");
      if (roleSelect) roleSelect.value = role;
    }
    window.dispatchEvent(new Event("pmp:identity-changed"));
    toast("个人设置已保存");
  });

  el.querySelector("#btn-settings-test-ai")?.addEventListener("click", async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = "检测中…";
    try {
      const res = await api("/api/ai/test");
      if (res.connected) {
        toast(`模型连接正常（${res.model || "已就绪"}，耗时 ${res.latency_ms || 0}ms）`);
      } else {
        toast(`模型未连通：${res.error || "请检查服务配置"}`, "info");
      }
    } catch (err) {
      toast("检测失败：" + err.message, "err");
    } finally {
      btn.disabled = false;
      btn.textContent = "检测模型连接";
    }
  });

  el.querySelector("#btn-settings-run-proactive")?.addEventListener("click", async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = "巡检中…";
    try {
      await api("/api/ai/proactive/run", { method: "POST", body: JSON.stringify({}) });
      toast("主动巡检已完成，请在「风险诊断 → AI 待核验线索」查看结果");
    } catch (err) {
      toast("巡检失败：" + err.message, "err");
    } finally {
      btn.disabled = false;
      btn.textContent = "立即执行一次巡检";
    }
  });

  el.querySelector("#form-settings-proactive")?.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const fd = new FormData(ev.currentTarget);
    const enabledTriggers = ["manual"];
    if (fd.has("trigger_import_complete")) enabledTriggers.push("import_complete");
    if (fd.has("trigger_scheduled")) enabledTriggers.push("scheduled");
    if (triggers.includes("period_close")) enabledTriggers.push("period_close");
    try {
      await api("/api/ai/proactive/config", {
        method: "PUT",
        body: JSON.stringify({
          periodic_llm_enabled: fd.has("periodic_llm_enabled"),
          enabled_triggers: enabledTriggers,
          max_llm_calls_per_run: Number(fd.get("max_llm_calls_per_run") || 12),
          max_concurrent_runs: Number(fd.get("max_concurrent_runs") || 1),
        }),
      });
      toast("巡检配置已保存");
    } catch (err) {
      toast("保存失败：" + err.message, "err");
    }
  });

  el.querySelector("#btn-settings-resync-graph")?.addEventListener("click", async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = "同步中…";
    try {
      await api("/api/graph/sync", { method: "POST", body: JSON.stringify({}) });
      toast("关联索引已同步");
      await renderSettingsView(switchView);
    } catch (err) {
      toast("同步失败：" + err.message, "err");
      btn.disabled = false;
      btn.textContent = "重新同步索引";
    }
  });
}
