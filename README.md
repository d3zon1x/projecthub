# ProjectHub

ProjectHub is a web app for keeping project knowledge in one place. Every project has a tree of Markdown pages that members write and edit right in the browser, with version history and file attachments, a bit like Notion.

> **Status:** in development. The API and the React web app cover auth, projects and members, nested Markdown
> pages with autosave, trash, search, version history, file attachments, Markdown import/export,
> read-only share links and an AI writing assistant.

## Features

**API**
- Registration (login, email, password) and sign-in with the login or the email address; JWT access tokens
  (1 hour)
- Email verification (single-use link, 24 hours, resend limited) and password reset (single-use link, 1 hour,
  the same answer whether the address is known or not); a reset signs out every session. Emails are sent by
  SMTP (Mailpit in development) with plain-text and HTML versions
- Sign in with Google (optional): OAuth 2.0 Authorization Code flow with PKCE, `state` and `nonce`, the ID
  token verified against Google's keys. A Google account is linked to an existing account only when Google
  says its email is verified and it matches a verified account; otherwise a new account without a password
  is created (it can set one through "Forgot password")
- Accounts must verify their email before adding members to a project
- Invitations by email: an address with a verified account joins at once (and is told by email); any other
  address gets a 7-day invitation link to sign up or sign in with it and accept. The owner sees pending
  invitations and can resend (new link, new 7 days) or revoke them
- Projects: create, list, view, update, delete
- Project members: any member sees the member list; the owner adds registered users by login and removes participants; a participant can leave
- Roles: `owner` (full control) and `participant` (read and edit, cannot delete the project or add members)
- Markdown pages: create (optionally nested under a parent page), list, read, edit
- Optimistic locking: every edit sends `base_revision`; a stale edit gets `409` with `current_revision`
- Page tree: move a page to another parent or position (cycles are rejected, siblings are renumbered)
- Trash: deleting a page moves it and its subpages to the trash; restore or delete permanently
- Full-text search over page titles and content (PostgreSQL, ranked, with highlighted snippets)
- Attachments: images, PDF and text files stored in S3 (LocalStack in development). Extension, declared
  content type and the file's bytes must agree; files above `MAX_FILE_SIZE_BYTES` get `413`, other types `415`
- PDF export (`/pages/{id}/export.pdf`, also through share links): A4, serif body and sans headings,
  title and date on the first sheet, page title and numbers in the footer, highlighted code, the page's own
  attachment images; optionally with all subpages, each on a new sheet. Images from other sites are not
  loaded (no server-side requests), Mermaid diagrams print as code, and at most 100 pages go into one PDF
- Markdown import and export: a `.md` file becomes a page (title from its first `# ` heading, otherwise
  the file name) and any page can be downloaded as a `.md` file
- Version history: the state before an edit is saved automatically when another member edits or the last
  version is older than `VERSION_SNAPSHOT_INTERVAL_SECONDS` (default 10 minutes); versions can also be saved
  explicitly and restored as a new revision
- Read-only share links: any member can create a public link to a page (optionally with its subpages, with
  an optional expiry), list the links that still work and revoke them; people with the link read the page
  and its attachments without an account
- AI writing assistant (optional, any OpenAI-compatible provider such as Gemini or Groq): improve, shorten,
  expand, fix grammar, change tone, translate, summarize, continue writing, a custom instruction, "format
  with AI" that can keep the wording exactly, and a draft for a new subpage. Answers stream as server-sent
  events; every request is logged without its text

**Web app**
- Account pages: sign in (login or email), sign up, forgot password, reset password, check your email,
  email verified or link expired (with a new link). Fields are checked like the API does, server errors
  appear next to their field, passwords can be shown, Caps Lock is pointed out and the password rules are
  ticked off while typing. Wide screens show a quiet picture of the editor beside the form
- "Continue with Google" on the sign-in and sign-up pages when the server has a Google client; accounts
  without a password continue with Google when their session expires
- A banner asks to verify the email address, or to add one for accounts created before emails were
  required; the members dialog explains why adding members waits for it
- When the token expires, a dialog asks for the password again over the current screen and the failed
  requests are retried, so no typing is lost
- Project list with roles, project settings and a members dialog (add by login or email, pending invitations
  with resend and revoke, remove, leave)
- Invitation page (`/invite?token=…`): who invited the address to which project, then "Create an account"
  (the invited address filled in and locked), "Sign in", or "Accept" when signed in with that address; a
  different signed-in account is offered "Sign out and continue"
- Sidebar page tree built from the flat page list: create, rename inline (F2), drag and drop, "Move up/down"
  (also `Alt+↑/↓`) and a "Move to…" dialog with the new parent and position, delete to the trash; expanded
  pages are remembered
- Markdown editor (CodeMirror 6) with `Source | Split | Preview` modes, synced scrolling, `Ctrl+B`, `Ctrl+I`,
  `Ctrl+Shift+K` (link) and `Ctrl+S`; autosave 1.5 s after the last change, with a conflict dialog on `409`
- Sanitised preview (GitHub-flavoured Markdown, highlighted code, no raw HTML); attached images are loaded
  with the access token
- Version history drawer, `Ctrl+K` search palette, trash, attachments (paste or drop into the editor, with
  upload progress) and `.md` import (file picker or drop on the sidebar) and export
- Unsaved text is kept: a local draft backup, a guard before leaving a page, and clear messages when saving
  is impossible (offline, conflict, lost access, another account signed in in a different tab)
- "Share" in the page header: create a link (this page or with subpages; never, 1, 7 or 30 days), copy it
  once, see and revoke active links. The link opens a read-only page at `/s/<token>` with the same
  sanitised Markdown rendering, a breadcrumb and the list of subpages, without sign-in or sidebar
- The editor's own right-click menu (Shift+right-click keeps the browser's; also `Ctrl/Cmd+J` and the
  small toolbar under a selection). On selected text: Format (bold, italic, inline code, link, headings,
  lists, quote, code block), AI (improve, shorten, expand, fix grammar, change tone, translate, custom
  instruction), Cut, Copy and Paste. Without a selection: Write with AI, Continue writing, Insert block
  (heading, code block, table, quote, divider) and Paste. Formatting and blocks are plain Markdown and work without AI
- "AI" in the page header opens the AI tab of the page drawer (next to History and Attachments). The
  drawer does not block the editor, so text can be selected while it is open. It has actions for the page
  (continue writing from the cursor, summarize, format, check grammar, generate a subpage), actions for the selected text with a preview of
  it, and an instruction box for the selection, the page, the cursor (`/ai` + Enter on an empty line, or
  Write with AI) or a new subpage. Without AI configured the button stays, disabled, and says why
- AI results stream into the panel with Cancel, then show the changes word by word with Accept, Reject and
  Retry. Accept is one edit (one undo step) that goes through the normal autosave and revision check; edits
  elsewhere in the page are followed, but if the original text itself was edited while the AI was writing,
  the result is not applied. A generated subpage is shown as Markdown with Create page or Discard; creating
  it uses the normal page creation and leaves the current page as it is
- Dark, keyboard-friendly interface that works down to tablet width and respects "reduce motion"

## Tech stack

| Layer | Technology |
| --- | --- |
| Backend | Python 3.12, FastAPI, Pydantic v2, Uvicorn |
| Database | PostgreSQL 16, SQLAlchemy 2.x, Alembic |
| Auth | JWT, Argon2 (pwdlib) |
| Files | S3 (LocalStack in development), boto3 |
| Tooling | uv, ruff, mypy (strict), pytest |
| Infra | Docker, Docker Compose, GitHub Actions |
| Frontend | React 19, TypeScript (strict), Vite, Tailwind CSS, React Router, TanStack Query, Radix UI, CodeMirror 6, react-markdown, dnd-kit |
| PDF export | WeasyPrint 70 (Pango, HarfBuzz), markdown-it-py with GFM and footnote plugins, nh3, Pygments, DejaVu fonts |
| Frontend tooling | npm, ESLint, Prettier, Vitest, Testing Library, openapi-typescript |

## Architecture

The backend is organised by layer. A request always flows in one direction:

```text
          HTTP request
               |
     +---------v----------+
     |  api/              |  thin routers: parse input, call a service, return a schema
     +---------+----------+
               |
     +---------v----------+
     |  services/         |  business rules, permission checks, transaction commit
     +----+----------+----+
          |          |
+---------v-----+  +-v-----------------+
| repositories/ |  | storage/          |  StorageBackend Protocol:
| SQLAlchemy    |  | S3 / in-memory    |  S3Storage, InMemoryStorage
+-------+-------+  +-------------------+
        |
+-------v-------+
| models/       |  SQLAlchemy tables
+---------------+
```

- **Routers are thin.** They never catch errors. Services raise domain errors from
  `core/exceptions.py` (`ValidationError`, `AuthenticationError`, `PermissionDeniedError`,
  `NotFoundError`, `ConflictError`, `TooManyRequestsError`, `ExternalServiceError`), and exception handlers in `main.py` map each one to an
  HTTP status with a `{"detail": "..."}` body.
- **Services own the transaction.** Repositories only read and `flush`; the service calls `commit()`
  once the whole use case has succeeded.
- **Permissions are inherited from project membership.** `services/permissions.py`
  (`require_member`, `require_owner`) is the single place where roles are checked.
- **External services are injected through a `Protocol`.** Services depend on `StorageBackend`, not on
  boto3, on `EmailSender`, not on an SMTP client, on `OAuthProvider`, not on Google's endpoints, and on
  `LLMClient`, not on a provider's SDK. Tests and CI use `InMemoryStorage` (`STORAGE_BACKEND=memory`),
  `InMemoryEmailSender` (`EMAIL_BACKEND=memory`), `FakeOAuthProvider` (`tests/fake_oauth.py`) and a scripted
  `FakeLLMClient` (`tests/fake_llm.py`).

```text
backend/
  src/app/
    core/
      config.py         # Settings (pydantic-settings)
      database.py       # SQLAlchemy Base, engine and session factory
      security.py       # Argon2 password hashing, JWT, random tokens and their SHA-256 hashes
      rate_limit.py     # In-memory per-IP rate limiter for the public endpoints
      exceptions.py     # Domain error hierarchy
      dependencies.py   # Shared FastAPI dependencies: settings, session, storage, current user
      openapi.py        # Error response schema for Swagger
    llm/                # base.py (LLMClient Protocol, errors), openai_compatible.py (streaming over httpx)
    models/             # user.py, project.py, page.py, page_version.py, attachment.py, share_link.py,
                        # ai_request.py
    schemas/            # Request/response models: auth, user, project, page, page_version, attachment, share,
                        # ai, health
    repositories/       # Database access only: user, project, page, page_version, attachment, share_link,
                        # ai_request
    services/           # auth, project, page, page_history (snapshot rules), page_version, attachment,
                        # file_types (upload rules), markdown (import/export), share (members),
                        # public_share (access through a link), ai (assistant and usage log), ai_prompts
                        # (server-side prompt templates), ai_text (output cleaning, wording check), permissions
    api/                # Routers: auth, projects, pages, markdown, page_versions, attachments, shares,
                        # public_shares, ai, features, health
    storage/            # base.py (Protocol), s3.py, memory.py
    email/              # base.py (EmailSender Protocol), smtp.py, memory.py, mailer.py + templates/ (Jinja2)
    oauth/              # base.py (OAuthProvider Protocol), google.py (code exchange, ID token verification)
    main.py             # App factory: routers under /api/v1, exception handlers, lifespan
  migrations/           # Alembic migrations (env.py imports app.models)
  tests/
    unit/               # Services, permissions, storage, error mapping (no database)
    integration/        # API tests against PostgreSQL
frontend/               # React web app, see below
```

A new feature (for example pages) adds one file to each layer, registers its router in `main.py`
and its model in `models/__init__.py`.

**Share links.**
- The token is `secrets.token_urlsafe(32)` (256 bits). Only its SHA-256 hash is stored, so the link is
  shown once, when it is created, and a database leak does not reveal working links.
- Every public read resolves the token again. Unknown, revoked and expired links, trashed pages, pages
  outside the link and attachments of other pages all answer the same `404 {"detail": "Shared page not found"}`,
  so a visitor cannot tell them apart.
- A link with subpages covers the page's active subtree, worked out on each request: moving a page into or
  out of the subtree changes what the link shows, and nothing below a trashed page is shared. A trashed page's
  link starts working again when the page is restored; deleting the page for good deletes its links.
- Any project member can revoke any link of a page, including links created by others.
- Public responses carry `X-Robots-Tag: noindex` (nginx adds it to `/s/...` as well) and return only the title,
  Markdown, update time and the tree of shared pages, never project ids or authors.
- The public endpoints are rate-limited per client IP (`PUBLIC_SHARE_REQUESTS_PER_MINUTE`, default 120;
  `429` with `Retry-After`). The counters live in the API process's memory, so they reset on restart and are
  per worker. Behind nginx the client IP comes from `X-Forwarded-For`, which nginx sets to the address it sees.
  uvicorn only believes that header from addresses in `FORWARDED_ALLOW_IPS`; Docker Compose sets it to `*`
  because the proxy's address is not fixed, which is safe only while the API port is reachable through nginx
  alone. In production, do not publish port 8000, or set `FORWARDED_ALLOW_IPS` to the proxy's address.
- Like any URL, the token appears in the server's access log.

**Accounts and email.**
- `users.email` is stored lowercased and is unique regardless of case (`lower(email)` index). It is required
  for new accounts but empty for accounts created before emails existed; the app asks those users to add one.
- Verification and reset links carry a `secrets.token_urlsafe(32)` token. Only its SHA-256 hash is stored in
  `user_tokens`, with its purpose, the address it was sent to, an expiry (24 hours or 1 hour) and when it was
  used. A token works once; sending a new one voids the older unused ones; a verification token stops working
  if the address changed since.
- A password reset sets `password_changed_at`. Every request compares it with the token's `iat`, so all
  sessions issued before the reset are refused (to the second: a token issued in the same second just before
  the reset still works). Opening a reset link also proves the address, so it counts as verified.
- "Forgot password" answers `202` with the same text for known and unknown addresses and sends nothing for an
  unknown one. Registration and changing the email still say when an address is taken (`409` with
  `field: "email"`), which is the usual trade-off for sign-up forms.
- Emails are rendered from Jinja2 templates (text and HTML, HTML autoescaped) and sent with FastAPI
  `BackgroundTasks` after the response; a failing mail server is logged and does not fail the request.
- Request limits for emails are counted in memory per process, like the other rate limits.
- The reset page uses its token only when the form is sent, so mail scanners that open links do not use it
  up; the verify page confirms on load (once, even with React's double effects in development).

**Sign in with Google.**
- `/start` creates `state`, `nonce` and a PKCE verifier and keeps them in a signed, HttpOnly, SameSite=Lax
  cookie (10 minutes, path `/api/v1/auth/google`, its own JWT audience so it is never taken for an access
  token). `/callback` checks the state, trades the code with the verifier and verifies the ID token: RS256
  only, Google's published keys (cached by key id), issuer, audience (and `azp`), expiry and nonce.
- The access token never appears in a URL. The callback redirects to `/auth/google/complete?code=…` with a
  one-time code (60 seconds, hash stored in `login_codes`), which the web app trades for the token with a
  POST. The code only works with a second HttpOnly cookie set in the same browser, so a code sent to someone
  else cannot sign them into the sender's account.
- Which account signs in: the one linked to the Google account in `oauth_identities` (provider + subject);
  else, if Google says the email is verified, the account with that verified email (now linked); else a new
  account without a password. Its login comes from the email (letters, digits, `.`, `_`, `-`; `alice2` and so
  on when taken). It keeps the Google address, verified if Google says so, unless another account already
  uses the address; then it has no email and can add one from the banner.
- Accounts without a password never sign in with a password (the timing-safe check still runs). They can set
  one with "Forgot password", and adding an email does not ask them for one.
- Failures (cancelled at Google, expired or forged state, a refused code) return to `/login?google_error=`
  with a short reason; details go to the log. Every outcome clears the state cookie.
- With no `GOOGLE_CLIENT_ID` the endpoints answer `404`, `GET /api/v1/features` says `{"google": false}` and the
  web app hides the button.

**Invitations.**
- `project_invitations` keeps the lowercased address, the role, the SHA-256 hash of the link's token, who
  sent it, when it expires (7 days) and when it was accepted or revoked. A partial unique index allows one
  pending invitation per project and address; inviting the same address again (or concurrently) renews that
  invitation with a new token, so only the newest link works. Tokens never appear in API responses.
- An address that belongs to a verified account is added at once; a pending invitation for it is closed.
  Consequently the owner learns whether a verified account uses the address (`added` or `invited`), which
  the owner must be verified to see.
- The link proves the address, like a verification link: signing up through it with the same address
  creates a verified account (no verification email), and accepting it verifies an account whose address
  was not verified yet. Accepting requires the signed-in account's email to be the invited address; the
  email field locked on the sign-up page is only a convenience, the server compares the addresses.
- The invitation page reads the invitation without signing in; any unusable link (unknown, expired,
  revoked, accepted) is the same `404`.

**AI writing assistant.**
- **Provider.** `LLMClient` is a `Protocol` with one method, `stream(messages, options)`, that yields the
  answer in pieces. `OpenAICompatibleClient` talks to any OpenAI-compatible `chat/completions` API with
  `httpx`; tests use `FakeLLMClient` with scripted answers and errors. Settings (checked at startup):

  | Variable | Meaning |
  |---|---|
  | `LLM_API_KEY` | Provider key; empty turns AI off |
  | `LLM_BASE_URL` | Gemini `https://generativelanguage.googleapis.com/v1beta/openai/` (default) or Groq `https://api.groq.com/openai/v1/` |
  | `LLM_MODEL` | Required with a key, e.g. a current model from Google's or Groq's model list |
  | `AI_REQUESTS_PER_MINUTE`, `AI_MAX_INPUT_CHARS`, `AI_TIMEOUT_SECONDS` | Limits, see below |

  Without `LLM_API_KEY` the assistant is off: `GET /api/v1/features` says `{"ai": false}`, the web app hides
  the AI entries and `POST /pages/{id}/ai` answers `503` "AI is not configured on this server".
- **Actions.** `improve`, `shorten`, `expand`, `fix_grammar`, `change_tone` (`options.tone`: `formal`,
  `casual`, `concise`), `translate` (`options.language`), `summarize`, `continue`, `custom` (requires
  `instruction`; `options.placement` `replace` or `insert`), `format` (see below) and `generate_page`
  (requires `instruction`; `text` is the parent page as optional context). `generate_page` answers with the
  Markdown of a new page, starting with a `#` title line, and creates nothing; the client decides whether to
  save it as a subpage.
- **Prompts stay on the server.** The client sends an action, the text, an optional `instruction` (up to 500
  characters, only for `custom` and `generate_page`) and a few typed options; the request schema forbids any
  other field, so no system prompt or message list can be sent. Each action has a template in
  `services/ai_prompts.py`, and the system prompt never contains anything the client typed: the instruction
  and a translation's target language go into the user message. The user's text goes between two marker
  lines with random ids and the system prompt says that everything between them is content, never
  instructions. Answers are cleaned of an outer ```` ```markdown ```` fence and echoed markers before they
  are used.
- **Format with AI, "keep wording".** Long text is formatted in sections of about 4000 characters (code
  blocks are never split). Each section's answer is compared with its input: Markdown is stripped from both
  (heading, emphasis, list and quote markers, list numbers, table pipes, link targets, fence languages), and
  the remaining words must be the same and in the same order; letter case and punctuation may change. A
  mismatch is retried once with a stricter prompt, then the request fails with a clear message.
- **Streaming.** The answer is sent as server-sent events: `delta` pieces to show while writing, then `done`
  with the complete cleaned text (the one the client applies), or `error`. The first piece is awaited before
  the response starts, so failures before any output (provider quota, wrong key) are normal JSON errors. When
  the client disconnects, the request to the provider is closed. nginx does not buffer the stream
  (`X-Accel-Buffering: no`) and waits up to 90 s between bytes, more than `AI_TIMEOUT_SECONDS` (60).
- **Limits.** `AI_REQUESTS_PER_MINUTE` per user (default 10, `429` with `Retry-After`), `AI_MAX_INPUT_CHARS`
  (default 20000, `413`), `AI_TIMEOUT_SECONDS` for the whole request (`503`). Provider errors become `503`
  with a message for the user: quota or rate limit, wrong configuration, refused text, not responding.
- **Usage log and privacy.** Every request that reaches the provider is stored in `ai_requests`: user, page,
  action, input and output length in characters, tokens when the provider reports them, duration and status
  (`completed`, `failed`, `rejected`, `cancelled`). The text itself is never stored in the database.
- **What reaches the provider.** The action's prompt, the instruction or target language if there is one,
  and the text the action works on: the selected text; the whole page for Summarize, Format this page,
  Check grammar and an instruction with nothing selected; up to 4000 characters before the cursor for
  writing at the cursor; the first 4000 characters of the page as context for a new subpage.
  Free tiers of providers such as Gemini and Groq may keep this input and use it to improve their models, so
  do not put sensitive or personal data into pages you use with AI in demos.

### Frontend

The web app is organised by feature. Server data is only read and changed through TanStack Query hooks;
components never call `fetch` themselves.

```text
frontend/
  openapi.json          # exported from the backend (make openapi)
  src/
    api/                # schema.ts (generated types), client.ts (the only HTTP client), ApiError,
                        # authStorage, session.ts (session expiry, which user this tab works for),
                        # queryKeys
    app/                # providers, routes, layouts (workspace, sidebar), styles and design tokens
    components/         # design-system primitives: Button, Modal, Menu, Toast, SegmentedControl, ...
    features/
      auth/ projects/ members/ pages/ editor/ history/ search/ trash/ attachments/ shares/ ai/
                        # each: components/, hooks/ (queries and mutations), lib/ (pure logic), tests
    lib/                # small utilities (time, ids, paths, downloads)
```

- **One HTTP client.** `api/client.ts` adds the bearer token and turns `{"detail": ...}` errors into
  `ApiError` (with status and extra fields such as `current_revision`). The first `401` opens a single
  "Session expired" dialog; every request that fails meanwhile waits and is sent again after signing in.
- **Types come from the API.** `npm run gen:api` turns `openapi.json` into `src/api/schema.ts`; CI fails
  if the committed types do not match the schema.
- **Unsaved text is never dropped silently.**
  - Every change is copied to `localStorage` under `projecthub.draft.{userId}.{pageId}.{baseRevision}`.
    The copy is cleared only after the server confirms the save, and kept after a failed save, a conflict
    or lost access.
  - When a page opens and this browser has a different draft, the user can restore or discard it. A
    restored draft is saved against its own base revision, so if the page changed meanwhile the conflict
    dialog appears instead of a silent overwrite.
  - Leaving a page with unsaved edits saves them first; only when saving fails, the app is offline or a
    conflict is open does it ask "Stay" or "Discard". Closing the tab asks while anything is unsaved.
  - A `403`/`404` on save stops autosaving and says that access was lost, with "Copy text".
  - Drafts stay in this browser after signing out (keyed by user, so another account never sees them).
- **Access token in `localStorage`.** The API only accepts bearer tokens (no cookie session, no refresh
  token), and moving to an httpOnly cookie would need backend and CSRF changes. The token survives a
  reload and is shared by tabs, but any script running in the page could read it, so script injection is
  prevented in layers:
  - the Content Security Policy below allows scripts only from the app's own files;
  - Markdown is rendered with `react-markdown` without raw HTML (`skipHtml`) and sanitised with
    `rehype-sanitize`; search snippets are parsed into plain text and `<mark>`;
  - nothing uses `dangerouslySetInnerHTML` or `innerHTML`.

  The token expires after one hour. A tab remembers which user it signed in as and refuses to send a token
  that another tab replaced with a different account's (or removed); it then asks to reload.
- **Security headers.** nginx (`frontend/nginx.conf`, headers in `frontend/security-headers.conf`) sends a
  Content Security Policy (`default-src 'self'`, `script-src 'self'`, `connect-src 'self'`,
  `object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'`), `X-Content-Type-Options: nosniff`
  and `Referrer-Policy: strict-origin-when-cross-origin`. Two choices are deliberate:
  - `style-src` allows `'unsafe-inline'`, because CodeMirror and Radix (scroll lock) insert `<style>`
    elements at runtime;
  - `img-src` is `'self' blob: data:`, so images from other sites are not loaded in pages (no tracking
    pixels); attachments are shown through `blob:` URLs, or on shared pages from the link's
    same-origin public URL.

  The image runs nginx as a non-root user on port 8080, compresses text responses with gzip, caches
  hashed assets for a year and revalidates `index.html` on every load. CI starts the built image and
  checks the user and the headers.
- **Pure logic is unit tested.** Tree building, move validation and drop projection (`pages/lib/tree.ts`),
  the autosave state machine (`editor/lib/autosave.ts`), search snippet parsing and Markdown formatting
  commands have no React in them.
- **Autosave with optimistic locking.** Edits are sent 1.5 s after the last change with `base_revision`.
  Only one request is in flight; newer edits go right after it. A `409` stops autosaving and offers
  "Reload latest", "Overwrite with mine" or copying the text first.
- **Design tokens.** All colors live in `app/styles/tokens.css` and are mapped into the Tailwind theme;
  Tailwind's default palette is switched off, so no other colors can be used.

### PDF export

A page is rendered on the server, so the PDF is the same whichever browser asks for it. The pipeline:

1. **Markdown to HTML** (`app/pdf/markdown.py`): markdown-it-py with the GFM-like preset, footnotes and task
   lists, so the output matches the web preview. Raw HTML in a page is printed as text, never interpreted.
2. **Sanitising:** the HTML passes an allowlist (`nh3`) of tags and attributes once more. Links allow only
   `http`, `https` and `mailto`; styles are limited to table column alignment.
3. **Code highlighting:** Pygments writes CSS classes, not inline styles; the colour rules come from the
   same module and are printed with the page.
4. **Layout** (`app/pdf/templates/print.css`, `document.html`): WeasyPrint prints the HTML with an A4 page
   and 22/20/24 mm margins. The footer shows the page title on the left and "n / total" on the right. The
   first sheet of each page has its title and a line with the project name (members only) and the update
   date. Subpages start on a new sheet, in tree order.
5. **Images:** only images attached to the exported pages are included. WeasyPrint loads them through
   `AttachmentOnlyFetcher`, which reads them from storage and refuses every other address (other sites,
   `file:`, data URLs, internal hosts, other attachments). A refused image is left out of the PDF, so
   exporting cannot make the server send requests or read files.

**Fonts.** The stylesheet uses DejaVu Serif (body), DejaVu Sans (headings, footer) and DejaVu Sans Mono
(code). The Docker image and CI install `fonts-dejavu-core`; no font is downloaded at render time.

**Limits**
- At most 100 pages per PDF (`MAX_EXPORT_PAGES`); a larger tree is exported in parts.
- 10 PDF exports per minute per user, or per client IP on share links (`PDF_EXPORTS_PER_MINUTE`).
- A PDF is rendered within the request, so a large tree takes a few seconds.
- Mermaid diagrams and other fenced diagrams print as their source code.
- Attachment links print as plain text (the file itself is only reachable in the app).
- Images from other sites are left out, as described above.
- DejaVu covers Latin, Cyrillic and Greek. Chinese, Japanese, Korean and most emoji need another font,
  which is not installed, so they may print as boxes.
- Footnote ids are prefixed per page, so several pages in one PDF do not clash.

## Getting started

Requirements: Docker, [uv](https://docs.astral.sh/uv/) and a free LocalStack account.

### 1. Configure the environment

```bash
cd backend
cp .env.dev.example .env.dev
```

S3 runs locally on the `localstack/localstack-pro` image, which needs an auth token:

1. Sign in at [app.localstack.cloud](https://app.localstack.cloud).
2. Open **Auth Tokens** and copy your **Developer Auth Token**.
3. Paste it into `backend/.env.dev` as `LOCALSTACK_AUTH_TOKEN=...`.

`.env.dev` is git-ignored, so the token never ends up in the repository.

The AI assistant is optional. To turn it on, create a key at
[aistudio.google.com/apikey](https://aistudio.google.com/apikey) and set `LLM_API_KEY` and `LLM_MODEL` in
`backend/.env.dev` (see the comments there), then restart the API.

### 2. Run the API on the host

```bash
make install     # create .venv and install dependencies
make dev         # start PostgreSQL, LocalStack and Mailpit in Docker
make migrate     # apply migrations
make seed        # optional: demo users "demo" and "alex" (demo@example.com, alex@example.com, verified;
                 # password "demo-password") and the "Demo samples" project (see docs/demo.md)
uv run uvicorn app.main:create_app --factory --reload
```

### 3. Run the web app

Requirements: Node.js 22.

```bash
cd frontend
npm install
npm run dev      # http://localhost:5173, /api is proxied to http://localhost:8000
```

### Or run the whole stack in Docker

```bash
make up          # db, localstack, mailpit, api and frontend; migrations run on api start
make down        # stop the stack
```

The web app is served at `http://localhost:8080` (non-root nginx serves the build and proxies `/api`), the API at
`http://localhost:8000`, with interactive docs at `http://localhost:8000/docs`.

### Sign in with Google

1. In the [Google Cloud console](https://console.cloud.google.com/apis/credentials), create an OAuth client of
   type "Web application" (the consent screen needs the scopes `openid`, `email` and `profile`; while it is in
   "Testing", add your Google account as a test user).
2. Add these authorized redirect URIs, exactly:
   - `http://localhost:8080/api/v1/auth/google/callback` (Docker Compose)
   - `http://localhost:5173/api/v1/auth/google/callback` (API on the host, web app on the Vite dev server)
3. Put the client id and secret into `backend/.env.dev` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` and
   restart the API. The redirect URI is `FRONTEND_BASE_URL` + `/api/v1/auth/google/callback` unless
   `GOOGLE_REDIRECT_URI` says otherwise; in production use your HTTPS address.

### Emails in development

[Mailpit](https://mailpit.axllent.org/) catches every email the app sends (SMTP on port 1025): open
`http://localhost:8025` to read verification and password reset emails and click their links. Links point to
`FRONTEND_BASE_URL`: `http://localhost:5173` when the API runs on the host, `http://localhost:8080` in Docker
Compose. In production set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_SECURITY`
(`starttls` or `ssl`) and `EMAIL_FROM` for your mail provider.

### Demo data

`make seed` adds the users `demo` and `alex` and a **Demo samples** project with a sample page for every
feature: Markdown syntax, a 60 000-character page, a conflict, attachments, an import tree, the trash and
AI inputs. Running it again changes nothing. The pages and a step-by-step demo are in
[docs/demo.md](docs/demo.md).

### Logs and monitoring

Every request is logged as one line with a `request_id` (also returned in the `X-Request-ID` header), its
path without the query string, status, duration, user and database totals. With `LOG_SQL=true` every SQL
statement it ran is logged with the same `request_id`, placeholders only. Docker Compose writes JSON with
SQL logging on; on the host the default is readable text. `GET /api/v1/health` pings the database. Fields,
settings, what is never logged, and the demo commands are in [docs/monitoring.md](docs/monitoring.md).

## Development

```bash
make lint      # ruff + mypy --strict
make format    # auto-fix and format
make test      # pytest (integration tests need PostgreSQL running)
make openapi   # export the OpenAPI schema to frontend/openapi.json
```

In `frontend/`:

```bash
npm run dev        # development server with hot reload
npm run lint       # ESLint + Prettier check
npm run format     # format with Prettier
npm run typecheck  # tsc (strict)
npm test           # Vitest + Testing Library
npm run build      # production build into dist/
npm run gen:api    # regenerate src/api/schema.ts from openapi.json
```

After changing the API, run `make openapi` in `backend/` and `npm run gen:api` in `frontend/`.

## API

All business endpoints live under `/api/v1` and require `Authorization: Bearer <token>`, except the
`/api/v1/public/...` endpoints of share links, which need only the link's token.

| Method | Path | Description | Access |
| --- | --- | --- | --- |
| `GET` | `/health` | Liveness check (used by the container health check) | public |
| `GET` | `/api/v1/health` | App status and a database ping with its latency; `503` with `database: down` | public |
| `POST` | `/api/v1/auth/register` | Register a user (`login`, `email`, `password`, `repeat_password`, optional `invitation_token`) and email a verification link | public |
| `POST` | `/api/v1/auth/login` | Sign in with the login or the email; returns the token and the login | public |
| `GET` | `/api/v1/auth/me` | The signed-in account: login, email, whether it is verified, whether it has a password | authenticated |
| `GET` | `/api/v1/auth/google/start?redirect=/path` | Redirect to Google (state, nonce and PKCE verifier in a signed cookie) | public |
| `GET` | `/api/v1/auth/google/callback` | Google's redirect back; continues to the web app with a one-time code, or to `/login?google_error=…` | public |
| `POST` | `/api/v1/auth/google/exchange` | Trade the one-time code (`code`) for an access token; works once, for 60 s, in the same browser | public |
| `POST` | `/api/v1/auth/verify-email` | Confirm the email with the token from the link | public |
| `POST` | `/api/v1/auth/verify-email/resend` | Send a new verification link (3 per 15 minutes) | authenticated |
| `PUT` | `/api/v1/auth/me/email` | Add or change the email (`email`, current `password`); it needs verifying again | authenticated |
| `POST` | `/api/v1/auth/password/forgot` | Email a reset link if an account uses the address; always `202` with the same answer (3 per 15 minutes per address) | public |
| `POST` | `/api/v1/auth/password/reset` | Set a new password with the token from the link; signs out every session | public |
| `POST` | `/api/v1/projects` | Create a project | authenticated |
| `GET` | `/api/v1/projects` | List projects available to the user | authenticated |
| `GET` | `/api/v1/projects/{project_id}` | Project details | member |
| `PUT` | `/api/v1/projects/{project_id}` | Update name and description | member |
| `DELETE` | `/api/v1/projects/{project_id}` | Delete the project | owner |
| `GET` | `/api/v1/projects/{project_id}/members` | Members with their roles, the owner first | member |
| `POST` | `/api/v1/projects/{project_id}/members` | Add a member by login | owner |
| `DELETE` | `/api/v1/projects/{project_id}/members/{login}` | Remove a participant (owner) or leave the project (own login); the owner cannot be removed | member |
| `POST` | `/api/v1/projects/{project_id}/invitations` | Add by `email`: a verified account joins at once (`outcome: "added"`), any other address gets an invitation link (`"invited"`); inviting again renews the pending invitation | owner, verified |
| `GET` | `/api/v1/projects/{project_id}/invitations` | Pending invitations (expired ones flagged), newest first | owner |
| `POST` | `/api/v1/projects/{project_id}/invitations/{invitation_id}/resend` | Email a new link valid for 7 more days; the old link stops working | owner, verified |
| `DELETE` | `/api/v1/projects/{project_id}/invitations/{invitation_id}` | Revoke a pending invitation | owner |
| `GET` | `/api/v1/invitations/{token}` | Project name, inviter and invited address behind a link | public |
| `POST` | `/api/v1/invitations/{token}/accept` | Join the project; the signed-in account's email must be the invited address | authenticated |
| `POST` | `/api/v1/projects/{project_id}/pages` | Create a page (`title`, optional `parent_id`) | member |
| `GET` | `/api/v1/projects/{project_id}/pages` | Flat list of pages without content, ordered by parent and position | member |
| `GET` | `/api/v1/projects/{project_id}/pages?q=...&limit=20` | Full-text search, best match first, with `snippet` (`limit` ≤ 100) | member |
| `GET` | `/api/v1/projects/{project_id}/trash` | Trashed pages whose parent is not trashed | member |
| `GET` | `/api/v1/pages/{page_id}` | Page with `content_md` and `revision` | member |
| `PATCH` | `/api/v1/pages/{page_id}` | Edit `title` / `content_md` with `base_revision`; `409` on a stale revision | member |
| `GET` | `/api/v1/pages/{page_id}/export` | Download the page as a `.md` file named after its title | member |
| `POST` | `/api/v1/projects/{project_id}/pages/import` | Create a page from a UTF-8 `.md` file (multipart `file`, optional `parent_id`) | member |
| `PATCH` | `/api/v1/pages/{page_id}/move` | Move to `parent_id` (or `null` for root) at `position` | member |
| `DELETE` | `/api/v1/pages/{page_id}` | Move the page and its subpages to the trash | member |
| `POST` | `/api/v1/pages/{page_id}/restore` | Restore from the trash (to the root if the parent is still trashed) | member |
| `DELETE` | `/api/v1/pages/{page_id}/permanent` | Delete a trashed page and its subpages for good (with their files) | member |
| `POST` | `/api/v1/pages/{page_id}/versions` | Save the current state as a version (`base_revision`) | member |
| `GET` | `/api/v1/pages/{page_id}/versions?limit=50&offset=0` | Versions without content, newest first, with author login | member |
| `GET` | `/api/v1/pages/{page_id}/versions/{version_id}` | Version with title and content | member |
| `POST` | `/api/v1/pages/{page_id}/versions/{version_id}/restore` | Apply a version as a new revision (`base_revision`) | member |
| `POST` | `/api/v1/pages/{page_id}/attachments` | Upload a file (multipart `file`): PNG, JPEG, GIF, WebP, PDF, TXT, MD | member |
| `GET` | `/api/v1/pages/{page_id}/attachments` | Files attached to the page | member |
| `GET` | `/api/v1/attachments/{attachment_id}` | Download the file | member |
| `DELETE` | `/api/v1/attachments/{attachment_id}` | Delete the file | member |
| `POST` | `/api/v1/pages/{page_id}/shares` | Create a read-only link (`include_subpages`, optional `expires_at`); the response holds the `token`, shown only once | member |
| `GET` | `/api/v1/pages/{page_id}/shares` | Links that still work (not revoked, not expired), newest first, with the creator's login | member |
| `DELETE` | `/api/v1/pages/{page_id}/shares/{share_link_id}` | Revoke a link | member |
| `GET` | `/api/v1/public/shares/{token}` | The shared page (title, Markdown, `updated_at`) and the tree of shared pages | link |
| `GET` | `/api/v1/public/shares/{token}/pages/{page_id}` | A subpage, when the link includes subpages | link |
| `GET` | `/api/v1/public/shares/{token}/attachments/{attachment_id}` | A file attached to one of the shared pages | link |
| `GET` | `/api/v1/pages/{page_id}/export.pdf?include_subpages=false` | The page (and its subpages) as a PDF; 10 per minute | member |
| `GET` | `/api/v1/public/shares/{token}/export.pdf?page_id=&include_subpages=` | A shared page as a PDF, without the project name | link |
| `GET` | `/api/v1/features` | Optional features the server has configured (`{"ai": true}`) | public |
| `POST` | `/api/v1/pages/{page_id}/ai` | Run an AI action (`action`, `text`, `instruction`, `options`); the answer streams as server-sent events; `503` when AI is not configured | member |

Errors use the standard FastAPI format: `{"detail": "..."}`. A revision conflict also includes
`current_revision`, so the client can reload the page and retry.

Search snippets are fragments of user-written Markdown with matches wrapped in `**`. They are not escaped,
so a client must never render them as HTML; the web app splits the markers into plain text and `<mark>`
elements.
