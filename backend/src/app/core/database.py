import logging
import time
from dataclasses import dataclass
from typing import Any

from psycopg.errors import UniqueViolation
from sqlalchemy import Connection, Engine, create_engine, event, text
from sqlalchemy.engine.interfaces import ExecutionContext
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import Settings
from app.core.logging import current_request, log_fields

logger = logging.getLogger(__name__)
sql_logger = logging.getLogger("app.sql")

CONNECT_TIMEOUT_SECONDS = 5
"""A database that cannot be reached fails fast instead of hanging requests and health checks."""

_QUERY_STARTED = "query_started"


class Base(DeclarativeBase):
    pass


@dataclass(slots=True)
class DatabaseManager:
    engine: Engine
    session_factory: sessionmaker[Session]

    @classmethod
    def from_settings(cls, settings: Settings) -> "DatabaseManager":
        engine = create_engine(
            settings.database_url,
            pool_pre_ping=True,
            # Error messages (and so logged tracebacks) must not carry bound values: emails, password hashes.
            hide_parameters=True,
            connect_args={
                "options": f"-c statement_timeout={settings.database_statement_timeout_ms}",
                "connect_timeout": CONNECT_TIMEOUT_SECONDS,
            },
        )
        track_queries(engine, log_statements=settings.log_sql)
        session_factory = sessionmaker(
            bind=engine,
            autoflush=False,
            autocommit=False,
            expire_on_commit=False,
        )
        return cls(engine=engine, session_factory=session_factory)

    def ping(self) -> float | None:
        """Round trip of ``SELECT 1`` in milliseconds, or ``None`` when the database cannot be reached."""
        started = time.perf_counter()
        try:
            with self.engine.connect() as connection:
                connection.execute(text("SELECT 1"))
        except SQLAlchemyError:
            logger.warning("Database ping failed", exc_info=True)
            return None
        return round((time.perf_counter() - started) * 1000, 1)

    def close(self) -> None:
        self.engine.dispose()


def _compact(statement: str) -> str:
    return " ".join(statement.split())


def track_queries(engine: Engine, *, log_statements: bool) -> None:
    """Count every statement and its time in the current request; with ``log_statements``, log each one.

    Only the statement with its placeholders is logged, never the parameters. The listeners belong to
    this engine only, not to every engine in the process.
    """

    def before(
        conn: Connection,
        cursor: Any,
        statement: str,
        parameters: Any,
        context: ExecutionContext | None,
        executemany: bool,
    ) -> None:
        # One value per connection is enough: a connection runs one statement at a time, and a failed
        # statement's value is simply replaced by the next one.
        conn.info[_QUERY_STARTED] = time.perf_counter()

    def after(
        conn: Connection,
        cursor: Any,
        statement: str,
        parameters: Any,
        context: ExecutionContext | None,
        executemany: bool,
    ) -> None:
        started = conn.info.pop(_QUERY_STARTED, None)
        duration_ms = (time.perf_counter() - started) * 1000 if started is not None else 0.0
        request = current_request()
        if request is not None:
            request.add_query(duration_ms)
        if log_statements:
            sql_logger.info(
                "SQL",
                extra=log_fields(
                    statement=_compact(statement),
                    duration_ms=round(duration_ms, 2),
                    rowcount=cursor.rowcount,
                ),
            )

    event.listen(engine, "before_cursor_execute", before)
    event.listen(engine, "after_cursor_execute", after)


def add_unless_duplicate(session: Session, instance: Base) -> bool:
    """Insert ``instance`` inside a SAVEPOINT; return ``False`` if it violates a unique constraint.

    Only the savepoint is rolled back, so earlier work in the caller's transaction is kept.
    """
    try:
        with session.begin_nested():
            session.add(instance)
    except IntegrityError as error:
        if not isinstance(error.orig, UniqueViolation):
            raise
        return False
    return True
