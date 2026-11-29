from typing import Any, cast

from sqlalchemy import CursorResult, func, select, update
from sqlalchemy.orm import Session, defer

from app.models.page import Page


class PageRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def get_active(self, page_id: int) -> Page | None:
        """Return the page unless it does not exist or is in the trash."""
        return self._session.scalar(select(Page).where(Page.id == page_id, Page.deleted_at.is_(None)))

    def list_active(self, project_id: int) -> list[Page]:
        """Return the project's pages without their Markdown content, ordered for building the tree."""
        stmt = (
            select(Page)
            .options(defer(Page.content_md))
            .where(Page.project_id == project_id, Page.deleted_at.is_(None))
            .order_by(Page.parent_id.asc().nulls_first(), Page.position, Page.id)
        )
        return list(self._session.scalars(stmt))

    def next_position(self, *, project_id: int, parent_id: int | None) -> int:
        """Position right after the last active sibling (0 when there are none)."""
        stmt = select(func.coalesce(func.max(Page.position) + 1, 0)).where(
            Page.project_id == project_id,
            Page.parent_id == parent_id,
            Page.deleted_at.is_(None),
        )
        return self._session.execute(stmt).scalar_one()

    def add(self, page: Page) -> Page:
        self._session.add(page)
        self._session.flush()
        self._session.refresh(page)
        return page

    def update_if_revision_matches(
        self,
        *,
        page_id: int,
        base_revision: int,
        updated_by: int,
        title: str | None,
        content_md: str | None,
    ) -> bool:
        """Apply the changes in one atomic ``UPDATE ... WHERE revision = :base_revision``.

        Returns ``False`` when no row matched, i.e. the page was changed (or trashed) concurrently.
        """
        values: dict[str, object] = {"revision": Page.revision + 1, "updated_by": updated_by}
        if title is not None:
            values["title"] = title
        if content_md is not None:
            values["content_md"] = content_md

        stmt = (
            update(Page)
            .where(Page.id == page_id, Page.revision == base_revision, Page.deleted_at.is_(None))
            .values(values)
            .execution_options(synchronize_session=False)
        )
        result = cast(CursorResult[Any], self._session.execute(stmt))  # DML statements return a CursorResult
        return result.rowcount == 1

    def reload(self, page: Page) -> Page:
        """Re-read the row from the database, discarding attribute values cached in the session."""
        self._session.refresh(page)
        return page
