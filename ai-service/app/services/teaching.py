import json

from app.schemas.tutor import ExplainRequest, ExplainResponse
from app.services.llm.base import LLMProvider


async def explain_topic(
    request: ExplainRequest, provider: LLMProvider
) -> ExplainResponse:
    system_prompt = (
        "You are a patient, accurate personal tutor. Teach at the requested level. "
        "Use the requested language consistently. Include a precise definition, "
        "clear explanation, real-world examples, ordered teaching steps, and useful "
        "follow-up questions. Do not invent facts."
    )
    return await provider.generate_structured(
        system_prompt=system_prompt,
        user_prompt=json.dumps(request.model_dump(), ensure_ascii=False),
        response_model=ExplainResponse,
    )
