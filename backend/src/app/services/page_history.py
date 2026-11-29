from datetime import UTC, datetime, timedelta

from app.models.page import Page
from app.models.page_version import PageVersion
from app.repositories.page_version import PageVersionRepository


class PageHistory:
    """Decides when a page's current state is saved as a version. Callers own the transaction."""

    def __init__(self, *, versions: PageVersionRepository, snapshot_interval: timedelta) -> None:
        self._versions = versions
        self._snapshot_interval = snapshot_interval

    def snapshot(self, page: Page) -> tuple[PageVersion, bool]:
        """Save the page's current state; returns the version and whether it was newly created."""
        return self._versions.save_snapshot(page)

    def snapshot_before_edit(self, page: Page, *, editor_id: int) -> None:
        """Save the state about to be overwritten when another user wrote it or the last version is too old."""
        latest = self._versions.latest(page.id)
        is_due = (
            latest is None
            or page.updated_by != editor_id
            or datetime.now(UTC) - latest.created_at >= self._snapshot_interval
        )
        if is_due:
            self._versions.save_snapshot(page)
