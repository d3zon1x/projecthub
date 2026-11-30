from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import datetime

from app.core.exceptions import ValidationError
from app.models.page import Page
from app.pdf.render import AttachmentFile, PrintedPage
from app.repositories.attachment import AttachmentRepository
from app.repositories.page import PageRepository
from app.repositories.project import ProjectRepository
from app.services.markdown import export_filename
from app.services.page import PageService
from app.services.public_share import SharedPage
from app.storage.base import StorageBackend

MAX_EXPORT_PAGES = 100
"""Printing is slow; a larger tree is exported in parts."""

PdfRenderer = Callable[[list[PrintedPage], Callable[[int], AttachmentFile | None]], bytes]


@dataclass(frozen=True, slots=True)
class PdfFile:
    filename: str
    data: bytes


def reading_order(root_id: int, pages: Sequence[Page]) -> list[Page]:
    """``root_id`` and its descendants among ``pages``, depth first in the tree's order (as in the sidebar)."""
    children: dict[int | None, list[Page]] = {}
    for page in pages:
        children.setdefault(page.parent_id, []).append(page)
    by_id = {page.id: page for page in pages}
    ordered: list[Page] = []

    def visit(page: Page) -> None:
        ordered.append(page)
        for child in sorted(children.get(page.id, []), key=lambda item: (item.position, item.id)):
            visit(child)

    if root_id in by_id:
        visit(by_id[root_id])
    return ordered


def _updated(page: Page) -> str:
    return f"Updated {format_date(page.updated_at)}"


def format_date(moment: datetime) -> str:
    return f"{moment.day} {moment:%b %Y}"


class PdfExportService:
    """Pages as one PDF: the page itself, or the page and all its active subpages (each on a new sheet).

    Images come from the exported pages' own attachments, read through the storage backend.
    """

    def __init__(
        self,
        *,
        pages: PageService,
        page_repository: PageRepository,
        projects: ProjectRepository,
        attachments: AttachmentRepository,
        storage: StorageBackend,
        render: PdfRenderer,
    ) -> None:
        self._pages = pages
        self._page_repository = page_repository
        self._projects = projects
        self._attachments = attachments
        self._storage = storage
        self._render = render

    def export_page(self, *, page_id: int, user_id: int, include_subpages: bool) -> PdfFile:
        """For members; the meta line names the project."""
        root = self._pages.get(page_id=page_id, user_id=user_id)
        project = self._projects.get(root.project_id)
        prefix = f"{project.name} · " if project is not None else ""
        pages = self._pages_to_print(root, self._page_repository.list_active_subtree(root.id), include_subpages)
        printed = [
            PrintedPage(title=page.title, meta=f"{prefix}{_updated(page)}", markdown=page.content_md) for page in pages
        ]
        return self._print(root.title, printed, pages)

    def export_shared(self, *, shared: SharedPage, include_subpages: bool) -> PdfFile:
        """Through a share link: only pages the link includes, and no project name."""
        pages = self._pages_to_print(shared.page, shared.pages, include_subpages)
        printed = [PrintedPage(title=page.title, meta=_updated(page), markdown=page.content_md) for page in pages]
        return self._print(shared.page.title, printed, pages)

    def _pages_to_print(self, root: Page, available: Sequence[Page], include_subpages: bool) -> list[Page]:
        if not include_subpages:
            return [root]
        ordered = reading_order(root.id, available)
        if len(ordered) > MAX_EXPORT_PAGES:
            raise ValidationError(f"Too many pages for one PDF (more than {MAX_EXPORT_PAGES}). Export a smaller part.")
        return [root, *(self._page_repository.get_active(page.id) or page for page in ordered[1:])]

    def _print(self, title: str, printed: list[PrintedPage], pages: list[Page]) -> PdfFile:
        page_ids = {page.id for page in pages}

        def read_attachment(attachment_id: int) -> AttachmentFile | None:
            attachment = self._attachments.get(attachment_id)
            if attachment is None or attachment.page_id not in page_ids:
                return None
            data = self._storage.download(key=attachment.storage_key)
            return AttachmentFile(data=data, content_type=attachment.content_type)

        return PdfFile(filename=export_filename(title, ".pdf"), data=self._render(printed, read_attachment))
