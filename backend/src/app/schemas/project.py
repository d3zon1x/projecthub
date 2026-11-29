from datetime import datetime
from typing import Self

from pydantic import BaseModel, Field

from app.core.types import DbText
from app.models.project import Project, ProjectRole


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
