from dataclasses import dataclass

from sqlalchemy.orm import Session

from app.core.exceptions import ConflictError, NotFoundError, StaleRevisionError, ValidationError
from app.models.page import Page
from app.repositories.attachment import AttachmentRepository
from app.repositories.page import PageRepository
from app.services.page_history import PageHistory
from app.services.permissions import ProjectPermissions
from app.storage.base import StorageBackend, delete_objects_quietly


@dataclass(frozen=True, slots=True)
class PageSearchResult:
    page: Page
    snippet: str


def require_revision(page: Page, base_revision: int) -> None:
    """Fail fast when the client's ``base_revision`` is not the page's current revision."""
    if page.revision != base_revision:
        raise StaleRevisionError(current_revision=page.revision)


class PageService:
    def __init__(
        self,
        *,
        session: Session,
        pages: PageRepository,
        permissions: ProjectPermissions,
        history: PageHistory,
        attachments: AttachmentRepository,
        storage: StorageBackend,
    ) -> None:
        self._session = session
        self._pages = pages
        self._permissions = permissions
        self._history = history
        self._attachments = attachments
        self._storage = storage

    def create(
        self,
        *,
        project_id: int,
        user_id: int,
        title: str,
        parent_id: int | None,
        content_md: str = "",
    ) -> Page:
        self._permissions.require_member(project_id=project_id, user_id=user_id)
        self._pages.lock_tree(project_id)
        if parent_id is not None:
            self._ensure_valid_parent(project_id=project_id, parent_id=parent_id)

        page = Page(
            project_id=project_id,
            parent_id=parent_id,
            title=title,
            content_md=content_md,
            position=self._pages.next_position(project_id=project_id, parent_id=parent_id),
            created_by=user_id,
            updated_by=user_id,
        )
        self._pages.add(page)
        self._session.commit()
        return page

    def list_for_project(self, *, project_id: int, user_id: int) -> list[Page]:
        self._permissions.require_member(project_id=project_id, user_id=user_id)
        return self._pages.list_active(project_id)

    def search(self, *, project_id: int, user_id: int, query: str, limit: int) -> list[PageSearchResult]:
        self._permissions.require_member(project_id=project_id, user_id=user_id)
        matches = self._pages.search(project_id=project_id, query=query, limit=limit)
        return [PageSearchResult(page=page, snippet=snippet) for page, snippet in matches]

    def get(self, *, page_id: int, user_id: int) -> Page:
        page = self._pages.get_active(page_id)
        if page is None:
            raise NotFoundError("Page not found")
        self._permissions.require_member(project_id=page.project_id, user_id=user_id)
        return page

    def update(
        self,
        *,
        page_id: int,
        user_id: int,
        base_revision: int,
        title: str | None,
        content_md: str | None,
    ) -> Page:
        """Apply an edit made on top of ``base_revision``, saving the previous state as a version when due."""
        page = self.get(page_id=page_id, user_id=user_id)
        require_revision(page, base_revision)
        self._history.snapshot_before_edit(page, editor_id=user_id)
        return self.save_edit(page, user_id=user_id, base_revision=base_revision, title=title, content_md=content_md)

    def save_edit(
        self,
        page: Page,
        *,
        user_id: int,
        base_revision: int,
        title: str | None,
        content_md: str | None,
    ) -> Page:
        """Write a new revision with one atomic ``UPDATE ... WHERE revision = :base_revision`` and commit."""
        updated = self._pages.update_if_revision_matches(
            page_id=page.id,
            base_revision=base_revision,
            updated_by=user_id,
            title=title,
            content_md=content_md,
        )
        if not updated:
            current = self._pages.reload(page)
            if current.deleted_at is not None:
                raise NotFoundError("Page not found")
            raise StaleRevisionError(current_revision=current.revision)

        self._session.commit()
        return self._pages.reload(page)

    def move(self, *, page_id: int, user_id: int, parent_id: int | None, position: int) -> Page:
        """Move the page under ``parent_id`` at ``position`` and renumber the old and new siblings."""
        page = self.lock_active_page(page_id=page_id, user_id=user_id)
        if parent_id is not None:
            self._ensure_valid_parent(project_id=page.project_id, parent_id=parent_id)
            if self._pages.is_in_subtree(root_id=page.id, page_id=parent_id):
                raise ValidationError("A page cannot be moved into itself or its descendants")

        old_parent_id = page.parent_id
        siblings = [
            sibling
            for sibling in self._pages.list_children(project_id=page.project_id, parent_id=parent_id)
            if sibling.id != page.id
        ]
        siblings.insert(min(position, len(siblings)), page)
        self._pages.place_children(parent_id=parent_id, children=siblings)

        if old_parent_id != parent_id:
            old_siblings = self._pages.list_children(project_id=page.project_id, parent_id=old_parent_id)
            self._pages.place_children(parent_id=old_parent_id, children=old_siblings)

        self._session.commit()
        return self._pages.reload(page)

    def move_to_trash(self, *, page_id: int, user_id: int) -> None:
        page = self.lock_active_page(page_id=page_id, user_id=user_id)
        self._pages.soft_delete_subtree(page.id)
        self._session.commit()

    def list_trash(self, *, project_id: int, user_id: int) -> list[Page]:
        self._permissions.require_member(project_id=project_id, user_id=user_id)
        return self._pages.list_trash(project_id)

    def restore(self, *, page_id: int, user_id: int) -> Page:
        """Restore the page with its descendants; it goes to the root when its parent is still trashed."""
        page = self._lock_tree_of_trashed(page_id=page_id, user_id=user_id)

        parent_id = page.parent_id
        if parent_id is not None and self._pages.get_active(parent_id) is None:
            parent_id = None

        position = self._pages.next_position(project_id=page.project_id, parent_id=parent_id)
        self._pages.restore_subtree(page, parent_id=parent_id, position=position)
        self._session.commit()
        return self._pages.reload(page)

    def delete_permanently(self, *, page_id: int, user_id: int) -> None:
        """Delete a trashed page with its descendants and their attachment files."""
        page = self._lock_tree_of_trashed(page_id=page_id, user_id=user_id)
        storage_keys = self._attachments.storage_keys_for_pages(self._pages.subtree_ids(page.id))
        self._pages.delete(page)
        self._session.commit()
        delete_objects_quietly(self._storage, storage_keys)

    def lock_active_page(self, *, page_id: int, user_id: int) -> Page:
        """Check access, lock the project's tree, then re-read the page so it reflects committed changes."""
        page = self.get(page_id=page_id, user_id=user_id)
        self._pages.lock_tree(page.project_id)
        fresh = self._pages.get_fresh(page_id)
        if fresh is None or fresh.deleted_at is not None:
            raise NotFoundError("Page not found")
        return fresh

    def _lock_tree_of_trashed(self, *, page_id: int, user_id: int) -> Page:
        page = self._pages.get(page_id)
        if page is None:
            raise NotFoundError("Page not found")
        self._permissions.require_member(project_id=page.project_id, user_id=user_id)
        self._pages.lock_tree(page.project_id)
        fresh = self._pages.get_fresh(page_id)
        if fresh is None:
            raise NotFoundError("Page not found")
        if fresh.deleted_at is None:
            raise ConflictError("Page is not in the trash")
        return fresh

    def _ensure_valid_parent(self, *, project_id: int, parent_id: int) -> None:
        parent = self._pages.get_active(parent_id)
        if parent is None or parent.project_id != project_id:
            raise ValidationError("Parent page not found in this project")
