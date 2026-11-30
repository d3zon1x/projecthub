"""In-memory request rate limiting for endpoints that need no sign-in."""

import math
import threading
import time
from collections.abc import Callable

from app.core.exceptions import TooManyRequestsError


class RateLimiter:
    """Allow ``limit`` requests per key (a client IP) in each fixed window of ``window_seconds``.

    Counters live in this process's memory: they reset on restart and are not shared between
    worker processes, which is enough for a single API process. Windows that have ended are
    dropped once per window, so memory only holds the keys seen recently.
    """

    def __init__(
        self,
        *,
        limit: int,
        window_seconds: float,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._limit = limit
        self._window_seconds = window_seconds
        self._clock = clock
        self._windows: dict[str, tuple[float, int]] = {}
        self._last_cleanup = clock()
        self._lock = threading.Lock()

    def hit(self, key: str) -> None:
        """Count one request for ``key``; raise ``TooManyRequestsError`` when the limit is used up."""
        with self._lock:
            now = self._clock()
            self._drop_ended_windows(now)
            started, count = self._windows.get(key, (now, 0))
            if now - started >= self._window_seconds:
                started, count = now, 0
            if count >= self._limit:
                raise TooManyRequestsError(retry_after_seconds=math.ceil(started + self._window_seconds - now))
            self._windows[key] = (started, count + 1)

    def _drop_ended_windows(self, now: float) -> None:
        if now - self._last_cleanup < self._window_seconds:
            return
        self._windows = {key: window for key, window in self._windows.items() if now - window[0] < self._window_seconds}
        self._last_cleanup = now
