from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, defer, joinedload

from app.models.page import Page
from app.models.page_version import PageVersion


class PageVersionRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def latest(self, page_id: int) -> PageVersion | None:
        stmt = (
            select(PageVersion)
            .options(defer(PageVersion.content_md))
            .where(PageVersion.page_id == page_id)
            .order_by(PageVersion.revision.desc())
            .limit(1)
        )
        return self._session.scalar(stmt)

    def list_for_page(self, page_id: int) -> list[PageVersion]:
        """Versions without content, newest first, with their author loaded."""
        stmt = (
            select(PageVersion)
            .options(defer(PageVersion.content_md), joinedload(PageVersion.author))
            .where(PageVersion.page_id == page_id)
            .order_by(PageVersion.revision.desc())
        )
        return list(self._session.scalars(stmt))

    def get_for_page(self, *, page_id: int, version_id: int) -> PageVersion | None:
        stmt = (
            select(PageVersion)
            .options(joinedload(PageVersion.author))
            .where(PageVersion.id == version_id, PageVersion.page_id == page_id)
        )
        return self._session.scalar(stmt)

    def save_snapshot(self, page: Page) -> PageVersion:
        """Store the page's current state as a version; a revision that is already saved is reused."""
        stmt = (
            insert(PageVersion)
            .values(
                page_id=page.id,
                revision=page.revision,
                title=page.title,
                content_md=page.content_md,
                created_by=page.updated_by,
            )
            .on_conflict_do_nothing(constraint="uq_page_versions_page_id_revision")
        )
        self._session.execute(stmt)
        saved = (
            select(PageVersion)
            .options(joinedload(PageVersion.author))
            .where(PageVersion.page_id == page.id, PageVersion.revision == page.revision)
        )
        return self._session.scalars(saved).one()
