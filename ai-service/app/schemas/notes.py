from pydantic import Field, model_validator

from app.schemas.common import Language, RequestModel


class NotesRequest(RequestModel):
    topic: str | None = Field(default=None, min_length=1, max_length=300)
    source_text: str | None = Field(default=None, min_length=1, max_length=100_000)
    language: Language = "en"

    @model_validator(mode="after")
    def require_source(self) -> "NotesRequest":
        if not self.topic and not self.source_text:
            raise ValueError("Provide either topic or source_text.")
        return self


class NotesResponse(RequestModel):
    title: str = Field(min_length=1, max_length=200)
    summary: str = Field(min_length=1)
    key_points: list[str] = Field(min_length=1, max_length=30)
    definitions: list[str] = Field(default_factory=list, max_length=30)
    examples: list[str] = Field(default_factory=list, max_length=15)
