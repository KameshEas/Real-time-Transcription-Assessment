"""Per-client rate limit on REST writes (POST/PATCH/DELETE). Reads are not limited: they cost nothing
external. Answers 429 Problem Details with Retry-After."""

from __future__ import annotations

from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.requests import Request
from starlette.responses import Response

from hinglish.usage.application.rate_limit import RateLimiter, RateRule
from hinglish.web.problem import problem

WRITE_METHODS = {"POST", "PATCH", "PUT", "DELETE"}


def client_key(host: str | None) -> str:
    """Client identity for limits. Behind a proxy, run uvicorn with --proxy-headers so this is the real IP."""
    return host or "unknown"


class WriteRateLimitMiddleware(BaseHTTPMiddleware):
    def __init__(self, app: object, *, rule: RateRule) -> None:
        super().__init__(app)  # type: ignore[arg-type]
        self._rule = rule

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        limiter: RateLimiter | None = getattr(request.app.state, "rate_limiter", None)
        if limiter is None or request.method not in WRITE_METHODS or not request.url.path.startswith("/api/"):
            return await call_next(request)
        decision = await limiter.hit(
            f"rest:{client_key(request.client.host if request.client else None)}", self._rule
        )
        if not decision.allowed:
            response = problem(
                request, "RATE_LIMITED", "Too many changes in a short time. Please wait a moment."
            )
            response.headers["Retry-After"] = str(decision.retry_after_s)
            return response
        return await call_next(request)
