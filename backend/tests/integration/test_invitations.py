from typing import Any

import pytest
from fastapi.testclient import TestClient
from httpx import Response
from sqlalchemy import Engine, text

from app.email.base import OutgoingEmail
from app.email.memory import InMemoryEmailSender
from tests.integration.helpers import PASSWORD, RegisteredUser, RegisterUser, link_token, run_together

pytestmark = pytest.mark.integration

GUEST = "guest@example.com"


def _invite(client: TestClient, user: RegisteredUser, project_id: int, email: str = GUEST) -> Response:
    response: Response = client.post(
        f"/api/v1/projects/{project_id}/invitations",
        headers=user.headers,
        json={"email": email},
    )
    return response


def _last_to(outbox: InMemoryEmailSender, address: str) -> OutgoingEmail:
    return next(message for message in reversed(outbox.sent) if message.to == address)


def _sign_up(client: TestClient, login: str, email: str, invitation_token: str | None = None) -> dict[str, str]:
    body: dict[str, Any] = {"login": login, "email": email, "password": PASSWORD, "repeat_password": PASSWORD}
    if invitation_token is not None:
        body["invitation_token"] = invitation_token
    assert client.post("/api/v1/auth/register", json=body).status_code == 201
    token = client.post("/api/v1/auth/login", json={"login": login, "password": PASSWORD}).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def _member_logins(client: TestClient, user: RegisteredUser, project_id: int) -> list[str]:
    members = client.get(f"/api/v1/projects/{project_id}/members", headers=user.headers).json()
    return [member["login"] for member in members]


def test_a_verified_account_is_added_at_once_and_told_by_email(
    client: TestClient,
    register_user: RegisterUser,
    owner: RegisteredUser,
    project_id: int,
    outbox: InMemoryEmailSender,
) -> None:
    friend = register_user("friend")

    response = _invite(client, owner, project_id, friend.email.upper())

    assert response.status_code == 201
    assert response.json() == {
        "outcome": "added",
        "member": {"project_id": project_id, "login": friend.login, "role": "participant"},
        "invitation": None,
    }
    assert friend.login in _member_logins(client, owner, project_id)
    email = _last_to(outbox, friend.email)
    assert email.subject == f"{owner.login} added you to a project on ProjectHub"
    assert f"/projects/{project_id}" in email.text
    assert _invite(client, owner, project_id, friend.email).status_code == 409


def test_an_unknown_address_gets_an_invitation_link(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
    outbox: InMemoryEmailSender,
) -> None:
    response = _invite(client, owner, project_id, "Guest@Example.com")

    assert response.status_code == 201
    body = response.json()
    assert body["outcome"] == "invited"
    assert body["invitation"]["email"] == GUEST
    assert body["invitation"]["invited_by"] == owner.login
    assert body["invitation"]["expired"] is False
    assert "token" not in body["invitation"]
    email = _last_to(outbox, GUEST)
    assert email.subject == f"{owner.login} invited you to a project on ProjectHub"
    preview = client.get(f"/api/v1/invitations/{link_token(email.text)}")
    assert preview.status_code == 200
    assert preview.json()["project_name"] == "Docs"
    assert preview.json()["invited_by"] == owner.login
    assert preview.json()["email"] == GUEST


def test_inviting_again_renews_the_invitation(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
    outbox: InMemoryEmailSender,
) -> None:
    first = _invite(client, owner, project_id).json()["invitation"]
    old_token = link_token(_last_to(outbox, GUEST).text)

    second = _invite(client, owner, project_id).json()["invitation"]

    assert second["id"] == first["id"]
    new_token = link_token(_last_to(outbox, GUEST).text)
    assert new_token != old_token
    assert client.get(f"/api/v1/invitations/{old_token}").status_code == 404
    assert client.get(f"/api/v1/invitations/{new_token}").status_code == 200
    assert len(client.get(f"/api/v1/projects/{project_id}/invitations", headers=owner.headers).json()) == 1


def test_owner_lists_resends_and_revokes(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
    outbox: InMemoryEmailSender,
    database: Engine,
) -> None:
    invitation_id = _invite(client, owner, project_id).json()["invitation"]["id"]
    with database.begin() as connection:
        connection.execute(text("UPDATE project_invitations SET expires_at = now() - interval '1 second'"))
    expired_token = link_token(_last_to(outbox, GUEST).text)
    assert client.get(f"/api/v1/invitations/{expired_token}").status_code == 404
    [listed] = client.get(f"/api/v1/projects/{project_id}/invitations", headers=owner.headers).json()
    assert listed["expired"] is True

    resent = client.post(f"/api/v1/projects/{project_id}/invitations/{invitation_id}/resend", headers=owner.headers)

    assert resent.status_code == 200
    assert resent.json()["expired"] is False
    fresh_token = link_token(_last_to(outbox, GUEST).text)
    assert client.get(f"/api/v1/invitations/{fresh_token}").status_code == 200

    revoked = client.delete(f"/api/v1/projects/{project_id}/invitations/{invitation_id}", headers=owner.headers)

    assert revoked.status_code == 204
    assert client.get(f"/api/v1/invitations/{fresh_token}").json() == {"detail": "This invitation is no longer valid"}
    assert client.get(f"/api/v1/projects/{project_id}/invitations", headers=owner.headers).json() == []
    assert (
        client.delete(f"/api/v1/projects/{project_id}/invitations/{invitation_id}", headers=owner.headers).status_code
        == 404
    )


def test_only_a_verified_owner_invites(
    client: TestClient,
    owner: RegisteredUser,
    participant: RegisteredUser,
    project_id: int,
    database: Engine,
) -> None:
    assert _invite(client, participant, project_id).status_code == 403
    assert client.get(f"/api/v1/projects/{project_id}/invitations", headers=participant.headers).status_code == 403

    with database.begin() as connection:
        connection.execute(
            text("UPDATE users SET email_verified_at = NULL WHERE login = :login"),
            {"login": owner.login},
        )

    response = _invite(client, owner, project_id)
    assert response.status_code == 403
    assert response.json() == {"detail": "Verify your email address before adding members"}


def test_sign_up_through_the_invitation_and_accept(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
    outbox: InMemoryEmailSender,
) -> None:
    _invite(client, owner, project_id)
    token = link_token(_last_to(outbox, GUEST).text)
    sent_before = len(outbox.sent)

    guest = _sign_up(client, "guest", GUEST, invitation_token=token)

    assert client.get("/api/v1/auth/me", headers=guest).json()["email_verified"] is True
    assert len(outbox.sent) == sent_before
    accepted = client.post(f"/api/v1/invitations/{token}/accept", headers=guest)
    assert accepted.status_code == 200
    assert accepted.json() == {"project_id": project_id}
    assert "guest" in _member_logins(client, owner, project_id)
    assert client.get(f"/api/v1/invitations/{token}").status_code == 404
    assert client.get(f"/api/v1/projects/{project_id}/invitations", headers=owner.headers).json() == []


def test_sign_up_with_another_address_is_not_verified_by_the_invitation(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
    outbox: InMemoryEmailSender,
) -> None:
    _invite(client, owner, project_id)
    token = link_token(_last_to(outbox, GUEST).text)

    other = _sign_up(client, "other", "other@example.com", invitation_token=token)

    assert client.get("/api/v1/auth/me", headers=other).json()["email_verified"] is False
    assert _last_to(outbox, "other@example.com").subject.startswith("Verify")
    rejected = client.post(f"/api/v1/invitations/{token}/accept", headers=other)
    assert rejected.status_code == 403
    assert rejected.json() == {
        "detail": f"This invitation was sent to {GUEST}. Sign in with that account to accept it."
    }


def test_an_unverified_account_with_the_address_accepts_and_becomes_verified(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
    outbox: InMemoryEmailSender,
) -> None:
    guest = _sign_up(client, "guest", GUEST)

    invited = _invite(client, owner, project_id)

    assert invited.json()["outcome"] == "invited"
    token = link_token(_last_to(outbox, GUEST).text)
    assert client.post(f"/api/v1/invitations/{token}/accept", headers=guest).status_code == 200
    assert client.get("/api/v1/auth/me", headers=guest).json()["email_verified"] is True
    assert client.post(f"/api/v1/invitations/{token}/accept", headers=guest).status_code == 404


def test_adding_a_verified_account_closes_its_pending_invitation(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
    outbox: InMemoryEmailSender,
) -> None:
    _invite(client, owner, project_id)
    guest = _sign_up(client, "guest", GUEST)
    client.post(
        "/api/v1/auth/verify-email",
        json={"token": link_token(_last_to(outbox, GUEST).text)},
    )
    assert client.get("/api/v1/auth/me", headers=guest).json()["email_verified"] is True

    assert _invite(client, owner, project_id).json()["outcome"] == "added"

    assert client.get(f"/api/v1/projects/{project_id}/invitations", headers=owner.headers).json() == []


def test_concurrent_invitations_to_one_address_make_one_invitation(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
) -> None:
    responses = run_together(*(lambda: _invite(client, owner, project_id) for _ in range(3)))

    assert [response.status_code for response in responses] == [201, 201, 201]
    assert len({response.json()["invitation"]["id"] for response in responses}) == 1


def test_deleting_the_project_deletes_its_invitations(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
    database: Engine,
) -> None:
    _invite(client, owner, project_id)

    assert client.delete(f"/api/v1/projects/{project_id}", headers=owner.headers).status_code == 204

    with database.connect() as connection:
        assert connection.scalar(text("SELECT count(*) FROM project_invitations")) == 0


def test_project_names_cannot_break_the_email(
    client: TestClient,
    owner: RegisteredUser,
    outbox: InMemoryEmailSender,
) -> None:
    project = client.post("/api/v1/projects", headers=owner.headers, json={"name": "<b>Docs</b>\nBcc: x@example.com"})

    _invite(client, owner, project.json()["id"])

    email = _last_to(outbox, GUEST)
    assert "\n" not in email.subject
    assert "&lt;b&gt;Docs&lt;/b&gt;" in email.html
    assert "<b>Docs</b>" not in email.html
