from datetime import datetime
from enum import StrEnum

from psycopg.errors import UniqueViolation
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.user import EMAIL_UNIQUE_INDEX, LOGIN_UNIQUE_CONSTRAINT, User


class UserConflict(StrEnum):
    """Which unique field a new or changed user collides with."""

    LOGIN = "login"
    EMAIL = "email"


def _conflict_of(error: IntegrityError) -> UserConflict | None:
    if not isinstance(error.orig, UniqueViolation):
        return None
    constraint = error.orig.diag.constraint_name
    if constraint == LOGIN_UNIQUE_CONSTRAINT:
        return UserConflict.LOGIN
    if constraint == EMAIL_UNIQUE_INDEX:
        return UserConflict.EMAIL
    return None


class UserRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def get_by_id(self, user_id: int) -> User | None:
        return self._session.get(User, user_id)

    def get_by_login(self, login: str) -> User | None:
        return self._session.scalar(select(User).where(User.login == login))

    def get_by_email(self, email: str) -> User | None:
        """Find a user by email address, ignoring case."""
        return self._session.scalar(select(User).where(func.lower(User.email) == email.lower()))

    def add(
        self,
        *,
        login: str,
        password_hash: str | None,
        email: str | None,
        email_verified_at: datetime | None = None,
    ) -> User | UserConflict:
        """Insert a user inside a savepoint; returns the taken field instead when the login or email is in use."""
        user = User(login=login, password_hash=password_hash, email=email, email_verified_at=email_verified_at)
        try:
            with self._session.begin_nested():
                self._session.add(user)
        except IntegrityError as error:
            conflict = _conflict_of(error)
            if conflict is None:
                raise
            return conflict
        self._session.refresh(user)
        return user

    def change_email(self, user: User, email: str) -> UserConflict | None:
        """Set a new, unverified email; returns ``UserConflict.EMAIL`` when another account uses it."""
        try:
            with self._session.begin_nested():
                user.email = email
                user.email_verified_at = None
                self._session.flush()
        except IntegrityError as error:
            if _conflict_of(error) is not UserConflict.EMAIL:
                raise
            self._session.refresh(user)
            return UserConflict.EMAIL
        return None

    def set_password(self, user: User, password_hash: str) -> None:
        """Replace the password; access tokens issued before now stop working."""
        user.password_hash = password_hash
        user.password_changed_at = func.now()
        self._session.flush()

    def mark_email_verified(self, user: User) -> None:
        user.email_verified_at = func.now()
        self._session.flush()
