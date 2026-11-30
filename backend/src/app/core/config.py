import os
from functools import lru_cache
from typing import Literal, Self

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

EXAMPLE_JWT_SECRETS = frozenset(
    {
        "dev-secret-key-change-in-production-at-least-32-bytes",
        "CHANGE_ME_STRONG_PRODUCTION_JWT_SECRET_MIN_32_CHARS",
    }
)
"""Secrets published in the ``.env.*.example`` files; anyone can forge tokens signed with them."""


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=os.getenv("ENV_FILE", ".env.dev"),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    app_env: Literal["dev", "prod"] = Field(default="dev")
    app_name: str = Field(default="ProjectHub API")

    database_url: str = Field(min_length=1)
    database_statement_timeout_ms: int = Field(default=15_000, gt=0, description="Cancel queries running longer")

    jwt_secret: str = Field(min_length=32, description="HS256 key: at least 32 characters (RFC 7518, 3.2)")
    jwt_algorithm: str = Field(default="HS256")
    jwt_expiry_seconds: int = Field(default=3600, gt=0)

    storage_backend: Literal["s3", "memory"] = Field(default="s3")
    s3_bucket: str = Field(default="projecthub-attachments", min_length=1)
    s3_region: str = Field(default="us-east-1", min_length=1)
    s3_endpoint_url: str | None = Field(default=None, description="Custom S3 endpoint; unset for AWS S3")
    aws_access_key_id: str | None = Field(default="test")
    aws_secret_access_key: str | None = Field(default="test")

    max_file_size_bytes: int = Field(default=10 * 1024 * 1024, gt=0)

    version_snapshot_interval_seconds: int = Field(default=600, gt=0)

    public_share_requests_per_minute: int = Field(
        default=120,
        gt=0,
        description="Requests one client IP may send to the public share endpoints per minute",
    )

    cors_origins: list[str] = Field(default_factory=list, description="Browser origins allowed to call the API")

    @model_validator(mode="after")
    def reject_example_secret_in_production(self) -> Self:
        if self.app_env == "prod" and self.jwt_secret in EXAMPLE_JWT_SECRETS:
            raise ValueError("JWT_SECRET must be a private value in production, not the example one")
        return self


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
