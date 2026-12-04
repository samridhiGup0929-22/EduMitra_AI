from pydantic import Field

from app.schemas.common import Language, RequestModel


class StoryboardRequest(RequestModel):
    topic: str = Field(min_length=2, max_length=300)
    prompt: str | None = Field(default=None, min_length=2, max_length=5000)
    negative_prompt: str | None = Field(default=None, max_length=1500)
    scene_count: int | None = Field(default=None, ge=1, le=5)
    language: Language = "en"
    level: str = Field(default="beginner", min_length=1, max_length=80)
    target_duration_minutes: int = Field(default=3, ge=1, le=5)


class StoryboardScene(RequestModel):
    heading: str = Field(min_length=2, max_length=100)
    narration: str = Field(min_length=20, max_length=1200)
    visual_description: str = Field(min_length=10, max_length=300)
    key_points: list[str] = Field(min_length=1, max_length=4)


class StoryboardResponse(RequestModel):
    title: str = Field(min_length=2, max_length=160)
    learning_objective: str = Field(min_length=10, max_length=500)
    script: str = Field(min_length=100, max_length=12_000)
    scenes: list[StoryboardScene] = Field(min_length=3, max_length=8)


class GenerativeVideoStoryboardResponse(StoryboardResponse):
    scenes: list[StoryboardScene] = Field(min_length=1, max_length=8)
