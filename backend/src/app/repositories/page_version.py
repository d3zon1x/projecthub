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

    def list_for_page(self, *, page_id: int, limit: int, offset: int) -> list[PageVersion]:
        """Versions without content, newest first, with their author loaded."""
        stmt = (
            select(PageVersion)
            .options(defer(PageVersion.content_md), joinedload(PageVersion.author))
            .where(PageVersion.page_id == page_id)
            .order_by(PageVersion.revision.desc())
            .limit(limit)
            .offset(offset)
        )
        return list(self._session.scalars(stmt))

    def get_for_page(self, *, page_id: int, version_id: int) -> PageVersion | None:
        stmt = (
            select(PageVersion)
            .options(joinedload(PageVersion.author))
            .where(PageVersion.id == version_id, PageVersion.page_id == page_id)
        )
        return self._session.scalar(stmt)

    def save_snapshot(self, page: Page) -> tuple[PageVersion, bool]:
        """Store the page's current state as a version.

        Returns the version and ``True`` if it was inserted, or the existing one and ``False`` if this
        revision was already saved (``ON CONFLICT DO NOTHING`` keeps concurrent snapshots from failing).
        """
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
            .returning(PageVersion.id)
        )
        created = self._session.scalar(stmt) is not None
        saved = (
            select(PageVersion)
            .options(joinedload(PageVersion.author))
            .where(PageVersion.page_id == page.id, PageVersion.revision == page.revision)
        )
        return self._session.scalars(saved).one(), created
