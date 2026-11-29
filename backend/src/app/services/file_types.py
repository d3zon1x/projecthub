"""Which uploads are accepted.

A file is accepted only when its extension, the content type declared by the client and the file's
actual bytes all agree, so a renamed executable or a script labelled ``image/png`` is rejected.
"""

import re
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import PurePosixPath

from app.core.exceptions import UnsupportedMediaTypeError

MAX_FILENAME_LENGTH = 255
DEFAULT_FILENAME = "file"


def _is_utf8_text(data: bytes) -> bool:
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError:
        return False
    return "\x00" not in text


def _starts_with(*signatures: bytes) -> Callable[[bytes], bool]:
    return lambda data: data.startswith(signatures)


def _is_webp(data: bytes) -> bool:
    return data[:4] == b"RIFF" and data[8:12] == b"WEBP"


@dataclass(frozen=True, slots=True)
class FileType:
    content_type: str
    """Canonical type that is stored and sent back on download."""
    declared_types: frozenset[str]
    """Content types a client may declare for this kind of file."""
    matches_content: Callable[[bytes], bool]


PNG = FileType("image/png", frozenset({"image/png"}), _starts_with(b"\x89PNG\r\n\x1a\n"))
JPEG = FileType("image/jpeg", frozenset({"image/jpeg"}), _starts_with(b"\xff\xd8\xff"))
GIF = FileType("image/gif", frozenset({"image/gif"}), _starts_with(b"GIF87a", b"GIF89a"))
WEBP = FileType("image/webp", frozenset({"image/webp"}), _is_webp)
PDF = FileType("application/pdf", frozenset({"application/pdf"}), _starts_with(b"%PDF-"))
TEXT = FileType("text/plain", frozenset({"text/plain"}), _is_utf8_text)
MARKDOWN = FileType("text/markdown", frozenset({"text/markdown", "text/x-markdown", "text/plain"}), _is_utf8_text)

FILE_TYPES_BY_EXTENSION: dict[str, FileType] = {
    ".png": PNG,
    ".jpg": JPEG,
    ".jpeg": JPEG,
    ".gif": GIF,
    ".webp": WEBP,
    ".pdf": PDF,
    ".txt": TEXT,
    ".md": MARKDOWN,
}


def sanitize_filename(filename: str | None) -> str:
    """Keep only a safe display name: no directories, no control characters, at most 255 characters."""
    name = re.split(r"[\\/]", filename or "")[-1]
    name = "".join(char for char in name if char.isprintable()).strip()
    if len(name) > MAX_FILENAME_LENGTH:
        suffix = PurePosixPath(name).suffix[:16]
        name = name[: MAX_FILENAME_LENGTH - len(suffix)] + suffix
    return name or DEFAULT_FILENAME


def resolve_file_type(*, filename: str, declared_content_type: str | None, data: bytes) -> FileType:
    """Return the file's type, or raise ``UnsupportedMediaTypeError`` if it is not an accepted upload."""
    file_type = FILE_TYPES_BY_EXTENSION.get(PurePosixPath(filename).suffix.lower())
    if file_type is None:
        raise UnsupportedMediaTypeError(
            f"Unsupported file extension; allowed: {', '.join(sorted(FILE_TYPES_BY_EXTENSION))}",
        )

    media_type = (declared_content_type or "").split(";")[0].strip().lower()
    if media_type not in file_type.declared_types:
        raise UnsupportedMediaTypeError("Content type does not match the file extension")

    if not file_type.matches_content(data):
        raise UnsupportedMediaTypeError("File content does not match its type")
    return file_type
