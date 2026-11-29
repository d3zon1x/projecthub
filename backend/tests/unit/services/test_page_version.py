from unittest.mock import MagicMock, create_autospec

import pytest

from app.core.exceptions import NotFoundError, StaleRevisionError
from app.models.page import Page
from app.models.page_version import PageVersion
from app.repositories.page_version import PageVersionRepository
from app.services.page import PageService
from app.services.page_history import PageHistory
from app.services.page_version import PageVersionService
from tests.unit.constants import PARTICIPANT_ID, PROJECT_ID

PAGE_ID = 1
VERSION_ID = 7


@pytest.fixture
def page() -> Page:
    return Page(id=PAGE_ID, project_id=PROJECT_ID, title="Home", content_md="Now", revision=5)


@pytest.fixture
def version() -> PageVersion:
    return PageVersion(id=VERSION_ID, page_id=PAGE_ID, revision=2, title="Old home", content_md="Before")


@pytest.fixture
def pages(page: Page) -> MagicMock:
    page_service: MagicMock = create_autospec(PageService, instance=True)
    page_service.get.return_value = page
    return page_service


@pytest.fixture
def versions(version: PageVersion) -> MagicMock:
    repository: MagicMock = create_autospec(PageVersionRepository, instance=True)
    repository.get_for_page.side_effect = lambda *, page_id, version_id: (
        version if (page_id, version_id) == (PAGE_ID, VERSION_ID) else None
    )
    return repository


@pytest.fixture
def history() -> MagicMock:
    mock_history: MagicMock = create_autospec(PageHistory, instance=True)
    return mock_history


@pytest.fixture
def service(session: MagicMock, pages: MagicMock, versions: MagicMock, history: MagicMock) -> PageVersionService:
    return PageVersionService(session=session, pages=pages, versions=versions, history=history)


def test_create_saves_snapshot_and_commits(
    service: PageVersionService,
    history: MagicMock,
    session: MagicMock,
    page: Page,
    version: PageVersion,
) -> None:
    history.snapshot.return_value = (version, True)

    assert service.create(page_id=PAGE_ID, user_id=PARTICIPANT_ID, base_revision=5) == (version, True)
    history.snapshot.assert_called_once_with(page)
    session.commit.assert_called_once_with()


def test_create_with_stale_revision_is_rejected(
    service: PageVersionService,
    history: MagicMock,
    session: MagicMock,
) -> None:
    with pytest.raises(StaleRevisionError) as error:
        service.create(page_id=PAGE_ID, user_id=PARTICIPANT_ID, base_revision=4)

    assert error.value.extra == {"current_revision": 5}
    history.snapshot.assert_not_called()
    session.commit.assert_not_called()


def test_list_checks_page_access_first(service: PageVersionService, pages: MagicMock, versions: MagicMock) -> None:
    pages.get.side_effect = NotFoundError("Page not found")

    with pytest.raises(NotFoundError):
        service.list_for_page(page_id=PAGE_ID, user_id=PARTICIPANT_ID, limit=10, offset=0)

    versions.list_for_page.assert_not_called()


def test_get_version_of_another_page_raises_not_found(service: PageVersionService) -> None:
    with pytest.raises(NotFoundError, match="Version not found"):
        service.get(page_id=PAGE_ID, version_id=999, user_id=PARTICIPANT_ID)


def test_restore_snapshots_current_state_then_applies_version(
    service: PageVersionService,
    pages: MagicMock,
    history: MagicMock,
    page: Page,
) -> None:
    restored = service.restore(page_id=PAGE_ID, version_id=VERSION_ID, user_id=PARTICIPANT_ID, base_revision=5)

    history.snapshot.assert_called_once_with(page)
    pages.save_edit.assert_called_once_with(
        page,
        user_id=PARTICIPANT_ID,
        base_revision=5,
        title="Old home",
        content_md="Before",
    )
    assert restored is pages.save_edit.return_value


def test_restore_with_stale_revision_fails_before_any_snapshot(
    service: PageVersionService,
    pages: MagicMock,
    history: MagicMock,
) -> None:
    with pytest.raises(StaleRevisionError):
        service.restore(page_id=PAGE_ID, version_id=VERSION_ID, user_id=PARTICIPANT_ID, base_revision=4)

    history.snapshot.assert_not_called()
    pages.get.assert_called_once_with(page_id=PAGE_ID, user_id=PARTICIPANT_ID)
