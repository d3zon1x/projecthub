from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from httpx import Response
from sqlalchemy import Engine, text

from app.core.config import Settings
from app.main import create_app
from tests.integration.helpers import RegisteredUser, RegisterUser, create_page

pytestmark = pytest.mark.integration

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
NOT_FOUND = {"detail": "Shared page not found"}


def _share(
    client: TestClient,
    user: RegisteredUser,
    page_id: int,
    *,
    include_subpages: bool = False,
    expires_at: datetime | None = None,
) -> Response:
    response: Response = client.post(
        f"/api/v1/pages/{page_id}/shares",
        headers=user.headers,
        json={
            "include_subpages": include_subpages,
            "expires_at": expires_at.isoformat() if expires_at else None,
        },
    )
    return response


def _create_share(client: TestClient, user: RegisteredUser, page_id: int, *, include_subpages: bool = False) -> str:
    response = _share(client, user, page_id, include_subpages=include_subpages)
    assert response.status_code == 201
    token: str = response.json()["token"]
    return token


def _upload(client: TestClient, user: RegisteredUser, page_id: int) -> int:
    response = client.post(
        f"/api/v1/pages/{page_id}/attachments",
        headers=user.headers,
        files={"file": ("diagram.png", PNG, "image/png")},
    )
    assert response.status_code == 201
    return int(response.json()["id"])


def _write(client: TestClient, user: RegisteredUser, page: dict[str, Any], content: str) -> None:
    response = client.patch(
        f"/api/v1/pages/{page['id']}",
        headers=user.headers,
        json={"content_md": content, "base_revision": page["revision"]},
    )
    assert response.status_code == 200


@pytest.fixture
def tree(client: TestClient, owner: RegisteredUser, project_id: int) -> dict[str, int]:
    """Guide > (Setup > Details, Usage), plus an unrelated root page Other."""
    guide = create_page(client, owner, project_id, "Guide")
    setup = create_page(client, owner, project_id, "Setup", parent_id=guide["id"])
    details = create_page(client, owner, project_id, "Details", parent_id=setup["id"])
    usage = create_page(client, owner, project_id, "Usage", parent_id=guide["id"])
    other = create_page(client, owner, project_id, "Other")
    _write(client, owner, guide, "# Guide\n\nRead me.")
    return {page["title"]: page["id"] for page in (guide, setup, details, usage, other)}


def test_member_creates_lists_and_revokes_links(
    client: TestClient,
    owner: RegisteredUser,
    participant: RegisteredUser,
    tree: dict[str, int],
) -> None:
    guide = tree["Guide"]
    expires_at = datetime.now(UTC) + timedelta(days=7)

    created = _share(client, participant, guide, include_subpages=True, expires_at=expires_at)

    assert created.status_code == 201
    link = created.json()
    assert link["page_id"] == guide
    assert link["include_subpages"] is True
    assert link["created_by"] == participant.login
    assert datetime.fromisoformat(link["expires_at"]) == expires_at
    assert len(link["token"]) >= 43

    listed = client.get(f"/api/v1/pages/{guide}/shares", headers=owner.headers)
    assert listed.status_code == 200
    [item] = listed.json()
    assert item["id"] == link["id"]
    assert item["created_by"] == participant.login
    assert "token" not in item

    revoked = client.delete(f"/api/v1/pages/{guide}/shares/{link['id']}", headers=owner.headers)
    assert revoked.status_code == 204
    assert client.get(f"/api/v1/pages/{guide}/shares", headers=owner.headers).json() == []
    assert client.get(f"/api/v1/public/shares/{link['token']}").json() == NOT_FOUND
    assert client.delete(f"/api/v1/pages/{guide}/shares/{link['id']}", headers=owner.headers).status_code == 204


def test_only_members_manage_links(
    client: TestClient,
    register_user: RegisterUser,
    owner: RegisteredUser,
    tree: dict[str, int],
) -> None:
    outsider = register_user("out")
    guide = tree["Guide"]
    link_id = _share(client, owner, guide).json()["id"]

    assert _share(client, outsider, guide).status_code == 403
    assert client.get(f"/api/v1/pages/{guide}/shares", headers=outsider.headers).status_code == 403
    assert client.delete(f"/api/v1/pages/{guide}/shares/{link_id}", headers=outsider.headers).status_code == 403
    assert client.get(f"/api/v1/pages/{guide}/shares").status_code == 401


def test_link_is_revoked_only_through_its_own_page(
    client: TestClient,
    owner: RegisteredUser,
    tree: dict[str, int],
) -> None:
    link_id = _share(client, owner, tree["Guide"]).json()["id"]

    response = client.delete(f"/api/v1/pages/{tree['Other']}/shares/{link_id}", headers=owner.headers)

    assert response.status_code == 404
    assert len(client.get(f"/api/v1/pages/{tree['Guide']}/shares", headers=owner.headers).json()) == 1


def test_expiry_must_be_in_the_future(client: TestClient, owner: RegisteredUser, tree: dict[str, int]) -> None:
    past = _share(client, owner, tree["Guide"], expires_at=datetime.now(UTC) - timedelta(minutes=1))
    naive = client.post(
        f"/api/v1/pages/{tree['Guide']}/shares",
        headers=owner.headers,
        json={"expires_at": "2099-01-01T00:00:00"},
    )

    assert past.status_code == 400
    assert naive.status_code == 422


def test_trashed_page_cannot_be_shared(client: TestClient, owner: RegisteredUser, tree: dict[str, int]) -> None:
    assert client.delete(f"/api/v1/pages/{tree['Other']}", headers=owner.headers).status_code == 204

    assert _share(client, owner, tree["Other"]).status_code == 404


def test_public_page_needs_no_sign_in_and_shows_only_the_page(
    client: TestClient,
    owner: RegisteredUser,
    tree: dict[str, int],
) -> None:
    token = _create_share(client, owner, tree["Guide"])

    response = client.get(f"/api/v1/public/shares/{token}")

    assert response.status_code == 200
    assert response.headers["x-robots-tag"] == "noindex"
    shared = response.json()
    assert shared["root_page_id"] == tree["Guide"]
    assert shared["page"].keys() == {"id", "title", "content_md", "updated_at"}
    assert shared["page"]["title"] == "Guide"
    assert shared["page"]["content_md"] == "# Guide\n\nRead me."
    assert shared["pages"] == [{"id": tree["Guide"], "parent_id": None, "title": "Guide", "position": 0}]
    assert client.get(f"/api/v1/public/shares/{token}/pages/{tree['Setup']}").json() == NOT_FOUND


def test_link_with_subpages_shares_the_active_subtree(
    client: TestClient,
    owner: RegisteredUser,
    tree: dict[str, int],
) -> None:
    setup = tree["Setup"]
    token = _create_share(client, owner, setup, include_subpages=True)

    shared = client.get(f"/api/v1/public/shares/{token}").json()
    assert {page["title"]: page["parent_id"] for page in shared["pages"]} == {"Setup": None, "Details": setup}

    subpage = client.get(f"/api/v1/public/shares/{token}/pages/{tree['Details']}")
    assert subpage.status_code == 200
    assert subpage.json()["page"]["title"] == "Details"
    assert subpage.json()["root_page_id"] == setup

    assert client.get(f"/api/v1/public/shares/{token}/pages/{tree['Usage']}").json() == NOT_FOUND
    assert client.get(f"/api/v1/public/shares/{token}/pages/{tree['Guide']}").json() == NOT_FOUND

    assert client.delete(f"/api/v1/pages/{tree['Details']}", headers=owner.headers).status_code == 204
    assert [page["title"] for page in client.get(f"/api/v1/public/shares/{token}").json()["pages"]] == ["Setup"]
    assert client.get(f"/api/v1/public/shares/{token}/pages/{tree['Details']}").json() == NOT_FOUND


def test_moving_a_page_changes_what_the_link_shows(
    client: TestClient,
    owner: RegisteredUser,
    tree: dict[str, int],
) -> None:
    token = _create_share(client, owner, tree["Setup"], include_subpages=True)

    moved = client.patch(
        f"/api/v1/pages/{tree['Other']}/move",
        headers=owner.headers,
        json={"parent_id": tree["Setup"], "position": 0},
    )

    assert moved.status_code == 200
    titles = {page["title"] for page in client.get(f"/api/v1/public/shares/{token}").json()["pages"]}
    assert titles == {"Setup", "Other", "Details"}


@pytest.mark.parametrize(
    "case",
    ["unknown", "revoked", "expired", "trashed", "page outside the link", "attachment outside the link"],
)
def test_every_unavailable_share_answers_the_same_404(
    client: TestClient,
    owner: RegisteredUser,
    tree: dict[str, int],
    database: Engine,
    case: str,
) -> None:
    guide = tree["Guide"]
    created = _share(client, owner, guide, include_subpages=True).json()
    token = created["token"]
    path = f"/api/v1/public/shares/{token}"

    if case == "unknown":
        path = "/api/v1/public/shares/" + "x" * 43
    elif case == "revoked":
        client.delete(f"/api/v1/pages/{guide}/shares/{created['id']}", headers=owner.headers)
    elif case == "expired":
        with database.begin() as connection:
            connection.execute(text("UPDATE share_links SET expires_at = now() - interval '1 second'"))
    elif case == "trashed":
        client.delete(f"/api/v1/pages/{guide}", headers=owner.headers)
    elif case == "page outside the link":
        path = f"{path}/pages/{tree['Other']}"
    else:
        path = f"{path}/attachments/{_upload(client, owner, tree['Other'])}"

    response = client.get(path)

    assert response.status_code == 404
    assert response.json() == NOT_FOUND
    assert response.headers["x-robots-tag"] == "noindex"


def test_expired_links_are_not_listed(
    client: TestClient,
    owner: RegisteredUser,
    tree: dict[str, int],
    database: Engine,
) -> None:
    _create_share(client, owner, tree["Guide"])
    with database.begin() as connection:
        connection.execute(text("UPDATE share_links SET expires_at = now() - interval '1 second'"))

    assert client.get(f"/api/v1/pages/{tree['Guide']}/shares", headers=owner.headers).json() == []


def test_restoring_a_trashed_page_brings_its_link_back(
    client: TestClient,
    owner: RegisteredUser,
    tree: dict[str, int],
) -> None:
    token = _create_share(client, owner, tree["Guide"])
    client.delete(f"/api/v1/pages/{tree['Guide']}", headers=owner.headers)
    assert client.get(f"/api/v1/public/shares/{token}").status_code == 404

    assert client.post(f"/api/v1/pages/{tree['Guide']}/restore", headers=owner.headers).status_code == 200

    assert client.get(f"/api/v1/public/shares/{token}").status_code == 200


def test_deleting_a_page_for_good_deletes_its_links(
    client: TestClient,
    owner: RegisteredUser,
    tree: dict[str, int],
    database: Engine,
) -> None:
    _create_share(client, owner, tree["Other"])
    client.delete(f"/api/v1/pages/{tree['Other']}", headers=owner.headers)

    assert client.delete(f"/api/v1/pages/{tree['Other']}/permanent", headers=owner.headers).status_code == 204

    with database.connect() as connection:
        assert connection.scalar(text("SELECT count(*) FROM share_links")) == 0


def test_attachments_of_shared_pages_are_downloadable(
    client: TestClient,
    owner: RegisteredUser,
    tree: dict[str, int],
) -> None:
    guide_file = _upload(client, owner, tree["Guide"])
    setup_file = _upload(client, owner, tree["Setup"])
    page_only = _create_share(client, owner, tree["Guide"])
    with_subpages = _create_share(client, owner, tree["Guide"], include_subpages=True)

    downloaded = client.get(f"/api/v1/public/shares/{page_only}/attachments/{guide_file}")

    assert downloaded.status_code == 200
    assert downloaded.content == PNG
    assert downloaded.headers["content-type"] == "image/png"
    assert downloaded.headers["x-content-type-options"] == "nosniff"
    assert client.get(f"/api/v1/public/shares/{page_only}/attachments/{setup_file}").json() == NOT_FOUND
    assert client.get(f"/api/v1/public/shares/{with_subpages}/attachments/{setup_file}").status_code == 200


def test_public_requests_are_rate_limited_per_client(
    test_settings: Settings,
    owner: RegisteredUser,
    tree: dict[str, int],
) -> None:
    settings = test_settings.model_copy(update={"public_share_requests_per_minute": 2})
    with TestClient(create_app(settings)) as client:
        token = _create_share(client, owner, tree["Guide"])
        assert client.get(f"/api/v1/public/shares/{token}").status_code == 200
        assert client.get("/api/v1/public/shares/unknown").status_code == 404

        limited = client.get(f"/api/v1/public/shares/{token}")

        assert limited.status_code == 429
        assert 1 <= int(limited.headers["retry-after"]) <= 60
        assert limited.headers["x-robots-tag"] == "noindex"
        assert client.get(f"/api/v1/pages/{tree['Guide']}/shares", headers=owner.headers).status_code == 200
