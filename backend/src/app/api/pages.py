from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, Query, status

from app.core.dependencies import CurrentUser, SessionDep, SettingsDep, StorageDep
from app.core.openapi import REVISION_CONFLICT_RESPONSE, error_responses
from app.core.types import DbText, IdPath, LimitQuery
from app.repositories.attachment import AttachmentRepository
from app.repositories.page import PageRepository
from app.repositories.page_version import PageVersionRepository
from app.repositories.project import ProjectRepository
from app.schemas.page import (
    PageCreateRequest,
    PageMoveRequest,
    PageResponse,
    PageSearchResultResponse,
    PageSummaryResponse,
    PageUpdateRequest,
    TrashedPageResponse,
)
from app.services.page import PageService
from app.services.page_history import PageHistory
from app.services.permissions import ProjectPermissions

router = APIRouter(tags=["pages"])


def get_page_history(session: SessionDep, settings: SettingsDep) -> PageHistory:
    return PageHistory(
        versions=PageVersionRepository(session),
        snapshot_interval=timedelta(seconds=settings.version_snapshot_interval_seconds),
    )


PageHistoryDep = Annotated[PageHistory, Depends(get_page_history)]


def get_page_service(session: SessionDep, history: PageHistoryDep, storage: StorageDep) -> PageService:
    return PageService(
        session=session,
        pages=PageRepository(session),
        permissions=ProjectPermissions(ProjectRepository(session)),
        history=history,
        attachments=AttachmentRepository(session),
        storage=storage,
    )


PageServiceDep = Annotated[PageService, Depends(get_page_service)]


@router.post(
    "/projects/{project_id}/pages",
    response_model=PageResponse,
    status_code=status.HTTP_201_CREATED,
    responses=error_responses(
        status.HTTP_400_BAD_REQUEST,
        status.HTTP_401_UNAUTHORIZED,
        status.HTTP_403_FORBIDDEN,
        status.HTTP_404_NOT_FOUND,
    ),
)
def create_page(
    project_id: IdPath,
    payload: PageCreateRequest,
    current_user: CurrentUser,
    service: PageServiceDep,
) -> PageResponse:
    page = service.create(
        project_id=project_id,
        user_id=current_user.id,
        title=payload.title,
        parent_id=payload.parent_id,
    )
    return PageResponse.model_validate(page)


SearchQuery = Annotated[
    DbText | None,
    Query(
        min_length=1,
        max_length=200,
        description="Full-text search over title and content; results are ordered by relevance",
    ),
]


@router.get(
    "/projects/{project_id}/pages",
    response_model=list[PageSearchResultResponse] | list[PageSummaryResponse],
    responses=error_responses(
        status.HTTP_401_UNAUTHORIZED,
        status.HTTP_403_FORBIDDEN,
        status.HTTP_404_NOT_FOUND,
    ),
)
def list_pages(
    project_id: IdPath,
    current_user: CurrentUser,
    service: PageServiceDep,
    q: SearchQuery = None,
    limit: LimitQuery = 20,
) -> list[PageSearchResultResponse] | list[PageSummaryResponse]:
    """Without ``q``: every page as a flat tree. With ``q``: the best ``limit`` matches with snippets."""
    if q is None:
        pages = service.list_for_project(project_id=project_id, user_id=current_user.id)
        return [PageSummaryResponse.model_validate(page) for page in pages]

    results = service.search(project_id=project_id, user_id=current_user.id, query=q, limit=limit)
    return [PageSearchResultResponse.from_page(result.page, snippet=result.snippet) for result in results]


@router.get(
    "/projects/{project_id}/trash",
    response_model=list[TrashedPageResponse],
    responses=error_responses(
        status.HTTP_401_UNAUTHORIZED,
        status.HTTP_403_FORBIDDEN,
        status.HTTP_404_NOT_FOUND,
    ),
)
def list_trash(project_id: IdPath, current_user: CurrentUser, service: PageServiceDep) -> list[TrashedPageResponse]:
    pages = service.list_trash(project_id=project_id, user_id=current_user.id)
    return [TrashedPageResponse.model_validate(page) for page in pages]


@router.get(
    "/pages/{page_id}",
    response_model=PageResponse,
    responses=error_responses(
        status.HTTP_401_UNAUTHORIZED,
        status.HTTP_403_FORBIDDEN,
        status.HTTP_404_NOT_FOUND,
    ),
)
def get_page(page_id: IdPath, current_user: CurrentUser, service: PageServiceDep) -> PageResponse:
    page = service.get(page_id=page_id, user_id=current_user.id)
    return PageResponse.model_validate(page)


@router.patch(
    "/pages/{page_id}",
    response_model=PageResponse,
    responses={
        **error_responses(
            status.HTTP_401_UNAUTHORIZED,
            status.HTTP_403_FORBIDDEN,
            status.HTTP_404_NOT_FOUND,
        ),
        **REVISION_CONFLICT_RESPONSE,
    },
)
def update_page(
    page_id: IdPath,
    payload: PageUpdateRequest,
    current_user: CurrentUser,
    service: PageServiceDep,
) -> PageResponse:
    page = service.update(
        page_id=page_id,
        user_id=current_user.id,
        base_revision=payload.base_revision,
        title=payload.title,
        content_md=payload.content_md,
    )
    return PageResponse.model_validate(page)


@router.patch(
    "/pages/{page_id}/move",
    response_model=PageResponse,
    responses=error_responses(
        status.HTTP_400_BAD_REQUEST,
        status.HTTP_401_UNAUTHORIZED,
        status.HTTP_403_FORBIDDEN,
        status.HTTP_404_NOT_FOUND,
    ),
)
def move_page(
    page_id: IdPath,
    payload: PageMoveRequest,
    current_user: CurrentUser,
    service: PageServiceDep,
) -> PageResponse:
    page = service.move(
        page_id=page_id,
        user_id=current_user.id,
        parent_id=payload.parent_id,
        position=payload.position,
    )
    return PageResponse.model_validate(page)


@router.delete(
    "/pages/{page_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=error_responses(
        status.HTTP_401_UNAUTHORIZED,
        status.HTTP_403_FORBIDDEN,
        status.HTTP_404_NOT_FOUND,
    ),
)
def move_page_to_trash(page_id: IdPath, current_user: CurrentUser, service: PageServiceDep) -> None:
    """Soft-delete the page and its descendants."""
    service.move_to_trash(page_id=page_id, user_id=current_user.id)


@router.post(
    "/pages/{page_id}/restore",
    response_model=PageResponse,
    responses=error_responses(
        status.HTTP_401_UNAUTHORIZED,
        status.HTTP_403_FORBIDDEN,
        status.HTTP_404_NOT_FOUND,
        status.HTTP_409_CONFLICT,
    ),
)
def restore_page(page_id: IdPath, current_user: CurrentUser, service: PageServiceDep) -> PageResponse:
    """Restore the page with its descendants; it goes to the root if its parent is still in the trash."""
    page = service.restore(page_id=page_id, user_id=current_user.id)
    return PageResponse.model_validate(page)


@router.delete(
    "/pages/{page_id}/permanent",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=error_responses(
        status.HTTP_401_UNAUTHORIZED,
        status.HTTP_403_FORBIDDEN,
        status.HTTP_404_NOT_FOUND,
        status.HTTP_409_CONFLICT,
    ),
)
def delete_page_permanently(page_id: IdPath, current_user: CurrentUser, service: PageServiceDep) -> None:
    """Delete a trashed page and its descendants for good."""
    service.delete_permanently(page_id=page_id, user_id=current_user.id)
