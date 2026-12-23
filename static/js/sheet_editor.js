/**
 * 零依赖轻量多 Sheet 可编辑电子表格组件
 * - 兼容 Excel / WPS / 飞书 / Numbers 的 Ctrl+V 多行多列粘贴（支持 RFC 4180 引号转义与单元格内换行）
 * - 支持中文输入法（IME）、Tab / Enter / 方向键导航、20 步 Ctrl+Z 撤销、增删行/列与空行保护
 * - 支持可选 rowMeta 行级元数据跟踪（增删行/撤销同步对齐，供在线盘账改名与删行同步使用）
 */

import { esc } from "./api.js?v=5.3.0";

const MAX_UNDO = 20;

/**
 * 标准 TSV 剪贴板解析器（兼容 Excel/WPS 单元格内换行与双引号转义）
 * 返回二维字符串数组 [[cell, ...], ...]
 */
export function parseClipboardTSV(rawText) {
  if (!rawText) return [];
  const text = String(rawText).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"' && cell.length === 0) {
      inQuotes = true;
    } else if (ch === "\t") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  // 去掉 Excel 复制末尾自带的空行
  while (rows.length > 0 && rows[rows.length - 1].every((v) => v === "")) {
    rows.pop();
  }
  return rows;
}

function deepCloneSheets(sheets) {
  const out = {};
  Object.keys(sheets || {}).forEach((k) => {
    out[k] = (sheets[k] || []).map((r) => (Array.isArray(r) ? r.map((c) => (c == null ? "" : String(c))) : []));
  });
  return out;
}

function deepCloneMeta(metaMap) {
  const out = {};
  Object.keys(metaMap || {}).forEach((k) => {
    out[k] = (metaMap[k] || []).map((item) => (item ? { ...item } : null));
  });
  return out;
}

function normalizeMatrix(rows, minRows = 2, minCols = 4) {
  const mat = (rows || []).map((r) => (Array.isArray(r) ? r.map((c) => (c == null ? "" : String(c))) : []));
  const colCount = Math.max(minCols, ...mat.map((r) => r.length));
  const rowCount = Math.max(minRows, mat.length);
  const out = [];
  for (let r = 0; r < rowCount; r += 1) {
    const src = mat[r] || [];
    const line = [];
    for (let c = 0; c < colCount; c += 1) {
      line.push(src[c] == null ? "" : String(src[c]));
    }
    out.push(line);
  }
  return out;
}

/**
 * 挂载一个可编辑多 Sheet 表格编辑器
 * @param {HTMLElement} container 容器元素
 * @param {Object} options
 *   - sheets: { [sheetName]: any[][] }
 *   - rowMeta: { [sheetName]: (Object|null)[] } (可选，与数据行 1:1 对齐)
 *   - singleSheet: boolean (默认 false，仅渲染单表时隐藏 Sheet 页签栏)
 *   - readOnly: boolean (默认 false，大表截断保护时设为 true)
 *   - maxHeight: number (默认 360)
 *   - onChange: (sheets, meta) => void
 */
export function mountSheetEditor(container, options = {}) {
  const singleSheet = Boolean(options.singleSheet);
  const readOnly = Boolean(options.readOnly);
  const maxHeight = options.maxHeight || 360;
  const highlightCols = new Set(Array.isArray(options.highlightCols) ? options.highlightCols : []);
  const columnSelects = options.columnSelects && typeof options.columnSelects === "object" ? options.columnSelects : {};
  const columnWidths = Array.isArray(options.columnWidths) ? options.columnWidths : null;
  const columnGroups = Array.isArray(options.columnGroups) && options.columnGroups.length ? options.columnGroups : null;
  const freezeLeftCols = Math.max(0, Number(options.freezeLeftCols) || 0);
  const rowNumWidth = 40;
  const datalistPrefix = `sheet-dl-${Math.random().toString(36).slice(2, 8)}`;
  const onChange = typeof options.onChange === "function" ? options.onChange : () => {};

  let sheets = {};
  let rowMeta = {};
  const initRaw = options.sheets || { "项目经营总表": [["项目编号", "项目名称", "合同金额(元)", "累计实际成本"]] };
  const initMeta = options.rowMeta || {};
  Object.keys(initRaw).forEach((k) => {
    sheets[k] = normalizeMatrix(initRaw[k], 2, 2);
    const dataLen = Math.max(0, sheets[k].length - 1);
    const srcMeta = Array.isArray(initMeta[k]) ? initMeta[k] : [];
    rowMeta[k] = Array.from({ length: dataLen }, (_, i) => (srcMeta[i] ? { ...srcMeta[i] } : null));
  });

  let sheetNames = Object.keys(sheets);
  let activeSheet = options.initialSheet && sheets[options.initialSheet] ? options.initialSheet : (sheetNames[0] || "Sheet1");
  let selRow = 1;
  let selCol = 0;
  let undoStack = [];
  let dirty = false;
  let isComposing = false;

  const pushUndo = () => {
    undoStack.push({
      activeSheet,
      sheets: deepCloneSheets(sheets),
      rowMeta: deepCloneMeta(rowMeta),
    });
    if (undoStack.length > MAX_UNDO) undoStack.shift();
  };

  const notifyChange = () => {
    dirty = true;
    onChange(getCleanSheets(), { dirty, activeSheet });
  };

  const getCleanSheets = () => {
    const out = {};
    sheetNames.forEach((name) => {
      const mat = sheets[name] || [];
      const rows = mat.map((r) => {
        const copy = r.map((c) => (c == null ? "" : String(c)));
        while (copy.length > 0 && copy[copy.length - 1] === "") copy.pop();
        return copy;
      });
      while (rows.length > 1 && rows[rows.length - 1].length === 0) rows.pop();
      out[name] = rows;
    });
    return out;
  };

  const getCleanRowMeta = () => {
    const cleanSheets = getCleanSheets();
    const out = {};
    sheetNames.forEach((name) => {
      const dataLen = Math.max(0, (cleanSheets[name] || []).length - 1);
      const src = rowMeta[name] || [];
      out[name] = Array.from({ length: dataLen }, (_, i) => (src[i] ? { ...src[i] } : null));
    });
    return out;
  };

  const focusCell = (r, c) => {
    const inp = container.querySelector(`.sheet-cell-input[data-r="${r}"][data-c="${c}"]`);
    if (inp) {
      inp.focus();
      selRow = r;
      selCol = c;
      updateStatus();
    }
  };

  const updateStatus = () => {
    const st = container.querySelector(".sheet-status-text");
    if (!st) return;
    const mat = sheets[activeSheet] || [];
    const dataRows = Math.max(0, mat.slice(1).filter((r) => r.some((v) => String(v || "").trim() !== "")).length);
    const colLetter = String.fromCharCode(65 + (selCol % 26));
    st.textContent = `当前格 ${colLetter}${selRow + 1} · 有效数据 ${dataRows} 行${dirty ? " · 已修改（待确认入库）" : ""}`;
  };

  const makeBlankDataRow = (cols) => {
    const row = new Array(cols).fill("");
    Object.keys(columnSelects).forEach((colKey) => {
      const idx = Number(colKey);
      const spec = columnSelects[colKey];
      if (spec && spec.allowCustom === false && Array.isArray(spec.options) && spec.options.length && idx < cols) {
        row[idx] = spec.options[0];
      }
    });
    return row;
  };

  const applyPasteAt = (startR, startC, pastedRows) => {
    if (readOnly || !pastedRows.length) return;
    pushUndo();
    const mat = sheets[activeSheet];
    const metaArr = rowMeta[activeSheet] || (rowMeta[activeSheet] = []);
    const needRows = startR + pastedRows.length;
    const needCols = Math.max(
      mat[0] ? mat[0].length : 1,
      startC + Math.max(...pastedRows.map((r) => r.length))
    );

    // 扩展列
    for (let r = 0; r < mat.length; r += 1) {
      while (mat[r].length < needCols) mat[r].push("");
    }
    // 扩展行
    while (mat.length < needRows) {
      mat.push(new Array(needCols).fill(""));
      metaArr.push(null);
    }

    for (let dr = 0; dr < pastedRows.length; dr += 1) {
      const pr = pastedRows[dr];
      const targetR = startR + dr;
      for (let dc = 0; dc < pr.length; dc += 1) {
        mat[targetR][startC + dc] = pr[dc];
      }
      // 整块粘贴覆盖第 0 列（项目名称）时，清空对应数据行的旧 project_id 绑定，防不同项目误合并
      if (startC === 0 && targetR >= 1) {
        metaArr[targetR - 1] = null;
      }
    }
    notifyChange();
    render();
    focusCell(startR, startC);
  };

  const getFrozenStyle = (c) => {
    if (c >= freezeLeftCols) return "";
    let left = rowNumWidth;
    for (let i = 0; i < c; i += 1) {
      left += (columnWidths && columnWidths[i]) || 120;
    }
    return ` style="left:${left}px;"`;
  };

  const getFrozenClass = (c) => {
    if (c >= freezeLeftCols) return "";
    return c === freezeLeftCols - 1 ? " is-frozen-col is-frozen-edge" : " is-frozen-col";
  };

  const renderCellControl = (r, c, val) => {
    const spec = columnSelects[c];
    const titleAttr = val ? ` title="${esc(val)}"` : "";
    if (spec && Array.isArray(spec.options) && !readOnly) {
      if (spec.allowCustom === false) {
        const opts = spec.options.slice();
        if (val && !opts.includes(val)) opts.unshift(val);
        return `
          <select class="sheet-cell-input sheet-cell-select" data-r="${r}" data-c="${c}"${titleAttr}>
            ${opts.map((opt) => `<option value="${esc(opt)}" ${opt === val ? "selected" : ""}>${esc(opt)}</option>`).join("")}
          </select>
        `;
      }
      const dlId = `${datalistPrefix}-c${c}`;
      const ph = spec.placeholder ? ` placeholder="${esc(spec.placeholder)}"` : "";
      return `
        <input
          type="text"
          class="sheet-cell-input"
          data-r="${r}"
          data-c="${c}"
          list="${dlId}"
          value="${esc(val)}"${ph}${titleAttr}
        />
      `;
    }
    return `
      <input
        type="text"
        class="sheet-cell-input"
        data-r="${r}"
        data-c="${c}"
        value="${esc(val)}"${titleAttr}
        ${readOnly ? "readonly" : ""}
      />
    `;
  };

  const renderDatalists = () => {
    const parts = [];
    Object.keys(columnSelects).forEach((colKey) => {
      const spec = columnSelects[colKey];
      if (spec && Array.isArray(spec.options) && spec.allowCustom !== false) {
        const dlId = `${datalistPrefix}-c${colKey}`;
        parts.push(
          `<datalist id="${dlId}">${spec.options.map((opt) => `<option value="${esc(opt)}"></option>`).join("")}</datalist>`
        );
      }
    });
    return parts.join("");
  };

  const render = () => {
    const mat = sheets[activeSheet] || normalizeMatrix([], 2, 4);
    const colCount = mat[0] ? mat[0].length : 0;

    let groupOffsets = [];
    if (columnGroups) {
      let curCol = 0;
      groupOffsets = columnGroups.map((g, idx) => {
        const startCol = curCol;
        const span = Math.max(1, Math.min(Number(g.cols) || 1, Math.max(1, colCount - curCol)));
        curCol += span;
        return { ...g, idx, startCol, span };
      });
    }

    const tableClasses = [
      "sheet-grid-table",
      columnWidths ? "has-col-widths" : "",
      columnGroups ? "has-col-groups" : "",
    ].filter(Boolean).join(" ");

    container.innerHTML = `
      <div class="sheet-editor">
        ${renderDatalists()}
        <div class="sheet-toolbar">
          <div class="sheet-toolbar-left">
            ${!singleSheet ? `
              <div class="sheet-tabs">
                ${sheetNames.map((name) => {
                  const cnt = Math.max(0, (sheets[name] || []).slice(1).filter((r) => r.some((v) => String(v || "").trim() !== "")).length);
                  return `<button type="button" class="sheet-tab ${name === activeSheet ? "active" : ""}" data-sheet-tab="${esc(name)}">${esc(name)} <span class="sheet-tab-cnt">${cnt}</span></button>`;
                }).join("")}
              </div>
            ` : `
              <div class="sheet-toolbar-heading">
                <span class="muted" style="font-weight:600; color:var(--text-secondary);">在线预览与原地编辑（支持 Ctrl+V 粘贴）</span>
                ${groupOffsets.length ? `
                  <div class="sheet-zone-jumps" role="group" aria-label="分区快速定位">
                    ${groupOffsets.map((g, idx) => `
                      <button type="button" class="sheet-zone-pill is-${esc(g.tone || "base")}${idx === 0 ? " active" : ""}" data-se-jump-col="${g.startCol}">
                        ${esc(g.shortLabel || g.label)}
                      </button>
                    `).join("")}
                  </div>
                ` : ""}
              </div>
            `}
          </div>
          ${!readOnly ? `
            <div class="sheet-toolbar-actions">
              <button type="button" class="btn btn-secondary btn-sm" data-se-action="add-row">+ 加一行</button>
              <button type="button" class="btn btn-secondary btn-sm" data-se-action="del-row">删当前行</button>
              <button type="button" class="btn btn-secondary btn-sm" data-se-action="undo" ${undoStack.length === 0 ? "disabled" : ""}>撤销</button>
              <button type="button" class="btn btn-ghost btn-sm" data-se-action="clear-data">清空数据</button>
            </div>
          ` : `<span class="badge badge-黄">大表只读预览（>300行）</span>`}
        </div>

        <div class="sheet-grid-wrap" style="max-height:${maxHeight}px;">
          <table class="${tableClasses}">
            ${columnWidths ? `
              <colgroup>
                <col style="width:${rowNumWidth}px;" />
                ${Array.from({ length: colCount }, (_, c) => `<col style="width:${columnWidths[c] || 110}px;" />`).join("")}
              </colgroup>
            ` : ""}
            <thead>
              ${groupOffsets.length ? `
                <tr class="sheet-group-row">
                  <th class="sheet-rownum-th sheet-group-corner${freezeLeftCols > 0 ? " is-frozen-col" : ""}" style="${freezeLeftCols > 0 ? "left:0;" : ""}"></th>
                  ${groupOffsets.map((g) => `
                    <th colspan="${g.span}" class="sheet-group-th is-${esc(g.tone || "base")}">${esc(g.label)}</th>
                  `).join("")}
                </tr>
              ` : ""}
              <tr class="sheet-col-header-row">
                <th class="sheet-rownum-th${freezeLeftCols > 0 ? " is-frozen-col" : ""}" style="${freezeLeftCols > 0 ? "left:0;" : ""}">#</th>
                ${Array.from({ length: colCount }, (_, c) => {
                  const hVal = (mat[0] && mat[0][c]) || "";
                  const hlCls = highlightCols.has(c) ? " sheet-col-highlight" : "";
                  const frzCls = getFrozenClass(c);
                  return `<th class="sheet-header-th${hlCls}${frzCls}"${getFrozenStyle(c)}>
                    <input
                      type="text"
                      class="sheet-cell-input sheet-header-input"
                      data-r="0"
                      data-c="${c}"
                      value="${esc(hVal)}"
                      ${readOnly ? "readonly" : ""}
                      title="${esc(hVal || `表头列 ${c + 1}`)}（可编辑，也可直接粘贴含表头数据）"
                    />
                  </th>`;
                }).join("")}
              </tr>
            </thead>
            <tbody>
              ${mat.slice(1).map((row, idx) => {
                const r = idx + 1;
                return `<tr>
                  <td class="sheet-rownum-td${freezeLeftCols > 0 ? " is-frozen-col" : ""}" style="${freezeLeftCols > 0 ? "left:0;" : ""}">${r}</td>
                  ${row.map((val, c) => `
                    <td class="sheet-cell-td${highlightCols.has(c) ? " sheet-col-highlight" : ""}${getFrozenClass(c)}"${getFrozenStyle(c)}>
                      ${renderCellControl(r, c, val)}
                    </td>
                  `).join("")}
                </tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>

        <div class="sheet-statusbar">
          <span class="sheet-status-text muted"></span>
          <span class="muted">提示：${groupOffsets.length ? "点击上方分区标签或拖动底部滚动条可查看全部列；" : ""}在 Excel / WPS / 飞书框选复制后，点击任意格按 Ctrl+V / ⌘V 即可铺开粘贴</span>
        </div>
      </div>
    `;

    updateStatus();

    const gridWrap = container.querySelector(".sheet-grid-wrap");
    const jumpBtns = Array.from(container.querySelectorAll("[data-se-jump-col]"));
    if (gridWrap && jumpBtns.length) {
      jumpBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
          const targetCol = Number(btn.dataset.seJumpCol || 0);
          let targetLeft = 0;
          if (targetCol > freezeLeftCols) {
            for (let i = freezeLeftCols; i < targetCol; i += 1) {
              targetLeft += (columnWidths && columnWidths[i]) || 110;
            }
          }
          gridWrap.scrollTo({ left: targetLeft, behavior: "smooth" });
          jumpBtns.forEach((b) => b.classList.toggle("active", b === btn));
        });
      });
    }

    // Sheet 页签切换
    container.querySelectorAll("[data-sheet-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeSheet = btn.dataset.sheetTab;
        selRow = 1;
        selCol = 0;
        render();
      });
    });

    // 工具栏操作
    container.querySelectorAll("[data-se-action]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const act = btn.dataset.seAction;
        const curMat = sheets[activeSheet];
        const metaArr = rowMeta[activeSheet] || (rowMeta[activeSheet] = []);
        const cols = curMat[0] ? curMat[0].length : 4;
        if (act === "add-row") {
          pushUndo();
          curMat.push(makeBlankDataRow(cols));
          metaArr.push(null);
          notifyChange();
          render();
          focusCell(curMat.length - 1, 0);
        } else if (act === "del-row") {
          if (selRow <= 0 || curMat.length <= 2) return;
          pushUndo();
          curMat.splice(selRow, 1);
          if (selRow - 1 < metaArr.length) metaArr.splice(selRow - 1, 1);
          selRow = Math.min(selRow, curMat.length - 1);
          notifyChange();
          render();
          focusCell(selRow, selCol);
        } else if (act === "undo") {
          if (!undoStack.length) return;
          const snap = undoStack.pop();
          sheets = snap.sheets;
          rowMeta = snap.rowMeta || {};
          sheetNames = Object.keys(sheets);
          activeSheet = snap.activeSheet;
          notifyChange();
          render();
        } else if (act === "clear-data") {
          pushUndo();
          sheets[activeSheet] = [curMat[0].slice(), makeBlankDataRow(cols)];
          rowMeta[activeSheet] = [null];
          selRow = 1;
          selCol = 0;
          notifyChange();
          render();
        }
      });
    });

    // 单元格事件（事件委托，避免大表绑定过多监听器）
    const table = container.querySelector(".sheet-grid-table");
    if (!table) return;

    table.addEventListener("focusin", (e) => {
      const inp = e.target.closest(".sheet-cell-input");
      if (!inp) return;
      selRow = Number(inp.dataset.r);
      selCol = Number(inp.dataset.c);
      updateStatus();
    });

    table.addEventListener("compositionstart", () => { isComposing = true; });
    table.addEventListener("compositionend", (e) => {
      isComposing = false;
      const inp = e.target.closest("input.sheet-cell-input");
      if (!inp || readOnly) return;
      const r = Number(inp.dataset.r);
      const c = Number(inp.dataset.c);
      sheets[activeSheet][r][c] = inp.value;
      notifyChange();
      updateStatus();
    });

    table.addEventListener("input", (e) => {
      if (isComposing || readOnly) return;
      const inp = e.target.closest(".sheet-cell-input");
      if (!inp) return;
      const r = Number(inp.dataset.r);
      const c = Number(inp.dataset.c);
      sheets[activeSheet][r][c] = inp.value;
      notifyChange();
      updateStatus();
    });

    table.addEventListener("change", (e) => {
      if (readOnly) return;
      const sel = e.target.closest("select.sheet-cell-select");
      if (!sel) return;
      const r = Number(sel.dataset.r);
      const c = Number(sel.dataset.c);
      sheets[activeSheet][r][c] = sel.value;
      notifyChange();
      updateStatus();
    });

    table.addEventListener("paste", (e) => {
      if (readOnly) return;
      const inp = e.target.closest("input.sheet-cell-input");
      if (!inp) return;
      const clip = (e.clipboardData || window.clipboardData)?.getData("text/plain");
      if (!clip) return;
      // 仅在多行或多列时接管粘贴；单个值走浏览器原生输入框粘贴体验更自然
      if (clip.includes("\t") || clip.includes("\n")) {
        e.preventDefault();
        const parsed = parseClipboardTSV(clip);
        if (parsed.length > 0) {
          applyPasteAt(Number(inp.dataset.r), Number(inp.dataset.c), parsed);
        }
      }
    });

    table.addEventListener("keydown", (e) => {
      const ctrl = e.target.closest(".sheet-cell-input");
      if (!ctrl || isComposing) return;
      const r = Number(ctrl.dataset.r);
      const c = Number(ctrl.dataset.c);
      const curMat = sheets[activeSheet];
      const maxR = curMat.length - 1;
      const maxC = (curMat[0] ? curMat[0].length : 1) - 1;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !readOnly) {
        if (undoStack.length > 0) {
          e.preventDefault();
          const snap = undoStack.pop();
          sheets = snap.sheets;
          rowMeta = snap.rowMeta || {};
          sheetNames = Object.keys(sheets);
          activeSheet = snap.activeSheet;
          notifyChange();
          render();
        }
        return;
      }

      if (ctrl.tagName !== "INPUT") return;

      if (e.key === "Enter") {
        e.preventDefault();
        const nextR = e.shiftKey ? Math.max(0, r - 1) : r + 1;
        if (nextR > maxR && !readOnly) {
          pushUndo();
          curMat.push(makeBlankDataRow(maxC + 1));
          (rowMeta[activeSheet] || (rowMeta[activeSheet] = [])).push(null);
          notifyChange();
          render();
        }
        focusCell(Math.min(nextR, curMat.length - 1), c);
      } else if (e.key === "ArrowDown" && r < maxR) {
        e.preventDefault();
        focusCell(r + 1, c);
      } else if (e.key === "ArrowUp" && r > 0) {
        e.preventDefault();
        focusCell(r - 1, c);
      }
    });
  };

  render();

  return {
    getSheets: getCleanSheets,
    getRowMeta: getCleanRowMeta,
    isDirty: () => dirty,
    setSheets(newSheets, newMeta) {
      pushUndo();
      sheets = {};
      rowMeta = {};
      Object.keys(newSheets || {}).forEach((k) => {
        sheets[k] = normalizeMatrix(newSheets[k], 2, 2);
        const dataLen = Math.max(0, sheets[k].length - 1);
        const src = newMeta && Array.isArray(newMeta[k]) ? newMeta[k] : [];
        rowMeta[k] = Array.from({ length: dataLen }, (_, i) => (src[i] ? { ...src[i] } : null));
      });
      sheetNames = Object.keys(sheets);
      activeSheet = sheetNames[0] || "Sheet1";
      selRow = 1;
      selCol = 0;
      dirty = false;
      render();
    },
  };
}
