from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Path, Request, status

from app.api.auth import AccountMailerDep, limit_account_emails
from app.core.dependencies import CurrentUser, SessionDep
from app.core.openapi import error_responses
from app.core.types import IdPath
from app.models.project import ProjectRole
from app.models.project_invitation import ProjectInvitation
from app.repositories.project import ProjectRepository
from app.repositories.project_invitation import ProjectInvitationRepository
from app.repositories.user import UserRepository
from app.schemas.project import (
    AcceptedInvitationResponse,
    InvitationPreviewResponse,
    InvitationResponse,
    InviteRequest,
    InviteResultResponse,
    MemberResponse,
)
from app.services.auth import normalize_email
from app.services.invitation import InvitationService
from app.services.permissions import ProjectPermissions

router = APIRouter(tags=["invitations"])


def get_invitation_service(session: SessionDep, mailer: AccountMailerDep) -> InvitationService:
    projects = ProjectRepository(session)
    return InvitationService(
        session=session,
        projects=projects,
        users=UserRepository(session),
        invitations=ProjectInvitationRepository(session),
        permissions=ProjectPermissions(projects),
        mailer=mailer,
    )


InvitationServiceDep = Annotated[InvitationService, Depends(get_invitation_service)]

TokenPath = Annotated[str, Path(min_length=1, max_length=128, description="The token from the invitation email")]

OWNER_ERRORS = (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN, status.HTTP_404_NOT_FOUND)


def _invitation(invitation: ProjectInvitation, invited_by: str | None) -> InvitationResponse:
    return InvitationResponse(
        id=invitation.id,
        email=invitation.email,
        role=invitation.role,
        invited_by=invited_by,
        created_at=invitation.created_at,
        expires_at=invitation.expires_at,
        expired=invitation.expires_at <= datetime.now(UTC),
    )


@router.post(
    "/projects/{project_id}/invitations",
    response_model=InviteResultResponse,
    status_code=status.HTTP_201_CREATED,
    responses=error_responses(*OWNER_ERRORS, status.HTTP_409_CONFLICT, status.HTTP_429_TOO_MANY_REQUESTS),
)
def invite_by_email(
    project_id: IdPath,
    payload: InviteRequest,
    request: Request,
    current_user: CurrentUser,
    service: InvitationServiceDep,
) -> InviteResultResponse:
    """Add a verified account with this address at once, or email an invitation link (owner only)."""
    limit_account_emails(request, f"invite:{project_id}:{normalize_email(payload.email)}")
    outcome = service.invite(project_id=project_id, user_id=current_user.id, email=payload.email)
    if outcome.added_login is not None:
        member = MemberResponse(project_id=project_id, login=outcome.added_login, role=ProjectRole.PARTICIPANT)
        return InviteResultResponse(outcome="added", member=member)
    if outcome.invitation is None:
        raise RuntimeError("An invitation outcome has a member or an invitation")
    return InviteResultResponse(outcome="invited", invitation=_invitation(outcome.invitation, current_user.login))


@router.get(
    "/projects/{project_id}/invitations",
    response_model=list[InvitationResponse],
    responses=error_responses(*OWNER_ERRORS),
)
def list_invitations(
    project_id: IdPath,
    current_user: CurrentUser,
    service: InvitationServiceDep,
) -> list[InvitationResponse]:
    """Invitations not yet accepted or revoked, expired ones included (owner only)."""
    pending = service.list_pending(project_id=project_id, user_id=current_user.id)
    return [_invitation(invitation, login) for invitation, login in pending]


@router.post(
    "/projects/{project_id}/invitations/{invitation_id}/resend",
    response_model=InvitationResponse,
    responses=error_responses(*OWNER_ERRORS, status.HTTP_429_TOO_MANY_REQUESTS),
)
def resend_invitation(
    project_id: IdPath,
    invitation_id: IdPath,
    request: Request,
    current_user: CurrentUser,
    service: InvitationServiceDep,
) -> InvitationResponse:
    """Email a new link that works for another 7 days; the previous link stops working."""
    limit_account_emails(request, f"invitation:{invitation_id}")
    invitation = service.resend(project_id=project_id, user_id=current_user.id, invitation_id=invitation_id)
    return _invitation(invitation, current_user.login)


@router.delete(
    "/projects/{project_id}/invitations/{invitation_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=error_responses(*OWNER_ERRORS),
)
def revoke_invitation(
    project_id: IdPath,
    invitation_id: IdPath,
    current_user: CurrentUser,
    service: InvitationServiceDep,
) -> None:
    service.revoke(project_id=project_id, user_id=current_user.id, invitation_id=invitation_id)


@router.get(
    "/invitations/{token}",
    response_model=InvitationPreviewResponse,
    responses=error_responses(status.HTTP_404_NOT_FOUND),
)
def preview_invitation(token: TokenPath, service: InvitationServiceDep) -> InvitationPreviewResponse:
    """Who invited the address to which project; no sign-in needed (the token is the credential)."""
    preview = service.preview(token=token)
    return InvitationPreviewResponse(
        project_name=preview.project_name,
        invited_by=preview.inviter_login,
        email=preview.email,
        expires_at=preview.expires_at,
    )


@router.post(
    "/invitations/{token}/accept",
    response_model=AcceptedInvitationResponse,
    responses=error_responses(*OWNER_ERRORS),
)
def accept_invitation(
    token: TokenPath,
    current_user: CurrentUser,
    service: InvitationServiceDep,
) -> AcceptedInvitationResponse:
    """Join the project; the signed-in account's email must be the invited address."""
    return AcceptedInvitationResponse(project_id=service.accept(token=token, user=current_user))
