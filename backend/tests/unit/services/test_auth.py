from unittest.mock import MagicMock

import pytest

from app.core.config import Settings
from app.core.exceptions import AuthenticationError, ConflictError, ValidationError
from app.core.security import decode_access_token, hash_password, verify_password
from app.models.user import User
from app.services.auth import AuthService

PASSWORD = "StrongPassword123!"


@pytest.fixture
def service(session: MagicMock, users: MagicMock, settings: Settings) -> AuthService:
    return AuthService(session=session, users=users, settings=settings)


def test_register_rejects_mismatched_passwords(service: AuthService, users: MagicMock, session: MagicMock) -> None:
    with pytest.raises(ValidationError, match="Passwords do not match"):
        service.register(login="alice", password=PASSWORD, repeat_password="OtherPassword123!")

    users.add.assert_not_called()
    session.commit.assert_not_called()


def test_register_stores_password_hash_and_commits(
    service: AuthService,
    users: MagicMock,
    session: MagicMock,
) -> None:
    users.add.return_value = User(id=1, login="alice", password_hash="stored")

    user = service.register(login="alice", password=PASSWORD, repeat_password=PASSWORD)

    assert user is users.add.return_value
    stored_hash = users.add.call_args.kwargs["password_hash"]
    assert stored_hash != PASSWORD
    assert verify_password(PASSWORD, stored_hash)
    session.commit.assert_called_once_with()


def test_login_returns_token_for_valid_credentials(
    service: AuthService,
    users: MagicMock,
    settings: Settings,
) -> None:
    users.get_by_login.return_value = User(id=7, login="alice", password_hash=hash_password(PASSWORD))

    token = service.login(login="alice", password=PASSWORD)

    assert decode_access_token(token.value, settings) == 7
    assert token.expires_in == settings.jwt_expiry_seconds


@pytest.mark.parametrize(
    ("stored_user", "password"),
    [
        (None, PASSWORD),
        (User(id=7, login="alice", password_hash=hash_password(PASSWORD)), "WrongPassword123!"),
    ],
    ids=["unknown-login", "wrong-password"],
)
def test_login_rejects_invalid_credentials(
    service: AuthService,
    users: MagicMock,
    stored_user: User | None,
    password: str,
) -> None:
    users.get_by_login.return_value = stored_user

    with pytest.raises(AuthenticationError, match="Invalid login or password"):
        service.login(login="alice", password=password)


def test_login_with_unknown_login_still_verifies_a_password_hash(
    service: AuthService,
    users: MagicMock,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Unknown and known logins take the same time, so login existence does not leak through timing."""
    verified_hashes: list[str] = []

    def record_verification(password: str, password_hash: str) -> bool:
        verified_hashes.append(password_hash)
        return False

    monkeypatch.setattr("app.services.auth.verify_password", record_verification)
    users.get_by_login.return_value = None

    with pytest.raises(AuthenticationError):
        service.login(login="ghost", password=PASSWORD)

    assert len(verified_hashes) == 1


def test_register_reports_taken_login_as_conflict(service: AuthService, users: MagicMock, session: MagicMock) -> None:
    users.add.return_value = None

    with pytest.raises(ConflictError, match="User with this login already exists"):
        service.register(login="alice", password=PASSWORD, repeat_password=PASSWORD)

    session.commit.assert_not_called()
