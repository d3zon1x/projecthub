import pytest

from app.services.ai_text import clean_output, same_wording, split_sections, wording

MARKERS = ("<<<TEXT abc>>>", "<<<END OF TEXT abc>>>")


def test_clean_output_removes_an_outer_markdown_fence_and_echoed_markers() -> None:
    output = "<<<TEXT abc>>>\n```markdown\n# Title\n\nBody\n```\n<<<END OF TEXT abc>>>"

    assert clean_output(output, source="Title Body", markers=MARKERS) == "# Title\n\nBody"


def test_clean_output_keeps_a_fence_the_text_itself_had() -> None:
    output = "```\nprint(1)\n```"

    assert clean_output(output, source="```\nprint(1)\n```", markers=MARKERS) == output


def test_clean_output_keeps_inner_code_blocks() -> None:
    output = "Intro\n\n```python\nprint(1)\n```"

    assert clean_output(output, source="Intro print(1)", markers=MARKERS) == output


def test_wording_ignores_markup_and_case() -> None:
    markdown = "## Setup\n\n1. Install **the** _tools_\n- [x] Run `make dev`\n> Quote\n\n| a | b |\n|---|---|"

    assert wording(markdown) == ["setup", "install", "the", "tools", "run", "make", "dev", "quote", "a", "b"]


@pytest.mark.parametrize(
    ("original", "formatted"),
    [
        ("Steps install run test", "Steps\n\n1. install\n2. run\n3. test"),
        ("print hello", "```python\nprint hello\n```"),
        ("Setup Install the tools first", "## Setup\n\nInstall the tools first"),
        ("Hello, world. It works!", "Hello world\n\nIt works"),
        ("See the docs here", "See [the docs](https://example.com/guide) here"),
    ],
    ids=["list numbering", "fence language", "heading from existing words", "punctuation", "link target"],
)
def test_formatting_without_new_words_keeps_the_wording(original: str, formatted: str) -> None:
    assert same_wording(original, formatted)


@pytest.mark.parametrize(
    ("original", "formatted"),
    [
        ("Install the tools", "Install all the tools"),
        ("Install the tools", "Install tools"),
        ("Install the tools", "The tools install"),
        ("Install the tools", "## Installation\n\nInstall the tools"),
    ],
    ids=["added word", "removed word", "reordered", "invented heading"],
)
def test_changed_words_are_detected(original: str, formatted: str) -> None:
    assert not same_wording(original, formatted)


def test_split_sections_groups_paragraphs_up_to_the_limit() -> None:
    text = "\n\n".join(["a" * 40, "b" * 40, "c" * 40])

    assert split_sections(text, max_chars=90) == ["a" * 40 + "\n\n" + "b" * 40, "c" * 40]


def test_split_sections_never_splits_a_code_block() -> None:
    code = "```\nline one\n\nline two\n```"
    text = f"{'a' * 30}\n\n{code}\n\n{'b' * 30}"

    sections = split_sections(text, max_chars=35)

    assert sections == ["a" * 30, code, "b" * 30]


def test_split_sections_keeps_short_text_whole() -> None:
    assert split_sections("One\n\n\n\nTwo") == ["One\n\nTwo"]
