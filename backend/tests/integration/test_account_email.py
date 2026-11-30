import time
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from httpx import Response
from sqlalchemy import Engine, text

from app.core.config import Settings
from app.email.base import OutgoingEmail
from app.email.memory import InMemoryEmailSender
from app.main import create_app
from tests.integration.helpers import PASSWORD, RegisteredUser, RegisterUser, create_project, link_token

pytestmark = pytest.mark.integration

NEW_PASSWORD = "AnotherPassword456!"


def _register(client: TestClient, login: str, email: str) -> Response:
    response: Response = client.post(
        "/api/v1/auth/register",
        json={"login": login, "email": email, "password": PASSWORD, "repeat_password": PASSWORD},
    )
    return response


def _login(client: TestClient, identifier: str, password: str = PASSWORD) -> Response:
    response: Response = client.post("/api/v1/auth/login", json={"login": identifier, "password": password})
    return response


def _headers(response: Response) -> dict[str, str]:
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def _last_to(outbox: InMemoryEmailSender, address: str) -> OutgoingEmail:
    return next(message for message in reversed(outbox.sent) if message.to == address)


@pytest.fixture
def alice(client: TestClient) -> dict[str, str]:
    """A registered user who has not verified the email yet."""
    assert _register(client, "alice", "Alice@Example.com").status_code == 201
    return _headers(_login(client, "alice"))


def test_registration_sends_a_verification_link(
    client: TestClient,
    outbox: InMemoryEmailSender,
    alice: dict[str, str],
    test_settings: Settings,
) -> None:
    message = _last_to(outbox, "alice@example.com")

    assert message.subject == "Verify your email address for ProjectHub"
    assert f"{test_settings.frontend_base_url}/verify-email?token=" in message.text
    assert f"{test_settings.frontend_base_url}/verify-email?token=" in message.html
    assert "Hi alice," in message.text
    assert client.get("/api/v1/auth/me", headers=alice).json() == {
        "id": 1,
        "login": "alice",
        "email": "alice@example.com",
        "email_verified": False,
        "has_password": True,
    }


def test_verification_link_works_once(client: TestClient, outbox: InMemoryEmailSender, alice: dict[str, str]) -> None:
    token = link_token(_last_to(outbox, "alice@example.com").text)

    verified = client.post("/api/v1/auth/verify-email", json={"token": token})
    again = client.post("/api/v1/auth/verify-email", json={"token": token})

    assert verified.status_code == 200
    assert verified.json()["email_verified"] is True
    assert again.status_code == 400
    assert again.json() == {"detail": "This link is invalid or has expired"}
    assert client.get("/api/v1/auth/me", headers=alice).json()["email_verified"] is True


def test_expired_verification_link_is_refused(
    client: TestClient,
    outbox: InMemoryEmailSender,
    alice: dict[str, str],
    database: Engine,
) -> None:
    with database.begin() as connection:
        connection.execute(text("UPDATE user_tokens SET expires_at = now() - interval '1 second'"))

    response = client.post(
        "/api/v1/auth/verify-email",
        json={"token": link_token(_last_to(outbox, "alice@example.com").text)},
    )

    assert response.status_code == 400


def test_resend_replaces_the_old_link_and_is_rate_limited(
    client: TestClient,
    outbox: InMemoryEmailSender,
    alice: dict[str, str],
) -> None:
    first = link_token(_last_to(outbox, "alice@example.com").text)

    resent = client.post("/api/v1/auth/verify-email/resend", headers=alice)

    assert resent.status_code == 202
    second = link_token(_last_to(outbox, "alice@example.com").text)
    assert second != first
    assert client.post("/api/v1/auth/verify-email", json={"token": first}).status_code == 400
    assert client.post("/api/v1/auth/verify-email/resend", headers=alice).status_code == 202
    assert client.post("/api/v1/auth/verify-email/resend", headers=alice).status_code == 202
    limited = client.post("/api/v1/auth/verify-email/resend", headers=alice)
    assert limited.status_code == 429
    assert limited.json()["retry_after_seconds"] > 0
    assert client.post("/api/v1/auth/verify-email", json={"token": second}).status_code == 400


def test_resend_for_a_verified_address_is_a_conflict(client: TestClient, owner: RegisteredUser) -> None:
    response = client.post("/api/v1/auth/verify-email/resend", headers=owner.headers)

    assert response.status_code == 409


def test_sign_in_with_email_returns_the_login(client: TestClient, alice: dict[str, str]) -> None:
    by_email = _login(client, "ALICE@example.com")

    assert by_email.status_code == 200
    assert by_email.json()["login"] == "alice"
    assert _login(client, "alice@example.com", "WrongPassword1!").status_code == 401


@pytest.mark.parametrize(
    ("login", "email", "status_code"),
    [
        ("alice", "other@example.com", 409),
        ("bob", "ALICE@EXAMPLE.COM", 409),
        ("bob", "not-an-email", 422),
        ("bob", "bob@localhost", 422),
    ],
    ids=["taken login", "taken email in other case", "malformed email", "special-use domain"],
)
def test_registration_checks_login_and_email(
    client: TestClient,
    alice: dict[str, str],
    login: str,
    email: str,
    status_code: int,
) -> None:
    response = _register(client, login, email)

    assert response.status_code == status_code
    if status_code == 409:
        expected = "login already exists" if login == "alice" else "email address already exists"
        assert expected in response.json()["detail"]


def test_forgot_password_answers_the_same_for_any_address(
    client: TestClient,
    outbox: InMemoryEmailSender,
    alice: dict[str, str],
) -> None:
    sent_before = len(outbox.sent)

    known = client.post("/api/v1/auth/password/forgot", json={"email": "ALICE@example.com"})
    unknown = client.post("/api/v1/auth/password/forgot", json={"email": "nobody@example.com"})

    assert known.status_code == unknown.status_code == 202
    assert known.json() == unknown.json()
    assert [message.to for message in outbox.sent[sent_before:]] == ["alice@example.com"]
    assert outbox.sent[-1].subject == "Reset your ProjectHub password"


def test_password_reset_signs_out_every_session(
    client: TestClient,
    outbox: InMemoryEmailSender,
    alice: dict[str, str],
) -> None:
    time.sleep(1)  # tokens carry whole seconds; the reset must come after the old token's second
    client.post("/api/v1/auth/password/forgot", json={"email": "alice@example.com"})
    token = link_token(_last_to(outbox, "alice@example.com").text)

    reset = client.post(
        "/api/v1/auth/password/reset",
        json={"token": token, "password": NEW_PASSWORD, "repeat_password": NEW_PASSWORD},
    )

    assert reset.status_code == 204
    old_session = client.get("/api/v1/auth/me", headers=alice)
    assert old_session.status_code == 401
    assert old_session.json() == {"detail": "Your password was changed. Sign in again."}
    assert _login(client, "alice").status_code == 401
    new_session = _login(client, "alice", NEW_PASSWORD)
    assert new_session.status_code == 200
    me = client.get("/api/v1/auth/me", headers=_headers(new_session)).json()
    assert me["email_verified"] is True
    again = client.post(
        "/api/v1/auth/password/reset",
        json={"token": token, "password": PASSWORD, "repeat_password": PASSWORD},
    )
    assert again.status_code == 400


def test_password_reset_requests_are_rate_limited_per_address(client: TestClient, alice: dict[str, str]) -> None:
    for _ in range(3):
        assert client.post("/api/v1/auth/password/forgot", json={"email": "alice@example.com"}).status_code == 202

    assert client.post("/api/v1/auth/password/forgot", json={"email": "Alice@Example.com"}).status_code == 429
    assert client.post("/api/v1/auth/password/forgot", json={"email": "other@example.com"}).status_code == 202


def test_change_email_needs_the_password_and_a_free_address(
    client: TestClient,
    outbox: InMemoryEmailSender,
    owner: RegisteredUser,
    alice: dict[str, str],
) -> None:
    def change(email: str, password: str = PASSWORD) -> Response:
        response: Response = client.put(
            "/api/v1/auth/me/email",
            headers=owner.headers,
            json={"email": email, "password": password},
        )
        return response

    assert change("new@example.com", "WrongPassword1!").status_code == 400
    assert change("alice@example.com").status_code == 409

    changed = change("New@Example.com")

    assert changed.status_code == 200
    assert changed.json()["email"] == "new@example.com"
    assert changed.json()["email_verified"] is False
    assert _last_to(outbox, "new@example.com").subject.startswith("Verify")


def test_old_verification_link_stops_working_after_an_email_change(
    client: TestClient,
    outbox: InMemoryEmailSender,
    database: Engine,
    alice: dict[str, str],
) -> None:
    old_token = link_token(_last_to(outbox, "alice@example.com").text)
    with database.begin() as connection:
        connection.execute(text("UPDATE users SET email = 'moved@example.com' WHERE login = 'alice'"))

    assert client.post("/api/v1/auth/verify-email", json={"token": old_token}).status_code == 400


def test_unverified_owner_cannot_add_members(
    client: TestClient,
    register_user: RegisterUser,
    alice: dict[str, str],
) -> None:
    project = client.post("/api/v1/projects", headers=alice, json={"name": "Docs"}).json()
    member = register_user("member")

    response = client.post(f"/api/v1/projects/{project['id']}/members", headers=alice, json={"login": member.login})

    assert response.status_code == 403
    assert response.json() == {"detail": "Verify your email address before adding members"}


def test_account_without_email_can_add_one(
    client: TestClient,
    outbox: InMemoryEmailSender,
    owner: RegisteredUser,
    database: Engine,
) -> None:
    with database.begin() as connection:
        connection.execute(text("UPDATE users SET email = NULL, email_verified_at = NULL"))
    assert client.get("/api/v1/auth/me", headers=owner.headers).json()["email"] is None
    assert client.post("/api/v1/auth/verify-email/resend", headers=owner.headers).status_code == 400
    project_id = create_project(client, owner)

    added = client.put(
        "/api/v1/auth/me/email",
        headers=owner.headers,
        json={"email": "owner@example.com", "password": PASSWORD},
    )
    client.post(
        "/api/v1/auth/verify-email",
        json={"token": link_token(_last_to(outbox, "owner@example.com").text)},
    )

    assert added.status_code == 200
    assert client.get("/api/v1/auth/me", headers=owner.headers).json()["email_verified"] is True
    assert client.get(f"/api/v1/projects/{project_id}", headers=owner.headers).status_code == 200


@pytest.fixture
def failing_outbox_client(test_settings: Settings) -> Iterator[TestClient]:
    class BrokenSender:
        def send(self, email: OutgoingEmail) -> None:
            raise ConnectionRefusedError("mail server is down")

    app = create_app(test_settings)
    app.state.email_sender = BrokenSender()
    with TestClient(app) as client:
        yield client


def test_a_mail_server_failure_does_not_fail_registration(failing_outbox_client: TestClient) -> None:
    assert _register(failing_outbox_client, "carol", "carol@example.com").status_code == 201
    assert _login(failing_outbox_client, "carol@example.com").status_code == 200
