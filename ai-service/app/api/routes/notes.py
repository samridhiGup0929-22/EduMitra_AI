from typing import Annotated

from fastapi import APIRouter, Depends

from app.schemas.notes import NotesRequest, NotesResponse
from app.services.llm.base import LLMProvider
from app.services.llm.factory import get_llm_provider
from app.services.notes import generate_notes

router = APIRouter(prefix="/notes", tags=["notes"])


@router.post("/generate", response_model=NotesResponse)
async def generate(
    request: NotesRequest,
    provider: Annotated[LLMProvider, Depends(get_llm_provider)],
) -> NotesResponse:
    return await generate_notes(request, provider)
