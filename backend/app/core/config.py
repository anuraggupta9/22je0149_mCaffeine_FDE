"""Application settings loaded from environment variables (.env in development)."""

from functools import lru_cache
from typing import Annotated, Literal

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # --- App ---
    app_name: str = "PO Approval System"
    environment: Literal["development", "test", "production"] = "development"
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = "INFO"
    api_v1_prefix: str = "/api/v1"

    # --- Database ---
    # SecretStr keeps the password out of logs and repr().
    database_url: SecretStr
    db_pool_size: int = Field(default=5, ge=1, le=50)
    db_max_overflow: int = Field(default=5, ge=0, le=50)
    db_pool_timeout: int = Field(default=10, ge=1, le=120)
    db_connect_timeout: int = Field(default=5, ge=1, le=60)

    # --- Supabase (backend only, never expose to the frontend) ---
    supabase_url: str
    supabase_secret_key: SecretStr
    supabase_storage_bucket: str = "po-documents"

    # --- Groq (backend only) ---
    groq_api_key: SecretStr
    groq_model: str = "openai/gpt-oss-120b"
    groq_timeout_seconds: int = Field(default=30, ge=5, le=120)

    # --- Uploads ---
    max_upload_mb: int = Field(default=5, ge=1, le=10)

    # --- CORS ---
    # NoDecode: read "a,b,c" as a plain string, split in the validator below.
    cors_origins: Annotated[list[str], NoDecode] = Field(default_factory=list)

    @field_validator("log_level", mode="before")
    @classmethod
    def _upper_log_level(cls, v: object) -> object:
        return v.upper() if isinstance(v, str) else v

    @field_validator("database_url", mode="before")
    @classmethod
    def _normalize_db_url(cls, v: object) -> object:
        """Force the psycopg 3 driver and reject non-Postgres databases."""
        if isinstance(v, SecretStr):
            v = v.get_secret_value()
        if not isinstance(v, str) or not v.strip():
            raise ValueError("DATABASE_URL is required")
        v = v.strip()
        for prefix in ("postgres://", "postgresql://"):
            if v.startswith(prefix):
                v = "postgresql+psycopg://" + v[len(prefix) :]
                break
        if not v.startswith("postgresql+psycopg://"):
            raise ValueError(
                "DATABASE_URL must be a PostgreSQL URL (SQLite is not supported)"
            )
        return v

    @field_validator("supabase_url", mode="before")
    @classmethod
    def _validate_supabase_url(cls, v: object) -> object:
        if not isinstance(v, str) or not v.strip():
            raise ValueError("SUPABASE_URL is required")
        v = v.strip().rstrip("/")
        if not v.startswith("https://"):
            raise ValueError("SUPABASE_URL must start with https://")
        return v

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _split_origins(cls, v: object) -> object:
        if isinstance(v, str):
            return [o.strip().rstrip("/") for o in v.split(",") if o.strip()]
        return v

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024

    @property
    def is_production(self) -> bool:
        return self.environment == "production"


@lru_cache
def get_settings() -> Settings:
    """Cached settings instance. Import and call this; don't instantiate Settings directly."""
    return Settings()
