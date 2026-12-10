/** 视图 6：制度口径与管理字段配置（双层字段治理中心） */

import { state } from "../state.js?v=3.3.0-ontology";
import { api, esc, toast } from "../api.js?v=3.3.0-ontology";

export async function renderGovernanceView() {
  state.meta = await api("/api/meta");
  const fields = state.meta.management_fields || [];
  const gov = state.meta.rule_governance;
  const margins = state.meta.default_margin_by_business_type || {};
  const el = document.getElementById("view-governance");

  el.innerHTML = `
    <div class="page-stack governance-page">
      <div class="grid-2 governance-grid">
        <section class="data-panel" aria-label="制度硬规则口径">
          <div class="data-panel-header">
            <div class="data-panel-title">已内置的制度硬规则口径（v${esc(gov.rule_version)}，${esc(gov.policy_name)}）</div>
          </div>
          <div class="table-wrap">
            <table class="data-table governance-table">
              <thead><tr><th>管控维度</th><th>制度条款</th><th>确定性规则阈值</th></tr></thead>
              <tbody>
                ${(() => {
                  const change = gov.change_thresholds_pct;
                  const schedule = gov.schedule_delay_thresholds_pct;
                  const terminal = gov.terminal_milestone_thresholds_months;
                  const cost = gov.cost_overrun_thresholds_pct;
                  const rows = [
                    ["规模自动划档", "第3条(三)", Object.entries(gov.scale_thresholds_wan).map(([label, range]) => `${label} ${range}`).join(" · ")],
                    ["立项与涉密卡点", "第7/8/9/61条", "项目立项并取得项目编号后方可执行。涉密项目须通过保密办定密审核。"],
                    ["变更自动分级", "第12/44条", `相对原始基线 v1 累计超 ${change.important}% 为重要变更（蓝），超 ${change.major}% 为重大变更（黄），超 30% 橙、超 50% 红。变更后毛利率低于控制线 10 个百分点及以上为红。`],
                    ["进度四色预警", "第17/44条", `工期延期率低于 ${schedule.yellow}% 蓝，达到 ${schedule.yellow}% 黄、${schedule.orange}% 橙、${schedule.red}% 红。终验满 ${["蓝", "黄", "橙", "红"].map((level) => terminal[level]).join("/")} 个自然月分别对应蓝/黄/橙/红。缺阶段起始日时按 30/60/90 天辅助提醒。`],
                    ["成本与毛利预警", "第37/44条", `单项或总成本超预算黄，总成本超过 ${cost.orange}% 橙，超过 ${cost.red}% 或超合同额红。同期计划单独考核。毛利率为 0% 至低于 ${cost.margin_floor}% 时为橙，亏损为红。介于 3% 与控制线之间时，已获低毛利审批为黄，其余为橙。异常关闭且已有成本、实收为零时为红。`],
                    ["回款逾期与分包借款", "第27/44/49条", `回款逾期满 ${gov.receivable_overdue_tiers_months.map(({ months, alert }) => `${months}月${alert}`).join(" / ")}。分包借款超 ${gov.subcontract_loan_max_days} 天未冲抵为红。`],
                    ["质量与满意度", "第44条/附件19", "客户满意度低于 80 分橙，80 至低于 85 分黄，85 至低于 90 分蓝。"],
                    ["决算封口与关闭", "第10/50/51条", "决算中或已关闭项目拦截变更与采购成本。常规关闭须完成验收、决算、回款及归档，异常关闭须专项审批。"],
                  ];
                  return rows.map(([dim, clause, desc]) => `<tr><td><strong>${esc(dim)}</strong></td><td>${esc(clause)}</td><td>${esc(desc)}</td></tr>`).join("");
                })()}
              </tbody>
            </table>
          </div>
        </section>

        <section class="data-panel" aria-label="默认毛利控制线与标准成本科目">
          <div class="data-panel-header"><div class="data-panel-title">9 类业务默认毛利控制线 & 11 项标准成本科目</div></div>
          <div class="table-wrap">
            <table class="data-table margin-table">
              <thead><tr><th>业务类型（第2/3条）</th><th>默认毛利控制线</th></tr></thead>
              <tbody>
                ${state.meta.business_types.map((bt) => `<tr><td>${esc(bt)}</td><td><strong>${margins[bt] ?? 20}%</strong></td></tr>`).join("")}
              </tbody>
            </table>
          </div>
          <div class="muted panel-body"><strong>11 项标准成本科目（附件 5/8/13）：</strong>${state.meta.standard_cost_items.map((x) => `${x.code} ${x.name}`).join(" · ")}</div>
        </section>
      </div>

      <details class="data-panel">
        <summary class="panel-details-summary">可配置管理字段定义</summary>
        <div class="panel-body">
          <p class="muted">项目体检按业务类型、规模和阶段提示待补充字段。</p>
          <div class="table-wrap">
            <table class="data-table fields-table">
              <thead>
                <tr><th>字段标识</th><th>字段名称</th><th>类型</th><th>适用业务类型</th><th>适用规模</th><th>开始提醒阶段</th><th>状态</th><th>操作</th></tr>
              </thead>
              <tbody>
                ${fields.map((f) => `<tr>
                  <td><code>${esc(f.field_key)}</code></td>
                  <td><strong>${esc(f.label)}</strong>${f.options.length ? `<div class="muted">选项：${esc(f.options.join(" / "))}</div>` : ""}</td>
                  <td>${esc(f.field_type)}</td>
                  <td>${f.applicable_business_types.length ? esc(f.applicable_business_types.join("、")) : "<span class='muted'>全部业务</span>"}</td>
                  <td>${f.applicable_scale_levels.length ? esc(f.applicable_scale_levels.join("、")) : "<span class='muted'>全部规模</span>"}</td>
                  <td><span class="badge ${f.required_stage === "选填" ? "badge-status" : "badge-橙"}">${esc(f.required_stage)}</span></td>
                  <td><span class="badge ${f.is_active ? "badge-ok" : "badge-status"}">${f.is_active ? "启用" : "停用"}</span></td>
                  <td>
                    <div class="row-actions row-actions-wrap">
                      <button class="btn btn-secondary btn-sm" data-toggle-field="${f.id}" data-active="${f.is_active ? "0" : "1"}">${f.is_active ? "停用" : "启用"}</button>
                      <button class="btn btn-danger btn-sm" data-del-field="${f.id}">删除</button>
                    </div>
                  </td>
                </tr>`).join("")}
              </tbody>
            </table>
          </div>

          <form id="form-new-field" class="sub-panel">
            <h3>+ 新增自定义管理字段</h3>
            <div class="form-grid">
              <div class="form-field"><label>字段英文标识 *</label><input name="field_key" required placeholder="例如：client_industry" /></div>
              <div class="form-field"><label>字段中文名称 *</label><input name="label" required placeholder="例如：客户所属行业" /></div>
              <div class="form-field"><label>数据类型</label>
                <select name="field_type">
                  <option value="text">文本 (text)</option>
                  <option value="number">数字 (number)</option>
                  <option value="date">日期 (date)</option>
                  <option value="select">单选枚举 (select)</option>
                </select>
              </div>
              <div class="form-field"><label>单选选项（逗号分隔）</label><input name="options" placeholder="例如：电网,金融,政务,制造" /></div>
              <div class="form-field"><label>适用业务类型（留空=全部）</label>
                <select name="applicable_business_type">
                  <option value="">全部业务类型</option>
                  ${state.meta.business_types.map((bt) => `<option value="${esc(bt)}">${esc(bt)}</option>`).join("")}
                </select>
              </div>
              <div class="form-field"><label>适用规模分级（留空=全部）</label>
                <select name="applicable_scale_level">
                  <option value="">全部规模</option>
                  ${state.meta.scale_levels.map((sc) => `<option value="${esc(sc)}">${esc(sc)}</option>`).join("")}
                </select>
              </div>
              <div class="form-field"><label>开始提醒阶段</label>
                <select name="required_stage">
                  <option value="选填">选填</option>
                  <option value="商机筹备">商机筹备</option>
                  <option value="已立项执行">已立项执行</option>
                  <option value="验收中">验收中</option>
                  <option value="决算中">决算中</option>
                </select>
              </div>
              <div class="form-field form-field-action">
                <button class="btn btn-primary btn-sm" type="submit">保存管理字段</button>
              </div>
            </div>
          </form>
        </div>
      </details>
    </div>
  `;

  el.querySelectorAll("[data-toggle-field]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        await api(`/api/fields/${btn.dataset.toggleField}`, {
          method: "PUT",
          body: JSON.stringify({ is_active: btn.dataset.active === "1" }),
        });
        toast("管理字段状态已更新");
        renderGovernanceView();
      } catch (err) { toast(err.message, "err"); }
    });
  });

  el.querySelectorAll("[data-del-field]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!window.confirm("确认删除该自定义管理字段？")) return;
      try {
        await api(`/api/fields/${btn.dataset.delField}`, { method: "DELETE" });
        toast("管理字段已删除");
        renderGovernanceView();
      } catch (err) { toast(err.message, "err"); }
    });
  });

  document.getElementById("form-new-field").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const opts = String(fd.get("options") || "").split(/[,，]/).map((s) => s.trim()).filter(Boolean);
    const bt = String(fd.get("applicable_business_type") || "");
    const sc = String(fd.get("applicable_scale_level") || "");
    try {
      await api("/api/fields", {
        method: "POST",
        body: JSON.stringify({
          field_key: fd.get("field_key"),
          label: fd.get("label"),
          field_type: fd.get("field_type"),
          options: opts,
          applicable_business_types: bt ? [bt] : [],
          applicable_scale_levels: sc ? [sc] : [],
          required_stage: fd.get("required_stage"),
        }),
      });
      toast("新管理字段已生效");
      renderGovernanceView();
    } catch (err) { toast(err.message, "err"); }
  });
}
