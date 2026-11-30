"""Demo data for local development (``make seed``).

The script only inserts rows. If the demo owner already exists it does nothing, so running it again is safe.
"""

from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import DatabaseManager
from app.core.security import hash_password
from app.main import create_storage
from app.repositories.attachment import AttachmentRepository
from app.repositories.page import PageRepository
from app.repositories.page_version import PageVersionRepository
from app.repositories.project import ProjectRepository
from app.repositories.user import UserConflict, UserRepository
from app.services.page import PageService
from app.services.page_history import PageHistory
from app.services.permissions import ProjectPermissions
from app.services.project import ProjectService
from app.storage.base import StorageBackend

DEMO_PASSWORD = "demo-password"
OWNER_LOGIN = "demo"
PARTICIPANT_LOGIN = "alex"
EMAIL_DOMAIN = "example.com"


@dataclass(frozen=True, slots=True)
class DemoPage:
    title: str
    content_md: str
    children: list["DemoPage"] = field(default_factory=list)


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


def _create_pages(
    pages: PageService,
    *,
    project_id: int,
    user_id: int,
    demo_pages: list[DemoPage],
    parent_id: int | None = None,
) -> None:
    for demo_page in demo_pages:
        page = pages.create(
            project_id=project_id,
            user_id=user_id,
            title=demo_page.title,
            parent_id=parent_id,
            content_md=demo_page.content_md,
        )
        _create_pages(pages, project_id=project_id, user_id=user_id, demo_pages=demo_page.children, parent_id=page.id)


def seed(session: Session, storage: StorageBackend, *, snapshot_interval: timedelta) -> bool:
    """Insert two demo users (with verified emails) and a shared project with nested pages.

    Returns ``False`` if already seeded.
    """
    users = UserRepository(session)
    if users.get_by_login(OWNER_LOGIN) is not None:
        return False

    password_hash = hash_password(DEMO_PASSWORD)
    verified_at = datetime.now(UTC)
    owner = users.add(
        login=OWNER_LOGIN,
        password_hash=password_hash,
        email=f"{OWNER_LOGIN}@{EMAIL_DOMAIN}",
        email_verified_at=verified_at,
    )
    participant = users.add(
        login=PARTICIPANT_LOGIN,
        password_hash=password_hash,
        email=f"{PARTICIPANT_LOGIN}@{EMAIL_DOMAIN}",
        email_verified_at=verified_at,
    )
    if isinstance(owner, UserConflict) or isinstance(participant, UserConflict):
        session.rollback()
        return False

    projects_repository = ProjectRepository(session)
    permissions = ProjectPermissions(projects_repository)
    attachments = AttachmentRepository(session)
    projects = ProjectService(
        session=session,
        projects=projects_repository,
        users=users,
        permissions=permissions,
        attachments=attachments,
        storage=storage,
    )
    pages = PageService(
        session=session,
        pages=PageRepository(session),
        permissions=permissions,
        history=PageHistory(versions=PageVersionRepository(session), snapshot_interval=snapshot_interval),
        attachments=attachments,
        storage=storage,
    )

    handbook = projects.create(user_id=owner.id, name="Team handbook", description="How we build and ship ProjectHub")
    projects.add_member(project_id=handbook.project.id, user_id=owner.id, login=PARTICIPANT_LOGIN)
    _create_pages(pages, project_id=handbook.project.id, user_id=owner.id, demo_pages=HANDBOOK)

    roadmap = next(
        page
        for page in pages.list_for_project(project_id=handbook.project.id, user_id=owner.id)
        if page.title == "Roadmap"
    )
    pages.update(
        page_id=roadmap.id,
        user_id=participant.id,
        base_revision=roadmap.revision,
        title=None,
        content_md=roadmap.content_md + "- Page templates\n",
    )

    projects.create(user_id=participant.id, name="Personal notes", description="")
    return True


def main() -> None:
    settings = get_settings()
    database = DatabaseManager.from_settings(settings)
    try:
        with database.session_factory() as session:
            created = seed(
                session,
                create_storage(settings),
                snapshot_interval=timedelta(seconds=settings.version_snapshot_interval_seconds),
            )
    finally:
        database.close()

    if created:
        print(
            f"Demo data created. Sign in as '{OWNER_LOGIN}' or '{PARTICIPANT_LOGIN}' "
            f"(or {OWNER_LOGIN}@{EMAIL_DOMAIN}) with '{DEMO_PASSWORD}'."
        )
    else:
        print("Demo data already exists; nothing changed.")


if __name__ == "__main__":
    main()
