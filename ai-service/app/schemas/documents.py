from pydantic import Field

from app.schemas.common import RequestModel


class DocumentExtractionResponse(RequestModel):
    file_name: str = Field(min_length=1, max_length=255)
    page_count: int = Field(ge=1)
    extracted_text: str
    truncated: bool
