import logging
from functools import lru_cache
from typing import Callable

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from supabase import Client, create_client

from app.core.config import get_settings
from app.db.session import get_db
from app.models.enums import UserRole
from app.models.user import User

logger = logging.getLogger(__name__)

bearer_scheme = HTTPBearer(auto_error=False)


@lru_cache
def get_supabase_client() -> Client:
    # Read from Settings (which loads .env), not os.getenv (which does not).
    settings = get_settings()
    return create_client(
        settings.supabase_url,
        settings.supabase_secret_key.get_secret_value(),
    )


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise _unauthorized("Authentication required")

    token = credentials.credentials

    # Build the client OUTSIDE the token check, so a server
    # misconfiguration is a 500 error, not a misleading 401.
    try:
        client = get_supabase_client()
    except Exception:
        logger.exception(
            "Supabase client could not be created; check SUPABASE_URL / SUPABASE_SECRET_KEY"
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Authentication service is misconfigured",
        )

    try:
        # Supabase validates the access token and retrieves its user.
        auth_response = client.auth.get_user(token)
        auth_user = auth_response.user if auth_response else None
    except Exception as exc:
        # Log the real reason (never the token itself).
        logger.warning("Token verification failed: %s: %s", type(exc).__name__, exc)
        raise _unauthorized("Invalid or expired access token")

    if auth_user is None or not auth_user.id:
        logger.warning("Token verification returned no user")
        raise _unauthorized("Invalid or expired access token")

    supabase_user_id = str(auth_user.id)

    user = db.scalar(select(User).where(User.supabase_user_id == supabase_user_id))

    if user is not None:
        if not user.role:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="User role is not configured",
            )
        return user

    # Create an application profile for a verified Supabase user.
    # Never accept the role from client-provided metadata.
    email = getattr(auth_user, "email", None)

    if not email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Supabase account does not have an email address",
        )

    metadata = getattr(auth_user, "user_metadata", None) or {}
    full_name = metadata.get("full_name") or metadata.get("name")

    user = User(
        supabase_user_id=supabase_user_id,
        email=email,
        full_name=full_name,
        role=UserRole.EMPLOYEE.value,
    )

    db.add(user)

    try:
        db.commit()
        db.refresh(user)
        logger.info("Created application user %s", user.id)
        return user

    except IntegrityError:
        # Handle concurrent first-time requests for the same user.
        db.rollback()

        user = db.scalar(select(User).where(User.supabase_user_id == supabase_user_id))

        if user is not None:
            return user

        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Could not create application user profile",
        )


def require_roles(*allowed_roles: UserRole) -> Callable:
    allowed_values = {role.value for role in allowed_roles}

    def role_checker(
        current_user: User = Depends(get_current_user),
    ) -> User:
        if current_user.role not in allowed_values:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to perform this action",
            )

        return current_user

    return role_checker
