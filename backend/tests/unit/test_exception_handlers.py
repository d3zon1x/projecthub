import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import DataError

from app.core.config import Settings
from app.core.exceptions import (
    AuthenticationError,
    ConflictError,
    DomainError,
    NotFoundError,
    PermissionDeniedError,
    StaleRevisionError,
    ValidationError,
)
from app.main import create_app
from app.storage.base import StorageObjectNotFoundError


@pytest.mark.parametrize(
    ("error", "expected_status"),
    [
        (ValidationError("Invalid input"), 400),
        (AuthenticationError("Not authenticated"), 401),
        (PermissionDeniedError("Forbidden"), 403),
        (NotFoundError("Missing"), 404),
        (StorageObjectNotFoundError("Object not found in storage"), 404),
        (ConflictError("Already exists"), 409),
        (StaleRevisionError(current_revision=5), 409),
    ],
)
def test_domain_errors_are_mapped_to_http_responses(
    settings: Settings,
    error: DomainError,
    expected_status: int,
) -> None:
    app = create_app(settings)

    @app.get("/_test/error")
    def _raise_error() -> None:
        raise error

    response = TestClient(app).get("/_test/error")

    assert response.status_code == expected_status
    assert response.json() == {"detail": error.detail, **error.extra}


def test_openapi_documents_error_responses(settings: Settings) -> None:
    schema = create_app(settings).openapi()

    delete_responses = schema["paths"]["/api/v1/projects/{project_id}"]["delete"]["responses"]

    assert {"204", "401", "403", "404"} <= delete_responses.keys()
    assert delete_responses["403"]["content"]["application/json"]["schema"] == {
        "$ref": "#/components/schemas/ErrorResponse"
    }


def test_database_data_errors_are_reported_as_bad_request(settings: Settings) -> None:
    app = create_app(settings)

    @app.get("/_test/data-error")
    def _raise_data_error() -> None:
        raise DataError("SELECT 1", {}, Exception("value out of range"))

    response = TestClient(app).get("/_test/data-error")

    assert response.status_code == 400
    assert response.json() == {"detail": "Invalid input value"}
