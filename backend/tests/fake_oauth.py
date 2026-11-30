from urllib.parse import urlencode

from app.core.security import pkce_challenge
from app.oauth.base import OAuthError, OAuthIdentity

FAKE_AUTHORIZATION_URL = "https://accounts.example.com/authorize"


class FakeOAuthProvider:
    """An identity provider for tests. ``identities`` maps the codes it accepts to the accounts they sign in.

    It remembers the challenge and nonce of the last authorization, and refuses an exchange whose PKCE
    verifier or nonce does not belong to it, like a real provider would.
    """

    def __init__(self, identities: dict[str, OAuthIdentity] | None = None) -> None:
        self.identities = identities or {}
        self.challenge: str | None = None
        self.nonce: str | None = None
        self.redirect_uris: list[str] = []

    def authorization_url(self, *, state: str, nonce: str, code_challenge: str, redirect_uri: str) -> str:
        self.challenge, self.nonce = code_challenge, nonce
        self.redirect_uris.append(redirect_uri)
        return f"{FAKE_AUTHORIZATION_URL}?{urlencode({'state': state, 'redirect_uri': redirect_uri})}"

    def exchange_code(self, *, code: str, code_verifier: str, redirect_uri: str, nonce: str) -> OAuthIdentity:
        self.redirect_uris.append(redirect_uri)
        if pkce_challenge(code_verifier) != self.challenge or nonce != self.nonce:
            raise OAuthError("The verifier or nonce does not match the authorization")
        identity = self.identities.pop(code, None)
        if identity is None:
            raise OAuthError("invalid_grant")
        return identity
