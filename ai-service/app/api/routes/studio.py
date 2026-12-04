from typing import Annotated

from fastapi import APIRouter, Depends

from app.schemas.studio import StoryboardRequest, StoryboardResponse
from app.services.llm.base import LLMProvider
from app.services.llm.factory import get_llm_provider
from app.services.studio import generate_storyboard

router = APIRouter(prefix="/studio", tags=["studio"])


@router.post("/storyboard", response_model=StoryboardResponse)
async def create_storyboard(
    request: StoryboardRequest,
    provider: Annotated[LLMProvider, Depends(get_llm_provider)],
) -> StoryboardResponse:
    return await generate_storyboard(request, provider)
