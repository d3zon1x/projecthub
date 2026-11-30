"""Signing in with an external identity provider (Google)."""

from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True, slots=True)
class OAuthIdentity:
    """Who the provider says signed in, taken from its verified ID token."""

    subject: str
    """The provider's stable id for the account; emails can change, this does not."""
    email: str | None
    email_verified: bool


class OAuthError(Exception):
    """The provider refused the code, could not be reached, or sent a token that failed verification."""


class OAuthProvider(Protocol):
    """Authorization Code flow with PKCE. Services depend on this, not on a provider's endpoints."""

    def authorization_url(self, *, state: str, nonce: str, code_challenge: str, redirect_uri: str) -> str:
        """Where to send the browser to sign in."""
        ...

    def exchange_code(self, *, code: str, code_verifier: str, redirect_uri: str, nonce: str) -> OAuthIdentity:
        """Trade the code for tokens and verify the ID token (signature, issuer, audience, expiry, nonce)."""
        ...
