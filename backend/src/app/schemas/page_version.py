from datetime import datetime
from typing import Self

from pydantic import BaseModel, Field

from app.models.page_version import PageVersion


class BaseRevisionRequest(BaseModel):
    base_revision: int = Field(ge=1, description="Current revision of the page as seen by the client")


class PageVersionSummaryResponse(BaseModel):
    id: int
    revision: int
    author_login: str | None = Field(description="Login of the user who wrote this revision")
    created_at: datetime

    @classmethod
    def from_version(cls, version: PageVersion) -> Self:
        return cls(
            id=version.id,
            revision=version.revision,
            author_login=version.author.login if version.author is not None else None,
            created_at=version.created_at,
        )


class PageVersionResponse(PageVersionSummaryResponse):
    page_id: int
    title: str
    content_md: str

    @classmethod
    def from_version(cls, version: PageVersion) -> Self:
        summary = PageVersionSummaryResponse.from_version(version)
        return cls(
            **summary.model_dump(),
            page_id=version.page_id,
            title=version.title,
            content_md=version.content_md,
        )
