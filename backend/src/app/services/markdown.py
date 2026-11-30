"""Markdown import (a ``.md`` file becomes a page) and export (a page becomes a ``.md`` file)."""

import re
from dataclasses import dataclass
from pathlib import PurePosixPath

from app.core.exceptions import PayloadTooLargeError, UnsupportedMediaTypeError
from app.models.page import MAX_CONTENT_LENGTH, MAX_TITLE_LENGTH, Page
from app.services.file_types import sanitize_filename
from app.services.page import PageService

MARKDOWN_EXTENSION = ".md"
DEFAULT_EXPORT_NAME = "page"
MAX_EXPORT_NAME_LENGTH = 100

_HEADING = re.compile(r"^ {0,3}# +(?P<text>.+?)(?: +#+)? *$")
_CODE_FENCE = re.compile(r"^ {0,3}(```|~~~)")
_UNSAFE_FILENAME_CHARS = re.compile(r'[\\/:*?"<>|\x00-\x1f\x7f]')


@dataclass(frozen=True, slots=True)
class MarkdownFile:
    filename: str
    content: str


def decode_markdown(data: bytes) -> str:
    """Text of an uploaded file: UTF-8 (a leading byte-order mark is dropped) without NUL characters."""
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError as error:
        raise UnsupportedMediaTypeError("Markdown file must be UTF-8 encoded") from error
    if "\x00" in text:
        raise UnsupportedMediaTypeError("Markdown file must not contain NUL characters")
    return text


def first_heading(markdown: str) -> str | None:
    """Text of the first level-1 ATX heading (``# Title``) outside fenced code blocks."""
    in_code_block = False
    for line in markdown.splitlines():
        if _CODE_FENCE.match(line):
            in_code_block = not in_code_block
        elif not in_code_block and (match := _HEADING.match(line)):
            return match.group("text").strip()
    return None


def export_filename(title: str, extension: str = MARKDOWN_EXTENSION) -> str:
    """A filename that is safe on common file systems: no path or reserved characters, no edge dots."""
    name = re.sub(r"\s+", " ", _UNSAFE_FILENAME_CHARS.sub("_", title)).strip(" .")
    return f"{name[:MAX_EXPORT_NAME_LENGTH] or DEFAULT_EXPORT_NAME}{extension}"


class MarkdownService:
    def __init__(self, *, pages: PageService, max_file_size_bytes: int) -> None:
        self._pages = pages
        self._max_file_size_bytes = max_file_size_bytes

    def export_page(self, *, page_id: int, user_id: int) -> MarkdownFile:
        page = self._pages.get(page_id=page_id, user_id=user_id)
        return MarkdownFile(filename=export_filename(page.title), content=page.content_md)

    def import_page(
        self,
        *,
        project_id: int,
        user_id: int,
        filename: str | None,
        data: bytes,
        parent_id: int | None,
    ) -> Page:
        """Create a page from a ``.md`` file: title from its first ``# `` heading, else from the file name."""
        safe_filename = sanitize_filename(filename)
        if PurePosixPath(safe_filename).suffix.lower() != MARKDOWN_EXTENSION:
            raise UnsupportedMediaTypeError("Only .md files can be imported")
        if len(data) > self._max_file_size_bytes:
            raise PayloadTooLargeError(f"File is larger than {self._max_file_size_bytes} bytes")

        content = decode_markdown(data)
        if len(content) > MAX_CONTENT_LENGTH:
            raise PayloadTooLargeError(f"Markdown is longer than {MAX_CONTENT_LENGTH} characters")

        title = first_heading(content) or PurePosixPath(safe_filename).stem.strip()
        return self._pages.create(
            project_id=project_id,
            user_id=user_id,
            title=title[:MAX_TITLE_LENGTH],
            parent_id=parent_id,
            content_md=content,
        )
