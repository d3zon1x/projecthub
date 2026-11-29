from typing import Literal
from urllib.parse import quote


def _ascii_fallback(filename: str) -> str:
    """Filename for old clients: printable ASCII only, without quotes or backslashes."""
    return "".join(char if char.isascii() and char.isprintable() and char not in '"\\' else "_" for char in filename)


def content_disposition(disposition: Literal["inline", "attachment"], filename: str) -> str:
    """``Content-Disposition`` value with an ASCII fallback name and the exact UTF-8 name (RFC 6266)."""
    return f"{disposition}; filename=\"{_ascii_fallback(filename)}\"; filename*=UTF-8''{quote(filename, safe='')}"
