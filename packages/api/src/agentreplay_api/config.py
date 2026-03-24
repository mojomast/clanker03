from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
    )

    app_name: str = "AgentReplay API"
    debug: bool = False
    
    database_url: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/agentreplay"
    database_pool_size: int = 5
    database_max_overflow: int = 10
    database_pool_timeout: int = 30


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
