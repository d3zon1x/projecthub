from collections.abc import Sequence
from typing import Any, cast

from sqlalchemy import CursorResult, Select, exists, func, or_, select, update
from sqlalchemy.orm import Session, aliased, defer

from app.models.page import SEARCH_CONFIG, Page, search_document

PAGE_TREE_LOCK = 1
"""First key of the advisory lock that serializes tree changes; the second key is the project id."""

SNIPPET_OPTIONS = "StartSel=**, StopSel=**, MaxWords=30, MinWords=10"
"""ts_headline options: matches are wrapped in Markdown bold so the snippet renders like the page."""


class PageRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def get(self, page_id: int) -> Page | None:
        """Return the page whether it is active or in the trash."""
        return self._session.get(Page, page_id)

    def get_fresh(self, page_id: int) -> Page | None:
        """Re-read the page from the database, replacing any state cached in the session."""
        return self._session.get(Page, page_id, populate_existing=True)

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

    def list_children(self, *, project_id: int, parent_id: int | None) -> list[Page]:
        """Active pages directly under ``parent_id`` (project roots when ``None``), in display order."""
        stmt = (
            select(Page)
            .where(Page.project_id == project_id, Page.parent_id == parent_id, Page.deleted_at.is_(None))
            .order_by(Page.position, Page.id)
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

    def lock_tree(self, project_id: int) -> None:
        """Serialize tree changes of one project until the transaction ends.

        Checks such as "the parent is active" or "the new parent is not a descendant" are only valid
        while no other transaction changes the tree, so create/move/trash/restore/delete take this lock first.
        """
        self._session.execute(select(func.pg_advisory_xact_lock(PAGE_TREE_LOCK, project_id)))

    def list_active_subtree(self, root_id: int) -> list[Page]:
        """The active page ``root_id`` and its active descendants, without their Markdown content.

        The walk stops at trashed pages, so nothing below a trashed page is returned.
        """
        subtree = (
            select(Page.id).where(Page.id == root_id, Page.deleted_at.is_(None)).cte("active_subtree", recursive=True)
        )
        children = select(Page.id).join(subtree, Page.parent_id == subtree.c.id).where(Page.deleted_at.is_(None))
        subtree = subtree.union(children)
        stmt = (
            select(Page)
            .options(defer(Page.content_md))
            .where(Page.id.in_(select(subtree.c.id)))
            .order_by(Page.parent_id.asc().nulls_first(), Page.position, Page.id)
        )
        return list(self._session.scalars(stmt))

    def subtree_ids(self, root_id: int) -> list[int]:
        """``root_id`` and the ids of all its descendants."""
        return list(self._session.scalars(self._subtree_ids(root_id)))

    def is_in_subtree(self, *, root_id: int, page_id: int) -> bool:
        """Whether ``page_id`` is ``root_id`` itself or one of its descendants."""
        subtree = self._subtree_ids(root_id).subquery()
        return bool(self._session.scalar(select(exists().where(subtree.c.id == page_id))))

    def add(self, page: Page) -> Page:
        self._session.add(page)
        self._session.flush()
        self._session.refresh(page)
        return page

    def place_children(self, *, parent_id: int | None, children: Sequence[Page]) -> None:
        """Make ``children`` the children of ``parent_id`` with positions 0..n-1 in the given order."""
        for position, child in enumerate(children):
            child.parent_id = parent_id
            child.position = position
        self._session.flush()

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

    def soft_delete_subtree(self, page_id: int) -> None:
        """Move the page and its active descendants to the trash with one shared ``deleted_at``."""
        stmt = (
            update(Page)
            .where(Page.id.in_(self._subtree_ids(page_id)), Page.deleted_at.is_(None))
            .values(deleted_at=func.now())
            .execution_options(synchronize_session=False)
        )
        self._session.execute(stmt)

    def restore_subtree(self, page: Page, *, parent_id: int | None, position: int) -> None:
        """Restore the page and the descendants that were trashed together with it (same ``deleted_at``)."""
        stmt = (
            update(Page)
            .where(Page.id.in_(self._subtree_ids(page.id)), Page.deleted_at == page.deleted_at)
            .values(deleted_at=None)
            .execution_options(synchronize_session=False)
        )
        self._session.execute(stmt)
        page.parent_id = parent_id
        page.position = position
        self._session.flush()

    def list_trash(self, project_id: int) -> list[Page]:
        """Trashed pages whose parent is not trashed (or that have no parent), most recently deleted first."""
        parent = aliased(Page)
        stmt = (
            select(Page)
            .options(defer(Page.content_md))
            .outerjoin(parent, Page.parent_id == parent.id)
            .where(
                Page.project_id == project_id,
                Page.deleted_at.is_not(None),
                or_(parent.id.is_(None), parent.deleted_at.is_(None)),
            )
            .order_by(Page.deleted_at.desc(), Page.id)
        )
        return list(self._session.scalars(stmt))

    def delete(self, page: Page) -> None:
        """Hard-delete the page; the database cascades the delete to its descendants."""
        self._session.delete(page)
        self._session.flush()

    def search(self, *, project_id: int, query: str, limit: int) -> list[tuple[Page, str]]:
        """The ``limit`` best-matching active pages with a highlighted content snippet, best match first.

        Ranking runs over all matches, but ``ts_headline`` (the expensive part) only over the returned rows.
        """
        ts_query = func.websearch_to_tsquery(SEARCH_CONFIG, query)
        rank = func.ts_rank(search_document, ts_query).label("rank")
        best = (
            select(Page.id, rank)
            .where(
                Page.project_id == project_id,
                Page.deleted_at.is_(None),
                search_document.bool_op("@@")(ts_query),
            )
            .order_by(rank.desc(), Page.id)
            .limit(limit)
            .subquery()
        )
        snippet = func.ts_headline(SEARCH_CONFIG, Page.content_md, ts_query, SNIPPET_OPTIONS)
        stmt = (
            select(Page, snippet)
            .options(defer(Page.content_md))
            .join(best, best.c.id == Page.id)
            .order_by(best.c.rank.desc(), Page.id)
        )
        return [(page, page_snippet) for page, page_snippet in self._session.execute(stmt)]

    @staticmethod
    def _subtree_ids(root_id: int) -> Select[tuple[int]]:
        """Recursive CTE selecting ``root_id`` and the ids of all its descendants, trashed or not.

        ``UNION`` (not ``UNION ALL``) drops ids that were already found, so the query ends even on a cycle.
        """
        subtree = select(Page.id).where(Page.id == root_id).cte("subtree", recursive=True)
        children = select(Page.id).join(subtree, Page.parent_id == subtree.c.id)
        subtree = subtree.union(children)
        return select(subtree.c.id)
