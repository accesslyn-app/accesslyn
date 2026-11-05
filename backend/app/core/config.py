from functools import lru_cache

from pydantic import AnyHttpUrl
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    supabase_url: AnyHttpUrl | None = None
    supabase_publishable_key: str = ""
    supabase_jwt_issuer: str = ""
    supabase_jwt_audience: str = "authenticated"
    cors_allowed_origins: str = "http://localhost:8082,http://localhost:8081"
    api_docs_enabled: bool = False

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
