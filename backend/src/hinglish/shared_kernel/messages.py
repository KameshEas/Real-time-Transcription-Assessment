"""Integration message delivered from the outbox to event handlers in any context. Standard library only."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from typing import Any
from uuid import UUID


@dataclass(frozen=True, slots=True)
class OutboxMessage:
    id: int  # unique and stable: handlers use it as an idempotency key (delivery is at-least-once)
    aggregate_id: UUID
    type: str
    occurred_at: datetime
    payload: dict[str, Any] = field(default_factory=dict)
