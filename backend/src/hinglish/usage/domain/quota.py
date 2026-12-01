"""Spend guard for paid speech-to-text. Pure rules, standard library only."""

from __future__ import annotations

from dataclasses import dataclass

from hinglish.shared_kernel import DomainError

BILLED_STT_ENGINES = frozenset({"sarvam"})


class QuotaExceeded(DomainError):
    code = "QUOTA_EXCEEDED"


@dataclass(frozen=True, slots=True)
class SttQuotaPolicy:
    """Daily cap on billed STT seconds per tenant (one shared 'public' tenant until auth exists)."""

    daily_seconds: float

    def check(self, engine: str, used_today_s: float) -> None:
        if engine in BILLED_STT_ENGINES and self.daily_seconds > 0 and used_today_s >= self.daily_seconds:
            minutes = round(self.daily_seconds / 60)
            raise QuotaExceeded(
                f"Today's live transcription allowance ({minutes} min) is used up. Try again tomorrow."
            )
