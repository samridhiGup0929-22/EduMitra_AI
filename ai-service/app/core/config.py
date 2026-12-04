from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

SERVICE_ROOT = Path(__file__).resolve().parents[2]


def is_configured_value(value: str | SecretStr | None) -> bool:
    if value is None:
        return False
    raw_value = value.get_secret_value() if isinstance(value, SecretStr) else value
    normalized = raw_value.strip().casefold()
    return bool(normalized) and not normalized.startswith(("replace-with", "your_", "<"))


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
    llm_base_url: str = "https://generativelanguage.googleapis.com/v1beta/openai/"
    llm_model: str = ""
    llm_timeout_seconds: float = 30
    gemini_live_model: str = ""
    sarvam_api_key: SecretStr | None = None
    sarvam_base_url: str = "https://api.sarvam.ai"
    sarvam_stt_model: str = "saaras:v4"
    sarvam_tts_model: str = "bulbul:v4-flash"
    sarvam_timeout_seconds: float = 45
    voice_max_upload_mb: int = 10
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

    @field_validator("gemini_live_model")
    @classmethod
    def validate_gemini_live_model(cls, value: str) -> str:
        normalized = value.strip()
        allowed_characters = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._-"
        if any(character not in allowed_characters for character in normalized):
            raise ValueError("GEMINI_LIVE_MODEL must be a model ID.")
        return normalized

    @field_validator("sarvam_base_url")
    @classmethod
    def validate_sarvam_base_url(cls, value: str) -> str:
        normalized = value.rstrip("/")
        if not normalized.startswith(("https://", "http://")):
            raise ValueError("SARVAM_BASE_URL must be an HTTP(S) URL.")
        return normalized

    @field_validator("sarvam_timeout_seconds")
    @classmethod
    def validate_sarvam_timeout(cls, value: float) -> float:
        if not 0 < value <= 300:
            raise ValueError("SARVAM_TIMEOUT_SECONDS must be between 0 and 300.")
        return value

    @field_validator("voice_max_upload_mb")
    @classmethod
    def validate_voice_upload_limit(cls, value: int) -> int:
        if value < 1 or value > 25:
            raise ValueError("VOICE_MAX_UPLOAD_MB must be between 1 and 25.")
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
