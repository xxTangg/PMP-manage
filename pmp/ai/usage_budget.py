"""AI 经营分析模型用量、单价估算与统一执行预算管理。"""

from __future__ import annotations

import os
import time
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Tuple


def _opt_int(val: Any) -> Optional[int]:
    if val is None or isinstance(val, bool):
        return None
    try:
        return int(val)
    except (TypeError, ValueError):
        return None


def _opt_float(val: Any) -> Optional[float]:
    if val is None or isinstance(val, bool):
        return None
    try:
        return float(val)
    except (TypeError, ValueError):
        return None


def extract_usage_metrics(raw_usage: Any) -> Dict[str, Optional[int]]:
    """提取模型单次调用的输入/输出/缓存命中 Token；缺失字段保持 None，严禁计作 0。"""
    if not isinstance(raw_usage, dict) or not raw_usage:
        return {
            "prompt_tokens": None,
            "completion_tokens": None,
            "total_tokens": None,
            "cache_hit_tokens": None,
            "cache_miss_tokens": None,
        }

    prompt_tokens = _opt_int(raw_usage.get("prompt_tokens"))
    completion_tokens = _opt_int(raw_usage.get("completion_tokens"))
    total_tokens = _opt_int(raw_usage.get("total_tokens"))
    if total_tokens is None and prompt_tokens is not None and completion_tokens is not None:
        total_tokens = prompt_tokens + completion_tokens

    # DeepSeek / OpenAI 兼容字段：prompt_cache_hit_tokens 或 prompt_tokens_details.cached_tokens
    details = raw_usage.get("prompt_tokens_details") if isinstance(raw_usage.get("prompt_tokens_details"), dict) else {}
    cache_hit_tokens = _opt_int(raw_usage.get("prompt_cache_hit_tokens"))
    if cache_hit_tokens is None:
        cache_hit_tokens = _opt_int(details.get("cached_tokens"))

    cache_miss_tokens = _opt_int(raw_usage.get("prompt_cache_miss_tokens"))
    if cache_miss_tokens is None and prompt_tokens is not None and cache_hit_tokens is not None:
        cache_miss_tokens = max(0, prompt_tokens - cache_hit_tokens)

    return {
        "prompt_tokens": prompt_tokens,
        "completion_tokens": completion_tokens,
        "total_tokens": total_tokens,
        "cache_hit_tokens": cache_hit_tokens,
        "cache_miss_tokens": cache_miss_tokens,
    }


@dataclass(frozen=True)
class ModelPricing:
    """模型计费单价配置（单位：元 / 100 万 Token）。未配置时为 None，不伪造费用。"""

    model: str
    input_per_1m: Optional[float]
    cache_hit_per_1m: Optional[float]
    output_per_1m: Optional[float]
    effective_date: str = ""

    @property
    def is_configured(self) -> bool:
        return self.input_per_1m is not None and self.output_per_1m is not None

    def estimate_cost_cny(
        self,
        *,
        prompt_tokens: Optional[int],
        completion_tokens: Optional[int],
        cache_hit_tokens: Optional[int] = None,
        cache_miss_tokens: Optional[int] = None,
    ) -> Optional[float]:
        if not self.is_configured:
            return None
        if prompt_tokens is None or completion_tokens is None:
            return None

        in_price = float(self.input_per_1m or 0.0)
        out_price = float(self.output_per_1m or 0.0)
        hit_price = float(self.cache_hit_per_1m) if self.cache_hit_per_1m is not None else in_price

        if cache_hit_tokens is not None:
            miss = (
                int(cache_miss_tokens)
                if cache_miss_tokens is not None
                else max(0, int(prompt_tokens) - int(cache_hit_tokens))
            )
            input_cost = (miss * in_price + int(cache_hit_tokens) * hit_price) / 1_000_000.0
        else:
            input_cost = (int(prompt_tokens) * in_price) / 1_000_000.0
        output_cost = (int(completion_tokens) * out_price) / 1_000_000.0
        return round(input_cost + output_cost, 6)


def load_model_pricing(model: str) -> Optional[ModelPricing]:
    """从环境变量加载模型单价与生效日期；未配置单价则返回 None（费用显示为未知）。"""
    in_raw = (os.environ.get("AI_PRICE_INPUT_PER_1M") or "").strip()
    out_raw = (os.environ.get("AI_PRICE_OUTPUT_PER_1M") or "").strip()
    if not in_raw or not out_raw:
        return None
    hit_raw = (os.environ.get("AI_PRICE_CACHE_HIT_PER_1M") or "").strip()
    eff_date = (os.environ.get("AI_PRICE_EFFECTIVE_DATE") or "").strip()
    in_val = _opt_float(in_raw)
    out_val = _opt_float(out_raw)
    if in_val is None or out_val is None:
        return None
    hit_val = _opt_float(hit_raw) if hit_raw else None
    return ModelPricing(
        model=model,
        input_per_1m=in_val,
        cache_hit_per_1m=hit_val,
        output_per_1m=out_val,
        effective_date=eff_date,
    )


@dataclass
class ModelCallRecord:
    """单次模型请求的完整用量、耗时与停止原因记录。"""

    stage: str
    model: str
    prompt_tokens: Optional[int]
    completion_tokens: Optional[int]
    total_tokens: Optional[int]
    cache_hit_tokens: Optional[int]
    cache_miss_tokens: Optional[int]
    latency_ms: int
    tool_result_chars: int = 0
    is_retry: bool = False
    finish_reason: str = ""
    estimated_cost_cny: Optional[float] = None

    def to_dict(self) -> Dict[str, Any]:
        return {
            "stage": self.stage,
            "model": self.model,
            "prompt_tokens": self.prompt_tokens,
            "completion_tokens": self.completion_tokens,
            "total_tokens": self.total_tokens,
            "cache_hit_tokens": self.cache_hit_tokens,
            "cache_miss_tokens": self.cache_miss_tokens,
            "latency_ms": self.latency_ms,
            "tool_result_chars": self.tool_result_chars,
            "is_retry": self.is_retry,
            "finish_reason": self.finish_reason,
            "estimated_cost_cny": self.estimated_cost_cny,
        }


@dataclass
class ExecutionBudget:
    """统一预算控制器：同一调查内的调用次数、重试、Token、工具数与总耗时受同一预算约束。"""

    max_llm_calls: int = 3
    max_tool_calls: int = 24
    max_total_timeout_sec: float = 120.0
    max_input_tokens: int = 48000
    max_output_tokens: int = 12000
    reserve_final_output_tokens: int = 2500
    reserve_final_calls: int = 1
    started_at: float = field(default_factory=time.monotonic)
    calls: List[ModelCallRecord] = field(default_factory=list)
    tool_calls_count: int = 0
    tool_latency_ms: int = 0
    tool_result_chars_total: int = 0

    def elapsed_sec(self) -> float:
        return max(0.0, time.monotonic() - self.started_at)

    def remaining_sec(self) -> float:
        return max(0.0, float(self.max_total_timeout_sec) - self.elapsed_sec())

    def _billable_calls(self) -> List[ModelCallRecord]:
        """排除未连上或未计费的纯报错占位调用（仅当存在其他成功调用时）。"""
        non_err = [c for c in self.calls if c.finish_reason != "error"]
        return non_err if non_err else list(self.calls)

    def _sum_known(self, attr: str) -> Tuple[Optional[int], bool]:
        target_calls = self._billable_calls()
        if not target_calls:
            return None, True
        vals = [getattr(c, attr) for c in target_calls]
        if any(v is None for v in vals):
            known = [int(v) for v in vals if v is not None]
            return (sum(known) if known else None), False
        return sum(int(v) for v in vals), True

    def can_make_call(self, *, for_final_answer: bool = False) -> Tuple[bool, str]:
        if self.elapsed_sec() >= float(self.max_total_timeout_sec):
            return False, "hit_timeout_limit"

        used_calls = len(self.calls)
        reserve_calls = 0 if for_final_answer else max(0, int(self.reserve_final_calls))
        if used_calls + 1 + reserve_calls > int(self.max_llm_calls):
            return False, "hit_llm_call_budget"

        in_sum, _ = self._sum_known("prompt_tokens")
        if in_sum is not None and in_sum >= int(self.max_input_tokens):
            return False, "hit_input_token_budget"

        out_sum, _ = self._sum_known("completion_tokens")
        out_cap = int(self.max_output_tokens)
        if not for_final_answer:
            out_cap = max(1, out_cap - int(self.reserve_final_output_tokens))
        if out_sum is not None and out_sum >= out_cap:
            return False, "hit_output_token_budget"

        return True, ""

    def can_run_tool(self) -> Tuple[bool, str]:
        if self.elapsed_sec() >= float(self.max_total_timeout_sec):
            return False, "hit_timeout_limit"
        if self.tool_calls_count >= int(self.max_tool_calls):
            return False, "hit_tool_call_limit"
        return True, ""

    def record_tool_execution(self, elapsed_ms: int, result_chars: int) -> None:
        self.tool_calls_count += 1
        self.tool_latency_ms += max(0, int(elapsed_ms))
        self.tool_result_chars_total += max(0, int(result_chars))

    def record_call(
        self,
        *,
        stage: str,
        model: str,
        raw_usage: Any,
        latency_ms: int,
        tool_result_chars: int = 0,
        is_retry: bool = False,
        finish_reason: str = "",
        pricing: Optional[ModelPricing] = None,
    ) -> ModelCallRecord:
        metrics = extract_usage_metrics(raw_usage)
        active_pricing = pricing if pricing is not None else load_model_pricing(model)
        cost = (
            active_pricing.estimate_cost_cny(
                prompt_tokens=metrics["prompt_tokens"],
                completion_tokens=metrics["completion_tokens"],
                cache_hit_tokens=metrics["cache_hit_tokens"],
                cache_miss_tokens=metrics["cache_miss_tokens"],
            )
            if active_pricing
            else None
        )
        rec = ModelCallRecord(
            stage=stage,
            model=model,
            prompt_tokens=metrics["prompt_tokens"],
            completion_tokens=metrics["completion_tokens"],
            total_tokens=metrics["total_tokens"],
            cache_hit_tokens=metrics["cache_hit_tokens"],
            cache_miss_tokens=metrics["cache_miss_tokens"],
            latency_ms=max(0, int(latency_ms)),
            tool_result_chars=max(0, int(tool_result_chars)),
            is_retry=bool(is_retry),
            finish_reason=str(finish_reason or ""),
            estimated_cost_cny=cost,
        )
        self.calls.append(rec)
        return rec

    def summary(self, *, stop_reason: str = "", total_latency_ms: Optional[int] = None) -> Dict[str, Any]:
        llm_calls = len(self.calls)
        retry_calls = sum(1 for c in self.calls if c.is_retry)
        llm_latency = sum(c.latency_ms for c in self.calls)
        wall_ms = int(total_latency_ms) if total_latency_ms is not None else int(self.elapsed_sec() * 1000)

        if llm_calls == 0:
            return {
                "llm_calls": 0,
                "retry_calls": 0,
                "tool_calls": self.tool_calls_count,
                "prompt_tokens": 0,
                "completion_tokens": 0,
                "total_tokens": 0,
                "cache_hit_tokens": 0,
                "cache_miss_tokens": 0,
                "cache_hit_rate_pct": None,
                "usage_complete": True,
                "estimated_cost_cny": 0.0,
                "pricing_effective_date": "",
                "total_latency_ms": wall_ms,
                "llm_latency_ms": 0,
                "tool_latency_ms": self.tool_latency_ms,
                "tool_result_chars": self.tool_result_chars_total,
                "stop_reason": stop_reason or "completed",
                "calls": [],
            }

        p_sum, p_complete = self._sum_known("prompt_tokens")
        c_sum, c_complete = self._sum_known("completion_tokens")
        t_sum, t_complete = self._sum_known("total_tokens")
        hit_sum, hit_complete = self._sum_known("cache_hit_tokens")
        miss_sum, miss_complete = self._sum_known("cache_miss_tokens")
        usage_complete = bool(p_complete and c_complete and t_complete)

        cache_hit_rate: Optional[float] = None
        if hit_complete and p_complete and p_sum and p_sum > 0 and hit_sum is not None:
            cache_hit_rate = round((hit_sum / p_sum) * 100.0, 2)

        target_calls = self._billable_calls()
        costs = [c.estimated_cost_cny for c in target_calls]
        est_cost: Optional[float]
        if not costs or any(v is None for v in costs):
            est_cost = None
        else:
            est_cost = round(sum(float(v) for v in costs if v is not None), 6)

        eff_date = ""
        pricing = load_model_pricing(target_calls[-1].model)
        if pricing:
            eff_date = pricing.effective_date

        return {
            "llm_calls": llm_calls,
            "retry_calls": retry_calls,
            "tool_calls": self.tool_calls_count,
            "prompt_tokens": p_sum if p_complete else None,
            "completion_tokens": c_sum if c_complete else None,
            "total_tokens": t_sum if t_complete else None,
            "known_total_tokens": t_sum,
            "cache_hit_tokens": hit_sum if hit_complete else None,
            "cache_miss_tokens": miss_sum if miss_complete else None,
            "cache_hit_rate_pct": cache_hit_rate,
            "usage_complete": usage_complete,
            "estimated_cost_cny": est_cost,
            "pricing_effective_date": eff_date,
            "total_latency_ms": wall_ms,
            "llm_latency_ms": llm_latency,
            "tool_latency_ms": self.tool_latency_ms,
            "tool_result_chars": self.tool_result_chars_total,
            "stop_reason": stop_reason or "completed",
            "calls": [c.to_dict() for c in self.calls],
        }
