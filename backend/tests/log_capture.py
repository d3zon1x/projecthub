import json
import logging
from collections.abc import Iterator
from contextlib import contextmanager
from io import StringIO
from typing import Any

from app.core.logging import build_handler


class LogCapture:
    """Log lines exactly as the app writes them to stdout in JSON format."""

    def __init__(self, buffer: StringIO) -> None:
        self._buffer = buffer

    @property
    def text(self) -> str:
        return self._buffer.getvalue()

    def lines(self, logger: str | None = None) -> list[dict[str, Any]]:
        parsed = [json.loads(line) for line in self.text.splitlines() if line.startswith("{")]
        return [line for line in parsed if logger is None or line["logger"] == logger]

    def requests(self) -> list[dict[str, Any]]:
        """The HTTP lines, one per request."""
        return [line for line in self.lines("app.http") if "status" in line]


@contextmanager
def captured_logs(level: str = "DEBUG") -> Iterator[LogCapture]:
    """Capture every log line written inside the block; build the app before entering it (it sets the level)."""
    buffer = StringIO()
    handler = build_handler("json", buffer)
    root = logging.getLogger()
    previous_level = root.level
    root.addHandler(handler)
    root.setLevel(level)
    try:
        yield LogCapture(buffer)
    finally:
        root.removeHandler(handler)
        root.setLevel(previous_level)
