"""Project-level access checks.

Everything inside a project (pages, attachments, ...) inherits its permissions from
project membership, so every service calls these checks instead of querying roles itself.
"""

from dataclasses import dataclass

from app.core.exceptions import NotFoundError, PermissionDeniedError
from app.models.project import Project, ProjectRole
from app.models.user import User
from app.repositories.project import ProjectRepository


def require_verified_email(user: User | None) -> User:
    """Adding people to a project needs a verified address, so invitations come from a known sender."""
    if user is None or user.email_verified_at is None:
        raise PermissionDeniedError("Verify your email address before adding members")
    return user


@dataclass(frozen=True, slots=True)
class ProjectAccess:
    project: Project
    role: ProjectRole


class ProjectPermissions:
    def __init__(self, projects: ProjectRepository) -> None:
        self._projects = projects

    def require_member(self, *, project_id: int, user_id: int) -> ProjectAccess:
        """Allow any project member (owner or participant)."""
        project = self._get_project(project_id)
        role = self._projects.get_member_role(project_id=project_id, user_id=user_id)
        if role is None:
            raise PermissionDeniedError("User has no access to this project")
        return ProjectAccess(project=project, role=role)

    def require_owner(self, *, project_id: int, user_id: int, action: str) -> ProjectAccess:
        """Allow only the project owner; ``action`` completes the message "Only the project owner can ..."."""
        project = self._get_project(project_id)
        role = self._projects.get_member_role(project_id=project_id, user_id=user_id)
        if role != ProjectRole.OWNER:
            raise PermissionDeniedError(f"Only the project owner can {action}")
        return ProjectAccess(project=project, role=role)

    def _get_project(self, project_id: int) -> Project:
        project = self._projects.get(project_id)
        if project is None:
            raise NotFoundError("Project not found")
        return project
