from unittest.mock import MagicMock, create_autospec

import pytest

from app.core.exceptions import NotFoundError, PayloadTooLargeError, UnsupportedMediaTypeError
from app.models.attachment import Attachment
from app.models.page import Page
from app.services.attachment import AttachmentService
from app.services.page import PageService
from tests.unit.constants import PARTICIPANT_ID, PROJECT_ID

PAGE_ID = 100
ATTACHMENT_ID = 9
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 8
MAX_SIZE = 64


@pytest.fixture
def pages() -> MagicMock:
    page_service: MagicMock = create_autospec(PageService, instance=True)
    page_service.get.return_value = Page(id=PAGE_ID, project_id=PROJECT_ID, title="Home", position=0)
    return page_service


@pytest.fixture
def attachment() -> Attachment:
    return Attachment(
        id=ATTACHMENT_ID,
        page_id=PAGE_ID,
        project_id=PROJECT_ID,
        filename="a.png",
        content_type="image/png",
        size_bytes=len(PNG),
        storage_key="projects/10/pages/100/key",
    )


@pytest.fixture
def service(
    session: MagicMock,
    pages: MagicMock,
    attachments: MagicMock,
    storage: MagicMock,
) -> AttachmentService:
    return AttachmentService(
        session=session,
        pages=pages,
        attachments=attachments,
        storage=storage,
        max_file_size_bytes=MAX_SIZE,
    )


def _upload(service: AttachmentService, *, data: bytes = PNG, filename: str = "a.png") -> Attachment:
    return service.upload(
        page_id=PAGE_ID,
        user_id=PARTICIPANT_ID,
        filename=filename,
        content_type="image/png",
        data=data,
    )


def test_upload_stores_object_under_server_generated_key(
    service: AttachmentService,
    attachments: MagicMock,
    storage: MagicMock,
    session: MagicMock,
) -> None:
    attachments.add.side_effect = lambda attachment: attachment

    created = _upload(service, filename="../../evil.png")

    key = storage.upload.call_args.kwargs["key"]
    assert key.startswith(f"projects/{PROJECT_ID}/pages/{PAGE_ID}/")
    assert "evil" not in key
    storage.upload.assert_called_once_with(key=key, data=PNG, content_type="image/png")
    assert (created.filename, created.storage_key, created.size_bytes) == ("evil.png", key, len(PNG))
    session.commit.assert_called_once_with()


def test_upload_rejects_too_large_file_before_storing(service: AttachmentService, storage: MagicMock) -> None:
    with pytest.raises(PayloadTooLargeError):
        _upload(service, data=PNG + b"\x00" * MAX_SIZE)

    storage.upload.assert_not_called()


def test_upload_rejects_unsupported_file_before_storing(service: AttachmentService, storage: MagicMock) -> None:
    with pytest.raises(UnsupportedMediaTypeError):
        _upload(service, filename="a.exe")

    storage.upload.assert_not_called()


def test_upload_removes_object_when_the_row_cannot_be_saved(
    service: AttachmentService,
    pages: MagicMock,
    storage: MagicMock,
    session: MagicMock,
) -> None:
    pages.lock_active_page.side_effect = NotFoundError("Page not found")

    with pytest.raises(NotFoundError):
        _upload(service)

    storage.delete.assert_called_once_with(key=storage.upload.call_args.kwargs["key"])
    session.commit.assert_not_called()


def test_download_of_attachment_on_inaccessible_page_is_rejected(
    service: AttachmentService,
    pages: MagicMock,
    attachments: MagicMock,
    storage: MagicMock,
    attachment: Attachment,
) -> None:
    attachments.get.return_value = attachment
    pages.get.side_effect = NotFoundError("Page not found")

    with pytest.raises(NotFoundError):
        service.download(attachment_id=ATTACHMENT_ID, user_id=PARTICIPANT_ID)

    pages.get.assert_called_once_with(page_id=PAGE_ID, user_id=PARTICIPANT_ID)
    storage.download.assert_not_called()


def test_missing_attachment_raises_not_found(service: AttachmentService, attachments: MagicMock) -> None:
    attachments.get.return_value = None

    with pytest.raises(NotFoundError, match="Attachment not found"):
        service.delete(attachment_id=ATTACHMENT_ID, user_id=PARTICIPANT_ID)


def test_delete_removes_row_before_object(
    service: AttachmentService,
    attachments: MagicMock,
    attachment: Attachment,
    events: list[str],
) -> None:
    attachments.get.return_value = attachment

    service.delete(attachment_id=ATTACHMENT_ID, user_id=PARTICIPANT_ID)

    attachments.delete.assert_called_once_with(attachment)
    assert events == ["commit", f"delete {attachment.storage_key}"]


def test_delete_succeeds_when_object_removal_fails(
    service: AttachmentService,
    attachments: MagicMock,
    storage: MagicMock,
    session: MagicMock,
    attachment: Attachment,
) -> None:
    attachments.get.return_value = attachment
    storage.delete.side_effect = OSError("storage unavailable")

    service.delete(attachment_id=ATTACHMENT_ID, user_id=PARTICIPANT_ID)

    session.commit.assert_called_once_with()
