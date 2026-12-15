/** 视图：数据中心（数据资产全景盘点 / 全表在线编表 / 批量导入 / 工时补录与归集） */

import { alertBadge, api, esc, getOperator, refreshProjectsCache, toast } from "../api.js?v=3.9.0-pmap";
import { invalidateAllCaches, state } from "../state.js?v=3.9.0-pmap";
import { mountSheetEditor } from "../sheet_editor.js?v=3.9.0-pmap";
import { renderTimesheetView } from "./timesheet.js?v=3.9.0-pmap";
import { renderGovernanceView } from "./governance.js?v=3.9.0-pmap";

const ROLE_LABELS = {
  project_summary: "项目经营总表",
  budget_cost: "成本预算与实际明细",
  cost_plan: "分期成本计划",
  revenue_ledger: "项目收入台账",
  process_settlement: "过程结算台账",
  labor_allocation: "人工分摊与工时核查",
  invoice_tracking: "发票流转台账",
  ledger: "收支/成本/回款流水",
  contracts: "合同与补充协议",
  milestones: "关键里程碑计划",
  payment_plan: "回款计划与实收",
  ignore: "忽略此工作表",
};

const contractRef = ["contract_no", "合同编号"];
const accounting = ["accounting_status", "入账状态"];
const ROLE_FIELDS = {
  contracts: [
    ["project_code", "项目编号"], ["project_name", "项目名称"], contractRef, ["contract_type", "合同类型"],
    ["title", "合同名称"], ["counterparty", "对方单位"], ["amount", "合同金额"],
    ["amount_excl_tax", "不含税金额"], ["signed_date", "签署日期"], ["effective_date", "生效日期"],
    ["status", "合同状态"], ["payment_terms_summary", "付款条件"], ["oa_ref", "外部单号"],
  ],
  project_summary: [
    ["bid_budget", "投标预算"], ["contract_amount_excl_tax", "不含税合同金额"],
    ["contract_signed_date", "合同签订日"], ["formal_initiation_date", "正式立项日期"], ["start_date", "开工日"],
    ["end_date", "计划完工日"], ["planned_months", "计划工期(月)"],
    ["project_code", "项目编号"], ["name", "项目名称"], ["customer_name", "甲方单位"],
    ["business_type", "业务类型"], ["branch", "分支机构"], ["project_manager", "项目经理"],
    ["contract_amount", "合同金额"], ["target_margin_rate", "目标毛利率(%)"], ["target_cost", "目标成本"],
    ["actual_cost", "累计实际成本"], ["etc_cost", "剩余完工成本(ETC)"],
    ["recognized_revenue", "累计确认收入"], ["received_amount", "累计回款"], ["cash_outflow", "累计现金支出"],
    ["planned_duration_days", "计划工期(天)"], ["actual_elapsed_days", "实际已耗工期(天)"],
    ["status", "项目状态"], ["data_as_of", "统计日期"], ["satisfaction_score", "客户满意度"],
  ],
  budget_cost: [
    ["period_plan_amount", "本期计划"], ["period_actual_amount", "本期实际"],
    ["cumulative_actual_amount", "累计实际"],
    ["project_code", "项目编号"], ["project_name", "项目名称"],
    ["category", "成本科目"], ["budget_amount", "目标预算"], ["actual_amount", "实际成本"], accounting, contractRef, ["occurred_date", "发生日期"],
  ],
  cost_plan: [
    ["category", "成本科目"], ["target_cost", "目标成本"],
    ["project_code", "项目编号"], ["project_name", "项目名称"],
  ],
  revenue_ledger: [
    ["stage", "阶段/里程碑"], ["recognition_method", "确收方式"],
    ["contract_item_amount", "合同该项金额"], ["period_recognized", "本期应确认"],
    ["cumulative_recognized", "累计已确认"], ["recognition_pct", "确认进度"],
    ["remark", "备注"], accounting, contractRef,
    ["project_code", "项目编号"], ["project_name", "项目名称"],
  ],
  process_settlement: [
    ["stage_name", "结算阶段"], ["settlement_period", "结算期间"],
    ["submitted_amount", "申报结算金额"], ["approved_amount", "审核确认金额"],
    ["deducted_amount", "审减金额"], ["settlement_date", "结算日期"],
    ["remark", "备注"],
    ["project_code", "项目编号"], ["project_name", "项目名称"],
  ],
  labor_allocation: [
    ["project_code", "项目编号"], ["project_name", "项目名称"], ["employee_name", "人员姓名"],
    ["role_name", "岗位"], ["staff_type", "用工类型"], ["allocation_month", "分摊年月"],
    ["fill_date", "填报日期"], ["work_content", "工作内容"], ["hours", "投入工时"],
    ["person_days", "投入人天"], ["monthly_labor_cost", "月人工成本"], ["allocation_ratio_pct", "分摊比例"],
    ["allocated_amount", "分摊金额"], ["dual_signed", "双签状态"], ["submission_date", "报送日期"],
  ],
  ledger: [
    ["project_code", "项目编号"], ["project_name", "项目名称"], ["entry_type", "台账类型"],
    ["category", "科目"], ["amount", "金额"], ["occurred_date", "发生日期"],
    ["service_period", "业务归属期"], ["reconciliation_status", "核销状态"],
    ["payment_milestone", "对应回款节点"], ["description", "摘要"], accounting, contractRef,
  ],
  invoice_tracking: [
    ["project_code", "项目编号"], ["project_name", "项目名称"], ["invoice_no", "发票号"],
    ["payment_milestone", "对应回款节点"], ["invoice_date", "开票日期"], ["amount", "开票金额"],
    ["customer_recipient", "客户接收人"], ["customer_flow_status", "客户流转状态"],
    ["follow_up_owner", "跟进人"], ["status_updated_at", "状态更新日期"], ["note", "备注"],
  ],
  milestones: [
    ["stage", "阶段"], ["task_name", "任务名称"], ["owner", "责任人"],
    ["planned_start", "计划开始日"], ["actual_start", "实际开始日"],
    ["planned_days", "计划工期(天)"], ["progress_pct", "完成进度(%)"],
    ["planned_person_days", "计划人天"], ["is_final_acceptance", "是否终验"],
    ["project_code", "项目编号"], ["project_name", "项目名称"], ["name", "里程碑名称"],
    ["planned_end", "计划完成日"], ["actual_end", "实际完成日"], ["status", "状态"], ["is_key", "是否关键"],
  ],
  payment_plan: [
    ["invoiced_amount", "含税开票金额"], ["invoice_date", "开票日期"],
    ["payment_status", "回款状态"], ["overdue_reason", "逾期说明"],
    ["collection_measures", "措施"], ["payment_condition", "付款条件"], ["precondition_milestone", "前置里程碑"],
    contractRef, accounting,
    ["project_code", "项目编号"], ["project_name", "项目名称"], ["name", "回款节点"],
    ["planned_date", "计划回款日"], ["amount", "计划回款金额"],
    ["received_amount", "实际回款金额"], ["received_date", "实际回款日"],
  ],
};

const SUPPORTED_UPLOAD_SHEETS = [
  ["项目经营总表", "附件 4 · 基础主档、合同额、目标毛利与总控指标"],
  ["成本预算与实际", "附件 5/13 · 分科目预算基线与实际成本"],
  ["分期成本计划", "附件 8 · 按月/按期成本预算计划"],
  ["关键里程碑计划", "附件 6/11 · 里程碑计划日期与进度台账"],
  ["回款计划与实收", "附件 15 · 回款节点、计划日与实收"],
  ["合同与补充协议", "主合同、补充协议与分包合同清单"],
  ["人工成本分摊", "附件 9/12 · 人员分摊、工时与双签状态"],
  ["发票流转台账", "开票记录与客户财务审批流转卡点"],
  ["过程结算台账", "附件 16 · 阶段申报、审定与审减金额"],
  ["项目收入台账", "附件 14 · 阶段确认收入进度与金额"],
  ["收支明细流水", "逐笔实际成本、现金支出、回款与借款流水"],
];

let inputMode = "overview"; // overview(数据全景) | grid(在线粘贴/编辑) | upload(上传.xlsx) | timesheet(工时)
let overviewProjectId = null; // null 表示全公司总览
let onlineGridSheets = null;
let onlineGridFilename = "";
let onlineEditorHandle = null;
let loadedTargetProjectId = null;
let loadedGridScope = "full";

let currentDraft = null;
let draftEditedSheets = {}; // { [sheetName]: any[][] } 仅记录用户在确认页原地修改过的 Sheet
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

async function loadProjectIntoGrid(pid, scope = "full") {
  const res = await api(`/api/imports/projects/${pid}/grid?scope=${scope}`);
  onlineGridSheets = res.sheets;
  onlineGridFilename = res.filename || "";
  loadedTargetProjectId = pid;
  loadedGridScope = scope;
  state.importTargetProject = { id: pid, project_code: res.project_code, name: res.project_name };
  return res;
}

async function ensureOnlineGridInitialized() {
  if (state.importTargetProject && (loadedTargetProjectId !== state.importTargetProject.id || !onlineGridSheets)) {
    try {
      await loadProjectIntoGrid(state.importTargetProject.id, loadedGridScope || "full");
      return;
    } catch (err) {
      toast("加载项目表格失败：" + err.message, "err");
    }
  }
  if (!onlineGridSheets) {
    try {
      const tpl = await api(`/api/imports/grid/template?include_sample=false&scope=full`);
      onlineGridSheets = tpl.sheets;
      onlineGridFilename = "";
      loadedGridScope = "full";
    } catch {
      onlineGridSheets = {
        "项目经营总表": [["项目编号", "项目名称", "甲方单位", "合同金额(元)", "目标成本(元)", "累计实际成本", "剩余完工成本(ETC)", "统计日期"], ["", "", "", "", "", "", "", ""]],
      };
    }
  }
}

function buildSingleProjectOverviewHtml(detail) {
  const p = detail.project;
  const m = detail.metrics || {};
  const bl = detail.current_baseline || {};
  const gaps = detail.data_gaps || [];
  const snapshots = detail.snapshots || [];
  const ledgers = (detail.ledgers || []).filter((x) => !x.is_voided);
  const costCatsCount = (m.cost_structure_variance || []).filter((x) => Number(x.budget || 0) > 0 || Number(x.actual || 0) > 0).length;
  const msCount = (bl.milestones || []).length;
  const payCount = ((m.receivable || {}).items || []).length;
  const contractsCount = (detail.contracts || []).length;
  const laborCount = (detail.labor_allocations || []).length;
  const invCount = (detail.invoices || []).length;
  const settProcCount = (detail.process_settlements || []).length;
  const tsCount = (detail.timesheets || []).length;

  const evList = detail.evidences || [];
  const chgList = detail.changes_and_risks || [];
  const clueList = detail.clues || [];
  const settObj = detail.settlement || {};
  const hasSettlementData = Boolean(
    settObj.final_settlement_amount > 0 || settObj.pre_acceptance_date || settObj.final_acceptance_date || (settObj.profit_variance_reasons || []).length
  );

  const layer1Cards = [
    {
      title: "项目经营总表",
      meta: "附件 4 · 主档、合同额、目标毛利、ETC",
      ready: Boolean(m.contract_amount > 0),
      countText: m.contract_amount > 0 ? `已建档 · 合同额 ${(m.contract_amount / 10000).toFixed(1)}万` : "待补基础指标",
      action: "grid",
      sheet: "项目经营总表",
    },
    {
      title: "成本预算与实际",
      meta: "附件 5/13 · 分科目预算与实际成本",
      ready: costCatsCount > 0,
      countText: costCatsCount > 0 ? `${costCatsCount} 个有效科目` : "暂未维护科目明细",
      action: "grid",
      sheet: "成本预算与实际",
    },
    {
      title: "关键里程碑计划",
      meta: "附件 6/11 · 里程碑计划与完成状态",
      ready: msCount > 0,
      countText: msCount > 0 ? `${msCount} 个里程碑` : "暂未设置里程碑",
      action: "grid",
      sheet: "关键里程碑计划",
    },
    {
      title: "回款计划与实收",
      meta: "附件 15 · 合同付款节点与到账核销",
      ready: payCount > 0,
      countText: payCount > 0 ? `${payCount} 个回款节点` : "暂未配置回款计划",
      action: "grid",
      sheet: "回款计划与实收",
    },
    {
      title: "合同与补充协议",
      meta: "多合同拆分与分包合同清单",
      ready: contractsCount > 0,
      countText: contractsCount > 0 ? `${contractsCount} 份合同记录` : "未单独导入合同清单",
      action: "grid",
      sheet: "合同与补充协议",
    },
    {
      title: "人工成本分摊（附件 9）",
      meta: "人员分摊比例、工时与双签状态",
      ready: laborCount > 0,
      countText: laborCount > 0 ? `${laborCount} 条分摊明细` : "未导入附件 9 分摊表",
      action: "grid",
      sheet: "人工成本分摊",
    },
    {
      title: "发票流转台账",
      meta: "开票号、客户接收人及审批卡点",
      ready: invCount > 0,
      countText: invCount > 0 ? `${invCount} 张追踪发票` : "暂无发票流转追踪",
      action: "grid",
      sheet: "发票流转台账",
    },
    {
      title: "过程结算台账（附件 16）",
      meta: "阶段申报、审定与审减金额",
      ready: settProcCount > 0,
      countText: settProcCount > 0 ? `${settProcCount} 条过程结算` : "暂无过程结算记录",
      action: "grid",
      sheet: "过程结算台账",
    },
    {
      title: "收支明细流水",
      meta: "逐笔成本、现金支出、回款与借款",
      ready: ledgers.length > 0,
      countText: ledgers.length > 0 ? `${ledgers.length} 笔有效流水` : "暂无逐笔流水",
      action: "grid",
      sheet: "收支明细流水",
    },
    {
      title: "零星工时台账（附件 12）",
      meta: "周工时填报、审核与成本归集",
      ready: tsCount > 0,
      countText: tsCount > 0 ? `${tsCount} 条工时记录` : "暂无零星工时记录",
      action: "timesheet",
      sheet: "",
    },
  ];

  const layer2Cards = [
    {
      title: "阶段验收与过程凭据",
      meta: "流程卡点核验、附件上传与双签凭据",
      ready: evList.length > 0,
      countText: evList.length > 0 ? `${evList.length} 项核验凭据` : "待补流程凭据",
      detailTab: "process",
    },
    {
      title: "变更申请与风险整改",
      meta: "附件 10 变更审批及督办闭环",
      ready: chgList.length > 0,
      countText: chgList.length > 0 ? `${chgList.length} 条变更/风险记录` : "暂无登记记录",
      detailTab: "issues",
    },
    {
      title: "会议纪要与 AI 线索",
      meta: "非结构化材料抽取与人工复核采纳",
      ready: clueList.length > 0,
      countText: clueList.length > 0 ? `${clueList.length} 条业务线索` : "暂未抽取文本线索",
      detailTab: "issues",
    },
    {
      title: "验收与决算复盘",
      meta: "附件 17 初验/终验日期与利润偏差归因",
      ready: hasSettlementData,
      countText: hasSettlementData ? "已填报验收/决算" : "待填验收/决算信息",
      detailTab: "settlement",
    },
  ];

  return `
    <div class="page-stack">
      <div class="banner banner-blue" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
        <div>
          <strong>[${esc(p.project_code || "未编号")}] ${esc(p.name)}</strong>
          <span class="muted" style="margin-left:8px;">状态：${esc(p.status)} · 截止日：${esc(m.as_of_date || "—")} · 历史快照：${snapshots.length} 期 · 待补缺口：${gaps.length} 项</span>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-ov-upload">批量上传 .xlsx 补齐</button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-ov-goto-detail">进入项目工作区</button>
        </div>
      </div>

      <section class="data-panel">
        <div class="data-panel-header">
          <div>
            <div class="data-panel-title">一、经营台账与结构化主数据（主入口：数据中心）</div>
            <div class="data-panel-caption">支持全套 9 表在线粘贴/改表与 Excel 批量导入；系统规则体检、归因树与 AI 研判均汇总读取下列台账</div>
          </div>
          <button type="button" class="btn btn-primary btn-sm" data-ov-grid-sheet="项目经营总表">在线编表（载入全套 9 表）</button>
        </div>
        <div class="panel-body">
          <div class="dc-asset-grid">
            ${layer1Cards.map((c) => `
              <div class="dc-asset-card ${c.ready ? "is-ready" : "is-missing"}">
                <div class="dc-asset-top">
                  <div>
                    <div class="dc-asset-title">${esc(c.title)}</div>
                    <div class="dc-asset-meta">${esc(c.meta)}</div>
                  </div>
                  <span class="badge ${c.ready ? "badge-ok" : "badge-黄"}">${c.ready ? "已有数据" : "待补充"}</span>
                </div>
                <div class="dc-asset-foot">
                  <span class="dc-asset-count">${esc(c.countText)}</span>
                  ${c.action === "timesheet"
                    ? `<button type="button" class="btn btn-secondary btn-sm" id="btn-ov-goto-timesheet">去工时补录</button>`
                    : `<button type="button" class="btn btn-secondary btn-sm" data-ov-grid-sheet="${esc(c.sheet)}">在线改表</button>`}
                </div>
              </div>
            `).join("")}
          </div>
        </div>
      </section>

      <section class="data-panel">
        <div class="data-panel-header">
          <div>
            <div class="data-panel-title">二、业务过程、审批与文本留痕（主入口：项目工作区）</div>
            <div class="data-panel-caption">涉及流程凭据核验、审批状态流转、会议纪要线索与决算评审，数据中心仅盘点齐备度并直达对应页签</div>
          </div>
        </div>
        <div class="panel-body">
          <div class="dc-asset-grid dc-asset-grid-4">
            ${layer2Cards.map((c) => `
              <div class="dc-asset-card ${c.ready ? "is-ready" : ""}">
                <div class="dc-asset-top">
                  <div>
                    <div class="dc-asset-title">${esc(c.title)}</div>
                    <div class="dc-asset-meta">${esc(c.meta)}</div>
                  </div>
                  <span class="badge ${c.ready ? "badge-ok" : "badge-status"}">${c.ready ? "已留痕" : "暂无"}</span>
                </div>
                <div class="dc-asset-foot">
                  <span class="dc-asset-count">${esc(c.countText)}</span>
                  <button type="button" class="btn btn-ghost btn-sm" data-ov-detail-tab="${esc(c.detailTab)}">去工作区维护</button>
                </div>
              </div>
            `).join("")}
          </div>
        </div>
      </section>

      ${gaps.length ? `
        <section class="data-panel">
          <div class="data-panel-header">
            <div class="data-panel-title">三、当前数据完整性提醒（${gaps.length} 项）</div>
          </div>
          <div class="panel-body">
            <ul class="detail-list" style="margin:0;">
              ${gaps.map((g) => `<li>${esc(g)}</li>`).join("")}
            </ul>
          </div>
        </section>
      ` : ""}
    </div>
  `;
}

function buildPortfolioOverviewHtml(projects) {
  const total = projects.length;
  const gapProjs = projects.filter((x) => (x.data_gaps || []).length > 0).length;
  const assessedProjs = total - projects.filter((x) => x.metrics?.overall_alert_level === "未评估").length;
  return `
    <div class="page-stack">
      <div class="kpi-grid kpi-grid-flush">
        <div class="kpi-card"><span class="kpi-label">在管项目总数</span><strong class="kpi-value">${total}</strong><span class="kpi-sub">已纳入数据中心盘点</span></div>
        <div class="kpi-card"><span class="kpi-label">可完整评估项目</span><strong class="kpi-value">${assessedProjs}</strong><span class="kpi-sub">核心四表齐备可算预警</span></div>
        <div class="kpi-card"><span class="kpi-label">存在数据缺口项目</span><strong class="kpi-value ${gapProjs > 0 ? "text-orange" : ""}">${gapProjs}</strong><span class="kpi-sub">可在右侧一键看全景或在线补数</span></div>
      </div>

      <section class="data-panel">
        <div class="data-panel-header">
          <div>
            <div class="data-panel-title">全公司项目数据齐备度台账</div>
            <div class="data-panel-caption">选择具体项目查看 14 类数据资产全景（9 表经营台账 + 工时 + 4 类过程留痕），或直接进入在线改表</div>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>项目名称 / 编号</th>
                <th>预警等级</th>
                <th>数据截止日</th>
                <th>数据完整度 / 缺口提示</th>
                <th class="col-actions">数据维护操作</th>
              </tr>
            </thead>
            <tbody>
              ${projects.length === 0 ? `<tr><td colspan="5" class="muted">暂无项目，请先在「在线粘贴 / 改表」或「批量上传」导入数据。</td></tr>` :
                projects.map((item) => {
                  const p = item.project;
                  const m = item.metrics || {};
                  const gaps = item.data_gaps || [];
                  return `<tr>
                    <td><strong>${esc(p.name)}</strong><div class="muted">${esc(p.project_code || "待编号")} · ${esc(p.project_manager || "—")} · ${esc(p.status)}</div></td>
                    <td>${alertBadge(m.overall_alert_level)}</td>
                    <td class="num">${esc(m.as_of_date || "—")}</td>
                    <td>${gaps.length ? `<span class="badge badge-黄">缺 ${gaps.length} 项</span> <span class="muted" style="font-size:12px;">${esc(gaps.slice(0, 2).join("；"))}</span>` : `<span class="badge badge-ok">核心齐备</span>`}</td>
                    <td>
                      <div class="row-actions">
                        <button type="button" class="btn btn-secondary btn-sm" data-ov-pick-proj="${p.id}">看数据全景</button>
                        <button type="button" class="btn btn-primary btn-sm" data-ov-grid-proj="${p.id}">在线改表(9表)</button>
                        <button type="button" class="btn btn-ghost btn-sm" data-ov-open-proj="${p.id}">工作区</button>
                      </div>
                    </td>
                  </tr>`;
                }).join("")}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  `;
}

export async function renderImportsView(switchView) {
  if (!state.projectsCache.length) {
    await refreshProjectsCache().catch(() => {});
  }
  const activeMode = state.importsSubTab || inputMode || "overview";
  inputMode = activeMode;
  if (state.importTargetProject) {
    overviewProjectId = state.importTargetProject.id;
  }

  const [batchesRes, overviewDetail, graphConsistency] = await Promise.all([
    activeMode === "timesheet" || activeMode === "overview" ? Promise.resolve({ items: [] }) : api("/api/imports/batches"),
    activeMode === "overview" && overviewProjectId
      ? api(`/api/projects/${overviewProjectId}`).catch(() => null)
      : Promise.resolve(null),
    api("/api/graph/consistency").catch(() => null),
  ]);
  if (activeMode === "grid") {
    await ensureOnlineGridInitialized();
  }

  const batches = batchesRes.items || [];
  const el = document.getElementById("view-imports");
  const syncState = graphConsistency?.sync_state || "unknown";
  const syncBadgeCls = syncState === "synced" ? "badge-ok" : (syncState === "sync_failed" ? "badge-红" : "badge-黄");
  const syncLabelMap = { synced: "已一致", pending_sync: "待同步", syncing: "同步中", sync_failed: "同步失败", offline: "图谱未连通" };
  const syncLabel = syncLabelMap[syncState] || syncState;
  const srcRev = graphConsistency?.source_version?.data_revision ?? "—";
  const graphRev = graphConsistency?.graph_version?.data_revision ?? "—";
  const lastSyncAt = graphConsistency?.last_success_sync_at || "—";
  const syncDiffs = graphConsistency?.diffs || [];
  const syncErr = graphConsistency?.last_sync_error || "";

  el.innerHTML = `
    <div class="page-stack">
      <div class="filter-bar filter-bar-spread">
        <div class="seg-tabs" role="tablist" aria-label="数据中心功能分区">
          <button type="button" class="seg-tab ${activeMode === "overview" ? "active" : ""}" role="tab" aria-selected="${activeMode === "overview"}" data-import-mode="overview">数据全景</button>
          <button type="button" class="seg-tab ${activeMode === "grid" ? "active" : ""}" role="tab" aria-selected="${activeMode === "grid"}" data-import-mode="grid">在线粘贴 / 改表</button>
          <button type="button" class="seg-tab ${activeMode === "upload" ? "active" : ""}" role="tab" aria-selected="${activeMode === "upload"}" data-import-mode="upload">批量上传 .xlsx / .csv</button>
          <button type="button" class="seg-tab ${activeMode === "timesheet" ? "active" : ""}" role="tab" aria-selected="${activeMode === "timesheet"}" data-import-mode="timesheet">工时补录与归集</button>
          <button type="button" class="seg-tab ${activeMode === "knowledge" ? "active" : ""}" role="tab" aria-selected="${activeMode === "knowledge"}" data-import-mode="knowledge">业务知识与口径</button>
          <button type="button" class="seg-tab ${activeMode === "proactive_config" ? "active" : ""}" role="tab" aria-selected="${activeMode === "proactive_config"}" data-import-mode="proactive_config">主动任务配置</button>
        </div>
        ${!["timesheet", "knowledge", "proactive_config"].includes(activeMode) ? `<a class="btn btn-secondary btn-sm" href="/api/imports/template?scope=full" download>下载全套模板 (9表)</a>` : ""}
      </div>

      ${graphConsistency ? `
      <div class="meta-strip" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
        <span>
          <strong>知识图谱同步状态：</strong>
          <span class="badge ${syncBadgeCls}">${esc(syncLabel)}</span>
          <span class="muted" style="margin-left:8px;">源库版本 v${esc(srcRev)} · 图谱版本 v${esc(graphRev)} · 最近成功同步：${esc(lastSyncAt)}</span>
          ${syncDiffs.length ? `<span class="text-orange" style="margin-left:8px;">差异：${esc(syncDiffs.slice(0, 2).join("；"))}</span>` : ""}
          ${syncErr ? `<span class="text-orange" style="margin-left:8px;">异常：${esc(syncErr)}</span>` : ""}
        </span>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-dc-resync-graph">重新同步图谱</button>
      </div>
      ` : ""}

      ${activeMode === "timesheet" ? `<div id="imports-timesheet-host"></div>` : activeMode === "knowledge" ? `<div id="imports-knowledge-host"></div>` : activeMode === "proactive_config" ? `<div id="imports-proactive-cfg-host"></div>` : `
      <div class="meta-strip">
        <span>权责分工：<strong>数据中心</strong>负责全部经营台账的批量导入、模板下载、在线改表与完整度盘点；<strong>审批流转、凭据核验、风险整改与决算评审</strong>请进入对应项目工作区操作。</span>
        <span>安全提示：请仅录入脱敏经营数据，严禁上传盖章扫描件。</span>
      </div>

      ${activeMode === "overview" ? `
        <section class="data-panel" aria-label="项目数据全景筛选">
          <div class="data-panel-header">
            <div>
              <div class="data-panel-title">项目数据资产全景盘点</div>
              <div class="data-panel-caption">看清单个项目当前到底已录哪些台账、还缺哪些表，以及每类数据的主入口在哪里</div>
            </div>
            <div class="panel-actions">
              <select id="sel-overview-proj">
                <option value="">— 全公司项目数据完整度总览 —</option>
                ${state.projectsCache.map((x) => `<option value="${x.project.id}" ${Number(overviewProjectId) === Number(x.project.id) ? "selected" : ""}>[${esc(x.project.project_code || "未编号")}] ${esc(x.project.name)}</option>`).join("")}
              </select>
              ${overviewProjectId ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-ov-reset-all">返回全公司总览</button>` : ""}
            </div>
          </div>
        </section>
        ${overviewDetail ? buildSingleProjectOverviewHtml(overviewDetail) : buildPortfolioOverviewHtml(state.projectsCache)}
      ` : `

      ${state.importTargetProject ? `
        <div class="banner banner-blue">
          <span>定向更新上下文：已为项目 <strong>[${esc(state.importTargetProject.project_code || "未编号")}] ${esc(state.importTargetProject.name)}</strong> 自动载入当前经营数据（${loadedGridScope === "core" ? "核心 4 表" : "全套 9 表"}），修改后提交即可生成新一期快照。</span>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-clear-import-target">清除定向</button>
        </div>
      ` : ""}

      <section class="data-panel" aria-label="数据接入工作台">
        <div class="data-panel-header">
          <div>
            <div class="data-panel-title">${activeMode === "grid" ? "在线粘贴与全表编辑（支持核心 4 表 / 全套 9 表）" : "批量上传 Excel / CSV 文件"}</div>
            <div class="data-panel-caption">${activeMode === "grid" ? "支持从 Excel / WPS / 飞书直接 Ctrl+C → Ctrl+V 粘贴一整块数据，或载入已有项目在线微调；未填写的空白扩展表提交时会自动忽略" : "上传现有经营台账，系统自动识别 11 类制度工作表与字段口径并支持原地纠错"}</div>
          </div>
        </div>

        ${activeMode === "grid" ? `
          <div class="panel-body">
            <div class="filter-bar filter-bar-spread">
              <div class="panel-actions">
                <select id="sel-load-proj-grid">
                  <option value="">— 选择已有项目载入当前数据 —</option>
                  ${state.projectsCache.map((x) => `<option value="${x.project.id}" ${loadedTargetProjectId === x.project.id ? "selected" : ""}>[${esc(x.project.project_code || "未编号")}] ${esc(x.project.name)}</option>`).join("")}
                </select>
                <button type="button" class="btn btn-secondary btn-sm" id="btn-load-proj-grid">载入全部台账(9表)</button>
                <button type="button" class="btn btn-ghost btn-sm" id="btn-load-proj-core">仅载入核心4表</button>
                <button type="button" class="btn btn-ghost btn-sm" id="btn-load-blank-grid">载入空白全套模板</button>
                <button type="button" class="btn btn-ghost btn-sm" id="btn-load-sample-grid">载入演示样例</button>
              </div>
              <button type="button" class="btn btn-primary" id="btn-parse-online-grid">解析在线表格并核对映射</button>
            </div>
            <div id="online-sheet-editor-host"></div>
          </div>
        ` : `
          <div class="panel-body">
            <div class="filter-bar filter-bar-spread">
              <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
                <input type="file" id="inp-excel-file" accept=".xlsx,.csv" />
                <button class="btn btn-primary" id="btn-parse-excel">解析并识别字段</button>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <a class="btn btn-secondary btn-sm" href="/api/imports/template?scope=full" download>下载全套 9 表样例 .xlsx</a>
                <a class="btn btn-ghost btn-sm" href="/api/imports/template?scope=core" download>下载精简 4 表样例 .xlsx</a>
              </div>
            </div>
            <div class="dc-chip-list" aria-label="支持自动识别的 11 类制度工作表">
              ${SUPPORTED_UPLOAD_SHEETS.map(([name, desc]) => `<span class="dc-chip" title="${esc(desc)}"><strong>${esc(name)}</strong> · <span class="muted">${esc(desc)}</span></span>`).join("")}
            </div>
          </div>
        `}
      </section>

      ${currentDraft ? renderDraftConfirmCard(currentDraft) : ""}
      ${lastImportResult ? renderImportResultCard(lastImportResult) : ""}

      <section class="data-panel" aria-label="历史导入批次">
        <div class="data-panel-header">
          <div>
            <div class="data-panel-title">历史导入批次留痕</div>
            <div class="data-panel-caption">共 ${batches.length} 条记录 · 已归档上传文件或在线表格</div>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>批次</th><th>原始文件名</th><th>数据截止日</th><th>单位 / 口径</th><th>工作表</th><th>操作人 / 时间</th><th class="col-actions">操作</th></tr></thead>
            <tbody>
              ${batches.length === 0 ? `<tr><td colspan="7" class="muted">尚无导入记录，可直接在上方粘贴数据或载入样例体验完整闭环。</td></tr>` :
                batches.map((b) => `<tr>
                  <td>#${b.id}</td>
                  <td><strong>${esc(b.filename)}</strong></td>
                  <td>${esc(b.data_as_of)}</td>
                  <td>${esc(b.amount_unit)} · ${esc(b.amount_scope)}</td>
                  <td class="muted">${esc((b.sheet_names || []).join("、"))}</td>
                  <td class="muted">${esc(b.operator)} · ${esc(b.created_at)}</td>
                  <td><a class="btn btn-secondary btn-sm" href="/api/imports/batches/${b.id}/download" download>下载原件</a></td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </section>
      `}
      `}
    </div>
  `;

  // 图谱受控重同步
  const btnResyncGraph = el.querySelector("#btn-dc-resync-graph");
  if (btnResyncGraph) {
    btnResyncGraph.addEventListener("click", async () => {
      btnResyncGraph.disabled = true;
      btnResyncGraph.textContent = "同步中...";
      try {
        await api("/api/graph/sync", { method: "POST", body: JSON.stringify({}) });
        toast("已触发知识图谱同步并刷新一致性状态");
        await renderImportsView(switchView);
      } catch (err) {
        toast("图谱同步失败：" + err.message, "err");
        btnResyncGraph.disabled = false;
        btnResyncGraph.textContent = "重新同步图谱";
      }
    });
  }

  // 模式切换
  el.querySelectorAll("[data-import-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (onlineEditorHandle) onlineGridSheets = onlineEditorHandle.getSheets();
      const nextMode = btn.dataset.importMode;
      inputMode = nextMode;
      state.importsSubTab = nextMode;
      switchView("imports", null, { importsSubTab: nextMode, preserveReturn: true });
    });
  });

  if (activeMode === "timesheet") {
    onlineEditorHandle = null;
    await renderTimesheetView(document.getElementById("imports-timesheet-host"), switchView);
    return;
  }

  if (activeMode === "knowledge") {
    onlineEditorHandle = null;
    const host = document.getElementById("imports-knowledge-host");
    const origGov = document.getElementById("view-governance");
    if (host && origGov) {
      await renderGovernanceView(switchView);
      host.innerHTML = origGov.innerHTML;
    }
    return;
  }

  if (activeMode === "proactive_config") {
    onlineEditorHandle = null;
    const host = document.getElementById("imports-proactive-cfg-host");
    if (host) {
      host.innerHTML = `<div class="muted" style="padding:14px;">正在加载主动任务配置…</div>`;
      try {
        const cfg = await api("/api/ai/proactive/config");
        host.innerHTML = `
          <section class="data-panel">
            <div class="data-panel-header">
              <div>
                <div class="data-panel-title">AI 主动经营巡检任务配置</div>
                <div class="data-panel-caption">配置定时扫描间隔、导入后自动触发策略与手动巡检</div>
              </div>
              <button type="button" class="btn btn-primary btn-sm" id="btn-dc-run-proactive">立即执行一次巡检</button>
            </div>
            <form id="form-dc-proactive-cfg" class="panel-body">
              <div class="form-grid">
                <div class="form-field">
                  <label><input type="checkbox" name="enabled" ${cfg.enabled !== false ? "checked" : ""} /> 启用主动巡检</label>
                </div>
                <div class="form-field">
                  <label>定时巡检间隔（分钟）</label>
                  <input type="number" name="interval_minutes" min="5" max="1440" value="${esc(cfg.interval_minutes ?? 60)}" />
                </div>
                <div class="form-field">
                  <label><input type="checkbox" name="trigger_on_import" ${cfg.trigger_on_import !== false ? "checked" : ""} /> 数据导入完成后自动巡检</label>
                </div>
              </div>
              <div style="margin-top:12px;">
                <button type="submit" class="btn btn-primary btn-sm">保存配置</button>
              </div>
            </form>
          </section>
        `;
        host.querySelector("#form-dc-proactive-cfg")?.addEventListener("submit", async (ev) => {
          ev.preventDefault();
          const fd = new FormData(ev.currentTarget);
          try {
            await api("/api/ai/proactive/config", {
              method: "PUT",
              body: JSON.stringify({
                enabled: fd.has("enabled"),
                interval_minutes: Number(fd.get("interval_minutes") || 60),
                trigger_on_import: fd.has("trigger_on_import"),
              }),
            });
            toast("主动任务配置已保存");
          } catch (err) {
            toast("保存失败：" + err.message, "err");
          }
        });
        host.querySelector("#btn-dc-run-proactive")?.addEventListener("click", async (ev) => {
          const b = ev.currentTarget;
          b.disabled = true;
          b.textContent = "巡检中…";
          try {
            await api("/api/ai/proactive/run", { method: "POST", body: JSON.stringify({}) });
            toast("主动经营巡检已完成");
          } catch (err) {
            toast("巡检失败：" + err.message, "err");
          } finally {
            b.disabled = false;
            b.textContent = "立即执行一次巡检";
          }
        });
      } catch (err) {
        host.innerHTML = `<div class="banner banner-red">加载主动任务配置失败：${esc(err.message)}</div>`;
      }
    }
    return;
  }

  if (activeMode === "overview") {
    onlineEditorHandle = null;
    el.querySelector("#sel-overview-proj")?.addEventListener("change", (e) => {
      const val = e.target.value;
      overviewProjectId = val ? Number(val) : null;
      if (overviewProjectId) {
        const hit = state.projectsCache.find((x) => Number(x.project.id) === overviewProjectId);
        if (hit) state.importTargetProject = { id: hit.project.id, project_code: hit.project.project_code, name: hit.project.name };
      } else {
        state.importTargetProject = null;
      }
      renderImportsView(switchView);
    });
    el.querySelector("#btn-ov-reset-all")?.addEventListener("click", () => {
      overviewProjectId = null;
      state.importTargetProject = null;
      renderImportsView(switchView);
    });
    el.querySelector("#btn-ov-upload")?.addEventListener("click", () => {
      switchView("imports", null, { importsSubTab: "upload", preserveReturn: true });
    });
    el.querySelector("#btn-ov-goto-detail")?.addEventListener("click", () => {
      if (overviewProjectId) {
        switchView("detail", overviewProjectId, { detailTab: "overview", fromView: "imports", fromLabel: "数据中心" });
      }
    });
    el.querySelector("#btn-ov-goto-timesheet")?.addEventListener("click", () => {
      switchView("imports", null, { importsSubTab: "timesheet", preserveReturn: true });
    });
    el.querySelectorAll("[data-ov-grid-sheet]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const pid = overviewProjectId;
        const sheetName = btn.dataset.ovGridSheet || "";
        try {
          if (pid) await loadProjectIntoGrid(pid, "full");
          switchView("imports", pid || null, {
            importsSubTab: "grid",
            importInitialSheet: sheetName,
            preserveReturn: true,
          });
        } catch (err) {
          toast(err.message, "err");
        }
      });
    });
    el.querySelectorAll("[data-ov-detail-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!overviewProjectId) return;
        switchView("detail", overviewProjectId, {
          detailTab: btn.dataset.ovDetailTab,
          fromView: "imports",
          fromLabel: "数据中心",
        });
      });
    });
    el.querySelectorAll("[data-ov-pick-proj]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pid = Number(btn.dataset.ovPickProj);
        overviewProjectId = pid;
        const hit = state.projectsCache.find((x) => Number(x.project.id) === pid);
        if (hit) state.importTargetProject = { id: pid, project_code: hit.project.project_code, name: hit.project.name };
        renderImportsView(switchView);
      });
    });
    el.querySelectorAll("[data-ov-grid-proj]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const pid = Number(btn.dataset.ovGridProj);
        try {
          await loadProjectIntoGrid(pid, "full");
          switchView("imports", pid, { importsSubTab: "grid", preserveReturn: true });
        } catch (err) {
          toast(err.message, "err");
        }
      });
    });
    el.querySelectorAll("[data-ov-open-proj]").forEach((btn) => {
      btn.addEventListener("click", () => {
        switchView("detail", Number(btn.dataset.ovOpenProj), {
          detailTab: "overview",
          fromView: "imports",
          fromLabel: "数据中心",
        });
      });
    });
    return;
  }

  // 挂载在线表格编辑器
  if (activeMode === "grid") {
    const host = document.getElementById("online-sheet-editor-host");
    if (host) {
      const initialSheet = state.importInitialSheet;
      state.importInitialSheet = null;
      onlineEditorHandle = mountSheetEditor(host, {
        sheets: onlineGridSheets,
        initialSheet,
        maxHeight: 360,
        onChange: (updatedSheets) => {
          onlineGridSheets = updatedSheets;
        },
      });
    }
  } else {
    onlineEditorHandle = null;
  }

  // 挂载确认页内各工作表的原地纠错编辑器
  if (currentDraft) {
    (currentDraft.sheets || []).forEach((s, idx) => {
      const host = document.getElementById(`draft-sheet-editor-${idx}`);
      if (!host || !s.grid_rows || !s.grid_rows.length) return;
      const initialData = draftEditedSheets[s.sheet_name] || s.grid_rows;
      mountSheetEditor(host, {
        sheets: { [s.sheet_name]: initialData },
        singleSheet: true,
        readOnly: Boolean(s.grid_truncated),
        maxHeight: 240,
        onChange: (updated) => {
          if (updated && updated[s.sheet_name]) {
            draftEditedSheets[s.sheet_name] = updated[s.sheet_name];
            const badge = document.getElementById(`draft-sheet-edited-badge-${idx}`);
            if (badge) badge.classList.remove("hidden");
          }
        },
      });
    });
  }



  const clearTargetBtn = document.getElementById("btn-clear-import-target");
  if (clearTargetBtn) {
    clearTargetBtn.addEventListener("click", () => {
      state.importTargetProject = null;
      loadedTargetProjectId = null;
      renderImportsView(switchView);
    });
  }

  // 载入已有项目数据到在线表格
  const bindLoadProjectGrid = (btnId, scope) => {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    btn.addEventListener("click", async () => {
      const sel = document.getElementById("sel-load-proj-grid");
      const pid = Number(sel && sel.value);
      if (!pid) {
        toast("请先选择一个已有项目", "info");
        return;
      }
      try {
        const res = await loadProjectIntoGrid(pid, scope);
        toast(`已载入「${res.project_name}」的${scope === "core" ? "核心 4 表" : "全套 9 表"}经营数据，修改后点击解析即可更新`);
        renderImportsView(switchView);
      } catch (err) {
        toast(err.message, "err");
      }
    });
  };
  bindLoadProjectGrid("btn-load-proj-grid", "full");
  bindLoadProjectGrid("btn-load-proj-core", "core");

  const btnLoadBlank = document.getElementById("btn-load-blank-grid");
  if (btnLoadBlank) {
    btnLoadBlank.addEventListener("click", async () => {
      try {
        const res = await api("/api/imports/grid/template?include_sample=false&scope=full");
        onlineGridSheets = res.sheets;
        onlineGridFilename = "";
        loadedTargetProjectId = null;
        loadedGridScope = "full";
        toast("已重置为空白全套 9 表模板，可直接 Ctrl+V 粘贴数据");
        renderImportsView(switchView);
      } catch (err) { toast(err.message, "err"); }
    });
  }

  const btnLoadSample = document.getElementById("btn-load-sample-grid");
  if (btnLoadSample) {
    btnLoadSample.addEventListener("click", async () => {
      try {
        const res = await api("/api/imports/grid/template?include_sample=true&scope=full");
        onlineGridSheets = res.sheets;
        onlineGridFilename = "演示样例_智慧能源管控平台.xlsx";
        loadedTargetProjectId = null;
        loadedGridScope = "full";
        toast("已载入全套 9 表演示样例数据，可修改任意单元格体验导入");
        renderImportsView(switchView);
      } catch (err) { toast(err.message, "err"); }
    });
  }

  // 解析在线表格
  const btnParseGrid = document.getElementById("btn-parse-online-grid");
  if (btnParseGrid) {
    btnParseGrid.addEventListener("click", async () => {
      const payloadSheets = onlineEditorHandle ? onlineEditorHandle.getSheets() : onlineGridSheets;
      btnParseGrid.disabled = true;
      btnParseGrid.textContent = "解析中...";
      try {
        currentDraft = await api("/api/imports/parse-grid", {
          method: "POST",
          body: JSON.stringify({
            sheets: payloadSheets,
            filename: onlineGridFilename,
            operator: getOperator(),
          }),
        });
        draftEditedSheets = {};
        lastImportResult = null;
        toast("在线表格已解析，请核对下方数据口径后确认入库");
        await renderImportsView(switchView);
        const card = document.getElementById("card-confirm-import");
        if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
      } catch (err) {
        toast(err.message, "err");
      } finally {
        btnParseGrid.disabled = false;
        btnParseGrid.textContent = "解析在线表格并核对映射";
      }
    });
  }

  // 上传并解析 .xlsx 文件
  const btnParseFile = document.getElementById("btn-parse-excel");
  if (btnParseFile) {
    btnParseFile.addEventListener("click", async () => {
      const fileInp = document.getElementById("inp-excel-file");
      const file = fileInp && fileInp.files && fileInp.files[0];
      if (!file) {
        toast("请先选择 .xlsx 或 .csv 文件", "info");
        return;
      }
      try {
        const b64 = await fileToBase64(file);
        currentDraft = await api("/api/imports/parse", {
          method: "POST",
          body: JSON.stringify({ filename: file.name, content_base64: b64, operator: getOperator() }),
        });
        draftEditedSheets = {};
        lastImportResult = null;
        toast(`已解析「${file.name}」，支持在下方预览表中直接双击改错后确认导入`);
        renderImportsView(switchView);
      } catch (err) {
        toast(err.message, "err");
      }
    });
  }

  const formConfirm = document.getElementById("form-confirm-import");
  if (formConfirm && currentDraft?.formValues) {
    for (const [name, value] of Object.entries(currentDraft.formValues)) {
      const field = formConfirm.elements.namedItem(name);
      if (!field) continue;
      if (field.type === "checkbox") field.checked = true;
      else field.value = value;
    }
    if (formConfirm.elements.baseline_change_approved?.checked) {
      formConfirm.elements.baseline_change_basis.disabled = false;
      formConfirm.elements.baseline_change_basis.required = true;
    }
  }

  // 工作表角色变更时重绘列映射选项
  el.querySelectorAll("[data-sheet-role]").forEach((sel) => {
    sel.addEventListener("change", () => {
      const idx = Number(sel.dataset.sheetRole);
      if (currentDraft && currentDraft.sheets[idx]) {
        currentDraft.formValues = Object.fromEntries(new FormData(formConfirm));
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

  el.querySelectorAll("[data-sheet-unit]").forEach((select) => {
    select.addEventListener("change", () => {
      currentDraft.sheets[Number(select.dataset.sheetUnit)].unitOverride = select.value;
    });
  });
  if (formConfirm && currentDraft) {
    const approval = formConfirm.elements.baseline_change_approved;
    const basis = formConfirm.elements.baseline_change_basis;
    approval?.addEventListener("change", () => {
      basis.disabled = !approval.checked;
      basis.required = approval.checked;
    });
    formConfirm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(formConfirm);
      const sheetConfigs = currentDraft.sheets.map((s) => ({
        sheet_name: s.sheet_name,
        role: s.role,
        amount_unit: s.unitOverride || null,
        mapping: s.mapping || {},
      }));
      const hasInlineEdits = Object.keys(draftEditedSheets).length > 0;
      const businessOverrides = Object.fromEntries(currentDraft.business_type_previews
        .map(({ key, business_type }) => [key, fd.get(`business:${key}`), business_type])
        .filter(([, value, suggested]) => value && value !== suggested));
      const taskAssignments = Object.fromEntries(currentDraft.progress_task_previews
        .map(({ key }) => [key, fd.get(`task:${key}`)]).filter(([, value]) => value !== null && value !== "__auto__"));
      const previewOnly = e.submitter?.dataset.preview === "true";
      const submitter = e.submitter;
      if (submitter) submitter.disabled = true;
      try {
        const result = await api(previewOnly ? "/api/imports/preview" : "/api/imports/confirm", {
          method: "POST",
          body: JSON.stringify({
            draft_token: currentDraft.draft_token,
            data_as_of: fd.get("data_as_of"),
            amount_unit: fd.get("amount_unit"),
            amount_scope: fd.get("amount_scope"),
            data_source_trust: fd.get("data_source_trust"),
            baseline_change_approved: fd.has("baseline_change_approved"),
            baseline_change_basis: fd.get("baseline_change_basis") || "",
            labor_dual_signed: fd.has("labor_dual_signed"),
            task_assignments: taskAssignments,
            business_type_overrides: businessOverrides,
            sheet_configs: sheetConfigs,
            edited_sheets: hasInlineEdits ? draftEditedSheets : null,
            operator: getOperator(),
            note: fd.get("note") || "",
          }),
        });
        if (previewOnly) {
          currentDraft.formValues = Object.fromEntries(fd);
          currentDraft.lifecycle_previews = result.lifecycle_previews;
          currentDraft.missing_warnings = result.warnings;
          currentDraft.row_conflicts = result.row_conflicts || [];
          for (const sheet of currentDraft.sheets) sheet.attachment_hint = result.attachment_hints[sheet.sheet_name];
          await renderImportsView(switchView);
          document.getElementById("lifecycle-import-preview")?.scrollIntoView({block: "start"});
          return;
        }
        lastImportResult = result;
        currentDraft = null;
        draftEditedSheets = {};
        onlineGridSheets = null;
        await refreshProjectsCache();
        invalidateAllCaches();
        toast("经营数据已入库并生成新一期体检快照");
        renderImportsView(switchView);
      } catch (err) {
        toast(err.message, "err");
      } finally {
        if (submitter) submitter.disabled = false;
      }
    });
  }

  el.querySelectorAll("[data-jump-project]").forEach((btn) => {
    btn.addEventListener("click", () => {
      switchView("detail", Number(btn.dataset.jumpProject), {
        detailTab: "changes",
        fromView: "imports",
        fromLabel: "更新经营数据",
      });
    });
  });
}

function renderDraftConfirmCard(draft) {
  return `
    <section id="card-confirm-import" class="data-panel data-panel-accent" aria-label="确认数据口径与字段映射">
      <div class="data-panel-header">
        <div class="data-panel-title">确认数据口径与字段映射：${esc(draft.filename)}</div>
        <span class="badge ${draft.reused_mapping_profile ? "badge-ok" : "badge-status"}">${draft.reused_mapping_profile ? "已自动复用上次映射" : "首次自动识别"}</span>
      </div>
      <div class="panel-body">

      ${(draft.row_conflicts || []).length ? `
        <div class="banner banner-yellow" aria-label="行级冲突与异常预检">
          <div><strong>发现 ${(draft.row_conflicts || []).length} 项行级冲突或对账异常（可在下方预览表中原地双击修改后重算预览）：</strong>
            ${(draft.row_conflicts || []).map((c) => `<div>• <span class="badge ${c.severity === "error" ? "badge-红" : "badge-黄"}">${esc(c.sheet_name || "跨表")}${c.row_index ? ` 第 ${c.row_index} 行` : ""}</span> ${esc(c.message)} <span class="muted">建议：${esc(c.suggested_fix || "")}</span></div>`).join("")}
          </div>
        </div>
      ` : ""}

      ${draft.missing_warnings.length ? `
        <div class="banner banner-yellow">
          <div><strong>数据完整性预检（缺失项将标为数据不足，不强制拦截）：</strong>
            ${draft.missing_warnings.map((w) => `<div>• ${esc(w)}</div>`).join("")}
          </div>
        </div>
      ` : ""}

      ${draft.lifecycle_previews.length ? `<details id="lifecycle-import-preview" class="sub-panel" open>
        <summary>生命周期补齐预览</summary>
        ${draft.lifecycle_previews.map((project) => `<div class="lc-check">
          <strong>${esc(project.project_name)}</strong> · 预计剩余前置缺项 ${project.prerequisite_missing_count}
          ${project.completed_steps.map((step) => `<div>第 ${step.order} 步 ${esc(step.name)} · ${esc(step.checks.join("、"))}</div>`).join("")}
          ${project.remaining_gaps.length ? `<p class="muted">${esc(project.remaining_gaps.map((check) => check.title).join("、"))}</p>` : ""}
        </div>`).join("")}
      </details>` : ""}
      <form id="form-confirm-import">
        <div class="form-grid form-section">
          <div class="form-field"><label>数据统计截止日 *</label><input name="data_as_of" type="date" required value="${esc(draft.data_as_of)}" /></div>
          <div class="form-field"><label>未标明单位时</label>
            <select name="amount_unit">
              <option value="元" ${draft.amount_unit === "元" ? "selected" : ""}>元</option>
              <option value="万元" ${draft.amount_unit === "万元" ? "selected" : ""}>万元（自动换算为元）</option>
            </select>
          </div>
          <div class="form-field"><label>收支/成本口径</label>
            <select name="amount_scope">
              <option value="cumulative" ${draft.amount_scope === "cumulative" ? "selected" : ""}>累计发生额</option>
              <option value="transaction" ${draft.amount_scope === "transaction" ? "selected" : ""}>原始逐笔流水（按凭证去重）</option>
              <option value="period" ${draft.amount_scope === "period" ? "selected" : ""}>本期发生额</option>
            </select>
          </div>
          <div class="form-field"><label>数据可信等级</label>
            <select name="data_source_trust">
              ${draft.data_source_trust_options.map((level) => `<option>${esc(level)}</option>`).join("")}
            </select>
          </div>
          <div class="form-field"><label>本次更新备注</label><input name="note" placeholder="例如：7月底月度复核更新" /></div>
        </div>

        ${draft.sheets.some((sheet) => sheet.role === "labor_allocation" && sheet.attachment_hint === "识别为附件 9") ? `
          <div class="sub-panel form-section">
            <label><input type="checkbox" name="labor_dual_signed"> 附件 9 已完成项目管理部与企管或经营管理部双签</label>
          </div>` : ""}
        ${draft.business_type_previews.some((project) => project.message) ? `
          <div class="sub-panel form-section">
            <h3>核对业务类型</h3>
            <div class="form-grid">
              ${draft.business_type_previews.filter((project) => project.message).map((project) => `
                <div class="form-field">
                  <label for="business-${esc(project.key)}">${esc(project.project_name)} · ${esc(project.raw)}</label>
                  <select name="business:${esc(project.key)}" id="business-${esc(project.key)}">
                    ${draft.business_type_options.map((type) => `<option value="${esc(type)}" ${type === project.business_type ? "selected" : ""}>
                      ${esc(type)}（${draft.default_margin_by_business_type[type]}%）
                    </option>`).join("")}
                  </select>
                  ${project.unrecognized ? `<span class="text-orange">原业务类型无法识别，请确认归类。</span>` : ""}
                </div>`).join("")}
            </div>
          </div>` : ""}
        ${draft.matched_projects.length ? `
          <div class="meta-strip form-section">
            <span>识别项目：</span>
            ${draft.matched_projects.map((p) => `<span class="badge ${p.action === "update_existing" ? "badge-ok" : "badge-status"}">
              ${p.action === "update_existing" ? "更新已有" : "新建"} · ${esc(p.project_code || "")} ${esc(p.name)}
            </span>`).join("")}
          </div>
        ` : ""}

        ${draft.baseline_drift_warnings.length ? `
          <div class="banner banner-yellow">
            <div>
              <strong>检测到批准基线与导入计划存在差异</strong>
              ${draft.baseline_drift_warnings.map((warning) => `
                <div><b>${esc(warning.project_name)}</b> · v${warning.baseline_version} · ${esc(warning.change_level)}
                  ${alertBadge(warning.risk_alert_level)}
                  <ul>${warning.changes.map((change) => `<li>${esc(change.label)}
                    ${typeof change.approved !== "object" ? `${esc(change.approved)} → ${esc(change.proposed)}` : "有调整"}
                    ${change.change_pct == null ? "" : `（${change.change_pct > 0 ? "+" : ""}${change.change_pct}%）`}
                  </li>`).join("")}</ul>
                </div>`).join("")}
              <label><input type="checkbox" name="baseline_change_approved"> 已履行附件 10 变更审批</label>
              <div class="form-field"><label>变更审批依据</label>
                <input name="baseline_change_basis" placeholder="填写审批单或补充协议编号" disabled>
              </div>
              <p class="muted">未确认审批时保留原批准基线，并记录待审批差异。</p>
            </div>
          </div>` : ""}

        <div class="finding-list form-section">
          ${(() => {
            const rolesSet = new Set(draft.sheets.map((x) => x.role));
            const derivedHints = {
              actual_cost: rolesSet.has("budget_cost") ? "可由「成本预算与实际」推导" : "",
              received_amount: rolesSet.has("payment_plan") ? "可由「回款计划与实收」推导" : "",
            };
            return draft.sheets.map((s, idx) => {
              const periodFields = s.role === "cost_plan"
                ? s.period_columns.map((key) => [key, key])
                : [];
              const fields = [...(ROLE_FIELDS[s.role] || []), ...periodFields];
              const meta = s.sheet_meta || {};
              const progressRows = s.role === "milestones" ? draft.progress_task_previews.filter(
                (task) => task.source_ref.startsWith(`${draft.filename} / ${s.sheet_name}!Row `)
              ) : [];
              const sheetLabel = [meta.project_code, meta.project_name, meta.stat_month].filter(Boolean).join(" · ");
              const visibleMatched = fields.filter(([fkey]) => Boolean((s.mapping || {})[fkey])).length;
              const isEdited = Boolean(draftEditedSheets[s.sheet_name]);
              return `
                <details class="finding-item" ${idx === 0 ? "open" : ""}>
                  <summary class="finding-summary">
                    <div class="finding-summary-main">
                      <strong>${esc(s.sheet_name)}</strong>
                      <span class="muted">(${s.row_count} 行)</span>
                      <select data-sheet-role="${idx}" onclick="event.stopPropagation()" class="compact-select">
                        ${Object.entries(ROLE_LABELS).map(([k, v]) => `<option value="${k}" ${s.role === k ? "selected" : ""}>${esc(v)}</option>`).join("")}
                      </select>
                      <select data-sheet-unit="${idx}" aria-label="${esc(s.sheet_name)} 金额单位" onclick="event.stopPropagation()">
                        <option value="" ${!s.unitOverride ? "selected" : ""}>自动（${esc(s.amount_unit)}）</option>
                        ${["元", "万元"].map((unit) => `<option value="${unit}" ${s.unitOverride === unit ? "selected" : ""}>${unit}</option>`).join("")}
                      </select>
                      ${s.attachment_hint ? `<span class="muted">${esc(s.attachment_hint)}</span>` : ""}
                      ${sheetLabel ? `<span class="muted">${esc(sheetLabel)}</span>` : ""}
                      <span class="muted">已映射 ${visibleMatched} / ${fields.length} 字段${s.unmapped_headers && s.unmapped_headers.length ? ` · 原表未映射 ${s.unmapped_headers.length} 列` : ""}</span>
                      <span id="draft-sheet-edited-badge-${idx}" class="badge badge-黄 ${isEdited ? "" : "hidden"}">已原地修改</span>
                    </div>
                    <span class="finding-chevron">▶</span>
                  </summary>
                  <div class="finding-body">
                    ${s.grid_rows && s.grid_rows.length ? `
                      <div>
                        <div id="draft-sheet-editor-${idx}"></div>
                      </div>
                    ` : ""}
                    ${progressRows.length ? `<div class="table-wrap">
                      <table class="data-table data-table-compact">
                        <thead><tr><th>任务 / 原表阶段</th><th>阶段归属</th></tr></thead>
                        <tbody>${progressRows.map((task) => `
                          <tr>
                            <td title="${esc(task.source_ref)}"><strong>${esc(task.task_name)}</strong>
                              <div class="muted">${esc(task.project_name)} · ${esc(task.stage || "阶段未填")}</div>
                            </td>
                            <td><select name="task:${esc(task.key)}" aria-label="${esc(task.task_name)} 阶段归属">
                              <option value="__auto__">${task.suggested_milestone
                                ? `${esc(task.suggested_milestone)}（${esc(task.alignment)}）` : "待确认阶段归属"}</option>
                              ${task.milestones.map((name) => `<option value="${esc(name)}">${esc(name)}</option>`).join("")}
                              <option value="">保留为独立任务项</option>
                            </select></td>
                          </tr>`).join("")}</tbody>
                      </table>
                    </div>` : ""}
                    ${fields.length === 0 ? `<div class="muted">当前工作表已设为忽略。</div>` : `
                      <div class="form-grid">
                        ${fields.map(([fkey, flbl]) => {
                          const curCol = (s.mapping || {})[fkey] || "";
                          const hint = !curCol && s.role === "project_summary" && derivedHints[fkey] ? ` <span class="muted">(${derivedHints[fkey]})</span>` : "";
                          return `<div class="form-field">
                            <label>${esc(flbl)}${hint}</label>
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
            }).join("");
          })()}
        </div>

        <div class="filter-footer">
          <div class="filter-footer-actions">
            <button class="btn btn-secondary" type="submit" data-preview="true">重算导入预览</button>
            <button class="btn btn-primary" type="submit">确认导入并生成项目经营体检</button>
          </div>
        </div>
      </form>
      </div>
    </section>
  `;
}

function renderImportResultCard(res) {
  return `
    <section class="data-panel data-panel-success" aria-label="导入完成结果">
      <div class="data-panel-header">
        <div class="data-panel-title">导入完成（批次 #${res.import_batch_id} · 截止 ${esc(res.data_as_of)}）</div>
        <span class="badge badge-ok">新建 ${res.created_count} / 更新 ${res.updated_count} · ${esc(res.data_source_trust)}</span>
      </div>
      ${res.warnings.length ? `<div class="panel-body"><div class="banner banner-yellow"><ul>${res.warnings.map((message) => `<li>${esc(message)}</li>`).join("")}</ul></div></div>` : ""}
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>项目名称 / 编号</th><th>最新风险等级</th><th>当前位置与缺项</th><th>较上期变化</th><th>操作</th></tr></thead>
          <tbody>
            ${(res.projects || []).map((p) => `<tr>
              <td><strong>${esc(p.project_name || ("项目 #" + p.project_id))}</strong><div class="muted">${esc(p.project_code || ("#" + p.project_id))}</div></td>
              <td>${alertBadge(p.overall_alert_level)}</td>
              <td>${p.lifecycle.current_stage.order} · ${esc(p.lifecycle.current_stage.name)}<div class="muted">前置缺 ${p.lifecycle.prerequisite_missing_count} 项</div></td>
              <td><strong>${esc(p.comparison ? p.comparison.overall_trend : "首期快照已留存")}</strong></td>
              <td><button class="btn btn-primary btn-sm" data-jump-project="${p.project_id}">查看体检与变化</button></td>
            </tr>`).join("")}
          </tbody>
        </table>
      </div>
    </section>
  `;
}
