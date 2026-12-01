from __future__ import annotations

from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from hinglish.platform.tables import usage_records
from hinglish.shared_kernel import TenantId
from hinglish.usage.application.usage import UsageEntry


class SqlUsageRepository:
    def __init__(self, sessions: async_sessionmaker[AsyncSession]) -> None:
        self._sessions = sessions

    async def record(self, entry: UsageEntry) -> None:
        stmt = (
            pg_insert(usage_records)
            .values(
                tenant_id=entry.tenant_id,
                vendor=entry.vendor,
                kind=entry.kind,
                quantity=entry.quantity,
                source_event_id=entry.source_event_id,
            )
            .on_conflict_do_nothing(index_elements=[usage_records.c.source_event_id])
        )
        async with self._sessions() as db, db.begin():
            await db.execute(stmt)

    async def total_since(self, tenant_id: TenantId, vendor: str, kind: str, since: datetime) -> Decimal:
        stmt = select(func.coalesce(func.sum(usage_records.c.quantity), 0)).where(
            usage_records.c.tenant_id == tenant_id,
            usage_records.c.vendor == vendor,
            usage_records.c.kind == kind,
            usage_records.c.created_at >= since,
        )
        async with self._sessions() as db:
            return Decimal((await db.execute(stmt)).scalar_one())


class MemoryUsageRepository:
    def __init__(self) -> None:
        self.entries: list[tuple[datetime, UsageEntry]] = []

    async def record(self, entry: UsageEntry) -> None:
        if entry.source_event_id is not None and any(
            e.source_event_id == entry.source_event_id for _, e in self.entries
        ):
            return
        self.entries.append((datetime.now(UTC), entry))

    async def total_since(self, tenant_id: TenantId, vendor: str, kind: str, since: datetime) -> Decimal:
        return sum(
            (
                e.quantity
                for at, e in self.entries
                if e.tenant_id == tenant_id and e.vendor == vendor and e.kind == kind and at >= since
            ),
            Decimal(0),
        )
