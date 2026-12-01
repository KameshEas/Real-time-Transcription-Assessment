"""Outbox relay (ARCHITECTURE §9): delivers committed domain events to handlers, at least once.

SQL: rows are claimed with `FOR UPDATE SKIP LOCKED`, so several workers can run side by side without
handling the same event twice at the same time. A handler failure leaves the row unpublished and bumps
`attempts`; after MAX_ATTEMPTS it is parked (skipped) for inspection instead of blocking the queue.
"""

from __future__ import annotations

import asyncio
import contextlib
from collections.abc import Awaitable, Callable, Mapping, Sequence
from typing import Protocol

import structlog
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from hinglish.messaging.outbox import event_record
from hinglish.platform.tables import outbox_events
from hinglish.shared_kernel.messages import OutboxMessage

log = structlog.get_logger()

Handler = Callable[[OutboxMessage], Awaitable[None]]
MAX_ATTEMPTS = 10


class OutboxSource(Protocol):
    async def process_batch(self, limit: int, deliver: Callable[[OutboxMessage], Awaitable[bool]]) -> int:
        """Claim up to `limit` unpublished messages, deliver each, mark success/failure. Returns count."""
        ...


class SqlOutboxSource:
    def __init__(self, sessions: async_sessionmaker[AsyncSession]) -> None:
        self._sessions = sessions

    async def process_batch(self, limit: int, deliver: Callable[[OutboxMessage], Awaitable[bool]]) -> int:
        async with self._sessions() as db, db.begin():
            rows = (
                (
                    await db.execute(
                        select(outbox_events)
                        .where(
                            outbox_events.c.published_at.is_(None), outbox_events.c.attempts < MAX_ATTEMPTS
                        )
                        .order_by(outbox_events.c.id)
                        .limit(limit)
                        .with_for_update(skip_locked=True)
                    )
                )
                .mappings()
                .all()
            )
            for r in rows:
                msg = OutboxMessage(r["id"], r["aggregate_id"], r["type"], r["occurred_at"], r["payload"])
                ok = await deliver(msg)
                values = {"published_at": func.now()} if ok else {"attempts": outbox_events.c.attempts + 1}
                await db.execute(update(outbox_events).where(outbox_events.c.id == r["id"]).values(values))
            return len(rows)


class MemoryOutboxSource:
    """Reads the in-memory store's event list; the list index (+1) is the message id."""

    def __init__(self, events: list[object]) -> None:
        self._events = events
        self._published: set[int] = set()
        self._attempts: dict[int, int] = {}

    async def process_batch(self, limit: int, deliver: Callable[[OutboxMessage], Awaitable[bool]]) -> int:
        done = 0
        for index, event in enumerate(list(self._events)):
            mid = index + 1
            if mid in self._published or self._attempts.get(mid, 0) >= MAX_ATTEMPTS:
                continue
            if done == limit:
                break
            rec = event_record(event)  # type: ignore[arg-type]
            msg = OutboxMessage(mid, rec["aggregate_id"], rec["type"], rec["occurred_at"], rec["payload"])
            if await deliver(msg):
                self._published.add(mid)
            else:
                self._attempts[mid] = self._attempts.get(mid, 0) + 1
            done += 1
        return done


class OutboxRelay:
    def __init__(
        self,
        source: OutboxSource,
        handlers: Mapping[str, Sequence[Handler]],
        *,
        batch_size: int = 50,
        idle_sleep_s: float = 1.0,
    ) -> None:
        self._source = source
        self._handlers = handlers
        self._batch = batch_size
        self._idle = idle_sleep_s

    async def _deliver(self, msg: OutboxMessage) -> bool:
        for handler in self._handlers.get(msg.type, ()):
            try:
                await handler(msg)
            except Exception:
                log.exception("outbox.handler_failed", type=msg.type, message_id=msg.id)
                return False
        return True

    async def run_once(self) -> int:
        """Process one batch. Returns how many messages were handled (0 = queue empty)."""
        return await self._source.process_batch(self._batch, self._deliver)

    async def run(self, stop: asyncio.Event) -> None:
        log.info("outbox.relay_started", handlers=sorted(self._handlers))
        while not stop.is_set():
            try:
                handled = await self.run_once()
            except Exception:
                log.exception("outbox.batch_failed")
                handled = 0
            if handled == 0:
                with contextlib.suppress(TimeoutError):
                    await asyncio.wait_for(stop.wait(), timeout=self._idle)


__all__ = [
    "Handler",
    "MemoryOutboxSource",
    "OutboxRelay",
    "OutboxSource",
    "SqlOutboxSource",
]
