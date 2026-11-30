import os
import uuid
from collections.abc import Iterator
from pathlib import Path
from typing import cast

import pytest
from alembic import command
from alembic.config import Config
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine, make_url, text

from app.core.config import Settings
from app.core.database import Base
from app.email.memory import InMemoryEmailSender
from app.main import create_app
from tests.environment import clear_settings_variables
from tests.integration.helpers import PASSWORD, RegisteredUser, RegisterUser, create_project, link_token

BACKEND_DIR = Path(__file__).resolve().parents[2]
TEST_DATABASE_URL = os.environ.get(
    "TEST_DATABASE_URL",
    "postgresql+psycopg://projecthub:projecthub@localhost:5432/projecthub_test",
)


def _create_database_if_missing(url: str) -> None:
    database_url = make_url(url)
    admin_engine = create_engine(database_url.set(database="postgres"), isolation_level="AUTOCOMMIT")
    try:
        with admin_engine.connect() as connection:
            exists = connection.scalar(
                text("SELECT 1 FROM pg_database WHERE datname = :name"),
                {"name": database_url.database},
            )
            if not exists:
                connection.execute(text(f'CREATE DATABASE "{database_url.database}"'))
    finally:
        admin_engine.dispose()


@pytest.fixture(scope="session")
def test_settings() -> Iterator[Settings]:
    """Settings for the whole run, built without any variables exported in the developer's shell."""
    with pytest.MonkeyPatch.context() as monkeypatch:
        clear_settings_variables(monkeypatch)
        yield Settings(
            _env_file=None,
            database_url=TEST_DATABASE_URL,
            jwt_secret="integration-tests-jwt-secret-0123456789abcdef",
            storage_backend="memory",
            email_backend="memory",
        )


@pytest.fixture(scope="session", autouse=True)
def database(test_settings: Settings) -> Iterator[Engine]:
    """Separate database for integration tests, migrated to the latest revision once per run."""
    _create_database_if_missing(test_settings.database_url)
    alembic_config = Config()  # no ini file, so Alembic leaves the test run's logging configuration alone
    alembic_config.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    alembic_config.set_main_option("sqlalchemy.url", test_settings.database_url)
    command.upgrade(alembic_config, "head")

    engine = create_engine(test_settings.database_url)
    yield engine
    engine.dispose()


@pytest.fixture(autouse=True)
def clean_tables(database: Engine) -> Iterator[None]:
    """Empty every table after each test so tests never see each other's data."""
    yield
    table_names = ", ".join(table.name for table in Base.metadata.sorted_tables)
    with database.begin() as connection:
        connection.execute(text(f"TRUNCATE {table_names} RESTART IDENTITY CASCADE"))


@pytest.fixture
def client(test_settings: Settings) -> Iterator[TestClient]:
    with TestClient(create_app(test_settings)) as test_client:
        yield test_client


@pytest.fixture
def outbox(client: TestClient) -> InMemoryEmailSender:
    """Emails the app sent; background tasks have run by the time a test client request returns."""
    sender: InMemoryEmailSender = cast(FastAPI, client.app).state.email_sender
    return sender


@pytest.fixture
def register_user(client: TestClient, outbox: InMemoryEmailSender) -> RegisterUser:
    """Register a user with a unique login built from ``prefix``, verify its email, return its auth headers."""

    def register(prefix: str) -> RegisteredUser:
        login = f"{prefix}_{uuid.uuid4().hex[:8]}"
        email = f"{login}@example.com"
        registered = client.post(
            "/api/v1/auth/register",
            json={"login": login, "email": email, "password": PASSWORD, "repeat_password": PASSWORD},
        )
        assert registered.status_code == 201

        verification = next(message for message in reversed(outbox.sent) if message.to == email)
        verified = client.post("/api/v1/auth/verify-email", json={"token": link_token(verification.text)})
        assert verified.status_code == 200

        logged_in = client.post("/api/v1/auth/login", json={"login": login, "password": PASSWORD})
        assert logged_in.status_code == 200
        token = logged_in.json()["access_token"]
        return RegisteredUser(login=login, email=email, headers={"Authorization": f"Bearer {token}"})

    return register


@pytest.fixture
def owner(register_user: RegisterUser) -> RegisteredUser:
    return register_user("owner")


@pytest.fixture
def project_id(client: TestClient, owner: RegisteredUser) -> int:
    return create_project(client, owner)


@pytest.fixture
def participant(
    client: TestClient,
    register_user: RegisterUser,
    owner: RegisteredUser,
    project_id: int,
) -> RegisteredUser:
    member = register_user("part")
    response = client.post(
        f"/api/v1/projects/{project_id}/members",
        headers=owner.headers,
        json={"login": member.login},
    )
    assert response.status_code == 201
    return member
