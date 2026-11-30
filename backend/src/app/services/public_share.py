from dataclasses import dataclass

from app.core.exceptions import NotFoundError
from app.core.security import hash_token
from app.models.attachment import Attachment
from app.models.page import Page
from app.models.share_link import ShareLink
from app.repositories.attachment import AttachmentRepository
from app.repositories.page import PageRepository
from app.repositories.share_link import ShareLinkRepository
from app.storage.base import StorageBackend

SHARE_NOT_FOUND = "Shared page not found"
"""One message for every failure, so a visitor cannot tell a revoked or expired link from a wrong one."""


@dataclass(frozen=True, slots=True)
class SharedPage:
    root_page_id: int
    page: Page
    """The page being viewed, with its content."""
    pages: list[Page]
    """Every page the link gives access to (the root, plus its active subpages when they are included)."""


class PublicShareService:
    """Read-only access through a share link, without signing in.

    Every read resolves the token again, so revoking a link, its expiry or trashing its page takes
    effect at once. Subpages are worked out on each request: moving a page into or out of the shared
    subtree changes what the link shows.
    """

    def __init__(
        self,
        *,
        share_links: ShareLinkRepository,
        pages: PageRepository,
        attachments: AttachmentRepository,
        storage: StorageBackend,
    ) -> None:
        self._share_links = share_links
        self._pages = pages
        self._attachments = attachments
        self._storage = storage

    def open(self, *, token: str, page_id: int | None = None) -> SharedPage:
        """The shared page itself (``page_id`` omitted) or one of its subpages."""
        share_link = self._resolve(token)
        shared_pages = self._shared_pages(share_link)
        target_id = share_link.page_id if page_id is None else page_id
        if target_id not in {page.id for page in shared_pages}:
            raise NotFoundError(SHARE_NOT_FOUND)
        page = self._pages.get_active(target_id)
        if page is None:
            raise NotFoundError(SHARE_NOT_FOUND)
        return SharedPage(root_page_id=share_link.page_id, page=page, pages=shared_pages)

    def download_attachment(self, *, token: str, attachment_id: int) -> tuple[Attachment, bytes]:
        """A file attached to one of the shared pages; files of other pages are not reachable."""
        share_link = self._resolve(token)
        attachment = self._attachments.get(attachment_id)
        shared_ids = {page.id for page in self._shared_pages(share_link)}
        if attachment is None or attachment.page_id not in shared_ids:
            raise NotFoundError(SHARE_NOT_FOUND)
        return attachment, self._storage.download(key=attachment.storage_key)

    def _resolve(self, token: str) -> ShareLink:
        share_link = self._share_links.get_usable_by_token_hash(hash_token(token))
        if share_link is None:
            raise NotFoundError(SHARE_NOT_FOUND)
        return share_link

    def _shared_pages(self, share_link: ShareLink) -> list[Page]:
        if share_link.include_subpages:
            return self._pages.list_active_subtree(share_link.page_id)
        root = self._pages.get_active(share_link.page_id)
        return [] if root is None else [root]
