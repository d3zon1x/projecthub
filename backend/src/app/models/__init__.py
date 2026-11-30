"""SQLAlchemy models.

Importing this package registers every table on ``Base.metadata``, which Alembic
and cross-table foreign keys rely on.
"""

from app.models.ai_request import AiRequest
from app.models.attachment import Attachment
from app.models.oauth import LoginCode, OAuthIdentity
from app.models.page import Page
from app.models.page_version import PageVersion
from app.models.project import Project, ProjectMember, ProjectRole
from app.models.project_invitation import ProjectInvitation
from app.models.share_link import ShareLink
from app.models.user import User
from app.models.user_token import TokenPurpose, UserToken

__all__ = [
    "AiRequest",
    "Attachment",
    "LoginCode",
    "OAuthIdentity",
    "Page",
    "PageVersion",
    "Project",
    "ProjectInvitation",
    "ProjectMember",
    "ProjectRole",
    "ShareLink",
    "TokenPurpose",
    "User",
    "UserToken",
]
