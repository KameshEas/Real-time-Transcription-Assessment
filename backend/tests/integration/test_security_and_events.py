"""Security baseline (passcode, rate limits, concurrency, quota) and outbox-driven usage metering."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, datetime
from decimal import Decimal
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from hinglish.bootstrap.app import create_app
from hinglish.messaging.relay import MemoryOutboxSource, OutboxRelay
from hinglish.shared_kernel.ids import PUBLIC_TENANT
from hinglish.transcription.infrastructure.fake_recognizer import FakeRecognizer
from hinglish.transcripts.domain.events import TranscriptCompleted
from hinglish.usage.api import QuotaExceeded, RateRule, RecordSttUsage, SttQuotaPolicy, UsageEntry
from hinglish.usage.infrastructure.rate_limit_memory import MemoryConcurrencyGuard, MemoryRateLimiter
from hinglish.usage.infrastructure.repositories import MemoryUsageRepository
from tests.conftest import _base

URL = "/ws/v1/transcribe"


def app_client(**overrides: object) -> Iterator[TestClient]:
    with TestClient(create_app(_base(persistence_backend="memory", **overrides))) as c:
        yield c


class PaidFake(FakeRecognizer):
    """The fake engine registered under the billed name, so paid-engine rules apply without Sarvam."""

    name = "sarvam"


def use_paid_fake(client: TestClient) -> None:
    client.app.state.recognizers["sarvam"] = PaidFake()  # type: ignore[attr-defined]


def start(client: TestClient, **fields: object) -> dict:
    with client.websocket_connect(URL) as ws:
        ws.send_json({"v": 1, "type": "start", "engine": "sarvam", "script": "mixed", **fields})
        return ws.receive_json()


# --- passcode -------------------------------------------------------------------------------------


@pytest.fixture
def guarded() -> Iterator[TestClient]:
    yield from app_client(review_passcode=SecretStr("let-me-in"))


def test_passcode_required_for_paid_engine(guarded: TestClient):
    use_paid_fake(guarded)
    assert start(guarded)["code"] == "PASSCODE_REQUIRED"
    assert start(guarded, passcode="nope")["code"] == "PASSCODE_INVALID"
    assert start(guarded, passcode="let-me-in")["type"] == "ready"


def test_passcode_not_needed_for_free_engine(guarded: TestClient):
    assert start(guarded, engine="fake")["type"] == "ready"


def test_readiness_tells_the_client_a_passcode_is_needed(guarded: TestClient):
    assert guarded.get("/api/v1/health/ready").json()["passcode_required"] is True


# --- rate limits and concurrency ------------------------------------------------------------------


def test_live_start_rate_limit():
    for client in app_client(live_starts_per_10_minutes=2):
        assert start(client, engine="fake")["type"] == "ready"
        assert start(client, engine="fake")["type"] == "ready"
        err = start(client, engine="fake")
        assert (err["code"], err["retryable"]) == ("RATE_LIMITED", True)
        assert err["retry_after_s"] > 0


def test_concurrent_sessions_per_client():
    for client in app_client(live_sessions_per_client=1):
        with client.websocket_connect(URL) as first:
            first.send_json({"v": 1, "type": "start", "engine": "fake"})
            assert first.receive_json()["type"] == "ready"
            assert start(client, engine="fake")["code"] == "TOO_MANY_SESSIONS"
        # the slot is released when the first session ends
        assert start(client, engine="fake")["type"] == "ready"


def test_rest_write_rate_limit_returns_429_problem():
    for client in app_client(rest_writes_per_minute=2):
        for _ in range(2):
            assert client.post("/api/v1/transcripts", json={"text": "x"}).status_code == 201
        r = client.post("/api/v1/transcripts", json={"text": "x"})
        assert (r.status_code, r.json()["code"]) == (429, "RATE_LIMITED")
        assert int(r.headers["retry-after"]) >= 1
        assert client.get("/api/v1/transcripts").status_code == 200  # reads are never limited


async def test_sliding_window_frees_slots_over_time():
    t = [0.0]
    limiter = MemoryRateLimiter(now=lambda: t[0])
    rule = RateRule(limit=2, window_s=10)
    assert (await limiter.hit("k", rule)).allowed
    assert (await limiter.hit("k", rule)).allowed
    denied = await limiter.hit("k", rule)
    assert not denied.allowed and denied.retry_after_s == 10
    t[0] = 10.5
    assert (await limiter.hit("k", rule)).allowed


def test_concurrency_guard_counts_per_key():
    g = MemoryConcurrencyGuard()
    assert g.acquire("a", 1) and not g.acquire("a", 1) and g.acquire("b", 1)
    g.release("a")
    assert g.acquire("a", 1)


# --- quota ----------------------------------------------------------------------------------------


def test_quota_policy():
    policy = SttQuotaPolicy(daily_seconds=60)
    policy.check("sarvam", 59)
    policy.check("fake", 10_000)  # free engines are never limited
    with pytest.raises(QuotaExceeded):
        policy.check("sarvam", 60)
    SttQuotaPolicy(daily_seconds=0).check("sarvam", 10**9)  # 0 = unlimited


def test_quota_exceeded_rejects_before_opening_the_engine():
    for client in app_client(daily_stt_minutes=1):
        use_paid_fake(client)
        usage = client.app.state.container.usage  # type: ignore[attr-defined]
        client.portal.call(  # type: ignore[union-attr]
            usage.record, UsageEntry(PUBLIC_TENANT, "sarvam", "stt_seconds", Decimal(60))
        )
        err = start(client)
        assert err["code"] == "QUOTA_EXCEEDED"
        assert start(client, engine="fake")["type"] == "ready"


# --- outbox relay -> usage ------------------------------------------------------------------------


def completed(engine: str, session_ms: int | None) -> TranscriptCompleted:
    return TranscriptCompleted(
        aggregate_id=uuid4(), engine=engine, duration_ms=session_ms, session_ms=session_ms
    )


async def test_relay_meters_billed_sessions_once():
    events: list[object] = [completed("sarvam", 61_234), completed("fake", 5_000), completed("sarvam", None)]
    repo = MemoryUsageRepository()
    source = MemoryOutboxSource(events)
    relay = OutboxRelay(source, {"TranscriptCompleted": [RecordSttUsage(repo)]})
    assert await relay.run_once() == 3
    assert await relay.run_once() == 0  # nothing left: each message delivered once
    assert [(e.vendor, e.quantity) for _, e in repo.entries] == [("sarvam", Decimal("61.23"))]

    # A redelivery (at-least-once) must not double count.
    replay = MemoryOutboxSource(events)
    await OutboxRelay(replay, {"TranscriptCompleted": [RecordSttUsage(repo)]}).run_once()
    total = await repo.total_since(PUBLIC_TENANT, "sarvam", "stt_seconds", datetime(2000, 1, 1, tzinfo=UTC))
    assert total == Decimal("61.23")


async def test_failing_handler_is_retried_then_parked():
    calls = []

    async def flaky(msg):
        calls.append(msg.id)
        raise RuntimeError("boom")

    relay = OutboxRelay(MemoryOutboxSource([completed("sarvam", 1)]), {"TranscriptCompleted": [flaky]})
    for _ in range(12):
        await relay.run_once()
    assert len(calls) == 10  # MAX_ATTEMPTS, then the message is parked instead of blocking the queue


def test_in_process_worker_meters_a_finished_live_session():
    for client in app_client():
        use_paid_fake(client)
        with client.websocket_connect(URL) as ws:
            ws.send_json({"v": 1, "type": "start", "engine": "sarvam"})
            ws.receive_json()
            for _ in range(5):
                ws.send_bytes(b"\x00" * 3200)
            ws.send_json({"v": 1, "type": "stop"})
            while ws.receive_json()["type"] != "done":
                pass
        relay = client.app.state.container.outbox_relay  # type: ignore[attr-defined]
        client.portal.call(relay.run_once)  # type: ignore[union-attr]
        usage = client.app.state.container.usage  # type: ignore[attr-defined]
        assert [e.vendor for _, e in usage.entries] == ["sarvam"]
