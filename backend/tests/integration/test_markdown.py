from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from tests.integration.helpers import RegisteredUser, RegisterUser, create_page, create_project

pytestmark = pytest.mark.integration


def _import(
    client: TestClient,
    user: RegisteredUser,
    project_id: int,
    *,
    filename: str = "notes.md",
    data: bytes = b"# Notes\n\nBody",
    parent_id: int | None = None,
) -> Any:
    return client.post(
        f"/api/v1/projects/{project_id}/pages/import",
        headers=user.headers,
        files={"file": (filename, data, "text/markdown")},
        data={} if parent_id is None else {"parent_id": str(parent_id)},
    )


def test_import_takes_title_from_first_heading(client: TestClient, owner: RegisteredUser, project_id: int) -> None:
    response = _import(client, owner, project_id, data="# Зустріч\n\n- пункт".encode())

    assert response.status_code == 201
    page = response.json()
    assert page["title"] == "Зустріч"
    assert page["content_md"] == "# Зустріч\n\n- пункт"
    assert page["parent_id"] is None
    assert page["revision"] == 1


def test_import_without_heading_uses_file_name_and_parent(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
) -> None:
    parent_id = create_page(client, owner, project_id, "Parent")["id"]

    response = _import(client, owner, project_id, filename="Weekly sync.md", data=b"Plain text", parent_id=parent_id)

    assert response.status_code == 201
    assert response.json()["title"] == "Weekly sync"
    assert response.json()["parent_id"] == parent_id


@pytest.mark.parametrize(
    ("filename", "data"),
    [("notes.txt", b"# Notes"), ("notes.md", b"\xff\xfe\x00\x00binary")],
    ids=["not-md", "not-utf8"],
)
def test_import_rejects_non_markdown(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
    filename: str,
    data: bytes,
) -> None:
    assert _import(client, owner, project_id, filename=filename, data=data).status_code == 415


def test_import_rejects_file_above_size_limit(test_settings: Settings, owner: RegisteredUser, project_id: int) -> None:
    with TestClient(create_app(test_settings.model_copy(update={"max_file_size_bytes": 16}))) as client:
        assert _import(client, owner, project_id, data=b"# Small").status_code == 201
        assert _import(client, owner, project_id, data=b"# " + b"x" * 15).status_code == 413


def test_import_checks_parent_and_membership(
    client: TestClient,
    register_user: RegisterUser,
    owner: RegisteredUser,
    project_id: int,
) -> None:
    foreign_parent = create_page(client, owner, create_project(client, owner, "Other"), "Foreign")["id"]

    assert _import(client, owner, project_id, parent_id=foreign_parent).status_code == 400
    assert _import(client, register_user("out"), project_id).status_code == 403


def test_export_returns_markdown_attachment(client: TestClient, owner: RegisteredUser, project_id: int) -> None:
    page_id = create_page(client, owner, project_id, "Release: plan")["id"]
    client.patch(f"/api/v1/pages/{page_id}", headers=owner.headers, json={"content_md": "- ship", "base_revision": 1})

    response = client.get(f"/api/v1/pages/{page_id}/export", headers=owner.headers)

    assert response.status_code == 200
    assert response.text == "- ship"
    assert response.headers["content-type"] == "text/markdown; charset=utf-8"
    assert response.headers["content-disposition"].startswith('attachment; filename="Release_ plan.md"')


def test_export_follows_page_access(
    client: TestClient,
    register_user: RegisterUser,
    owner: RegisteredUser,
    project_id: int,
) -> None:
    page_id = create_page(client, owner, project_id, "Home")["id"]

    assert client.get(f"/api/v1/pages/{page_id}/export", headers=register_user("out").headers).status_code == 403
    client.delete(f"/api/v1/pages/{page_id}", headers=owner.headers)
    assert client.get(f"/api/v1/pages/{page_id}/export", headers=owner.headers).status_code == 404


def test_exported_file_imports_back_to_the_same_page(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
) -> None:
    original = _import(client, owner, project_id, data="# Handbook\n\n## Rules\n\nBe kind 🙂".encode()).json()
    exported = client.get(f"/api/v1/pages/{original['id']}/export", headers=owner.headers)

    copy = _import(client, owner, project_id, filename="Handbook.md", data=exported.content).json()

    assert (copy["title"], copy["content_md"]) == (original["title"], original["content_md"])
