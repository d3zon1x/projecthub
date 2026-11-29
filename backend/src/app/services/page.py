from sqlalchemy.orm import Session

from app.core.exceptions import NotFoundError, StaleRevisionError, ValidationError
from app.models.page import Page
from app.repositories.page import PageRepository
from app.services.permissions import ProjectPermissions


class PageService:
    def __init__(self, *, session: Session, pages: PageRepository, permissions: ProjectPermissions) -> None:
        self._session = session
        self._pages = pages
        self._permissions = permissions

    def create(self, *, project_id: int, user_id: int, title: str, parent_id: int | None) -> Page:
        self._permissions.require_member(project_id=project_id, user_id=user_id)
        if parent_id is not None:
            self._ensure_valid_parent(project_id=project_id, parent_id=parent_id)

        page = Page(
            project_id=project_id,
            parent_id=parent_id,
            title=title,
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
        page = self.get(page_id=page_id, user_id=user_id)

        updated = self._pages.update_if_revision_matches(
            page_id=page_id,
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

    def _ensure_valid_parent(self, *, project_id: int, parent_id: int) -> None:
        parent = self._pages.get_active(parent_id)
        if parent is None or parent.project_id != project_id:
            raise ValidationError("Parent page not found in this project")
