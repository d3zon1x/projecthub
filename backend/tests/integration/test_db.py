import pytest
from fastapi.testclient import TestClient
from sqlalchemy import inspect

from app.core.config import Settings
from app.core.database import DatabaseManager
from app.models.page import Page
from app.models.page_version import PageVersion
from app.models.project import Project, ProjectMember
from app.models.user import User

pytestmark = pytest.mark.integration


def test_status_pings_real_postgresql(client: TestClient) -> None:
    response = client.get("/api/v1/health")

    assert response.status_code == 200
    body = response.json()
    assert (body["status"], body["database"]) == ("ok", "ok")
    assert isinstance(body["database_latency_ms"], float)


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
