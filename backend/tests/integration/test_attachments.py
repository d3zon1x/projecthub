from typing import Any, cast

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from app.core.config import Settings
from app.main import create_app
from app.storage.base import StorageBackend, StorageObjectNotFoundError
from tests.integration.helpers import RegisteredUser, RegisterUser, create_page

pytestmark = pytest.mark.integration

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32


def _upload(
    client: TestClient,
    user: RegisteredUser,
    page_id: int,
    *,
    filename: str = "diagram.png",
    content_type: str = "image/png",
    data: bytes = PNG,
) -> Any:
    return client.post(
        f"/api/v1/pages/{page_id}/attachments",
        headers=user.headers,
        files={"file": (filename, data, content_type)},
    )


def _storage(client: TestClient) -> StorageBackend:
    storage: StorageBackend = cast(FastAPI, client.app).state.storage
    return storage


def _is_stored(client: TestClient, storage_key: str) -> bool:
    try:
        _storage(client).download(key=storage_key)
    except StorageObjectNotFoundError:
        return False
    return True


def _storage_keys(database: Engine) -> list[str]:
    with database.connect() as connection:
        return list(connection.scalars(text("SELECT storage_key FROM attachments ORDER BY id")))


@pytest.fixture
def page_id(client: TestClient, owner: RegisteredUser, project_id: int) -> int:
    return int(create_page(client, owner, project_id, "Home")["id"])


def test_upload_list_and_download(client: TestClient, owner: RegisteredUser, page_id: int) -> None:
    uploaded = _upload(client, owner, page_id, filename="Схема.png")

    assert uploaded.status_code == 201
    attachment = uploaded.json()
    assert attachment["filename"] == "Схема.png"
    assert attachment["content_type"] == "image/png"
    assert attachment["size_bytes"] == len(PNG)

    listed = client.get(f"/api/v1/pages/{page_id}/attachments", headers=owner.headers)
    assert [item["id"] for item in listed.json()] == [attachment["id"]]

    downloaded = client.get(f"/api/v1/attachments/{attachment['id']}", headers=owner.headers)
    assert downloaded.status_code == 200
    assert downloaded.content == PNG
    assert downloaded.headers["content-type"] == "image/png"
    assert downloaded.headers["x-content-type-options"] == "nosniff"
    assert "filename*=UTF-8''%D0%A1%D1%85%D0%B5%D0%BC%D0%B0.png" in downloaded.headers["content-disposition"]


def test_outsider_cannot_use_attachments(
    client: TestClient,
    register_user: RegisterUser,
    owner: RegisteredUser,
    page_id: int,
) -> None:
    outsider = register_user("out")
    attachment_id = _upload(client, owner, page_id).json()["id"]

    assert _upload(client, outsider, page_id).status_code == 403
    assert client.get(f"/api/v1/pages/{page_id}/attachments", headers=outsider.headers).status_code == 403
    assert client.get(f"/api/v1/attachments/{attachment_id}", headers=outsider.headers).status_code == 403
    assert client.delete(f"/api/v1/attachments/{attachment_id}", headers=outsider.headers).status_code == 403


@pytest.mark.parametrize(
    ("filename", "content_type", "data"),
    [
        ("script.exe", "application/octet-stream", b"MZ\x90\x00"),
        ("diagram.png", "image/jpeg", PNG),
        ("diagram.png", "image/png", b"<svg onload=alert(1)>"),
    ],
    ids=["extension-not-allowed", "content-type-mismatch", "content-not-png"],
)
def test_unsupported_files_are_rejected(
    client: TestClient,
    owner: RegisteredUser,
    page_id: int,
    filename: str,
    content_type: str,
    data: bytes,
) -> None:
    response = _upload(client, owner, page_id, filename=filename, content_type=content_type, data=data)

    assert response.status_code == 415
    assert client.get(f"/api/v1/pages/{page_id}/attachments", headers=owner.headers).json() == []


def test_file_above_size_limit_is_rejected(test_settings: Settings, owner: RegisteredUser, page_id: int) -> None:
    settings = test_settings.model_copy(update={"max_file_size_bytes": len(PNG)})
    with TestClient(create_app(settings)) as client:
        assert _upload(client, owner, page_id, data=PNG).status_code == 201
        assert _upload(client, owner, page_id, data=PNG + b"\x00").status_code == 413


def test_delete_removes_row_and_object(
    client: TestClient,
    owner: RegisteredUser,
    page_id: int,
    database: Engine,
) -> None:
    attachment_id = _upload(client, owner, page_id).json()["id"]
    [storage_key] = _storage_keys(database)

    assert client.delete(f"/api/v1/attachments/{attachment_id}", headers=owner.headers).status_code == 204

    assert client.get(f"/api/v1/attachments/{attachment_id}", headers=owner.headers).status_code == 404
    assert not _is_stored(client, storage_key)


def test_attachments_of_trashed_page_are_inaccessible_until_restored(
    client: TestClient,
    owner: RegisteredUser,
    page_id: int,
) -> None:
    attachment_id = _upload(client, owner, page_id).json()["id"]
    client.delete(f"/api/v1/pages/{page_id}", headers=owner.headers)

    assert client.get(f"/api/v1/attachments/{attachment_id}", headers=owner.headers).status_code == 404
    assert client.get(f"/api/v1/pages/{page_id}/attachments", headers=owner.headers).status_code == 404
    assert _upload(client, owner, page_id).status_code == 404

    client.post(f"/api/v1/pages/{page_id}/restore", headers=owner.headers)
    assert client.get(f"/api/v1/attachments/{attachment_id}", headers=owner.headers).status_code == 200


def test_permanent_page_delete_removes_files_of_the_whole_subtree(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
    page_id: int,
    database: Engine,
) -> None:
    child_id = create_page(client, owner, project_id, "Child", parent_id=page_id)["id"]
    _upload(client, owner, page_id)
    _upload(client, owner, child_id)
    stored_keys = _storage_keys(database)
    client.delete(f"/api/v1/pages/{page_id}", headers=owner.headers)

    assert client.delete(f"/api/v1/pages/{page_id}/permanent", headers=owner.headers).status_code == 204

    assert len(stored_keys) == 2
    assert _storage_keys(database) == []
    assert not any(_is_stored(client, key) for key in stored_keys)


def test_project_delete_removes_its_files(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
    page_id: int,
    database: Engine,
) -> None:
    _upload(client, owner, page_id)
    stored_keys = _storage_keys(database)

    assert client.delete(f"/api/v1/projects/{project_id}", headers=owner.headers).status_code == 204

    assert len(stored_keys) == 1
    assert _storage_keys(database) == []
    assert not any(_is_stored(client, key) for key in stored_keys)
