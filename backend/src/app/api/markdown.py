from typing import Annotated

from fastapi import APIRouter, Depends, Form, Response, UploadFile, status

from app.api.pages import PageServiceDep
from app.api.responses import content_disposition
from app.core.dependencies import CurrentUser, SettingsDep
from app.core.openapi import error_responses
from app.core.types import MAX_DB_ID, IdPath
from app.schemas.page import PageResponse
from app.services.markdown import MarkdownService

router = APIRouter(tags=["pages"])


def get_markdown_service(pages: PageServiceDep, settings: SettingsDep) -> MarkdownService:
    return MarkdownService(pages=pages, max_file_size_bytes=settings.max_file_size_bytes)


MarkdownServiceDep = Annotated[MarkdownService, Depends(get_markdown_service)]
ParentIdForm = Annotated[int | None, Form(ge=1, le=MAX_DB_ID, description="Parent page; omit for a root page")]


@router.get(
    "/pages/{page_id}/export",
    response_class=Response,
    responses={
        status.HTTP_200_OK: {"content": {"text/markdown": {}}, "description": "The page as a .md file"},
        **error_responses(status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN, status.HTTP_404_NOT_FOUND),
    },
)
def export_page(page_id: IdPath, current_user: CurrentUser, service: MarkdownServiceDep) -> Response:
    markdown = service.export_page(page_id=page_id, user_id=current_user.id)
    return Response(
        content=markdown.content,
        media_type="text/markdown",
        headers={"Content-Disposition": content_disposition("attachment", markdown.filename)},
    )


@router.post(
    "/projects/{project_id}/pages/import",
    response_model=PageResponse,
    status_code=status.HTTP_201_CREATED,
    responses=error_responses(
        status.HTTP_400_BAD_REQUEST,
        status.HTTP_401_UNAUTHORIZED,
        status.HTTP_403_FORBIDDEN,
        status.HTTP_404_NOT_FOUND,
        status.HTTP_413_CONTENT_TOO_LARGE,
        status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
    ),
)
def import_page(
    project_id: IdPath,
    file: UploadFile,
    current_user: CurrentUser,
    service: MarkdownServiceDep,
    settings: SettingsDep,
    parent_id: ParentIdForm = None,
) -> PageResponse:
    """Create a page from a UTF-8 ``.md`` file; the title is its first ``# `` heading or the file name."""
    page = service.import_page(
        project_id=project_id,
        user_id=current_user.id,
        filename=file.filename,
        data=file.file.read(settings.max_file_size_bytes + 1),
        parent_id=parent_id,
    )
    return PageResponse.model_validate(page)
