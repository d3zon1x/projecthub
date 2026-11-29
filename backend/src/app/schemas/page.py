from datetime import datetime
from typing import Self

from pydantic import BaseModel, ConfigDict, Field, model_validator


class PageCreateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    parent_id: int | None = None


class PageUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    content_md: str | None = None
    base_revision: int = Field(ge=1, description="Revision the client's edit is based on")

    @model_validator(mode="after")
    def require_a_change(self) -> Self:
        if self.title is None and self.content_md is None:
            raise ValueError("Provide title or content_md to update")
        return self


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
