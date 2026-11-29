from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, Field

from app.api.dependencies import get_current_user, get_project_repository
from app.errors import (
    AlreadyProjectMemberError,
    NoAccessError,
    OwnerRequiredError,
    ProjectNotFoundError,
    UserNotFoundError,
)
from app.models import Project, ProjectRole, User
from app.repositories.project import ProjectRepository

router = APIRouter(prefix="/projects", tags=["projects"])


class ProjectUpsertRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=4000)


class ProjectResponse(BaseModel):
    id: int
    name: str
    description: str
    role: ProjectRole
    created_at: datetime
    updated_at: datetime

    @classmethod
    def from_model(cls, project: Project, role: ProjectRole) -> "ProjectResponse":
        return cls(
            id=project.id,
            name=project.name,
            description=project.description,
            role=role,
            created_at=project.created_at,
            updated_at=project.updated_at,
        )


class AddMemberRequest(BaseModel):
    login: str = Field(min_length=1, max_length=64)


class MemberResponse(BaseModel):
    project_id: int
    login: str
    role: ProjectRole


@router.post("", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED)
def create_project(
    payload: ProjectUpsertRequest,
    current_user: Annotated[User, Depends(get_current_user)],
    project_repo: Annotated[ProjectRepository, Depends(get_project_repository)],
) -> ProjectResponse:
    project, role = project_repo.create(
        owner_id=current_user.id,
        name=payload.name,
        description=payload.description,
    )
    return ProjectResponse.from_model(project, role)


@router.get("", response_model=list[ProjectResponse], status_code=status.HTTP_200_OK)
def list_projects(
    current_user: Annotated[User, Depends(get_current_user)],
    project_repo: Annotated[ProjectRepository, Depends(get_project_repository)],
) -> list[ProjectResponse]:
    items = project_repo.list_for_user(current_user.id)
    return [ProjectResponse.from_model(project, role) for project, role in items]


@router.get("/{project_id}", response_model=ProjectResponse, status_code=status.HTTP_200_OK)
def get_project(
    project_id: int,
    current_user: Annotated[User, Depends(get_current_user)],
    project_repo: Annotated[ProjectRepository, Depends(get_project_repository)],
) -> ProjectResponse:
    try:
        project, role = project_repo.get_for_user(project_id=project_id, user_id=current_user.id)
        return ProjectResponse.from_model(project, role)
    except ProjectNotFoundError as e:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        ) from e
    except NoAccessError as e:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User has no access to this project",
        ) from e


@router.put("/{project_id}", response_model=ProjectResponse, status_code=status.HTTP_200_OK)
def update_project(
    project_id: int,
    payload: ProjectUpsertRequest,
    current_user: Annotated[User, Depends(get_current_user)],
    project_repo: Annotated[ProjectRepository, Depends(get_project_repository)],
) -> ProjectResponse:
    try:
        project, role = project_repo.update(
            project_id=project_id,
            user_id=current_user.id,
            name=payload.name,
            description=payload.description,
        )
        return ProjectResponse.from_model(project, role)
    except ProjectNotFoundError as e:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        ) from e
    except NoAccessError as e:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User has no access to this project",
        ) from e


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(
    project_id: int,
    current_user: Annotated[User, Depends(get_current_user)],
    project_repo: Annotated[ProjectRepository, Depends(get_project_repository)],
) -> Response:
    try:
        project_repo.delete(project_id=project_id, user_id=current_user.id)
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    except ProjectNotFoundError as e:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        ) from e
    except (NoAccessError, OwnerRequiredError) as e:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the project owner can delete the project",
        ) from e


@router.post("/{project_id}/members", response_model=MemberResponse, status_code=status.HTTP_201_CREATED)
def add_project_member(
    project_id: int,
    payload: AddMemberRequest,
    current_user: Annotated[User, Depends(get_current_user)],
    project_repo: Annotated[ProjectRepository, Depends(get_project_repository)],
) -> MemberResponse:
    try:
        role = project_repo.add_member(
            project_id=project_id,
            owner_id=current_user.id,
            target_login=payload.login,
        )
        return MemberResponse(project_id=project_id, login=payload.login, role=role)
    except ProjectNotFoundError as e:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        ) from e
    except UserNotFoundError as e:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Target user not found",
        ) from e
    except (NoAccessError, OwnerRequiredError) as e:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the project owner can add members",
        ) from e
    except AlreadyProjectMemberError as e:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="User is already a member of the project",
        ) from e
