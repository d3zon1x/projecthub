import pytest
from fastapi.testclient import TestClient

from tests.integration.helpers import MAX_DB_ID, RegisteredUser, create_page

pytestmark = pytest.mark.integration

OUT_OF_RANGE_ID = 2**31
NUL = "\x00"


@pytest.mark.parametrize(
    "path",
    [
        f"/api/v1/projects/{OUT_OF_RANGE_ID}",
        f"/api/v1/projects/{OUT_OF_RANGE_ID}/pages",
        f"/api/v1/pages/{OUT_OF_RANGE_ID}",
        f"/api/v1/pages/{OUT_OF_RANGE_ID}/versions",
        f"/api/v1/pages/1/versions/{OUT_OF_RANGE_ID}",
    ],
)
def test_out_of_range_path_ids_are_rejected(client: TestClient, owner: RegisteredUser, path: str) -> None:
    assert client.get(path, headers=owner.headers).status_code == 422


def test_largest_valid_id_is_simply_not_found(client: TestClient, owner: RegisteredUser) -> None:
    assert client.get(f"/api/v1/pages/{MAX_DB_ID}", headers=owner.headers).status_code == 404


def test_out_of_range_parent_id_is_rejected(client: TestClient, owner: RegisteredUser, project_id: int) -> None:
    response = client.post(
        f"/api/v1/projects/{project_id}/pages",
        headers=owner.headers,
        json={"title": "Child", "parent_id": OUT_OF_RANGE_ID},
    )

    assert response.status_code == 422


def test_nul_characters_are_rejected(client: TestClient, owner: RegisteredUser, project_id: int) -> None:
    page_id = create_page(client, owner, project_id, "Home")["id"]

    responses = [
        client.post("/api/v1/auth/login", json={"login": f"a{NUL}b", "password": "x"}),
        client.post("/api/v1/projects", headers=owner.headers, json={"name": f"Bad{NUL}name"}),
        client.post(f"/api/v1/projects/{project_id}/members", headers=owner.headers, json={"login": f"a{NUL}"}),
        client.post(f"/api/v1/projects/{project_id}/pages", headers=owner.headers, json={"title": f"T{NUL}"}),
        client.patch(f"/api/v1/pages/{page_id}", headers=owner.headers, json={"content_md": NUL, "base_revision": 1}),
        client.get(f"/api/v1/projects/{project_id}/pages", headers=owner.headers, params={"q": NUL}),
    ]

    assert [response.status_code for response in responses] == [422] * len(responses)


def test_content_above_limit_is_rejected(client: TestClient, owner: RegisteredUser, project_id: int) -> None:
    page_id = create_page(client, owner, project_id, "Home")["id"]

    response = client.patch(
        f"/api/v1/pages/{page_id}",
        headers=owner.headers,
        json={"content_md": "x" * 1_000_001, "base_revision": 1},
    )

    assert response.status_code == 422
