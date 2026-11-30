import io
from typing import Any

import pytest
from fastapi.testclient import TestClient
from httpx import Response
from PIL import Image
from pypdf import PdfReader

from app.core.config import Settings
from app.main import create_app
from app.services import pdf_export
from tests.integration.helpers import RegisteredUser, RegisterUser, create_page

pytestmark = pytest.mark.integration


def _png() -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (40, 20), (200, 120, 40)).save(buffer, format="PNG")
    return buffer.getvalue()


def _write(client: TestClient, user: RegisteredUser, page: dict[str, Any], content: str) -> None:
    response = client.patch(
        f"/api/v1/pages/{page['id']}",
        headers=user.headers,
        json={"content_md": content, "base_revision": page["revision"]},
    )
    assert response.status_code == 200


def _upload_png(client: TestClient, user: RegisteredUser, page_id: int) -> int:
    response = client.post(
        f"/api/v1/pages/{page_id}/attachments",
        headers=user.headers,
        files={"file": ("chart.png", _png(), "image/png")},
    )
    assert response.status_code == 201
    return int(response.json()["id"])


def _pdf(response: Response) -> PdfReader:
    assert response.status_code == 200, response.text
    assert response.headers["content-type"] == "application/pdf"
    return PdfReader(io.BytesIO(response.content))


def _text(reader: PdfReader) -> str:
    return "\n".join(page.extract_text() for page in reader.pages)


def _image_count(reader: PdfReader) -> int:
    return sum(len(page.images) for page in reader.pages)


@pytest.fixture
def tree(client: TestClient, owner: RegisteredUser, project_id: int) -> dict[str, dict[str, Any]]:
    """Guide (with an image of its own and one of another page) > Setup > Details; Other at the root."""
    guide = create_page(client, owner, project_id, "Guide")
    setup = create_page(client, owner, project_id, "Setup", parent_id=guide["id"])
    details = create_page(client, owner, project_id, "Details", parent_id=setup["id"])
    other = create_page(client, owner, project_id, "Other")
    own_image = _upload_png(client, owner, guide["id"])
    foreign_image = _upload_png(client, owner, other["id"])
    _write(
        client,
        owner,
        guide,
        f"# Welcome\n\nIntro text.\n\n![own](/api/v1/attachments/{own_image})\n\n"
        f"![foreign](/api/v1/attachments/{foreign_image})\n\n![external](https://example.com/x.png)\n\n"
        "```python\nprint('hello')\n```",
    )
    _write(client, owner, setup, "Install it.")
    _write(client, owner, details, "Fine print.")
    return {"guide": guide, "setup": setup, "details": details, "other": other}


def test_member_exports_a_page_with_its_own_images_only(
    client: TestClient,
    owner: RegisteredUser,
    tree: dict[str, dict[str, Any]],
) -> None:
    response = client.get(f"/api/v1/pages/{tree['guide']['id']}/export.pdf", headers=owner.headers)

    reader = _pdf(response)
    assert response.headers["content-disposition"].startswith('attachment; filename="Guide.pdf"')
    text = _text(reader)
    assert "Guide" in text
    assert "Docs · Updated" in text
    assert "Intro text." in text
    assert "print('hello')" in text
    assert "Install it." not in text
    assert _image_count(reader) == 1


def test_subpages_follow_on_new_sheets_in_tree_order(
    client: TestClient,
    owner: RegisteredUser,
    tree: dict[str, dict[str, Any]],
) -> None:
    response = client.get(
        f"/api/v1/pages/{tree['guide']['id']}/export.pdf",
        headers=owner.headers,
        params={"include_subpages": True},
    )

    reader = _pdf(response)
    assert len(reader.pages) == 3
    assert [page.extract_text().splitlines()[0] for page in reader.pages] == ["Guide", "Setup", "Details"]
    assert "Setup 2 / 3" in reader.pages[1].extract_text()


def test_only_members_export(
    client: TestClient,
    register_user: RegisterUser,
    tree: dict[str, dict[str, Any]],
) -> None:
    outsider = register_user("out")

    assert client.get(f"/api/v1/pages/{tree['guide']['id']}/export.pdf", headers=outsider.headers).status_code == 403
    assert client.get(f"/api/v1/pages/{tree['guide']['id']}/export.pdf").status_code == 401


def test_too_many_pages_are_refused(
    client: TestClient,
    owner: RegisteredUser,
    tree: dict[str, dict[str, Any]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(pdf_export, "MAX_EXPORT_PAGES", 2)

    response = client.get(
        f"/api/v1/pages/{tree['guide']['id']}/export.pdf",
        headers=owner.headers,
        params={"include_subpages": True},
    )

    assert response.status_code == 400
    assert "Too many pages" in response.json()["detail"]


def _share(client: TestClient, owner: RegisteredUser, page_id: int, include_subpages: bool) -> str:
    response = client.post(
        f"/api/v1/pages/{page_id}/shares",
        headers=owner.headers,
        json={"include_subpages": include_subpages},
    )
    token: str = response.json()["token"]
    return token


def test_a_share_link_exports_without_the_project_name(
    client: TestClient,
    owner: RegisteredUser,
    tree: dict[str, dict[str, Any]],
) -> None:
    token = _share(client, owner, tree["setup"]["id"], include_subpages=True)

    response = client.get(f"/api/v1/public/shares/{token}/export.pdf", params={"include_subpages": True})

    reader = _pdf(response)
    assert response.headers["x-robots-tag"] == "noindex"
    assert [page.extract_text().splitlines()[0] for page in reader.pages] == ["Setup", "Details"]
    assert "Docs" not in _text(reader)
    subpage = client.get(f"/api/v1/public/shares/{token}/export.pdf", params={"page_id": tree["details"]["id"]})
    assert _text(_pdf(subpage)).startswith("Details")


def test_a_share_link_exports_only_what_it_shares(
    client: TestClient,
    owner: RegisteredUser,
    tree: dict[str, dict[str, Any]],
) -> None:
    token = _share(client, owner, tree["guide"]["id"], include_subpages=False)

    only_page = client.get(f"/api/v1/public/shares/{token}/export.pdf", params={"include_subpages": True})
    other_page = client.get(f"/api/v1/public/shares/{token}/export.pdf", params={"page_id": tree["other"]["id"]})

    assert len(_pdf(only_page).pages) == 1
    assert other_page.status_code == 404
    assert client.get("/api/v1/public/shares/unknown/export.pdf").status_code == 404


def test_exports_are_rate_limited(test_settings: Settings, owner: RegisteredUser, project_id: int) -> None:
    settings = test_settings.model_copy(update={"pdf_exports_per_minute": 1})
    with TestClient(create_app(settings)) as client:
        page = create_page(client, owner, project_id, "Short")

        assert client.get(f"/api/v1/pages/{page['id']}/export.pdf", headers=owner.headers).status_code == 200
        limited = client.get(f"/api/v1/pages/{page['id']}/export.pdf", headers=owner.headers)

    assert limited.status_code == 429
