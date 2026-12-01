from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from typing import cast

import httpx
from fastapi import APIRouter, FastAPI, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import DataError

from app.api.ai import router as ai_router
from app.api.attachments import router as attachments_router
from app.api.auth import router as auth_router
from app.api.features import router as features_router
from app.api.google import router as google_router
from app.api.health import router as health_router
from app.api.health import status_router as health_status_router
from app.api.invitations import router as invitations_router
from app.api.markdown import router as markdown_router
from app.api.page_versions import router as page_versions_router
from app.api.pages import router as pages_router
from app.api.pdf import router as pdf_router
from app.api.projects import router as projects_router
from app.api.public_shares import router as public_shares_router
from app.api.shares import router as shares_router
from app.core.config import Settings, get_settings
from app.core.database import DatabaseManager
from app.core.exceptions import (
    AuthenticationError,
    ConflictError,
    DomainError,
    ExternalServiceError,
    NotFoundError,
    PayloadTooLargeError,
    PermissionDeniedError,
    TooManyRequestsError,
    UnsupportedMediaTypeError,
    ValidationError,
)
from app.core.logging import configure_logging
from app.core.rate_limit import RateLimiter
from app.core.request_logging import RequestLoggingMiddleware
from app.email.base import EmailSender
from app.email.memory import InMemoryEmailSender
from app.email.smtp import SmtpEmailSender
from app.llm.base import LLMClient
from app.llm.openai_compatible import OpenAICompatibleClient
from app.oauth.base import OAuthProvider
from app.oauth.google import GoogleOAuthProvider
from app.storage.base import StorageBackend
from app.storage.memory import InMemoryStorage
from app.storage.s3 import S3Storage

API_V1_PREFIX = "/api/v1"
PUBLIC_PREFIX = f"{API_V1_PREFIX}/public/"

ERROR_STATUS_CODES: dict[type[DomainError], int] = {
    ValidationError: status.HTTP_400_BAD_REQUEST,
    AuthenticationError: status.HTTP_401_UNAUTHORIZED,
    PermissionDeniedError: status.HTTP_403_FORBIDDEN,
    NotFoundError: status.HTTP_404_NOT_FOUND,
    ConflictError: status.HTTP_409_CONFLICT,
    PayloadTooLargeError: status.HTTP_413_CONTENT_TOO_LARGE,
    UnsupportedMediaTypeError: status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
    TooManyRequestsError: status.HTTP_429_TOO_MANY_REQUESTS,
    ExternalServiceError: status.HTTP_503_SERVICE_UNAVAILABLE,
}

ExceptionHandler = Callable[[Request, Exception], Awaitable[JSONResponse]]


def create_storage(settings: Settings) -> StorageBackend:
    if settings.storage_backend == "memory":
        return InMemoryStorage()
    return S3Storage(settings)


def create_email_sender(settings: Settings) -> EmailSender:
    if settings.email_backend == "memory":
        return InMemoryEmailSender()
    return SmtpEmailSender(settings)


def _domain_error_handler(status_code: int) -> ExceptionHandler:
    async def handle(_: Request, exc: Exception) -> JSONResponse:
        error = cast(DomainError, exc)  # registered only for DomainError subclasses
        return JSONResponse(
            status_code=status_code,
            content={"detail": error.detail, **error.extra},
            headers=error.headers,
        )

    return handle


async def _data_error_handler(_: Request, __: Exception) -> JSONResponse:
    """Safety net: a value PostgreSQL rejects (out of range, invalid text) is the client's fault, not a 500."""
    return JSONResponse(status_code=status.HTTP_400_BAD_REQUEST, content={"detail": "Invalid input value"})


async def _keep_public_responses_out_of_search(
    request: Request,
    call_next: Callable[[Request], Awaitable[Response]],
) -> Response:
    """Shared pages are meant for people with the link, not for search engines (errors included)."""
    response = await call_next(request)
    if request.url.path.startswith(PUBLIC_PREFIX):
        response.headers["X-Robots-Tag"] = "noindex"
    return response


def _register_exception_handlers(app: FastAPI) -> None:
    """Translate domain errors to HTTP responses; subclasses are matched through their base class."""
    for error_type, status_code in ERROR_STATUS_CODES.items():
        app.add_exception_handler(error_type, _domain_error_handler(status_code))
    app.add_exception_handler(DataError, _data_error_handler)


def _build_api_router() -> APIRouter:
    api_router = APIRouter(prefix=API_V1_PREFIX)
    api_router.include_router(health_status_router)
    api_router.include_router(auth_router)
    api_router.include_router(google_router)
    api_router.include_router(features_router)
    api_router.include_router(projects_router)
    api_router.include_router(invitations_router)
    api_router.include_router(markdown_router)
    api_router.include_router(pages_router)
    api_router.include_router(page_versions_router)
    api_router.include_router(attachments_router)
    api_router.include_router(shares_router)
    api_router.include_router(public_shares_router)
    api_router.include_router(pdf_router)
    api_router.include_router(ai_router)
    return api_router


def create_app(
    settings: Settings | None = None,
    *,
    llm_client: LLMClient | None = None,
    oauth_provider: OAuthProvider | None = None,
) -> FastAPI:
    """Build the app. ``llm_client`` and ``oauth_provider`` replace the real external services (tests);
    without them, AI needs ``LLM_API_KEY`` and Google sign-in needs ``GOOGLE_CLIENT_ID``."""
    resolved_settings = settings or get_settings()
    configure_logging(level=resolved_settings.log_level, log_format=resolved_settings.log_format)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        db_manager = DatabaseManager.from_settings(resolved_settings)
        app.state.db_manager = db_manager
        app.state.storage = create_storage(resolved_settings)
        provider = None
        if llm_client is None and resolved_settings.llm_api_key is not None and resolved_settings.llm_model:
            provider = OpenAICompatibleClient.create(
                base_url=resolved_settings.llm_base_url,
                api_key=resolved_settings.llm_api_key.get_secret_value(),
                model=resolved_settings.llm_model,
            )
            app.state.llm_client = provider
        google_http = None
        if oauth_provider is None and resolved_settings.google_client_id and resolved_settings.google_client_secret:
            google_http = httpx.Client(timeout=httpx.Timeout(10.0))
            app.state.oauth_provider = GoogleOAuthProvider(
                client_id=resolved_settings.google_client_id,
                client_secret=resolved_settings.google_client_secret.get_secret_value(),
                http=google_http,
            )
        try:
            yield
        finally:
            if provider is not None:
                await provider.close()
            if google_http is not None:
                google_http.close()
            db_manager.close()

    app = FastAPI(title=resolved_settings.app_name, version="0.1.0", lifespan=lifespan)
    app.state.settings = resolved_settings
    app.state.llm_client = llm_client
    app.state.oauth_provider = oauth_provider
    app.state.email_sender = create_email_sender(resolved_settings)
    app.state.pdf_export_limiter = RateLimiter(limit=resolved_settings.pdf_exports_per_minute, window_seconds=60)
    app.state.account_email_limiter = RateLimiter(
        limit=resolved_settings.account_emails_per_quarter_hour,
        window_seconds=15 * 60,
    )
    app.state.ai_rate_limiter = RateLimiter(limit=resolved_settings.ai_requests_per_minute, window_seconds=60)
    app.state.public_share_rate_limiter = RateLimiter(
        limit=resolved_settings.public_share_requests_per_minute,
        window_seconds=60,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=resolved_settings.cors_origins,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.middleware("http")(_keep_public_responses_out_of_search)
    # Added last, so it is the outermost: it times everything and every response gets X-Request-ID.
    app.add_middleware(RequestLoggingMiddleware)
    _register_exception_handlers(app)
    app.include_router(health_router)
    app.include_router(_build_api_router())
    return app
