from fastapi import APIRouter, File, UploadFile

from app.schemas.documents import DocumentExtractionResponse
from app.services.documents import extract_pdf_text

router = APIRouter(prefix="/documents", tags=["documents"])


@router.post("/extract", response_model=DocumentExtractionResponse)
async def extract_document(
    file: UploadFile = File(...),
) -> DocumentExtractionResponse:
    return await extract_pdf_text(file)
