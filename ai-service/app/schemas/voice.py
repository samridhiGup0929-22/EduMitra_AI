from typing import Literal

from pydantic import Field

from app.schemas.common import RequestModel

VoiceLanguage = Literal["en", "hi", "hinglish"]


class VoiceReply(RequestModel):
    reply: str = Field(min_length=1, max_length=1800)


class VoiceTurnResponse(RequestModel):
    transcript: str = Field(min_length=1, max_length=5000)
    reply: str = Field(min_length=1, max_length=1800)
    language: VoiceLanguage
    audio_base64: str = Field(min_length=100)
    audio_content_type: Literal["audio/wav"] = "audio/wav"


class SpeechSynthesisRequest(RequestModel):
    text: str = Field(min_length=1, max_length=1800)
    language: VoiceLanguage = "en"


class SpeechSynthesisResponse(RequestModel):
    audio_base64: str = Field(min_length=100)
    audio_content_type: Literal["audio/wav"] = "audio/wav"
