"""Content of the "Demo samples" project that ``make seed`` creates: page texts and attachment files."""

import struct
import zlib
from dataclasses import dataclass, field

from app.pdf.render import PrintedPage, render_pdf


@dataclass(frozen=True, slots=True)
class DemoPage:
    title: str
    content_md: str
    children: list["DemoPage"] = field(default_factory=list)


@dataclass(frozen=True, slots=True)
class SampleFile:
    filename: str
    content_type: str
    data: bytes


PROJECT_NAME = "Demo samples"
PROJECT_DESCRIPTION = "Sample pages for showing every feature without typing"

MARKDOWN_REFERENCE_TITLE = "Markdown reference"
LONG_PAGE_TITLE = "Long page"
CONFLICT_SAMPLE_TITLE = "Conflict sample"
ATTACHMENTS_TITLE = "Attachments"
TRASH_SAMPLE_TITLE = "Trash sample"

LONG_PAGE_SEARCH_TERM = "lighthouse"
"""A word that appears once in the whole project, in a late section of the long page."""

ATTACHMENT_URL = "/api/v1/attachments/{attachment_id}"


def attachment_url(attachment_id: int) -> str:
    return ATTACHMENT_URL.format(attachment_id=attachment_id)


def markdown_reference(image_url: str) -> str:
    return f"""# Markdown reference

Every Markdown element the editor supports, on one page. Switch to the preview to see how each one renders.

## Headings

### Heading level 3

#### Heading level 4

##### Heading level 5

###### Heading level 6

## Emphasis

**Bold**, *italic*, ***bold italic***, ~~strikethrough~~ and `inline code`.

## Lists

- Plan the release
- Write the notes
  - Changes for users
  - Changes for developers
- Publish

1. Open the page
2. Edit the text
3. Wait for the save indicator

## Task list

- [x] Write the outline
- [x] Review the draft
- [ ] Publish the page

## Table

| Sprint | Goal | Points |
| :--- | :---: | ---: |
| 1 | Accounts and projects | 21 |
| 2 | Pages and the editor | 34 |
| 3 | History and the trash | 13 |

## Code

```python
def word_count(text: str) -> int:
    return len(text.split())
```

```sql
SELECT title, updated_at FROM pages ORDER BY updated_at DESC LIMIT 5;
```

## Blockquote

> Write each page for the person who joins the team next month.
>
> They will not have the context you have today.

## Link

The [CommonMark specification](https://spec.commonmark.org/) describes the syntax used here.

## Footnote

Pages are stored as plain Markdown.[^storage]

[^storage]: An exported `.md` file contains exactly the text you see in the editor.

## Image

![Sample diagram with three bars]({image_url})

The image is the `diagram.png` attachment of the **{ATTACHMENTS_TITLE}** page.

## Horizontal rule

Text above the rule.

---

Text below the rule.
"""


CONFLICT_SAMPLE = """# Conflict sample

Open this page in two browser tabs. Change this sentence in the first tab and wait until it is saved, then
change it in the second tab.

The second tab was editing an older revision, so its save is refused with a conflict instead of overwriting
the first change.

Status: draft
"""

CONFLICT_SAMPLE_EDITED = CONFLICT_SAMPLE.replace("Status: draft", "Status: reviewed")
"""The participant's edit, so the page has a version in its history."""


def attachments_page(*, image_url: str, pdf_url: str, text_url: str) -> str:
    return f"""# {ATTACHMENTS_TITLE}

Three files are attached to this page: an image, a PDF and a plain-text file. The attachments panel lists
them, and the links below open them.

![Sample diagram with three bars]({image_url})

- [project-brief.pdf]({pdf_url})
- [meeting-notes.txt]({text_url})
"""


TRASH_SAMPLE = f"""# {TRASH_SAMPLE_TITLE}

This page was moved to the trash when the demo data was created. Restore it from the trash, or delete it
for good.
"""

IMPORT_TREE = DemoPage(
    title="Import tree",
    content_md="""# Import tree

The three nested pages below can be exported and imported back. Export one of them as a `.md` file from the
page menu, then import the file into this project. The imported page takes its title from the first `# `
heading of the file.
""",
    children=[
        DemoPage(
            title="User guide",
            content_md="""# User guide

How to install the application and get it running on a new computer.

- Installing
- Updating
- Removing
""",
            children=[
                DemoPage(
                    title="Installing",
                    content_md="""# Installing

1. Check the system requirements.
2. Download the installer for your platform.
3. Run the installer and follow the steps.

> Installing needs administrator rights on most computers.
""",
                    children=[
                        DemoPage(
                            title="System requirements",
                            content_md="""# System requirements

| Component | Minimum | Recommended |
| --- | --- | --- |
| Memory | 4 GB | 8 GB |
| Disk space | 2 GB | 10 GB |
| Screen | 1280 x 720 | 1920 x 1080 |
""",
                        ),
                    ],
                ),
            ],
        ),
    ],
)

AI_INPUTS = DemoPage(
    title="AI inputs",
    content_md="""# AI inputs

Sample text for the AI actions: raw notes to format or summarize, a paragraph full of spelling mistakes, a
paragraph to translate, and an article that stops after two of its three habits, for the AI to continue.
""",
    children=[
        DemoPage(
            title="Raw notes: planning meeting",
            content_md=(
                "planning meeting tuesday. present: maria, tom, lena, sam\n"
                "release date moved two weeks later because the import feature is not ready, tom says the "
                "file upload is the slow part, lena thinks we should cut the progress bar and ship without it "
                "sam disagrees users asked for it twice\n"
                "decided: keep the progress bar, move the export button to the page menu, drop the dark "
                "theme from this release\n"
                "budget for testing devices approved, maria orders two tablets\n"
                "next meeting thursday same time, tom shows the upload fix\n"
                "open question who writes the release notes nobody volunteered\n"
            ),
        ),
        DemoPage(
            title="Raw notes: customer call",
            content_md=(
                "call with the city library team about the trial, 40 minutes\n"
                "they use it for staff guides and opening hours pages around 120 pages so far\n"
                "likes: search is fast, history saved them once when someone deleted half a page\n"
                "problems: printing long pages cuts tables, new staff do not find the trash, they want "
                "page templates for event announcements\n"
                "they asked about pricing for 30 users and whether we keep backups, promised an answer by "
                "friday\n"
                "follow up send the backup policy and the printing fix date\n"
            ),
        ),
        DemoPage(
            title="Raw notes: release checklist",
            content_md=(
                "before release run all tests on the release branch check the database migration on a copy "
                "of production data update the version number write release notes changes for users first "
                "then fixes then known problems tell support one day before put the status page on "
                "maintenance during the deploy after deploy check sign in page creation search and file "
                "upload watch the error log for one hour then close the release ticket\n"
            ),
        ),
        DemoPage(
            title="Spelling mistakes",
            content_md=(
                "Thank you for attending yesturday's meeting. We have recieved all the feedback and we will "
                "definately include it in the next relase. The main concearn was the speed of the search, "
                "wich some users found to slow on big projects. Our team is allready working on a fix and "
                "we beleive it will be ready untill the end of the month. Please let us know if their is "
                "anything else we should of mentioned in the sumary.\n"
            ),
        ),
        DemoPage(
            title="Text to translate",
            content_md=(
                "Our office will be closed on Monday for maintenance work on the heating system. All "
                "meetings planned for that day will take place online, and the links will be sent by email "
                "on Friday afternoon. If you need access to the building in an emergency, please call the "
                "front desk before Sunday evening.\n"
            ),
        ),
        DemoPage(
            title="Text to continue",
            content_md="""# Three habits of a useful project page

A project page is read far more often than it is written. Three small habits decide whether people come
back to it or ask the same questions in chat again.

## 1. Start with the decision

Put the current decision or status in the first two lines. Readers who open the page for a quick answer
should not have to scroll past the history of how the team got there.

## 2. Keep one owner

Every page needs one person who keeps it up to date. Others can edit it, but the owner checks it after each
change of plan and removes what is no longer true.
""",
        ),
    ],
)

_CHAPTERS = [
    "Planning",
    "Requirements",
    "Design",
    "Writing",
    "Reviews",
    "Testing",
    "Releases",
    "Support",
    "Operations",
    "Security",
    "Measurements",
    "Retrospectives",
]
_SECTIONS = ["Overview", "Roles", "Process", "Common problems", "Checklist"]
_SUBJECTS = [
    "The team",
    "Each reviewer",
    "The project lead",
    "A new member",
    "The support desk",
    "Every page owner",
    "The release manager",
]
_VERBS = [
    "writes down",
    "checks",
    "shares",
    "updates",
    "reviews",
    "plans",
    "keeps track of",
    "discusses",
    "records",
    "improves",
    "summarizes",
]
_OBJECTS = [
    "the open questions",
    "the decisions of the week",
    "the list of risks",
    "the next milestone",
    "the notes from the last meeting",
    "the feedback from users",
    "the estimates for each task",
    "the steps that went wrong",
    "the agreed priorities",
    "the dates of the next release",
    "the changes to the plan",
    "the results of the last test run",
    "the documents that are out of date",
]
_ENDINGS = [
    "before the end of the day",
    "so that nobody has to ask twice",
    "and links them from the project page",
    "at the start of every sprint",
    "together with the people who are affected",
    "in a short and clear paragraph",
    "and asks for a second opinion",
    "when the situation changes",
    "so the history stays easy to follow",
]
_SENTENCES_PER_PARAGRAPH = 4
_PARAGRAPHS_PER_SECTION = 3
_SEARCH_TERM_SECTION = (9, 3)


def _sentence(index: int) -> str:
    return (
        f"{_SUBJECTS[index % len(_SUBJECTS)]} {_VERBS[(index * 3) % len(_VERBS)]} "
        f"{_OBJECTS[(index * 5) % len(_OBJECTS)]} {_ENDINGS[(index * 7) % len(_ENDINGS)]}."
    )


def long_page() -> str:
    """About 60 000 characters of deterministic text: 12 chapters of 5 sections, each with three paragraphs."""
    parts = [
        f"# {LONG_PAGE_TITLE}\n",
        "A long generated page for trying the editor's performance and the search. Every chapter has the "
        "same structure, so any word you see here appears in many places.\n",
    ]
    sentence = 0
    for chapter_number, chapter in enumerate(_CHAPTERS, start=1):
        parts.append(f"## {chapter_number}. {chapter}\n")
        for section_number, section in enumerate(_SECTIONS, start=1):
            parts.append(f"### {chapter_number}.{section_number} {chapter}: {section.lower()}\n")
            for _ in range(_PARAGRAPHS_PER_SECTION):
                sentences = [_sentence(sentence + offset) for offset in range(_SENTENCES_PER_PARAGRAPH)]
                sentence += _SENTENCES_PER_PARAGRAPH
                parts.append(" ".join(sentences) + "\n")
            if (chapter_number, section_number) == _SEARCH_TERM_SECTION:
                parts.append(
                    f"Like a {LONG_PAGE_SEARCH_TERM} on a dark coast, a good checklist is easy to find when "
                    "you need it most.\n",
                )
    return "\n".join(parts)


_PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
_DIAGRAM_WIDTH = 240
_DIAGRAM_HEIGHT = 120
_BACKGROUND = (247, 247, 245)
_AXIS = (120, 120, 120)
_BARS = [(40, 60, (110, 110, 110)), (100, 90, (60, 60, 60)), (160, 40, (160, 160, 160))]
"""Left edge, height and colour of each bar."""
_BAR_WIDTH = 40
_BASELINE = 104


def _png_chunk(kind: bytes, data: bytes) -> bytes:
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))


def _diagram_pixel(x: int, y: int) -> tuple[int, int, int]:
    if y == _BASELINE and 20 <= x < _DIAGRAM_WIDTH - 20:
        return _AXIS
    for left, height, colour in _BARS:
        if left <= x < left + _BAR_WIDTH and _BASELINE - height <= y < _BASELINE:
            return colour
    return _BACKGROUND


def diagram_png() -> bytes:
    """A small bar chart as an RGB PNG image."""
    rows = b"".join(
        b"\x00" + bytes(channel for x in range(_DIAGRAM_WIDTH) for channel in _diagram_pixel(x, y))
        for y in range(_DIAGRAM_HEIGHT)
    )
    header = struct.pack(">IIBBBBB", _DIAGRAM_WIDTH, _DIAGRAM_HEIGHT, 8, 2, 0, 0, 0)
    return (
        _PNG_SIGNATURE
        + _png_chunk(b"IHDR", header)
        + _png_chunk(b"IDAT", zlib.compress(rows, 9))
        + _png_chunk(b"IEND", b"")
    )


PROJECT_BRIEF = """## Goal

Give the team one place for its documents: plans, guides and meeting notes, written in Markdown and
searchable.

## Scope

- Projects with owners and participants
- Nested pages with history and a trash
- Attachments, import and export

## Timeline

| Phase | Weeks |
| --- | --- |
| Design | 2 |
| Build | 6 |
| Test and release | 2 |
"""


def project_brief_pdf() -> bytes:
    """A one-page PDF, rendered by the same code as the PDF export."""
    return render_pdf(
        [PrintedPage(title="Project brief", meta="Sample attachment", markdown=PROJECT_BRIEF)],
        lambda _: None,
    )


MEETING_NOTES = """Weekly meeting, notes

Present: Maria, Tom, Lena, Sam

1. The import feature needs one more week.
2. The search speed is fine on projects with up to 500 pages.
3. Next meeting: Thursday at 10:00.
"""


def sample_files() -> list[SampleFile]:
    return [
        SampleFile("diagram.png", "image/png", diagram_png()),
        SampleFile("project-brief.pdf", "application/pdf", project_brief_pdf()),
        SampleFile("meeting-notes.txt", "text/plain", MEETING_NOTES.encode()),
    ]
