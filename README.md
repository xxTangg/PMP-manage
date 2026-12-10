# PMP-manage

销售项目管理办法 MVP — 经营预警与异常闭环工作台。

## 功能

- 经营驾驶舱：项目风险矩阵、回款逾期账龄、成本与利润预测（EAC）、月度双口径趋势
- 项目台账与立项：9 类业务、规模分级、状态机与确定性规则卡点
- 项目详情工作台：基线多版本留痕、工时分摊、收支台账、变更与整改闭环、审计留痕
- 一日一填报：批量工时填报、一键审核、月度人工成本归集
- 决算与复盘归档：验收/决算核对、归档清单、正常/异常关闭校验
- AI 经营风险简报（可选接入 OpenAI 兼容协议大模型，未配置时自动降级为确定性规则简报）

## 技术栈

- 后端：Python 3.11 · FastAPI · Uvicorn · Pydantic · SQLite（零外部服务依赖）
- 前端：原生 ES Modules · 离线 ECharts
- 部署：Docker / docker compose

## 快速开始（Docker）

```bash
docker compose up -d --build
```

默认访问 http://127.0.0.1:8080（可通过 `.env` 中 `PMP_PORT` 修改宿主机端口），接口文档见 `/docs`。

首次启动自动灌入 12 条演示数据，数据持久化在 `./data/pmp_lifecycle.db`。
可用 Excel、CSV 或直接粘贴经营表格。凭据原件保存在数据库同目录的 `evidences/`。

## AutoOnto 规格同步

PMP 从 `ontology_bundle.json` 读取已发布的本体、流程和交接网络，通过 `autoonto-bindings.json` 映射本地 SQLite 记录。启动、导入和归因均使用本地规格。同步只读取模型定义，经营台账和凭据留在本地。

配置本机 AutoOnto 的访问令牌到环境变量 `AUTOONTO_TOKEN` 后执行：

```bash
python scripts/sync_ontology.py --check  # 检查发布版本、哈希和字段差异
python scripts/sync_ontology.py          # 刷新本地规格及版本锚定
```

## 本地运行

```bash
pip install -r requirements.txt
python3 run.py            # 默认 127.0.0.1:8080
python3 run.py --reset-demo   # 重置并重新灌入演示数据
```

## 可选：接入大模型

在 `.env` 中配置后重启容器：

```
AI_BASE_URL=https://your-endpoint/v1
AI_API_KEY=sk-...
AI_MODEL=gpt-4o-mini
```
