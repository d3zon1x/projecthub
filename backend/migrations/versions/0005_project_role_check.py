"""Restrict project_members.role to the known roles.

Revision ID: 0005_project_role_check
Revises: 0004_page_versions
Create Date: 2026-11-29 00:00:00.000000
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0005_project_role_check"
down_revision: str | None = "0004_page_versions"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_check_constraint("project_role", "project_members", "role IN ('OWNER', 'PARTICIPANT')")


def downgrade() -> None:
    op.drop_constraint("project_role", "project_members", type_="check")
