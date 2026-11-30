from datetime import datetime

from sqlalchemy import DateTime, Index, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

MAX_EMAIL_LENGTH = 254
"""Longest address that fits an SMTP path (RFC 5321)."""

LOGIN_UNIQUE_CONSTRAINT = "users_login_key"
EMAIL_UNIQUE_INDEX = "uq_users_email_lower"


class User(Base):
    """An account. ``email`` is empty for accounts created before emails were required, and for Google
    accounts whose address another account already uses."""

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    login: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    password_hash: Mapped[str | None] = mapped_column(String(255))
    """Empty for accounts created by signing in with Google, until a password is set (via reset)."""
    email: Mapped[str | None] = mapped_column(String(MAX_EMAIL_LENGTH))
    """Stored lowercased; unique without regard to case."""
    email_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    password_changed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    """Access tokens issued before this moment are no longer accepted."""
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )


Index(EMAIL_UNIQUE_INDEX, func.lower(User.__table__.c.email), unique=True)
