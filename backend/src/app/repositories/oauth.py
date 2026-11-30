from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import add_unless_duplicate
from app.models.oauth import LoginCode, OAuthIdentity


class OAuthIdentityRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def get_user_id(self, *, provider: str, subject: str) -> int | None:
        stmt = select(OAuthIdentity.user_id).where(OAuthIdentity.provider == provider, OAuthIdentity.subject == subject)
        return self._session.scalar(stmt)

    def link(self, *, provider: str, subject: str, user_id: int) -> bool:
        """Insert inside a savepoint; ``False`` when the external account is linked already (a parallel sign-in)."""
        return add_unless_duplicate(self._session, OAuthIdentity(provider=provider, subject=subject, user_id=user_id))


class LoginCodeRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def add(self, *, user_id: int, code_hash: str, browser_hash: str, redirect: str, expires_at: datetime) -> None:
        self._session.add(
            LoginCode(
                user_id=user_id,
                code_hash=code_hash,
                browser_hash=browser_hash,
                redirect=redirect,
                expires_at=expires_at,
            ),
        )
        self._session.flush()

    def take(self, code_hash: str) -> LoginCode | None:
        """The unused, unexpired code, marked as used in the same transaction (locked against a parallel use)."""
        stmt = (
            select(LoginCode)
            .where(LoginCode.code_hash == code_hash, LoginCode.used_at.is_(None), LoginCode.expires_at > func.now())
            .with_for_update()
        )
        code = self._session.scalar(stmt)
        if code is not None:
            code.used_at = func.now()
            self._session.flush()
        return code
