import time
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from tests.integration.helpers import RegisteredUser, RegisterUser, create_page

pytestmark = pytest.mark.integration


def _edit(client: TestClient, user: RegisteredUser, page_id: int, base_revision: int, content_md: str) -> Any:
    response = client.patch(
        f"/api/v1/pages/{page_id}",
        headers=user.headers,
        json={"content_md": content_md, "base_revision": base_revision},
    )
    assert response.status_code == 200
    return response.json()


def _versions(client: TestClient, user: RegisteredUser, page_id: int) -> list[dict[str, Any]]:
    response = client.get(f"/api/v1/pages/{page_id}/versions", headers=user.headers)
    assert response.status_code == 200
    versions: list[dict[str, Any]] = response.json()
    return versions


@pytest.fixture
def page_id(client: TestClient, owner: RegisteredUser, project_id: int) -> int:
    return int(create_page(client, owner, project_id, "Home")["id"])


def test_edits_snapshot_previous_state_when_due(
    client: TestClient,
    owner: RegisteredUser,
    participant: RegisteredUser,
    page_id: int,
) -> None:
    _edit(client, owner, page_id, base_revision=1, content_md="Draft")
    _edit(client, owner, page_id, base_revision=2, content_md="Draft, edited by the same user")
    _edit(client, participant, page_id, base_revision=3, content_md="Rewritten by participant")

    versions = _versions(client, owner, page_id)

    assert [version["revision"] for version in versions] == [3, 1]
    assert versions[0]["author_login"] == owner.login
    assert all("content_md" not in version for version in versions)


def test_explicit_snapshot_and_full_version(client: TestClient, owner: RegisteredUser, page_id: int) -> None:
    _edit(client, owner, page_id, base_revision=1, content_md="# Plan")

    created = client.post(f"/api/v1/pages/{page_id}/versions", headers=owner.headers, json={"base_revision": 2})
    repeated = client.post(f"/api/v1/pages/{page_id}/versions", headers=owner.headers, json={"base_revision": 2})

    assert created.status_code == 201
    assert created.json()["revision"] == 2
    assert repeated.status_code == 200
    assert repeated.json()["id"] == created.json()["id"]

    fetched = client.get(f"/api/v1/pages/{page_id}/versions/{created.json()['id']}", headers=owner.headers)
    assert fetched.status_code == 200
    assert fetched.json()["content_md"] == "# Plan"
    assert fetched.json()["title"] == "Home"
    assert fetched.json()["author_login"] == owner.login


def test_explicit_snapshot_with_stale_revision_returns_409(
    client: TestClient,
    owner: RegisteredUser,
    page_id: int,
) -> None:
    response = client.post(f"/api/v1/pages/{page_id}/versions", headers=owner.headers, json={"base_revision": 7})

    assert response.status_code == 409
    assert response.json()["current_revision"] == 1


def test_restore_applies_version_as_new_revision(client: TestClient, owner: RegisteredUser, page_id: int) -> None:
    _edit(client, owner, page_id, base_revision=1, content_md="Version A")
    version_a = client.post(f"/api/v1/pages/{page_id}/versions", headers=owner.headers, json={"base_revision": 2})
    _edit(client, owner, page_id, base_revision=2, content_md="Version B")

    restored = client.post(
        f"/api/v1/pages/{page_id}/versions/{version_a.json()['id']}/restore",
        headers=owner.headers,
        json={"base_revision": 3},
    )

    assert restored.status_code == 200
    assert restored.json()["content_md"] == "Version A"
    assert restored.json()["revision"] == 4
    assert [version["revision"] for version in _versions(client, owner, page_id)] == [3, 2, 1]


def test_restore_with_stale_revision_returns_409_and_keeps_history(
    client: TestClient,
    owner: RegisteredUser,
    page_id: int,
) -> None:
    version = client.post(f"/api/v1/pages/{page_id}/versions", headers=owner.headers, json={"base_revision": 1})
    _edit(client, owner, page_id, base_revision=1, content_md="Newer")

    response = client.post(
        f"/api/v1/pages/{page_id}/versions/{version.json()['id']}/restore",
        headers=owner.headers,
        json={"base_revision": 1},
    )

    assert response.status_code == 409
    assert response.json()["current_revision"] == 2
    assert [version["revision"] for version in _versions(client, owner, page_id)] == [1]


def test_version_of_another_page_returns_404(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
    page_id: int,
) -> None:
    other_page_id = create_page(client, owner, project_id, "Other")["id"]
    version = client.post(f"/api/v1/pages/{other_page_id}/versions", headers=owner.headers, json={"base_revision": 1})

    response = client.get(f"/api/v1/pages/{page_id}/versions/{version.json()['id']}", headers=owner.headers)

    assert response.status_code == 404
    assert response.json() == {"detail": "Version not found"}


def test_outsider_cannot_read_or_change_history(
    client: TestClient,
    register_user: RegisterUser,
    owner: RegisteredUser,
    page_id: int,
) -> None:
    outsider = register_user("out")
    versions_url = f"/api/v1/pages/{page_id}/versions"
    version = client.post(versions_url, headers=owner.headers, json={"base_revision": 1})
    version_url = f"{versions_url}/{version.json()['id']}"
    body = {"base_revision": 1}

    assert client.get(versions_url, headers=outsider.headers).status_code == 403
    assert client.get(version_url, headers=outsider.headers).status_code == 403
    assert client.post(versions_url, headers=outsider.headers, json=body).status_code == 403
    assert client.post(f"{version_url}/restore", headers=outsider.headers, json=body).status_code == 403


def test_version_list_supports_limit_and_offset(client: TestClient, owner: RegisteredUser, page_id: int) -> None:
    for revision in (1, 2, 3):
        _edit(client, owner, page_id, base_revision=revision, content_md=f"Text {revision}")
        client.post(f"/api/v1/pages/{page_id}/versions", headers=owner.headers, json={"base_revision": revision + 1})
    url = f"/api/v1/pages/{page_id}/versions"

    first_page = client.get(url, headers=owner.headers, params={"limit": 2})
    second_page = client.get(url, headers=owner.headers, params={"limit": 2, "offset": 2})
    too_large = client.get(url, headers=owner.headers, params={"limit": 101})

    assert [version["revision"] for version in first_page.json()] == [4, 3]
    assert [version["revision"] for version in second_page.json()] == [2, 1]
    assert too_large.status_code == 422


def test_versions_of_trashed_page_are_hidden_until_restored(
    client: TestClient,
    owner: RegisteredUser,
    page_id: int,
) -> None:
    client.post(f"/api/v1/pages/{page_id}/versions", headers=owner.headers, json={"base_revision": 1})
    client.delete(f"/api/v1/pages/{page_id}", headers=owner.headers)

    hidden = client.get(f"/api/v1/pages/{page_id}/versions", headers=owner.headers)
    client.post(f"/api/v1/pages/{page_id}/restore", headers=owner.headers)

    assert hidden.status_code == 404
    assert [version["revision"] for version in _versions(client, owner, page_id)] == [1]


def test_restoring_a_version_records_the_caller_as_editor(
    client: TestClient,
    owner: RegisteredUser,
    participant: RegisteredUser,
    page_id: int,
) -> None:
    version = client.post(f"/api/v1/pages/{page_id}/versions", headers=owner.headers, json={"base_revision": 1})

    restored = client.post(
        f"/api/v1/pages/{page_id}/versions/{version.json()['id']}/restore",
        headers=participant.headers,
        json={"base_revision": 1},
    )

    assert restored.status_code == 200
    assert restored.json()["updated_by"] != restored.json()["created_by"]


def test_edit_after_snapshot_interval_saves_a_version(
    test_settings: Settings,
    owner: RegisteredUser,
    page_id: int,
) -> None:
    settings = test_settings.model_copy(update={"version_snapshot_interval_seconds": 1})
    with TestClient(create_app(settings)) as client:
        _edit(client, owner, page_id, base_revision=1, content_md="First")
        _edit(client, owner, page_id, base_revision=2, content_md="Second, right away")
        time.sleep(1.1)
        _edit(client, owner, page_id, base_revision=3, content_md="Third, after the interval")

        assert [version["revision"] for version in _versions(client, owner, page_id)] == [3, 1]
