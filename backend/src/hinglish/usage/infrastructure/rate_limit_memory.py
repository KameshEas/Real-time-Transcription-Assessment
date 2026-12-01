from __future__ import annotations

import math
import time
from collections import defaultdict, deque
from collections.abc import Callable

from hinglish.usage.application.rate_limit import RateDecision, RateRule

MAX_KEYS = 50_000  # bound memory under abuse: oldest keys are dropped first


class MemoryRateLimiter:
    """Sliding-window log per key. Single process only (one instance in Stage 0)."""

    def __init__(self, now: Callable[[], float] = time.monotonic) -> None:
        self._now = now
        self._hits: dict[str, deque[float]] = {}

    async def hit(self, key: str, rule: RateRule) -> RateDecision:
        now = self._now()
        hits = self._hits.get(key)
        if hits is None:
            if len(self._hits) >= MAX_KEYS:
                self._hits.pop(next(iter(self._hits)))
            hits = self._hits[key] = deque()
        while hits and hits[0] <= now - rule.window_s:
            hits.popleft()
        if len(hits) >= rule.limit:
            return RateDecision(False, max(1, math.ceil(hits[0] + rule.window_s - now)))
        hits.append(now)
        return RateDecision(True)


class MemoryConcurrencyGuard:
    def __init__(self) -> None:
        self._active: defaultdict[str, int] = defaultdict(int)

    def acquire(self, key: str, limit: int) -> bool:
        if self._active[key] >= limit:
            return False
        self._active[key] += 1
        return True

    def release(self, key: str) -> None:
        self._active[key] = max(0, self._active[key] - 1)
        if not self._active[key]:
            del self._active[key]
