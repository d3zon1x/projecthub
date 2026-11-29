"""Domain error hierarchy.

Services raise these errors with a client-facing message. ``app.main`` maps each
base class to an HTTP status code, so routers never translate errors themselves.
"""


class DomainError(Exception):
    """Base class for every error that is reported to the API client."""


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
