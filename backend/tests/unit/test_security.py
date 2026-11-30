import time
from collections.abc import Callable

import jwt
import pytest

from app.core.config import Settings
from app.core.exceptions import AuthenticationError
from app.core.security import (
    create_access_token,
    decode_access_token,
    generate_token,
    hash_password,
    hash_token,
    verify_password,
)


def test_password_hash_uses_argon2_and_verifies() -> None:
    digest = hash_password("StrongPass123!")

    assert digest.startswith("$argon2id$")
    assert verify_password("StrongPass123!", digest) is True
    assert verify_password("WrongPassword!", digest) is False


def test_access_token_round_trip(settings: Settings) -> None:
    token = create_access_token(42, settings)

    claims = decode_access_token(token, settings)

    assert claims.user_id == 42
    assert abs(claims.issued_at - time.time()) < 5


def test_decode_access_token_rejects_invalid_token(settings: Settings) -> None:
    with pytest.raises(AuthenticationError):
        decode_access_token("not-a-jwt", settings)

    bad_sub_token = jwt.encode(
        {"sub": "not-an-int", "iat": 1, "exp": 9999999999},
        settings.jwt_secret,
        algorithm=settings.jwt_algorithm,
    )
    with pytest.raises(AuthenticationError):
        decode_access_token(bad_sub_token, settings)


@pytest.mark.parametrize(
    "make_token",
    [
        lambda settings: jwt.encode({"sub": "1", "iat": 1, "exp": 2}, settings.jwt_secret, algorithm="HS256"),
        lambda settings: jwt.encode({"sub": "1", "iat": 1, "exp": 9999999999}, "x" * 40, algorithm="HS256"),
        lambda settings: jwt.encode({"sub": "1", "iat": 1, "exp": 9999999999}, None, algorithm="none"),
        lambda settings: jwt.encode({"sub": "1", "iat": 1}, settings.jwt_secret, algorithm="HS256"),
    ],
    ids=["expired", "signed-with-other-secret", "alg-none", "missing-exp"],
)
def test_decode_access_token_rejects_untrusted_tokens(
    settings: Settings,
    make_token: Callable[[Settings], str],
) -> None:
    with pytest.raises(AuthenticationError):
        decode_access_token(make_token(settings), settings)


def test_generated_tokens_are_url_safe_and_unique() -> None:
    tokens = {generate_token() for _ in range(100)}

    assert len(tokens) == 100
    assert all(len(token) == 43 and token.replace("-", "").replace("_", "").isalnum() for token in tokens)


def test_token_hash_is_hex_sha256() -> None:
    assert hash_token("abc") == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
