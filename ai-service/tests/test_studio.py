import asyncio
import json

from app.schemas.studio import (
    GenerativeVideoStoryboardResponse,
    StoryboardRequest,
    StoryboardResponse,
)
from app.services.studio import generate_storyboard


class StubProvider:
    def __init__(self):
        self.call = None

    async def generate_structured(
        self,
        *,
        system_prompt,
        user_prompt,
        response_model,
        temperature=0.3,
    ):
        self.call = {
            "system_prompt": system_prompt,
            "user_prompt": user_prompt,
            "response_model": response_model,
            "temperature": temperature,
        }
        scenes = [
            {
                "heading": "Introduction",
                "narration": "We will explore this idea using a simple classroom example.",
                "visual_description": "A teacher introduces the topic beside a classroom board.",
                "key_points": ["Start with the main idea"],
            },
            {
                "heading": "Example",
                "narration": "Now follow the example one step at a time.",
                "visual_description": "The teacher demonstrates the idea with clear visual objects.",
                "key_points": ["Observe each step"],
            },
            {
                "heading": "Review",
                "narration": "Review the main idea and connect it to the example.",
                "visual_description": "The main idea and example appear together on the board.",
                "key_points": ["Summarize the idea"],
            },
        ]
        requested_scene_count = json.loads(user_prompt).get("scene_count") or len(scenes)
        return response_model.model_validate(
            {
                "title": "Classroom science",
                "learning_objective": "Explain a classroom science concept clearly.",
                "script": (
                    "A concise educational script with enough detail to explain the concept "
                    "to a beginner. Include a short explanation, a worked example, and a recap."
                ),
                "scenes": scenes[:requested_scene_count],
            }
        )


def test_storyboard_planning_uses_prompt_consistency_language_and_scene_count():
    provider = StubProvider()
    request = StoryboardRequest(
        topic="Classroom science",
        prompt="Show an educational experiment with a consistent teacher character.",
        negative_prompt="Avoid logos and fast camera movement.",
        scene_count=3,
        language="en",
        level="beginner",
        target_duration_minutes=1,
    )

    response = asyncio.run(generate_storyboard(request, provider))

    assert isinstance(response, StoryboardResponse)
    assert len(response.scenes) == 3
    assert "exactly 3 scenes" in provider.call["system_prompt"]
    assert "consistent teacher character" in provider.call["user_prompt"]
    assert "Avoid logos and fast camera movement." in provider.call["user_prompt"]
    assert "video_prompt" in provider.call["user_prompt"]


def test_short_video_can_plan_one_scene_without_changing_standard_storyboard_minimum():
    provider = StubProvider()
    request = StoryboardRequest(
        topic="Classroom science",
        scene_count=1,
        target_duration_minutes=1,
    )

    response = asyncio.run(generate_storyboard(request, provider))

    assert provider.call["response_model"] is GenerativeVideoStoryboardResponse
    assert len(response.scenes) == 1
    assert "exactly 1 scene." in provider.call["system_prompt"]
