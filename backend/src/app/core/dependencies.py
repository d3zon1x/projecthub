"""FastAPI dependencies shared by every module: settings, database session, storage, current user."""

from collections.abc import Iterator
from typing import Annotated

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.database import DatabaseManager
from app.core.exceptions import AuthenticationError
from app.core.logging import set_current_user
from app.core.security import decode_access_token
from app.models.user import User
from app.repositories.user import UserRepository
from app.storage.base import StorageBackend

_bearer_scheme = HTTPBearer(auto_error=False)


def get_app_settings(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


def get_db_session(request: Request) -> Iterator[Session]:
    db_manager: DatabaseManager = request.app.state.db_manager
    with db_manager.session_factory() as session:
        yield session


def get_storage(request: Request) -> StorageBackend:
    storage: StorageBackend = request.app.state.storage
    return storage


SettingsDep = Annotated[Settings, Depends(get_app_settings)]
SessionDep = Annotated[Session, Depends(get_db_session)]
StorageDep = Annotated[StorageBackend, Depends(get_storage)]


def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer_scheme)],
    session: SessionDep,
    settings: SettingsDep,
) -> User:
    if credentials is None:
        raise AuthenticationError("Missing or invalid Authorization header")

    claims = decode_access_token(credentials.credentials, settings)
    user = UserRepository(session).get_by_id(claims.user_id)
    if user is None:
        raise AuthenticationError("Authenticated user no longer exists")
    # A password reset signs out every session: tokens issued before it (to the second) are refused.
    changed_at = user.password_changed_at
    if changed_at is not None and claims.issued_at < int(changed_at.timestamp()):
        raise AuthenticationError("Your password was changed. Sign in again.")
    set_current_user(user.id)
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]
