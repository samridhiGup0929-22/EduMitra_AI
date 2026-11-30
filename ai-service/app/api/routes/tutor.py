from typing import Annotated

from fastapi import APIRouter, Depends

from app.schemas.tutor import ExplainRequest, ExplainResponse
from app.services.llm.base import LLMProvider
from app.services.llm.factory import get_llm_provider
from app.services.teaching import explain_topic

router = APIRouter(prefix="/tutor", tags=["tutor"])


@router.post("/explain", response_model=ExplainResponse)
async def explain(
    request: ExplainRequest,
    provider: Annotated[LLMProvider, Depends(get_llm_provider)],
) -> ExplainResponse:
    return await explain_topic(request, provider)
