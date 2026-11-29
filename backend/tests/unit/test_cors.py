from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app

FRONTEND_ORIGIN = "http://localhost:5173"


def _preflight(settings: Settings, origin: str) -> tuple[int, str | None]:
    client = TestClient(create_app(settings.model_copy(update={"cors_origins": [FRONTEND_ORIGIN]})))
    response = client.options(
        "/api/v1/projects",
        headers={"Origin": origin, "Access-Control-Request-Method": "GET"},
    )
    return response.status_code, response.headers.get("access-control-allow-origin")


def test_preflight_from_configured_origin_is_allowed(settings: Settings) -> None:
    assert _preflight(settings, FRONTEND_ORIGIN) == (200, FRONTEND_ORIGIN)


def test_preflight_from_other_origin_is_not_allowed(settings: Settings) -> None:
    status_code, allowed_origin = _preflight(settings, "https://evil.example")

    assert status_code == 400
    assert allowed_origin is None
