from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, Request, status

from app.core.dependencies import CurrentUser, SessionDep, SettingsDep
from app.core.openapi import error_responses
from app.core.rate_limit import RateLimiter
from app.email.base import EmailSender, OutgoingEmail, deliver_quietly
from app.email.mailer import AccountMailer
from app.models.user import User
from app.repositories.project_invitation import ProjectInvitationRepository
from app.repositories.user import UserRepository
from app.repositories.user_token import UserTokenRepository
from app.schemas.auth import (
    AcceptedResponse,
    ChangeEmailRequest,
    ForgotPasswordRequest,
    LoginRequest,
    MeResponse,
    RegisterRequest,
    ResetPasswordRequest,
    TokenResponse,
    VerifyEmailRequest,
)
from app.schemas.user import UserResponse
from app.services.auth import AuthService, normalize_email

router = APIRouter(prefix="/auth", tags=["auth"])

RESET_REQUESTED = "If an account uses this address, a link to reset the password is on its way."


def get_account_mailer(request: Request, background_tasks: BackgroundTasks, settings: SettingsDep) -> AccountMailer:
    """Emails go out after the response, from a background task."""
    sender: EmailSender = request.app.state.email_sender

    def schedule(email: OutgoingEmail) -> None:
        background_tasks.add_task(deliver_quietly, sender, email)

    return AccountMailer(settings=settings, schedule=schedule)


AccountMailerDep = Annotated[AccountMailer, Depends(get_account_mailer)]


def get_auth_service(session: SessionDep, settings: SettingsDep, mailer: AccountMailerDep) -> AuthService:
    return AuthService(
        session=session,
        users=UserRepository(session),
        tokens=UserTokenRepository(session),
        invitations=ProjectInvitationRepository(session),
        mailer=mailer,
        settings=settings,
    )


AuthServiceDep = Annotated[AuthService, Depends(get_auth_service)]


def limit_account_emails(request: Request, key: str) -> None:
    """At most ``ACCOUNT_EMAILS_PER_QUARTER_HOUR`` emails per user or address, so nobody is flooded."""
    limiter: RateLimiter = request.app.state.account_email_limiter
    limiter.hit(key)


def _me(user: User) -> MeResponse:
    return MeResponse(
        id=user.id,
        login=user.login,
        email=user.email,
        email_verified=user.email_verified_at is not None,
        has_password=user.password_hash is not None,
    )


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    responses=error_responses(status.HTTP_400_BAD_REQUEST, status.HTTP_409_CONFLICT),
)
def register_user(payload: RegisterRequest, service: AuthServiceDep) -> UserResponse:
    """Create an account and email a verification link."""
    user = service.register(
        login=payload.login,
        email=payload.email,
        password=payload.password,
        repeat_password=payload.repeat_password,
        invitation_token=payload.invitation_token,
    )
    return UserResponse.model_validate(user)


@router.post(
    "/login",
    response_model=TokenResponse,
    responses=error_responses(status.HTTP_401_UNAUTHORIZED),
)
def login_user(payload: LoginRequest, service: AuthServiceDep) -> TokenResponse:
    """Sign in with the login or the email address."""
    signed_in = service.login(identifier=payload.login, password=payload.password)
    return TokenResponse(
        access_token=signed_in.token.value,
        expires_in=signed_in.token.expires_in,
        login=signed_in.user.login,
    )


@router.get("/me", response_model=MeResponse, responses=error_responses(status.HTTP_401_UNAUTHORIZED))
def get_me(current_user: CurrentUser) -> MeResponse:
    return _me(current_user)


@router.post(
    "/verify-email",
    response_model=MeResponse,
    responses=error_responses(status.HTTP_400_BAD_REQUEST),
)
def verify_email(payload: VerifyEmailRequest, service: AuthServiceDep) -> MeResponse:
    """Confirm the address with the token from the emailed link; no sign-in needed."""
    return _me(service.verify_email(token=payload.token))


@router.post(
    "/verify-email/resend",
    response_model=AcceptedResponse,
    status_code=status.HTTP_202_ACCEPTED,
    responses=error_responses(
        status.HTTP_400_BAD_REQUEST,
        status.HTTP_401_UNAUTHORIZED,
        status.HTTP_409_CONFLICT,
        status.HTTP_429_TOO_MANY_REQUESTS,
    ),
)
def resend_verification(request: Request, current_user: CurrentUser, service: AuthServiceDep) -> AcceptedResponse:
    limit_account_emails(request, f"user:{current_user.id}")
    service.resend_verification(current_user)
    return AcceptedResponse(detail=f"A new link was sent to {current_user.email}.")


@router.put(
    "/me/email",
    response_model=MeResponse,
    responses=error_responses(
        status.HTTP_400_BAD_REQUEST,
        status.HTTP_401_UNAUTHORIZED,
        status.HTTP_409_CONFLICT,
        status.HTTP_429_TOO_MANY_REQUESTS,
    ),
)
def change_email(
    payload: ChangeEmailRequest,
    request: Request,
    current_user: CurrentUser,
    service: AuthServiceDep,
) -> MeResponse:
    """Add or change the email address; it needs verifying again."""
    limit_account_emails(request, f"user:{current_user.id}")
    return _me(service.change_email(current_user, email=payload.email, password=payload.password))


@router.post(
    "/password/forgot",
    response_model=AcceptedResponse,
    status_code=status.HTTP_202_ACCEPTED,
    responses=error_responses(status.HTTP_429_TOO_MANY_REQUESTS),
)
def forgot_password(payload: ForgotPasswordRequest, request: Request, service: AuthServiceDep) -> AcceptedResponse:
    """The answer is the same whether an account uses the address or not."""
    limit_account_emails(request, f"email:{normalize_email(payload.email)}")
    service.request_password_reset(email=payload.email)
    return AcceptedResponse(detail=RESET_REQUESTED)


@router.post(
    "/password/reset",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=error_responses(status.HTTP_400_BAD_REQUEST),
)
def reset_password(payload: ResetPasswordRequest, service: AuthServiceDep) -> None:
    """Set a new password with the token from the emailed link; every existing session is signed out."""
    service.reset_password(token=payload.token, password=payload.password, repeat_password=payload.repeat_password)
