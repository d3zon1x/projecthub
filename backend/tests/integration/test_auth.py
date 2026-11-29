import uuid

import pytest
from fastapi.testclient import TestClient

from tests.integration.helpers import PASSWORD

pytestmark = pytest.mark.integration


def test_register_login_and_access_protected_endpoint(client: TestClient) -> None:
    login = f"user_{uuid.uuid4().hex[:10]}"
    credentials = {"login": login, "password": PASSWORD, "repeat_password": PASSWORD}

    registered = client.post("/api/v1/auth/register", json=credentials)
    assert registered.status_code == 201
    body = registered.json()
    assert body["login"] == login
    assert isinstance(body["id"], int)

    duplicate = client.post("/api/v1/auth/register", json=credentials)
    assert duplicate.status_code == 409
    assert duplicate.json() == {"detail": "User with this login already exists"}

    mismatch = client.post(
        "/api/v1/auth/register",
        json={"login": f"other_{uuid.uuid4().hex[:8]}", "password": PASSWORD, "repeat_password": "Mismatch123!"},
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

    unauthenticated = client.get("/api/v1/projects")
    assert unauthenticated.status_code == 401

    authenticated = client.get(
        "/api/v1/projects",
        headers={"Authorization": f"Bearer {token_data['access_token']}"},
    )
    assert authenticated.status_code == 200
    assert authenticated.json() == []
