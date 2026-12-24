# PMPSystem — 销售项目管理系统 / AI 自主经营分析系统

基于企业《销售项目管理办法》构建的轻量级经营分析与风险诊断系统。采用 **SQLite 原始事实与确定性核算 + Neo4j 业务关系图谱 + 可控只读 AI 深度调查** 架构，支持多期台账接入、制度规则体检、毛利/回款归因、跨项目实体关系追溯与主动经营发现。

## 核心能力

- **经营驾驶舱**：公司级风险矩阵、毛利/成本偏差、逾期回款账龄、跨期快照对比与组合关联视图。
- **风险诊断与闭环**：基于确定性规则与 12 步生命周期校验暴露异常，沉淀可跨期追踪的经营问题（`RiskCase`）与复核留痕。
- **项目全景与单项目工作区**：覆盖概览预测（EAC/同类镜鉴）、收支与发票台账、流程/因果图、问题与凭据证据、决算核验及单项目 AI 深度分析。
- **AI 经营分析与经营问数**：支持多轮自主调查（只读 SQL/Cypher、确定性指标核算、原始凭据核查、制度检索）、报告核验持久化与追问、主动扫描发现，以及无外部模型时的离线确定性问答兜底。
- **数据中心**：支持 Excel 上传、智能字段映射、在线表格编辑、预览校验与幂等入库，写入后自动触发 Neo4j 业务图谱同步。
- **制度与口径 / 关系查询**：内置独立业务知识库（`pmp/domain/knowledge/`）、运行态规则干跑与启用、跨项目实体消歧及证据链追溯。
- **试点盘账与原型工作区（v6.0）**：提供 14 列 3 分区跨年盘账、4 层字段血缘溯源与纯内存 What-If 试算接口（`/api/pilot/*`），以及当前 `/` 首页挂载的自包含全字段台账原型工作区与持久化接口（`/api/workspace/*`）。

## 技术栈

- **后端**：Python 3.11 · FastAPI · Uvicorn · Pydantic · openpyxl
- **存储**：SQLite（`data/pmp_lifecycle.db`）+ Neo4j 5.26 Community（业务关系图谱）
- **AI 接入**：OpenAI 兼容接口（默认对接 DeepSeek 官方 API，未配置时自动降级为确定性规则与离线问答）
- **前端**：原生 ES Modules · 离线 ECharts · 离线 React 流程图插件（源码位于 `frontend-process-map/`）

## 快速启动

### 方式一：Docker Compose（推荐，含 Neo4j）

```bash
cp .env.example .env   # 按需填写 DEEPSEEK_API_KEY 与端口
docker compose up -d --build
```

- 页面地址：`127.0.0.1:8080`（可通过 `.env` 中 `PMP_PORT` 调整）
- 接口文档：`127.0.0.1:8080/docs`
- Neo4j 浏览器：`127.0.0.1:17474`（Bolt 端口 `17687`）
- **默认干净空库启动**（`PMP_SEED_DEMO=0`）；如需灌入演示数据，可在 `.env` 中设置 `PMP_SEED_DEMO=1`。

### 方式二：本地运行

```bash
pip install -r requirements.txt

# 默认干净空库启动（127.0.0.1:8080，SQLite 默认为 data/pmp_lifecycle.db）
python3 run.py

# 显式灌入演示数据启动
python3 run.py --seed-demo

# 重置数据库并重新灌入演示数据
python3 run.py --reset-demo
```

> 本地运行如启用图谱多跳查询，需启动 Neo4j 并配置 `NEO4J_HTTP_URL`、`NEO4J_USER`、`NEO4J_PASSWORD`（参见 `docker-compose.yml`）。

## 环境变量说明

核心配置项见 `.env.example` 与 `docker-compose.yml`：

- `PMP_PORT`：Web 服务端口（默认 `8080`）
- `PMP_DB_PATH`：SQLite 数据库路径（默认 `data/pmp_lifecycle.db`）
- `PMP_SEED_DEMO`：启动时是否灌入演示数据（默认 `0`）
- `DEEPSEEK_API_KEY` / `DEEPSEEK_BASE_URL` / `DEEPSEEK_MODEL`：大模型 API 配置（默认模型 `deepseek-flash`）
- `NEO4J_HTTP_URL` / `NEO4J_USER` / `NEO4J_PASSWORD`：Neo4j 图谱服务连接配置

## 开发验证与代码索引

```bash
# 运行完整验证（代码索引一致性 + 前端 JS 语法 + 后端编译 + pytest 回归）
bash scripts/verify.sh

# 更新或校验自动生成的代码索引
python3 scripts/gen_code_map.py
python3 scripts/gen_code_map.py --check
```

## 文档导航

- `AGENTS.md`：AI 协作入口、功能快速路由、架构红线与增量文档维护规范
- `docs/product-consensus.md`：最小功能闭环产品共识（16 核心字段、新制度四级预警、双视角经营与 PMP 分析、AI 智能问数规范）
- `docs/architecture.md`：当前系统架构、模块职责、核心数据流与前后端调用关系
- `docs/code-map.generated.md`：脚本自动生成的模块、API 路由、数据表与关键符号索引
- `制度文件/项目管理制度梳理.md`：《销售项目管理办法》制度参考原文
