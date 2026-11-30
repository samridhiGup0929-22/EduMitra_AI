from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI

from app.api.router import api_router
from app.core.config import get_settings
from app.core.errors import register_error_handlers


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings = get_settings()
    logging.basicConfig(level=settings.log_level.upper())
    if not settings.ai_service_api_key.get_secret_value().strip():
        raise RuntimeError("AI_SERVICE_API_KEY must not be empty.")
    yield


app = FastAPI(
    title="EduMitra AI Service",
    version="0.1.0",
    description="Private AI tutoring and learning API for EduMitra.",
    lifespan=lifespan,
)
register_error_handlers(app)
app.include_router(api_router)
