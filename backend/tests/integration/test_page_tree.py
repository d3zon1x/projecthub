from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.integration.helpers import RegisteredUser, RegisterUser, create_page, create_project, page_ids

pytestmark = pytest.mark.integration


def _move(client: TestClient, user: RegisteredUser, page_id: int, parent_id: int | None, position: int) -> Any:
    return client.patch(
        f"/api/v1/pages/{page_id}/move",
        headers=user.headers,
        json={"parent_id": parent_id, "position": position},
    )


def _positions(client: TestClient, user: RegisteredUser, project_id: int) -> dict[int, tuple[int | None, int]]:
    """Map of page id to (parent_id, position) for the project's active pages."""
    response = client.get(f"/api/v1/projects/{project_id}/pages", headers=user.headers)
    return {page["id"]: (page["parent_id"], page["position"]) for page in response.json()}


def test_move_reorders_within_same_parent(client: TestClient, owner: RegisteredUser, project_id: int) -> None:
    first, second, third = (create_page(client, owner, project_id, title)["id"] for title in ("A", "B", "C"))

    response = _move(client, owner, third, parent_id=None, position=0)

    assert response.status_code == 200
    assert _positions(client, owner, project_id) == {third: (None, 0), first: (None, 1), second: (None, 2)}


def test_move_to_new_parent_renumbers_old_and_new_siblings(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
) -> None:
    first, second, third = (create_page(client, owner, project_id, title)["id"] for title in ("A", "B", "C"))
    child = create_page(client, owner, project_id, "A1", parent_id=first)["id"]

    response = _move(client, owner, second, parent_id=first, position=99)

    assert response.status_code == 200
    assert response.json()["parent_id"] == first
    assert _positions(client, owner, project_id) == {
        first: (None, 0),
        third: (None, 1),
        child: (first, 0),
        second: (first, 1),
    }


@pytest.mark.parametrize("target", ["self", "descendant"])
def test_move_into_itself_or_descendant_is_rejected(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
    target: str,
) -> None:
    root = create_page(client, owner, project_id, "Root")["id"]
    child = create_page(client, owner, project_id, "Child", parent_id=root)["id"]
    grandchild = create_page(client, owner, project_id, "Grandchild", parent_id=child)["id"]

    response = _move(client, owner, root, parent_id=root if target == "self" else grandchild, position=0)

    assert response.status_code == 400
    assert response.json() == {"detail": "A page cannot be moved into itself or its descendants"}


def test_move_to_parent_in_another_project_is_rejected(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
) -> None:
    page = create_page(client, owner, project_id, "Page")["id"]
    foreign_parent = create_page(client, owner, create_project(client, owner, "Other"), "Foreign")["id"]

    response = _move(client, owner, page, parent_id=foreign_parent, position=0)

    assert response.status_code == 400


def test_delete_moves_page_with_descendants_to_trash(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
) -> None:
    root = create_page(client, owner, project_id, "Root")["id"]
    child = create_page(client, owner, project_id, "Child", parent_id=root)["id"]
    kept = create_page(client, owner, project_id, "Kept")["id"]

    response = client.delete(f"/api/v1/pages/{root}", headers=owner.headers)

    assert response.status_code == 204
    assert page_ids(client, owner, project_id) == [kept]
    assert client.get(f"/api/v1/pages/{child}", headers=owner.headers).status_code == 404
    trash = client.get(f"/api/v1/projects/{project_id}/trash", headers=owner.headers)
    assert trash.status_code == 200
    assert [page["id"] for page in trash.json()] == [root]
    assert trash.json()[0]["deleted_at"] is not None


def test_restore_brings_back_page_with_descendants(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
) -> None:
    root = create_page(client, owner, project_id, "Root")["id"]
    child = create_page(client, owner, project_id, "Child", parent_id=root)["id"]
    client.delete(f"/api/v1/pages/{root}", headers=owner.headers)

    response = client.post(f"/api/v1/pages/{root}/restore", headers=owner.headers)

    assert response.status_code == 200
    assert _positions(client, owner, project_id) == {root: (None, 0), child: (root, 0)}
    assert client.get(f"/api/v1/projects/{project_id}/trash", headers=owner.headers).json() == []


def test_restore_goes_to_root_when_parent_is_still_in_trash(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
) -> None:
    other_root = create_page(client, owner, project_id, "Other root")["id"]
    parent = create_page(client, owner, project_id, "Parent")["id"]
    child = create_page(client, owner, project_id, "Child", parent_id=parent)["id"]
    grandchild = create_page(client, owner, project_id, "Grandchild", parent_id=child)["id"]
    client.delete(f"/api/v1/pages/{parent}", headers=owner.headers)

    response = client.post(f"/api/v1/pages/{child}/restore", headers=owner.headers)

    assert response.status_code == 200
    assert response.json()["parent_id"] is None
    assert _positions(client, owner, project_id) == {
        other_root: (None, 0),
        child: (None, 1),
        grandchild: (child, 0),
    }
    trash = client.get(f"/api/v1/projects/{project_id}/trash", headers=owner.headers)
    assert [page["id"] for page in trash.json()] == [parent]


def test_restore_active_page_is_rejected(client: TestClient, owner: RegisteredUser, project_id: int) -> None:
    page = create_page(client, owner, project_id, "Page")["id"]

    response = client.post(f"/api/v1/pages/{page}/restore", headers=owner.headers)

    assert response.status_code == 409
    assert response.json() == {"detail": "Page is not in the trash"}


def test_permanent_delete_requires_trash_and_removes_descendants(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
) -> None:
    root = create_page(client, owner, project_id, "Root")["id"]
    child = create_page(client, owner, project_id, "Child", parent_id=root)["id"]

    active_delete = client.delete(f"/api/v1/pages/{root}/permanent", headers=owner.headers)
    assert active_delete.status_code == 409

    client.delete(f"/api/v1/pages/{root}", headers=owner.headers)
    permanent = client.delete(f"/api/v1/pages/{root}/permanent", headers=owner.headers)

    assert permanent.status_code == 204
    assert client.get(f"/api/v1/projects/{project_id}/trash", headers=owner.headers).json() == []
    for page_id in (root, child):
        assert client.post(f"/api/v1/pages/{page_id}/restore", headers=owner.headers).status_code == 404


def test_outsider_cannot_change_tree(
    client: TestClient,
    register_user: RegisterUser,
    owner: RegisteredUser,
    project_id: int,
) -> None:
    outsider = register_user("out")
    page = create_page(client, owner, project_id, "Page")["id"]

    assert _move(client, outsider, page, parent_id=None, position=0).status_code == 403
    assert client.delete(f"/api/v1/pages/{page}", headers=outsider.headers).status_code == 403
    assert client.get(f"/api/v1/projects/{project_id}/trash", headers=outsider.headers).status_code == 403
    client.delete(f"/api/v1/pages/{page}", headers=owner.headers)
    assert client.post(f"/api/v1/pages/{page}/restore", headers=outsider.headers).status_code == 403
    assert client.delete(f"/api/v1/pages/{page}/permanent", headers=outsider.headers).status_code == 403


def test_move_into_trashed_parent_or_of_trashed_page_is_rejected(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
) -> None:
    page = create_page(client, owner, project_id, "Page")["id"]
    trashed = create_page(client, owner, project_id, "Trashed")["id"]
    client.delete(f"/api/v1/pages/{trashed}", headers=owner.headers)

    assert _move(client, owner, page, parent_id=trashed, position=0).status_code == 400
    assert _move(client, owner, trashed, parent_id=None, position=0).status_code == 404


def test_trash_twice_is_not_found_and_restore_twice_is_conflict(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
) -> None:
    page = create_page(client, owner, project_id, "Page")["id"]

    assert client.delete(f"/api/v1/pages/{page}", headers=owner.headers).status_code == 204
    assert client.delete(f"/api/v1/pages/{page}", headers=owner.headers).status_code == 404
    assert client.post(f"/api/v1/pages/{page}/restore", headers=owner.headers).status_code == 200
    assert client.post(f"/api/v1/pages/{page}/restore", headers=owner.headers).status_code == 409


def test_child_trashed_before_its_parent_stays_in_trash_when_parent_is_restored(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
) -> None:
    parent = create_page(client, owner, project_id, "Parent")["id"]
    child = create_page(client, owner, project_id, "Child", parent_id=parent)["id"]
    client.delete(f"/api/v1/pages/{child}", headers=owner.headers)
    client.delete(f"/api/v1/pages/{parent}", headers=owner.headers)

    client.post(f"/api/v1/pages/{parent}/restore", headers=owner.headers)

    assert page_ids(client, owner, project_id) == [parent]
    trash = client.get(f"/api/v1/projects/{project_id}/trash", headers=owner.headers)
    assert [page["id"] for page in trash.json()] == [child]


def test_trashed_descendant_can_be_deleted_permanently_on_its_own(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
) -> None:
    parent = create_page(client, owner, project_id, "Parent")["id"]
    child = create_page(client, owner, project_id, "Child", parent_id=parent)["id"]
    client.delete(f"/api/v1/pages/{parent}", headers=owner.headers)

    assert client.delete(f"/api/v1/pages/{child}/permanent", headers=owner.headers).status_code == 204

    client.post(f"/api/v1/pages/{parent}/restore", headers=owner.headers)
    assert page_ids(client, owner, project_id) == [parent]


def test_moving_to_the_same_place_keeps_positions(client: TestClient, owner: RegisteredUser, project_id: int) -> None:
    first, second = (create_page(client, owner, project_id, title)["id"] for title in ("A", "B"))

    assert _move(client, owner, second, parent_id=None, position=1).status_code == 200
    assert _positions(client, owner, project_id) == {first: (None, 0), second: (None, 1)}


def test_participant_can_trash_restore_and_delete_pages(
    client: TestClient,
    owner: RegisteredUser,
    participant: RegisteredUser,
    project_id: int,
) -> None:
    page = create_page(client, owner, project_id, "Owner's page")["id"]

    assert client.delete(f"/api/v1/pages/{page}", headers=participant.headers).status_code == 204
    assert client.post(f"/api/v1/pages/{page}/restore", headers=participant.headers).status_code == 200
    assert client.delete(f"/api/v1/pages/{page}", headers=participant.headers).status_code == 204
    assert client.delete(f"/api/v1/pages/{page}/permanent", headers=participant.headers).status_code == 204
