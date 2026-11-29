# ProjectHub

ProjectHub is a web app for keeping project knowledge in one place. Every project has a tree of Markdown pages that members write and edit right in the browser, with version history and file attachments, a bit like Notion.

> **Status:** early development. Auth, projects and membership are in place; Markdown pages are next.

## Features

**Available**
- Registration and login with JWT access tokens (1 hour)
- Projects: create, list, view, update, delete
- Project members: the owner adds registered users by login
- Roles: `owner` (full control) and `participant` (read and edit, cannot delete the project or add members)

**Planned**
- Markdown pages with a nested page tree and ordering
- Autosave with optimistic locking (no silent overwrites between members)
- Version history with restore
- Image and file attachments stored in S3
- Full-text search across a project's pages
- Trash with restore for deleted pages
- Import and export of `.md` files
- React + TypeScript + Tailwind frontend

## Tech stack

| Layer | Technology |
| --- | --- |
| Backend | Python 3.12, FastAPI, Pydantic v2, Uvicorn |
| Database | PostgreSQL 16, SQLAlchemy 2.x, Alembic |
| Auth | JWT, bcrypt |
| Files | S3 (LocalStack in development), boto3 |
| Tooling | uv, ruff, mypy (strict), pytest |
| Infra | Docker, Docker Compose, GitHub Actions |
| Frontend (planned) | React, TypeScript, Tailwind CSS, Vite |

## Repository layout

```text
backend/
  src/app/
    api/            # FastAPI routers with request/response schemas
    repositories/   # Database access, permission checks, S3 storage
    config.py       # Settings (pydantic-settings)
    database.py     # Engine and session factory
    errors.py       # Domain exceptions
    models.py       # SQLAlchemy models
    security.py     # Password hashing and JWT
    main.py         # App factory
  migrations/       # Alembic migrations
  tests/            # Unit and PostgreSQL integration tests
frontend/           # (planned)
```

## Getting started

Requirements: Docker and [uv](https://docs.astral.sh/uv/).

```bash
cd backend
cp .env.dev.example .env.dev
make install     # create .venv and install dependencies
make dev         # start PostgreSQL and LocalStack in Docker
make migrate     # apply migrations
uv run uvicorn app.main:create_app --factory --reload
```

Or run everything in Docker:

```bash
cd backend
make up
```

The API is served at `http://localhost:8000`, with interactive docs at `http://localhost:8000/docs`.

## Development

```bash
make lint      # ruff + mypy --strict
make format    # auto-fix and format
make test      # pytest (integration tests need PostgreSQL running)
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
| `POST` | `/api/v1/projects/{project_id}/members` | Add a member by login | owner |

Errors use the standard FastAPI format: `{"detail": "..."}`.
