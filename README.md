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
新版可用 Excel、CSV 或直接粘贴经营表格。12 步体检库使用独立的 SQLite 文件，凭据原件保存在数据库同目录的 `evidences/`。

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