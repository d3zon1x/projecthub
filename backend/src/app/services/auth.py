from dataclasses import dataclass

from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.exceptions import AuthenticationError, ValidationError
from app.core.security import create_access_token, hash_password, verify_password
from app.models.user import User
from app.repositories.user import UserRepository


@dataclass(frozen=True, slots=True)
class AccessToken:
    value: str
    expires_in: int


class AuthService:
    def __init__(self, *, session: Session, users: UserRepository, settings: Settings) -> None:
        self._session = session
        self._users = users
        self._settings = settings

    def register(self, *, login: str, password: str, repeat_password: str) -> User:
        if password != repeat_password:
            raise ValidationError("Passwords do not match")

        user = self._users.add(login=login, password_hash=hash_password(password))
        self._session.commit()
        return user

    def login(self, *, login: str, password: str) -> AccessToken:
        user = self._users.get_by_login(login)
        if user is None or not verify_password(password, user.password_hash):
            raise AuthenticationError("Invalid login or password")

        return AccessToken(
            value=create_access_token(user.id, self._settings),
            expires_in=self._settings.jwt_expiry_seconds,
        )
