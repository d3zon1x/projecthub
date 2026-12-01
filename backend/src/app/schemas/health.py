from typing import Literal

from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"


class StatusResponse(BaseModel):
    status: Literal["ok", "unavailable"]
    database: Literal["ok", "down"]
    database_latency_ms: float | None = Field(description="Round trip of a ping; null when the database is down")
