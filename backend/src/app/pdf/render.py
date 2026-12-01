"""Printing pages to PDF with WeasyPrint."""

import logging
from collections.abc import Callable
from dataclasses import dataclass
from importlib.resources import files
from urllib.parse import urlsplit

from jinja2 import Environment, PackageLoader, select_autoescape
from weasyprint import CSS, HTML
from weasyprint.urls import URLFetcher, URLFetcherResponse, URLFetchingError

from app.pdf.markdown import ATTACHMENT_PATH, code_styles, markdown_to_html

logger = logging.getLogger(__name__)

BASE_URL = "https://projecthub.invalid/"
"""Relative URLs in pages resolve against this placeholder; nothing is ever fetched from it."""

_templates = Environment(loader=PackageLoader("app.pdf", "templates"), autoescape=select_autoescape(["html"]))
_stylesheet = CSS(
    string=files("app.pdf").joinpath("templates/print.css").read_text("utf-8") + code_styles(".content pre code"),
)


@dataclass(frozen=True, slots=True)
class PrintedPage:
    title: str
    meta: str
    """Shown under the title, e.g. "Team handbook · Updated 30 Nov 2026"."""
    markdown: str


@dataclass(frozen=True, slots=True)
class AttachmentFile:
    data: bytes
    content_type: str


AttachmentReader = Callable[[int], AttachmentFile | None]
"""Returns an attachment that may appear in this PDF, or ``None`` for any other id."""


class AttachmentOnlyFetcher(URLFetcher):
    """Lets WeasyPrint load the page's own attachment images and nothing else.

    External sites, ``file://`` paths, internal hosts and data URLs are all refused, so a page cannot make
    the server request anything (no SSRF) or read local files. Refused images are left out of the PDF.
    """

    def __init__(self, read_attachment: AttachmentReader) -> None:
        super().__init__(allowed_protocols=set(), allow_redirects=False)
        self._read_attachment = read_attachment

    def fetch(self, url: str, headers: object = None) -> URLFetcherResponse:
        parts = urlsplit(url)
        match = ATTACHMENT_PATH.match(parts.path)
        if f"{parts.scheme}://{parts.netloc}/" != BASE_URL or parts.query or match is None:
            # Without query and fragment: a signed image URL carries its credentials there.
            shown = parts._replace(query="", fragment="").geturl()[:200]
            logger.info("PDF export refused to load %s", shown)
            raise URLFetchingError(f"Only attachments of the exported pages can be loaded: {shown}")
        attachment = self._read_attachment(int(match.group(1)))
        if attachment is None or not attachment.content_type.startswith("image/"):
            raise URLFetchingError(f"Attachment is not an image of the exported pages: {url[:200]}")
        return URLFetcherResponse(url, body=attachment.data, headers={"Content-Type": attachment.content_type})


def document_html(pages: list[PrintedPage]) -> str:
    """The printable HTML: each page starts on a new sheet with its title and meta line."""
    rendered = [
        {"title": page.title, "meta": page.meta, "html": markdown_to_html(page.markdown, id_prefix=f"p{index}-")}
        for index, page in enumerate(pages, start=1)
    ]
    title = pages[0].title if pages else ""
    return _templates.get_template("document.html").render(title=title, pages=rendered)


def render_pdf(pages: list[PrintedPage], read_attachment: AttachmentReader) -> bytes:
    html = HTML(string=document_html(pages), base_url=BASE_URL, url_fetcher=AttachmentOnlyFetcher(read_attachment))
    pdf: bytes = html.write_pdf(stylesheets=[_stylesheet])
    return pdf
