"""Rate limiting port. Stage 0 uses an in-process sliding window; Stage 1+ swaps in Redis (shared across
instances) without touching callers."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True, slots=True)
class RateDecision:
    allowed: bool
    retry_after_s: int = 0


@dataclass(frozen=True, slots=True)
class RateRule:
    limit: int
    window_s: float


class RateLimiter(Protocol):
    async def hit(self, key: str, rule: RateRule) -> RateDecision:
        """Count one event for `key`; deny once `rule.limit` events fall inside the window."""
        ...


class ConcurrencyGuard(Protocol):
    def acquire(self, key: str, limit: int) -> bool: ...

    def release(self, key: str) -> None: ...
