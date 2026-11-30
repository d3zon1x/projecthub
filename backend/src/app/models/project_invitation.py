from datetime import datetime

from sqlalchemy import DateTime, Enum, ForeignKey, Index, Integer, String, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.project import ProjectRole
from app.models.share_link import TOKEN_HASH_LENGTH
from app.models.user import MAX_EMAIL_LENGTH

PENDING_INVITATION_INDEX = "uq_project_invitations_pending"


class ProjectInvitation(Base):
    """An invitation to join a project, emailed to an address that has no verified account yet.

    Pending while neither accepted nor revoked; it can still expire. One pending invitation per project
    and address: inviting again renews it with a new token. Only the token's SHA-256 hash is stored.
    """

    __tablename__ = "project_invitations"
    __table_args__ = (
        Index(
            PENDING_INVITATION_INDEX,
            "project_id",
            "email",
            unique=True,
            postgresql_where=text("accepted_at IS NULL AND revoked_at IS NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    project_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("projects.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    email: Mapped[str] = mapped_column(String(MAX_EMAIL_LENGTH), nullable=False)
    """Lowercased."""
    role: Mapped[ProjectRole] = mapped_column(
        Enum(ProjectRole, name="invitation_role", native_enum=False, create_constraint=True),
        nullable=False,
    )
    token_hash: Mapped[str] = mapped_column(String(TOKEN_HASH_LENGTH), nullable=False, unique=True)
    invited_by: Mapped[int | None] = mapped_column(Integer, ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
