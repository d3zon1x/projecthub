"""Full-text search index over page title and content.

Revision ID: 0003_page_search
Revises: 0002_pages
Create Date: 2026-11-29 00:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003_page_search"
down_revision: str | None = "0002_pages"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_index(
        "ix_pages_search_document",
        "pages",
        [sa.text("to_tsvector('simple', title || ' ' || content_md)")],
        postgresql_using="gin",
    )


def downgrade() -> None:
    op.drop_index("ix_pages_search_document", table_name="pages")
