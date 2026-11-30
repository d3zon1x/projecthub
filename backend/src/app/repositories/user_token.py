from datetime import datetime

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.models.user_token import TokenPurpose, UserToken


class UserTokenRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def add(self, *, user_id: int, purpose: TokenPurpose, token_hash: str, email: str, expires_at: datetime) -> None:
        self._session.add(
            UserToken(
                user_id=user_id,
                purpose=purpose.value,
                token_hash=token_hash,
                email=email,
                expires_at=expires_at,
            ),
        )
        self._session.flush()

    def get_usable(self, *, token_hash: str, purpose: TokenPurpose) -> UserToken | None:
        """The token if it has not been used and has not expired (by the database clock); locked for update."""
        stmt = (
            select(UserToken)
            .where(
                UserToken.token_hash == token_hash,
                UserToken.purpose == purpose.value,
                UserToken.used_at.is_(None),
                UserToken.expires_at > func.now(),
            )
            .with_for_update()
        )
        return self._session.scalar(stmt)

    def use_all(self, *, user_id: int, purpose: TokenPurpose) -> None:
        """Mark every unused token of this purpose as used: after a new one is sent, or after one is used."""
        stmt = (
            update(UserToken)
            .where(UserToken.user_id == user_id, UserToken.purpose == purpose.value, UserToken.used_at.is_(None))
            .values(used_at=func.now())
            .execution_options(synchronize_session=False)
        )
        self._session.execute(stmt)
