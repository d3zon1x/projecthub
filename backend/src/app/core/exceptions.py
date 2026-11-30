"""Domain error hierarchy.

Services raise these errors with a client-facing message. ``app.main`` maps each
base class to an HTTP status code, so routers never translate errors themselves.
"""


class DomainError(Exception):
    """Base class for every error that is reported to the API client.

    ``detail`` becomes the ``detail`` field of the JSON response; ``extra`` fields are added next to it.
    ``headers`` are sent with the response.
    """

    def __init__(self, detail: str, **extra: object) -> None:
        super().__init__(detail)
        self.detail = detail
        self.extra = extra
        self.headers: dict[str, str] = {}


class ValidationError(DomainError):
    """The input is well-formed but breaks a business rule (400)."""


class AuthenticationError(DomainError):
    """The caller is not authenticated (401)."""


class PermissionDeniedError(DomainError):
    """The caller is authenticated but not allowed to perform the action (403)."""


class NotFoundError(DomainError):
    """The requested resource does not exist (404)."""


class ConflictError(DomainError):
    """The action conflicts with the current state of a resource (409)."""


class PayloadTooLargeError(DomainError):
    """The uploaded content exceeds the allowed size (413)."""


class UnsupportedMediaTypeError(DomainError):
    """The uploaded content is not of an accepted type (415)."""


class TooManyRequestsError(DomainError):
    """The caller sent too many requests; ``Retry-After`` says when to try again (429)."""

    def __init__(self, retry_after_seconds: int) -> None:
        super().__init__("Too many requests. Try again later.", retry_after_seconds=retry_after_seconds)
        self.headers = {"Retry-After": str(retry_after_seconds)}


class ExternalServiceError(DomainError):
    """A service the API depends on (such as the AI provider) failed or is not available (503)."""


class StaleRevisionError(ConflictError):
    """Optimistic locking failed: the resource was changed after the client read ``base_revision``."""

    def __init__(self, current_revision: int) -> None:
        super().__init__(
            "Revision conflict: the content was changed by someone else",
            current_revision=current_revision,
        )
