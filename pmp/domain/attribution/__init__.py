"""v3.0 Phase 1 确定性归因定位与反线下循环引擎统一门面（归因链 A / B / C / D）。"""

from pmp.domain.attribution.common import (
    _fmt_wan,
    _ym_diff,
    _make_finding,
)
from pmp.domain.attribution.profit_cost import (
    evaluate_profit_and_cost_attribution,
)
from pmp.domain.attribution.portfolio_labor import (
    build_program_group_consolidation,
    detect_portfolio_labor_allocation_anomalies,
)
from pmp.domain.attribution.receivable_invoice import (
    evaluate_receivable_and_invoice_attribution,
)
from pmp.domain.attribution.delivery_stagnant import (
    evaluate_delivery_process_signals,
    detect_stagnant_items,
)

__all__ = [
    "_fmt_wan",
    "_make_finding",
    "_ym_diff",
    "build_program_group_consolidation",
    "detect_portfolio_labor_allocation_anomalies",
    "detect_stagnant_items",
    "evaluate_delivery_process_signals",
    "evaluate_profit_and_cost_attribution",
    "evaluate_receivable_and_invoice_attribution",
]
