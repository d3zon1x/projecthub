from typing import Annotated

from fastapi import APIRouter, Depends, status

from app.core.dependencies import SessionDep, SettingsDep
from app.core.openapi import error_responses
from app.repositories.user import UserRepository
from app.schemas.auth import LoginRequest, RegisterRequest, TokenResponse
from app.schemas.user import UserResponse
from app.services.auth import AuthService

router = APIRouter(prefix="/auth", tags=["auth"])


def get_auth_service(session: SessionDep, settings: SettingsDep) -> AuthService:
    return AuthService(session=session, users=UserRepository(session), settings=settings)


AuthServiceDep = Annotated[AuthService, Depends(get_auth_service)]


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    responses=error_responses(status.HTTP_400_BAD_REQUEST, status.HTTP_409_CONFLICT),
)
def register_user(payload: RegisterRequest, service: AuthServiceDep) -> UserResponse:
    user = service.register(
        login=payload.login,
        password=payload.password,
        repeat_password=payload.repeat_password,
    )
    return UserResponse.model_validate(user)


@router.post(
    "/login",
    response_model=TokenResponse,
    responses=error_responses(status.HTTP_401_UNAUTHORIZED),
)
def login_user(payload: LoginRequest, service: AuthServiceDep) -> TokenResponse:
    token = service.login(login=payload.login, password=payload.password)
    return TokenResponse(access_token=token.value, expires_in=token.expires_in)
