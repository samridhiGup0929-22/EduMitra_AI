from typing import Literal

from pydantic import Field

from app.schemas.common import Language, RequestModel

ExplanationStyle = Literal[
    "simple",
    "short",
    "detailed",
    "step-by-step",
    "example-based",
]


class ExplainRequest(RequestModel):
    topic: str = Field(min_length=1, max_length=300)
    language: Language = "en"
    level: str = Field(default="beginner", min_length=1, max_length=80)
    explanation_style: ExplanationStyle = "step-by-step"
    context: str | None = Field(default=None, max_length=10_000)
    follow_up_count: int = Field(default=3, ge=0, le=10)


class ExplainResponse(RequestModel):
    definition: str = Field(min_length=1)
    explanation: str = Field(min_length=1)
    summary: str = Field(min_length=1)
    real_world_examples: list[str] = Field(min_length=1, max_length=5)
    teaching_steps: list[str] = Field(min_length=1, max_length=12)
    follow_up_questions: list[str] = Field(max_length=10)
