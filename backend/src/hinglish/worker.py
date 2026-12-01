"""Worker entrypoint: `python -m hinglish.worker`. Runs the outbox relay (and future job handlers).

Stage 0 runs the relay inside the web process (APP_ROLES includes "worker"). Stage 1 runs this as its own
service with APP_ROLES=worker; several copies can run side by side (rows are claimed with SKIP LOCKED).
"""

from __future__ import annotations

import asyncio
import contextlib
import signal

import structlog

from hinglish.bootstrap.container import build_container
from hinglish.bootstrap.settings import get_settings
from hinglish.observability.logging import configure_logging

log = structlog.get_logger()


async def run() -> None:
    settings = get_settings()
    configure_logging(settings.log_level)
    if settings.persistence_backend != "postgres":
        raise SystemExit("A separate worker needs PERSISTENCE_BACKEND=postgres (memory state isn't shared).")
    container = build_container(settings)
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        with contextlib.suppress(NotImplementedError):  # not available on Windows
            loop.add_signal_handler(sig, stop.set)
    log.info("worker.started")
    try:
        await container.outbox_relay.run(stop)
    finally:
        await container.aclose()
        log.info("worker.stopped")


if __name__ == "__main__":
    with contextlib.suppress(KeyboardInterrupt):
        asyncio.run(run())
