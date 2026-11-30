from datetime import datetime

from psycopg.errors import UniqueViolation
from sqlalchemy import ColumnElement, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.project import ProjectRole
from app.models.project_invitation import PENDING_INVITATION_INDEX, ProjectInvitation
from app.models.user import User


def _is_pending() -> ColumnElement[bool]:
    """Neither accepted nor revoked; it may still have expired."""
    return ProjectInvitation.accepted_at.is_(None) & ProjectInvitation.revoked_at.is_(None)


class ProjectInvitationRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def get_pending(self, *, project_id: int, email: str, for_update: bool = False) -> ProjectInvitation | None:
        stmt = select(ProjectInvitation).where(
            ProjectInvitation.project_id == project_id,
            ProjectInvitation.email == email,
            _is_pending(),
        )
        return self._session.scalar(stmt.with_for_update() if for_update else stmt)

    def get_pending_by_id(self, *, project_id: int, invitation_id: int) -> ProjectInvitation | None:
        stmt = select(ProjectInvitation).where(
            ProjectInvitation.id == invitation_id,
            ProjectInvitation.project_id == project_id,
            _is_pending(),
        )
        return self._session.scalar(stmt.with_for_update())

    def get_usable_by_token_hash(self, token_hash: str, *, for_update: bool = False) -> ProjectInvitation | None:
        """Pending and not expired (by the database clock)."""
        stmt = select(ProjectInvitation).where(
            ProjectInvitation.token_hash == token_hash,
            ProjectInvitation.expires_at > func.now(),
            _is_pending(),
        )
        return self._session.scalar(stmt.with_for_update() if for_update else stmt)

    def list_pending(self, project_id: int) -> list[tuple[ProjectInvitation, str | None]]:
        """Pending invitations (expired ones too) with the inviter's login, newest first."""
        stmt = (
            select(ProjectInvitation, User.login)
            .outerjoin(User, User.id == ProjectInvitation.invited_by)
            .where(ProjectInvitation.project_id == project_id, _is_pending())
            .order_by(ProjectInvitation.created_at.desc(), ProjectInvitation.id.desc())
        )
        return [(invitation, login) for invitation, login in self._session.execute(stmt)]

    def add_pending(
        self,
        *,
        project_id: int,
        email: str,
        role: ProjectRole,
        token_hash: str,
        invited_by: int,
        expires_at: datetime,
    ) -> ProjectInvitation | None:
        """Insert inside a savepoint; ``None`` when another pending invitation for the address appeared."""
        invitation = ProjectInvitation(
            project_id=project_id,
            email=email,
            role=role,
            token_hash=token_hash,
            invited_by=invited_by,
            expires_at=expires_at,
        )
        try:
            with self._session.begin_nested():
                self._session.add(invitation)
        except IntegrityError as error:
            violated = error.orig.diag.constraint_name if isinstance(error.orig, UniqueViolation) else None
            if violated != PENDING_INVITATION_INDEX:
                raise
            return None
        return invitation

    def renew(self, invitation: ProjectInvitation, *, token_hash: str, invited_by: int, expires_at: datetime) -> None:
        """A new token and expiry: the old link stops working."""
        invitation.token_hash = token_hash
        invitation.invited_by = invited_by
        invitation.expires_at = expires_at
        self._session.flush()

    def mark_accepted(self, invitation: ProjectInvitation) -> None:
        invitation.accepted_at = func.now()
        self._session.flush()

    def revoke(self, invitation: ProjectInvitation) -> None:
        invitation.revoked_at = func.now()
        self._session.flush()

    def close_pending_for(self, *, project_id: int, email: str) -> None:
        """Mark a pending invitation as accepted once the address's owner joined another way."""
        stmt = (
            update(ProjectInvitation)
            .where(ProjectInvitation.project_id == project_id, ProjectInvitation.email == email, _is_pending())
            .values(accepted_at=func.now())
            .execution_options(synchronize_session=False)
        )
        self._session.execute(stmt)
