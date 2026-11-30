from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.core.exceptions import NotFoundError, ValidationError
from app.core.security import generate_token, hash_token
from app.models.share_link import ShareLink
from app.repositories.share_link import ShareLinkRepository
from app.services.page import PageService


@dataclass(frozen=True, slots=True)
class CreatedShareLink:
    share_link: ShareLink
    token: str
    """The secret part of the link; it is not stored, so this is the only time it is available."""


@dataclass(frozen=True, slots=True)
class ListedShareLink:
    share_link: ShareLink
    creator_login: str | None


class ShareService:
    """Share links of a page, managed by project members. Any member may create and revoke any link of the page."""

    def __init__(self, *, session: Session, pages: PageService, share_links: ShareLinkRepository) -> None:
        self._session = session
        self._pages = pages
        self._share_links = share_links

    def create(
        self,
        *,
        page_id: int,
        user_id: int,
        include_subpages: bool,
        expires_at: datetime | None,
    ) -> CreatedShareLink:
        page = self._pages.get(page_id=page_id, user_id=user_id)
        if expires_at is not None and expires_at <= datetime.now(UTC):
            raise ValidationError("The expiry time must be in the future")

        token = generate_token()
        share_link = self._share_links.add(
            ShareLink(
                page_id=page.id,
                token_hash=hash_token(token),
                include_subpages=include_subpages,
                created_by=user_id,
                expires_at=expires_at,
            ),
        )
        self._session.commit()
        return CreatedShareLink(share_link=share_link, token=token)

    def list_usable(self, *, page_id: int, user_id: int) -> list[ListedShareLink]:
        """Links that still work: not revoked and not expired."""
        self._pages.get(page_id=page_id, user_id=user_id)
        return [
            ListedShareLink(share_link=share_link, creator_login=login)
            for share_link, login in self._share_links.list_usable_for_page(page_id)
        ]

    def revoke(self, *, page_id: int, share_link_id: int, user_id: int) -> None:
        """Stop the link from working; revoking it again changes nothing."""
        self._pages.get(page_id=page_id, user_id=user_id)
        share_link = self._share_links.get_for_page(share_link_id=share_link_id, page_id=page_id)
        if share_link is None:
            raise NotFoundError("Share link not found")
        if share_link.revoked_at is None:
            self._share_links.revoke(share_link)
            self._session.commit()
