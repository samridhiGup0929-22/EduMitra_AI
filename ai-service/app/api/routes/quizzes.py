from typing import Annotated

from fastapi import APIRouter, Depends

from app.schemas.quiz import QuizRequest, QuizResponse
from app.services.llm.base import LLMProvider
from app.services.llm.factory import get_llm_provider
from app.services.quizzes import generate_quiz

router = APIRouter(prefix="/quizzes", tags=["quizzes"])


@router.post("/generate", response_model=QuizResponse)
async def generate(
    request: QuizRequest,
    provider: Annotated[LLMProvider, Depends(get_llm_provider)],
) -> QuizResponse:
    return await generate_quiz(request, provider)
