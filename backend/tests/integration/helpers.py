from collections.abc import Callable
from dataclasses import dataclass

PASSWORD = "StrongPassword123!"


@dataclass(frozen=True, slots=True)
class RegisteredUser:
    login: str
    headers: dict[str, str]


RegisterUser = Callable[[str], RegisteredUser]
