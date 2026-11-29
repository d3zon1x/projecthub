"""Page-tree changes that race each other must leave a consistent tree (see the per-project tree lock)."""

import threading
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import pytest
from fastapi.testclient import TestClient
from httpx import Response
from sqlalchemy import Engine, text
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.database import DatabaseManager
from app.repositories.page import PageRepository
from tests.integration.helpers import MAX_DB_ID, RegisteredUser, create_page

pytestmark = pytest.mark.integration

ROUNDS = 10


def _run_together(*requests: Callable[[], Response]) -> list[Response]:
    """Start all requests at the same moment from separate threads."""
    barrier = threading.Barrier(len(requests))

    def run(request: Callable[[], Response]) -> Response:
        barrier.wait()
        return request()

    with ThreadPoolExecutor(len(requests)) as pool:
        return list(pool.map(run, requests))


def _pages(engine: Engine, project_id: int) -> list[dict[str, Any]]:
    with engine.connect() as connection:
        rows = connection.execute(
            text("SELECT id, parent_id, position, deleted_at FROM pages WHERE project_id = :project_id"),
            {"project_id": project_id},
        )
        return [dict(row._mapping) for row in rows]


def _move(client: TestClient, user: RegisteredUser, page_id: int, parent_id: int) -> Callable[[], Response]:
    return lambda: client.patch(
        f"/api/v1/pages/{page_id}/move",
        headers=user.headers,
        json={"parent_id": parent_id, "position": 0},
    )


def _trash(client: TestClient, user: RegisteredUser, page_id: int) -> Callable[[], Response]:
    return lambda: client.delete(f"/api/v1/pages/{page_id}", headers=user.headers)


def _create_child(client: TestClient, user: RegisteredUser, project_id: int, parent_id: int) -> Callable[[], Response]:
    return lambda: client.post(
        f"/api/v1/projects/{project_id}/pages",
        headers=user.headers,
        json={"title": "Child", "parent_id": parent_id},
    )


def test_opposite_moves_never_create_a_cycle(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
    database: Engine,
) -> None:
    for _ in range(ROUNDS):
        first = create_page(client, owner, project_id, "First")["id"]
        second = create_page(client, owner, project_id, "Second")["id"]

        responses = _run_together(_move(client, owner, first, second), _move(client, owner, second, first))

        assert sorted(response.status_code for response in responses) == [200, 400]

    parents = {page["id"]: page["parent_id"] for page in _pages(database, project_id)}
    for page_id in parents:
        ancestor, steps = parents[page_id], 0
        while ancestor is not None:
            ancestor, steps = parents[ancestor], steps + 1
            assert steps <= len(parents), f"page {page_id} is part of a parent cycle"


def test_trashing_a_parent_while_adding_a_child_leaves_no_orphans(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
    database: Engine,
) -> None:
    for _ in range(ROUNDS):
        parent = create_page(client, owner, project_id, "Parent")["id"]
        _run_together(_trash(client, owner, parent), _create_child(client, owner, project_id, parent))

    pages = {page["id"]: page for page in _pages(database, project_id)}
    orphans = [
        page["id"]
        for page in pages.values()
        if page["deleted_at"] is None and page["parent_id"] is not None and pages[page["parent_id"]]["deleted_at"]
    ]
    assert orphans == []


def test_concurrent_creates_get_distinct_positions(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
    database: Engine,
) -> None:
    create = lambda: client.post(  # noqa: E731
        f"/api/v1/projects/{project_id}/pages",
        headers=owner.headers,
        json={"title": "Page"},
    )

    responses = _run_together(*[create] * 8)

    assert [response.status_code for response in responses] == [201] * 8
    assert sorted(page["position"] for page in _pages(database, project_id)) == list(range(8))


def test_subtree_query_terminates_on_a_parent_cycle(
    client: TestClient,
    owner: RegisteredUser,
    project_id: int,
    database: Engine,
) -> None:
    first = create_page(client, owner, project_id, "First")["id"]
    second = create_page(client, owner, project_id, "Second", parent_id=first)["id"]
    close_cycle = text("UPDATE pages SET parent_id = :second WHERE id = :first")
    with database.begin() as connection:
        connection.execute(close_cycle, {"first": first, "second": second})

    with Session(database) as session:
        session.execute(text("SET LOCAL statement_timeout = '2s'"))
        assert PageRepository(session).is_in_subtree(root_id=first, page_id=MAX_DB_ID) is False


def test_database_sessions_have_a_statement_timeout(test_settings: Settings) -> None:
    db_manager = DatabaseManager.from_settings(test_settings)
    try:
        with db_manager.engine.connect() as connection:
            timeout_ms = connection.scalar(text("SELECT setting FROM pg_settings WHERE name = 'statement_timeout'"))
    finally:
        db_manager.close()

    assert timeout_ms == str(test_settings.database_statement_timeout_ms)
