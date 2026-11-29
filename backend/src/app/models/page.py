from datetime import datetime

import sqlalchemy.dialects.postgresql  # noqa: F401  (registers PostgreSQL full-text functions on func)
from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, Text, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

MAX_TITLE_LENGTH = 200
MAX_CONTENT_LENGTH = 1_000_000
"""Maximum Markdown length in characters; every version stores another copy of the content."""


class Page(Base):
    """A Markdown page inside a project's page tree. ``deleted_at`` marks a page that is in the trash."""

    __tablename__ = "pages"
    __table_args__ = (Index("ix_pages_project_id_parent_id_position", "project_id", "parent_id", "position"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    project_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("projects.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    parent_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("pages.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    title: Mapped[str] = mapped_column(String(MAX_TITLE_LENGTH), nullable=False)
    content_md: Mapped[str] = mapped_column(Text, nullable=False, default="", server_default="")
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    revision: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    created_by: Mapped[int | None] = mapped_column(Integer, ForeignKey("users.id", ondelete="SET NULL"))
    updated_by: Mapped[int | None] = mapped_column(Integer, ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


SEARCH_CONFIG = text("'simple'")
"""Text search configuration: no stemming or stop words, so it works for any language."""

_pages = Page.__table__
search_document = func.to_tsvector(SEARCH_CONFIG, _pages.c.title.op("||")(text("' '")).op("||")(_pages.c.content_md))
"""Full-text document of a page (title + content). Constants are inlined SQL so queries match the GIN index."""

Index("ix_pages_search_document", search_document, postgresql_using="gin")
