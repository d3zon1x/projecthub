"""Demo data for local development (``make seed``).

The script only inserts rows, and each part is created only when it is missing: the demo users, their
"Team handbook" and "Personal notes" projects, and the "Demo samples" project. Running it again is safe.
"""

from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session

from app.commands import seed_content
from app.commands.seed_content import DemoPage
from app.core.config import get_settings
from app.core.database import DatabaseManager
from app.core.security import hash_password
from app.main import create_storage
from app.models.project import ProjectRole
from app.models.user import User
from app.repositories.attachment import AttachmentRepository
from app.repositories.page import PageRepository
from app.repositories.page_version import PageVersionRepository
from app.repositories.project import ProjectRepository
from app.repositories.user import UserRepository
from app.services.attachment import AttachmentService
from app.services.page import PageService
from app.services.page_history import PageHistory
from app.services.permissions import ProjectPermissions
from app.services.project import ProjectService
from app.storage.base import StorageBackend

DEMO_PASSWORD = "demo-password"
OWNER_LOGIN = "demo"
PARTICIPANT_LOGIN = "alex"
EMAIL_DOMAIN = "example.com"
HANDBOOK_NAME = "Team handbook"
PERSONAL_NOTES_NAME = "Personal notes"


HANDBOOK = [
    DemoPage(
        title="Getting started",
        content_md="""# Getting started

Welcome to the team handbook. Every page here is plain **Markdown**, so it renders the same in the
editor preview and in an exported `.md` file.

## First week

- [x] Get access to the repository
- [ ] Run the project locally
- [ ] Read the architecture overview

> Ask in the project chat if something on this page is out of date.
""",
        children=[
            DemoPage(
                title="Local setup",
                content_md="""# Local setup

Install the dependencies and start the services:

```bash
make install
make dev
make migrate
```

| Service | Port |
| --- | --- |
| API | 8000 |
| PostgreSQL | 5432 |
| Frontend | 5173 |
""",
            ),
            DemoPage(
                title="Architecture",
                content_md="""# Architecture

Requests flow from thin routers to services and then to repositories:

```python
def get_page(page_id: int, current_user: CurrentUser, service: PageServiceDep) -> PageResponse:
    page = service.get(page_id=page_id, user_id=current_user.id)
    return PageResponse.model_validate(page)
```

Services own the transaction; repositories only read and flush.
""",
            ),
        ],
    ),
    DemoPage(
        title="Meeting notes",
        content_md="# Meeting notes\n\nOne subpage per meeting, newest first.\n",
        children=[
            DemoPage(
                title="Kickoff",
                content_md="""# Kickoff

**Decisions**

1. Pages are stored as Markdown.
2. Edits use optimistic locking with `base_revision`.
3. Deleted pages go to the trash first.
""",
            ),
        ],
    ),
    DemoPage(
        title="Roadmap",
        content_md="""# Roadmap

## Now
- Frontend editor with autosave

## Next
- Comments on pages
""",
    ),
]


class DemoSeeder:
    """Creates the demo data through the same services the API uses."""

    def __init__(
        self,
        session: Session,
        storage: StorageBackend,
        *,
        snapshot_interval: timedelta,
        max_file_size_bytes: int,
    ) -> None:
        self._session = session
        self._users = UserRepository(session)
        self._project_rows = ProjectRepository(session)
        permissions = ProjectPermissions(self._project_rows)
        attachments = AttachmentRepository(session)
        self._projects = ProjectService(
            session=session,
            projects=self._project_rows,
            users=self._users,
            permissions=permissions,
            attachments=attachments,
            storage=storage,
        )
        self._pages = PageService(
            session=session,
            pages=PageRepository(session),
            permissions=permissions,
            history=PageHistory(versions=PageVersionRepository(session), snapshot_interval=snapshot_interval),
            attachments=attachments,
            storage=storage,
        )
        self._attachments = AttachmentService(
            session=session,
            pages=self._pages,
            attachments=attachments,
            storage=storage,
            max_file_size_bytes=max_file_size_bytes,
        )

    def run(self) -> list[str]:
        """Create whatever is missing and return the names of the projects it created."""
        owner = self._user(OWNER_LOGIN)
        participant = self._user(PARTICIPANT_LOGIN)
        created = []
        if not self._owns_project(owner, HANDBOOK_NAME):
            self._create_handbook(owner, participant)
            created.append(HANDBOOK_NAME)
        if not self._owns_project(participant, PERSONAL_NOTES_NAME):
            self._projects.create(user_id=participant.id, name=PERSONAL_NOTES_NAME, description="")
            created.append(PERSONAL_NOTES_NAME)
        if not self._owns_project(owner, seed_content.PROJECT_NAME):
            self._create_demo_samples(owner, participant)
            created.append(seed_content.PROJECT_NAME)
        return created

    def _user(self, login: str) -> User:
        """The demo user with this login, created with a verified email if missing."""
        user = self._users.get_by_login(login)
        if user is not None:
            return user
        added = self._users.add(
            login=login,
            password_hash=hash_password(DEMO_PASSWORD),
            email=f"{login}@{EMAIL_DOMAIN}",
            email_verified_at=datetime.now(UTC),
        )
        if not isinstance(added, User):
            raise RuntimeError(f"Cannot create the demo user '{login}': its {added} is taken")
        self._session.commit()
        return added

    def _owns_project(self, user: User, name: str) -> bool:
        return any(
            project.name == name and role == ProjectRole.OWNER
            for project, role in self._project_rows.list_for_user(user.id)
        )

    def _create_pages(
        self, demo_pages: list[DemoPage], *, project_id: int, user_id: int, parent_id: int | None = None
    ) -> None:
        for demo_page in demo_pages:
            page = self._pages.create(
                project_id=project_id,
                user_id=user_id,
                title=demo_page.title,
                parent_id=parent_id,
                content_md=demo_page.content_md,
            )
            self._create_pages(demo_page.children, project_id=project_id, user_id=user_id, parent_id=page.id)

    def _create_handbook(self, owner: User, participant: User) -> None:
        handbook = self._projects.create(
            user_id=owner.id,
            name=HANDBOOK_NAME,
            description="How we build and ship ProjectHub",
        )
        project_id = handbook.project.id
        self._projects.add_member(project_id=project_id, user_id=owner.id, login=participant.login)
        self._create_pages(HANDBOOK, project_id=project_id, user_id=owner.id)

        roadmap = next(
            page
            for page in self._pages.list_for_project(project_id=project_id, user_id=owner.id)
            if page.title == "Roadmap"
        )
        self._pages.update(
            page_id=roadmap.id,
            user_id=participant.id,
            base_revision=roadmap.revision,
            title=None,
            content_md=roadmap.content_md + "- Page templates\n",
        )

    def _create_demo_samples(self, owner: User, participant: User) -> None:
        """Create the project, or remove what was created so far if any step fails, so the next run starts over."""
        project = self._projects.create(
            user_id=owner.id,
            name=seed_content.PROJECT_NAME,
            description=seed_content.PROJECT_DESCRIPTION,
        ).project
        try:
            self._projects.add_member(project_id=project.id, user_id=owner.id, login=participant.login)
            self._create_sample_pages(project.id, owner=owner, participant=participant)
        except Exception:
            self._session.rollback()
            self._projects.delete(project_id=project.id, user_id=owner.id)
            raise

    def _create_sample_pages(self, project_id: int, *, owner: User, participant: User) -> None:
        def create(title: str, content_md: str = "") -> int:
            page = self._pages.create(
                project_id=project_id,
                user_id=owner.id,
                title=title,
                parent_id=None,
                content_md=content_md,
            )
            return page.id

        reference_id = create(seed_content.MARKDOWN_REFERENCE_TITLE)
        create(seed_content.LONG_PAGE_TITLE, seed_content.long_page())
        conflict_id = create(seed_content.CONFLICT_SAMPLE_TITLE, seed_content.CONFLICT_SAMPLE)
        attachments_id = create(seed_content.ATTACHMENTS_TITLE)
        urls = {
            sample.filename: seed_content.attachment_url(
                self._attachments.upload(
                    page_id=attachments_id,
                    user_id=owner.id,
                    filename=sample.filename,
                    content_type=sample.content_type,
                    data=sample.data,
                ).id,
            )
            for sample in seed_content.sample_files()
        }
        self._fill(reference_id, seed_content.markdown_reference(image_url=urls["diagram.png"]), user_id=owner.id)
        self._fill(
            attachments_id,
            seed_content.attachments_page(
                image_url=urls["diagram.png"],
                pdf_url=urls["project-brief.pdf"],
                text_url=urls["meeting-notes.txt"],
            ),
            user_id=owner.id,
        )
        self._create_pages([seed_content.IMPORT_TREE], project_id=project_id, user_id=owner.id)
        trash_id = create(seed_content.TRASH_SAMPLE_TITLE, seed_content.TRASH_SAMPLE)
        self._pages.move_to_trash(page_id=trash_id, user_id=owner.id)
        self._create_pages([seed_content.AI_INPUTS], project_id=project_id, user_id=owner.id)

        conflict = self._pages.get(page_id=conflict_id, user_id=participant.id)
        self._pages.update(
            page_id=conflict_id,
            user_id=participant.id,
            base_revision=conflict.revision,
            title=None,
            content_md=seed_content.CONFLICT_SAMPLE_EDITED,
        )

    def _fill(self, page_id: int, content_md: str, *, user_id: int) -> None:
        """Write the content of a page created empty, without a history version of the empty text."""
        page = self._pages.get(page_id=page_id, user_id=user_id)
        self._pages.save_edit(page, user_id=user_id, base_revision=page.revision, title=None, content_md=content_md)


def seed(
    session: Session,
    storage: StorageBackend,
    *,
    snapshot_interval: timedelta,
    max_file_size_bytes: int,
) -> list[str]:
    """Create the missing demo data; returns the names of the projects created (empty if nothing was missing)."""
    seeder = DemoSeeder(
        session,
        storage,
        snapshot_interval=snapshot_interval,
        max_file_size_bytes=max_file_size_bytes,
    )
    return seeder.run()


def main() -> None:
    settings = get_settings()
    database = DatabaseManager.from_settings(settings)
    try:
        with database.session_factory() as session:
            created = seed(
                session,
                create_storage(settings),
                snapshot_interval=timedelta(seconds=settings.version_snapshot_interval_seconds),
                max_file_size_bytes=settings.max_file_size_bytes,
            )
    finally:
        database.close()

    if created:
        print(f"Created: {', '.join(created)}.")
    else:
        print("Demo data already exists; nothing changed.")
    print(
        f"Sign in as '{OWNER_LOGIN}' or '{PARTICIPANT_LOGIN}' (or {OWNER_LOGIN}@{EMAIL_DOMAIN}) with '{DEMO_PASSWORD}'."
    )


if __name__ == "__main__":
    main()
