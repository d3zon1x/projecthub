"""Sign in with Google. The browser goes ``/start`` → Google → ``/callback`` → the web app, which trades the
one-time code for an access token with ``/exchange``; the access token never appears in a URL."""

import logging
from typing import Annotated
from urllib.parse import urlencode

from fastapi import APIRouter, Cookie, Depends, Query, Request, Response, status
from fastapi.responses import RedirectResponse

from app.core.config import Settings
from app.core.dependencies import SessionDep, SettingsDep
from app.core.exceptions import NotFoundError
from app.core.openapi import error_responses
from app.oauth.base import OAuthProvider
from app.repositories.oauth import LoginCodeRepository, OAuthIdentityRepository
from app.repositories.user import UserRepository
from app.schemas.auth import GoogleSignInResponse, LoginCodeRequest
from app.services.google_sign_in import GoogleSignInFailed, GoogleSignInService

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth/google", tags=["auth"])

COOKIE_PATH = "/api/v1/auth/google"
STATE_COOKIE = "projecthub_google_state"
BROWSER_COOKIE = "projecthub_google_browser"


def get_oauth_provider(request: Request) -> OAuthProvider:
    provider: OAuthProvider | None = request.app.state.oauth_provider
    if provider is None:
        raise NotFoundError("Sign-in with Google is not enabled")
    return provider


def get_google_sign_in(
    session: SessionDep,
    settings: SettingsDep,
    provider: Annotated[OAuthProvider, Depends(get_oauth_provider)],
) -> GoogleSignInService:
    return GoogleSignInService(
        session=session,
        provider=provider,
        users=UserRepository(session),
        identities=OAuthIdentityRepository(session),
        login_codes=LoginCodeRepository(session),
        settings=settings,
    )


GoogleSignInDep = Annotated[GoogleSignInService, Depends(get_google_sign_in)]


def _set_cookie(response: Response, settings: Settings, name: str, value: str, max_age: int) -> None:
    """HttpOnly and limited to these endpoints; Lax so it comes back with Google's top-level redirect."""
    response.set_cookie(
        name,
        value,
        max_age=max_age,
        path=COOKIE_PATH,
        httponly=True,
        samesite="lax",
        secure=settings.frontend_base_url.startswith("https://"),
    )


def _frontend(settings: Settings, path: str, **query: str) -> str:
    return f"{settings.frontend_base_url.rstrip('/')}{path}?{urlencode(query)}"


@router.get(
    "/start",
    status_code=status.HTTP_302_FOUND,
    response_class=RedirectResponse,
    responses=error_responses(status.HTTP_404_NOT_FOUND),
)
def start_google_sign_in(
    service: GoogleSignInDep,
    settings: SettingsDep,
    redirect: Annotated[str | None, Query(max_length=500, description="Page to continue at afterwards")] = None,
) -> RedirectResponse:
    """Send the browser to Google; state, nonce and the PKCE verifier wait in a signed cookie."""
    started = service.start(redirect=redirect)
    response = RedirectResponse(started.authorization_url, status_code=status.HTTP_302_FOUND)
    _set_cookie(response, settings, STATE_COOKIE, started.state_cookie, max_age=10 * 60)
    return response


@router.get(
    "/callback",
    status_code=status.HTTP_302_FOUND,
    response_class=RedirectResponse,
    responses=error_responses(status.HTTP_404_NOT_FOUND),
)
def finish_google_sign_in(
    service: GoogleSignInDep,
    settings: SettingsDep,
    code: Annotated[str | None, Query(max_length=2048)] = None,
    state: Annotated[str | None, Query(max_length=256)] = None,
    error: Annotated[str | None, Query(max_length=256)] = None,
    state_cookie: Annotated[str | None, Cookie(alias=STATE_COOKIE)] = None,
) -> RedirectResponse:
    """Google sends the browser here. It continues to the web app with a one-time code, or to the sign-in
    page with a short reason (details stay in the log)."""
    try:
        issued = service.finish(code=code, state=state, error=error, state_cookie=state_cookie)
    except GoogleSignInFailed as failure:
        logger.info("Google sign-in did not finish (%s): %s", failure.reason, failure)
        response = RedirectResponse(_frontend(settings, "/login", google_error=failure.reason))
    else:
        response = RedirectResponse(_frontend(settings, "/auth/google/complete", code=issued.code))
        _set_cookie(response, settings, BROWSER_COOKIE, issued.browser_secret, max_age=120)
    response.delete_cookie(STATE_COOKIE, path=COOKIE_PATH)
    return response


@router.post(
    "/exchange",
    response_model=GoogleSignInResponse,
    responses=error_responses(status.HTTP_400_BAD_REQUEST, status.HTTP_404_NOT_FOUND),
)
def exchange_login_code(
    payload: LoginCodeRequest,
    response: Response,
    service: GoogleSignInDep,
    browser_secret: Annotated[str | None, Cookie(alias=BROWSER_COOKIE)] = None,
) -> GoogleSignInResponse:
    """Trade the one-time code for an access token. It works once, for a minute, in the same browser."""
    signed_in, redirect = service.exchange(code=payload.code, browser_secret=browser_secret)
    response.delete_cookie(BROWSER_COOKIE, path=COOKIE_PATH)
    return GoogleSignInResponse(
        access_token=signed_in.token.value,
        expires_in=signed_in.token.expires_in,
        login=signed_in.user.login,
        redirect=redirect,
    )
