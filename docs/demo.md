# Demo

`make seed` (run in `backend/`) creates two users, `demo` and `alex`, both with the password
`demo-password` and a verified email, and a project called **Demo samples**. That project has a sample
page for every feature, so each one can be shown without typing. `demo` owns the project and `alex` is a
participant.

The seed only inserts rows. It creates each user and each project only when it is missing, so running it
again changes nothing. If you delete **Demo samples**, the next `make seed` creates it again. If a run fails
partway, for example because the object store cannot be reached, the half-built project is removed, so the
next run starts over.

`make seed` runs on the host and uses the settings in `backend/.env.dev`. The attachments are stored in the
same LocalStack bucket the Docker Compose API uses.

## Sample pages

| Page | What it shows |
| --- | --- |
| Markdown reference | Headings, emphasis, lists, a task list, a table, fenced code with a language, a blockquote, a link, a footnote and an image (the `diagram.png` attachment of the Attachments page) |
| Long page | About 62 000 characters of generated text with 12 chapters of 5 sections, for editor performance and search. The word `lighthouse` appears once, in section 9.3 |
| Conflict sample | Short text for a save conflict between two tabs. `alex` edited it once, so its history has an earlier version by `demo` |
| Attachments | Three real attachments, uploaded through the attachment service: `diagram.png`, `project-brief.pdf` and `meeting-notes.txt` |
| Import tree | Parent of three nested pages: User guide › Installing › System requirements. Each starts with a `# ` heading that matches its title |
| AI inputs | Three pages of raw notes, a paragraph with spelling mistakes, a paragraph to translate, and **Text to continue**: an article that promises three habits and stops after two, so the AI can write the third |
| Trash sample | Created and moved to the trash, so the trash is not empty |

The other projects the seed creates are **Team handbook** (owned by `demo`, shared with `alex`) and
**Personal notes** (owned by `alex`).

## Demo steps

Start the stack and seed it, from `backend/`:

```bash
make up
make seed
```

Open http://localhost:8080 (or http://localhost:5173 when the web app runs with `npm run dev`) and sign in
as `demo` with `demo-password`. Open **Demo samples**.

1. **Create.** Click **New page** in the sidebar, type a title, and write a line of text. The save indicator
   shows when the page is saved.
2. **Edit and preview.** Open **Markdown reference** and switch the view mode to the preview. Every element
   renders, including the footnote link and the image loaded from an attachment.
3. **History.** Open **Conflict sample** and its **Version history**. The earlier version was written by
   `demo`, and the current text ("Status: reviewed") by `alex`. Open the version to preview it, then restore
   it.
4. **Conflict.** Open **Conflict sample** in two tabs, and load it in both before you edit. Change the first
   paragraph in the first tab and wait for the save. Then change it in the second tab: it still has the older
   revision, so it shows "This page was changed by someone else", with **Reload latest** and **Overwrite with
   mine**.
5. **Trash.** Click **Trash** in the sidebar. **Trash sample** is there: restore it, or delete it for good.
   Move any other page to the trash and restore it to show that its subpages come back with it.
6. **Search.** Search the project for `lighthouse`. The only result is **Long page**, with the matching
   word marked in the snippet. Open **Long page** and scroll or type in it to show the editor stays responsive.
7. **Attachments.** Open **Attachments** and its **Attachments** panel. The image shows inline in the page;
   the PDF and the text file download from the links or the panel. Upload another file to show the checks:
   a renamed file whose content does not match its extension is refused.
8. **Export and import.** Open **System requirements** (under Import tree › User guide › Installing) and
   choose **Export › Markdown (.md)**. Then use **Import Markdown files** in the sidebar to import the
   downloaded file. The new page has the same title, taken from the file's first heading, and the same text.
   **Export › PDF with subpages** on **Import tree** prints all four pages in one PDF.
9. **AI inputs.** When the server has an AI provider configured, open a page under **AI inputs** and use the
   AI button in the page header: format or summarize the raw notes, fix the spelling, or translate the
   paragraph. Without a provider, the button stays disabled and its tooltip says why.

   To show the AI continuing a text, open **Text to continue** and click the empty line at the end of the
   page. Type `/ai` and press Enter, or right-click and choose **Write with AI…**. Leave the instruction empty
   and press Enter: the AI writes the third habit from the text above the cursor. **Accept** inserts it as
   one undo step.
10. **Sharing with a participant.** Sign in as `alex` in a private window. **Demo samples** is listed with
    the participant role, and every page above can be opened and edited.

A PDF export of **Markdown reference** on its own leaves the image out: the PDF only includes images that
are attachments of the exported pages, and this image is attached to **Attachments**.
