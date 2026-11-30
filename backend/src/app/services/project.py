from sqlalchemy.orm import Session

from app.core.exceptions import ConflictError, NotFoundError, PermissionDeniedError
from app.models.project import ProjectMember, ProjectRole
from app.repositories.attachment import AttachmentRepository
from app.repositories.project import ProjectRepository
from app.repositories.user import UserRepository
from app.services.permissions import ProjectAccess, ProjectPermissions
from app.storage.base import StorageBackend, delete_objects_quietly


class ProjectService:
    def __init__(
        self,
        *,
        session: Session,
        projects: ProjectRepository,
        users: UserRepository,
        permissions: ProjectPermissions,
        attachments: AttachmentRepository,
        storage: StorageBackend,
    ) -> None:
        self._session = session
        self._projects = projects
        self._users = users
        self._permissions = permissions
        self._attachments = attachments
        self._storage = storage

    def create(self, *, user_id: int, name: str, description: str) -> ProjectAccess:
        project = self._projects.create(name=name, description=description, owner_id=user_id)
        self._projects.add_member(project_id=project.id, user_id=user_id, role=ProjectRole.OWNER)
        self._session.commit()
        return ProjectAccess(project=project, role=ProjectRole.OWNER)

    def list_for_user(self, user_id: int) -> list[ProjectAccess]:
        return [ProjectAccess(project=project, role=role) for project, role in self._projects.list_for_user(user_id)]

    def get(self, *, project_id: int, user_id: int) -> ProjectAccess:
        return self._permissions.require_member(project_id=project_id, user_id=user_id)

    def update(self, *, project_id: int, user_id: int, name: str, description: str) -> ProjectAccess:
        access = self._permissions.require_member(project_id=project_id, user_id=user_id)
        project = self._projects.update(access.project, name=name, description=description)
        self._session.commit()
        return ProjectAccess(project=project, role=access.role)

    def delete(self, *, project_id: int, user_id: int) -> None:
        access = self._permissions.require_owner(
            project_id=project_id,
            user_id=user_id,
            action="delete the project",
        )
        storage_keys = self._attachments.storage_keys_for_project(project_id)
        self._projects.delete(access.project)
        self._session.commit()
        delete_objects_quietly(self._storage, storage_keys)

    def list_members(self, *, project_id: int, user_id: int) -> list[tuple[str, ProjectRole]]:
        self._permissions.require_member(project_id=project_id, user_id=user_id)
        return self._projects.list_members(project_id)

    def add_member(self, *, project_id: int, user_id: int, login: str) -> ProjectMember:
        self._permissions.require_owner(project_id=project_id, user_id=user_id, action="add members")
        inviter = self._users.get_by_id(user_id)
        if inviter is None or inviter.email_verified_at is None:
            raise PermissionDeniedError("Verify your email address before adding members")

        target = self._users.get_by_login(login)
        if target is None:
            raise NotFoundError("Target user not found")

        if self._projects.get_member_role(project_id=project_id, user_id=target.id) is not None:
            raise ConflictError("User is already a member of the project")

        member = self._projects.add_member(project_id=project_id, user_id=target.id, role=ProjectRole.PARTICIPANT)
        if member is None:
            raise ConflictError("User is already a member of the project")
        self._session.commit()
        return member

    def remove_member(self, *, project_id: int, user_id: int, login: str) -> None:
        """Remove a participant. The owner may remove anyone but themselves; a participant may only leave."""
        access = self._permissions.require_member(project_id=project_id, user_id=user_id)

        target = self._users.get_by_login(login)
        target_role = (
            None if target is None else self._projects.get_member_role(project_id=project_id, user_id=target.id)
        )
        if target is None or target_role is None:
            raise NotFoundError("Member not found")
        if target_role == ProjectRole.OWNER:
            raise PermissionDeniedError("The project owner cannot be removed")
        if access.role != ProjectRole.OWNER and target.id != user_id:
            raise PermissionDeniedError("Only the project owner can remove other members")

        self._projects.remove_member(project_id=project_id, user_id=target.id)
        self._session.commit()
