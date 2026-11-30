import pytest

from app.core.exceptions import TooManyRequestsError
from app.core.rate_limit import RateLimiter


class FakeClock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def test_allows_the_limit_then_reports_when_to_retry() -> None:
    clock = FakeClock()
    limiter = RateLimiter(limit=2, window_seconds=60, clock=clock)

    limiter.hit("10.0.0.1")
    limiter.hit("10.0.0.1")
    clock.now += 20.5
    with pytest.raises(TooManyRequestsError) as raised:
        limiter.hit("10.0.0.1")

    assert raised.value.headers == {"Retry-After": "40"}


def test_counts_each_client_separately() -> None:
    limiter = RateLimiter(limit=1, window_seconds=60, clock=FakeClock())

    limiter.hit("10.0.0.1")
    limiter.hit("10.0.0.2")

    with pytest.raises(TooManyRequestsError):
        limiter.hit("10.0.0.2")


def test_a_new_window_starts_after_the_old_one_ends() -> None:
    clock = FakeClock()
    limiter = RateLimiter(limit=1, window_seconds=60, clock=clock)
    limiter.hit("10.0.0.1")

    clock.now += 60
    limiter.hit("10.0.0.1")

    with pytest.raises(TooManyRequestsError):
        limiter.hit("10.0.0.1")


def test_ended_windows_are_forgotten() -> None:
    clock = FakeClock()
    limiter = RateLimiter(limit=1, window_seconds=60, clock=clock)
    for client in range(100):
        limiter.hit(f"10.0.0.{client}")

    clock.now += 61
    limiter.hit("10.0.1.1")

    assert limiter._windows.keys() == {"10.0.1.1"}
