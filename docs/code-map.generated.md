# PMPSystem 代码索引（自动生成）

> 本文件由 `python3 scripts/gen_code_map.py` 自动生成，请勿手工编辑。
> 校验命令：`python3 scripts/gen_code_map.py --check`（已接入 `scripts/verify.sh`）。
> 默认排除：`docs/archive/`、`static/vendor/`、`data/`、`node_modules/`、`__pycache__/`。

## 规模概览

| 维度 | 统计 |
| --- | --- |
| 后端业务模块 (`pmp/` + `run.py`) | 99 个文件 / 49851 行 |
| FastAPI HTTP 端点 | 146 个 |
| SQLite 核心数据表 | 31 张 |
| 前端原生 JS (`static/js/`) | 57 个文件 / 20605 行 |
| 前端样式 (`static/styles.css` + `static/css/`) | 7 个文件 / 9931 行 |
| 流程图插件源码 (`frontend-process-map/src/`) | 4 个文件 |
| 自动化测试 (`tests/test_*.py`) | 31 个文件 / 206 个用例 |

## 1. 后端模块与关键符号

### API 入口与路由 (`pmp/api`)

| 文件 | 行数 | 职责摘要 | 关键符号 |
| --- | ---: | --- | --- |
| `pmp/api/app.py` | 133 | FastAPI 应用工厂：注册全部业务路由、防前端旧模块缓存中间件与静态托管。 | `create_app()` |
| `pmp/api/deps.py` | 74 | 应用依赖容器：集中管理 Database、读写用例、Excel 导入服务与 AI 编排实例。 | `AppContainer` |
| `pmp/api/routes/ai.py` | 411 | AI 辅助分析路由（流式简报 / 异常整改回填 / 只读经营问数 / 决算复盘起草 / 连通检测）。 | `AssistantAskRequest`, `InvestigateRequest`, `SaveReportRequest`, `FollowupReportRequest`, `ClueExtractRequest`, `BatchTriageRequest`, `ai_status()`, `ai_test_connection()`, …(+32) |
| `pmp/api/routes/cases.py` | 73 | 经营问题与督办闭环路由：列表、详情、人工建单、分派、提交复核、独立复核裁定。 | `list_cases()`, `get_case()`, `create_case()`, `add_case_note()`, `assign_case()`, `submit_review()`, `review_case()`, `reconcile_cases()` |
| `pmp/api/routes/dashboard.py` | 86 | 元数据、经营驾驶舱与审计日志路由。 | `get_meta()`, `get_dashboard()`, `get_portfolio_correlations()`, `get_as_of_dates()`, `list_audits()` |
| `pmp/api/routes/fields.py` | 32 | 可配置管理字段（FieldDefinition）维护路由。 | `list_fields()`, `create_field()`, `update_field()`, `delete_field()` |
| `pmp/api/routes/graph_kg.py` | 341 | Neo4j 语义对齐知识图谱 REST API：状态探测、全量同步与 Cypher 归因查询。 | `get_graph_status()`, `get_graph_consistency()`, `sync_graph()`, `sync_project_graph()`, `get_project_semantic_evidence()`, `get_project_loss_attribution()`, `get_project_node_compliance()`, `get_project_downstream_impact()`, …(+18) |
| `pmp/api/routes/imports.py` | 140 | Excel 经营数据接入、字段映射确认、历史批次查询与样例模板下载路由。 | `ExcelParseRequest`, `SheetConfigInput`, `ExcelConfirmRequest`, `GridParseRequest`, `list_import_batches()`, `download_sample_template()`, `get_grid_template()`, `get_project_grid()`, …(+5) |
| `pmp/api/routes/ontology_rules.py` | 106 | 运行态本体规则编译治理路由：状态总览 / 编译上下文 / AI编译草案 / 全库干跑 / 人工批准启用 / 停用。 | `CompileDraftRequest`, `DryRunRuleRequest`, `ActivateRuleRequest`, `DisableRuleRequest`, `get_ontology_catalog()`, `list_ontology_rule_statuses()`, `get_rule_compilation_context()`, `compile_rule_draft()`, …(+3) |
| `pmp/api/routes/pilot.py` | 219 | 极简盘账 API 路由：14 列 3 分区跨年盘账表、4 层血缘溯源与假设试算、模板与诊断报告导出、一键幂等入库。 | `PilotSaveGridRequest`, `PilotUploadRequest`, `PilotDetailsUpdateRequest`, `PilotResetDemoRequest`, `PilotSimulateRequest`, `PilotAIAnalyzeRequest`, `get_pilot_overview()`, `get_pilot_lineage()`, …(+11) |
| `pmp/api/routes/projects.py` | 289 | 项目、主档扩展、基线、收支台账、变更整改与决算路由。 | `list_projects()`, `create_project()`, `get_project_detail()`, `update_project_profile()`, `delete_opportunity_project()`, `get_project_anomaly()`, `get_project_forecast()`, `get_project_lifecycle()`, …(+26) |
| `pmp/api/routes/timesheets.py` | 72 | 一日一填报快捷工时与审核路由。 | `TimesheetSettleBatchRequest`, `list_timesheets()`, `create_batch()`, `update_timesheet()`, `delete_timesheet()`, `review_batch()`, `settle_batch()` |
| `pmp/api/routes/workspace.py` | 198 | 原型全字段台账工作区持久化与 AI 经营分析接口（SQLite 实时同步 + DeepSeek 过会汇报与追问）。 | `WorkspaceStatePayload`, `WorkspaceAIAnalyzePayload`, `get_workspace_state()`, `save_workspace_state()`, `reset_workspace_state()`, `get_workspace_ai_status()`, `analyze_workspace_ai()` |
| `pmp/api/schemas.py` | 341 | Pydantic 接口入参校验契约（支持两阶段建档、11 项成本、管理字段配置与附件 17 决算归因）。 | `to_dict()`, `FieldDefinitionRequest`, `FieldDefinitionUpdateRequest`, `BaselineInput`, `ProjectCreateRequest`, `ProjectProfileUpdateRequest`, `TransitionRequest`, `ProgressUpdateRequest`, …(+15) |

### 应用服务与编排 (`pmp/application`)

| 文件 | 行数 | 职责摘要 | 关键符号 |
| --- | ---: | --- | --- |
| `pmp/application/access_control.py` | 340 | 服务端统一访问控制（RBAC + 项目/部门行级隔离 + 前端上下文仅可缩小范围）。 | `AccessDeniedError`, `AccessContext`, `narrow_with_frontend_scope()`, `resolve_project_ids_for_scope()`, `build_access_context()`, `resolve_access_context_from_request()`, `require_project_access_from_request()` |
| `pmp/application/analytics/core.py` | 635 | 核心元数据、单项目体检装配与组合批量聚合底座。 | `CoreAnalyticsMixin` |
| `pmp/application/analytics/dashboard.py` | 805 | 经营驾驶舱全量指标、月度趋势与 30/60/90 天沙盘聚合。 | `compute_portfolio_kpi()`, `DashboardQueryMixin` |
| `pmp/application/analytics/fact_packet.py` | 284 | v3.0 Layer 2 单项目全维确定性事实证据包（ProjectFactPacket）组装。 | `FactPacketQueryMixin` |
| `pmp/application/analytics/ontology_rules.py` | 653 | 运行态本体规则编译治理、干跑验真与通用本体骨架只读穿透查询。 | `OntologyRulesQueryMixin` |
| `pmp/application/analytics/project_views.py` | 707 | 单项目详情、快照对比、异常面板、生命周期、利润桥、关联图与归因查询。 | `ProjectViewsQueryMixin` |
| `pmp/application/analytics_query.py` | 26 | 只读查询与经营分析聚合用例统一门面（组合 Core / ProjectViews / FactPacket / Dashboard）。 | `AnalyticsQuery` |
| `pmp/application/data_governance.py` | 88 | 统一数据治理协调器：集中管理事务内版本递增与事务后派生数据协同（风险工单对账 + 图谱投影同步）。 | `DataGovernanceCoordinator` |
| `pmp/application/entity_resolution_service.py` | 719 | P1 实体稳定标识、同名异人防误并、别名维护与关联可信度五态管理服务。 | `make_stable_entity_key()`, `EntityResolutionService` |
| `pmp/application/excel_import.py` | 1430 | 最小 Excel 经营数据接入与同项目重复更新服务（零强依赖 AI · 保留原件与来源 · 复用历史映射 · 自动防重与快照）。 | `ExcelImportService` |
| `pmp/application/excel_import_data.py` | 709 | 将制度工作表映射为项目导入数据，并拟定基线候选值。 | `ProjectImport`, `collect_projects()`, `proposed_baseline()`, `task_assignment_key()`, `align_progress_tasks_to_milestones()`, `consolidate_progress_tasks()`, `baseline_drift()` |
| `pmp/application/excel_tables.py` | 547 | 制度 Excel 工作表的表头、单位与表单元信息识别。 | `match_headers()`, `labor_attachment()`, `cost_ledger_attachment()`, `detect_scope()`, `extract_sheet()`, `match_pilot_headers()` |
| `pmp/application/graph_entity_ext.py` | 2343 | Phase 2 业务实体关系图谱扩展：实体提取、Neo4j 写入语句构建、Cypher 查询与 SQLite 降级查询。 | `extract_project_business_entities()`, `build_entity_runtime_stmts()`, `query_project_entity_network_sqlite()`, `query_project_entity_network_neo4j()`, `query_cross_project_entity_links_sqlite()`, `query_cross_project_entity_links_neo4j()`, `query_project_evidence_chain_trace()` |
| `pmp/application/graph_kg_service.py` | 2553 | 语义对齐知识图谱服务：将制度本体与项目运行态数据同步至 Neo4j，并提供确定性 Cypher 归因查询。 | `GraphKGService` |
| `pmp/application/pilot_service.py` | 1679 | 极简盘账应用服务：14 列 3 分区跨年幂等入库、年度切片与全周期对照、4 层字段血缘溯源与假设试算、Excel 诊断报告导出。 | `PilotReconcileService` |
| `pmp/application/proactive_analysis_service.py` | 1057 | 主动经营分析服务：可配置触发、多维假设生成、去重、反证修订/撤回与人工复核（严禁自动整改或审批）。 | `ProactiveAnalysisService` |
| `pmp/application/project_cmd.py` | 1183 | 事务型写用例服务（落实自动规模划档、涉密卡点、变更自动分级、可配置管理字段校验与 90 天分包借款）。 | `ProjectCommands` |
| `pmp/application/risk_case_service.py` | 1388 | 经营问题（RiskCase）独立对象管理服务：自动归并项目预警、分派任务、独立复核闭环。 | `RiskCaseService` |

### AI 分析、工具与核验 (`pmp/ai`)

| 文件 | 行数 | 职责摘要 | 关键符号 |
| --- | ---: | --- | --- |
| `pmp/ai/analysis_skills.py` | 1244 | 参数化经营分析技能集（9 个确定性业务 Skill + 1 个内联 9 表 Schema 的只读 SQL 兜底）。 | `AnalysisSkillRegistry` |
| `pmp/ai/client.py` | 1079 | DeepSeek 官方 API 客户端（仅允许接入真实 DeepSeek API，严禁模拟或规则降级）。 | `AIServiceError`, `AIConfig`, `OpenAICompatibleClient` |
| `pmp/ai/deterministic_qa.py` | 855 | 离线确定性经营问答与简报引擎（无大模型密钥时基于规则引擎与实时台账提供 10 段式结构化回答）。 | `answer_question_deterministically()`, `build_deterministic_briefing()` |
| `pmp/ai/investigation_tools.py` | 2205 | Phase 1 自主经营调查 Agent 通用原语工具集（6 个基础只读原语）。 | `build_declarative_echarts_option()`, `InvestigationToolRegistry` |
| `pmp/ai/pilot_analyst.py` | 294 | 基于 4 层字段血缘底座的「AI 经营分析师」（真实 DeepSeek Function Calling，纯只读）。 | `PilotAIAnalyst` |
| `pmp/ai/prompts.py` | 343 | AI 场景化提示词模板（管理者视角、结论先行、正文去技术化、严禁编造数字）。 | - |
| `pmp/ai/query_planner.py` | 1125 | AI 经营分析 Plan-and-Execute 规划器、数据预检、批量执行与上下文预算管理。 | `extract_explicit_scope_filters()`, `run_scope_preflight()`, `build_compact_planning_context()`, `validate_query_plan()`, `QueryPlanExecutor`, `build_evidence_context_packet()` |
| `pmp/ai/report_verifier.py` | 555 | AI 调查报告后端逐条核验器：将数字核验、证据关联与正文排版解耦，支持自然语言简洁报告的严格事实校验。 | `verify_investigation_report()` |
| `pmp/ai/sql_guard.py` | 257 | 受控只读 SQLite 查询护栏：供 AI 深度调查 Agent 执行只读 SQL 分析，严防写操作、注入与慢查询拖死服务。 | `SQLGuardError`, `validate_readonly_sql()`, `execute_readonly_sql()` |
| `pmp/ai/tools.py` | 768 | AI 只读工具注册表（Text-to-Tool 底座，严禁模型绕过规则直查裸 SQL）。 | `AIToolRegistry` |
| `pmp/ai/usage_budget.py` | 350 | AI 经营分析模型用量、单价估算与统一执行预算管理。 | `extract_usage_metrics()`, `ModelPricing`, `load_model_pricing()`, `ModelCallRecord`, `ExecutionBudget` |
| `pmp/ai/workflows.py` | 1619 | AI 场景编排：仅调用真实 DeepSeek 大模型（严禁模拟 LLM 或规则降级伪造 AI 输出）。 | `AIWorkflows` |

### 领域模型、规则与知识库 (`pmp/domain`)

| 文件 | 行数 | 职责摘要 | 关键符号 |
| --- | ---: | --- | --- |
| `pmp/domain/attribution/common.py` | 77 | 归因引擎共享金额格式化、月份差与标准异常构造器。 | - |
| `pmp/domain/attribution/delivery_stagnant.py` | 400 | 归因链 C & D：交付过程反线下循环信号与跨期快照停滞项识别。 | `evaluate_delivery_process_signals()`, `detect_stagnant_items()` |
| `pmp/domain/attribution/portfolio_labor.py` | 181 | 归因链 A（组合侧）：项目群并表对照与全公司跨项目人工分摊一致性校验。 | `build_program_group_consolidation()`, `detect_portfolio_labor_allocation_anomalies()` |
| `pmp/domain/attribution/profit_cost.py` | 401 | 归因链 A：单项目利润与成本 5 层归因（多合同、跨期、存货敞口、隐性负债、超付、缺补协）。 | `evaluate_profit_and_cost_attribution()` |
| `pmp/domain/attribution/receivable_invoice.py` | 339 | 归因链 B：回款双口径对账桥、发票 5 级流转卡点与营业收现率虚绿校验。 | `evaluate_receivable_and_invoice_attribution()` |
| `pmp/domain/causal_view.py` | 574 | Read models for scoped project diagnosis and published process swimlanes. | `instance_in_scope()`, `build_scoped_causal_graph()`, `build_process_swimlane()`, `build_project_causal_view()` |
| `pmp/domain/config.py` | 366 | 《销售项目管理办法》(版次:1) 制度常量、9类业务、规模分级线、11项成本科目与预警阈值配置。 | `normalize_business_type()`, `normalize_cost_category()` |
| `pmp/domain/diagnosis/common.py` | 35 | 经营体检共享格式化与台账溯源辅助函数。 | - |
| `pmp/domain/diagnosis/completeness.py` | 289 | 18 维经营数据完整性与可信度检查引擎（按项目类型与生命周期阶段智能判定适用性）。 | `evaluate_data_completeness()` |
| `pmp/domain/diagnosis/correlations.py` | 560 | 单项目五维跨链风险关联与历史同类项目镜鉴。 | `build_cross_risk_correlations()`, `build_historical_analogue_correlation()` |
| `pmp/domain/diagnosis/data_gaps.py` | 199 | 数据完整性、未知科目、口径回退与时效性缺口识别。 | `collect_data_gaps()` |
| `pmp/domain/diagnosis/findings.py` | 505 | 五问结构化经营异常构建引擎。 | `build_structured_findings()` |
| `pmp/domain/diagnosis/portfolio.py` | 400 | 全公司跨项目共性风险关联诊断（同客户/同PM/共性超支/制度断层/高危存货）。 | `build_portfolio_correlations()` |
| `pmp/domain/diagnosis/snapshots.py` | 376 | 确定性跨期经营快照对比与基线调整反例防御。 | `compare_snapshots()` |
| `pmp/domain/forecast/analogues.py` | 197 | 第二层：多维加权历史同类项目正反案例匹配。 | `match_historical_analogues()` |
| `pmp/domain/forecast/cash_resource_dims.py` | 339 | 趋势预测维度 3–6：回款逾期爬坡、变更滞后、里程碑连锁与外包资源集中度。 | - |
| `pmp/domain/forecast/common.py` | 189 | 趋势预测共享常量、基础辅助函数与数据置信度评估。 | - |
| `pmp/domain/forecast/cost_schedule_dims.py` | 301 | 趋势预测维度 1–2：成本/水位线燃尽与进度产值斜率。 | - |
| `pmp/domain/forecast/timeline.py` | 366 | 多米诺联动推演、30/60/90 天撞线时间轴与综合趋势预判组装。 | `build_project_trend_forecast()` |
| `pmp/domain/lifecycle_linkage.py` | 308 | Trace metric findings through local evidence and published AutoOnto activities. | `evaluate_etc_understatement_finding()`, `attach_lifecycle_linkage()` |
| `pmp/domain/models.py` | 539 | 核心领域实体 + Excel 导入批次/映射配置 + 历史经营快照 + 审计日志。 | `Project`, `BaselinePlan`, `TimesheetEntry`, `CostAndCashLedger`, `ChangeAndRiskRecord`, `LaborAllocation`, `ProcessSettlement`, `SettlementAndCloseout`, …(+12) |
| `pmp/domain/ontology.py` | 721 | Local, version-pinned AutoOnto definitions and mapping contract. | `Ontology`, `load_ontology()`, `evidence_definition()`, `rule_text_hash()`, `is_placeholder_expression()`, `validate_rule_ast()`, `eval_expression()`, `eval_expression_with_evidence()`, …(+2) |
| `pmp/domain/ontology_projection.py` | 371 | Project local records into canonical AutoOnto objects and instance relationships. | `condition_matches()`, `same_scope()`, `milestone_scope()`, `ProjectObjects`, `project_objects()` |
| `pmp/domain/payment_nodes.py` | 48 | Shared identity for contractual payment nodes across imports, accounting and evidence. | `payment_node_key()`, `find_payment_node()`, `payment_node_links()`, `identify_plan_nodes()` |
| `pmp/domain/pilot_diagnosis.py` | 967 | 极简盘账 3 层自动诊断引擎与部门级经营汇总（纯确定性规则，严格区分真实 0 与未填 None）。 | `diagnose_pilot_project()`, `summarize_pilot_portfolio()` |
| `pmp/domain/pilot_lineage.py` | 1432 | 4 层字段血缘元模型与纯内存影响推演引擎（纯确定性，零 LLM 依赖）。 | `build_project_lineage()`, `trace_upstream()`, `simulate_field_impact()`, `build_lineage_fact_packet()` |
| `pmp/domain/process_engine.py` | 637 | Evaluate published AutoOnto activities against local, scoped business facts. | `evaluate_project_process()` |
| `pmp/domain/process_lineage.py` | 408 | 基于 9 表数据血缘字典的流程节点锚定、前置缺失倒推与后续步骤推演引擎。 | `load_process_lineage()`, `should_guard_false_completion()`, `evaluate_process_progression()` |
| `pmp/domain/risk_semantics.py` | 301 | 统一风险语义模型、四维正交状态映射、统一证据引用与分类型影响预测适配。 | `normalize_objective_risk_status()`, `infer_tracking_status()`, `build_risk_case_semantics()`, `build_proactive_finding_semantics()`, `build_typed_forecast_summary()` |
| `pmp/domain/rules/cost_margin.py` | 602 | 成本超支、EAC 预测、毛利风险与双口径利润桥评估。 | `evaluate_cost_and_margin()` |
| `pmp/domain/rules/governance.py` | 448 | 立项/变更/封口/关闭状态流转与制度治理口径。 | `classify_change_level()`, `classify_baseline_change()`, `merge_milestone_progress()`, `is_final_acceptance()`, `get_rule_governance_spec()`, `find_missing_custom_fields()`, `validate_project_initiated()`, `validate_not_sealed()`, …(+4) |
| `pmp/domain/rules/labor_and_loans.py` | 246 | 分包借款、工时交叉核查、分期成本计划与商业漏斗评估。 | `evaluate_subcontract_loans()`, `evaluate_labor_crosscheck()`, `evaluate_period_cost_plan()`, `evaluate_commercial_funnel()` |
| `pmp/domain/rules/ledger.py` | 209 | 台账日期过滤、自然月计算与规模/成本汇总基础规则。 | `to_cents()`, `from_cents()`, `sum_money()`, `RuleViolationError`, `calendar_months_between()`, `filter_ledgers_as_of()`, `effective_ledgers_for_type()`, `monthly_ledger_series()`, …(+3) |
| `pmp/domain/rules/receivable.py` | 458 | 合同回款节点匹配与自然月逾期应收评估。 | `match_payment_milestone()`, `evaluate_receivable_overdue()` |
| `pmp/domain/rules/schedule.py` | 280 | 进度里程碑、质量满意度与综合预警等级评估。 | `evaluate_schedule_alert()`, `evaluate_quality_alert()`, `compute_overall_alert()` |

### 基础设施与仓储 (`pmp/infra`)

| 文件 | 行数 | 职责摘要 | 关键符号 |
| --- | ---: | --- | --- |
| `pmp/infra/database.py` | 1206 | SQLite 连接与本地项目经营数据结构。 | `now_iso()`, `Database` |
| `pmp/infra/neo4j_client.py` | 398 | 零依赖 Neo4j HTTP Transactional Cypher 客户端。 | `validate_guarded_readonly_cypher()`, `Neo4jError`, `Neo4jConfig`, `Neo4jClient` |
| `pmp/infra/pilot_seed.py` | 245 | 云安全部门 6 个典型跨年/“烂账”演示样板数据（14 列 3 分区极简盘账 Demo 专用）。 | `get_pilot_demo_specs()`, `get_pilot_demo_grid_rows()` |
| `pmp/infra/repos/audit_repo.py` | 71 | 审计日志仓储。 | `AuditRepo` |
| `pmp/infra/repos/baseline_repo.py` | 207 | 基线计划与版本快照仓储（支持 11 项标准成本科目、原始基线 v1 查询、允许 ETC 为空与来源元信息）。 | `BaselineRepo` |
| `pmp/infra/repos/change_risk_repo.py` | 162 | 变更申请与风险整改闭环仓储。 | `ChangeRiskRepo` |
| `pmp/infra/repos/field_def_repo.py` | 129 | 可配置管理字段仓储（支持项目管理部动态增删改字段与适用范围）。 | `FieldDefRepo` |
| `pmp/infra/repos/import_repo.py` | 120 | Excel 导入批次与可复用字段映射配置仓储。 | `ImportRepo` |
| `pmp/infra/repos/labor_repo.py` | 53 | 附件 9/12 核查明细仓储。 | `LaborRepo` |
| `pmp/infra/repos/ledger_repo.py` | 130 | 成本与收支台账仓储（支持导入批次、累计/流水口径标记与来源定位）。 | `LedgerRepo` |
| `pmp/infra/repos/process_repo.py` | 435 | 合同、制度节点证据、业务关系边与 AI 线索仓储。 | `sync_project_contract_amount()`, `ContractRepo`, `EvidenceRepo`, `EntityLinkRepo`, `ClueRepo` |
| `pmp/infra/repos/project_repo.py` | 216 | 项目主档仓储（支持附件 3/4 核心字段、满意度评分与 custom_fields）。 | `ProjectRepo` |
| `pmp/infra/repos/settlement_repo.py` | 209 | 验收、决算与归档关闭单仓储（含附件 17 利润偏差 5 大归因）。 | `SettlementRepo`, `ProcessSettlementRepo` |
| `pmp/infra/repos/snapshot_repo.py` | 114 | 项目历史经营体检快照仓储（支持按时间轴回看与两期对比）。 | `SnapshotRepo` |
| `pmp/infra/repos/timesheet_repo.py` | 168 | 工时记录仓储（支持自有人员与劳务外包区分）。 | `TimesheetRepo` |
| `pmp/infra/repos/v3_repo.py` | 430 | v3.0 新增仓储：发票流转追踪台账（InvoiceTrackingRepo）与 AI 情境研判缓存（AITriageRepo）。 | `InvoiceTrackingRepo`, `AITriageRepo`, `CompiledRuleRepo` |
| `pmp/infra/seed.py` | 736 | 1:1 对齐《销售项目管理办法》的演示数据（覆盖全部 9 类真实业务、4 档规模、11 项成本科目与 90 天分包借款）。 | `seed_demo_data()` |
| `pmp/infra/xlsx_reader.py` | 299 | 零外部依赖的轻量 .xlsx 多 Sheet 读写器（若环境已装 openpyxl 则自动优先使用）。 | `read_xlsx_bytes()`, `write_xlsx_bytes()` |

### 顶层入口 (`pmp/` 与 `run.py`)

| 文件 | 行数 | 职责摘要 | 关键符号 |
| --- | ---: | --- | --- |
| `run.py` | 54 | AI 自主经营分析系统启动入口（FastAPI + Uvicorn，默认干净空库启动）。 | `main()` |
| `pmp/cli.py` | 45 | 独立命令行工具：显式灌入演示数据或检查环境状态（默认不自动污染生产库）。 | `main()` |

## 2. FastAPI 路由索引

| 路由文件 | 方法 | 路径 | 处理函数 |
| --- | --- | --- | --- |
| `pmp/api/routes/ai.py` | `POST` | `/api/ai/anomaly-advice/{project_id}` | `anomaly_advice` |
| `pmp/api/routes/ai.py` | `POST` | `/api/ai/ask` | `assistant_ask` |
| `pmp/api/routes/ai.py` | `POST` | `/api/ai/briefing` | `executive_briefing` |
| `pmp/api/routes/ai.py` | `POST` | `/api/ai/briefing/stream` | `executive_briefing_stream` |
| `pmp/api/routes/ai.py` | `POST` | `/api/ai/extract-clues/{project_id}` | `extract_clues` |
| `pmp/api/routes/ai.py` | `POST` | `/api/ai/investigate` | `assistant_investigate` |
| `pmp/api/routes/ai.py` | `POST` | `/api/ai/investigate/stream` | `assistant_investigate_stream` |
| `pmp/api/routes/ai.py` | `POST` | `/api/ai/investigate/{investigation_id}/stop` | `stop_investigation` |
| `pmp/api/routes/ai.py` | `GET` | `/api/ai/proactive/config` | `get_proactive_config` |
| `pmp/api/routes/ai.py` | `PUT` | `/api/ai/proactive/config` | `update_proactive_config` |
| `pmp/api/routes/ai.py` | `GET` | `/api/ai/proactive/findings` | `list_proactive_findings` |
| `pmp/api/routes/ai.py` | `POST` | `/api/ai/proactive/findings/{finding_id}/followup` | `followup_proactive_finding` |
| `pmp/api/routes/ai.py` | `POST` | `/api/ai/proactive/findings/{finding_id}/promote` | `promote_proactive_finding` |
| `pmp/api/routes/ai.py` | `POST` | `/api/ai/proactive/findings/{finding_id}/review` | `review_proactive_finding` |
| `pmp/api/routes/ai.py` | `POST` | `/api/ai/proactive/run` | `run_proactive_scan` |
| `pmp/api/routes/ai.py` | `GET` | `/api/ai/proactive/tasks` | `list_proactive_tasks` |
| `pmp/api/routes/ai.py` | `GET` | `/api/ai/reports` | `list_reports` |
| `pmp/api/routes/ai.py` | `POST` | `/api/ai/reports` | `save_report` |
| `pmp/api/routes/ai.py` | `DELETE` | `/api/ai/reports/{report_id}` | `delete_report` |
| `pmp/api/routes/ai.py` | `GET` | `/api/ai/reports/{report_id}` | `get_report` |
| `pmp/api/routes/ai.py` | `GET` | `/api/ai/reports/{report_id}/export` | `export_report` |
| `pmp/api/routes/ai.py` | `POST` | `/api/ai/reports/{report_id}/followup` | `followup_report` |
| `pmp/api/routes/ai.py` | `POST` | `/api/ai/settlement-review/{project_id}` | `settlement_review` |
| `pmp/api/routes/ai.py` | `GET` | `/api/ai/status` | `ai_status` |
| `pmp/api/routes/ai.py` | `POST` | `/api/ai/test` | `ai_test_connection` |
| `pmp/api/routes/ai.py` | `POST` | `/api/ai/trend-forecast/{project_id}` | `trend_forecast_advice` |
| `pmp/api/routes/ai.py` | `POST` | `/api/ai/triage/batch` | `batch_contextual_triage` |
| `pmp/api/routes/ai.py` | `GET` | `/api/ai/triage/{project_id}` | `get_cached_triage` |
| `pmp/api/routes/ai.py` | `POST` | `/api/ai/triage/{project_id}` | `run_contextual_triage` |
| `pmp/api/routes/cases.py` | `GET` | `/api/cases` | `list_cases` |
| `pmp/api/routes/cases.py` | `POST` | `/api/cases` | `create_case` |
| `pmp/api/routes/cases.py` | `POST` | `/api/cases/reconcile` | `reconcile_cases` |
| `pmp/api/routes/cases.py` | `GET` | `/api/cases/{case_id}` | `get_case` |
| `pmp/api/routes/cases.py` | `POST` | `/api/cases/{case_id}/assign` | `assign_case` |
| `pmp/api/routes/cases.py` | `POST` | `/api/cases/{case_id}/note` | `add_case_note` |
| `pmp/api/routes/cases.py` | `POST` | `/api/cases/{case_id}/review` | `review_case` |
| `pmp/api/routes/cases.py` | `POST` | `/api/cases/{case_id}/submit-review` | `submit_review` |
| `pmp/api/routes/dashboard.py` | `GET` | `/api/as-of-dates` | `get_as_of_dates` |
| `pmp/api/routes/dashboard.py` | `GET` | `/api/audits` | `list_audits` |
| `pmp/api/routes/dashboard.py` | `GET` | `/api/correlations/portfolio` | `get_portfolio_correlations` |
| `pmp/api/routes/dashboard.py` | `GET` | `/api/dashboard` | `get_dashboard` |
| `pmp/api/routes/dashboard.py` | `GET` | `/api/meta` | `get_meta` |
| `pmp/api/routes/fields.py` | `GET` | `/api/fields` | `list_fields` |
| `pmp/api/routes/fields.py` | `POST` | `/api/fields` | `create_field` |
| `pmp/api/routes/fields.py` | `DELETE` | `/api/fields/{field_id}` | `delete_field` |
| `pmp/api/routes/fields.py` | `PUT` | `/api/fields/{field_id}` | `update_field` |
| `pmp/api/routes/graph_kg.py` | `GET` | `/api/graph/consistency` | `get_graph_consistency` |
| `pmp/api/routes/graph_kg.py` | `POST` | `/api/graph/entities/alias` | `register_entity_alias` |
| `pmp/api/routes/graph_kg.py` | `GET` | `/api/graph/entities/audits` | `list_entity_resolution_audits` |
| `pmp/api/routes/graph_kg.py` | `GET` | `/api/graph/entities/canonical` | `list_canonical_entities` |
| `pmp/api/routes/graph_kg.py` | `GET` | `/api/graph/entities/cross-project` | `get_cross_project_entity_links` |
| `pmp/api/routes/graph_kg.py` | `POST` | `/api/graph/entities/merge` | `confirm_entity_merge` |
| `pmp/api/routes/graph_kg.py` | `POST` | `/api/graph/entities/resolve` | `resolve_canonical_entity` |
| `pmp/api/routes/graph_kg.py` | `POST` | `/api/graph/entities/split` | `split_canonical_entity` |
| `pmp/api/routes/graph_kg.py` | `POST` | `/api/graph/entities/undo/{audit_id}` | `undo_entity_resolution` |
| `pmp/api/routes/graph_kg.py` | `GET` | `/api/graph/gaps/overdue` | `get_overdue_field_gaps` |
| `pmp/api/routes/graph_kg.py` | `GET` | `/api/graph/lineage/attachments` | `get_attachment_mapping` |
| `pmp/api/routes/graph_kg.py` | `GET` | `/api/graph/lineage/fields` | `get_field_lineage` |
| `pmp/api/routes/graph_kg.py` | `POST` | `/api/graph/links/confirm` | `confirm_trust_link` |
| `pmp/api/routes/graph_kg.py` | `POST` | `/api/graph/links/{link_id}/state` | `update_trust_link_state` |
| `pmp/api/routes/graph_kg.py` | `GET` | `/api/graph/portfolio/summary` | `get_portfolio_graph_summary` |
| `pmp/api/routes/graph_kg.py` | `GET` | `/api/graph/projects/{project_id}/compliance` | `get_project_node_compliance` |
| `pmp/api/routes/graph_kg.py` | `GET` | `/api/graph/projects/{project_id}/entities` | `get_project_entity_network` |
| `pmp/api/routes/graph_kg.py` | `GET` | `/api/graph/projects/{project_id}/evidence` | `get_project_semantic_evidence` |
| `pmp/api/routes/graph_kg.py` | `GET` | `/api/graph/projects/{project_id}/impact` | `get_project_downstream_impact` |
| `pmp/api/routes/graph_kg.py` | `GET` | `/api/graph/projects/{project_id}/links` | `list_project_trust_links` |
| `pmp/api/routes/graph_kg.py` | `GET` | `/api/graph/projects/{project_id}/loss-attribution` | `get_project_loss_attribution` |
| `pmp/api/routes/graph_kg.py` | `GET` | `/api/graph/projects/{project_id}/trace` | `get_project_evidence_chain_trace` |
| `pmp/api/routes/graph_kg.py` | `GET` | `/api/graph/projects/{project_id}/upstream` | `get_project_upstream_root_cause` |
| `pmp/api/routes/graph_kg.py` | `GET` | `/api/graph/status` | `get_graph_status` |
| `pmp/api/routes/graph_kg.py` | `POST` | `/api/graph/sync` | `sync_graph` |
| `pmp/api/routes/graph_kg.py` | `POST` | `/api/graph/sync/{project_id}` | `sync_project_graph` |
| `pmp/api/routes/imports.py` | `GET` | `/api/imports/batches` | `list_import_batches` |
| `pmp/api/routes/imports.py` | `GET` | `/api/imports/batches/{batch_id}/download` | `download_import_batch_file` |
| `pmp/api/routes/imports.py` | `POST` | `/api/imports/confirm` | `confirm_excel_import` |
| `pmp/api/routes/imports.py` | `GET` | `/api/imports/grid/template` | `get_grid_template` |
| `pmp/api/routes/imports.py` | `POST` | `/api/imports/parse` | `parse_excel` |
| `pmp/api/routes/imports.py` | `POST` | `/api/imports/parse-grid` | `parse_grid_data` |
| `pmp/api/routes/imports.py` | `POST` | `/api/imports/preview` | `preview_import` |
| `pmp/api/routes/imports.py` | `GET` | `/api/imports/projects/{project_id}/grid` | `get_project_grid` |
| `pmp/api/routes/imports.py` | `GET` | `/api/imports/template` | `download_sample_template` |
| `pmp/api/routes/ontology_rules.py` | `GET` | `/api/ontology-rules/catalog` | `get_ontology_catalog` |
| `pmp/api/routes/ontology_rules.py` | `GET` | `/api/ontology-rules/status` | `list_ontology_rule_statuses` |
| `pmp/api/routes/ontology_rules.py` | `POST` | `/api/ontology-rules/{rule_id}/activate` | `activate_compiled_rule` |
| `pmp/api/routes/ontology_rules.py` | `POST` | `/api/ontology-rules/{rule_id}/compile-draft` | `compile_rule_draft` |
| `pmp/api/routes/ontology_rules.py` | `GET` | `/api/ontology-rules/{rule_id}/context` | `get_rule_compilation_context` |
| `pmp/api/routes/ontology_rules.py` | `POST` | `/api/ontology-rules/{rule_id}/disable` | `disable_compiled_rule` |
| `pmp/api/routes/ontology_rules.py` | `POST` | `/api/ontology-rules/{rule_id}/dry-run` | `dry_run_compiled_rule` |
| `pmp/api/routes/pilot.py` | `POST` | `/api/pilot/ai/analyze` | `run_pilot_ai_analyze` |
| `pmp/api/routes/pilot.py` | `GET` | `/api/pilot/ai/status` | `get_pilot_ai_status` |
| `pmp/api/routes/pilot.py` | `GET` | `/api/pilot/export` | `export_pilot_diagnosis_report` |
| `pmp/api/routes/pilot.py` | `GET` | `/api/pilot/grid` | `get_pilot_grid` |
| `pmp/api/routes/pilot.py` | `GET` | `/api/pilot/lineage` | `get_pilot_lineage` |
| `pmp/api/routes/pilot.py` | `GET` | `/api/pilot/overview` | `get_pilot_overview` |
| `pmp/api/routes/pilot.py` | `GET` | `/api/pilot/projects/{project_id}/details` | `get_pilot_project_details` |
| `pmp/api/routes/pilot.py` | `PUT` | `/api/pilot/projects/{project_id}/details` | `update_pilot_project_details` |
| `pmp/api/routes/pilot.py` | `POST` | `/api/pilot/reset-demo` | `reset_pilot_demo` |
| `pmp/api/routes/pilot.py` | `POST` | `/api/pilot/save-grid` | `save_pilot_grid` |
| `pmp/api/routes/pilot.py` | `POST` | `/api/pilot/simulate` | `simulate_pilot_impact` |
| `pmp/api/routes/pilot.py` | `GET` | `/api/pilot/template` | `download_pilot_template` |
| `pmp/api/routes/pilot.py` | `POST` | `/api/pilot/upload` | `upload_pilot_file` |
| `pmp/api/routes/projects.py` | `POST` | `/api/changes/{record_id}/handle` | `handle_change_or_risk` |
| `pmp/api/routes/projects.py` | `POST` | `/api/changes/{record_id}/void` | `void_change_or_risk` |
| `pmp/api/routes/projects.py` | `POST` | `/api/clues/{clue_id}/review` | `review_clue` |
| `pmp/api/routes/projects.py` | `POST` | `/api/ledgers/{ledger_id}/void` | `void_ledger` |
| `pmp/api/routes/projects.py` | `GET` | `/api/programs/{program_group}/consolidation` | `get_program_group_consolidation` |
| `pmp/api/routes/projects.py` | `GET` | `/api/projects` | `list_projects` |
| `pmp/api/routes/projects.py` | `POST` | `/api/projects` | `create_project` |
| `pmp/api/routes/projects.py` | `DELETE` | `/api/projects/{project_id}` | `delete_opportunity_project` |
| `pmp/api/routes/projects.py` | `GET` | `/api/projects/{project_id}` | `get_project_detail` |
| `pmp/api/routes/projects.py` | `GET` | `/api/projects/{project_id}/anomaly-panel` | `get_project_anomaly` |
| `pmp/api/routes/projects.py` | `GET` | `/api/projects/{project_id}/attribution` | `get_project_attribution` |
| `pmp/api/routes/projects.py` | `POST` | `/api/projects/{project_id}/baselines` | `create_baseline` |
| `pmp/api/routes/projects.py` | `POST` | `/api/projects/{project_id}/changes` | `add_change_or_risk` |
| `pmp/api/routes/projects.py` | `GET` | `/api/projects/{project_id}/closeout-check` | `get_project_closeout_check` |
| `pmp/api/routes/projects.py` | `POST` | `/api/projects/{project_id}/clues` | `create_manual_clue` |
| `pmp/api/routes/projects.py` | `POST` | `/api/projects/{project_id}/contracts` | `upsert_contract` |
| `pmp/api/routes/projects.py` | `GET` | `/api/projects/{project_id}/cost-trace` | `get_project_cost_trace` |
| `pmp/api/routes/projects.py` | `POST` | `/api/projects/{project_id}/evidences/verify` | `verify_evidence` |
| `pmp/api/routes/projects.py` | `GET` | `/api/projects/{project_id}/evidences/{evidence_id}/file` | `get_evidence_file` |
| `pmp/api/routes/projects.py` | `GET` | `/api/projects/{project_id}/forecast` | `get_project_forecast` |
| `pmp/api/routes/projects.py` | `GET` | `/api/projects/{project_id}/impact-graph` | `get_project_impact_graph` |
| `pmp/api/routes/projects.py` | `GET` | `/api/projects/{project_id}/invoices` | `list_project_invoices` |
| `pmp/api/routes/projects.py` | `POST` | `/api/projects/{project_id}/invoices` | `upsert_project_invoice` |
| `pmp/api/routes/projects.py` | `POST` | `/api/projects/{project_id}/ledgers` | `add_ledger` |
| `pmp/api/routes/projects.py` | `GET` | `/api/projects/{project_id}/lifecycle` | `get_project_lifecycle` |
| `pmp/api/routes/projects.py` | `POST` | `/api/projects/{project_id}/links` | `create_entity_link` |
| `pmp/api/routes/projects.py` | `PUT` | `/api/projects/{project_id}/profile` | `update_project_profile` |
| `pmp/api/routes/projects.py` | `GET` | `/api/projects/{project_id}/profit-bridge` | `get_project_profit_bridge` |
| `pmp/api/routes/projects.py` | `POST` | `/api/projects/{project_id}/progress` | `update_progress` |
| `pmp/api/routes/projects.py` | `PUT` | `/api/projects/{project_id}/settlement` | `update_settlement` |
| `pmp/api/routes/projects.py` | `GET` | `/api/projects/{project_id}/snapshots` | `list_project_snapshots` |
| `pmp/api/routes/projects.py` | `POST` | `/api/projects/{project_id}/snapshots` | `create_project_snapshot` |
| `pmp/api/routes/projects.py` | `POST` | `/api/projects/{project_id}/timesheets/settle` | `settle_timesheets` |
| `pmp/api/routes/projects.py` | `POST` | `/api/projects/{project_id}/transition` | `transition_project` |
| `pmp/api/routes/timesheets.py` | `GET` | `/api/timesheets` | `list_timesheets` |
| `pmp/api/routes/timesheets.py` | `POST` | `/api/timesheets/batch` | `create_batch` |
| `pmp/api/routes/timesheets.py` | `POST` | `/api/timesheets/review` | `review_batch` |
| `pmp/api/routes/timesheets.py` | `POST` | `/api/timesheets/settle-batch` | `settle_batch` |
| `pmp/api/routes/timesheets.py` | `DELETE` | `/api/timesheets/{entry_id}` | `delete_timesheet` |
| `pmp/api/routes/timesheets.py` | `PUT` | `/api/timesheets/{entry_id}` | `update_timesheet` |
| `pmp/api/routes/workspace.py` | `POST` | `/api/workspace/ai/analyze` | `analyze_workspace_ai` |
| `pmp/api/routes/workspace.py` | `GET` | `/api/workspace/ai/status` | `get_workspace_ai_status` |
| `pmp/api/routes/workspace.py` | `POST` | `/api/workspace/reset` | `reset_workspace_state` |
| `pmp/api/routes/workspace.py` | `GET` | `/api/workspace/state` | `get_workspace_state` |
| `pmp/api/routes/workspace.py` | `PUT` | `/api/workspace/state` | `save_workspace_state` |

## 3. SQLite 数据表与 AI 工具索引

- **SQLite 数据表（31 张，定义于 `pmp/infra/database.py`）**：`projects`, `baseline_plans`, `timesheet_entries`, `cost_and_cash_ledger`, `labor_allocations`, `process_settlements`, `change_and_risk_records`, `settlement_and_closeout`, `field_definitions`, `audit_logs`, `import_batches`, `mapping_profiles`, `project_snapshots`, `contracts`, `evidence_items`, `entity_links`, `extracted_clues`, `invoice_trackings`, `ai_triage_reports`, `compiled_ontology_rules`, `risk_cases`, `case_reviews`, `system_meta`, `investigation_audit_logs`, `canonical_entities`, `entity_aliases`, `entity_resolution_audits`, `investigation_reports`, `proactive_configs`, `proactive_tasks`, `proactive_findings`
- **深度调查工具集（7 个，定义于 `pmp/ai/investigation_tools.py`）**：`get_semantic_catalog`, `calculate_project_metrics`, `query_sql_readonly`, `query_cypher_readonly`, `get_source_evidence`, `search_policy`, `render_analysis`
- **标准问数工具集（31 个，定义于 `pmp/ai/tools.py`）**：`get_dashboard`, `list_projects`, `get_project_anomaly_panel`, `get_project_detail`, `get_overdue_and_loans_summary`, `list_timesheets`, `get_project_change_history`, `get_project_lifecycle`, `get_profit_bridge`, `get_risk_impact_graph`, `get_portfolio_correlations`, `get_policy_rules`, `get_project_attribution_tree`, `get_portfolio_forecast_sandbox`, `get_program_group_consolidation`, `get_project_ai_triage`, `trace_ontology_skeleton`, `inspect_rule_evidence`, `list_object_instances`, `graph_loss_attribution`, `graph_node_compliance`, `graph_downstream_impact`, `graph_upstream_root_cause`, `graph_portfolio_diagnosis`, `graph_field_lineage`, `graph_attachment_mapping`, `graph_overdue_field_gaps`, `list_risk_cases`, `get_data_completeness`, `find_budget_masking_projects`, `find_acceptance_at_risk_projects`

## 4. 前端模块索引

### 原生 ES Modules (`static/js/`)

| 文件 | 行数 | 导出符号 |
| --- | ---: | --- |
| `static/js/anomaly_drawer.js` | 217 | `initAnomalyDrawer`, `openAnomalyDrawer` |
| `static/js/api.js` | 244 | `getOperator`, `toWan`, `fmtMoney`, `fmtFullMoney`, `esc`, `shortName`, `alertBadge`, `toast`, …(+5) |
| `static/js/assistant.js` | 646 | `refreshAIAssistantContext`, `initAIAssistant` |
| `static/js/case_drawer.js` | 474 | `initCaseDrawer`, `closeCaseDrawer`, `openCaseDrawer` |
| `static/js/charts/base.js` | 48 | `disposeChart`, `initChart`, `wrapLabel` |
| `static/js/charts/breakdown.js` | 210 | `renderCostStructureChart`, `renderSimpleRankingChart`, `renderSixDimRadarChart` |
| `static/js/charts/dashboard.js` | 382 | `renderRiskMatrixChart`, `renderOverdueAgingChart`, `renderDashboardForecastCharts`, `renderMonthlyTrendChart`, `renderOverdueClimbingChart`, `renderCommercialFunnelChart` |
| `static/js/charts/gantt.js` | 217 | `renderProjectGanttChart` |
| `static/js/charts/profit_bridge.js` | 206 | `orderBridgeItems`, `renderProfitBridgeChart` |
| `static/js/charts.js` | 13 | - |
| `static/js/components/flowchart.js` | 521 | `roundedPolylinePath`, `polylineMidpoint`, `routeOrthogonalEdge`, `renderFlowchartCanvas`, `bindFlowchartInteractions` |
| `static/js/main.js` | 129 | `switchView`, `renderCurrentView` |
| `static/js/markdown.js` | 148 | `renderMarkdown` |
| `static/js/modals.js` | 513 | `setupNewProjectModal`, `setupAIBriefingModal` |
| `static/js/project_summary.js` | 87 | `processHealth`, `operatingFindings`, `projectVerdictParts`, `projectVerdict`, `renderOperatingFindings` |
| `static/js/route_context.js` | 60 | `parseHashWithContext`, `buildHashWithContext`, `getCurrentRouteContext` |
| `static/js/sheet_editor.js` | 635 | `parseClipboardTSV`, `mountSheetEditor` |
| `static/js/sidebar_sync.js` | 70 | `syncImpactSidebarBadges`, `syncSidebarProjectDetail` |
| `static/js/state.js` | 136 | `todayStr`, `addDaysStr`, `selectWorkflow`, `ALERT_COLORS`, `ROLE_PRESETS`, `VIEW_META`, `state`, `invalidateAllCaches` |
| `static/js/views/ai_workbench.js` | 1007 | `renderAIWorkbench` |
| `static/js/views/analytics_center.js` | 226 | `renderAnalyticsCenter` |
| `static/js/views/cases.js` | 706 | `renderCasesView`, `renderProjectCasesTab`, `syncCasesSidebarBadge` |
| `static/js/views/dashboard.js` | 936 | `renderDashboard` |
| `static/js/views/detail/ai_analysis_tab.js` | 1013 | `renderAiAnalysisTab` |
| `static/js/views/detail/analytics_tab.js` | 188 | `renderAnalyticsTab` |
| `static/js/views/detail/business_panorama.js` | 266 | `renderBusinessPanorama`, `bindBusinessPanorama` |
| `static/js/views/detail/causal_graph.js` | 326 | `mountCausalGraph`, `renderIssueChoices`, `sourceLinks`, `renderCausalEvidence` |
| `static/js/views/detail/changes.js` | 148 | `renderChangesPerspective` |
| `static/js/views/detail/evidence.js` | 336 | `renderEvidencePerspective` |
| `static/js/views/detail/evidence_sections.js` | 430 | `buildPeriodAndSettlementHtml`, `buildMilestonesAndReceivablesHtml`, `buildInvoicesAndLaborHtml`, `buildCluesAndBaselinesHtml`, `buildProfileChangesLedgersHtml` |
| `static/js/views/detail/finance.js` | 210 | `renderFinanceCard` |
| `static/js/views/detail/forecast_ai.js` | 120 | `renderAiForecastResult`, `renderAiDiagnosis` |
| `static/js/views/detail/ledger_tab.js` | 424 | `renderLedgerTab` |
| `static/js/views/detail/lifecycle.js` | 487 | `renderLifecycleWorkspace` |
| `static/js/views/detail/overview.js` | 358 | `renderOverviewPerspective` |
| `static/js/views/detail/process_issue_map.js` | 407 | `buildUnifiedWarnings`, `renderProcessIssueWorkspace` |
| `static/js/views/detail/process_tab.js` | 306 | `renderProcessTab` |
| `static/js/views/detail/rectification.js` | 189 | `renderRectificationTab` |
| `static/js/views/detail/settlement_tab.js` | 491 | `renderSettlementTab` |
| `static/js/views/detail/swimlane.js` | 244 | `renderSwimlane`, `bindSwimlane` |
| `static/js/views/detail.js` | 223 | `renderProjectDetail` |
| `static/js/views/entity_graph.js` | 512 | `renderEntityGraphSection` |
| `static/js/views/governance.js` | 704 | `renderGovernanceView` |
| `static/js/views/impact/portfolio.js` | 217 | `renderPortfolioSection` |
| `static/js/views/impact/project_flows.js` | 80 | `renderProjectSection` |
| `static/js/views/impact/shared.js` | 93 | `DIM_ORDER`, `DIM_META`, `sendPromptToAi`, `projectPillHtml`, `bindProjectPills`, `readableGapTitle` |
| `static/js/views/impact_graph.js` | 64 | `renderImpactGraphView` |
| `static/js/views/imports.js` | 1275 | `renderImportsView` |
| `static/js/views/ontology_explorer.js` | 81 | `renderProcessMapView`, `mountEmbeddedProcessMap`, `renderOntologyExplorer` |
| `static/js/views/pilot_ai.js` | 461 | `renderPilotAI` |
| `static/js/views/pilot_overview.js` | 1115 | `renderPilotOverview`, `initPilotDetailDrawer`, `openPortfolioLineageDrawer`, `openPilotDetailDrawer` |
| `static/js/views/pilot_sheet.js` | 767 | `renderPilotSheet` |
| `static/js/views/projects.js` | 279 | `renderProjectsList` |
| `static/js/views/settings.js` | 213 | `renderSettingsView` |
| `static/js/views/settlement.js` | 263 | `renderSettlementView` |
| `static/js/views/timesheet.js` | 421 | `renderTimesheetView` |
| `static/js/viz_drawer.js` | 63 | `closeVizDrawer`, `openVizDrawer` |

### 样式表 (`static/styles.css` + `static/css/`)

| 文件 | 行数 |
| --- | ---: |
| `static/styles.css` | 14 |
| `static/css/components.css` | 1123 |
| `static/css/layout.css` | 540 |
| `static/css/overlays.css` | 257 |
| `static/css/pilot.css` | 2920 |
| `static/css/tokens.css` | 71 |
| `static/css/views.css` | 5006 |

### 流程图插件源码 (`frontend-process-map/src/`)

| 文件 | 行数 |
| --- | ---: |
| `frontend-process-map/src/ProcessMapApp.tsx` | 3750 |
| `frontend-process-map/src/index.tsx` | 43 |
| `frontend-process-map/src/styles.css` | 1553 |
| `frontend-process-map/src/types.ts` | 307 |

## 5. 脚本与测试索引

### 工具脚本 (`scripts/`)

| 文件 | 行数 | 说明 |
| --- | ---: | --- |
| `scripts/gen_code_map.py` | 411 | Generate or verify the deterministic code map at docs/code-map.generated.md. |
| `scripts/sync_ontology.py` | 329 | Refresh or check locally pinned AutoOnto definitions over the local MCP endpoint. |
| `scripts/verify.sh` | 47 | Full verification script: code map freshness, JS syntax, Python compile, and pytest. |

### 回归测试 (`tests/test_*.py`)

| 文件 | 行数 | 用例数 | 说明 |
| --- | ---: | ---: | --- |
| `tests/test_architecture_e2e_refactor.py` | 558 | 14 | 端到端架构重构验收测试（覆盖全部 13 个核心场景，使用隔离临时 SQLite 数据库与伪 Neo4j 客户端）。 |
| `tests/test_compiled_rules_and_skeleton_tools.py` | 347 | 5 | 验证 PMPSystem 运行态本体规则编译闭环、占位符拦截、叶子证据与 3 个本体骨架 AI 只读工具。 |
| `tests/test_e2e_import_and_snapshots.py` | 288 | 6 | 端到端验收测试（场景 A/B/C + 全部 6 大反例 + 重复上传防重与映射复用 + 驾驶舱与详情口径一致）。 |
| `tests/test_final_5_open_questions_acceptance.py` | 335 | 5 | 最终验收测试：5 个开放式经营问题在完整数据 / 缺失数据 / 冲突与反证场景下的真实工具链与核算验证。 |
| `tests/test_forecast_and_analogues.py` | 228 | 3 | 单元测试：第一层确定性趋势外推引擎（置信度/脏数据边界/6大维度）+ 第二层历史同类项目正反案例召回 + 总览初筛。 |
| `tests/test_global_data_authenticity_and_consistency.py` | 465 | 5 | 全局数据真实性、口径一致性、防重与联动回归测试（完全基于临时隔离库，不修改生产库）。 |
| `tests/test_lifecycle.py` | 746 | 29 | - |
| `tests/test_neo4j_kg_integration.py` | 519 | 4 | - |
| `tests/test_ontology_sync_and_bindings.py` | 132 | 5 | Regression tests for AutoOnto MCP binding integrity and name-based rebinding. |
| `tests/test_p01_rules_and_tools.py` | 210 | 7 | P0-1 核心单元测试：数据缺失识别、未知科目隔离、自然月逾期、节点精准匹配、历史时点隔离、里程碑优先、AI 工具契约。 |
| `tests/test_p0_native_import.py` | 217 | 5 | - |
| `tests/test_p0_trustworthiness_and_security.py` | 410 | 6 | P0 阶段自动化验收测试：数据一致性、指标口径与筛选聚合、制度溯源、权限隔离与预算护栏。 |
| `tests/test_p0_v2_acceptance.py` | 266 | 4 | P0.1 - P0.4 核心可信度、安全切换、统一身份权限与逐条核验必过验收测试。 |
| `tests/test_p12_phase2.py` | 227 | 7 | - |
| `tests/test_p1_facts_entities_and_import.py` | 367 | 3 | P1 自动化验收测试：业务事实与事件入图、关联可信状态、实体治理与同名防误合并、导入冲突检测与幂等防重。 |
| `tests/test_p1_v2_trace_and_protection.py` | 75 | 1 | P1 实体人工驳回保护与正反向证据穿透链路验收测试。 |
| `tests/test_p2_investigation_verification_and_charts.py` | 321 | 5 | - |
| `tests/test_p2_v2_idempotency_and_workbench.py` | 95 | 2 | P2 验收测试：request_id 幂等防重、报告服务端强制核验防伪造、追问幂等与导出兼容。 |
| `tests/test_p3_proactive_analysis.py` | 254 | 4 | P3 主动经营分析阶段自动化测试（临时隔离库 + Mock LLM / 离线降级）。 |
| `tests/test_p4_v2_architecture_and_clean_start.py` | 93 | 3 | P4 架构级验收测试：解除 AutoOnto 运行依赖、纯净空库启动、CLI 演示数据初始化、前端五入口收敛。 |
| `tests/test_phase1_deep_investigation.py` | 459 | 11 | Phase 1 自主深度调查 Agent 底座验收测试（SQL/Cypher 护栏、6 个通用原语、流式循环与接口）。 |
| `tests/test_phase1_process_and_bridge.py` | 269 | 5 | Phase 1 (P0) 自动化验收测试： |
| `tests/test_phase2_entity_graph.py` | 325 | 6 | Phase 2 实体关系图谱升级回归与契约测试。 |
| `tests/test_phase3_clues_and_review.py` | 163 | 3 | Phase 3 自动化验收测试： |
| `tests/test_pilot_reconcile.py` | 789 | 12 | 极简盘账（云安全部 Demo 第 2 轮升级）自动化验收测试。 |
| `tests/test_plan_execute_investigation.py` | 666 | 9 | Plan-and-Execute AI 经营分析重构回归测试与优化前后量化对照。 |
| `tests/test_v3_gap_fixes.py` | 196 | 5 | v3.0 缺口闭环专项回归测试（严格对照《系统升级设计方案 v3.0》12 处缺口逐项验证）。 |
| `tests/test_v3_phase1_attribution.py` | 446 | 10 | v3.0 Phase 1（v2.9.0 归因定位与反线下循环底座）回归测试集。 |
| `tests/test_v3_phase2_forecast_sandbox.py` | 164 | 3 | v3.0 Phase 2（v2.10.0 联动式不作为预测与公司沙盘）回归测试集。 |
| `tests/test_v3_phase3_ai_triage.py` | 192 | 3 | v3.0 Phase 3（v3.0.0 AI 情境研判大脑与工程护栏）回归测试集。 |
| `tests/test_v4_business_acceptance.py` | 728 | 16 | v4.0 独立业务验收测试集（覆盖《销售项目管理办法》15 大核心业务场景、P0–P3 能力及前后端一致性）。 |
