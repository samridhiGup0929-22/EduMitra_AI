import secrets
from typing import Annotated

from fastapi import Depends
from fastapi.security import APIKeyHeader

from app.core.config import Settings, get_settings
from app.core.errors import AIServiceError

service_key_header = APIKeyHeader(name="X-AI-Service-Key", auto_error=False)


async def require_service_key(
    provided_key: Annotated[str | None, Depends(service_key_header)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> None:
    expected_key = settings.ai_service_api_key.get_secret_value()
    if not provided_key or not secrets.compare_digest(provided_key, expected_key):
        raise AIServiceError(
            "A valid AI service key is required.",
            status_code=401,
            code="unauthorized",
        )
