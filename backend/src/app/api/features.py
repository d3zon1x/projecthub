from fastapi import APIRouter, Request

from app.schemas.features import FeaturesResponse

router = APIRouter(tags=["features"])


@router.get("/features", response_model=FeaturesResponse)
def get_features(request: Request) -> FeaturesResponse:
    """Optional features this server has configured, so the web app can hide what is off. No sign-in needed."""
    return FeaturesResponse(
        ai=request.app.state.llm_client is not None,
        google=request.app.state.oauth_provider is not None,
    )
