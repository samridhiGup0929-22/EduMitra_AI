from io import BytesIO
from pathlib import PurePath

from fastapi import UploadFile
from pypdf import PdfReader
from pypdf.errors import PdfReadError

from app.core.config import get_settings
from app.core.errors import AIServiceError
from app.schemas.documents import DocumentExtractionResponse

PDF_MIME_TYPE = "application/pdf"
PDF_MAGIC_BYTES = b"%PDF-"


async def extract_pdf_text(file: UploadFile) -> DocumentExtractionResponse:
    settings = get_settings()
    file_name = PurePath(file.filename or "document.pdf").name
    if not file_name.lower().endswith(".pdf") or file.content_type != PDF_MIME_TYPE:
        raise AIServiceError(
            "Upload a PDF file with the application/pdf content type.",
            status_code=415,
            code="unsupported_document_type",
        )

    content = await file.read(settings.pdf_max_upload_mb * 1024 * 1024 + 1)
    if len(content) > settings.pdf_max_upload_mb * 1024 * 1024:
        raise AIServiceError(
            f"PDF exceeds the {settings.pdf_max_upload_mb} MB upload limit.",
            status_code=413,
            code="document_too_large",
        )
    if not content.startswith(PDF_MAGIC_BYTES):
        raise AIServiceError(
            "The uploaded file is not a valid PDF.",
            status_code=400,
            code="invalid_pdf",
        )

    try:
        reader = PdfReader(BytesIO(content), strict=True)
        if reader.is_encrypted:
            raise AIServiceError(
                "Password-protected PDFs are not supported.",
                status_code=400,
                code="encrypted_pdf",
            )
        page_count = len(reader.pages)
        if page_count == 0:
            raise AIServiceError(
                "The PDF contains no pages.",
                status_code=400,
                code="empty_pdf",
            )
        if page_count > settings.pdf_max_pages:
            raise AIServiceError(
                f"PDF exceeds the {settings.pdf_max_pages} page limit.",
                status_code=413,
                code="too_many_pdf_pages",
            )

        extracted_parts: list[str] = []
        total_characters = 0
        truncated = False
        for page in reader.pages:
            remaining = settings.pdf_max_text_chars - total_characters
            if remaining <= 0:
                truncated = True
                break
            page_text = page.extract_text() or ""
            if len(page_text) > remaining:
                extracted_parts.append(page_text[:remaining])
                truncated = True
                break
            extracted_parts.append(page_text)
            total_characters += len(page_text)
    except AIServiceError:
        raise
    except (PdfReadError, ValueError, OSError) as error:
        raise AIServiceError(
            "The uploaded PDF could not be read.",
            status_code=400,
            code="invalid_pdf",
        ) from error
    finally:
        await file.close()

    extracted_text = "\n".join(extracted_parts)
    if not extracted_text.strip():
        raise AIServiceError(
            "No extractable text was found in the PDF.",
            status_code=422,
            code="no_extractable_text",
        )

    return DocumentExtractionResponse(
        file_name=file_name,
        page_count=page_count,
        extracted_text=extracted_text,
        truncated=truncated,
    )
