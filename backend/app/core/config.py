from functools import lru_cache
from typing import Literal

from pydantic import AnyHttpUrl, Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    supabase_url: AnyHttpUrl | None = None
    supabase_publishable_key: str = ""
    supabase_jwt_issuer: str = ""
    supabase_jwt_audience: str = "authenticated"
    cors_allowed_origins: str = "http://localhost:8082,http://localhost:8081"
    api_docs_enabled: bool = False
    integration_acceptance_enabled: bool = False
    accessibility_scoring_enabled: bool = True
    ai_evidence_enabled: bool = False
    ai_evidence_timeout: float = Field(15, gt=0, le=30)
    verification_worker_enabled: bool = True
    verification_execution_mode: Literal["continuous", "on_demand"] = "continuous"
    verification_heartbeat_seconds: int = Field(15, ge=1, le=300)
    verification_stale_seconds: int = Field(45, ge=2, le=1800)
    verification_offline_seconds: int = Field(120, ge=3, le=3600)
    verification_timeout_seconds: int = Field(60, ge=1, le=90)
    verification_worker_dsn: SecretStr = SecretStr("")
    supabase_worker_key: SecretStr = SecretStr("")

    @model_validator(mode="after")
    def verification_health_thresholds(self):
        if (
            not self.verification_heartbeat_seconds
            < self.verification_stale_seconds
            < self.verification_offline_seconds
        ):
            raise ValueError("Verification heartbeat thresholds must increase.")
        return self

    @property
    def ai_evidence_available(self) -> bool:
        return self.ai_evidence_enabled and bool(
            self.supabase_worker_key.get_secret_value()
        )

    @property
    def origins(self) -> list[str]:
        return [
            origin.strip()
            for origin in self.cors_allowed_origins.split(",")
            if origin.strip() and origin.strip() != "*"
        ]


@lru_cache
def get_settings() -> Settings:
    return Settings()
