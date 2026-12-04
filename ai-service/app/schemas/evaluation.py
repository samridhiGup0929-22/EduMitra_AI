from pydantic import Field

from app.schemas.common import Language, RequestModel


class EvaluationRequest(RequestModel):
    question: str = Field(min_length=1, max_length=5_000)
    expected_answer: str = Field(min_length=1, max_length=10_000)
    student_answer: str = Field(min_length=1, max_length=10_000)
    rubric: str | None = Field(default=None, max_length=10_000)
    topic: str | None = Field(default=None, max_length=300)
    language: Language = "en"


class EvaluationResponse(RequestModel):
    score: int = Field(ge=0, le=100)
    feedback: str = Field(min_length=1)
    improved_answer: str = Field(min_length=1)
    strengths: list[str] = Field(default_factory=list, max_length=10)
    misconceptions: list[str] = Field(default_factory=list, max_length=10)
    weak_topics: list[str] = Field(default_factory=list, max_length=10)
