"""ASGI middleware that gives each HTTP request an ID and writes one log line when the response is done."""

import logging
import time
from typing import Any

from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.logging import REQUEST_ID_HEADER, log_fields, request_id_from, request_scope

logger = logging.getLogger("app.http")

SECRET_PATH_PARAMS = frozenset({"token"})
"""Path parameters that are credentials (share and invitation links); logged as ``{token}``."""


def loggable_path(scope: Scope) -> str:
    """The path without its query string; segments holding a secret path parameter become ``{token}``."""
    params: dict[str, Any] = scope.get("path_params", {})
    secrets = {str(params[name]): f"{{{name}}}" for name in SECRET_PATH_PARAMS if name in params}
    path = str(scope["path"])
    if not secrets:
        return path
    return "/".join(secrets.get(segment, segment) for segment in path.split("/"))


class RequestLoggingMiddleware:
    """Assigns ``request_id`` (from a safe ``X-Request-ID`` or a new UUID4) and returns it as a header.

    ``duration_ms`` ends when the last byte of the response is sent, so streamed answers count in full
    but background tasks (emails sent after the response) do not. The line itself is written after those
    tasks, so their SQL still adds to the request's database totals. An unhandled exception is logged with
    its traceback and answered with a generic 500 here, so the traceback is logged once, with the ID.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        request_id = request_id_from(Headers(scope=scope).get(REQUEST_ID_HEADER))
        started = time.perf_counter()
        finished: float | None = None
        status_code = 500
        response_started = False

        async def send_with_request_id(message: Message) -> None:
            nonlocal status_code, response_started, finished
            if message["type"] == "http.response.start":
                response_started = True
                status_code = message["status"]
                MutableHeaders(scope=message).append(REQUEST_ID_HEADER, request_id)
            await send(message)
            if message["type"] == "http.response.body" and not message.get("more_body", False):
                finished = time.perf_counter()

        with request_scope(request_id) as context:
            try:
                await self.app(scope, receive, send_with_request_id)
            except Exception:
                logger.exception("Unhandled error")
                if not response_started:
                    error = JSONResponse({"detail": "Internal server error"}, status_code=500)
                    await error(scope, receive, send_with_request_id)
            finally:
                path = loggable_path(scope)
                logger.log(
                    logging.WARNING if status_code >= 500 else logging.INFO,
                    "%s %s %s",
                    scope["method"],
                    path,
                    status_code,
                    extra=log_fields(
                        method=scope["method"],
                        path=path,
                        status=status_code,
                        duration_ms=round(((finished or time.perf_counter()) - started) * 1000, 1),
                        user_id=context.user_id,
                        db_queries=context.db_queries,
                        db_ms=round(context.db_ms, 1),
                    ),
                )
