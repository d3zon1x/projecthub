from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Request, Response, status

from app.api.pages import PageServiceDep
from app.api.public_shares import PublicShareServiceDep, TokenPath, limit_requests_per_client
from app.api.responses import content_disposition
from app.core.dependencies import CurrentUser, SessionDep, StorageDep
from app.core.openapi import error_responses
from app.core.rate_limit import RateLimiter
from app.core.types import MAX_DB_ID, IdPath
from app.pdf.render import render_pdf
from app.repositories.attachment import AttachmentRepository
from app.repositories.page import PageRepository
from app.repositories.project import ProjectRepository
from app.services.pdf_export import PdfExportService, PdfFile

router = APIRouter(tags=["pdf"])


def get_pdf_export(session: SessionDep, pages: PageServiceDep, storage: StorageDep) -> PdfExportService:
    return PdfExportService(
        pages=pages,
        page_repository=PageRepository(session),
        projects=ProjectRepository(session),
        attachments=AttachmentRepository(session),
        storage=storage,
        render=render_pdf,
    )


PdfExportDep = Annotated[PdfExportService, Depends(get_pdf_export)]

SharedPageQuery = Annotated[
    int | None,
    Query(ge=1, le=MAX_DB_ID, description="A shared subpage; omit for the shared page itself"),
]
IncludeSubpages = Annotated[bool, Query(description="Also print every active subpage, each on a new sheet")]

PDF_RESPONSE: dict[int | str, dict[str, Any]] = {
    status.HTTP_200_OK: {"content": {"application/pdf": {}}, "description": "The page as a PDF file"},
}


def limit_exports(request: Request, key: str) -> None:
    """Printing takes CPU time, so each user or client gets ``PDF_EXPORTS_PER_MINUTE``."""
    limiter: RateLimiter = request.app.state.pdf_export_limiter
    limiter.hit(key)


def _pdf_response(pdf: PdfFile) -> Response:
    return Response(
        content=pdf.data,
        media_type="application/pdf",
        headers={"Content-Disposition": content_disposition("attachment", pdf.filename)},
    )


@router.get(
    "/pages/{page_id}/export.pdf",
    response_class=Response,
    responses={
        **PDF_RESPONSE,
        **error_responses(
            status.HTTP_400_BAD_REQUEST,
            status.HTTP_401_UNAUTHORIZED,
            status.HTTP_403_FORBIDDEN,
            status.HTTP_404_NOT_FOUND,
            status.HTTP_429_TOO_MANY_REQUESTS,
        ),
    },
)
def export_page_pdf(
    page_id: IdPath,
    request: Request,
    current_user: CurrentUser,
    service: PdfExportDep,
    include_subpages: IncludeSubpages = False,
) -> Response:
    limit_exports(request, f"user:{current_user.id}")
    return _pdf_response(
        service.export_page(page_id=page_id, user_id=current_user.id, include_subpages=include_subpages),
    )


@router.get(
    "/public/shares/{token}/export.pdf",
    response_class=Response,
    dependencies=[Depends(limit_requests_per_client)],
    responses={
        **PDF_RESPONSE,
        **error_responses(status.HTTP_400_BAD_REQUEST, status.HTTP_404_NOT_FOUND, status.HTTP_429_TOO_MANY_REQUESTS),
    },
)
def export_shared_pdf(
    token: TokenPath,
    request: Request,
    shares: PublicShareServiceDep,
    service: PdfExportDep,
    page_id: SharedPageQuery = None,
    include_subpages: IncludeSubpages = False,
) -> Response:
    """The shared page (or one of its shared subpages) as a PDF; subpages only when the link includes them."""
    shared = shares.open(token=token, page_id=page_id)
    limit_exports(request, f"ip:{request.client.host if request.client else 'unknown'}")
    return _pdf_response(service.export_shared(shared=shared, include_subpages=include_subpages))
