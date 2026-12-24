# PMPSystem V1 最小功能闭环产品共识与开发指导书

> **文档状态**：**尚未进入代码开发** —— 本文档是后续 V1 最小功能闭环开发的**唯一权威指导文档**（Single Source of Truth）。
> **适用对象**：后续参与开发、评审与测试的工程师及 AI 编程助手。
> **制度依据**：[项目管理制度梳理.md](../制度文件/项目管理制度梳理.md)（《销售项目管理办法》版次 1，65 条、20 个附件）。
> **现状架构**：[architecture.md](architecture.md) · 精确路由/符号/表清单：[code-map.generated.md](code-map.generated.md)。

---

## 1. 文档定位、当前开发状态与改造边界

### 1.1 产品定位与双重使命
- **目标用户**：非计算机背景的业务领导与一线项目人员（零代码门槛，保留 Excel 填报手感）。
- **双重使命**：
  1. **盘点历史旧账**：兼容过去管得不好、数据不全、粗颗粒度、只有大概估算数的老项目，绝不逼人编造假 WBS 或假工时。
  2. **以新规照旧账**：以刚发布的《销售项目管理办法》（版次 1，65 条）红线为标尺诊断历史数据，既作为自我复盘入口，又在真实痛点中推动新制度自然落地。
- **V1 阶段边界**：先确保 **1 个人跑通完整闭环**（免登录、不做复杂多角色权限），拿到领导认可后再向下推广多人账号与行级权限隔离。

### 1.2 复用与改造边界（防止开发走弯路）

| 分类 | 具体对象 | V1 处理策略 |
| --- | --- | --- |
| **核心复用（底座）** | SQLite 核心表：`projects`、`baseline_plans`、`cost_and_cash_ledger`、`change_and_risk_records` | 直接复用，不另起炉灶新建冗余业务表。 |
| **核心复用（制度）** | `pmp/domain/config.py`（9 类业务与默认毛利控制线、30/300/1000 万规模划档、四级预警阈值） | 直接作为唯一制度常量源引用，严禁前后端重复硬编码。 |
| **核心复用（试点层）** | `pmp/api/routes/pilot.py`、`pmp/application/pilot_service.py`、`pmp/domain/pilot_diagnosis.py`、`pmp/domain/pilot_lineage.py`、`pmp/ai/pilot_analyst.py`、`pmp/application/excel_tables.py`、`pmp/infra/pilot_seed.py` | 在现有试点底座上按本文档第 2–5 章规格增量升级。 |
| **统一入口（待接管）** | 当前 `/` 首页自包含原型 `static/index.html` 与粗暴截断 JSON 的 `/api/workspace/ai/analyze` | 后续开发时以 V1 最小闭环前端统一接管 `/` 首页，彻底结束三套前端并存的分裂状态；在改造前勿随意改动现有 `static/index.html`。 |
| **V1 明确不做 / 隐藏** | 登录认证与多角色 RBAC、OA 多级审批流/派单流转、Neo4j 实体消歧图谱、本体规则编译器、每日工时单审批流、10 级岗位内外部费率表 | 保留后端兼容但不进入 V1 界面，不作为填报前置门槛。 |

### 1.3 四条开发铁律
1. **万元含税统一口径**：前端所有金额录入、展示与导出统一默认 **万元（含税）**；后端 SQLite 仍按 **元** 存储（换算关系：`1 万元 = 10,000 元`），不做复杂税率折算。
2. **严格区分 `None` 与 `0.0`**：所有数值字段留空解析为 `None`（未知 / 未填报），真实填写 `0` 解析为 `0.0`（确认为零）。缺数严禁用 `0` 静默凑假盈利。
3. **数出同源、看板只读**：总览大屏全部由确定性 Python 引擎计算并锁死只读，严禁提供手工覆盖看板数字的入口；点击任意指标或预警可溯源至底表字段。
4. **AI 只做编排、解释与参数化取数**：所有金额、比率、预警、PMP 指标与制度判定一律由确定性 Python 代码算出；AI 仅调用预定义只读函数并填筛选参数，禁止自由 SQL 或把大 JSON 截断塞给模型心算。

---

## 2. 数据契约（Data Contract）

### 2.1 金额与日期格式规范
- **金额**：输入支持整数/小数（最多保留 2 位万元展示）；若粘贴字符串含“元”字按元解析，否则默认按万元解析（沿用 `_parse_wan_to_yuan` 语义）。
- **日期**：
  - `start_date` / `actual_acceptance_date`：兼容 `YYYY`、`YYYY-MM`、`YYYY-MM-DD`（老项目记不清月日时可仅填年份如 `2024`，计算工期/账龄时分别按年中 `07-01` 或月初 `01` 保守近似并在来源说明中注明）。
  - `planned_end_date`：标准 `YYYY-MM-DD`（兼容导入 `YYYY-MM` 按月末处理）。
- **文本清理**：去首尾空白与控制字符；负责人、状态、业务类型、归类、盘清度统一走枚举/下拉规范化。

### 2.2 16 个核心字段完整技术映射表

| # | 中文名 | API 键名 | 类型/单位 | 必填 | 合法枚举 / 范围 | 数据库落库位置 | Excel 导入同义词 | 留空行为（`None` / `""`） |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | **项目名称** | `name` | string | **必填** | 非空唯一（或 `(name)` 去重） | `projects.name` | 项目名称 / 项目名 / 项目 | 校验拦截，不可为空 |
| 2 | **客户 / 甲方** | `customer_name` | string | 选填 | 自由文本 / 下拉复用已有客户 | `projects.customer_name` | 客户/甲方 / 甲方 / 客户名称 / 客户 | 允许留空，按甲方聚合时归入“未填客户” |
| 3 | **负责人** | `owner` | string | **必填** | 下拉锁定（支持新增负责人） | `projects.project_manager` | 负责人 / 项目经理 / 项目负责人 / PM | 校验拦截，不可为空 |
| 4 | **业务类型** | `business_type` | string | 选填 | `config.BUSINESS_TYPES`（制度 9 类） | `projects.business_type` | 业务类型 / 业务分类 / 项目类型 | 留空不映射默认分类（不得静默强改系统集成） |
| 5 | **项目归类** | `project_origin` | string | 选填 | `历史存量` / `新立项` | `projects.custom_fields.project_origin` | 项目归类 / 新老分类 / 存量或新增 | 归入 `未分类`，不阻塞计算 |
| 6 | **合同金额(万含税)** | `contract_wan` | float \| None（万元含税） | 选填 | `≥ 0` | `projects.contract_amount`（元） | 合同金额(万) / 合同额 / 签约金额 | `None`/0 且 `total_cost > 0` 触发第 7 条“无合同先实施” |
| 7 | **目标成本/预算(万)** | `target_cost_wan` | float \| None（万元含税） | 选填 | `≥ 0` | `baseline_plans.total_target_cost`（元） | 目标成本/预算(万) / 目标成本 / 预算 | 触发 **方案 2** 降级试算（见 3.3），并显性标注参考值 |
| 8 | **累计已投入(万)** | `total_cost_wan` | float \| None（万元含税） | 选填 | `≥ 0` | `cost_and_cash_ledger`（支持 `cost_unsplit` 粗总投入，或 `人工/外协/采购` 汇总） | 累计已投入(万) / 实际成本 / 总投入 | `cost_source="missing"`，判灰灯 `数据不全`（黑盒未报账） |
| 9 | **累计已开票(万)** | `invoiced_wan` | float \| None（万元含税） | 选填 | `≥ 0` | `cost_and_cash_ledger`（`entry_type='开票记录'`） | 累计已开票(万) / 已开票 / 开票金额 | 留空不做开票率与“已开票未回款”判定 |
| 10 | **累计已回款(万)** | `received_wan` | float \| None（万元含税） | 选填 | `≥ 0` | `cost_and_cash_ledger`（`entry_type='回款到账'`） | 累计已回款(万) / 已回款 / 累计实收 | 留空 ≠ `0.0`，不误计零回款 |
| 11 | **预计还要花(万)** | `etc_wan` | float \| None（万元含税） | 选填 | `≥ 0` | `baseline_plans.etc_cost`（元，原生区分 `None` 与 `0.0`） | 预计还要花(万) / 剩余完工成本 / ETC | 未结项且非暂停时留空防假盈利、标缺数 |
| 12 | **当前状态** | `pilot_status` | string | **必填** | 6 态：`无合同先实施` / `执行中` / `待验收` / `已验收未结清` / `已结项` / `暂停/搁置` | `projects.custom_fields.pilot_status`（同步 `projects.status`） | 当前状态 / 项目状态 / 状态 / 阶段 | 默认 `执行中` |
| 13 | **大致进度(%)** | `progress_pct` | float \| None（`0..100`） | 选填 | `0` 至 `100` | `projects.custom_fields.progress_pct` | 大致进度(%) / 当前进度 / 进度% / 完成度 | 留空不做进度倒挂 / EVM 对比 |
| 14 | **启动年月 / 计划完工日** | `start_date` / `planned_end_date` | string | 选填 | 见 2.1 日期规范 | `projects.start_date` / `projects.end_date` | 启动年月 / 启动日期；计划完工/验收日 / 完工日 | 缺启动年月不做时间线性 `PV/SPI`；缺完工日不算超期 |
| 15 | **卡点备注 + 过会标记** | `note` / `meeting_tag` | string | 选填 | `meeting_tag`: `""` / `需拍板` / `需协调`（兼容备注前缀 `[需拍板]` / `[需协调]`） | `projects.custom_fields.note`（与既有解析函数兼容） | 卡点/备注 / 卡点 / 备注 / 过会标记 | 留空不阻塞 |
| 16 | **数据盘清度** | `data_clarity` | string | 半自动 | `数据不全` / `大概估算` / `已盘清` | `projects.custom_fields.data_clarity` | 数据盘清度 / 盘清状态 / 可信度 | 由后端校验规则动态计算与约束（见 2.4） |

> **状态映射说明（`pilot_status` ↔ 核心 `projects.status`）**：
> `无合同先实施` → `已立项执行`；`执行中` → `已立项执行`；`待验收` → `验收中`；`已验收未结清` → `决算中`；`已结项` → `已关闭`；`暂停/搁置` → `已立项执行`（保留 `custom_fields.pilot_status="暂停/搁置"` 供诊断层精准隔离僵尸/挂起项目，待后续若核心状态枚举扩展再对齐）。

### 2.3 单项目抽屉轻量制度属性（3 项，均选填、0 前置门槛）

| 中文名 | API 键名 | 类型 / 合法值 | 落库位置 | 制度作用 |
| --- | --- | --- | --- | --- |
| **分支机构 / 部门** | `branch` | string（参考 `config.BRANCHES`） | `projects.branch` | 对齐新制度第 4/17/44/49 条二级督办主体，为后续多部门推广预留。 |
| **是否战略性项目** | `decision_type` | `非战略性项目`（默认）/ `战略性项目` | `projects.decision_type` | 对齐新制度第 3/5 条，区分战略让利项目（提示需核查特批，不误判为管理失控）。 |
| **实际验收年月** | `actual_acceptance_date` | `YYYY-MM` 或 `YYYY-MM-DD` | `projects.custom_fields.actual_acceptance_date` | 精确计算新制度第 49 条回款逾期 `1 / 3 / 6 / 9` 个月账龄（留空时退回用 `planned_end_date` 估算并标明口径）。 |

### 2.4 数出同源回填优先级与半自动盘清度规则

为确保“极简模式”与“专业模式”永远只有一套账，**明细一旦录入即单向覆盖汇总，主表单元格加锁并显示角标来源**：

1. **投入成本来源（`cost_source`）**：
   - `detail_sum`：专业模式录入了成本三项（`人工` / `外协` / `采购及其他`）或分年度明细流水 → `total_cost = sum(明细)`，主表「累计已投入」自动只读并标注“由明细汇总”。
   - `coarse_total`：未拆明细，老项目直接在主表填写大概总投入（`cost_unsplit=True`）→ 正常参与盈亏/垫资核算，风险标签附加 `成本结构未拆`。
   - `missing`：既无明细也无粗总投入 → `total_cost = None`。
2. **项目进度来源（`progress_source`）**：
   - `milestone_sum`：专业模式录入了带权重的 `baseline_plans.milestones`（至少 1 项且总权重 `> 0`）→ `progress_pct = round(sum(w_i * p_i) / sum(w_i), 1)`，主表「大致进度%」自动只读并标注“由里程碑汇总”。
   - `manual`：未录里程碑，直接取主表手填 `custom_fields.progress_pct`。
   - `missing`：两者皆空 → `progress_pct = None`。
3. **数据盘清度半自动约束（`data_clarity`）**：
   - **核心必核项集合**：
     - `contract_wan`（仅当 `pilot_status != "无合同先实施"` 且无正式合同时缺失计入缺口）；
     - `total_cost_wan`（任何状态均必核）；
     - `received_wan`（任何状态均必核，真未回款须显式填 `0`）；
     - `etc_wan`（仅当 `pilot_status` ∉ `{"已结项", "暂停/搁置"}` 时必核）。
   - **锁定规则**：若 `missing_fields` 非空，后端**强制返回 `data_clarity = "数据不全"`**（即便用户试图手改 `已盘清` 也不予通过并提示具体缺项）；若 `missing_fields` 为空，默认 `大概估算`，经人工核准后可切换为 `已盘清`。

---

## 3. 确定性核算、方案 A 四级预警与双视角 PMP 引擎规格

所有计算均在 `pmp/domain/pilot_diagnosis.py`（或新抽取的纯确定性模块）执行，输入金额统一为 **元**，输出同时包含 `*_wan`（万元，保留 2 位小数）与口径标注字段。

### 3.1 基础财务与工期公式

| 指标 | 公式（严格处理 `None`） | 备注 / 制度依据 |
| --- | --- | --- |
| `scale_level` | 复用 `determine_scale_level(contract_amount)`：`≥1000万 重大` / `300–1000万 中型` / `30–300万 小型` / `<30万 零星` | 制度第 3 条；`contract_amount` 为 `None`/0 时返回 `未定档` |
| `net_advance`（净垫资） | `total_cost − received`（若 `total_cost is None` 则 `None`；`received is None` 按未知另标缺口，仅在确认数值后算） | `> 30 万` 且占 `total_cost > 40%` 判严重垫资 |
| `invoiced_uncollected`（已开票未回款） | `max(0, invoiced − received)`（任一为 `None` 返回 `None`） | 区分“干完不开票”与“开票不给钱” |
| `accepted_uncollected`（已验收未回款） | 若状态 ∈ `{"已验收未结清", "已结项"}` 且 `contract > 0`：`max(0, contract − (received or 0))`；否则 `0` | 制度第 49/51 条 |
| `overdue_days`（超期未验收天数） | 若状态 ∈ `{"已结项", "已验收未结清", "暂停/搁置"}`：`0`；否则 `max(0, (as_of − planned_end_dt).days)` | 缺 `planned_end_dt` 返回 `0` |
| `days_to_acceptance` | 同上适用状态下 `(planned_end_dt − as_of).days`；否则 `None` | `0..30` 为“30天内待验收” |
| `schedule_lag_pct`（进度滞后比例） | `((as_of − start_dt).days − (planned_end_dt − start_dt).days) / (planned_end_dt − start_dt).days × 100%`（计划工期 `> 0` 且未验收/未结项/未暂停） | 制度第 17 条 |
| `receivable_overdue_months`（回款逾期月数） | 对已验收未结清/已结项且 `received < contract` 的项目，按自然月计算 `actual_acceptance_date`（缺则退回 `planned_end_date`）至 `as_of` 的整月数 | 制度第 49 条；注明是否退回使用计划完工日 |

### 3.2 方案 A：新制度四级预警与合并优先级铁律

全系统统一输出 **6 态色标**（`alert_level`）与对应督办主体（`escalation_owner`）：

| 色标 | `alert_level` | 督办主体 | 命中条件（任一命中即取最高级） | 对应新制度条款 |
| --- | --- | --- | --- | --- |
| 🔴 **红** | `红` | 总经理办公会 / 分管领导 | ① 已铁定亏损（`total_cost > contract`）或预计亏损（`EAC_reported > contract`，毛利 `< 0%`）<br>② 无合同先实施且 `total_cost > 0`<br>③ 进度滞后比例 `≥ 75%` 或终验里程碑逾期 `≥ 6 个月`<br>④ 回款逾期 `≥ 9 个月`（`accepted_uncollected > 0`） | 第 7、17、44、49 条 |
| 🟠 **橙** | `橙` | 项目管理部专项督办 | ① 实际成本超目标预算 `≥ 10%`（仅 formal_budget）<br>② 预测毛利率 `< 3%`（未亏）<br>③ 进度滞后 `50% ≤ lag < 75%` 或终验逾期 `3–6 个月`<br>④ 回款逾期 `6–9 个月`<br>⑤ `已结项` 但尚余未回款（`received < contract`）提示违反第 51 条关闭条件 | 第 17、37、44、49、51 条 |
| 🟡 **黄** | `黄` | 分支机构跟踪督办 | ① 实际成本超目标预算 `5% ≤ overrun < 10%`（或 `EAC_reported > target_cost` 未亏）<br>② 进度滞后 `25% ≤ lag < 50%` 或终验逾期 `2–3 个月`<br>③ 回款逾期 `3–6 个月`<br>④ `30 天内待验收`、严重垫资（未红橙）、或备注含 `[需协调]`<br>⑤ 预测毛利率低于业务基准线且非红橙 | 第 3、17、37、44、49 条 |
| 🔵 **蓝** | `蓝` | 项目经理自行整改 | ① 进度轻度滞后 `0% < lag < 25%` 或终验逾期 `1–2 个月`<br>② 回款逾期 `1–3 个月`<br>③ 备注含 `[需拍板]` 但暂未达红/橙/黄阈值 | 第 17、44、49 条 |
| 🟢 **绿** | `绿` | 常规受控 | 核心核算数齐备（无 `missing_fields`）且未触发任何红/橙/黄/蓝条件 | — |
| ⚪ **灰** | `灰` | 待补数盘清 | 未触发任何确定性 **红/橙** 条件，但存在影响盈亏判定的核心缺失（投入全空，或未结项缺 `etc_wan` 且无硬超支/无合同失血） | — |

**特殊合并与例外铁律**：
1. **严禁靠漏填躲红灯**：已触发硬亏损（`total_cost > contract`）、无合同失血、严重超期/逾期等确定性 **红/橙** 预警的项目，即使缺失 `etc_wan` 或人工明细，**必须保持红/橙色标**，同时附加 `missing_fields[]` 与 `疑似漏报人工` 等标签提示。
2. **战略性项目标记**：`decision_type == "战略性项目"` 且仅因低毛利触发预警时，仍保留真实风险等级与金额敞口，但附加标签 `战略性项目（请核查低毛利特批）`，避免复盘误伤战略让利项目。
3. **暂停/搁置隔离**：`pilot_status == "暂停/搁置"` 的项目不再按“超期未验收”累加进度滞后红灯；但若已有沉没投入或未回款，保留历史敞口并打标 `挂起/僵尸待清理`。
4. **第 52 条强制复盘清单**：满足 `scale_level == "重大"`（≥1000 万）**或** `alert_level == "红"` 的项目，自动标记 `requires_retrospective = True`。

### 3.3 方案 2：缺 `目标成本(BAC)` 降级规则与 10 项 PMP 指标精确公式

#### A. `BAC` 来源四态（已拍板采用方案 2）
- `formal_budget`：`target_cost_wan` 已填且 `> 0` → `BAC = target_cost`；`bac_note = "立项批复目标成本"`。
- `policy_benchmark`：`target_cost_wan` 缺失，但 `contract > 0` 且 `business_type` 命中 `config.DEFAULT_MARGIN_BY_BUSINESS_TYPE` → `BAC = contract × (1 − default_margin_rate / 100)`；`bac_note = "无立项预算，按制度基准推算参考值（参考毛利率 X%）"`。
- `contract_floor`：`target_cost_wan` 缺失且未填有效 `business_type`，但 `contract > 0` → `BAC = contract`；`bac_note = "无立项预算与业务类型，按合同额保本底线推算参考值"`。
- `unavailable`：合同额与目标成本均缺失 → `BAC = None`，不做 CPI/EAC/TCPI 计算。

> **强约束**：凡 `bac_source != "formal_budget"`，前端（两种模式）及 AI 汇报均必须显性标注 `bac_note`，严禁冒充正式预算基线。

#### B. 10 项 PMP 宏观指标公式与边界处理

| 指标 | 公式 | 前置条件 / 除零边界 | 精度说明 |
| --- | --- | --- | --- |
| `AC` | `total_cost` | `total_cost is not None` | 精确（或粗总投入） |
| `EV` | `BAC × (progress_pct / 100)` | `BAC` 与 `progress_pct` 均非空 | 项目级宏观挣值 |
| `PV` | **若录有里程碑**：按计划日已到期里程碑权重和 × `BAC`；**否则线性近似**：`BAC × clamp((as_of − start_dt) / (planned_end_dt − start_dt), 0, 1)` | 缺日期则 `None` | 注明 `linear_approx` / `milestone_exact` |
| `CPI` / `CV` | `CPI = EV / AC`；`CV = EV − AC` | `AC > 0` 才算 `CPI` | 成本绩效指数与偏差 |
| `SPI` / `SV` | `SPI = EV / PV`（线性时等价 `progress_pct / time_elapsed_pct`）；`SV = EV − PV` | `PV > 0` 才算 `SPI` | 近似值需标注 |
| `EAC_reported`（自报轨） | `AC + ETC` | `AC` 非空且 `ETC` 非空（已结项 `ETC=0`） | 直接基于项目经理填报 |
| `EAC_efficiency`（效率轨） | `BAC / CPI` | `CPI > 0` 且 `progress_pct >= 10%`（防止早期极小进度噪音放大） | 按当前花钱速度外推 |
| `VAC` | `BAC − EAC_preferred`（同时输出 `contract − EAC_preferred` 作预测毛利） | 优先 `EAC_reported`，若缺则用 `EAC_efficiency` 并明示 | 完工成本偏差 |
| `TCPI_budget` | `(BAC − EV) / (BAC − AC)` | 若 `BAC − AC <= 0`：返回 `None` 及 `tcpi_status = "unachievable_over_budget"` | 保预算尚需效率 |
| `TCPI_contract` | `(BAC − EV) / (contract − AC)` | 若 `contract − AC <= 0`：返回 `None` 及 `tcpi_status = "already_loss"` | 保不亏尚需效率 |
| `EDAC` | `planned_duration_days / SPI` | `SPI > 0` 且计划工期 `> 0` | 完工工期推演（线性近似） |
| 漏斗剪刀差 | 对比 `progress_pct` vs `invoiced / contract × 100` vs `received / contract × 100` | `contract > 0` | 定位断在开票还是回款 |
| PPM 四象限 | 气泡图坐标 `(SPI, CPI)`，气泡大小 = `contract_wan`，颜色 = `alert_level`（红/橙/黄/蓝/绿） | `SPI` 与 `CPI` 均有效 | 缺指标项目另列清单不强画 |
| 估算置信度 | `已盘清 + formal_budget + detail_sum + milestone_sum` → `高`；`已盘清 + formal_budget` → `较高(±15%)`；`大概估算` 或 `policy_benchmark` → `中(±30%宏观估算)`；`数据不全` → `低(仅参考)` | 始终输出 | 防粗账装精密 |

#### C. 默认极简模式直接展示的白话 PMP 结论（已拍板，禁用英文缩写）
1. **双轨测谎（剩余投入疑似低估）**：当 `EAC_efficiency` 与 `EAC_reported` 均有效，且 `EAC_efficiency − EAC_reported > max(100_000 元, 0.15 × BAC)` 时，直接输出：
   > `剩余投入疑似低估 {gap_wan} 万（按目前花钱速度干完约需 {eac_eff_wan} 万）`
2. **救回难度预警**：当 `TCPI_budget > 1.30` 或 `tcpi_status == "unachievable_over_budget"` 时，直接输出：
   > `靠常规推进已极难挽回预算，建议过会拍板止损或谈变更`
3. **投入进度倒挂**：当 `BAC > 0`、`AC / BAC >= 0.50` 且 `(AC / BAC) − (progress_pct / 100) >= 0.25` 时，直接输出：
   > `钱花太快、活干太慢（预算已花 {spend_pct}%，进度仅 {prog_pct}%）`

#### D. 必须开启专业模式补明细才能精确升级的 3 项边界（诚实标注）
1. **非线性 `PV` / 精确 S 曲线**：依赖专业模式补齐 4–6 个里程碑权重与计划日（或分期预算）；
2. **关键路径（CPM）与子模块/岗位工时归因**：依赖专业模式补齐轻量 WBS 或成本三项明细；
3. **`EMV` 量化风险储备与新制度第 12 条 `10% / 20%` 变更基线漂移**：依赖专业模式补齐变更签证与风险登记。

### 3.4 5 类精准病因、跨项目组合聚合与覆盖率铁律

1. **5 类精准病因切分（直指动作与责任角色）**：
   - `no_contract_bleed`（**无边界纯失血**）：`合同空/0` 或 `无合同先实施`，且 `total_cost > 0` → 找销售/商务：停工止血或限期补签正式合同。
   - `cost_overrun`（**干活超支失控**）：`total_cost > contract` 或 `EAC > contract` 或超目标预算 → 找项目经理：控范围、撤冗余驻场、控外协、谈变更。
   - `internal_billing_stuck`（**内部收尾卡壳**）：`progress_pct >= 85%` 或状态 ∈ `{"待验收", "已验收未结清"}`，且 `invoiced < contract × 0.8` → 找交付负责人：限期推进验收与开票。
   - `external_collection_risk`（**外部催收坏账风险**）：`invoiced_uncollected >= 20万`（或 ≥ 合同额 20%），或回款逾期 `≥ 3 个月` → 找销售+高层出面商务施压催收。
   - `cash_vampire`（**现金流吸血鬼**）：账面预计盈利 `> 0`，但 `net_advance > 30万` 且占 `total_cost > 40%` → 找财务+商务：盯紧回款节点缓解资金占压。
2. **跨项目全局透视维度**：
   - 历史存量 vs 新立项双轨对照；
   - 按 `customer_name`（甲方信用与盈亏汇总）；
   - 按 `owner`（负责人负荷、红橙灯与缺数汇总）；
   - **过会优先级排序**：最快能回血 Top N（按 `accepted_uncollected` / `invoiced_uncollected` 降序）+ 最急需止血 Top N（按无合同失血 / 预计亏损金额 / 倒挂缺口降序）；
   - **历史烂账盘清进度战报**（已盘清 / 大概估算 / 数据不全计数 + 每位负责人待补缺口明细）；
   - **新制度红线命中账单**（按第 2–3 / 5–7 / 17 / 37 / 44 / 49–51 / 52 条汇总命中项目数与涉及敞口）+ 第 52 条必复盘清单。
3. **聚合覆盖率铁律**：所有组合统计（总盈亏、加权毛利率、平均 CPI/SPI 等）均必须同时返回 `covered_count`、`total_count`、`excluded_projects`（包含项目名与缺项原因），严禁把局部样本统计冒充全盘定论。

---

## 4. 前端信息架构与页面交互规格

- **统一 `/` 入口**：左侧固定 **5 个核心入口** + 右上角全局 **「专业模式」开关**（默认关闭，状态存入 `localStorage`）：
  1. **`00 · 过会驾驶舱`（默认首页，只读防手改）**
     - 顶栏：极简/专业视角切换指示、统计截止日、导出诊断报告（Excel）、去填报底表；
     - 第一排：核心财务盘子 KPI（合同额 / 已投入 / 已开票 / 已回款 / 净垫资 / 预计总盈亏，强带覆盖率）+ **方案 A 6 态预警分布（红/橙/黄/蓝/绿/灰）** + **账目盘清率** + 关键节点倒计时（已超期 / 30 天内待验收 / 无合同先实施 / 暂停搁置，点击直达筛选）；
     - 第二排：项目推进明细表（默认模式显示进度条、预警色标、白话双轨测谎/救回难度/倒挂预警、5 类病因与血缘入口；专业模式额外透出 `CPI`/`SPI`/`EAC`/`TCPI` 与 `bac_note` 参考标注）+ 右侧 Tab 切换 **「待决策议题 / 新制度红线账单 / 专业模式 PPM 四象限气泡图」**；
     - 第三排：按 `负责人` / `客户甲方` / `历史存量 vs 新立项` 可切换透视表 + **先拿快钱 / 先止大血 Top 排序**；
     - 第四排：紧凑 2×2 **四宫格过会汇报**（默认确定性底稿，一键复制 / 联动 AI 深度润色）。
  2. **`01 · 项目档案与合同盘`（低频 · 6–8 列清爽无横滚）**：`name*`、`customer_name`、`owner*`、`business_type`、`project_origin`、`contract_wan`、`target_cost_wan`、`start_date` / `planned_end_date`；顶部集成 **Excel 批量粘贴/上传导入 & 标准模板导出**（兼容单行累计粗账与三项细账列）。
  3. **`02 · 进度与卡点周打卡`（高频 · 6 列清爽无横滚）**：项目/负责人（自动带出）、`pilot_status*`（6 态下拉）、`progress_pct`（若里程碑汇总则自动加锁显示来源）、距计划日自动倒计时、`note`、`meeting_tag`（无 / 需拍板 / 需协调）。
  4. **`03 · 投入与回款台账`（中频 · 6 列清爽无横滚，默认每项目 1 行累计口径）**：项目（自动带出）、`total_cost_wan`（若明细汇总则自动加锁显示来源，否则允许直填大概总数）、`invoiced_wan`、`received_wan`、`etc_wan`、`data_clarity`（半自动徽章 + 缺项悬停提示）。
  5. **`04 · AI 过会汇报与智能问数`**：四宫格汇报生成与复制 + 智能问数对话框 + 高频预设问题快捷按钮 + 折叠式「查看取数过程」与可点击 `lineage://` 穿透芯片。
- **单项目右侧抽屉（点击任意项目打开）**：
  - Tab 1 **基础与制度属性**：补录 `branch`、`decision_type`、`actual_acceptance_date`、卡点备注与过会标记；
  - Tab 2 **专业细化明细（专业模式可见或按需展开）**：成本三项与跨年明细 / 轻量 WBS 里程碑清单 / 回款节点与变更风险记录（保存后自动汇总回主表）；
  - Tab 3 **血缘证据与现场试算**：L0→L3 血缘树 + 纯内存 What-If 试算（不污染底表）。

---

## 5. AI 能力与智能问数开发规范

### 5.1 四宫格过会汇报（确定性底稿 + 真实 DeepSeek 润色）
- 固定 4 板块：`## 1. 本期核心进度` / `## 2. 偏差、卡点与制度红线` / `## 3. 下阶段重点动作` / `## 4. 需领导拍板与协调支持`。
- 无外部模型密钥时：驾驶舱直接渲染确定性规则底稿；调用 `/api/pilot/ai/analyze` 明确返回 HTTP 503 及配置指引，**严禁规则冒充大模型输出**。

### 5.2 智能问数工具契约（固定 8 个只读取数函数 · AI 只填参数）

严禁向模型直接喂截断后的大 JSON 心算，严禁开放自由 SQL。后端在 `pmp/ai/pilot_analyst.py` 注册以下 8 个确定性只读函数：

| 函数名 | AI 可填参数（全部经服务端校验） | 返回要点 | 适用典型追问 |
| --- | --- | --- | --- |
| `get_portfolio_summary` | `project_origin?`、`owner?`、`branch?`、`alert_level?`、`data_clarity?`、`year?` | 核心财务汇总、6 态预警分布、盘清率、双视角宏观指标、`covered_count / total_count / excluded_projects` | “整体盘子赚亏多少？”“老项目和新项目毛利率差多少？” |
| `query_projects` | `owner?`、`customer_name?`、`business_type?`、`pilot_status?`、`alert_level?`、`project_origin?`、`data_clarity?`、`only_overdue?`、`meeting_tag?`、`diagnosis_cause?`、`sort_by?`、`limit?` | 命中的项目列表（含双视角关键指标、白话提示、缺项清单与 `lineage_url`） | “张三手里哪几个红灯？”“哪些老项目数据不全？” |
| `group_by_dimension` | `dimension`（`owner` / `customer_name` / `business_type` / `pilot_status` / `project_origin` / `data_clarity` / `branch`）、`year?` | 各分组项目数、合同额、已投入、已回款、净垫资、红橙灯数、缺数项数及覆盖率 | “哪个甲方欠款最严重？”“谁手里压的红灯最多？” |
| `get_project_detail` | `project_id?` 或 `project_name?` | 单项目 16 字段 + 3 制度属性 + 6 态预警 + 双视角 PMP 指标（含 `bac_note`）+ 缺数断点 + 已开启的专业明细摘要 | “把 XX 项目的账、红线和测谎结果全拉出来” |
| `get_policy_audit_bill` | `clause_filter?`、`project_origin?` | 按新制度条款（第 2–3 / 5–7 / 17 / 37 / 44 / 49–51 / 52 条）汇总命中数、敞口、四级督办归口队列与第 52 条必复盘清单 | “按新制度看，旧项目主要踩了哪些红线？” |
| `get_decision_agenda` | `top_n?` | 自动汇总待拍板/待协调事项、最快回血 Top N、最急止血 Top N、违背第 51 条拟关闭清单 | “今天过会最急着拍板的是哪几件事？” |
| `trace_metric` | `target`（指标键名）、`project_id?`、`year?` | L0→L3 精确公式、口径说明、逐项目贡献与缺失断点 | “这个 320 万净垫资是怎么算出来的？” |
| `simulate_what_if` | `project_id`、`overrides`（万元字段与状态）、`year?` | 纯内存试算前后对比（单项目与部门总盘子级联变化），绝不写库 | “如果把 A 项目 80 万尾款催回来，总垫资降多少？” |

### 5.3 三条防幻觉硬红线
1. **查空自纠偏**：任意字符串筛选参数（`owner`、`customer_name`、`project_name`、`business_type` 等）命中 0 条时，函数必须随空结果返回 `available_values`（当前真实枚举列表，如真实负责人名单），引导 AI 纠偏参数重查，不得直接答“无相关数据”。
2. **强覆盖率标注**：所有聚合类函数返回的 JSON 必须包含 `covered_count`、`total_count`、`excluded_projects[]`；System Prompt 强制 AI 在回答中明确说出“基于 X/Y 个数据齐全项目统计，另 Z 个缺数项目未计入”。
3. **取数透明可穿透**：前端 AI 回复下方折叠展示「查看取数过程」（函数名、入参 JSON、核心返回值）；所有 `[项目名](lineage://project/<id>)` 与 `[指标名](lineage://kpi/<target>)` 渲染为可点击血缘穿透按钮。

---

## 6. 分阶段开发路线图与验收标准

### 阶段 1：后端数据契约 + 诊断/制度/PMP 引擎（纯 Python + 单测）
- 扩展 `pmp/application/excel_tables.py` 与 `pmp/application/pilot_service.py`：支持 16 核心字段、3 制度属性、`暂停/搁置` 第 6 态、`开票记录`、`data_clarity` 半自动约束、`cost_source` / `progress_source` 单向汇总优先权及 Excel 粗细兼容导入。
- 升级 `pmp/domain/pilot_diagnosis.py`：实现方案 A 六态预警合并铁律、6 大新制度红线账单、第 52 条必复盘清单、5 类精准病因、方案 2 缺 `BAC` 降级兜底、10 项 PMP 宏观指标及白话双轨测谎/救回难度/倒挂预警。
- 更新 `pmp/infra/pilot_seed.py`：打造 **6 个典型演示样板**（覆盖：历史老项目数据不全、无合同先实施纯失血、已验收/开票大额未回款、预算花太快进度严重倒挂且双轨测谎预警、新立项健康项目、已结项但未收齐尾款触碰第 51 条）。
- 同步扩展 `pmp/domain/pilot_lineage.py` 血缘与 `simulate_impact` 覆盖新增字段（如 `invoiced_wan`、`progress_pct`、`project_origin`）。

### 阶段 2：AI 智能问数工具集与四宫格过会汇报
- 升级 `pmp/ai/pilot_analyst.py` 实现 8 个固定只读取数函数、查空枚举自纠偏、聚合覆盖率强标、取数轨迹返回（`tool_traces`）与四宫格过会汇报（含确定性离线底稿接口）。

### 阶段 3：统一 `/` 前端入口与双视角交互
- 将 `static/index.html` 切换回统一模块化入口（结束三套前端并存）；
- 落地 5 导航（`00 过会驾驶舱` + `01/02/03 轻量表` + `04 AI 过会汇报与智能问数`）+ 右上角「专业模式」开关 + 单项目 3-Tab 抽屉 + PPM 四象限气泡图（离线 ECharts）+ Excel 粘贴/导入导出。

### 阶段 4：端到端验收标准（全部通过方可交付给领导演示）
1. **零门槛空库导入**：把一份含 10 个“缺预算、缺人工明细、只有大概总投入、启动年仅写 `2024`”的历史老项目 Excel 粘贴/上传导入，系统不报错、不强逼填明细，自动归入 `01/02/03` 三张表并准确标出 `数据不全` / `大概估算` 及具体缺项。
2. **严守留空 ≠ 0**：留空 `etc_wan` 的未结项项目不会被判为盈利；留空 `received_wan` 与填写 `0` 在净垫资及盘清度上表现符合预期。
3. **防漏填躲红灯**：已铁定亏损或无合同先实施的项目，即便缺 `etc_wan` / 缺人工明细，仍稳定保持 🔴 红灯并附带缺数提示。
4. **方案 2 缺 BAC 降级显性标注**：未填目标成本但填了业务类型的老项目，专业模式展示参考 `CPI/EAC/TCPI` 且醒目标注“无立项预算，按制度基准推算参考值”。
5. **白话测谎与救回难度**：预算 100 万、已花 70 万、进度 40%、自报还需 25 万的项目，在**默认极简模式**下无需看到英文缩写即可明确告警“剩余投入疑似低估 XX 万”与“极难挽回预算”。
6. **数出同源双向验证**：在专业模式抽屉内录入里程碑权重/进度或成本三项明细后，主表对应格自动更新并锁定显示“由明细汇总”，极简与专业视角核心数值完全一致。
7. **智能问数防幻觉验证**：用口语问“张总手里哪些老项目踩了新规红线？”，能通过枚举纠偏查到“张伟”，返回精确数字、覆盖率说明与折叠的取数函数参数，点击项目名可穿透血缘抽屉；无 API Key 时明确返回 503，绝不伪造 AI 回复。
8. **工程校验通过**：执行 `bash scripts/verify.sh`（代码索引、JS 语法、`py_compile`、`pytest` 全量回归）全部通过。

---

## 7. 后续可继续微调的参数与事项（不影响架构定型）

- **业务阈值微调**：严重垫资门槛（暂定 `> 30 万` 且 `> 40%`）、内部收尾卡壳开票率线（暂定 `progress >= 85%` 且 `invoiced < 80%`）、外部催收高额线（暂定 `≥ 20 万` 或 `≥ 20%`）、双轨测谎偏差线（暂定 `> max(10 万, 15% BAC)`）、投入进度倒挂线（暂定差值 `≥ 25%` 且已花 `≥ 50%`）、救回难度 `TCPI` 门槛（暂定 `> 1.30`）。
- **演示样板细化**：结合你们部门真实业务类型与口吻微调 6 个演示项目名称和卡点剧情，确保领导 5 分钟演示直击痛点。
- **多人协同演进（V2）**：领导认可后，在 `projects.project_manager` / `projects.branch` 之上接入既有 `pmp/application/access_control.py` 实现按负责人/分支机构的行级隔离与导出个人填报模板回传合并。
