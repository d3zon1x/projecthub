from typing import Literal

from pydantic import BaseModel, EmailStr, Field

from app.core.types import DbText
from app.models.user import MAX_EMAIL_LENGTH

PASSWORD_MIN_LENGTH = 8
PASSWORD_MAX_LENGTH = 128

NewPassword = Field(min_length=PASSWORD_MIN_LENGTH, max_length=PASSWORD_MAX_LENGTH)
EmailToken = Field(min_length=1, max_length=128, description="The token from the emailed link")


class RegisterRequest(BaseModel):
    login: str = Field(min_length=3, max_length=64, pattern=r"^[A-Za-z0-9_.-]+$")
    email: EmailStr = Field(max_length=MAX_EMAIL_LENGTH)
    password: str = NewPassword
    repeat_password: str = NewPassword
    invitation_token: str | None = Field(
        default=None,
        min_length=1,
        max_length=128,
        description="Token of a project invitation to this address; the account then starts verified",
    )


class LoginRequest(BaseModel):
    login: DbText = Field(min_length=1, max_length=MAX_EMAIL_LENGTH, description="Login or email address")
    password: str = Field(min_length=1, max_length=PASSWORD_MAX_LENGTH)


class TokenResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int
    login: str = Field(description="The account's login, also when signing in with the email address")


class MeResponse(BaseModel):
    id: int
    login: str
    email: str | None = Field(description="Empty for accounts created before emails were required")
    email_verified: bool
    has_password: bool = Field(description="False for accounts created with Google until a password is set")


class LoginCodeRequest(BaseModel):
    code: str = Field(min_length=1, max_length=128, description="The one-time code from the sign-in redirect")


class GoogleSignInResponse(TokenResponse):
    redirect: str = Field(description="The page inside the web app to continue at")


class VerifyEmailRequest(BaseModel):
    token: str = EmailToken


class ChangeEmailRequest(BaseModel):
    email: EmailStr = Field(max_length=MAX_EMAIL_LENGTH)
    password: str | None = Field(
        default=None,
        min_length=1,
        max_length=PASSWORD_MAX_LENGTH,
        description="The current password; accounts created with Google have none and leave it out",
    )


class ForgotPasswordRequest(BaseModel):
    email: EmailStr = Field(max_length=MAX_EMAIL_LENGTH)


class ResetPasswordRequest(BaseModel):
    token: str = EmailToken
    password: str = NewPassword
    repeat_password: str = NewPassword


class AcceptedResponse(BaseModel):
    detail: str
