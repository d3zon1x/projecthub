from datetime import datetime

from pydantic import BaseModel, ConfigDict


class AttachmentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    page_id: int
    filename: str
    content_type: str
    size_bytes: int
    uploaded_by: int | None
    created_at: datetime
