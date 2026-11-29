class PasswordsDoNotMatchError(Exception):
    pass


class UserAlreadyExistsError(Exception):
    pass


class InvalidCredentialsError(Exception):
    pass


class InvalidTokenError(Exception):
    pass


class UserNotFoundError(Exception):
    pass


class ProjectNotFoundError(Exception):
    pass


class NoAccessError(Exception):
    pass


class OwnerRequiredError(Exception):
    pass


class AlreadyProjectMemberError(Exception):
    pass


class StorageObjectNotFoundError(Exception):
    pass
