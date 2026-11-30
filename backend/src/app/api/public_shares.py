"""Read-only access through share links. These endpoints need no sign-in, so they are rate-limited per IP."""

from typing import Annotated

from fastapi import APIRouter, Depends, Path, Request, Response, status

from app.api.responses import content_disposition
from app.core.dependencies import SessionDep, StorageDep
from app.core.openapi import error_responses
from app.core.rate_limit import RateLimiter
from app.core.types import IdPath
from app.repositories.attachment import AttachmentRepository
from app.repositories.page import PageRepository
from app.repositories.share_link import ShareLinkRepository
from app.schemas.share import SharedPageResponse
from app.services.public_share import PublicShareService


def limit_requests_per_client(request: Request) -> None:
    """Count the request against the client's IP (the proxy passes it on in ``X-Forwarded-For``)."""
    limiter: RateLimiter = request.app.state.public_share_rate_limiter
    limiter.hit(request.client.host if request.client else "unknown")


router = APIRouter(
    prefix="/public/shares/{token}",
    tags=["public shares"],
    dependencies=[Depends(limit_requests_per_client)],
)


def get_public_share_service(session: SessionDep, storage: StorageDep) -> PublicShareService:
    return PublicShareService(
        share_links=ShareLinkRepository(session),
        pages=PageRepository(session),
        attachments=AttachmentRepository(session),
        storage=storage,
    )


PublicShareServiceDep = Annotated[PublicShareService, Depends(get_public_share_service)]

TokenPath = Annotated[str, Path(min_length=1, max_length=128, description="The secret part of the share link")]

PUBLIC_ERRORS = error_responses(status.HTTP_404_NOT_FOUND, status.HTTP_429_TOO_MANY_REQUESTS)


@router.get("", response_model=SharedPageResponse, responses=PUBLIC_ERRORS)
def get_shared_page(token: TokenPath, service: PublicShareServiceDep) -> SharedPageResponse:
    """The shared page. Unknown, revoked and expired links and trashed pages all answer 404."""
    shared = service.open(token=token)
    return SharedPageResponse.build(root_page_id=shared.root_page_id, page=shared.page, pages=shared.pages)


@router.get("/pages/{page_id}", response_model=SharedPageResponse, responses=PUBLIC_ERRORS)
def get_shared_subpage(token: TokenPath, page_id: IdPath, service: PublicShareServiceDep) -> SharedPageResponse:
    """A subpage of the shared page, when the link includes subpages."""
    shared = service.open(token=token, page_id=page_id)
    return SharedPageResponse.build(root_page_id=shared.root_page_id, page=shared.page, pages=shared.pages)


@router.get(
    "/attachments/{attachment_id}",
    response_class=Response,
    responses={
        status.HTTP_200_OK: {"content": {"application/octet-stream": {}}, "description": "The file content"},
        **PUBLIC_ERRORS,
    },
)
def download_shared_attachment(token: TokenPath, attachment_id: IdPath, service: PublicShareServiceDep) -> Response:
    """A file attached to one of the shared pages."""
    attachment, data = service.download_attachment(token=token, attachment_id=attachment_id)
    return Response(
        content=data,
        media_type=attachment.content_type,
        headers={
            "Content-Disposition": content_disposition("inline", attachment.filename),
            "X-Content-Type-Options": "nosniff",
        },
    )
