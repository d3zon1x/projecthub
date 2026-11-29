import logging
from collections.abc import Iterable
from typing import Protocol

from app.core.exceptions import NotFoundError

logger = logging.getLogger(__name__)


class StorageObjectNotFoundError(NotFoundError):
    """The requested key does not exist in storage."""


class StorageBackend(Protocol):
    """Object storage for binary files. Services depend on this interface, not on a concrete client."""

    def upload(self, *, key: str, data: bytes, content_type: str) -> None: ...

    def download(self, *, key: str) -> bytes: ...

    def delete(self, *, key: str) -> None: ...

    def presigned_url(self, *, key: str, expires_in: int) -> str: ...


def delete_objects_quietly(storage: StorageBackend, keys: Iterable[str]) -> None:
    """Delete objects after the database change was committed.

    A failure here only leaves an orphaned object (no row points to it), so it is logged instead of
    failing a request whose database work already succeeded.
    """
    for key in keys:
        try:
            storage.delete(key=key)
        except Exception:
            logger.warning("Could not delete storage object %s", key, exc_info=True)
