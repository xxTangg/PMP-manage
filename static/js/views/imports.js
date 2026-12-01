/** 视图：Excel 经营数据接入与重复更新（上传 -> 识别与列级映射确认 -> 体检与变化复核） */

import { alertBadge, api, esc, getOperator, refreshProjectsCache, toast } from "../api.js?v=2.3.0";

const ROLE_LABELS = {
  project_summary: "项目经营总表",
  budget_cost: "成本预算与实际明细",
  ledger: "收支/成本/回款流水",
  milestones: "关键里程碑计划",
  payment_plan: "回款计划与实收",
  ignore: "忽略此工作表",
};

const ROLE_FIELDS = {
  project_summary: [
    ["project_code", "项目编号"], ["name", "项目名称"], ["contract_amount", "合同金额"],
    ["target_cost", "目标成本"], ["actual_cost", "累计实际成本"], ["etc_cost", "剩余完工成本(ETC)"],
    ["recognized_revenue", "累计确认收入"], ["received_amount", "累计回款"], ["cash_outflow", "累计现金支出"],
    ["planned_duration_days", "计划工期(天)"], ["actual_elapsed_days", "实际已耗工期(天)"],
    ["project_manager", "项目经理"], ["branch", "分支机构"], ["data_as_of", "统计日期"],
  ],
  budget_cost: [
    ["project_code", "项目编号"], ["project_name", "项目名称"],
    ["category", "成本科目"], ["budget_amount", "目标预算"], ["actual_amount", "实际成本"],
  ],
  ledger: [
    ["project_code", "项目编号"], ["project_name", "项目名称"], ["entry_type", "台账类型"],
    ["category", "科目"], ["amount", "金额"], ["occurred_date", "发生日期"],
    ["payment_milestone", "对应回款节点"], ["description", "摘要"],
  ],
  milestones: [
    ["project_code", "项目编号"], ["project_name", "项目名称"], ["name", "里程碑名称"],
    ["planned_end", "计划完成日"], ["actual_end", "实际完成日"], ["status", "状态"], ["is_key", "是否关键"],
  ],
  payment_plan: [
    ["project_code", "项目编号"], ["project_name", "项目名称"], ["name", "回款节点"],
    ["planned_date", "计划回款日"], ["amount", "计划回款金额"],
    ["received_amount", "实际回款金额"], ["received_date", "实际回款日"],
  ],
};

let currentDraft = null;
let lastImportResult = null;

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || "");
      const idx = res.indexOf(",");
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error("读取本地文件失败"));
    reader.readAsDataURL(file);
  });
}

export async function renderImportsView(switchView) {
  const batchesRes = await api("/api/imports/batches");
  const batches = batchesRes.items || [];
  const el = document.getElementById("view-imports");

  el.innerHTML = `
    <div class="meta-strip">
      <span>操作路径：<strong>1. 上传 .xlsx 台账</strong> → <strong>2. 核对截止日、口径与字段映射</strong> → <strong>3. 生成体检并留存快照</strong></span>
      <span>安全提示：请仅上传脱敏或经营统计 Excel，严禁上传盖章扫描件。</span>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h3>上传或更新项目经营 Excel</h3>
          <div class="muted">支持多 Sheet 自动识别；同一项目再次上传自动复用上次映射配置并防重复累加</div>
        </div>
        <a class="btn btn-secondary btn-sm" href="/api/imports/template" download>下载标准样例 Excel</a>
      </div>
      <div style="display:flex; gap:10px; align-items:center; flex-wrap:wrap;">
        <input type="file" id="inp-excel-file" accept=".xlsx" />
        <button class="btn btn-primary" id="btn-parse-excel">解析并识别字段</button>
      </div>
    </div>

    ${currentDraft ? renderDraftConfirmCard(currentDraft) : ""}
    ${lastImportResult ? renderImportResultCard(lastImportResult) : ""}

    <div class="card">
      <div class="card-header">
        <h3>历史导入批次留痕</h3>
        <span class="muted">共 ${batches.length} 条记录 · 保留原始文件与数据截止日</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>批次</th><th>原始文件名</th><th>数据截止日</th><th>单位 / 口径</th><th>工作表</th><th>操作人 / 时间</th></tr></thead>
          <tbody>
            ${batches.length === 0 ? `<tr><td colspan="6" class="muted">尚无导入记录，可下载上方样例模板体验完整闭环。</td></tr>` :
              batches.map((b) => `<tr>
                <td>#${b.id}</td>
                <td><strong>${esc(b.filename)}</strong></td>
                <td>${esc(b.data_as_of)}</td>
                <td>${esc(b.amount_unit)} · ${esc(b.amount_scope)}</td>
                <td class="muted">${esc((b.sheet_names || []).join("、"))}</td>
                <td class="muted">${esc(b.operator)} · ${esc(b.created_at)}</td>
              </tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById("btn-parse-excel").addEventListener("click", async () => {
    const fileInp = document.getElementById("inp-excel-file");
    const file = fileInp && fileInp.files && fileInp.files[0];
    if (!file) {
      toast("请先选择一个 .xlsx 文件", "info");
      return;
    }
    try {
      const b64 = await fileToBase64(file);
      currentDraft = await api("/api/imports/parse", {
        method: "POST",
        body: JSON.stringify({ filename: file.name, content_base64: b64, operator: getOperator() }),
      });
      lastImportResult = null;
      toast(`已解析「${file.name}」，请核对下方字段后确认导入`);
      renderImportsView(switchView);
    } catch (err) {
      toast(err.message, "err");
    }
  });

  // 工作表角色变更时重绘列映射选项
  el.querySelectorAll("[data-sheet-role]").forEach((sel) => {
    sel.addEventListener("change", () => {
      const idx = Number(sel.dataset.sheetRole);
      if (currentDraft && currentDraft.sheets[idx]) {
        currentDraft.sheets[idx].role = sel.value;
        renderImportsView(switchView);
      }
    });
  });

  // 单列人工修正映射同步回草稿对象
  el.querySelectorAll("[data-col-map-sheet]").forEach((sel) => {
    sel.addEventListener("change", () => {
      const sIdx = Number(sel.dataset.colMapSheet);
      const fieldKey = sel.dataset.colMapField;
      if (!currentDraft || !currentDraft.sheets[sIdx]) return;
      const mapObj = currentDraft.sheets[sIdx].mapping || {};
      if (sel.value) mapObj[fieldKey] = sel.value;
      else delete mapObj[fieldKey];
      currentDraft.sheets[sIdx].mapping = mapObj;
    });
  });

  const formConfirm = document.getElementById("form-confirm-import");
  if (formConfirm && currentDraft) {
    formConfirm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(formConfirm);
      const sheetConfigs = currentDraft.sheets.map((s) => ({
        sheet_name: s.sheet_name,
        role: s.role,
        mapping: s.mapping || {},
      }));
      try {
        lastImportResult = await api("/api/imports/confirm", {
          method: "POST",
          body: JSON.stringify({
            draft_token: currentDraft.draft_token,
            data_as_of: fd.get("data_as_of"),
            amount_unit: fd.get("amount_unit"),
            amount_scope: fd.get("amount_scope"),
            sheet_configs: sheetConfigs,
            operator: getOperator(),
            note: fd.get("note") || "",
          }),
        });
        currentDraft = null;
        await refreshProjectsCache();
        toast("经营数据已入库并生成新一期体检快照");
        renderImportsView(switchView);
      } catch (err) {
        toast(err.message, "err");
      }
    });
  }

  el.querySelectorAll("[data-jump-project]").forEach((btn) => {
    btn.addEventListener("click", () => switchView("detail", Number(btn.dataset.jumpProject)));
  });
}

function renderDraftConfirmCard(draft) {
  return `
    <div class="card" style="border-color:var(--primary);">
      <div class="card-header">
        <h3>确认数据口径与字段映射：${esc(draft.filename)}</h3>
        <span class="badge ${draft.reused_mapping_profile ? "badge-ok" : "badge-status"}">${draft.reused_mapping_profile ? "已自动复用上次映射" : "首次自动识别"}</span>
      </div>

      ${draft.missing_warnings.length ? `
        <div class="banner banner-yellow">
          <div><strong>数据完整性预检（缺失项将标为数据不足，不强制拦截）：</strong>
            ${draft.missing_warnings.map((w) => `<div style="margin-top:2px;">• ${esc(w)}</div>`).join("")}
          </div>
        </div>
      ` : ""}

      <form id="form-confirm-import">
        <div class="form-grid" style="margin-bottom:14px;">
          <div class="form-field"><label>数据统计截止日 *</label><input name="data_as_of" type="date" required value="${esc(draft.data_as_of)}" /></div>
          <div class="form-field"><label>金额单位</label>
            <select name="amount_unit">
              <option value="元" ${draft.amount_unit === "元" ? "selected" : ""}>元</option>
              <option value="万元" ${draft.amount_unit === "万元" ? "selected" : ""}>万元（自动换算为元）</option>
            </select>
          </div>
          <div class="form-field"><label>收支/成本口径</label>
            <select name="amount_scope">
              <option value="cumulative" ${draft.amount_scope === "cumulative" ? "selected" : ""}>累计发生额（更新时覆盖上期累计）</option>
              <option value="transaction" ${draft.amount_scope === "transaction" ? "selected" : ""}>原始逐笔流水（按凭证去重）</option>
              <option value="period" ${draft.amount_scope === "period" ? "selected" : ""}>本期发生额</option>
            </select>
          </div>
          <div class="form-field"><label>本次更新备注</label><input name="note" placeholder="例如：7月底月度复核更新" /></div>
        </div>

        ${draft.matched_projects.length ? `
          <div class="meta-strip" style="margin-bottom:12px;">
            <span>识别项目：</span>
            ${draft.matched_projects.map((p) => `<span class="badge ${p.action === "update_existing" ? "badge-ok" : "badge-status"}">
              ${p.action === "update_existing" ? "更新已有" : "新建"} · ${esc(p.project_code || "")} ${esc(p.name)}
            </span>`).join("")}
          </div>
        ` : ""}

        <div class="finding-list" style="margin-bottom:14px;">
          ${draft.sheets.map((s, idx) => {
            const fields = ROLE_FIELDS[s.role] || [];
            const mappedCount = Object.keys(s.mapping || {}).length;
            return `
              <details class="finding-item" ${s.unmapped_headers && s.unmapped_headers.length > 0 && s.role !== "ignore" ? "" : ""}>
                <summary class="finding-summary">
                  <div class="finding-summary-main">
                    <strong>${esc(s.sheet_name)}</strong>
                    <span class="muted">(${s.row_count} 行)</span>
                    <select data-sheet-role="${idx}" onclick="event.stopPropagation()" style="padding:3px 7px; border:1px solid var(--border-strong); border-radius:5px; font-size:12px;">
                      ${Object.entries(ROLE_LABELS).map(([k, v]) => `<option value="${k}" ${s.role === k ? "selected" : ""}>${esc(v)}</option>`).join("")}
                    </select>
                    <span class="muted">已映射 ${mappedCount} 列${s.unmapped_headers && s.unmapped_headers.length ? ` · 未映射 ${s.unmapped_headers.length} 列` : ""}</span>
                  </div>
                  <span class="finding-chevron">▶</span>
                </summary>
                <div class="finding-body">
                  ${fields.length === 0 ? `<div class="muted">当前工作表已设为忽略。</div>` : `
                    <div class="form-grid">
                      ${fields.map(([fkey, flbl]) => {
                        const curCol = (s.mapping || {})[fkey] || "";
                        return `<div class="form-field">
                          <label>${esc(flbl)}</label>
                          <select data-col-map-sheet="${idx}" data-col-map-field="${esc(fkey)}">
                            <option value="">— 未映射 —</option>
                            ${(s.headers || []).map((h) => `<option value="${esc(h)}" ${curCol === h ? "selected" : ""}>${esc(h)}</option>`).join("")}
                          </select>
                        </div>`;
                      }).join("")}
                    </div>
                  `}
                </div>
              </details>
            `;
          }).join("")}
        </div>

        <button class="btn btn-primary" type="submit">确认导入并生成项目经营体检</button>
      </form>
    </div>
  `;
}

function renderImportResultCard(res) {
  return `
    <div class="card" style="border-color:#15803d;">
      <div class="card-header">
        <h3>导入完成（批次 #${res.import_batch_id} · 截止 ${esc(res.data_as_of)}）</h3>
        <span class="badge badge-ok">新建 ${res.created_count} / 更新 ${res.updated_count}</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>项目 ID</th><th>最新风险等级</th><th>异常 / 缺失</th><th>较上期变化</th><th>操作</th></tr></thead>
          <tbody>
            ${(res.projects || []).map((p) => `<tr>
              <td>#${p.project_id}</td>
              <td>${alertBadge(p.overall_alert_level)}</td>
              <td>${p.findings_count} 异常 / ${p.data_gaps_count} 缺失</td>
              <td><strong>${esc(p.comparison ? p.comparison.overall_trend : "首期快照已留存")}</strong></td>
              <td><button class="btn btn-primary btn-sm" data-jump-project="${p.project_id}">查看体检与变化</button></td>
            </tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
}
