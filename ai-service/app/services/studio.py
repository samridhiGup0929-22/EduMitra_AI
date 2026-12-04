import json

from app.schemas.studio import (
    GenerativeVideoStoryboardResponse,
    StoryboardRequest,
    StoryboardResponse,
)
from app.services.llm.base import LLMProvider


async def generate_storyboard(
    request: StoryboardRequest,
    provider: LLMProvider,
) -> StoryboardResponse:
    language_instructions = {
        "en": "Write all narration in clear English.",
        "hi": "सभी narration सरल और स्वाभाविक हिंदी में लिखें।",
        "hinglish": (
            "Write narration in natural Hinglish with Hindi in Devanagari and "
            "English technical terms in Latin script."
        ),
    }
    requested_scene_count = (
        f"Create exactly {request.scene_count} "
        f"{'scene' if request.scene_count == 1 else 'scenes'}."
        if request.scene_count
        else "Create 3 to 8 scenes."
    )
    system_prompt = (
        "You are an educational lesson writer. Create a coherent, factually careful "
        "short lesson storyboard for an animated video. Match the student's level "
        "and target duration. Each scene must have concise narration that can be "
        "spoken clearly, a visual description suitable for a simple motion-graphics "
        "template, and 1-4 short on-screen key points. Do not invent citations or "
        "Do not invent citations or claim unsupported facts. "
        f"{requested_scene_count} Keep recurring characters, wardrobe, environment, "
        "lighting, and visual style consistent across scenes. "
        f"{language_instructions[request.language]}"
    )
    user_input = request.prompt or request.topic
    if request.negative_prompt:
        user_input += f"\nAvoid these elements in all scenes: {request.negative_prompt}"
    return await provider.generate_structured(
        system_prompt=system_prompt,
        user_prompt=json.dumps({
            **request.model_dump(exclude={"prompt", "negative_prompt"}),
            "video_prompt": user_input
        }, ensure_ascii=False),
        response_model=(
            GenerativeVideoStoryboardResponse if request.scene_count else StoryboardResponse
        ),
        temperature=0.3,
    )
