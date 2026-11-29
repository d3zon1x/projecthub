from sqlalchemy.orm import Session

from app.core.exceptions import NotFoundError
from app.models.page import Page
from app.models.page_version import PageVersion
from app.repositories.page_version import PageVersionRepository
from app.services.page import PageService, require_revision
from app.services.page_history import PageHistory


class PageVersionService:
    """Version history of a page. Versions are never changed; restoring one creates a new revision."""

    def __init__(
        self,
        *,
        session: Session,
        pages: PageService,
        versions: PageVersionRepository,
        history: PageHistory,
    ) -> None:
        self._session = session
        self._pages = pages
        self._versions = versions
        self._history = history

    def create(self, *, page_id: int, user_id: int, base_revision: int) -> tuple[PageVersion, bool]:
        """Explicitly save the current state; returns the version and whether it was newly created."""
        page = self._pages.get(page_id=page_id, user_id=user_id)
        require_revision(page, base_revision)

        version, created = self._history.snapshot(page)
        self._session.commit()
        return version, created

    def list_for_page(self, *, page_id: int, user_id: int, limit: int, offset: int) -> list[PageVersion]:
        self._pages.get(page_id=page_id, user_id=user_id)
        return self._versions.list_for_page(page_id=page_id, limit=limit, offset=offset)

    def get(self, *, page_id: int, version_id: int, user_id: int) -> PageVersion:
        self._pages.get(page_id=page_id, user_id=user_id)
        return self._get_version(page_id=page_id, version_id=version_id)

    def restore(self, *, page_id: int, version_id: int, user_id: int, base_revision: int) -> Page:
        """Save the current state, then apply the version's title and content as a new revision."""
        page = self._pages.get(page_id=page_id, user_id=user_id)
        version = self._get_version(page_id=page_id, version_id=version_id)
        require_revision(page, base_revision)

        self._history.snapshot(page)
        return self._pages.save_edit(
            page,
            user_id=user_id,
            base_revision=base_revision,
            title=version.title,
            content_md=version.content_md,
        )

    def _get_version(self, *, page_id: int, version_id: int) -> PageVersion:
        version = self._versions.get_for_page(page_id=page_id, version_id=version_id)
        if version is None:
            raise NotFoundError("Version not found")
        return version
