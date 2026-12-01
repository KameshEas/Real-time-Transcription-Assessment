"""Admission control for live sessions, checked before a (paid) engine session is opened.

Order: passcode -> start rate -> concurrent sessions -> daily quota. The first failure is returned as a
protocol error; nothing vendor-side has been opened yet, so a rejection costs nothing.
"""

from __future__ import annotations

import hmac
from dataclasses import dataclass, field

from pydantic import SecretStr

from hinglish.transcription.interface.protocol_v1 import ErrorMsg, StartMsg
from hinglish.usage.api import (
    BILLED_STT_ENGINES,
    CheckSttQuota,
    ConcurrencyGuard,
    QuotaExceeded,
    RateLimiter,
    RateRule,
)


@dataclass
class LiveGate:
    client: str
    passcode: SecretStr | None
    limiter: RateLimiter
    concurrency: ConcurrencyGuard
    check_quota: CheckSttQuota
    start_rule: RateRule
    max_concurrent: int
    _held: bool = field(default=False, init=False)

    async def admit(self, start: StartMsg) -> ErrorMsg | None:
        billed = start.engine in BILLED_STT_ENGINES
        if billed and self.passcode is not None:
            expected = self.passcode.get_secret_value().encode()
            given = (start.passcode or "").encode()
            if not start.passcode:
                return ErrorMsg(
                    code="PASSCODE_REQUIRED", message="Enter the review passcode to start recording."
                )
            if not hmac.compare_digest(given, expected):
                return ErrorMsg(code="PASSCODE_INVALID", message="That passcode isn't right.")

        decision = await self.limiter.hit(f"live:{self.client}", self.start_rule)
        if not decision.allowed:
            return ErrorMsg(
                code="RATE_LIMITED",
                message="Too many recordings started in a short time. Please wait a moment.",
                retryable=True,
                retry_after_s=decision.retry_after_s,
            )

        if not self.concurrency.acquire(self.client, self.max_concurrent):
            return ErrorMsg(
                code="TOO_MANY_SESSIONS",
                message=f"You already have {self.max_concurrent} recordings running. Stop one first.",
                retryable=True,
            )
        self._held = True

        try:
            await self.check_quota.execute(start.engine)
        except QuotaExceeded as exc:
            self.release()
            return ErrorMsg(code="QUOTA_EXCEEDED", message=str(exc))
        return None

    def release(self) -> None:
        if self._held:
            self._held = False
            self.concurrency.release(self.client)
