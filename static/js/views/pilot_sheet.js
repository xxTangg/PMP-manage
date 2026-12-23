/**
 * 轻量 3 分表底表工作区（参照原型 v3.3 点击即填手感 + 文章 5 层分治架构）
 * - 01 立项与合同盘（6 列，项目主数据池）
 * - 02 进度与卡点打卡（6 列，一线高频周更）
 * - 03 成本与回款台账（7 列，跨年度投入与回款流水）
 * 三张表均 100% 铺满一屏无横向滚动，共享同一内存态，保存时自动合成标准 14 列与进度数据原子入库，
 * 100% 向下兼容既有 14 列 Excel 导入/导出与四层血缘引擎。
 */

import { api, confirmAction, esc, toast } from "../api.js?v=5.3.0";

const DEFAULT_STATUSES = ["执行中", "待验收", "已验收未结清", "已结项", "无合同先实施"];
const DEFAULT_PROGRESS_BY_STATUS = {
  "已结项": 100,
  "已验收未结清": 95,
  "待验收": 85,
  "执行中": 50,
  "无合同先实施": 35,
};

const TAB_META = {
  base: {
    view: "sheet_base",
    num: "01",
    title: "立项与合同盘",
    desc: "维护项目基础底盘（项目、甲方、负责人、合同额、目标预算、计划完工日）；此处改名或新增会自动联动到进度表与成本表。",
  },
  progress: {
    view: "sheet_progress",
    num: "02",
    title: "进度与卡点打卡",
    desc: "一线每周只需更新阶段、进度%、卡点备注和过会标记；标为「需拍板 / 需协调」或超期将自动进入驾驶舱待决策专区。",
  },
  finance: {
    view: "sheet_finance",
    num: "03",
    title: "成本与回款台账",
    desc: "按项目与年度填报人工、外协、采购、回款及预计还要花；跨年同名行合同额自动去重，留空代表未填报（与 0 严格区分）。",
  },
};

let uidSeq = 1;
const nextUid = () => `u_${uidSeq++}`;

let sharedStore = null;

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

function parseMeetingTag(rawNote) {
  const txt = String(rawNote || "").trim();
  let tag = "";
  if (/[\[【]需拍板[\]】]/.test(txt)) {
    tag = "需拍板";
  } else if (/[\[【]需协调[\]】]/.test(txt)) {
    tag = "需协调";
  } else if (txt.includes("需拍板")) {
    tag = "需拍板";
  } else if (txt.includes("需协调")) {
    tag = "需协调";
  }
  const cleanNote = txt
    .replace(/[\[【](?:需拍板|需协调)[\]】]\s*/g, "")
    .trim();
  return { tag, cleanNote };
}

function composeNoteWithTag(cleanNote, tag) {
  const base = String(cleanNote || "").replace(/[\[【](?:需拍板|需协调)[\]】]\s*/g, "").trim();
  if (!tag) return base;
  return base ? `[${tag}] ${base}` : `[${tag}]`;
}

function calcCountdownBadge(plannedEndDate, status) {
  if (status === "已结项") {
    return { text: "已结项", cls: "is-ok" };
  }
  if (status === "已验收未结清") {
    return { text: "已验收", cls: "is-info" };
  }
  const raw = String(plannedEndDate || "").trim();
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return { text: "未设日期", cls: "is-muted" };
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${raw}T00:00:00`);
  if (Number.isNaN(target.getTime())) {
    return { text: "日期无效", cls: "is-muted" };
  }
  const diffDays = Math.round((target.getTime() - today.getTime()) / 86400000);
  if (diffDays < 0) {
    return { text: `超期 ${Math.abs(diffDays)} 天`, cls: "is-danger" };
  }
  if (diffDays <= 30) {
    return { text: `剩 ${diffDays} 天`, cls: "is-warn" };
  }
  return { text: `剩 ${diffDays} 天`, cls: "is-ok" };
}

function toNumOrZero(val) {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function fmtSum(n) {
  const v = Math.round(n * 100) / 100;
  return Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/\.?0+$/, "");
}

function buildStoreFromGridData(gridData) {
  const sheetName = gridData.sheet_name || "项目盘账表";
  const allRows = (gridData.sheets && gridData.sheets[sheetName]) || gridData.rows || [];
  const headers = allRows[0] || [];
  const dataRows = allRows.slice(1);
  const rowMeta = Array.isArray(gridData.row_meta) ? gridData.row_meta : [];
  const progressMap = gridData.progress_by_project || {};

  const projects = [];
  const projByKey = new Map();
  const ledgers = [];

  dataRows.forEach((row, idx) => {
    const cells = Array.isArray(row) ? row : [];
    const name = String(cells[0] ?? "").trim();
    const meta = rowMeta[idx] && typeof rowMeta[idx] === "object" ? rowMeta[idx] : null;
    const pid = meta && meta.project_id != null ? Number(meta.project_id) : null;

    // 跳过后端空占位行
    const hasAnyValue = cells.some((v, ci) => ci !== 5 && ci !== 10 && String(v ?? "").trim() !== "");
    if (!name && !hasAnyValue) return;

    const pKey = pid != null ? `pid:${pid}` : `name:${name || idx}`;
    let proj = projByKey.get(pKey);
    if (!proj) {
      const { tag, cleanNote } = parseMeetingTag(cells[13]);
      const rawProg = pid != null ? progressMap[String(pid)] : null;
      const status = String(cells[10] ?? "").trim() || "执行中";
      proj = {
        uid: nextUid(),
        project_id: pid,
        name,
        customer_name: String(cells[1] ?? "").trim(),
        owner: String(cells[2] ?? "").trim(),
        contract_wan: String(cells[3] ?? "").trim(),
        target_cost_wan: String(cells[4] ?? "").trim(),
        pilot_status: status,
        etc_wan: String(cells[11] ?? "").trim(),
        planned_end_date: String(cells[12] ?? "").trim(),
        clean_note: cleanNote,
        meeting_tag: tag,
        progress_pct: rawProg != null ? String(rawProg) : "",
      };
      projByKey.set(pKey, proj);
      projects.push(proj);
    } else {
      // 多年度行补充最新非空收口字段
      if (String(cells[11] ?? "").trim() !== "") proj.etc_wan = String(cells[11]).trim();
      if (String(cells[12] ?? "").trim() !== "") proj.planned_end_date = String(cells[12]).trim();
      if (String(cells[13] ?? "").trim() !== "") {
        const { tag, cleanNote } = parseMeetingTag(cells[13]);
        proj.clean_note = cleanNote;
        proj.meeting_tag = tag;
      }
      if (String(cells[10] ?? "").trim() !== "") proj.pilot_status = String(cells[10]).trim();
    }

    ledgers.push({
      uid: nextUid(),
      project_uid: proj.uid,
      fiscal_year: String(cells[5] ?? "").trim(),
      labor_wan: String(cells[6] ?? "").trim(),
      subcontract_wan: String(cells[7] ?? "").trim(),
      procurement_wan: String(cells[8] ?? "").trim(),
      received_wan: String(cells[9] ?? "").trim(),
    });
  });

  return {
    sheetName,
    headers,
    projects,
    ledgers,
    ownerOptions: Array.isArray(gridData.owner_options) ? gridData.owner_options : [],
    statusOptions: Array.isArray(gridData.status_options) && gridData.status_options.length ? gridData.status_options : DEFAULT_STATUSES,
    yearOptions: Array.isArray(gridData.year_options) ? gridData.year_options : [String(new Date().getFullYear())],
    dirty: false,
  };
}

function serializeStoreToPayload(store) {
  const rows = [store.headers.length >= 14 ? store.headers : [
    "项目名称", "客户/甲方", "负责人", "合同金额(万)", "目标成本/预算(万)",
    "统计年度", "本年人工(万)", "本年外协(万)", "本年采购及其他(万)", "本年回款(万)",
    "当前状态", "预计还要花(万)", "计划完工/验收日", "卡点/备注",
  ]];
  const rowMeta = [];
  const progressUpdates = {};
  const projMap = new Map(store.projects.map((p) => [p.uid, p]));

  // 按项目分组流水，确保每个有效项目至少输出 1 行
  const ledgersByProj = new Map();
  store.ledgers.forEach((lg) => {
    if (!projMap.has(lg.project_uid)) return;
    if (!ledgersByProj.has(lg.project_uid)) ledgersByProj.set(lg.project_uid, []);
    ledgersByProj.get(lg.project_uid).push(lg);
  });

  const curYear = String(new Date().getFullYear());
  store.projects.forEach((p) => {
    const cleanName = String(p.name || "").trim();
    if (!cleanName) return;
    if (String(p.progress_pct ?? "").trim() !== "") {
      progressUpdates[cleanName] = Number(p.progress_pct);
    } else {
      progressUpdates[cleanName] = null;
    }

    const fullNote = composeNoteWithTag(p.clean_note, p.meeting_tag);
    const pLedgers = ledgersByProj.get(p.uid);
    const lines = pLedgers && pLedgers.length
      ? pLedgers
      : [{ fiscal_year: curYear, labor_wan: "", subcontract_wan: "", procurement_wan: "", received_wan: "" }];

    // 找出最新年度行用于承载 etc_wan 与 note
    let latestIdx = lines.length - 1;
    let bestYr = -1;
    lines.forEach((ln, i) => {
      const y = /^\d{4}$/.test(String(ln.fiscal_year || "").trim()) ? Number(ln.fiscal_year) : 0;
      if (y >= bestYr) {
        bestYr = y;
        latestIdx = i;
      }
    });

    lines.forEach((ln, i) => {
      const isLatest = i === latestIdx;
      rows.push([
        cleanName,
        String(p.customer_name || "").trim(),
        String(p.owner || "").trim(),
        String(p.contract_wan ?? "").trim(),
        String(p.target_cost_wan ?? "").trim(),
        String(ln.fiscal_year ?? "").trim(),
        String(ln.labor_wan ?? "").trim(),
        String(ln.subcontract_wan ?? "").trim(),
        String(ln.procurement_wan ?? "").trim(),
        String(ln.received_wan ?? "").trim(),
        p.pilot_status || "执行中",
        isLatest ? String(p.etc_wan ?? "").trim() : "",
        String(p.planned_end_date || "").trim(),
        isLatest ? fullNote : "",
      ]);
      rowMeta.push(p.project_id != null ? { project_id: p.project_id, fiscal_year: ln.fiscal_year || "ALL" } : null);
    });
  });

  return {
    sheets: { [store.sheetName]: rows },
    row_meta: rowMeta,
    progress_updates: progressUpdates,
  };
}

export async function renderPilotSheet(switchView, activeTab = "base", { forceReload = false } = {}) {
  const container = document.getElementById("view-pilot_sheet");
  if (!container) return;

  const tabKey = TAB_META[activeTab] ? activeTab : "base";

  if (!sharedStore || forceReload) {
    container.innerHTML = `<div class="empty-state" style="padding:36px;">正在载入敏捷分表台账...</div>`;
    const gridData = await api("/api/pilot/grid");
    sharedStore = buildStoreFromGridData(gridData);
  }

  const draw = () => {
    const store = sharedStore;
    const meta = TAB_META[tabKey];
    const ownerDlId = "v6-dl-owners";
    const yearDlId = "v6-dl-years";
    const ownerSet = new Set(store.ownerOptions);
    store.projects.forEach((p) => { if (p.owner) ownerSet.add(p.owner); });
    const allOwners = Array.from(ownerSet).sort();

    // 汇总 KPI 条
    const totalProjects = store.projects.filter((p) => p.name.trim()).length;
    const totalContract = store.projects.reduce((s, p) => s + toNumOrZero(p.contract_wan), 0);
    const totalBudget = store.projects.reduce((s, p) => s + toNumOrZero(p.target_cost_wan), 0);
    const totalCost = store.ledgers.reduce(
      (s, l) => s + toNumOrZero(l.labor_wan) + toNumOrZero(l.subcontract_wan) + toNumOrZero(l.procurement_wan),
      0
    );
    const totalRecv = store.ledgers.reduce((s, l) => s + toNumOrZero(l.received_wan), 0);
    const markedCount = store.projects.filter((p) => p.meeting_tag).length;

    const summaryBarHtml =
      tabKey === "base"
        ? `
          <div class="v6-sheet-summary">
            <span>在盘项目 <strong>${totalProjects}</strong> 个</span>
            <span>合同总盘子 <strong>${fmtSum(totalContract)}</strong> 万</span>
            <span>目标总预算 <strong>${fmtSum(totalBudget)}</strong> 万</span>
          </div>
        `
        : tabKey === "progress"
          ? `
            <div class="v6-sheet-summary">
              <span>在盘项目 <strong>${totalProjects}</strong> 个</span>
              <span>标记需拍板/协调 <strong>${markedCount}</strong> 项</span>
              <span>提示：改完直接点「保存并算账」，驾驶舱自动刷新</span>
            </div>
          `
          : `
            <div class="v6-sheet-summary">
              <span>年度流水 <strong>${store.ledgers.length}</strong> 行</span>
              <span>累计已投入 <strong>${fmtSum(totalCost)}</strong> 万</span>
              <span>累计已回款 <strong>${fmtSum(totalRecv)}</strong> 万</span>
              <span>净垫资 <strong>${fmtSum(totalCost - totalRecv)}</strong> 万</span>
            </div>
          `;

    let tableBodyHtml = "";
    if (tabKey === "base") {
      tableBodyHtml = `
        <table class="v6-clean-table">
          <colgroup>
            <col style="width:42px;" />
            <col style="width:24%;" />
            <col style="width:21%;" />
            <col style="width:12%;" />
            <col style="width:12%;" />
            <col style="width:12%;" />
            <col style="width:14%;" />
            <col style="width:52px;" />
          </colgroup>
          <thead>
            <tr>
              <th class="c-center">#</th>
              <th>项目名称 <span class="v6-req">*</span></th>
              <th>客户 / 甲方</th>
              <th>负责人（下拉）</th>
              <th class="c-num">合同金额(万)</th>
              <th class="c-num">目标预算(万)</th>
              <th>计划完工 / 验收日</th>
              <th class="c-center">操作</th>
            </tr>
          </thead>
          <tbody>
            ${store.projects.length === 0 ? `
              <tr><td colspan="8" class="v6-empty-td">暂无项目，点击右上角「+ 新建项目」或「重置演示样板」开始。</td></tr>
            ` : store.projects.map((p, idx) => `
              <tr data-proj-uid="${p.uid}">
                <td class="c-center v6-rownum">${idx + 1}</td>
                <td><input type="text" class="v6-cell-inp" data-pfield="name" value="${esc(p.name)}" placeholder="输入项目名称" title="${esc(p.name)}" /></td>
                <td><input type="text" class="v6-cell-inp" data-pfield="customer_name" value="${esc(p.customer_name)}" placeholder="如 华东能源集团" title="${esc(p.customer_name)}" /></td>
                <td><input type="text" class="v6-cell-inp" data-pfield="owner" list="${ownerDlId}" value="${esc(p.owner)}" placeholder="选或填负责人" /></td>
                <td><input type="number" step="0.01" class="v6-cell-inp c-num" data-pfield="contract_wan" value="${esc(p.contract_wan)}" placeholder="留空无合同" /></td>
                <td><input type="number" step="0.01" class="v6-cell-inp c-num" data-pfield="target_cost_wan" value="${esc(p.target_cost_wan)}" placeholder="预算" /></td>
                <td><input type="date" class="v6-cell-inp" data-pfield="planned_end_date" value="${esc(p.planned_end_date)}" /></td>
                <td class="c-center">
                  <button type="button" class="v6-row-del-btn" data-del-proj="${p.uid}" title="删除该项目及其流水">✕</button>
                </td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      `;
    } else if (tabKey === "progress") {
      tableBodyHtml = `
        <table class="v6-clean-table">
          <colgroup>
            <col style="width:42px;" />
            <col style="width:23%;" />
            <col style="width:13%;" />
            <col style="width:15%;" />
            <col style="width:12%;" />
            <col style="width:24%;" />
            <col style="width:12%;" />
          </colgroup>
          <thead>
            <tr>
              <th class="c-center">#</th>
              <th>项目名称 / 负责人</th>
              <th>当前阶段（锁定）</th>
              <th>当前进度 (%)</th>
              <th>验收倒计时</th>
              <th>卡点 / 风险备注</th>
              <th>过会标记</th>
            </tr>
          </thead>
          <tbody>
            ${store.projects.length === 0 ? `
              <tr><td colspan="7" class="v6-empty-td">请先在「01 立项与合同盘」新建项目。</td></tr>
            ` : store.projects.map((p, idx) => {
              const cd = calcCountdownBadge(p.planned_end_date, p.pilot_status);
              const dispProg = p.progress_pct !== "" ? Number(p.progress_pct) : (DEFAULT_PROGRESS_BY_STATUS[p.pilot_status] ?? 50);
              const safeProg = Math.max(0, Math.min(100, Number.isFinite(dispProg) ? dispProg : 50));
              return `
                <tr data-proj-uid="${p.uid}">
                  <td class="c-center v6-rownum">${idx + 1}</td>
                  <td>
                    <div class="v6-cell-proj-title">${esc(p.name || "未命名项目")}</div>
                    <div class="v6-cell-proj-sub">${esc(p.owner || "待指定")}${p.planned_end_date ? ` · 计划 ${esc(p.planned_end_date)}` : ""}</div>
                  </td>
                  <td>
                    <select class="v6-cell-inp v6-cell-sel" data-pfield="pilot_status">
                      ${store.statusOptions.map((st) => `<option value="${esc(st)}" ${st === p.pilot_status ? "selected" : ""}>${esc(st)}</option>`).join("")}
                    </select>
                  </td>
                  <td>
                    <div class="v6-prog-editor">
                      <input type="number" min="0" max="100" step="5" class="v6-cell-inp c-num v6-prog-inp" data-pfield="progress_pct" value="${esc(p.progress_pct)}" placeholder="${safeProg}" />
                      <div class="v6-mini-bar"><div class="v6-mini-bar-fill" style="width:${safeProg}%;"></div></div>
                    </div>
                  </td>
                  <td><span class="v6-cd-badge ${cd.cls}">${esc(cd.text)}</span></td>
                  <td><input type="text" class="v6-cell-inp" data-pfield="clean_note" value="${esc(p.clean_note)}" placeholder="填写验收、回款或交付卡点..." title="${esc(p.clean_note)}" /></td>
                  <td>
                    <select class="v6-cell-inp v6-cell-sel ${p.meeting_tag ? "is-tagged" : ""}" data-pfield="meeting_tag">
                      <option value="" ${!p.meeting_tag ? "selected" : ""}>无</option>
                      <option value="需拍板" ${p.meeting_tag === "需拍板" ? "selected" : ""}>🔴 需拍板</option>
                      <option value="需协调" ${p.meeting_tag === "需协调" ? "selected" : ""}>🔵 需协调</option>
                    </select>
                  </td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
      `;
    } else {
      const projMap = new Map(store.projects.map((p) => [p.uid, p]));
      tableBodyHtml = `
        <table class="v6-clean-table">
          <colgroup>
            <col style="width:42px;" />
            <col style="width:24%;" />
            <col style="width:10%;" />
            <col style="width:12%;" />
            <col style="width:12%;" />
            <col style="width:13%;" />
            <col style="width:12%;" />
            <col style="width:12%;" />
            <col style="width:48px;" />
          </colgroup>
          <thead>
            <tr>
              <th class="c-center">#</th>
              <th>项目名称（主数据下拉）</th>
              <th>统计年度</th>
              <th class="c-num">本年人工(万)</th>
              <th class="c-num">本年外协(万)</th>
              <th class="c-num">采购及其他(万)</th>
              <th class="c-num">本年回款(万)</th>
              <th class="c-num">预计还要花(万)</th>
              <th class="c-center">操作</th>
            </tr>
          </thead>
          <tbody>
            ${store.ledgers.length === 0 ? `
              <tr><td colspan="9" class="v6-empty-td">暂无年度流水，点击右上角「+ 新增年度流水行」录入。</td></tr>
            ` : store.ledgers.map((lg, idx) => {
              const linkedProj = projMap.get(lg.project_uid);
              return `
                <tr data-ledger-uid="${lg.uid}">
                  <td class="c-center v6-rownum">${idx + 1}</td>
                  <td>
                    <select class="v6-cell-inp v6-cell-sel" data-lfield="project_uid">
                      ${store.projects.map((p) => `<option value="${p.uid}" ${p.uid === lg.project_uid ? "selected" : ""}>${esc(p.name || "未命名项目")}</option>`).join("")}
                    </select>
                  </td>
                  <td><input type="text" class="v6-cell-inp c-center" data-lfield="fiscal_year" list="${yearDlId}" value="${esc(lg.fiscal_year)}" placeholder="留空累计" /></td>
                  <td><input type="number" step="0.01" class="v6-cell-inp c-num" data-lfield="labor_wan" value="${esc(lg.labor_wan)}" placeholder="留空未报" /></td>
                  <td><input type="number" step="0.01" class="v6-cell-inp c-num" data-lfield="subcontract_wan" value="${esc(lg.subcontract_wan)}" placeholder="0" /></td>
                  <td><input type="number" step="0.01" class="v6-cell-inp c-num" data-lfield="procurement_wan" value="${esc(lg.procurement_wan)}" placeholder="0" /></td>
                  <td><input type="number" step="0.01" class="v6-cell-inp c-num" data-lfield="received_wan" value="${esc(lg.received_wan)}" placeholder="0" /></td>
                  <td><input type="number" step="0.01" class="v6-cell-inp c-num" data-proj-etc="${linkedProj ? linkedProj.uid : ""}" value="${esc(linkedProj ? linkedProj.etc_wan : "")}" placeholder="后续投入" /></td>
                  <td class="c-center">
                    <button type="button" class="v6-row-del-btn" data-del-ledger="${lg.uid}" title="删除此年度流水行">✕</button>
                  </td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
      `;
    }

    container.innerHTML = `
      <datalist id="${ownerDlId}">${allOwners.map((o) => `<option value="${esc(o)}"></option>`).join("")}</datalist>
      <datalist id="${yearDlId}">${store.yearOptions.map((y) => `<option value="${esc(y)}"></option>`).join("")}</datalist>

      <div class="v6-sheet-top">
        <div class="v6-sheet-tabs" role="tablist" aria-label="分表切换">
          ${Object.entries(TAB_META).map(([k, info]) => `
            <button type="button" class="v6-sheet-tab ${k === tabKey ? "active" : ""}" data-switch-sub="${info.view}">
              <span class="v6-sheet-tab-num">${info.num}</span>${info.title}
            </button>
          `).join("")}
        </div>
        <div class="v6-sheet-actions">
          ${store.dirty ? `<span class="v6-dirty-dot">● 有未保存修改</span>` : ""}
          <button type="button" class="btn btn-primary btn-sm" id="btn-v6-save">保存并算账</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-v6-upload">上传 Excel</button>
          <input type="file" id="pilot-file-input" accept=".xlsx,.csv" style="display:none;" />
          <a class="btn btn-secondary btn-sm" href="/api/pilot/template?include_sample=false" download="项目盘账表_14列空白模板.xlsx">下载模板</a>
          <details class="pilot-more-menu" id="pilot-more-menu">
            <summary class="btn btn-ghost btn-sm">更多 ▾</summary>
            <div class="pilot-more-dropdown">
              <a class="pilot-more-item" href="/api/pilot/template?include_sample=true" download="项目盘账表_14列样板.xlsx">下载含样板模板 (.xlsx)</a>
              <button type="button" class="pilot-more-item" id="btn-v6-reload">放弃修改并重新读取</button>
              <button type="button" class="pilot-more-item is-danger" id="btn-pilot-reset-demo">重置演示样板（清空重来）</button>
            </div>
          </details>
        </div>
      </div>

      <div class="v6-sheet-card">
        <div class="v6-sheet-card-head">
          <div>
            <div class="v6-sheet-card-title">${meta.num} · ${meta.title}</div>
            <div class="v6-sheet-card-desc">${meta.desc}</div>
          </div>
          <div class="v6-sheet-card-tools">
            ${tabKey === "base" ? `<button type="button" class="btn btn-primary btn-sm" id="btn-v6-add-proj">+ 新建项目</button>` : ""}
            ${tabKey === "finance" ? `<button type="button" class="btn btn-primary btn-sm" id="btn-v6-add-ledger">+ 新增年度流水行</button>` : ""}
          </div>
        </div>

        ${summaryBarHtml}

        <div class="v6-clean-table-wrap">
          ${tableBodyHtml}
        </div>
      </div>
    `;

    // 分表顶部切换（与左侧导航同步，不丢未保存状态）
    container.querySelectorAll("[data-switch-sub]").forEach((btn) => {
      btn.addEventListener("click", () => {
        switchView(btn.dataset.switchSub);
      });
    });

    // 新增项目
    container.querySelector("#btn-v6-add-proj")?.addEventListener("click", () => {
      const pUid = nextUid();
      const newProj = {
        uid: pUid,
        project_id: null,
        name: "",
        customer_name: "",
        owner: "",
        contract_wan: "",
        target_cost_wan: "",
        pilot_status: "执行中",
        etc_wan: "",
        planned_end_date: "",
        clean_note: "",
        meeting_tag: "",
        progress_pct: "",
      };
      store.projects.push(newProj);
      store.ledgers.push({
        uid: nextUid(),
        project_uid: pUid,
        fiscal_year: String(new Date().getFullYear()),
        labor_wan: "",
        subcontract_wan: "",
        procurement_wan: "",
        received_wan: "",
      });
      store.dirty = true;
      draw();
      const lastInp = container.querySelector(`tr[data-proj-uid="${pUid}"] input[data-pfield="name"]`);
      lastInp?.focus();
    });

    // 新增年度流水行
    container.querySelector("#btn-v6-add-ledger")?.addEventListener("click", () => {
      if (!store.projects.length) {
        toast("请先在「01 立项与合同盘」至少建立一个项目", "err");
        return;
      }
      store.ledgers.push({
        uid: nextUid(),
        project_uid: store.projects[0].uid,
        fiscal_year: String(new Date().getFullYear()),
        labor_wan: "",
        subcontract_wan: "",
        procurement_wan: "",
        received_wan: "",
      });
      store.dirty = true;
      draw();
    });

    // 删除项目
    container.querySelectorAll("[data-del-proj]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const uid = btn.dataset.delProj;
        store.projects = store.projects.filter((p) => p.uid !== uid);
        store.ledgers = store.ledgers.filter((l) => l.project_uid !== uid);
        store.dirty = true;
        draw();
      });
    });

    // 删除流水行
    container.querySelectorAll("[data-del-ledger]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const uid = btn.dataset.delLedger;
        store.ledgers = store.ledgers.filter((l) => l.uid !== uid);
        store.dirty = true;
        draw();
      });
    });

    // 绑定项目级字段输入
    container.querySelectorAll("[data-pfield]").forEach((el) => {
      const tr = el.closest("tr[data-proj-uid]");
      const pUid = tr?.dataset.projUid;
      const field = el.dataset.pfield;
      const proj = store.projects.find((p) => p.uid === pUid);
      if (!proj || !field) return;

      const handler = () => {
        proj[field] = el.value;
        store.dirty = true;
        if (field === "pilot_status" || field === "meeting_tag" || field === "progress_pct") {
          draw();
        } else {
          const dirtyEl = container.querySelector(".v6-dirty-dot");
          if (!dirtyEl) {
            const actions = container.querySelector(".v6-sheet-actions");
            if (actions) {
              const span = document.createElement("span");
              span.className = "v6-dirty-dot";
              span.textContent = "● 有未保存修改";
              actions.prepend(span);
            }
          }
        }
      };
      el.addEventListener(el.tagName === "SELECT" || el.type === "date" ? "change" : "input", handler);
    });

    // 绑定流水行字段输入
    container.querySelectorAll("[data-lfield]").forEach((el) => {
      const tr = el.closest("tr[data-ledger-uid]");
      const lUid = tr?.dataset.ledgerUid;
      const field = el.dataset.lfield;
      const lg = store.ledgers.find((l) => l.uid === lUid);
      if (!lg || !field) return;
      el.addEventListener(el.tagName === "SELECT" ? "change" : "input", () => {
        lg[field] = el.value;
        store.dirty = true;
        if (field === "project_uid") draw();
      });
    });

    // 绑定表 03 的「预计还要花(万)」回写到对应项目
    container.querySelectorAll("[data-proj-etc]").forEach((el) => {
      const pUid = el.dataset.projEtc;
      const proj = store.projects.find((p) => p.uid === pUid);
      if (!proj) return;
      el.addEventListener("input", () => {
        proj.etc_wan = el.value;
        store.dirty = true;
      });
    });

    // 保存并算账
    const saveBtn = container.querySelector("#btn-v6-save");
    saveBtn?.addEventListener("click", async () => {
      saveBtn.disabled = true;
      saveBtn.textContent = "正在算账...";
      try {
        const payload = serializeStoreToPayload(store);
        const res = await api("/api/pilot/save-grid", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        sharedStore = null;
        const delTxt = res.deleted_count > 0 ? ` / 清理 ${res.deleted_count}` : "";
        toast(`已保存 ${res.total_saved || 0} 个项目（新增 ${res.created_count || 0} / 更新 ${res.updated_count || 0}${delTxt}），驾驶舱已刷新`, "ok");
        switchView("pilot_overview");
      } catch (err) {
        toast(err.message, "err");
        saveBtn.disabled = false;
        saveBtn.textContent = "保存并算账";
      }
    });

    // 上传 Excel
    const fileInput = container.querySelector("#pilot-file-input");
    const uploadBtn = container.querySelector("#btn-v6-upload");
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
      uploadBtn.textContent = "解析中...";
      try {
        const content_base64 = await fileToBase64(file);
        const res = await api("/api/pilot/upload", {
          method: "POST",
          body: JSON.stringify({ filename: file.name, content_base64 }),
        });
        sharedStore = null;
        toast(`已导入「${file.name}」，入库 ${res.total_saved || 0} 个项目`, "ok");
        switchView("pilot_overview");
      } catch (err) {
        toast(err.message, "err");
        uploadBtn.disabled = false;
        uploadBtn.textContent = "上传 Excel";
      }
    });

    // 放弃修改重新读取
    container.querySelector("#btn-v6-reload")?.addEventListener("click", () => {
      const menu = container.querySelector("#pilot-more-menu");
      if (menu) menu.open = false;
      renderPilotSheet(switchView, tabKey, { forceReload: true });
      toast("已重新加载数据库最新台账", "info");
    });

    // 重置演示样板
    container.querySelector("#btn-pilot-reset-demo")?.addEventListener("click", async () => {
      const menu = container.querySelector("#pilot-more-menu");
      if (menu) menu.open = false;
      const ok = await confirmAction({
        title: "确认重置为 6 个云安全跨年演示样板？",
        message: "此操作将清空当前所有已录入的盘账数据（不可恢复），并恢复为 2024–2026 跨年 6 个典型云安全演示样板。",
        confirmText: "确认清空并重置",
        danger: true,
      });
      if (!ok) return;
      try {
        await api("/api/pilot/reset-demo", { method: "POST", body: JSON.stringify({}) });
        sharedStore = null;
        toast("已重置为 6 个云安全跨年演示样板", "ok");
        switchView("pilot_overview");
      } catch (err) {
        toast(err.message, "err");
      }
    });
  };

  draw();
}
