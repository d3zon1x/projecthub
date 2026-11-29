from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import ConflictError
from app.models.user import User


class UserRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def get_by_id(self, user_id: int) -> User | None:
        return self._session.get(User, user_id)

    def get_by_login(self, login: str) -> User | None:
        return self._session.scalar(select(User).where(User.login == login))

    def add(self, *, login: str, password_hash: str) -> User:
        """Insert a user; the unique constraint on ``login`` is reported as a conflict."""
        user = User(login=login, password_hash=password_hash)
        self._session.add(user)
        try:
            self._session.flush()
        except IntegrityError as exc:
            self._session.rollback()
            raise ConflictError("User with this login already exists") from exc
        self._session.refresh(user)
        return user
