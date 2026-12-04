from fastapi import APIRouter, Depends

from app.core.config import Settings, get_settings, is_configured_value

router = APIRouter()


@router.get("/health", tags=["health"])
async def health_check(
    settings: Settings = Depends(get_settings),
) -> dict[str, object]:
    provider_configured = (
        is_configured_value(settings.llm_api_key)
        and is_configured_value(settings.llm_model)
    )
    return {
        "status": "ok",
        "service": "edumitra-ai",
        "provider": settings.llm_provider,
        "provider_configured": provider_configured,
    }
