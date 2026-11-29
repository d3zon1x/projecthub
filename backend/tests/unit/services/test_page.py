from datetime import UTC, datetime
from unittest.mock import MagicMock, create_autospec

import pytest

from app.core.exceptions import NotFoundError, PermissionDeniedError, StaleRevisionError, ValidationError
from app.models.page import Page
from app.repositories.page import PageRepository
from app.services.page import PageService
from app.services.permissions import ProjectPermissions
from tests.unit.constants import OUTSIDER_ID, PARTICIPANT_ID, PROJECT_ID

PAGE_ID = 100
OTHER_PROJECT_ID = 20


@pytest.fixture
def page() -> Page:
    return Page(id=PAGE_ID, project_id=PROJECT_ID, parent_id=None, title="Home", content_md="", position=0, revision=3)


@pytest.fixture
def pages(page: Page) -> MagicMock:
    repository: MagicMock = create_autospec(PageRepository, instance=True)
    repository.get_active.side_effect = lambda page_id: page if page_id == PAGE_ID else None
    repository.reload.side_effect = lambda reloaded: reloaded
    return repository


@pytest.fixture
def service(session: MagicMock, pages: MagicMock, projects: MagicMock) -> PageService:
    return PageService(session=session, pages=pages, permissions=ProjectPermissions(projects))


def test_create_root_page_appends_after_last_sibling(
    service: PageService,
    pages: MagicMock,
    session: MagicMock,
) -> None:
    pages.next_position.return_value = 4

    created = service.create(project_id=PROJECT_ID, user_id=PARTICIPANT_ID, title="Roadmap", parent_id=None)

    pages.next_position.assert_called_once_with(project_id=PROJECT_ID, parent_id=None)
    pages.add.assert_called_once_with(created)
    session.commit.assert_called_once_with()
    assert (created.title, created.position, created.parent_id) == ("Roadmap", 4, None)
    assert created.created_by == created.updated_by == PARTICIPANT_ID


def test_create_nested_page_under_existing_parent(service: PageService, pages: MagicMock) -> None:
    pages.next_position.return_value = 0

    created = service.create(project_id=PROJECT_ID, user_id=PARTICIPANT_ID, title="Child", parent_id=PAGE_ID)

    assert created.parent_id == PAGE_ID
    pages.next_position.assert_called_once_with(project_id=PROJECT_ID, parent_id=PAGE_ID)


def test_create_rejects_outsider(service: PageService, pages: MagicMock) -> None:
    with pytest.raises(PermissionDeniedError):
        service.create(project_id=PROJECT_ID, user_id=OUTSIDER_ID, title="Roadmap", parent_id=None)

    pages.add.assert_not_called()


@pytest.mark.parametrize("parent_id", [999, PAGE_ID], ids=["missing-or-trashed-parent", "parent-in-other-project"])
def test_create_rejects_invalid_parent(service: PageService, pages: MagicMock, page: Page, parent_id: int) -> None:
    page.project_id = OTHER_PROJECT_ID

    with pytest.raises(ValidationError, match="Parent page not found in this project"):
        service.create(project_id=PROJECT_ID, user_id=PARTICIPANT_ID, title="Child", parent_id=parent_id)

    pages.add.assert_not_called()


def test_get_missing_or_trashed_page_raises_not_found(service: PageService) -> None:
    with pytest.raises(NotFoundError, match="Page not found"):
        service.get(page_id=999, user_id=PARTICIPANT_ID)


def test_get_rejects_outsider(service: PageService) -> None:
    with pytest.raises(PermissionDeniedError):
        service.get(page_id=PAGE_ID, user_id=OUTSIDER_ID)


def test_update_commits_when_revision_matches(service: PageService, pages: MagicMock, session: MagicMock) -> None:
    pages.update_if_revision_matches.return_value = True

    service.update(page_id=PAGE_ID, user_id=PARTICIPANT_ID, base_revision=3, title=None, content_md="# Hello")

    pages.update_if_revision_matches.assert_called_once_with(
        page_id=PAGE_ID,
        base_revision=3,
        updated_by=PARTICIPANT_ID,
        title=None,
        content_md="# Hello",
    )
    session.commit.assert_called_once_with()


def test_update_with_stale_revision_reports_current_revision(
    service: PageService,
    pages: MagicMock,
    session: MagicMock,
) -> None:
    pages.update_if_revision_matches.return_value = False

    with pytest.raises(StaleRevisionError) as error:
        service.update(page_id=PAGE_ID, user_id=PARTICIPANT_ID, base_revision=2, title="New", content_md=None)

    assert error.value.extra == {"current_revision": 3}
    session.commit.assert_not_called()


def test_update_of_page_trashed_concurrently_raises_not_found(
    service: PageService,
    pages: MagicMock,
    page: Page,
) -> None:
    pages.update_if_revision_matches.return_value = False

    def trash(reloaded: Page) -> Page:
        reloaded.deleted_at = datetime.now(UTC)
        return reloaded

    pages.reload.side_effect = trash

    with pytest.raises(NotFoundError):
        service.update(page_id=PAGE_ID, user_id=PARTICIPANT_ID, base_revision=3, title="New", content_md=None)
