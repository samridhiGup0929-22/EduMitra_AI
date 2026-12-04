import base64
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, UploadFile

from app.core.config import Settings, get_settings
from app.core.errors import AIServiceError
from app.schemas.voice import (
    SpeechSynthesisRequest,
    SpeechSynthesisResponse,
    VoiceLanguage,
    VoiceTurnResponse,
)
from app.schemas.live_voice import LiveTokenRequest, LiveTokenResponse
from app.services.llm.base import LLMProvider
from app.services.llm.factory import get_llm_provider
from app.services.live_voice import create_live_token
from app.services.speech import SarvamSpeechProvider
from app.services.voice import generate_voice_turn

router = APIRouter(prefix="/voice", tags=["voice"])


@router.post("/live-token", response_model=LiveTokenResponse)
async def provision_live_token(
    request: LiveTokenRequest,
    settings: Annotated[Settings, Depends(get_settings)],
) -> LiveTokenResponse:
    return await create_live_token(
        settings=settings,
        language=request.language,
        resume_handle=request.resume_handle,
    )


@router.post("/turn", response_model=VoiceTurnResponse)
async def create_voice_turn(
    settings: Annotated[Settings, Depends(get_settings)],
    llm_provider: Annotated[LLMProvider, Depends(get_llm_provider)],
    file: Annotated[UploadFile, File()],
    language: Annotated[VoiceLanguage, Form()],
    context: Annotated[str, Form(max_length=8000)] = "",
) -> VoiceTurnResponse:
    content_type = file.content_type or ""
    if content_type not in {
        "audio/webm",
        "audio/wav",
        "audio/x-wav",
        "audio/mp4",
        "audio/m4a",
        "audio/ogg",
        "audio/mpeg",
        "audio/mp3",
    }:
        raise AIServiceError(
            "This audio format is not supported.",
            status_code=415,
            code="unsupported_audio",
        )
    audio = await file.read(settings.voice_max_upload_mb * 1024 * 1024 + 1)
    speech_provider = SarvamSpeechProvider(settings)
    return await generate_voice_turn(
        audio=audio,
        file_name=file.filename or "voice-turn",
        content_type=content_type,
        language=language,
        context=context,
        settings=settings,
        llm_provider=llm_provider,
        speech_provider=speech_provider,
    )


@router.post("/synthesize", response_model=SpeechSynthesisResponse)
async def synthesize_speech(
    request: SpeechSynthesisRequest,
    settings: Annotated[Settings, Depends(get_settings)],
) -> SpeechSynthesisResponse:
    audio = await SarvamSpeechProvider(settings).synthesize(
        text=request.text,
        language=request.language,
    )
    return SpeechSynthesisResponse(audio_base64=base64.b64encode(audio).decode("ascii"))
