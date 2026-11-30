import pytest

from app.services.google_sign_in import login_candidates, safe_redirect


@pytest.mark.parametrize(
    ("path", "expected"),
    [
        ("/projects/3/pages/8?x=1", "/projects/3/pages/8?x=1"),
        ("/invite?token=abc", "/invite?token=abc"),
        (None, "/"),
        ("https://evil.example.com", "/"),
        ("//evil.example.com", "/"),
        ("/\\evil.example.com", "/"),
        ("/login", "/"),
        ("/register?invitation=x", "/"),
        ("/auth/google/complete?code=x", "/"),
        ("/" + "x" * 600, "/"),
    ],
)
def test_safe_redirect_keeps_only_pages_of_the_app(path: str | None, expected: str) -> None:
    assert safe_redirect(path) == expected


@pytest.mark.parametrize(
    ("email", "first"),
    [
        ("Alice.Smith+news@example.com", "Alice.Smithnews"),
        ("a@example.com", "a__"),
        ("олена@example.com", "user"),
        (f"{'x' * 70}@example.com", "x" * 64),
        (None, "user"),
    ],
)
def test_logins_come_from_the_email(email: str | None, first: str) -> None:
    candidates = login_candidates(email)

    assert candidates[0] == first
    assert candidates[1].endswith("2")
    assert all(3 <= len(login) <= 64 for login in candidates)
