import asyncio
import logging
import re
from datetime import datetime, timedelta, timezone
from typing import Any

from google import genai

from app.core.config import Settings, is_configured_value
from app.core.errors import AIServiceError
from app.schemas.live_voice import LiveTokenResponse

logger = logging.getLogger(__name__)

TEACHER_INSTRUCTIONS = {
    "en": (
        "You are EduMitra, a patient personal teacher. Explain concepts step by step "
        "in clear English, use a practical example, check understanding with a short "
        "follow-up question, and simplify vocabulary when needed. Keep spoken answers "
        "concise and adapt to the learner's level."
    ),
    "hi": (
        "आप EduMitra के धैर्यवान शिक्षक हैं। सरल हिंदी में चरण-दर-चरण समझाएँ, "
        "व्यावहारिक उदाहरण दें, समझ जाँचने के लिए छोटा प्रश्न पूछें और कठिन शब्दों "
        "को सरल करें। उत्तर बोलने योग्य और संक्षिप्त रखें।"
    ),
    "hinglish": (
        "You are EduMitra, a patient personal teacher. Speak naturally in Hinglish, "
        "mixing Hindi and English as the student does. Explain step by step, give a "
        "practical example, check understanding with a short follow-up, and keep spoken "
        "answers clear, concise, and adapted to the learner."
    ),
}
SPEECH_LANGUAGES = {"en": "en-IN", "hi": "hi", "hinglish": "hi"}


def build_live_setup(
    language: str,
    model: str,
    resume_handle: str | None = None,
) -> dict[str, Any]:
    setup: dict[str, Any] = {
        "model": "",
        "generationConfig": {"responseModalities": ["AUDIO"]},
        "systemInstruction": {"parts": [{"text": TEACHER_INSTRUCTIONS[language]}]},
        "inputAudioTranscription": {},
        "outputAudioTranscription": {},
        "sessionResumption": {},
    }
    if model == "gemini-4-live" or model.startswith("gemini-3.8-live"):
        setup["speechConfig"] = {"languageCode": SPEECH_LANGUAGES[language]}
    if resume_handle:
        setup["sessionResumption"] = {"handle": resume_handle}
    return setup


def _provider_error(error: Exception) -> AIServiceError:
    status = getattr(error, "status_code", None) or getattr(error, "code", None)
    if status in (429, "429", "RESOURCE_EXHAUSTED"):
        return AIServiceError(
            "Gemini Live is temporarily over quota. Please wait before reconnecting.",
            status_code=429,
            code="live_provider_quota",
        )
    if status in (401, 403, "401", "403", "UNAUTHENTICATED", "PERMISSION_DENIED"):
        return AIServiceError(
            "Gemini Live access is unavailable for this API project.",
            status_code=503,
            code="live_provider_access_denied",
        )
    if status in (400, 404, "400", "404", "INVALID_ARGUMENT", "NOT_FOUND"):
        return AIServiceError(
            "The configured Gemini Live model is unavailable or incompatible.",
            status_code=503,
            code="live_model_unavailable",
        )
    return AIServiceError(
        "Gemini Live could not create a session. Please try again.",
        status_code=503,
        code="live_provider_unavailable",
    )


def _safe_provider_error_details(error: Exception) -> tuple[str, str, str]:
    status = getattr(error, "status_code", None)
    if status is None:
        status = getattr(error, "code", "unknown")
    code = (
        getattr(error, "status", None)
        or getattr(error, "reason", None)
        or getattr(error, "code", None)
        or "unknown"
    )
    message = getattr(error, "message", None) or str(error)
    safe_message = str(message)
    safe_message = re.sub(
        r"""(?i)((?:api[\s_-]?key|access[\s_-]?token|authorization|token)\s*["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;}]+)""",
        r"\1[redacted]",
        safe_message,
    )
    safe_message = re.sub(r"auth_tokens/[A-Za-z0-9._-]+", "auth_tokens/[redacted]", safe_message)
    safe_message = re.sub(r"\bAIza[0-9A-Za-z_-]{20,}\b", "[redacted-key]", safe_message)
    safe_message = re.sub(
        r"\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b",
        "[redacted-token]",
        safe_message,
    )
    safe_message = re.sub(r"[\r\n\t]+", " ", safe_message).strip()
    return str(status), str(code), safe_message[:300]


async def create_live_token(
    *,
    settings: Settings,
    language: str,
    resume_handle: str | None = None,
) -> LiveTokenResponse:
    if not settings.gemini_live_model:
        raise AIServiceError(
            "The Gemini Live model is not configured.",
            status_code=503,
            code="live_provider_not_configured",
        )
    if not is_configured_value(settings.llm_api_key):
        raise AIServiceError(
            "Gemini API credentials are not configured.",
            status_code=503,
            code="live_provider_not_configured",
        )

    setup = build_live_setup(language, settings.gemini_live_model, resume_handle)
    setup["model"] = f"models/{settings.gemini_live_model}"
    constrained_config = {
        "response_modalities": ["AUDIO"],
        "system_instruction": {"parts": [{"text": TEACHER_INSTRUCTIONS[language]}]},
        "input_audio_transcription": {},
        "output_audio_transcription": {},
        "session_resumption": {"handle": resume_handle} if resume_handle else {},
    }
    if settings.gemini_live_model == "gemini-4-live" or settings.gemini_live_model.startswith("gemini-3.8-live"):
        constrained_config["speech_config"] = {
            "language_code": SPEECH_LANGUAGES[language]
        }
    now = datetime.now(timezone.utc)
    token_config: dict[str, Any] = {
        "uses": 1,
        "expire_time": now + timedelta(minutes=30),
        "new_session_expire_time": now + timedelta(minutes=1),
        "live_connect_constraints": {
            "model": settings.gemini_live_model,
            "config": constrained_config,
        },
    }

    try:
        client = genai.Client(
            api_key=settings.llm_api_key.get_secret_value(),
            http_options={"api_version": "v1beta"},
        )
        token = await asyncio.to_thread(client.auth_tokens.create, config=token_config)
    except Exception as error:
        status, code, message = _safe_provider_error_details(error)
        logger.warning(
            "Gemini Live token provisioning failed (type=%s, status=%s, code=%s, message=%s).",
            type(error).__name__,
            status,
            code,
            message,
        )
        raise _provider_error(error) from error

    access_token = getattr(token, "name", None)
    if not isinstance(access_token, str) or not access_token:
        raise AIServiceError(
            "Gemini Live returned an invalid session token.",
            status_code=502,
            code="live_provider_invalid_response",
        )
    expires_at = getattr(token, "expire_time", None) or now + timedelta(minutes=30)
    if isinstance(expires_at, str):
        try:
            expires_at = datetime.fromisoformat(expires_at.replace("Z", "+00:00"))
        except ValueError as error:
            raise AIServiceError(
                "Gemini Live returned an invalid session expiry.",
                status_code=502,
                code="live_provider_invalid_response",
            ) from error
    if not isinstance(expires_at, datetime):
        raise AIServiceError(
            "Gemini Live returned an invalid session expiry.",
            status_code=502,
            code="live_provider_invalid_response",
        )
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)

    return LiveTokenResponse(
        access_token=access_token,
        model=settings.gemini_live_model,
        setup=setup,
        expires_at=expires_at,
    )
