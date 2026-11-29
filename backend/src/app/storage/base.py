from typing import Protocol

from app.core.exceptions import NotFoundError


class StorageObjectNotFoundError(NotFoundError):
    """The requested key does not exist in storage."""


class StorageBackend(Protocol):
    """Object storage for binary files. Services depend on this interface, not on a concrete client."""

    def upload(self, *, key: str, data: bytes, content_type: str) -> None: ...

    def download(self, *, key: str) -> bytes: ...

    def delete(self, *, key: str) -> None: ...

    def presigned_url(self, *, key: str, expires_in: int) -> str: ...
