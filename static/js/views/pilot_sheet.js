/**
 * 页面 2【在线盘账 / 导表】
 * - 13 列跨年类 Excel 在线表格（复用 sheet_editor.js，支持 row_meta 跟踪改名与删行、Ctrl+V 整块粘贴）
 * - 主工具栏聚焦高频操作：保存并算账 / 上传 Excel (.xlsx) / 下载 13 列模板
 * - 破坏性的「重置演示样板」收进次级「更多操作」菜单并配二次确认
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

  container.innerHTML = `<div class="empty-state" style="padding:36px;">正在载入 14 列 3 分区项目盘账表...</div>`;

  const gridData = await api("/api/pilot/grid");
  const sheetName = gridData.sheet_name || "项目盘账表";
  const initialSheets = gridData.sheets || { [sheetName]: gridData.rows || [] };
  const initialRowMeta = Array.isArray(gridData.row_meta) ? gridData.row_meta : [];

  container.innerHTML = `
    <div class="pilot-sheet-toolbar">
      <div class="pilot-sheet-actions">
        <button type="button" class="btn btn-primary" id="btn-pilot-save-grid">保存并算账</button>
        <button type="button" class="btn btn-secondary" id="btn-pilot-upload-trigger">上传 Excel (.xlsx)</button>
        <input type="file" id="pilot-file-input" accept=".xlsx,.csv" style="display:none;" />
        <a class="btn btn-secondary" href="/api/pilot/template?include_sample=false" download="项目盘账表_14列空白模板.xlsx">下载 14 列模板</a>
        <details class="pilot-more-menu" id="pilot-more-menu">
          <summary class="btn btn-ghost">更多操作 ▾</summary>
          <div class="pilot-more-dropdown">
            <a class="pilot-more-item" href="/api/pilot/template?include_sample=true" download="项目盘账表_14列样板.xlsx">下载含样板模板 (.xlsx)</a>
            <button type="button" class="pilot-more-item is-danger" id="btn-pilot-reset-demo">重置演示样板（清空重来）</button>
          </div>
        </details>
      </div>
      <div class="muted" style="font-size:12.5px;">共 ${gridData.project_count || 0} 个项目 / ${gridData.row_count || 0} 行年度台账 · 金额单位：万元</div>
    </div>

    <div class="pilot-sheet-hint">
      提示：表格按 3 分区排列——左侧 5 列为<strong>项目底盘</strong>（跨年同名行合同额自动去重），中间浅蓝 5 列为<strong>本年发生额</strong>（一行一年，留空表示未分年累计），右侧 4 列为<strong>当前收口</strong>；支持直接改名、删行同步清理，以及从 Excel 整块 Ctrl+V 粘贴（兼容旧 12/13 列）。
    </div>

    <div class="pilot-sheet-card">
      <div id="pilot-sheet-editor-host"></div>
    </div>
  `;

  const host = container.querySelector("#pilot-sheet-editor-host");
  const editor = mountSheetEditor(host, {
    sheets: initialSheets,
    rowMeta: { [sheetName]: initialRowMeta },
    highlightCols: [5, 6, 7, 8, 9],
    singleSheet: true,
    maxHeight: 540,
  });

  // 1) 保存并算账（主按钮，携带 row_meta 支持原地改名与删行同步）
  const saveBtn = container.querySelector("#btn-pilot-save-grid");
  saveBtn?.addEventListener("click", async () => {
    saveBtn.disabled = true;
    saveBtn.textContent = "正在算账...";
    try {
      const sheets = editor.getSheets();
      const metaMap = typeof editor.getRowMeta === "function" ? editor.getRowMeta() : {};
      const row_meta = metaMap[sheetName] || [];
      const res = await api("/api/pilot/save-grid", {
        method: "POST",
        body: JSON.stringify({ sheets, row_meta }),
      });
      const delTxt = res.deleted_count > 0 ? ` / 清理 ${res.deleted_count}` : "";
      toast(`已保存 ${res.total_saved || 0} 个项目（新增 ${res.created_count || 0} / 更新 ${res.updated_count || 0}${delTxt}），账已算清`, "ok");
      switchView("pilot_overview");
    } catch (err) {
      toast(err.message, "err");
      saveBtn.disabled = false;
      saveBtn.textContent = "保存并算账";
    }
  });

  // 2) 上传 Excel (.xlsx / .csv) 增量导入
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
      toast(`已上传「${file.name}」，增量入库 ${res.total_saved || 0} 个项目`, "ok");
      switchView("pilot_overview");
    } catch (err) {
      toast(err.message, "err");
      uploadBtn.disabled = false;
      uploadBtn.textContent = "上传 Excel (.xlsx)";
    }
  });

  // 3) 次级菜单：重置演示样板（二次确认）
  const resetBtn = container.querySelector("#btn-pilot-reset-demo");
  resetBtn?.addEventListener("click", async () => {
    const menu = container.querySelector("#pilot-more-menu");
    if (menu) menu.open = false;
    const ok = await confirmAction({
      title: "确认重置为 6 个云安全跨年演示样板？",
      message: "此操作将清空当前所有已录入的盘账数据（不可恢复），并恢复为 2024–2026 跨年 6 个典型云安全“烂账”样板。",
      confirmText: "确认清空并重置",
      danger: true,
    });
    if (!ok) return;
    try {
      await api("/api/pilot/reset-demo", { method: "POST", body: JSON.stringify({}) });
      toast("已重置为 6 个云安全跨年演示样板", "ok");
      switchView("pilot_overview");
    } catch (err) {
      toast(err.message, "err");
    }
  });
}
