from datetime import datetime
from typing import Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.core.types import DbId, DbText
from app.models.page import Page

MAX_CONTENT_LENGTH = 1_000_000
"""Maximum Markdown length in characters; every version stores another copy of the content."""


class PageCreateRequest(BaseModel):
    title: DbText = Field(min_length=1, max_length=200)
    parent_id: DbId | None = None


class PageUpdateRequest(BaseModel):
    title: DbText | None = Field(default=None, min_length=1, max_length=200)
    content_md: DbText | None = Field(default=None, max_length=MAX_CONTENT_LENGTH)
    base_revision: int = Field(ge=1, description="Revision the client's edit is based on")

    @model_validator(mode="after")
    def require_a_change(self) -> Self:
        if self.title is None and self.content_md is None:
            raise ValueError("Provide title or content_md to update")
        return self


class PageMoveRequest(BaseModel):
    parent_id: DbId | None = Field(description="New parent page, or null to move the page to the project root")
    position: int = Field(ge=0, description="Index among the new siblings; larger values place the page last")


class PageSummaryResponse(BaseModel):
    """A page without its Markdown content, as used in the page tree."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    project_id: int
    parent_id: int | None
    title: str
    position: int
    revision: int
    created_at: datetime
    updated_at: datetime


class PageResponse(PageSummaryResponse):
    content_md: str
    created_by: int | None
    updated_by: int | None


class PageSearchResultResponse(PageSummaryResponse):
    snippet: str = Field(description="Content fragment with matches wrapped in **bold**")

    @classmethod
    def from_page(cls, page: Page, *, snippet: str) -> Self:
        return cls(**PageSummaryResponse.model_validate(page).model_dump(), snippet=snippet)


class TrashedPageResponse(PageSummaryResponse):
    deleted_at: datetime
