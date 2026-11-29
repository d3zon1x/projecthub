from typing import Annotated

from fastapi import APIRouter, Depends, Response, UploadFile, status

from app.api.pages import PageServiceDep
from app.api.responses import content_disposition
from app.core.dependencies import CurrentUser, SessionDep, SettingsDep, StorageDep
from app.core.openapi import error_responses
from app.core.types import IdPath
from app.repositories.attachment import AttachmentRepository
from app.schemas.attachment import AttachmentResponse
from app.services.attachment import AttachmentService

router = APIRouter(tags=["attachments"])


def get_attachment_service(
    session: SessionDep,
    pages: PageServiceDep,
    storage: StorageDep,
    settings: SettingsDep,
) -> AttachmentService:
    return AttachmentService(
        session=session,
        pages=pages,
        attachments=AttachmentRepository(session),
        storage=storage,
        max_file_size_bytes=settings.max_file_size_bytes,
    )


AttachmentServiceDep = Annotated[AttachmentService, Depends(get_attachment_service)]

ACCESS_ERRORS = (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN, status.HTTP_404_NOT_FOUND)


@router.post(
    "/pages/{page_id}/attachments",
    response_model=AttachmentResponse,
    status_code=status.HTTP_201_CREATED,
    responses=error_responses(
        *ACCESS_ERRORS,
        status.HTTP_413_CONTENT_TOO_LARGE,
        status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
    ),
)
def upload_attachment(
    page_id: IdPath,
    file: UploadFile,
    current_user: CurrentUser,
    service: AttachmentServiceDep,
    settings: SettingsDep,
) -> AttachmentResponse:
    """Attach a PNG, JPEG, GIF, WebP, PDF, TXT or MD file (up to ``MAX_FILE_SIZE_BYTES``) to the page."""
    data = file.file.read(settings.max_file_size_bytes + 1)
    attachment = service.upload(
        page_id=page_id,
        user_id=current_user.id,
        filename=file.filename,
        content_type=file.content_type,
        data=data,
    )
    return AttachmentResponse.model_validate(attachment)


@router.get(
    "/pages/{page_id}/attachments",
    response_model=list[AttachmentResponse],
    responses=error_responses(*ACCESS_ERRORS),
)
def list_attachments(
    page_id: IdPath,
    current_user: CurrentUser,
    service: AttachmentServiceDep,
) -> list[AttachmentResponse]:
    attachments = service.list_for_page(page_id=page_id, user_id=current_user.id)
    return [AttachmentResponse.model_validate(attachment) for attachment in attachments]


@router.get(
    "/attachments/{attachment_id}",
    response_class=Response,
    responses={
        status.HTTP_200_OK: {"content": {"application/octet-stream": {}}, "description": "The file content"},
        **error_responses(*ACCESS_ERRORS),
    },
)
def download_attachment(attachment_id: IdPath, current_user: CurrentUser, service: AttachmentServiceDep) -> Response:
    attachment, data = service.download(attachment_id=attachment_id, user_id=current_user.id)
    return Response(
        content=data,
        media_type=attachment.content_type,
        headers={
            "Content-Disposition": content_disposition("inline", attachment.filename),
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.delete(
    "/attachments/{attachment_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=error_responses(*ACCESS_ERRORS),
)
def delete_attachment(attachment_id: IdPath, current_user: CurrentUser, service: AttachmentServiceDep) -> None:
    service.delete(attachment_id=attachment_id, user_id=current_user.id)
