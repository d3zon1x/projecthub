import pytest
from fastapi.testclient import TestClient
from sqlalchemy import inspect

from app.core.config import Settings
from app.core.database import DatabaseManager
from app.main import create_app
from app.models.page import Page
from app.models.page_version import PageVersion
from app.models.project import Project, ProjectMember
from app.models.user import User

pytestmark = pytest.mark.integration


def test_ready_against_real_postgresql(client: TestClient) -> None:
    response = client.get("/ready")

    assert response.status_code == 200
    assert response.json() == {"status": "ready", "database": "ok"}


def test_ready_returns_503_when_postgresql_unreachable(test_settings: Settings) -> None:
    bad_settings = test_settings.model_copy(
        update={
            "database_url": "postgresql+psycopg://projecthub:projecthub@127.0.0.1:59999/projecthub?connect_timeout=1"
        },
    )
    with TestClient(create_app(bad_settings)) as client:
        response = client.get("/ready")

    assert response.status_code == 503
    assert response.json() == {"status": "unavailable", "database": "unavailable"}


def test_migrations_created_all_tables(test_settings: Settings) -> None:
    db_manager = DatabaseManager.from_settings(test_settings)
    try:
        existing_tables = set(inspect(db_manager.engine).get_table_names())
    finally:
        db_manager.close()

    expected_tables = {
        User.__tablename__,
        Project.__tablename__,
        ProjectMember.__tablename__,
        Page.__tablename__,
        PageVersion.__tablename__,
    }
    assert expected_tables <= existing_tables
