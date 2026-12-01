.PHONY: help install sync up down test lint format typecheck migrate seed openapi dev local lock

# Prefer uv from PATH; fall back to ~/.local/bin (default install location)
UV ?= $(shell command -v uv 2>/dev/null || echo $(HOME)/.local/bin/uv)
COMPOSE = docker compose --env-file .env.dev

help:
	@echo "Targets (uv-based):"
	@echo "  make install / sync   Create .venv and install deps + project (incl. dev group)"
	@echo "  make lock             Refresh uv.lock from pyproject.toml"
	@echo "  make up               Build and start db + localstack + mailpit + api + frontend (Docker Compose)"
	@echo "  make down             Stop Docker Compose stack"
	@echo "  make dev / local      DB + LocalStack + Mailpit in Docker; run the API on the host"
	@echo "  make migrate          Apply Alembic migrations (alembic upgrade head)"
	@echo "  make seed             Insert demo users and the "Demo samples" project (safe to rerun)"
	@echo "  make openapi          Export the OpenAPI schema to ../frontend/openapi.json"
	@echo "  make lint             ruff check + format --check + mypy --strict"
	@echo "  make format           Auto-fix and format with ruff"
	@echo "  make typecheck        mypy --strict only"
	@echo "  make test             Run pytest"

install sync:
	$(UV) sync --all-groups

lock:
	$(UV) lock

up:
	$(COMPOSE) up --build -d

down:
	$(COMPOSE) down

lint:
	$(UV) run ruff check src tests
	$(UV) run ruff format --check src tests
	$(UV) run mypy --strict src tests

format:
	$(UV) run ruff check --fix src tests
	$(UV) run ruff format src tests

typecheck:
	$(UV) run mypy --strict src tests

test:
	$(UV) run pytest

migrate:
	$(UV) run alembic upgrade head

seed:
	$(UV) run python -m app.commands.seed

openapi:
	$(UV) run python -m app.commands.export_openapi ../frontend/openapi.json

# DB + LocalStack + Mailpit in Docker
dev:
	$(COMPOSE) up -d db localstack mailpit

local: dev
