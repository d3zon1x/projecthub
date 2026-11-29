from app.storage.base import StorageObjectNotFoundError


class InMemoryStorage:
    """Process-local storage used in tests and CI, where no S3 endpoint is available."""

    def __init__(self) -> None:
        self._objects: dict[str, bytes] = {}

    def upload(self, *, key: str, data: bytes, content_type: str) -> None:
        self._objects[key] = data

    def download(self, *, key: str) -> bytes:
        if key not in self._objects:
            raise StorageObjectNotFoundError("Object not found in storage")
        return self._objects[key]

    def delete(self, *, key: str) -> None:
        self._objects.pop(key, None)

    def presigned_url(self, *, key: str, expires_in: int) -> str:
        return f"memory://{key}?expires_in={expires_in}"
