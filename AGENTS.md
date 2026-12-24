# AGENTS.md — PMPSystem AI 协作入口

## 项目定位

`PMPSystem` 是面向企业经营管理层的**销售项目管理系统 / AI 自主经营分析系统**，以公司《销售项目管理办法》为制度依据，采用 **SQLite 原始事实与确定性核算 + Neo4j 业务关系图谱 + 可控只读 AI 深度调查** 架构，服务经营数据接入、规则体检、归因追溯、风险闭环与主动经营发现。

## 上下文读取规范（控制 Token 成本）

1. **先读本文件**定位业务域和修改红线。
2. **按需读共识与架构**：涉及产品字段、预警口径、双视角分析或 AI 问数设计时，先读 `docs/product-consensus.md`；涉及跨模块联动、数据流或前后端映射时，读取 `docs/architecture.md`。
3. **按需查索引**：定位具体路由、符号、表名或测试文件时，检索 `docs/code-map.generated.md`（优先按关键字检索，避免整仓扫描）。
4. **默认排除目录**（除非用户显式要求，否则禁止扫描或引用）：
   - `static/vendor/`（离线第三方库与编译产物，如 `echarts.min.js`、`process-map.js`）
   - `data/`（运行期 SQLite、Neo4j 数据卷与上传目录）
   - `node_modules/`、`__pycache__/`、`.pytest_cache/`、`.git/`

## 业务功能快速路由

> **前端入口现状说明（修改前端前必看，避免改错未挂载文件）**：当前仓库存在三层前端代码，其中仅第一层挂载于 `/` 首页：
> 1. **当前生效首页入口 (`/`)**：`static/index.html`（自包含单页原型全字段台账工作区，含 `portfolio` / `overview_pdf` / `workbook` / `ai_report` 视图，对接 `pmp/api/routes/workspace.py` 的 `/api/workspace/*` 与 SQLite `prototype_workspace_state` 表）。
> 2. **试点版 5 入口模块（独立 ES Modules，当前未被 `static/index.html` 引入）**：`static/js/main.js`、`static/js/views/pilot_overview.js` / `pilot_sheet.js` / `pilot_ai.js`，对接 `pmp/api/routes/pilot.py`、`pmp/application/pilot_service.py`、`pmp/domain/pilot_diagnosis.py` / `pilot_lineage.py`、`pmp/ai/pilot_analyst.py`。
> 3. **完整版企业经营模块（后端路由与服务均处于激活状态，前端 `static/js/views/*.js` 当前未挂载在 `/` 首页）**：见下表完整版业务域映射。

| 业务域 / 页面入口 | 前端核心文件 | 后端路由 | 核心服务 / 领域模块 |
| --- | --- | --- | --- |
| 原型全字段台账工作区（**当前 `/` 生效入口**） | `static/index.html`（`portfolio` / `overview_pdf` / `workbook` / `ai_report`） | `pmp/api/routes/workspace.py` | SQLite `prototype_workspace_state` 表、`pmp/ai/client.py`（DeepSeek 过会汇报与追问） |
| 试点版 5 入口盘账（独立模块，未挂载于 `/`） | `static/js/main.js`、`static/js/views/pilot_overview.js`、`static/js/views/pilot_sheet.js`、`static/js/views/pilot_ai.js` | `pmp/api/routes/pilot.py` | `pmp/application/pilot_service.py`、`pmp/domain/pilot_diagnosis.py`、`pmp/domain/pilot_lineage.py`、`pmp/ai/pilot_analyst.py`、`pmp/infra/pilot_seed.py` |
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
3. **独立业务知识库**：`pmp/domain/knowledge/` 是唯一内置业务知识库（`business_knowledge.json`、`data_bindings.json`、`process_data_lineage.json`），不依赖外部 AutoOnto 运行时；已移除根目录重复的 `ontology_bundle.json` / `autoonto-bindings.json`，`scripts/sync_ontology.py` 如需同步也直接读写该目录。
4. **产品边界与界面风格**：聚焦经营数据接入、诊断、调查与证据核验，避免 OA 化（不要新增多级审批流或派单流转）；整体保持传统企业 ERP 风格。当前首页 `static/index.html` 为自包含单页原型（Tailwind/Chart.js CDN + 内联脚本），`static/js/` 下试点版与完整版模块保持原生 ES Modules，修改前端前需先确认目标入口。
5. **数据与测试隔离**：测试必须使用独立临时库（`tempfile.TemporaryDirectory()`），严禁触碰或污染 `data/pmp_lifecycle.db` 及生产 Neo4j 图库；严禁将密钥、真实业务明细或盖章原件外发至外部模型。
6. **变更自动同步**：`pmp/api/app.py` 的 `auto_sync_graph_on_mutation` 中间件会在业务写操作成功后推进 `data_revision` 并触发 `graph_kg.schedule_sync`；新增写接口时需保持路径与状态码语义一致。`/api/workspace/*`、`/api/pilot/simulate`、`/api/pilot/ai/*` 已从该中间件豁免（避免原型状态或只读试算触发图谱全量同步）。

## 产品共识摘要（V1 最小功能闭环 · 详见 `docs/product-consensus.md`）

面向非计算机背景的业务领导与一线人员，当前处于方案打磨定稿阶段，核心共识如下（完整字段表、制度映射与分析矩阵以 `docs/product-consensus.md` 为准）：

- **双重使命与阶段边界**：盘点数据不全的历史老项目 + 用新发布的《销售项目管理办法》红线照旧数据（自我复盘 + 推动新制度落地）；V1 仅要求 **1 个人跑通完整闭环**（免登录，领导认可后再下推多人权限）。
- **复用底座与统一口径**：优先复用现有 SQLite 表（`projects` / `baseline_plans` / `cost_and_cash_ledger` / `change_and_risk_records`）与 `pmp/domain/config.py` 制度常量；金额统一默认 **万元（含税）**；严格区分留空（`None`）与真实 `0`，数出同源、看板只读严禁手改。
- **3 张轻量小表 + 16 核心字段 + 抽屉渐进明细**：拒绝大宽表与强制前置 WBS，拆为 **01 项目档案与合同盘 / 02 进度与卡点周打卡 / 03 投入与回款台账**（默认每项目 1 行累计口径 + Excel 批量导入导出，含 `暂停/搁置` 第 6 态、`累计已开票`、`项目归类`、`数据盘清度`）；`分支机构`、`战略性`、`实际验收年月` 与专业明细收进单项目抽屉按需开启。
- **方案 A 新制度四级预警**：全系统统一使用 **红（总办会）/ 橙（项目管理部）/ 黄（分支机构）/ 蓝（项目经理）+ 绿（正常）+ 灰（数据不全）**，直接照透第 2–3、5–7、17、37、44、49–51、52 条核心红线。
- **极简 / 专业双视角（同一套 16 字段，零打架）**：默认极简白话模式（禁用缩写，但直接以白话展示「剩余投入疑似低估」双轨测谎与「常规推进极难挽回」预警）；右上角开启「专业模式」透出宏观 PMP 指标（`CPI`/`SPI`/双轨 `EAC`/`TCPI`/`EDAC`/PPM 四象限），**缺 `目标成本(BAC)` 采用方案 2 降级试算**（按 `合同额 × (1 − 业务基准毛利率)` 或合同额保本底线，强制显性标注参考值）。
- **AI 能力规范**：① 一键生成四宫格过会汇报（先离线底稿，后真实 DeepSeek 润色）；② 智能问数必须采用 **固定确定性取数函数 + AI 只填参数**（严禁截断大 JSON 让模型心算或开放自由 SQL），查空返回枚举自纠偏、聚合强带覆盖率与缺数清单、支持点击血缘穿透。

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
