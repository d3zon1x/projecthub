# ProjectHub API

FastAPI backend for ProjectHub. See the [root README](../README.md) for the full overview.

```bash
cp .env.dev.example .env.dev   # then set LOCALSTACK_AUTH_TOKEN (see root README)
make install   # uv sync --all-groups
make dev       # PostgreSQL + LocalStack in Docker
make migrate   # alembic upgrade head
uv run uvicorn app.main:create_app --factory --reload
```
