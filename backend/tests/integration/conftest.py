import uuid
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import create_app
from tests.integration.helpers import PASSWORD, RegisteredUser, RegisterUser, create_project


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(create_app(get_settings())) as test_client:
        yield test_client


@pytest.fixture
def register_user(client: TestClient) -> RegisterUser:
    """Register a user with a unique login built from ``prefix`` and return its auth headers."""

    def register(prefix: str) -> RegisteredUser:
        login = f"{prefix}_{uuid.uuid4().hex[:8]}"
        registered = client.post(
            "/api/v1/auth/register",
            json={"login": login, "password": PASSWORD, "repeat_password": PASSWORD},
        )
        assert registered.status_code == 201

        logged_in = client.post("/api/v1/auth/login", json={"login": login, "password": PASSWORD})
        assert logged_in.status_code == 200
        token = logged_in.json()["access_token"]
        return RegisteredUser(login=login, headers={"Authorization": f"Bearer {token}"})

    return register


@pytest.fixture
def owner(register_user: RegisterUser) -> RegisteredUser:
    return register_user("owner")


@pytest.fixture
def project_id(client: TestClient, owner: RegisteredUser) -> int:
    return create_project(client, owner)
