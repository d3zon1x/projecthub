from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.attachment import Attachment


class AttachmentRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def get(self, attachment_id: int) -> Attachment | None:
        return self._session.get(Attachment, attachment_id)

    def list_for_page(self, page_id: int) -> list[Attachment]:
        stmt = select(Attachment).where(Attachment.page_id == page_id).order_by(Attachment.created_at, Attachment.id)
        return list(self._session.scalars(stmt))

    def add(self, attachment: Attachment) -> Attachment:
        self._session.add(attachment)
        self._session.flush()
        self._session.refresh(attachment)
        return attachment

    def delete(self, attachment: Attachment) -> None:
        self._session.delete(attachment)
        self._session.flush()

    def storage_keys_for_pages(self, page_ids: Sequence[int]) -> list[str]:
        stmt = select(Attachment.storage_key).where(Attachment.page_id.in_(page_ids))
        return list(self._session.scalars(stmt))

    def storage_keys_for_project(self, project_id: int) -> list[str]:
        stmt = select(Attachment.storage_key).where(Attachment.project_id == project_id)
        return list(self._session.scalars(stmt))
