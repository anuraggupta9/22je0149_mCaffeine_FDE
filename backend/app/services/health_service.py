"""Application health-check services."""

from sqlalchemy import text
from sqlalchemy.orm import Session


def check_database_health(db: Session) -> bool:
    """Return True when the database can execute a simple query."""
    db.execute(text("SELECT 1"))
    return True
