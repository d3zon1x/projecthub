import pytest
from weasyprint.urls import URLFetchingError

from app.models.page import Page
from app.pdf.markdown import markdown_to_html
from app.pdf.render import AttachmentFile, AttachmentOnlyFetcher
from app.services.pdf_export import reading_order


def test_raw_html_and_script_links_are_not_interpreted() -> None:
    html = markdown_to_html("<script>alert(1)</script>\n\n[x](javascript:alert(1)) <img src=x onerror=alert(1)>")

    assert "<script" not in html
    assert "&lt;script&gt;" in html
    assert 'href="javascript' not in html
    assert "<img" not in html


def test_gfm_features_match_the_preview() -> None:
    html = markdown_to_html(
        "- [x] done\n- [ ] open\n\n| a | b |\n|:-|-:|\n| 1 | 2 |\n\n"
        "~~old~~ https://example.com\n\nNote[^1]\n\n[^1]: Text",
        id_prefix="p2-",
    )

    assert '<span class="task">☑</span> done' in html
    assert '<span class="task">☐</span> open' in html
    assert '<td style="text-align:right">2</td>' in html
    assert "<s>old</s>" in html
    assert '<a href="https://example.com"' in html
    assert 'href="#p2-fn1"' in html
    assert 'id="p2-fn1"' in html


def test_code_is_highlighted_with_classes_only() -> None:
    html = markdown_to_html("```python\ndef run(): pass\n```\n\n```mermaid\ngraph TD\n```")

    assert '<span class="k">def</span>' in html
    assert "style=" not in html
    assert "graph TD" in html


def test_attachment_links_keep_only_their_text() -> None:
    html = markdown_to_html("![Plan](/api/v1/attachments/4) [notes.pdf](/api/v1/attachments/5)")

    assert '<img src="/api/v1/attachments/4" alt="Plan">' in html
    assert "<a" in html
    assert 'href="/api/v1/attachments/5"' not in html


@pytest.mark.parametrize(
    "url",
    [
        "https://example.com/image.png",
        "http://169.254.169.254/latest/meta-data/",
        "file:///etc/passwd",
        "data:image/png;base64,iVBORw0KGgo=",
        "https://projecthub.invalid/api/v1/attachments/7?size=big",
        "https://projecthub.invalid/api/v1/pages/7",
        "https://projecthub.invalid/api/v1/attachments/8",
        "https://projecthub.invalid/api/v1/attachments/9",
    ],
)
def test_the_fetcher_only_loads_images_of_the_exported_pages(url: str) -> None:
    attachments = {
        7: AttachmentFile(data=b"png", content_type="image/png"),
        9: AttachmentFile(data=b"%PDF", content_type="application/pdf"),
    }
    fetcher = AttachmentOnlyFetcher(attachments.get)

    with pytest.raises(URLFetchingError):
        fetcher.fetch(url)


def test_the_fetcher_returns_an_allowed_image() -> None:
    fetcher = AttachmentOnlyFetcher({7: AttachmentFile(data=b"png-bytes", content_type="image/png")}.get)

    response = fetcher.fetch("https://projecthub.invalid/api/v1/attachments/7")

    assert response.read() == b"png-bytes"
    assert response.headers["Content-Type"] == "image/png"


def test_reading_order_follows_the_tree() -> None:
    def page(page_id: int, parent_id: int | None, position: int) -> Page:
        return Page(id=page_id, parent_id=parent_id, position=position, title=str(page_id), content_md="")

    pages = [page(1, None, 0), page(4, 1, 1), page(2, 1, 0), page(3, 2, 0), page(5, None, 1)]

    assert [item.id for item in reading_order(1, pages)] == [1, 2, 3, 4]
    assert [item.id for item in reading_order(2, pages)] == [2, 3]
