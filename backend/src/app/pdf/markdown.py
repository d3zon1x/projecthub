"""Markdown to safe HTML for printing, with the same features as the web app's preview.

GitHub-flavoured Markdown (tables, task lists, strikethrough, bare links) plus footnotes; raw HTML in
the Markdown is shown as text, not interpreted. The result is sanitised once more with an allowlist
before it is printed, and fenced code is highlighted with Pygments (CSS classes, no inline styles).
"""

import re
from collections.abc import Callable

import nh3
from markdown_it import MarkdownIt
from mdit_py_plugins.footnote import footnote_plugin
from mdit_py_plugins.tasklists import tasklists_plugin
from pygments import highlight
from pygments.formatters import HtmlFormatter
from pygments.lexers import get_lexer_by_name
from pygments.util import ClassNotFound

ATTACHMENT_PATH = re.compile(r"^/api/v1/attachments/([1-9]\d{0,9})$")
"""How pages link their attachments (the web app inserts these URLs)."""

_CHECKBOX = re.compile(r"<input [^>]*type=\"checkbox\"[^>]*>")
_TEXT_ALIGN = re.compile(r"^text-align:\s*(left|center|right)$")

ALLOWED_TAGS = {
    "a", "b", "blockquote", "br", "code", "del", "em", "h1", "h2", "h3", "h4", "h5", "h6", "hr", "i",
    "img", "li", "ol", "p", "pre", "s", "section", "span", "strong", "sub", "sup", "table", "tbody",
    "td", "th", "thead", "tr", "ul",
}  # fmt: skip
ALLOWED_ATTRIBUTES = {
    "a": {"href", "id", "class"},
    "img": {"src", "alt", "title"},
    "code": {"class"},
    "span": {"class"},
    "li": {"id", "class"},
    "ul": {"class"},
    "ol": {"start", "class"},
    "section": {"class"},
    "sup": {"class", "id"},
    "hr": {"class"},
    "th": {"style"},
    "td": {"style"},
}

_formatter = HtmlFormatter(nowrap=True)


def _highlight(code: str, language: str, _attributes: str) -> str:
    """Pygments spans for a known language; ``""`` lets markdown-it print the code as plain text."""
    try:
        lexer = get_lexer_by_name(language.strip()) if language.strip() else None
    except ClassNotFound:
        lexer = None
    return highlight(code, lexer, _formatter) if lexer is not None else ""


_parser = MarkdownIt("gfm-like", {"html": False, "highlight": _highlight}).use(footnote_plugin).use(tasklists_plugin)


def _checkbox(match: re.Match[str]) -> str:
    """Task list boxes as characters: a printed form field would be an empty square in some viewers."""
    done = "checked" in match.group(0)
    return f'<span class="task">{"☑" if done else "☐"}</span>'


def _attribute_filter(prefix: str) -> Callable[[str, str, str], str | None]:
    def keep(tag: str, attribute: str, value: str) -> str | None:
        if attribute == "style":
            # markdown-it aligns table columns with inline styles; nothing else may pass.
            return value if _TEXT_ALIGN.match(value) else None
        if attribute == "id":
            return f"{prefix}{value}"
        if attribute == "href" and value.startswith("#"):
            return f"#{prefix}{value[1:]}"
        if tag == "a" and attribute == "href" and ATTACHMENT_PATH.match(value):
            # Attachments need a signed-in browser; in a PDF the link would lead nowhere.
            return None
        return value

    return keep


def markdown_to_html(markdown: str, *, id_prefix: str = "") -> str:
    """Safe HTML for one page. ``id_prefix`` keeps footnote ids apart when several pages share a PDF."""
    rendered = _CHECKBOX.sub(_checkbox, _parser.render(markdown))
    return nh3.clean(
        rendered,
        tags=ALLOWED_TAGS,
        attributes=ALLOWED_ATTRIBUTES,
        attribute_filter=_attribute_filter(id_prefix),
        url_schemes={"http", "https", "mailto"},
        link_rel="noopener noreferrer",
    )


def attachment_ids(markdown_html: str) -> set[int]:
    """Attachment ids of the images in rendered HTML."""
    return {int(match) for match in re.findall(r'<img [^>]*src="/api/v1/attachments/([1-9]\d{0,9})"', markdown_html)}


def code_styles(selector: str) -> str:
    """The Pygments colour rules for highlighted code inside ``selector``."""
    styles: str = _formatter.get_style_defs(selector)  # type: ignore[no-untyped-call]  # untyped in its stubs
    return styles
