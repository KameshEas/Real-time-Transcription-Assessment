"""Usage metering (fed by outbox events) and the quota check made before a paid live session starts."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, time
from decimal import Decimal
from typing import Protocol

from hinglish.shared_kernel import Clock, TenantId
from hinglish.shared_kernel.ids import PUBLIC_TENANT
from hinglish.shared_kernel.messages import OutboxMessage
from hinglish.usage.domain.quota import BILLED_STT_ENGINES, SttQuotaPolicy


@dataclass(frozen=True, slots=True)
class UsageEntry:
    tenant_id: TenantId
    vendor: str
    kind: str  # stt_seconds | tts_chars | llm_tokens
    quantity: Decimal
    source_event_id: int | None = None


class UsageRepository(Protocol):
    async def record(self, entry: UsageEntry) -> None:
        """Idempotent on `source_event_id` (outbox delivery is at-least-once)."""
        ...

    async def total_since(self, tenant_id: TenantId, vendor: str, kind: str, since: datetime) -> Decimal: ...


class RecordSttUsage:
    """Handles TranscriptCompleted: meters the billed seconds of the session that just ended."""

    def __init__(self, repo: UsageRepository) -> None:
        self._repo = repo

    async def __call__(self, msg: OutboxMessage) -> None:
        engine = msg.payload.get("engine")
        session_ms = msg.payload.get("session_ms")
        if engine not in BILLED_STT_ENGINES or not session_ms:
            return
        await self._repo.record(
            UsageEntry(
                tenant_id=PUBLIC_TENANT,
                vendor=str(engine),
                kind="stt_seconds",
                quantity=(Decimal(session_ms) / 1000).quantize(Decimal("0.01")),
                source_event_id=msg.id,
            )
        )


class CheckSttQuota:
    def __init__(self, repo: UsageRepository, policy: SttQuotaPolicy, clock: Clock) -> None:
        self._repo = repo
        self._policy = policy
        self._clock = clock

    async def execute(self, engine: str, tenant_id: TenantId = PUBLIC_TENANT) -> None:
        """Raises QuotaExceeded when today's billed seconds (UTC day) reach the cap."""
        if engine not in BILLED_STT_ENGINES:
            return
        now = self._clock.now()
        midnight = datetime.combine(now.date(), time.min, tzinfo=now.tzinfo)
        used = await self._repo.total_since(tenant_id, engine, "stt_seconds", midnight)
        self._policy.check(engine, float(used))
