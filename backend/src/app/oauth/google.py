import logging
from typing import Any
from urllib.parse import urlencode

import httpx
import jwt
from jwt import PyJWK, PyJWKSet

from app.oauth.base import OAuthError, OAuthIdentity

logger = logging.getLogger(__name__)

AUTHORIZATION_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs"
ISSUERS = frozenset({"https://accounts.google.com", "accounts.google.com"})
CLOCK_LEEWAY_SECONDS = 60


class GoogleOAuthProvider:
    """Google sign-in over plain HTTP (httpx); the ID token is verified with Google's published keys.

    Keys are cached by key id and fetched again when a token names a key that is not cached (Google
    rotates them).
    """

    def __init__(self, *, client_id: str, client_secret: str, http: httpx.Client) -> None:
        self._client_id = client_id
        self._client_secret = client_secret
        self._http = http
        self._keys: dict[str, PyJWK] = {}

    def authorization_url(self, *, state: str, nonce: str, code_challenge: str, redirect_uri: str) -> str:
        params = {
            "client_id": self._client_id,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": "openid email profile",
            "state": state,
            "nonce": nonce,
            "code_challenge": code_challenge,
            "code_challenge_method": "S256",
            "prompt": "select_account",
        }
        return f"{AUTHORIZATION_URL}?{urlencode(params)}"

    def exchange_code(self, *, code: str, code_verifier: str, redirect_uri: str, nonce: str) -> OAuthIdentity:
        try:
            response = self._http.post(
                TOKEN_URL,
                data={
                    "code": code,
                    "client_id": self._client_id,
                    "client_secret": self._client_secret,
                    "redirect_uri": redirect_uri,
                    "grant_type": "authorization_code",
                    "code_verifier": code_verifier,
                },
            )
        except httpx.HTTPError as error:
            raise OAuthError(f"Google could not be reached: {error}") from error
        if response.status_code != httpx.codes.OK:
            raise OAuthError(f"Google refused the code ({response.status_code}): {response.text[:300]}")
        id_token = response.json().get("id_token")
        if not isinstance(id_token, str):
            raise OAuthError("Google sent no ID token")
        claims = self._verify(id_token, nonce=nonce)
        email = claims.get("email")
        return OAuthIdentity(
            subject=str(claims["sub"]),
            email=email if isinstance(email, str) else None,
            email_verified=claims.get("email_verified") in (True, "true"),
        )

    def _verify(self, id_token: str, *, nonce: str) -> dict[str, Any]:
        try:
            key_id = jwt.get_unverified_header(id_token).get("kid")
            if not isinstance(key_id, str):
                raise OAuthError("The ID token names no key")
            claims: dict[str, Any] = jwt.decode(
                id_token,
                self._key(key_id).key,
                algorithms=["RS256"],
                audience=self._client_id,
                leeway=CLOCK_LEEWAY_SECONDS,
                options={"require": ["iss", "sub", "aud", "exp", "iat"]},
            )
        except jwt.PyJWTError as error:
            raise OAuthError(f"The ID token is not valid: {error}") from error
        if claims["iss"] not in ISSUERS:
            raise OAuthError("The ID token comes from another issuer")
        if "azp" in claims and claims["azp"] != self._client_id:
            raise OAuthError("The ID token was issued to another client")
        if claims.get("nonce") != nonce:
            raise OAuthError("The ID token belongs to another sign-in")
        return claims

    def _key(self, key_id: str) -> PyJWK:
        if key_id not in self._keys:
            try:
                response = self._http.get(JWKS_URL)
                response.raise_for_status()
                key_set = PyJWKSet.from_dict(response.json())
            except (httpx.HTTPError, jwt.PyJWTError) as error:
                raise OAuthError(f"Google's signing keys could not be loaded: {error}") from error
            self._keys = {key.key_id: key for key in key_set.keys if key.key_id is not None}
        if key_id not in self._keys:
            raise OAuthError("The ID token is signed with an unknown key")
        return self._keys[key_id]
