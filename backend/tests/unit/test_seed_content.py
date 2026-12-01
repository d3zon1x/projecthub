import struct
import zlib

from app.commands.seed_content import LONG_PAGE_SEARCH_TERM, long_page, sample_files
from app.services.file_types import resolve_file_type


def test_long_page_is_about_sixty_thousand_characters_with_regular_headings() -> None:
    text = long_page()

    assert 55_000 <= len(text) <= 65_000
    assert text.count("\n## ") == 12
    assert text.count("\n### ") == 60
    assert text.count(LONG_PAGE_SEARCH_TERM) == 1


def test_long_page_is_the_same_on_every_run() -> None:
    assert long_page() == long_page()


def test_sample_files_pass_the_upload_checks() -> None:
    files = sample_files()

    assert [file.filename for file in files] == ["diagram.png", "project-brief.pdf", "meeting-notes.txt"]
    for file in files:
        file_type = resolve_file_type(filename=file.filename, declared_content_type=file.content_type, data=file.data)
        assert file_type.content_type == file.content_type


def test_diagram_is_a_complete_png_image() -> None:
    data = sample_files()[0].data
    width, height = struct.unpack(">II", data[16:24])
    idat_length = struct.unpack(">I", data[33:37])[0]
    pixels = zlib.decompress(data[41 : 41 + idat_length])

    assert data[12:16] == b"IHDR"
    assert len(pixels) == height * (1 + width * 3)
    assert data.endswith(b"IEND\xae\x42\x60\x82")


def test_project_brief_is_a_complete_pdf() -> None:
    data = sample_files()[1].data

    assert data.startswith(b"%PDF-")
    assert data.rstrip().endswith(b"%%EOF")
