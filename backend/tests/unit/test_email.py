from email.message import EmailMessage
from typing import Any, ClassVar

import pytest
from pydantic import SecretStr

from app.core.config import Settings
from app.email.base import OutgoingEmail
from app.email.mailer import AccountMailer
from app.email.smtp import SmtpEmailSender

EMAIL = OutgoingEmail(to="alice@example.com", subject="Hello", text="Plain", html="<p>Rich</p>")


class FakeSmtp:
    instances: ClassVar[list["FakeSmtp"]] = []

    def __init__(self, host: str, port: int, timeout: int) -> None:
        self.address = (host, port, timeout)
        self.calls: list[str] = []
        self.sent: list[EmailMessage] = []
        FakeSmtp.instances.append(self)

    def __enter__(self) -> "FakeSmtp":
        return self

    def __exit__(self, *_: Any) -> None:
        self.calls.append("quit")

    def starttls(self) -> None:
        self.calls.append("starttls")

    def login(self, user: str, password: str) -> None:
        self.calls.append(f"login {user}:{password}")

    def send_message(self, message: EmailMessage) -> None:
        self.sent.append(message)


@pytest.fixture(autouse=True)
def fake_smtp(monkeypatch: pytest.MonkeyPatch) -> None:
    FakeSmtp.instances = []
    monkeypatch.setattr("app.email.smtp.smtplib.SMTP", FakeSmtp)
    monkeypatch.setattr("app.email.smtp.smtplib.SMTP_SSL", FakeSmtp)


def test_smtp_sends_text_and_html_without_login_in_development(settings: Settings) -> None:
    SmtpEmailSender(settings).send(EMAIL)

    [client] = FakeSmtp.instances
    assert client.address == ("localhost", 1025, 10)
    assert client.calls == ["quit"]
    [message] = client.sent
    assert message["To"] == "alice@example.com"
    assert message["From"] == "ProjectHub <no-reply@example.com>"
    assert message["Message-ID"].endswith("@example.com>")
    assert message.get_body(("plain",)).get_content().strip() == "Plain"  # type: ignore[union-attr]
    assert message.get_body(("html",)).get_content().strip() == "<p>Rich</p>"  # type: ignore[union-attr]


def test_smtp_uses_starttls_and_credentials_when_configured(settings: Settings) -> None:
    configured = settings.model_copy(
        update={"smtp_security": "starttls", "smtp_username": "mailer", "smtp_password": SecretStr("secret")},
    )

    SmtpEmailSender(configured).send(EMAIL)

    assert FakeSmtp.instances[0].calls == ["starttls", "login mailer:secret", "quit"]


def test_mailer_builds_links_and_escapes_html(settings: Settings) -> None:
    scheduled: list[OutgoingEmail] = []
    mailer = AccountMailer(settings=settings, schedule=scheduled.append)

    mailer.send_password_reset(to="a@example.com", login="<b>alice</b>", token="abc-_1")

    [email] = scheduled
    assert "http://localhost:5173/reset-password?token=abc-_1" in email.text
    assert "Hi <b>alice</b>," in email.text
    assert "&lt;b&gt;alice&lt;/b&gt;" in email.html
    assert "<b>alice</b>" not in email.html
