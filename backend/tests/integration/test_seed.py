from datetime import timedelta
from typing import Any, cast

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine
from sqlalchemy.orm import Session

from app.commands.seed import DEMO_PASSWORD, OWNER_LOGIN, PARTICIPANT_LOGIN, seed
from app.commands.seed_content import LONG_PAGE_SEARCH_TERM, MEETING_NOTES, PROJECT_NAME, diagram_png
from app.storage.base import StorageBackend
from app.storage.memory import InMemoryStorage

pytestmark = pytest.mark.integration

MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024


class FailingStorage(InMemoryStorage):
    """Accepts the first upload and fails the second, like an object store that goes away mid-seed."""

    def __init__(self) -> None:
        super().__init__()
        self.uploads = 0

    def upload(self, *, key: str, data: bytes, content_type: str) -> None:
        self.uploads += 1
        if self.uploads > 1:
            raise ConnectionError("Object store is unreachable")
        super().upload(key=key, data=data, content_type=content_type)


def _app_storage(client: TestClient) -> StorageBackend:
    storage: StorageBackend = cast(FastAPI, client.app).state.storage
    return storage


def _run_seed(database: Engine, storage: StorageBackend) -> list[str]:
    with Session(database, expire_on_commit=False) as session:
        return seed(
            session,
            storage,
            snapshot_interval=timedelta(minutes=10),
            max_file_size_bytes=MAX_FILE_SIZE_BYTES,
        )


def _headers(client: TestClient, login: str) -> dict[str, str]:
    response = client.post("/api/v1/auth/login", json={"login": login, "password": DEMO_PASSWORD})
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def _project(client: TestClient, headers: dict[str, str], name: str) -> dict[str, Any]:
    projects: list[dict[str, Any]] = client.get("/api/v1/projects", headers=headers).json()
    return next(project for project in projects if project["name"] == name)


def _pages(client: TestClient, headers: dict[str, str], project_id: int) -> dict[str, dict[str, Any]]:
    pages = client.get(f"/api/v1/projects/{project_id}/pages", headers=headers).json()
    return {page["title"]: page for page in pages}


def _content(client: TestClient, headers: dict[str, str], page_id: int) -> str:
    content: str = client.get(f"/api/v1/pages/{page_id}", headers=headers).json()["content_md"]
    return content


def _state(client: TestClient) -> list[tuple[str, str, int, int, int]]:
    """Each project of each demo user, with its page, trash and attachment counts."""
    state = []
    for login in (OWNER_LOGIN, PARTICIPANT_LOGIN):
        headers = _headers(client, login)
        for project in client.get("/api/v1/projects", headers=headers).json():
            pages = client.get(f"/api/v1/projects/{project['id']}/pages", headers=headers).json()
            trash = client.get(f"/api/v1/projects/{project['id']}/trash", headers=headers).json()
            attachments = sum(
                len(client.get(f"/api/v1/pages/{page['id']}/attachments", headers=headers).json()) for page in pages
            )
            state.append((login, project["name"], len(pages), len(trash), attachments))
    return sorted(state)


def test_seed_creates_a_shared_handbook_with_nested_pages(client: TestClient, database: Engine) -> None:
    assert _run_seed(database, _app_storage(client)) == ["Team handbook", "Personal notes", PROJECT_NAME]

    headers = _headers(client, PARTICIPANT_LOGIN)
    projects = client.get("/api/v1/projects", headers=headers).json()
    handbook = _project(client, headers, "Team handbook")
    pages = _pages(client, headers, handbook["id"])
    members = client.get(f"/api/v1/projects/{handbook['id']}/members", headers=headers).json()

    assert {project["name"] for project in projects} == {"Team handbook", "Personal notes", PROJECT_NAME}
    assert [member["login"] for member in members] == [OWNER_LOGIN, PARTICIPANT_LOGIN]
    assert any(page["parent_id"] is not None for page in pages.values())
    versions = client.get(f"/api/v1/pages/{pages['Roadmap']['id']}/versions", headers=headers).json()
    assert [version["author_login"] for version in versions] == [OWNER_LOGIN]


def test_demo_samples_are_owned_by_demo_and_shared_with_alex(client: TestClient, database: Engine) -> None:
    _run_seed(database, _app_storage(client))

    headers = _headers(client, PARTICIPANT_LOGIN)
    project = _project(client, headers, PROJECT_NAME)
    members = client.get(f"/api/v1/projects/{project['id']}/members", headers=headers).json()
    pages = client.get(f"/api/v1/projects/{project['id']}/pages", headers=headers).json()
    titles = {page["id"]: page["title"] for page in pages}

    assert project["role"] == "participant"
    assert [(member["login"], member["role"]) for member in members] == [
        (OWNER_LOGIN, "owner"),
        (PARTICIPANT_LOGIN, "participant"),
    ]
    assert [page["title"] for page in pages if page["parent_id"] is None] == [
        "Markdown reference",
        "Long page",
        "Conflict sample",
        "Attachments",
        "Import tree",
        "AI inputs",
    ]
    assert [(page["title"], titles[page["parent_id"]]) for page in pages if page["parent_id"] is not None] == [
        ("User guide", "Import tree"),
        ("Installing", "User guide"),
        ("System requirements", "Installing"),
        ("Raw notes: planning meeting", "AI inputs"),
        ("Raw notes: customer call", "AI inputs"),
        ("Raw notes: release checklist", "AI inputs"),
        ("Spelling mistakes", "AI inputs"),
        ("Text to translate", "AI inputs"),
        ("Text to continue", "AI inputs"),
    ]


def test_markdown_reference_covers_the_syntax_and_shows_a_real_image(client: TestClient, database: Engine) -> None:
    _run_seed(database, _app_storage(client))

    headers = _headers(client, OWNER_LOGIN)
    pages = _pages(client, headers, _project(client, headers, PROJECT_NAME)["id"])
    content = _content(client, headers, pages["Markdown reference"]["id"])
    [attachment] = [
        attachment
        for attachment in client.get(f"/api/v1/pages/{pages['Attachments']['id']}/attachments", headers=headers).json()
        if attachment["filename"] == "diagram.png"
    ]

    for syntax in ("\n### ", "**Bold**", "*italic*", "\n- [x] ", "\n| :--- |", "```python", "\n> ", "[^storage]"):
        assert syntax in content
    assert "](https://" in content
    assert f"![Sample diagram with three bars](/api/v1/attachments/{attachment['id']})" in content


def test_long_page_is_found_by_search(client: TestClient, database: Engine) -> None:
    _run_seed(database, _app_storage(client))

    headers = _headers(client, OWNER_LOGIN)
    project_id = _project(client, headers, PROJECT_NAME)["id"]
    results = client.get(
        f"/api/v1/projects/{project_id}/pages",
        headers=headers,
        params={"q": LONG_PAGE_SEARCH_TERM},
    ).json()

    assert [result["title"] for result in results] == ["Long page"]
    assert len(_content(client, headers, results[0]["id"])) > 55_000


def test_attachments_are_real_downloadable_files(client: TestClient, database: Engine) -> None:
    _run_seed(database, _app_storage(client))

    headers = _headers(client, PARTICIPANT_LOGIN)
    page = _pages(client, headers, _project(client, headers, PROJECT_NAME)["id"])["Attachments"]
    attachments = client.get(f"/api/v1/pages/{page['id']}/attachments", headers=headers).json()
    content = _content(client, headers, page["id"])

    assert [(attachment["filename"], attachment["content_type"]) for attachment in attachments] == [
        ("diagram.png", "image/png"),
        ("project-brief.pdf", "application/pdf"),
        ("meeting-notes.txt", "text/plain"),
    ]
    downloads = {
        attachment["filename"]: client.get(f"/api/v1/attachments/{attachment['id']}", headers=headers)
        for attachment in attachments
    }
    assert downloads["diagram.png"].content == diagram_png()
    assert downloads["project-brief.pdf"].content.startswith(b"%PDF-")
    assert downloads["meeting-notes.txt"].text == MEETING_NOTES
    for attachment in attachments:
        assert f"/api/v1/attachments/{attachment['id']})" in content


def test_import_tree_pages_survive_an_export_and_import(client: TestClient, database: Engine) -> None:
    _run_seed(database, _app_storage(client))

    headers = _headers(client, OWNER_LOGIN)
    project_id = _project(client, headers, PROJECT_NAME)["id"]
    pages = _pages(client, headers, project_id)
    exported = client.get(f"/api/v1/pages/{pages['System requirements']['id']}/export", headers=headers)
    imported = client.post(
        f"/api/v1/projects/{project_id}/pages/import",
        headers=headers,
        files={"file": ("System requirements.md", exported.content, "text/markdown")},
        data={"parent_id": str(pages["Import tree"]["id"])},
    )

    assert imported.status_code == 201
    assert imported.json()["title"] == "System requirements"
    assert _content(client, headers, imported.json()["id"]) == _content(
        client, headers, pages["System requirements"]["id"]
    )


def test_trash_sample_is_in_the_trash(client: TestClient, database: Engine) -> None:
    _run_seed(database, _app_storage(client))

    headers = _headers(client, OWNER_LOGIN)
    project_id = _project(client, headers, PROJECT_NAME)["id"]
    trash = client.get(f"/api/v1/projects/{project_id}/trash", headers=headers).json()

    assert [page["title"] for page in trash] == ["Trash sample"]
    assert "Trash sample" not in _pages(client, headers, project_id)


def test_conflict_sample_has_an_earlier_version_by_another_user(client: TestClient, database: Engine) -> None:
    _run_seed(database, _app_storage(client))

    headers = _headers(client, OWNER_LOGIN)
    page = _pages(client, headers, _project(client, headers, PROJECT_NAME)["id"])["Conflict sample"]
    versions = client.get(f"/api/v1/pages/{page['id']}/versions", headers=headers).json()

    assert [version["author_login"] for version in versions] == [OWNER_LOGIN]
    assert "Status: reviewed" in _content(client, headers, page["id"])


def test_seed_twice_changes_nothing(client: TestClient, database: Engine) -> None:
    storage = _app_storage(client)
    _run_seed(database, storage)
    state = _state(client)

    assert _run_seed(database, storage) == []
    assert _state(client) == state


def test_seed_recreates_a_deleted_demo_project_and_nothing_else(client: TestClient, database: Engine) -> None:
    storage = _app_storage(client)
    _run_seed(database, storage)
    state = _state(client)
    headers = _headers(client, OWNER_LOGIN)
    deleted = client.delete(f"/api/v1/projects/{_project(client, headers, PROJECT_NAME)['id']}", headers=headers)

    assert deleted.status_code == 204
    assert _run_seed(database, storage) == [PROJECT_NAME]
    assert _state(client) == state


def test_failed_demo_project_is_removed_so_the_next_run_starts_over(client: TestClient, database: Engine) -> None:
    with pytest.raises(ConnectionError):
        _run_seed(database, FailingStorage())

    headers = _headers(client, OWNER_LOGIN)
    projects = client.get("/api/v1/projects", headers=headers).json()
    assert PROJECT_NAME not in [project["name"] for project in projects]

    assert _run_seed(database, _app_storage(client)) == [PROJECT_NAME]
    assert _pages(client, headers, _project(client, headers, PROJECT_NAME)["id"])
