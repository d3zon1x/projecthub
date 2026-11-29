from unittest.mock import MagicMock, create_autospec

import pytest

from app.core.exceptions import PayloadTooLargeError, UnsupportedMediaTypeError
from app.models.page import MAX_TITLE_LENGTH, Page
from app.services.markdown import MarkdownService, decode_markdown, export_filename, first_heading
from app.services.page import PageService
from tests.unit.constants import PARTICIPANT_ID, PROJECT_ID

MAX_SIZE = 1024


@pytest.mark.parametrize(
    ("markdown", "heading"),
    [
        ("# Roadmap\n\nText", "Roadmap"),
        ("Intro\n\n# Plan for Q1 ##\n", "Plan for Q1"),
        ("## Section\n# Title", "Title"),
        ("```bash\n# not a heading\n```\n# Real title", "Real title"),
        ("#hashtag\n####### seven", None),
        ("", None),
    ],
)
def test_first_heading_finds_first_level_one_heading_outside_code(markdown: str, heading: str | None) -> None:
    assert first_heading(markdown) == heading


def test_decode_markdown_drops_byte_order_mark() -> None:
    assert decode_markdown("﻿# Привіт".encode()) == "# Привіт"


@pytest.mark.parametrize("data", [b"\xff\xfe# T\x00", b"# Title\x00"], ids=["not-utf8", "nul-character"])
def test_decode_markdown_rejects_non_text(data: bytes) -> None:
    with pytest.raises(UnsupportedMediaTypeError):
        decode_markdown(data)


@pytest.mark.parametrize(
    ("title", "filename"),
    [
        ("Release plan", "Release plan.md"),
        ('Q1: "goals" / risks?', "Q1_ _goals_ _ risks_.md"),
        ("  ..Hidden. ", "Hidden.md"),
        ("../../etc/passwd", "_.._etc_passwd.md"),
        ("...", "page.md"),
        ("Звіт", "Звіт.md"),
    ],
)
def test_export_filename_is_safe(title: str, filename: str) -> None:
    assert export_filename(title) == filename


def test_export_filename_is_shortened() -> None:
    assert export_filename("x" * 300) == "x" * 100 + ".md"


@pytest.fixture
def pages() -> MagicMock:
    page_service: MagicMock = create_autospec(PageService, instance=True)
    return page_service


@pytest.fixture
def service(pages: MagicMock) -> MarkdownService:
    return MarkdownService(pages=pages, max_file_size_bytes=MAX_SIZE)


def _import(service: MarkdownService, filename: str, data: bytes, parent_id: int | None = None) -> Page:
    return service.import_page(
        project_id=PROJECT_ID,
        user_id=PARTICIPANT_ID,
        filename=filename,
        data=data,
        parent_id=parent_id,
    )


@pytest.mark.parametrize(
    ("filename", "content", "title"),
    [
        ("notes.md", "# Meeting notes\n\nAgenda", "Meeting notes"),
        ("Weekly sync.md", "No heading here", "Weekly sync"),
        ("long.md", "# " + "t" * 300, "t" * MAX_TITLE_LENGTH),
    ],
)
def test_import_creates_page_with_title_and_full_content(
    service: MarkdownService,
    pages: MagicMock,
    filename: str,
    content: str,
    title: str,
) -> None:
    created = _import(service, filename, content.encode(), parent_id=7)

    pages.create.assert_called_once_with(
        project_id=PROJECT_ID,
        user_id=PARTICIPANT_ID,
        title=title,
        parent_id=7,
        content_md=content,
    )
    assert created is pages.create.return_value


@pytest.mark.parametrize("filename", ["notes.txt", "notes.markdown", "notes", "notes.md.exe", ".md"])
def test_import_accepts_only_md_files(service: MarkdownService, pages: MagicMock, filename: str) -> None:
    with pytest.raises(UnsupportedMediaTypeError, match=r"Only \.md files"):
        _import(service, filename, b"# Title")

    pages.create.assert_not_called()


def test_import_rejects_file_above_size_limit(service: MarkdownService, pages: MagicMock) -> None:
    with pytest.raises(PayloadTooLargeError):
        _import(service, "big.md", b"x" * (MAX_SIZE + 1))

    pages.create.assert_not_called()


def test_import_rejects_content_longer_than_a_page_allows(pages: MagicMock) -> None:
    service = MarkdownService(pages=pages, max_file_size_bytes=2_000_000)

    with pytest.raises(PayloadTooLargeError, match="characters"):
        _import(service, "big.md", b"x" * 1_000_001)


def test_export_uses_page_title_and_content(service: MarkdownService, pages: MagicMock) -> None:
    pages.get.return_value = Page(id=1, project_id=PROJECT_ID, title="Plan: Q1", content_md="# Plan", position=0)

    exported = service.export_page(page_id=1, user_id=PARTICIPANT_ID)

    assert (exported.filename, exported.content) == ("Plan_ Q1.md", "# Plan")
