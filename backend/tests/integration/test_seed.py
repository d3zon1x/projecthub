from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine
from sqlalchemy.orm import Session

from app.commands.seed import DEMO_PASSWORD, OWNER_LOGIN, PARTICIPANT_LOGIN, seed
from app.storage.memory import InMemoryStorage

pytestmark = pytest.mark.integration


def _run_seed(database: Engine) -> bool:
    with Session(database, expire_on_commit=False) as session:
        return seed(session, InMemoryStorage(), snapshot_interval=timedelta(minutes=10))


def _headers(client: TestClient, login: str) -> dict[str, str]:
    response = client.post("/api/v1/auth/login", json={"login": login, "password": DEMO_PASSWORD})
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def test_seed_creates_a_shared_project_with_nested_pages(client: TestClient, database: Engine) -> None:
    assert _run_seed(database) is True

    headers = _headers(client, PARTICIPANT_LOGIN)
    projects = client.get("/api/v1/projects", headers=headers).json()
    handbook = next(project for project in projects if project["role"] == "participant")
    pages = client.get(f"/api/v1/projects/{handbook['id']}/pages", headers=headers).json()
    members = client.get(f"/api/v1/projects/{handbook['id']}/members", headers=headers).json()

    assert {project["name"] for project in projects} == {"Team handbook", "Personal notes"}
    assert [member["login"] for member in members] == [OWNER_LOGIN, PARTICIPANT_LOGIN]
    assert any(page["parent_id"] is not None for page in pages)
    roadmap = next(page for page in pages if page["title"] == "Roadmap")
    versions = client.get(f"/api/v1/pages/{roadmap['id']}/versions", headers=headers).json()
    assert [version["author_login"] for version in versions] == [OWNER_LOGIN]


def test_seed_twice_changes_nothing(client: TestClient, database: Engine) -> None:
    assert _run_seed(database) is True
    assert _run_seed(database) is False

    projects = client.get("/api/v1/projects", headers=_headers(client, OWNER_LOGIN)).json()
    assert [project["name"] for project in projects] == ["Team handbook"]
