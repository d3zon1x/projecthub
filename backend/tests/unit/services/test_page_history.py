from datetime import UTC, datetime, timedelta
from unittest.mock import MagicMock, create_autospec

import pytest

from app.models.page import Page
from app.models.page_version import PageVersion
from app.repositories.page_version import PageVersionRepository
from app.services.page_history import PageHistory
from tests.unit.constants import OWNER_ID, PARTICIPANT_ID, PROJECT_ID

INTERVAL = timedelta(minutes=10)


@pytest.fixture
def page() -> Page:
    return Page(id=1, project_id=PROJECT_ID, title="Home", content_md="Text", revision=5, updated_by=OWNER_ID)


@pytest.fixture
def versions() -> MagicMock:
    repository: MagicMock = create_autospec(PageVersionRepository, instance=True)
    return repository


@pytest.fixture
def history(versions: MagicMock) -> PageHistory:
    return PageHistory(versions=versions, snapshot_interval=INTERVAL)


def _version_created(ago: timedelta) -> PageVersion:
    return PageVersion(page_id=1, revision=4, title="Home", content_md="", created_at=datetime.now(UTC) - ago)


def test_snapshot_saves_current_state(history: PageHistory, versions: MagicMock, page: Page) -> None:
    versions.save_snapshot.return_value = (MagicMock(spec=PageVersion), True)

    assert history.snapshot(page) is versions.save_snapshot.return_value

    versions.save_snapshot.assert_called_once_with(page)


@pytest.mark.parametrize(
    ("latest", "editor_id"),
    [
        (None, OWNER_ID),
        (_version_created(ago=INTERVAL + timedelta(seconds=1)), OWNER_ID),
        (_version_created(ago=timedelta(seconds=30)), PARTICIPANT_ID),
    ],
    ids=["no-versions-yet", "last-version-too-old", "editor-changed"],
)
def test_snapshot_before_edit_saves_when_due(
    history: PageHistory,
    versions: MagicMock,
    page: Page,
    latest: PageVersion | None,
    editor_id: int,
) -> None:
    versions.latest.return_value = latest

    history.snapshot_before_edit(page, editor_id=editor_id)

    versions.save_snapshot.assert_called_once_with(page)


def test_snapshot_before_edit_skips_recent_edit_by_same_user(
    history: PageHistory,
    versions: MagicMock,
    page: Page,
) -> None:
    versions.latest.return_value = _version_created(ago=timedelta(seconds=30))

    history.snapshot_before_edit(page, editor_id=OWNER_ID)

    versions.save_snapshot.assert_not_called()
