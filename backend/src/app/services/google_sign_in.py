import logging
import re
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.exceptions import AuthenticationError, ValidationError
from app.core.security import (
    create_oauth_state,
    generate_token,
    hash_token,
    pkce_challenge,
    read_oauth_state,
)
from app.models.user import User
from app.oauth.base import OAuthError, OAuthIdentity, OAuthProvider
from app.repositories.oauth import LoginCodeRepository, OAuthIdentityRepository
from app.repositories.user import UserConflict, UserRepository
from app.services.auth import SignedIn, normalize_email, sign_in

logger = logging.getLogger(__name__)

PROVIDER = "google"
STATE_LIFETIME = timedelta(minutes=10)
LOGIN_CODE_LIFETIME = timedelta(seconds=60)
EXPIRED_CODE = "This sign-in has expired. Start again with “Continue with Google”."

LOGIN_MIN, LOGIN_MAX = 3, 64
FALLBACK_LOGIN = "user"
_LOGIN_CHARACTERS = re.compile(r"[^A-Za-z0-9_.-]")


class GoogleSignInFailed(Exception):
    """The sign-in cannot finish; ``reason`` (cancelled, expired or failed) is shown to the user."""

    def __init__(self, reason: str, detail: str) -> None:
        super().__init__(detail)
        self.reason = reason


@dataclass(frozen=True, slots=True)
class StartedSignIn:
    authorization_url: str
    state_cookie: str
    """Signed state, nonce, PKCE verifier and redirect, for the callback to find again."""


@dataclass(frozen=True, slots=True)
class IssuedLoginCode:
    code: str
    browser_secret: str
    """Kept in a cookie of the browser that signed in; the code works only together with it."""


def safe_redirect(path: str | None) -> str:
    """A path inside the web app to continue at; anything else (other sites, sign-in pages) becomes ``/``."""
    if not path or not path.startswith("/") or path.startswith("//") or "\\" in path or len(path) > 500:
        return "/"
    page = path.split("?", 1)[0].split("#", 1)[0]
    if page in ("/login", "/register") or page.startswith("/auth/"):
        return "/"
    return path


def login_candidates(email: str | None) -> list[str]:
    """Logins to try for a new account, made from the email's local part: ``alice``, ``alice2``, ...

    Only the characters a login allows are kept; too short is padded, too long is cut.
    """
    local = (email or "").partition("@")[0]
    base = _LOGIN_CHARACTERS.sub("", local).strip(".-_") or FALLBACK_LOGIN
    if len(base) < LOGIN_MIN:
        base = f"{base}{'_' * (LOGIN_MIN - len(base))}"
    candidates = [base[:LOGIN_MAX]]
    for number in range(2, 21):
        suffix = str(number)
        candidates.append(f"{base[: LOGIN_MAX - len(suffix)]}{suffix}")
    return candidates


class GoogleSignInService:
    """Sign in with Google: Authorization Code flow with PKCE, ``state`` and ``nonce``.

    Which account signs in:
    - the one already linked to the Google account;
    - else, when Google says the email is verified, the account with that verified email (now linked);
    - else a new account without a password, its login made from the email.
    """

    def __init__(
        self,
        *,
        session: Session,
        provider: OAuthProvider,
        users: UserRepository,
        identities: OAuthIdentityRepository,
        login_codes: LoginCodeRepository,
        settings: Settings,
    ) -> None:
        self._session = session
        self._provider = provider
        self._users = users
        self._identities = identities
        self._login_codes = login_codes
        self._settings = settings

    def start(self, *, redirect: str | None) -> StartedSignIn:
        state, nonce, verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(32), secrets.token_urlsafe(48)
        cookie = create_oauth_state(
            {"state": state, "nonce": nonce, "verifier": verifier, "redirect": safe_redirect(redirect)},
            self._settings,
            lifetime=STATE_LIFETIME,
        )
        url = self._provider.authorization_url(
            state=state,
            nonce=nonce,
            code_challenge=pkce_challenge(verifier),
            redirect_uri=self._settings.google_callback_url,
        )
        return StartedSignIn(authorization_url=url, state_cookie=cookie)

    def finish(
        self,
        *,
        code: str | None,
        state: str | None,
        error: str | None,
        state_cookie: str | None,
    ) -> IssuedLoginCode:
        """Handle Google's redirect back: check the state, verify the identity, find or create the account."""
        if error is not None or code is None:
            reason = "cancelled" if error == "access_denied" else "failed"
            raise GoogleSignInFailed(reason, f"Google returned no code (error: {error})")
        if state_cookie is None:
            raise GoogleSignInFailed("expired", "The sign-in state cookie is missing")
        try:
            saved = read_oauth_state(state_cookie, self._settings)
        except AuthenticationError as exc:
            raise GoogleSignInFailed("expired", "The sign-in state cookie is not valid") from exc
        if state is None or not secrets.compare_digest(state, str(saved.get("state", ""))):
            raise GoogleSignInFailed("expired", "The state does not match this browser's sign-in")

        try:
            identity = self._provider.exchange_code(
                code=code,
                code_verifier=str(saved["verifier"]),
                redirect_uri=self._settings.google_callback_url,
                nonce=str(saved["nonce"]),
            )
        except OAuthError as exc:
            raise GoogleSignInFailed("failed", str(exc)) from exc

        user = self._account_for(identity)
        issued = IssuedLoginCode(code=generate_token(), browser_secret=generate_token())
        self._login_codes.add(
            user_id=user.id,
            code_hash=hash_token(issued.code),
            browser_hash=hash_token(issued.browser_secret),
            redirect=safe_redirect(str(saved.get("redirect", "/"))),
            expires_at=datetime.now(UTC) + LOGIN_CODE_LIFETIME,
        )
        self._session.commit()
        return issued

    def exchange(self, *, code: str, browser_secret: str | None) -> tuple[SignedIn, str]:
        """Trade the one-time code for an access token; returns it with the page to continue at."""
        login_code = self._login_codes.take(hash_token(code))
        browser_matches = (
            login_code is not None
            and browser_secret is not None
            and secrets.compare_digest(login_code.browser_hash, hash_token(browser_secret))
        )
        user = self._users.get_by_id(login_code.user_id) if login_code is not None else None
        self._session.commit()
        if login_code is None or not browser_matches or user is None:
            raise ValidationError(EXPIRED_CODE)
        return sign_in(user, self._settings), login_code.redirect

    def _account_for(self, identity: OAuthIdentity) -> User:
        linked_id = self._identities.get_user_id(provider=PROVIDER, subject=identity.subject)
        if linked_id is not None:
            linked = self._users.get_by_id(linked_id)
            if linked is not None:
                return linked

        email = normalize_email(identity.email) if identity.email else None
        if email is not None and identity.email_verified:
            existing = self._users.get_by_email(email)
            if existing is not None and existing.email_verified_at is not None:
                return self._link(identity, existing)

        return self._link(identity, self._create_account(identity, email))

    def _link(self, identity: OAuthIdentity, user: User) -> User:
        if not self._identities.link(provider=PROVIDER, subject=identity.subject, user_id=user.id):
            raise GoogleSignInFailed("failed", "The Google account was linked by a parallel sign-in")
        return user

    def _create_account(self, identity: OAuthIdentity, email: str | None) -> User:
        """A new account without a password. It keeps the Google address unless another account uses it."""
        address = email if email is not None and self._users.get_by_email(email) is None else None
        verified_at = datetime.now(UTC) if address is not None and identity.email_verified else None
        for login in login_candidates(email):
            added = self._users.add(login=login, password_hash=None, email=address, email_verified_at=verified_at)
            if isinstance(added, User):
                return added
            if added is UserConflict.EMAIL:
                address, verified_at = None, None
        fallback = f"{login_candidates(email)[0][: LOGIN_MAX - 9]}_{secrets.token_hex(4)}"
        added = self._users.add(login=fallback, password_hash=None, email=address, email_verified_at=verified_at)
        if not isinstance(added, User):
            raise GoogleSignInFailed("failed", "No free login could be made for the new account")
        return added
