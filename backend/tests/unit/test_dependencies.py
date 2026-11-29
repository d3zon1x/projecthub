from typing import Annotated

from fastapi import Depends
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.dependencies import CurrentUser, get_storage
from app.main import create_app
from app.storage.base import StorageBackend
from app.storage.memory import InMemoryStorage


def test_lifespan_provides_configured_storage(settings: Settings) -> None:
    app = create_app(settings)
    captured: list[StorageBackend] = []

    @app.get("/_test/storage")
    def _storage(storage: Annotated[StorageBackend, Depends(get_storage)]) -> None:
        captured.append(storage)

    with TestClient(app) as client:
        client.get("/_test/storage")
        client.get("/_test/storage")

    assert isinstance(captured[0], InMemoryStorage)
    assert captured[0] is captured[1]


def test_current_user_rejects_missing_or_invalid_token(settings: Settings) -> None:
    app = create_app(settings)

    @app.get("/_test/me")
    def _me(current_user: CurrentUser) -> int:
        return current_user.id

    with TestClient(app) as client:
        missing = client.get("/_test/me")
        invalid = client.get("/_test/me", headers={"Authorization": "Bearer not-a-jwt"})

    assert missing.status_code == 401
    assert missing.json() == {"detail": "Missing or invalid Authorization header"}
    assert invalid.status_code == 401
    assert invalid.json() == {"detail": "Invalid or expired access token"}
