from http import HTTPStatus
from typing import Any

from pydantic import BaseModel


class ErrorResponse(BaseModel):
    detail: str


class RevisionConflictResponse(ErrorResponse):
    current_revision: int


def error_responses(*status_codes: int) -> dict[int | str, dict[str, Any]]:
    """Build the ``responses=`` mapping that documents an endpoint's error codes in OpenAPI."""
    return {code: {"model": ErrorResponse, "description": HTTPStatus(code).phrase} for code in status_codes}


REVISION_CONFLICT_RESPONSE: dict[int | str, dict[str, Any]] = {
    HTTPStatus.CONFLICT.value: {
        "model": RevisionConflictResponse,
        "description": "The resource was changed after base_revision was read",
    },
}
