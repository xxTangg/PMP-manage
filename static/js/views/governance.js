/** 视图 6：制度口径与管理字段配置（双层字段治理中心） */

import { state } from "../state.js?v=2.3.0";
import { api, esc, toast } from "../api.js?v=2.3.0";

export async function renderGovernanceView() {
  state.meta = await api("/api/meta");
  const fields = state.meta.management_fields || [];
  const gov = state.meta.rule_governance;
  const margins = state.meta.default_margin_by_business_type || {};
  const el = document.getElementById("view-governance");

  el.innerHTML = `
    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <h3>已内置的制度硬规则口径（${esc(gov.policy_name)}）</h3>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>管控维度</th><th>制度条款</th><th>确定性规则阈值</th></tr></thead>
            <tbody>
              ${(() => {
                const rows = [];
                if (gov.scale_thresholds_yuan) {
                  rows.push(["规模自动划档", "第3条(三)", `重大 ≥${(gov.scale_thresholds_yuan["重大"] || 10000000) / 10000}万 · 中型 ${(gov.scale_thresholds_yuan["中型"] || 3000000) / 10000}~${(gov.scale_thresholds_yuan["重大"] || 10000000) / 10000}万 · 小型 ${(gov.scale_thresholds_yuan["小型"] || 300000) / 10000}~${(gov.scale_thresholds_yuan["中型"] || 3000000) / 10000}万 · 零星 <${(gov.scale_thresholds_yuan["小型"] || 300000) / 10000}万`]);
                }
                rows.push(["立项与涉密卡点", "第7/8/9/61条", "未立项/无项目编号拦截执行与成本；涉密项目须保密办定密审核通过方可进入执行"]);
                if (gov.change_major_thresholds_pct) {
                  rows.push(["变更自动分级", "第12/44条", `预算或工期调整 >${gov.change_major_thresholds_pct.important_pct}% 自动升为「重要变更」，>${gov.change_major_thresholds_pct.major_pct}% 自动升为「重大变更」`]);
                }
                if (gov.schedule_delay_pct_thresholds) {
                  rows.push(["进度四色预警", "第17/44条", `滞后比例 <${gov.schedule_delay_pct_thresholds["黄"]}%蓝 / ${gov.schedule_delay_pct_thresholds["黄"]}~${gov.schedule_delay_pct_thresholds["橙"]}%黄 / ${gov.schedule_delay_pct_thresholds["橙"]}~${gov.schedule_delay_pct_thresholds["红"]}%橙 / ≥${gov.schedule_delay_pct_thresholds["红"]}%红（或超终验 1/2/3/6个月）`]);
                }
                if (gov.cost_overrun_pct_thresholds) {
                  rows.push(["成本与毛利预警", "第37/44条", `超目标/EAC ${gov.cost_overrun_pct_thresholds["橙"]}%橙、${gov.cost_overrun_pct_thresholds["红"]}%红；单项超单项预算黄；毛利率 <${gov.margin_red_pct ?? 3}%红、<0%四级亏损`]);
                }
                if (gov.receivable_overdue_months) {
                  rows.push(["回款逾期与分包借款", "第27/49条", `回款逾期 ${gov.receivable_overdue_months.join("/")}个月四档督办；分包加急借款超 ${gov.subcontract_loan_overdue_days ?? 90} 天未冲抵触发红灯`]);
                }
                rows.push(["质量与满意度", "第44条/附件19", "客户满意度 <80分三级橙灯、80~85分二级黄灯、85~90分一级蓝灯"]);
                rows.push(["决算封口与关闭", "第10/50/51条", "决算中/已关闭拦截变更与采购成本；关闭须验收+决算+回款+归档全齐（异常关闭须专项审批）"]);
                return rows.map(([dim, clause, desc]) => `<tr><td><strong>${esc(dim)}</strong></td><td>${esc(clause)}</td><td>${esc(desc)}</td></tr>`).join("");
              })()}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3>9 类业务默认毛利控制线 & 11 项标准成本科目</h3></div>
        <div class="table-wrap" style="margin-bottom:12px;">
          <table>
            <thead><tr><th>业务类型（第2/3条）</th><th>默认毛利控制线</th></tr></thead>
            <tbody>
              ${state.meta.business_types.map((bt) => `<tr><td>${esc(bt)}</td><td><strong>${margins[bt] ?? 20}%</strong></td></tr>`).join("")}
            </tbody>
          </table>
        </div>
        <div class="muted"><strong>11 项标准成本科目（附件 5/8/13）：</strong>${state.meta.standard_cost_items.map((x) => `${x.code} ${x.name}`).join(" · ")}</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h3>可配置管理字段定义（元数据驱动 · 按业务类型/规模分级与阶段生效）</h3>
        <span class="muted">新增字段后，新建项目弹窗与项目详情页自动渲染并执行阶段必填校验</span>
      </div>
      <div class="table-wrap" style="margin-bottom:16px;">
        <table>
          <thead>
            <tr><th>字段标识</th><th>字段名称</th><th>类型</th><th>适用业务类型</th><th>适用规模</th><th>必填卡点阶段</th><th>状态</th><th>操作</th></tr>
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
                <button class="btn btn-secondary btn-sm" data-toggle-field="${f.id}" data-active="${f.is_active ? "0" : "1"}">${f.is_active ? "停用" : "启用"}</button>
                <button class="btn btn-danger btn-sm" data-del-field="${f.id}">删除</button>
              </td>
            </tr>`).join("")}
          </tbody>
        </table>
      </div>

      <form id="form-new-field" class="sub-panel">
        <h4>+ 新增自定义管理字段</h4>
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
          <div class="form-field"><label>必填卡点阶段</label>
            <select name="required_stage">
              <option value="选填">选填</option>
              <option value="商机筹备">商机筹备必填</option>
              <option value="已立项执行">已立项执行必填</option>
              <option value="决算中">决算中必填</option>
            </select>
          </div>
          <div class="form-field" style="justify-content:flex-end;">
            <button class="btn btn-primary btn-sm" type="submit">保存管理字段</button>
          </div>
        </div>
      </form>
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
