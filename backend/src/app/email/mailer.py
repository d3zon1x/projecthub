from collections.abc import Callable
from urllib.parse import quote

from jinja2 import Environment, PackageLoader, StrictUndefined, select_autoescape

from app.core.config import Settings
from app.email.base import OutgoingEmail

_templates = Environment(
    loader=PackageLoader("app.email", "templates"),
    autoescape=select_autoescape(["html"]),
    undefined=StrictUndefined,
    keep_trailing_newline=True,
)


class AccountMailer:
    """Builds the account emails (plain text and HTML) and hands them to ``schedule``.

    In the API ``schedule`` adds a background task, so the response does not wait for the mail server.
    """

    def __init__(self, *, settings: Settings, schedule: Callable[[OutgoingEmail], None]) -> None:
        self._settings = settings
        self._schedule = schedule

    def send_verification(self, *, to: str, login: str, token: str) -> None:
        self._send(
            template="verify_email",
            subject=f"Verify your email address for {self._settings.product_name}",
            to=to,
            login=login,
            link=self._link("/verify-email", token),
        )

    def send_password_reset(self, *, to: str, login: str, token: str) -> None:
        self._send(
            template="reset_password",
            subject=f"Reset your {self._settings.product_name} password",
            to=to,
            login=login,
            link=self._link("/reset-password", token),
        )

    def _link(self, path: str, token: str) -> str:
        return f"{self._settings.frontend_base_url.rstrip('/')}{path}?token={quote(token)}"

    def _send(self, *, template: str, subject: str, to: str, login: str, link: str) -> None:
        context = {"product_name": self._settings.product_name, "to": to, "login": login, "link": link}
        self._schedule(
            OutgoingEmail(
                to=to,
                subject=subject,
                text=_templates.get_template(f"{template}.txt").render(context),
                html=_templates.get_template(f"{template}.html").render(context),
            ),
        )
