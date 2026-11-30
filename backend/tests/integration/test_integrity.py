from collections.abc import Callable

import pytest
from fastapi.testclient import TestClient
from httpx import Response
from sqlalchemy import Engine, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.repositories.user import UserConflict, UserRepository
from tests.integration.helpers import RegisteredUser, RegisterUser, run_together

pytestmark = pytest.mark.integration


def test_duplicate_login_or_email_keeps_the_rest_of_the_transaction(
    database: Engine,
    owner: RegisteredUser,
) -> None:
    with Session(database) as session:
        users = UserRepository(session)
        users.add(login="kept_user", password_hash="hash", email="kept@example.com")

        assert users.add(login=owner.login, password_hash="hash", email="new@example.com") is UserConflict.LOGIN
        assert users.add(login="new_user", password_hash="hash", email=owner.email.upper()) is UserConflict.EMAIL

        session.commit()
        assert users.get_by_login("kept_user") is not None
        assert users.get_by_login("new_user") is None


def _invite(client: TestClient, owner: RegisteredUser, project_id: int, login: str) -> Callable[[], Response]:
    return lambda: client.post(
        f"/api/v1/projects/{project_id}/members",
        headers=owner.headers,
        json={"login": login},
    )


def test_concurrent_invites_of_the_same_user_return_conflict(
    client: TestClient,
    register_user: RegisterUser,
    owner: RegisteredUser,
    project_id: int,
) -> None:
    for _ in range(5):
        invite = _invite(client, owner, project_id, register_user("invited").login)

        responses = run_together(invite, invite)

        assert sorted(response.status_code for response in responses) == [201, 409]


def test_database_rejects_unknown_project_role(database: Engine, owner: RegisteredUser, project_id: int) -> None:
    with pytest.raises(IntegrityError), database.begin() as connection:
        connection.execute(
            text("UPDATE project_members SET role = 'ADMIN' WHERE project_id = :project_id"),
            {"project_id": project_id},
        )
