import pytest
from fastapi.testclient import TestClient

from tests.integration.helpers import RegisteredUser, RegisterUser, create_page, create_project

pytestmark = pytest.mark.integration


def _write(client: TestClient, user: RegisteredUser, page_id: int, content_md: str) -> None:
    response = client.patch(
        f"/api/v1/pages/{page_id}",
        headers=user.headers,
        json={"content_md": content_md, "base_revision": 1},
    )
    assert response.status_code == 200


def _search(
    client: TestClient,
    user: RegisteredUser,
    project_id: int,
    query: str,
    limit: int = 20,
) -> list[dict[str, object]]:
    response = client.get(
        f"/api/v1/projects/{project_id}/pages",
        headers=user.headers,
        params={"q": query, "limit": limit},
    )
    assert response.status_code == 200
    results: list[dict[str, object]] = response.json()
    return results


def test_search_orders_by_rank_and_returns_snippet(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
) -> None:
    weak = create_page(client, owner, project_id, "Notes")["id"]
    strong = create_page(client, owner, project_id, "Deployment")["id"]
    unrelated = create_page(client, owner, project_id, "Team")["id"]
    _write(client, owner, weak, "We will discuss deployment later.")
    _write(client, owner, strong, "Deployment checklist: run the deployment script, then verify the deployment.")
    _write(client, owner, unrelated, "Who is on call this week.")

    results = _search(client, owner, project_id, "deployment")

    assert [result["id"] for result in results] == [strong, weak]
    assert "**deployment**" in str(results[1]["snippet"])
    assert "content_md" not in results[0]


def test_search_skips_trashed_pages_and_other_projects(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
) -> None:
    trashed = create_page(client, owner, project_id, "Budget draft")["id"]
    kept = create_page(client, owner, project_id, "Budget final")["id"]
    create_page(client, owner, create_project(client, owner, "Other"), "Budget elsewhere")
    client.delete(f"/api/v1/pages/{trashed}", headers=owner.headers)

    results = _search(client, owner, project_id, "budget")

    assert [result["id"] for result in results] == [kept]


def test_search_with_no_matches_returns_empty_list(client: TestClient, owner: RegisteredUser, project_id: int) -> None:
    create_page(client, owner, project_id, "Home")

    assert _search(client, owner, project_id, "nonexistentword") == []


def test_search_requires_membership(
    client: TestClient,
    register_user: RegisterUser,
    project_id: int,
) -> None:
    outsider = register_user("out")

    response = client.get(f"/api/v1/projects/{project_id}/pages", headers=outsider.headers, params={"q": "home"})

    assert response.status_code == 403


def test_search_returns_at_most_limit_results(client: TestClient, owner: RegisteredUser, project_id: int) -> None:
    for title in ("Budget 1", "Budget 2", "Budget 3"):
        create_page(client, owner, project_id, title)

    assert len(_search(client, owner, project_id, "budget", limit=2)) == 2


def test_search_limit_is_bounded(client: TestClient, owner: RegisteredUser, project_id: int) -> None:
    response = client.get(
        f"/api/v1/projects/{project_id}/pages",
        headers=owner.headers,
        params={"q": "budget", "limit": 101},
    )

    assert response.status_code == 422


def test_search_supports_phrases_and_exclusions(client: TestClient, owner: RegisteredUser, project_id: int) -> None:
    plan = create_page(client, owner, project_id, "Release plan")["id"]
    create_page(client, owner, project_id, "Release notes")

    assert [result["id"] for result in _search(client, owner, project_id, '"release plan"')] == [plan]
    assert [result["id"] for result in _search(client, owner, project_id, "release -notes")] == [plan]
    assert _search(client, owner, project_id, "!!!") == []


def test_title_only_match_returns_unhighlighted_snippet(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
) -> None:
    page = create_page(client, owner, project_id, "Roadmap")["id"]
    _write(client, owner, page, "Quarterly goals")

    [result] = _search(client, owner, project_id, "roadmap")

    assert result["snippet"] == "Quarterly goals"
