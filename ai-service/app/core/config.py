from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

SERVICE_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=SERVICE_ROOT / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    ai_service_api_key: SecretStr
    llm_provider: Literal["openai_compatible"] = "openai_compatible"
    llm_api_key: SecretStr | None = None
    llm_base_url: str = "https://api.openai.com/v1"
    llm_model: str = "gpt-4o-mini"
    llm_timeout_seconds: float = 30
    pdf_max_upload_mb: int = 10
    pdf_max_pages: int = 100
    pdf_max_text_chars: int = 100_000
    log_level: str = "INFO"

    @field_validator("llm_base_url")
    @classmethod
    def validate_llm_base_url(cls, value: str) -> str:
        normalized = value.rstrip("/")
        if not normalized.startswith(("https://", "http://")):
            raise ValueError("LLM_BASE_URL must be an HTTP(S) URL.")
        return normalized

    @field_validator("llm_timeout_seconds")
    @classmethod
    def validate_timeout(cls, value: float) -> float:
        if not 0 < value <= 300:
            raise ValueError("LLM_TIMEOUT_SECONDS must be between 0 and 300.")
        return value

    @field_validator("pdf_max_upload_mb", "pdf_max_pages", "pdf_max_text_chars")
    @classmethod
    def validate_positive_pdf_limits(cls, value: int) -> int:
        if value < 1:
            raise ValueError("PDF limits must be positive integers.")
        return value


@lru_cache
def get_settings() -> Settings:
    return Settings()
