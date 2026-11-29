from unittest.mock import MagicMock

import pytest

from app.storage.base import StorageObjectNotFoundError, delete_objects_quietly
from app.storage.memory import InMemoryStorage


def test_upload_then_download_returns_same_bytes() -> None:
    storage = InMemoryStorage()

    storage.upload(key="projects/1/image.png", data=b"\x89PNG", content_type="image/png")

    assert storage.download(key="projects/1/image.png") == b"\x89PNG"


def test_upload_overwrites_existing_key() -> None:
    storage = InMemoryStorage()
    storage.upload(key="file.txt", data=b"old", content_type="text/plain")

    storage.upload(key="file.txt", data=b"new", content_type="text/plain")

    assert storage.download(key="file.txt") == b"new"


def test_download_missing_key_raises_not_found() -> None:
    with pytest.raises(StorageObjectNotFoundError):
        InMemoryStorage().download(key="missing.txt")


def test_delete_removes_object_and_ignores_missing_key() -> None:
    storage = InMemoryStorage()
    storage.upload(key="file.txt", data=b"data", content_type="text/plain")

    storage.delete(key="file.txt")
    storage.delete(key="file.txt")

    with pytest.raises(StorageObjectNotFoundError):
        storage.download(key="file.txt")


def test_presigned_url_contains_key_and_expiry() -> None:
    url = InMemoryStorage().presigned_url(key="file.txt", expires_in=60)

    assert url == "memory://file.txt?expires_in=60"


def test_delete_objects_quietly_keeps_going_and_logs_failures(
    storage: MagicMock,
    caplog: pytest.LogCaptureFixture,
) -> None:
    storage.delete.side_effect = [OSError("unavailable"), None]

    delete_objects_quietly(storage, ["broken", "fine"])

    assert storage.delete.call_count == 2
    assert "Could not delete storage object broken" in caplog.text
