from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.exceptions import AuthenticationError, ConflictError, ValidationError
from app.core.security import (
    create_access_token,
    generate_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.email.mailer import AccountMailer
from app.models.user import User
from app.models.user_token import TokenPurpose
from app.repositories.project_invitation import ProjectInvitationRepository
from app.repositories.user import UserConflict, UserRepository
from app.repositories.user_token import UserTokenRepository

VERIFICATION_LIFETIME = timedelta(hours=24)
RESET_LIFETIME = timedelta(hours=1)
INVALID_LINK = "This link is invalid or has expired"
CONFLICT_MESSAGES = {
    UserConflict.LOGIN: "User with this login already exists",
    UserConflict.EMAIL: "An account with this email address already exists",
}


@dataclass(frozen=True, slots=True)
class AccessToken:
    value: str
    expires_in: int


@dataclass(frozen=True, slots=True)
class SignedIn:
    token: AccessToken
    user: User


def sign_in(user: User, settings: Settings) -> SignedIn:
    token = AccessToken(value=create_access_token(user.id, settings), expires_in=settings.jwt_expiry_seconds)
    return SignedIn(token=token, user=user)


def normalize_email(email: str) -> str:
    """Emails are stored and compared lowercased."""
    return email.strip().lower()


class AuthService:
    """Accounts: registration, sign-in by login or email, email verification and password reset.

    Emails carry single-use tokens whose SHA-256 hash is stored. Sending a new token voids the user's
    earlier unused tokens of the same purpose, so only the latest link works.
    """

    def __init__(
        self,
        *,
        session: Session,
        users: UserRepository,
        tokens: UserTokenRepository,
        invitations: ProjectInvitationRepository,
        mailer: AccountMailer,
        settings: Settings,
    ) -> None:
        self._session = session
        self._users = users
        self._tokens = tokens
        self._invitations = invitations
        self._mailer = mailer
        self._settings = settings

    def register(
        self,
        *,
        login: str,
        email: str,
        password: str,
        repeat_password: str,
        invitation_token: str | None = None,
    ) -> User:
        """Create an account and email a verification link.

        Signing up through a project invitation sent to the same address proves the address already:
        the account starts verified and no verification email is sent.
        """
        if password != repeat_password:
            raise ValidationError("Passwords do not match")

        address = normalize_email(email)
        invited = invitation_token is not None and self._is_invited(invitation_token, address)
        added = self._users.add(
            login=login,
            email=address,
            password_hash=hash_password(password),
            email_verified_at=datetime.now(UTC) if invited else None,
        )
        if isinstance(added, UserConflict):
            raise ConflictError(CONFLICT_MESSAGES[added], field=added.value)
        if not invited:
            self._send_verification(added)
        self._session.commit()
        return added

    def _is_invited(self, token: str, address: str) -> bool:
        invitation = self._invitations.get_usable_by_token_hash(hash_token(token))
        return invitation is not None and invitation.email == address

    def login(self, *, identifier: str, password: str) -> SignedIn:
        """``identifier`` is a login or, if it contains ``@``, an email address."""
        if "@" in identifier:
            user = self._users.get_by_email(normalize_email(identifier))
        else:
            user = self._users.get_by_login(identifier)
        # One password check whether or not the account exists (or has a password), so timing says nothing.
        password_matches = verify_password(password, user.password_hash if user is not None else None)
        if user is None or not password_matches:
            raise AuthenticationError("Invalid login or password")
        return sign_in(user, self._settings)

    def verify_email(self, *, token: str) -> User:
        record = self._tokens.get_usable(token_hash=hash_token(token), purpose=TokenPurpose.EMAIL_VERIFICATION)
        user = self._users.get_by_id(record.user_id) if record is not None else None
        if record is None or user is None or user.email != record.email:
            raise ValidationError(INVALID_LINK)
        self._users.mark_email_verified(user)
        self._tokens.use_all(user_id=user.id, purpose=TokenPurpose.EMAIL_VERIFICATION)
        self._session.commit()
        return user

    def resend_verification(self, user: User) -> None:
        if user.email is None:
            raise ValidationError("Add an email address first")
        if user.email_verified_at is not None:
            raise ConflictError("Your email address is already verified")
        self._send_verification(user)
        self._session.commit()

    def change_email(self, user: User, *, email: str, password: str | None) -> User:
        """Set a new address (unverified until its link is opened). The password confirms it is the owner;
        an account created with Google has none, and its Google sign-in is the proof."""
        if user.password_hash is not None and (password is None or not verify_password(password, user.password_hash)):
            raise ValidationError("The password is not correct")
        new_email = normalize_email(email)
        if new_email == user.email:
            raise ValidationError("This is already your email address")
        if self._users.change_email(user, new_email) is not None:
            raise ConflictError(CONFLICT_MESSAGES[UserConflict.EMAIL], field=UserConflict.EMAIL.value)
        self._send_verification(user)
        self._session.commit()
        return user

    def request_password_reset(self, *, email: str) -> None:
        """Send a reset link if an account has this address; the caller answers the same either way."""
        user = self._users.get_by_email(normalize_email(email))
        if user is None or user.email is None:
            return
        token = self._issue(user, user.email, TokenPurpose.PASSWORD_RESET, RESET_LIFETIME)
        self._mailer.send_password_reset(to=user.email, login=user.login, token=token)
        self._session.commit()

    def reset_password(self, *, token: str, password: str, repeat_password: str) -> None:
        """Set a new password and sign out every session. Opening the link also proves the email address."""
        if password != repeat_password:
            raise ValidationError("Passwords do not match")
        record = self._tokens.get_usable(token_hash=hash_token(token), purpose=TokenPurpose.PASSWORD_RESET)
        user = self._users.get_by_id(record.user_id) if record is not None else None
        if record is None or user is None or user.email != record.email:
            raise ValidationError(INVALID_LINK)
        self._users.set_password(user, hash_password(password))
        if user.email_verified_at is None:
            self._users.mark_email_verified(user)
        self._tokens.use_all(user_id=user.id, purpose=TokenPurpose.PASSWORD_RESET)
        self._session.commit()

    def _send_verification(self, user: User) -> None:
        if user.email is None:
            return
        token = self._issue(user, user.email, TokenPurpose.EMAIL_VERIFICATION, VERIFICATION_LIFETIME)
        self._mailer.send_verification(to=user.email, login=user.login, token=token)

    def _issue(self, user: User, email: str, purpose: TokenPurpose, lifetime: timedelta) -> str:
        self._tokens.use_all(user_id=user.id, purpose=purpose)
        token = generate_token()
        self._tokens.add(
            user_id=user.id,
            purpose=purpose,
            token_hash=hash_token(token),
            email=email,
            expires_at=datetime.now(UTC) + lifetime,
        )
        return token
