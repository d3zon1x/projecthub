"""Structured logs: every line of a request carries its ID; lines go to stdout as JSON or text.

The request scope lives in a ``ContextVar`` holding one mutable ``RequestContext`` per request. Code that
runs in worker threads (sync endpoints, SQLAlchemy events) sees a copy of the context, so it changes the
fields of that shared object instead of setting the variable again.
"""

import json
import logging
import re
import sys
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import IO, Literal

REQUEST_ID_HEADER = "X-Request-ID"
_SAFE_REQUEST_ID = re.compile(r"[A-Za-z0-9-]{1,64}")
_HANDLER_MARK = "_app_log_handler"

LogFormat = Literal["json", "text"]


@dataclass(slots=True)
class RequestContext:
    request_id: str
    user_id: int | None = None
    db_queries: int = 0
    db_ms: float = 0.0

    def add_query(self, duration_ms: float) -> None:
        self.db_queries += 1
        self.db_ms += duration_ms


_current_request: ContextVar[RequestContext | None] = ContextVar("current_request", default=None)


def current_request() -> RequestContext | None:
    return _current_request.get()


@contextmanager
def request_scope(request_id: str) -> Iterator[RequestContext]:
    context = RequestContext(request_id=request_id)
    token = _current_request.set(context)
    try:
        yield context
    finally:
        _current_request.reset(token)


def request_id_from(header: str | None) -> str:
    """The caller's ``X-Request-ID`` if it is safe to log and echo (letters, digits, dashes), else a new UUID4."""
    if header is not None and _SAFE_REQUEST_ID.fullmatch(header):
        return header
    return str(uuid.uuid4())


def set_current_user(user_id: int) -> None:
    """Called once the request's user is known, so the HTTP log line names it."""
    context = current_request()
    if context is not None:
        context.user_id = user_id


def log_fields(**fields: object) -> dict[str, object]:
    """``extra`` for a log call: fields written next to the message (JSON keys, ``key=value`` in text)."""
    return {"fields": fields}


class RequestContextFilter(logging.Filter):
    """Adds ``request_id`` (``None`` outside a request) to every record of the handler."""

    def filter(self, record: logging.LogRecord) -> bool:
        context = current_request()
        record.request_id = context.request_id if context is not None else None
        return True


def _timestamp(record: logging.LogRecord) -> str:
    moment = datetime.fromtimestamp(record.created, UTC)
    return moment.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _fields(record: logging.LogRecord) -> dict[str, object]:
    fields = getattr(record, "fields", None)
    return fields if isinstance(fields, dict) else {}


class JsonFormatter(logging.Formatter):
    """One JSON object per line: timestamp (UTC, ISO 8601), level, logger, message, request_id, fields."""

    def format(self, record: logging.LogRecord) -> str:
        data: dict[str, object] = {
            "timestamp": _timestamp(record),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
            "request_id": getattr(record, "request_id", None),
            **_fields(record),
        }
        if record.exc_info:
            data["exception"] = self.formatException(record.exc_info)
        return json.dumps(data, ensure_ascii=False, default=str)


class TextFormatter(logging.Formatter):
    """Readable lines for local development: ``time LEVEL logger [request_id] message key=value``."""

    def format(self, record: logging.LogRecord) -> str:
        request_id = getattr(record, "request_id", None) or "-"
        fields = " ".join(f"{key}={value}" for key, value in _fields(record).items())
        line = f"{_timestamp(record)} {record.levelname:<7} {record.name} [{request_id}] {record.getMessage()}"
        if fields:
            line = f"{line} {fields}"
        if record.exc_info:
            line = f"{line}\n{self.formatException(record.exc_info)}"
        return line


def build_handler(log_format: LogFormat, stream: IO[str]) -> logging.Handler:
    """The handler production uses; tests attach one to a buffer to see exactly what reaches stdout."""
    handler = logging.StreamHandler(stream)
    handler.addFilter(RequestContextFilter())
    handler.setFormatter(JsonFormatter() if log_format == "json" else TextFormatter())
    return handler


def configure_logging(*, level: str, log_format: LogFormat) -> None:
    """Send every log line to stdout in ``log_format``; safe to call again (each app build in tests).

    uvicorn's own lines go through the same handler. Its access log is turned off: the request logging
    middleware writes the HTTP lines, and uvicorn's would include query strings. httpx logs every
    outgoing request with its full URL at INFO, so it only reports warnings.
    """
    root = logging.getLogger()
    for existing in [handler for handler in root.handlers if getattr(handler, _HANDLER_MARK, False)]:
        root.removeHandler(existing)
    handler = build_handler(log_format, sys.stdout)
    setattr(handler, _HANDLER_MARK, True)
    root.addHandler(handler)
    root.setLevel(level)
    for name in ("uvicorn", "uvicorn.error"):
        uvicorn_logger = logging.getLogger(name)
        uvicorn_logger.handlers.clear()
        uvicorn_logger.propagate = True
    logging.getLogger("uvicorn.access").disabled = True
    for name in ("httpx", "httpcore"):
        logging.getLogger(name).setLevel(logging.WARNING)
