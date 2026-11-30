import json
import time
from typing import Any
from urllib.parse import parse_qs, urlparse

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from jwt.algorithms import RSAAlgorithm

from app.core.security import pkce_challenge
from app.oauth.base import OAuthError
from app.oauth.google import JWKS_URL, TOKEN_URL, GoogleOAuthProvider

CLIENT_ID = "client-123.apps.googleusercontent.com"
NONCE = "nonce-abc"
_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
_OTHER_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)


def _jwks() -> dict[str, Any]:
    public = json.loads(RSAAlgorithm.to_jwk(_KEY.public_key()))
    return {"keys": [{**public, "kid": "key-1", "alg": "RS256", "use": "sig"}]}


def _id_token(key: rsa.RSAPrivateKey = _KEY, algorithm: str = "RS256", **overrides: Any) -> str:
    now = int(time.time())
    claims = {
        "iss": "https://accounts.google.com",
        "aud": CLIENT_ID,
        "azp": CLIENT_ID,
        "sub": "10769150350006150715113082367",
        "email": "alice@example.com",
        "email_verified": True,
        "nonce": NONCE,
        "iat": now,
        "exp": now + 3600,
        **overrides,
    }
    claims = {name: value for name, value in claims.items() if value is not None}
    return jwt.encode(claims, key, algorithm=algorithm, headers={"kid": "key-1"})


def _provider(
    id_token: str,
    token_status: int = 200,
    requests: list[httpx.Request] | None = None,
) -> GoogleOAuthProvider:
    def handle(request: httpx.Request) -> httpx.Response:
        if requests is not None:
            requests.append(request)
        if str(request.url) == TOKEN_URL:
            if token_status != 200:
                return httpx.Response(token_status, json={"error": "invalid_grant"})
            return httpx.Response(200, json={"access_token": "x", "id_token": id_token, "token_type": "Bearer"})
        if str(request.url) == JWKS_URL:
            return httpx.Response(200, json=_jwks())
        return httpx.Response(404)

    http = httpx.Client(transport=httpx.MockTransport(handle))
    return GoogleOAuthProvider(client_id=CLIENT_ID, client_secret="secret", http=http)


def _exchange(provider: GoogleOAuthProvider) -> Any:
    return provider.exchange_code(
        code="code-1",
        code_verifier="verifier",
        redirect_uri="http://localhost:8080/api/v1/auth/google/callback",
        nonce=NONCE,
    )


def test_authorization_url_asks_for_an_openid_code_with_pkce() -> None:
    url = _provider(_id_token()).authorization_url(
        state="s",
        nonce=NONCE,
        code_challenge=pkce_challenge("verifier"),
        redirect_uri="http://localhost:8080/api/v1/auth/google/callback",
    )

    query = parse_qs(urlparse(url).query)
    assert url.startswith("https://accounts.google.com/o/oauth2/v2/auth?")
    assert query["response_type"] == ["code"]
    assert query["scope"] == ["openid email profile"]
    assert query["code_challenge_method"] == ["S256"]
    assert query["code_challenge"] == [pkce_challenge("verifier")]
    assert query["state"] == ["s"]
    assert query["nonce"] == [NONCE]


def test_pkce_challenge_matches_rfc_7636_example() -> None:
    verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"

    assert pkce_challenge(verifier) == "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"


@pytest.mark.parametrize("issuer", ["https://accounts.google.com", "accounts.google.com"])
def test_exchange_verifies_the_id_token(issuer: str) -> None:
    requests: list[httpx.Request] = []

    identity = _exchange(_provider(_id_token(iss=issuer, email_verified="true"), requests=requests))

    assert identity.subject == "10769150350006150715113082367"
    assert identity.email == "alice@example.com"
    assert identity.email_verified is True
    token_request = parse_qs(requests[0].content.decode())
    assert token_request["code_verifier"] == ["verifier"]
    assert token_request["redirect_uri"] == ["http://localhost:8080/api/v1/auth/google/callback"]
    assert token_request["grant_type"] == ["authorization_code"]


@pytest.mark.parametrize(
    "id_token",
    [
        _id_token(nonce="another-sign-in"),
        _id_token(aud="someone-else"),
        _id_token(azp="someone-else"),
        _id_token(iss="https://evil.example.com"),
        _id_token(exp=int(time.time()) - 3600),
        _id_token(key=_OTHER_KEY),
        jwt.encode(
            {"sub": "1", "aud": CLIENT_ID, "iss": "accounts.google.com"},
            "a-shared-secret-instead-of-googles-key-pair",
            algorithm="HS256",
            headers={"kid": "key-1"},
        ),
    ],
    ids=["wrong nonce", "other audience", "other azp", "other issuer", "expired", "forged signature", "hs256"],
)
def test_exchange_rejects_tokens_that_fail_verification(id_token: str) -> None:
    with pytest.raises(OAuthError):
        _exchange(_provider(id_token))


def test_exchange_reports_a_refused_code() -> None:
    with pytest.raises(OAuthError, match="refused the code"):
        _exchange(_provider(_id_token(), token_status=400))


def test_unverified_email_is_reported_as_such() -> None:
    identity = _exchange(_provider(_id_token(email_verified=False)))

    assert identity.email_verified is False
