/**
 * 页面 2【在线盘账 / 导表】
 * - 顶部仅留 4 个直白按钮：保存并算账 / 上传 Excel (.xlsx) / 下载 12 列模板 / 重置演示样板
 * - 下方直接铺开 12 列类 Excel 在线表格（复用 sheet_editor.js，支持 Ctrl+V 整块粘贴）
 * - 一步保存覆写，直接跳回盘账总览查看最新结论
 */

import { api, confirmAction, toast } from "../api.js?v=5.3.0";
import { mountSheetEditor } from "../sheet_editor.js?v=5.3.0";

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error("读取本地文件失败"));
    reader.readAsDataURL(file);
  });
}

export async function renderPilotSheet(switchView) {
  const container = document.getElementById("view-pilot_sheet");
  if (!container) return;

  container.innerHTML = `<div class="empty-state" style="padding:36px;">正在载入 12 列项目盘账表...</div>`;

  const gridData = await api("/api/pilot/grid");
  const sheetName = gridData.sheet_name || "项目盘账表";
  const initialSheets = gridData.sheets || { [sheetName]: gridData.rows || [] };

  container.innerHTML = `
    <div class="pilot-sheet-toolbar">
      <div class="pilot-sheet-actions">
        <button type="button" class="btn btn-primary" id="btn-pilot-save-grid">保存并算账</button>
        <button type="button" class="btn btn-secondary" id="btn-pilot-upload-trigger">上传 Excel (.xlsx)</button>
        <input type="file" id="pilot-file-input" accept=".xlsx,.csv" style="display:none;" />
        <a class="btn btn-secondary" href="/api/pilot/template?include_sample=false" download="项目盘账表_12列空白模板.xlsx">下载 12 列模板</a>
        <button type="button" class="btn btn-ghost" id="btn-pilot-reset-demo">重置演示样板</button>
      </div>
      <div class="muted" style="font-size:12.5px;">当前共 ${gridData.project_count || 0} 个项目 · 金额单位：万元</div>
    </div>

    <div class="pilot-sheet-hint">
      提示：可直接单击修改单元格，或从本地 Excel / WPS 整块复制后按 Ctrl+V / ⌘V 粘贴；「当前状态」可选：执行中 / 待验收 / 已验收未结清 / 已结项 / 无合同先实施；未填留空与填 0 严格区分。
    </div>

    <div class="pilot-sheet-card">
      <div id="pilot-sheet-editor-host"></div>
    </div>
  `;

  const host = container.querySelector("#pilot-sheet-editor-host");
  const editor = mountSheetEditor(host, {
    sheets: initialSheets,
    singleSheet: true,
    maxHeight: 540,
  });

  // 1) 保存并算账（主按钮）
  const saveBtn = container.querySelector("#btn-pilot-save-grid");
  saveBtn?.addEventListener("click", async () => {
    saveBtn.disabled = true;
    saveBtn.textContent = "正在算账...";
    try {
      const sheets = editor.getSheets();
      const res = await api("/api/pilot/save-grid", {
        method: "POST",
        body: JSON.stringify({ sheets }),
      });
      toast(`已保存 ${res.total_saved || 0} 个项目（新增 ${res.created_count || 0} / 更新 ${res.updated_count || 0}），账已算清`, "ok");
      switchView("pilot_overview");
    } catch (err) {
      toast(err.message, "err");
      saveBtn.disabled = false;
      saveBtn.textContent = "保存并算账";
    }
  });

  // 2) 上传 Excel (.xlsx / .csv) 一步入库
  const fileInput = container.querySelector("#pilot-file-input");
  const uploadBtn = container.querySelector("#btn-pilot-upload-trigger");
  uploadBtn?.addEventListener("click", () => {
    if (fileInput) {
      fileInput.value = "";
      fileInput.click();
    }
  });
  fileInput?.addEventListener("change", async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    uploadBtn.disabled = true;
    uploadBtn.textContent = "正在解析并算账...";
    try {
      const content_base64 = await fileToBase64(file);
      const res = await api("/api/pilot/upload", {
        method: "POST",
        body: JSON.stringify({
          filename: file.name,
          content_base64,
        }),
      });
      toast(`已上传「${file.name}」，一步入库 ${res.total_saved || 0} 个项目`, "ok");
      switchView("pilot_overview");
    } catch (err) {
      toast(err.message, "err");
      uploadBtn.disabled = false;
      uploadBtn.textContent = "上传 Excel (.xlsx)";
    }
  });

  // 3) 重置演示样板
  const resetBtn = container.querySelector("#btn-pilot-reset-demo");
  resetBtn?.addEventListener("click", async () => {
    const ok = await confirmAction({
      title: "重置为 6 个云安全演示样板？",
      message: "将清空当前盘账数据，并恢复 6 个典型云安全“烂账”样板项目，便于快速体验或演示。",
      confirmText: "确认重置",
      danger: true,
    });
    if (!ok) return;
    resetBtn.disabled = true;
    try {
      await api("/api/pilot/reset-demo", { method: "POST", body: JSON.stringify({}) });
      toast("已重置为 6 个云安全典型烂账演示样板", "ok");
      switchView("pilot_overview");
    } catch (err) {
      toast(err.message, "err");
      resetBtn.disabled = false;
    }
  });
}
