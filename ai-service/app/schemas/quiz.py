from typing import Literal

from pydantic import Field, model_validator

from app.schemas.common import Language, RequestModel


class QuizRequest(RequestModel):
    topic: str | None = Field(default=None, min_length=1, max_length=300)
    source_text: str | None = Field(default=None, min_length=1, max_length=100_000)
    language: Language = "en"
    difficulty: Literal["easy", "medium", "hard"] = "medium"
    question_count: int = Field(default=5, ge=1, le=20)

    @model_validator(mode="after")
    def require_source(self) -> "QuizRequest":
        if not self.topic and not self.source_text:
            raise ValueError("Provide either topic or source_text.")
        return self


class QuizQuestion(RequestModel):
    question: str = Field(min_length=1)
    choices: list[str] = Field(min_length=2, max_length=6)
    answer_index: int = Field(ge=0, le=5)
    explanation: str = Field(min_length=1)

    @model_validator(mode="after")
    def answer_index_exists(self) -> "QuizQuestion":
        if self.answer_index >= len(self.choices):
            raise ValueError("answer_index must point to an existing choice.")
        return self


class QuizResponse(RequestModel):
    questions: list[QuizQuestion] = Field(min_length=1, max_length=20)
