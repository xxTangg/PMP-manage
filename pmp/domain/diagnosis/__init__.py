"""最小可解释经营体检与跨期快照对比引擎统一门面。"""

from pmp.domain.diagnosis.common import (
    _fmt_wan,
    _collect_ledger_sources,
    _extract_owners,
)
from pmp.domain.diagnosis.completeness import (
    evaluate_data_completeness,
)
from pmp.domain.diagnosis.data_gaps import (
    collect_data_gaps,
)
from pmp.domain.diagnosis.findings import (
    build_structured_findings,
)
from pmp.domain.diagnosis.correlations import (
    build_cross_risk_correlations,
    build_historical_analogue_correlation,
)
from pmp.domain.diagnosis.portfolio import (
    build_portfolio_correlations,
)
from pmp.domain.diagnosis.snapshots import (
    compare_snapshots,
)

__all__ = [
    "_collect_ledger_sources",
    "_extract_owners",
    "_fmt_wan",
    "build_cross_risk_correlations",
    "build_historical_analogue_correlation",
    "build_portfolio_correlations",
    "build_structured_findings",
    "collect_data_gaps",
    "compare_snapshots",
    "evaluate_data_completeness",
]
