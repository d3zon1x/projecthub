import pytest
from pydantic import ValidationError

from app.core.config import Settings

DATABASE_URL = "postgresql+psycopg://user:password@localhost:5432/db"
STRONG_SECRET = "a-private-production-secret-of-sufficient-length"


def test_jwt_secret_and_database_url_are_required() -> None:
    with pytest.raises(ValidationError) as error:
        Settings(_env_file=None)

    missing = {tuple(item["loc"]) for item in error.value.errors() if item["type"] == "missing"}
    assert missing == {("database_url",), ("jwt_secret",)}


def test_jwt_secret_must_have_at_least_32_characters() -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, database_url=DATABASE_URL, jwt_secret="x" * 31)


@pytest.mark.parametrize(
    "example_secret",
    [
        "dev-secret-key-change-in-production-at-least-32-bytes",
        "CHANGE_ME_STRONG_PRODUCTION_JWT_SECRET_MIN_32_CHARS",
    ],
)
def test_production_rejects_published_example_secrets(example_secret: str) -> None:
    with pytest.raises(ValidationError, match="JWT_SECRET"):
        Settings(_env_file=None, app_env="prod", database_url=DATABASE_URL, jwt_secret=example_secret)


def test_production_accepts_private_secret() -> None:
    settings = Settings(_env_file=None, app_env="prod", database_url=DATABASE_URL, jwt_secret=STRONG_SECRET)

    assert settings.jwt_secret == STRONG_SECRET


def test_llm_model_is_required_with_an_api_key() -> None:
    with pytest.raises(ValidationError, match="LLM_MODEL"):
        Settings(_env_file=None, database_url=DATABASE_URL, jwt_secret=STRONG_SECRET, llm_api_key="key")


def test_empty_llm_values_mean_ai_is_off() -> None:
    settings = Settings(
        _env_file=None,
        database_url=DATABASE_URL,
        jwt_secret=STRONG_SECRET,
        llm_api_key="",
        llm_model="",
    )

    assert settings.llm_api_key is None
    assert settings.llm_model is None
