from fastapi import APIRouter, Depends

from app.core.config import Settings, get_settings

router = APIRouter()


@router.get("/health", tags=["health"])
async def health_check(
    settings: Settings = Depends(get_settings),
) -> dict[str, object]:
    return {
        "status": "ok",
        "service": "edumitra-ai",
        "provider": settings.llm_provider,
        "provider_configured": settings.llm_api_key is not None,
    }
