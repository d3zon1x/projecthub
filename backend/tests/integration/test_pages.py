from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.integration.helpers import RegisteredUser, RegisterUser

pytestmark = pytest.mark.integration


def _create_project(client: TestClient, owner: RegisteredUser, name: str = "Docs") -> int:
    response = client.post("/api/v1/projects", headers=owner.headers, json={"name": name})
    assert response.status_code == 201
    return int(response.json()["id"])


def _create_page(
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
    body: dict[str, Any] = response.json()
    return body


@pytest.fixture
def owner(register_user: RegisterUser) -> RegisteredUser:
    return register_user("owner")


@pytest.fixture
def project_id(client: TestClient, owner: RegisteredUser) -> int:
    return _create_project(client, owner)


def test_create_root_and_nested_pages(client: TestClient, owner: RegisteredUser, project_id: int) -> None:
    first = _create_page(client, owner, project_id, "Home")
    second = _create_page(client, owner, project_id, "Roadmap")
    child = _create_page(client, owner, project_id, "Q1", parent_id=first["id"])

    assert first["position"] == 0
    assert first["parent_id"] is None
    assert first["content_md"] == ""
    assert first["revision"] == 1
    assert second["position"] == 1
    assert child["parent_id"] == first["id"]
    assert child["position"] == 0


def test_list_pages_returns_flat_tree_without_content(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
) -> None:
    home = _create_page(client, owner, project_id, "Home")
    child = _create_page(client, owner, project_id, "Child", parent_id=home["id"])
    other_root = _create_page(client, owner, project_id, "About")

    response = client.get(f"/api/v1/projects/{project_id}/pages", headers=owner.headers)

    assert response.status_code == 200
    listed = response.json()
    assert [page["id"] for page in listed] == [home["id"], other_root["id"], child["id"]]
    assert all("content_md" not in page for page in listed)


def test_get_page_returns_content_and_revision(client: TestClient, owner: RegisteredUser, project_id: int) -> None:
    page = _create_page(client, owner, project_id, "Home")

    response = client.get(f"/api/v1/pages/{page['id']}", headers=owner.headers)

    assert response.status_code == 200
    assert response.json()["content_md"] == ""
    assert response.json()["revision"] == 1


def test_update_page_increments_revision_and_sets_editor(
    client: TestClient,
    register_user: RegisterUser,
    owner: RegisteredUser,
    project_id: int,
) -> None:
    participant = register_user("part")
    invited = client.post(
        f"/api/v1/projects/{project_id}/members",
        headers=owner.headers,
        json={"login": participant.login},
    )
    assert invited.status_code == 201
    page = _create_page(client, owner, project_id, "Home")

    response = client.patch(
        f"/api/v1/pages/{page['id']}",
        headers=participant.headers,
        json={"content_md": "# Welcome", "base_revision": 1},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["content_md"] == "# Welcome"
    assert body["title"] == "Home"
    assert body["revision"] == 2
    assert body["updated_by"] != body["created_by"]


def test_update_with_stale_revision_returns_409(client: TestClient, owner: RegisteredUser, project_id: int) -> None:
    page = _create_page(client, owner, project_id, "Home")
    url = f"/api/v1/pages/{page['id']}"

    first = client.patch(url, headers=owner.headers, json={"title": "Home v2", "base_revision": 1})
    stale = client.patch(url, headers=owner.headers, json={"title": "Home v3", "base_revision": 1})

    assert first.status_code == 200
    assert stale.status_code == 409
    assert stale.json()["current_revision"] == 2
    assert client.get(url, headers=owner.headers).json()["title"] == "Home v2"


def test_update_without_changes_is_rejected(client: TestClient, owner: RegisteredUser, project_id: int) -> None:
    page = _create_page(client, owner, project_id, "Home")

    response = client.patch(f"/api/v1/pages/{page['id']}", headers=owner.headers, json={"base_revision": 1})

    assert response.status_code == 422


def test_outsider_gets_403_and_missing_page_404(
    client: TestClient,
    register_user: RegisterUser,
    owner: RegisteredUser,
    project_id: int,
) -> None:
    outsider = register_user("out")
    page = _create_page(client, owner, project_id, "Home")

    assert client.get(f"/api/v1/projects/{project_id}/pages", headers=outsider.headers).status_code == 403
    assert client.get(f"/api/v1/pages/{page['id']}", headers=outsider.headers).status_code == 403
    assert (
        client.patch(
            f"/api/v1/pages/{page['id']}",
            headers=outsider.headers,
            json={"title": "Hacked", "base_revision": 1},
        ).status_code
        == 403
    )
    assert (
        client.post(f"/api/v1/projects/{project_id}/pages", headers=outsider.headers, json={"title": "X"}).status_code
        == 403
    )
    assert client.get("/api/v1/pages/999999", headers=owner.headers).status_code == 404


def test_parent_from_another_project_is_rejected(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
) -> None:
    other_project_id = _create_project(client, owner, name="Other")
    foreign_parent = _create_page(client, owner, other_project_id, "Foreign")

    response = client.post(
        f"/api/v1/projects/{project_id}/pages",
        headers=owner.headers,
        json={"title": "Child", "parent_id": foreign_parent["id"]},
    )

    assert response.status_code == 400
    assert response.json() == {"detail": "Parent page not found in this project"}
