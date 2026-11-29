from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import add_unless_duplicate
from app.models.user import User


class UserRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def get_by_id(self, user_id: int) -> User | None:
        return self._session.get(User, user_id)

    def get_by_login(self, login: str) -> User | None:
        return self._session.scalar(select(User).where(User.login == login))

    def add(self, *, login: str, password_hash: str) -> User | None:
        """Insert a user; returns ``None`` when the login is already taken."""
        user = User(login=login, password_hash=password_hash)
        if not add_unless_duplicate(self._session, user):
            return None
        self._session.refresh(user)
        return user
