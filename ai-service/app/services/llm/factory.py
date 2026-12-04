from app.core.config import Settings, get_settings, is_configured_value
from app.core.errors import AIServiceError
from app.services.llm.base import LLMProvider
from app.services.llm.providers.openai_compatible import OpenAICompatibleProvider


def get_llm_provider() -> LLMProvider:
    settings: Settings = get_settings()
    if settings.llm_provider != "openai_compatible":
        raise AIServiceError(
            "The configured LLM provider is not supported.",
            status_code=503,
            code="provider_unavailable",
        )
    if (
        not is_configured_value(settings.llm_api_key)
        or not is_configured_value(settings.llm_model)
    ):
        raise AIServiceError(
            "LLM_API_KEY is not configured.",
            status_code=503,
            code="provider_not_configured",
        )

    return OpenAICompatibleProvider(
        api_key=settings.llm_api_key.get_secret_value(),
        base_url=settings.llm_base_url,
        model=settings.llm_model,
        timeout=settings.llm_timeout_seconds,
    )
