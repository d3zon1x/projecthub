import uuid
from collections.abc import Iterator
from typing import cast

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.email.memory import InMemoryEmailSender
from app.main import create_app
from tests.integration.helpers import RegisteredUser, create_page, create_project, link_token
from tests.log_capture import captured_logs

pytestmark = pytest.mark.integration


@pytest.fixture
def sql_client(test_settings: Settings) -> Iterator[TestClient]:
    """An app that logs every SQL statement, as docker-compose runs it in development."""
    with TestClient(create_app(test_settings.model_copy(update={"log_sql": True}))) as client:
        yield client


def test_sql_lines_carry_the_request_id_and_add_up_on_the_http_line(
    sql_client: TestClient,
    client: TestClient,
    owner: RegisteredUser,
) -> None:
    project_id = create_project(client, owner)

    with captured_logs("INFO") as logs:
        response = sql_client.post(
            f"/api/v1/projects/{project_id}/pages",
            headers={**owner.headers, "X-Request-ID": "create-page-1"},
            json={"title": "Title sentinel", "parent_id": None},
        )

    assert response.status_code == 201
    sql = logs.lines("app.sql")
    [http] = logs.requests()
    assert {line["request_id"] for line in sql} == {"create-page-1"}
    assert http["request_id"] == "create-page-1"
    assert (http["method"], http["path"], http["status"]) == ("POST", f"/api/v1/projects/{project_id}/pages", 201)
    assert isinstance(http["user_id"], int)
    assert http["db_queries"] == len(sql)
    assert http["db_ms"] >= 0
    insert = next(line for line in sql if line["statement"].startswith("INSERT INTO pages"))
    assert "%(" in insert["statement"]
    assert insert["rowcount"] == 1
    assert isinstance(insert["duration_ms"], float)
    assert "Title sentinel" not in logs.text


def test_statements_are_not_logged_without_log_sql(client: TestClient, owner: RegisteredUser) -> None:
    project_id = create_project(client, owner)

    with captured_logs() as logs:
        create_page(client, owner, project_id, "Quiet")

    assert logs.lines("app.sql") == []
    [http] = logs.requests()
    assert http["db_queries"] > 0


def test_no_secret_reaches_the_logs_during_sign_up_sign_in_and_shared_links(
    sql_client: TestClient,
    client: TestClient,
    owner: RegisteredUser,
) -> None:
    outbox = cast(InMemoryEmailSender, cast(FastAPI, sql_client.app).state.email_sender)
    login = f"secret_{uuid.uuid4().hex[:8]}"
    email = f"{login}@example.com"
    password = "Password-Sentinel-4821!"
    page_id = create_page(client, owner, create_project(client, owner), "Shared")["id"]
    share_token = client.post(f"/api/v1/pages/{page_id}/shares", headers=owner.headers, json={}).json()["token"]

    with captured_logs("DEBUG") as logs:
        registered = sql_client.post(
            "/api/v1/auth/register",
            json={"login": login, "email": email, "password": password, "repeat_password": password},
        )
        verification_token = link_token(next(message for message in outbox.sent if message.to == email).text)
        verified = sql_client.post("/api/v1/auth/verify-email", json={"token": verification_token})
        wrong = sql_client.post("/api/v1/auth/login", json={"login": login, "password": "Wrong-Sentinel-77!"})
        signed_in = sql_client.post("/api/v1/auth/login", json={"login": login, "password": password})
        access_token = signed_in.json()["access_token"]
        sql_client.get(
            "/api/v1/projects?q=query-sentinel",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        shared = sql_client.get(f"/api/v1/public/shares/{share_token}")

    assert [registered.status_code, verified.status_code, wrong.status_code, signed_in.status_code] == [
        201,
        200,
        401,
        200,
    ]
    assert shared.status_code == 200
    assert len(logs.lines("app.sql")) > 0
    for secret in (password, "Wrong-Sentinel-77!", access_token, verification_token, share_token, "query-sentinel"):
        assert secret not in logs.text
    assert logs.requests()[-1]["path"] == "/api/v1/public/shares/{token}"
