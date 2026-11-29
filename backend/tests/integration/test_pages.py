import pytest
from fastapi.testclient import TestClient

from tests.integration.helpers import MAX_DB_ID, RegisteredUser, RegisterUser, create_page, create_project

pytestmark = pytest.mark.integration


def test_create_root_and_nested_pages(client: TestClient, owner: RegisteredUser, project_id: int) -> None:
    first = create_page(client, owner, project_id, "Home")
    second = create_page(client, owner, project_id, "Roadmap")
    child = create_page(client, owner, project_id, "Q1", parent_id=first["id"])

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
    home = create_page(client, owner, project_id, "Home")
    child = create_page(client, owner, project_id, "Child", parent_id=home["id"])
    other_root = create_page(client, owner, project_id, "About")

    response = client.get(f"/api/v1/projects/{project_id}/pages", headers=owner.headers)

    assert response.status_code == 200
    listed = response.json()
    assert [page["id"] for page in listed] == [home["id"], other_root["id"], child["id"]]
    assert all("content_md" not in page for page in listed)


def test_get_page_returns_content_and_revision(client: TestClient, owner: RegisteredUser, project_id: int) -> None:
    page = create_page(client, owner, project_id, "Home")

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
    page = create_page(client, owner, project_id, "Home")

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
    page = create_page(client, owner, project_id, "Home")
    url = f"/api/v1/pages/{page['id']}"

    first = client.patch(url, headers=owner.headers, json={"title": "Home v2", "base_revision": 1})
    stale = client.patch(url, headers=owner.headers, json={"title": "Home v3", "base_revision": 1})

    assert first.status_code == 200
    assert stale.status_code == 409
    assert stale.json()["current_revision"] == 2
    assert client.get(url, headers=owner.headers).json()["title"] == "Home v2"


def test_update_without_changes_is_rejected(client: TestClient, owner: RegisteredUser, project_id: int) -> None:
    page = create_page(client, owner, project_id, "Home")

    response = client.patch(f"/api/v1/pages/{page['id']}", headers=owner.headers, json={"base_revision": 1})

    assert response.status_code == 422


def test_outsider_gets_403_and_missing_page_404(
    client: TestClient,
    register_user: RegisterUser,
    owner: RegisteredUser,
    project_id: int,
) -> None:
    outsider = register_user("out")
    page = create_page(client, owner, project_id, "Home")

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
    assert client.get(f"/api/v1/pages/{MAX_DB_ID}", headers=owner.headers).status_code == 404


def test_parent_from_another_project_is_rejected(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
) -> None:
    other_project_id = create_project(client, owner, name="Other")
    foreign_parent = create_page(client, owner, other_project_id, "Foreign")

    response = client.post(
        f"/api/v1/projects/{project_id}/pages",
        headers=owner.headers,
        json={"title": "Child", "parent_id": foreign_parent["id"]},
    )

    assert response.status_code == 400
    assert response.json() == {"detail": "Parent page not found in this project"}
