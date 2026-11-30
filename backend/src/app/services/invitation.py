from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session

from app.core.exceptions import ConflictError, NotFoundError, PermissionDeniedError
from app.core.security import generate_token, hash_token
from app.email.mailer import AccountMailer
from app.models.project import Project, ProjectRole
from app.models.project_invitation import ProjectInvitation
from app.models.user import User
from app.repositories.project import ProjectRepository
from app.repositories.project_invitation import ProjectInvitationRepository
from app.repositories.user import UserRepository
from app.services.auth import normalize_email
from app.services.permissions import ProjectPermissions, require_verified_email

INVITATION_LIFETIME = timedelta(days=7)
INVALID_INVITATION = "This invitation is no longer valid"


@dataclass(frozen=True, slots=True)
class InviteOutcome:
    """Either the address belonged to a verified account, which was added, or an invitation was sent."""

    added_login: str | None = None
    invitation: ProjectInvitation | None = None


@dataclass(frozen=True, slots=True)
class InvitationPreview:
    project_name: str
    inviter_login: str | None
    email: str
    expires_at: datetime


class InvitationService:
    """Adding people to a project by email address.

    A verified account with the address is added at once and told by email. Anyone else gets an
    invitation link (7 days) to sign up or sign in with that address and accept it.
    """

    def __init__(
        self,
        *,
        session: Session,
        projects: ProjectRepository,
        users: UserRepository,
        invitations: ProjectInvitationRepository,
        permissions: ProjectPermissions,
        mailer: AccountMailer,
    ) -> None:
        self._session = session
        self._projects = projects
        self._users = users
        self._invitations = invitations
        self._permissions = permissions
        self._mailer = mailer

    def invite(self, *, project_id: int, user_id: int, email: str) -> InviteOutcome:
        project, inviter = self._require_inviter(project_id=project_id, user_id=user_id)
        address = normalize_email(email)

        invitee = self._users.get_by_email(address)
        if invitee is not None and invitee.email_verified_at is not None:
            added = self._projects.add_member(project_id=project.id, user_id=invitee.id, role=ProjectRole.PARTICIPANT)
            if added is None:
                raise ConflictError("User is already a member of the project")
            self._invitations.close_pending_for(project_id=project.id, email=address)
            self._mailer.send_added_to_project(
                to=address,
                login=invitee.login,
                inviter=inviter.login,
                project_name=project.name,
                project_id=project.id,
            )
            self._session.commit()
            return InviteOutcome(added_login=invitee.login)

        invitation = self._send_invitation(project, inviter, address)
        self._session.commit()
        return InviteOutcome(invitation=invitation)

    def list_pending(self, *, project_id: int, user_id: int) -> list[tuple[ProjectInvitation, str | None]]:
        self._permissions.require_owner(project_id=project_id, user_id=user_id, action="see invitations")
        return self._invitations.list_pending(project_id)

    def resend(self, *, project_id: int, user_id: int, invitation_id: int) -> ProjectInvitation:
        """A new link valid for another 7 days; the previous link stops working."""
        project, inviter = self._require_inviter(project_id=project_id, user_id=user_id)
        invitation = self._get_pending(project_id=project_id, invitation_id=invitation_id)
        self._renew_and_send(invitation, project, inviter)
        self._session.commit()
        return invitation

    def revoke(self, *, project_id: int, user_id: int, invitation_id: int) -> None:
        self._permissions.require_owner(project_id=project_id, user_id=user_id, action="revoke invitations")
        invitation = self._get_pending(project_id=project_id, invitation_id=invitation_id)
        self._invitations.revoke(invitation)
        self._session.commit()

    def preview(self, *, token: str) -> InvitationPreview:
        """What the invitation page shows before signing in; any unusable link is the same 404."""
        invitation = self._invitations.get_usable_by_token_hash(hash_token(token))
        project = self._projects.get(invitation.project_id) if invitation is not None else None
        if invitation is None or project is None:
            raise NotFoundError(INVALID_INVITATION)
        inviter = self._users.get_by_id(invitation.invited_by) if invitation.invited_by is not None else None
        return InvitationPreview(
            project_name=project.name,
            inviter_login=inviter.login if inviter is not None else None,
            email=invitation.email,
            expires_at=invitation.expires_at,
        )

    def accept(self, *, token: str, user: User) -> int:
        """Join the project as the invited address; returns the project id. Accepting twice is harmless.

        The link was emailed to the address, so opening it proves the address like a verification link.
        """
        invitation = self._invitations.get_usable_by_token_hash(hash_token(token), for_update=True)
        if invitation is None:
            raise NotFoundError(INVALID_INVITATION)
        if user.email != invitation.email:
            raise PermissionDeniedError(
                f"This invitation was sent to {invitation.email}. Sign in with that account to accept it.",
            )
        if user.email_verified_at is None:
            self._users.mark_email_verified(user)
        self._projects.add_member(project_id=invitation.project_id, user_id=user.id, role=invitation.role)
        self._invitations.mark_accepted(invitation)
        self._session.commit()
        return invitation.project_id

    def _require_inviter(self, *, project_id: int, user_id: int) -> tuple[Project, User]:
        access = self._permissions.require_owner(project_id=project_id, user_id=user_id, action="add members")
        inviter = require_verified_email(self._users.get_by_id(user_id))
        return access.project, inviter

    def _get_pending(self, *, project_id: int, invitation_id: int) -> ProjectInvitation:
        invitation = self._invitations.get_pending_by_id(project_id=project_id, invitation_id=invitation_id)
        if invitation is None:
            raise NotFoundError("Invitation not found")
        return invitation

    def _send_invitation(self, project: Project, inviter: User, address: str) -> ProjectInvitation:
        """Create the pending invitation, or renew the one that exists (also when created concurrently)."""
        existing = self._invitations.get_pending(project_id=project.id, email=address, for_update=True)
        if existing is not None:
            self._renew_and_send(existing, project, inviter)
            return existing

        token = generate_token()
        created = self._invitations.add_pending(
            project_id=project.id,
            email=address,
            role=ProjectRole.PARTICIPANT,
            token_hash=hash_token(token),
            invited_by=inviter.id,
            expires_at=datetime.now(UTC) + INVITATION_LIFETIME,
        )
        if created is None:
            raced = self._invitations.get_pending(project_id=project.id, email=address, for_update=True)
            if raced is None:
                raise ConflictError("The invitation changed meanwhile, try again")
            self._renew_and_send(raced, project, inviter)
            return raced
        self._mailer.send_invitation(to=address, inviter=inviter.login, project_name=project.name, token=token)
        return created

    def _renew_and_send(self, invitation: ProjectInvitation, project: Project, inviter: User) -> None:
        token = generate_token()
        self._invitations.renew(
            invitation,
            token_hash=hash_token(token),
            invited_by=inviter.id,
            expires_at=datetime.now(UTC) + INVITATION_LIFETIME,
        )
        self._mailer.send_invitation(
            to=invitation.email,
            inviter=inviter.login,
            project_name=project.name,
            token=token,
        )
