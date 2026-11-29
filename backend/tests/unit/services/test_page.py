from datetime import UTC, datetime
from unittest.mock import MagicMock, create_autospec

import pytest

from app.core.exceptions import (
    ConflictError,
    NotFoundError,
    PermissionDeniedError,
    StaleRevisionError,
    ValidationError,
)
from app.models.page import Page
from app.repositories.page import PageRepository
from app.services.page import PageService
from app.services.page_history import PageHistory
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
    repository.get_fresh.side_effect = lambda page_id: page if page_id == PAGE_ID else None
    repository.reload.side_effect = lambda reloaded: reloaded
    return repository


@pytest.fixture
def history() -> MagicMock:
    mock_history: MagicMock = create_autospec(PageHistory, instance=True)
    return mock_history


@pytest.fixture
def service(
    session: MagicMock,
    pages: MagicMock,
    projects: MagicMock,
    history: MagicMock,
    attachments: MagicMock,
    storage: MagicMock,
) -> PageService:
    return PageService(
        session=session,
        pages=pages,
        permissions=ProjectPermissions(projects),
        history=history,
        attachments=attachments,
        storage=storage,
    )


def test_create_root_page_appends_after_last_sibling(
    service: PageService,
    pages: MagicMock,
    session: MagicMock,
) -> None:
    pages.next_position.return_value = 4

    created = service.create(project_id=PROJECT_ID, user_id=PARTICIPANT_ID, title="Roadmap", parent_id=None)

    pages.lock_tree.assert_called_once_with(PROJECT_ID)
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


def test_update_snapshots_previous_state_and_commits(
    service: PageService,
    pages: MagicMock,
    session: MagicMock,
    history: MagicMock,
    page: Page,
) -> None:
    pages.update_if_revision_matches.return_value = True

    service.update(page_id=PAGE_ID, user_id=PARTICIPANT_ID, base_revision=3, title=None, content_md="# Hello")

    history.snapshot_before_edit.assert_called_once_with(page, editor_id=PARTICIPANT_ID)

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
    history: MagicMock,
) -> None:
    with pytest.raises(StaleRevisionError) as error:
        service.update(page_id=PAGE_ID, user_id=PARTICIPANT_ID, base_revision=2, title="New", content_md=None)

    assert error.value.extra == {"current_revision": 3}
    history.snapshot_before_edit.assert_not_called()
    pages.update_if_revision_matches.assert_not_called()
    session.commit.assert_not_called()


def test_update_losing_a_race_reports_new_revision(
    service: PageService,
    pages: MagicMock,
    session: MagicMock,
) -> None:
    pages.update_if_revision_matches.return_value = False

    def concurrent_edit(reloaded: Page) -> Page:
        reloaded.revision = 4
        return reloaded

    pages.reload.side_effect = concurrent_edit

    with pytest.raises(StaleRevisionError) as error:
        service.update(page_id=PAGE_ID, user_id=PARTICIPANT_ID, base_revision=3, title="New", content_md=None)

    assert error.value.extra == {"current_revision": 4}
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


def _sibling(page_id: int, position: int, parent_id: int | None = None) -> Page:
    return Page(id=page_id, project_id=PROJECT_ID, parent_id=parent_id, title=f"Page {page_id}", position=position)


def _placed(pages: MagicMock) -> list[tuple[int | None, list[int]]]:
    """Each ``place_children`` call as (parent_id, ordered child ids)."""
    return [
        (call.kwargs["parent_id"], [child.id for child in call.kwargs["children"]])
        for call in pages.place_children.call_args_list
    ]


def test_move_within_same_parent_inserts_at_position(
    service: PageService,
    pages: MagicMock,
    page: Page,
    session: MagicMock,
) -> None:
    pages.list_children.return_value = [page, _sibling(101, 1), _sibling(102, 2)]

    service.move(page_id=PAGE_ID, user_id=PARTICIPANT_ID, parent_id=None, position=1)

    assert _placed(pages) == [(None, [101, PAGE_ID, 102])]
    session.commit.assert_called_once_with()


def test_move_to_new_parent_renumbers_both_sibling_lists(service: PageService, pages: MagicMock, page: Page) -> None:
    new_parent = _sibling(200, 5)
    pages.get_active.side_effect = lambda page_id: {PAGE_ID: page, 200: new_parent}.get(page_id)
    pages.is_in_subtree.return_value = False
    pages.list_children.side_effect = lambda *, project_id, parent_id: (
        [_sibling(201, 0, parent_id=200)] if parent_id == 200 else [_sibling(101, 1)]
    )

    service.move(page_id=PAGE_ID, user_id=PARTICIPANT_ID, parent_id=200, position=99)

    pages.is_in_subtree.assert_called_once_with(root_id=PAGE_ID, page_id=200)
    assert _placed(pages) == [(200, [201, PAGE_ID]), (None, [101])]


def test_move_into_own_subtree_is_rejected(service: PageService, pages: MagicMock, page: Page) -> None:
    descendant = _sibling(300, 0, parent_id=PAGE_ID)
    pages.get_active.side_effect = lambda page_id: {PAGE_ID: page, 300: descendant}.get(page_id)
    pages.is_in_subtree.return_value = True

    with pytest.raises(ValidationError, match="cannot be moved into itself or its descendants"):
        service.move(page_id=PAGE_ID, user_id=PARTICIPANT_ID, parent_id=300, position=0)

    pages.place_children.assert_not_called()


def test_move_to_trash_soft_deletes_subtree(service: PageService, pages: MagicMock, session: MagicMock) -> None:
    service.move_to_trash(page_id=PAGE_ID, user_id=PARTICIPANT_ID)

    pages.lock_tree.assert_called_once_with(PROJECT_ID)
    pages.soft_delete_subtree.assert_called_once_with(PAGE_ID)
    session.commit.assert_called_once_with()


def test_list_trash_requires_membership(service: PageService, pages: MagicMock) -> None:
    with pytest.raises(PermissionDeniedError):
        service.list_trash(project_id=PROJECT_ID, user_id=OUTSIDER_ID)

    pages.list_trash.assert_not_called()


@pytest.fixture
def trashed_child(pages: MagicMock) -> Page:
    """A trashed page under parent 50; ``pages.get`` returns it."""
    child = _sibling(400, 3, parent_id=50)
    child.deleted_at = datetime.now(UTC)
    pages.get.side_effect = lambda page_id: child if page_id == 400 else None
    pages.get_fresh.side_effect = pages.get.side_effect
    pages.next_position.return_value = 7
    return child


def test_restore_keeps_parent_when_parent_is_active(
    service: PageService,
    pages: MagicMock,
    session: MagicMock,
    trashed_child: Page,
) -> None:
    pages.get_active.side_effect = lambda page_id: _sibling(50, 0) if page_id == 50 else None

    service.restore(page_id=400, user_id=PARTICIPANT_ID)

    pages.restore_subtree.assert_called_once_with(trashed_child, parent_id=50, position=7)
    session.commit.assert_called_once_with()


def test_restore_moves_to_root_when_parent_is_trashed(
    service: PageService,
    pages: MagicMock,
    trashed_child: Page,
) -> None:
    pages.get_active.side_effect = lambda page_id: None

    service.restore(page_id=400, user_id=PARTICIPANT_ID)

    pages.next_position.assert_called_once_with(project_id=PROJECT_ID, parent_id=None)
    pages.restore_subtree.assert_called_once_with(trashed_child, parent_id=None, position=7)


def test_restore_and_permanent_delete_require_trashed_page(service: PageService, pages: MagicMock, page: Page) -> None:
    pages.get.return_value = page
    pages.get_fresh.side_effect = None
    pages.get_fresh.return_value = page

    with pytest.raises(ConflictError, match="Page is not in the trash"):
        service.restore(page_id=PAGE_ID, user_id=PARTICIPANT_ID)
    with pytest.raises(ConflictError, match="Page is not in the trash"):
        service.delete_permanently(page_id=PAGE_ID, user_id=PARTICIPANT_ID)

    pages.delete.assert_not_called()


def test_permanent_delete_of_missing_page_raises_not_found(service: PageService, pages: MagicMock) -> None:
    pages.get.return_value = None

    with pytest.raises(NotFoundError):
        service.delete_permanently(page_id=999, user_id=PARTICIPANT_ID)


def test_delete_permanently_removes_trashed_page(
    service: PageService,
    pages: MagicMock,
    session: MagicMock,
    trashed_child: Page,
) -> None:
    service.delete_permanently(page_id=400, user_id=PARTICIPANT_ID)

    pages.delete.assert_called_once_with(trashed_child)
    session.commit.assert_called_once_with()


def test_delete_permanently_removes_subtree_attachment_files_after_commit(
    service: PageService,
    pages: MagicMock,
    attachments: MagicMock,
    events: list[str],
    trashed_child: Page,
) -> None:
    pages.subtree_ids.return_value = [400, 401]
    attachments.storage_keys_for_pages.return_value = ["x"]

    service.delete_permanently(page_id=400, user_id=PARTICIPANT_ID)

    attachments.storage_keys_for_pages.assert_called_once_with([400, 401])
    assert events == ["commit", "delete x"]


def test_search_wraps_matches_with_snippets(service: PageService, pages: MagicMock, page: Page) -> None:
    pages.search.return_value = [(page, "**match**")]

    [result] = service.search(project_id=PROJECT_ID, user_id=PARTICIPANT_ID, query="match", limit=5)

    pages.search.assert_called_once_with(project_id=PROJECT_ID, query="match", limit=5)
    assert result.page is page
    assert result.snippet == "**match**"


def test_move_of_page_trashed_while_waiting_for_the_lock_raises_not_found(
    service: PageService,
    pages: MagicMock,
    page: Page,
) -> None:
    trashed = Page(id=PAGE_ID, project_id=PROJECT_ID, title="Home", position=0, deleted_at=datetime.now(UTC))
    pages.get_fresh.side_effect = lambda page_id: trashed

    with pytest.raises(NotFoundError):
        service.move(page_id=PAGE_ID, user_id=PARTICIPANT_ID, parent_id=None, position=0)

    pages.place_children.assert_not_called()


def test_permanent_delete_of_page_restored_while_waiting_for_the_lock_is_rejected(
    service: PageService,
    pages: MagicMock,
    trashed_child: Page,
) -> None:
    restored = Page(id=400, project_id=PROJECT_ID, title="Child", position=0)
    pages.get_fresh.side_effect = lambda page_id: restored

    with pytest.raises(ConflictError):
        service.delete_permanently(page_id=400, user_id=PARTICIPANT_ID)

    pages.delete.assert_not_called()
