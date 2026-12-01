from fastapi.testclient import TestClient

from app.api.health import get_db_pinger
from app.core.config import Settings
from app.main import create_app
from tests.log_capture import captured_logs


def test_health_returns_ok(settings: Settings) -> None:
    client = TestClient(create_app(settings))

    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_status_reports_the_database_latency(settings: Settings) -> None:
    app = create_app(settings)
    app.dependency_overrides[get_db_pinger] = lambda: lambda: 1.7
    client = TestClient(app)

    response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok", "database_latency_ms": 1.7}


def test_status_is_503_when_the_database_cannot_be_reached(settings: Settings) -> None:
    unreachable = settings.model_copy(
        update={"database_url": "postgresql+psycopg://health:health-db-password@127.0.0.1:1/missing"},
    )
    app = create_app(unreachable)
    with TestClient(app) as client, captured_logs() as logs:
        response = client.get("/api/v1/health")

    assert response.status_code == 503
    assert response.json() == {"status": "unavailable", "database": "down", "database_latency_ms": None}
    assert "health-db-password" not in response.text
    assert "health-db-password" not in logs.text
