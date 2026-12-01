import os
from functools import lru_cache
from typing import Literal, Self

from pydantic import Field, SecretStr, ValidationInfo, field_validator, model_validator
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

    pdf_exports_per_minute: int = Field(default=10, gt=0, description="PDF exports one user or client may run a minute")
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

    product_name: str = Field(default="ProjectHub", description="Name used in emails")
    frontend_base_url: str = Field(
        default="http://localhost:5173",
        description="Where the web app runs; links in emails point here",
    )
    email_backend: Literal["smtp", "memory"] = Field(default="smtp")
    email_from: str = Field(default="ProjectHub <no-reply@example.com>", min_length=3)
    smtp_host: str = Field(default="localhost", description="Mailpit in development")
    smtp_port: int = Field(default=1025, gt=0, le=65535)
    smtp_username: str | None = Field(default=None)
    smtp_password: SecretStr | None = Field(default=None)
    smtp_security: Literal["none", "starttls", "ssl"] = Field(default="none")
    smtp_timeout_seconds: int = Field(default=10, gt=0)
    account_emails_per_quarter_hour: int = Field(
        default=3,
        gt=0,
        description="Verification or reset emails one user or address can ask for in 15 minutes",
    )

    google_client_id: str | None = Field(default=None, description="OAuth client id; unset hides Google sign-in")
    google_client_secret: SecretStr | None = Field(default=None)
    google_redirect_uri: str | None = Field(
        default=None,
        description="Defaults to FRONTEND_BASE_URL + /api/v1/auth/google/callback (the API behind the web app)",
    )

    cors_origins: list[str] = Field(default_factory=list, description="Browser origins allowed to call the API")

    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = Field(default="INFO")
    log_format: Literal["json", "text"] = Field(default="text", description="json for containers, text for a terminal")
    log_sql: bool = Field(default=False, description="Log every SQL statement (placeholders only, never values)")

    @field_validator(
        "llm_api_key",
        "llm_model",
        "smtp_username",
        "smtp_password",
        "google_client_id",
        "google_client_secret",
        "google_redirect_uri",
        mode="before",
    )
    @classmethod
    def empty_means_unset(cls, value: object) -> object:
        """``LLM_API_KEY=`` in an env file means "no key", not an empty key."""
        return None if value == "" else value

    @field_validator("log_level", "log_format", mode="before")
    @classmethod
    def normalise_case(cls, value: object, info: ValidationInfo) -> object:
        """``LOG_LEVEL=info`` and ``LOG_FORMAT=JSON`` mean the same as the canonical spelling."""
        if not isinstance(value, str):
            return value
        return value.upper() if info.field_name == "log_level" else value.lower()

    @model_validator(mode="after")
    def require_model_with_api_key(self) -> Self:
        if self.llm_api_key is not None and not self.llm_model:
            raise ValueError("LLM_MODEL must be set when LLM_API_KEY is set")
        return self

    @model_validator(mode="after")
    def require_google_secret_with_client_id(self) -> Self:
        if self.google_client_id is not None and self.google_client_secret is None:
            raise ValueError("GOOGLE_CLIENT_SECRET must be set when GOOGLE_CLIENT_ID is set")
        return self

    @property
    def google_callback_url(self) -> str:
        """The redirect URI sent to Google; it must be registered in the Google Cloud console as is."""
        return self.google_redirect_uri or f"{self.frontend_base_url.rstrip('/')}/api/v1/auth/google/callback"

    @model_validator(mode="after")
    def reject_example_secret_in_production(self) -> Self:
        if self.app_env == "prod" and self.jwt_secret in EXAMPLE_JWT_SECRETS:
            raise ValueError("JWT_SECRET must be a private value in production, not the example one")
        return self


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
