from unittest.mock import MagicMock

import pytest

from app.core.exceptions import NotFoundError, PermissionDeniedError
from app.models.project import Project, ProjectRole
from app.services.permissions import ProjectPermissions
from tests.unit.constants import OUTSIDER_ID, OWNER_ID, PARTICIPANT_ID, PROJECT_ID


@pytest.fixture
def permissions(projects: MagicMock) -> ProjectPermissions:
    return ProjectPermissions(projects)


def test_require_member_raises_not_found_for_missing_project(permissions: ProjectPermissions) -> None:
    with pytest.raises(NotFoundError, match="Project not found"):
        permissions.require_member(project_id=999, user_id=OWNER_ID)


def test_require_member_rejects_outsider(permissions: ProjectPermissions) -> None:
    with pytest.raises(PermissionDeniedError, match="User has no access to this project"):
        permissions.require_member(project_id=PROJECT_ID, user_id=OUTSIDER_ID)


@pytest.mark.parametrize(
    ("user_id", "role"),
    [(OWNER_ID, ProjectRole.OWNER), (PARTICIPANT_ID, ProjectRole.PARTICIPANT)],
)
def test_require_member_returns_access_with_role(
    permissions: ProjectPermissions,
    project: Project,
    user_id: int,
    role: ProjectRole,
) -> None:
    access = permissions.require_member(project_id=PROJECT_ID, user_id=user_id)

    assert access.project is project
    assert access.role is role


@pytest.mark.parametrize("user_id", [PARTICIPANT_ID, OUTSIDER_ID])
def test_require_owner_rejects_non_owners(permissions: ProjectPermissions, user_id: int) -> None:
    with pytest.raises(PermissionDeniedError, match="Only the project owner can rename it"):
        permissions.require_owner(project_id=PROJECT_ID, user_id=user_id, action="rename it")


def test_require_owner_allows_owner(permissions: ProjectPermissions) -> None:
    access = permissions.require_owner(project_id=PROJECT_ID, user_id=OWNER_ID, action="rename it")

    assert access.role is ProjectRole.OWNER
