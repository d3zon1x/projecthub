"""Input types that match what PostgreSQL can store, so bad input fails validation (422) instead of the database."""

from typing import Annotated

from fastapi import Path, Query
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

MAX_PAGE_SIZE = 100

LimitQuery = Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE, description="Maximum number of items to return")]
OffsetQuery = Annotated[int, Query(ge=0, description="Number of items to skip")]
