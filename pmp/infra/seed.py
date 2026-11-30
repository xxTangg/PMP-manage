"""演示数据初始化器：单一原子事务灌入 12 个覆盖 9 类业务的演示项目。"""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any, Dict, List

from pmp.domain.config import DEFAULT_ARCHIVE_CHECKLIST
from pmp.domain.models import (
    BaselinePlan,
    ChangeAndRiskRecord,
    CostAndCashLedger,
    Project,
    TimesheetEntry,
)
from pmp.domain.rules import calculate_timesheet_allocation
from pmp.infra.database import Database
from pmp.infra.repos import (
    BaselineRepo,
    ChangeRiskRepo,
    LedgerRepo,
    ProjectRepo,
    SettlementRepo,
    TimesheetRepo,
)


def _days_ago(days: int) -> str:
    return (date.today() - timedelta(days=days)).isoformat()


def _days_later(days: int) -> str:
    return (date.today() + timedelta(days=days)).isoformat()


def seed_demo_data(db: Database) -> int:
    """若数据库为空，在单一事务内灌入 12 个覆盖 9 类业务的演示项目。"""
    with db.transaction() as conn:
        if ProjectRepo.count(conn) > 0:
            return 0

        specs: List[Dict[str, Any]] = [
            {
                "project": Project(
                    None, "XM-2026-001", "某省电网数字化调度中台集成项目", "集团外", "战略", "重大",
                    "系统集成", 6800000, 22.0, "陈志远", "华东分公司", "已立项执行",
                ),
                "baseline": dict(
                    labor_budget=1800000, subcontract_budget=1600000, procurement_budget=1300000,
                    travel_special_budget=250000, indirect_tax_budget=250000,
                    planned_duration_days=180, actual_elapsed_days=279, etc_cost=480000,
                    milestones=[
                        {"name": "需求冻结与架构评审", "planned_days": 30, "status": "已完成"},
                        {"name": "核心接口联调", "planned_days": 90, "status": "已滞后"},
                        {"name": "试运行与初验", "planned_days": 180, "status": "未开始"},
                    ],
                    payment_plan=[
                        {"name": "首付款(30%)", "planned_date": _days_ago(260), "amount": 2040000},
                        {"name": "里程碑款(40%)", "planned_date": _days_ago(200), "amount": 2720000},
                        {"name": "终验款(30%)", "planned_date": _days_later(45), "amount": 2040000},
                    ],
                    change_reason="立项评审通过基线 v1",
                ),
                "ledgers": [
                    ("实际成本", "人力成本", 1150000, _days_ago(135), "前期架构与开发人工分摊"),
                    ("实际成本", "人力成本", 1000000, _days_ago(30), "近两月联调加班人工分摊"),
                    ("实际成本", "分包/外协", 1980000, _days_ago(95), "地市接口二次外协分包追加"),
                    ("实际成本", "软硬件/采购", 1200000, _days_ago(60), "中台服务器及中间件采购"),
                    ("实际成本", "差旅/专项", 490000, _days_ago(15), "驻场实施差旅与现场保障"),
                    ("现金支出", "外协付款", 1850000, _days_ago(90), "支付外协阶段款"),
                    ("现金支出", "采购付款", 1200000, _days_ago(55), "硬件采购全额付款"),
                    ("现金支出", "人工实发", 1900000, _days_ago(25), "项目组薪酬与驻场补贴实付"),
                    ("收入确认", "阶段结算", 1800000, _days_ago(120), "架构评审阶段收入确认"),
                    ("收入确认", "阶段结算", 1600000, _days_ago(60), "一期联调阶段收入确认"),
                    ("开票记录", "增值税专票", 4760000, _days_ago(190), "已开具首付款及里程碑发票"),
                    ("回款到账", "合同回款", 2040000, _days_ago(150), "首付款到账"),
                ],
                "timesheets": [
                    ("陈志远", _days_ago(2), 8.0, "电网接口联调缺陷攻关与客户高层对齐", "已审核", 1800, False),
                    ("林晓峰", _days_ago(1), 10.0, "调度中台高并发压测调优", "草稿", 1400, False),
                ],
                "changes_risks": [
                    (
                        "风险预警", "", "成本风险", "现场需求蔓延导致外协与人力双超支",
                        "客户新增 4 个地市接入节点，未签补充协议前先投入实施。",
                        0, 0, "红", "整改中",
                        "1）冻结非核心需求；2）本周与客户商务对齐 65 万补充协议；3）严控剩余外协工时。",
                        "陈志远", _days_later(14), 45,
                    ),
                    (
                        "变更申请", "重大变更", "预算", "新增地市节点接入补充预算申请",
                        "拟申请追加预算 65 万元、工期顺延 45 天。",
                        650000, 45, "橙", "待审批", "",
                        "陈志远", _days_later(7), 20,
                    ),
                ],
            },
            {
                "project": Project(
                    None, "XM-2026-002", "城商行信贷风控核心系统重构", "集团外", "战略", "重大",
                    "软件开发", 4200000, 25.0, "周明轩", "华北分公司", "已立项执行",
                ),
                "baseline": dict(
                    labor_budget=2100000, subcontract_budget=400000, procurement_budget=300000,
                    travel_special_budget=150000, indirect_tax_budget=150000,
                    planned_duration_days=150, actual_elapsed_days=198, etc_cost=460000,
                    milestones=[
                        {"name": "核心模型设计", "planned_days": 40, "status": "已完成"},
                        {"name": "风控引擎研发", "planned_days": 110, "status": "进行中"},
                        {"name": "UAT 验收上线", "planned_days": 150, "status": "未开始"},
                    ],
                    payment_plan=[
                        {"name": "签约款(30%)", "planned_date": _days_ago(160), "amount": 1260000},
                        {"name": "上线款(50%)", "planned_date": _days_ago(105), "amount": 2100000},
                        {"name": "质保款(20%)", "planned_date": _days_later(90), "amount": 840000},
                    ],
                    change_reason="立项基线 v1",
                ),
                "ledgers": [
                    ("实际成本", "人力成本", 1220000, _days_ago(110), "前期风控核心研发人力"),
                    ("实际成本", "人力成本", 1080000, _days_ago(20), "UAT 缺陷修复投入超预算"),
                    ("实际成本", "分包/外协", 380000, _days_ago(65), "性能测试外协"),
                    ("实际成本", "软硬件/采购", 230000, _days_ago(40), "规则引擎授权费"),
                    ("实际成本", "差旅/专项", 120000, _days_ago(15), "北京驻场差旅"),
                    ("现金支出", "人工实发", 2150000, _days_ago(30), "研发人工薪酬实发"),
                    ("现金支出", "外协采购付款", 590000, _days_ago(40), "授权与外协付款"),
                    ("收入确认", "阶段结算", 2100000, _days_ago(35), "完成 50% 研发里程碑"),
                    ("回款到账", "合同回款", 1260000, _days_ago(145), "签约款到账"),
                ],
                "timesheets": [
                    ("周明轩", _days_ago(1), 8.0, "信贷审批流与行内总账联调", "已审核", 1600, False),
                    ("赵思琪", _days_ago(1), 8.0, "风控评分卡单元测试与缺陷修复", "已审核", 1200, False),
                ],
                "changes_risks": [
                    (
                        "风险预警", "", "回款风险", "上线款逾期超3个月触发重点督办，且 EAC 预计超支 12.6%",
                        "客户内部审计流程拖慢上线验收签字，导致驻场团队滞留消耗剩余人力预算。",
                        0, 0, "橙", "整改中",
                        "每周联合客户科技部清理 UAT 遗留清单，压缩驻场人数从 8 人至 4 人，冲刺月底签收。",
                        "周明轩", _days_later(10), 60,
                    ),
                ],
            },
            {
                "project": Project(
                    None, "XM-2026-003", "能源集团生产网年度驻场运维服务", "集团内", "非战略", "中型",
                    "运维服务", 1850000, 22.0, "孙嘉禾", "总部直属", "已立项执行",
                ),
                "baseline": dict(
                    labor_budget=980000, subcontract_budget=120000, procurement_budget=80000,
                    travel_special_budget=60000, indirect_tax_budget=90000,
                    planned_duration_days=365, actual_elapsed_days=210, etc_cost=480000,
                    milestones=[
                        {"name": "Q1-Q2 巡检达标", "planned_days": 180, "status": "已完成"},
                        {"name": "年度 SLA 考核验收", "planned_days": 365, "status": "进行中"},
                    ],
                    payment_plan=[
                        {"name": "上半年服务费(50%)", "planned_date": _days_ago(60), "amount": 925000},
                        {"name": "下半年服务费(50%)", "planned_date": _days_later(150), "amount": 925000},
                    ],
                    change_reason="年度运维立项基线 v1",
                ),
                "ledgers": [
                    ("实际成本", "人力成本", 360000, _days_ago(100), "上半年驻场运维人工"),
                    ("实际成本", "人力成本", 320000, _days_ago(18), "近期驻场运维人工"),
                    ("实际成本", "软硬件/采购", 75000, _days_ago(90), "备品备件采购"),
                    ("现金支出", "人工实发", 650000, _days_ago(15), "运维团队薪酬实发"),
                    ("现金支出", "采购付款", 75000, _days_ago(85), "备品备件付款"),
                    ("收入确认", "阶段结算", 925000, _days_ago(55), "上半年运维服务确认收入"),
                    ("回款到账", "合同回款", 925000, _days_ago(48), "上半年服务费按期到账"),
                ],
                "timesheets": [("孙嘉禾", _days_ago(0), 8.0, "核心交换机季度巡检与应急演练", "草稿", 1300, False)],
                "changes_risks": [],
            },
            {
                "project": Project(
                    None, "XM-2026-004", "大型制造集团十五五数智化顶层规划咨询", "集团外", "战略", "中型",
                    "咨询规划", 1500000, 30.0, "何文博", "华南分公司", "验收中",
                ),
                "baseline": dict(
                    labor_budget=780000, subcontract_budget=50000, procurement_budget=20000,
                    travel_special_budget=90000, indirect_tax_budget=60000,
                    planned_duration_days=120, actual_elapsed_days=128, etc_cost=40000,
                    milestones=[
                        {"name": "现状调研报告", "planned_days": 45, "status": "已完成"},
                        {"name": "顶层规划终稿汇报", "planned_days": 120, "status": "已完成"},
                    ],
                    payment_plan=[
                        {"name": "启动款(40%)", "planned_date": _days_ago(130), "amount": 600000},
                        {"name": "终稿验收款(60%)", "planned_date": _days_ago(40), "amount": 900000},
                    ],
                    change_reason="咨询立项基线 v1",
                ),
                "ledgers": [
                    ("实际成本", "人力成本", 790000, _days_ago(25), "顾问团队工时归集"),
                    ("实际成本", "差旅/专项", 88000, _days_ago(30), "多地工厂调研差旅"),
                    ("现金支出", "人工及差旅实付", 850000, _days_ago(22), "顾问薪酬与差旅报销"),
                    ("收入确认", "阶段结算", 1500000, _days_ago(18), "终稿汇报通过"),
                    ("回款到账", "合同回款", 600000, _days_ago(120), "启动款到账"),
                ],
                "timesheets": [],
                "changes_risks": [],
                "settlement": dict(
                    pre_acceptance_status="已通过",
                    pre_acceptance_date=_days_ago(20),
                    final_acceptance_status="待整改",
                    settlement_status="未开始",
                    retrospective_notes="客户要求补充 3 个试点车间 ROI 测算附表后签发终验单。",
                ),
            },
            {
                "project": Project(
                    None, "XM-2025-018", "某地市政务数据治理与共享交换平台", "集团外", "非战略", "重大",
                    "数据治理", 5200000, 20.0, "陆沉舟", "西南分公司", "验收中",
                ),
                "baseline": dict(
                    labor_budget=2000000, subcontract_budget=1100000, procurement_budget=650000,
                    travel_special_budget=150000, indirect_tax_budget=200000,
                    planned_duration_days=200, actual_elapsed_days=360, etc_cost=180000,
                    milestones=[
                        {"name": "数据标准与目录梳理", "planned_days": 60, "status": "已完成"},
                        {"name": "共享交换平台上线", "planned_days": 200, "status": "已滞后"},
                    ],
                    payment_plan=[
                        {"name": "首付款(20%)", "planned_date": _days_ago(400), "amount": 1040000},
                        {"name": "初验款(50%)", "planned_date": _days_ago(295), "amount": 2600000},
                        {"name": "终验款(30%)", "planned_date": _days_ago(60), "amount": 1560000},
                    ],
                    change_reason="立项基线 v1",
                ),
                "ledgers": [
                    ("实际成本", "人力成本", 2380000, _days_ago(45), "长期驻场治理人力成本"),
                    ("实际成本", "分包/外协", 1260000, _days_ago(115), "数据清洗外协费用"),
                    ("实际成本", "软硬件/采购", 590000, _days_ago(140), "治理工具采购"),
                    ("实际成本", "差旅/专项", 220000, _days_ago(50), "西南片区差旅"),
                    ("现金支出", "外协与采购付款", 1800000, _days_ago(110), "外协与工具付款"),
                    ("现金支出", "人工实发", 2200000, _days_ago(40), "驻场人工薪酬实付"),
                    ("收入确认", "阶段结算", 3640000, _days_ago(100), "初验阶段确认"),
                    ("回款到账", "合同回款", 1040000, _days_ago(160), "仅收到首付款"),
                ],
                "timesheets": [],
                "changes_risks": [
                    (
                        "风险预警", "", "回款风险", "初验款逾期超9个月触发公司层面督办",
                        "地方财政专项资金拨付延期，累计现金净缺口近 300 万元，已进入公司级清欠名单。",
                        0, 0, "红", "整改中",
                        "法务与西南分公司总经理联合发函，对接财政局专项债资金池争取季度末回款 260 万。",
                        "陆沉舟 / 法务部", _days_later(21), 35,
                    ),
                ],
            },
            {
                "project": Project(
                    None, "XM-2025-042", "集团私有云双活灾备中心二期建设", "集团内", "战略", "重大",
                    "云与基础设施", 7500000, 18.0, "顾明远", "总部直属", "决算中",
                ),
                "baseline": dict(
                    labor_budget=1400000, subcontract_budget=900000, procurement_budget=3400000,
                    travel_special_budget=100000, indirect_tax_budget=250000,
                    planned_duration_days=160, actual_elapsed_days=165, etc_cost=0,
                    milestones=[
                        {"name": "设备到货上架", "planned_days": 60, "status": "已完成"},
                        {"name": "双活切换演练与终验", "planned_days": 160, "status": "已完成"},
                    ],
                    payment_plan=[
                        {"name": "到货款(60%)", "planned_date": _days_ago(140), "amount": 4500000},
                        {"name": "终验款(40%)", "planned_date": _days_ago(10), "amount": 3000000},
                    ],
                    change_reason="灾备二期立项基线 v1",
                ),
                "ledgers": [
                    ("实际成本", "人力成本", 1360000, _days_ago(45), "云架构与实施人力"),
                    ("实际成本", "分包/外协", 870000, _days_ago(95), "机房布线与施工分包"),
                    ("实际成本", "软硬件/采购", 3350000, _days_ago(120), "服务器存储采购"),
                    ("实际成本", "间接/税费", 240000, _days_ago(20), "税费及管理分摊"),
                    ("现金支出", "采购与施工付款", 4120000, _days_ago(90), "服务器及机房施工付款"),
                    ("现金支出", "人工实发", 1320000, _days_ago(35), "项目组薪酬实发"),
                    ("收入确认", "阶段结算", 4500000, _days_ago(110), "设备到货确认"),
                    ("收入确认", "阶段结算", 3000000, _days_ago(18), "双活切换正式验收确认"),
                    ("回款到账", "合同回款", 4500000, _days_ago(105), "到货款到账"),
                ],
                "timesheets": [],
                "changes_risks": [],
                "settlement": dict(
                    pre_acceptance_status="已通过",
                    pre_acceptance_date=_days_ago(40),
                    final_acceptance_status="已通过",
                    final_acceptance_date=_days_ago(18),
                    settlement_status="核算中",
                    final_revenue=7500000,
                    final_cost=5820000,
                    receivable_cleared=False,
                    retrospective_notes="硬件集采议价节约 8 万元；正在等待终验尾款 300 万元到账后正式关闭。",
                ),
            },
            {
                "project": Project(
                    None, "XM-2025-009", "券商等保三级与零信任安全加固项目", "集团外", "非战略", "小型",
                    "安全合规", 960000, 25.0, "许清欢", "华东分公司", "已关闭",
                ),
                "baseline": dict(
                    labor_budget=420000, subcontract_budget=80000, procurement_budget=140000,
                    travel_special_budget=30000, indirect_tax_budget=40000,
                    planned_duration_days=90, actual_elapsed_days=86, etc_cost=0,
                    milestones=[
                        {"name": "差距评估", "planned_days": 20, "status": "已完成"},
                        {"name": "零信任上线与等保测评", "planned_days": 90, "status": "已完成"},
                    ],
                    payment_plan=[
                        {"name": "首付款(50%)", "planned_date": _days_ago(140), "amount": 480000},
                        {"name": "验收款(50%)", "planned_date": _days_ago(50), "amount": 480000},
                    ],
                    change_reason="安全加固立项基线 v1",
                ),
                "ledgers": [
                    ("实际成本", "人力成本", 405000, _days_ago(70), "安全实施团队人工"),
                    ("实际成本", "软硬件/采购", 215000, _days_ago(95), "零信任网关与测评费"),
                    ("实际成本", "差旅/专项", 26000, _days_ago(65), "现场测评差旅"),
                    ("现金支出", "全额成本支出", 646000, _days_ago(60), "人工及采购款全额支付"),
                    ("收入确认", "阶段结算", 960000, _days_ago(55), "测评通过全额确认"),
                    ("回款到账", "合同回款", 480000, _days_ago(130), "首付款到账"),
                    ("回款到账", "合同回款", 480000, _days_ago(42), "尾款结清"),
                ],
                "timesheets": [],
                "changes_risks": [],
                "settlement": dict(
                    pre_acceptance_status="已通过",
                    pre_acceptance_date=_days_ago(65),
                    final_acceptance_status="已通过",
                    final_acceptance_date=_days_ago(55),
                    settlement_status="已完成",
                    final_revenue=960000,
                    final_cost=646000,
                    receivable_cleared=True,
                    archive_checklist=[{**item, "checked": True} for item in DEFAULT_ARCHIVE_CHECKLIST],
                    retrospective_notes="复用标准化等保整改模板，工期提前 4 天，最终毛利率 32.7%，建议在华东金融客户全面推广。",
                    closed_at=_days_ago(35) + " 17:30:00",
                ),
            },
            {
                "project": Project(
                    None, "XM-2026-011", "智慧园区边缘视觉终端批量交付项目", "集团外", "非战略", "中型",
                    "智能硬件", 2300000, 18.0, "唐景行", "华南分公司", "已立项执行",
                ),
                "baseline": dict(
                    labor_budget=380000, subcontract_budget=260000, procurement_budget=1100000,
                    travel_special_budget=60000, indirect_tax_budget=80000,
                    planned_duration_days=100, actual_elapsed_days=132, etc_cost=390000,
                    milestones=[
                        {"name": "边缘盒子量产到货", "planned_days": 50, "status": "已完成"},
                        {"name": "园区安装调测", "planned_days": 100, "status": "进行中"},
                    ],
                    payment_plan=[
                        {"name": "预付款(30%)", "planned_date": _days_ago(110), "amount": 690000},
                        {"name": "到货款(40%)", "planned_date": _days_ago(20), "amount": 920000},
                        {"name": "验收款(30%)", "planned_date": _days_later(30), "amount": 690000},
                    ],
                    change_reason="硬件交付立项基线 v1",
                ),
                "ledgers": [
                    ("实际成本", "人力成本", 290000, _days_ago(15), "现场安装调测人工"),
                    ("实际成本", "分包/外协", 240000, _days_ago(40), "弱电施工分包"),
                    ("实际成本", "软硬件/采购", 1080000, _days_ago(55), "边缘视觉终端批量采购"),
                    ("现金支出", "采购及施工付款", 1480000, _days_ago(35), "硬件与施工款支付"),
                    ("收入确认", "阶段结算", 1610000, _days_ago(25), "设备到货验收"),
                    ("回款到账", "合同回款", 690000, _days_ago(100), "预付款到账"),
                    ("回款到账", "合同回款", 920000, _days_ago(12), "到货款按期回款"),
                ],
                "timesheets": [("唐景行", _days_ago(0), 8.0, "B区出入口摄像头算法标定", "草稿", 1350, False)],
                "changes_risks": [
                    (
                        "风险预警", "", "成本风险", "园区夜视补光改造增加剩余施工成本（EAC 预计超支 6.4%）",
                        "剩余施工预计投入 39 万元，将使完工总成本触及 5% 橙色预警线。",
                        0, 0, "橙", "整改中",
                        "优化布线方案并复用旧杆件，力争压缩剩余 ETC 至 26 万元以内。",
                        "唐景行", _days_later(18), 50,
                    ),
                ],
            },
            {
                "project": Project(
                    None, "XM-2026-014", "AI 行业大模型知识引擎联合研发专项", "内部", "战略", "中型",
                    "联合研发", 1200000, 15.0, "沈知行", "总部直属", "已立项执行",
                ),
                "baseline": dict(
                    labor_budget=720000, subcontract_budget=150000, procurement_budget=180000,
                    travel_special_budget=30000, indirect_tax_budget=20000,
                    planned_duration_days=120, actual_elapsed_days=118, etc_cost=120000,
                    milestones=[
                        {"name": "基座微调与评测", "planned_days": 60, "status": "已完成"},
                        {"name": "行业试点上线", "planned_days": 120, "status": "进行中"},
                    ],
                    payment_plan=[
                        {"name": "内部结算首期(50%)", "planned_date": _days_ago(80), "amount": 600000},
                        {"name": "内部结题结算(50%)", "planned_date": _days_later(20), "amount": 600000},
                    ],
                    change_reason="联合研发立项基线 v1",
                ),
                "ledgers": [
                    ("实际成本", "人力成本", 860000, _days_ago(14), "算法工程师全职投入"),
                    ("实际成本", "软硬件/采购", 390000, _days_ago(30), "GPU 算力租赁与高质量语料标注"),
                    ("现金支出", "算力与人力实付", 1180000, _days_ago(12), "算力账单与研发人工支出"),
                    ("收入确认", "阶段结算", 600000, _days_ago(60), "中期评审内部结算"),
                    ("回款到账", "合同回款", 600000, _days_ago(55), "内部经费划拨"),
                ],
                "timesheets": [("沈知行", _days_ago(1), 9.0, "RAG 检索召回率优化与评测基准跑批", "已审核", 1800, False)],
                "changes_risks": [
                    (
                        "风险预警", "", "成本风险", "算力消耗超预期导致项目预计完工亏损 17 万元",
                        "多轮模型蒸馏训练超出原算力预算，人力与采购分项均已突破基线。",
                        0, 0, "红", "整改中",
                        "切换至量化推理集群降低 40% 算力费用，并向集团科技部申报研发创新补贴。",
                        "沈知行", _days_later(12), 70,
                    ),
                ],
            },
            {
                "project": Project(
                    None, "", "港口物流智能调度 SaaS 二期（商机筹备）", "集团外", "非战略", "小型",
                    "软件开发", 880000, 22.0, "陈志远", "华东分公司", "商机筹备",
                ),
                "baseline": None,
                "ledgers": [],
                "timesheets": [],
                "changes_risks": [],
            },
            {
                "project": Project(
                    None, "XM-2026-019", "华北分部数据库高可用巡检优化", "集团内", "非战略", "零星",
                    "运维服务", 280000, 25.0, "周明轩", "华北分公司", "已立项执行",
                ),
                "baseline": dict(
                    labor_budget=160000, subcontract_budget=0, procurement_budget=20000,
                    travel_special_budget=10000, indirect_tax_budget=15000,
                    planned_duration_days=45, actual_elapsed_days=30, etc_cost=65000,
                    milestones=[
                        {"name": "主从切换压测", "planned_days": 30, "status": "已完成"},
                        {"name": "交付报告验收", "planned_days": 45, "status": "进行中"},
                    ],
                    payment_plan=[{"name": "一次性验收款(100%)", "planned_date": _days_later(20), "amount": 280000}],
                    change_reason="零星项目立项基线 v1",
                ),
                "ledgers": [
                    ("实际成本", "人力成本", 112000, _days_ago(5), "DBA 现场优化工时"),
                    ("现金支出", "人工实发", 105000, _days_ago(5), "DBA 薪酬实发"),
                ],
                "timesheets": [("赵思琪", _days_ago(0), 6.0, "慢 SQL 治理与索引优化", "草稿", 1200, False)],
                "changes_risks": [],
            },
            {
                "project": Project(
                    None, "XM-2026-021", "西南医院智慧病房物联网集成项目", "集团外", "非战略", "中型",
                    "系统集成", 2650000, 20.0, "陆沉舟", "西南分公司", "已立项执行",
                ),
                "baseline": dict(
                    labor_budget=620000, subcontract_budget=480000, procurement_budget=850000,
                    travel_special_budget=60000, indirect_tax_budget=90000,
                    planned_duration_days=140, actual_elapsed_days=110, etc_cost=460000,
                    milestones=[
                        {"name": "样板病房交付", "planned_days": 50, "status": "已完成"},
                        {"name": "全院联调验收", "planned_days": 140, "status": "进行中"},
                    ],
                    payment_plan=[
                        {"name": "首付款(30%)", "planned_date": _days_ago(100), "amount": 795000},
                        {"name": "样板验收款(30%)", "planned_date": _days_ago(42), "amount": 795000},
                        {"name": "终验款(40%)", "planned_date": _days_later(35), "amount": 1060000},
                    ],
                    change_reason="立项基线 v1",
                ),
                "ledgers": [
                    ("实际成本", "人力成本", 480000, _days_ago(12), "实施与开发人工"),
                    ("实际成本", "分包/外协", 380000, _days_ago(30), "病房弱电布线施工"),
                    ("实际成本", "软硬件/采购", 700000, _days_ago(45), "物联网床旁终端采购"),
                    ("现金支出", "采购与施工付款", 1020000, _days_ago(28), "终端及施工付款"),
                    ("现金支出", "人工实发", 450000, _days_ago(10), "团队薪酬实发"),
                    ("收入确认", "阶段结算", 1590000, _days_ago(45), "样板病房验收通过"),
                    ("回款到账", "合同回款", 795000, _days_ago(92), "首付款到账"),
                ],
                "timesheets": [("陆沉舟", _days_ago(0), 8.0, "住院部 3-5 楼床旁终端联调", "草稿", 1500, False)],
                "changes_risks": [],
            },
        ]

        for spec in specs:
            proj = ProjectRepo.create(conn, spec["project"], operator="系统初始化", reason="演示数据建档")
            pid = int(proj.id)  # type: ignore[arg-type]

            if spec["baseline"]:
                bl = spec["baseline"]
                BaselineRepo.create_version(
                    conn,
                    BaselinePlan(
                        id=None, project_id=pid, version=1, is_current=True,
                        labor_budget=bl["labor_budget"], subcontract_budget=bl["subcontract_budget"],
                        procurement_budget=bl["procurement_budget"], travel_special_budget=bl["travel_special_budget"],
                        indirect_tax_budget=bl["indirect_tax_budget"], total_target_cost=0.0,
                        planned_duration_days=bl["planned_duration_days"], actual_elapsed_days=bl["actual_elapsed_days"],
                        etc_cost=bl.get("etc_cost", 0.0), milestones=bl["milestones"],
                        payment_plan=bl["payment_plan"], change_reason=bl["change_reason"],
                        created_by=proj.project_manager,
                    ),
                    operator=proj.project_manager,
                )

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

            for emp, wdate, hrs, content, rstatus, drate, settled in spec["timesheets"]:
                TimesheetRepo.create(
                    conn,
                    TimesheetEntry(
                        id=None, project_id=pid, employee_name=emp, work_date=wdate, hours=hrs,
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

        return len(specs)
