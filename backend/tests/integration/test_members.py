import pytest
from fastapi.testclient import TestClient

from tests.integration.helpers import MAX_DB_ID, RegisteredUser, RegisterUser, create_page

pytestmark = pytest.mark.integration

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 16


def _remove(client: TestClient, caller: RegisteredUser, project_id: int, login: str) -> int:
    response = client.delete(f"/api/v1/projects/{project_id}/members/{login}", headers=caller.headers)
    return int(response.status_code)


def _invite(client: TestClient, owner: RegisteredUser, project_id: int, login: str) -> int:
    response = client.post(f"/api/v1/projects/{project_id}/members", headers=owner.headers, json={"login": login})
    return int(response.status_code)


def test_members_are_listed_owner_first_then_by_login(
    client: TestClient,
    register_user: RegisterUser,
    owner: RegisteredUser,
    participant: RegisteredUser,
    project_id: int,
) -> None:
    other = register_user("aaa")
    _invite(client, owner, project_id, other.login)

    response = client.get(f"/api/v1/projects/{project_id}/members", headers=participant.headers)

    assert response.status_code == 200
    assert response.json() == [
        {"project_id": project_id, "login": owner.login, "role": "owner"},
        {"project_id": project_id, "login": other.login, "role": "participant"},
        {"project_id": project_id, "login": participant.login, "role": "participant"},
    ]


def test_members_list_requires_membership(
    client: TestClient,
    register_user: RegisterUser,
    project_id: int,
) -> None:
    outsider = register_user("outsider")

    response = client.get(f"/api/v1/projects/{project_id}/members", headers=outsider.headers)

    assert response.status_code == 403


def test_removed_participant_immediately_loses_access(
    client: TestClient,
    owner: RegisteredUser,
    participant: RegisteredUser,
    project_id: int,
) -> None:
    page_id = create_page(client, owner, project_id, "Home")["id"]
    attachment = client.post(
        f"/api/v1/pages/{page_id}/attachments",
        headers=owner.headers,
        files={"file": ("a.png", PNG, "image/png")},
    ).json()
    protected_urls = [
        f"/api/v1/projects/{project_id}",
        f"/api/v1/projects/{project_id}/pages",
        f"/api/v1/pages/{page_id}",
        f"/api/v1/pages/{page_id}/attachments",
        f"/api/v1/attachments/{attachment['id']}",
    ]
    assert all(client.get(url, headers=participant.headers).status_code == 200 for url in protected_urls)

    assert _remove(client, owner, project_id, participant.login) == 204

    assert [client.get(url, headers=participant.headers).status_code for url in protected_urls] == [403] * 5
    assert client.get("/api/v1/projects", headers=participant.headers).json() == []


def test_participant_can_leave_and_be_invited_again(
    client: TestClient,
    owner: RegisteredUser,
    participant: RegisteredUser,
    project_id: int,
) -> None:
    assert _remove(client, participant, project_id, participant.login) == 204
    assert client.get(f"/api/v1/projects/{project_id}", headers=participant.headers).status_code == 403

    assert _invite(client, owner, project_id, participant.login) == 201
    assert client.get(f"/api/v1/projects/{project_id}", headers=participant.headers).status_code == 200


def test_participant_cannot_remove_another_participant(
    client: TestClient,
    register_user: RegisterUser,
    owner: RegisteredUser,
    participant: RegisteredUser,
    project_id: int,
) -> None:
    other = register_user("other")
    _invite(client, owner, project_id, other.login)

    response = client.delete(f"/api/v1/projects/{project_id}/members/{other.login}", headers=participant.headers)

    assert response.status_code == 403
    assert response.json() == {"detail": "Only the project owner can remove other members"}
    assert client.get(f"/api/v1/projects/{project_id}", headers=other.headers).status_code == 200


@pytest.mark.parametrize("caller", ["owner", "participant"])
def test_nobody_can_remove_the_owner(
    client: TestClient,
    owner: RegisteredUser,
    participant: RegisteredUser,
    project_id: int,
    caller: str,
) -> None:
    caller_user = owner if caller == "owner" else participant

    assert _remove(client, caller_user, project_id, owner.login) == 403
    assert client.get(f"/api/v1/projects/{project_id}", headers=owner.headers).status_code == 200


def test_missing_project_or_member_returns_404(
    client: TestClient,
    register_user: RegisterUser,
    owner: RegisteredUser,
    project_id: int,
) -> None:
    non_member = register_user("nonmember")

    assert _remove(client, owner, MAX_DB_ID, non_member.login) == 404
    assert _remove(client, owner, project_id, non_member.login) == 404
    assert _remove(client, owner, project_id, "no_such_user") == 404


def test_outsider_cannot_remove_members(
    client: TestClient,
    register_user: RegisterUser,
    participant: RegisteredUser,
    project_id: int,
) -> None:
    outsider = register_user("out")

    assert _remove(client, outsider, project_id, participant.login) == 403
    assert _remove(client, outsider, project_id, outsider.login) == 403
