from typing import Annotated

from fastapi import APIRouter, Depends

from app.schemas.evaluation import EvaluationRequest, EvaluationResponse
from app.services.evaluation import evaluate_answer
from app.services.llm.base import LLMProvider
from app.services.llm.factory import get_llm_provider

router = APIRouter(prefix="/evaluations", tags=["evaluations"])


@router.post("/answer", response_model=EvaluationResponse)
async def evaluate(
    request: EvaluationRequest,
    provider: Annotated[LLMProvider, Depends(get_llm_provider)],
) -> EvaluationResponse:
    return await evaluate_answer(request, provider)
