from datetime import datetime
from typing import Self

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

from app.models.page import Page
from app.models.share_link import ShareLink


class ShareLinkCreateRequest(BaseModel):
    include_subpages: bool = Field(default=False, description="Also share every subpage, now and later")
    expires_at: AwareDatetime | None = Field(default=None, description="When the link stops working; null for never")


class ShareLinkResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    page_id: int
    include_subpages: bool
    created_by: str | None = Field(description="Login of the member who created the link")
    created_at: datetime
    expires_at: datetime | None

    @classmethod
    def from_share_link(cls, share_link: ShareLink, *, creator_login: str | None) -> Self:
        return cls(
            id=share_link.id,
            page_id=share_link.page_id,
            include_subpages=share_link.include_subpages,
            created_by=creator_login,
            created_at=share_link.created_at,
            expires_at=share_link.expires_at,
        )


class CreatedShareLinkResponse(ShareLinkResponse):
    token: str = Field(description="Secret part of the link; only its hash is stored, so it is returned only once")


class SharedPageSummaryResponse(BaseModel):
    """A page in the shared tree. The shared page itself has no parent, whatever its place in the project."""

    id: int
    parent_id: int | None
    title: str
    position: int


class SharedPageContentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    content_md: str
    updated_at: datetime


class SharedPageResponse(BaseModel):
    root_page_id: int = Field(description="The page the link was created for")
    page: SharedPageContentResponse
    pages: list[SharedPageSummaryResponse] = Field(description="Every page the link gives access to")

    @classmethod
    def build(cls, *, root_page_id: int, page: Page, pages: list[Page]) -> Self:
        return cls(
            root_page_id=root_page_id,
            page=SharedPageContentResponse.model_validate(page),
            pages=[
                SharedPageSummaryResponse(
                    id=shared.id,
                    parent_id=None if shared.id == root_page_id else shared.parent_id,
                    title=shared.title,
                    position=shared.position,
                )
                for shared in pages
            ],
        )
