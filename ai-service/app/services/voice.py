import base64
import json
import logging

from app.core.config import Settings
from app.core.errors import AIServiceError
from app.schemas.voice import VoiceLanguage, VoiceReply, VoiceTurnResponse
from app.services.llm.base import LLMProvider
from app.services.speech import SarvamSpeechProvider

logger = logging.getLogger(__name__)
MAX_AUDIO_BYTES = 25 * 1024 * 1024
ALLOWED_AUDIO_TYPES = {
    "audio/webm",
    "audio/wav",
    "audio/x-wav",
    "audio/mp4",
    "audio/m4a",
    "audio/ogg",
    "audio/mpeg",
    "audio/mp3",
}


def _validate_audio(audio: bytes, content_type: str, settings: Settings) -> None:
    maximum = min(settings.voice_max_upload_mb * 1024 * 1024, MAX_AUDIO_BYTES)
    if not audio or len(audio) > maximum:
        raise AIServiceError(
            "The recording is empty or exceeds the voice upload limit.",
            status_code=413,
            code="invalid_audio",
        )
    if content_type not in ALLOWED_AUDIO_TYPES:
        raise AIServiceError(
            "This audio format is not supported.",
            status_code=415,
            code="unsupported_audio",
        )


async def generate_voice_turn(
    *,
    audio: bytes,
    file_name: str,
    content_type: str,
    language: VoiceLanguage,
    context: str,
    settings: Settings,
    llm_provider: LLMProvider,
    speech_provider: SarvamSpeechProvider,
) -> VoiceTurnResponse:
    _validate_audio(audio, content_type, settings)
    transcript = await speech_provider.transcribe(
        audio=audio,
        file_name=file_name,
        content_type=content_type,
        language=language,
    )
    if len(transcript) > 5000:
        raise AIServiceError(
            "The recording is too long to use as one voice question.",
            status_code=422,
            code="invalid_audio",
        )

    language_instructions = {
        "en": "Answer in clear, conversational English.",
        "hi": "उत्तर सरल, स्वाभाविक हिंदी में दें।",
        "hinglish": (
            "Answer in natural conversational Hinglish: mix Hindi and English, "
            "write Hindi words in Devanagari and English terms in Latin script."
        ),
    }
    system_prompt = (
        "You are EduMitra, a concise and patient voice tutor. Answer the student's "
        "latest spoken question using the conversation context when relevant. "
        f"{language_instructions[language]} Keep the answer spoken-friendly, accurate, "
        "and under 1200 characters. Do not use markdown, lists, or stage directions. "
        "If the request is unclear, ask one short clarifying question."
    )
    user_prompt = json.dumps(
        {"conversation_context": context[-8000:], "student_question": transcript},
        ensure_ascii=False,
    )
    answer = await llm_provider.generate_structured(
        system_prompt=system_prompt,
        user_prompt=user_prompt,
        response_model=VoiceReply,
        temperature=0.3,
    )
    reply = answer.reply.strip()
    if not reply:
        raise AIServiceError(
            "The AI provider returned an empty voice reply.",
            status_code=502,
            code="invalid_provider_response",
        )
    spoken_audio = await speech_provider.synthesize(text=reply, language=language)
    return VoiceTurnResponse(
        transcript=transcript,
        reply=reply,
        language=language,
        audio_base64=base64.b64encode(spoken_audio).decode("ascii"),
        audio_content_type="audio/wav",
    )
