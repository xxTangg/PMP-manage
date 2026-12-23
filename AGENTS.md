# AGENTS.md — PMPSystem AI 协作入口

## 项目定位

`PMPSystem` 是面向企业经营管理层的**销售项目管理系统 / AI 自主经营分析系统**，以公司《销售项目管理办法》为制度依据，采用 **SQLite 原始事实与确定性核算 + Neo4j 业务关系图谱 + 可控只读 AI 深度调查** 架构，服务经营数据接入、规则体检、归因追溯、风险闭环与主动经营发现。

## 上下文读取规范（控制 Token 成本）

1. **先读本文件**定位业务域和修改红线。
2. **按需读架构**：涉及跨模块联动、数据流或前后端映射时，读取 `docs/architecture.md`。
3. **按需查索引**：定位具体路由、符号、表名或测试文件时，检索 `docs/code-map.generated.md`（优先按关键字检索，避免整仓扫描）。
4. **默认排除目录**（除非用户显式要求，否则禁止扫描或引用）：
   - `docs/archive/`（历史 v2/v3/v4 设计稿、旧验收报告、一次性 Prompt 与旧截图）
   - `static/vendor/`（离线第三方库与编译产物，如 `echarts.min.js`、`process-map.js`）
   - `data/`（运行期 SQLite、Neo4j 数据卷与上传目录）
   - `node_modules/`、`__pycache__/`、`.pytest_cache/`、`.git/`

## 业务功能快速路由

| 业务域 / 页面入口 | 前端核心文件 | 后端路由 | 核心服务 / 领域模块 |
| --- | --- | --- | --- |
| 经营驾驶舱 (`dashboard`) | `static/js/views/dashboard.js`、`static/js/charts/dashboard.js` | `pmp/api/routes/dashboard.py` | `pmp/application/analytics/dashboard.py`、`pmp/domain/diagnosis/` |
| 风险诊断与问题闭环 (`cases`) | `static/js/views/cases.js`、`static/js/case_drawer.js` | `pmp/api/routes/cases.py` | `pmp/application/risk_case_service.py`、`pmp/domain/risk_semantics.py` |
| 项目全景与单项目工作区 (`projects` / `detail`) | `static/js/views/projects.js`、`static/js/views/detail.js`、`static/js/views/detail/*.js` | `pmp/api/routes/projects.py` | `pmp/application/project_cmd.py`、`pmp/application/analytics/project_views.py`、`pmp/domain/attribution/`、`pmp/domain/forecast/` |
| AI 经营分析与经营问数 (`ai_workbench` / 侧滑助手) | `static/js/views/ai_workbench.js`、`static/js/assistant.js`、`static/js/views/detail/ai_analysis_tab.js` | `pmp/api/routes/ai.py` | `pmp/ai/workflows.py`、`pmp/ai/investigation_tools.py`、`pmp/ai/report_verifier.py`、`pmp/ai/sql_guard.py`、`pmp/application/proactive_analysis_service.py` |
| 数据中心与 Excel/表格导入 (`imports`) | `static/js/views/imports.js`、`static/js/sheet_editor.js` | `pmp/api/routes/imports.py` | `pmp/application/excel_import.py`、`pmp/application/excel_import_data.py`、`pmp/application/excel_tables.py` |
| 制度与口径 / 业务流程图 (`governance`) | `static/js/views/governance.js`、`static/js/views/ontology_explorer.js` | `pmp/api/routes/ontology_rules.py`、`pmp/api/routes/fields.py` | `pmp/application/analytics/ontology_rules.py`、`pmp/domain/ontology.py`、`pmp/domain/knowledge/` |
| 跨项目关系查询与实体消歧 (`graph`) | `static/js/views/entity_graph.js` | `pmp/api/routes/graph_kg.py` | `pmp/application/graph_kg_service.py`、`pmp/application/graph_entity_ext.py`、`pmp/application/entity_resolution_service.py`、`pmp/infra/neo4j_client.py` |
| 系统设置与权限视角 (`settings`) | `static/js/views/settings.js`、`static/js/state.js` | `pmp/api/routes/ai.py`、`pmp/api/routes/fields.py` | `pmp/application/access_control.py` |
| 快捷工时 (`timesheets` 辅助能力) | `static/js/views/timesheet.js` | `pmp/api/routes/timesheets.py` | `pmp/infra/repos/timesheet_repo.py`、`pmp/domain/rules/labor_and_loans.py` |

## 架构与开发红线

1. **双存储与计算分工**：SQLite（`data/pmp_lifecycle.db`）保存原始业务事实与核算依据；Neo4j 保存实体、事件、关系与证据图谱；所有金额/比率/规则判定由确定性 Python 引擎计算，AI 只负责调查编排、证据核验与解释，不得开放任意代码执行沙箱。
2. **只读查询与结论核验**：AI 深度调查使用 `pmp/ai/investigation_tools.py` 中的最小收敛工具集，动态 SQL/Cypher 必须经过 `pmp/ai/sql_guard.py` 只读护栏，报告输出经 `pmp/ai/report_verifier.py` 校验。
3. **独立业务知识库**：运行态默认从 `pmp/domain/knowledge/` 加载业务知识与数据绑定，不依赖外部 AutoOnto 运行时（根目录遗留的 `ontology_bundle.json` / `autoonto-bindings.json` / `scripts/sync_ontology.py` 仅作可选覆盖与既有测试兼容保留）。
4. **产品边界与界面风格**：聚焦经营数据接入、诊断、调查与证据核验，避免 OA 化（不要新增多级审批流或派单流转）；前端保持传统企业 ERP 风格，原生 ES Modules，不引入重型前端框架。
5. **数据与测试隔离**：测试必须使用独立临时库（`tempfile.TemporaryDirectory()`），严禁触碰或污染 `data/pmp_lifecycle.db` 及生产 Neo4j 图库；严禁将密钥、真实业务明细或盖章原件外发至外部模型。
6. **变更自动同步**：`pmp/api/app.py` 的 `auto_sync_graph_on_mutation` 中间件会在业务写操作成功后推进 `data_revision` 并触发 `graph_kg.schedule_sync`，新增写接口时需保持路径与状态码语义一致。

## 试点版共识（贴合业务领导偏好 · 14 列主表与“一屏清”过会驾驶舱）

面向非计算机背景、习惯 Excel 的业务领导，试点版（`pilot_overview.js` / `pilot_sheet.js` / `pilot_ai.js`）定位为**“保留 Excel 填报手感、填平权限/公式/并发/手工汇总四大痛点”的轻量演进版**，遵循以下已敲定共识：

### 1. 核心产品口径（留什么 / 砍什么）
- **极简优先，渐进明细**：以 1 张 14 列主表打底跑通盘账；原型 v3.3 中的 WBS、变更签证、风险登记、回款计划等 7 张底表降级为**单项目抽屉内的可选明细**，绝不作为填报前置门槛。
- **彻底去专业术语**：面向领导的界面、导出报告与 AI 汇报禁用 `SPI/CPI/TCPI/BAC/EV/EMV` 等 PMP/EVM 缩写，统一使用业务白话（如“预计亏损”“已验收未回款”“超期天数”“进度偏差”“卡在哪”）。
- **数出同源、严禁手改**：总览看板全部由确定性引擎（L0→L3 四层字段血缘）自动算出并锁死只读，点击任意指标/红灯可溯源至底表字段；堵住“过会前突击改数”。

### 2. 14 列 3 分区主表微调规范（不增列，保兼容）
表头顺序与键名以 `pmp/application/excel_tables.py` 的 `PILOT_HEADERS` 为准，行唯一键为 `(项目名称, 统计年度)`：
- **项目底盘区（列 0–4，同名跨年去重）**：`项目名称`、`客户/甲方`、`负责人`（**下拉锁定**，防手打断链）、`合同金额(万)`、`目标成本/预算(万)`。
- **本年发生区（列 5–9，浅蓝高亮）**：`统计年度`（**下拉/4 位年份**，留空表示未分年累计 `ALL`）、`本年人工(万)`、`本年外协(万)`、`本年采购及其他(万)`、`本年回款(万)`；严格区分留空（`None`/缺数）与真实 `0`。
- **当前收口区（列 10–13，取最新年度行）**：`当前状态`（**下拉锁定 5 枚举**：`执行中`/`待验收`/`已验收未结清`/`已结项`/`无合同先实施`）、`预计还要花(万)`、`计划完工/验收日`、`卡点/备注`（支持 `[需拍板]` / `[需协调]` 结构化标签前缀，或抽屉内标记，零新增列即可自动捞入过会“待决策议题”）。
- **协同演进红线**：后续补齐轻量权限隔离——各负责人只看/只改本人负责行（或导出个人填报模板回传自动合并），管理总览全员只读。

### 3. “一屏清”过会驾驶舱页面结构（`pilot_overview.js`，3 分钟看清全局）
1. **顶栏控制区**：统计视角切换（全周期 / 具体年度）、核算截止日、只读防篡改标识、一键导出 3-sheet Excel 诊断报告。
2. **第一层｜一屏总览与里程碑倒计时**：1 句话经营总定性 + **红/黄/绿健康灯分布** + 关键节点倒计时卡（`已超期` / `30天内待验收` / `无合同先实施`，点击直达筛选）+ 核心财务底盘 KPI（合同额、投入/回款、净垫资/净现金流、已验收未回款、可预测总盈亏）。
3. **第二层｜阶段漏斗与重点项目明细**：阶段流转分布（执行中→待验收→已验收未结清→已结项，及“无合同先实施”异常通道）+ 带红黄绿灯、亏在哪、超期天数与血缘溯源入口的项目明细表。
4. **第三层｜按负责人透视与成本结构**：按负责人透视（谁手里压了几个红灯、多少未回款、卡在哪）+ 三类成本结构占比（人工 / 外协 / 采购及其他 / 未拆结构）。
5. **第四层｜待决策议题专区（直击过会）**：自动置顶触发红线（预计亏损、无合同先实施、严重超期、已验收大额未回款、备注含 `[需拍板]`/`[需协调]`）的事项，支持现场唤起 **What-If 纯内存试算**（不污染底表）与血缘证据抽屉。
6. **第五层｜四宫格过会汇报（联动 `pilot_ai.js`）**：按项目或部门一键生成标准四宫格结构——**① 本期核心进展 ② 偏差与卡点（附血缘证据） ③ 下期动作 ④ 需领导拍板/支持事项**，可直接投屏或复制过会。

## 增量文档维护规范

- **无需修改人工文档**：普通 Bug 修复、样式微调、文案调整、单模块内部重构。
- **必须同步更新文档**：
  - 新增/删除/重命名代码文件、API 端点、SQLite 表或 AI 工具 → 运行 `python3 scripts/gen_code_map.py` 刷新 `docs/code-map.generated.md`。
  - 模块职责、核心数据流、前后端页面入口或架构红线发生变化 → 同步更新 `docs/architecture.md`（及必要时的 `AGENTS.md` / `README.md`）。

## 验证命令

```bash
# 一键全量校验（代码索引一致性 + 前端 JS 语法 + 后端编译 + pytest 回归）
bash scripts/verify.sh

# 单独生成或校验代码索引
python3 scripts/gen_code_map.py
python3 scripts/gen_code_map.py --check

# 定向运行测试示例
python3 -m pytest tests/test_p4_v2_architecture_and_clean_start.py -q
```
