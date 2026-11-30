"""Sending email. Services build messages; an ``EmailSender`` delivers them."""

import logging
from dataclasses import dataclass
from typing import Protocol

logger = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class OutgoingEmail:
    to: str
    subject: str
    text: str
    html: str


class EmailSender(Protocol):
    """Delivers one message; raises if it cannot. Services depend on this, not on an SMTP client."""

    def send(self, email: OutgoingEmail) -> None: ...


def deliver_quietly(sender: EmailSender, email: OutgoingEmail) -> None:
    """Send from a background task: the response has already gone out, so a failure can only be logged."""
    try:
        sender.send(email)
    except Exception:
        logger.exception("Could not send email %r", email.subject)
