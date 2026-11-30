from collections.abc import Iterator
from typing import cast
from urllib.parse import parse_qs, urlparse

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from httpx import Response
from sqlalchemy import Engine, text

from app.core.config import Settings
from app.email.memory import InMemoryEmailSender
from app.main import create_app
from app.oauth.base import OAuthIdentity
from tests.fake_oauth import FakeOAuthProvider
from tests.integration.helpers import PASSWORD, RegisteredUser, link_token

pytestmark = pytest.mark.integration

FRONTEND = "http://localhost:5173"
ALICE = OAuthIdentity(subject="google-alice", email="Alice@Example.com", email_verified=True)


@pytest.fixture
def provider() -> FakeOAuthProvider:
    return FakeOAuthProvider()


@pytest.fixture
def google(test_settings: Settings, provider: FakeOAuthProvider) -> Iterator[TestClient]:
    with TestClient(create_app(test_settings, oauth_provider=provider), follow_redirects=False) as client:
        yield client


def _query(response: Response) -> dict[str, str]:
    location = response.headers["location"]
    return {name: values[0] for name, values in parse_qs(urlparse(location).query).items()}


def _sign_in(
    client: TestClient,
    provider: FakeOAuthProvider,
    identity: OAuthIdentity,
    redirect: str = "/projects",
) -> Response:
    """Run start and callback like a browser that signs in at Google, then exchange the code."""
    started = client.get("/api/v1/auth/google/start", params={"redirect": redirect})
    provider.identities["google-code"] = identity
    callback = client.get(
        "/api/v1/auth/google/callback",
        params={"code": "google-code", "state": _query(started)["state"]},
    )
    assert callback.headers["location"].startswith(f"{FRONTEND}/auth/google/complete?code=")
    exchanged: Response = client.post("/api/v1/auth/google/exchange", json={"code": _query(callback)["code"]})
    return exchanged


def test_start_redirects_to_google_with_state_in_a_cookie(google: TestClient, provider: FakeOAuthProvider) -> None:
    response = google.get("/api/v1/auth/google/start", params={"redirect": "/projects/3"})

    assert response.status_code == 302
    assert response.headers["location"].startswith("https://accounts.example.com/authorize?")
    cookie = response.headers["set-cookie"]
    assert cookie.startswith("projecthub_google_state=")
    assert "HttpOnly" in cookie
    assert "Path=/api/v1/auth/google" in cookie
    assert "SameSite=lax" in cookie
    assert provider.redirect_uris == [f"{FRONTEND}/api/v1/auth/google/callback"]


def test_first_sign_in_creates_a_verified_account_without_password(
    google: TestClient,
    provider: FakeOAuthProvider,
) -> None:
    response = _sign_in(google, provider, ALICE, redirect="/projects/3")

    assert response.status_code == 200
    body = response.json()
    assert body["login"] == "alice"
    assert body["redirect"] == "/projects/3"
    me = google.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {body['access_token']}"}).json()
    assert me == {
        "id": me["id"],
        "login": "alice",
        "email": "alice@example.com",
        "email_verified": True,
        "has_password": False,
    }
    assert provider.redirect_uris[0] == provider.redirect_uris[1]


def test_later_sign_ins_use_the_linked_account(google: TestClient, provider: FakeOAuthProvider) -> None:
    first = _sign_in(google, provider, ALICE).json()
    renamed = OAuthIdentity(subject=ALICE.subject, email="new-address@example.com", email_verified=True)

    second = _sign_in(google, provider, renamed).json()

    assert second["login"] == first["login"]


def test_a_verified_account_with_the_address_is_linked(
    google: TestClient,
    provider: FakeOAuthProvider,
    owner: RegisteredUser,
) -> None:
    identity = OAuthIdentity(subject="google-owner", email=owner.email.upper(), email_verified=True)

    response = _sign_in(google, provider, identity)

    assert response.json()["login"] == owner.login


@pytest.mark.parametrize("google_verified", [True, False])
def test_an_unverified_match_is_never_linked(
    google: TestClient,
    provider: FakeOAuthProvider,
    database: Engine,
    google_verified: bool,
) -> None:
    google.post(
        "/api/v1/auth/register",
        json={"login": "alice", "email": "alice@example.com", "password": PASSWORD, "repeat_password": PASSWORD},
    )
    identity = OAuthIdentity(subject="google-alice", email="alice@example.com", email_verified=google_verified)

    response = _sign_in(google, provider, identity)

    assert response.json()["login"] == "alice2"
    token = response.json()["access_token"]
    me = google.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"}).json()
    assert me["email"] is None
    with database.connect() as connection:
        assert connection.scalar(text("SELECT count(*) FROM users")) == 2


def test_google_does_not_vouch_for_an_unverified_address(google: TestClient, provider: FakeOAuthProvider) -> None:
    identity = OAuthIdentity(subject="google-bob", email="bob@example.com", email_verified=False)

    token = _sign_in(google, provider, identity).json()["access_token"]

    me = google.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"}).json()
    assert (me["email"], me["email_verified"]) == ("bob@example.com", False)


def test_a_passwordless_account_never_signs_in_with_a_password(
    google: TestClient,
    provider: FakeOAuthProvider,
) -> None:
    outbox: InMemoryEmailSender = cast(FastAPI, google.app).state.email_sender
    login = _sign_in(google, provider, ALICE).json()["login"]

    # The dummy hash checked for accounts without a password must not let its own password in.
    for password in ("password-of-nobody", "anything"):
        response = google.post("/api/v1/auth/login", json={"login": login, "password": password})
        assert response.status_code == 401

    google.post("/api/v1/auth/password/forgot", json={"email": "alice@example.com"})
    reset_email = next(message for message in reversed(outbox.sent) if message.to == "alice@example.com")
    google.post(
        "/api/v1/auth/password/reset",
        json={"token": link_token(reset_email.text), "password": PASSWORD, "repeat_password": PASSWORD},
    )
    assert google.post("/api/v1/auth/login", json={"login": login, "password": PASSWORD}).status_code == 200


def test_the_login_code_works_once_and_only_in_the_same_browser(
    test_settings: Settings,
    google: TestClient,
    provider: FakeOAuthProvider,
) -> None:
    started = google.get("/api/v1/auth/google/start")
    provider.identities["google-code"] = ALICE
    callback = google.get(
        "/api/v1/auth/google/callback",
        params={"code": "google-code", "state": _query(started)["state"]},
    )
    code = _query(callback)["code"]

    with TestClient(create_app(test_settings, oauth_provider=provider)) as other_browser:
        stolen = other_browser.post("/api/v1/auth/google/exchange", json={"code": code})
    assert stolen.status_code == 400

    again = google.post("/api/v1/auth/google/exchange", json={"code": code})
    assert again.status_code == 400
    assert again.json() == {"detail": "This sign-in has expired. Start again with “Continue with Google”."}


@pytest.mark.parametrize(
    ("query", "with_state_cookie", "reason"),
    [
        ({"error": "access_denied"}, True, "cancelled"),
        ({"code": "google-code", "state": "forged"}, True, "expired"),
        ({"code": "google-code", "state": "any"}, False, "expired"),
        ({"code": "reused-code", "state": None}, True, "failed"),
    ],
    ids=["cancelled at google", "state mismatch", "no state cookie", "code refused by google"],
)
def test_failed_callbacks_go_back_to_sign_in_with_a_reason(
    google: TestClient,
    provider: FakeOAuthProvider,
    query: dict[str, str | None],
    with_state_cookie: bool,
    reason: str,
) -> None:
    started = google.get("/api/v1/auth/google/start")
    provider.identities["google-code"] = ALICE
    if not with_state_cookie:
        google.cookies.clear()
    params = {name: value if value is not None else _query(started)["state"] for name, value in query.items()}

    response = google.get("/api/v1/auth/google/callback", params=params)

    assert response.status_code == 307
    assert response.headers["location"] == f"{FRONTEND}/login?google_error={reason}"
    assert 'projecthub_google_state=""' in response.headers["set-cookie"]


def test_the_start_redirect_stays_inside_the_app(google: TestClient, provider: FakeOAuthProvider) -> None:
    response = _sign_in(google, provider, ALICE, redirect="https://evil.example.com/")

    assert response.json()["redirect"] == "/"


def test_google_is_off_without_a_client_id(client: TestClient) -> None:
    assert client.get("/api/v1/features").json() == {"ai": False, "google": False}
    assert client.get("/api/v1/auth/google/start", follow_redirects=False).status_code == 404
    assert client.post("/api/v1/auth/google/exchange", json={"code": "x"}).status_code == 404


def test_features_report_google(google: TestClient) -> None:
    assert google.get("/api/v1/features").json()["google"] is True


def test_an_account_without_password_adds_an_email_without_one(
    google: TestClient,
    provider: FakeOAuthProvider,
    database: Engine,
) -> None:
    token = _sign_in(google, provider, ALICE).json()["access_token"]
    with database.begin() as connection:
        connection.execute(text("UPDATE users SET email = NULL, email_verified_at = NULL"))

    response = google.put(
        "/api/v1/auth/me/email",
        headers={"Authorization": f"Bearer {token}"},
        json={"email": "alice.new@example.com"},
    )

    assert response.status_code == 200
    assert response.json()["email"] == "alice.new@example.com"
    assert response.json()["email_verified"] is False
