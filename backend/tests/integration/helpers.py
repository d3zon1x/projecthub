import re
import threading
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from typing import Any

from fastapi.testclient import TestClient
from httpx import Response

PASSWORD = "StrongPassword123!"
MAX_DB_ID = 2**31 - 1
"""Largest PostgreSQL INTEGER id: valid input that no test row will ever reach."""


@dataclass(frozen=True, slots=True)
class RegisteredUser:
    login: str
    email: str
    headers: dict[str, str]


RegisterUser = Callable[[str], RegisteredUser]

_LINK_TOKEN = re.compile(r"token=([A-Za-z0-9_-]+)")


def link_token(text: str) -> str:
    """The token of the link in an email's text."""
    match = _LINK_TOKEN.search(text)
    assert match is not None, "the email has no link with a token"
    return match.group(1)


def create_project(client: TestClient, owner: RegisteredUser, name: str = "Docs") -> int:
    response = client.post("/api/v1/projects", headers=owner.headers, json={"name": name})
    assert response.status_code == 201
    return int(response.json()["id"])


def create_page(
    client: TestClient,
    user: RegisteredUser,
    project_id: int,
    title: str,
    parent_id: int | None = None,
) -> dict[str, Any]:
    response = client.post(
        f"/api/v1/projects/{project_id}/pages",
        headers=user.headers,
        json={"title": title, "parent_id": parent_id},
    )
    assert response.status_code == 201
    page: dict[str, Any] = response.json()
    return page


def page_ids(client: TestClient, user: RegisteredUser, project_id: int) -> list[int]:
    """Ids of the project's active pages in tree order (parent, then position)."""
    response = client.get(f"/api/v1/projects/{project_id}/pages", headers=user.headers)
    assert response.status_code == 200
    return [page["id"] for page in response.json()]


def run_together(*requests: Callable[[], Response]) -> list[Response]:
    """Start all requests at the same moment from separate threads."""
    barrier = threading.Barrier(len(requests))

    def run(request: Callable[[], Response]) -> Response:
        barrier.wait()
        return request()

    with ThreadPoolExecutor(len(requests)) as pool:
        return list(pool.map(run, requests))
