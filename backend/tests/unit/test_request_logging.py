import logging
import time
import uuid
from typing import Any

import pytest
from fastapi import BackgroundTasks, FastAPI
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.logging import (
    JsonFormatter,
    TextFormatter,
    configure_logging,
    request_id_from,
    request_scope,
)
from app.core.request_logging import loggable_path
from app.main import create_app
from tests.log_capture import captured_logs


@pytest.fixture
def app(settings: Settings) -> FastAPI:
    app = create_app(settings)

    @app.get("/test/items/{item_id}")
    def item(item_id: int) -> dict[str, int]:
        logging.getLogger("app.test").info("Reading item")
        return {"id": item_id}

    @app.post("/test/later")
    def later(tasks: BackgroundTasks) -> dict[str, bool]:
        tasks.add_task(time.sleep, 2)
        return {"queued": True}

    @app.post("/test/boom")
    def boom() -> None:
        raise RuntimeError("Something broke")

    return app


def _record(message: str = "Hello", **extra: Any) -> logging.LogRecord:
    record = logging.LogRecord("app.test", logging.INFO, __file__, 1, message, None, None)
    for key, value in extra.items():
        setattr(record, key, value)
    return record


def test_new_request_id_is_returned_in_the_header(app: FastAPI) -> None:
    response = TestClient(app).get("/health")

    assert uuid.UUID(response.headers["x-request-id"]).version == 4


def test_valid_incoming_request_id_is_kept(app: FastAPI) -> None:
    response = TestClient(app).get("/health", headers={"X-Request-ID": "demo-Request-42"})

    assert response.headers["x-request-id"] == "demo-Request-42"


@pytest.mark.parametrize(
    "incoming",
    ["has space", "semi;colon", "x" * 65, "tab\there", "../etc", "dot.ted"],
)
def test_unsafe_incoming_request_id_is_replaced(app: FastAPI, incoming: str) -> None:
    response = TestClient(app).get("/health", headers={"X-Request-ID": incoming})

    assert response.headers["x-request-id"] != incoming
    assert uuid.UUID(response.headers["x-request-id"]).version == 4


def test_request_id_allows_only_letters_digits_and_dashes() -> None:
    assert request_id_from("abc-123") == "abc-123"
    assert request_id_from("x" * 64) == "x" * 64
    assert request_id_from("abc\n") != "abc\n"
    assert request_id_from("") != ""


def test_http_line_has_the_request_fields_and_no_query_string(app: FastAPI) -> None:
    client = TestClient(app)
    with captured_logs() as logs:
        response = client.get("/test/items/7?secret=query-sentinel", headers={"X-Request-ID": "req-1"})

    assert response.status_code == 200
    [http] = logs.requests()
    assert http["request_id"] == "req-1"
    assert http["level"] == "INFO"
    assert http["message"] == "GET /test/items/7 200"
    assert {key: http[key] for key in ("method", "path", "status", "user_id", "db_queries")} == {
        "method": "GET",
        "path": "/test/items/7",
        "status": 200,
        "user_id": None,
        "db_queries": 0,
    }
    assert isinstance(http["duration_ms"], float)
    assert http["timestamp"].endswith("Z")
    assert "query-sentinel" not in logs.text


def test_duration_ends_with_the_response_not_with_background_tasks(app: FastAPI) -> None:
    client = TestClient(app)
    client.get("/health")  # the first request builds the app, which takes a while by itself
    with captured_logs() as logs:
        client.post("/test/later")

    [http] = logs.requests()
    assert http["duration_ms"] < 1500


def test_every_line_of_a_request_carries_its_id(app: FastAPI) -> None:
    client = TestClient(app)
    with captured_logs() as logs:
        client.get("/test/items/1", headers={"X-Request-ID": "first"})
        client.get("/test/items/2", headers={"X-Request-ID": "second"})

    app_lines = [line for line in logs.lines() if line["logger"].startswith("app.")]
    assert [(line["logger"], line["request_id"]) for line in app_lines] == [
        ("app.test", "first"),
        ("app.http", "first"),
        ("app.test", "second"),
        ("app.http", "second"),
    ]


def test_request_body_is_never_logged(app: FastAPI) -> None:
    client = TestClient(app)
    with captured_logs() as logs:
        client.post("/test/boom", json={"password": "body-sentinel"})

    assert "body-sentinel" not in logs.text


def test_unhandled_error_is_logged_with_its_request_and_answered_with_a_generic_500(app: FastAPI) -> None:
    client = TestClient(app)
    with captured_logs() as logs:
        response = client.post("/test/boom", headers={"X-Request-ID": "broken-1"})

    assert response.status_code == 500
    assert response.json() == {"detail": "Internal server error"}
    assert response.headers["x-request-id"] == "broken-1"
    [error] = [line for line in logs.lines() if "exception" in line]
    assert error["request_id"] == "broken-1"
    assert error["level"] == "ERROR"
    assert "RuntimeError: Something broke" in error["exception"]
    [http] = logs.requests()
    assert (http["status"], http["level"], http["request_id"]) == (500, "WARNING", "broken-1")


def test_secret_path_parameters_are_logged_by_name(app: FastAPI) -> None:
    client = TestClient(app)
    with captured_logs() as logs:
        client.get("/api/v1/public/shares/share-token-sentinel")
        client.get("/api/v1/invitations/invitation-token-sentinel")

    assert [line["path"] for line in logs.requests()] == [
        "/api/v1/public/shares/{token}",
        "/api/v1/invitations/{token}",
    ]
    assert "sentinel" not in logs.text


def test_only_secret_segments_of_a_path_are_hidden() -> None:
    assert loggable_path({"path": "/nowhere"}) == "/nowhere"
    assert loggable_path({"path": "/shares/abc/pages/5", "path_params": {"token": "abc", "page_id": 5}}) == (
        "/shares/{token}/pages/5"
    )


def test_json_line_outside_a_request_has_a_null_request_id() -> None:
    line = JsonFormatter().format(_record(request_id=None, fields={"rows": 2}))

    assert '"request_id": null' in line
    assert '"rows": 2' in line


def test_text_line_shows_the_request_id_and_fields() -> None:
    with request_scope("text-1"):
        line = TextFormatter().format(_record("GET /x 200", request_id="text-1", fields={"status": 200}))

    assert line.endswith(" INFO    app.test [text-1] GET /x 200 status=200")


def test_configure_logging_replaces_only_its_own_handler() -> None:
    root = logging.getLogger()
    other = logging.NullHandler()
    root.addHandler(other)
    try:
        configure_logging(level="INFO", log_format="json")
        configure_logging(level="WARNING", log_format="text")

        own = [handler for handler in root.handlers if getattr(handler, "_app_log_handler", False)]
        assert len(own) == 1
        assert isinstance(own[0].formatter, TextFormatter)
        assert other in root.handlers
        assert root.level == logging.WARNING
        assert logging.getLogger("uvicorn.access").disabled
        assert logging.getLogger("httpx").level == logging.WARNING
    finally:
        root.removeHandler(other)


def test_log_settings_accept_any_case(settings: Settings) -> None:
    configured = Settings.model_validate(
        {**settings.model_dump(), "log_level": "debug", "log_format": "JSON", "log_sql": "true"},
    )

    assert (configured.log_level, configured.log_format, configured.log_sql) == ("DEBUG", "json", True)
