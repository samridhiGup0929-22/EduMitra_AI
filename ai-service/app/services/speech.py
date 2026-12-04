import base64
import logging

import httpx

from app.core.config import Settings, is_configured_value
from app.core.errors import AIServiceError

logger = logging.getLogger(__name__)

VOICE_LANGUAGE_CODES = {
    "en": "en-IN",
    "hi": "hi-IN",
    "hinglish": "hi-IN",
}


class SarvamSpeechProvider:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    def _api_key(self) -> str:
        key = self._settings.sarvam_api_key
        if key is None or not is_configured_value(key):
            raise AIServiceError(
                "Voice Tutor is not configured.",
                status_code=503,
                code="speech_provider_not_configured",
            )
        return key.get_secret_value()

    async def transcribe(
        self,
        *,
        audio: bytes,
        file_name: str,
        content_type: str,
        language: str,
    ) -> str:
        language_code = "unknown" if language == "hinglish" else VOICE_LANGUAGE_CODES[language]
        mode = "codemix" if language == "hinglish" else "transcribe"
        try:
            async with httpx.AsyncClient(timeout=self._settings.sarvam_timeout_seconds) as client:
                response = await client.post(
                    f"{self._settings.sarvam_base_url}/speech-to-text",
                    headers={"api-subscription-key": self._api_key()},
                    data={
                        "model": self._settings.sarvam_stt_model,
                        "mode": mode,
                        "language_code": language_code,
                    },
                    files={"file": (file_name, audio, content_type)},
                )
                response.raise_for_status()
                payload = response.json()
        except httpx.TimeoutException as error:
            logger.warning("Sarvam speech-to-text request timed out.")
            raise AIServiceError(
                "The speech provider timed out. Please try again.",
                status_code=504,
                code="speech_provider_timeout",
            ) from error
        except httpx.HTTPStatusError as error:
            logger.warning("Sarvam speech-to-text returned HTTP %s.", error.response.status_code)
            self._raise_provider_status(error.response.status_code)
        except (httpx.HTTPError, ValueError) as error:
            logger.warning("Sarvam speech-to-text request failed: %s", type(error).__name__)
            raise AIServiceError(
                "The speech provider is unavailable.",
                status_code=503,
                code="speech_provider_unavailable",
            ) from error

        transcript = payload.get("transcript") if isinstance(payload, dict) else None
        if not isinstance(transcript, str) or not transcript.strip():
            raise AIServiceError(
                "No clear speech was detected. Please record your question again.",
                status_code=422,
                code="no_speech_detected",
            )
        return transcript.strip()

    async def synthesize(self, *, text: str, language: str) -> bytes:
        try:
            async with httpx.AsyncClient(timeout=self._settings.sarvam_timeout_seconds) as client:
                response = await client.post(
                    f"{self._settings.sarvam_base_url}/text-to-speech",
                    headers={"api-subscription-key": self._api_key()},
                    json={
                        "model": self._settings.sarvam_tts_model,
                        "text": text,
                        "language_code": VOICE_LANGUAGE_CODES[language],
                        "output_audio_codec": "wav",
                    },
                )
                response.raise_for_status()
                payload = response.json()
        except httpx.TimeoutException as error:
            logger.warning("Sarvam text-to-speech request timed out.")
            raise AIServiceError(
                "The speech provider timed out. Please try again.",
                status_code=504,
                code="speech_provider_timeout",
            ) from error
        except httpx.HTTPStatusError as error:
            logger.warning("Sarvam text-to-speech returned HTTP %s.", error.response.status_code)
            self._raise_provider_status(error.response.status_code)
        except (httpx.HTTPError, ValueError) as error:
            logger.warning("Sarvam text-to-speech request failed: %s", type(error).__name__)
            raise AIServiceError(
                "The speech provider is unavailable.",
                status_code=503,
                code="speech_provider_unavailable",
            ) from error

        audios = payload.get("audios") if isinstance(payload, dict) else None
        if not isinstance(audios, list) or not audios or not isinstance(audios[0], str):
            raise AIServiceError(
                "The speech provider returned an invalid response.",
                status_code=502,
                code="speech_invalid_response",
            )
        try:
            audio = base64.b64decode(audios[0], validate=True)
        except (ValueError, TypeError) as error:
            logger.warning("Sarvam text-to-speech returned invalid audio data.")
            raise AIServiceError(
                "The speech provider returned an invalid response.",
                status_code=502,
                code="speech_invalid_response",
            ) from error
        if len(audio) < 44 or audio[:4] != b"RIFF" or audio[8:12] != b"WAVE":
            raise AIServiceError(
                "The speech provider returned invalid WAV audio.",
                status_code=502,
                code="speech_invalid_response",
            )
        return audio

    @staticmethod
    def _raise_provider_status(status_code: int) -> None:
        if status_code in (401, 403):
            raise AIServiceError(
                "The speech provider rejected its server credentials.",
                status_code=503,
                code="speech_provider_not_configured",
            )
        if status_code == 402:
            raise AIServiceError(
                "The speech provider account requires billing attention. Please contact the administrator.",
                status_code=503,
                code="speech_provider_billing_required",
            )
        if status_code in (408, 429) or status_code >= 500:
            raise AIServiceError(
                "The speech provider is temporarily unavailable.",
                status_code=503,
                code="speech_provider_unavailable",
            )
        if status_code in (400, 413, 415, 422):
            raise AIServiceError(
                "The speech provider could not process this recording.",
                status_code=422,
                code="invalid_audio",
            )
        raise AIServiceError(
            "The speech provider could not complete this request.",
            status_code=502,
            code="speech_provider_error",
        )
