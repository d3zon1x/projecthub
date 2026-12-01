from collections.abc import Callable
from typing import Annotated

from fastapi import APIRouter, Depends, Request, status
from fastapi.responses import JSONResponse

from app.core.database import DatabaseManager
from app.schemas.health import HealthResponse, StatusResponse

DbPinger = Callable[[], float | None]

router = APIRouter(tags=["health"])
"""Liveness at the root, for the container health check: the process answers."""

status_router = APIRouter(tags=["health"])
"""Status under ``/api/v1``: the app and a database ping."""


def get_db_pinger(request: Request) -> DbPinger:
    db_manager: DatabaseManager = request.app.state.db_manager
    return db_manager.ping


@router.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse()


@status_router.get(
    "/health",
    response_model=StatusResponse,
    responses={status.HTTP_503_SERVICE_UNAVAILABLE: {"model": StatusResponse}},
)
def app_status(ping_db: Annotated[DbPinger, Depends(get_db_pinger)]) -> JSONResponse:
    """The app is up; 503 with ``database: down`` when the database cannot be reached."""
    latency_ms = ping_db()
    if latency_ms is None:
        payload = StatusResponse(status="unavailable", database="down", database_latency_ms=None)
        return JSONResponse(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, content=payload.model_dump())
    payload = StatusResponse(status="ok", database="ok", database_latency_ms=latency_ms)
    return JSONResponse(status_code=status.HTTP_200_OK, content=payload.model_dump())
