from typing import Annotated

from fastapi import APIRouter, Depends, Response, status

from app.api.pages import PageHistoryDep, PageServiceDep
from app.core.dependencies import CurrentUser, SessionDep
from app.core.openapi import REVISION_CONFLICT_RESPONSE, error_responses
from app.core.types import IdPath, LimitQuery, OffsetQuery
from app.repositories.page_version import PageVersionRepository
from app.schemas.page import PageResponse
from app.schemas.page_version import BaseRevisionRequest, PageVersionResponse, PageVersionSummaryResponse
from app.services.page_version import PageVersionService

router = APIRouter(prefix="/pages/{page_id}/versions", tags=["page versions"])


def get_page_version_service(
    session: SessionDep,
    pages: PageServiceDep,
    history: PageHistoryDep,
) -> PageVersionService:
    return PageVersionService(
        session=session,
        pages=pages,
        versions=PageVersionRepository(session),
        history=history,
    )


PageVersionServiceDep = Annotated[PageVersionService, Depends(get_page_version_service)]

PAGE_ERRORS = error_responses(status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN, status.HTTP_404_NOT_FOUND)


@router.post(
    "",
    response_model=PageVersionResponse,
    status_code=status.HTTP_201_CREATED,
    responses={
        status.HTTP_200_OK: {"model": PageVersionResponse, "description": "This revision was already saved"},
        **PAGE_ERRORS,
        **REVISION_CONFLICT_RESPONSE,
    },
)
def create_version(
    page_id: IdPath,
    payload: BaseRevisionRequest,
    current_user: CurrentUser,
    service: PageVersionServiceDep,
    response: Response,
) -> PageVersionResponse:
    """Save the current state of the page as a version: 201 if created, 200 if it already existed."""
    version, created = service.create(page_id=page_id, user_id=current_user.id, base_revision=payload.base_revision)
    if not created:
        response.status_code = status.HTTP_200_OK
    return PageVersionResponse.from_version(version)


@router.get("", response_model=list[PageVersionSummaryResponse], responses=PAGE_ERRORS)
def list_versions(
    page_id: IdPath,
    current_user: CurrentUser,
    service: PageVersionServiceDep,
    limit: LimitQuery = 50,
    offset: OffsetQuery = 0,
) -> list[PageVersionSummaryResponse]:
    """Versions of the page without content, newest first."""
    versions = service.list_for_page(page_id=page_id, user_id=current_user.id, limit=limit, offset=offset)
    return [PageVersionSummaryResponse.from_version(version) for version in versions]


@router.get("/{version_id}", response_model=PageVersionResponse, responses=PAGE_ERRORS)
def get_version(
    page_id: IdPath,
    version_id: IdPath,
    current_user: CurrentUser,
    service: PageVersionServiceDep,
) -> PageVersionResponse:
    version = service.get(page_id=page_id, version_id=version_id, user_id=current_user.id)
    return PageVersionResponse.from_version(version)


@router.post(
    "/{version_id}/restore",
    response_model=PageResponse,
    responses={**PAGE_ERRORS, **REVISION_CONFLICT_RESPONSE},
)
def restore_version(
    page_id: IdPath,
    version_id: IdPath,
    payload: BaseRevisionRequest,
    current_user: CurrentUser,
    service: PageVersionServiceDep,
) -> PageResponse:
    """Save the current state, then apply the version as a new revision; history is never rewritten."""
    page = service.restore(
        page_id=page_id,
        version_id=version_id,
        user_id=current_user.id,
        base_revision=payload.base_revision,
    )
    return PageResponse.model_validate(page)
