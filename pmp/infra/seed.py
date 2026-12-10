"""1:1 对齐《销售项目管理办法》的演示数据（覆盖全部 9 类真实业务、4 档规模、11 项成本科目与 90 天分包借款）。"""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any, Dict, List

from pmp.domain.config import DEFAULT_ARCHIVE_CHECKLIST
from pmp.domain.models import (
    BaselinePlan,
    ChangeAndRiskRecord,
    Contract,
    CostAndCashLedger,
    EvidenceItem,
    ImportBatch,
    LaborAllocation,
    Project,
    TimesheetEntry,
)
from pmp.domain.ontology import load_ontology
from pmp.domain.rules import calculate_timesheet_allocation, determine_scale_level
from pmp.infra.database import Database
from pmp.infra.repos import (
    BaselineRepo,
    ChangeRiskRepo,
    ContractRepo,
    EvidenceRepo,
    FieldDefRepo,
    ImportRepo,
    LedgerRepo,
    ProjectRepo,
    SettlementRepo,
    TimesheetRepo,
)
from pmp.infra.repos.labor_repo import LaborRepo


def _days_ago(days: int) -> str:
    return (date.today() - timedelta(days=days)).isoformat()


def _days_later(days: int) -> str:
    return (date.today() + timedelta(days=days)).isoformat()


def seed_demo_data(db: Database) -> int:
    """灌入默认可配置管理字段与 12 个覆盖全部 9 类制度真实业务的演示项目。"""
    with db.transaction() as conn:
        FieldDefRepo.seed_defaults(conn)
        if ProjectRepo.count(conn) > 0:
            return 0

        specs: List[Dict[str, Any]] = [
            # 1. 系统集成类项目 - 重大(≥1000万) + 战略性项目 + 成本超10%红灯 + 逾期6个月(项目管理部督办) + 分包借款超90天
            {
                "project": Project(
                    None, "XM-2026-001", "某省电网数字化调度中台集成项目", "集团外项目", "战略性项目",
                    determine_scale_level(12800000), "系统集成类项目", 12800000, 18.0, "陈志远", "华东分公司", "已立项执行",
                    opportunity_code="SJ-2026-0001", contract_no="HT-2026-HD-001", initiation_basis="生效合同",
                    contract_signed_date=_days_ago(269), formal_initiation_date=_days_ago(263),
                    customer_name="华东省电网信息通信公司", sales_owner="刘建军", tech_owner="陈志远",
                    contract_amount_excl_tax=11327433.63, start_date=_days_ago(260), end_date=_days_later(45),
                    is_confidential=False, satisfaction_score=78.0,
                    custom_fields={"confidential_level": "内部", "san_zhong_yi_da_no": "SZYD-2026-03", "warranty_months": 24},
                ),
                "baseline": dict(
                    cost_items={
                        "自有员工成本": 2600000, "劳务派遣成本": 800000, "外协服务费": 2800000,
                        "软硬件采购/租赁费": 2600000, "项目专项费用": 300000, "其他直接费(差旅/招待/交通)": 400000,
                        "职能管理分摊成本": 350000, "办公运营公摊成本": 200000, "不可预见预备费": 150000, "税费": 300000,
                    },
                    planned_duration_days=180, actual_elapsed_days=279, etc_cost=950000,
                    milestones=[
                        {"name": "需求冻结与架构评审", "planned_start": _days_ago(260), "planned_end": _days_ago(220), "planned_days": 40, "status": "已完成", "actual_start": _days_ago(260), "actual_end": _days_ago(220)},
                        {"name": "核心接口联调", "planned_start": _days_ago(219), "planned_end": _days_ago(110), "planned_days": 110, "status": "已滞后"},
                        {"name": "试运行与终验", "planned_start": _days_ago(109), "planned_end": _days_ago(80), "planned_days": 30, "status": "未开始"},
                    ],
                    payment_plan=[
                        {"name": "首付款(30%)", "planned_date": _days_ago(250), "amount": 3840000},
                        {"name": "里程碑款(40%)", "planned_date": _days_ago(195), "amount": 5120000},
                        {"name": "终验款(30%)", "planned_date": _days_later(45), "amount": 3840000},
                    ],
                    change_reason="立项评审通过首版基线 v1",
                ),
                "ledgers": [
                    ("实际成本", "自有员工成本", 3050000, _days_ago(30), "自有研发与联调人工分摊"),
                    ("实际成本", "劳务派遣成本", 920000, _days_ago(45), "现场驻场派遣人工"),
                    ("实际成本", "外协服务费", 3580000, _days_ago(95), "地市接口二次外协追加"),
                    ("实际成本", "软硬件采购/租赁费", 2560000, _days_ago(60), "中台服务器及中间件采购"),
                    ("实际成本", "其他直接费(差旅/招待/交通)", 580000, _days_ago(15), "驻场差旅与现场保障"),
                    ("实际成本", "职能管理分摊成本", 350000, _days_ago(20), "间接管理公摊"),
                    ("现金支出", "外协及采购付款", 5200000, _days_ago(85), "硬件与外协款实付"),
                    ("现金支出", "人工实发", 3650000, _days_ago(25), "项目组薪酬实发"),
                    ("分包借款", "外协加急付款借款", 850000, _days_ago(105), "客户里程碑款未到，按第27条申请项目借款支付外协（已超90天）"),
                    ("收入确认", "阶段结算", 6400000, _days_ago(60), "一期联调阶段收入确认"),
                    ("回款到账", "合同回款", 3840000, _days_ago(150), "首付款到账"),
                ],
                "timesheets": [
                    ("陈志远", "自有人员", _days_ago(2), 8.0, "电网接口联调缺陷攻关与客户高层对齐", "已审核", 1800, False),
                    ("林晓峰", "劳务外包", _days_ago(1), 10.0, "调度中台高并发压测调优", "草稿", 1400, False),
                ],
                "changes_risks": [
                    (
                        "风险预警", "", "成本风险", "外协与人力双超支且分包借款超90天红线",
                        "客户新增地市接入节点导致外协超支 78 万；另有一笔 85 万分包借款已超 90 天未冲抵，满意度降至 78 分。",
                        0, 0, "红", "整改中",
                        "1）冻结非核心需求并推进补充协议；2）本月追回 512 万里程碑款优先冲抵 85 万借款。",
                        "陈志远", _days_later(14), 45,
                    ),
                ],
            },
            # 2. 软件技术类项目 - 先干后签倒挂
            {
                "project": Project(
                    None, "XM-2026-002", "城商行信贷风控核心系统定制开发", "集团外项目", "战略性项目",
                    determine_scale_level(4200000), "软件技术类项目", 4200000, 25.0, "周明轩", "华北分公司", "已立项执行",
                    opportunity_code="SJ-2026-0002", contract_no="HT-2026-HB-008", initiation_basis="生效合同",
                    contract_signed_date=_days_ago(175), formal_initiation_date=_days_ago(181),
                    customer_name="华北某城市商业银行", sales_owner="赵凯", tech_owner="周明轩",
                    contract_amount_excl_tax=3962264.15, start_date=_days_ago(180), end_date=_days_later(30),
                    satisfaction_score=84.0,
                    custom_fields={"confidential_level": "非密"},
                ),
                "baseline": dict(
                    cost_items={
                        "自有员工成本": 1650000, "劳务派遣成本": 450000, "外协服务费": 400000,
                        "软硬件采购/租赁费": 300000, "其他直接费(差旅/招待/交通)": 150000, "税费": 150000,
                    },
                    planned_duration_days=150, actual_elapsed_days=198, etc_cost=460000,
                    milestones=[
                        {"name": "核心模型设计", "planned_start": _days_ago(180), "planned_end": _days_ago(140), "planned_days": 40, "status": "已完成", "actual_start": _days_ago(180), "actual_end": _days_ago(140)},
                        {"name": "风控引擎研发与测试", "planned_start": _days_ago(139), "planned_end": _days_ago(60), "planned_days": 80, "status": "进行中"},
                        {"name": "UAT 验收上线", "planned_start": _days_ago(59), "planned_end": _days_ago(30), "planned_days": 30, "status": "未开始"},
                    ],
                    payment_plan=[
                        {"name": "签约款(30%)", "planned_date": _days_ago(160), "amount": 1260000},
                        {"name": "上线款(50%)", "planned_date": _days_ago(105), "amount": 2100000},
                        {"name": "质保款(20%)", "planned_date": _days_later(90), "amount": 840000},
                    ],
                    change_reason="立项基线 v1",
                ),
                "ledgers": [
                    ("实际成本", "自有员工成本", 1820000, _days_ago(20), "核心风控研发人力超投入"),
                    ("实际成本", "劳务派遣成本", 480000, _days_ago(35), "前端与测试派遣人工"),
                    ("实际成本", "外协服务费", 380000, _days_ago(65), "压测外协"),
                    ("实际成本", "软硬件采购/租赁费", 230000, _days_ago(40), "规则引擎授权"),
                    ("实际成本", "其他直接费(差旅/招待/交通)", 120000, _days_ago(15), "驻场差旅"),
                    ("现金支出", "人工实发", 2150000, _days_ago(30), "薪酬实发"),
                    ("现金支出", "外协采购付款", 590000, _days_ago(40), "外协授权付款"),
                    ("收入确认", "阶段结算", 2100000, _days_ago(35), "完成 50% 研发里程碑"),
                    ("回款到账", "合同回款", 1260000, _days_ago(145), "签约款到账"),
                ],
                "timesheets": [
                    ("周明轩", "自有人员", _days_ago(1), 8.0, "信贷审批流与行内总账联调", "已审核", 1600, False),
                    ("赵思琪", "自有人员", _days_ago(1), 8.0, "风控评分卡单元测试与缺陷修复", "已审核", 1200, False),
                ],
                "changes_risks": [
                    (
                        "风险预警", "", "回款风险", "上线款逾期超3个月触发重点督办，且 EAC 预计超支 12.6%",
                        "客户内部审计流程拖慢上线验收，驻场团队滞留消耗剩余预算。",
                        0, 0, "橙", "整改中",
                        "压缩驻场人数从 8 人至 4 人，联合科技部冲刺月底 UAT 签收。",
                        "周明轩", _days_later(10), 60,
                    ),
                ],
            },
            # 3. 系统运维项目 - 小型(30~300万) - 蓝灯标杆
            {
                "project": Project(
                    None, "XM-2026-003", "能源集团生产网年度驻场运维服务", "集团内项目", "非战略性项目",
                    determine_scale_level(1850000), "系统运维项目", 1850000, 22.0, "孙嘉禾", "总部直属", "已立项执行",
                    opportunity_code="SJ-2026-0003", contract_no="HT-2026-ZB-011", initiation_basis="生效合同",
                    contract_signed_date=_days_ago(218), formal_initiation_date=_days_ago(213),
                    customer_name="集团生产运营中心", sales_owner="孙嘉禾", tech_owner="孙嘉禾",
                    contract_amount_excl_tax=1745283.02, start_date=_days_ago(210), end_date=_days_later(155),
                    satisfaction_score=94.0,
                    custom_fields={"confidential_level": "内部", "warranty_months": 12},
                ),
                "baseline": dict(
                    cost_items={
                        "自有员工成本": 780000, "劳务派遣成本": 200000, "外协服务费": 120000,
                        "软硬件采购/租赁费": 80000, "其他直接费(差旅/招待/交通)": 60000, "税费": 90000,
                    },
                    planned_duration_days=365, actual_elapsed_days=210, etc_cost=480000,
                    cost_plan_periods={_days_ago(90)[:7]: {"total": 790000}, _days_later(32)[:7]: {"total": 540000}},
                    milestones=[
                        {"name": "上半年巡检达标", "planned_start": _days_ago(210), "planned_end": _days_ago(30), "planned_days": 180, "status": "已完成", "actual_start": _days_ago(210), "actual_end": _days_ago(30)},
                        {"name": "年度 SLA 考核验收", "planned_start": _days_ago(29), "planned_end": _days_later(155), "planned_days": 185, "status": "进行中"},
                    ],
                    payment_plan=[
                        {"name": "上半年服务费(50%)", "planned_date": _days_ago(60), "amount": 925000},
                        {"name": "下半年服务费(50%)", "planned_date": _days_later(150), "amount": 925000},
                    ],
                    change_reason="年度运维立项基线 v1",
                ),
                "ledgers": [
                    ("实际成本", "自有员工成本", 560000, _days_ago(18), "驻场运维自有人工"),
                    ("实际成本", "劳务派遣成本", 120000, _days_ago(40), "值守派遣人工"),
                    ("实际成本", "软硬件采购/租赁费", 75000, _days_ago(90), "备品备件采购"),
                    ("现金支出", "人工实发", 650000, _days_ago(15), "运维团队薪酬实发"),
                    ("现金支出", "采购付款", 75000, _days_ago(85), "备件付款"),
                    ("收入确认", "阶段结算", 925000, _days_ago(55), "上半年确认收入"),
                    ("回款到账", "合同回款", 925000, _days_ago(48), "上半年回款到账"),
                ],
                "timesheets": [("孙嘉禾", "自有人员", _days_ago(0), 8.0, "核心交换机季度巡检与应急演练", "草稿", 1300, False)],
                "labor_report": (1300, True),
                "changes_risks": [],
            },
            # 4. 咨询服务类项目 - 客户终验缺签章，尾款前置待核实
            {
                "project": Project(
                    None, "XM-2026-004", "大型制造集团十五五数智化顶层规划咨询", "集团外项目", "战略性项目",
                    determine_scale_level(1500000), "咨询服务类项目", 1500000, 30.0, "何文博", "华南分公司", "验收中",
                    opportunity_code="SJ-2026-0004", contract_no="HT-2026-HN-004", initiation_basis="生效合同",
                    contract_signed_date=_days_ago(143), formal_initiation_date=_days_ago(138),
                    customer_name="华南某大型装备制造集团", sales_owner="林岚", tech_owner="何文博",
                    contract_amount_excl_tax=1415094.34, start_date=_days_ago(135), end_date=_days_ago(15),
                    satisfaction_score=91.0,
                    custom_fields={"confidential_level": "非密"},
                ),
                "baseline": dict(
                    cost_items={
                        "自有员工成本": 780000, "外协服务费": 50000, "其他直接费(差旅/招待/交通)": 110000, "税费": 60000,
                    },
                    planned_duration_days=120, actual_elapsed_days=128, etc_cost=40000,
                    milestones=[
                        {"name": "现状调研报告", "planned_start": _days_ago(135), "planned_end": _days_ago(90), "planned_days": 45, "status": "已完成", "actual_start": _days_ago(135), "actual_end": _days_ago(90)},
                        {"name": "顶层规划终稿汇报", "planned_start": _days_ago(89), "planned_end": _days_ago(15), "planned_days": 75, "status": "已完成", "actual_start": _days_ago(89), "actual_end": _days_ago(15)},
                        {"name": "客户正式验收", "planned_end": _days_ago(14), "is_final_acceptance": True, "status": "进行中"},
                    ],
                    payment_plan=[
                        {"name": "启动款(40%)", "planned_date": _days_ago(130), "amount": 600000},
                        {"name": "终稿验收款(60%)", "planned_date": _days_ago(10), "amount": 900000,
                         "precondition_milestone": "客户正式验收", "payment_condition": "客户签章后付款"},
                    ],
                    change_reason="咨询立项基线 v1",
                ),
                "ledgers": [
                    ("实际成本", "自有员工成本", 790000, _days_ago(25), "顾问团队工时归集"),
                    ("实际成本", "其他直接费(差旅/招待/交通)", 88000, _days_ago(30), "多地工厂调研差旅"),
                    ("现金支出", "人工及差旅实付", 850000, _days_ago(22), "顾问薪酬与差旅报销"),
                    ("收入确认", "阶段结算", 1500000, _days_ago(18), "终稿汇报通过"),
                    ("回款到账", "合同回款", 600000, _days_ago(120), "启动款到账"),
                ],
                "timesheets": [],
                "changes_risks": [],
                "evidences": {"final_acceptance": (_days_ago(14), "缺少证据待核实", "已提交终稿，待客户签章。")},
                "settlement": dict(
                    pre_acceptance_status="已通过", pre_acceptance_date=_days_ago(20),
                    final_acceptance_status="待整改", settlement_status="未开始",
                    retrospective_notes="客户要求补充 3 个试点车间 ROI 测算附表后签发终验单。",
                ),
            },
            # 5. 算力服务类项目 - 中型(520万) - 回款逾期 9 个月(公司层面督办 红灯) + 进度严重滞后
            {
                "project": Project(
                    None, "XM-2025-018", "西南政务智算中心 GPU 算力租赁服务项目", "集团外项目", "非战略性项目",
                    determine_scale_level(5200000), "算力服务类项目", 5200000, 20.0, "陆沉舟", "西南分公司", "验收中",
                    opportunity_code="SJ-2025-0018", contract_no="HT-2025-XN-018", initiation_basis="生效合同",
                    contract_signed_date=_days_ago(408), formal_initiation_date=_days_ago(385),
                    customer_name="西南某市政务大数据局", sales_owner="杨帆", tech_owner="陆沉舟",
                    contract_amount_excl_tax=4905660.38, start_date=_days_ago(380), end_date=_days_ago(180),
                    satisfaction_score=76.0,
                    custom_fields={"confidential_level": "内部", "compute_spec": "64卡 H800 算力集群 · 12个月租期"},
                ),
                "baseline": dict(
                    cost_items={
                        "自有员工成本": 900000, "外协服务费": 600000, "软硬件采购/租赁费": 2100000,
                        "专线费用": 300000, "职能管理分摊成本": 200000,
                    },
                    planned_duration_days=200, actual_elapsed_days=360, etc_cost=180000,
                    milestones=[
                        {"name": "算力集群上架联调", "planned_start": _days_ago(380), "planned_end": _days_ago(320), "planned_days": 60, "status": "已完成", "actual_start": _days_ago(380), "actual_end": _days_ago(320)},
                        {"name": "算力交付与验收", "planned_start": _days_ago(319), "planned_end": _days_ago(180), "planned_days": 140, "status": "已滞后"},
                    ],
                    payment_plan=[
                        {"name": "首付款(20%)", "planned_date": _days_ago(400), "amount": 1040000},
                        {"name": "中期租费(50%)", "planned_date": _days_ago(295), "amount": 2600000},
                        {"name": "尾款(30%)", "planned_date": _days_ago(60), "amount": 1560000},
                    ],
                    change_reason="算力服务立项基线 v1",
                ),
                "ledgers": [
                    ("实际成本", "自有员工成本", 1120000, _days_ago(45), "长期驻场算力调优人工"),
                    ("实际成本", "外协服务费", 680000, _days_ago(115), "机房托管外协"),
                    ("实际成本", "软硬件采购/租赁费", 2320000, _days_ago(140), "GPU 算力节点租赁采购"),
                    ("实际成本", "专线费用", 330000, _days_ago(50), "政务网双路专线"),
                    ("现金支出", "算力租赁与专线实付", 3200000, _days_ago(110), "算力与专线款支付"),
                    ("现金支出", "人工实发", 1050000, _days_ago(40), "团队薪酬实发"),
                    ("收入确认", "阶段结算", 3640000, _days_ago(100), "阶段算力交付确认"),
                    ("回款到账", "合同回款", 1040000, _days_ago(160), "仅收到首付款"),
                ],
                "timesheets": [],
                "changes_risks": [
                    (
                        "风险预警", "", "回款风险", "中期租费逾期超9个月触发公司层面督办",
                        "地方财政专项资金拨付延期，现金净缺口超 320 万元，已进入公司级清欠名单。",
                        0, 0, "红", "整改中",
                        "法务与分公司总经理联合发函对接财政专项债资金池，争取季度末回款 260 万。",
                        "陆沉舟 / 法务部", _days_later(21), 35,
                    ),
                ],
            },
            # 6. 设备销售类项目 - 工时已报，次月 12 日双签缺项
            {
                "project": Project(
                    None, "XM-2025-042", "集团私有云核心服务器与存储设备集采供应", "集团内项目", "战略性项目",
                    determine_scale_level(7500000), "设备销售类项目", 7500000, 12.0, "顾明远", "总部直属", "决算中",
                    opportunity_code="SJ-2025-0042", contract_no="HT-2025-ZB-042", initiation_basis="生效合同",
                    contract_signed_date=_days_ago(198), formal_initiation_date=_days_ago(193),
                    customer_name="集团信息基础设施中心", sales_owner="顾明远", tech_owner="顾明远",
                    contract_amount_excl_tax=6637168.14, start_date=_days_ago(190), end_date=_days_ago(44),
                    satisfaction_score=93.0,
                    custom_fields={"confidential_level": "内部", "warranty_months": 36},
                ),
                "baseline": dict(
                    cost_items={
                        "自有员工成本": 550000, "外协服务费": 450000, "软硬件采购/租赁费": 4800000,
                        "其他直接费(差旅/招待/交通)": 100000, "税费": 250000,
                    },
                    planned_duration_days=146, actual_elapsed_days=142, etc_cost=0,
                    cost_plan_periods={_days_ago(120)[:7]: {"total": 6150000}},
                    milestones=[
                        {"name": "设备到货上架", "planned_start": _days_ago(190), "planned_end": _days_ago(130), "planned_days": 60, "status": "已完成", "actual_start": _days_ago(190), "actual_end": _days_ago(130)},
                        {"name": "加电测试与终验", "planned_start": _days_ago(129), "planned_end": _days_ago(44), "planned_days": 85, "status": "已完成",
                         "actual_start": _days_ago(129), "actual_end": _days_ago(48), "is_final_acceptance": True},
                    ],
                    payment_plan=[
                        {"name": "到货款(60%)", "planned_date": _days_ago(140), "amount": 4500000},
                        {"name": "终验款(40%)", "planned_date": _days_ago(10), "amount": 3000000},
                    ],
                    change_reason="设备销售立项基线 v1",
                ),
                "ledgers": [
                    ("实际成本", "自有员工成本", 520000, _days_ago(45), "交付实施人工"),
                    ("实际成本", "外协服务费", 430000, _days_ago(95), "机房上架施工"),
                    ("实际成本", "软硬件采购/租赁费", 4720000, _days_ago(120), "服务器存储采购"),
                    ("实际成本", "税费", 240000, _days_ago(20), "税费"),
                    ("现金支出", "设备采购付款", 5150000, _days_ago(90), "供应商付款"),
                    ("现金支出", "人工实发", 500000, _days_ago(35), "团队薪酬实发"),
                    ("收入确认", "阶段结算", 7500000, _days_ago(48), "正式验收确认全额收入"),
                    ("回款到账", "合同回款", 4500000, _days_ago(105), "到货款到账"),
                ],
                "timesheets": [],
                "labor_report": (1250, False),
                "changes_risks": [],
                "evidences": {"acceptance_archive": (_days_ago(46), "已确认完成", "")},
                "settlement": dict(
                    pre_acceptance_status="已通过", pre_acceptance_date=_days_ago(52),
                    final_acceptance_status="已通过", final_acceptance_date=_days_ago(48),
                    settlement_status="核算中", final_revenue=7500000, final_cost=5910000,
                    receivable_cleared=False, profit_variance_reasons=["管理因素"],
                    retrospective_notes="集采议价节约 8 万元；正在等待终验尾款 300 万元到账后正式关闭。",
                ),
            },
            # 7. 网络安全类项目 - 小型(96万) - 已关闭（完整闭环示范）
            {
                "project": Project(
                    None, "XM-2025-009", "券商等保三级与零信任安全加固项目", "集团外项目", "非战略性项目",
                    determine_scale_level(960000), "网络安全类项目", 960000, 25.0, "许清欢", "华东分公司", "已关闭",
                    opportunity_code="SJ-2025-0009", contract_no="HT-2025-HD-009", initiation_basis="生效合同",
                    contract_signed_date=_days_ago(169), formal_initiation_date=_days_ago(163),
                    customer_name="华东某证券股份有限公司", sales_owner="刘建军", tech_owner="许清欢",
                    contract_amount_excl_tax=905660.38, start_date=_days_ago(160), end_date=_days_ago(70),
                    satisfaction_score=96.0,
                    custom_fields={"confidential_level": "非密", "security_level": "等保三级"},
                ),
                "baseline": dict(
                    cost_items={
                        "自有员工成本": 420000, "软硬件采购/租赁费": 220000,
                        "其他直接费(差旅/招待/交通)": 30000, "税费": 40000,
                    },
                    planned_duration_days=90, actual_elapsed_days=86, etc_cost=0,
                    cost_plan_periods={_days_ago(115)[:7]: {"total": 710000}},
                    milestones=[
                        {"name": "差距评估", "planned_start": _days_ago(160), "planned_end": _days_ago(140), "planned_days": 20, "status": "已完成", "actual_start": _days_ago(160), "actual_end": _days_ago(140)},
                        {"name": "零信任上线与等保测评", "planned_start": _days_ago(139), "planned_end": _days_ago(75), "planned_days": 65, "status": "已完成",
                         "actual_start": _days_ago(139), "actual_end": _days_ago(77)},
                        {"name": "客户正式验收", "planned_start": _days_ago(74), "planned_end": _days_ago(70), "planned_days": 5, "status": "已完成",
                         "actual_start": _days_ago(75), "actual_end": _days_ago(74), "is_final_acceptance": True},
                    ],
                    payment_plan=[
                        {"name": "首付款(50%)", "planned_date": _days_ago(140), "amount": 480000},
                        {"name": "验收款(50%)", "planned_date": _days_ago(50), "amount": 480000,
                         "precondition_milestone": "客户正式验收", "payment_condition": "客户签章后付款"},
                    ],
                    change_reason="安全加固立项基线 v1",
                ),
                "ledgers": [
                    ("实际成本", "自有员工成本", 405000, _days_ago(70), "安全实施团队人工"),
                    ("实际成本", "软硬件采购/租赁费", 215000, _days_ago(95), "零信任网关与测评费"),
                    ("实际成本", "其他直接费(差旅/招待/交通)", 26000, _days_ago(65), "现场测评差旅"),
                    ("现金支出", "全额成本支出", 646000, _days_ago(60), "人工及采购款全额支付"),
                    ("收入确认", "阶段结算", 960000, _days_ago(55), "测评通过全额确认"),
                    ("回款到账", "合同回款", 480000, _days_ago(130), "首付款到账"),
                    ("回款到账", "合同回款", 480000, _days_ago(52), "尾款结清"),
                ],
                "timesheets": [],
                "labor_report": (1500, True),
                "changes_risks": [],
                "evidences": {
                    "quality": (_days_ago(77), "已确认完成", "等保测评和整改复测通过。"),
                    "final_acceptance": (_days_ago(74), "已确认完成", "客户已签署正式验收单。"),
                    "acceptance_archive": (_days_ago(70), "已确认完成", ""),
                },
                "settlement": dict(
                    pre_acceptance_status="已通过", pre_acceptance_date=_days_ago(76),
                    final_acceptance_status="已通过", final_acceptance_date=_days_ago(74),
                    settlement_status="已完成", final_revenue=960000, final_cost=646000,
                    settlement_completed_date=_days_ago(40), archive_completed_date=_days_ago(37),
                    receivable_cleared=True, profit_variance_reasons=["管理因素"],
                    typical_project=True,
                    archive_checklist=[{**item, "checked": True} for item in DEFAULT_ARCHIVE_CHECKLIST],
                    retrospective_notes="复用标准化等保整改模板，工期提前 4 天，最终毛利率 32.7%，满意度 96 分。",
                    closed_at=_days_ago(35) + " 17:30:00",
                ),
            },
            # 8. 软件销售类项目 - 小型(230万) - 轻微进度滞后 + EAC 超支 6.4% (橙灯)
            {
                "project": Project(
                    None, "XM-2026-011", "智慧园区安防软件平台标准版许可销售", "集团外项目", "非战略性项目",
                    determine_scale_level(2300000), "软件销售类项目", 2300000, 35.0, "唐景行", "华南分公司", "已立项执行",
                    opportunity_code="SJ-2026-0011", contract_no="HT-2026-HN-011", initiation_basis="生效合同",
                    contract_signed_date=_days_ago(140), formal_initiation_date=_days_ago(135),
                    customer_name="华南高新产业园管委会", sales_owner="林岚", tech_owner="唐景行",
                    contract_amount_excl_tax=2035398.23, start_date=_days_ago(132), end_date=_days_ago(32),
                    satisfaction_score=86.0,
                    custom_fields={"confidential_level": "非密"},
                ),
                "baseline": dict(
                    cost_items={
                        "自有员工成本": 380000, "外协服务费": 260000, "软硬件采购/租赁费": 720000,
                        "其他直接费(差旅/招待/交通)": 60000, "税费": 80000,
                    },
                    planned_duration_days=100, actual_elapsed_days=132, etc_cost=280000,
                    milestones=[
                        {"name": "软件许可交付部署", "planned_start": _days_ago(132), "planned_end": _days_ago(82), "planned_days": 50, "status": "已完成", "actual_start": _days_ago(132), "actual_end": _days_ago(82)},
                        {"name": "园区联调验收", "planned_start": _days_ago(81), "planned_end": _days_ago(32), "planned_days": 50, "status": "进行中"},
                    ],
                    payment_plan=[
                        {"name": "预付款(30%)", "planned_date": _days_ago(110), "amount": 690000},
                        {"name": "交付款(40%)", "planned_date": _days_ago(20), "amount": 920000},
                        {"name": "验收款(30%)", "planned_date": _days_later(30), "amount": 690000},
                    ],
                    change_reason="软件销售立项基线 v1",
                ),
                "ledgers": [
                    ("实际成本", "自有员工成本", 360000, _days_ago(15), "现场实施调优人工"),
                    ("实际成本", "外协服务费", 240000, _days_ago(40), "接口适配外协"),
                    ("实际成本", "软硬件采购/租赁费", 715000, _days_ago(55), "第三方算法授权许可"),
                    ("现金支出", "采购与外协付款", 1250000, _days_ago(35), "许可与外协实付"),
                    ("收入确认", "阶段结算", 1610000, _days_ago(25), "软件交付确认"),
                    ("回款到账", "合同回款", 690000, _days_ago(100), "预付款到账"),
                    ("回款到账", "合同回款", 920000, _days_ago(12), "交付款回款"),
                ],
                "timesheets": [("唐景行", "自有人员", _days_ago(0), 8.0, "园区出入口软件接口联调", "草稿", 1350, False)],
                "changes_risks": [
                    (
                        "风险预警", "", "成本风险", "现场定制适配导致预计完工成本超支 6.3%（橙灯）",
                        "剩余联调 ETC 28 万将使完工成本升至 159.5 万，低于 35% 软件销售毛利控制线。",
                        0, 0, "橙", "整改中",
                        "锁定标准版交付范围，拒绝非合同定制需求，压缩剩余 ETC 至 18 万以内。",
                        "唐景行", _days_later(18), 50,
                    ),
                ],
            },
            # 9. 定向任务项目 - 小型(120万) - 母公司内项目 + 预计完工亏损
            {
                "project": Project(
                    None, "XM-2026-014", "母公司信息化框架定向任务——知识中台专项", "母公司内项目", "战略性项目",
                    determine_scale_level(1200000), "定向任务项目", 1200000, 10.0, "沈知行", "总部直属", "已立项执行",
                    opportunity_code="SJ-2026-0014", contract_no="KJ-2026-DX-014", initiation_basis="委托函",
                    contract_signed_date=_days_ago(124), formal_initiation_date=_days_ago(120),
                    customer_name="母公司数字化转型办公室", sales_owner="沈知行", tech_owner="沈知行",
                    contract_amount_excl_tax=1132075.47, start_date=_days_ago(118), end_date=_days_later(2),
                    low_margin_approved=True, satisfaction_score=88.0,
                    custom_fields={"confidential_level": "内部", "framework_contract_no": "FW-2026-INFO-009"},
                ),
                "baseline": dict(
                    cost_items={
                        "自有员工成本": 720000, "外协服务费": 150000, "软硬件采购/租赁费": 180000,
                        "其他直接费(差旅/招待/交通)": 30000,
                    },
                    planned_duration_days=120, actual_elapsed_days=118, etc_cost=120000,
                    milestones=[
                        {"name": "原型与评测", "planned_start": _days_ago(118), "planned_end": _days_ago(58), "planned_days": 60, "status": "已完成", "actual_start": _days_ago(118), "actual_end": _days_ago(58)},
                        {"name": "试点上线", "planned_start": _days_ago(57), "planned_end": _days_later(2), "planned_days": 60, "status": "进行中"},
                    ],
                    payment_plan=[
                        {"name": "内部结算首期(50%)", "planned_date": _days_ago(80), "amount": 600000},
                        {"name": "内部结题结算(50%)", "planned_date": _days_later(20), "amount": 600000},
                    ],
                    change_reason="定向任务立项基线 v1",
                ),
                "ledgers": [
                    ("实际成本", "自有员工成本", 860000, _days_ago(14), "算法工程师全职投入"),
                    ("实际成本", "软硬件采购/租赁费", 390000, _days_ago(30), "GPU 算力与语料标注"),
                    ("现金支出", "算力与人力实付", 1180000, _days_ago(12), "算力账单与薪酬实付"),
                    ("收入确认", "阶段结算", 600000, _days_ago(60), "中期评审内部结算"),
                    ("回款到账", "合同回款", 600000, _days_ago(55), "内部经费划拨"),
                ],
                "timesheets": [("沈知行", "自有人员", _days_ago(1), 9.0, "RAG 检索召回率优化与评测基准跑批", "已审核", 1800, False)],
                "changes_risks": [
                    (
                        "风险预警", "", "成本风险", "算力消耗超预期导致预计完工亏损 17 万元（四级红灯）",
                        "多轮蒸馏训练超出原算力预算，毛利率转负触发第四十四条四级成本风险。",
                        0, 0, "红", "整改中",
                        "切换量化推理集群降本 40%，并向母公司申请定向专项经费追加。",
                        "沈知行", _days_later(12), 70,
                    ),
                ],
            },
            # 10. 涉密商机筹备（未立项/无项目编号/涉密未定密，测试规则 1 + 第 8/61 条涉密卡点）
            {
                "project": Project(
                    None, "", "某军工院所涉密涉网安全审计改造（商机筹备）", "集团外项目", "战略性项目",
                    determine_scale_level(3600000), "网络安全类项目", 3600000, 25.0, "陈志远", "华东分公司", "商机筹备",
                    opportunity_code="SJ-2026-0010", customer_name="某国防科技工业研究所", sales_owner="刘建军", tech_owner="许清欢",
                    contract_amount_excl_tax=3396226.42, is_confidential=True, confidential_approved=False,
                    custom_fields={"confidential_level": "秘密", "security_level": "关基保护"},
                ),
                "baseline": None,
                "ledgers": [],
                "timesheets": [],
                "changes_risks": [],
            },
            # 11. 系统运维项目 - 零星(<30万) - 蓝灯健康
            {
                "project": Project(
                    None, "XM-2026-019", "华北分部数据库高可用巡检优化", "集团内项目", "非战略性项目",
                    determine_scale_level(260000), "系统运维项目", 260000, 22.0, "周明轩", "华北分公司", "已立项执行",
                    opportunity_code="SJ-2026-0019", contract_no="HT-2026-HB-019", initiation_basis="委托函",
                    contract_signed_date=_days_ago(42), formal_initiation_date=_days_ago(38),
                    customer_name="集团华北区域分部", sales_owner="周明轩", tech_owner="周明轩",
                    contract_amount_excl_tax=245283.02, start_date=_days_ago(35), end_date=_days_later(15),
                    satisfaction_score=92.0,
                    custom_fields={"confidential_level": "非密", "warranty_months": 6},
                ),
                "baseline": dict(
                    cost_items={"自有员工成本": 160000, "软硬件采购/租赁费": 20000, "其他直接费(差旅/招待/交通)": 10000, "税费": 12000},
                    planned_duration_days=50, actual_elapsed_days=35, etc_cost=65000,
                    cost_plan_periods={_days_ago(35)[:7]: {"total": 202000}},
                    milestones=[
                        {"name": "主从切换压测", "planned_start": _days_ago(35), "planned_end": _days_ago(5), "planned_days": 30, "status": "已完成", "actual_start": _days_ago(35), "actual_end": _days_ago(5)},
                        {"name": "交付报告验收", "planned_start": _days_ago(4), "planned_end": _days_later(15), "planned_days": 20, "status": "进行中"},
                    ],
                    payment_plan=[{"name": "一次性验收款(100%)", "planned_date": _days_later(20), "amount": 260000}],
                    change_reason="零星项目立项基线 v1",
                ),
                "ledgers": [
                    ("实际成本", "自有员工成本", 112000, _days_ago(5), "DBA 现场优化工时"),
                    ("现金支出", "人工实发", 105000, _days_ago(5), "DBA 薪酬实发"),
                ],
                "timesheets": [("赵思琪", "自有人员", _days_ago(0), 6.0, "慢 SQL 治理与索引优化", "草稿", 1200, False)],
                "labor_report": (1200, True),
                "changes_risks": [],
            },
            # 12. 系统集成类项目 - 人工分项成本超预算（黄灯），样板验收款逾期提示
            {
                "project": Project(
                    None, "XM-2026-021", "西南医院智慧病房物联网集成项目", "集团外项目", "非战略性项目",
                    determine_scale_level(2650000), "系统集成类项目", 2650000, 18.0, "陆沉舟", "西南分公司", "已立项执行",
                    opportunity_code="SJ-2026-0021", contract_no="HT-2026-XN-021", initiation_basis="生效合同",
                    contract_signed_date=_days_ago(117), formal_initiation_date=_days_ago(113),
                    customer_name="西南某三甲医院", sales_owner="杨帆", tech_owner="陆沉舟",
                    contract_amount_excl_tax=2345132.74, start_date=_days_ago(110), end_date=_days_later(30),
                    satisfaction_score=90.0,
                    custom_fields={"confidential_level": "非密", "warranty_months": 24},
                ),
                "baseline": dict(
                    cost_items={
                        "自有员工成本": 470000, "外协服务费": 480000, "软硬件采购/租赁费": 1000000,
                        "其他直接费(差旅/招待/交通)": 60000, "税费": 90000,
                    },
                    planned_duration_days=140, actual_elapsed_days=110, etc_cost=460000,
                    milestones=[
                        {"name": "样板病房交付", "planned_start": _days_ago(110), "planned_end": _days_ago(60), "planned_days": 50, "status": "已完成", "actual_start": _days_ago(110), "actual_end": _days_ago(60)},
                        {"name": "全院联调验收", "planned_start": _days_ago(59), "planned_end": _days_later(30), "planned_days": 90, "status": "进行中"},
                    ],
                    payment_plan=[
                        {"name": "首付款(30%)", "planned_date": _days_ago(100), "amount": 795000},
                        {"name": "样板验收款(30%)", "planned_date": _days_ago(42), "amount": 795000},
                        {"name": "终验款(40%)", "planned_date": _days_later(35), "amount": 1060000},
                    ],
                    change_reason="立项基线 v1",
                ),
                "ledgers": [
                    ("实际成本", "自有员工成本", 480000, _days_ago(12), "实施与开发人工"),
                    ("实际成本", "外协服务费", 380000, _days_ago(30), "病房弱电布线施工"),
                    ("实际成本", "软硬件采购/租赁费", 700000, _days_ago(45), "物联网床旁终端采购"),
                    ("现金支出", "采购与施工付款", 1020000, _days_ago(28), "终端及施工付款"),
                    ("现金支出", "人工实发", 450000, _days_ago(10), "团队薪酬实发"),
                    ("收入确认", "阶段结算", 1590000, _days_ago(45), "样板病房验收通过"),
                    ("回款到账", "合同回款", 795000, _days_ago(92), "首付款到账"),
                ],
                "timesheets": [("陆沉舟", "自有人员", _days_ago(0), 8.0, "住院部 3-5 楼床旁终端联调", "草稿", 1500, False)],
                "labor_report": (1500, True),
                "changes_risks": [],
            },
        ]

        today = date.today()
        previous_month_end = today.replace(day=1) - timedelta(days=1)
        check_catalog = {item["key"]: (stage["key"], item["title"])
                         for stage in load_ontology().activities() for item in stage["checks"] if item["key"] != "activity"}
        allocations = {}
        for spec in specs:
            proj = ProjectRepo.create(conn, spec["project"], operator="系统初始化", reason="1:1制度演示数据建档")
            pid = int(proj.id)  # type: ignore[arg-type]
            operator = proj.project_manager
            evidence = dict(spec.get("evidences", {}))

            if proj.contract_no:
                ContractRepo.upsert(conn, Contract(
                    id=None, project_id=pid, contract_no=proj.contract_no, title=proj.initiation_basis,
                    counterparty=proj.customer_name, amount=proj.contract_amount,
                    amount_excl_tax=proj.contract_amount_excl_tax, signed_date=proj.contract_signed_date,
                ), operator=operator)
                evidence["bid_review"] = (
                    min(proj.contract_signed_date, proj.formal_initiation_date), "已确认完成", "已完成投标评审。",
                )
            if spec["baseline"]:
                bl = spec["baseline"]
                BaselineRepo.create_version(
                    conn,
                    BaselinePlan(
                        id=None, project_id=pid, version=1, is_current=True,
                        labor_budget=0, subcontract_budget=0, procurement_budget=0,
                        travel_special_budget=0, indirect_tax_budget=0, total_target_cost=0.0,
                        planned_duration_days=bl["planned_duration_days"], actual_elapsed_days=bl["actual_elapsed_days"],
                        etc_cost=bl.get("etc_cost", 0.0), cost_items=bl.get("cost_items", {}),
                        milestones=bl["milestones"], payment_plan=bl["payment_plan"],
                        cost_plan_periods=bl.get("cost_plan_periods", {}),
                        change_reason=bl["change_reason"], created_by=proj.project_manager,
                    ),
                    operator=proj.project_manager,
                )
                evidence["execution_plan"] = (proj.formal_initiation_date, "已确认完成", "已固化实施策划。")

            if "labor_report" in spec:
                rate, dual_signed = spec["labor_report"]
                last_active = date.fromisoformat(spec.get("settlement", {}).get("final_acceptance_date") or today.isoformat())
                work_day = min(last_active, previous_month_end)
                next_month = work_day.replace(day=28) + timedelta(days=4)
                reported = min(today, next_month.replace(day=2))
                TimesheetRepo.create(conn, TimesheetEntry(
                    id=None, project_id=pid, employee_name=operator, work_date=work_day.isoformat(),
                    hours=8, work_content="月度工时填报与复核", review_status="已审核", reviewer=operator,
                    daily_rate=rate, allocated_cost=rate, reviewed_at=reported.isoformat(),
                ), operator=operator)
                allocations[pid] = LaborAllocation(
                    allocation_month=work_day.isoformat()[:7], source_attachment=9, employee_name=operator,
                    role_name="项目经理", staff_type="自有人员", hours=8, person_days=1, monthly_labor_cost=rate,
                    allocation_ratio_pct=100, allocated_amount=rate, dual_signed=dual_signed,
                    source_ref="演示人工成本分摊表 / 附件9", submission_date=reported.isoformat(),
                )
                evidence["progress"] = (last_active.isoformat(), "已确认完成", "已更新本周进度。")
                evidence["monthly_review"] = (work_day.isoformat(), "已确认完成", "已提交月度经营复核。")

            for key, (evidence_date, status, note) in evidence.items():
                stage_key, title = check_catalog[key]
                EvidenceRepo.record(conn, EvidenceItem(
                    id=None, project_id=pid, stage_key=stage_key, check_key=key, evidence_type=title,
                    title=title, verification_status=status, evidence_date=evidence_date, note=note,
                ), operator=operator)

            for entry_type, category, amount, occurred_date, desc in spec["ledgers"]:
                LedgerRepo.create(
                    conn,
                    CostAndCashLedger(
                        id=None, project_id=pid, entry_type=entry_type, category=category,
                        amount=amount, occurred_date=occurred_date, description=desc,
                        operator=proj.project_manager,
                    ),
                    operator=proj.project_manager,
                )

            for emp, stype, wdate, hrs, content, rstatus, drate, settled in spec["timesheets"]:
                TimesheetRepo.create(
                    conn,
                    TimesheetEntry(
                        id=None, project_id=pid, employee_name=emp, staff_type=stype, work_date=wdate, hours=hrs,
                        work_content=content, review_status=rstatus, daily_rate=drate,
                        allocated_cost=calculate_timesheet_allocation(hrs, drate),
                        reviewer=proj.project_manager if rstatus == "已审核" else "",
                        settled_to_ledger=settled,
                    ),
                    operator=emp,
                )

            for rtype, clevel, cat, title, desc, bdelta, ddelta, alevel, astatus, rect, owner, ddate, pct in spec["changes_risks"]:
                ChangeRiskRepo.create(
                    conn,
                    ChangeAndRiskRecord(
                        id=None, project_id=pid, record_type=rtype, change_level=clevel, category=cat,
                        title=title, description=desc, impact_budget_delta=bdelta, impact_days_delta=ddelta,
                        alert_level=alevel, approval_status=astatus, rectification_plan=rect,
                        owner=owner, due_date=ddate, progress_pct=pct, operator=proj.project_manager,
                    ),
                    operator=proj.project_manager,
                )

            if "settlement" in spec:
                SettlementRepo.upsert(conn, pid, spec["settlement"], operator=proj.project_manager, reason="初始化演示验收与决算数据")

        batch = ImportRepo.create_batch(conn, ImportBatch(
            id=None, filename="演示人工成本分摊表", stored_path="", file_hash="", data_as_of=today.isoformat(),
            sheet_names=["附件9"], project_ids=list(allocations), operator="系统初始化",
        ))
        for pid, row in allocations.items():
            LaborRepo.append_batch(conn, pid, batch.id, batch.data_source_trust, [row], dual_signed=False)

    # 为 4 个代表性演示项目生成两期历史快照（上月截止日 vs 今日截止日），使首页「经营变化」与单项目「变化复核」开箱可体验
    from pmp.application.analytics_query import AnalyticsQuery

    queries = AnalyticsQuery(db)
    prev_day = _days_ago(35)
    curr_day = _days_ago(0)
    for demo_pid in (1, 2, 5, 8):
        try:
            queries.create_project_snapshot(
                demo_pid,
                snapshot_date=prev_day,
                note="演示初始：上期经营快照",
                operator="系统初始化",
            )
            queries.create_project_snapshot(
                demo_pid,
                snapshot_date=curr_day,
                note="演示初始：本期经营快照",
                operator="系统初始化",
            )
        except Exception:
            pass

    return len(specs)
