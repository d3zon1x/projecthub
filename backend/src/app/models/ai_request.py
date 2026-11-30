from datetime import datetime
from enum import StrEnum

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class AiRequestStatus(StrEnum):
    COMPLETED = "completed"
    FAILED = "failed"
    """The provider failed, refused or timed out."""
    REJECTED = "rejected"
    """The answer was not accepted, e.g. formatting changed the wording twice."""
    CANCELLED = "cancelled"
    """The client went away before the answer was complete."""


class AiRequest(Base):
    """Usage log of the AI assistant: sizes, tokens, timing and outcome, never the text itself."""

    __tablename__ = "ai_requests"
    __table_args__ = (
        CheckConstraint(
            "status IN ('completed', 'failed', 'rejected', 'cancelled')",
            name="ai_request_status",
        ),
        Index("ix_ai_requests_user_id_created_at", "user_id", "created_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("users.id", ondelete="SET NULL"))
    page_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("pages.id", ondelete="SET NULL"))
    action: Mapped[str] = mapped_column(String(20), nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False)
    input_chars: Mapped[int] = mapped_column(Integer, nullable=False)
    output_chars: Mapped[int] = mapped_column(Integer, nullable=False)
    prompt_tokens: Mapped[int | None] = mapped_column(Integer)
    completion_tokens: Mapped[int | None] = mapped_column(Integer)
    duration_ms: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
