from fastapi import APIRouter, Depends

from app.api.routes import documents, evaluation, health, notes, quizzes, studio, tutor, voice
from app.core.security import require_service_key

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(
    tutor.router,
    prefix="/api/v1",
    dependencies=[Depends(require_service_key)],
)
api_router.include_router(
    notes.router,
    prefix="/api/v1",
    dependencies=[Depends(require_service_key)],
)
api_router.include_router(
    quizzes.router,
    prefix="/api/v1",
    dependencies=[Depends(require_service_key)],
)
api_router.include_router(
    evaluation.router,
    prefix="/api/v1",
    dependencies=[Depends(require_service_key)],
)
api_router.include_router(
    documents.router,
    prefix="/api/v1",
    dependencies=[Depends(require_service_key)],
)
api_router.include_router(
    voice.router,
    prefix="/api/v1",
    dependencies=[Depends(require_service_key)],
)
api_router.include_router(
    studio.router,
    prefix="/api/v1",
    dependencies=[Depends(require_service_key)],
)
