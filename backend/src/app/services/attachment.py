from uuid import uuid4

from sqlalchemy.orm import Session

from app.core.exceptions import NotFoundError, PayloadTooLargeError
from app.models.attachment import Attachment
from app.repositories.attachment import AttachmentRepository
from app.services.file_types import resolve_file_type, sanitize_filename
from app.services.page import PageService
from app.storage.base import StorageBackend, delete_objects_quietly


class AttachmentService:
    """Files attached to pages. Access follows the page: members only, and not while the page is in the trash.

    Ordering rule: no database row may point to a missing object. Uploads store the object before the row
    (and remove the object if the row fails); deletes commit the row removal before removing the object.
    """

    def __init__(
        self,
        *,
        session: Session,
        pages: PageService,
        attachments: AttachmentRepository,
        storage: StorageBackend,
        max_file_size_bytes: int,
    ) -> None:
        self._session = session
        self._pages = pages
        self._attachments = attachments
        self._storage = storage
        self._max_file_size_bytes = max_file_size_bytes

    def upload(
        self,
        *,
        page_id: int,
        user_id: int,
        filename: str | None,
        content_type: str | None,
        data: bytes,
    ) -> Attachment:
        page = self._pages.get(page_id=page_id, user_id=user_id)
        if len(data) > self._max_file_size_bytes:
            raise PayloadTooLargeError(f"File is larger than {self._max_file_size_bytes} bytes")

        safe_filename = sanitize_filename(filename)
        file_type = resolve_file_type(filename=safe_filename, declared_content_type=content_type, data=data)
        storage_key = f"projects/{page.project_id}/pages/{page.id}/{uuid4().hex}"
        self._storage.upload(key=storage_key, data=data, content_type=file_type.content_type)

        try:
            self._pages.lock_active_page(page_id=page_id, user_id=user_id)
            attachment = self._attachments.add(
                Attachment(
                    page_id=page.id,
                    project_id=page.project_id,
                    filename=safe_filename,
                    content_type=file_type.content_type,
                    size_bytes=len(data),
                    storage_key=storage_key,
                    uploaded_by=user_id,
                ),
            )
            self._session.commit()
        except Exception:
            delete_objects_quietly(self._storage, [storage_key])
            raise
        return attachment

    def list_for_page(self, *, page_id: int, user_id: int) -> list[Attachment]:
        self._pages.get(page_id=page_id, user_id=user_id)
        return self._attachments.list_for_page(page_id)

    def download(self, *, attachment_id: int, user_id: int) -> tuple[Attachment, bytes]:
        attachment = self._get_accessible(attachment_id=attachment_id, user_id=user_id)
        return attachment, self._storage.download(key=attachment.storage_key)

    def delete(self, *, attachment_id: int, user_id: int) -> None:
        attachment = self._get_accessible(attachment_id=attachment_id, user_id=user_id)
        self._attachments.delete(attachment)
        self._session.commit()
        delete_objects_quietly(self._storage, [attachment.storage_key])

    def _get_accessible(self, *, attachment_id: int, user_id: int) -> Attachment:
        attachment = self._attachments.get(attachment_id)
        if attachment is None:
            raise NotFoundError("Attachment not found")
        self._pages.get(page_id=attachment.page_id, user_id=user_id)
        return attachment
