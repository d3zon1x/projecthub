import base64
import hashlib
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
from jwt import PyJWTError
from pwdlib import PasswordHash
from pwdlib.hashers.argon2 import Argon2Hasher

from app.core.config import Settings
from app.core.exceptions import AuthenticationError

_password_hasher = PasswordHash((Argon2Hasher(),))


def hash_password(plain_password: str) -> str:
    return _password_hasher.hash(plain_password)


DUMMY_PASSWORD_HASH = hash_password("password-of-nobody")
"""Verified when the login does not exist, so both failure paths cost one Argon2 check."""


def verify_password(plain_password: str, password_hash: str | None) -> bool:
    """Check a password; an account without a password (signed up with Google) never matches.

    The hash check runs even then, so both cases take the same time.
    """
    matches = _password_hasher.verify(plain_password, password_hash or DUMMY_PASSWORD_HASH)
    return matches and password_hash is not None


def create_access_token(user_id: int, settings: Settings) -> str:
    now = datetime.now(UTC)
    payload: dict[str, Any] = {
        "sub": str(user_id),
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(seconds=settings.jwt_expiry_seconds)).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


@dataclass(frozen=True, slots=True)
class TokenClaims:
    user_id: int
    issued_at: int
    """Seconds since the epoch."""


def decode_access_token(token: str, settings: Settings) -> TokenClaims:
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=[settings.jwt_algorithm],
            options={"require": ["sub", "iat", "exp"]},
        )
        return TokenClaims(user_id=int(payload["sub"]), issued_at=int(payload["iat"]))
    except (PyJWTError, ValueError, KeyError, TypeError) as exc:
        raise AuthenticationError("Invalid or expired access token") from exc


def generate_token() -> str:
    """A random URL-safe token with 256 bits of entropy, for links given to people (shares, emails)."""
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    """SHA-256 of a token, hex-encoded. Only this is stored, so a database leak does not reveal usable links."""
    return hashlib.sha256(token.encode()).hexdigest()


def pkce_challenge(verifier: str) -> str:
    """The S256 code challenge of a PKCE verifier (RFC 7636): unpadded base64url of its SHA-256."""
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")


OAUTH_STATE_AUDIENCE = "projecthub:oauth-state"
"""Separates the sign-in state from access tokens signed with the same key: neither is accepted as the other."""


def create_oauth_state(claims: dict[str, str], settings: Settings, *, lifetime: timedelta) -> str:
    """Sign the values a Google sign-in must find again at the callback (kept in a cookie)."""
    payload: dict[str, Any] = {
        **claims,
        "aud": OAUTH_STATE_AUDIENCE,
        "exp": int((datetime.now(UTC) + lifetime).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def read_oauth_state(token: str, settings: Settings) -> dict[str, Any]:
    """The signed values back; raises ``AuthenticationError`` if tampered with, expired or not a state."""
    try:
        claims: dict[str, Any] = jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=[settings.jwt_algorithm],
            audience=OAUTH_STATE_AUDIENCE,
            options={"require": ["aud", "exp"]},
        )
    except PyJWTError as exc:
        raise AuthenticationError("The sign-in state is not valid") from exc
    return claims
