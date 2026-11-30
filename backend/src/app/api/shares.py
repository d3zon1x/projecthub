from typing import Annotated

from fastapi import APIRouter, Depends, status

from app.api.pages import PageServiceDep
from app.core.dependencies import CurrentUser, SessionDep
from app.core.openapi import error_responses
from app.core.types import IdPath
from app.repositories.share_link import ShareLinkRepository
from app.schemas.share import CreatedShareLinkResponse, ShareLinkCreateRequest, ShareLinkResponse
from app.services.share import ShareService

router = APIRouter(prefix="/pages/{page_id}/shares", tags=["shares"])


def get_share_service(session: SessionDep, pages: PageServiceDep) -> ShareService:
    return ShareService(session=session, pages=pages, share_links=ShareLinkRepository(session))


ShareServiceDep = Annotated[ShareService, Depends(get_share_service)]

ACCESS_ERRORS = (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN, status.HTTP_404_NOT_FOUND)


@router.post(
    "",
    response_model=CreatedShareLinkResponse,
    status_code=status.HTTP_201_CREATED,
    responses=error_responses(status.HTTP_400_BAD_REQUEST, *ACCESS_ERRORS),
)
def create_share_link(
    page_id: IdPath,
    payload: ShareLinkCreateRequest,
    current_user: CurrentUser,
    service: ShareServiceDep,
) -> CreatedShareLinkResponse:
    """Create a read-only public link. The response is the only place the link's token appears."""
    created = service.create(
        page_id=page_id,
        user_id=current_user.id,
        include_subpages=payload.include_subpages,
        expires_at=payload.expires_at,
    )
    link = ShareLinkResponse.from_share_link(created.share_link, creator_login=current_user.login)
    return CreatedShareLinkResponse(**link.model_dump(), token=created.token)


@router.get("", response_model=list[ShareLinkResponse], responses=error_responses(*ACCESS_ERRORS))
def list_share_links(page_id: IdPath, current_user: CurrentUser, service: ShareServiceDep) -> list[ShareLinkResponse]:
    """Links of the page that still work (not revoked, not expired), newest first."""
    listed = service.list_usable(page_id=page_id, user_id=current_user.id)
    return [ShareLinkResponse.from_share_link(item.share_link, creator_login=item.creator_login) for item in listed]


@router.delete(
    "/{share_link_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=error_responses(*ACCESS_ERRORS),
)
def revoke_share_link(
    page_id: IdPath,
    share_link_id: IdPath,
    current_user: CurrentUser,
    service: ShareServiceDep,
) -> None:
    service.revoke(page_id=page_id, share_link_id=share_link_id, user_id=current_user.id)
