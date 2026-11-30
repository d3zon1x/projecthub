"""Pure text helpers of the AI assistant: cleaning model output, comparing wording, splitting long text."""

import re

FORMAT_SECTION_CHARS = 4000
"""Format longer text in sections of about this size, so each answer stays small and checkable."""

_OUTER_FENCE = re.compile(r"```(?:markdown|md)?[ \t]*\n(.*)\n```", re.DOTALL | re.IGNORECASE)
_FENCE_INFO = re.compile(r"^([ \t]*(?:```|~~~))[^\n]*$", re.MULTILINE)
_LINK_TARGET = re.compile(r"\]\([^)]*\)")
_LIST_MARKER = re.compile(r"^[ \t>]*(?:[-*+]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?", re.MULTILINE)
_WORD = re.compile(r"[^\W_]+")
_FENCE_LINE = re.compile(r"^[ \t]*(?:```|~~~)")


def clean_output(output: str, *, source: str, markers: tuple[str, ...]) -> str:
    """Remove what models add around an answer: echoed marker lines and one fence around the whole text.

    The fence is kept when the user's text itself starts with one (the answer is then a code block on purpose).
    """
    lines = [line for line in output.splitlines() if line.strip() not in markers]
    text = "\n".join(lines).strip()
    fenced = _OUTER_FENCE.fullmatch(text)
    if fenced and not source.lstrip().startswith(("```", "~~~")):
        text = fenced.group(1).strip()
    return text


def wording(markdown: str) -> list[str]:
    """The words of a Markdown text in order, without its markup.

    Ignored: heading and emphasis characters, list markers and numbers, task boxes, quote markers, table
    pipes, link targets, code fence languages, punctuation and letter case. What is left must not change
    when text is only formatted.
    """
    text = _FENCE_INFO.sub(r"\1", markdown)
    text = _LINK_TARGET.sub("]", text)
    text = _LIST_MARKER.sub("", text)
    return [word.casefold() for word in _WORD.findall(text)]


def same_wording(original: str, formatted: str) -> bool:
    return wording(original) == wording(formatted)


def split_sections(text: str, max_chars: int = FORMAT_SECTION_CHARS) -> list[str]:
    """Split text at blank lines into sections of up to ``max_chars``; code blocks are never split.

    A single paragraph or code block longer than ``max_chars`` becomes a section of its own.
    """
    blocks: list[str] = []
    current: list[str] = []
    in_fence = False
    for line in text.split("\n"):
        if _FENCE_LINE.match(line):
            in_fence = not in_fence
        if not line.strip() and not in_fence:
            if current:
                blocks.append("\n".join(current))
                current = []
            continue
        current.append(line)
    if current:
        blocks.append("\n".join(current))

    sections: list[str] = []
    for block in blocks:
        if sections and len(sections[-1]) + 2 + len(block) <= max_chars:
            sections[-1] = f"{sections[-1]}\n\n{block}"
        else:
            sections.append(block)
    return sections
