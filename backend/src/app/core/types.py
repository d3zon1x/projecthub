"""Input types that match what PostgreSQL can store, so bad input fails validation (422) instead of the database."""

from typing import Annotated

from fastapi import Path
from pydantic import AfterValidator, Field

MAX_DB_ID = 2**31 - 1
"""Largest value of an ``INTEGER`` primary key."""


def _reject_nul(value: str) -> str:
    if "\x00" in value:
        raise ValueError("Text must not contain NUL characters")
    return value


DbId = Annotated[int, Field(ge=1, le=MAX_DB_ID)]
"""Id in a request body."""

IdPath = Annotated[int, Path(ge=1, le=MAX_DB_ID)]
"""Id in a URL path."""

DbText = Annotated[str, AfterValidator(_reject_nul)]
"""Text without NUL characters, which PostgreSQL ``text`` cannot store."""
