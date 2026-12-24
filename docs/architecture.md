# PMPSystem 系统架构说明

> 本文档以当前仓库真实代码为唯一依据，描述系统分层、模块职责、核心数据流与前后端调用关系。
> 精确的文件列表、行数、路由端点、表清单与符号索引请按需查阅自动生成的 `docs/code-map.generated.md`。

## 1. 总体架构与技术栈

- **后端服务**：Python 3.11 + FastAPI + Uvicorn + Pydantic（应用工厂 `pmp/api/app.py`，依赖装配 `pmp/api/deps.py`，启动入口 `run.py`）。
- **双存储体系**：
  - **SQLite (`data/pmp_lifecycle.db`)**：原始业务事实库与确定性核算基座，共 32 张表（`pmp/infra/database.py` 维护 31 张核心业务表，`pmp/api/routes/workspace.py` 动态维护 `prototype_workspace_state` 表）。
  - **Neo4j (`neo4j:5.26-community`)**：业务实体、事件、关系与证据图谱，通过 `pmp/infra/neo4j_client.py` 与 `pmp/application/graph_kg_service.py` 维护同步与多跳 Cypher 调查。
- **内置业务知识库**：`pmp/domain/knowledge/business_knowledge.json`、`data_bindings.json` 与 `process_data_lineage.json`，由 `pmp/domain/ontology.py` 与 `pmp/domain/process_lineage.py` 加载，运行态与外部 AutoOnto 解耦；制度参考原文位于 `制度文件/项目管理制度梳理.md`。
- **AI 能力层**：对接 OpenAI 兼容协议（默认 DeepSeek 官方 API，配置于 `.env` / `docker-compose.yml`），未配置时自动降级到确定性规则与离线问答（`pmp/ai/deterministic_qa.py`）。
- **前端界面**：当前 `/` 首页入口 `static/index.html` 为自包含单页原型（Tailwind/Chart.js/Lucide CDN + 内联脚本，对接 `/api/workspace/*`）；`static/js/` 下保留试点版 5 入口与完整版企业经营模块的原生 ES Modules（+ 模块化 CSS `static/styles.css` / `static/css/`、离线 ECharts `static/vendor/echarts.min.js`、独立构建的 React 流程图插件 `frontend-process-map/` → `static/vendor/process-map/`），当前未由 `static/index.html` 引入。

## 2. 后端分层与模块职责

后端通过 `AppContainer.build()`（`pmp/api/deps.py`）统一装配所有服务实例，挂在 `app.state.container` 上：

| 层级 | 目录 / 关键文件 | 核心职责 |
| --- | --- | --- |
| **API 接入层** | `pmp/api/app.py`、`deps.py`、`schemas.py`、`routes/*.py` | 注册 11 组路由（含 `pilot.py`、`workspace.py`）；统一异常处理（权限/规则/404/AI/Neo4j）；防前端旧模块缓存中间件；`auto_sync_graph_on_mutation` 写后自动推进 `data_revision` 并触发 Neo4j 同步（豁免 `/api/workspace/*`、`/api/pilot/simulate`、`/api/pilot/ai/*`）。 |
| **应用服务层** | `pmp/application/` | 编排业务读写用例：`analytics/`（驾驶舱、项目视图、fact_packet、运行态本体规则）、`project_cmd.py`（项目与台账写操作）、`excel_import*.py`（Excel/表格解析、预览与幂等入库）、`pilot_service.py`（试点 14 列 3 分区跨年盘账、血缘溯源与试算、报告导出）、`risk_case_service.py`（经营问题闭环）、`graph_kg_service.py` & `graph_entity_ext.py`（图谱投影、归因与语义查询）、`entity_resolution_service.py`（跨项目实体消歧/合并/撤销）、`proactive_analysis_service.py`（主动经营扫描与发现管理）、`access_control.py`（角色视角与范围控制）。 |
| **AI 编排层** | `pmp/ai/` | `client.py`（LLM 调用、流式与超时控制）、`workflows.py`（经营简报、深度调查多轮循环、报告保存与追问、情景研判）、`investigation_tools.py`（深度调查收敛工具集：语义目录、指标核算、只读 SQL、只读 Cypher、原始凭据、制度检索、可视化渲染）、`tools.py`（标准问数与兼容工具集）、`pilot_analyst.py`（试点 4 层血缘底座 AI 经营分析师）、`sql_guard.py`（只读 SQL/Cypher 安全护栏）、`report_verifier.py`（报告口径与证据核验）、`deterministic_qa.py`（离线确定性问答）。 |
| **领域引擎层** | `pmp/domain/` | 纯业务规则与确定性计算：`rules/`（毛利成本、治理合规、工时借款、台账、回款、进度 6 类规则）、`diagnosis/`（完备度、关联、数据缺口、发现、组合与快照对比）、`attribution/`（毛利成本、回款开票、交付停滞、人工组合归因）、`forecast/`（EAC 趋势外推、同类项目镜鉴、时间线预测）、`pilot_diagnosis.py` & `pilot_lineage.py`（试点 3 层自动诊断、红黄绿灯与 4 层字段血缘/What-If 试算）、`lifecycle_linkage.py`（12 步生命周期传导）、`process_engine.py` & `process_lineage.py` & `causal_view.py`（流程因果与 9 表血缘锚定视图）、`ontology.py` & `ontology_projection.py`（知识加载与运行态规则编译）、`risk_semantics.py`（风险语义定义）。 |
| **基础设施层** | `pmp/infra/` | `database.py`（SQLite 建表、幂等补列、版本追踪）、`neo4j_client.py`（Neo4j HTTP 读写客户端）、`repos/*.py`（13 个领域仓储）、`seed.py`（显式演示数据灌入）、`pilot_seed.py`（试点云安全部门 6 个演示样板数据）、`xlsx_reader.py`（Excel 读取）。 |

### 大文件职责提示（定位优先）

修改以下超大模块前，优先按职责边界检索符号而非通读全文：
- `pmp/application/graph_kg_service.py` / `graph_entity_ext.py`：前者负责 SQLite→Neo4j 投影同步、一致性检查与图谱摘要；后者负责跨项目实体网络、信任链接与证据链追溯扩展。
- `pmp/ai/investigation_tools.py`：包含深度调查 7 个核心工具的 Schema 声明与执行器（`get_semantic_catalog`、`calculate_project_metrics`、`query_sql_readonly`、`query_cypher_readonly`、`get_source_evidence`、`search_policy`、`render_analysis`）。
- `pmp/ai/workflows.py`：按工作流分段组织（简报生成、单轮问数、多轮深度调查与流式推送、报告追问、线索提取与研判）。
- `pmp/application/excel_import.py`：分解析（`parse`）、字段映射/预览（`preview`）、事务确认落库（`confirm`）三段，解析模板与表结构辅助拆在 `excel_import_data.py` 与 `excel_tables.py`。

## 3. 核心数据流

### 3.1 经营数据接入与图谱同步流
1. 前端 `views/imports.js`（上传 Excel 或在线粘贴/编辑表格 `sheet_editor.js`）调用 `/api/imports/parse*` → `/api/imports/preview` → `/api/imports/confirm`。
2. `ExcelImportService` 校验映射并写入 SQLite（台账、里程碑、回款、发票、工时、合同、凭据等），上传原件保存至 `data/uploads/`，同时记录 `import_batches`。
3. 写请求返回 2xx 后，`auto_sync_graph_on_mutation` 中间件推进 `system_meta.data_revision` 并调用 `graph_kg.schedule_sync()`，增量同步至 Neo4j。

### 3.2 确定性体检与风险闭环流
1. `AnalyticsQuery` 聚合各仓储数据，调用 `domain/rules/`、`domain/diagnosis/`、`domain/attribution/`、`domain/forecast/` 生成项目健康度、异常依据与 `fact_packet`。
2. `RiskCaseService` 将持续暴露的经营问题沉淀为可跨期追踪的 `risk_cases` 与 `case_reviews`（由 `/api/cases/*` 提供接口，前端由 `views/cases.js` 与全局 `case_drawer.js` 共用）。

### 3.3 AI 自主调查与经营问数流
1. **深度调查（`/api/ai/investigate`、`/api/ai/investigate/stream`）**：`AIWorkflows` 驱动多轮工具调用，通过 `investigation_tools.py` 执行确定性指标核算、只读 SQL（`sql_guard.py` 校验）、只读 Cypher（Neo4j）、凭据核查与制度检索，最终经 `report_verifier.py` 核验后输出结构化结论并可持久化为 `investigation_reports` 支持追问与导出。
2. **标准问数与离线兜底（`/api/ai/ask`）**：结合 `pmp/ai/tools.py` 与 `deterministic_qa.py`，在未配置外部大模型或需要快速确定性汇总时可直接基于真实台账返回可追溯结果。

### 3.4 主动经营发现流
1. `ProactiveAnalysisService`（`/api/ai/proactive/*`）依据 `proactive_configs` 创建扫描任务（`proactive_tasks`），结合规则诊断、图谱线索与 AI 分析沉淀待复核发现（`proactive_findings`）。
2. 管理人员在 `views/ai_workbench.js` 中对发现进行复核、追问或升级（`promote`）为正式 `risk_cases`。

## 4. 前后端调用关系

当前仓库前端代码分三层并存，修改前务必先确认目标入口：

### 4.1 当前生效首页（`static/index.html` → `/api/workspace/*`）

- 浏览器访问 `/` 时直接加载自包含单页原型 `static/index.html`（内置 `portfolio` / `overview_pdf` / `workbook` / `ai_report` 视图，依赖 Tailwind/Chart.js/Lucide CDN）。
- 通过 `fetch('/api/workspace/*')` 对接 `pmp/api/routes/workspace.py`：`GET/PUT /api/workspace/state`、`POST /api/workspace/reset`、`GET /api/workspace/ai/status`、`POST /api/workspace/ai/analyze`。
- 完整工作区 JSON 状态持久化于 SQLite 动态表 `prototype_workspace_state`（已从 `auto_sync_graph_on_mutation` 豁免）。

### 4.2 试点版 5 入口前端（`static/js/main.js` → `/api/pilot/*`，当前未由 `index.html` 加载）

- 独立原生 ES Modules 路由 `static/js/main.js` 注册 5 个入口：`pilot_overview`（`views/pilot_overview.js`）、`sheet_base` / `sheet_progress` / `sheet_finance`（`views/pilot_sheet.js`）、`pilot_ai`（`views/pilot_ai.js`）。
- 后端 `pmp/api/routes/pilot.py` 处于在线状态，提供 `/api/pilot/overview`、`/api/pilot/lineage`、`/api/pilot/simulate`、`/api/pilot/grid`、`/api/pilot/save-grid`、`/api/pilot/upload`、`/api/pilot/template`、`/api/pilot/export`、`/api/pilot/ai/*` 等接口。

### 4.3 完整版企业经营视图与全局组件（后端 API 在线，前端模块未挂载于 `/`）

完整版后端 API 路由均在 `pmp/api/app.py` 正常注册，对应原生 ES Modules 前端模块仍保留在 `static/js/`（通过 `api.js`、`state.js`、`route_context.js` 通信），但当前未挂载于 `/` 首页：

| 导航分组 | 视图键 (`data-view`) | 页面模块 | 主要后端 API 前缀 |
| --- | --- | --- | --- |
| 核心业务 | `dashboard`（经营驾驶舱） | `views/dashboard.js` | `/api/dashboard`、`/api/correlations/portfolio`、`/api/as-of-dates` |
| 核心业务 | `cases`（风险诊断） | `views/cases.js` | `/api/cases/*` |
| 核心业务 | `projects`（项目全景） | `views/projects.js` | `/api/projects`、`/api/meta` |
| 核心业务 | `ai_workbench`（AI 经营分析） | `views/ai_workbench.js` | `/api/ai/investigate*`、`/api/ai/reports*`、`/api/ai/proactive/*` |
| 核心业务 | `imports`（数据中心） | `views/imports.js`、`sheet_editor.js` | `/api/imports/*` |
| 辅助与设置 | `governance`（制度与口径） | `views/governance.js`、`views/ontology_explorer.js` | `/api/ontology-rules/*`、`/api/fields/*` |
| 辅助与设置 | `graph`（关系查询） | `views/entity_graph.js` | `/api/graph/*` |
| 辅助与设置 | `settings`（系统设置） | `views/settings.js` | `/api/ai/status`、`/api/ai/proactive/config`、`/api/fields/*` |

**单项目工作区与全局组件（位于 `static/js/`）**：

- **单项目详情 (`views/detail.js`)**：拆分为 6 个页签：
  - `overview` → `detail/overview.js`（含 `detail/forecast_ai.js`、`detail/business_panorama.js`）
  - `ledger` → `detail/ledger_tab.js`（含 `detail/finance.js`）
  - `process` → `detail/process_tab.js`（含 `detail/lifecycle.js`、`detail/process_issue_map.js`、`detail/swimlane.js`、`detail/causal_graph.js`）
  - `issues` → `detail/rectification.js`、`detail/changes.js`、`detail/evidence.js`
  - `settlement` → `detail/settlement_tab.js`
  - `ai_analysis` → `detail/ai_analysis_tab.js`
- **全局交互层**：
  - `assistant.js`：顶栏触发的经营问数侧滑面板（支持标准问数与深度调查模式切换）。
  - `case_drawer.js` / `anomaly_drawer.js`：跨页面复用的问题闭环抽屉与项目快览抽屉。
  - `modals.js`：新建项目、经营简报弹窗等全局模态交互。

## 5. 数据存储、知识库与构建依赖说明

- **SQLite 32 张表分组（`pmp/infra/database.py` 31 张 + `pmp/api/routes/workspace.py` 1 张）**：
  - 核心台账与基线：`projects`、`baseline_plans`、`cost_and_cash_ledger`、`timesheet_entries`、`labor_allocations`、`process_settlements`、`change_and_risk_records`、`settlement_and_closeout`、`contracts`、`invoice_trackings`、`project_snapshots`
  - 证据、图谱与消歧：`evidence_items`、`entity_links`、`extracted_clues`、`canonical_entities`、`entity_aliases`、`entity_resolution_audits`
  - 风险闭环与治理：`risk_cases`、`case_reviews`、`compiled_ontology_rules`、`field_definitions`、`audit_logs`、`import_batches`、`mapping_profiles`、`system_meta`
  - AI 分析与主动发现：`ai_triage_reports`、`investigation_audit_logs`、`investigation_reports`、`proactive_configs`、`proactive_tasks`、`proactive_findings`
  - 原型工作区状态：`prototype_workspace_state`（由 `pmp/api/routes/workspace.py` 按需建表维护）
- **内置知识库（唯一事实源）**：
  - `pmp/domain/knowledge/` 下的 `business_knowledge.json`、`data_bindings.json` 与 `process_data_lineage.json` 是唯一内置业务知识库（已移除根目录重复的 `ontology_bundle.json` 与 `autoonto-bindings.json`）。
  - `scripts/sync_ontology.py` 与 `tests/test_ontology_sync_and_bindings.py` 均已指向 `pmp/domain/knowledge/`；`pmp/domain/ontology.py` 仍保留向 `load_ontology(root=...)` 传入自定义目录覆盖加载的能力。
  - `frontend-process-map/` 为离线流程图插件（`static/vendor/process-map/`）的构建源码；当前其本地 `node_modules` 为指向外部目录的符号链接（已被 `.gitignore` 忽略），日常运行仅读取已构建的静态产物。
