from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI

from app.api.router import api_router
from app.core.config import get_settings, is_configured_value
from app.core.errors import register_error_handlers


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings = get_settings()
    logging.basicConfig(level=settings.log_level.upper())
    service_key = settings.ai_service_api_key.get_secret_value()
    if not is_configured_value(service_key) or len(service_key.encode("utf-8")) < 32:
        raise RuntimeError("AI_SERVICE_API_KEY must be configured with a private value.")
    yield


app = FastAPI(
    title="EduMitra AI Service",
    version="0.1.0",
    description="Private AI tutoring and learning API for EduMitra.",
    lifespan=lifespan,
)
register_error_handlers(app)
app.include_router(api_router)
