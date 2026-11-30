from sqlalchemy import ColumnElement, func, or_, select
from sqlalchemy.orm import Session

from app.models.page import Page
from app.models.share_link import ShareLink
from app.models.user import User


def _is_usable() -> ColumnElement[bool]:
    """Not revoked and not expired, judged by the database clock."""
    return ShareLink.revoked_at.is_(None) & or_(ShareLink.expires_at.is_(None), ShareLink.expires_at > func.now())


class ShareLinkRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def add(self, share_link: ShareLink) -> ShareLink:
        self._session.add(share_link)
        self._session.flush()
        self._session.refresh(share_link)
        return share_link

    def get_for_page(self, *, share_link_id: int, page_id: int) -> ShareLink | None:
        stmt = select(ShareLink).where(ShareLink.id == share_link_id, ShareLink.page_id == page_id)
        return self._session.scalar(stmt)

    def list_usable_for_page(self, page_id: int) -> list[tuple[ShareLink, str | None]]:
        """The page's links that still work, newest first, each with the login of the member who created it."""
        stmt = (
            select(ShareLink, User.login)
            .outerjoin(User, User.id == ShareLink.created_by)
            .where(ShareLink.page_id == page_id, _is_usable())
            .order_by(ShareLink.created_at.desc(), ShareLink.id.desc())
        )
        return [(share_link, login) for share_link, login in self._session.execute(stmt)]

    def get_usable_by_token_hash(self, token_hash: str) -> ShareLink | None:
        """The link with this token if it still works and its page is not in the trash."""
        stmt = (
            select(ShareLink)
            .join(Page, Page.id == ShareLink.page_id)
            .where(ShareLink.token_hash == token_hash, _is_usable(), Page.deleted_at.is_(None))
        )
        return self._session.scalar(stmt)

    def revoke(self, share_link: ShareLink) -> None:
        share_link.revoked_at = func.now()
        self._session.flush()
