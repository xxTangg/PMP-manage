"""云安全部门 6 个典型“烂账”演示样板数据（极简盘账 Demo 专用）。"""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any, Dict, List, Optional

from pmp.application.excel_tables import PILOT_HEADERS


def _offset_day(base: date, days: int) -> str:
    return (base + timedelta(days=days)).isoformat()


def get_pilot_demo_specs(as_of: Optional[date] = None) -> List[Dict[str, Any]]:
    """返回 6 个高度还原真实云安全烂账形态的样板规格（金额单位：万元）。"""
    today = as_of or date.today()
    return [
        # 1. 正常盈利项目（边界清晰、成本可控、回款正常）
        {
            "row": [
                "云安全态势感知平台一期建设",
                "林致远",
                "执行中",
                240,
                175,
                95,
                25,
                30,
                20,
                144,
                _offset_day(today, 45),
                "进度正常，按计划推进初验与二期回款",
            ],
            "milestones": [
                {"name": "安全探针与平台部署上线", "planned_end": _offset_day(today, -35), "actual_end": _offset_day(today, -38), "status": "已完成"},
                {"name": "客户初验与联调报告签收", "planned_end": _offset_day(today, 15), "actual_end": "", "status": "进行中"},
                {"name": "终验与等保合规交付", "planned_end": _offset_day(today, 45), "actual_end": "", "status": "未开始"},
            ],
            "payment_plan": [
                {"name": "首付款(30%)", "planned_date": _offset_day(today, -90), "amount": 720000, "received_amount": 720000},
                {"name": "初验款(30%)", "planned_date": _offset_day(today, -20), "amount": 720000, "received_amount": 720000},
                {"name": "终验款(30%)", "planned_date": _offset_day(today, 55), "amount": 720000, "received_amount": 0},
                {"name": "质保金(10%)", "planned_date": _offset_day(today, 410), "amount": 240000, "received_amount": 0},
            ],
        },
        # 2. 人工拖垮超期项目（缺 ETC，计划终验日已过 4 个月，人工占总投入 > 70%，逼近合同额）
        {
            "row": [
                "政务云等保三级持续托管改造",
                "周明轩",
                "待验收",
                180,
                140,
                122,
                18,
                14,
                "",
                72,
                _offset_day(today, -125),
                "客户需求反复变更，驻场团队滞留超 4 个月未终验，后续投入未报",
            ],
            "milestones": [
                {"name": "等保差距评估与整改方案", "planned_end": _offset_day(today, -210), "actual_end": _offset_day(today, -205), "status": "已完成"},
                {"name": "客户终验签收", "planned_end": _offset_day(today, -125), "actual_end": "", "status": "已滞后"},
            ],
            "payment_plan": [
                {"name": "首付款(40%)", "planned_date": _offset_day(today, -230), "amount": 720000, "received_amount": 720000},
                {"name": "终验款(50%)", "planned_date": _offset_day(today, -110), "amount": 900000, "received_amount": 0},
                {"name": "质保金(10%)", "planned_date": _offset_day(today, 240), "amount": 180000, "received_amount": 0},
            ],
        },
        # 3. 外协超支铁定亏损项目（已投入已超合同额，外协分包占比最高）
        {
            "row": [
                "金融行业零信任网关集成项目",
                "陈志远",
                "执行中",
                200,
                160,
                52,
                126,
                42,
                "",
                100,
                _offset_day(today, 20),
                "异构业务系统适配复杂度低估，外协二次追加导致严重超支",
            ],
            "milestones": [
                {"name": "零信任网关核心部署", "planned_end": _offset_day(today, -45), "actual_end": _offset_day(today, -40), "status": "已完成"},
                {"name": "行内 18 套应用联调验收", "planned_end": _offset_day(today, 20), "actual_end": "", "status": "进行中"},
            ],
            "payment_plan": [
                {"name": "签约首付款(50%)", "planned_date": _offset_day(today, -120), "amount": 1000000, "received_amount": 1000000},
                {"name": "终验尾款(50%)", "planned_date": _offset_day(today, 30), "amount": 1000000, "received_amount": 0},
            ],
        },
        # 4. 纸面盈利、严重垫资项目（已验收未结清，账面毛利尚可但净垫资极高）
        {
            "row": [
                "能源集团云原生安全防护体系",
                "许清欢",
                "已验收未结清",
                320,
                230,
                115,
                45,
                55,
                5,
                64,
                _offset_day(today, -30),
                "已完成客户验收，但验收单在客户财务审批停滞，仅收到 20% 首付款",
            ],
            "milestones": [
                {"name": "容器安全与微隔离部署", "planned_end": _offset_day(today, -75), "actual_end": _offset_day(today, -72), "status": "已完成"},
                {"name": "客户正式验收", "planned_end": _offset_day(today, -30), "actual_end": _offset_day(today, -28), "status": "已完成"},
            ],
            "payment_plan": [
                {"name": "首付款(20%)", "planned_date": _offset_day(today, -160), "amount": 640000, "received_amount": 640000},
                {"name": "验收款(70%)", "planned_date": _offset_day(today, -15), "amount": 2240000, "received_amount": 0},
                {"name": "质保金(10%)", "planned_date": _offset_day(today, 330), "amount": 320000, "received_amount": 0},
            ],
        },
        # 5. 无合同纯失血项目（合同额为 0，无合同先实施，已持续贴入人工与采购/差旅）
        {
            "row": [
                "某省厅攻防演练驻场应急保障",
                "陆沉舟",
                "无合同先实施",
                0,
                "",
                48,
                8,
                12,
                "",
                0,
                _offset_day(today, -15),
                "客户口头承诺后补协议，已派驻安全专家连续保障 3 个月",
            ],
            "milestones": [],
            "payment_plan": [],
        },
        # 6. 疑似漏报人工 / 黑盒项目（填了合同和少量采购，总人工成本留空，暴露“假盈利”）
        {
            "row": [
                "云安全合规审计与漏洞扫描服务",
                "唐景行",
                "执行中",
                150,
                105,
                "",
                0,
                22,
                "",
                45,
                _offset_day(today, 35),
                "仅填报扫描设备采购费，尚未填报自有安全工程师人工投入",
            ],
            "milestones": [
                {"name": "扫描工具部署与首轮基线审计", "planned_end": _offset_day(today, 10), "actual_end": "", "status": "进行中"},
            ],
            "payment_plan": [
                {"name": "首付款(30%)", "planned_date": _offset_day(today, -40), "amount": 450000, "received_amount": 450000},
                {"name": "终验款(70%)", "planned_date": _offset_day(today, 45), "amount": 1050000, "received_amount": 0},
            ],
        },
    ]


def get_pilot_demo_grid_rows(as_of: Optional[date] = None) -> List[List[Any]]:
    """返回含 12 列标准表头的演示样板二维数组（金额单位：万元）。"""
    return [list(PILOT_HEADERS), *[list(spec["row"]) for spec in get_pilot_demo_specs(as_of)]]
