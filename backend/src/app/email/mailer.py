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
    """Builds the app's emails (plain text and HTML) and hands them to ``schedule``.

    In the API ``schedule`` adds a background task, so the response does not wait for the mail server.
    Subjects never contain user-written text such as project names, which may hold line breaks.
    """

    def __init__(self, *, settings: Settings, schedule: Callable[[OutgoingEmail], None]) -> None:
        self._settings = settings
        self._schedule = schedule

    def send_verification(self, *, to: str, login: str, token: str) -> None:
        self._send(
            "verify_email",
            subject=f"Verify your email address for {self._settings.product_name}",
            to=to,
            login=login,
            link=self._link(f"/verify-email?token={quote(token)}"),
        )

    def send_password_reset(self, *, to: str, login: str, token: str) -> None:
        self._send(
            "reset_password",
            subject=f"Reset your {self._settings.product_name} password",
            to=to,
            login=login,
            link=self._link(f"/reset-password?token={quote(token)}"),
        )

    def send_invitation(self, *, to: str, inviter: str, project_name: str, token: str) -> None:
        self._send(
            "invitation",
            subject=f"{inviter} invited you to a project on {self._settings.product_name}",
            to=to,
            inviter=inviter,
            project_name=project_name,
            link=self._link(f"/invite?token={quote(token)}"),
        )

    def send_added_to_project(
        self,
        *,
        to: str,
        login: str,
        inviter: str,
        project_name: str,
        project_id: int,
    ) -> None:
        self._send(
            "added_to_project",
            subject=f"{inviter} added you to a project on {self._settings.product_name}",
            to=to,
            login=login,
            inviter=inviter,
            project_name=project_name,
            link=self._link(f"/projects/{project_id}"),
        )

    def _link(self, path_and_query: str) -> str:
        return f"{self._settings.frontend_base_url.rstrip('/')}{path_and_query}"

    def _send(self, template: str, *, subject: str, to: str, **context: object) -> None:
        values = {"product_name": self._settings.product_name, "to": to, **context}
        self._schedule(
            OutgoingEmail(
                to=to,
                subject=subject,
                text=_templates.get_template(f"{template}.txt").render(values),
                html=_templates.get_template(f"{template}.html").render(values),
            ),
        )
