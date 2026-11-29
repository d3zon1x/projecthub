import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from tests.integration.helpers import MAX_DB_ID, RegisteredUser, RegisterUser, create_page

pytestmark = pytest.mark.integration


def test_projects_crud_roles_and_members_flow(client: TestClient, register_user: RegisterUser) -> None:
    owner = register_user("owner")
    participant = register_user("part")
    outsider = register_user("out")

    created = client.post(
        "/api/v1/projects",
        headers=owner.headers,
        json={"name": "Alpha Project", "description": "Initial description"},
    )
    assert created.status_code == 201
    project = created.json()
    project_id = project["id"]
    assert isinstance(project_id, int)
    assert project["name"] == "Alpha Project"
    assert project["role"] == "owner"

    listed = client.get("/api/v1/projects", headers=owner.headers)
    assert listed.status_code == 200
    assert any(item["id"] == project_id for item in listed.json())

    outsider_view = client.get(f"/api/v1/projects/{project_id}", headers=outsider.headers)
    assert outsider_view.status_code == 403
    assert outsider_view.json() == {"detail": "User has no access to this project"}

    missing = client.get(f"/api/v1/projects/{MAX_DB_ID}", headers=owner.headers)
    assert missing.status_code == 404
    assert missing.json() == {"detail": "Project not found"}

    invited = client.post(
        f"/api/v1/projects/{project_id}/members",
        json={"login": participant.login},
        headers=owner.headers,
    )
    assert invited.status_code == 201
    assert invited.json() == {"project_id": project_id, "login": participant.login, "role": "participant"}

    duplicate_invite = client.post(
        f"/api/v1/projects/{project_id}/members",
        json={"login": participant.login},
        headers=owner.headers,
    )
    assert duplicate_invite.status_code == 409

    unknown_invite = client.post(
        f"/api/v1/projects/{project_id}/members",
        json={"login": "nonexistent_user_12345"},
        headers=owner.headers,
    )
    assert unknown_invite.status_code == 404
    assert unknown_invite.json() == {"detail": "Target user not found"}

    participant_view = client.get(f"/api/v1/projects/{project_id}", headers=participant.headers)
    assert participant_view.status_code == 200
    assert participant_view.json()["role"] == "participant"

    updated = client.put(
        f"/api/v1/projects/{project_id}",
        headers=participant.headers,
        json={"name": "Alpha Project v2", "description": "Updated by participant"},
    )
    assert updated.status_code == 200
    assert updated.json()["name"] == "Alpha Project v2"

    participant_invite = client.post(
        f"/api/v1/projects/{project_id}/members",
        json={"login": outsider.login},
        headers=participant.headers,
    )
    assert participant_invite.status_code == 403
    assert participant_invite.json() == {"detail": "Only the project owner can add members"}

    participant_delete = client.delete(f"/api/v1/projects/{project_id}", headers=participant.headers)
    assert participant_delete.status_code == 403
    assert participant_delete.json() == {"detail": "Only the project owner can delete the project"}

    outsider_delete = client.delete(f"/api/v1/projects/{project_id}", headers=outsider.headers)
    assert outsider_delete.status_code == 403

    owner_delete = client.delete(f"/api/v1/projects/{project_id}", headers=owner.headers)
    assert owner_delete.status_code == 204
    assert owner_delete.content == b""

    after_delete = client.get(f"/api/v1/projects/{project_id}", headers=owner.headers)
    assert after_delete.status_code == 404


def test_deleting_a_project_removes_its_pages_versions_and_members(
    client: TestClient,
    owner: RegisteredUser,
    participant: RegisteredUser,
    project_id: int,
    database: Engine,
) -> None:
    page_id = create_page(client, owner, project_id, "Home")["id"]
    client.post(f"/api/v1/pages/{page_id}/versions", headers=owner.headers, json={"base_revision": 1})

    assert client.delete(f"/api/v1/projects/{project_id}", headers=owner.headers).status_code == 204

    with database.connect() as connection:
        remaining = {
            table: connection.scalar(text(f"SELECT count(*) FROM {table}"))
            for table in ("project_members", "pages", "page_versions")
        }
    assert remaining == {"project_members": 0, "pages": 0, "page_versions": 0}
