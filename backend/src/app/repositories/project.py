from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.database import add_unless_duplicate
from app.models.project import Project, ProjectMember, ProjectRole
from app.models.user import User


class ProjectRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def get(self, project_id: int) -> Project | None:
        return self._session.get(Project, project_id)

    def get_member_role(self, *, project_id: int, user_id: int) -> ProjectRole | None:
        stmt = select(ProjectMember.role).where(
            ProjectMember.project_id == project_id,
            ProjectMember.user_id == user_id,
        )
        return self._session.scalar(stmt)

    def list_members(self, project_id: int) -> list[tuple[str, ProjectRole]]:
        """Logins and roles of the project's members: the owner first, then participants by login."""
        stmt = (
            select(User.login, ProjectMember.role)
            .join(ProjectMember, ProjectMember.user_id == User.id)
            .where(ProjectMember.project_id == project_id)
            .order_by(ProjectMember.role != ProjectRole.OWNER, User.login)
        )
        return [(login, role) for login, role in self._session.execute(stmt)]

    def list_for_user(self, user_id: int) -> list[tuple[Project, ProjectRole]]:
        stmt = (
            select(Project, ProjectMember.role)
            .join(ProjectMember, ProjectMember.project_id == Project.id)
            .where(ProjectMember.user_id == user_id)
            .order_by(Project.created_at.desc())
        )
        return [(project, role) for project, role in self._session.execute(stmt)]

    def create(self, *, name: str, description: str, owner_id: int) -> Project:
        project = Project(name=name, description=description, owner_id=owner_id)
        self._session.add(project)
        self._session.flush()
        self._session.refresh(project)
        return project

    def update(self, project: Project, *, name: str, description: str) -> Project:
        project.name = name
        project.description = description
        self._session.flush()
        self._session.refresh(project)
        return project

    def delete(self, project: Project) -> None:
        self._session.delete(project)
        self._session.flush()

    def add_member(self, *, project_id: int, user_id: int, role: ProjectRole) -> ProjectMember | None:
        """Insert a membership; returns ``None`` when the user is already a member."""
        member = ProjectMember(project_id=project_id, user_id=user_id, role=role)
        if not add_unless_duplicate(self._session, member):
            return None
        return member

    def remove_member(self, *, project_id: int, user_id: int) -> None:
        stmt = delete(ProjectMember).where(ProjectMember.project_id == project_id, ProjectMember.user_id == user_id)
        self._session.execute(stmt)
