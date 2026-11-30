from unittest.mock import MagicMock, create_autospec

import pytest
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.models.project import Project, ProjectRole
from app.repositories.attachment import AttachmentRepository
from app.repositories.project import ProjectRepository
from app.repositories.user import UserRepository
from app.storage.base import StorageBackend
from tests.environment import clear_settings_variables
from tests.unit.constants import OWNER_ID, PARTICIPANT_ID, PROJECT_ID


@pytest.fixture(autouse=True)
def isolated_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    """Variables exported in the developer's shell (e.g. DATABASE_URL) must not change unit test settings."""
    clear_settings_variables(monkeypatch)


@pytest.fixture
def settings() -> Settings:
    return Settings(
        _env_file=None,
        database_url="postgresql+psycopg://unit:unit@localhost:5432/unit-tests-never-connect",
        jwt_secret="test-secret-key-at-least-32-characters-long",
        jwt_expiry_seconds=3600,
        storage_backend="memory",
        email_backend="memory",
    )


@pytest.fixture
def session() -> MagicMock:
    mock_session: MagicMock = create_autospec(Session, instance=True)
    return mock_session


@pytest.fixture
def users() -> MagicMock:
    repository: MagicMock = create_autospec(UserRepository, instance=True)
    return repository


@pytest.fixture
def project() -> Project:
    return Project(id=PROJECT_ID, name="Alpha", description="", owner_id=OWNER_ID)


@pytest.fixture
def projects(project: Project) -> MagicMock:
    """Repository fake holding one project with an owner and a participant."""
    roles = {OWNER_ID: ProjectRole.OWNER, PARTICIPANT_ID: ProjectRole.PARTICIPANT}
    repository: MagicMock = create_autospec(ProjectRepository, instance=True)
    repository.get.side_effect = lambda project_id: project if project_id == PROJECT_ID else None
    repository.get_member_role.side_effect = lambda *, project_id, user_id: (
        roles.get(user_id) if project_id == PROJECT_ID else None
    )
    return repository


@pytest.fixture
def attachments() -> MagicMock:
    repository: MagicMock = create_autospec(AttachmentRepository, instance=True)
    return repository


@pytest.fixture
def storage() -> MagicMock:
    backend: MagicMock = create_autospec(StorageBackend, instance=True)
    return backend


@pytest.fixture
def events(session: MagicMock, storage: MagicMock) -> list[str]:
    """Order of commits and storage deletes, to check that rows are removed before their files."""
    recorded: list[str] = []
    session.commit.side_effect = lambda: recorded.append("commit")
    storage.delete.side_effect = lambda *, key: recorded.append(f"delete {key}")
    return recorded
