import logging
from dataclasses import dataclass

from psycopg.errors import UniqueViolation
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import Settings

logger = logging.getLogger(__name__)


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
            connect_args={"options": f"-c statement_timeout={settings.database_statement_timeout_ms}"},
        )
        session_factory = sessionmaker(
            bind=engine,
            autoflush=False,
            autocommit=False,
            expire_on_commit=False,
        )
        return cls(engine=engine, session_factory=session_factory)

    def check_connection(self) -> bool:
        try:
            with self.engine.connect() as connection:
                return connection.execute(text("SELECT 1")).scalar() == 1
        except SQLAlchemyError:
            logger.warning("Database connectivity check failed", exc_info=True)
            return False

    def close(self) -> None:
        self.engine.dispose()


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
