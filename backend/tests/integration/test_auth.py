import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from tests.integration.helpers import PASSWORD, RegisteredUser

pytestmark = pytest.mark.integration


def test_register_login_and_access_protected_endpoint(client: TestClient) -> None:
    login = f"user_{uuid.uuid4().hex[:10]}"
    credentials = {"login": login, "email": f"{login}@example.com", "password": PASSWORD, "repeat_password": PASSWORD}

    registered = client.post("/api/v1/auth/register", json=credentials)
    assert registered.status_code == 201
    body = registered.json()
    assert body["login"] == login
    assert isinstance(body["id"], int)

    duplicate = client.post("/api/v1/auth/register", json={**credentials, "email": f"other.{login}@example.com"})
    assert duplicate.status_code == 409
    assert duplicate.json() == {"detail": "User with this login already exists", "field": "login"}

    mismatch = client.post(
        "/api/v1/auth/register",
        json={
            "login": f"other_{uuid.uuid4().hex[:8]}",
            "email": "mismatch@example.com",
            "password": PASSWORD,
            "repeat_password": "Mismatch123!",
        },
    )
    assert mismatch.status_code == 400
    assert mismatch.json() == {"detail": "Passwords do not match"}

    bad_login = client.post("/api/v1/auth/login", json={"login": login, "password": "WrongPassword!"})
    assert bad_login.status_code == 401
    assert bad_login.json() == {"detail": "Invalid login or password"}

    logged_in = client.post("/api/v1/auth/login", json={"login": login, "password": PASSWORD})
    assert logged_in.status_code == 200
    token_data = logged_in.json()
    assert token_data["token_type"] == "bearer"
    assert token_data["expires_in"] == 3600
    assert token_data["login"] == login

    unauthenticated = client.get("/api/v1/projects")
    assert unauthenticated.status_code == 401

    authenticated = client.get(
        "/api/v1/projects",
        headers={"Authorization": f"Bearer {token_data['access_token']}"},
    )
    assert authenticated.status_code == 200
    assert authenticated.json() == []


def test_token_of_deleted_user_is_rejected(client: TestClient, owner: RegisteredUser, database: Engine) -> None:
    with database.begin() as connection:
        connection.execute(text("DELETE FROM users WHERE login = :login"), {"login": owner.login})

    response = client.get("/api/v1/projects", headers=owner.headers)

    assert response.status_code == 401
    assert response.json() == {"detail": "Authenticated user no longer exists"}


@pytest.mark.parametrize(
    ("login", "password"),
    [
        ("ab", PASSWORD),
        ("has space", PASSWORD),
        ("valid_login", "short7!"),
        ("valid_login", "x" * 129),
    ],
    ids=["login-too-short", "login-bad-characters", "password-too-short", "password-too-long"],
)
def test_register_validates_login_and_password(client: TestClient, login: str, password: str) -> None:
    response = client.post(
        "/api/v1/auth/register",
        json={"login": login, "email": "valid@example.com", "password": password, "repeat_password": password},
    )

    assert response.status_code == 422
