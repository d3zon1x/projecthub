from typing import Annotated

from fastapi import APIRouter, Depends, Path, status

from app.core.dependencies import CurrentUser, SessionDep, StorageDep
from app.core.openapi import error_responses
from app.core.types import DbText, IdPath
from app.repositories.attachment import AttachmentRepository
from app.repositories.project import ProjectRepository
from app.repositories.user import UserRepository
from app.schemas.project import AddMemberRequest, MemberResponse, ProjectResponse, ProjectUpsertRequest
from app.services.permissions import ProjectPermissions
from app.services.project import ProjectService

router = APIRouter(prefix="/projects", tags=["projects"])


def get_project_service(session: SessionDep, storage: StorageDep) -> ProjectService:
    projects = ProjectRepository(session)
    return ProjectService(
        session=session,
        projects=projects,
        users=UserRepository(session),
        permissions=ProjectPermissions(projects),
        attachments=AttachmentRepository(session),
        storage=storage,
    )


ProjectServiceDep = Annotated[ProjectService, Depends(get_project_service)]


@router.post(
    "",
    response_model=ProjectResponse,
    status_code=status.HTTP_201_CREATED,
    responses=error_responses(status.HTTP_401_UNAUTHORIZED),
)
def create_project(
    payload: ProjectUpsertRequest,
    current_user: CurrentUser,
    service: ProjectServiceDep,
) -> ProjectResponse:
    access = service.create(user_id=current_user.id, name=payload.name, description=payload.description)
    return ProjectResponse.from_project(access.project, access.role)


@router.get(
    "",
    response_model=list[ProjectResponse],
    responses=error_responses(status.HTTP_401_UNAUTHORIZED),
)
def list_projects(current_user: CurrentUser, service: ProjectServiceDep) -> list[ProjectResponse]:
    accesses = service.list_for_user(current_user.id)
    return [ProjectResponse.from_project(access.project, access.role) for access in accesses]


@router.get(
    "/{project_id}",
    response_model=ProjectResponse,
    responses=error_responses(
        status.HTTP_401_UNAUTHORIZED,
        status.HTTP_403_FORBIDDEN,
        status.HTTP_404_NOT_FOUND,
    ),
)
def get_project(project_id: IdPath, current_user: CurrentUser, service: ProjectServiceDep) -> ProjectResponse:
    access = service.get(project_id=project_id, user_id=current_user.id)
    return ProjectResponse.from_project(access.project, access.role)


@router.put(
    "/{project_id}",
    response_model=ProjectResponse,
    responses=error_responses(
        status.HTTP_401_UNAUTHORIZED,
        status.HTTP_403_FORBIDDEN,
        status.HTTP_404_NOT_FOUND,
    ),
)
def update_project(
    project_id: IdPath,
    payload: ProjectUpsertRequest,
    current_user: CurrentUser,
    service: ProjectServiceDep,
) -> ProjectResponse:
    access = service.update(
        project_id=project_id,
        user_id=current_user.id,
        name=payload.name,
        description=payload.description,
    )
    return ProjectResponse.from_project(access.project, access.role)


@router.delete(
    "/{project_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=error_responses(
        status.HTTP_401_UNAUTHORIZED,
        status.HTTP_403_FORBIDDEN,
        status.HTTP_404_NOT_FOUND,
    ),
)
def delete_project(project_id: IdPath, current_user: CurrentUser, service: ProjectServiceDep) -> None:
    service.delete(project_id=project_id, user_id=current_user.id)


@router.get(
    "/{project_id}/members",
    response_model=list[MemberResponse],
    responses=error_responses(
        status.HTTP_401_UNAUTHORIZED,
        status.HTTP_403_FORBIDDEN,
        status.HTTP_404_NOT_FOUND,
    ),
)
def list_project_members(
    project_id: IdPath,
    current_user: CurrentUser,
    service: ProjectServiceDep,
) -> list[MemberResponse]:
    """Members of the project: the owner first, then participants by login."""
    members = service.list_members(project_id=project_id, user_id=current_user.id)
    return [MemberResponse(project_id=project_id, login=login, role=role) for login, role in members]


@router.post(
    "/{project_id}/members",
    response_model=MemberResponse,
    status_code=status.HTTP_201_CREATED,
    responses=error_responses(
        status.HTTP_401_UNAUTHORIZED,
        status.HTTP_403_FORBIDDEN,
        status.HTTP_404_NOT_FOUND,
        status.HTTP_409_CONFLICT,
    ),
)
def add_project_member(
    project_id: IdPath,
    payload: AddMemberRequest,
    current_user: CurrentUser,
    service: ProjectServiceDep,
) -> MemberResponse:
    member = service.add_member(project_id=project_id, user_id=current_user.id, login=payload.login)
    return MemberResponse(project_id=member.project_id, login=payload.login, role=member.role)


@router.delete(
    "/{project_id}/members/{login}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=error_responses(
        status.HTTP_401_UNAUTHORIZED,
        status.HTTP_403_FORBIDDEN,
        status.HTTP_404_NOT_FOUND,
    ),
)
def remove_project_member(
    project_id: IdPath,
    login: Annotated[DbText, Path(min_length=1, max_length=64)],
    current_user: CurrentUser,
    service: ProjectServiceDep,
) -> None:
    """The owner removes a participant, or a participant leaves the project (their own login)."""
    service.remove_member(project_id=project_id, user_id=current_user.id, login=login)
