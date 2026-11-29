from collections.abc import Callable
from typing import Annotated

from fastapi import APIRouter, Depends, Request, status
from fastapi.responses import JSONResponse

from app.core.database import DatabaseManager
from app.schemas.health import HealthResponse, ReadinessResponse

DbChecker = Callable[[], bool]

router = APIRouter(tags=["health"])


def get_db_checker(request: Request) -> DbChecker:
    db_manager: DatabaseManager = request.app.state.db_manager
    return db_manager.check_connection


@router.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse()


@router.get(
    "/ready",
    response_model=ReadinessResponse,
    responses={status.HTTP_503_SERVICE_UNAVAILABLE: {"model": ReadinessResponse}},
)
def ready(check_db: Annotated[DbChecker, Depends(get_db_checker)]) -> JSONResponse:
    if check_db():
        payload = ReadinessResponse(status="ready", database="ok")
        return JSONResponse(status_code=status.HTTP_200_OK, content=payload.model_dump())

    payload = ReadinessResponse(status="unavailable", database="unavailable")
    return JSONResponse(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, content=payload.model_dump())
