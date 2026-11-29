import pytest

from app.core.exceptions import UnsupportedMediaTypeError
from app.services.file_types import resolve_file_type, sanitize_filename

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 8
JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 8
GIF = b"GIF89a" + b"\x00" * 8
WEBP = b"RIFF\x00\x00\x00\x00WEBPVP8 "
PDF = b"%PDF-1.7\n"


@pytest.mark.parametrize(
    ("filename", "declared", "data", "stored_type"),
    [
        ("image.png", "image/png", PNG, "image/png"),
        ("photo.JPG", "image/jpeg", JPEG, "image/jpeg"),
        ("photo.jpeg", "image/jpeg", JPEG, "image/jpeg"),
        ("anim.gif", "image/gif", GIF, "image/gif"),
        ("pic.webp", "image/webp", WEBP, "image/webp"),
        ("doc.pdf", "application/pdf", PDF, "application/pdf"),
        ("notes.txt", "text/plain; charset=utf-8", "Привіт".encode(), "text/plain"),
        ("readme.md", "text/markdown", b"# Title", "text/markdown"),
        ("readme.md", "text/plain", b"# Title", "text/markdown"),
    ],
)
def test_accepted_files_resolve_to_canonical_type(filename: str, declared: str, data: bytes, stored_type: str) -> None:
    assert resolve_file_type(filename=filename, declared_content_type=declared, data=data).content_type == stored_type


@pytest.mark.parametrize(
    ("filename", "declared", "data", "message"),
    [
        ("tool.exe", "application/octet-stream", b"MZ", "Unsupported file extension"),
        ("page.html", "text/html", b"<html>", "Unsupported file extension"),
        ("image", "image/png", PNG, "Unsupported file extension"),
        ("image.png", "image/jpeg", PNG, "Content type does not match"),
        ("image.png", None, PNG, "Content type does not match"),
        ("image.png", "image/png", b"<script>alert(1)</script>", "File content does not match"),
        ("notes.txt", "text/plain", b"\xff\xfe\x00binary", "File content does not match"),
    ],
)
def test_rejected_files_raise_unsupported_media_type(
    filename: str,
    declared: str | None,
    data: bytes,
    message: str,
) -> None:
    with pytest.raises(UnsupportedMediaTypeError, match=message):
        resolve_file_type(filename=filename, declared_content_type=declared, data=data)


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("report.pdf", "report.pdf"),
        ("../../etc/passwd.txt", "passwd.txt"),
        ("C:\\Users\\me\\photo.png", "photo.png"),
        ("bad\r\nname\x00.md", "badname.md"),
        ("", "file"),
        (None, "file"),
        ("   ", "file"),
    ],
)
def test_sanitize_filename_keeps_only_a_safe_base_name(raw: str | None, expected: str) -> None:
    assert sanitize_filename(raw) == expected


def test_sanitize_filename_shortens_long_names_but_keeps_extension() -> None:
    name = sanitize_filename("a" * 300 + ".png")

    assert len(name) == 255
    assert name.endswith(".png")
