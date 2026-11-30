from pydantic import BaseModel, Field


class FeaturesResponse(BaseModel):
    ai: bool = Field(description="The AI writing assistant is configured")
    google: bool = Field(description="Sign-in with Google is configured")
