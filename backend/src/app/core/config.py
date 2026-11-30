import os
from functools import lru_cache
from typing import Literal, Self

from pydantic import Field, SecretStr, field_validator, model_validator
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

    llm_api_key: SecretStr | None = Field(default=None, description="API key of the LLM provider; unset disables AI")
    llm_base_url: str = Field(
        default="https://generativelanguage.googleapis.com/v1beta/openai/",
        description="Base URL of an OpenAI-compatible chat completions API (Gemini by default)",
    )
    llm_model: str | None = Field(default=None, description="Model name; required when LLM_API_KEY is set")
    ai_requests_per_minute: int = Field(default=10, gt=0, description="AI requests one user may send per minute")
    ai_max_input_chars: int = Field(default=20_000, gt=0, description="Longest text sent to the AI assistant")
    ai_timeout_seconds: int = Field(
        default=60,
        gt=0,
        description="Time limit for one AI request; keep it below the proxy's read timeout (90 s in nginx.conf)",
    )

    cors_origins: list[str] = Field(default_factory=list, description="Browser origins allowed to call the API")

    @field_validator("llm_api_key", "llm_model", mode="before")
    @classmethod
    def empty_means_unset(cls, value: object) -> object:
        """``LLM_API_KEY=`` in an env file means "no key", not an empty key."""
        return None if value == "" else value

    @model_validator(mode="after")
    def require_model_with_api_key(self) -> Self:
        if self.llm_api_key is not None and not self.llm_model:
            raise ValueError("LLM_MODEL must be set when LLM_API_KEY is set")
        return self

    @model_validator(mode="after")
    def reject_example_secret_in_production(self) -> Self:
        if self.app_env == "prod" and self.jwt_secret in EXAMPLE_JWT_SECRETS:
            raise ValueError("JWT_SECRET must be a private value in production, not the example one")
        return self


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
