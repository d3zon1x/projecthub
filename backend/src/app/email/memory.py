from app.email.base import OutgoingEmail


class InMemoryEmailSender:
    """Keeps sent messages in a list instead of sending them (tests, ``EMAIL_BACKEND=memory``)."""

    def __init__(self) -> None:
        self.sent: list[OutgoingEmail] = []

    def send(self, email: OutgoingEmail) -> None:
        self.sent.append(email)
