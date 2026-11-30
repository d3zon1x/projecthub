from unittest.mock import MagicMock, create_autospec

import pytest

from app.core.config import Settings
from app.core.exceptions import AuthenticationError, ConflictError, ValidationError
from app.core.security import decode_access_token, hash_password, hash_token, verify_password
from app.email.mailer import AccountMailer
from app.models.user import User
from app.models.user_token import TokenPurpose
from app.repositories.project_invitation import ProjectInvitationRepository
from app.repositories.user import UserConflict
from app.repositories.user_token import UserTokenRepository
from app.services.auth import AuthService

PASSWORD = "StrongPassword123!"


@pytest.fixture
def tokens() -> MagicMock:
    repository: MagicMock = create_autospec(UserTokenRepository, instance=True)
    return repository


@pytest.fixture
def mailer() -> MagicMock:
    account_mailer: MagicMock = create_autospec(AccountMailer, instance=True)
    return account_mailer


@pytest.fixture
def invitations() -> MagicMock:
    repository: MagicMock = create_autospec(ProjectInvitationRepository, instance=True)
    return repository


@pytest.fixture
def service(
    session: MagicMock,
    users: MagicMock,
    tokens: MagicMock,
    invitations: MagicMock,
    mailer: MagicMock,
    settings: Settings,
) -> AuthService:
    return AuthService(
        session=session,
        users=users,
        tokens=tokens,
        invitations=invitations,
        mailer=mailer,
        settings=settings,
    )


def _user(**fields: object) -> User:
    return User(id=7, login="alice", password_hash=hash_password(PASSWORD), email="alice@example.com", **fields)


def test_register_rejects_mismatched_passwords(service: AuthService, users: MagicMock, session: MagicMock) -> None:
    with pytest.raises(ValidationError, match="Passwords do not match"):
        service.register(login="alice", email="a@example.com", password=PASSWORD, repeat_password="Other123!")

    users.add.assert_not_called()
    session.commit.assert_not_called()


def test_register_stores_a_hash_and_emails_a_verification_link(
    service: AuthService,
    users: MagicMock,
    tokens: MagicMock,
    mailer: MagicMock,
    session: MagicMock,
) -> None:
    users.add.return_value = _user()

    user = service.register(login="alice", email=" Alice@Example.com ", password=PASSWORD, repeat_password=PASSWORD)

    assert user is users.add.return_value
    assert users.add.call_args.kwargs["email"] == "alice@example.com"
    stored_hash = users.add.call_args.kwargs["password_hash"]
    assert verify_password(PASSWORD, stored_hash)
    tokens.use_all.assert_called_once_with(user_id=7, purpose=TokenPurpose.EMAIL_VERIFICATION)
    sent_token = mailer.send_verification.call_args.kwargs["token"]
    assert tokens.add.call_args.kwargs["token_hash"] == hash_token(sent_token)
    assert tokens.add.call_args.kwargs["email"] == "alice@example.com"
    session.commit.assert_called_once_with()


@pytest.mark.parametrize(
    ("conflict", "message"),
    [(UserConflict.LOGIN, "login already exists"), (UserConflict.EMAIL, "email address already exists")],
)
def test_register_reports_which_field_is_taken(
    service: AuthService,
    users: MagicMock,
    mailer: MagicMock,
    session: MagicMock,
    conflict: UserConflict,
    message: str,
) -> None:
    users.add.return_value = conflict

    with pytest.raises(ConflictError, match=message):
        service.register(login="alice", email="a@example.com", password=PASSWORD, repeat_password=PASSWORD)

    mailer.send_verification.assert_not_called()
    session.commit.assert_not_called()


@pytest.mark.parametrize("identifier", ["alice", "Alice@Example.com"])
def test_login_accepts_login_or_email(
    service: AuthService,
    users: MagicMock,
    settings: Settings,
    identifier: str,
) -> None:
    users.get_by_login.return_value = _user()
    users.get_by_email.return_value = _user()

    signed_in = service.login(identifier=identifier, password=PASSWORD)

    assert decode_access_token(signed_in.token.value, settings).user_id == 7
    assert signed_in.token.expires_in == settings.jwt_expiry_seconds
    assert signed_in.user.login == "alice"
    if "@" in identifier:
        users.get_by_email.assert_called_once_with("alice@example.com")
    else:
        users.get_by_login.assert_called_once_with("alice")


@pytest.mark.parametrize(
    ("stored_user", "password"),
    [(None, PASSWORD), (_user(), "WrongPassword123!")],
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
        service.login(identifier="alice", password=password)


@pytest.mark.parametrize("identifier", ["ghost", "ghost@example.com"])
def test_unknown_login_or_email_still_verifies_a_password_hash(
    service: AuthService,
    users: MagicMock,
    monkeypatch: pytest.MonkeyPatch,
    identifier: str,
) -> None:
    """Unknown and known accounts take the same time, so their existence does not leak through timing."""
    verified_hashes: list[str] = []

    def record_verification(password: str, password_hash: str) -> bool:
        verified_hashes.append(password_hash)
        return False

    monkeypatch.setattr("app.services.auth.verify_password", record_verification)
    users.get_by_login.return_value = None
    users.get_by_email.return_value = None

    with pytest.raises(AuthenticationError):
        service.login(identifier=identifier, password=PASSWORD)

    assert len(verified_hashes) == 1


def test_password_reset_for_an_unknown_address_sends_nothing(
    service: AuthService,
    users: MagicMock,
    mailer: MagicMock,
    tokens: MagicMock,
) -> None:
    users.get_by_email.return_value = None

    service.request_password_reset(email="nobody@example.com")

    mailer.send_password_reset.assert_not_called()
    tokens.add.assert_not_called()


def test_change_email_needs_the_current_password(service: AuthService, users: MagicMock) -> None:
    with pytest.raises(ValidationError, match="password is not correct"):
        service.change_email(_user(), email="new@example.com", password="WrongPassword123!")

    users.change_email.assert_not_called()


def test_change_email_without_a_password_is_refused_for_accounts_that_have_one(
    service: AuthService,
    users: MagicMock,
) -> None:
    with pytest.raises(ValidationError, match="password is not correct"):
        service.change_email(_user(), email="new@example.com", password=None)

    users.change_email.assert_not_called()
