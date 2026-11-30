from datetime import datetime
from typing import Literal, Self

from pydantic import BaseModel, EmailStr, Field

from app.core.types import DbText
from app.models.project import Project, ProjectRole
from app.models.user import MAX_EMAIL_LENGTH


class ProjectUpsertRequest(BaseModel):
    name: DbText = Field(min_length=1, max_length=120)
    description: DbText = Field(default="", max_length=4000)


class ProjectResponse(BaseModel):
    id: int
    name: str
    description: str
    role: ProjectRole
    created_at: datetime
    updated_at: datetime

    @classmethod
    def from_project(cls, project: Project, role: ProjectRole) -> Self:
        return cls(
            id=project.id,
            name=project.name,
            description=project.description,
            role=role,
            created_at=project.created_at,
            updated_at=project.updated_at,
        )


class AddMemberRequest(BaseModel):
    login: DbText = Field(min_length=1, max_length=64)


class MemberResponse(BaseModel):
    project_id: int
    login: str
    role: ProjectRole


class InviteRequest(BaseModel):
    email: EmailStr = Field(max_length=MAX_EMAIL_LENGTH)


class InvitationResponse(BaseModel):
    """A pending invitation. Its token is only in the email, never in a response."""

    id: int
    email: str
    role: ProjectRole
    invited_by: str | None = Field(description="Login of the member who sent it last")
    created_at: datetime
    expires_at: datetime
    expired: bool


class InviteResultResponse(BaseModel):
    outcome: Literal["added", "invited"] = Field(
        description="added: a verified account with the address joined at once; invited: a link was emailed",
    )
    member: MemberResponse | None = None
    invitation: InvitationResponse | None = None


class InvitationPreviewResponse(BaseModel):
    project_name: str
    invited_by: str | None
    email: str
    expires_at: datetime


class AcceptedInvitationResponse(BaseModel):
    project_id: int
