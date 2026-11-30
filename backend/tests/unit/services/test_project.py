from unittest.mock import MagicMock

import pytest

from app.core.exceptions import ConflictError, NotFoundError, PermissionDeniedError
from app.models.project import Project, ProjectMember, ProjectRole
from app.models.user import User
from app.services.permissions import ProjectPermissions
from app.services.project import ProjectService
from tests.unit.constants import OUTSIDER_ID, OWNER_ID, PARTICIPANT_ID, PROJECT_ID


@pytest.fixture
def service(
    session: MagicMock,
    projects: MagicMock,
    users: MagicMock,
    attachments: MagicMock,
    storage: MagicMock,
) -> ProjectService:
    return ProjectService(
        session=session,
        projects=projects,
        users=users,
        permissions=ProjectPermissions(projects),
        attachments=attachments,
        storage=storage,
    )


def test_create_makes_creator_the_owner(
    service: ProjectService,
    projects: MagicMock,
    session: MagicMock,
    project: Project,
) -> None:
    projects.create.return_value = project

    access = service.create(user_id=OWNER_ID, name="Alpha", description="")

    projects.add_member.assert_called_once_with(project_id=PROJECT_ID, user_id=OWNER_ID, role=ProjectRole.OWNER)
    session.commit.assert_called_once_with()
    assert access.project is project
    assert access.role is ProjectRole.OWNER


def test_list_for_user_returns_project_with_role(
    service: ProjectService,
    projects: MagicMock,
    project: Project,
) -> None:
    projects.list_for_user.return_value = [(project, ProjectRole.PARTICIPANT)]

    [access] = service.list_for_user(PARTICIPANT_ID)

    assert access.project is project
    assert access.role is ProjectRole.PARTICIPANT


def test_update_is_allowed_for_participant(
    service: ProjectService,
    projects: MagicMock,
    session: MagicMock,
    project: Project,
) -> None:
    projects.update.return_value = project

    access = service.update(project_id=PROJECT_ID, user_id=PARTICIPANT_ID, name="Beta", description="New")

    projects.update.assert_called_once_with(project, name="Beta", description="New")
    session.commit.assert_called_once_with()
    assert access.role is ProjectRole.PARTICIPANT


def test_update_rejects_outsider(service: ProjectService, projects: MagicMock, session: MagicMock) -> None:
    with pytest.raises(PermissionDeniedError):
        service.update(project_id=PROJECT_ID, user_id=OUTSIDER_ID, name="Beta", description="")

    projects.update.assert_not_called()
    session.commit.assert_not_called()


def test_delete_rejects_participant(service: ProjectService, projects: MagicMock) -> None:
    with pytest.raises(PermissionDeniedError, match="Only the project owner can delete the project"):
        service.delete(project_id=PROJECT_ID, user_id=PARTICIPANT_ID)

    projects.delete.assert_not_called()


def test_delete_by_owner_removes_project(
    service: ProjectService,
    projects: MagicMock,
    session: MagicMock,
    project: Project,
) -> None:
    service.delete(project_id=PROJECT_ID, user_id=OWNER_ID)

    projects.delete.assert_called_once_with(project)
    session.commit.assert_called_once_with()


def test_delete_removes_attachment_files_after_commit(
    service: ProjectService,
    attachments: MagicMock,
    events: list[str],
) -> None:
    attachments.storage_keys_for_project.return_value = ["a", "b"]

    service.delete(project_id=PROJECT_ID, user_id=OWNER_ID)

    attachments.storage_keys_for_project.assert_called_once_with(PROJECT_ID)
    assert events == ["commit", "delete a", "delete b"]


def test_list_members_is_allowed_for_participant(service: ProjectService, projects: MagicMock) -> None:
    projects.list_members.return_value = [("alice", ProjectRole.OWNER), ("bob", ProjectRole.PARTICIPANT)]

    members = service.list_members(project_id=PROJECT_ID, user_id=PARTICIPANT_ID)

    assert members == [("alice", ProjectRole.OWNER), ("bob", ProjectRole.PARTICIPANT)]
    projects.list_members.assert_called_once_with(PROJECT_ID)


def test_list_members_rejects_outsider(service: ProjectService, projects: MagicMock) -> None:
    with pytest.raises(PermissionDeniedError):
        service.list_members(project_id=PROJECT_ID, user_id=OUTSIDER_ID)

    projects.list_members.assert_not_called()


def test_add_member_rejects_participant(service: ProjectService, users: MagicMock) -> None:
    with pytest.raises(PermissionDeniedError, match="Only the project owner can add members"):
        service.add_member(project_id=PROJECT_ID, user_id=PARTICIPANT_ID, login="bob")

    users.get_by_login.assert_not_called()


def test_add_member_rejects_unknown_login(service: ProjectService, users: MagicMock) -> None:
    users.get_by_login.return_value = None

    with pytest.raises(NotFoundError, match="Target user not found"):
        service.add_member(project_id=PROJECT_ID, user_id=OWNER_ID, login="ghost")


def test_add_member_rejects_existing_member(service: ProjectService, users: MagicMock, projects: MagicMock) -> None:
    users.get_by_login.return_value = User(id=PARTICIPANT_ID, login="bob", password_hash="hash")

    with pytest.raises(ConflictError, match="User is already a member of the project"):
        service.add_member(project_id=PROJECT_ID, user_id=OWNER_ID, login="bob")

    projects.add_member.assert_not_called()


def test_add_member_adds_participant(
    service: ProjectService,
    users: MagicMock,
    projects: MagicMock,
    session: MagicMock,
) -> None:
    users.get_by_login.return_value = User(id=OUTSIDER_ID, login="carol", password_hash="hash")
    projects.add_member.return_value = ProjectMember(
        project_id=PROJECT_ID,
        user_id=OUTSIDER_ID,
        role=ProjectRole.PARTICIPANT,
    )

    member = service.add_member(project_id=PROJECT_ID, user_id=OWNER_ID, login="carol")

    projects.add_member.assert_called_once_with(
        project_id=PROJECT_ID,
        user_id=OUTSIDER_ID,
        role=ProjectRole.PARTICIPANT,
    )
    session.commit.assert_called_once_with()
    assert member is projects.add_member.return_value


def test_add_member_losing_a_race_reports_conflict(
    service: ProjectService,
    users: MagicMock,
    projects: MagicMock,
    session: MagicMock,
) -> None:
    users.get_by_login.return_value = User(id=OUTSIDER_ID, login="carol", password_hash="hash")
    projects.add_member.return_value = None

    with pytest.raises(ConflictError, match="User is already a member of the project"):
        service.add_member(project_id=PROJECT_ID, user_id=OWNER_ID, login="carol")

    session.commit.assert_not_called()


SECOND_PARTICIPANT_ID = 4


@pytest.fixture
def members(projects: MagicMock, users: MagicMock) -> dict[str, int]:
    """Logins of the sample project's members (plus one registered non-member) mapped to user ids."""
    ids = {"olivia": OWNER_ID, "pat": PARTICIPANT_ID, "sam": SECOND_PARTICIPANT_ID, "outsider": OUTSIDER_ID}
    roles = {
        OWNER_ID: ProjectRole.OWNER,
        PARTICIPANT_ID: ProjectRole.PARTICIPANT,
        SECOND_PARTICIPANT_ID: ProjectRole.PARTICIPANT,
    }
    users.get_by_login.side_effect = lambda login: (
        User(id=ids[login], login=login, password_hash="hash") if login in ids else None
    )
    projects.get_member_role.side_effect = lambda *, project_id, user_id: roles.get(user_id)
    return ids


@pytest.mark.parametrize(
    ("caller_id", "login"),
    [(OWNER_ID, "pat"), (PARTICIPANT_ID, "pat")],
    ids=["owner-removes-participant", "participant-leaves"],
)
def test_remove_member_is_allowed(
    service: ProjectService,
    projects: MagicMock,
    session: MagicMock,
    members: dict[str, int],
    caller_id: int,
    login: str,
) -> None:
    service.remove_member(project_id=PROJECT_ID, user_id=caller_id, login=login)

    projects.remove_member.assert_called_once_with(project_id=PROJECT_ID, user_id=members[login])
    session.commit.assert_called_once_with()


@pytest.mark.parametrize(
    ("caller_id", "login", "error", "message"),
    [
        (PARTICIPANT_ID, "sam", PermissionDeniedError, "Only the project owner can remove other members"),
        (OWNER_ID, "olivia", PermissionDeniedError, "The project owner cannot be removed"),
        (PARTICIPANT_ID, "olivia", PermissionDeniedError, "The project owner cannot be removed"),
        (OUTSIDER_ID, "pat", PermissionDeniedError, "User has no access to this project"),
        (OWNER_ID, "outsider", NotFoundError, "Member not found"),
        (OWNER_ID, "nobody", NotFoundError, "Member not found"),
    ],
    ids=[
        "participant-removes-other",
        "owner-removes-self",
        "participant-removes-owner",
        "outsider-caller",
        "login-not-a-member",
        "unknown-login",
    ],
)
def test_remove_member_is_rejected(
    service: ProjectService,
    projects: MagicMock,
    session: MagicMock,
    members: dict[str, int],
    caller_id: int,
    login: str,
    error: type[Exception],
    message: str,
) -> None:
    with pytest.raises(error, match=message):
        service.remove_member(project_id=PROJECT_ID, user_id=caller_id, login=login)

    projects.remove_member.assert_not_called()
    session.commit.assert_not_called()


def test_add_member_requires_a_verified_email(service: ProjectService, users: MagicMock, projects: MagicMock) -> None:
    users.get_by_id.return_value = User(id=OWNER_ID, login="alice", password_hash="hash", email="a@example.com")

    with pytest.raises(PermissionDeniedError, match="Verify your email address"):
        service.add_member(project_id=PROJECT_ID, user_id=OWNER_ID, login="carol")

    projects.add_member.assert_not_called()
