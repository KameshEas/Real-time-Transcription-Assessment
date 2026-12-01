"""12-factor settings loaded from the environment (and `.env` in local dev)."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Annotated, Literal

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

Role = Literal["api", "gateway", "worker"]
ALL_ROLES: list[Role] = ["api", "gateway", "worker"]

# Repo-root .env first, then backend/.env (later files win).
_ROOT = Path(__file__).resolve().parents[4]
_ENV_FILES = (_ROOT / ".env", _ROOT / "backend" / ".env")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=_ENV_FILES, extra="ignore")

    # Runtime
    app_env: Literal["local", "test", "production"] = "local"
    app_roles: Annotated[list[Role], NoDecode] = Field(default_factory=lambda: list(ALL_ROLES))
    cors_origins: Annotated[list[str], NoDecode] = Field(default_factory=lambda: ["http://localhost:3000"])
    log_level: str = "INFO"

    # Persistence. `memory` keeps everything in process (tests, demos without a database).
    persistence_backend: Literal["postgres", "memory"] = "postgres"
    database_url: SecretStr | None = None  # any postgres:// URL; Supabase/Neon strings work as pasted
    database_schema: str | None = None  # optional search_path (integration tests use a throwaway schema)

    # Supabase: project URL and a private Storage bucket for generated files (exports). No audio is stored.
    supabase_url: str | None = None
    supabase_storage_bucket: str = "transcript-exports"
    supabase_service_role_key: SecretStr | None = None

    # Adapter backends (Stage 0 = memory; Stage 1+ = redis)
    queue_backend: Literal["memory", "redis"] = "memory"
    rate_limit_backend: Literal["memory", "redis"] = "memory"
    redis_url: str | None = None

    # AI vendors (API-only; no models hosted here)
    sarvam_api_key: SecretStr | None = None
    sarvam_stt_model: str = "saaras:v4"
    sarvam_stream_type: Literal["fast", "balanced"] = "fast"  # spike: fast ~0.75 s first partial
    sarvam_tts_model: str = "bulbul:v4-flash"
    groq_api_key: SecretStr | None = None
    groq_model: str = "openai/gpt-oss-20b"

    # Feature flags / policy
    enable_sarvam: bool = True
    enable_tts: bool = True
    use_fake_recognizer: bool = False
    max_session_seconds: int = 600
    # When set, live sessions on a paid engine must send this passcode (protects vendor spend in review).
    review_passcode: SecretStr | None = None

    # Abuse and spend limits (per client IP unless noted)
    daily_stt_minutes: int = 120  # billed Sarvam minutes per day, whole tenant; 0 = unlimited
    rest_writes_per_minute: int = 60
    live_starts_per_10_minutes: int = 12
    live_sessions_per_client: int = 2
    sarvam_keyterms: Annotated[list[str], NoDecode] = Field(
        default_factory=list
    )  # bias STT toward these terms

    @field_validator("app_roles", "cors_origins", "sarvam_keyterms", mode="before")
    @classmethod
    def _split_csv(cls, v: object) -> object:
        if isinstance(v, str):
            return [item.strip() for item in v.split(",") if item.strip()]
        return v


@lru_cache
def get_settings() -> Settings:
    return Settings()
