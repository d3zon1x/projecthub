# ProjectHub

ProjectHub is a web app for keeping project knowledge in one place. Every project has a tree of Markdown pages that members write and edit right in the browser, with version history and file attachments, a bit like Notion.

> **Status:** early development. Auth, projects and Markdown pages with a page tree, trash, search, version history, file attachments and Markdown import/export are in place; the React frontend is next.

## Features

**Available**
- Registration and login with JWT access tokens (1 hour)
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
- Markdown import and export: a `.md` file becomes a page (title from its first `# ` heading, otherwise
  the file name) and any page can be downloaded as a `.md` file
- Version history: the state before an edit is saved automatically when another member edits or the last
  version is older than `VERSION_SNAPSHOT_INTERVAL_SECONDS` (default 10 minutes); versions can also be saved
  explicitly and restored as a new revision

**Planned**
- React + TypeScript + Tailwind frontend

## Tech stack

| Layer | Technology |
| --- | --- |
| Backend | Python 3.12, FastAPI, Pydantic v2, Uvicorn |
| Database | PostgreSQL 16, SQLAlchemy 2.x, Alembic |
| Auth | JWT, Argon2 (pwdlib) |
| Files | S3 (LocalStack in development), boto3 |
| Tooling | uv, ruff, mypy (strict), pytest |
| Infra | Docker, Docker Compose, GitHub Actions |
| Frontend (planned) | React, TypeScript, Tailwind CSS, Vite |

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
  `NotFoundError`, `ConflictError`), and exception handlers in `main.py` map each one to an
  HTTP status with a `{"detail": "..."}` body.
- **Services own the transaction.** Repositories only read and `flush`; the service calls `commit()`
  once the whole use case has succeeded.
- **Permissions are inherited from project membership.** `services/permissions.py`
  (`require_member`, `require_owner`) is the single place where roles are checked.
- **Storage is injected through a `Protocol`.** Services depend on `StorageBackend`, not on boto3;
  tests and CI use `InMemoryStorage` (`STORAGE_BACKEND=memory`).

```text
backend/
  src/app/
    core/
      config.py         # Settings (pydantic-settings)
      database.py       # SQLAlchemy Base, engine and session factory
      security.py       # Argon2 password hashing, JWT
      exceptions.py     # Domain error hierarchy
      dependencies.py   # Shared FastAPI dependencies: settings, session, storage, current user
      openapi.py        # Error response schema for Swagger
    models/             # user.py, project.py, page.py, page_version.py, attachment.py
    schemas/            # Request/response models: auth, user, project, page, page_version, attachment, health
    repositories/       # Database access only: user, project, page, page_version, attachment
    services/           # auth, project, page, page_history (snapshot rules), page_version, attachment,
                        # file_types (upload rules), markdown (import/export), permissions
    api/                # Routers: auth, projects, pages, markdown, page_versions, attachments, health
    storage/            # base.py (Protocol), s3.py, memory.py
    main.py             # App factory: routers under /api/v1, exception handlers, lifespan
  migrations/           # Alembic migrations (env.py imports app.models)
  tests/
    unit/               # Services, permissions, storage, error mapping (no database)
    integration/        # API tests against PostgreSQL
frontend/               # (planned)
```

A new feature (for example pages) adds one file to each layer, registers its router in `main.py`
and its model in `models/__init__.py`.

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

### 2. Run the API on the host

```bash
make install     # create .venv and install dependencies
make dev         # start PostgreSQL and LocalStack in Docker
make migrate     # apply migrations
make seed        # optional: demo users "demo" and "alex" (password "demo-password") with a shared project
uv run uvicorn app.main:create_app --factory --reload
```

### Or run the whole stack in Docker

```bash
make up          # db, localstack and api; migrations run on api start
make down        # stop the stack
```

The API is served at `http://localhost:8000`, with interactive docs at `http://localhost:8000/docs`.

## Development

```bash
make lint      # ruff + mypy --strict
make format    # auto-fix and format
make test      # pytest (integration tests need PostgreSQL running)
make openapi   # export the OpenAPI schema to frontend/openapi.json
```

## API

All business endpoints live under `/api/v1` and require `Authorization: Bearer <token>`.

| Method | Path | Description | Access |
| --- | --- | --- | --- |
| `GET` | `/health` | Liveness check | public |
| `GET` | `/ready` | Readiness check (database) | public |
| `POST` | `/api/v1/auth/register` | Register a user | public |
| `POST` | `/api/v1/auth/login` | Log in, get an access token | public |
| `POST` | `/api/v1/projects` | Create a project | authenticated |
| `GET` | `/api/v1/projects` | List projects available to the user | authenticated |
| `GET` | `/api/v1/projects/{project_id}` | Project details | member |
| `PUT` | `/api/v1/projects/{project_id}` | Update name and description | member |
| `DELETE` | `/api/v1/projects/{project_id}` | Delete the project | owner |
| `GET` | `/api/v1/projects/{project_id}/members` | Members with their roles, the owner first | member |
| `POST` | `/api/v1/projects/{project_id}/members` | Add a member by login | owner |
| `DELETE` | `/api/v1/projects/{project_id}/members/{login}` | Remove a participant (owner) or leave the project (own login); the owner cannot be removed | member |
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

Errors use the standard FastAPI format: `{"detail": "..."}`. A revision conflict also includes
`current_revision`, so the client can reload the page and retry.

Search snippets are fragments of user-written Markdown with matches wrapped in `**`. They are not escaped,
so a client must sanitize them (for example with DOMPurify) before rendering them as HTML.
