"""usage_records.source_event_id: makes usage metering idempotent under at-least-once outbox delivery.

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-01
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("usage_records", sa.Column("source_event_id", sa.BigInteger, nullable=True))
    op.create_unique_constraint("uq_usage_records_source_event_id", "usage_records", ["source_event_id"])
    op.create_index(
        "ix_usage_records_tenant_kind_created", "usage_records", ["tenant_id", "kind", "created_at"]
    )


def downgrade() -> None:
    op.drop_index("ix_usage_records_tenant_kind_created", "usage_records")
    op.drop_constraint("uq_usage_records_source_event_id", "usage_records", type_="unique")
    op.drop_column("usage_records", "source_event_id")
